'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { graphql } from 'react-relay';
import type {
  DirectoryUserFilterInput,
  directoryUsersTableQuery$data,
  directoryUsersTableQuery as DirectoryUsersTableQueryType,
} from '@/__generated__/directoryUsersTableQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { forwardPage } from '@/app/hooks/forward-page';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { DirectoryReadability, TopAdminState } from '@/generated/schema-enums';
import { toClaimingCustomer } from '@/graphql/directory/customer-claim-fields';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import {
  lastSignInLabel,
  providerMarks,
  topAdminRole,
  userStatusTag,
  userStatusTooltip,
} from '../../utils/user-presentation';
import { deviceNames } from './device-names';
import { useUserFilters } from './use-user-filters';
import type { UserRow } from './user-row-cells';
import { USERS_PAGE_SIZE } from './users-columns';
import { unreadPage, UsersRows, type UsersRowsList, type UsersTableFrameProps } from './users-rows';

/**
 * One row per person (contract §1): without a customer, every user of every connected tenant; with one, the people
 * that customer's rules claim. One page per request, its cursor in the URL (no `@connection`: a cursor from a link must
 * read exactly its page). `directoryUsers` pages forward only (`first` / `after`, `PAGED_LISTS.directoryUsers`).
 *
 * Stored values only: `details` is a live provider read and belongs to the user page, never to a list.
 */
const directoryUsersTableQuery = graphql`
  query directoryUsersTableQuery(
    $organizationId: ID
    $filter: DirectoryUserFilterInput
    $search: String
    $first: Int!
    $after: String
  ) {
    directoryUsers(organizationId: $organizationId, filter: $filter, search: $search, first: $first, after: $after) {
      totalCount
      edges {
        node {
          personKey
          displayName
          email
          providers
          status
          topAdmin
          lastSignInAt
          licenses {
            name
          }
          customers {
            ...customerClaimFields_claim
          }
          accounts {
            id
            signInName
            source
            status
            statusReason
            statusDetail
            topAdmin
            signInData
            connection {
              name
              provider
            }
            devices {
              ...deviceNames_devices
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

type PersonNode = directoryUsersTableQuery$data['directoryUsers']['edges'][number]['node'];

/**
 * The row as its cells read it. Per-account values come from the account that explains the person's merged value: the
 * one whose status is the row's status, the one holding the top admin role, the first one whose sign-in is unreadable.
 */
function toUserRow(node: PersonNode): UserRow {
  const [firstAccount] = node.accounts;
  const statusAccount = node.accounts.find(account => account.status === node.status) ?? firstAccount;
  const adminAccount = node.accounts.find(account => account.topAdmin === TopAdminState.YES);
  const signInData =
    node.accounts.find(account => account.signInData !== DirectoryReadability.READ)?.signInData ??
    DirectoryReadability.READ;
  return {
    id: node.personKey,
    href: firstAccount ? routes.users.details(firstAccount.id) : null,
    name: node.displayName,
    // A person whose accounts hold no mailbox is named by the sign-in name of the first account that has one.
    email: node.email ?? node.accounts.find(account => account.signInName)?.signInName ?? null,
    providers: node.providers.flatMap(providerMarks),
    roleTag: adminAccount ? topAdminRole(node.topAdmin, adminAccount.source) : null,
    customers: node.customers.map(toClaimingCustomer),
    tenant: firstAccount?.connection
      ? { name: firstAccount.connection.name, provider: firstAccount.connection.provider }
      : null,
    devices: node.accounts.flatMap(account => deviceNames(account.devices)),
    status: userStatusTag(node.status),
    statusTooltip: statusAccount ? userStatusTooltip(statusAccount.statusReason, statusAccount.statusDetail) : null,
    lastSignIn: lastSignInLabel(node.lastSignInAt, signInData, 'relative'),
    licenses: node.licenses.map(license => license.name),
  };
}

interface DirectoryUsersTableProps extends UsersTableFrameProps {
  /** Deferred funnel selection — feeds the queries (lags the live funnels during a refetch). */
  backendFilters: DirectoryUserFilterInput | null;
}

/** Tenant Management's list: no Phone column, its own saved layout. */
function directoryList({
  organizationId,
  backendFilters,
}: Pick<DirectoryUsersTableProps, 'organizationId' | 'backendFilters'>): UsersRowsList {
  return { organizationId, profiles: false, filtered: backendFilters !== null };
}

/**
 * The Users rows, with their own boundary; in its scope the reader draws placeholder rows and does not fetch. A cursor
 * the server refuses drops to the first page (`StaleCursorBoundary`); any other error goes up unchanged.
 */
export function DirectoryUsersTable(props: DirectoryUsersTableProps) {
  return (
    <StaleCursorBoundary
      cursor={readCursor(props.position.pageVariables)}
      onStaleCursor={props.position.pager.dropCursor}
    >
      <DirectoryUsersTableLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard), under the
 * stale-cursor boundary above. */
function DirectoryUsersTableLoading(props: DirectoryUsersTableProps) {
  return (
    <LoadingSuspense label="Loading users">
      <DirectoryUsersTableReader {...props} />
    </LoadingSuspense>
  );
}

function DirectoryUsersTableReader(props: DirectoryUsersTableProps) {
  // The loaded table's row above the rows: the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(props.position.paramPrefix);
  if (useLoadingScope()) {
    return <UsersRows {...props} list={directoryList(props)} page={unreadPage(controls)} />;
  }
  return <DirectoryUsersTableQuery {...props} />;
}

/**
 * The page the URL names, its footer and the auto-refresh. An edit or a suspend (the user's pages) can move a person in
 * or out of the funnels, which is the server's answer: it marks the list changed and the page is read again
 * (`useListRefreshEpoch`), keeping the rows on screen until it arrives.
 */
function DirectoryUsersTableQuery({ position, ...props }: DirectoryUsersTableProps) {
  const { pager, pageVariables, paramPrefix } = position;
  const { organizationId, backendFilters, debouncedSearch, selections, isPending } = props;
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('directoryUsers');
  const variables: DirectoryUsersTableQueryType['variables'] = {
    organizationId: organizationId ?? null,
    filter: backendFilters,
    search: debouncedSearch || null,
    ...forwardPage(pageVariables, USERS_PAGE_SIZE),
  };
  const queryData = useStoreAndNetworkQuery<DirectoryUsersTableQueryType>(directoryUsersTableQuery, variables, {
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<DirectoryUsersTableQueryType>(directoryUsersTableQuery, variables);

  const { edges, totalCount, pageInfo } = queryData.directoryUsers;
  const rows = useMemo(() => edges.map(edge => toUserRow(edge.node)), [edges]);
  const filterOptions = useUserFilters(organizationId, debouncedSearch, backendFilters, selections);
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: paramPrefix, refetch, isPending });

  return (
    <UsersRows
      {...props}
      list={directoryList(props)}
      page={{ rows, totalCount, filterOptions, pager: paged.pager, refresh: paged.refresh }}
    />
  );
}

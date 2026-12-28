'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { userProfilesTableLeftOutQuery as LeftOutQueryType } from '@/__generated__/userProfilesTableLeftOutQuery.graphql';
import type { userProfilesTableQuery as ProfilesQueryType } from '@/__generated__/userProfilesTableQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { forwardPage } from '@/app/hooks/forward-page';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { loadErrorProps } from '@/lib/query-state';
import { ProfileListRows } from './profile-list-rows';
import { toLeftOutRow, toProfileRow } from './profile-rows';
import type { ProfileListQuery } from './profiles-filter';
import { useProfileFilters } from './use-profile-filters';
import { USERS_PAGE_SIZE } from './users-columns';
import { unreadPage, type UsersTableFrameProps } from './users-table-frame';

/**
 * The Users list on profiles (`client-identity`, CONTRACT.md 0.12 §2): one row per person, a person with accounts in
 * two directories one row. Without a customer every profile of the tenant; with one, the people that customer's rules
 * claim. Deprovisioned people only when the Status funnel asks for them. One page per request, its cursor in the URL;
 * `profiles` pages forward only (`PAGED_LISTS.profiles`).
 */
const userProfilesTableQuery = graphql`
  query userProfilesTableQuery(
    $organizationId: ID
    $filter: ProfileFilterInput
    $search: String
    $first: Int!
    $after: String
  ) {
    profiles(organizationId: $organizationId, filter: $filter, search: $search, first: $first, after: $after) {
      totalCount
      edges {
        node {
          ...profileRows_profile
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

/**
 * Left out (CONTRACT.md 0.12 §1): the synced directory accounts with no profile, one row per account with its reason.
 * The Customer and Licence funnels narrow it as they narrow the profiles.
 */
const userProfilesTableLeftOutQuery = graphql`
  query userProfilesTableLeftOutQuery(
    $organizationId: ID
    $filter: LeftOutAccountFilterInput
    $search: String
    $first: Int!
    $after: String
  ) {
    leftOutAccounts(organizationId: $organizationId, filter: $filter, search: $search, first: $first, after: $after) {
      totalCount
      edges {
        node {
          ...profileRows_leftOut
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

interface ProfilesTableProps extends UsersTableFrameProps {
  /** Deferred funnel selection as the list sends it; null when nothing is ticked. */
  query: ProfileListQuery | null;
}

/** The list could not be read (Figma "IAM" 11.3): Try Again, or, with no connection, the app's offline words alone. */
function LoadFailed({ retry, isOffline }: { retry: () => void; isOffline: boolean }) {
  const { message, onRetry } = loadErrorProps(isOffline, "Couldn't load users.", retry);
  return (
    <AttentionAlert
      variant="neutral"
      title={message}
      description={onRetry && 'Try again in a moment.'}
      action={
        onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try Again
          </Button>
        )
      }
    />
  );
}

/**
 * The rows, with their own boundary; in its scope the reader draws placeholder rows and does not fetch. A cursor the
 * server refuses drops to the first page (`StaleCursorBoundary`); any other error shows here. Keyed by the list: the
 * people and the Left out accounts are two reads, so going back to one is a new visit, read under a new retry key
 * (`useRetryKey`).
 */
export function ProfilesTable(props: ProfilesTableProps) {
  return (
    <ContentErrorBoundary
      key={props.query?.list ?? 'profiles'}
      fallback={(retry, { isOffline }) => <LoadFailed retry={retry} isOffline={isOffline} />}
    >
      <StaleCursorBoundary
        cursor={readCursor(props.position.pageVariables)}
        onStaleCursor={props.position.pager.dropCursor}
      >
        <ProfilesTableLoading {...props} />
      </StaleCursorBoundary>
    </ContentErrorBoundary>
  );
}

function ProfilesTableLoading(props: ProfilesTableProps) {
  return (
    <LoadingSuspense label="Loading users">
      <ProfilesTableReader {...props} />
    </LoadingSuspense>
  );
}

function ProfilesTableReader(props: ProfilesTableProps) {
  const controls = useLoadingPagedTable(props.position.paramPrefix);
  if (useLoadingScope()) {
    return <ProfileListRows {...props} page={unreadPage(controls)} isFirstPage />;
  }
  return props.query?.list === 'leftOut' ? <LeftOutRowsQuery {...props} /> : <ProfileRowsQuery {...props} />;
}

/**
 * A page of people. A suspend or an edit on the user page can move a person in or out of the funnels: it marks the
 * Users list changed and the page is read again (`useListRefreshEpoch`), keeping the rows on screen until it arrives.
 */
function ProfileRowsQuery({ position, ...props }: ProfilesTableProps) {
  const { pager, pageVariables, paramPrefix } = position;
  const { organizationId, query, debouncedSearch, selections, isPending } = props;
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('directoryUsers');
  const variables: ProfilesQueryType['variables'] = {
    organizationId: organizationId ?? null,
    filter: query?.list === 'profiles' ? query.filter : null,
    search: debouncedSearch || null,
    ...forwardPage(pageVariables, USERS_PAGE_SIZE),
  };
  const data = useLazyLoadQuery<ProfilesQueryType>(userProfilesTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<ProfilesQueryType>(userProfilesTableQuery, variables);
  const { edges, totalCount, pageInfo } = data.profiles;
  const rows = useMemo(() => edges.map(edge => toProfileRow(edge.node)), [edges]);
  const filterOptions = useProfileFilters(organizationId, debouncedSearch, query, selections);
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: paramPrefix, refetch, isPending });
  return (
    <ProfileListRows
      {...props}
      page={{ rows, totalCount, filterOptions, pager: paged.pager, refresh: paged.refresh }}
      isFirstPage={readCursor(pageVariables) === null}
    />
  );
}

/** A page of Left out accounts, read again on the same changes as the people. */
function LeftOutRowsQuery({ position, ...props }: ProfilesTableProps) {
  const { pager, pageVariables, paramPrefix } = position;
  const { organizationId, query, debouncedSearch, selections, isPending } = props;
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('directoryUsers');
  const variables: LeftOutQueryType['variables'] = {
    organizationId: organizationId ?? null,
    filter: query?.list === 'leftOut' ? query.filter : null,
    search: debouncedSearch || null,
    ...forwardPage(pageVariables, USERS_PAGE_SIZE),
  };
  const data = useLazyLoadQuery<LeftOutQueryType>(userProfilesTableLeftOutQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<LeftOutQueryType>(userProfilesTableLeftOutQuery, variables);
  const { edges, totalCount, pageInfo } = data.leftOutAccounts;
  const rows = useMemo(() => edges.map(edge => toLeftOutRow(edge.node)), [edges]);
  const filterOptions = useProfileFilters(organizationId, debouncedSearch, query, selections);
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: paramPrefix, refetch, isPending });
  return (
    <ProfileListRows
      {...props}
      page={{ rows, totalCount, filterOptions, pager: paged.pager, refresh: paged.refresh }}
      isFirstPage={readCursor(pageVariables) === null}
    />
  );
}

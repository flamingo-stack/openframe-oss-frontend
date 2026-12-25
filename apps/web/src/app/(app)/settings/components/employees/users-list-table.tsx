'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerVariables, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { usersListTableQuery } from '@/__generated__/usersListTableQuery.graphql';
import { NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRolesGate } from '@/app/hooks/use-permission-gate';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { type TableLayout, tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import {
  type EmployeeSelections,
  NO_EMPLOYEE_FILTER_OPTIONS,
  toUserFilter,
  userFilterOptions,
} from './employee-filters';
import { UsersTable } from './users-table';

/**
 * One page of the tenant's users per request, its cursor in the URL (`cursor`; no `@connection`: a cursor from a link
 * must read exactly its page). `users` pages back on the server in SaaS mode (`PAGED_LISTS.users`). The funnels'
 * counts ride along: a page move asks for them again with the same scope (the same answer).
 */
const usersListTableQueryNode = graphql`
  query usersListTableQuery(
    $filter: UserFilterInput
    $search: String
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    users(filter: $filter, search: $search, first: $first, after: $after, last: $last, before: $before) {
      filteredCount
      edges {
        node {
          ...usersTable_user
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    userFilters(filter: $filter, search: $search) {
      ...employeeFilters_userFilters
    }
  }
`;

interface UsersListTableProps {
  search: string;
  /** Deferred funnels — feed the query (lag the live ones during a refetch). */
  backendSelections: EmployeeSelections;
  /** Live funnels — what the headers draw as ticked, so a tick lands instantly. */
  selections: EmployeeSelections;
  onSelectionsChange: (next: EmployeeSelections) => void;
  /** A deferred search or funnel lags its control: the rows on screen are the previous result. */
  isPending: boolean;
  /** The list's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** Deferred — the page variables to spread into the query (lag the URL while the next page is read). */
  pageVariables: CursorPagerVariables;
}

/**
 * The tenant's `users` connection, searched, narrowed and paged on the server (First · Prev · Next), with its own
 * boundary. In a loading scope (the boundary's fallback) the reader draws the table over one page of placeholder rows
 * with their real cells; otherwise it runs the query, which suspends under that boundary. A cursor the server refuses
 * drops to the first page (`StaleCursorBoundary`); any other error goes up unchanged.
 *
 * The table's layout is the app's one table flag: the grid where it is on, card rows where it is off. Until the flag
 * is answered the list is a loading scope, so one table is never drawn and then replaced by the other.
 */
export function UsersListTable(props: UsersListTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <UsersListTableLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard), under the
 * stale-cursor boundary above. */
function UsersListTableLoading(props: UsersListTableProps) {
  return (
    <LoadingSuspense label="Loading users">
      <UsersListGate {...props} />
    </LoadingSuspense>
  );
}

/**
 * Reads the app's table flag and whether roles are drawn under the boundary, so the boundary's fallback and the read
 * rows draw the same table. Until both are answered the reader below is in a loading scope: it draws its loading form and
 * does not fetch.
 */
function UsersListGate(props: UsersListTableProps) {
  const tableGate = useTableGridGate();
  const rolesGate = useRolesGate();
  return (
    <LoadingWhen loading={tableGate === 'loading' || rolesGate === 'loading'}>
      <UsersListReader {...props} layout={tableLayoutFor(tableGate)} rolesDrawn={rolesGate === 'on'} />
    </LoadingWhen>
  );
}

/** What the reader and the query take: the listing's props, the layout and the columns both of their tables draw. */
type UsersListReaderProps = UsersListTableProps & { layout: TableLayout; rolesDrawn: boolean };

function UsersListReader(props: UsersListReaderProps) {
  // A top-level page (no prefix): the loaded table's row above the rows, the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(undefined);
  if (useLoadingScope()) {
    return (
      <UsersTable
        rows={NO_ITEMS}
        totalCount={0}
        search={props.search}
        isFiltered={false}
        filterOptions={NO_EMPLOYEE_FILTER_OPTIONS}
        selections={props.selections}
        onSelectionsChange={props.onSelectionsChange}
        isPending={false}
        {...controls}
        layout={props.layout}
        rolesDrawn={props.rolesDrawn}
      />
    );
  }
  return <UsersListQuery {...props} />;
}

/**
 * The page the URL names, its footer and the auto-refresh. A changed access or a removed person is the server's to
 * answer (the row, what may be done to it, the funnels' numbers): the page is read again, its rows staying on screen.
 */
function UsersListQuery({
  search,
  backendSelections,
  selections,
  onSelectionsChange,
  isPending,
  layout,
  rolesDrawn,
  pager,
  pageVariables,
}: UsersListReaderProps) {
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('users');
  const filter = toUserFilter(backendSelections);
  const variables = { filter, search: search || null, ...pageVariables };
  const queryData = useLazyLoadQuery<usersListTableQuery>(usersListTableQueryNode, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<usersListTableQuery>(usersListTableQueryNode, variables);
  const { edges, pageInfo, filteredCount } = queryData.users;
  // A top-level page: its auto-refresh interval has no prefix, as its other params.
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, refetch, isPending });

  return (
    <UsersTable
      rows={edges.map(edge => edge.node)}
      totalCount={filteredCount}
      search={search}
      isFiltered={filter !== null}
      filterOptions={userFilterOptions(queryData.userFilters, selections)}
      selections={selections}
      onSelectionsChange={onSelectionsChange}
      isPending={isPending}
      layout={layout}
      rolesDrawn={rolesDrawn}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}

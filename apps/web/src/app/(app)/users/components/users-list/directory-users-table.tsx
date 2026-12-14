'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  type ColumnDef,
  type DataTableFilterOption,
  type FilterGroup,
  FilterModal,
  GRID_MIN_WIDTH,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  DirectoryUserFilterInput,
  directoryUsersTableQuery$data,
  directoryUsersTableQuery as DirectoryUsersTableQueryType,
} from '@/__generated__/directoryUsersTableQuery.graphql';
import { EmptyState, liveColumnMeta, NO_ITEMS, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { type PagedListPosition, useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { DirectoryReadability, TopAdminState } from '@/generated/schema-enums';
import { toClaimingCustomer } from '@/graphql/directory/customer-claim-fields';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { multiSelectFilterFn } from '@/lib/table-filters';
import { multiColumnFilter } from '../../../software/components/shared/column-filters';
import {
  lastSignInLabel,
  providerMarks,
  topAdminRole,
  userStatusTag,
  userStatusTooltip,
} from '../../utils/user-presentation';
import { type UserFilterOptions, useUserFilters } from './use-user-filters';
import {
  CustomerCell,
  CustomerGridCell,
  FirstPlusCountCell,
  PhoneCell,
  PhoneGridCell,
  StatusCell,
  StatusGridCell,
  UserCell,
  UserGridCell,
  type UserRow,
} from './user-row-cells';
import {
  CUSTOMER_PHONE_COLUMN,
  CUSTOMER_USER_COLUMNS,
  PHONE_COLUMN,
  USER_COLUMNS,
  USERS_PAGE_SIZE,
} from './users-columns';
import type { UserSelections } from './users-filter';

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
              managed {
                machine {
                  displayName
                  hostname
                }
                directoryDevice {
                  displayName
                }
              }
              unmanaged {
                directoryDevice {
                  displayName
                }
              }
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
    devices: node.accounts.flatMap(({ devices: { managed, unmanaged } }) => [
      ...managed.map(
        ({ machine, directoryDevice }) => machine?.displayName || machine?.hostname || directoryDevice.displayName,
      ),
      ...unmanaged.map(({ directoryDevice }) => directoryDevice.displayName),
    ]),
    status: userStatusTag(node.status),
    statusTooltip: statusAccount ? userStatusTooltip(statusAccount.statusReason, statusAccount.statusDetail) : null,
    lastSignIn: lastSignInLabel(node.lastSignInAt, signInData, 'relative'),
    licenses: node.licenses.map(license => license.name),
  };
}

/** Phone, on the profiles list only (`client-identity`, CONTRACT.md 0.12 §2). */
function phoneColumn(customerScoped: boolean): ColumnDef<UserRow> {
  const layout = customerScoped ? CUSTOMER_PHONE_COLUMN : PHONE_COLUMN;
  return {
    id: layout.id,
    header: layout.header,
    cell: ({ row }: { row: Row<UserRow> }) => <PhoneCell row={row.original} />,
    enableSorting: false,
    size: 200,
    meta: liveColumnMeta(layout, {
      gridCell: ({ row }: { row: Row<UserRow> }) => <PhoneGridCell row={row.original} />,
    }),
  };
}

/**
 * The columns. The global page (Figma 733:99047) names the customer and narrows by it; a customer's Users tab
 * (733:98943) is already one customer, so it shows the licences instead and narrows by them. The profiles list
 * (`withPhone`) adds Phone after Status.
 *
 * Each data column also states what the grid layout reads: a `size` (its designed width) and a one-line `gridCell`
 * where the card cell has a second line. A column without a `gridCell` is one line already.
 */
function buildColumns(options: UserFilterOptions, customerScoped: boolean, withPhone = false): ColumnDef<UserRow>[] {
  const layout = customerScoped ? CUSTOMER_USER_COLUMNS : USER_COLUMNS;
  return [
    {
      id: layout.user.id,
      header: layout.user.header,
      cell: ({ row }: { row: Row<UserRow> }) => <UserCell row={row.original} />,
      enableSorting: false,
      size: 420,
      minSize: GRID_MIN_WIDTH.media,
      meta: liveColumnMeta(layout.user, {
        gridCell: ({ row }: { row: Row<UserRow> }) => <UserGridCell row={row.original} />,
      }),
    },
    ...(customerScoped
      ? []
      : [
          {
            id: USER_COLUMNS.customer.id,
            header: USER_COLUMNS.customer.header,
            cell: ({ row }: { row: Row<UserRow> }) => <CustomerCell row={row.original} />,
            enableSorting: false,
            filterFn: multiSelectFilterFn,
            size: 280,
            minSize: GRID_MIN_WIDTH.media,
            meta: liveColumnMeta(USER_COLUMNS.customer, {
              filter: { options: options.customers },
              gridCell: ({ row }: { row: Row<UserRow> }) => <CustomerGridCell row={row.original} />,
            }),
          },
        ]),
    {
      id: layout.devices.id,
      header: layout.devices.header,
      cell: ({ row }: { row: Row<UserRow> }) => <FirstPlusCountCell names={row.original.devices} />,
      enableSorting: false,
      size: 220,
      meta: liveColumnMeta(layout.devices),
    },
    {
      id: layout.status.id,
      header: layout.status.header,
      cell: ({ row }: { row: Row<UserRow> }) => <StatusCell row={row.original} />,
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      size: 280,
      meta: liveColumnMeta(layout.status, {
        filter: { options: options.statuses },
        gridCell: ({ row }: { row: Row<UserRow> }) => <StatusGridCell row={row.original} />,
      }),
    },
    ...(withPhone ? [phoneColumn(customerScoped)] : []),
    ...(customerScoped
      ? [
          {
            id: CUSTOMER_USER_COLUMNS.license.id,
            header: CUSTOMER_USER_COLUMNS.license.header,
            cell: ({ row }: { row: Row<UserRow> }) => <FirstPlusCountCell names={row.original.licenses} />,
            enableSorting: false,
            filterFn: multiSelectFilterFn,
            size: 240,
            meta: liveColumnMeta(CUSTOMER_USER_COLUMNS.license, { filter: { options: options.licenses } }),
          },
        ]
      : []),
    // A person no account explains has nothing to open: no button, in either layout.
    openRowColumn<UserRow>(layout.open, row =>
      row.href ? { label: `Open ${row.name ?? 'user'} in new tab`, href: row.href } : null,
    ),
  ];
}

/** The phone's filter window (Figma 907:31981): the funnels the column headers carry from `content-md` up. */
function filterGroups(options: UserFilterOptions, customerScoped: boolean): FilterGroup[] {
  const group = (id: string, title: string, groupOptions: DataTableFilterOption[]): FilterGroup => ({
    id,
    title,
    options: groupOptions,
  });
  return customerScoped
    ? [
        group(USER_COLUMNS.status.id, USER_COLUMNS.status.header, options.statuses),
        group(CUSTOMER_USER_COLUMNS.license.id, CUSTOMER_USER_COLUMNS.license.header, options.licenses),
      ]
    : [
        group(USER_COLUMNS.customer.id, USER_COLUMNS.customer.header, options.customers),
        group(USER_COLUMNS.status.id, USER_COLUMNS.status.header, options.statuses),
      ];
}

const getRowId = (row: UserRow) => row.id;
const rowHref = (row: UserRow) => row.href ?? null;

/**
 * The viewer's saved column layout, one per column set: the global list and a customer's tab draw different columns,
 * and the profiles list adds Phone to each.
 */
function settingsKey(customerScoped: boolean, profiles: boolean): string {
  if (profiles) return customerScoped ? 'customer-profiles' : 'profiles';
  return customerScoped ? 'customer-users' : 'directory-users';
}

interface DirectoryUsersTableProps {
  /** The customer whose users these are (its Users tab); absent on the global Users page. */
  organizationId?: string;
  /** Deferred funnel selection — feeds the queries (lags the live funnels during a refetch). */
  backendFilters: DirectoryUserFilterInput | null;
  /** Deferred — the URL's search (never the box's: the write that carries a new search drops the cursor). */
  debouncedSearch: string;
  /** Live funnel selection — what the headers draw as ticked, so a tick lands instantly. */
  selections: UserSelections;
  onSelectionsChange: (next: UserSelections) => void;
  /** A refetch is in flight and the rows on screen are the previous result. */
  isPending: boolean;
  /** No user at all (not a search or funnel miss) — the view drops its toolbar. */
  onEmptyChange: (isEmpty: boolean) => void;
  stickyHeaderOffset: string;
  /** The phone's filter window: whether it is open (its button sits in the view's toolbar), and how it closes. */
  filtersWindow: { open: boolean; onClose: () => void };
  /** The list's position in the URL, under the view's prefix (`users` in a customer's tab, none on `/users`). */
  position: PagedListPosition;
}

const UNREAD_FILTER_OPTIONS: UserFilterOptions = { customers: [], statuses: [], licenses: [] };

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
    return <UsersRows {...props} rows={NO_ITEMS} totalCount={0} filterOptions={UNREAD_FILTER_OPTIONS} {...controls} />;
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
  const queryData = useLazyLoadQuery<DirectoryUsersTableQueryType>(directoryUsersTableQuery, variables, {
    fetchPolicy: 'store-and-network',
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
      rows={rows}
      totalCount={totalCount}
      filterOptions={filterOptions}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}

export interface UsersRowsProps {
  /** The customer whose users these are (its Users tab); absent on the global Users page. */
  organizationId?: string;
  /** The funnels' narrowing as the query sends it: null when nothing is ticked. */
  backendFilters: object | null;
  /** Deferred — the URL's search. */
  debouncedSearch: string;
  /** Live funnel selection — what the headers draw as ticked. */
  selections: UserSelections;
  onSelectionsChange: (next: UserSelections) => void;
  /** A refetch is in flight and the rows on screen are the previous result. */
  isPending: boolean;
  /** No user at all (not a search or funnel miss) — the view drops its toolbar. */
  onEmptyChange: (isEmpty: boolean) => void;
  stickyHeaderOffset: string;
  filtersWindow: { open: boolean; onClose: () => void };
  /** The profiles list (`client-identity`): the Phone column and its own saved layout. */
  profiles?: boolean;
  rows: readonly UserRow[];
  /** The server's total for the search and the funnels, not the rows on the page. */
  totalCount: number;
  filterOptions: UserFilterOptions;
  /** The First · Prev · Next pager (`usePagedTable`); `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  /** The auto-refresh picker above the table (`usePagedTable`). */
  refresh?: AutoRefreshControlProps;
}

/** The table itself, from the rows it is handed: no query, so it also draws in a loading scope. */
export function UsersRows({
  rows,
  totalCount,
  filterOptions,
  pager,
  refresh,
  organizationId,
  backendFilters,
  debouncedSearch,
  selections,
  onSelectionsChange,
  isPending,
  onEmptyChange,
  stickyHeaderOffset,
  filtersWindow,
  profiles = false,
}: UsersRowsProps) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid(settingsKey(!!organizationId, profiles));
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(selections, onSelectionsChange);
  const placeholderRows = useMemo(() => (loading ? loadingPlaceholderRows<UserRow>(USERS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<UserRow>({
    data: placeholderRows ?? (rows as UserRow[]),
    columns: buildColumns(filterOptions, !!organizationId, profiles),
    getRowId,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  // A search or a funnel that finds nothing keeps the table; no user at all gets the page's empty state. An empty LATER
  // page (a cursor about to be dropped) keeps the table and its pager.
  const isFirstPage = pager?.isFirstPage ?? true;
  const showEmptyState =
    !loading && !debouncedSearch && !backendFilters && !isPending && isFirstPage && rows.length === 0;

  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    return (
      <EmptyState
        icon={<UsersIcon />}
        title="No users yet"
        description={
          organizationId
            ? // Figma 733:98943's empty frame.
              'This customer’s users will appear here.'
            : 'Users of your connected Microsoft 365 and Google Workspace tenants will be listed here.'
        }
      />
    );
  }

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={USERS_PAGE_SIZE}
        loadingCells={loading}
        stickyHeaderOffset={stickyHeaderOffset}
        itemName="result"
        totalCount={totalCount}
        isPending={isPending}
        emptyState={oneLineEmptyState(
          debouncedSearch
            ? `No users found matching "${debouncedSearch}". Try adjusting your search.`
            : 'No users match the selected filters. Try adjusting your filters.',
        )}
        rowHref={rowHref}
        pager={pager}
        refresh={refresh}
      />
      <FilterModal
        isOpen={filtersWindow.open}
        onClose={filtersWindow.onClose}
        filterGroups={filterGroups(filterOptions, !!organizationId)}
        currentFilters={{ ...selections }}
        onFilterChange={filters =>
          onSelectionsChange({
            customer: filters.customer ?? [],
            status: filters.status ?? [],
            license: filters.license ?? [],
          })
        }
      />
    </>
  );
}

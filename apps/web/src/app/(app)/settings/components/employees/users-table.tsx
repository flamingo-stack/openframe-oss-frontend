/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  type AutoRefreshControlProps,
  type ColumnDef,
  type DataTableSettings,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { usersTable_user$data, usersTable_user$key } from '@/__generated__/usersTable_user.graphql';
import { employeeDetailHref } from '@/app/(app)/settings/employees/routes';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { liveColumnMeta } from '@/app/components/shared';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { useRowDialog } from '@/app/components/shared/use-row-dialog';
import type { TableLayout } from '@/app/hooks/use-table-layout';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { rawIdOf } from '@/lib/relay-id';
import type { EmployeeFilterOptions, EmployeeSelections } from './employee-filters';
import { EmployeeRolesCell } from './employee-roles-cell';
import { EmployeeStatusCell, EmployeeStatusGridCell } from './employee-status-cell';
import { EmployeeUserCell, EmployeeUserGridCell } from './employee-user-cell';
import { EMPLOYEES_ACCESS_COLUMNS, EMPLOYEES_COLUMNS, USERS_PAGE_SIZE } from './employees-columns';
import { UserAccessCell, UserAccessGridCell } from './user-access-cell';
import { type UserAction, UserActionsCell } from './user-actions-cell';
import { UserDialog } from './user-dialog';

/**
 * The users table — one row per `User`. Plural: the listing hands over one page of
 * nodes and owns the query and the paging; this module owns what a row looks like.
 */
const usersTableFragment = graphql`
  fragment usersTable_user on User @relay(plural: true) {
    id
    ...employeeUserCell_user
    ...employeeRolesCell_user
    ...employeeStatusCell_user
    ...userAccessCell_user
    ...userActionsCell_user
    ...userDialog_user
  }
`;

type UserRow = usersTable_user$data[number];

// The employee page takes the raw id; the node id is the Relay global one.
const detailHref = (row: UserRow) => employeeDetailHref(rawIdOf(row.id));

/**
 * The grid table's settings: the gear's menu of columns, with the viewer's layout (hidden columns, their order,
 * resized widths) kept in the browser under this table's own key.
 */
const USERS_TABLE_SETTINGS: DataTableSettings = { storageKey: 'employees-users' };

const CUSTOMERS_COLUMN: ColumnDef<UserRow> = {
  id: EMPLOYEES_ACCESS_COLUMNS.customers.id,
  header: EMPLOYEES_ACCESS_COLUMNS.customers.header,
  cell: ({ row }: { row: Row<UserRow> }) => <UserAccessCell user={row.original} column="customers" />,
  size: 240,
  meta: liveColumnMeta(EMPLOYEES_ACCESS_COLUMNS.customers, {
    label: 'Customers',
    gridCell: ({ row }: { row: Row<UserRow> }) => <UserAccessGridCell user={row.original} column="customers" />,
  }),
};

/**
 * The columns. Each data column states what the grid layout reads beside the card layout's `meta.width`: a `size`
 * (its designed width), a `minSize` where the cell holds more than text, a one-line `gridCell` and a `label` for the
 * settings menu. `cell` is the card row's cell, and what a grid column without a `gridCell` draws.
 *
 * `onAction` is given while roles are drawn: the role goes by its name, with the customers after it, when the person
 * joined and the row's menu.
 */
function buildColumns(
  filterOptions: EmployeeFilterOptions,
  onAction: ((row: UserRow, action: UserAction) => void) | null,
): ColumnDef<UserRow>[] {
  const layout = onAction ? EMPLOYEES_ACCESS_COLUMNS : EMPLOYEES_COLUMNS;
  return [
    {
      id: EMPLOYEES_COLUMNS.user.id,
      header: EMPLOYEES_COLUMNS.user.header,
      cell: ({ row }: { row: Row<UserRow> }) => <EmployeeUserCell user={row.original} />,
      size: 360,
      minSize: GRID_MIN_WIDTH.media,
      meta: liveColumnMeta(layout.user, {
        label: 'User',
        gridCell: ({ row }: { row: Row<UserRow> }) => <EmployeeUserGridCell user={row.original} />,
      }),
    },
    {
      id: EMPLOYEES_COLUMNS.roles.id,
      header: EMPLOYEES_COLUMNS.roles.header,
      cell: ({ row }: { row: Row<UserRow> }) =>
        onAction ? <UserAccessCell user={row.original} column="role" /> : <EmployeeRolesCell user={row.original} />,
      size: 240,
      meta: liveColumnMeta(layout.roles, {
        label: 'Role',
        filter: { options: filterOptions.roles },
        gridCell: ({ row }: { row: Row<UserRow> }) =>
          onAction ? (
            <UserAccessGridCell user={row.original} column="role" />
          ) : (
            <EmployeeRolesCell user={row.original} />
          ),
      }),
    },
    ...(onAction ? [CUSTOMERS_COLUMN] : []),
    {
      id: EMPLOYEES_COLUMNS.status.id,
      header: EMPLOYEES_COLUMNS.status.header,
      cell: ({ row }: { row: Row<UserRow> }) => <EmployeeStatusCell user={row.original} joined={onAction !== null} />,
      size: onAction ? 280 : 200,
      meta: liveColumnMeta(layout.status, {
        label: 'Status',
        filter: { options: filterOptions.status },
        gridCell: ({ row }: { row: Row<UserRow> }) => (
          <EmployeeStatusGridCell user={row.original} joined={onAction !== null} />
        ),
      }),
    },
    ...(onAction ? [actionsColumn(onAction)] : []),
    {
      // The card row's open button, hidden below md as before; the grid's action column beside it, kept by hand
      // because `actionColumn()` would replace the card layout's `meta` (its `hideAt`).
      id: EMPLOYEES_COLUMNS.open.id,
      cell: ({ row }: { row: Row<UserRow> }) => (
        <OpenRowButton label="Open in new tab" onClick={openInNewTab(detailHref(row.original))} />
      ),
      // As `actionColumn()` states them: an action column is never sorted and never hidden.
      enableSorting: false,
      enableHiding: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(EMPLOYEES_COLUMNS.open, {
        gridKind: 'action',
        gridCell: ({ row }: { row: Row<UserRow> }) => (
          <OpenRowButton grid label="Open in new tab" onClick={openInNewTab(detailHref(row.original))} />
        ),
      }),
    },
  ];
}

/** The row's menu, kept by hand as the open column below is. */
function actionsColumn(onAction: (row: UserRow, action: UserAction) => void): ColumnDef<UserRow> {
  return {
    id: EMPLOYEES_COLUMNS.actions.id,
    cell: ({ row }: { row: Row<UserRow> }) => (
      <UserActionsCell user={row.original} onAction={action => onAction(row.original, action)} />
    ),
    enableSorting: false,
    enableHiding: false,
    size: GRID_ACTION_COLUMN_SIZE,
    meta: liveColumnMeta(EMPLOYEES_COLUMNS.actions, { gridKind: 'action' }),
  };
}

const getRowId = (row: UserRow) => row.id;

// The description is always given: without one the table adds its own
// "Try adjusting your search or filters" under the title.
function emptyState(search: string, isFiltered: boolean) {
  if (search) return { title: `No users found matching "${search}"`, description: 'Try adjusting your search.' };
  if (isFiltered) return { title: 'No users match the selected filters', description: 'Try adjusting your filters.' };
  return oneLineEmptyState('No users found');
}

interface UsersTableProps {
  /** The page on screen. */
  rows: usersTable_user$key;
  /** The server's total for the current search and funnels, not the rows fetched so far. */
  totalCount: number;
  search: string;
  /** A funnel is ticked: an empty table says so instead of "no users". */
  isFiltered: boolean;
  filterOptions: EmployeeFilterOptions;
  selections: EmployeeSelections;
  onSelectionsChange: (next: EmployeeSelections) => void;
  /** A refetch is in flight: dims the stale rows. */
  isPending: boolean;
  /** The First · Prev · Next footer (`usePagedTable`); `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  /** The auto-refresh picker above the table (`usePagedTable`). */
  refresh?: AutoRefreshControlProps;
  /** Card rows, or the grid table where the app's table flag is on. */
  layout: TableLayout;
  /** Roles are drawn (`useRolesGate`): the access columns and the row's menu. */
  rolesDrawn: boolean;
}

/** The table itself, from the rows it is handed: no query, so it also draws in a loading scope. */
export function UsersTable({
  rows: rowRefs,
  totalCount,
  search,
  isFiltered,
  filterOptions,
  selections,
  onSelectionsChange,
  isPending,
  pager,
  refresh,
  layout,
  rolesDrawn,
}: UsersTableProps) {
  const loading = useLoadingScope();
  const rows = useFragment(usersTableFragment, rowRefs);
  const { dialog, open: openDialog, close: closeDialog } = useRowDialog<UserRow, UserAction>();
  // The funnels filter on the server: the table only keeps their state.
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(selections, onSelectionsChange);
  // While the page is read the table holds one page of placeholder rows, drawn with their real cells.
  const placeholderRows = useMemo(() => (loading ? loadingPlaceholderRows<UserRow>(USERS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<UserRow>({
    // The fragment reads back a readonly page; the table only ever reads it too.
    data: placeholderRows ?? (rows as UserRow[]),
    columns: buildColumns(filterOptions, rolesDrawn ? openDialog : null),
    getRowId,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <>
      <LiveTable
        table={table}
        pageSize={USERS_PAGE_SIZE}
        loadingCells={loading}
        // Card rows do not read the settings.
        layout={layout}
        settings={USERS_TABLE_SETTINGS}
        itemName="result"
        totalCount={totalCount}
        isPending={isPending}
        emptyState={emptyState(search, isFiltered)}
        rowHref={detailHref}
        pager={pager}
        refresh={refresh}
      />
      {/* Outside the table: a row that leaves the page still animates its dialog out. */}
      {dialog && <UserDialog user={dialog.row} kind={dialog.kind} isOpen={dialog.isOpen} onClose={closeDialog} />}
    </>
  );
}

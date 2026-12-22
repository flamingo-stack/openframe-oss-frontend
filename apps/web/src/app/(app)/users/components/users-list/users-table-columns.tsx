'use client';

import {
  type ActionRequirement,
  Button,
  type ColumnDef,
  type DataTableFilterOption,
  type FilterGroup,
  GRID_MIN_WIDTH,
  type Row,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { liveColumnMeta } from '@/app/components/shared';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { multiSelectFilterFn } from '@/lib/table-filters';
import { THIS_IS_A_PERSON_LABEL } from './use-mark-account-as-person';
import type { UserFilterOptions } from './use-user-filters';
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
  LEFT_OUT_ACTION_COLUMN,
  PHONE_COLUMN,
  USER_COLUMNS,
} from './users-columns';

/** This is a person on the Left out list: the rows whose decision is on its way, and the decision itself. */
export interface LeftOutAction {
  /** The directory accounts being made a person; each of those rows waits, the others stay open. */
  markingIds: ReadonlySet<string>;
  onMark: (row: UserRow) => void;
  /** What marking needs (Manage on Cloud tenants, RBAC): unmet, every row's button is disabled with the reason. */
  requires?: ActionRequirement;
}

/** The row's button; the row itself still opens the account (`data-no-row-click` keeps a click on the button here). */
function ThisIsAPersonCell({ row, action }: { row: UserRow; action: LeftOutAction }) {
  const marking = !!row.directoryAccountId && action.markingIds.has(row.directoryAccountId);
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <RequirementTooltip requires={action.requires}>
        <Button
          variant="outline"
          size="small"
          loading={marking}
          disabled={!row.directoryAccountId || marking || isUnmet(action.requires)}
          aria-label={row.name ? `${THIS_IS_A_PERSON_LABEL}: ${row.name}` : THIS_IS_A_PERSON_LABEL}
          onClick={() => action.onMark(row)}
        >
          {THIS_IS_A_PERSON_LABEL}
        </Button>
      </RequirementTooltip>
    </div>
  );
}

function leftOutActionColumn(action: LeftOutAction): ColumnDef<UserRow> {
  const cell = ({ row }: { row: Row<UserRow> }) => <ThisIsAPersonCell row={row.original} action={action} />;
  return {
    id: LEFT_OUT_ACTION_COLUMN.id,
    cell,
    enableSorting: false,
    enableHiding: false,
    size: 180,
    meta: liveColumnMeta(LEFT_OUT_ACTION_COLUMN, { gridCell: cell }),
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
 * (`withPhone`) adds Phone after Status, and its Left out list (`leftOut`) This is a person before the open column.
 *
 * Each data column also states what the grid layout reads: a `size` (its designed width) and a one-line `gridCell`
 * where the card cell has a second line. A column without a `gridCell` is one line already.
 */
export function buildColumns(
  options: UserFilterOptions,
  customerScoped: boolean,
  withPhone = false,
  leftOut: LeftOutAction | null = null,
): ColumnDef<UserRow>[] {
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
    ...(leftOut ? [leftOutActionColumn(leftOut)] : []),
    // A person no account explains has nothing to open: no button, in either layout.
    openRowColumn<UserRow>(layout.open, row =>
      row.href ? { label: `Open ${row.name ?? 'user'} in new tab`, href: row.href } : null,
    ),
  ];
}

/** The phone's filter window (Figma 907:31981): the funnels the column headers carry from `content-md` up. */
export function filterGroups(options: UserFilterOptions, customerScoped: boolean): FilterGroup[] {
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

'use client';

import {
  type ColumnDef,
  type DataTableFilterOption,
  type FilterGroup,
  GRID_MIN_WIDTH,
  type Row,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta } from '@/app/components/shared';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { multiSelectFilterFn } from '@/lib/table-filters';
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
import { CUSTOMER_PHONE_COLUMN, CUSTOMER_USER_COLUMNS, PHONE_COLUMN, USER_COLUMNS } from './users-columns';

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
export function buildColumns(
  options: UserFilterOptions,
  customerScoped: boolean,
  withPhone = false,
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

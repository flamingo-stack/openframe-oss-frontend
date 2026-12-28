'use client';

import {
  type ActionRequirement,
  type ActionsMenuGroup,
  type ColumnDef,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  type Row,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { RowMenuCell } from '@/app/(app)/monitoring/checks/components/row-menu-cell';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { multiSelectFilterFn } from '@/lib/table-filters';
import {
  ProfileCustomersCell,
  ProfileFactCell,
  type ProfileListRow,
  ProfileNamesCell,
  ProfileStatusCell,
  ProfileStatusGridCell,
  ProfileUserCell,
  ProfileUserGridCell,
} from './profile-list-cells';
import { MARK_AS_PERSON_LABEL } from './use-mark-account-as-person';
import type { UserFilterOptions } from './use-user-filters';
import { CUSTOMER_USER_COLUMNS, USER_COLUMNS } from './users-columns';

type ProfileCell = { row: Row<ProfileListRow> };

/** Mark as a Person on the Left out list: the rows whose decision is on its way, and the decision itself. */
export interface MarkAsPersonAction {
  /** The directory accounts being made a person; each of those rows waits, the others stay open. */
  markingIds: ReadonlySet<string>;
  onMark: (directoryAccountId: string) => void;
  /** What marking needs (Manage on Cloud tenants, RBAC): unmet, the item is disabled with the reason. */
  requires?: ActionRequirement;
}

export interface ProfileColumnsConfig {
  options: UserFilterOptions;
  /** A customer's Users tab: no Customer column, and Licences has the filter. */
  customerScoped: boolean;
  /** The app's grid layout; the card rows otherwise, where the address is under the name. */
  grid: boolean;
  /** Every row's status is a wide one: a Left out tag with its reason, or a Deprovisioned tag. */
  wideStatus: boolean;
  /** The Left out list's row menu; null on the people, whose rows have the open button. */
  markAsPerson: MarkAsPersonAction | null;
}

/**
 * Column layout of the profiles list (Figma "IAM" 1.1, 2.1). In the card rows the facts drop out as the width shrinks,
 * and the name, the address and the status stay.
 */
const COLUMNS = {
  user: { id: USER_COLUMNS.user.id, header: 'User', width: 'flex-[2] min-w-0' },
  // The grid only.
  email: { id: 'email', header: 'Email', width: 'flex-[2] min-w-0' },
  phone: { id: 'phone', header: 'Phone', width: 'flex-1 min-w-0', hideAt: 'lg' },
  customer: { id: USER_COLUMNS.customer.id, header: 'Customer', width: 'flex-1 min-w-0', hideAt: 'md' },
  status: USER_COLUMNS.status,
  devices: { id: USER_COLUMNS.devices.id, header: 'Devices', width: 'flex-1 min-w-0', hideAt: 'lg' },
  license: { id: CUSTOMER_USER_COLUMNS.license.id, header: 'Licences', width: 'flex-1 min-w-0', hideAt: 'lg' },
  menu: { id: 'menu', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

function MarkAsPersonMenu({ row, action, grid }: { row: ProfileListRow; action: MarkAsPersonAction; grid: boolean }) {
  const loading = useLoadingScope();
  const { directoryAccountId } = row;
  if (loading || !directoryAccountId) return <RowMenuCell grid={grid} loading />;
  const groups: ActionsMenuGroup[] = [
    {
      requires: action.requires,
      items: [
        {
          id: 'mark-as-person',
          label: MARK_AS_PERSON_LABEL,
          disabled: action.markingIds.has(directoryAccountId),
          onClick: () => action.onMark(directoryAccountId),
        },
      ],
    },
  ];
  return <RowMenuCell grid={grid} groups={groups} />;
}

function menuColumn(action: MarkAsPersonAction): ColumnDef<ProfileListRow> {
  return {
    id: COLUMNS.menu.id,
    cell: ({ row }: ProfileCell) => <MarkAsPersonMenu row={row.original} action={action} grid={false} />,
    enableSorting: false,
    enableHiding: false,
    size: GRID_ACTION_COLUMN_SIZE,
    meta: liveColumnMeta(COLUMNS.menu, {
      gridKind: 'action',
      gridCell: ({ row }: ProfileCell) => <MarkAsPersonMenu row={row.original} action={action} grid />,
    }),
  };
}

const openColumn = openRowColumn<ProfileListRow>(USER_COLUMNS.open, row => ({
  label: `Open ${row.name ?? 'user'} in new tab`,
  href: row.href,
}));

/** The columns of the profiles list, one line each in the grid; the widths are the design's. */
export function profileColumns(config: ProfileColumnsConfig): ColumnDef<ProfileListRow>[] {
  const { options, customerScoped, grid, wideStatus, markAsPerson } = config;
  const fact = (
    column: TableSkeletonColumn,
    size: number,
    cell: (row: ProfileListRow) => ReactNode,
  ): ColumnDef<ProfileListRow> => ({
    id: column.id,
    header: column.header,
    cell: ({ row }: ProfileCell) => cell(row.original),
    enableSorting: false,
    size,
    meta: liveColumnMeta(column),
  });
  return [
    {
      id: COLUMNS.user.id,
      header: COLUMNS.user.header,
      cell: ({ row }: ProfileCell) => <ProfileUserCell row={row.original} />,
      enableSorting: false,
      size: 210,
      minSize: GRID_MIN_WIDTH.media,
      meta: liveColumnMeta(COLUMNS.user, {
        gridCell: ({ row }: ProfileCell) => <ProfileUserGridCell row={row.original} />,
      }),
    },
    ...(grid ? [fact(COLUMNS.email, customerScoped ? 180 : 170, row => <ProfileFactCell value={row.email} />)] : []),
    fact(COLUMNS.phone, 165, row => <ProfileFactCell value={row.phone} tone="secondary" />),
    ...(customerScoped
      ? []
      : [
          {
            ...fact(COLUMNS.customer, 160, row => <ProfileCustomersCell row={row} />),
            filterFn: multiSelectFilterFn,
            meta: liveColumnMeta(COLUMNS.customer, { filter: { options: options.customers } }),
          },
        ]),
    {
      // The frame's 120 clips its own Suspended tag; Provisioned is the widest one here.
      ...fact(COLUMNS.status, wideStatus ? 220 : 140, row => <ProfileStatusCell row={row} />),
      filterFn: multiSelectFilterFn,
      meta: liveColumnMeta(COLUMNS.status, {
        filter: { options: options.statuses },
        gridCell: ({ row }: ProfileCell) => <ProfileStatusGridCell row={row.original} />,
      }),
    },
    fact(COLUMNS.devices, 150, row => <ProfileNamesCell names={row.devices} />),
    {
      ...fact(COLUMNS.license, 160, row => <ProfileNamesCell names={row.licenses} />),
      ...(customerScoped && {
        filterFn: multiSelectFilterFn,
        meta: liveColumnMeta(COLUMNS.license, { filter: { options: options.licenses } }),
      }),
    },
    markAsPerson ? menuColumn(markAsPerson) : openColumn,
  ];
}

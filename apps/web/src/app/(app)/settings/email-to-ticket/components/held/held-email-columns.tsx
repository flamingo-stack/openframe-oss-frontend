'use client';

import { actionColumn, type ColumnDef, type Row } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta } from '@/app/components/shared';
import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { multiSelectFilterFn } from '@/lib/table-filters';
import { HELD_REASON_FILTER_OPTIONS } from '../../utils/held-email-presentation';
import {
  HeldDiscardGridAction,
  type HeldEmailActions,
  HeldEmailActionsCell,
  HeldEmailCell,
  HeldEmailGridCell,
  HeldMailboxCell,
  HeldMailboxGridCell,
  HeldReleaseGridAction,
  HeldStatusCell,
  HeldStatusGridCell,
} from './held-email-cells';
import type { HeldEmailRow } from './held-email-row';

export const HELD_EMAIL_COLUMNS = {
  email: { id: 'email', header: 'Email', width: 'flex-1 min-w-0' },
  // The workspace's list only: a mailbox's own tab names its mailbox in the title.
  mailbox: { id: 'mailbox', header: 'Mailbox', width: 'flex-1 min-w-0', hideAt: 'md' },
  status: { id: 'status', header: 'Status', width: 'flex-none content-md:w-56 content-md:shrink-0' },
  actions: { id: 'actions', width: 'w-28 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** The grid's two action columns (Figma settings 6236-119813: Discard, then Create Ticket). */
const HELD_EMAIL_GRID_ACTIONS = { discard: 'discard', release: 'release' } as const;

type CellProps = { row: Row<HeldEmailRow> };

interface HeldEmailColumnsOptions extends HeldEmailActions {
  layout: 'cards' | 'grid';
  /** The workspace's list: the MAILBOX column. */
  withMailbox: boolean;
}

/**
 * The columns of a Tickets on Hold table (Figma settings 6236-119813): EMAIL, STATUS with the reason funnel (one
 * reason: the API filters by one), and Discard / Create Ticket, both behind `requires` (Tickets Manage, RBAC). The
 * workspace's list adds MAILBOX.
 */
export function heldEmailColumns({
  layout,
  withMailbox,
  onDiscard,
  onRelease,
  requires,
}: HeldEmailColumnsOptions): ColumnDef<HeldEmailRow>[] {
  // The card rows hold both buttons in one cell; the grid gives each action a column of its own.
  const actionColumns: ColumnDef<HeldEmailRow>[] =
    layout === 'grid'
      ? [
          actionColumn<HeldEmailRow>({
            id: HELD_EMAIL_GRID_ACTIONS.discard,
            cell: ({ row }) => <HeldDiscardGridAction row={row.original} onDiscard={onDiscard} requires={requires} />,
          }),
          actionColumn<HeldEmailRow>({
            id: HELD_EMAIL_GRID_ACTIONS.release,
            cell: ({ row }) => <HeldReleaseGridAction row={row.original} onRelease={onRelease} requires={requires} />,
          }),
        ]
      : [
          {
            id: HELD_EMAIL_COLUMNS.actions.id,
            cell: ({ row }: CellProps) => (
              <HeldEmailActionsCell
                row={row.original}
                onDiscard={onDiscard}
                onRelease={onRelease}
                requires={requires}
              />
            ),
            enableSorting: false,
            meta: liveColumnMeta(HELD_EMAIL_COLUMNS.actions),
          },
        ];

  const mailboxColumn: ColumnDef<HeldEmailRow>[] = withMailbox
    ? [
        {
          id: HELD_EMAIL_COLUMNS.mailbox.id,
          header: HELD_EMAIL_COLUMNS.mailbox.header,
          cell: ({ row }: CellProps) => <HeldMailboxCell row={row.original} />,
          enableSorting: false,
          size: 260,
          meta: liveColumnMeta(HELD_EMAIL_COLUMNS.mailbox, {
            gridCell: ({ row }: CellProps) => <HeldMailboxGridCell row={row.original} />,
          }),
        },
      ]
    : [];

  return [
    {
      id: HELD_EMAIL_COLUMNS.email.id,
      header: HELD_EMAIL_COLUMNS.email.header,
      cell: ({ row }: CellProps) => <HeldEmailCell row={row.original} />,
      enableSorting: false,
      size: 440,
      meta: liveColumnMeta(HELD_EMAIL_COLUMNS.email, {
        gridCell: ({ row }: CellProps) => <HeldEmailGridCell row={row.original} />,
      }),
    },
    ...mailboxColumn,
    {
      id: HELD_EMAIL_COLUMNS.status.id,
      header: HELD_EMAIL_COLUMNS.status.header,
      accessorFn: (row: HeldEmailRow) => row.reason,
      cell: ({ row }: CellProps) => <HeldStatusCell row={row.original} />,
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      size: 260,
      meta: liveColumnMeta(HELD_EMAIL_COLUMNS.status, {
        filter: { options: HELD_REASON_FILTER_OPTIONS, single: true },
        gridCell: ({ row }: CellProps) => <HeldStatusGridCell row={row.original} />,
      }),
    },
    ...actionColumns,
  ];
}

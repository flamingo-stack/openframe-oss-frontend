'use client';

import {
  type ColumnDef,
  type Row,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { FirstPlusCountCell } from '@/app/(app)/users/components/users-list/user-row-cells';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { type AccessChangeRow, accessChangeTime } from '../lib/access-change-row';

/**
 * The columns of Logs › Access changes, as the backend's row has them (CONTRACT.md 0.12 §2): Time, Action, Actor,
 * Person, Customers, Details. A tablet drops Details and Actor, a phone keeps the time, the action and the person.
 *
 * TODO(FE question #18, design): the frame and the columns of the Access changes tab are not drawn; these are working
 * widths in the Logs table's manner.
 */
export const ACCESS_CHANGES_COLUMNS = {
  // 200px, as the Logs table gives its time (the Log ID column): "15/12/2026 15:59" stays whole inside the padding.
  time: { id: 'time', header: 'Time', width: 'w-[200px] shrink-0 flex-none' },
  action: { id: 'action', header: 'Action', width: 'flex-1 min-w-0' },
  actor: { id: 'actor', header: 'Actor', width: 'flex-1 min-w-0', hideAt: 'lg' },
  person: { id: 'person', header: 'Person', width: 'flex-1 min-w-0' },
  customers: { id: 'customers', header: 'Customers', width: 'flex-1 min-w-0', hideAt: 'md' },
  details: { id: 'details', header: 'Details', width: 'flex-[2] min-w-0', hideAt: 'xl' },
} satisfies Record<string, TableSkeletonColumn>;

/** One line of text; while the row is read, its bar. */
function TextCell({ value }: { value: string | null | undefined }) {
  return <TruncateText loading={useLoadingScope()}>{value ?? EMPTY_VALUE}</TruncateText>;
}

type Cell = { row: Row<AccessChangeRow> };

/** The narrowest the Time column goes: a whole date and time, inside the cell's padding. */
const TIME_MIN_WIDTH = 180;

function textColumn(
  column: TableSkeletonColumn,
  size: number,
  value: (row: AccessChangeRow) => string | null | undefined,
): ColumnDef<AccessChangeRow> {
  return {
    id: column.id,
    header: column.header,
    cell: ({ row }: Cell) => <TextCell value={value(row.original)} />,
    enableSorting: false,
    size,
    meta: liveColumnMeta(column),
  };
}

export function accessChangesColumns(): ColumnDef<AccessChangeRow>[] {
  const { time, action, actor, person, customers, details } = ACCESS_CHANGES_COLUMNS;
  return [
    {
      ...textColumn(time, 200, row => {
        const at = accessChangeTime(row);
        return at ? formatDateTime(at) : null;
      }),
      // A narrow page shrinks the grid's columns toward their minimum; the time stays whole ("15/12/2026 15:59").
      minSize: TIME_MIN_WIDTH,
      enableHiding: false,
    },
    { ...textColumn(action, 240, row => row.actionLabel), enableHiding: false },
    textColumn(actor, 200, row => row.actorLabel),
    textColumn(person, 220, row => row.personName),
    {
      id: customers.id,
      header: customers.header,
      cell: ({ row }: Cell) => <FirstPlusCountCell names={row.original.customers} />,
      enableSorting: false,
      size: 220,
      meta: liveColumnMeta(customers),
    },
    textColumn(details, 360, row => row.details),
  ];
}

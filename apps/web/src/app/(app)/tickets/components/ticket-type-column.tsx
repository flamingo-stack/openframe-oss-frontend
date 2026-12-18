import {
  type ColumnDef,
  DataTable,
  type Row,
  Tag,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { knownValue } from '@/lib/exhaustive-map';
import { multiSelectFilterFn } from '@/lib/table-filters';
import { type Dialog, TICKET_TYPE, type TicketType } from '../types/dialog.types';
import type { StatusFilterOption } from './ticket-table-columns';
import { TICKET_COLUMNS } from './ticket-table-layout';

const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  [TICKET_TYPE.INCIDENT]: 'Incident',
  [TICKET_TYPE.SUPPORT_REQUEST]: 'Support Request',
};

const TICKET_TYPE_TAG_VARIANT = {
  [TICKET_TYPE.INCIDENT]: 'outline',
  [TICKET_TYPE.SUPPORT_REQUEST]: 'grey',
} as const satisfies Record<TicketType, string>;

/** The TYPE funnel's options: `id` and `value` are the same, as the dropdown emits ids. */
const TICKET_TYPE_FILTER_OPTIONS: StatusFilterOption[] = Object.values(TICKET_TYPE).map(type => ({
  id: type,
  value: type,
  label: TICKET_TYPE_LABELS[type],
}));

/**
 * The TYPE column (`Ticket.type`, read only): the customer's Tickets tab adds it after TICKET while `ticket-types` is
 * on, so it is not one of `getTicketTableColumns`. Its funnel is server-side like STATUS's: the caller controls the
 * column filter and sends the ticks as `TicketFilterInput.types`.
 */
export function getTicketTypeColumn(): ColumnDef<Dialog> {
  return {
    accessorKey: 'type',
    header: TICKET_COLUMNS.type.header,
    cell: ({ row }: { row: Row<Dialog> }) => <TicketTypeCell ticket={row.original} />,
    enableSorting: false,
    size: 180,
    filterFn: multiSelectFilterFn,
    meta: liveColumnMeta(TICKET_COLUMNS.type, {
      label: 'Type',
      gridCell: ({ row }: { row: Row<Dialog> }) => <TicketTypeCell ticket={row.original} grid />,
      filter: { options: TICKET_TYPE_FILTER_OPTIONS },
    }),
  };
}

/**
 * The ticket's type as a tag. While the row is read it has no type: the empty label draws the tag's own bar. A loaded
 * ticket always has one (the server answers SUPPORT_REQUEST for older tickets); one this build does not know is the
 * empty mark, never an empty tag frame.
 */
function TicketTypeCell({ ticket, grid = false }: { ticket: Dialog; grid?: boolean }) {
  const loading = useLoadingScope();
  const type = knownValue(TICKET_TYPE, ticket.type);
  const tag = type ? (
    <Tag label={TICKET_TYPE_LABELS[type]} variant={TICKET_TYPE_TAG_VARIANT[type]} />
  ) : loading ? (
    <Tag label="" />
  ) : null;
  if (grid) return tag ? <DataTable.Cell tag={tag} /> : <DataTable.Cell text={EMPTY_VALUE} />;
  return tag ?? <TruncateText>{EMPTY_VALUE}</TruncateText>;
}

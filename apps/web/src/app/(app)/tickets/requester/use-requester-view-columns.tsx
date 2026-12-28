'use client';

import {
  type ColumnDef,
  DataTable,
  getTicketStatusTag,
  LoadingWhen,
  type Row,
  resolveStatusTagProps,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatTicketFullTimestamp, formatTicketRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { ValueGridCell } from '@/app/components/shared/value-grid-cell';
import { EMPTY_VALUE } from '@/lib/empty-value';
import type { Dialog } from '../types/dialog.types';
import { howWeKnowShortLabel } from './requester-presentation';
import { useTicketRowRequesters } from './use-ticket-requester';

const REQUESTER_VIEW_COLUMNS = {
  ticket: { id: 'ticket', header: 'Ticket', width: 'flex-[2] min-w-0' },
  howWeKnow: { id: 'howWeKnow', header: 'How We Know', width: 'flex-1 min-w-0', hideAt: 'lg' },
  status: { id: 'status', header: 'Status', width: 'flex-none content-md:w-[160px] content-md:shrink-0' },
  created: { id: 'created', header: 'Created', width: 'w-40 shrink-0', hideAt: 'md' },
} satisfies Record<string, TableSkeletonColumn>;

type TicketCell = { row: Row<Dialog> };

/** "#1047 Depot printer prints blank pages"; empty for a ticket not read yet, so that its line is a bar. */
export function numberedTitle(ticket: {
  ticketNumber?: number | null;
  title?: string | null;
  createdAt?: string | null;
}) {
  if (!ticket.createdAt) return '';
  const number = ticket.ticketNumber != null ? `#${ticket.ticketNumber}` : '';
  return [number, ticket.title || 'Untitled Ticket'].filter(Boolean).join(' ');
}

const createdText = (ticket: Dialog) => (ticket.createdAt ? formatTicketRelativeTime(ticket.createdAt) : '');
const createdTitle = (ticket: Dialog) => (ticket.createdAt ? formatTicketFullTimestamp(ticket.createdAt) : undefined);

function statusText(ticket: Dialog): string {
  const { status, label } = resolveStatusTagProps(ticket);
  return label ?? (status ? getTicketStatusTag(status).label : '');
}

/** The number and the title; a phone, with no column for it, has the creation time under them. */
function NumberedTitleCell({ ticket }: { ticket: Dialog }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{numberedTitle(ticket)}</TruncateText>
      <div data-loading-optional className="min-w-0 content-md:hidden">
        <TruncateText variant="h6" tone="secondary">
          {createdText(ticket)}
        </TruncateText>
      </div>
    </div>
  );
}

/** How we know the person raised it, read beside the list: a bar until it is. */
function HowWeKnowCell({ label, grid = false }: { label: string | null; grid?: boolean }) {
  return (
    <LoadingWhen loading={label === null}>
      {grid ? <ValueGridCell value={label ?? ''} /> : <TruncateText>{label ?? ''}</TruncateText>}
    </LoadingWhen>
  );
}

/**
 * The columns of the tickets a person raised, on their page (Figma IAM, 3.3): who they are is the page, so the list
 * says how we know they raised each instead of naming a requester, a device or an assignee.
 */
export function useRequesterViewColumns(tickets: Dialog[]): ColumnDef<Dialog>[] {
  const { requesters, isLoading } = useTicketRowRequesters(
    tickets.map(ticket => ticket.id),
    { enabled: true },
  );
  // A ticket not read yet (a placeholder row) has no answer either.
  const howWeKnow = (ticket: Dialog) =>
    isLoading || !ticket.createdAt
      ? null
      : (howWeKnowShortLabel(requesters.get(ticket.id)?.requesterSource) ?? EMPTY_VALUE);
  return [
    {
      id: REQUESTER_VIEW_COLUMNS.ticket.id,
      header: REQUESTER_VIEW_COLUMNS.ticket.header,
      cell: ({ row }: TicketCell) => <NumberedTitleCell ticket={row.original} />,
      enableSorting: false,
      size: 330,
      meta: liveColumnMeta(REQUESTER_VIEW_COLUMNS.ticket, {
        gridCell: ({ row }: TicketCell) => <DataTable.Cell text={numberedTitle(row.original)} />,
      }),
    },
    {
      id: REQUESTER_VIEW_COLUMNS.howWeKnow.id,
      header: REQUESTER_VIEW_COLUMNS.howWeKnow.header,
      cell: ({ row }: TicketCell) => <HowWeKnowCell label={howWeKnow(row.original)} />,
      enableSorting: false,
      size: 220,
      meta: liveColumnMeta(REQUESTER_VIEW_COLUMNS.howWeKnow, {
        gridCell: ({ row }: TicketCell) => <HowWeKnowCell label={howWeKnow(row.original)} grid />,
      }),
    },
    {
      id: REQUESTER_VIEW_COLUMNS.status.id,
      header: REQUESTER_VIEW_COLUMNS.status.header,
      cell: ({ row }: TicketCell) => <TruncateText>{statusText(row.original)}</TruncateText>,
      enableSorting: false,
      size: 170,
      meta: liveColumnMeta(REQUESTER_VIEW_COLUMNS.status, {
        gridCell: ({ row }: TicketCell) => <ValueGridCell value={statusText(row.original)} />,
      }),
    },
    {
      id: REQUESTER_VIEW_COLUMNS.created.id,
      header: REQUESTER_VIEW_COLUMNS.created.header,
      cell: ({ row }: TicketCell) => (
        <div className="min-w-0" title={createdTitle(row.original)}>
          <TruncateText tone="secondary">{createdText(row.original)}</TruncateText>
        </div>
      ),
      enableSorting: false,
      size: 290,
      meta: liveColumnMeta(REQUESTER_VIEW_COLUMNS.created, {
        gridCell: ({ row }: TicketCell) => (
          <div className="flex min-w-0 flex-1" title={createdTitle(row.original)}>
            <ValueGridCell value={createdText(row.original)} tone="secondary" />
          </div>
        ),
      }),
    },
  ];
}

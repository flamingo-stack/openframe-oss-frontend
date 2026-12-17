'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ColumnDef,
  DataTable,
  type Row,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { TICKET_COLUMNS } from '../components/ticket-table-layout';
import type { Dialog } from '../types/dialog.types';
import { howWeKnowLabel, REQUESTER_UNKNOWN, requesterName } from './requester-presentation';
import type { TicketRowRequester } from './ticket-requester-query';
import { useTicketRowRequesters } from './use-ticket-requester';

/** What a row's requester cell reads: the name over how we know, or "Requester unknown". */
export function rowRequesterLines(requester: TicketRowRequester | undefined): { name: string; source: string | null } {
  if (!requester?.requesterPerson) return { name: REQUESTER_UNKNOWN, source: null };
  return { name: requesterName(requester.requesterPerson), source: howWeKnowLabel(requester.requesterSource) };
}

interface RequesterCellProps {
  ticket: Dialog;
  requesters: Map<string, TicketRowRequester>;
  loading: boolean;
}

/** The card row's cell: the name over how we know (F78); two bars while the row or its requester is read. */
function RequesterCell({ ticket, requesters, loading }: RequesterCellProps) {
  if (useLoadingScope() || loading) {
    return (
      <div className="flex min-w-0 flex-col justify-center gap-1">
        <TextLineSkeleton type="h4" className="w-3/4" />
        <TextLineSkeleton type="h6" className="w-1/2" />
      </div>
    );
  }
  const { name, source } = rowRequesterLines(requesters.get(ticket.id));
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText tone={source ? undefined : 'secondary'}>{name}</TruncateText>
      {source && (
        <TruncateText variant="h6" tone="secondary">
          {source}
        </TruncateText>
      )}
    </div>
  );
}

/** The grid's one-line form: the name, how we know beside it. */
function RequesterGridCell({ ticket, requesters, loading }: RequesterCellProps) {
  if (useLoadingScope() || loading) return <DataTable.Cell text="" />;
  const { name, source } = rowRequesterLines(requesters.get(ticket.id));
  return <DataTable.Cell text={name} secondary={source ?? undefined} />;
}

/**
 * The Requester column of a ticket table (17tkuw6e7w3, F78 "How we know on every ticket row"), for the rows on screen:
 * null while the client identity gate is off, so the table is as it was. The requesters are one read per page beside
 * the list's own (`useTicketRowRequesters`).
 */
export function useRequesterColumn(tickets: Dialog[]): ColumnDef<Dialog> | null {
  const enabled = useClientIdentityGate() === 'on';
  const { requesters, isLoading } = useTicketRowRequesters(
    tickets.map(ticket => ticket.id),
    { enabled },
  );
  if (!enabled) return null;
  return {
    id: TICKET_COLUMNS.requester.id,
    header: TICKET_COLUMNS.requester.header,
    cell: ({ row }: { row: Row<Dialog> }) => (
      <RequesterCell ticket={row.original} requesters={requesters} loading={isLoading} />
    ),
    enableSorting: false,
    size: 240,
    meta: liveColumnMeta(TICKET_COLUMNS.requester, {
      label: 'Requester',
      gridCell: ({ row }: { row: Row<Dialog> }) => (
        <RequesterGridCell ticket={row.original} requesters={requesters} loading={isLoading} />
      ),
    }),
  };
}

/** The table's columns with the Requester column after the ticket's own, when there is one. */
export function withRequesterColumn(
  columns: ColumnDef<Dialog>[],
  requesterColumn: ColumnDef<Dialog> | null,
): ColumnDef<Dialog>[] {
  if (!requesterColumn) return columns;
  return [columns[0], requesterColumn, ...columns.slice(1)];
}

'use client';

import type { ColumnDef, Row } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { TICKET_COLUMNS } from '../components/ticket-table-layout';
import type { Dialog } from '../types/dialog.types';
import { RequesterCell, RequesterGridCell } from './requester-cells';
import { useTicketRowRequesters } from './use-ticket-requester';

/**
 * The Requester column of a ticket table (17tkuw6e7w3, F78 "How we know on every ticket row"), for the rows on screen:
 * null once the client identity gate answered off, so the table is as it was; in its loading form while the gate is
 * still unanswered. The requesters are one read per page beside the list's own (`useTicketRowRequesters`).
 */
export function useRequesterColumn(tickets: Dialog[]): ColumnDef<Dialog> | null {
  const gate = useClientIdentityGate();
  const { requesters, isLoading: requestersLoading } = useTicketRowRequesters(
    tickets.map(ticket => ticket.id),
    { enabled: gate === 'on' },
  );
  if (gate === 'off') return null;
  const isLoading = gate === 'loading' || requestersLoading;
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

'use client';

import { SearchInput, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { routes } from '@/lib/routes';
import { getTicketTableColumns } from '../../../tickets/components/ticket-table-columns';
import { TICKET_COLUMNS } from '../../../tickets/components/ticket-table-layout';
import { getTicketTypeColumn } from '../../../tickets/components/ticket-type-column';
import { TicketsTabTable } from '../../../tickets/components/tickets-tab-table';
import { useTicketsQuery } from '../../../tickets/hooks/use-tickets-query';
import { useTicketsTabParams } from '../../../tickets/hooks/use-tickets-tab-params';
import { useRequesterColumn, withRequesterColumn } from '../../../tickets/requester/use-requester-column';

interface CustomerTicketsTabProps {
  organizationId: string;
}

/**
 * The customer's tickets, scoped on the server (`TicketFilterInput.organizationIds`): a ticket counts as the
 * customer's only through its own `organizationId`, not through the owning machine's current organization.
 *
 * The open tickets with the shared ticket columns, the Requester column under client identity, a search, the TYPE
 * funnel, the pager and New Ticket. The search, the types and the page live in the URL under the tab's prefix
 * (`ticketsSearch`, `ticketsType`, `ticketsCursor`, …). Archived tickets stay on the archive. No sort: the list keeps
 * the board order (`order ASC`), the order its cursors are issued under.
 */
export function CustomerTicketsTab({ organizationId }: CustomerTicketsTabProps) {
  const router = useRouter();
  // While the customer loads the tab is drawn in the page's loading scope (no id, nothing fetched).
  const scoped = useLoadingScope();
  // The TYPE column and its funnel (`Ticket.type`, `TicketFilterInput.types`): a backend without them refuses the whole
  // query, so while the flag is read the list waits, and with it off neither is sent.
  const typeGate = useFeatureFlagGate('ticket-types');
  const withType = typeGate === 'on';
  const waiting = scoped || !organizationId || typeGate === 'loading';
  // With the flag off a `ticketsType` left in the URL is ignored.
  const { search, setSearch, querySearch, types, setTypes, pager, prefix } = useTicketsTabParams({ typeFilter: true });

  const list = useTicketsQuery({
    archived: false,
    search: querySearch,
    organizationIds: [organizationId],
    types: withType ? types : undefined,
    withType,
    enabled: !waiting,
    pager,
    prefix,
  });

  const { isUserDeleted } = useUserStatusMap(list.dialogs.map(ticket => ticket.assignedTo));
  // The shared ticket columns state their own grid form (widths, one-line cells). With the type flag on TYPE follows
  // TICKET; client identity adds the Requester column after TICKET (none while its gate is off).
  const requesterColumn = useRequesterColumn(list.dialogs);
  const [title, ...rest] = getTicketTableColumns({ isArchived: false, isUserDeleted });

  return (
    <TicketsTabTable
      list={list}
      columns={withRequesterColumn(
        withType ? [title, getTicketTypeColumn(), ...rest] : [title, ...rest],
        requesterColumn,
      )}
      gridKey="customer-tickets"
      loading={waiting || list.isLoading}
      isFirstPage={pager.isFirstPage}
      empty="No tickets found for this customer."
      newTicket={{ label: 'New Ticket', onClick: () => router.push(routes.tickets.new()) }}
      filter={{
        toolbar: (
          <SearchInput value={search} onChange={setSearch} placeholder="Search for Tickets" showDropdown={false} />
        ),
        active: !!querySearch || (withType && types.length > 0),
        // The funnel's ticks are the URL's: a pick writes `ticketsType` and drops the cursor in the same write.
        column: withType ? singleColumnFilter(TICKET_COLUMNS.type.id, types, setTypes) : undefined,
      }}
    />
  );
}

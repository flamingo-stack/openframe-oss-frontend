'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { routes } from '@/lib/routes';
import { TicketsTabTable } from '../../../tickets/components/tickets-tab-table';

interface CustomerTicketsTabProps {
  organizationId: string;
}

/**
 * The customer's tickets, scoped on the server (`TicketFilterInput.organizationIds`): a ticket counts as the
 * customer's only through its own `organizationId`, not through the owning machine's current organization.
 */
export function CustomerTicketsTab({ organizationId }: CustomerTicketsTabProps) {
  const router = useRouter();
  // While the customer loads the tab is drawn in the page's loading scope (no id, nothing fetched).
  const scoped = useLoadingScope();

  return (
    <TicketsTabTable
      scope={{ organizationIds: [organizationId] }}
      gridKey="customer-tickets"
      emptyText="No tickets found for this customer."
      newTicket={{ label: 'New Ticket', onClick: () => router.push(routes.tickets.new()) }}
      waiting={scoped || !organizationId}
      typeFilter
    />
  );
}

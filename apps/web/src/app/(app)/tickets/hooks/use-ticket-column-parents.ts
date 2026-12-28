'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { customerColumnParents } from '@/app/components/shared/customer-column-parents';
import { useCustomerOrigin } from '@/app/components/shared/customer-origin';
import { routes } from '@/lib/routes';
import type { Dialog } from '../types/dialog.types';

type TicketCustomer = Pick<Dialog, 'organizationId' | 'organizationName'>;

/**
 * The level a ticket sits under in its column header's breadcrumbs (CU-17tkuw6gf7m): its customer, leading to the
 * customer's Tickets tab ("Tickets / <customer> / <ticket>"), when the ticket was opened over that customer's page;
 * none from anywhere else (CU-17tkuw6gty9).
 */
export function useTicketColumnParents(
  ticketId: string,
  ticket: TicketCustomer | null | undefined,
  loading: boolean,
): void {
  const origin = useCustomerOrigin(routes.tickets.dialog(ticketId));
  useColumnParents(
    customerColumnParents(
      { organizationId: ticket?.organizationId, name: ticket?.organizationName, tab: 'tickets' },
      loading,
      origin,
    ),
  );
}

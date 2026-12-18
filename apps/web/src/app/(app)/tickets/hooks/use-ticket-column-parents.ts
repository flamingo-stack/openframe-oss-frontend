'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { customerColumnParents } from '@/app/components/shared/customer-column-parents';
import type { Dialog } from '../types/dialog.types';

type TicketCustomer = Pick<Dialog, 'organizationId' | 'organizationName'>;

/**
 * The level a ticket sits under in its column header's breadcrumbs (CU-17tkuw6gf7m): its customer, leading to the
 * customer's Tickets tab ("Tickets / <customer> / <ticket>").
 */
export function useTicketColumnParents(ticket: TicketCustomer | null | undefined, loading: boolean): void {
  useColumnParents(
    customerColumnParents(
      { organizationId: ticket?.organizationId, name: ticket?.organizationName, tab: 'tickets' },
      loading,
    ),
  );
}

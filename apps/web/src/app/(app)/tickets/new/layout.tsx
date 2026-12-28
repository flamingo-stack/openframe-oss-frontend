import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): the ticket form (`/tickets/new`, and `?edit=` for an existing ticket) only creates or changes a
 * ticket, so it needs Manage on Tickets (`AreaGate`).
 */
export default function NewTicketLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TICKETS_MANAGE">{children}</AreaGate>;
}

import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): every control on the ticket statuses page changes them (the backend checks Manage on Tickets),
 * so the page needs Manage on Tickets (`AreaGate`).
 */
export default function TicketStatusesLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TICKETS_MANAGE">{children}</AreaGate>;
}

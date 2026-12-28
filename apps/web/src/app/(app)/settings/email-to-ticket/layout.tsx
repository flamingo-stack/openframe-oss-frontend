import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the Email to ticket pages (mailbox setup belongs to Tickets) need View on Tickets; anyone else sees an access message (`AreaGate`). */
export default function SettingsEmailToTicketLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TICKETS_VIEW">{children}</AreaGate>;
}

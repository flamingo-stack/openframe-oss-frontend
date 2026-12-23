import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): Edit Mailbox only changes the mailbox (its send-only sign-in, defaults and Block list), so the
 * page needs Manage on Tickets. Without it the link shows the read-only message and no form is mounted.
 */
export default function EditMailboxLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TICKETS_MANAGE">{children}</AreaGate>;
}

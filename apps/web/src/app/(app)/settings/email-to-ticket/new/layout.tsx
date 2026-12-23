import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): the page only connects a mailbox, so it needs Manage on Tickets. Without it the link shows the
 * read-only message and no form is mounted.
 */
export default function NewMailboxLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TICKETS_MANAGE">{children}</AreaGate>;
}

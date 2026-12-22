import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): connecting a mailbox only changes it, and the backend keeps mailboxes in Settings: the page
 * needs Settings Manage. Without it the link shows the read-only message and no form is mounted.
 */
export default function NewMailboxLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SETTINGS_MANAGE">{children}</AreaGate>;
}

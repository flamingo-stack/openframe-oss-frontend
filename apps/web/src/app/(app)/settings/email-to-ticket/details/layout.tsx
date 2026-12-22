import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): a mailbox's page reads the mailbox, which the backend keeps in Settings (Settings View), inside
 * the Email to ticket pages' own Tickets View gate. Without it the page shows the access message rather than a refused
 * read.
 */
export default function MailboxDetailsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SETTINGS_VIEW">{children}</AreaGate>;
}

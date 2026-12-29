import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { EveryCustomerGate } from '@/app/components/access/every-customer-gate';
import { routes } from '@/lib/routes';

/**
 * RBAC (CU-17tkuw6b73x): the page only connects a mailbox, so it needs Manage on Tickets. Without it the link shows the
 * read-only message and no form is mounted. A mailbox has no Default Customer until it is saved, so it takes every
 * customer's emails: the backend connects one only for a person with every customer (CU-17tkuw6b742).
 */
export default function NewMailboxLayout({ children }: { children: ReactNode }) {
  return (
    <AreaGate permission="TICKETS_MANAGE">
      <EveryCustomerGate
        subject="A new mailbox"
        back={{ label: 'Back to mailboxes', href: routes.settings.emailToTicket.list }}
      >
        {children}
      </EveryCustomerGate>
    </AreaGate>
  );
}

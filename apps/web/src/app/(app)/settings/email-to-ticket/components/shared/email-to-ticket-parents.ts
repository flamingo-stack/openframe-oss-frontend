import type { ColumnParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';

/** The list page's title (`/settings/email-to-ticket`). */
export const EMAIL_TO_TICKET_TITLE = 'Email to ticket';

/**
 * The level every other Email to ticket page (held emails, a mailbox's new, details and edit pages) sits under in the
 * header's breadcrumbs (CU-17tkuw6dnq7): the list, under its own title.
 */
export const EMAIL_TO_TICKET_PARENTS: readonly ColumnParent[] = [
  { label: EMAIL_TO_TICKET_TITLE, href: routes.settings.emailToTicket.list },
];

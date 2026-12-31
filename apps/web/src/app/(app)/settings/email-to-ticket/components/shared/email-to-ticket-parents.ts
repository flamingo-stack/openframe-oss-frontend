import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';

/** The list page's title (`/settings/email-to-ticket`). */
export const EMAIL_TO_TICKET_TITLE = 'Email to ticket';

/**
 * The level every other Email to ticket page (held emails, a mailbox's new, details and edit pages) sits under in the
 * header's breadcrumbs (CU-17tkuw6dnq7): the list, under its own title.
 */
export const EMAIL_TO_TICKET_PARENTS: readonly PageBreadcrumbParent[] = [
  { label: EMAIL_TO_TICKET_TITLE, href: routes.settings.emailToTicket.list },
];

/**
 * A mailbox as the level of a page under it (Edit: "Settings / Email to ticket / <address> / Edit Mailbox",
 * CU-17tkuw6e71m), named as its details page titles it and linking there. A bar while the mailbox is read
 * (`supportAddress` undefined).
 */
export function mailboxColumnParent(id: string, supportAddress?: string): PageBreadcrumbParent {
  const href = routes.settings.emailToTicket.details(id);
  if (supportAddress === undefined) return { label: '', href, loading: true };
  return { label: supportAddress, href };
}

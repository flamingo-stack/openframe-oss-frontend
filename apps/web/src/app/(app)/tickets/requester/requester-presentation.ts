import type { InfoSectionRow } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { phoneTypeLabel } from '@/app/(app)/users/utils/profile-presentation';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { routes } from '@/lib/routes';
import { formatTicketRef } from '../utils/ticket-ref';
import type {
  RequesterOpenTicket,
  RequesterSource,
  RequesterUserError,
  TicketRequester,
  TicketRequesterPerson,
} from './ticket-requester-query';

/** What a ticket with no requester reads (F127): the device and the customer stay in Ticket Details, as today. */
export const REQUESTER_UNKNOWN = 'Requester unknown';

/** Who linked the requester to the ticket, on the ticket page: a technician's pick, or the email the ticket came from. */
const LINKED_BY: Record<RequesterSource, string> = {
  TECHNICIAN_PICK: 'Technician',
  EMAIL_SENDER: 'Email',
};

const HOW_WE_KNOW: Record<RequesterSource, string> = {
  TECHNICIAN_PICK: 'Picked by a technician',
  EMAIL_SENDER: 'Matched from the email sender',
};

/**
 * The line under a name in a list's Requester column (F78): picked by a technician, or matched from the email sender.
 * Longer than the ticket page's "Linked By": "Technician" alone under a name reads as the person's role. Null when the
 * ticket has none.
 */
export function howWeKnowLabel(source: RequesterSource | null | undefined): string | null {
  return source ? (HOW_WE_KNOW[source] ?? null) : null;
}

const HOW_WE_KNOW_SHORT: Record<RequesterSource, string> = {
  TECHNICIAN_PICK: 'Picked by technician',
  EMAIL_SENDER: 'Email sender',
};

/** How We Know as a column of its own, on the person's page (Figma IAM, 3.3). */
export function howWeKnowShortLabel(source: RequesterSource | null | undefined): string | null {
  return source ? (HOW_WE_KNOW_SHORT[source] ?? null) : null;
}

/** The requester's name; a removed contact keeps the name stored on the ticket (A20). */
export function requesterName(person: Pick<TicketRequesterPerson, 'displayName'> | null | undefined): string {
  return person?.displayName?.trim() || REQUESTER_UNKNOWN;
}

/**
 * A removed contact (A20): the profile is gone, the ticket keeps the last name and the first phone. It has no user page
 * to open.
 */
export function isRemovedContact(person: Pick<TicketRequesterPerson, 'profileId'> | null | undefined): boolean {
  return !!person && !person.profileId;
}

/**
 * The Requester section's rows (Figma 8.3): name, job title, email, each phone by its type, who linked them, and the
 * numbers of the person's other open tickets. Last sign-in waits for Phase 2 (the spec keeps it empty until then), so it has no row.
 */
export function requesterRows(
  requester: TicketRequester,
  alsoOpen: { tickets: RequesterOpenTicket[]; more: number } | null,
): InfoSectionRow[] {
  const person = requester.requesterPerson;
  if (!person) return [{ id: 'requester-name', label: 'Name', value: { text: REQUESTER_UNKNOWN } }];
  const removed = isRemovedContact(person);
  const name = requesterName(person);
  const rows: InfoSectionRow[] = [
    {
      id: 'requester-name',
      label: 'Name',
      value: {
        text: name,
        imageFallback: name,
        href: person.profileId ? routes.users.details(person.profileId) : undefined,
      },
    },
  ];
  if (!removed) {
    rows.push({ id: 'requester-title', label: 'Job Title', value: { text: person.jobTitle?.trim() || EMPTY_VALUE } });
    rows.push({
      id: 'requester-email',
      label: 'Email',
      value: person.email ? { text: person.email, href: `mailto:${person.email}` } : { text: EMPTY_VALUE },
    });
  }
  person.phones.forEach((phone, index) => {
    rows.push({
      id: `requester-phone-${index}`,
      label: phone.type ? phoneTypeLabel(phone.type) : 'Phone',
      value: { text: phone.number, href: `tel:${phone.number.replace(/[^\d+]/g, '')}` },
    });
  });
  const linkedBy = requester.requesterSource && LINKED_BY[requester.requesterSource];
  if (linkedBy) rows.push({ id: 'requester-source', label: 'Linked By', value: { text: linkedBy } });
  if (removed) rows.push({ id: 'requester-removed', label: 'Profile', value: { text: 'Contact removed' } });
  if (alsoOpen && alsoOpen.tickets.length > 0) {
    alsoOpen.tickets.forEach((ticket, index) => {
      rows.push({
        id: `requester-also-open-${ticket.ticketId}`,
        label: index === 0 ? 'Also Open' : '',
        value: { text: alsoOpenLabel(ticket), href: routes.tickets.dialog(ticket.ticketId) },
      });
    });
    if (alsoOpen.more > 0 && person.profileId) {
      rows.push({
        id: 'requester-also-open-more',
        label: '',
        value: { text: `${alsoOpen.more} more`, href: routes.users.details(person.profileId, { tab: 'tickets' }) },
      });
    }
  }
  return rows;
}

/** The ticket's number; one without a number goes by its title. */
function alsoOpenLabel({ ticketNumber, title, ticketId }: RequesterOpenTicket): string {
  return formatTicketRef(ticketNumber == null ? { title } : { ticketNumber }, ticketId);
}

/**
 * The person's other open tickets, this one left out: at most `limit`, and how many more there are. `filteredCount`
 * counts this ticket too when it is open.
 */
export function otherOpenTickets(
  tickets: RequesterOpenTicket[],
  filteredCount: number,
  currentTicketId: string,
  limit: number,
): { tickets: RequesterOpenTicket[]; more: number } {
  const others = tickets.filter(ticket => ticket.ticketId !== currentTicketId);
  const total = filteredCount - (others.length < tickets.length ? 1 : 0);
  const shown = others.slice(0, limit);
  return { tickets: shown, more: Math.max(0, total - shown.length) };
}

const REFUSALS: Record<string, string> = {
  TICKET_REQUESTER_FORBIDDEN: 'Only a technician can set the requester.',
  TICKET_REQUESTER_DISABLED: 'Requesters are not turned on for this workspace yet.',
  TICKET_REQUESTER_NOT_FOUND: 'This person is no longer in the Users list. Pick someone else.',
  // One code for both reasons, so the text names both (Figma IAM, 10.1 has one for each).
  TICKET_REQUESTER_NOT_ELIGIBLE: "This person can't be a requester: they are deprovisioned or in Left out.",
  TICKET_REQUESTER_OTHER_CUSTOMER: "This person is not at the ticket's customer. Pick a person at this customer.",
};

/** Is this refusal about the requester (A8)? Then the form says it at the Requester field. */
export function isRequesterRefusal(error: Pick<RequesterUserError, 'code'> | null | undefined): boolean {
  return !!error?.code && error.code in REFUSALS;
}

/** What a requester refusal says (A8); any other refusal says the server's message. */
export function requesterRefusalMessage(error: RequesterUserError): string {
  return (error.code && REFUSALS[error.code]) || error.message;
}

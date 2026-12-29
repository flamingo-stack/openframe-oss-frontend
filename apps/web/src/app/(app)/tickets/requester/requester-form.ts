import type { TicketPrefill } from '@/lib/routes';
import { requesterName } from './requester-presentation';
import type { TicketRequesterPerson } from './ticket-requester-query';

/** A person the requester picker offers: the name, the line under it, and the customers they are at. */
export interface PersonOption {
  value: string;
  label: string;
  description?: string;
  customers: Array<{ organizationId: string; name: string }>;
}

/** Is the person at this customer? A person whose customers are not known (a prefill's label) is taken as not. */
export function isPersonAt(person: PersonOption, organizationId: string | null | undefined): boolean {
  return !!organizationId && person.customers.some(customer => customer.organizationId === organizationId);
}

/**
 * The requester once the customer changes: kept while the person is at the new customer, else cleared (the backend
 * refuses a requester outside the ticket's customer, A8). No customer keeps anyone (A7).
 */
export function requesterAfterCustomerChange(
  person: PersonOption | null,
  organizationId: string | null | undefined,
): PersonOption | null {
  if (!person || !organizationId) return person;
  return isPersonAt(person, organizationId) ? person : null;
}

/**
 * The customer a picked person brings to a ticket that has none yet: theirs when they are at exactly one, as the ticket
 * takes its customer from its device otherwise ("a ticket takes its customer from the device").
 */
export function customerOfPickedPerson(
  person: PersonOption | null,
  organizationId: string | null | undefined,
): { organizationId: string; name: string } | null {
  if (!person || organizationId || person.customers.length !== 1) return null;
  return person.customers[0];
}

/** The person a New ticket for this person starts with (the user page's Tickets tab). */
export function requesterOfPrefill(prefill: TicketPrefill | undefined): PersonOption | null {
  if (!prefill?.requesterId) return null;
  return {
    value: prefill.requesterId,
    label: prefill.requesterName || prefill.requesterId,
    customers: prefill.organizationId
      ? [{ organizationId: prefill.organizationId, name: prefill.organizationName ?? '' }]
      : [],
  };
}

/**
 * The requester a ticket has, as the field shows them. A removed contact (A20) has no profile any more, only the stored
 * name: the value stands for them on screen and is never sent, as the list cannot offer them.
 */
export function savedRequester(person: TicketRequesterPerson | null | undefined): PersonOption | null {
  if (!person) return null;
  return { value: person.profileId ?? 'removed-contact', label: requesterName(person), customers: [] };
}

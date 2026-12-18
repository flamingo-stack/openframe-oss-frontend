/**
 * New Ticket for this person (17tkuw6e7w3, prototype tab 2): the person is the requester, and their customer is the
 * ticket's when they are at exactly one; at two or more the technician picks it on the form.
 */
import { describe, expect, it, vi } from 'vitest';
import { newTicketPrefill } from './profile-tickets-tab';

vi.mock('react-relay', () => ({ graphql: () => ({}), useFragment: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe('newTicketPrefill', () => {
  it('carries the person and their only customer', () => {
    expect(
      newTicketPrefill({ id: 'p-1', displayName: 'Priya', customers: [{ organizationId: 'o-1', name: 'Acme' }] }),
    ).toEqual({ requesterId: 'p-1', requesterName: 'Priya', organizationId: 'o-1', organizationName: 'Acme' });
  });

  it('leaves the customer to the form when the person is at several, or none', () => {
    const several = newTicketPrefill({
      id: 'p-1',
      displayName: 'Priya',
      customers: [
        { organizationId: 'o-1', name: 'Acme' },
        { organizationId: 'o-2', name: 'Globex' },
      ],
    });
    expect(several.organizationId).toBeUndefined();
    expect(newTicketPrefill({ id: 'p-1', displayName: 'Priya', customers: [] }).organizationId).toBeUndefined();
  });
});

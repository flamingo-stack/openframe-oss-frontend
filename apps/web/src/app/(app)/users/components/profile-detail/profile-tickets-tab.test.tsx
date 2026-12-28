/**
 * New Ticket for this person (17tkuw6e7w3, prototype tab 2): the person is the requester, and their customer is the
 * ticket's when they are at exactly one; at two or more the technician picks it on the form. Not offered for a person
 * the backend refuses as a requester (17tkuw6hrej).
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { profileTicketsTab_profile$key } from '@/__generated__/profileTicketsTab_profile.graphql';
import type { TicketsTabTableProps } from '../../../tickets/components/tickets-tab-table';
import { newTicketPrefill, ProfileTicketsTab } from './profile-tickets-tab';

const seen = vi.hoisted(() => ({ table: null as TicketsTabTableProps | null }));

vi.mock('react-relay', () => ({ graphql: () => ({}), useFragment: (_fragment: unknown, ref: unknown) => ref }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../../tickets/components/tickets-tab-table', () => ({
  TicketsTabTable: (props: TicketsTabTableProps) => {
    seen.table = props;
    return null;
  },
}));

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

describe('ProfileTicketsTab', () => {
  const PRIYA = { id: 'p-1', displayName: 'Priya Raman', notAPerson: false, deprovisionedSince: null, customers: [] };

  function tableFor(profile: object): TicketsTabTableProps | null {
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<ProfileTicketsTab profile={profile as unknown as profileTicketsTab_profile$key} />));
    act(() => root.unmount());
    return seen.table;
  }

  it('says whose tickets they are, and that none are open', () => {
    expect(tableFor(PRIYA)).toMatchObject({
      scope: { requesterIds: ['p-1'] },
      subtitle: 'Tickets where Priya Raman is the requester.',
      empty: { title: 'No tickets', description: 'Priya Raman has no open tickets.' },
      newTicket: { label: 'New Ticket for Priya Raman' },
    });
  });

  it.each([
    ['deprovisioned', { ...PRIYA, deprovisionedSince: '2026-12-01T00:00:00Z' }],
    ['Not a person', { ...PRIYA, notAPerson: true }],
  ])('offers no New Ticket for a %s profile', (_case, profile) => {
    expect(tableFor(profile)?.newTicket).toBeUndefined();
  });
});

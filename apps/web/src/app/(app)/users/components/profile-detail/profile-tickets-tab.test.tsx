/**
 * The tickets a person raised (Figma "IAM 20261225", 3.3, 7.3, 11.5): their own columns, what an empty tab says, and New
 * Ticket with the person as the requester, for a person the backend takes as one.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { profileTicketsTab_profile$key } from '@/__generated__/profileTicketsTab_profile.graphql';
import type { TicketsTabTableProps } from '../../../tickets/components/tickets-tab-table';
import { newTicketPrefill, ProfileTicketsTab } from './profile-tickets-tab';

const seen = vi.hoisted(() => ({
  table: null as TicketsTabTableProps | null,
  /** What the list was asked with. */
  asked: null as Record<string, unknown> | null,
  error: null as string | null,
  refetch: vi.fn(),
  push: vi.fn(),
}));

vi.mock('react-relay', () => ({ graphql: () => ({}), useFragment: (_fragment: unknown, ref: unknown) => ref }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: seen.push }) }));
vi.mock('../../../tickets/hooks/use-tickets-tab-params', () => ({
  // A search left in the URL by another page's tab.
  useTicketsTabParams: () => ({ querySearch: 'printer', pager: { isFirstPage: true }, prefix: 'tickets' }),
}));
vi.mock('../../../tickets/hooks/use-tickets-query', () => ({
  useTicketsQuery: (options: Record<string, unknown>) => {
    seen.asked = options;
    return { dialogs: [], isLoading: false, error: seen.error, refetch: seen.refetch };
  },
}));
vi.mock('../../../tickets/requester/use-requester-view-columns', () => ({
  useRequesterViewColumns: () => [{ id: 'ticket' }, { id: 'howWeKnow' }],
}));
vi.mock('../../../tickets/components/tickets-tab-table', () => ({
  TicketsTabTable: (props: TicketsTabTableProps) => {
    seen.table = props;
    return null;
  },
}));

const NORTHWIND = { organizationId: 'org-nw', name: 'Northwind Logistics' };
const PRIYA = {
  id: 'p-1',
  displayName: 'Priya Raman',
  notAPerson: false,
  deprovisionedSince: null,
  customers: [NORTHWIND],
};

function tableFor(profile: object | null): TicketsTabTableProps | null {
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<ProfileTicketsTab profile={profile as unknown as profileTicketsTab_profile$key} />));
  act(() => root.unmount());
  return seen.table;
}

describe('ProfileTicketsTab', () => {
  it('says whose tickets they are, and what will show there while there are none', () => {
    const table = tableFor(PRIYA);
    expect(table).toMatchObject({
      subtitle: 'Tickets where Priya Raman is the requester.',
      empty: { title: 'No tickets', description: 'Tickets raised by Priya Raman show here.' },
      loading: false,
    });
    expect(table?.columns.map(column => column.id)).toEqual(['ticket', 'howWeKnow']);
  });

  it('starts a new ticket with the person as its requester, at their customer', () => {
    const newTicket = tableFor(PRIYA)?.newTicket;
    expect(newTicket?.label).toBe('New Ticket');
    newTicket?.onClick();
    expect(seen.push).toHaveBeenCalledWith(
      '/tickets/new?requesterId=p-1&requesterName=Priya+Raman&organizationId=org-nw&organizationName=Northwind+Logistics',
    );
  });

  it('leaves the customer to the form for a person at several, or at none', () => {
    const several = { ...PRIYA, customers: [NORTHWIND, { organizationId: 'org-acme', name: 'Acme' }] };
    expect(newTicketPrefill(several)).toEqual({ requesterId: 'p-1', requesterName: 'Priya Raman' });
    expect(newTicketPrefill({ ...PRIYA, customers: [] })).toEqual({ requesterId: 'p-1', requesterName: 'Priya Raman' });
  });

  it.each([
    ['a deprovisioned person', { ...PRIYA, deprovisionedSince: '2026-12-01T00:00:00Z' }],
    ['a person in Left out', { ...PRIYA, notAPerson: true }],
    ['a person still being read', null],
  ])('offers no New Ticket for %s', (_who, profile) => {
    expect(tableFor(profile)?.newTicket).toBeUndefined();
  });

  it('reads the person’s tickets with no search, one left in the URL included', () => {
    expect(tableFor(PRIYA)?.filter).toBeUndefined();
    expect(seen.asked).toMatchObject({ requesterIds: ['p-1'], archived: false, search: '', enabled: true });
  });

  it('asks for nothing while the person is read', () => {
    expect(tableFor(null)).toMatchObject({ loading: true });
    expect(seen.asked).toMatchObject({ requesterIds: [], enabled: false });
  });

  it('says in place of the table that the tickets could not be read, and Try Again reads them again', () => {
    seen.error = 'Request failed with 502';
    seen.table = null;
    const container = document.createElement('div');
    const root = createRoot(container);
    const profile = PRIYA as unknown as profileTicketsTab_profile$key;
    act(() => root.render(<ProfileTicketsTab profile={profile} />));
    expect(container.textContent).toBe("Couldn't load tickets.Try again in a moment.Try Again");
    expect(seen.table).toBeNull();
    act(() => container.querySelector('button')?.click());
    expect(seen.refetch).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    seen.error = null;
  });
});

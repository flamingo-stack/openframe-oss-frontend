/**
 * A customer's Tickets tab and ticket types (`ticket-types`): with the flag on, the TYPE funnel's ticks live in the URL
 * (`ticketsType`), reach the request as `types` with the rows' `type` read (`withType`), and a pick returns the list to
 * its first page in one URL write. With the flag off the tab asks for neither, whatever the URL holds; while the flag is
 * read it asks for nothing. The markup is `customers-tables-layout.test.tsx`'s.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { setTableGridFlag, stubTableBrowserApis } from '@/app/components/shared/table-grid-flag.fixtures';
import { FIRST_PAGE_FOOTER } from '@/app/hooks/cursor-pager.fixtures';
import type { Dialog } from '../../../tickets/types/dialog.types';
import { CustomerTicketsTab } from './customer-tickets-tab';

const hooks = vi.hoisted(() => ({ useTicketsQuery: vi.fn(), manageTickets: true }));

vi.mock('../../../tickets/hooks/use-tickets-query', () => ({
  TICKETS_PAGE_SIZE: 20,
  useTicketsQuery: hooks.useTicketsQuery,
}));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/app/hooks/use-sticky-toolbar', () => ({
  useStickyToolbar: () => ({ toolbarRef: { current: null }, containerStyle: {}, stickyHeaderOffset: undefined }),
}));
// Something under the shared ticket columns reaches a Relay-tagged query; the tag needs the Babel transform vitest
// does not run, and nothing here executes it.
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));
// The rows' requesters (client identity) are their own read; its gate is off here, so the tab is as it was.
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => 'off',
}));
vi.mock('../../../tickets/requester/use-ticket-requester', () => ({
  useTicketRowRequesters: () => ({ requesters: new Map(), isLoading: false }),
}));
// New Ticket and the first-assignment picker need Manage on Tickets (RBAC); the role is a test's to set.
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: () => ({ met: hooks.manageTickets, reason: 'Needs Manage on Tickets' }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/customers/details',
  useSearchParams: () => new URLSearchParams(),
}));

const TICKETS = [
  {
    id: 't-1',
    title: 'Ransomware on the file server',
    ticketNumber: 1,
    createdAt: '2026-03-10T09:30:00Z',
    type: 'INCIDENT',
  },
  { id: 't-2', title: 'New laptop', ticketNumber: 2, createdAt: '2026-03-09T09:30:00Z', type: 'SUPPORT_REQUEST' },
  // Assigned: an unassigned row's first-assignment picker holds a Relay mutation.
].map(ticket => ({
  ...ticket,
  owner: { type: 'ADMIN' },
  assignedTo: 'u-1',
  assignedName: 'Maya Chen',
  statusName: 'New',
  statusKind: 'NEW',
})) as Dialog[];

const answered = (dialogs: Dialog[]) => ({
  dialogs,
  filteredCount: dialogs.length,
  isLoading: false,
  isPending: false,
  error: null,
  refetch: vi.fn(),
  pager: FIRST_PAGE_FOOTER,
  refresh: undefined,
});

let container: HTMLDivElement;
let root: Root;

const openAt = (search: string) =>
  window.history.replaceState(null, '', `/customers/details?id=c-1&tab=tickets${search}`);
const render = () => act(() => root.render(<CustomerTicketsTab organizationId="org-1" />));
const lastQueryArgs = () => hooks.useTicketsQuery.mock.calls.at(-1)?.[0] as Record<string, unknown>;
const typeFunnel = () => container.querySelector<HTMLButtonElement>('button[aria-label="Filter by Type"]');
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === label);

beforeAll(stubTableBrowserApis);
beforeEach(() => {
  openAt('');
  hooks.manageTickets = true;
  hooks.useTicketsQuery.mockReset();
  hooks.useTicketsQuery.mockReturnValue(answered(TICKETS));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setTableGridFlag('loading');
});

describe('CustomerTicketsTab with ticket types on', () => {
  beforeEach(() => answerFeatureFlags({ 'ticket-types': true }));

  it('reads the ticked types from the URL and asks for the rows’ type', () => {
    openAt('&ticketsType=INCIDENT');
    render();

    expect(lastQueryArgs()).toMatchObject({
      organizationIds: ['org-1'],
      types: ['INCIDENT'],
      withType: true,
      enabled: true,
    });
  });

  it('drops a type this build does not know rather than sending it', () => {
    openAt('&ticketsType=BOGUS&ticketsType=INCIDENT');
    render();

    expect(lastQueryArgs().types).toEqual(['INCIDENT']);
  });

  it('writes a pick to the URL and drops the cursor in the same write: the first page, with the types', () => {
    openAt('&ticketsCursor=c-40&ticketsPage=3');
    render();
    const entries = window.history.length;

    act(() => typeFunnel()?.click());
    act(() => button('Incident')?.click());
    act(() => button('Apply')?.click());

    const url = new URLSearchParams(window.location.search);
    expect(url.getAll('ticketsType')).toEqual(['INCIDENT']);
    expect(url.has('ticketsCursor')).toBe(false);
    expect(url.has('ticketsPage')).toBe(false);
    // One entry: Back returns to the page and the filter it was read with.
    expect(window.history.length).toBe(entries + 1);
    expect(lastQueryArgs().types).toEqual(['INCIDENT']);
  });

  it('sends the search with the types, and a search alone that matched nothing says so', () => {
    openAt('&ticketsSearch=printer&ticketsType=INCIDENT');
    render();
    expect(lastQueryArgs()).toMatchObject({ search: 'printer', types: ['INCIDENT'] });

    hooks.useTicketsQuery.mockReturnValue(answered([]));
    openAt('&ticketsSearch=printer');
    render();
    expect(lastQueryArgs().search).toBe('printer');
    expect(container.textContent).toContain('No tickets found. Try adjusting your search or filters.');
  });

  it('says the search or the funnel found nothing, and keeps today’s copy for a customer with no tickets', () => {
    hooks.useTicketsQuery.mockReturnValue(answered([]));
    openAt('&ticketsType=INCIDENT');
    render();
    expect(container.textContent).toContain('No tickets found. Try adjusting your search or filters.');

    openAt('');
    render();
    expect(container.textContent).toContain('No tickets found for this customer.');
  });
});

describe('CustomerTicketsTab with ticket types off', () => {
  beforeEach(() => answerFeatureFlags({ 'ticket-types': false }));

  it('sends no types and does not read the rows’ type, whatever the URL holds', () => {
    openAt('&ticketsType=INCIDENT');
    render();

    expect(lastQueryArgs().types).toBeUndefined();
    expect(lastQueryArgs().withType).toBe(false);
    expect(lastQueryArgs().enabled).toBe(true);
  });

  it('draws no TYPE column, and today’s empty copy for a type left in the URL', () => {
    hooks.useTicketsQuery.mockReturnValue(answered([]));
    openAt('&ticketsType=INCIDENT');
    render();

    expect(container.textContent).not.toContain('TYPE');
    expect(typeFunnel()).toBeNull();
    expect(container.textContent).toContain('No tickets found for this customer.');
  });

  it('says a search that matched nothing found nothing, not that the customer has no tickets', () => {
    hooks.useTicketsQuery.mockReturnValue(answered([]));
    openAt('&ticketsSearch=printer');
    render();

    expect(container.textContent).toContain('No tickets found. Try adjusting your search or filters.');
    expect(container.textContent).not.toContain('No tickets found for this customer.');
  });
});

describe('CustomerTicketsTab while the flag is read', () => {
  it('holds the request and draws its loading state, then the TYPE column once the flag says on', () => {
    setTableGridFlag('loading');
    render();

    expect(lastQueryArgs().enabled).toBe(false);
    expect(container.textContent).not.toContain('Incident');
    expect(container.textContent).not.toContain('TYPE');

    act(() => answerFeatureFlags({ 'ticket-types': true }));

    expect(lastQueryArgs()).toMatchObject({ enabled: true, withType: true });
    expect(container.textContent).toContain('TYPE');
    expect(container.textContent).toContain('Incident');
  });
});

describe('CustomerTicketsTab without Manage on Tickets (RBAC, CU-17tkuw6b73x)', () => {
  beforeEach(() => answerFeatureFlags({ 'ticket-types': false }));

  it('draws New Ticket disabled with the reason, and the rows as before', () => {
    hooks.manageTickets = false;
    render();
    const newTicket = button('New Ticket');
    expect(newTicket?.disabled).toBe(true);
    expect(newTicket?.closest('span[tabindex="0"]')).not.toBeNull();
    expect(container.textContent).toContain('Ransomware on the file server');
  });

  it('keeps New Ticket enabled with Manage', () => {
    render();
    expect(button('New Ticket')?.disabled).toBe(false);
  });
});

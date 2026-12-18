/**
 * The device tab asks the server for this device's tickets. It used to page through the
 * whole tenant (100 a page) and match in the browser, which both over-fetched and declared
 * "Ticket history empty" off the first page alone — so what matters here is the request's
 * scope, its keys under the tab's prefix, and that the empty state is only an answered empty
 * first page. The paging itself is `tickets-tables-paging.test.tsx`'s.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_PAGE_FOOTER } from '@/app/hooks/cursor-pager.fixtures';
import type { Device } from '../../types/device.types';
import { TicketsTab } from './tickets-tab';

const hooks = vi.hoisted(() => ({ useTicketsQuery: vi.fn() }));

vi.mock('../../../tickets/hooks/use-tickets-query', () => ({
  TICKETS_PAGE_SIZE: 20,
  useTicketsQuery: hooks.useTicketsQuery,
}));
// The rows' requesters (client identity) are their own read; the gate is off here, so nothing is asked for.
vi.mock('../../../tickets/requester/use-ticket-requester', () => ({
  useTicketRowRequesters: () => ({ requesters: new Map(), isLoading: false }),
}));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/app/hooks/use-sticky-toolbar', () => ({
  useStickyToolbar: () => ({ toolbarRef: { current: null }, containerStyle: {}, stickyHeaderOffset: 0 }),
}));
// Something under the shared ticket columns reaches a Relay-tagged devices query; the tag needs
// the Babel transform vitest does not run, and nothing here executes it.
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/devices/details',
  useSearchParams: () => new URLSearchParams(),
}));

// The lib measures text for truncation tooltips and reads viewport queries; jsdom has neither.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
// The infinite footer watches its sentinel with an IntersectionObserver; it never has to fire here.
globalThis.IntersectionObserver ??= ResizeObserverStub as unknown as typeof IntersectionObserver;
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const DEVICE = { id: 'mongo-1', machineId: 'machine-1', hostname: 'laptop-01' } as unknown as Device;

const idle = {
  dialogs: [],
  filteredCount: 0,
  isLoading: false,
  isPending: false,
  error: null,
  refetch: vi.fn(),
  pager: FIRST_PAGE_FOOTER,
  refresh: undefined,
};

let container: HTMLDivElement;
let root: Root;

function render(device: Device | null, tableLayout?: 'cards' | 'grid') {
  act(() => {
    root.render(<TicketsTab device={device} tableLayout={tableLayout} />);
  });
}

function lastQueryArgs(): Record<string, unknown> {
  return hooks.useTicketsQuery.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/devices/details?id=mongo-1&tab=tickets');
  hooks.useTicketsQuery.mockReset();
  hooks.useTicketsQuery.mockReturnValue(idle);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TicketsTab', () => {
  it('scopes the list to the device by machine id, under the tab’s prefix, in the board order', () => {
    render(DEVICE);

    expect(lastQueryArgs()).toMatchObject({
      archived: false,
      deviceIds: ['machine-1'],
      enabled: true,
      prefix: 'tickets',
      search: '',
    });
    expect(lastQueryArgs()).not.toHaveProperty('pageSize');
    // No sort: the board position (`order ASC`), the order the tab's cursors are issued under.
    expect(lastQueryArgs().sort).toBeUndefined();
  });

  it('reads its search and page from its own keys, never the page’s', () => {
    window.history.replaceState(
      null,
      '',
      '/devices/details?id=mongo-1&search=other&cursor=c-other&ticketsSearch=printer&ticketsCursor=c-40&ticketsPage=3',
    );
    render(DEVICE);

    expect(lastQueryArgs()).toMatchObject({ search: 'printer' });
    expect((lastQueryArgs().pager as { variables: unknown }).variables).toEqual({
      first: 20,
      after: 'c-40',
      last: null,
      before: null,
    });
  });

  it('has no type funnel: it sends no types and reads no type, even with a `ticketsType` in the URL', () => {
    window.history.replaceState(null, '', '/devices/details?id=mongo-1&ticketsType=INCIDENT');
    render(DEVICE);

    expect(lastQueryArgs()).not.toHaveProperty('types');
    expect(lastQueryArgs()).not.toHaveProperty('withType');
  });

  it('holds the request while the device is unknown rather than listing the tenant', () => {
    render(null);

    expect(lastQueryArgs()).toMatchObject({ deviceIds: [], enabled: false });
  });

  it('shows the empty state only for an answered empty first page', () => {
    // An empty later page is a cursor the server ran past: the table and its pager stay while the cursor is dropped.
    window.history.replaceState(null, '', '/devices/details?id=mongo-1&ticketsCursor=c-40&ticketsPage=3');
    render(DEVICE);
    expect(container.textContent).not.toContain('Ticket history empty');

    act(() => root.unmount());
    root = createRoot(container);
    window.history.replaceState(null, '', '/devices/details?id=mongo-1');
    render(DEVICE);
    expect(container.textContent).toContain('Ticket history empty');
  });
});

describe('TicketsTab and the table layout', () => {
  const grid = () => ({
    drawn: container.querySelector('[data-grid-root]') !== null,
    settings: container.querySelector('[aria-label="Table settings"]') !== null,
    // The table keeps its natural height: the page scrolls, not the table.
    ownScroll: container.querySelector('[data-grid-root] [style*="--data-table-max-height"]') !== null,
  });

  it('draws card rows by default and where cards are asked for', () => {
    hooks.useTicketsQuery.mockReturnValue({ ...idle, isLoading: true });
    render(DEVICE);
    expect(grid()).toEqual({ drawn: false, settings: false, ownScroll: false });
    render(DEVICE, 'cards');
    expect(grid()).toEqual({ drawn: false, settings: false, ownScroll: false });
  });

  it('draws the grid table with its column settings, at its natural height, where the grid is asked for', () => {
    hooks.useTicketsQuery.mockReturnValue({ ...idle, isLoading: true });
    render(DEVICE, 'grid');
    expect(grid()).toEqual({ drawn: true, settings: true, ownScroll: false });
  });
});

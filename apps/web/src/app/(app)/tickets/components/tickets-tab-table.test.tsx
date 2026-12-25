/**
 * A detail page's Tickets tab with nothing to list (17tkuw6hrej, Figma 11.5): a person's tab gives its place to a whole
 * empty state, without the search, only when nothing is searched and the first page is empty; a customer's tab keeps its
 * search and one line. New Ticket is the caller's to leave out.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmptyStateProps } from '@/app/components/shared/empty-state';
import { TicketsTabTable, type TicketsTabTableProps } from './tickets-tab-table';

const env = vi.hoisted(() => ({
  querySearch: '',
  isFirstPage: true,
  query: { dialogs: [] as Array<{ id: string }>, isLoading: false, isPending: false },
}));

vi.mock('../hooks/use-tickets-tab-params', () => ({
  useTicketsTabParams: () => ({
    search: env.querySearch,
    setSearch: vi.fn(),
    querySearch: env.querySearch,
    types: [],
    setTypes: vi.fn(),
    pager: { isFirstPage: env.isFirstPage },
    prefix: 'tickets',
  }),
}));
vi.mock('../hooks/use-tickets-query', () => ({
  TICKETS_PAGE_SIZE: 20,
  useTicketsQuery: () => ({ ...env.query, filteredCount: 0, error: null, refetch: vi.fn(), pager: null }),
}));
vi.mock('../requester/use-requester-column', () => ({
  useRequesterColumn: () => null,
  withRequesterColumn: (columns: unknown) => columns,
}));
vi.mock('./ticket-table-columns', () => ({
  getTicketOpenColumn: () => ({ id: 'open' }),
  getTicketTableColumns: () => [{ id: 'title' }],
  ticketRowHref: () => '/tickets',
}));
vi.mock('./ticket-type-column', () => ({ getTicketTypeColumn: () => ({ id: 'type' }) }));
vi.mock('@/app/components/shared/live-table', () => ({
  LiveTable: ({ emptyState }: { emptyState: EmptyStateProps }) => <div data-testid="table">{emptyState.title}</div>,
  loadingPlaceholderRows: () => [],
}));
vi.mock('@/app/components/shared/table-layout-scope', () => ({ useTableGrid: () => ({}) }));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => 'off' }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionRequirement: () => ({ met: true, reason: '' }) }));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));

globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
} as unknown as typeof ResizeObserver;

const NOBODY = { icon: <svg />, title: 'No tickets', description: 'Priya Raman has no open tickets.' };

let container: HTMLDivElement;
let root: Root;

async function render(props: Partial<TicketsTabTableProps> = {}) {
  await act(async () => {
    root.render(<TicketsTabTable scope={{ requesterIds: ['p-1'] }} gridKey="test" empty={NOBODY} {...props} />);
  });
}

const table = () => container.querySelector('[data-testid="table"]');
const searchBox = () => container.querySelector('input');

beforeEach(() => {
  env.querySearch = '';
  env.isFirstPage = true;
  env.query = { dialogs: [], isLoading: false, isPending: false };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TicketsTabTable with nothing to list', () => {
  it('gives the tab to the whole empty state, with no search and no table', async () => {
    await render({ subtitle: 'Tickets where Priya Raman is the requester.' });

    expect(container.textContent).toContain('Tickets where Priya Raman is the requester.');
    expect(container.textContent).toContain('No tickets');
    expect(container.textContent).toContain('Priya Raman has no open tickets.');
    expect(searchBox()).toBeNull();
    expect(table()).toBeNull();
  });

  it('keeps the search and the table for a search with no match', async () => {
    env.querySearch = 'printer';
    await render();

    expect(searchBox()).not.toBeNull();
    expect(table()).not.toBeNull();
    expect(container.textContent).not.toContain('Priya Raman has no open tickets.');
  });

  it.each([
    ['the first page is read', () => (env.query = { ...env.query, isLoading: true })],
    ['another page is read', () => (env.query = { ...env.query, isPending: true })],
    ['a later page is empty', () => (env.isFirstPage = false)],
    ['there are tickets', () => (env.query = { ...env.query, dialogs: [{ id: 't-1' }] })],
  ])('keeps them while %s', async (_case, arrange) => {
    arrange();
    await render();

    expect(searchBox()).not.toBeNull();
    expect(table()).not.toBeNull();
  });

  it('says one line in the table where the caller gives one (a customer’s tab)', async () => {
    await render({ empty: 'This customer has no open tickets.' });

    expect(searchBox()).not.toBeNull();
    expect(table()?.textContent).toBe('This customer has no open tickets.');
  });

  it('draws New Ticket only when the caller gives one', async () => {
    await render({ newTicket: { label: 'New Ticket for Priya Raman', onClick: vi.fn() } });
    expect(container.textContent).toContain('New Ticket for Priya Raman');

    await render();
    expect(container.textContent).not.toContain('New Ticket');
  });
});

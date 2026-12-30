/**
 * The frame of a detail page's Tickets tab with nothing to list (17tkuw6hrej, Figma 11.5): a whole empty state takes the
 * place of the toolbar and the table only when nothing narrows the list and the first page is empty; a tab with one line
 * keeps both. New Ticket and the toolbar are the caller's to leave out.
 */
import type { DataTableInstance } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmptyStateProps } from '@/app/components/shared/empty-state';
import type { Dialog } from '../types/dialog.types';
import { TicketsTabTable, type TicketsTabTableProps } from './tickets-tab-table';

vi.mock('../hooks/use-tickets-query', () => ({ TICKETS_PAGE_SIZE: 20 }));
vi.mock('./ticket-table-columns', () => ({
  getTicketOpenColumn: () => ({ id: 'open' }),
  ticketRowHref: () => '/tickets',
}));
vi.mock('@/app/components/shared/live-table', () => ({
  LiveTable: ({ emptyState, table }: { emptyState: EmptyStateProps; table: DataTableInstance<object> }) => (
    <div data-testid="table" data-columns={table.getAllColumns().map(column => column.id)}>
      {emptyState.title}
    </div>
  ),
  loadingPlaceholderRows: () => [],
}));
vi.mock('@/app/components/shared/table-layout-scope', () => ({ useTableGrid: () => ({}) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionRequirement: () => ({ met: true, reason: '' }) }));

globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
} as unknown as typeof ResizeObserver;

const NOBODY = { icon: <svg />, title: 'No tickets', description: 'Priya Raman has no open tickets.' };
const SEARCH = <input aria-label="Search" />;
const NO_TICKET: TicketsTabTableProps['list'] = {
  dialogs: [],
  filteredCount: 0,
  isLoading: false,
  isPending: false,
  error: null,
  refetch: vi.fn(),
  pager: null,
  refresh: { value: 'off', onChange: vi.fn(), options: [] },
};

let container: HTMLDivElement;
let root: Root;

async function render(props: Partial<TicketsTabTableProps> = {}) {
  await act(async () => {
    root.render(
      <TicketsTabTable
        list={NO_TICKET}
        columns={[{ id: 'title' }]}
        gridKey="test"
        loading={false}
        isFirstPage
        empty={NOBODY}
        filter={{ toolbar: SEARCH, active: false }}
        {...props}
      />,
    );
  });
}

const table = () => container.querySelector('[data-testid="table"]');
const searchBox = () => container.querySelector('input');

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TicketsTabTable with nothing to list', () => {
  it('gives the tab to the whole empty state, with no toolbar and no table', async () => {
    await render({ subtitle: 'Tickets where Priya Raman is the requester.' });

    expect(container.textContent).toContain('Tickets where Priya Raman is the requester.');
    expect(container.textContent).toContain('No tickets');
    expect(container.textContent).toContain('Priya Raman has no open tickets.');
    expect(searchBox()).toBeNull();
    expect(table()).toBeNull();
  });

  it('keeps the toolbar and the table for a search with no match', async () => {
    await render({ filter: { toolbar: SEARCH, active: true } });

    expect(searchBox()).not.toBeNull();
    expect(table()).not.toBeNull();
    expect(container.textContent).not.toContain('Priya Raman has no open tickets.');
  });

  it.each<[string, Partial<TicketsTabTableProps>]>([
    ['the first page is read', { loading: true }],
    ['another page is read', { list: { ...NO_TICKET, isPending: true } }],
    ['a later page is empty', { isFirstPage: false }],
    ['there are tickets', { list: { ...NO_TICKET, dialogs: [{ id: 't-1' } as Dialog] } }],
  ])('keeps them while %s', async (_case, props) => {
    await render(props);

    expect(searchBox()).not.toBeNull();
    expect(table()).not.toBeNull();
  });

  it('says one line in the table where the caller gives one (a customer’s tab)', async () => {
    await render({ empty: 'This customer has no open tickets.' });

    expect(searchBox()).not.toBeNull();
    expect(table()?.textContent).toBe('This customer has no open tickets.');
  });

  it('draws New Ticket only when the caller gives one', async () => {
    await render({ newTicket: { label: 'New Ticket', onClick: vi.fn() } });
    expect(container.textContent).toContain('New Ticket');

    await render();
    expect(container.textContent).not.toContain('New Ticket');
  });

  it('has no toolbar where nothing narrows the list', async () => {
    await render({ filter: undefined, list: { ...NO_TICKET, dialogs: [{ id: 't-1' } as Dialog] } });
    expect(searchBox()).toBeNull();
    expect(table()).not.toBeNull();
  });

  it('draws the caller’s columns, then the open action', async () => {
    await render({ empty: 'None.' });
    expect(table()?.getAttribute('data-columns')).toBe('title,open');
  });
});

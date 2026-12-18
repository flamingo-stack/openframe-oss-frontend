/**
 * The ticket tables in their two layouts: the /tickets list and its archive (`TicketsTable`), the table body they
 * share with other screens (`TicketTableBody`) and the shared ticket columns.
 *
 * Card rows (the app's table flag off, and what a screen that passes no layout draws) are locked as markup: those
 * snapshots were recorded BEFORE the tables learned the grid layout, and that change left them untouched. Update one
 * only for a change that means to alter the card rows.
 *
 * The grid (the flag on): the lib's grid table with the gear of its saved column settings, the open action as an
 * action column, the ticket's number and time under its title and the customer, when it has one, under the device (the
 * cells' second lines), and the page's scroll area on the list and the archive.
 */

import { type ColumnDef, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import {
  fixedViewport,
  gridBodyText,
  gridColumnLines,
  gridColumns,
  gridRoot,
  handBuiltStacks,
  loadingHeaderCells,
  saveHiddenColumn,
  settingsGear,
  setTableGridFlag,
  stubTableBrowserApis,
} from '@/app/components/shared/table-grid-flag.fixtures';
import { FIRST_PAGE_FOOTER, firstPagePager } from '@/app/hooks/cursor-pager.fixtures';
import type { Dialog } from '../types/dialog.types';
import { getTicketOpenColumn, getTicketTableColumns, TicketTableBody } from './ticket-table-columns';
import { getTicketTypeColumn } from './ticket-type-column';
import { ArchivedTickets, CurrentTickets } from './tickets-table';

const hooks = vi.hoisted(() => ({ useTicketsQuery: vi.fn() }));

vi.mock('../hooks/use-tickets-query', () => ({ TICKETS_PAGE_SIZE: 20, useTicketsQuery: hooks.useTicketsQuery }));
vi.mock('../hooks/use-assignee-options', () => ({
  ASSIGNEE_FILTER_PAGE_SIZE: 100,
  useAssigneeOptions: () => ({ options: [], isLoading: false, onSearchChange: () => {} }),
}));
vi.mock('../hooks/use-tickets-actions', () => ({
  emphasizeNewTicketAction: (actions: unknown[]) => actions,
  useTicketsActions: () => ({ actions: [], menuActions: [], dialog: null }),
}));
vi.mock('../statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: [], isLoading: false }),
}));
// The toolbar, the filter modal and the first-run empty state read their own data; the table is what is under test.
vi.mock('./ticket-tag-filter', () => ({ TicketTagFilter: () => null }));
vi.mock('./tickets-filter-modal', () => ({ TicketsFilterModal: () => null }));
vi.mock('./tickets-empty-state', () => ({ TicketsEmptyState: () => <p data-empty-state>No tickets yet</p> }));
// The first-assignment picker of an unassigned row reads the assignee list and holds a mutation.
vi.mock('./table-assignee-cell', () => ({
  UnassignedTicketCell: ({ interactive }: { interactive: boolean }) => (
    <span data-unassigned={interactive ? 'pick' : 'label'}>Unassigned</span>
  ),
}));
// The rows' requesters (client identity) are their own read; the gate is off here, so nothing is asked for and the
// tables are as they were (while the gate loads, the Requester column draws its loading form).
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => 'off',
}));
vi.mock('../requester/use-ticket-requester', () => ({
  useTicketRowRequesters: () => ({ requesters: new Map(), isLoading: false }),
}));
vi.mock('@/app/hooks/use-user-status-map', () => ({
  useUserStatusMap: () => ({ isUserDeleted: (id?: string | null) => id === 'user-gone' }),
}));
vi.mock('@/app/hooks/use-sticky-toolbar', () => ({
  useStickyToolbar: () => ({ toolbarRef: { current: null }, containerStyle: {}, stickyHeaderOffset: 'top-[72px]' }),
}));
// Something under the shared ticket columns reaches a Relay-tagged query; the tag needs the Babel transform vitest
// does not run, and nothing here executes it.
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/tickets',
  useSearchParams: () => new URLSearchParams(),
}));

const NOW = new Date('2026-01-15T12:00:00Z');

/** A ticket in full: a device and its customer, an assignee, unread messages. */
const PRINTER: Dialog = {
  id: 't-1',
  title: 'Printer on the second floor prints blank pages',
  ticketNumber: 3891,
  createdAt: '2026-01-15T11:55:00Z',
  owner: { type: 'CLIENT', machineId: 'm-1', machine: { id: 'm-1', machineId: 'm-1', hostname: 'front-desk-pc' } },
  organizationName: 'Acme Corp',
  assignedTo: 'user-1',
  assignedName: 'Maya Chen',
  statusId: 's-1',
  statusName: 'In progress',
  statusColor: 'blue',
  statusKind: 'IN_PROGRESS',
  unreadMessageCount: 3,
};
/** A ticket nobody owns, with no device behind it. */
const VPN: Dialog = {
  id: 't-2',
  title: 'VPN drops every hour',
  ticketNumber: 3890,
  createdAt: '2026-01-14T09:00:00Z',
  owner: { type: 'ADMIN' },
  statusId: 's-2',
  statusName: 'New',
  statusColor: 'grey',
  statusKind: 'NEW',
};
/** A ticket whose assignee was deleted. */
const LICENCE: Dialog = {
  ...VPN,
  id: 't-3',
  title: 'Licence renewal',
  ticketNumber: 3889,
  assignedTo: 'user-gone',
  assignedName: 'Sam Reed',
};
const TICKETS = [PRINTER, VPN, LICENCE];

// A list that fits on its first page: its pager never moves (the paging itself is `tickets-tables-paging.test.tsx`'s).
// The refresh picker is the table's own control, left out of the markup here.
const answer = (fields: Record<string, unknown> = {}) => ({
  dialogs: TICKETS,
  filteredCount: TICKETS.length,
  isLoading: false,
  isPending: false,
  error: null,
  refetch: vi.fn(),
  pager: FIRST_PAGE_FOOTER,
  refresh: undefined,
  ...fields,
});

const noop = () => {};
const listProps = {
  search: '',
  onSearchChange: noop,
  querySearch: '',
  pager: firstPagePager(20),
  tagIds: [],
  onTagIdsChange: noop,
  onSortChange: noop,
};
const NEWEST_FIRST = { direction: 'DESC' } as Parameters<typeof CurrentTickets>[0]['sort'];

const list = () => <CurrentTickets {...listProps} sort={NEWEST_FIRST} />;
const archive = () => <ArchivedTickets {...listProps} sort={NEWEST_FIRST} />;

beforeAll(stubTableBrowserApis);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  hooks.useTicketsQuery.mockReset();
  hooks.useTicketsQuery.mockReturnValue(answer());
});
afterEach(() => {
  unmountAll();
  vi.useRealTimers();
  window.localStorage.clear();
  setTableGridFlag('loading');
});

describe('ticket tables, card rows (the flag off)', () => {
  it('the table body: loaded, as a screen that passes no layout draws it', () => {
    const { container } = mount(<TicketTableBody tickets={TICKETS} pageSize={20} />);
    expect(container.innerHTML).not.toContain('data-grid-');
    expect(container).toMatchSnapshot();
  });

  it('the table body: loading', () => {
    const { container } = mount(<TicketTableBody tickets={[]} isLoading skeletonRows={2} />);
    expect(container).toMatchSnapshot();
  });

  it('the /tickets list', () => {
    setTableGridFlag('off');
    const { container } = mount(list());
    expect(container.innerHTML).not.toContain('data-grid-');
    expect(container).toMatchSnapshot();
  });

  it('the archive', () => {
    setTableGridFlag('off');
    const { container } = mount(archive());
    expect(container.innerHTML).not.toContain('data-grid-');
    expect(container).toMatchSnapshot();
  });
});

/** The open-in-new-tab buttons of a grid table's rows. */
const openButtons = (scope: ParentNode) =>
  scope.querySelectorAll('[data-grid-body] button[aria-label="Open in new tab"]');

describe('ticket tables, the grid (the flag on)', () => {
  it('the /tickets list: the number and time under the title, the customer (when it has one) under the device, the open action in every row, the page’s scroll area', () => {
    setTableGridFlag('on');
    const { container } = mount(list());

    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual(['title', 'source', 'assignee', 'status']);
    expect(settingsGear(container)).not.toBeNull();
    expect(fixedViewport(container)).not.toBeNull();

    expect(gridColumnLines(container, 'title')).toEqual([
      ['Printer on the second floor prints blank pages', '3891 • 5 min ago'],
      ['VPN drops every hour', '3890 • 01/14/2026'],
      ['Licence renewal', '3889 • 01/14/2026'],
    ]);
    // A ticket with no device draws the empty mark, and with no customer no second line.
    expect(gridColumnLines(container, 'source')).toEqual([
      ['front-desk-pc', 'Acme Corp'],
      ['—', null],
      ['—', null],
    ]);
    // An unassigned row draws the first-assignment picker (mocked here), not a `DataTable.Cell`.
    expect(gridColumnLines(container, 'assignee')).toEqual([
      ['Maya Chen', null],
      ['Unassigned', null],
      ['Sam Reed', null],
    ]);
    const unassigned = container.querySelector('[data-grid-body] [data-unassigned]')?.closest('[data-grid-col]');
    expect(unassigned?.getAttribute('data-grid-col')).toBe('assignee');
    expect(unassigned?.querySelector('[data-part="line"]')).toBeNull();
    expect(gridColumnLines(container, 'status')).toEqual([
      ['In progress', null],
      ['New', null],
      ['New', null],
    ]);
    expect(handBuiltStacks(container)).toEqual([]);

    const body = gridBodyText(container);
    expect(body).toContain('Printer on the second floor prints blank pages');
    expect(body).toContain('3891 • 5 min ago');
    expect(body).toContain('front-desk-pc');
    expect(body).toContain('Acme Corp');
    expect(body).toContain('Maya Chen');
    expect(body).toContain('In progress');
    expect(body).toContain('Unassigned');
    // The open action is its own column: every row has the button, an unread ticket's too.
    expect(openButtons(container)).toHaveLength(TICKETS.length);
  });

  it('puts the unread count at the end of the title, not in the open button’s place', () => {
    setTableGridFlag('on');
    const { container } = mount(list());
    const mark = container.querySelector('[data-grid-body] [aria-label="3 unread messages"]');
    expect(mark?.textContent).toBe('3');
    expect(mark?.closest('[data-grid-col]')?.getAttribute('data-grid-col')).toBe('title');
  });

  it('keeps the list’s column layout under its own key, apart from the archive’s', () => {
    setTableGridFlag('on');
    saveHiddenColumn('tickets', 'source');
    expect(gridColumns(mount(list()).container)).toEqual(['title', 'assignee', 'status']);
    expect(gridColumns(mount(archive()).container)).toEqual(['title', 'source', 'assignee', 'status']);

    unmountAll();
    window.localStorage.clear();
    saveHiddenColumn('tickets-archive', 'status');
    expect(gridColumns(mount(archive()).container)).toEqual(['title', 'source', 'assignee']);
    expect(gridColumns(mount(list()).container)).toEqual(['title', 'source', 'assignee', 'status']);
  });

  it('the archive: the grid as well, with no first-assignment picker', () => {
    setTableGridFlag('on');
    const { container } = mount(archive());
    expect(gridRoot(container)).not.toBeNull();
    expect(fixedViewport(container)).not.toBeNull();
    expect(container.querySelector('[data-unassigned="pick"]')).toBeNull();
    expect(container.querySelector('[data-unassigned="label"]')).not.toBeNull();
  });

  it('names no column while the first page is read', () => {
    setTableGridFlag('on');
    hooks.useTicketsQuery.mockReturnValue(answer({ dialogs: [], isLoading: true, pager: null }));
    const { container } = mount(list());
    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual([]);
    expect(loadingHeaderCells(container).length).toBeGreaterThan(0);
  });

  it('draws loading rows while the flag is read, then the grid: never card rows first', () => {
    setTableGridFlag('loading');
    const { container } = mount(list());
    // Not answered yet: the table's loading state, with no ticket drawn in either layout.
    expect(gridRoot(container)).toBeNull();
    expect(container.textContent).not.toContain('Printer on the second floor');

    act(() => setTableGridFlag('on'));
    expect(gridRoot(container)).not.toBeNull();
    expect(gridBodyText(container)).toContain('Printer on the second floor prints blank pages');
  });

  it('a screen that passes the body no layout stays on card rows, whatever the flag says', () => {
    setTableGridFlag('on');
    const { container } = mount(<TicketTableBody tickets={TICKETS} pageSize={20} />);
    expect(container.innerHTML).not.toContain('data-grid-');
  });
});

describe('the shared ticket columns', () => {
  const columns = getTicketTableColumns() as Array<ColumnDef<Dialog> & { accessorKey?: string }>;

  it('keep their accessor keys: the device and customer tabs pick and size them by it', () => {
    expect(columns.map(column => column.accessorKey)).toEqual(['title', 'source', 'assignee', 'status']);
  });

  it('keep the card rows’ widths and breakpoints beside the grid’s sizes', () => {
    const card = columns.map(column => ({ width: column.meta?.width, hideAt: column.meta?.hideAt }));
    expect(card).toEqual([
      { width: 'w-[60%] content-md:flex-1 min-w-0', hideAt: undefined },
      { width: '', hideAt: 'md' },
      { width: '', hideAt: 'lg' },
      { width: '', hideAt: undefined },
    ]);
    expect(columns.map(column => column.size)).toEqual([420, 280, 280, 180]);
    expect(columns.map(column => column.meta?.label)).toEqual(['Ticket', 'Source', 'Assignee', 'Status']);
    expect(columns.every(column => typeof column.meta?.gridCell === 'function')).toBe(true);
  });

  it('the open column is the grid’s action column and still hides below md in card rows', () => {
    const open = getTicketOpenColumn();
    expect(open.id).toBe('open');
    expect(open.meta?.gridKind).toBe('action');
    expect(open.meta?.hideAt).toBe('md');
    expect(open.enableHiding).toBe(false);
  });
});

describe('the TYPE column (a customer’s Tickets tab, `ticket-types` on)', () => {
  const column = getTicketTypeColumn() as ColumnDef<Dialog> & { accessorKey?: string };
  type CellRender = (context: { row: { original: Dialog } }) => ReactElement;
  const card = (ticket: Dialog) => (column.cell as CellRender)({ row: { original: ticket } });
  const grid = (ticket: Dialog) => (column.meta?.gridCell as CellRender)({ row: { original: ticket } });
  const typed = (type: Dialog['type']): Dialog => ({ ...VPN, type });

  it('is not one of the shared columns: the main list and the device tab never draw it', () => {
    expect(
      getTicketTableColumns().map(shared => shared.id ?? (shared as { accessorKey?: string }).accessorKey),
    ).not.toContain('type');
  });

  it('reads TYPE, read only, hidden below md in card rows, with a funnel over the two types', () => {
    expect(column.accessorKey).toBe('type');
    expect(column.header).toBe('TYPE');
    expect(column.enableSorting).toBe(false);
    expect(column.size).toBe(180);
    expect(column.meta?.label).toBe('Type');
    expect({ width: column.meta?.width, hideAt: column.meta?.hideAt }).toEqual({
      width: 'w-[180px] shrink-0',
      hideAt: 'md',
    });
    expect(column.meta?.filter?.options).toEqual([
      { id: 'INCIDENT', value: 'INCIDENT', label: 'Incident' },
      { id: 'SUPPORT_REQUEST', value: 'SUPPORT_REQUEST', label: 'Support Request' },
    ]);
  });

  it('draws Incident as an outlined tag and Support Request as a grey one, in card rows and the grid', () => {
    const incident = mount(card(typed('INCIDENT'))).container.firstElementChild;
    expect(incident?.textContent).toBe('Incident');
    expect(incident?.className).toContain('border-ods-border');
    const request = mount(card(typed('SUPPORT_REQUEST'))).container.firstElementChild;
    expect(request?.textContent).toBe('Support Request');
    expect(request?.className).toContain('bg-ods-bg-surface');

    const gridTag = (type: Dialog['type']) =>
      mount(grid(typed(type))).container.querySelector('[data-part="line"] > [data-part="tag"]')?.textContent;
    expect(gridTag('INCIDENT')).toBe('Incident');
    expect(gridTag('SUPPORT_REQUEST')).toBe('Support Request');
  });

  it('draws the empty mark, not an empty tag, for a ticket without a known type', () => {
    for (const ticket of [typed(undefined), { ...VPN, type: 'SOMETHING_NEW' } as unknown as Dialog]) {
      expect(mount(card(ticket)).container.textContent).toBe('—');
      const cell = mount(grid(ticket)).container;
      expect(cell.querySelector('[data-part="tag"]')).toBeNull();
      expect(cell.textContent).toBe('—');
    }
  });

  it('draws the tag’s own bar while the row is read', () => {
    const placeholder = { id: 'loading-0' } as Dialog;
    for (const render of [card, grid]) {
      const { container } = mount(<LoadingWhen loading>{render(placeholder)}</LoadingWhen>);
      expect(container.textContent).toBe('');
      // The tag's skeleton: its frame (`w-16`, the label's stand-in) in the skeleton's surface.
      expect(container.querySelector('span.w-16[class*="skeleton"]')).not.toBeNull();
    }
  });
});

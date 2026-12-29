/**
 * "Archive Resolved" archives exactly the tickets its dialog counts (CU-17tkuw6jdep), over the real board, table,
 * dialog and react-query, and a fake `/chat/graphql` that filters as the ai-agent does. Its archive takes the ticket
 * filter and no search, as the real one.
 *
 * What matters, in both views:
 * - under every filter the dialog's number, the archived tickets and the ones that match are the same
 * - the number is read when the dialog opens, never the tenant-wide statistics or the lane's last poll; Confirm waits
 *   for it, and is off when it cannot be read or nothing is found
 * - a ticket resolved while the dialog is open is never archived unseen, and nothing is once the dialog is closed
 * - with text in the search box nothing can be archived in bulk: the menu row says why, the lane has no button
 * - a status filter without Resolved offers no archive; on the board an id that names no lane is no filter
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { pluralize } from '@/lib/pluralize';

type Variables = Record<string, unknown>;
type Answer = { ok: boolean; status: number; data?: unknown; error?: string };

const network = vi.hoisted(() => ({
  post: vi.fn<(path: string, body: { query: string; variables?: Variables }) => Promise<Answer>>(),
}));
const toolbar = vi.hoisted(() => ({ search: (_value: string): void => {} }));
const toast = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: network.post }, REQUEST_TIMEOUT_MS: 30_000 }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/app/(app)/mingo/hooks/use-generate-with-ai-action', () => ({ useGenerateWithAiAction: () => undefined }));
vi.mock('@/app/(app)/settings/email-to-ticket/components/held/held-emails-notice', () => ({
  HeldEmailsNotice: () => null,
}));
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));
// The "…" menu as its rows, each with what the lib draws of it: disabled with its reason.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  PageLayout: ({
    children,
    menuActions = [],
  }: {
    children: ReactNode;
    menuActions?: {
      items: {
        id: string;
        label: string;
        onClick?: () => void;
        disabled?: boolean;
        requires?: { met: boolean; reason: string };
      }[];
    }[];
  }) => (
    <div>
      {menuActions
        .flatMap(group => group.items)
        .map(item => (
          <button
            key={item.id}
            type="button"
            data-menu={item.id}
            disabled={item.disabled || item.requires?.met === false}
            title={item.requires?.met === false ? item.requires.reason : undefined}
            onClick={item.onClick}
          >
            {item.label}
          </button>
        ))}
      {children}
    </div>
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<object>()),
  Board: ({
    columns,
    onArchiveColumn,
  }: {
    columns: { id: string; total?: number; archivable?: boolean }[];
    onArchiveColumn: (id: string) => void;
  }) => (
    <ul>
      {columns.map(column => (
        <li key={column.id} data-lane={column.id} data-total={column.total}>
          {column.archivable && (
            <button type="button" data-lane-archive onClick={() => onArchiveColumn(column.id)}>
              archive
            </button>
          )}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock('./components/ticket-tag-filter', () => ({
  TicketTagFilter: ({ onSearchChange }: { onSearchChange: (value: string) => void }) => {
    toolbar.search = onSearchChange;
    return null;
  },
}));
vi.mock('./components/tickets-filter-modal', () => ({ TicketsFilterModal: () => null }));
vi.mock('./components/tickets-empty-state', () => ({ TicketsEmptyState: () => null }));
vi.mock('./components/status-autocomplete', () => ({ StatusFilter: () => null }));
vi.mock('./components/table-assignee-cell', () => ({ UnassignedTicketCell: () => null }));
vi.mock('./components/take-over-ticket-modal', () => ({ TakeOverTicketModal: () => null }));
vi.mock('./components/reopen-ticket-modal', () => ({ ReopenTicketModal: () => null }));
vi.mock('./hooks/use-assignee-options', () => ({
  ASSIGNEE_FILTER_PAGE_SIZE: 100,
  useAssigneeOptions: () => ({ options: [], isLoading: false, onSearchChange: () => {} }),
}));
vi.mock('./hooks/use-approval-requests', () => ({
  useApprovalRequests: () => ({ handleApproveRequest: vi.fn(), handleRejectRequest: vi.fn() }),
}));

import { TicketsView } from './components/tickets-view';

const status = (id: string, name: string, kind: string, position: string) => ({
  id,
  name,
  kind,
  position,
  color: '#888888',
  isSystem: true,
  staleAfterMinutes: 120,
});
const STATUSES = [
  status('s-tech', 'Tech Required', 'TECH_REQUIRED', 'a'),
  status('s-done', 'Resolved', 'RESOLVED', 'b'),
  status('s-arch', 'Archived', 'ARCHIVED', 'c'),
];

interface Ticket {
  id: string;
  title: string;
  status: string;
  customer: string;
  assignee?: string;
  tag?: string;
  unread?: boolean;
  activity?: string;
}
/** Seven resolved tickets, and an open one that matches as much as it can: no archive may take it. */
const TICKETS: Ticket[] = [
  { id: 't-1', title: 'Printer is down', status: 's-done', customer: 'org-1' },
  { id: 't-2', title: 'Printer jam', status: 's-done', customer: 'org-1', assignee: 'u-ann' },
  { id: 't-3', title: 'No VPN', status: 's-done', customer: 'org-1', tag: 'vpn' },
  { id: 't-4', title: 'Slow VPN', status: 's-done', customer: 'org-1', tag: 'vpn', assignee: 'u-ann' },
  { id: 't-5', title: 'New laptop', status: 's-done', customer: 'org-2', assignee: 'u-ann' },
  { id: 't-6', title: 'Mail', status: 's-done', customer: 'org-2', unread: true },
  { id: 't-7', title: 'Wi-Fi', status: 's-done', customer: 'org-2', activity: 'STALE' },
  {
    id: 't-8',
    title: 'Printer offline',
    status: 's-tech',
    customer: 'org-2',
    assignee: 'u-ann',
    tag: 'vpn',
    unread: true,
    activity: 'STALE',
  },
];

let tickets: Ticket[];
let archiveFilters: unknown[];
/** What a test puts in the way of the dialog's count: the reads of one ticket, which no list makes. */
let holdCount: (() => Promise<Answer | undefined>) | undefined;

const ok = (data: unknown): Answer => ({ ok: true, status: 200, data: { data } });

/**
 * The ai-agent's ticket filter: OR within a list, AND across, an empty or missing one does not narrow. `unassigned` adds
 * the tickets nobody has to the assignees' ones.
 */
function matching(filter: Variables, search?: unknown): Ticket[] {
  const within = (key: string, value: string | undefined) => {
    const wanted = filter[key] as string[] | undefined;
    return !wanted?.length || (value !== undefined && wanted.includes(value));
  };
  return tickets.filter(
    ticket =>
      within('statusIds', ticket.status) &&
      within('organizationIds', ticket.customer) &&
      (filter.unassigned
        ? !ticket.assignee || (filter.assigneeIds as string[] | undefined)?.includes(ticket.assignee)
        : within('assigneeIds', ticket.assignee)) &&
      within('tagIds', ticket.tag) &&
      within('activity', ticket.activity) &&
      (!filter.hasUnreadNotifications || ticket.unread) &&
      ticket.title.toLowerCase().includes(String(search ?? '').toLowerCase()),
  );
}

async function answer({ query, variables = {} }: { query: string; variables?: Variables }): Promise<Answer> {
  if (query.includes('archiveResolvedTickets')) {
    const filter = variables.filter as Variables;
    archiveFilters.push(JSON.parse(JSON.stringify(filter)));
    const taken = matching({ ...filter, statusIds: ['s-done'] });
    tickets = tickets.map(ticket => (taken.includes(ticket) ? { ...ticket, status: 's-arch' } : ticket));
    return ok({ archiveResolvedTickets: { count: taken.length, userErrors: [] } });
  }
  if (query.includes('ticketStatistics')) {
    const count = (id: string) => tickets.filter(ticket => ticket.status === id).length;
    return ok({
      ticketStatistics: {
        statusDefinitionCounts: STATUSES.map(({ id, kind }) => ({ status: { kind }, count: count(id) })),
      },
    });
  }
  if (query.includes('ticketStatuses')) return ok({ ticketStatuses: STATUSES });
  if (query.includes('tickets(')) {
    if (variables.limit === 1) {
      const held = await holdCount?.();
      if (held) return held;
    }
    const { statusId, filter, search } = variables;
    const found = matching(
      { ...variables, ...(filter as Variables), ...(statusId ? { statusIds: [statusId] } : {}) },
      search,
    );
    return ok({
      tickets: {
        edges: found.map(ticket => ({
          cursor: ticket.id,
          node: {
            id: ticket.id,
            ticketId: ticket.id,
            ticketNumber: 1,
            title: ticket.title,
            owner: { type: 'ADMIN' },
            createdAt: '2026-12-20T10:00:00Z',
          },
        })),
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
        filteredCount: found.length,
      },
    });
  }
  return ok({});
}

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};
const settleRequests = async () => {
  await settle();
  for (let waits = 0; waits < 50 && queryClient.isFetching() + queryClient.isMutating() > 0; waits += 1) await settle();
  await settle();
};

/** The dialog leaves after its closing animation. */
const CLOSING_MS = 250;

type View = 'board' | 'table';
const VIEWS: View[] = ['board', 'table'];

/** The page at another address, as the browser's Back leaves it: the view stays mounted. */
async function goTo(view: View, filters: string) {
  window.history.replaceState(null, '', `/tickets?viewMode=${view}${filters && `&${filters}`}`);
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <TicketsView />
      </QueryClientProvider>,
    ),
  );
  await settleRequests();
}
async function open(view: View, filters = '') {
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, staleTime: 60_000 } } });
  await goTo(view, filters);
}
async function typeSearch(value: string) {
  act(() => toolbar.search(value));
  // The box's debounce into the URL, and the board's own.
  await settle(700);
  await settleRequests();
}

const menuRow = () => container.querySelector<HTMLButtonElement>('[data-menu="archive-resolved"]');
const laneArchive = () => container.querySelector<HTMLButtonElement>('[data-lane-archive]');
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const confirm = () =>
  [...(dialog()?.querySelectorAll('button') ?? [])].find(element => element.textContent?.includes('Archive Tickets'));
/** The number the dialog says it will archive. */
const stated = () => Number(/This will archive (\d+) resolved/.exec(dialog()?.textContent ?? '')?.[1]);
const archived = () => tickets.filter(ticket => ticket.status === 's-arch').map(ticket => ticket.id);

const click = async (element: HTMLElement | null | undefined) => {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settleRequests();
};
/** Opens the dialog where the view offers it: the lane's button on the board, the "…" menu's row in the table. */
const openDialog = (view: View) => click(view === 'board' ? laneArchive() : menuRow());

beforeAll(stubLayoutApis);

beforeEach(() => {
  answerTableFlag('off');
  tickets = TICKETS.map(ticket => ({ ...ticket }));
  archiveFilters = [];
  holdCount = undefined;
  toast.mockReset();
  network.post.mockReset();
  network.post.mockImplementation((_path, body) => answer(body));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  answerTableFlag('loading');
});

describe.each(VIEWS)('Archive Resolved on the %s', view => {
  it.each<[string, string, string[]]>([
    ['no filter', '', ['t-1', 't-2', 't-3', 't-4', 't-5', 't-6', 't-7']],
    ['a tag', 'tagIds=vpn', ['t-3', 't-4']],
    ['a customer', 'organizationIds=org-2', ['t-5', 't-6', 't-7']],
    ['an assignee', 'assigneeIds=u-ann', ['t-2', 't-4', 't-5']],
    ['nobody as the assignee', 'assigneeIds=unassigned', ['t-1', 't-3', 't-6', 't-7']],
    [
      'an assignee or nobody, of a customer',
      'assigneeIds=u-ann&assigneeIds=unassigned&organizationIds=org-2',
      ['t-5', 't-6', 't-7'],
    ],
    ['new messages only', 'unread=true', ['t-6']],
    ['several filters', 'organizationIds=org-1&assigneeIds=u-ann&tagIds=vpn', ['t-4']],
    ['a status filter with Resolved', 'status=s-done&status=s-tech&tagIds=vpn', ['t-3', 't-4']],
  ])('archives the tickets it counted under %s', async (_name, filters, expected) => {
    await open(view, filters);
    await openDialog(view);
    expect(stated()).toBe(expected.length);

    await click(confirm());
    expect(archived()).toEqual(expected);
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ variant: 'success' }));
    await settle(CLOSING_MS);
    expect(dialog()).toBeNull();
  });

  it('asks for every resolved ticket by the same request as ever, with no filter', async () => {
    await open(view);
    await openDialog(view);
    await click(confirm());
    expect(archiveFilters).toEqual([{}]);
  });

  it('is off while there is text in the search box, and says why', async () => {
    await open(view, 'search=printer');
    expect(menuRow()?.disabled).toBe(true);
    expect(menuRow()?.title).toBe('Clear the search to archive resolved tickets');
    expect(laneArchive()).toBeNull();

    await typeSearch('');
    expect(menuRow()?.disabled).toBe(false);
    expect(Boolean(laneArchive())).toBe(view === 'board');

    // At the first letter, before the list is read with it.
    act(() => toolbar.search('p'));
    expect(menuRow()?.disabled).toBe(true);
    expect(laneArchive()).toBeNull();

    // And after the last one, while the list on screen is still the search's.
    await typeSearch('printer');
    act(() => toolbar.search(''));
    expect(menuRow()?.disabled).toBe(true);
    expect(laneArchive()).toBeNull();
  });

  it('keeps its row under a search that finds no resolved ticket', async () => {
    await open(view, 'search=nothing-like-this');
    expect(menuRow()?.title).toBe('Clear the search to archive resolved tickets');
  });

  it('is not offered by a status filter without Resolved', async () => {
    await open(view, 'status=s-tech&organizationIds=org-2');
    expect(menuRow()).toBeNull();
    expect(laneArchive()).toBeNull();
  });

  it('counts the tickets resolved after the page was read', async () => {
    await open(view, 'tagIds=vpn');
    tickets = tickets.map(ticket => (ticket.id === 't-8' ? { ...ticket, status: 's-done' } : ticket));
    await openDialog(view);
    expect(stated()).toBe(3);
    await click(confirm());
    expect(archived()).toEqual(['t-3', 't-4', 't-8']);
  });

  it('archives nothing that was resolved while the dialog was open until its number is seen', async () => {
    await open(view, 'tagIds=vpn');
    await openDialog(view);
    expect(stated()).toBe(2);
    tickets = tickets.map(ticket => (ticket.id === 't-8' ? { ...ticket, status: 's-done' } : ticket));

    await click(confirm());
    expect(archived()).toEqual([]);
    expect(stated()).toBe(3);
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ variant: 'warning' }));

    await click(confirm());
    expect(archived()).toEqual(['t-3', 't-4', 't-8']);
  });

  it('archives nothing when none is left at the confirmation', async () => {
    await open(view, 'tagIds=vpn');
    await openDialog(view);
    tickets = tickets.map(ticket => (ticket.status === 's-done' ? { ...ticket, status: 's-tech' } : ticket));
    await click(confirm());
    expect(archiveFilters).toEqual([]);
    expect(dialog()?.textContent).toContain('No resolved tickets match the current filters');
    expect(confirm()?.disabled).toBe(true);
  });

  it('closes when the list goes under a search behind it, and does not come back', async () => {
    await open(view);
    await openDialog(view);
    await typeSearch('printer');
    expect(dialog()).toBeNull();
    await typeSearch('');
    expect(dialog()).toBeNull();
  });

  it('closes when a status filter takes Resolved out of the list behind it', async () => {
    await open(view, 'tagIds=vpn');
    await openDialog(view);
    await goTo(view, 'tagIds=vpn&status=s-tech');
    await settle(CLOSING_MS);
    expect(dialog()).toBeNull();
  });

  it('waits for the number before it can be confirmed, at every opening', async () => {
    await open(view, 'tagIds=vpn');
    await openDialog(view);
    expect(stated()).toBe(2);
    await click([...(dialog()?.querySelectorAll('button') ?? [])].find(button => button.textContent === 'Cancel'));
    await settle(CLOSING_MS);

    let release = () => {};
    holdCount = () => new Promise(resolve => (release = () => resolve(undefined)));
    act(() => (view === 'board' ? laneArchive() : menuRow())?.click());
    await settle();
    expect(stated()).toBeNaN();
    expect(confirm()?.disabled).toBe(true);

    release();
    await settleRequests();
    expect(stated()).toBe(2);
    expect(confirm()?.disabled).toBe(false);
  });

  it('archives nothing when it is closed while the number is read again', async () => {
    await open(view);
    await openDialog(view);
    let release = () => {};
    holdCount = () => new Promise(resolve => (release = () => resolve(undefined)));
    act(() => confirm()?.click());
    await settle();
    // The wait is on the button: no second press.
    expect(confirm()?.disabled).toBe(true);
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    release();
    await settleRequests();
    await settle(CLOSING_MS);
    expect(dialog()).toBeNull();
    expect(archiveFilters).toEqual([]);
  });

  it('cannot be confirmed when the number cannot be read', async () => {
    await open(view);
    holdCount = () => Promise.resolve({ ok: false, status: 0, error: 'Offline' });
    await openDialog(view);
    expect(dialog()?.textContent).toContain('Could not count the resolved tickets');
    expect(stated()).toBeNaN();
    expect(confirm()?.disabled).toBe(true);
  });

  it('archives nothing when the number cannot be read again at the confirmation', async () => {
    await open(view);
    await openDialog(view);
    holdCount = () => Promise.resolve({ ok: false, status: 0, error: 'Offline' });
    await click(confirm());
    expect(archived()).toEqual([]);
    expect(dialog()?.textContent).toContain('Could not count the resolved tickets');
    expect(confirm()?.disabled).toBe(true);
  });
});

it('says that nothing is found, and cannot be confirmed, when no resolved ticket matches the table’s filters', async () => {
  await open('table', 'organizationIds=org-3');
  await click(menuRow());
  expect(dialog()?.textContent).toContain('No resolved tickets match the current filters');
  expect(confirm()?.disabled).toBe(true);
});

it('offers no archive on a board whose Resolved lane is empty', async () => {
  await open('board', 'organizationIds=org-3');
  expect(laneArchive()).toBeNull();
  expect(menuRow()).toBeNull();
});

it('writes a large number the same way in the dialog and in the result', async () => {
  tickets = Array.from({ length: 1234 }, (_, i) => ({
    id: `b-${i}`,
    title: 'Bulk',
    status: 's-done',
    customer: 'org-9',
  }));
  await open('board', 'organizationIds=org-9');
  await openDialog('board');
  expect(dialog()?.textContent).toContain(`This will archive ${pluralize(1234, 'resolved ticket')}.`);
  await click(confirm());
  expect(toast).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ description: `${pluralize(1234, 'ticket')} archived successfully` }),
  );
});

it('archives what the board’s activity filter leaves in the lane', async () => {
  await open('board', 'activity=STALE');
  await openDialog('board');
  expect(stated()).toBe(1);
  await click(confirm());
  expect(archived()).toEqual(['t-7']);
});

it('keeps the archive on a board whose status filter names no lane', async () => {
  await open('board', 'status=deleted&tagIds=vpn');
  await openDialog('board');
  expect(stated()).toBe(2);
  await click(confirm());
  expect(archived()).toEqual(['t-3', 't-4']);
});

it('offers no archive in a table filtered by a deleted status, which lists nothing', async () => {
  await open('table', 'status=deleted');
  expect(menuRow()).toBeNull();
});

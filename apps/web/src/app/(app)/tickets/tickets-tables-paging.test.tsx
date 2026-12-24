/**
 * The ticket lists (the /tickets table, its archive, a device's Tickets tab) read one page per request from
 * `/chat/graphql` through react-query (`useQueryPage`), the cursor in the URL, and page back on the server. Over the
 * real views, the real pager, react-query and a fake `/chat/graphql`.
 *
 * What matters:
 * - Next writes the cursor and the page to the URL and sends `first` / `after`; the row above the table holds the
 *   page's range over the server's `filteredCount`
 * - the keyset cursor carries the sort: a sort flip on page 3 drops the cursor in the same URL write and reads page 1
 * - a reload on page 3 reads page 3, also while the status ids it filters by are still loading
 * - a failed read (offline) keeps the cursor and Retry reads the same page; a refused cursor (`INVALID_CURSOR`) reads
 *   page 1 with no error screen and no retry
 * - switching /tickets to the board and back shows the table's first page
 * - the device tab keeps its search and page under its prefix (`ticketsSearch`, `ticketsCursor`)
 * - Archive Resolved reads the page on screen again instead of editing it in place
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { Device } from '../devices/types/device.types';

type Variables = Record<string, unknown>;
type Answer = { ok: boolean; status: number; data?: unknown; error?: string };

const network = vi.hoisted(() => ({
  post: vi.fn<(path: string, body: { query: string; variables?: Variables }) => Promise<Answer>>(),
}));

// The page's own router. The core library's hooks (the URL params, the pager, the auto-refresh) read and write the
// document's location through the library's navigation shim, so a test puts the URL there (`openAt`) and reads it back.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: network.post }, REQUEST_TIMEOUT_MS: 30_000 }));
// The archive is a SaaS page.
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The board is its own suite: here, the view switch it carries.
vi.mock('./components/tickets-board', () => ({
  TicketsBoard: ({ selector }: { selector: ReactNode }) => <div data-board>{selector}</div>,
}));
// What the header's actions, the toolbar, the filter modal and the row cells read is not these tests'.
vi.mock('./hooks/use-tickets-actions', () => ({
  emphasizeNewTicketAction: (actions: unknown[]) => actions,
  useTicketsActions: () => ({ actions: [], menuActions: [], dialog: null }),
}));
vi.mock('./hooks/use-assignee-options', () => ({
  ASSIGNEE_FILTER_PAGE_SIZE: 100,
  useAssigneeOptions: () => ({ options: [], isLoading: false, onSearchChange: () => {} }),
}));
vi.mock('./components/ticket-tag-filter', () => ({ TicketTagFilter: () => null }));
vi.mock('./components/tickets-filter-modal', () => ({ TicketsFilterModal: () => null }));
vi.mock('./components/tickets-empty-state', () => ({ TicketsEmptyState: () => <p data-empty-state /> }));
vi.mock('./components/table-assignee-cell', () => ({ UnassignedTicketCell: () => <span>Unassigned</span> }));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/app/(app)/mingo/hooks/use-generate-with-ai-action', () => ({ useGenerateWithAiAction: () => undefined }));
// Something under the shared ticket columns reaches a Relay-tagged query; the tag needs the Babel transform vitest
// does not run, and nothing here executes it.
vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn(), commitMutation: vi.fn() }));

import { TicketsTab } from '../devices/components/tabs/tickets-tab';
import TicketsArchive from './archive/page';
import { TicketsView } from './components/tickets-view';
import { useArchiveResolvedMutation } from './hooks/use-archive-resolved-mutation';

const STATUSES = [
  {
    id: 's-new',
    name: 'New',
    color: '#888888',
    position: 'a',
    kind: 'AI_ASSISTANCE',
    isSystem: true,
    staleAfterMinutes: 120,
  },
  {
    id: 's-done',
    name: 'Resolved',
    color: '#00aa00',
    position: 'b',
    kind: 'RESOLVED',
    isSystem: true,
    staleAfterMinutes: 120,
  },
  {
    id: 's-arch',
    name: 'Archived',
    color: '#444444',
    position: 'c',
    kind: 'ARCHIVED',
    isSystem: true,
    staleAfterMinutes: 120,
  },
];

/** Two tickets of the page a cursor names (`p1` for the first), so a test can tell the pages apart. */
function ticketsPage(variables: Variables) {
  const at = String(variables.after ?? variables.before ?? 'p1');
  const node = (n: number) => ({
    id: `gid-${at}-${n}`,
    ticketId: `${at}-${n}`,
    ticketNumber: n,
    title: `Ticket ${n} of ${at}`,
    statusDefinition: { id: 's-new', name: 'New', color: '#888888', kind: 'AI_ASSISTANCE' },
    owner: { type: 'ADMIN' },
    createdAt: '2026-11-20T10:00:00Z',
    unreadMessageCount: 0,
  });
  return {
    tickets: {
      edges: [1, 2].map(n => ({ cursor: `e-${at}-${n}`, node: node(n) })),
      pageInfo: { hasNextPage: true, hasPreviousPage: at !== 'p1', startCursor: `s-${at}`, endCursor: `c-after-${at}` },
      filteredCount: 42,
    },
  };
}

const ok = (data: unknown): Answer => ({ ok: true, status: 200, data: { data } });
const OFFLINE: Answer = { ok: false, status: 0, error: 'Offline' };
const REFUSED: Answer = {
  ok: true,
  status: 200,
  data: { data: null, errors: [{ message: 'Invalid cursor', extensions: { code: 'INVALID_CURSOR' } }] },
};

/** How the fake `/chat/graphql` answers each document; a test overrides one. */
let answers: {
  tickets: (variables: Variables) => Answer | Promise<Answer>;
  statuses: () => Answer | Promise<Answer>;
};
/** The ticket pages asked for, in order, with their variables. */
let ticketReads: Variables[] = [];
let mutations: string[] = [];

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

/** Waits for the page's reads and writes, their retries included. Bounded: a test may leave one unanswered. */
const settleReads = async () => {
  await settle();
  await settle();
  for (let waits = 0; waits < 50 && queryClient.isFetching() + queryClient.isMutating() > 0; waits += 1) await settle();
};

async function render(element: ReactElement) {
  // No wait between the list's own retries of a failed read.
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  act(() => root.render(<QueryClientProvider client={queryClient}>{element}</QueryClientProvider>));
  await settleReads();
}

/** The page's URL, as the browser shows it. */
const openAt = (path: string, search = '') => window.history.replaceState(null, '', `${path}${search}`);
const urlParams = () => new URLSearchParams(window.location.search);
const pagerRow = () => container.querySelector('[data-table-meta]')?.textContent ?? '';
const lastRead = () => ticketReads.at(-1);
/** The query of every history entry the page pushed while `run` ran. */
async function pushedWhile(run: () => Promise<void>): Promise<URLSearchParams[]> {
  const pushState = vi.spyOn(window.history, 'pushState');
  try {
    await run();
    return pushState.mock.calls.map(([, , url]) => new URL(String(url), window.location.href).searchParams);
  } finally {
    pushState.mockRestore();
  }
}
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settleReads();
};
/** The TICKET column's header: a click flips the sort by ticket number. */
const ticketHeader = () => [...container.querySelectorAll('span')].find(span => span.textContent === 'TICKET');

beforeAll(stubLayoutApis);

beforeEach(() => {
  answerTableFlag('off');
  ticketReads = [];
  mutations = [];
  answers = { tickets: variables => ok(ticketsPage(variables)), statuses: () => ok({ ticketStatuses: STATUSES }) };
  network.post.mockReset();
  network.post.mockImplementation(async (_path, { query, variables = {} }) => {
    if (query.includes('GetTicketsPage')) {
      ticketReads.push(variables);
      return answers.tickets(variables);
    }
    if (query.includes('ticketStatuses')) return answers.statuses();
    if (query.includes('archiveResolvedTickets')) {
      mutations.push('archiveResolvedTickets');
      return ok({ archiveResolvedTickets: { count: 2, userErrors: [] } });
    }
    return ok({});
  });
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

describe('the /tickets table', () => {
  const page = () => <TicketsView />;

  it("reads the first page (first / after, newest first) and puts its range over the server's count above it", async () => {
    openAt('/tickets', '?viewMode=table');
    await render(page());

    expect(container.textContent).toContain('Ticket 1 of p1');
    expect(lastRead()).toMatchObject({
      first: 20,
      after: null,
      last: null,
      before: null,
      sort: { field: 'ticketNumber', direction: 'DESC' },
      filter: { statusIds: ['s-new', 's-done'] },
    });
    expect(pagerRow()).toContain('1–2 of 42 tickets');
  });

  it('pages with Next: the cursor and the page in the URL, first / after on the wire', async () => {
    openAt('/tickets', '?viewMode=table');
    await render(page());

    await click(button('Go to next page'));

    expect(urlParams().toString()).toBe('viewMode=table&cursor=c-after-p1&page=2');
    expect(lastRead()).toMatchObject({ first: 20, after: 'c-after-p1', last: null, before: null });
    expect(container.textContent).toContain('Ticket 1 of c-after-p1');
    expect(pagerRow()).toContain('21–22 of 42 tickets');
  });

  it('shows page 1 after a sort flip on page 3: the cursor leaves in the same URL write', async () => {
    openAt('/tickets', '?viewMode=table&cursor=c-40&page=3');
    await render(page());
    expect(lastRead()).toMatchObject({ after: 'c-40', sort: { direction: 'DESC' } });

    const pushed = await pushedWhile(() => click(ticketHeader()));

    expect(pushed.map(params => params.toString())).toEqual(['viewMode=table&sortDir=asc']);
    expect(urlParams().toString()).toBe('viewMode=table&sortDir=asc');
    // The old cursor never went out under the new sort.
    expect(ticketReads.filter(read => read.after === 'c-40')).toHaveLength(1);
    expect(lastRead()).toMatchObject({ first: 20, after: null, sort: { field: 'ticketNumber', direction: 'ASC' } });
    expect(pagerRow()).toContain('1–2 of 42 tickets');
  });

  it('stays on page 3 on a reload, also while the status ids it filters by load', async () => {
    const statuses = Promise.withResolvers<Answer>();
    answers.statuses = () => statuses.promise;
    openAt('/tickets', '?viewMode=table&cursor=c-40&page=3');
    await render(page());

    // Nothing is read without the status ids, and the cursor waits in the URL.
    expect(ticketReads).toHaveLength(0);
    expect(urlParams().get('cursor')).toBe('c-40');

    statuses.resolve(ok({ ticketStatuses: STATUSES }));
    await settle();
    await settle();

    expect(ticketReads).toHaveLength(1);
    expect(lastRead()).toMatchObject({ first: 20, after: 'c-40', filter: { statusIds: ['s-new', 's-done'] } });
    expect(urlParams().toString()).toBe('viewMode=table&cursor=c-40&page=3');
    expect(container.textContent).toContain('Ticket 1 of c-40');
    expect(pagerRow()).toContain('41–42 of 42 tickets');
  });

  it('keeps the cursor when page 3 fails to load (offline), and Retry reads page 3 again', async () => {
    answers.tickets = () => OFFLINE;
    openAt('/tickets', '?viewMode=table&cursor=c-40&page=3');
    await render(page());

    // The error shows once the read's own retries are spent, however long a busy machine takes over them.
    await vi.waitFor(async () => {
      await settle();
      expect(container.textContent).toContain('Offline');
    });
    expect(urlParams().toString()).toBe('viewMode=table&cursor=c-40&page=3');
    expect(ticketReads.every(read => read.after === 'c-40')).toBe(true);

    answers.tickets = variables => ok(ticketsPage(variables));
    await click(button('Try Again'));

    expect(lastRead()).toMatchObject({ first: 20, after: 'c-40' });
    expect(container.textContent).toContain('Ticket 1 of c-40');
    expect(pagerRow()).toContain('41–42 of 42 tickets');
  });

  it('reads page 1 with no error screen when the server refuses the cursor (INVALID_CURSOR), and never retries it', async () => {
    answers.tickets = variables => (variables.after === 'tampered' ? REFUSED : ok(ticketsPage(variables)));
    openAt('/tickets', '?viewMode=table&cursor=tampered&page=3');
    await render(page());
    await settle();

    expect(urlParams().toString()).toBe('viewMode=table');
    expect(ticketReads.map(read => read.after)).toEqual(['tampered', null]);
    expect(container.textContent).not.toContain('Invalid cursor');
    expect(button('Try Again')).toBeUndefined();
    expect(container.textContent).toContain('Ticket 1 of p1');
    expect(pagerRow()).toContain('1–2 of 42 tickets');
  });

  it('shows the first page after a switch to the board and back', async () => {
    openAt('/tickets', '?viewMode=table&cursor=c-40&page=3');
    await render(page());

    await click(button('Board view'));
    expect(container.querySelector('[data-board]')).not.toBeNull();
    // The board never reads the pager's keys: the switch dropped them.
    expect(urlParams().toString()).toBe('viewMode=board');

    await click(button('Table view'));
    expect(urlParams().toString()).toBe('viewMode=table');
    expect(lastRead()).toMatchObject({ first: 20, after: null });
    expect(pagerRow()).toContain('1–2 of 42 tickets');
  });

  it('reads the page on screen again after Archive Resolved, instead of editing it in place', async () => {
    function ArchiveResolved() {
      const archive = useArchiveResolvedMutation();
      return <button onClick={() => archive.mutate({})}>Archive resolved</button>;
    }
    openAt('/tickets', '?viewMode=table&cursor=c-40&page=3');
    await render(
      <>
        {page()}
        <ArchiveResolved />
      </>,
    );
    const before = ticketReads.length;

    await click(button('Archive resolved'));

    expect(mutations).toEqual(['archiveResolvedTickets']);
    expect(ticketReads).toHaveLength(before + 1);
    expect(lastRead()).toMatchObject({ first: 20, after: 'c-40' });
    expect(pagerRow()).toContain('41–42 of 42 tickets');
  });
});

describe('the tickets archive', () => {
  it('reads its page under the archived status, and shows page 1 after a sort flip', async () => {
    openAt('/tickets/archive', '?cursor=c-40&page=3');
    await render(<TicketsArchive />);

    expect(lastRead()).toMatchObject({ first: 20, after: 'c-40', filter: { statusIds: ['s-arch'] } });
    expect(pagerRow()).toContain('41–42 of 42 tickets');

    await click(ticketHeader());

    expect(urlParams().toString()).toBe('sortDir=asc');
    expect(lastRead()).toMatchObject({ first: 20, after: null, sort: { direction: 'ASC' } });
    expect(pagerRow()).toContain('1–2 of 42 tickets');
  });
});

describe("a device's Tickets tab", () => {
  const PATH = '/devices/details';
  const DEVICE = { id: 'dev-1', machineId: 'machine-1', hostname: 'front-desk-pc' } as unknown as Device;
  const tab = () => <TicketsTab device={DEVICE} />;

  /** Types into the tab's search box as a person does, then waits out its debounce into the URL. */
  async function typeSearch(value: string) {
    const input = container.querySelector<HTMLInputElement>('input[placeholder="Search for Tickets"]');
    expect(input).toBeTruthy();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(input, value);
      input?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle(400);
    await settle();
  }

  it("pages under the tab's prefix (ticketsCursor, ticketsPage), in the board order, leaving the page's keys", async () => {
    openAt(PATH, '?id=dev-1&tab=tickets&cursor=c-other&search=other');
    await render(tab());

    expect(lastRead()).toMatchObject({
      first: 20,
      after: null,
      sort: { field: 'order', direction: 'ASC' },
      filter: { deviceIds: ['machine-1'] },
    });
    expect(lastRead()?.search).toBeUndefined();
    expect(pagerRow()).toContain('1–2 of 42 tickets');

    await click(button('Go to next page'));

    expect(Object.fromEntries(urlParams())).toEqual({
      id: 'dev-1',
      tab: 'tickets',
      cursor: 'c-other',
      search: 'other',
      ticketsCursor: 'c-after-p1',
      ticketsPage: '2',
    });
    expect(lastRead()).toMatchObject({ first: 20, after: 'c-after-p1', sort: { field: 'order', direction: 'ASC' } });
    expect(pagerRow()).toContain('21–22 of 42 tickets');
  });

  it('keeps its search in ticketsSearch, and a new search drops its cursor in the same URL write', async () => {
    openAt(PATH, '?id=dev-1&tab=tickets&ticketsCursor=c-40&ticketsPage=3');
    await render(tab());
    expect(lastRead()).toMatchObject({ after: 'c-40' });

    const pushed = await pushedWhile(() => typeSearch('printer'));

    expect(pushed.map(params => params.toString())).toEqual(['id=dev-1&tab=tickets&ticketsSearch=printer']);
    expect(urlParams().toString()).toBe('id=dev-1&tab=tickets&ticketsSearch=printer');
    expect(lastRead()).toMatchObject({ search: 'printer', first: 20, after: null });
  });
});

/**
 * The `/notifications` page reads one page of the active tab per request (50 rows), the cursor in the URL, and pages
 * back on the server. It keeps no connection, so the live bridge tells it to read its page again instead of editing
 * one. Over the real page, the real pager, a real Relay store and a fake network.
 *
 * What matters:
 * - Next writes the cursor and the page, and the row above the table reads "51–100 of N"
 * - a tab switch shows the other tab's first page
 * - a new notification is read on page 1 of New, and page 2 keeps its rows
 * - a burst of read events is one re-read; the page's own actions re-read the page on screen
 * - a page emptied under the reader, and a cursor the server ignored, drop to page 1 with no error screen
 * - the page no longer writes the drawer's unread connection
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type ReactRelay from 'react-relay';
import { RelayEnvironmentProvider } from 'react-relay';
import { commitLocalUpdate, ConnectionHandler, Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));

// The page's own router. The core library's hooks (the URL params, the pager) read and write the document's location
// through the library's navigation shim, so a test puts the URL there (`openAt`) and reads it back.
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The paged table's auto-refresh timer waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => 'https://acme.openframe.ai' } }));
vi.mock('@/app/components/notifications/open-mingo-dialog', () => ({
  canOpenMingoDialogOverPage: () => false,
  openMingoDialog: vi.fn(),
}));
// The sidebar's counts are read after every action; not what these tests are about.
vi.mock('@/graphql/notifications/unread-counts-relay', () => ({ refreshUnreadCounts: vi.fn() }));

// Vitest runs no Relay Babel transform, so each tag resolves to the artifact relay-compiler generated for it.
// react-relay is CJS, so its named exports sit under `default` too.
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<typeof ReactRelay & { default?: typeof ReactRelay }>();
  const artifacts = import.meta.glob<{ default: unknown }>('/src/__generated__/*.graphql.ts');
  const loaded = new Map(
    await Promise.all(Object.entries(artifacts).map(async ([path, load]) => [path, (await load()).default] as const)),
  );
  return {
    ...actual,
    ...actual.default,
    graphql: (text: TemplateStringsArray) => {
      const name = /(?:query|mutation|fragment)\s+(\w+)/.exec(text.join(''))?.[1];
      return loaded.get(`/src/__generated__/${name}.graphql.ts`) ?? {};
    },
  };
});

import { signalNotificationsPage } from '@/graphql/notifications/live-connection-pairs';
import {
  NOTIFICATIONS_CONNECTION_KEY,
  UNFILTERED_NOTIFICATION_PAIR,
} from '@/graphql/notifications/notifications-helpers';
import { NotificationsPageView } from './components/notifications-page-view';

const PAGE_SIZE = 50;
const TOTAL = 120;

const node = (id: string, title: string, read: boolean) => ({
  id,
  severity: 'INFO',
  title,
  description: null,
  createdAt: '2026-11-20T10:00:00Z',
  status: read ? 'READ' : 'UNREAD',
  category: 'GENERIC',
  type: null,
  attributes: null,
});

/** Rows `from`..`from + 49` of a tab: `New 1`… for the unread list, `Read 1`… for the history. */
function rows(read: boolean, from: number) {
  return Array.from({ length: PAGE_SIZE }, (_, index) => {
    const n = from + index;
    return { node: node(`${read ? 'r' : 'n'}-${n}`, `${read ? 'Read' : 'New'} ${n}`, read) };
  });
}

/** What the server does with a page's variables: page 1 without a cursor or with one it cannot read, page 2 after c-50. */
const server = { page2Empty: false };

function notificationsPage(variables: Record<string, unknown>) {
  const read = (variables.filter as { read?: boolean } | undefined)?.read === true;
  if (variables.after === 'c-50') {
    return {
      filteredCount: TOTAL,
      edges: server.page2Empty ? [] : rows(read, 51),
      pageInfo: { hasNextPage: !server.page2Empty, hasPreviousPage: true, startCursor: 'c-51', endCursor: 'c-100' },
    };
  }
  // No cursor, or one the server cannot decode: it answers page 1, which has nothing before it.
  return {
    filteredCount: TOTAL,
    edges: rows(read, 1),
    pageInfo: { hasNextPage: true, hasPreviousPage: false, startCursor: 'c-1', endCursor: 'c-50' },
  };
}

function answer(name: string, variables: Record<string, unknown>): unknown {
  if (name === 'notificationsSectionQuery') return { notifications: notificationsPage(variables) };
  if (name === 'markNotificationReadMutation') return { markNotificationAsRead: true };
  return {};
}

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

/** The operations the environment was asked for, in order, with their variables. */
let requests: SeenRequest[] = [];
let environment: Environment;
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render() {
  environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      return { data: answer(request.name, variables) as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <NotificationsPageView />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle(50);
}

/** The page's URL, as the browser shows it. */
const openAt = (search = '') => window.history.replaceState(null, '', `/notifications${search}`);
const pageReads = () => requests.filter(request => request.name === 'notificationsSectionQuery');
const reads = (name: string) => requests.filter(request => request.name === name);
const pagerRow = () => container.querySelector('[data-table-meta]')?.textContent ?? '';
const urlParams = () => new URLSearchParams(window.location.search);
const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settle(50);
};
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
const PAGE_2 = '?cursor=c-50&page=2';

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  openAt();
  requests = [];
  server.page2Empty = false;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe('the notifications page', () => {
  it("reads the New tab's first page, 50 rows, with its range over the server's total", async () => {
    await render();

    expect(container.textContent).toContain('New 1');
    expect(pageReads()[0]?.variables).toEqual({
      filter: { read: false },
      search: null,
      first: PAGE_SIZE,
      after: null,
      last: null,
      before: null,
    });
    expect(pagerRow()).toContain(`1–50 of ${TOTAL}`);
  });

  it('pages forward with Next: the cursor and the page in the URL, "51–100 of N" above the table', async () => {
    await render();

    await click(button('Go to next page'));

    expect(urlParams().get('cursor')).toBe('c-50');
    expect(urlParams().get('page')).toBe('2');
    expect(pageReads().at(-1)?.variables).toMatchObject({ filter: { read: false }, first: PAGE_SIZE, after: 'c-50' });
    expect(container.textContent).toContain('New 51');
    expect(pagerRow()).toContain(`51–100 of ${TOTAL}`);
  });

  it("shows the other tab's first page on a tab switch, the cursor gone from the URL", async () => {
    openAt(PAGE_2);
    await render();
    expect(pagerRow()).toContain(`51–100 of ${TOTAL}`);

    await click(button('Notifications History'));

    expect(urlParams().get('tab')).toBe('history');
    expect(urlParams().has('cursor')).toBe(false);
    expect(urlParams().has('page')).toBe(false);
    expect(pageReads().at(-1)?.variables).toMatchObject({ filter: { read: true }, after: null, before: null });
    expect(container.textContent).toContain('Read 1');
    expect(pagerRow()).toContain(`1–50 of ${TOTAL}`);
  });

  it("does not write the drawer's unread connection: the page keeps none of its own", async () => {
    await render();

    let drawerList: unknown;
    commitLocalUpdate(environment, store => {
      drawerList = ConnectionHandler.getConnection(
        store.getRoot(),
        NOTIFICATIONS_CONNECTION_KEY,
        UNFILTERED_NOTIFICATION_PAIR.unread,
      );
    });
    expect(drawerList).toBeUndefined();
  });
});

describe('the live bridge on the notifications page', () => {
  it('reads page 1 of New again when a notification arrives', async () => {
    await render();
    const before = pageReads().length;

    act(() => signalNotificationsPage('created'));
    await settle(600);

    expect(pageReads()).toHaveLength(before + 1);
    expect(pageReads().at(-1)?.variables).toMatchObject({ filter: { read: false }, after: null });
  });

  it('leaves page 2 as it is when a notification arrives (only the counts move)', async () => {
    openAt(PAGE_2);
    await render();
    const before = pageReads().length;

    act(() => signalNotificationsPage('created'));
    await settle(600);

    expect(pageReads()).toHaveLength(before);
    expect(pagerRow()).toContain(`51–100 of ${TOTAL}`);
  });

  it('leaves the history alone when a notification arrives: a new one is unread', async () => {
    openAt('?tab=history');
    await render();
    const before = pageReads().length;

    act(() => signalNotificationsPage('created'));
    await settle(600);

    expect(pageReads()).toHaveLength(before);
  });

  it('reads the page on screen once for three read events within 500 ms', async () => {
    openAt(PAGE_2);
    await render();
    const before = pageReads().length;

    act(() => signalNotificationsPage('changed'));
    await settle(100);
    act(() => signalNotificationsPage('changed'));
    await settle(100);
    act(() => signalNotificationsPage('changed'));
    expect(pageReads()).toHaveLength(before);
    await settle(600);

    expect(pageReads()).toHaveLength(before + 1);
    expect(pageReads().at(-1)?.variables).toMatchObject({ after: 'c-50' });
    expect(pagerRow()).toContain(`51–100 of ${TOTAL}`);
  });
});

describe("the notifications page's own actions", () => {
  it('reads page 2 again once the server has a mark-read made there', async () => {
    openAt(PAGE_2);
    await render();
    const before = pageReads().length;

    await click(button('Mark as done'));

    expect(reads('markNotificationReadMutation')).toHaveLength(1);
    expect(reads('markNotificationReadMutation')[0]?.variables).toEqual({ id: 'n-51' });
    expect(pageReads()).toHaveLength(before + 1);
    expect(pageReads().at(-1)?.variables).toMatchObject({ filter: { read: false }, after: 'c-50' });
    expect(urlParams().get('cursor')).toBe('c-50');
  });

  it('drops to page 1 when the re-read finds page 2 empty', async () => {
    openAt(PAGE_2);
    await render();

    server.page2Empty = true;
    await click(button('Mark as done'));
    await settle(50);

    expect(urlParams().has('cursor')).toBe(false);
    expect(pageReads().at(-1)?.variables).toMatchObject({ after: null });
    expect(container.textContent).toContain('New 1');
    expect(pagerRow()).toContain(`1–50 of ${TOTAL}`);
  });
});

describe('a cursor the server ignored', () => {
  it('drops to page 1 when page 2 comes back saying nothing is before it (a cursor changed by hand)', async () => {
    openAt('?cursor=c-tampered&page=2');
    await render();
    await settle(50);

    expect(pageReads()[0]?.variables).toMatchObject({ after: 'c-tampered' });
    expect(urlParams().has('cursor')).toBe(false);
    expect(urlParams().has('page')).toBe(false);
    expect(pageReads().at(-1)?.variables).toMatchObject({ after: null });
    expect(pagerRow()).toContain(`1–50 of ${TOTAL}`);
    expect(container.textContent).not.toContain("Couldn't load");
  });
});

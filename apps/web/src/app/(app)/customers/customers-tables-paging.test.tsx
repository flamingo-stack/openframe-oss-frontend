/**
 * The customers list (Active and Archived tabs) reads one page per request, the cursor in the URL, and pages back on
 * the server (`organizations` takes `last` / `before`). Over the real page, the real pager and a fake network.
 *
 * What matters:
 * - the row above the table holds the page's range over the server's `filteredCount` ("21–40 of 42 customers")
 * - Next writes the next cursor and page to the URL; Prev on a shared link (no history behind it) asks the server for
 *   the page before (`last` / `before`)
 * - a tab switch, a search and the date filter drop the cursor in the same URL write: each shows page 1
 * - a customer change made elsewhere (REST: create, edit, archive, restore) marks the list changed and the page on
 *   screen is read again; a cursor the server refuses drops to page 1 with no error screen
 */

import type { DateFilterResult } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { markListChanged } from '@/lib/list-refresh';

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));

// The page's own router. The core library's hooks (the URL params, the pager, the auto-refresh) read and write the
// document's location through the library's navigation shim, so a test puts the URL there (`openAt`) and reads it back.
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// Add Customer's requirement (RBAC) reads the session: met, as with roles off.
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionRequirement: () => ({ met: true, reason: '' }) }));
// The DEVICES column reads its own tenant-wide map (react-query): not what these tests are about.
vi.mock('./hooks/use-customer-device-counts', () => {
  const answer = { deviceCounts: new Map<string, number>(), isLoading: false };
  return { useCustomerDeviceCounts: () => answer };
});
// The Last Activity header's popover opens on pointer events jsdom does not dispatch: here, a button that applies a
// week, oldest first, as the popover's Apply does.
vi.mock('@/app/components/shared/date-column-header', () => ({
  DateColumnHeader: ({ filter }: { filter: { onApply: (result: DateFilterResult) => void } }) => (
    <button
      onClick={() => filter.onApply({ sort: 'asc', range: { from: new Date(2026, 10, 1), to: new Date(2026, 10, 7) } })}
    >
      Apply a week
    </button>
  ),
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const load = async (modules: Promise<{ default: unknown }>[]) => (await Promise.all(modules)).map(m => m.default);
  const loaded = await load([
    import('@/__generated__/customersTableListQuery.graphql'),
    import('@/__generated__/customersTableList_organization.graphql'),
  ]);
  const names = ['customersTableListQuery', 'customersTableList_organization'];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import CustomersPage from './page';

const PAGE_SIZE = 20;

const organization = (index: number) => ({
  id: `organization-${index}`,
  organizationId: `org-${index}`,
  name: `Customer ${index}`,
  numberOfEmployees: index,
  lastActivityAt: '2026-11-20T10:00:00Z',
  updatedAt: null,
  createdAt: null,
  contactInformation: { contacts: [{ email: `ops@customer-${index}.test` }] },
  image: null,
});

/** One full page of the 42 customers that match, with more after it. */
const PAGE = {
  organizations: {
    filteredCount: 42,
    edges: Array.from({ length: PAGE_SIZE }, (_, index) => ({ node: organization(index + 1) })),
    pageInfo: { startCursor: 'c-start', endCursor: 'c-end', hasNextPage: true, hasPreviousPage: false },
  },
};

/** A cursor the server cannot read: `organizations` answers it with an error and no data. */
const REFUSED_CURSOR = 'c-tampered';

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

/** The operations the environment was asked for, in order, with their variables. */
let requests: SeenRequest[] = [];
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (variables.after === REFUSED_CURSOR) return { data: null as never, errors: [{ message: 'Invalid cursor' }] };
      return { data: PAGE as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

/** The page's URL, as the browser shows it. */
const openAt = (search = '') => window.history.replaceState(null, '', `/customers${search}`);
const reads = () => requests.filter(request => request.name === 'customersTableListQuery');
const pagerRow = () => container.querySelector('[data-table-meta]')?.textContent ?? '';
const urlParams = () => new URLSearchParams(window.location.search);
/**
 * The query of every history entry the page pushed while `run` ran. The library's navigation shim writes the URL with
 * `history.pushState` / `replaceState`; a filter change is ONE push that already has no cursor.
 */
async function pushedWhile(run: () => Promise<void>): Promise<URLSearchParams[]> {
  const pushState = vi.spyOn(window.history, 'pushState');
  try {
    await run();
    return pushState.mock.calls.map(([, , url]) => new URL(String(url), window.location.href).searchParams);
  } finally {
    pushState.mockRestore();
  }
}
const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settle();
};
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
/** Types into the search box as a person does, then waits out its debounce into the URL. */
async function typeSearch(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[placeholder="Search for Customer"]');
  expect(input).toBeTruthy();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(600);
}

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  openAt();
  requests = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe('the customers list', () => {
  it("reads the first page of the tab's customers and puts its range over the server's total above the table", async () => {
    await render(<CustomersPage />);

    expect(container.textContent).toContain('Customer 1');
    expect(reads()[0]?.variables).toMatchObject({
      filter: { status: 'ACTIVE' },
      search: null,
      orderBy: { field: 'LAST_ACTIVITY', direction: 'DESC' },
      first: PAGE_SIZE,
      after: null,
      last: null,
      before: null,
    });
    expect(pagerRow()).toContain('1–20 of 42 customers');
  });

  it('writes the next cursor and page to the URL with Next, and reads that page', async () => {
    await render(<CustomersPage />);

    await click(button('Go to next page'));

    expect(urlParams().get('cursor')).toBe('c-end');
    expect(urlParams().get('page')).toBe('2');
    expect(reads().at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-end', last: null, before: null });
    expect(pagerRow()).toContain('21–40 of 42 customers');
  });

  it('pages back on the server from a shared link: Prev asks for the page before as last / before', async () => {
    openAt('?cursor=c-40&page=3');
    await render(<CustomersPage />);
    expect(reads()[0]?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-40' });
    expect(pagerRow()).toContain('41–');

    await click(button('Go to previous page'));

    expect(urlParams().get('cursor')).toBe('c-start');
    expect(urlParams().get('page')).toBe('2');
    expect(urlParams().get('dir')).toBe('before');
    expect(reads().at(-1)?.variables).toMatchObject({ first: null, after: null, last: PAGE_SIZE, before: 'c-start' });
    expect(pagerRow()).toContain('21–40 of 42 customers');
  });

  it('shows page 1 of the other tab after a tab switch (the cursor leaves in the same URL write)', async () => {
    openAt('?tab=active&cursor=c-40&page=3');
    await render(<CustomersPage />);

    const pushed = await pushedWhile(() => click(button('Archived Customers')));

    expect(pushed.map(params => params.toString())).toEqual(['tab=archived']);
    expect(reads().at(-1)?.variables).toMatchObject({ filter: { status: 'ARCHIVED' }, first: PAGE_SIZE, after: null });
    expect(pagerRow()).toContain('1–20 of 42 customers');
  });

  it('drops the cursor in the same URL write that carries a new search (one history entry)', async () => {
    openAt('?cursor=c-40&page=3');
    await render(<CustomersPage />);

    const pushed = await pushedWhile(() => typeSearch('acme'));

    expect(pushed.map(params => params.toString())).toEqual(['search=acme']);
    expect(reads().at(-1)?.variables).toMatchObject({ search: 'acme', first: PAGE_SIZE, after: null });
  });

  it('drops the cursor in the same URL write that applies the date filter (one history entry)', async () => {
    openAt('?cursor=c-40&page=3');
    await render(<CustomersPage />);

    const pushed = await pushedWhile(() => click(button('Apply a week')));

    expect(pushed).toHaveLength(1);
    expect(Object.fromEntries(pushed[0] ?? [])).toEqual({
      sortDirection: 'asc',
      dateFrom: '2026-11-01',
      dateTo: '2026-11-07',
    });
    const variables = reads().at(-1)?.variables;
    expect(variables).toMatchObject({ orderBy: { direction: 'ASC' }, first: PAGE_SIZE, after: null });
    expect(variables?.filter).toMatchObject({
      status: 'ACTIVE',
      lastActivityFrom: expect.any(String),
      lastActivityTo: expect.any(String),
    });
  });

  it('reads the page on screen again when the list is marked changed (an archive made on the details page)', async () => {
    openAt('?cursor=c-40&page=3');
    await render(<CustomersPage />);
    const before = reads().length;

    act(() => markListChanged('customers'));
    await settle();

    expect(reads()).toHaveLength(before + 1);
    expect(reads().at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-40' });
    expect(container.textContent).toContain('Customer 1');
  });

  it('drops a cursor the server refuses and shows page 1, with no error screen', async () => {
    openAt(`?cursor=${REFUSED_CURSOR}&page=3`);
    await render(<CustomersPage />);
    await settle();

    expect(urlParams().has('cursor')).toBe(false);
    expect(reads().at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: null });
    expect(container.textContent).toContain('Customer 1');
    expect(container.textContent).not.toContain("Couldn't load customers.");
  });
});

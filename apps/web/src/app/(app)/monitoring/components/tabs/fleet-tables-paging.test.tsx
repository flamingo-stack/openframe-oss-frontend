/**
 * Monitoring → Policies and Queries read their Fleet list whole and show it a page at a time (`useClientPager`): the
 * page's offset in the URL under the tab's prefix (`policiesCursor=20&policiesPage=2`), First · Prev · Next above the
 * table. Over the real tabs, the real tables, the real pager and the URL.
 *
 * What matters:
 * - the row above the table holds the page's range over the whole narrowed list ("21–40 of 45 results")
 * - Next writes the tab's own cursor and page; Back and Prev page back, and Prev on a shared link answers the page
 *   before from the rows in hand
 * - a search shows page 1, the cursor leaving in the same URL write as the search
 * - a reload on page 3 while the list is read keeps page 3 (the cursor is not dropped before the rows arrive)
 * - the page's tab switch drops both tabs' cursors
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { Policy } from '../../types/policies.types';
import type { Query } from '../../types/queries.types';

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));

const env = vi.hoisted(() => ({
  policies: [] as Policy[],
  queries: [] as Query[],
  /** The list has not answered yet: no rows, nothing to claim. */
  loading: false,
}));

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
// The page's own router. The core library's hooks (the URL params, the pager, the auto-refresh) read and write the
// document's location through the library's navigation shim, so a test puts the URL there (`openAt`) and reads it back.
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));
// RBAC (CU-17tkuw6b73x): roles off unless a test says otherwise, so every area this page reads is open, as before.
const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied' }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => access.gate !== 'loading',
  usePermissionGate: () => access.gate,
  useAdminRoleGate: () => 'allowed',
}));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/(app)/mingo/hooks/use-generate-with-ai-action', () => ({ useGenerateWithAiAction: () => undefined }));
vi.mock('../confirm-delete-monitoring-modal', () => ({ ConfirmDeleteMonitoringModal: () => null }));
// The Fleet lists, read whole (react-query over REST): the rows a test names, or none while they are read.
vi.mock('../../hooks/use-policies', () => {
  const refetch = () => undefined;
  const deletePolicy = () => undefined;
  return {
    usePolicies: () => ({
      policies: env.loading ? [] : env.policies,
      isLoading: env.loading,
      isOffline: false,
      hasData: !env.loading,
      canClaimEmpty: !env.loading,
      error: null,
      refetch,
      deletePolicy,
    }),
  };
});
vi.mock('../../hooks/use-queries', () => {
  const refetch = () => undefined;
  const deleteQuery = () => undefined;
  return {
    useQueries: () => ({
      queries: env.loading ? [] : env.queries,
      isLoading: env.loading,
      isOffline: false,
      hasData: !env.loading,
      canClaimEmpty: !env.loading,
      error: null,
      refetch,
      deleteQuery,
    }),
  };
});

import Monitoring from '../../page';
import { Policies } from './policies';
import { Queries } from './queries';

const TOTAL = 45;
/** Two-digit numbers, so one name is never inside another ("Policy 01" is not in "Policy 10"). */
const number = (index: number) => String(index).padStart(2, '0');

const policy = (index: number): Policy => ({
  id: index,
  name: `Policy ${number(index)}`,
  query: 'SELECT 1',
  critical: false,
  description: index === TOTAL ? 'Disk encryption on' : 'Checks a setting',
  author_id: 1,
  author_name: 'Maya Chen',
  author_email: 'maya@example.com',
  resolution: '',
  platform: 'darwin',
  calendar_events_enabled: false,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
  passing_host_count: 3,
  failing_host_count: 0,
});

const query = (index: number): Query =>
  ({
    id: index,
    name: `Query ${number(index)}`,
    description: index === TOTAL ? 'Disk encryption on' : 'Reads a setting',
    interval: 3600,
  }) as Query;

let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render(element: React.ReactElement) {
  act(() => root.render(element));
  await settle();
}

const openAt = (search = '') => window.history.replaceState(null, '', `/monitoring${search}`);
const urlParams = () => new URLSearchParams(window.location.search);
const pagerRow = () => container.querySelector('[data-table-meta]')?.textContent ?? '';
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

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  openAt();
  env.policies = Array.from({ length: TOTAL }, (_, index) => policy(index + 1));
  env.queries = Array.from({ length: TOTAL }, (_, index) => query(index + 1));
  env.loading = false;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
  access.gate = 'allowed';
});

describe.each([
  { name: 'Monitoring → Policies', tab: () => <Policies />, prefix: 'policies', row: 'Policy', search: 'Policies' },
  { name: 'Monitoring → Queries', tab: () => <Queries />, prefix: 'queries', row: 'Query', search: 'Queries' },
])('$name', ({ tab, prefix, row, search }) => {
  const cursorKey = `${prefix}Cursor`;
  const pageKey = `${prefix}Page`;
  const shows = (index: number) => container.textContent?.includes(`${row} ${number(index)}`) ?? false;

  /** Types into the search box as a person does, then waits out its debounce into the URL. */
  async function typeSearch(value: string) {
    const input = container.querySelector<HTMLInputElement>(`input[placeholder="Search for ${search}"]`);
    expect(input).toBeTruthy();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(input, value);
      input?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle(400);
  }

  it('shows the first page of the list, with its range above the table', async () => {
    await render(tab());

    expect(shows(1)).toBe(true);
    expect(shows(20)).toBe(true);
    expect(shows(21)).toBe(false);
    expect(pagerRow()).toContain('1–20 of 45 results');
  });

  it("writes the tab's own cursor and page with Next, and Back returns to the first page", async () => {
    await render(tab());

    await click(button('Go to next page'));

    expect(urlParams().get(cursorKey)).toBe('20');
    expect(urlParams().get(pageKey)).toBe('2');
    expect(urlParams().has('cursor')).toBe(false);
    expect(shows(21)).toBe(true);
    expect(shows(1)).toBe(false);
    expect(pagerRow()).toContain('21–40 of 45 results');

    act(() => window.history.back());
    await settle(50);

    expect(urlParams().has(cursorKey)).toBe(false);
    expect(shows(1)).toBe(true);
    expect(shows(21)).toBe(false);
  });

  it("answers Prev on a shared link's page 3 with the page before, from the rows in hand", async () => {
    openAt(`?${cursorKey}=40&${pageKey}=3`);
    await render(tab());
    expect(shows(41)).toBe(true);
    expect(pagerRow()).toContain('41–45 of 45 results');

    await click(button('Go to previous page'));

    expect(urlParams().get(pageKey)).toBe('2');
    expect(shows(21)).toBe(true);
    expect(shows(41)).toBe(false);
    expect(pagerRow()).toContain('21–40 of 45 results');
  });

  it('shows page 1 for a search, the cursor leaving in the same URL write', async () => {
    openAt(`?${cursorKey}=40&${pageKey}=3`);
    await render(tab());

    const pushed = await pushedWhile(() => typeSearch('disk'));

    expect(pushed.map(params => params.toString())).toEqual(['search=disk']);
    expect(shows(TOTAL)).toBe(true);
    expect(pagerRow()).toContain('1–1 of 1 result');
  });

  it('keeps page 3 through a reload while the list is still read', async () => {
    env.loading = true;
    openAt(`?${cursorKey}=40&${pageKey}=3`);
    await render(tab());

    expect(urlParams().get(cursorKey)).toBe('40');

    env.loading = false;
    await render(tab());

    expect(urlParams().get(cursorKey)).toBe('40');
    expect(shows(41)).toBe(true);
    expect(pagerRow()).toContain('41–45 of 45 results');
  });
});

describe('the Monitoring page', () => {
  it("drops both tabs' cursors on a tab switch: the other tab shows its first page", async () => {
    openAt('?tab=policies&policiesCursor=20&policiesPage=2&queriesCursor=20&queriesPage=2');
    await render(<Monitoring />);
    expect(container.textContent).toContain('Policy 21');

    const pushed = await pushedWhile(() => click(button('Queries')));

    expect(pushed.map(params => params.toString())).toEqual(['tab=queries']);
    expect(container.textContent).toContain('Query 01');
    expect(container.textContent).not.toContain('Query 21');
  });
});

/** RBAC (CU-17tkuw6b73x): without View on Monitoring (nor on Devices for the profiles) the page explains itself. */
describe('the Monitoring page without access', () => {
  it('shows an access message instead of the tabs', async () => {
    access.gate = 'denied';
    openAt('?tab=policies');
    await render(<Monitoring />);
    expect(container.querySelector('h1')?.textContent).toBe('No access to Monitoring');
    expect(container.textContent).not.toContain('Policy 01');
  });

  it('draws the tab in its loading form while the answer is pending: no rows and no access message', async () => {
    access.gate = 'loading';
    openAt('?tab=policies');
    await render(<Monitoring />);
    expect(container.textContent).toContain('Policies');
    expect(container.textContent).not.toContain('Policy 01');
    expect(container.textContent).not.toContain('No access');

    access.gate = 'allowed';
    await render(<Monitoring />);
    expect(container.textContent).toContain('Policy 01');
  });
});

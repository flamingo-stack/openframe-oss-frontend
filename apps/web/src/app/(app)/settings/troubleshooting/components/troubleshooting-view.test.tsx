/**
 * The Troubleshooting page against a stubbed Relay layer: what the URL says is
 * what `deviceLogs` is asked for. No device = the whole tenant (`machineIds`
 * null, never `[]`); picked devices and levels reach the variables; the
 * customer filter follows its flag; an empty answer with something narrowed
 * offers Reset, and Reset writes every param in one URL update. The bar names
 * the picks, one request per kind, and the filter modal writes them all at once
 * (the bar itself: `device-logs-toolbar.test.tsx`). A pick reaches
 * the controls at once and the query once the picks settle, both before the URL
 * does; the list shows the query in flight instead of holding the click, and
 * does not page its old rows meanwhile. Each assertion was verified to fail with
 * its guard removed.
 */

import { type NavigationImpl, registerNavigation } from '@flamingo-stack/openframe-frontend-core/embed-shims';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  notFound,
  permanentRedirect,
  redirect,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from 'next/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_LOG_LIST_DEBOUNCE_MS } from '@/app/(app)/devices/hooks/use-deferred-log-list';
import { DEVICE_LOG_SEARCH_DEBOUNCE_MS } from '@/app/(app)/devices/hooks/use-device-log-filters';
import { rawIdOf } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { TroubleshootingView } from './troubleshooting-view';

const spies = vi.hoisted(() => ({
  replace: vi.fn<(href: string) => void>(),
  lazyLoadQuery: vi.fn<(node: unknown, variables: Record<string, unknown>) => unknown>(),
  fetchDevicesPage: vi.fn(),
  loadNext: vi.fn(),
  page: { edges: [] as unknown[], hasNext: false },
  /** The `nodes(ids:)` reads of the picks' names, by raw ids, and what they answer. */
  namesAsked: [] as string[][],
  names: { loading: false, nodes: {} as Record<string, object> },
}));

let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: spies.replace, back: vi.fn() }),
  usePathname: () => '/settings/troubleshooting',
  useSearchParams: () => searchParams,
  useParams: () => ({}),
  redirect: vi.fn(),
  permanentRedirect: vi.fn(),
  notFound: vi.fn(),
}));

// The core lib reads the router through its embed shims, which the app registers at
// boot (`register-embed-shims.ts`); here they get the same mocked hooks.
registerNavigation({
  useRouter,
  usePathname,
  useSearchParams,
  useParams,
  redirect,
  permanentRedirect,
  notFound,
} as NavigationImpl);

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }),
}));

vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('@/lib/api-client', () => ({
  // The customer picker lists organizations through the api client; an empty page keeps it quiet.
  apiClient: {
    post: vi.fn(async () => ({ ok: true, data: { data: { organizations: { edges: [] } } } })),
    get: vi.fn(),
  },
  REQUEST_TIMEOUT_MS: 30_000,
}));
vi.mock('@/app/hooks/use-non-suspending-query', () => ({
  useNonSuspendingQuery: (_query: unknown, { ids }: { ids: string[] }, enabled: boolean) => {
    if (!enabled) return { data: {}, isLoading: false };
    const raw = ids.map(rawIdOf);
    spies.namesAsked.push(raw);
    return {
      data: { nodes: spies.names.loading ? [] : raw.map(id => spies.names.nodes[id] ?? null) },
      isLoading: spies.names.loading,
    };
  },
}));
vi.mock('@/app/(app)/devices/queries/devices-api', () => ({ fetchDevicesPage: spies.fetchDevicesPage }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));

// The list's `graphql` tags need the Relay transform, which vitest has no equivalent
// of; the hooks are stubbed to answer `spies.page` (an empty first page by default).
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useRelayEnvironment: () => ({}),
  useLazyLoadQuery: (node: unknown, variables: Record<string, unknown>) => spies.lazyLoadQuery(node, variables),
  usePaginationFragment: () => ({
    data: { deviceLogs: { edges: spies.page.edges } },
    loadNext: spies.loadNext,
    hasNext: spies.page.hasNext,
    isLoadingNext: false,
  }),
  readInlineData: (_node: unknown, ref: unknown) => ref,
  fetchQuery: () => ({ subscribe: () => ({ unsubscribe: vi.fn() }) }),
}));

class ObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ObserverStub as unknown as typeof ResizeObserver;

/** The sentinels being watched right now: a disconnected observer can no longer fire. */
const observing = new Set<IntersectionObserverStub>();
class IntersectionObserverStub {
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe(): void {
    observing.add(this);
  }
  unobserve(): void {}
  disconnect(): void {
    observing.delete(this);
  }
  /** The sentinel scrolled into view. */
  intersect(): void {
    const entry = { isIntersecting: true, boundingClientRect: { top: 0 }, rootBounds: { bottom: 100 } };
    this.callback([entry as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}
globalThis.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;
window.matchMedia ??= () =>
  ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList;

let container: HTMLDivElement;
let root: Root;

async function mount(query: string) {
  searchParams = new URLSearchParams(query);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <TroubleshootingView />
      </QueryClientProvider>,
    );
  });
}

function lastVariables() {
  const call = spies.lazyLoadQuery.mock.calls.at(-1);
  if (!call) throw new Error('deviceLogs was never asked for');
  return call[1] as {
    machineIds: string[] | null;
    organizationIds: string[] | null;
    filter: { levels?: string[]; from?: string };
  };
}

/** The Level column's funnel: a real button in the table's header. */
function levelFunnel() {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="dialog"]')).find(
    button => button.textContent?.trim() === 'Level',
  );
}

async function press(target: HTMLElement | undefined) {
  if (!target) throw new Error('nothing to press');
  await act(async () => target.click());
}

/** The levels ticked in the Level column's dropdown and applied. */
async function pickLevels(...levels: string[]) {
  await press(levelFunnel());
  const dropdown = document.querySelector('[data-portaled-layer]');
  if (!dropdown) throw new Error('the Level filter did not open');
  const inDropdown = (text: string) =>
    Array.from(dropdown.querySelectorAll('button')).find(button => button.textContent?.trim() === text);
  for (const level of levels) await press(inDropdown(level));
  await press(inDropdown('Apply'));
}

/** The bar's chips (the lib measures a copy of them in an `aria-hidden` layer). */
function chips() {
  return Array.from(container.querySelectorAll<HTMLElement>('button[aria-label^="Remove "]'))
    .filter(remove => !remove.closest('[aria-hidden="true"]'))
    .map(remove => ({ name: remove.parentElement?.textContent?.trim(), remove }));
}

function filterButton() {
  return container.querySelector<HTMLButtonElement>('button[aria-label^="Open filters"]') ?? undefined;
}

function modal() {
  return document.querySelector('[role="dialog"][aria-modal="true"]');
}

function modalButton(text: string) {
  return Array.from(modal()?.querySelectorAll('button') ?? []).find(button => button.textContent?.trim() === text);
}

/** The params the page's last URL write carries. */
function written() {
  const href = spies.replace.mock.calls.at(-1)?.[0] ?? '';
  return new URLSearchParams(href.split('?')[1] ?? '');
}

function refreshButton() {
  return Array.from(container.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Refresh');
}

function searchInput() {
  const input = container.querySelector<HTMLInputElement>('input[aria-label="Search device logs"]');
  if (!input) throw new Error('no search box');
  return input;
}

/** A keystroke as React sees it: the native setter, then the event its onChange listens to. */
function typeInto(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Whether the list draws its loading rows (its own skeleton) in place of its lines or its empty state. */
function listLoading() {
  return container.querySelector('[data-loading-item]') !== null;
}

function buttonByText(text: string) {
  return Array.from(container.querySelectorAll('button')).find(button => button.textContent?.trim() === text);
}

/** What relay-runtime throws for a query whose answer is only errors: the GraphQL errors ride on `source`. */
function graphqlFailure(code: string, message: string) {
  return Object.assign(new Error(`No data returned for operation \`deviceLogsListQuery\`, got error(s):\n${message}`), {
    source: { errors: [{ message, extensions: { code, httpStatus: 404 } }] },
  });
}

function logEdge(cursor: string) {
  return {
    cursor,
    node: {
      timestamp: '2026-10-09T12:00:00Z',
      agentTimestamp: null,
      level: 'ERROR',
      message: 'disk full',
      machineId: 'm-1',
      hostname: 'host-1',
      count: 1,
    },
  };
}

/** Holds the lines asked for with a level in the filter; the returned call lets them land. */
function holdLevelLines() {
  let release = () => {};
  const inFlight = new Promise<void>(resolve => {
    release = resolve;
  });
  let answered = false;
  spies.lazyLoadQuery.mockImplementation((_node, variables) => {
    const { levels } = variables.filter as { levels?: string[] };
    if (levels && !answered) throw inFlight;
    return {};
  });
  return () =>
    act(async () => {
      answered = true;
      release();
      await inFlight;
    });
}

async function settle() {
  await act(async () => {
    vi.advanceTimersByTime(DEVICE_LOG_LIST_DEBOUNCE_MS);
  });
}

function flags(enabled: boolean) {
  useFeatureFlagsStore.getState().setFlags([{ name: 'device-logs-customer-filter', enabled }]);
}

beforeEach(() => {
  vi.useFakeTimers();
  useFeatureFlagsStore.getState().reset();
  flags(false);
  spies.replace.mockReset();
  spies.lazyLoadQuery.mockReset().mockReturnValue({});
  spies.loadNext.mockReset();
  spies.page = { edges: [], hasNext: false };
  spies.namesAsked = [];
  spies.names = { loading: false, nodes: {} };
  observing.clear();
  spies.fetchDevicesPage.mockReset().mockResolvedValue({
    devices: [],
    pageInfo: { hasNextPage: false },
    filteredCount: 0,
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
});

describe('TroubleshootingView', () => {
  it('asks for the whole tenant over the last hour when nothing is picked', async () => {
    await mount('');
    const variables = lastVariables();
    expect(variables.machineIds).toBeNull();
    expect(variables.organizationIds).toBeNull();
    expect(variables.filter.levels).toBeUndefined();
    // The page opens on the last hour, not the device tab's day.
    const from = Date.parse(variables.filter.from ?? '');
    expect(Math.abs(Date.now() - from - 60 * 60 * 1000)).toBeLessThan(5_000);
    // The window is named though nothing is picked: no chip and no count say it.
    expect(container.textContent).toContain('Logs from the last hour');
    expect(chips()).toEqual([]);
    expect(filterButton()?.getAttribute('aria-label')).toBe('Open filters');
    expect(container.textContent).toContain('No logs in this range');
    expect(container.textContent).not.toContain('Reset filters');
  });

  it('names the window and offers the auto-refresh in one row under the pinned bar', async () => {
    await mount('');
    const row = container.querySelector('[data-table-meta]');
    expect(row?.textContent).toContain('Logs from the last hour');
    expect(row?.querySelector('button[aria-label^="Auto-refresh"]')).not.toBeNull();
    // The bar holds the search and the filter button only: the row scrolls away with the lines.
    const bar = container.querySelector('[data-table-frame-toolbar]');
    expect(bar?.querySelector('button[aria-label^="Open filters"]')).not.toBeNull();
    expect(bar?.querySelector('button[aria-label^="Auto-refresh"]')).toBeNull();
  });

  it('sends the picked devices and levels from the URL', async () => {
    await mount('device=m-1&device=m-2&device=m-1&logLevels=ERROR&logLevels=WARN');
    const variables = lastVariables();
    expect(variables.machineIds).toEqual(['m-1', 'm-2']);
    expect(variables.filter.levels).toEqual(['ERROR', 'WARN']);
    expect(container.textContent).toContain('Reset filters');
  });

  it('sends the picked customers once the flag is on, and ignores them while it is off', async () => {
    flags(true);
    await mount('customer=org-1&customer=org-2&device=m-1');
    expect(lastVariables().organizationIds).toEqual(['org-1', 'org-2']);
    expect(lastVariables().machineIds).toEqual(['m-1']);
    // Customers no one knows: their chips say the ids.
    expect(chips().map(({ name }) => name)).toEqual(['org-1', 'org-2', 'm-1']);

    await act(async () => {
      root.unmount();
    });
    flags(false);
    await mount('customer=org-1');
    expect(lastVariables().organizationIds).toBeNull();
    expect(container.textContent).not.toContain('org-1');
  });

  it('asks only for the picked customers when the flag answers after the page, never for the whole tenant', async () => {
    useFeatureFlagsStore.getState().reset();
    await mount('customer=org-1');
    await settle();
    // Not answered: the list is its loading form, and nothing is asked for.
    expect(spies.lazyLoadQuery).not.toHaveBeenCalled();
    expect(listLoading()).toBe(true);

    await act(() => Promise.resolve(flags(true)));
    expect(lastVariables().organizationIds).toEqual(['org-1']);
    const asked = spies.lazyLoadQuery.mock.calls.map(([, variables]) => variables.organizationIds);
    expect(asked.every(ids => JSON.stringify(ids) === '["org-1"]')).toBe(true);
  });

  it('never sends the picked customers when the flag answers off after the page', async () => {
    useFeatureFlagsStore.getState().reset();
    await mount('customer=org-1');
    await act(() => Promise.resolve(flags(false)));
    await settle();

    expect(lastVariables().organizationIds).toBeNull();
    expect(spies.lazyLoadQuery.mock.calls.every(([, variables]) => variables.organizationIds === null)).toBe(true);
  });

  it('shows the levels picked in the Level column at once, and asks for their lines once the picks settle', async () => {
    await mount('');
    await pickLevels('ERROR', 'WARN');
    // The URL is still the old one (the mocked router never lands a write): the bar follows the intent anyway.
    expect(chips().map(({ name }) => name)).toEqual(['ERROR', 'WARN']);
    expect(filterButton()?.getAttribute('aria-label')).toBe('Open filters (1 applied)');
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(written().getAll('logLevels')).toEqual(['ERROR', 'WARN']);
    // The request waits out the debounce, then follows the intent too.
    expect(lastVariables().filter.levels).toBeUndefined();
    await settle();
    expect(lastVariables().filter.levels).toEqual(['ERROR', 'WARN']);
  });

  it('takes all four levels picked in the column as no filter', async () => {
    await mount('logLevels=ERROR');
    await pickLevels('DEBUG', 'INFO', 'WARN');
    expect(written().getAll('logLevels')).toEqual([]);
    expect(chips()).toEqual([]);
    await settle();
    expect(lastVariables().filter.levels).toBeUndefined();
  });

  it('asks once for a run of picks, with the last of them', async () => {
    await mount('logLevels=ERROR&logLevels=WARN&logLevels=INFO');
    await press(chips()[0].remove);
    await press(chips()[0].remove);
    await settle();
    const asked = spies.lazyLoadQuery.mock.calls.map(
      ([, variables]) => (variables.filter as { levels?: string[] }).levels,
    );
    // The first pick never became a request of its own; the second composed with it.
    expect(asked).not.toContainEqual(['WARN', 'INFO']);
    expect(asked.at(-1)).toEqual(['INFO']);
  });

  it('writes the search once the typing stops, not at a pause between words, and asks for it once', async () => {
    await mount('');
    const type = async (values: string[], gapMs: number) => {
      for (const value of values) {
        await act(async () => {
          typeInto(searchInput(), value);
          vi.advanceTimersByTime(gapMs);
        });
      }
    };
    // A word, then the kind of pause that comes before the next one.
    await type(['d', 'di', 'dis', 'disk'], 100);
    await act(async () => {
      vi.advanceTimersByTime(300 - 100);
    });
    expect(searchInput().value).toBe('disk');
    expect(spies.replace).not.toHaveBeenCalled();

    await type(['disk ', 'disk f', 'disk fu', 'disk ful', 'disk full'], 100);
    await act(async () => {
      vi.advanceTimersByTime(DEVICE_LOG_SEARCH_DEBOUNCE_MS - 100);
    });
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(new URLSearchParams(spies.replace.mock.calls[0][0].split('?')[1] ?? '').get('logSearch')).toBe('disk full');

    await settle();
    const searched = spies.lazyLoadQuery.mock.calls
      .map(([, variables]) => (variables.filter as { contains?: string[] }).contains)
      .filter(contains => contains !== undefined);
    expect(new Set(searched.map(contains => contains.join(' ')))).toEqual(new Set(['disk full']));
  });

  it('does not page the old list while the next one is on its way', async () => {
    spies.page = { edges: [logEdge('c-1')], hasNext: true };
    await mount('');
    await act(async () => {
      for (const observer of observing) observer.intersect();
    });
    // The wiring: at the bottom of a settled list, the older page is asked for.
    expect(spies.loadNext).toHaveBeenCalledTimes(1);

    spies.loadNext.mockClear();
    await pickLevels('ERROR');
    await act(async () => {
      for (const observer of observing) observer.intersect();
    });
    expect(spies.loadNext).not.toHaveBeenCalled();
  });

  it('keeps the list on screen as loading while the picked lines are in flight', async () => {
    await mount('');
    const land = holdLevelLines();

    const funnel = levelFunnel();
    await pickLevels('ERROR');
    // The pick is not held by the query: its chip shows, and the list in place of its empty
    // state shows it is loading, through the debounce and the request alike, with Refresh off.
    expect(chips().map(({ name }) => name)).toEqual(['ERROR']);
    expect(container.textContent).not.toContain('No logs in this range');
    expect(listLoading()).toBe(true);
    expect(refreshButton()?.disabled).toBe(true);

    await settle();
    expect(lastVariables().filter.levels).toEqual(['ERROR']);
    expect(listLoading()).toBe(true);
    // The header is not part of the loading: the funnel the pick came from keeps its place and the focus.
    expect(levelFunnel()).toBe(funnel);
    expect(document.activeElement).toBe(funnel);
    expect(refreshButton()?.disabled).toBe(true);

    await land();
    expect(container.textContent).toContain('No logs in this range');
    expect(listLoading()).toBe(false);
    expect(refreshButton()?.disabled).toBe(false);
    expect(levelFunnel()).toBe(funnel);
    expect(document.activeElement).toBe(funnel);
  });

  it('keeps the Level filter open, with its ticks, when the lines of an earlier pick land', async () => {
    await mount('');
    const land = holdLevelLines();
    await pickLevels('ERROR');
    await settle();
    expect(listLoading()).toBe(true);

    // Opened again before the lines are there, with one more level ticked and not applied.
    await press(levelFunnel());
    const dropdown = document.querySelector('[data-portaled-layer]');
    await press(Array.from(dropdown?.querySelectorAll('button') ?? []).find(b => b.textContent?.trim() === 'WARN'));

    await land();
    expect(listLoading()).toBe(false);
    expect(document.querySelector('[data-portaled-layer]')).toBe(dropdown);
    expect(spies.replace).toHaveBeenCalledTimes(1);
    await press(Array.from(dropdown?.querySelectorAll('button') ?? []).find(b => b.textContent?.trim() === 'Apply'));
    expect(written().getAll('logLevels')).toEqual(['ERROR', 'WARN']);
  });

  it('leaves the focus and the text in the search box when the picked lines land', async () => {
    await mount('');
    const land = holdLevelLines();
    await pickLevels('ERROR');
    await settle();
    expect(listLoading()).toBe(true);

    const input = searchInput();
    await act(async () => {
      input.focus();
      typeInto(input, 'dis');
    });
    await land();
    expect(listLoading()).toBe(false);
    expect(searchInput()).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('dis');
  });

  it('answers an unknown customer with "Customer not found" and clears just that id from the URL', async () => {
    flags(true);
    spies.lazyLoadQuery.mockImplementation((_node, variables) => {
      if ((variables.organizationIds as string[] | null)?.includes('bad-org'))
        throw graphqlFailure('ORGANIZATION_NOT_FOUND', 'Organization not found: bad-org');
      return {};
    });
    await mount('customer=org-1&customer=bad-org');
    expect(container.textContent).toContain('Customer not found');
    expect(container.textContent).not.toContain("Couldn't load device logs.");
    expect(buttonByText('Try Again')).toBeUndefined();

    await act(async () => {
      buttonByText('Clear filter')?.click();
    });
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(written().getAll('customer')).toEqual(['org-1']);

    // The new pick reaches the list once it settles, and the boundary lets it through.
    await settle();
    expect(lastVariables().organizationIds).toEqual(['org-1']);
    expect(container.textContent).not.toContain('Customer not found');
    expect(container.textContent).toContain('No logs in this range');
  });

  it('answers an unknown device with "Device not found" and clears it from the URL', async () => {
    spies.lazyLoadQuery.mockImplementation((_node, variables) => {
      if ((variables.machineIds as string[] | null)?.includes('m-gone'))
        throw graphqlFailure('DEVICE_NOT_FOUND', 'Machine not found: m-gone');
      return {};
    });
    await mount('device=m-gone');
    expect(container.textContent).toContain('Device not found');

    await act(async () => {
      buttonByText('Clear filter')?.click();
    });
    expect(written().getAll('device')).toEqual([]);
    await settle();
    expect(lastVariables().machineIds).toBeNull();
    expect(container.textContent).toContain('No logs in this range');
  });

  it('keeps the generic load error for any other failure', async () => {
    spies.lazyLoadQuery.mockImplementation(() => {
      throw graphqlFailure('INTERNAL_ERROR', 'An unexpected error occurred. Please try again later.');
    });
    await mount('device=m-1');
    expect(container.textContent).toContain("Couldn't load device logs.");
    expect(container.textContent).not.toContain('Device not found');
    expect(buttonByText('Clear filter')).toBeUndefined();
  });

  it('opens a line in the Log Details drawer and marks its row until the drawer closes', async () => {
    spies.page = { edges: [logEdge('c-1'), logEdge('c-2')], hasNext: false };
    await mount('');
    // The tenant-wide list names each line's device in a column of its own.
    expect(container.textContent).toContain('Device');
    expect(container.textContent).toContain('host-1');
    const rows = () => Array.from(container.querySelectorAll<HTMLElement>('[data-loading-item]'));
    expect(rows()).toHaveLength(2);
    expect(document.body.textContent).not.toContain('Log Details');

    await act(async () => {
      rows()[1].click();
    });
    expect(document.body.textContent).toContain('Log Details');
    expect(rows()[1].getAttribute('aria-current')).toBe('true');
    expect(rows()[0].getAttribute('aria-current')).toBeNull();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(container.querySelector('[data-loading-item][aria-current]')).toBeNull();
  });

  it('resets the customers, the devices and the log params in one URL write', async () => {
    flags(true);
    await mount('customer=org-1&device=m-1&logLevels=ERROR&logRange=7d');
    const reset = Array.from(container.querySelectorAll('button')).find(
      button => button.textContent?.trim() === 'Reset filters',
    );
    expect(reset).toBeDefined();
    await act(async () => {
      reset?.click();
    });
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(written().getAll('customer')).toEqual([]);
    expect(written().getAll('device')).toEqual([]);
    expect(written().getAll('logLevels')).toEqual([]);
    expect(written().get('logRange')).toBeNull();
  });

  it('names the picks of a link, one request per kind, in the chips and in the modal', async () => {
    flags(true);
    spies.names.nodes = {
      'org-1': { __typename: 'Organization', organizationId: 'org-1', name: 'Acme', image: null },
      'm-1': { __typename: 'Machine', machineId: 'm-1', nickname: "Ann's laptop", displayName: null, hostname: 'x' },
    };
    await mount('customer=org-1&device=m-1&device=m-gone&device=m-1');
    // A device no one knows keeps its id.
    expect(chips().map(({ name }) => name)).toEqual(['Acme', "Ann's laptop", 'm-gone']);
    expect(new Set(spies.namesAsked.map(ids => ids.join()))).toEqual(new Set(['org-1', 'm-1,m-gone']));
    expect(filterButton()?.getAttribute('aria-label')).toBe('Open filters (2 applied)');

    await press(filterButton());
    expect(modal()?.textContent).toContain('Acme');
    expect(modal()?.textContent).toContain("Ann's laptop");
    expect(modal()?.textContent).not.toContain('org-1');
  });

  it('says what the picks are while their names are read, not their ids', async () => {
    flags(true);
    spies.names.loading = true;
    await mount('customer=org-1&device=m-1');
    expect(chips().map(({ name }) => name)).toEqual(['Customer', 'Device']);
  });

  it('takes one customer or device back from its chip', async () => {
    flags(true);
    await mount('customer=org-1&customer=%20org-2&device=m-1&logSearch=disk');
    await press(chips().find(({ name }) => name === 'org-2')?.remove);
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(written().getAll('customer')).toEqual(['org-1']);
    expect(written().getAll('device')).toEqual(['m-1']);

    await press(chips().find(({ name }) => name === 'm-1')?.remove);
    // Composed with the write before it, which the URL never landed.
    expect(written().getAll('customer')).toEqual(['org-1']);
    expect(written().getAll('device')).toEqual([]);
    expect(written().get('logSearch')).toBe('disk');
  });

  it('applies the modal in one write, with every filter it was not asked to change', async () => {
    flags(true);
    await mount('customer=org-1&device=m-1&logLevels=ERROR&logRange=7d&logSearch=disk');
    await press(filterButton());
    for (const field of ['Customer', 'Device', 'Time Range', 'Level']) expect(modal()?.textContent).toContain(field);
    // The first field's chip: the customer, taken out in the modal only.
    await press(modal()?.querySelector<HTMLElement>('button[aria-label^="Remove "]') ?? undefined);
    expect(spies.replace).not.toHaveBeenCalled();

    await press(modalButton('Apply Filters'));
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(written().getAll('customer')).toEqual([]);
    expect(written().getAll('device')).toEqual(['m-1']);
    expect(written().getAll('logLevels')).toEqual(['ERROR']);
    expect(written().get('logRange')).toBe('7d');
    expect(written().get('logSearch')).toBe('disk');
    await settle();
    // Gone once its closing animation is over.
    expect(modal()).toBeNull();
    expect(lastVariables()).toMatchObject({
      organizationIds: null,
      machineIds: ['m-1'],
      filter: { levels: ['ERROR'], contains: ['disk'] },
    });
    expect(chips().map(({ name }) => name)).toEqual(['m-1', 'Last 7 days', 'ERROR']);
  });

  it('resets the modal in one write and keeps the search text', async () => {
    flags(true);
    await mount('customer=org-1&device=m-1&logLevels=ERROR&logRange=7d&logSearch=disk');
    await press(filterButton());
    await press(modalButton('Reset Filters'));
    expect(spies.replace).toHaveBeenCalledTimes(1);
    expect(written().toString()).toBe('logSearch=disk');
    expect(chips()).toEqual([]);
  });

  it("offers the picked customers' devices in the modal, before Apply", async () => {
    flags(true);
    await mount('customer=org-1');
    // The page itself lists no devices: the modal's field does, once it is open.
    expect(spies.fetchDevicesPage).not.toHaveBeenCalled();
    await press(filterButton());
    expect(spies.fetchDevicesPage.mock.lastCall?.[0].filter.organizationIds).toEqual(['org-1']);

    // The customer taken out of the modal's own picks: every device again, and no URL write yet.
    await press(modal()?.querySelector<HTMLElement>('button[aria-label^="Remove "]') ?? undefined);
    expect(spies.fetchDevicesPage.mock.lastCall?.[0].filter.organizationIds).toBeUndefined();
    expect(spies.replace).not.toHaveBeenCalled();
  });

  it('has no customers while their filter is off, and leaves the param of a link alone', async () => {
    await mount('customer=org-1&device=m-1&logLevels=ERROR');
    expect(chips().map(({ name }) => name)).toEqual(['m-1', 'ERROR']);
    expect(spies.namesAsked.flat()).not.toContain('org-1');
    await press(filterButton());
    expect(modal()?.textContent).not.toContain('Customer');
    await press(chips().find(({ name }) => name === 'ERROR')?.remove);
    expect(written().getAll('customer')).toEqual(['org-1']);
  });
});

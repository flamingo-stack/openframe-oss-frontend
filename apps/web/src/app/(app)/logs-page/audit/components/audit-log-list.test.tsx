/**
 * The audit list reads one page of 20 per request, its cursor in the URL under the `audit` prefix, and reads its
 * funnels' options only when one opens. Over the real list, the real pager and a fake network; the table is the real
 * one, captured so a test can open a funnel as the header does (`meta.filter.onOpenChange`).
 *
 * What matters:
 * - loading the list asks for no counts; the first page lists only the events that started a chain (`topLevelOnly`),
 *   with no `direction`, and the range reads "1–2 results"
 * - opening a funnel sends one `auditEventFilters` request for its own list, under the list's filter without
 *   `topLevelOnly`; the narrow layout's sheet opens every funnel in one pass, and they share one request
 * - a search or a tick lists the child events too, in one request, and drops the cursor in the same URL write
 * - the window (`occurredFrom`) moves on a change or a Refresh, never on a render
 * - the default window has no Time chip; another one has, and its X goes back to the default
 * - a custom range from the link is held to the last 92 days: the request, the chip and the picker read the same days,
 *   and one with no day left in them reads as the default window; the link is left as it is
 * - Refresh on a later page reads the first page; an empty log, a missed narrowing and a failed read each say so
 * - the gear offers "Reset to default" (a table opts in to it)
 * - auto-refresh as on Logs: the picker after the pager, the page re-read every 30 s by default, none when it is off
 * - a device's Activity opened before the device is read reads once, by the device's id, never by an empty one
 */

import { endOfDay, startOfDay } from 'date-fns';
import { act, createRef, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveTable as RealLiveTable } from '@/app/components/shared/live-table';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

interface CapturedColumn {
  columnDef: {
    meta?: { filter?: { onOpenChange?: (open: boolean) => void; loading?: boolean; options?: { label: string }[] } };
  };
  setFilterValue: (value: unknown) => void;
}
interface CapturedGroup {
  id: string;
  onOpenChange?: (open: boolean) => void;
}

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));
/** Whether the workspace is open: the auto-refresh ticks only then. Closed unless a test opens it. */
const subscription = vi.hoisted(() => ({ open: false }));
const captured = vi.hoisted(() => ({
  table: null as null | { getColumn: (id: string) => CapturedColumn | undefined },
  sheet: [] as CapturedGroup[],
  picker: undefined as unknown,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => subscription.open,
}));
// The agents' marks are drawn from their server identities, provided at the app's root: a stand-in here.
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <span data-agent-mark />,
}));
// The narrow layout's filter sheet: its groups, as the sheet would call them on opening. The custom range's picker,
// real, with the days it is given captured.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => {
  const actual = await importOriginal<{ DatePicker: (props: { value?: unknown }) => ReactElement }>();
  const Picker = actual.DatePicker;
  return {
    ...actual,
    FilterModal: ({ filterGroups }: { filterGroups: CapturedGroup[] }) => {
      captured.sheet = filterGroups;
      return null;
    },
    DatePicker: (props: Parameters<typeof Picker>[0]) => {
      captured.picker = props.value;
      return <Picker {...props} />;
    },
  };
});
// The real table, kept for the test: its columns carry the funnels as the header reads them.
vi.mock('@/app/components/shared/live-table', async importOriginal => {
  const actual = await importOriginal<{ LiveTable: typeof RealLiveTable }>();
  const Live = actual.LiveTable;
  return {
    ...actual,
    LiveTable: (props: Parameters<typeof Live>[0]) => {
      if (props.table) captured.table = props.table as never;
      return <Live {...props} />;
    },
  };
});

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const load = async (modules: Promise<{ default: unknown }>[]) => (await Promise.all(modules)).map(m => m.default);
  const loaded = await load([
    import('@/__generated__/auditLogTableQuery.graphql'),
    import('@/__generated__/auditRow_event.graphql'),
    import('@/__generated__/useAuditLogFacetsQuery.graphql'),
  ]);
  const names = ['auditLogTableQuery', 'auditRow_event', 'useAuditLogFacetsQuery'];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { ActivityTab } from '@/app/(app)/devices/components/tabs/activity-tab';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { AUDIT_SEARCH_PLACEHOLDER, auditPickerBounds, auditTimeLabel } from '../lib/audit-filters';
import { DEVICE_AUDIT_SEARCH_PLACEHOLDER, deviceAuditPlace, sessionAuditPlace } from '../lib/audit-place';
import { CHILD_EVENT_HINT } from './audit-log-columns';
import { AUDIT_LOAD_ERROR_MESSAGE, AuditLogList, type AuditLogListRef, CHAIN_STARTERS_HINT } from './audit-log-list';

const DAY = 24 * 60 * 60 * 1000;
const ANCHOR = Date.parse('2026-12-08T12:00:00.000Z');

const node = (id: string, actionLabel: string, fields: Record<string, unknown> = {}) => ({
  id: `AuditEvent:${id}`,
  eventId: id,
  occurredAt: '2026-12-08T09:32:41Z',
  action: 'ticket.update',
  actionLabel,
  outcome: 'SUCCESS',
  actorType: 'USER',
  actorName: 'Kai Novak',
  actorEmail: 'kai@acme.test',
  onBehalfOfName: null,
  sourceIp: null,
  originTool: null,
  correlationId: null,
  parentEventId: null,
  hasFailures: false,
  organizationId: 'org-1',
  organizationName: 'Acme Logistics',
  organization: { id: 'Organization:org-1', name: 'Acme Logistics' },
  deviceId: null,
  deviceName: null,
  device: null,
  targetType: 'TICKET',
  targetTypeLabel: 'Ticket',
  targetId: 'tkt-9',
  targetName: 'Printer offline',
  ...fields,
});

const PAGE = {
  auditEvents: {
    edges: [
      { cursor: 'c-1', node: node('evt-1', 'Ticket edited') },
      { cursor: 'c-2', node: node('evt-2', 'Script run', { action: 'script.run', hasFailures: true }) },
    ],
    pageInfo: { startCursor: 'c-1', endCursor: 'c-2', hasNextPage: true, hasPreviousPage: false },
  },
  tenantInfo: { id: 'TenantInfo:1', name: 'Acme MSP' },
};
const EMPTY = { ...PAGE, auditEvents: { ...PAGE.auditEvents, edges: [] } };
const option = (value: string, label: string, count: number) => ({ value, label, count });
const FACETS = {
  auditEventFilters: {
    actorTypes: [option('USER', 'User', 3), option('MINGO', 'Mingo', 1)],
    actions: [option('ticket.update', 'Ticket edited', 4)],
    targetTypes: [option('TICKET', 'Ticket', 4)],
    organizations: [option('org-1', 'Acme Logistics', 2)],
    withoutOrganizationCount: 2,
    outcomes: [option('SUCCESS', 'Success', 4)],
    filteredCount: 4,
  },
};

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

let requests: SeenRequest[] = [];
/** What the list query answers: a page, or a failure. */
let listAnswer: () => object = () => PAGE;
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

/** The environment of the last `render`: `rerender` draws a new element over the same store and network. */
let environment: Environment;

async function render(element: ReactElement) {
  environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (request.name === 'auditLogTableQuery') return { data: listAnswer() as never };
      return { data: FACETS as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

async function rerender(element: ReactElement) {
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

const openAt = (search = '') => window.history.replaceState(null, '', `/logs-page${search}`);
const reads = () => requests.filter(request => request.name === 'auditLogTableQuery');
const facetReads = () => requests.filter(request => request.name === 'useAuditLogFacetsQuery');
const filterOf = (request: SeenRequest | undefined) => request?.variables.filter as Record<string, unknown> | undefined;
const urlParams = () => new URLSearchParams(window.location.search);
const pagerRow = () => container.querySelector('[data-grid-meta], [data-table-meta]')?.textContent ?? '';
const column = (id: string) => {
  const found = captured.table?.getColumn(id);
  expect(found).toBeTruthy();
  return found as CapturedColumn;
};
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
/** Types into the search box as a person does, then waits out its debounce into the URL. */
async function typeSearch(value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[placeholder="${AUDIT_SEARCH_PLACEHOLDER}"]`);
  expect(input).toBeTruthy();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(400);
}

beforeEach(() => {
  stubLayoutApis();
  openAt();
  requests = [];
  listAnswer = () => PAGE;
  captured.table = null;
  captured.sheet = [];
  captured.picker = undefined;
  // "Now", one second later at every reading: a window taken on a render would move between renders.
  let reading = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => ANCHOR + 1000 * reading++);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
  subscription.open = false;
});

describe('the audit list', () => {
  it('reads the first page of chain starters with no direction and no count request, its range with no total', async () => {
    await render(<AuditLogList />);

    expect(container.textContent).toContain('Ticket edited');
    expect(reads()).toHaveLength(1);
    expect(reads()[0]?.variables).toMatchObject({ first: 20, after: null, search: null });
    expect(reads()[0]?.variables).not.toHaveProperty('direction');
    expect(filterOf(reads()[0])).toMatchObject({ topLevelOnly: true });
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBe(ANCHOR - 92 * DAY);
    expect(facetReads()).toHaveLength(0);
    expect(container.textContent).toContain(CHAIN_STARTERS_HINT);
    expect(pagerRow()).toContain('1–2 results');
  });

  it('offers Reset to default in the gear', async () => {
    await render(<AuditLogList />);
    const gear = button('Table settings');
    expect(gear).toBeTruthy();
    act(() => {
      gear?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
    });
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(item => item.textContent);
    expect(items).toContain('Reset to default');
  });

  it("sends the URL's auditCursor as after, labels the range with auditPage, and ignores the Logs tab's cursor", async () => {
    openAt('?auditCursor=c-40&auditPage=3&cursor=logs-cursor&page=7');
    await render(<AuditLogList />);

    expect(reads()[0]?.variables).toMatchObject({ first: 20, after: 'c-40' });
    expect(pagerRow()).toContain('41–42 results');
  });

  it("opens a funnel with one request for its own list, under the list's filter without topLevelOnly", async () => {
    await render(<AuditLogList />);
    const listFilter = filterOf(reads()[0]);

    act(() => column('action').columnDef.meta?.filter?.onOpenChange?.(true));
    expect(column('action').columnDef.meta?.filter?.loading).toBe(true);
    await settle();

    expect(facetReads()).toHaveLength(1);
    expect(facetReads()[0]?.variables).toMatchObject({
      list: true,
      actions: true,
      actorTypes: false,
      targetTypes: false,
      organizations: false,
      outcomes: false,
      search: null,
    });
    const { topLevelOnly: _dropped, ...withoutChainRule } = listFilter ?? {};
    expect(filterOf(facetReads()[0])).toEqual(withoutChainRule);
    expect(column('action').columnDef.meta?.filter?.loading).toBe(false);
    expect(column('action').columnDef.meta?.filter?.options?.map(entry => entry.label)).toEqual(['Ticket edited']);
    // The funnel's re-render took no new window: the list was not read again.
    expect(reads()).toHaveLength(1);
  });

  it('offers the tenant\'s own events as "<tenant> (no customer)" in the Customer funnel', async () => {
    await render(<AuditLogList />);

    act(() => column('customer').columnDef.meta?.filter?.onOpenChange?.(true));
    await settle();

    expect(column('customer').columnDef.meta?.filter?.options?.map(entry => entry.label)).toEqual([
      'Acme MSP (no customer)',
      'Acme Logistics',
    ]);
  });

  it("asks for every funnel's list in one request when the narrow layout's sheet opens them in one pass", async () => {
    await render(<AuditLogList />);
    expect(captured.sheet.map(group => group.id)).toEqual(['actor', 'action', 'target', 'customer', 'outcome']);

    act(() => {
      for (const group of captured.sheet) group.onOpenChange?.(true);
    });
    await settle();

    expect(facetReads()).toHaveLength(1);
    expect(facetReads()[0]?.variables).toMatchObject({
      actorTypes: true,
      actions: true,
      targetTypes: true,
      organizations: true,
      outcomes: true,
    });
  });

  it('puts a search under auditSearch, drops the cursor in the same write, and lists child events in one read', async () => {
    openAt('?auditCursor=c-40&auditPage=3');
    await render(<AuditLogList />);
    requests = [];

    await typeSearch('kai');

    expect(urlParams().get('auditSearch')).toBe('kai');
    expect(urlParams().has('search')).toBe(false);
    expect(urlParams().has('auditCursor')).toBe(false);
    expect(urlParams().has('auditPage')).toBe(false);
    expect(reads()).toHaveLength(1);
    expect(reads()[0]?.variables).toMatchObject({ search: 'kai', after: null });
    expect(filterOf(reads()[0])).not.toHaveProperty('topLevelOnly');
    expect(container.textContent).not.toContain(CHAIN_STARTERS_HINT);
  });

  it('lists child events once a funnel has a tick, and names the tick in its chip', async () => {
    await render(<AuditLogList />);
    requests = [];

    act(() => column('outcome').setFilterValue(['FAILURE']));
    await settle();

    expect(urlParams().getAll('auditOutcome')).toEqual(['FAILURE']);
    expect(reads()).toHaveLength(1);
    expect(filterOf(reads()[0])).toMatchObject({ outcomes: ['FAILURE'] });
    expect(filterOf(reads()[0])).not.toHaveProperty('topLevelOnly');
    expect(container.textContent).toContain('Outcome: Failure');
  });

  it('shows no Time chip at the default window; another one has a chip, and its X goes back to the default', async () => {
    await render(<AuditLogList />);
    expect(container.textContent).not.toContain('Time:');
    expect(button('Clear all')).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(container);

    openAt('?auditTime=7d');
    await render(<AuditLogList />);
    expect(container.textContent).toContain('Time: Last 7 days');
    const remove = [...container.querySelectorAll('button[aria-label^="Remove "]')].find(element =>
      element.parentElement?.textContent?.includes('Time:'),
    );
    requests = [];

    act(() => (remove as HTMLElement).click());
    await settle();

    expect(urlParams().has('auditTime')).toBe(false);
    expect(container.textContent).not.toContain('Time:');
    expect(reads()).toHaveLength(1);
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBeLessThan(ANCHOR - 91 * DAY);
  });

  it('holds a custom range from the link to the last 92 days: the request, the chip and the picker read the same days', async () => {
    openAt('?auditTime=custom&auditFrom=2026-01-01&auditTo=2026-12-31');
    await render(<AuditLogList />);

    const held = { from: auditPickerBounds(ANCHOR).fromDate, to: startOfDay(ANCHOR) };
    expect(reads()).toHaveLength(1);
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBe(held.from.getTime());
    expect(Date.parse(String(filterOf(reads()[0])?.occurredTo))).toBe(endOfDay(ANCHOR).getTime());
    expect(container.textContent).toContain(`Time: ${auditTimeLabel('custom', held)}`);
    expect(captured.picker).toEqual(held);
    expect(urlParams().get('auditFrom')).toBe('2026-01-01');
    expect(urlParams().get('auditTo')).toBe('2026-12-31');
  });

  it.each([
    ['no day in the last 92 days', '?auditTime=custom&auditFrom=2026-01-01&auditTo=2026-02-01'],
    ['only an end day', '?auditTime=custom&auditTo=2026-12-05'],
    ['days that are no dates', '?auditTime=custom&auditFrom=2026-02-30&auditTo=abc'],
  ])('reads a custom range from the link with %s as the default window, with no chip', async (_case, link) => {
    openAt(link);
    await render(<AuditLogList />);

    expect(reads()).toHaveLength(1);
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBe(ANCHOR - 92 * DAY);
    expect(filterOf(reads()[0])).not.toHaveProperty('occurredTo');
    expect(container.textContent).not.toContain('Time:');
    expect(container.textContent).not.toContain('Select dates');
    expect(button('Clear all')).toBeUndefined();
    expect(container.querySelector('[aria-label="Time"]')?.textContent).toBe('Last 92 days');
    expect(captured.picker).toBeUndefined();
    expect(urlParams().get('auditTime')).toBe('custom');
  });

  it('keeps Custom range with an empty date field while no day is picked yet, the list on the last 92 days', async () => {
    openAt('?auditTime=custom');
    await render(<AuditLogList />);

    expect(reads()).toHaveLength(1);
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBe(ANCHOR - 92 * DAY);
    expect(container.querySelector('[aria-label="Time"]')?.textContent).toBe('Custom range');
    expect(container.textContent).toContain('Select dates');
    expect(container.textContent).not.toContain('Time:');
    expect(button('Clear all')).toBeUndefined();
  });

  it('moves the window on Refresh and, on a later page, reads the first page once', async () => {
    openAt('?auditCursor=c-40&auditPage=3');
    const ref = createRef<AuditLogListRef>();
    await render(<AuditLogList ref={ref} />);
    const before = Date.parse(String(filterOf(reads()[0])?.occurredFrom));
    requests = [];

    act(() => ref.current?.refresh());
    await settle();

    expect(urlParams().has('auditCursor')).toBe(false);
    expect(reads()).toHaveLength(1);
    expect(reads()[0]?.variables).toMatchObject({ after: null });
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBeGreaterThan(before);
  });

  it('says "No events yet" when the log is empty and nothing narrows it', async () => {
    listAnswer = () => EMPTY;
    await render(<AuditLogList />);

    expect(container.textContent).toContain('No events yet');
    expect(button('Clear filters')).toBeUndefined();
  });

  it('offers Clear filters when a narrowing finds nothing, and it puts every param back', async () => {
    listAnswer = () => EMPTY;
    openAt('?auditTime=7d&auditActor=MINGO');
    await render(<AuditLogList />);

    act(() => (button('Clear filters') as HTMLElement).click());
    await settle();

    expect(urlParams().has('auditTime')).toBe(false);
    expect(urlParams().has('auditActor')).toBe(false);
  });

  it('shows the error with its retry when the read fails (a WAF 502 too), and keeps the search usable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    listAnswer = () => {
      throw new Error('502 Bad Gateway');
    };
    await render(<AuditLogList />);

    expect(container.textContent).toContain(AUDIT_LOAD_ERROR_MESSAGE);
    expect(container.querySelector(`input[placeholder="${AUDIT_SEARCH_PLACEHOLDER}"]`)).toBeTruthy();

    listAnswer = () => PAGE;
    act(() => (button('Try Again') as HTMLElement).click());
    await settle();

    expect(container.textContent).toContain('Ticket edited');
    expect(container.textContent).not.toContain(AUDIT_LOAD_ERROR_MESSAGE);
  });
});

describe('auto-refresh', () => {
  // Only the timers the refresh runs on: `Date.now` keeps the spy above, and real time still moves the waits.
  const fakeRefreshTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });

  it('re-reads the page on screen every 30 s by default, as on Logs, its picker after the pager', async () => {
    fakeRefreshTimers();
    subscription.open = true;
    await render(<AuditLogList />);

    expect(reads()).toHaveLength(1);
    expect(pagerRow()).toContain('30s');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await settle();

    expect(reads()).toHaveLength(2);
    expect(reads()[1]?.variables).toEqual(reads()[0]?.variables);
  });

  it('reads nothing more when the interval is off', async () => {
    fakeRefreshTimers();
    subscription.open = true;
    openAt('?auditRefresh=off');
    await render(<AuditLogList />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    });
    await settle();

    expect(reads()).toHaveLength(1);
    expect(pagerRow()).toContain('Off');
  });

  it("leaves a place's list alone: a device's Activity has no picker and reads nothing more", async () => {
    fakeRefreshTimers();
    subscription.open = true;
    await render(<AuditLogList place={deviceAuditPlace('7e2d9f84-72a7-40a3-9e88-1dfdf7772301')} />);

    expect(pagerRow()).toContain('1–2 results');
    expect(pagerRow()).not.toContain('30s');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    });
    await settle();

    expect(reads()).toHaveLength(1);
  });
});

/**
 * The same list on the page of one thing: a device's Activity (`deviceAuditPlace`) and a recording's section
 * (`sessionAuditPlace`). What matters:
 * - every read carries the place's filter, never `topLevelOnly`: child events are listed, marked, with no hint
 * - opening the page asks for no counts; a funnel's opening asks for its own list only, under the place's filter
 * - the place's funnels only (no Customer), no gear, the table at its own height; a tick of another funnel is ignored
 * - the recording's list has no search and no Time control, and reads the default window whatever the link says
 * - a recording's list with no event and no tick is left out, header included, unless it is kept (past retention)
 */
describe('the audit list on a place', () => {
  const MACHINE = '7e2d9f84-72a7-40a3-9e88-1dfdf7772301';
  const SESSION = '01M8VGH1AZNZJRFX5W4H3M7ZRQ';
  const CHILD_PAGE = {
    ...PAGE,
    auditEvents: {
      ...PAGE.auditEvents,
      edges: [
        ...PAGE.auditEvents.edges,
        { cursor: 'c-3', node: node('evt-3', 'Script result', { action: 'script.result', parentEventId: 'evt-2' }) },
      ],
    },
  };
  const header = <h2>Audit Log</h2>;
  const leftOut = () => {
    const heading = container.querySelector('h2');
    expect(heading).toBeTruthy();
    return heading?.closest('.hidden') != null;
  };

  it("reads the device's events, child events too and marked, with no chain-starters hint and no count request", async () => {
    listAnswer = () => CHILD_PAGE;
    openAt('?id=d-1&tab=activity');
    await render(<AuditLogList place={deviceAuditPlace(MACHINE)} />);

    expect(reads()).toHaveLength(1);
    expect(filterOf(reads()[0])).toMatchObject({ deviceIds: [MACHINE] });
    expect(filterOf(reads()[0])).not.toHaveProperty('topLevelOnly');
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBe(ANCHOR - 92 * DAY);
    expect(facetReads()).toHaveLength(0);
    expect(container.textContent).toContain('Script result');
    expect(container.querySelector(`[aria-label="${CHILD_EVENT_HINT}"]`)).toBeTruthy();
    expect(container.textContent).not.toContain(CHAIN_STARTERS_HINT);
    expect(pagerRow()).toContain('1–3 results');
  });

  it("reads a device's Activity once, by the device, when the tab opens before the device is read", async () => {
    openAt('?id=d-1&tab=activity');
    await render(<ActivityTab device={null} />);
    expect(reads()).toHaveLength(0);

    const device = { id: 'd-1', machineId: MACHINE, hostname: 'NW-LT-0455', displayName: 'NW-LT-0455' } as Device;
    await rerender(<ActivityTab device={device} />);

    expect(reads().map(read => filterOf(read)?.deviceIds)).toEqual([[MACHINE]]);
    expect(container.textContent).toContain('Ticket edited');
  });

  it('shows Time, Actor, Action, Target and Outcome, no Customer and no gear, with the search that names no device', async () => {
    await render(<AuditLogList place={deviceAuditPlace(MACHINE)} />);

    for (const id of ['time', 'actor', 'action', 'target', 'outcome'])
      expect(captured.table?.getColumn(id)).toBeTruthy();
    for (const id of ['customer', 'device', 'eventId']) expect(captured.table?.getColumn(id)).toBeUndefined();
    expect(button('Table settings')).toBeUndefined();
    expect(container.querySelector(`input[placeholder="${DEVICE_AUDIT_SEARCH_PLACEHOLDER}"]`)).toBeTruthy();
  });

  it("opens a funnel with one request for its own list, under the device's filter", async () => {
    await render(<AuditLogList place={deviceAuditPlace(MACHINE)} />);

    act(() => column('actor').columnDef.meta?.filter?.onOpenChange?.(true));
    await settle();

    expect(facetReads()).toHaveLength(1);
    expect(facetReads()[0]?.variables).toMatchObject({
      actorTypes: true,
      actions: false,
      targetTypes: false,
      organizations: false,
      outcomes: false,
    });
    expect(filterOf(facetReads()[0])).toEqual(filterOf(reads()[0]));
    expect(filterOf(facetReads()[0])).toMatchObject({ deviceIds: [MACHINE] });
  });

  it("reads a tick of the device's funnels, and ignores a Customer tick from the link (no filter, no chip)", async () => {
    openAt('?auditActor=MINGO&auditCustomer=org-1');
    await render(<AuditLogList place={deviceAuditPlace(MACHINE)} />);

    expect(filterOf(reads()[0])).toMatchObject({ deviceIds: [MACHINE], actorTypes: ['MINGO'] });
    expect(filterOf(reads()[0])).not.toHaveProperty('organizationIds');
    expect(container.textContent).not.toContain('Customer:');
  });

  it('reads the events about the session and inside it, with no search or Time control, whatever the link says', async () => {
    openAt('?id=rec-1&auditSearch=kai&auditTime=24h&auditTarget=TICKET');
    await render(<AuditLogList place={sessionAuditPlace(SESSION, { keepWhenEmpty: false })} header={header} />);

    expect(filterOf(reads()[0])).toMatchObject({ remoteSessionIds: [SESSION] });
    for (const absent of ['targetTypes', 'targetIds', 'topLevelOnly'])
      expect(filterOf(reads()[0])).not.toHaveProperty(absent);
    expect(Date.parse(String(filterOf(reads()[0])?.occurredFrom))).toBe(ANCHOR - 92 * DAY);
    expect(reads()[0]?.variables).toMatchObject({ search: null });
    expect(container.querySelector('input')).toBeNull();
    for (const id of ['time', 'actor', 'action', 'outcome']) expect(captured.table?.getColumn(id)).toBeTruthy();
    for (const id of ['target', 'customer']) expect(captured.table?.getColumn(id)).toBeUndefined();
    expect(leftOut()).toBe(false);
  });

  it("opens a funnel of the session's list with one request for its own list, under the session's filter", async () => {
    await render(<AuditLogList place={sessionAuditPlace(SESSION, { keepWhenEmpty: false })} header={header} />);
    expect(facetReads()).toHaveLength(0);

    act(() => column('action').columnDef.meta?.filter?.onOpenChange?.(true));
    await settle();

    expect(facetReads()).toHaveLength(1);
    expect(facetReads()[0]?.variables).toMatchObject({
      actions: true,
      actorTypes: false,
      targetTypes: false,
      organizations: false,
      outcomes: false,
    });
    expect(filterOf(facetReads()[0])).toEqual(filterOf(reads()[0]));
    expect(filterOf(facetReads()[0])).toMatchObject({ remoteSessionIds: [SESSION] });
  });

  it('leaves out a session list with no event and no tick, header included', async () => {
    listAnswer = () => EMPTY;
    await render(<AuditLogList place={sessionAuditPlace(SESSION, { keepWhenEmpty: false })} header={header} />);

    expect(leftOut()).toBe(true);
  });

  it('keeps an empty session list past the retention, and one a tick narrowed (Clear filters)', async () => {
    listAnswer = () => EMPTY;
    await render(<AuditLogList place={sessionAuditPlace(SESSION, { keepWhenEmpty: true })} header={header} />);
    expect(leftOut()).toBe(false);
    expect(container.textContent).toContain('No events yet');

    act(() => root.unmount());
    root = createRoot(container);
    openAt('?auditOutcome=FAILURE');
    await render(<AuditLogList place={sessionAuditPlace(SESSION, { keepWhenEmpty: false })} header={header} />);
    expect(leftOut()).toBe(false);
    expect(button('Clear filters')).toBeTruthy();
  });
});

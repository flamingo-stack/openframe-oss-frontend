/**
 * Schedule Run Details read one page of the run's executions per request, the cursor in the URL, and page back on the
 * server (CU-17tkuw6ax97). Over the real page, the real pager, a real Relay store and a fake network.
 *
 * What matters:
 * - the run is an exact `filter.executionIds` on the rows AND the facet counts; the typed term is the query's `search`
 * - the row above the table holds the page's range over the server's total; Next and Prev on a shared link move it
 * - a new search or the calendar (range and sort) drops the cursor in the same URL write
 * - a cursor the server refuses shows page 1 with no error screen; any other failure keeps the run's summary and the
 *   search box and offers Try Again
 * - the page's params keep their plain names (`search`, `cursor`): the page is the list's alone
 */

import type { DateFilterResult } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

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
// The Execution header's calendar opens on pointer events jsdom does not dispatch: here, card rows draw a button that
// applies a week, oldest first, as the calendar's Apply does.
vi.mock('@/app/components/shared/date-column-header', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  dateColumnHeader: (label: string, filter: { onApply: (result: DateFilterResult) => void } | undefined) => ({
    header: () => (
      <button
        onClick={() =>
          filter?.onApply({ sort: 'asc', range: { from: new Date(2026, 10, 1), to: new Date(2026, 10, 7) } })
        }
      >
        Apply a week
      </button>
    ),
    dateFilter: undefined,
  }),
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'scheduleRunDetailRelayQuery',
    'scheduleRunCrumbsQuery',
    'scheduleExecutionsRelayPagedQuery',
    'executionFields_execution',
    'executionFacets_filters',
  ];
  const loaded = await Promise.all(names.map(name => import(`@/__generated__/${name}.graphql.ts`)));
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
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

import { ScheduleRunDetailsView } from './schedule-run-details-view';

const PAGE_SIZE = 20;
const RUN_EXECUTION_ID = 'exec-run-7';
const REFUSED_CURSOR = 'c-tampered';

const RUN = {
  __typename: 'ScheduleRun',
  id: 'run-1',
  executionId: RUN_EXECUTION_ID,
  scheduleId: 'schedule-1',
  status: 'SUCCESS',
  totalMachineCount: 45,
  respondedMachineCount: 45,
  dispatchedAt: '2026-12-01T09:30:00Z',
  finishedAt: '2026-12-01T09:31:00Z',
  initiator: null,
};

const execution = (index: number) => ({
  id: `execution-${index}`,
  executionId: RUN_EXECUTION_ID,
  status: 'SUCCESS',
  failureReason: null,
  dispatchedAt: '2026-12-01T09:30:00Z',
  source: 'SCHEDULED',
  stdout: '',
  stderr: '',
  error: null,
  scriptName: 'Clear temp files',
  machine: {
    id: `machine-${index}`,
    machineId: `machine-${index}`,
    nickname: null,
    hostname: `host-${index}`,
    displayName: `Device ${index}`,
    organization: { id: 'org-1', name: 'Acme' },
  },
  initiator: null,
});

const PAGE = {
  scheduleExecutions: {
    filteredCount: 45,
    edges: Array.from({ length: PAGE_SIZE }, (_, index) => ({ node: execution(index + 1) })),
    pageInfo: { startCursor: 'c-start', endCursor: 'c-end', hasNextPage: true, hasPreviousPage: true },
  },
  scheduleExecutionFilters: {
    statuses: [{ value: 'SUCCESS', label: 'Success', count: 45 }],
    initiators: [],
    machines: [],
  },
};

const ANSWERS: Record<string, unknown> = {
  scheduleRunDetailRelayQuery: { node: RUN },
  scheduleRunCrumbsQuery: { scriptSchedule: { id: 'schedule-1', name: 'Nightly cleanup' } },
  scheduleExecutionsRelayPagedQuery: PAGE,
};

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

/** The operations the environment was asked for, in order, with their variables. */
let requests: SeenRequest[] = [];
/** Set by a test: the executions read fails at the transport (a 5xx), not as a refused cursor. */
let executionsDown = false;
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
      if (request.name === 'scheduleExecutionsRelayPagedQuery') {
        if (executionsDown) throw new Error('Relay fetch failed: 503');
        if (variables.after === REFUSED_CURSOR) return { data: null as never, errors: [{ message: 'INVALID_CURSOR' }] };
      }
      return { data: ANSWERS[request.name] as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
  await settle();
}

const page = () => <ScheduleRunDetailsView runId="run-1" />;
/** The page's URL, as the browser shows it. */
const openAt = (search = '') => window.history.replaceState(null, '', `/scripts/schedules/run?id=run-1${search}`);
const reads = () => requests.filter(request => request.name === 'scheduleExecutionsRelayPagedQuery');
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
  const input = container.querySelector<HTMLInputElement>('input[placeholder="Search for Executions"]');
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
  executionsDown = false;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
  vi.restoreAllMocks();
});

describe('Schedule Run Details executions', () => {
  it("reads the run's first page by an exact executionIds filter and puts its range over the total above the table", async () => {
    await render(page());

    expect(container.textContent).toContain('Device 1');
    expect(reads()[0]?.variables).toMatchObject({
      scheduleId: 'schedule-1',
      // The run is the filter, on the rows and the facet counts alike (one operation, one `$filter`); nothing typed.
      filter: { executionIds: [RUN_EXECUTION_ID] },
      search: null,
      first: PAGE_SIZE,
      after: null,
      last: null,
      before: null,
    });
    expect(pagerRow()).toContain('1–20 of 45');
  });

  it('writes the next cursor and page to the URL with Next under their plain names, and reads that page', async () => {
    await render(page());

    await click(button('Go to next page'));

    expect(urlParams().get('id')).toBe('run-1');
    expect(urlParams().get('cursor')).toBe('c-end');
    expect(urlParams().get('page')).toBe('2');
    expect(reads().at(-1)?.variables).toMatchObject({
      filter: { executionIds: [RUN_EXECUTION_ID] },
      first: PAGE_SIZE,
      after: 'c-end',
    });
    expect(pagerRow()).toContain('21–40 of 45');
  });

  it('pages back on the server from a shared link: Prev asks for the page before as last / before', async () => {
    openAt('&cursor=c-40&page=3');
    await render(page());
    expect(reads()[0]?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-40' });

    await click(button('Go to previous page'));

    expect(urlParams().get('cursor')).toBe('c-start');
    expect(urlParams().get('dir')).toBe('before');
    expect(reads().at(-1)?.variables).toMatchObject({ first: null, after: null, last: PAGE_SIZE, before: 'c-start' });
    expect(pagerRow()).toContain('21–40 of 45');
  });

  it('sends the typed term to the server inside the run, and drops the cursor in the same URL write', async () => {
    openAt('&cursor=c-40&page=3');
    await render(page());

    const pushed = await pushedWhile(() => typeSearch('host-3'));

    expect(pushed.map(params => params.toString())).toEqual(['id=run-1&search=host-3']);
    expect(reads().at(-1)?.variables).toMatchObject({
      filter: { executionIds: [RUN_EXECUTION_ID] },
      search: 'host-3',
      first: PAGE_SIZE,
      after: null,
    });
  });

  it('drops the cursor in the same URL write that applies the calendar (range and sort, one history entry)', async () => {
    openAt('&cursor=c-40&page=3');
    await render(page());

    const pushed = await pushedWhile(() => click(button('Apply a week')));

    expect(pushed).toHaveLength(1);
    expect(pushed[0]?.has('cursor')).toBe(false);
    expect(pushed[0]?.get('sortDir')).toBe('asc');
    const variables = reads().at(-1)?.variables;
    expect(variables).toMatchObject({ sort: { direction: 'ASC' }, first: PAGE_SIZE, after: null });
    expect(variables?.filter).toMatchObject({
      executionIds: [RUN_EXECUTION_ID],
      dispatchedAtFrom: expect.any(String),
      dispatchedAtTo: expect.any(String),
    });
  });

  it('drops a cursor the server refuses and shows page 1, with no error screen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    openAt(`&cursor=${REFUSED_CURSOR}&page=3`);
    await render(page());
    await settle();

    expect(urlParams().has('cursor')).toBe(false);
    expect(reads().at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: null });
    expect(container.textContent).toContain('Device 1');
    expect(container.textContent).not.toContain("Couldn't load executions.");
  });

  it("keeps the run's summary and the search box when the rows cannot be read, and offers Try Again (CU-17tkuw6fp1x)", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    executionsDown = true;
    await render(page());

    expect(container.textContent).toContain("Couldn't load executions.");
    expect(container.textContent).toContain('Devices Responded');
    expect(container.querySelector('input[placeholder="Search for Executions"]')).toBeTruthy();

    const before = reads().length;
    executionsDown = false;
    await click(button('Try Again'));
    await settle();

    expect(reads().length).toBeGreaterThan(before);
    expect(container.textContent).toContain('Device 1');
    expect(container.textContent).not.toContain("Couldn't load executions.");
  });
});

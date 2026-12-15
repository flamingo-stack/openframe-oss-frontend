import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubTableBrowserApis } from '@/app/components/shared/table-grid-flag.fixtures';
import { gridColumnLines, gridColumns, setTableGridFlag } from '@/app/components/shared/table-layout-scope.fixtures';
import { formatUtcDateTimeWithSeconds } from '@/lib/format-date';
import { markSessionHealthy, markSessionPaused, resetSessionHealth } from '@/lib/session-health';
import { resumeSessionPolls } from '@/lib/session-poll';
import { type ActivityRefreshRequest, IncidentActivity } from './incident-activity';

const get = vi.hoisted(() => vi.fn());
const contentArea = vi.hoisted(() => ({ mdUp: true }));
const GROUP_ID = 'incident/one';
const PATH = '/api/v1/incidents/incident%2Fone/activity';
const RESPONSE = {
  eventId: 'finding-action',
  occurredAt: '2026-12-13T15:22:05Z',
  action: 'insight.acknowledge',
  actionLabel: 'Insight acknowledged',
  actorName: 'Responding Technician',
  deviceName: 'An impacted device',
};

const FIRST_DOWNLOAD = {
  eventId: 'download-1',
  occurredAt: '2026-12-13T15:26:05Z',
  action: 'insight_group.insurance_report.download',
  actionLabel: 'Cyber insurance incident report downloaded',
  actorName: 'Exporting Technician',
  deviceName: null,
};
const SECOND_DOWNLOAD = { ...FIRST_DOWNLOAD, eventId: 'download-2', occurredAt: '2026-12-13T15:26:06Z' };

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useContentMdUp: () => contentArea.mdUp,
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { get } }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));
vi.mock('../hooks/use-incident', () => ({ useIncident: () => ({ insightGroupId: GROUP_ID }) }));

const page = (events: unknown[], nextCursor: string | null = null) => ({ ok: true, data: { events, nextCursor } });

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;
let stopSessionPollRecovery: () => void;

async function display(refreshRequest?: ActivityRefreshRequest) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <IncidentActivity incidentId="finding-id" refreshRequest={refreshRequest} />
      </QueryClientProvider>,
    );
  });
}

/** Each row's cell lines: time, action, the action's device (when it has one), actor. */
const rowLines = () =>
  [...container.querySelectorAll('[data-loading-item]')].map(row =>
    [...row.querySelectorAll('[data-part="line"], [data-part="secondary"]')].map(part => part.textContent),
  );
const actionLabels = () => rowLines().map(lines => lines[1]);
const utcTime = (instant: string) => `${formatUtcDateTimeWithSeconds(instant)} UTC`;

/**
 * The infinite footer's sentinel. While `inView` (a short list), a footer that starts watching it sees it at once and
 * asks for the next page; otherwise only `scrollToEnd` shows it to the footers watching at that moment.
 */
const sentinel = { inView: true, watchers: new Set<SentinelObserver>() };

class SentinelObserver {
  private target: Element | undefined;
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.target = target;
    sentinel.watchers.add(this);
    if (sentinel.inView) queueMicrotask(() => this.reveal());
  }
  reveal() {
    if (!sentinel.watchers.has(this) || !this.target) return;
    this.callback([{ isIntersecting: true, target: this.target } as IntersectionObserverEntry], this as never);
  }
  unobserve() {
    sentinel.watchers.delete(this);
  }
  disconnect() {
    sentinel.watchers.delete(this);
  }
  takeRecords() {
    return [];
  }
}

async function scrollToEnd() {
  await act(async () => {
    for (const watcher of [...sentinel.watchers]) watcher.reveal();
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(settle => {
    resolve = settle;
  });
  return { promise, resolve };
}

async function waitForActivity(text: string) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain(text);
  });
}

async function clickButton(label: string) {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', SentinelObserver);
  sentinel.inView = true;
  sentinel.watchers.clear();
  contentArea.mdUp = true;
  setTableGridFlag('off');
  get.mockReset();
  resetSessionHealth();
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  stopSessionPollRecovery = resumeSessionPolls(queryClient);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  stopSessionPollRecovery();
  queryClient.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setTableGridFlag('loading');
});

describe('What Was Done incident activity', () => {
  it('pauses scheduled refreshes and shows late audit events when the session recovers', async () => {
    vi.useFakeTimers();
    get.mockResolvedValue(page([RESPONSE]));
    await display();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(actionLabels()).toEqual([RESPONSE.actionLabel]);
    expect(get).toHaveBeenLastCalledWith(PATH, { signal: expect.any(AbortSignal) });

    await display({ groupId: GROUP_ID, requestedAt: Date.now() });
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(get).toHaveBeenCalledTimes(2);
    expect(actionLabels()).toEqual([RESPONSE.actionLabel]);

    get.mockResolvedValue(page([SECOND_DOWNLOAD, FIRST_DOWNLOAD, RESPONSE]));
    markSessionPaused('transient');
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(get).toHaveBeenCalledTimes(2);

    await act(async () => {
      markSessionHealthy();
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(get).toHaveBeenCalledTimes(3);
    expect(actionLabels()).toEqual([SECOND_DOWNLOAD.actionLabel, FIRST_DOWNLOAD.actionLabel, RESPONSE.actionLabel]);
    expect(rowLines()).toEqual([
      [utcTime(SECOND_DOWNLOAD.occurredAt), SECOND_DOWNLOAD.actionLabel, SECOND_DOWNLOAD.actorName],
      [utcTime(FIRST_DOWNLOAD.occurredAt), FIRST_DOWNLOAD.actionLabel, FIRST_DOWNLOAD.actorName],
      [utcTime(RESPONSE.occurredAt), RESPONSE.actionLabel, RESPONSE.deviceName, RESPONSE.actorName],
    ]);
  });

  it('uses the opaque cursor, suppresses overlapping event IDs and stops when the cursor repeats', async () => {
    const cursor = 'a+b /=';
    const secondPage = deferred<ReturnType<typeof page>>();
    get.mockResolvedValueOnce(page([FIRST_DOWNLOAD], cursor)).mockReturnValueOnce(secondPage.promise);
    await display();
    await waitForActivity(FIRST_DOWNLOAD.actionLabel);
    expect(get).toHaveBeenLastCalledWith(`${PATH}?after=a%2Bb+%2F%3D`, { signal: expect.any(AbortSignal) });

    await act(async () => secondPage.resolve(page([FIRST_DOWNLOAD, RESPONSE], cursor)));
    await waitForActivity(RESPONSE.actionLabel);
    await act(async () => {});

    expect(actionLabels()).toEqual([FIRST_DOWNLOAD.actionLabel, RESPONSE.actionLabel]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(sentinel.watchers.size).toBe(0);
  });

  it('asks for the next page only after a refresh that is under way has finished', async () => {
    sentinel.inView = false;
    get.mockResolvedValueOnce(page([FIRST_DOWNLOAD], 'c1'));
    await display();
    await waitForActivity(FIRST_DOWNLOAD.actionLabel);

    const refreshed = deferred<ReturnType<typeof page>>();
    get.mockReturnValueOnce(refreshed.promise);
    // Requested long ago: only the immediate refresh is still due.
    await display({ groupId: GROUP_ID, requestedAt: Date.now() - 60_000 });
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await scrollToEnd();
    expect(get).toHaveBeenCalledTimes(2);

    get.mockResolvedValueOnce(page([RESPONSE]));
    await act(async () => refreshed.resolve(page([SECOND_DOWNLOAD, FIRST_DOWNLOAD], 'c1')));
    await waitForActivity(SECOND_DOWNLOAD.actionLabel);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(sentinel.watchers.size).toBe(1);
    });
    await scrollToEnd();
    await waitForActivity(RESPONSE.actionLabel);

    expect(get).toHaveBeenLastCalledWith(`${PATH}?after=c1`, { signal: expect.any(AbortSignal) });
    expect(actionLabels()).toEqual([SECOND_DOWNLOAD.actionLabel, FIRST_DOWNLOAD.actionLabel, RESPONSE.actionLabel]);
  });

  it("draws the grid table when the app's table flag is on, keeping its columns in a narrow content area", async () => {
    stubTableBrowserApis();
    setTableGridFlag('on');
    contentArea.mdUp = false;
    get.mockResolvedValueOnce(page([RESPONSE, FIRST_DOWNLOAD]));
    await display();
    await waitForActivity(RESPONSE.actionLabel);

    expect(gridColumns(container)).toEqual(['time', 'action', 'by']);
    expect(gridColumnLines(container, 'action')).toEqual([
      [RESPONSE.actionLabel, RESPONSE.deviceName],
      [FIRST_DOWNLOAD.actionLabel, null],
    ]);
    expect(gridColumnLines(container, 'by')).toEqual([
      [RESPONSE.actorName, null],
      [FIRST_DOWNLOAD.actorName, null],
    ]);
  });

  it('lays a content area that narrows out as one column with the details under the action', async () => {
    get.mockResolvedValueOnce(page([RESPONSE, FIRST_DOWNLOAD]));
    await display();
    await waitForActivity(RESPONSE.actionLabel);
    expect(rowLines()[1]).toEqual([
      utcTime(FIRST_DOWNLOAD.occurredAt),
      FIRST_DOWNLOAD.actionLabel,
      FIRST_DOWNLOAD.actorName,
    ]);

    contentArea.mdUp = false;
    await display();

    expect(rowLines()).toEqual([
      [RESPONSE.actionLabel, `${RESPONSE.deviceName} · ${utcTime(RESPONSE.occurredAt)} · ${RESPONSE.actorName}`],
      [FIRST_DOWNLOAD.actionLabel, `${utcTime(FIRST_DOWNLOAD.occurredAt)} · ${FIRST_DOWNLOAD.actorName}`],
    ]);
  });

  it('shows loading and a retryable failure, then distinguishes an empty successful result', async () => {
    let reject!: () => void;
    get
      .mockReturnValueOnce(
        new Promise((_, onError) => {
          reject = () => onError(new Error('Connection lost'));
        }),
      )
      .mockRejectedValueOnce(new Error('Connection lost'));
    await display();
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Loading incident activity');
    expect(container.textContent).toContain('TimeActionBy');
    expect(container.querySelectorAll('[data-loading-item]')).toHaveLength(3);

    await act(async () => reject());
    await waitForActivity('Could not load incident activity.');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();

    get.mockResolvedValueOnce(page([]));
    await clickButton('Retry');
    await waitForActivity('No actions have been recorded for this incident.');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

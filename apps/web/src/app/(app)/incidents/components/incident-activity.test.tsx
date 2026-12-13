import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markSessionHealthy, markSessionPaused, resetSessionHealth } from '@/lib/session-health';
import { resumeSessionPolls } from '@/lib/session-poll';
import { type ActivityRefreshRequest, IncidentActivity } from './incident-activity';

const get = vi.hoisted(() => vi.fn());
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

const actionLabels = () =>
  [...container.querySelectorAll('tbody tr')].map(row => row.children[1]?.firstChild?.textContent);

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
    expect([...container.querySelectorAll('time')].map(time => time.dateTime)).toEqual([
      SECOND_DOWNLOAD.occurredAt,
      FIRST_DOWNLOAD.occurredAt,
      RESPONSE.occurredAt,
    ]);
    expect(container.textContent).toContain(RESPONSE.actorName);
    expect(container.textContent).toContain(RESPONSE.deviceName);
    expect(container.textContent).toContain(FIRST_DOWNLOAD.actorName);
  });

  it('uses the opaque cursor, suppresses overlapping event IDs and stops when the cursor repeats', async () => {
    const cursor = 'a+b /=';
    get
      .mockResolvedValueOnce(page([FIRST_DOWNLOAD], cursor))
      .mockResolvedValueOnce(page([FIRST_DOWNLOAD, RESPONSE], cursor));
    await display();
    await waitForActivity(FIRST_DOWNLOAD.actionLabel);
    await clickButton('Load more');
    await waitForActivity(RESPONSE.actionLabel);

    expect(get).toHaveBeenLastCalledWith(`${PATH}?after=a%2Bb+%2F%3D`, { signal: expect.any(AbortSignal) });
    expect(actionLabels()).toEqual([FIRST_DOWNLOAD.actionLabel, RESPONSE.actionLabel]);
    expect(container.textContent).not.toContain('Load more');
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
    expect([...container.querySelectorAll('th')].map(heading => heading.textContent)).toEqual(['Time', 'Action', 'By']);
    expect(container.querySelector<HTMLTableRowElement>('tbody tr')?.cells).toHaveLength(3);

    await act(async () => reject());
    await waitForActivity('Could not load incident activity.');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();

    get.mockResolvedValueOnce(page([]));
    await clickButton('Retry');
    await waitForActivity('No actions have been recorded for this incident.');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

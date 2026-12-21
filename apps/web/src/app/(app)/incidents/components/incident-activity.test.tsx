/**
 * What Was Done: an incident's activity, a page of 20 at a time with the cursor in the URL (`activityCursor`,
 * `activityPage`), as the devices list pages. Over the real pager and react-query, with the REST client faked.
 *
 * What matters:
 * - Next writes the cursor to the URL beside the page's own params and reads that page
 * - after an action the page on screen is read again while Pinot indexes the event, and never while the session pauses
 * - the table follows the app's table flag: the grid's columns, or card rows
 * - a failed first page is a load error with Try Again; an empty page is the empty state
 * - a customer email's three endings read apart by their action, each with the server's summary under it
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatAuditUtcTime } from '@/app/(app)/logs-page/audit/lib/audit-time';
import { stubTableBrowserApis } from '@/app/components/shared/table-grid-flag.fixtures';
import { gridColumnLines, gridColumns, setTableGridFlag } from '@/app/components/shared/table-layout-scope.fixtures';
import { markSessionHealthy, markSessionPaused, resetSessionHealth } from '@/lib/session-health';
import { resumeSessionPolls } from '@/lib/session-poll';
import { type ActivityRefreshRequest, IncidentActivity } from './incident-activity';

const get = vi.hoisted(() => vi.fn());
const GROUP_ID = 'incident/one';
const PATH = '/api/v1/incidents/incident%2Fone/activity';
const PAGE_URL = '/incidents/details?id=finding-id&tab=what-was-done';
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

/** The three ways a customer email ends, every one recorded as SUCCESS: the action tells them apart. */
const EMAIL_EVENT = { occurredAt: '2026-12-13T15:30:05Z', actorName: 'Responding Technician', deviceName: null };
const EMAIL_SENT = {
  ...EMAIL_EVENT,
  eventId: 'email-sent',
  action: 'insight_group.customer_email.send',
  actionLabel: 'Customer emailed',
  summary: 'To Casey Owner, it@customer.test · from help@msp.test',
};
const EMAIL_UNCONFIRMED = {
  ...EMAIL_EVENT,
  eventId: 'email-unconfirmed',
  action: 'insight_group.customer_email.unconfirmed',
  actionLabel: 'Customer email may have been sent',
  summary: 'To Casey Owner · from help@msp.test',
};
const EMAIL_FAILED = {
  ...EMAIL_EVENT,
  eventId: 'email-failed',
  action: 'insight_group.customer_email.fail',
  actionLabel: 'Customer email not sent',
  summary: 'To Casey Owner · from help@msp.test · Nobody is signed in to send from this mailbox.',
};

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

/** Each card row's cell lines: time, action, the action's device (when it has one), actor. */
const rowLines = () =>
  [...container.querySelectorAll('[data-loading-item]')].map(row =>
    [...row.querySelectorAll('[data-part="line"], [data-part="secondary"]')].map(part => part.textContent),
  );
const actionLabels = () => rowLines().map(lines => lines[1]);
const urlParams = () => new URLSearchParams(window.location.search);

async function waitForActivity(text: string) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain(text);
  });
}

async function click(button: Element | null | undefined) {
  expect(button).toBeTruthy();
  await act(async () => (button as HTMLButtonElement).click());
}

const buttonNamed = (label: string) =>
  [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);

beforeEach(() => {
  stubTableBrowserApis();
  setTableGridFlag('off');
  window.history.replaceState(null, '', PAGE_URL);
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
  setTableGridFlag('loading');
});

describe('What Was Done incident activity', () => {
  it("tells a customer email's three endings apart, each with whom it went to and, when not sent, why", async () => {
    get.mockResolvedValue(page([EMAIL_SENT, EMAIL_UNCONFIRMED, EMAIL_FAILED]));
    await display();
    await waitForActivity(EMAIL_SENT.actionLabel);

    const time = formatAuditUtcTime(EMAIL_EVENT.occurredAt);
    expect(rowLines()).toEqual([
      [time, 'Customer emailed', EMAIL_SENT.summary, EMAIL_EVENT.actorName],
      [time, 'Customer email may have been sent', EMAIL_UNCONFIRMED.summary, EMAIL_EVENT.actorName],
      [time, 'Customer email not sent', EMAIL_FAILED.summary, EMAIL_EVENT.actorName],
    ]);
  });

  it('pages with Next, the cursor in the URL beside the page params, and reads that page', async () => {
    const cursor = 'a+b /=';
    get.mockResolvedValueOnce(page([SECOND_DOWNLOAD, FIRST_DOWNLOAD], cursor)).mockResolvedValueOnce(page([RESPONSE]));
    await display();
    await waitForActivity(FIRST_DOWNLOAD.actionLabel);
    expect(get).toHaveBeenLastCalledWith(PATH, { signal: expect.any(AbortSignal) });
    expect(container.textContent).toContain('1–2 events');

    await click(container.querySelector('[aria-label="Go to next page"]'));
    await waitForActivity(RESPONSE.actionLabel);

    expect(get).toHaveBeenLastCalledWith(`${PATH}?after=a%2Bb+%2F%3D`, { signal: expect.any(AbortSignal) });
    expect(urlParams().get('activityCursor')).toBe(cursor);
    expect(urlParams().get('id')).toBe('finding-id');
    expect(urlParams().get('tab')).toBe('what-was-done');
    expect(actionLabels()).toEqual([RESPONSE.actionLabel]);
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Go to next page"]')?.disabled).toBe(true);
  });

  it('drops a cursor the server refuses and reads the first page', async () => {
    window.history.replaceState(null, '', `${PAGE_URL}&activityCursor=stale`);
    get.mockImplementation(async (url: string) =>
      url.includes('after=') ? { ok: false, status: 400, error: 'Invalid incident activity cursor' } : page([RESPONSE]),
    );
    await display();
    await waitForActivity(RESPONSE.actionLabel);

    expect(get).toHaveBeenCalledWith(`${PATH}?after=stale`, { signal: expect.any(AbortSignal) });
    expect(get).toHaveBeenLastCalledWith(PATH, { signal: expect.any(AbortSignal) });
    expect(urlParams().get('activityCursor')).toBeNull();
    expect(urlParams().get('tab')).toBe('what-was-done');
  });

  it('reads the page again when the tab opens again', async () => {
    get.mockResolvedValue(page([RESPONSE]));
    await display();
    await waitForActivity(RESPONSE.actionLabel);
    act(() => root.unmount());
    root = createRoot(container);

    await display();
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('reads the page again while Pinot indexes an action, pausing while the session does and catching up after', async () => {
    vi.useFakeTimers();
    get.mockResolvedValue(page([RESPONSE]));
    await display();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(actionLabels()).toEqual([RESPONSE.actionLabel]);

    await display({ groupId: GROUP_ID, requestedAt: Date.now() });
    await act(() => vi.advanceTimersByTimeAsync(1199));
    expect(get).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(get).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1800));
    expect(get).toHaveBeenCalledTimes(3);

    get.mockResolvedValue(page([SECOND_DOWNLOAD, FIRST_DOWNLOAD, RESPONSE]));
    markSessionPaused('transient');
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(get).toHaveBeenCalledTimes(3);

    await act(async () => {
      markSessionHealthy();
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(get).toHaveBeenCalledTimes(4);
    expect(rowLines()).toEqual([
      [formatAuditUtcTime(SECOND_DOWNLOAD.occurredAt), SECOND_DOWNLOAD.actionLabel, SECOND_DOWNLOAD.actorName],
      [formatAuditUtcTime(FIRST_DOWNLOAD.occurredAt), FIRST_DOWNLOAD.actionLabel, FIRST_DOWNLOAD.actorName],
      [formatAuditUtcTime(RESPONSE.occurredAt), RESPONSE.actionLabel, RESPONSE.deviceName, RESPONSE.actorName],
    ]);
  });

  it("skips the delays already past, ignores another incident's action and stops when the request goes", async () => {
    vi.useFakeTimers();
    get.mockResolvedValue(page([RESPONSE]));
    await display({ groupId: 'another-incident', requestedAt: Date.now() });
    await act(() => vi.advanceTimersByTimeAsync(13_000));
    expect(get).toHaveBeenCalledTimes(1);

    await display({ groupId: GROUP_ID, requestedAt: Date.now() - 4000 });
    await act(() => vi.advanceTimersByTimeAsync(2499));
    expect(get).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(get).toHaveBeenCalledTimes(2);

    await display();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('keeps the rows on screen when a later read fails', async () => {
    vi.useFakeTimers();
    get.mockResolvedValueOnce(page([RESPONSE]));
    await display();
    await act(() => vi.advanceTimersByTimeAsync(1));

    get.mockRejectedValue(new Error('Connection lost'));
    await display({ groupId: GROUP_ID, requestedAt: Date.now() });
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(actionLabels()).toEqual([RESPONSE.actionLabel]);
    expect(container.textContent).toContain("Couldn't load incident activity.");
  });

  it("draws the grid table when the app's table flag is on", async () => {
    setTableGridFlag('on');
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

  it('shows loading and a retryable failure, then distinguishes an empty successful result', async () => {
    let reject!: () => void;
    get
      .mockReturnValueOnce(
        new Promise((_, onError) => {
          reject = () => onError(new Error('Connection lost'));
        }),
      )
      .mockRejectedValue(new Error('Connection lost'));
    await display();
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Loading incident activity');
    expect(container.textContent).toContain('TimeActionBy');

    await act(async () => reject());
    await waitForActivity("Couldn't load incident activity.");

    get.mockReset();
    let answer!: () => void;
    get.mockReturnValueOnce(new Promise(resolve => (answer = () => resolve(page([])))));
    await click(buttonNamed('Try Again'));
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector('[role="status"]')?.textContent).toBe('Loading incident activity');
    });
    await act(async () => answer());
    await waitForActivity('No actions have been recorded for this incident.');
    expect(container.textContent).not.toContain("Couldn't load incident activity.");
  });
});

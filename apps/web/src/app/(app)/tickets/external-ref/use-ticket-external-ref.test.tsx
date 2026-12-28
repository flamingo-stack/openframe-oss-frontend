/**
 * The read behind the "PSA Ticket" row (CU-17tkuw6hgtc): its own small request, so a backend without the field fails
 * only it; read when the ticket opens, with every refresh of the ticket, and on every return to the app.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ticketsQueryKeys } from '../utils/query-keys';
import type { TicketExternalRef } from './ticket-external-ref-query';
import { useTicketExternalRef } from './use-ticket-external-ref';

const spies = vi.hoisted(() => ({ post: vi.fn() }));
const app = vi.hoisted(() => ({
  subscriptionOpen: true,
  sessionHealthy: true,
  resumed: new Set<() => void>(),
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: spies.post } }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => app.subscriptionOpen,
}));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => app.sessionHealthy }));
vi.mock('@/lib/native-shell', () => ({
  onAppResume: (callback: () => void) => {
    app.resumed.add(callback);
    return () => app.resumed.delete(callback);
  },
}));

const HALO: TicketExternalRef = { system: 'halo', externalId: '48213', url: null };
const AUTOTASK: TicketExternalRef = { system: 'autotask', externalId: 'T-77', url: null };
const answer = (externalRef: TicketExternalRef | null) => ({
  ok: true,
  data: { data: { ticket: { id: 'ticket-1', externalRef } } },
});

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let visibility: DocumentVisibilityState;

function Probe({ ticketId }: { ticketId: string }): ReactNode {
  return JSON.stringify(useTicketExternalRef(ticketId));
}

/** What the hook answers now. */
function shown(): TicketExternalRef | null {
  return JSON.parse(container.textContent ?? '');
}

async function settle() {
  for (let tick = 0; tick < 10; tick += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

async function openTicket(ticketId = 'ticket-1') {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe ticketId={ticketId} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

function showTab(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

/** The ways back to the app, each as the browser or the shell tells it. */
const RETURNS: [string, () => void][] = [
  ['the tab', () => showTab('visible')],
  ['the window, from one beside it that never hid the tab', () => window.dispatchEvent(new Event('focus'))],
  [
    'the mobile app',
    () => {
      for (const callback of app.resumed) callback();
    },
  ],
];

async function comeBack(way: () => void) {
  act(way);
  await settle();
}

beforeEach(() => {
  app.subscriptionOpen = true;
  app.sessionHealthy = true;
  app.resumed.clear();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  spies.post.mockReset();
  // The app's own defaults (`query-client.ts`); retries, when there are any, come at once.
  client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false, retryDelay: 0 } },
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('useTicketExternalRef', () => {
  it('asks for this ticket’s reference in a request of its own', async () => {
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    expect(spies.post).toHaveBeenCalledTimes(1);
    const [, body] = spies.post.mock.calls[0];
    expect(body.variables).toEqual({ id: 'ticket-1' });
    expect(body.query.replace(/\s+/g, ' ')).toContain('ticket(id: $id) { id externalRef { system externalId url } }');
    expect(shown()).toEqual(HALO);
  });

  it('reads a refused field (an older backend) as no reference, and does not retry', async () => {
    const message = "Validation error (FieldUndefined@[ticket/externalRef]) : Field 'externalRef' is undefined";
    spies.post.mockResolvedValue({ ok: true, data: { errors: [{ message }] } });
    await openTicket();
    expect(shown()).toBeNull();
    expect(spies.post).toHaveBeenCalledTimes(1);
  });

  it.each(RETURNS)('shows a number written meanwhile on a return to %s, however quick', async (_name, way) => {
    spies.post.mockResolvedValueOnce(answer(null)).mockResolvedValue(answer(HALO));
    await openTicket();
    expect(shown()).toBeNull();
    await comeBack(way);
    expect(shown()).toEqual(HALO);
  });

  it('asks once for a return the browser tells twice (the tab shown, then its window focused)', async () => {
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    await comeBack(() => {
      showTab('visible');
      window.dispatchEvent(new Event('focus'));
    });
    expect(spies.post).toHaveBeenCalledTimes(2);
  });

  it('keeps the reference it has when a reread fails', async () => {
    spies.post.mockResolvedValueOnce(answer(HALO)).mockRejectedValue(new Error('Request failed'));
    await openTicket();
    await comeBack(() => showTab('visible'));
    expect(spies.post).toHaveBeenCalledTimes(2);
    expect(shown()).toEqual(HALO);
  });

  it.each([
    ['the tab is hidden', () => showTab('hidden')],
    [
      'the session is paused',
      () => {
        app.sessionHealthy = false;
        showTab('visible');
      },
    ],
  ])('asks nothing when %s', async (_name, way) => {
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    await comeBack(way);
    expect(spies.post).toHaveBeenCalledTimes(1);
  });

  it('asks nothing on a return behind the subscription lock', async () => {
    app.subscriptionOpen = false;
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    for (const [, way] of RETURNS) await comeBack(way);
    expect(spies.post).toHaveBeenCalledTimes(1);
  });

  it('is read again with the ticket, when a change made in the app refreshes it', async () => {
    spies.post.mockResolvedValueOnce(answer(null)).mockResolvedValue(answer(HALO));
    await openTicket();
    await act(() => client.invalidateQueries({ queryKey: ticketsQueryKeys.detail('ticket-1') }));
    await settle();
    expect(shown()).toEqual(HALO);
  });

  it('never answers one ticket with the reference of another', async () => {
    let answerSecond: (value: unknown) => void = () => {};
    spies.post.mockImplementation((_url, { variables }: { variables: { id: string } }) =>
      variables.id === 'ticket-1' ? Promise.resolve(answer(HALO)) : new Promise(resolve => (answerSecond = resolve)),
    );
    await openTicket('ticket-1');
    expect(shown()).toEqual(HALO);
    await openTicket('ticket-2');
    expect(shown()).toBeNull();
    answerSecond(answer(AUTOTASK));
    await settle();
    expect(shown()).toEqual(AUTOTASK);
    await openTicket('ticket-1');
    expect(shown()).toEqual(HALO);
  });

  it('stops listening once the ticket is closed', async () => {
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    act(() => root.render(null));
    for (const [, way] of RETURNS) await comeBack(way);
    expect(spies.post).toHaveBeenCalledTimes(1);
    expect(app.resumed.size).toBe(0);
  });
});

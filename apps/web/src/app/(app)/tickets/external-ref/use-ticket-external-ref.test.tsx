/**
 * The read behind the "PSA Ticket" row (CU-17tkuw6h987): its own small request, so a backend without the field fails
 * only it; read when the ticket opens and when the technician comes back to the tab, at most once per 30 seconds.
 */
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ticketsQueryKeys } from '../utils/query-keys';
import type { TicketExternalRef } from './ticket-external-ref-query';
import { useTicketExternalRef } from './use-ticket-external-ref';

const spies = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: spies.post } }));

const HALO: TicketExternalRef = { system: 'halo', externalId: '48213', url: null };
const answer = (externalRef: TicketExternalRef | null) => ({
  ok: true,
  data: { data: { ticket: { id: 'ticket-1', externalRef } } },
});

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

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

async function leaveTabFor(milliseconds: number) {
  act(() => focusManager.setFocused(false));
  vi.setSystemTime(Date.now() + milliseconds);
  act(() => focusManager.setFocused(true));
  await settle();
}

beforeEach(() => {
  // Only the clock: the settling above needs real timers.
  vi.useFakeTimers({ toFake: ['Date'] });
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
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.useRealTimers();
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

  it('reads a refused field (an older backend) as no reference, and does not ask again', async () => {
    const message = "Validation error (FieldUndefined@[ticket/externalRef]) : Field 'externalRef' is undefined";
    spies.post.mockResolvedValue({ ok: true, data: { errors: [{ message }] } });
    await openTicket();
    expect(shown()).toBeNull();
    expect(spies.post).toHaveBeenCalledTimes(1);
  });

  it('asks again when the technician comes back to the tab after 30 seconds', async () => {
    spies.post.mockResolvedValueOnce(answer(null)).mockResolvedValue(answer(HALO));
    await openTicket();
    expect(shown()).toBeNull();
    await leaveTabFor(30_001);
    expect(spies.post).toHaveBeenCalledTimes(2);
    expect(shown()).toEqual(HALO);
  });

  it('does not ask again on a quicker return', async () => {
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    await leaveTabFor(29_000);
    expect(spies.post).toHaveBeenCalledTimes(1);
  });

  it('does not ask again after another change on the ticket, or when the network is back', async () => {
    spies.post.mockResolvedValue(answer(HALO));
    await openTicket();
    vi.setSystemTime(Date.now() + 60_000);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ticketsQueryKeys.detail('ticket-1') });
      await client.invalidateQueries({ queryKey: ticketsQueryKeys.all });
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    await settle();
    expect(spies.post).toHaveBeenCalledTimes(1);
  });
});

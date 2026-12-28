/**
 * The requester's reads against the ai-agent (17tkuw6e7w3): the rows' requesters are one `nodes` read by the page's
 * global ticket ids and only with the gate on; the Requester column is there only with the gate on. New ticket sends `requesterId` only with the gate on, where the ai-agent's schema has it.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreateTicket } from '../hooks/use-create-ticket';
import type { Dialog } from '../types/dialog.types';
import { rowRequesterLines } from './requester-cells';
import { useRequesterColumn } from './use-requester-column';
import { RequesterRefusedError, useRequesterOpenTickets, useTicketRowRequesters } from './use-ticket-requester';

const spies = vi.hoisted(() => ({ post: vi.fn(), toast: vi.fn() }));
const gate = vi.hoisted(() => ({ value: 'on' as 'on' | 'off' | 'loading' }));

vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast: spies.toast }),
}));
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => gate.value,
}));

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

/** Runs a hook in a component and hands back what it returned last. */
async function renderHook<T>(hook: () => T): Promise<{ current: T }> {
  const result = { current: undefined as T };
  function Probe(): ReactNode {
    result.current = hook();
    return null;
  }
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  return result;
}

async function settle() {
  for (let tick = 0; tick < 10; tick += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

function bodies(name: string): Array<{ query: string; variables: Record<string, unknown> }> {
  return spies.post.mock.calls
    .map(([, body]) => body as { query: string; variables: Record<string, unknown> })
    .filter(body => body.query.includes(name));
}

beforeEach(() => {
  gate.value = 'on';
  spies.post.mockReset();
  spies.toast.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useTicketRowRequesters', () => {
  it('reads the page’s requesters once, by global ticket id, and maps them by raw id', async () => {
    spies.post.mockResolvedValue({
      ok: true,
      data: {
        data: {
          nodes: [
            {
              ticketId: 't-1',
              requesterSource: 'EMAIL_SENDER',
              requesterPerson: { profileId: 'p-1', displayName: 'Priya' },
            },
            null,
          ],
        },
      },
    });
    const result = await renderHook(() => useTicketRowRequesters(['t-2', 't-1', 't-1'], { enabled: true }));
    await settle();

    const [body] = bodies('GetTicketRowRequesters');
    expect(body.variables.ids).toEqual(['Ticket:t-1', 'Ticket:t-2'].map(id => btoa(id).replace(/=+$/, '')));
    expect(result.current.requesters.get('t-1')?.requesterPerson?.displayName).toBe('Priya');
    expect(result.current.requesters.has('t-2')).toBe(false);
  });

  it('counts as loading while a new page shows the last page’s requesters as placeholder', async () => {
    spies.post.mockResolvedValueOnce({
      ok: true,
      data: {
        data: {
          nodes: [
            {
              ticketId: 't-1',
              requesterSource: 'TECHNICIAN_PICK',
              requesterPerson: { profileId: 'p-1', displayName: 'Priya' },
            },
          ],
        },
      },
    });
    let showPage: (ids: string[]) => void = () => {};
    const result = await renderHook(() => {
      const [ids, setIds] = useState(['t-1']);
      showPage = setIds;
      return useTicketRowRequesters(ids, { enabled: true });
    });
    await settle();
    expect(result.current.isLoading).toBe(false);

    // The next page's read never answers: the hook keeps the last page as placeholder, and says it is loading.
    spies.post.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => showPage(['t-2']));
    await settle();

    expect(result.current.isLoading).toBe(true);
  });

  it('asks for nothing while the gate is off', async () => {
    await renderHook(() => useTicketRowRequesters(['t-1'], { enabled: false }));
    await settle();

    expect(spies.post).not.toHaveBeenCalled();
  });
});

describe('useRequesterOpenTickets', () => {
  const STATUSES = {
    ok: true,
    data: {
      data: {
        ticketStatuses: [
          { id: 's-open', name: 'AI Assistance', kind: 'AI_ASSISTANCE', isSystem: true, position: 'a' },
          { id: 's-done', name: 'Resolved', kind: 'RESOLVED', isSystem: true, position: 'b' },
        ],
      },
    },
  };
  const TICKETS = { ok: true, data: { data: { tickets: { edges: [], filteredCount: 2 } } } };

  /** Each read answers when the test says so. */
  function heldReads() {
    const answer = { statuses: (_: unknown) => {}, tickets: (_: unknown) => {} };
    spies.post.mockImplementation(
      (_url: string, body: { query: string }) =>
        new Promise(resolve => {
          answer[body.query.includes('ticketStatuses') ? 'statuses' : 'tickets'] = resolve;
        }),
    );
    return answer;
  }

  it('is loading from the first render until the count lands, the statuses read included', async () => {
    const answer = heldReads();
    const result = await renderHook(() => useRequesterOpenTickets('p-1', { enabled: true }));
    await settle();
    expect(result.current).toEqual({ data: undefined, isLoading: true });

    answer.statuses(STATUSES);
    await settle();
    expect(result.current).toEqual({ data: undefined, isLoading: true });

    answer.tickets(TICKETS);
    await settle();
    expect(result.current).toEqual({ data: { tickets: [], filteredCount: 2 }, isLoading: false });
    expect(bodies('statusIds')[0].variables.statusIds).toEqual(['s-open']);
  });

  it('stops loading, with no count, when the statuses cannot be read', async () => {
    spies.post.mockResolvedValue({ ok: false, status: 500, error: 'down' });
    const result = await renderHook(() => useRequesterOpenTickets('p-1', { enabled: true }));
    await settle();

    expect(result.current).toEqual({ data: undefined, isLoading: false });
  });

  it('reads nothing, and is not loading, without a person', async () => {
    const result = await renderHook(() => useRequesterOpenTickets(null, { enabled: true }));
    await settle();

    expect(result.current).toEqual({ data: undefined, isLoading: false });
    expect(spies.post).not.toHaveBeenCalled();
  });
});

describe('useRequesterColumn', () => {
  const ROWS = [{ id: 't-1' } as Dialog];

  it('is no column, and no read, while the gate is off: the table is as it was', async () => {
    gate.value = 'off';
    const result = await renderHook(() => useRequesterColumn(ROWS));
    await settle();

    expect(result.current).toBeNull();
    expect(spies.post).not.toHaveBeenCalled();
  });

  it('is no column, and reads nothing, while the gate has not answered: where it is off it would go again', async () => {
    gate.value = 'loading';
    const result = await renderHook(() => useRequesterColumn(ROWS));
    await settle();

    expect(result.current).toBeNull();
    expect(spies.post).not.toHaveBeenCalled();
  });

  it('is the REQUESTER column while the gate is on', async () => {
    spies.post.mockResolvedValue({ ok: true, data: { data: { nodes: [] } } });
    const result = await renderHook(() => useRequesterColumn(ROWS));

    expect(result.current?.id).toBe('requester');
    expect(result.current?.header).toBe('REQUESTER');
  });

  it('reads the name over how we know, or "Requester unknown"', () => {
    expect(
      rowRequesterLines({
        ticketId: 't-1',
        requesterSource: 'TECHNICIAN_PICK',
        requesterPerson: { profileId: 'p-1', displayName: 'Priya Raman' },
      }),
    ).toEqual({ name: 'Priya Raman', source: 'Picked by a technician' });
    expect(rowRequesterLines(undefined)).toEqual({ name: 'Requester unknown', source: null });
  });
});

describe('useCreateTicket and the requester', () => {
  const CREATED = {
    ok: true,
    data: { data: { createTicket: { ticket: { id: 'g', ticketId: 't-new' }, userErrors: [] } } },
  };

  it('sends requesterId while the gate is on', async () => {
    spies.post.mockResolvedValue(CREATED);
    const result = await renderHook(() => useCreateTicket());
    await act(async () => {
      await result.current.mutateAsync({ title: 'Printer', requesterId: 'p-1' });
    });

    expect(bodies('CreateTicket')[0].variables.input).toEqual({ title: 'Printer', requesterId: 'p-1' });
  });

  it('leaves requesterId out while the gate is off: the ai-agent would refuse the whole create', async () => {
    gate.value = 'off';
    spies.post.mockResolvedValue(CREATED);
    const result = await renderHook(() => useCreateTicket());
    await act(async () => {
      await result.current.mutateAsync({ title: 'Printer', requesterId: 'p-1' });
    });

    expect(bodies('CreateTicket')[0].variables.input).toEqual({ title: 'Printer' });
  });

  it('keeps requesterId while the gate has not answered yet: a prefilled person is not dropped', async () => {
    gate.value = 'loading';
    spies.post.mockResolvedValue(CREATED);
    const result = await renderHook(() => useCreateTicket());
    await act(async () => {
      await result.current.mutateAsync({ title: 'Printer', requesterId: 'p-1' });
    });

    expect(bodies('CreateTicket')[0].variables.input).toEqual({ title: 'Printer', requesterId: 'p-1' });
  });

  it('tells a requester refusal apart, for the form to say at the field', async () => {
    spies.post.mockResolvedValue({
      ok: true,
      data: {
        data: {
          createTicket: {
            ticket: null,
            userErrors: [{ code: 'TICKET_REQUESTER_NOT_ELIGIBLE', field: ['requesterId'], message: 'No.' }],
          },
        },
      },
    });
    const result = await renderHook(() => useCreateTicket());
    let thrown: unknown;
    await act(async () => {
      thrown = await result.current.mutateAsync({ title: 'Printer', requesterId: 'p-1' }).catch(error => error);
    });

    expect(thrown).toBeInstanceOf(RequesterRefusedError);
    expect((thrown as Error).message).toBe(
      'This person cannot be a requester: they are deprovisioned or marked Not a person.',
    );
  });
});

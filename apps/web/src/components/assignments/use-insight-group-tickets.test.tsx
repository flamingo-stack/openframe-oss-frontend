import { QueryClient, QueryClientProvider, type UseQueryResult } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { Dialog } from '@/app/(app)/tickets/types/dialog.types';
import { ASSIGNED_ITEMS_QUERY_KEY, type AssignedItemsPayload, type AssignedItemsResult } from './use-assigned-items';
import { useInsightGroupTickets, withGroupTickets } from './use-insight-group-tickets';

const postGraphQl = vi.hoisted(() => vi.fn());

vi.mock('react-relay', () => ({ graphql: () => null, useFragment: (_: unknown, ref: unknown) => ref }));
vi.mock('./graphql', () => ({ postGraphQl }));

/** The server hands every target a global id; `toDialog` keys the ticket on the raw one. */
const ticketTarget = (rawId: string, title: string) => ({
  __typename: 'Ticket',
  id: btoa(`Ticket:${rawId}`),
  title,
  createdAt: '2026-12-01T10:00:00Z',
});

const ticket = (rawId: string, title: string): Dialog => ({
  id: rawId,
  title,
  owner: { type: 'CLIENT' },
  createdAt: '2026-12-01T10:00:00Z',
  resolvedAt: null,
});
const ref = (rawId: string, label: string) => ({ id: btoa(`Ticket:${rawId}`), label });

const FINDING_TICKET = ticket('t-1', 'Filed from the finding');
const RULE_TICKET = ticket('t-2', 'Filed by the rule');
const DEVICE_REF = { id: btoa('Machine:m-1'), label: 'kiosk-01' };

describe('useInsightGroupTickets', () => {
  async function mount(insightGroupId: string | null) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Harness() {
      useInsightGroupTickets(insightGroupId);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Harness />
        </QueryClientProvider>,
      );
    });
    act(() => root.unmount());
    return client;
  }

  it('asks for the group’s tickets by its RAW id, under the key assignment writes invalidate', async () => {
    postGraphQl.mockReset();
    postGraphQl.mockResolvedValue({
      assignedItems: { edges: [{ node: { id: 'a-1', displayName: 'VPN', target: ticketTarget('t-2', 'VPN') } }] },
    });
    const client = await mount('group-1');

    expect(postGraphQl).toHaveBeenCalledTimes(1);
    expect(postGraphQl.mock.calls[0][1]).toEqual({ itemId: 'group-1', targetType: 'TICKET', first: 100 });
    const [query] = client.getQueryCache().getAll();
    expect(query.queryKey.slice(0, ASSIGNED_ITEMS_QUERY_KEY.length)).toEqual([...ASSIGNED_ITEMS_QUERY_KEY]);
    expect(query.queryKey).toContain('group-1');
    expect(query.state.data).toEqual({ refs: [ref('t-2', 'VPN')], tickets: [expect.objectContaining({ id: 't-2' })] });
  });

  it('asks nothing for an incident outside a group', async () => {
    postGraphQl.mockReset();
    await mount(null);
    expect(postGraphQl).not.toHaveBeenCalled();
  });
});

const finding = (over: Partial<AssignedItemsResult> = {}): AssignedItemsResult => ({
  value: { TICKET: [ref(FINDING_TICKET.id, FINDING_TICKET.title)], DEVICE: [DEVICE_REF] },
  tickets: [FINDING_TICKET],
  isLoading: false,
  loadingTypes: {},
  isReady: true,
  isOffline: false,
  failedTypes: {},
  loadFailed: false,
  retry: vi.fn(),
  ...over,
});

type GroupRead = UseQueryResult<AssignedItemsPayload, Error>;

/** The react-query result fields `withGroupTickets` reads, in the shape each state has. */
const groupRead = (over: Record<string, unknown>) =>
  ({
    isPending: false,
    isLoading: false,
    isPaused: false,
    isError: false,
    fetchStatus: 'idle',
    data: undefined,
    error: null,
    refetch: vi.fn(),
    ...over,
  }) as unknown as GroupRead;

const DISABLED = () => groupRead({ isPending: true });
const LOADING = () => groupRead({ isPending: true, isLoading: true, fetchStatus: 'fetching' });
const PAUSED = () => groupRead({ isPending: true, isPaused: true, fetchStatus: 'paused' });
const FAILED = () => groupRead({ isError: true, error: new Error('Gateway timeout') });
const answered = (...tickets: Dialog[]) => groupRead({ data: { refs: tickets.map(t => ref(t.id, t.title)), tickets } });

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

describe('withGroupTickets', () => {
  it('leaves the finding’s answer as it is when there is no group to read', () => {
    const assigned = finding();
    expect(withGroupTickets(assigned, DISABLED())).toBe(assigned);
  });

  it('adds a ticket linked to the group alone', () => {
    const merged = withGroupTickets(finding({ value: {}, tickets: undefined }), answered(RULE_TICKET));
    expect(merged.tickets).toEqual([RULE_TICKET]);
    expect(merged.value.TICKET).toEqual([ref(RULE_TICKET.id, RULE_TICKET.title)]);
  });

  it('shows a ticket linked to both once, the finding’s first, and keeps the other kinds', () => {
    const merged = withGroupTickets(finding(), answered(FINDING_TICKET, RULE_TICKET));
    expect(merged.tickets?.map(t => t.id)).toEqual([FINDING_TICKET.id, RULE_TICKET.id]);
    expect(merged.value.TICKET?.map(r => r.id)).toEqual([ref(FINDING_TICKET.id, '').id, ref(RULE_TICKET.id, '').id]);
    expect(merged.value.DEVICE).toEqual([DEVICE_REF]);
    expect(merged.isReady).toBe(true);
    expect(merged.loadFailed).toBe(false);
  });

  it('keeps no empty ticket list when neither read has tickets', () => {
    const merged = withGroupTickets(finding({ value: {}, tickets: undefined }), answered());
    expect(merged.tickets).toBeUndefined();
    expect(merged.value.TICKET).toBeUndefined();
  });

  it('counts the group read on its way as the tickets still loading', () => {
    const merged = withGroupTickets(finding({ loadingTypes: { DEVICE: true }, isLoading: true }), LOADING());
    expect(merged.isLoading).toBe(true);
    expect(merged.loadingTypes).toEqual({ DEVICE: true, TICKET: true });
    expect(merged.isReady).toBe(false);
    expect(merged.loadFailed).toBe(false);
    expect(merged.tickets).toEqual([FINDING_TICKET]);
  });

  it('counts a failed group read as the tickets failing, and reads it again on retry', () => {
    const assigned = finding();
    const group = FAILED();
    const merged = withGroupTickets(assigned, group);
    expect(merged.failedTypes).toEqual({ TICKET: true });
    expect(merged.loadFailed).toBe(true);
    expect(merged.isOffline).toBe(false);
    expect(merged.isReady).toBe(false);
    expect(merged.isLoading).toBe(false);
    expect(merged.loadingTypes).toEqual({});

    merged.retry();
    expect(assigned.retry).toHaveBeenCalledTimes(1);
    expect(group.refetch).toHaveBeenCalledTimes(1);
  });

  it('counts a group read paused on a lost connection as offline, not loading', () => {
    const group = PAUSED();
    const merged = withGroupTickets(finding(), group);
    expect(merged.isOffline).toBe(true);
    expect(merged.failedTypes).toEqual({ TICKET: true });
    expect(merged.loadFailed).toBe(true);
    expect(merged.isLoading).toBe(false);
    expect(merged.loadingTypes).toEqual({});
    expect(merged.isReady).toBe(false);

    merged.retry();
    expect(group.refetch).not.toHaveBeenCalled();
  });

  it('keeps the finding’s own failure and retry when the group answered', () => {
    const assigned = finding({ failedTypes: { DEVICE: true }, loadFailed: true, isReady: false });
    const group = answered(RULE_TICKET);
    const merged = withGroupTickets(assigned, group);
    expect(merged.failedTypes).toEqual({ DEVICE: true });
    expect(merged.loadFailed).toBe(true);
    expect(merged.isReady).toBe(false);

    merged.retry();
    expect(assigned.retry).toHaveBeenCalledTimes(1);
    expect(group.refetch).not.toHaveBeenCalled();
  });

  it('never writes into the finding’s answer, which is react-query’s cached result', () => {
    const assigned = deepFreeze(finding({ retry: () => undefined }));
    const before = JSON.stringify(assigned);

    withGroupTickets(assigned, LOADING());
    withGroupTickets(assigned, FAILED());
    const merged = withGroupTickets(assigned, answered(FINDING_TICKET, RULE_TICKET));

    expect(JSON.stringify(assigned)).toBe(before);
    expect(merged.isLoading).toBe(false);
    expect(merged.loadingTypes).toEqual({});
    expect(merged.failedTypes).toEqual({});
    expect(merged.tickets).toHaveLength(2);
  });
});

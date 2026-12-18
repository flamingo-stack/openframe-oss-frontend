import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectoryAccessState } from '@/generated/schema-enums';

const { fetchQuery, gate } = vi.hoisted(() => ({
  fetchQuery: vi.fn(() => ({ subscribe: vi.fn() })),
  gate: { subscriptionOpen: true, sessionHealthy: true },
}));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchQuery,
  useRelayEnvironment: () => ({}),
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => gate.subscriptionOpen,
}));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => gate.sessionHealthy }));

import { PENDING_ACCESS_POLL_MS, usePendingAccessRefresh } from './use-pending-access-refresh';

const QUERY = {} as never;
let root: Root;

function Probe({ state }: { state: string }) {
  usePendingAccessRefresh(QUERY, 'connection-1', state);
  return null;
}

function mount(state: string) {
  act(() => root.render(<Probe state={state} />));
}

describe('usePendingAccessRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    gate.subscriptionOpen = true;
    gate.sessionHealthy = true;
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('reads a pending tenant again from the network every interval', () => {
    mount(DirectoryAccessState.PENDING);
    expect(fetchQuery).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(PENDING_ACCESS_POLL_MS));
    expect(fetchQuery).toHaveBeenCalledTimes(1);
    expect(fetchQuery).toHaveBeenCalledWith(
      expect.anything(),
      QUERY,
      { id: 'connection-1' },
      {
        fetchPolicy: 'network-only',
      },
    );

    act(() => vi.advanceTimersByTime(PENDING_ACCESS_POLL_MS));
    expect(fetchQuery).toHaveBeenCalledTimes(2);
  });

  it('stops once the tenant is no longer pending', () => {
    mount(DirectoryAccessState.PENDING);
    mount(DirectoryAccessState.READ_ONLY);
    act(() => vi.advanceTimersByTime(PENDING_ACCESS_POLL_MS * 3));
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it('sends nothing behind a lock, in an unhealthy session or a hidden tab', () => {
    gate.subscriptionOpen = false;
    mount(DirectoryAccessState.PENDING);
    act(() => vi.advanceTimersByTime(PENDING_ACCESS_POLL_MS));
    act(() => root.unmount());

    gate.subscriptionOpen = true;
    gate.sessionHealthy = false;
    root = createRoot(document.createElement('div'));
    mount(DirectoryAccessState.PENDING);
    act(() => vi.advanceTimersByTime(PENDING_ACCESS_POLL_MS));

    gate.sessionHealthy = true;
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => vi.advanceTimersByTime(PENDING_ACCESS_POLL_MS));
    visibility.mockRestore();

    expect(fetchQuery).not.toHaveBeenCalled();
  });
});

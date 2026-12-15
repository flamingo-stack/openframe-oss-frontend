/**
 * The notices are read again when the user comes back to the tab (CU-17tkuw6f2cg): an invoice paid on Stripe's page
 * clears its bar without a reload. Not a poll: nothing while the tab stays in front, hidden, or the session paused.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBillingNotices } from './use-billing-notices';

const relay = vi.hoisted(() => ({ fetchQuery: vi.fn() }));
// The `graphql` tag needs the Relay transform, which vitest has no equivalent of.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: () => ({}),
  useLazyLoadQuery: () => ({ billingNotices: [] }),
  useRelayEnvironment: () => ({}),
  fetchQuery: relay.fetchQuery,
}));

const session = vi.hoisted(() => ({ healthy: true }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => session.healthy }));

function Reader() {
  useBillingNotices();
  return null;
}

let root: Root;
let visibility: DocumentVisibilityState;

function comeBack(state: DocumentVisibilityState = 'visible') {
  visibility = state;
  act(() => document.dispatchEvent(new Event('visibilitychange')));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  session.healthy = true;
  relay.fetchQuery.mockReset().mockReturnValue({ subscribe: vi.fn() });
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Reader />));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useBillingNotices, back in the tab', () => {
  it('reads the notices from the network when the tab comes back', () => {
    vi.advanceTimersByTime(60_000);
    comeBack();
    expect(relay.fetchQuery).toHaveBeenCalledOnce();
    expect(relay.fetchQuery.mock.calls[0]?.[3]).toMatchObject({ fetchPolicy: 'network-only' });
  });

  it('asks once for a tab switch, which fires both visibility and focus', () => {
    vi.advanceTimersByTime(60_000);
    comeBack();
    act(() => window.dispatchEvent(new Event('focus')));
    expect(relay.fetchQuery).toHaveBeenCalledOnce();
  });

  it('asks nothing right after the first read', () => {
    vi.advanceTimersByTime(1_000);
    comeBack();
    expect(relay.fetchQuery).not.toHaveBeenCalled();
  });

  it('asks nothing for a hidden tab or a paused session', () => {
    vi.advanceTimersByTime(60_000);
    comeBack('hidden');
    session.healthy = false;
    comeBack();
    expect(relay.fetchQuery).not.toHaveBeenCalled();
  });
});

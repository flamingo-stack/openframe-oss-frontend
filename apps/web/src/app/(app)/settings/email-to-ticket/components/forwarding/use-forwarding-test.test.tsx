/**
 * Following a waiting forwarding test (contract part A, "Async results: polling"): read again every 3 s until it is
 * not WAITING. The server ends the run at `deadlineAt`, its own clock; the limit here is a safety cap on this
 * computer's clock, which may be ahead or behind.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForwardingTestState } from '@/generated/schema-enums';

const relay = vi.hoisted(() => ({ fetchQuery: vi.fn(), environment: {} }));
const session = vi.hoisted(() => ({ allowed: true }));

// The `graphql` tag needs the Relay transform, which vitest lacks.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  fetchQuery: relay.fetchQuery,
  useMutation: () => [vi.fn(), false],
  useRelayEnvironment: () => relay.environment,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => session.allowed }));

import { FORWARDING_TEST_POLL_MS, useForwardingTest } from './use-forwarding-test';

const POLL_QUERY = { kind: 'Request' } as never;
const NOW = new Date('2026-12-10T10:00:00Z').getTime();
const RUN_MS = 60_000;
const GRACE_MS = 30_000;

let root: Root;

function Probe({ state, deadlineAt }: { state: string; deadlineAt: string | null }) {
  useForwardingTest({ mailboxId: 'mailbox-1', pollQuery: POLL_QUERY, state, deadlineAt });
  return null;
}

/** A run whose deadline is `offset` from this computer's clock. */
const follow = (offset: number, state: string = ForwardingTestState.WAITING) =>
  act(() => root.render(<Probe state={state} deadlineAt={new Date(NOW + offset).toISOString()} />));
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const reads = () => relay.fetchQuery.mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  relay.fetchQuery.mockReset();
  relay.fetchQuery.mockReturnValue({
    subscribe: ({ complete }: { complete: () => void }) => (complete(), { unsubscribe() {} }),
  });
  session.allowed = true;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useForwardingTest', () => {
  it("reads every 3 s though this computer's clock is 5 minutes ahead of the server's", async () => {
    await follow(RUN_MS - 5 * 60_000);
    await advance(FORWARDING_TEST_POLL_MS * 3);
    expect(reads()).toBe(3);
    expect(relay.fetchQuery).toHaveBeenLastCalledWith(
      relay.environment,
      POLL_QUERY,
      { id: 'mailbox-1' },
      { fetchPolicy: 'network-only' },
    );
  });

  it('stops after the deadline and the grace', async () => {
    await follow(RUN_MS);
    await advance(RUN_MS + GRACE_MS + FORWARDING_TEST_POLL_MS * 2);
    const read = reads();
    expect(read).toBeGreaterThanOrEqual((RUN_MS + GRACE_MS) / FORWARDING_TEST_POLL_MS);
    await advance(RUN_MS);
    expect(reads()).toBe(read);
  });

  it('keeps reading past its own minute while the deadline is still ahead, until the run ends', async () => {
    await follow(RUN_MS + 5 * 60_000);
    await advance(3 * 60_000);
    expect(reads()).toBe((3 * 60_000) / FORWARDING_TEST_POLL_MS);

    await follow(RUN_MS + 5 * 60_000, ForwardingTestState.PASSED);
    await advance(RUN_MS);
    expect(reads()).toBe((3 * 60_000) / FORWARDING_TEST_POLL_MS);
  });

  it.each([ForwardingTestState.PASSED, ForwardingTestState.FAILED])('does not read a run that is %s', async state => {
    await follow(RUN_MS, state);
    await advance(FORWARDING_TEST_POLL_MS * 3);
    expect(reads()).toBe(0);
  });

  it('does not ask while the session is paused', async () => {
    session.allowed = false;
    await follow(RUN_MS);
    await advance(FORWARDING_TEST_POLL_MS * 3);
    expect(reads()).toBe(0);
    session.allowed = true;
    await advance(FORWARDING_TEST_POLL_MS);
    expect(reads()).toBe(1);
  });
});

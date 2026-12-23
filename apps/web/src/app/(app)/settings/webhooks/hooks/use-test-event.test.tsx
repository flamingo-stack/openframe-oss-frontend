/**
 * Following a test event: read until its first attempt has an answer. The API counts an attempt when it starts, so a
 * delivery being sent (CLAIMED) already has one and no answer yet.
 */

import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const relay = vi.hoisted(() => ({
  environment: {},
  commit: vi.fn(),
  delivery: null as Record<string, unknown> | null,
  attempts: [] as Record<string, unknown>[] | null,
  fail: false,
  reads: { delivery: 0, log: 0 },
}));

vi.mock('react-relay', () => ({
  graphql: (parts: TemplateStringsArray) => parts.join(''),
  useRelayEnvironment: () => relay.environment,
  useMutation: () => [relay.commit, false],
  fetchQuery: (_environment: unknown, query: string) => ({
    toPromise: () => {
      const log = query.includes('useTestEventLogQuery');
      relay.reads[log ? 'log' : 'delivery'] += 1;
      if (relay.fail) return Promise.reject(new Error('down'));
      return Promise.resolve({
        webhookEvent: log ? { attempts: relay.attempts } : { deliveries: relay.delivery ? [relay.delivery] : [] },
      });
    },
  }),
}));

import { type TestEventState, useTestEvent } from './use-test-event';

let root: Root;
let current: { state: TestEventState; send: () => void };

function Probe() {
  const test = useTestEvent('w1', 10);
  useLayoutEffect(() => {
    current = test;
  });
  return null;
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const answer = (sendTestWebhook: object) =>
  relay.commit.mockImplementation(({ onCompleted }: { onCompleted: (data: object) => void }) =>
    onCompleted({ sendTestWebhook }),
  );
const delivery = (change: object) => ({
  endpointId: 'w1',
  status: 'PENDING',
  attempts: 0,
  lastStatusCode: null,
  lastError: null,
  ...change,
});

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(relay, { delivery: null, attempts: [], fail: false, reads: { delivery: 0, log: 0 } });
  answer({ eventId: 'e1', userErrors: [] });
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useTestEvent', () => {
  it('waits through CLAIMED, then says what the address answered, reading the log once', async () => {
    relay.delivery = delivery({ status: 'CLAIMED', attempts: 1 });
    act(() => current.send());
    await advance(3_000);
    expect(current.state.status).toBe('waiting');
    expect(relay.reads).toEqual({ delivery: 3, log: 0 });

    relay.delivery = delivery({ status: 'DELIVERED', attempts: 1, lastStatusCode: 200 });
    relay.attempts = [{ endpointId: 'w1', attempt: 1, durationMs: 162 }];
    await advance(1_000);
    expect(current.state).toEqual({
      status: 'answered',
      delivered: true,
      statusCode: 200,
      error: null,
      durationMs: 162,
    });
    await advance(20_000);
    expect(relay.reads).toEqual({ delivery: 4, log: 1 });
  });

  it('shows a failed attempt that waits for its retry', async () => {
    relay.delivery = delivery({ attempts: 1, lastError: 'Connection refused' });
    act(() => current.send());
    await advance(1_000);
    expect(current.state).toMatchObject({ status: 'answered', delivered: false, statusCode: null, durationMs: null });
  });

  it('shows the answer without its time when the attempt log cannot be read', async () => {
    relay.delivery = delivery({ status: 'DELIVERED', attempts: 1, lastStatusCode: 200 });
    relay.attempts = null;
    act(() => current.send());
    await advance(1_000);
    expect(current.state).toEqual({
      status: 'answered',
      delivered: true,
      statusCode: 200,
      error: null,
      durationMs: null,
    });
  });

  it("gives up after the workspace's timeout and the grace, asking less often after 5 s", async () => {
    relay.delivery = delivery({});
    act(() => current.send());
    await advance(14_000);
    expect(current.state.status).toBe('waiting');
    await advance(4_000);
    expect(current.state.status).toBe('noAnswer');
    const { delivery: reads } = relay.reads;
    expect(reads).toBeLessThan(12);
    await advance(20_000);
    expect(relay.reads.delivery).toBe(reads);
  });

  it('asks again after a failed read', async () => {
    relay.fail = true;
    act(() => current.send());
    await advance(2_000);
    relay.fail = false;
    relay.delivery = delivery({ status: 'DELIVERED', attempts: 1, lastStatusCode: 204 });
    await advance(1_000);
    expect(current.state).toMatchObject({ status: 'answered', statusCode: 204 });
  });

  it('says why the API refused it, and follows nothing', async () => {
    answer({ eventId: null, userErrors: [{ code: 'WEBHOOK_INVALID_INPUT', message: 'Enable the webhook first' }] });
    act(() => current.send());
    expect(current.state).toEqual({ status: 'refused', message: 'Enable the webhook first' });
    await advance(5_000);
    expect(relay.reads.delivery).toBe(0);
  });

  it('stops reading once the dialog is closed', async () => {
    act(() => current.send());
    await advance(1_000);
    act(() => root.unmount());
    await advance(10_000);
    expect(relay.reads.delivery).toBe(1);
    root = createRoot(document.createElement('div'));
  });
});

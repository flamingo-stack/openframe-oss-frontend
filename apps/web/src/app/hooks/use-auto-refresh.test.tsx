/**
 * The table auto-refresh: 30 s with no interval in the URL, Off written into it; it ticks on its interval, one request
 * at a time, and only while every gate is open. The interval is read and written through the lib's real URL params
 * (its navigation fallback: the document's location), so what the URL says is what the test checks.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoRefresh, type UseAutoRefreshReturn } from './use-auto-refresh';

const state = vi.hoisted(() => ({ subscriptionOpen: true, health: 'healthy' as string }));

vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => state.subscriptionOpen,
}));
vi.mock('@/lib/session-health', () => ({
  useSessionHealthStore: (select: (s: { health: string }) => unknown) => select({ health: state.health }),
  getSessionHealth: () => state.health,
}));

let root: Root;
const seen: { control?: UseAutoRefreshReturn['control'] } = {};

function Table({ refetch }: { refetch: () => Promise<unknown> }) {
  const { control } = useAutoRefresh({ prefix: 'sw', refetch });
  useEffect(() => {
    seen.control = control;
  });
  return null;
}

/** The picker as last rendered. */
function picker(): UseAutoRefreshReturn['control'] {
  if (!seen.control) throw new Error('the table has not rendered');
  return seen.control;
}

/** Opens the table at `search` (its interval sits at `?swRefresh=`). */
function mount(search: string, refetch: () => Promise<unknown>) {
  window.history.replaceState(null, '', `/software${search}`);
  seen.control = undefined;
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Table refetch={refetch} />));
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useAutoRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(state, { subscriptionOpen: true, health: 'healthy' });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('runs at 30s with no interval in the URL', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mount('', refetch);
    expect(picker().value).toBe('30s');
    await wait(29_999);
    expect(refetch).not.toHaveBeenCalled();
    await wait(1);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('writes Off into the URL and stops; picking 30s again clears the param', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mount('?tab=all', refetch);
    act(() => picker().onChange('off'));
    expect(window.location.search).toBe('?tab=all&swRefresh=off');
    expect(picker().value).toBe('off');
    await wait(60_000);
    expect(refetch).not.toHaveBeenCalled();

    act(() => picker().onChange('30s'));
    expect(window.location.search).toBe('?tab=all');
    await wait(30_000);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it.each(['10s', '1m', '5m'])('keeps the interval a link carries (%s)', value => {
    mount(`?swRefresh=${value}`, () => Promise.resolve());
    expect(picker().value).toBe(value);
  });

  it('refetches on its interval', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mount('?swRefresh=10s', refetch);
    await wait(10_000);
    expect(refetch).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it('keeps one request in flight: the next tick waits for the last answer', async () => {
    let resolve: () => void = () => {};
    const refetch = vi.fn(
      () =>
        new Promise<void>(r => {
          resolve = r;
        }),
    );
    mount('?swRefresh=10s', refetch);
    await wait(30_000);
    expect(refetch).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve();
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['refetches at once', 7 * 60_000, 0],
    ['waits the rest of the interval', 2 * 60_000, 3 * 60_000],
  ])('back on a hidden tab, %s (5m)', async (_, hiddenFor, rest) => {
    const refetch = vi.fn(() => Promise.resolve());
    mount('?swRefresh=5m', refetch);
    await wait(5 * 60_000);
    expect(refetch).toHaveBeenCalledTimes(1);
    // Hidden for a while, then shown again.
    const show = (visibility: 'hidden' | 'visible') =>
      act(() => {
        Object.defineProperty(document, 'visibilityState', { value: visibility, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    show('hidden');
    await wait(hiddenFor);
    expect(refetch).toHaveBeenCalledTimes(1);
    show('visible');
    await wait(Math.max(0, rest - 1));
    expect(refetch).toHaveBeenCalledTimes(rest === 0 ? 2 : 1);
    await wait(1);
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['off', '?swRefresh=off', () => {}],
    ['a value it cannot read', '?swRefresh=5h', () => {}],
    ['a paused session', '', () => Object.assign(state, { health: 'paused' })],
    ['a locked subscription', '', () => Object.assign(state, { subscriptionOpen: false })],
    [
      'a hidden tab',
      '',
      () => Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }),
    ],
  ])('does not tick with %s', async (_, search, close) => {
    close();
    const refetch = vi.fn(() => Promise.resolve());
    mount(search, refetch);
    await wait(60_000);
    expect(refetch).not.toHaveBeenCalled();
  });
});

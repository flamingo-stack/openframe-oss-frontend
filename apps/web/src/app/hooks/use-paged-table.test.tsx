/**
 * The paged table's auto-refresh: a table that pages through `usePagedTable` refetches its page on screen at the 30 s
 * default, and a list that opts out (`autoRefresh: false`, the notifications page) starts no timer. Over the real
 * `useAutoRefresh` with every gate open: the tables' own tests mount no subscription guard, so their timer never runs.
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstPagePager } from './cursor-pager.fixtures';
import { usePagedTable } from './use-paged-table';

vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));

const PAGER = firstPagePager(20);

let root: Root;

function Table({ refetch, autoRefresh }: { refetch: () => Promise<unknown>; autoRefresh?: boolean }) {
  usePagedTable({ pager: PAGER, pageInfo: null, rowCount: 0, refetch, autoRefresh });
  return null;
}

function mount(element: ReactElement) {
  root = createRoot(document.createElement('div'));
  act(() => root.render(element));
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('usePagedTable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/scripts');
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('refetches the page on screen every 30s with no interval in the URL', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mount(<Table refetch={refetch} />);
    await wait(29_999);
    expect(refetch).not.toHaveBeenCalled();
    await wait(1);
    expect(refetch).toHaveBeenCalledTimes(1);
    await wait(30_000);
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it('starts no timer for a list that opts out', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mount(<Table refetch={refetch} autoRefresh={false} />);
    await wait(90_000);
    expect(refetch).not.toHaveBeenCalled();
  });
});

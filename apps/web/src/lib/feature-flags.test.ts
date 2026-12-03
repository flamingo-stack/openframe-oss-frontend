/**
 * `waitForFeatureFlags`: a read that needs the server's flags waits for them, but never past its limit, so a slow or
 * failing flags call cannot hold the read that waits on it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { FEATURE_FLAGS_WAIT_MS, waitForFeatureFlags } from './feature-flags';

describe('waitForFeatureFlags', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useFeatureFlagsStore.getState().reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    useFeatureFlagsStore.getState().reset();
  });

  it('goes on at once when the flags are in', async () => {
    useFeatureFlagsStore.getState().setFlags([]);
    await expect(waitForFeatureFlags()).resolves.toBeUndefined();
  });

  it('goes on when the flags answer', async () => {
    const settled = vi.fn();
    void waitForFeatureFlags().then(settled);
    await vi.advanceTimersByTimeAsync(1000);
    expect(settled).not.toHaveBeenCalled();

    useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled: true }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('goes on after its limit when the flags never answer', async () => {
    const settled = vi.fn();
    void waitForFeatureFlags().then(settled);
    await vi.advanceTimersByTimeAsync(FEATURE_FLAGS_WAIT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledTimes(1);

    // Done waiting: a late answer settles nothing twice.
    useFeatureFlagsStore.getState().setFlags([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledTimes(1);
  });
});

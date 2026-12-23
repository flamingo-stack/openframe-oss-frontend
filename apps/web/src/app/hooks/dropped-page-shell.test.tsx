/**
 * What the app's shell reads beside its pages, each left while its read was still out and mounted again after the store
 * dropped the answer (CU-17tkuw6h97f, the same failure as the lists' in `dropped-page-lists.test.tsx`). The shell comes
 * back in one session when the session screen, a sign-out or the lock replaced it, so none of these is read only once.
 *
 * Over the real readers; `dropped-page.fixtures.tsx` says how the answer is lost.
 */

import { Component, type ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('./relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/hooks/use-feature-flag', async importOriginal => ({
  ...(await importOriginal<object>()),
  useFeatureFlagGate: () => 'on',
}));

import { SubscriptionGuard, useSubscriptionLock } from '@/app/components/subscription-lock/subscription-guard';
import { droppedPageHarness, messages } from './dropped-page.fixtures';
import { loadArtifacts } from './relay-artifacts.fixtures';

const harness = droppedPageHarness({
  answers: { subscriptionGuardQuery: { subscription: { status: 'ACTIVE' } } },
});

/** Stands in for the app's error page: it replaces what threw, and its Try Again mounts it again. */
class AppErrorPage extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <button type="button" onClick={() => this.setState({ failed: false })}>
        Try Again
      </button>
    );
  }
}

beforeAll(async () => {
  await loadArtifacts();
});
beforeEach(() => harness.setup());
afterEach(() => harness.teardown());

describe('the subscription lock', () => {
  const STATUS = 'subscriptionGuardQuery';

  function LockState() {
    const { isResolved, isLocked, status } = useSubscriptionLock();
    if (!isResolved) return <span>waiting</span>;
    return <span>{`${status}, ${isLocked ? 'locked' : 'open'}`}</span>;
  }

  const shell = () => (
    <AppErrorPage>
      <SubscriptionGuard>
        <LockState />
      </SubscriptionGuard>
    </AppErrorPage>
  );

  it('keeps an active workspace open after the store dropped its status, reading it once more', async () => {
    await harness.loseThePage(shell, STATUS);
    const before = harness.reads(STATUS).length;

    await harness.show(shell());
    await harness.settleUntil(() => harness.text() !== 'waiting');

    expect(harness.text()).toBe('ACTIVE, open');
    expect(messages(harness.state.errors)).toEqual([]);
    expect(harness.reads(STATUS)).toHaveLength(before + 1);
  });

  it("hands a failed status read to the app's error page, whose Try Again reads it again", async () => {
    harness.state.failing.add(STATUS);
    await harness.show(shell());
    await harness.settleUntil(() => harness.text() === 'Try Again');
    expect(harness.text()).toBe('Try Again');
    const before = harness.reads(STATUS).length;

    harness.state.failing.delete(STATUS);
    harness.state.container?.querySelector('button')?.click();
    await harness.settleUntil(() => harness.text() === 'ACTIVE, open');

    expect(harness.text()).toBe('ACTIVE, open');
    expect(harness.reads(STATUS)).toHaveLength(before + 1);
  });
});

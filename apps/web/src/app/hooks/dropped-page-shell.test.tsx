/**
 * What the app's shell and its billing screens read, each left while its read was still out and mounted again after the
 * store dropped the answer (CU-17tkuw6h97f, the same failure as the lists' in `dropped-page-lists.test.tsx`). The shell
 * comes back in one session when the session screen, a sign-out or the lock replaced it, so none of these is read once.
 *
 * Over the real readers; `dropped-page.fixtures.tsx` says how the answer is lost. A reader whose boundary sits in
 * `AppLayout` is drawn here under the same one.
 */

import { useNotifications } from '@flamingo-stack/openframe-frontend-core';
import { useOptionalTimeTracker } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Component, type ReactElement, type ReactNode, useState } from 'react';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  router: { push: () => undefined, replace: () => undefined, back: () => undefined, prefetch: () => undefined },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('./relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/hooks/use-feature-flag', async importOriginal => ({
  ...(await importOriginal<object>()),
  useFeatureFlagGate: () => 'on',
  useFeatureFlag: () => true,
}));
// Who may see the billing and the timer is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/(auth)/auth/stores/auth-store', async importOriginal => {
  const state = { isAuthenticated: true, user: { id: 'user-1' } };
  const useAuthStore = (select: (from: typeof state) => unknown) => select(state);
  return { ...(await importOriginal<object>()), useAuthStore: Object.assign(useAuthStore, { getState: () => state }) };
});
vi.mock('@flamingo-stack/openframe-frontend-core/nats', async importOriginal => ({
  ...(await importOriginal<object>()),
  useNatsJsonSubscription: () => undefined,
  useOptionalNats: () => null,
}));
// The rates' panel mounts when its popover opens: here it is open while it is drawn.
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<object>()),
  ModelTokenRatesPopover: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
// The lock screens' support form needs the chat runtime of the app's root.
vi.mock('@/app/components/shared/contact-support-modal', () => ({
  BillingContactSupportModal: () => null,
  SupportContactModal: () => null,
}));
// The picker's prices are not what these tests are about: a stand-in that reports a pick, as the real one does.
vi.mock('@/app/(app)/settings/billing-usage/components/plan/device-plan-picker', () => ({
  DevicePlanPicker: ({ onUpdatesChange }: { onUpdatesChange: (updates: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onUpdatesChange({ mode: 'PAYG', packageUpdates: [{}], checkout: {}, valid: true })}
    >
      Pick a plan
    </button>
  ),
}));

import { ModelTokenRatesPopover } from '@/app/(app)/settings/billing-usage/components/ai-balance/model-token-rates';
import { BillingUsageContent } from '@/app/(app)/settings/billing-usage/components/billing/billing-usage-content';
import { ActivateSubscriptionModal } from '@/app/(app)/settings/billing-usage/components/plan/activate-subscription-modal';
import { SubscriptionSettingsView } from '@/app/(app)/settings/billing-usage/components/plan/subscription-settings-view';
import { UpgradePlanModal } from '@/app/(app)/settings/billing-usage/components/plan/upgrade-plan-modal';
import { TestClockPanel } from '@/app/(app)/settings/billing-usage/components/test-clock/test-clock-panel';
import { UsageView } from '@/app/(app)/settings/billing-usage/components/usage/usage-view';
import { BillingBarsHydrator, BillingNoticesHydrator } from '@/app/components/billing-bars';
import { NotificationsDataProvider } from '@/app/components/notifications/notifications-data-provider';
import { UnreadCountsHydrator } from '@/app/components/notifications/unread-counts-hydrator';
import { ContentErrorBoundary, drawNothing } from '@/app/components/shared/content-error-boundary';
import { HydratorBoundary } from '@/app/components/shared/hydrator-boundary';
import { noop } from '@/app/components/shared/no-next-page';
import { BillingDeadlineNotice } from '@/app/components/subscription-lock/billing-deadline-notice';
import { SubscriptionGuard, useSubscriptionLock } from '@/app/components/subscription-lock/subscription-guard';
import { UnpaidInvoicesScreen } from '@/app/components/subscription-lock/unpaid-invoices-screen';
import { TimeTrackerHostProvider } from '@/app/components/time-tracker-host-provider';
import { SubscriptionStatus } from '@/generated/schema-enums';
import { droppedPageHarness, messages } from './dropped-page.fixtures';
import { loadArtifacts } from './relay-artifacts.fixtures';
import { stubLayoutApis } from './use-table-layout.fixtures';

const NOTICE = { severity: 'WARNING', eventKey: 'event-1' };
const DATE = '2026-01-15T10:00:00Z';

/** The smallest catalog the paywall prices a plan from. */
const PAYWALL = {
  billingPlan: {
    products: [
      { name: 'MANAGED_DEVICES', unitSize: 1, payAsYouGoOption: { price: 1 } },
      { name: 'AI_ASSISTANCE', unitSize: 1_000_000, payAsYouGoOption: { price: 10 } },
    ],
  },
  subscription: { activationTokenPurchaseRequired: true, usage: { activeDevices: 2, inactiveDevices: 1 } },
};

const harness = droppedPageHarness({
  answers: {
    subscriptionSettingsViewQuery: PAYWALL,
    activateSubscriptionModalQuery: PAYWALL,
    subscriptionGuardQuery: { subscription: { status: 'ACTIVE' } },
    billingBarsQuery: { subscription: { status: 'ACTIVE', usage: { aiTokensFree: 100, purchasedTokensRemaining: 5 } } },
    useBillingNoticesQuery: {
      billingNotices: [
        { ...NOTICE, type: 'TRIAL_ENDING', trialEndDate: DATE },
        { ...NOTICE, type: 'PAYMENT_OVERDUE', suspensionDate: DATE, amountDue: 249.5 },
      ],
    },
    unreadCountsRelayQuery: { unreadCountsByCategory: [{ category: 'TICKETS', count: 4 }] },
    notificationsDrawerRelayQuery: {
      notifications: {
        edges: [
          {
            cursor: 'c-1',
            node: { __typename: 'Notification', id: 'n-1', title: 'Disk is full', createdAt: DATE, attributes: [] },
          },
        ],
      },
    },
    currentTimerRelayQuery: { currentTimer: { id: 'timer-1', state: 'PAUSED', startedAt: DATE, pausedAt: DATE } },
    myTimeEntriesRelayQuery: {
      myTimeEntries: {
        edges: [
          { cursor: 'c-1', node: { __typename: 'TimeEntry', id: 'entry-1', startedAt: DATE, durationSeconds: 60 } },
        ],
      },
    },
    unpaidInvoicesScreenQuery: {
      subscription: {
        pendingInvoices: [
          {
            id: 'invoice-1',
            invoiceNumber: 'INV-0001',
            status: 'OPEN',
            amountDue: 100,
            dueDate: DATE,
            createdAt: DATE,
          },
        ],
      },
    },
    billingUsageContentQuery: { subscription: { status: 'ACTIVE' } },
    modelTokenRatesQuery: {
      aiModelRates: [
        {
          modelName: 'm-1',
          displayName: 'Model One',
          providerType: 'ANTHROPIC',
          inputTokenRate: 1,
          outputTokenRate: 2,
        },
      ],
    },
  },
});

/** All that is on the page: a dialog is drawn beside the app, in the body. */
const drawn = () => document.body.textContent ?? '';

/** Shows what a hydrator reported to the shell. */
function Reported<T>({
  children,
  say,
}: {
  children: (report: (value: T) => void) => ReactNode;
  say: (v: T) => string;
}) {
  const [value, report] = useState<T | null>(null);
  return (
    <>
      <ContentErrorBoundary fallback={drawNothing}>
        <HydratorBoundary>{children(report)}</HydratorBoundary>
      </ContentErrorBoundary>
      <span>{value === null ? 'nothing reported' : say(value)}</span>
    </>
  );
}

function Drawer() {
  const { notifications } = useNotifications();
  return <span>{notifications.map(notification => notification.title).join(', ') || 'no notifications'}</span>;
}

function Tracker() {
  const tracker = useOptionalTimeTracker();
  return <span>{tracker ? `timer ${tracker.status}, ${tracker.lastEntries?.length} recent` : 'no tracker'}</span>;
}

const timeTracker = (enabled = true) => (
  <TimeTrackerHostProvider enabled={enabled}>
    <Tracker />
  </TimeTrackerHostProvider>
);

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
beforeEach(() => {
  stubLayoutApis();
  // The REST reads beside these (the tracker's customer options) never answer.
  vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
  harness.setup();
});
afterEach(() => {
  window.history.replaceState(null, '', '/');
  harness.teardown();
  vi.unstubAllGlobals();
});

interface ReaderCase {
  name: string;
  /** The operation it reads. */
  list: string;
  render: () => ReactElement;
  /** What it draws from the answer; without it (the answer lost) it draws something else. */
  draws: string;
}

const READERS: ReaderCase[] = [
  {
    name: 'The AI balance bar',
    list: 'billingBarsQuery',
    render: () => (
      <Reported say={(state: { ai: { tone: string } }) => `balance ${state.ai.tone}`}>
        {report => <BillingBarsHydrator onResolved={report} />}
      </Reported>
    ),
    draws: 'balance default',
  },
  {
    name: 'The billing notices',
    list: 'useBillingNoticesQuery',
    render: () => (
      <Reported say={(state: { trial: object | null }) => (state.trial ? 'trial ending' : 'no notice')}>
        {report => <BillingNoticesHydrator onResolved={report} />}
      </Reported>
    ),
    draws: 'trial ending',
  },
  {
    name: "The debt screens' deadline",
    list: 'useBillingNoticesQuery',
    render: () => <BillingDeadlineNotice status={SubscriptionStatus.PAST_DUE} gated={false} />,
    draws: '$249.50 is overdue.',
  },
  {
    name: 'The unread counts',
    list: 'unreadCountsRelayQuery',
    render: () => (
      <Reported say={(counts: object) => `unread ${JSON.stringify(counts)}`}>
        {report => <UnreadCountsHydrator onChange={report} />}
      </Reported>
    ),
    draws: 'unread {"TICKETS":4}',
  },
  {
    name: 'The notifications drawer',
    list: 'notificationsDrawerRelayQuery',
    render: () => (
      <NotificationsDataProvider>
        <Drawer />
      </NotificationsDataProvider>
    ),
    draws: 'Disk is full',
  },
  {
    name: 'The current timer',
    list: 'currentTimerRelayQuery',
    render: timeTracker,
    draws: 'timer paused, 1 recent',
  },
  {
    name: 'The recent time entries',
    list: 'myTimeEntriesRelayQuery',
    render: timeTracker,
    draws: 'timer paused, 1 recent',
  },
  {
    name: 'The unpaid invoices',
    list: 'unpaidInvoicesScreenQuery',
    render: () => <UnpaidInvoicesScreen status={SubscriptionStatus.PAST_DUE} />,
    draws: 'INV-0001',
  },
  {
    name: 'The paywall',
    list: 'subscriptionSettingsViewQuery',
    render: () => <SubscriptionSettingsView />,
    draws: 'Pay $10 and activate',
  },
  {
    name: 'The billing page',
    list: 'billingUsageContentQuery',
    render: () => <BillingUsageContent />,
    draws: 'Current Plan',
  },
  {
    name: 'The usage page',
    list: 'usageViewQuery',
    render: () => <UsageView />,
    draws: 'Device Usage',
  },
  {
    name: 'The Change Plan modal',
    list: 'upgradePlanModalQuery',
    render: () => <UpgradePlanModal isOpen onClose={noop} onUpdated={noop} />,
    draws: 'Pick a plan',
  },
  {
    name: 'The Activate Subscription modal',
    list: 'activateSubscriptionModalQuery',
    render: () => <ActivateSubscriptionModal isOpen status={SubscriptionStatus.TRIAL} onClose={noop} />,
    draws: 'Pay $10 and activate',
  },
  {
    name: "The models' token rates",
    list: 'modelTokenRatesQuery',
    render: () => <ModelTokenRatesPopover />,
    draws: 'Model One',
  },
  {
    name: 'The test clock',
    list: 'testClockPanelQuery',
    render: () => <TestClockPanel onClockChanged={noop} />,
    draws: 'Stripe Test Clock',
  },
];

describe.each(READERS)('$name', ({ list, render, draws }) => {
  it('draws its answer when mounted again after the store dropped it, reading it once more', async () => {
    await harness.loseThePage(render, list);
    const before = harness.reads(list).length;

    await harness.show(render());
    await harness.settleUntil(() => harness.reads(list).length > before || harness.state.errors.length > 0);
    await harness.settleUntil(() => drawn().includes(draws));

    expect(messages(harness.state.errors)).toEqual([]);
    expect(drawn()).toContain(draws);
    expect(harness.reads(list)).toHaveLength(before + 1);
  });
});

describe('a read that fails', () => {
  /** Draws `element` under the app's error page with `operation` failing, until the failure is caught. */
  async function fail(operation: string, element: ReactElement) {
    harness.state.failing.add(operation);
    await harness.show(<AppErrorPage>{element}</AppErrorPage>);
    await harness.settleUntil(() => harness.state.errors.length > 0);
    await harness.settle(50);
  }
  const confirmChange = () => [...document.querySelectorAll('button')].find(b => b.textContent === 'Confirm Change');

  it('of the current timer offers no tracker, until the shell reads it again', async () => {
    await fail('currentTimerRelayQuery', timeTracker());
    expect(drawn()).toBe('no tracker');

    harness.state.failing.clear();
    await harness.show(<AppErrorPage>{timeTracker(false)}</AppErrorPage>);
    await harness.show(<AppErrorPage>{timeTracker()}</AppErrorPage>);
    await harness.settleUntil(() => drawn() !== 'no tracker');
    expect(drawn()).toBe('timer paused, 1 recent');
  });

  it('of the current timer is read again on the next page, and only there', async () => {
    await fail('currentTimerRelayQuery', timeTracker());
    harness.state.failing.clear();
    const before = harness.reads('currentTimerRelayQuery').length;

    // The same page drawn again asks nothing.
    await harness.show(<AppErrorPage>{timeTracker()}</AppErrorPage>);
    await harness.settle(50);
    expect(harness.reads('currentTimerRelayQuery')).toHaveLength(before);
    expect(drawn()).toBe('no tracker');

    window.history.pushState(null, '', '/devices');
    await harness.show(<AppErrorPage>{timeTracker()}</AppErrorPage>);
    await harness.settleUntil(() => drawn() !== 'no tracker');
    expect(drawn()).toBe('timer paused, 1 recent');
    expect(harness.reads('currentTimerRelayQuery')).toHaveLength(before + 1);
  });

  it('of the recent entries is read again on the next page', async () => {
    await fail('myTimeEntriesRelayQuery', timeTracker());
    harness.state.failing.clear();

    window.history.pushState(null, '', '/devices');
    await harness.show(<AppErrorPage>{timeTracker()}</AppErrorPage>);
    await harness.settleUntil(() => drawn().includes('1 recent'));
    expect(drawn()).toBe('timer paused, 1 recent');
  });

  it('of the recent entries keeps the timer', async () => {
    await fail('myTimeEntriesRelayQuery', timeTracker());
    expect(drawn()).toBe('timer paused, 0 recent');
  });

  it('of the notifications draws nothing, and the app stays', async () => {
    await fail(
      'notificationsDrawerRelayQuery',
      <NotificationsDataProvider>
        <Drawer />
      </NotificationsDataProvider>,
    );
    expect(drawn()).toBe('no notifications');
  });

  it('of the deadline draws nothing', async () => {
    await fail('useBillingNoticesQuery', <BillingDeadlineNotice status={SubscriptionStatus.PAST_DUE} gated={false} />);
    expect(drawn()).toBe('');
  });

  it("of the plans stays in the Change Plan modal, and the pick made before can't be confirmed", async () => {
    const modal = (isOpen: boolean) => (
      <AppErrorPage>
        <UpgradePlanModal isOpen={isOpen} onClose={noop} onUpdated={noop} />
      </AppErrorPage>
    );
    await harness.show(modal(true));
    await harness.settleUntil(() => drawn().includes('Pick a plan'));
    await act(async () => [...document.querySelectorAll('button')].find(b => b.textContent === 'Pick a plan')?.click());
    expect(confirmChange()?.disabled).toBe(false);

    // Closed and opened again: the pick is kept by the modal, the plans are read again.
    await harness.show(modal(false));
    harness.state.failing.add('upgradePlanModalQuery');
    await harness.show(modal(true));
    await harness.settleUntil(() => drawn().includes("Couldn't load the plans."));

    expect(drawn()).toContain('Change Plan');
    expect(drawn()).toContain("Couldn't load the plans.");
    expect(confirmChange()?.disabled).toBe(true);
  });

  it.each([
    ['billingUsageContentQuery', 'Billing & Usage', "Couldn't load billing and usage.", () => <BillingUsageContent />],
    ['usageViewQuery', 'Usage', "Couldn't load usage.", () => <UsageView />],
  ])('of %s keeps the page title and Back, and Retry reads it again', async (operation, title, error, render) => {
    await fail(operation, render());
    expect(drawn()).toContain(title);
    expect(drawn()).toContain('Back');
    expect(drawn()).toContain(error);
    const before = harness.reads(operation).length;

    harness.state.failing.clear();
    await act(async () =>
      [...document.querySelectorAll('button')].find(b => /retry|try again/i.test(b.textContent ?? ''))?.click(),
    );
    await harness.settleUntil(() => !drawn().includes(error));
    expect(drawn()).not.toContain(error);
    expect(harness.reads(operation)).toHaveLength(before + 1);
  });
});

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

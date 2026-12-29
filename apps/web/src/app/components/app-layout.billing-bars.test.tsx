/**
 * The billing bars over the app, by who looks and on which build (RBAC, CU-17tkuw6jdt6), over the real gates. Every
 * bar exists for its action, so a role with Billing View and no Manage gets none of them, and their two reads are not
 * sent. The layout is a stub that shows its bar and its page; the bars and the rest of the chrome are stubs too.
 */
import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { AppLayout } from './app-layout';

const { person, build, bars, nothing } = vi.hoisted(() => ({
  person: { me: null } as TestPerson,
  build: { hidden: false, readOnly: false },
  /** What the workspace has to say, and which of the two reads were sent. */
  bars: { ai: 'default', notices: {} as Record<string, object>, read: new Set<string>() },
  nothing: () => null,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/devices',
  useRouter: () => ({ push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// Asked only with roles off, where billing is for owners and admins.
vi.mock('@/app/hooks/use-admin-gate', () => ({ useAdminGate: () => 'admin' }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isAuthOnlyMode: () => false,
  isOssTenantMode: () => false,
  isSaasTenantMode: () => true,
}));
vi.mock('@/lib/billing-visibility', async importOriginal => ({
  ...(await importOriginal<object>()),
  isBillingHidden: () => build.hidden,
  isBillingReadOnly: () => build.readOnly,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  AppLayout: ({ topBar, children }: { topBar: ReactNode; children: ReactNode }) => (
    <>
      <header>{topBar}</header>
      <main>{children}</main>
    </>
  ),
}));
vi.mock('./billing-bars', () => {
  const quiet = { ai: { tone: 'default' } };
  const Report = ({
    name,
    state,
    onResolved,
  }: {
    name: string;
    state: object;
    onResolved: (state: object) => void;
  }) => {
    useEffect(() => {
      bars.read.add(name);
      onResolved(state);
    }, [name, state, onResolved]);
    return null;
  };
  type Hydrator = { onResolved: (state: object) => void };
  // One object per answer: the shell keeps what it is given.
  const answer = { tone: '', state: quiet as object };
  return {
    NO_BARS: quiet,
    NO_NOTICE_BARS: {},
    BillingBarsHydrator: ({ onResolved }: Hydrator) => {
      if (answer.tone !== bars.ai) Object.assign(answer, { tone: bars.ai, state: { ai: { tone: bars.ai } } });
      return <Report name="balance" state={answer.state} onResolved={onResolved} />;
    },
    BillingNoticesHydrator: ({ onResolved }: Hydrator) => (
      <Report name="notices" state={bars.notices} onResolved={onResolved} />
    ),
    AiBalanceBar: () => 'AI balance',
    AutoTopUpDisabledBar: () => 'auto top-up off',
    TrialEndingBar: () => 'trial ending',
  };
});
vi.mock('./billing-notices/payment-failed-bar', () => ({ PaymentFailedBar: () => 'payment failed' }));
vi.mock('./billing-notices/use-dismiss-billing-notice', () => ({ useDismissBillingNotice: () => () => undefined }));

// The rest of the chrome reads its own data and is not what is asked here.
vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
vi.mock('./subscription-lock/subscription-guard', () => ({
  SubscriptionGuard: ({ children }: { children: ReactNode }) => children,
  useSubscriptionLock: () => ({ isLocked: false, status: null }),
  useSubscriptionOpen: () => true,
}));
vi.mock('@/app/(app)/setup/hooks/use-setup-pending', () => ({ useSetupPending: () => 'no' }));
vi.mock('./outdated-client-bar', () => ({
  OUTDATED_CLIENT_DEVICES_HREF: '/devices',
  OutdatedClientBar: nothing,
  useOutdatedClientCount: () => 0,
}));
vi.mock('./time-tracker-host-provider', () => ({
  TimeTrackerHostProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/tickets', () => ({
  TicketLiveProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./manhattan-shell/manhattan-centre', () => ({
  MANHATTAN_WORK_AREA_SQUEEZE_FLOOR: 0,
  MANHATTAN_WORK_AREA_STORAGE_KEY: 'work-area',
  ManhattanCentre: ({ children }: { children: (centre: Record<string, unknown>) => ReactNode }) =>
    children({ wrapDock: (dock: ReactNode) => dock, dockFloats: () => false, onShownModeChange: () => undefined }),
}));
vi.mock('@/app/(app)/mingo/providers/mingo-chat-provider', () => ({
  MingoChatProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./mingo-shell/mingo-composer-dock', () => ({ MingoComposerDock: nothing }));
vi.mock('./mingo-shell/mingo-composer-sheet', () => ({ MingoComposerSheet: nothing }));
vi.mock('./mingo-shell/mingo-sidebar-history', () => ({
  MingoHistorySearch: nothing,
  MingoSidebarHistorySlot: nothing,
}));
vi.mock('./mingo-shell/mingo-phone-chats-panel', () => ({ useMingoPhoneChatsPanel: () => undefined }));
vi.mock('./page-slot', () => ({ PageSlot: ({ children }: { children: ReactNode }) => children }));
vi.mock('./announcement-slot', () => ({ AnnouncementSlot: () => 'announcement' }));
vi.mock('./announcement-bar-seed', () => ({ AnnouncementBarSeed: nothing }));
vi.mock('./access/customer-access-watcher', () => ({ CustomerAccessWatcher: nothing }));
vi.mock('./biometric-enroll-prompt', () => ({ BiometricEnrollPrompt: nothing }));
vi.mock('./desktop-update-modal', () => ({ DesktopUpdateModal: nothing }));
vi.mock('./native-push-initializer', () => ({ NativePushInitializer: nothing }));
vi.mock('./notifications/unread-counts-hydrator', () => ({ UnreadCountsHydrator: nothing }));
vi.mock('./onboarding-progress-hydrator', () => ({ OnboardingProgressHydrator: nothing }));
vi.mock('./onboarding-v2-redirect', () => ({ OnboardingV2Redirect: nothing }));
vi.mock('./onboarding-coach-mark', () => ({ OnboardingCoachMark: nothing }));
vi.mock('./presence-heartbeat', () => ({ PresenceHeartbeat: nothing }));
vi.mock('./session-health-watcher', () => ({ SessionHealthWatcher: nothing }));
vi.mock('./shared/logout-confirm-modal', () => ({ LogoutConfirmModal: nothing }));
vi.mock('./super-user-banner', () => ({ SuperUserBanner: nothing, SuperUserBannerSeed: nothing }));
vi.mock('./walkthrough-video', () => ({ WalkthroughVideo: nothing }));

const VIEW_ONLY = everythingBut('BILLING_MANAGE');
const BARS: [string, () => void][] = [
  ['payment failed', () => Object.assign(bars, { notices: { paymentFailed: {} } })],
  ['auto top-up off', () => Object.assign(bars, { notices: { autoTopUpDisabled: {} } })],
  ['AI balance', () => Object.assign(bars, { ai: 'error' })],
  ['trial ending', () => Object.assign(bars, { notices: { trial: {} } })],
];

let container: HTMLDivElement;
let root: Root;

const roles = (enabled: boolean) =>
  act(() =>
    useFeatureFlagsStore.getState().setFlags([
      { name: 'roles', enabled },
      { name: 'billings', enabled: true },
    ]),
  );

/** The one bar over the page. */
function bar(): string | null | undefined {
  act(() => root.render(<AppLayout>page</AppLayout>));
  expect(container.querySelector('main')?.textContent).toBe('page');
  return container.querySelector('header')?.textContent;
}

beforeEach(() => {
  person.me = everythingBut();
  Object.assign(build, { hidden: false, readOnly: false });
  Object.assign(bars, { ai: 'default', notices: {}, read: new Set() });
  roles(true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
  window.localStorage.clear();
});

describe.each(BARS)('the bar "%s"', (name, raise) => {
  beforeEach(raise);

  it('shows with Billing Manage, and with roles off for an admin', () => {
    expect(bar()).toBe(name);
    roles(false);
    person.me = VIEW_ONLY;
    expect(bar()).toBe(name);
  });

  it.each([
    ['Billing View alone', VIEW_ONLY],
    ['no billing', everythingBut('BILLING_VIEW', 'BILLING_MANAGE')],
  ])('leaves its place to the announcement and reads nothing with %s', (_role, me) => {
    person.me = me;
    expect(bar()).toBe('announcement');
    expect(bars.read.size).toBe(0);
  });

  it('goes when Billing Manage is taken away', () => {
    expect(bar()).toBe(name);
    person.me = VIEW_ONLY;
    expect(bar()).toBe('announcement');
  });
});

it.each([
  ['desktop', { readOnly: true }],
  ['mobile', { hidden: true }],
])('the %s app has no billing bar and reads nothing, whatever the role', (_build, shell) => {
  Object.assign(build, shell);
  Object.assign(bars, { ai: 'error' });
  for (const me of [everythingBut(), VIEW_ONLY]) {
    person.me = me;
    expect(bar()).toBe('announcement');
  }
  expect(bars.read.size).toBe(0);
});

it('draws no bar and reads nothing while the role is not known', () => {
  Object.assign(bars, { ai: 'error' });
  person.me = null;
  expect(bar()).not.toBe('AI balance');
  expect(bars.read.size).toBe(0);
});

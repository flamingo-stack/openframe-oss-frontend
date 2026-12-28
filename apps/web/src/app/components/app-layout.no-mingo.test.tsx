/**
 * The shell of a person whose role has no Mingo (RBAC, CU-17tkuw6b73x), over the real gates: the chat, which asks the
 * chat backend the moment it runs, starts only on a definite yes, and without Mingo nothing of it is handed to the
 * layout. The layout, the centre and the sidebars' own parts are stubs that show what the shell gives them.
 */

import type { NavigationSidebarConfig } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { storeNoMingo } from '@/lib/no-mingo-seed';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { AppLayout } from './app-layout';

const { person, shell } = vi.hoisted(() => ({
  person: { me: null } as TestPerson,
  shell: { locked: false, compact: false },
}));

/** What the shell gives the layout, as text. */
interface LayoutProps {
  sidebarConfig: NavigationSidebarConfig;
  mobileMenuConfig: NavigationSidebarConfig;
  chatColumn: ReactNode;
  composerDock: ReactNode;
  topBar: ReactNode;
  children: ReactNode;
}

vi.mock('next/navigation', () => ({
  usePathname: () => '/devices',
  useRouter: () => ({ push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isAuthOnlyMode: () => false,
  isOssTenantMode: () => false,
  isSaasTenantMode: () => true,
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  AppLayout: ({ sidebarConfig, mobileMenuConfig, chatColumn, composerDock, topBar, children }: LayoutProps) => {
    const state = { minimized: Boolean(sidebarConfig.collapsed), inDrawer: false };
    const draw = (slot: NavigationSidebarConfig['sectionSlot']) => (typeof slot === 'function' ? slot(state) : slot);
    return (
      <>
        <aside data-collapsed={sidebarConfig.collapsed} data-overlay={sidebarConfig.overlay ?? 'none'}>
          {draw(sidebarConfig.topSlot)}
          {draw(sidebarConfig.sectionSlot)}
          {draw(sidebarConfig.footerSlot)}
        </aside>
        <nav>{draw(mobileMenuConfig.topSlot)}</nav>
        {topBar}
        {chatColumn}
        {composerDock}
        <main>{children}</main>
      </>
    );
  },
}));
vi.mock('./manhattan-shell/manhattan-chats-sidebar', () => ({
  ManhattanHomeRow: () => <i>home row</i>,
  ManhattanStartWorkRow: () => <i>new chat row</i>,
  ManhattanChatsSection: () => <i>chats list</i>,
  ManhattanChatsFooter: ({ onToggleCollapsed }: { onToggleCollapsed?: () => void }) => (
    <i>{onToggleCollapsed ? 'footer with chats button' : 'footer'}</i>
  ),
}));
vi.mock('./manhattan-shell/manhattan-centre', () => ({
  MANHATTAN_WORK_AREA_SQUEEZE_FLOOR: 0,
  MANHATTAN_WORK_AREA_STORAGE_KEY: 'work-area',
  ManhattanCentre: (props: {
    chatEnabled: boolean;
    noMingo: boolean;
    children: (centre: Record<string, unknown>) => ReactNode;
  }) => (
    <>
      <i>{`centre: ${props.chatEnabled ? 'chat' : props.noMingo ? 'no Mingo' : 'locked'}`}</i>
      {props.children({
        chatColumn: <i>chat column</i>,
        pageHeader: null,
        pageHidden: false,
        mode: 'split',
        wrapDock: (dock: ReactNode) => dock,
        dockFloats: () => false,
        onShownModeChange: () => undefined,
      })}
    </>
  ),
}));
vi.mock('./manhattan-shell/manhattan-compact-bar', () => ({
  ManhattanCompactBar: ({ noMingo }: { noMingo: boolean }) => (
    <i>{noMingo ? 'compact bar' : 'compact bar with chats'}</i>
  ),
}));
vi.mock('./manhattan-shell/use-manhattan-squeeze', () => ({
  COMPACT_BAND_HIDDEN: '',
  useManhattanSqueeze: () => ({ compact: shell.compact, measured: true }),
}));
vi.mock('@/app/(app)/mingo/providers/mingo-chat-provider', () => ({
  MingoChatProvider: ({ enabled, children }: { enabled: boolean; children: ReactNode }) => (
    <>
      <i>{enabled ? 'chat runs' : 'chat waits'}</i>
      {children}
    </>
  ),
}));
vi.mock('./mingo-shell/mingo-composer-dock', () => ({ MingoComposerDock: () => <i>dock</i> }));
vi.mock('./mingo-shell/mingo-composer-sheet', () => ({ MingoComposerSheet: () => null }));
vi.mock('./mingo-shell/mingo-phone-chats-panel', () => ({ useMingoPhoneChatsPanel: () => undefined }));
vi.mock('./mingo-shell/mingo-sidebar-history', () => ({
  MingoHistorySearch: () => <i>chat search</i>,
  MingoSidebarHistorySlot: () => null,
}));
vi.mock('./subscription-lock/subscription-guard', () => ({
  SubscriptionGuard: ({ children }: { children: ReactNode }) => children,
  useSubscriptionLock: () => ({ isLocked: shell.locked, status: null }),
  useSubscriptionOpen: () => !shell.locked,
}));

// The rest of the chrome reads its own data and is not what is asked here.
vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
vi.mock('./mingo-shell/mingo-account-popover', () => ({ MingoAccountPopover: () => null }));
vi.mock('./mingo-shell/mingo-sidebar-controls', () => ({ MingoSidebarControls: () => null }));
vi.mock('./mingo-shell/mingo-sidebar-rows', () => ({ MingoSidebarRows: () => null }));
vi.mock('@/app/(app)/setup/hooks/use-setup-pending', () => ({ useSetupPending: () => 'no' }));
vi.mock('@/app/hooks/use-billing-access-gate', () => ({ useBillingAccessGate: () => 'denied' }));
vi.mock('./outdated-client-bar', () => ({
  OUTDATED_CLIENT_DEVICES_HREF: '/devices',
  OutdatedClientBar: () => null,
  useOutdatedClientCount: () => 0,
}));
vi.mock('./time-tracker-host-provider', () => ({
  TimeTrackerHostProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/tickets', () => ({
  TicketLiveProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./page-slot', () => ({ PageSlot: ({ children }: { children: ReactNode }) => children }));
vi.mock('./subscription-lock/subscription-lock-content', () => ({ SubscriptionLockContent: () => <i>lock screen</i> }));
vi.mock('./billing-bars', () => ({ NO_BARS: {}, NO_NOTICE_BARS: {} }));
vi.mock('./billing-notices/use-dismiss-billing-notice', () => ({ useDismissBillingNotice: () => () => undefined }));
vi.mock('./billing-notices/payment-failed-bar', () => ({ PaymentFailedBar: () => null }));
vi.mock('./announcement-bar-seed', () => ({ AnnouncementBarSeed: () => null }));
vi.mock('./announcement-slot', () => ({ AnnouncementSlot: () => null }));
vi.mock('./access/customer-access-watcher', () => ({ CustomerAccessWatcher: () => null }));
vi.mock('./biometric-enroll-prompt', () => ({ BiometricEnrollPrompt: () => null }));
vi.mock('./desktop-update-modal', () => ({ DesktopUpdateModal: () => null }));
vi.mock('./native-push-initializer', () => ({ NativePushInitializer: () => null }));
vi.mock('./notifications/unread-counts-hydrator', () => ({ UnreadCountsHydrator: () => null }));
vi.mock('./onboarding-progress-hydrator', () => ({ OnboardingProgressHydrator: () => null }));
vi.mock('./onboarding-v2-redirect', () => ({ OnboardingV2Redirect: () => null }));
vi.mock('./onboarding-coach-mark', () => ({ OnboardingCoachMark: () => null }));
vi.mock('./presence-heartbeat', () => ({ PresenceHeartbeat: () => null }));
vi.mock('./session-health-watcher', () => ({ SessionHealthWatcher: () => null }));
vi.mock('./shared/logout-confirm-modal', () => ({ LogoutConfirmModal: () => null }));
vi.mock('./sidebar-update-button', () => ({ SidebarUpdateButton: () => null }));
vi.mock('./super-user-banner', () => ({ SuperUserBanner: () => null, SuperUserBannerSeed: () => null }));
vi.mock('./walkthrough-video', () => ({ WalkthroughVideo: () => null }));

const NO_MINGO_ROLE = everythingBut('MINGO_VIEW', 'MINGO_MANAGE');

const WITH_MINGO = [
  'chat runs',
  'centre: chat',
  'new chat row',
  'chats list',
  'footer with chats button',
  'chat column',
  'dock',
  'chat search',
];
const WITHOUT_MINGO = ['chat waits', 'centre: no Mingo', 'home row', 'footer', 'home row'];

let root: Root;
let container: HTMLDivElement;

const roles = (enabled: boolean) => useFeatureFlagsStore.getState().setFlags([{ name: 'roles', enabled }]);

/** What the shell draws and starts, in the order of the tree. */
function drawn(): string[] {
  act(() => root.render(<AppLayout>page</AppLayout>));
  expect(container.querySelector('main')?.textContent).toBe(shell.locked ? 'lock screen' : 'page');
  return [...container.querySelectorAll('i')]
    .map(part => part.textContent ?? '')
    .filter(part => part !== 'lock screen');
}
const sidebar = () => ({ ...container.querySelector<HTMLElement>('aside')?.dataset });

beforeEach(() => {
  person.me = everythingBut();
  useAuthStore.setState({ user: { id: 'u-1', email: 'u-1@example.com' } } as never);
  roles(true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  shell.locked = false;
  shell.compact = false;
  useFeatureFlagsStore.getState().reset();
  useAuthStore.setState({ user: null } as never);
  window.localStorage.clear();
});

describe('AppLayout for a role with no Mingo', () => {
  it('starts no chat and draws none of it, but keeps the way to Start Work', () => {
    person.me = NO_MINGO_ROLE;
    expect(drawn()).toEqual(WITHOUT_MINGO);
    expect(sidebar()).toEqual({ collapsed: 'true', overlay: 'none' });
  });

  it('has the whole chat with View on Mingo, and with roles off whatever the role', () => {
    expect(drawn()).toEqual(WITH_MINGO);
    expect(sidebar()).toEqual({ collapsed: 'false', overlay: 'none' });
    roles(false);
    person.me = NO_MINGO_ROLE;
    expect(drawn()).toEqual(WITH_MINGO);
  });

  it("draws the chat's loading form until it is known whether roles count, and starts the chat only then", () => {
    useFeatureFlagsStore.getState().reset();
    person.me = NO_MINGO_ROLE;
    expect(drawn()).toEqual(['chat waits', ...WITH_MINGO.slice(1)]);
    roles(false);
    expect(drawn()).toEqual(WITH_MINGO);
  });

  it('draws nothing of the chat before the answer for a person who had no Mingo last time', () => {
    useFeatureFlagsStore.getState().reset();
    person.me = NO_MINGO_ROLE;
    storeNoMingo('u-1', true);
    expect(drawn()).toEqual(WITHOUT_MINGO);
  });

  it('keeps the left rail beside the page in the compact band, where the chats are a drawer', () => {
    shell.compact = true;
    expect(drawn()).toContain('compact bar with chats');
    expect(sidebar().overlay).toBe('drawer');
    person.me = NO_MINGO_ROLE;
    expect(drawn()).toContain('compact bar');
    expect(sidebar()).toEqual({ collapsed: 'true', overlay: 'none' });
  });

  it('is locked, not without Mingo, behind the paywall', () => {
    shell.locked = true;
    person.me = NO_MINGO_ROLE;
    expect(drawn()).toEqual(['chat waits', 'centre: locked', 'home row', 'footer', 'home row']);
  });
});

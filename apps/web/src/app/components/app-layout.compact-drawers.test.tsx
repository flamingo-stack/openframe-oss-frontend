/**
 * The shell from 800 to 911px (CU-17tkuw6jczw), with the real top bar and the real sidebars: what its buttons and ⌘K do
 * to the drawers. The layout is a stub that draws the bar and both sidebars; the rest of the chrome is left out.
 */

import type { NavigationSidebar } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { NavigationSidebarConfig } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { AppLayout } from './app-layout';
import { useHistorySearchStore } from './mingo-shell/history-search-store';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const { closeNotifications, shortcut } = vi.hoisted(() => ({
  closeNotifications: vi.fn(),
  shortcut: { press: () => {} },
}));

interface LayoutProps {
  sidebarConfig: NavigationSidebarConfig;
  endSidebarConfig: NavigationSidebarConfig;
  topBar: ReactNode;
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
vi.mock('@flamingo-stack/openframe-frontend-core/components/navigation', async importOriginal => {
  const original = await importOriginal<{ NavigationSidebar: typeof NavigationSidebar }>();
  return {
    ...original,
    AppLayout: ({ sidebarConfig, endSidebarConfig, topBar }: LayoutProps) => (
      <>
        {topBar}
        <div data-drawer="chats">
          <original.NavigationSidebar config={sidebarConfig} />
        </div>
        <div data-drawer="navigation">
          <original.NavigationSidebar config={endSidebarConfig} />
        </div>
      </>
    ),
  };
});
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<object>()),
  useOptionalNotifications: () => ({ close: closeNotifications }),
}));
vi.mock('./manhattan-shell/use-manhattan-squeeze', () => ({
  COMPACT_BAND_HIDDEN: '',
  COMPACT_BAND_FLEX: '',
  useManhattanSqueeze: () => ({ compact: true, measured: true }),
}));
vi.mock('./manhattan-shell/manhattan-centre', () => ({
  MANHATTAN_WORK_AREA_SQUEEZE_FLOOR: 0,
  MANHATTAN_WORK_AREA_STORAGE_KEY: 'work-area',
  ManhattanCentre: ({ children }: { children: (centre: Record<string, unknown>) => ReactNode }) =>
    children({ wrapDock: (dock: ReactNode) => dock, dockFloats: () => false }),
}));
vi.mock('./manhattan-shell/manhattan-chats-sidebar', () => ({
  ManhattanHomeRow: () => null,
  ManhattanStartWorkRow: () => null,
  ManhattanChatsSection: () => null,
  ManhattanChatsFooter: () => null,
}));
vi.mock('./mingo-shell/use-history-search-shortcut', () => ({
  forwardsKeyboard: () => false,
  useHistorySearchShortcut: (_: boolean, onTrigger: () => void) => {
    shortcut.press = onTrigger;
  },
}));
vi.mock('@/app/(app)/mingo/providers/mingo-chat-provider', () => ({
  MingoChatProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./subscription-lock/subscription-guard', () => ({
  SubscriptionGuard: ({ children }: { children: ReactNode }) => children,
  useSubscriptionLock: () => ({ isLocked: false, status: null }),
  useSubscriptionOpen: () => true,
}));

// The rest of the chrome reads its own data and is not what is asked here.
vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
vi.mock('./mingo-shell/mingo-composer-dock', () => ({ MingoComposerDock: () => null }));
vi.mock('./mingo-shell/mingo-composer-sheet', () => ({ MingoComposerSheet: () => null }));
vi.mock('./mingo-shell/mingo-phone-chats-panel', () => ({ useMingoPhoneChatsPanel: () => undefined }));
vi.mock('./mingo-shell/mingo-sidebar-history', () => ({
  MingoHistorySearch: () => null,
  MingoSidebarHistorySlot: () => null,
}));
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
vi.mock('./subscription-lock/subscription-lock-content', () => ({ SubscriptionLockContent: () => null }));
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

let root: Root;
let container: HTMLDivElement;

const click = (name: string) =>
  act(() => container.querySelector<HTMLElement>(`button[aria-label="${name}"]`)?.click());
/** The drawers on screen, and the name of the menu button. */
const shown = () => [
  ...['chats', 'navigation'].filter(
    drawer => !container.querySelector(`[data-drawer="${drawer}"] aside`)?.classList.contains('md:hidden'),
  ),
  container.querySelector('button[aria-label$=" navigation"]')?.getAttribute('aria-label'),
];

beforeEach(() => {
  // A window from md up, short of lg: where the compact bar is.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: Number(/min-width:\s*(\d+)/.exec(query)?.[1] ?? Number.POSITIVE_INFINITY) <= 900,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  closeNotifications.mockReset();
  person.me = everythingBut();
  useAuthStore.setState({ user: { id: 'u-1', email: 'u-1@example.com' } } as never);
  useFeatureFlagsStore.getState().setFlags([]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<AppLayout>page</AppLayout>));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useHistorySearchStore.getState().setOpen(false);
  useFeatureFlagsStore.getState().reset();
  useAuthStore.setState({ user: null } as never);
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('AppLayout with the sidebars as drawers', () => {
  it('opens the navigation from its button and closes it on the second click', () => {
    expect(shown()).toEqual(['Open navigation']);
    click('Open navigation');
    expect(shown()).toEqual(['navigation', 'Close navigation']);
    click('Close navigation');
    expect(shown()).toEqual(['Open navigation']);
  });

  it('puts the chats in place of the navigation, and closes them on the second click', () => {
    click('Open navigation');
    click('Mingo AI');
    expect(shown()).toEqual(['chats', 'Open navigation']);
    click('Mingo AI');
    expect(shown()).toEqual(['Open navigation']);
  });

  it('closes the notifications for a drawer that opens', () => {
    closeNotifications.mockClear();
    click('Open navigation');
    expect(closeNotifications).toHaveBeenCalledTimes(1);
  });

  it.each(['Open navigation', 'Mingo AI'])('opens the chat search alone on ⌘K, over no drawer (after "%s")', button => {
    click(button);
    act(() => shortcut.press());
    expect(shown()).toEqual(['Open navigation']);
    expect(useHistorySearchStore.getState().open).toBe(true);
  });
});

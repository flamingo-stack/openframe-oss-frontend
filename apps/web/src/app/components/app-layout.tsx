'use client';

import { useOptionalNotifications } from '@flamingo-stack/openframe-frontend-core';
import { LoadingStatus } from '@flamingo-stack/openframe-frontend-core/components';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { AppLayout as CoreAppLayout } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { TicketLiveProvider } from '@flamingo-stack/openframe-frontend-core/components/tickets';
import { TabNavigationVariantProvider } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { NavigationSidebarConfig } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MingoChatProvider } from '@/app/(app)/mingo/providers/mingo-chat-provider';
import { countCompleted, USER_ONBOARDING_STEPS } from '@/app/(app)/onboarding/onboarding-steps';
import { useSetupDone } from '@/app/(app)/setup/hooks/use-setup-done';
import { useSetupPending } from '@/app/(app)/setup/hooks/use-setup-pending';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { useSessionNeverResolved } from '@/app/(auth)/auth/hooks/use-session-never-resolved';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { useLogoutConfirmStore } from '@/app/(auth)/auth/stores/logout-confirm-store';
import { DesktopUpdateModal } from '@/app/components/desktop-update-modal';
import { ContentErrorBoundary, drawNothing } from '@/app/components/shared/content-error-boundary';
import { HydratorBoundary } from '@/app/components/shared/hydrator-boundary';
import { LogoutConfirmModal } from '@/app/components/shared/logout-confirm-modal';
import { SidebarUpdateButton } from '@/app/components/sidebar-update-button';
import { useBillingAccessGate } from '@/app/hooks/use-billing-access-gate';
import { useChromeLoading } from '@/app/hooks/use-chrome-loading';
import { FAIL_OPEN_AFTER_MS, useFailOpen } from '@/app/hooks/use-fail-open';
import { useFeatureFlag, useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useMingoShell } from '@/app/hooks/use-mingo-access';
import { useNavigationFlags } from '@/app/hooks/use-navigation-flags';
import { BillingNoticeType } from '@/generated/schema-enums';
import { isBillingHidden, isBillingReadOnly } from '@/lib/billing-visibility';
import { getFullImageUrl } from '@/lib/image-url';
import { useNativeBackDismissible } from '@/lib/native-back';
import { isAppShell } from '@/lib/platform';
import { MANAGE_AI_BALANCE_ACTION, routes } from '@/lib/routes';
import { useSessionHealthStore } from '@/lib/session-health';
import { signedInName } from '@/lib/signed-in-person';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { isAuthOnlyMode, isOssTenantMode, isSaasTenantMode } from '../../lib/app-mode';
import {
  getGroupedNavigationItems,
  getNavigationItems,
  getSectionedNavigationItems,
  NAVIGATION_LOADING_ROWS,
  sectionedNavigationLoadingRows,
} from '../../lib/navigation-config';
import {
  GROUPED_SIDEBAR_EXPANDED_WIDTH,
  MANHATTAN_CHATS_DRAWER_WIDTH,
  MANHATTAN_CHATS_EXPANDED_WIDTH,
  MANHATTAN_END_SIDEBAR_CLASS,
  MANHATTAN_START_SIDEBAR_CLASS,
  SIDEBAR_RESIZE,
} from '../../lib/navigation-sidebar-state';
import { CustomerAccessWatcher } from './access/customer-access-watcher';
import { AnnouncementBarSeed } from './announcement-bar-seed';
import { AnnouncementSlot } from './announcement-slot';
import {
  APP_MAIN_CLASS_NAME,
  headerLoadingCells,
  holdsDashboard,
  isBareChromeRoute,
  mingoHeaderLoadingCells,
  sessionRootFor,
} from './app-shell-chrome';
import {
  AiBalanceBar,
  AutoTopUpDisabledBar,
  BillingBarsHydrator,
  type BillingBarsState,
  BillingNoticesHydrator,
  NO_BARS,
  NO_NOTICE_BARS,
  type NoticeBarsState,
  TrialEndingBar,
} from './billing-bars';
import { PaymentFailedBar } from './billing-notices/payment-failed-bar';
import { useDismissBillingNotice } from './billing-notices/use-dismiss-billing-notice';
import { BiometricEnrollPrompt } from './biometric-enroll-prompt';
import {
  MANHATTAN_WORK_AREA_SQUEEZE_FLOOR,
  MANHATTAN_WORK_AREA_STORAGE_KEY,
  ManhattanCentre,
} from './manhattan-shell/manhattan-centre';
import { useManhattanCentreStore } from './manhattan-shell/manhattan-centre-store';
import {
  ManhattanChatsFooter,
  ManhattanChatsSection,
  ManhattanHomeRow,
  ManhattanStartWorkRow,
} from './manhattan-shell/manhattan-chats-sidebar';
import { ManhattanCompactBar } from './manhattan-shell/manhattan-compact-bar';
import {
  MANHATTAN_NAVIGATION_EXPANDED_WIDTH,
  MANHATTAN_NAVIGATION_FOLDS_KEY,
  useManhattanNavCollapsed,
} from './manhattan-shell/use-manhattan-shell';
import { COMPACT_BAND_HIDDEN, useManhattanSqueeze } from './manhattan-shell/use-manhattan-squeeze';
import { useHistorySearchStore } from './mingo-shell/history-search-store';
import { MingoAccountPopover } from './mingo-shell/mingo-account-popover';
import { MingoComposerDock } from './mingo-shell/mingo-composer-dock';
import { MingoComposerSheet } from './mingo-shell/mingo-composer-sheet';
import { composerRouteOf, dockViewOf } from './mingo-shell/mingo-dock-route';
import { useMingoPhoneChatsPanel } from './mingo-shell/mingo-phone-chats-panel';
import { isListUp, isSheetUp, useMingoSheetStore } from './mingo-shell/mingo-sheet-store';
import { MingoSidebarControls } from './mingo-shell/mingo-sidebar-controls';
import { MingoHistorySearch, MingoSidebarHistorySlot } from './mingo-shell/mingo-sidebar-history';
import { MingoSidebarRows } from './mingo-shell/mingo-sidebar-rows';
import { useMobileMenuStore } from './mingo-shell/mobile-menu-store';
import { forwardsKeyboard, useHistorySearchShortcut } from './mingo-shell/use-history-search-shortcut';
import { useSidebarCollapsed } from './mingo-shell/use-sidebar-collapsed';
import { NativePushInitializer } from './native-push-initializer';
import { type UnreadCountsByCategory, UnreadCountsHydrator } from './notifications/unread-counts-hydrator';
import { OnboardingCoachMark } from './onboarding-coach-mark';
import { OnboardingProgressHydrator } from './onboarding-progress-hydrator';
import { OnboardingV2Redirect } from './onboarding-v2-redirect';
import { OssPageCrumbs } from './oss-page-crumbs';
import { OUTDATED_CLIENT_DEVICES_HREF, OutdatedClientBar, useOutdatedClientCount } from './outdated-client-bar';
import { PageSlot } from './page-slot';
import { PresenceHeartbeat } from './presence-heartbeat';
import { SessionHealthWatcher } from './session-health-watcher';
import { SessionUnavailableScreen } from './session-unavailable-screen';
import { SubscriptionGuard, useSubscriptionLock } from './subscription-lock/subscription-guard';
import { SubscriptionLockContent } from './subscription-lock/subscription-lock-content';
import { isRouteOpenWhileLocked } from './subscription-lock/subscription-status';
import { SuperUserBanner, SuperUserBannerSeed } from './super-user-banner';
import { TimeTrackerHostProvider } from './time-tracker-host-provider';
import { UnauthorizedOverlay } from './unauthorized-overlay';
import { WalkthroughVideo } from './walkthrough-video';

/**
 * The `/setup` wizard's shell: the page alone, full screen. Carries the same
 * `app-shell-root` hook as the core layout's root so the native safe-area
 * insets land once, on the root, exactly as they do around the chrome.
 */
function BareAppShell({ children }: { children: React.ReactNode }) {
  return <div className="app-shell-root flex min-h-screen flex-col bg-ods-bg">{children}</div>;
}

function AppShell({ children, mainClassName }: { children: React.ReactNode; mainClassName?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // Which shell this is: a SaaS tenant's is Mingo-first (Mingo home, chats as pages,
  // the composer docked under every page); an OSS tenant has no Mingo and keeps the
  // dashboard shell. App mode is known before the first paint, so the chrome never
  // waits for it.
  const mingoShell = isSaasTenantMode();
  // A SaaS tenant's shell is Manhattan v2: the chats on the left, the chat and the page
  // side by side in the middle, the navigation on the right.
  const manhattan = mingoShell;

  // The shell now mounts BEFORE the session resolves (see `AppLayoutInner`), so it
  // owns two things it used to get for free from being rendered only afterwards:
  // the user chrome fills in instead of being present from the start, and every
  // fetching child below is gated on this — a hydrator firing before `/me` has
  // answered would 401 into the refresh/force-logout path.
  const { isReady: sessionResolved, isAuthenticated } = useAuthSession();
  const sessionReady = sessionResolved && isAuthenticated;

  const displayName = useAuthStore(state => signedInName(state.user));
  const userEmail = useAuthStore(state => state.user?.email);
  const userRole = useAuthStore(state => state.user?.role);
  const userImageUrl = useAuthStore(state => state.user?.image?.imageUrl);
  const userImageHash = useAuthStore(state => state.user?.image?.hash);

  // The chat identity, for the dock's `ChatIdentityProvider`. Not in the native
  // shells: identity rides the `/content` proxy, which `embedAuthedFetch` refuses
  // from the capacitor:// origin — a SYNCHRONOUS throw inside the resolver effect
  // that unmounts the whole shell. The lib's designed fallback is anon identity.
  const chatIdentityEnabled = !isAppShell();

  const handleNavigate = useCallback(
    (path: string) => {
      router.push(path);
    },
    [router],
  );

  const openLogoutConfirm = useLogoutConfirmStore(state => state.open);
  const logoutOpen = useLogoutConfirmStore(state => state.isOpen);
  const closeLogout = useLogoutConfirmStore(state => state.close);

  const handleLogout = useCallback(() => {
    openLogoutConfirm();
  }, [openLogoutConfirm]);

  // Android hardware/gesture back dismisses an open overlay before navigating
  // the SPA history (native-back.ts). iOS uses the WKWebView edge-swipe.
  useNativeBackDismissible(logoutOpen, closeLogout);

  // Notifications context (provided by NotificationsDataProvider in the root
  // layout). Read via ref so the pathname effect below doesn't depend on the
  // context value's render-to-render identity.
  const notificationsCtx = useOptionalNotifications();
  const closeNotificationsRef = useRef(notificationsCtx?.close);
  // Latest-value refs, written after the commit rather than during render:
  // a render-phase ref write is what `react-hooks/refs` forbids, and every
  // reader below runs in an effect, a timer or an event handler.
  useEffect(() => {
    closeNotificationsRef.current = notificationsCtx?.close;
  });

  // Close the notifications drawer on route navigation. It is non-modal (header
  // and sidebar stay interactive while open), so clicking a nav link should land
  // the user on the new page rather than leaving a panel covering it. The lib
  // leaves this pathname-driven close to the embedder (it has no router), so
  // we own it here. Runs on `pathname` change; the initial no-op (already
  // closed) is harmless - React bails on a same-value `setState`.
  //
  // The Mingo-first shell counts a query change as a navigation too: its chat pages
  // differ only by `?id=`, and moving to another chat from the sidebar history must
  // not leave the drawer over it. (That shell's phone drawer closes on the same
  // trigger inside the layout, which watches `sidebarConfig.currentPath`.)
  //
  // `locationKey` is the intentional trigger but isn't read in the body — the
  // close action is read imperatively, so it isn't a dependency of it.
  const locationKey = mingoShell ? `${pathname}?${search}` : pathname;
  useEffect(() => {
    closeNotificationsRef.current?.();
  }, [locationKey]);

  // The lock screen renders INSIDE this shell — the chrome stays up on every lock
  // screen, `disabled`, since nothing it leads to is reachable while the lock
  // holds. It briefly did the opposite (`b13fc05` replaced the shell outright);
  // the layout is required, so the swap is back in `<main>` where it started.
  //
  // Two different questions, and they answer differently on the pages a lock
  // leaves open (`isRouteOpenWhileLocked`: checkout results, and Billing & Usage
  // on PAST_DUE):
  //   - `showLockContent` — does the lock screen belong in `<main>`? Not on
  //     those pages.
  //   - `isLocked` — is the subscription gate holding this workspace's data? That
  //     is route-blind, so every chrome hydrator below gates on THIS. On those
  //     pages their requests are parked exactly as they are anywhere else.
  //
  // There is deliberately NO "still resolving" placeholder for the page area.
  // `children` render immediately — before the session and before the
  // subscription answer — and show their OWN loading state, because every app
  // data request waits on the session latch (`lib/session-ready.ts`) rather than
  // on this tree. That is what removed the route→skeleton registry: the mapping
  // from a page to its skeleton lives in the page, once.
  //
  // The trade-off is on the lock: a locked workspace sees its page's skeleton for
  // the length of the subscription round-trip before the lock screen swaps in.
  // The lock is UX, not enforcement (the API refuses the data either way), and
  // the query is `store-and-network`, so the window exists only on a cold store.
  const { isLocked, status: subscriptionStatus } = useSubscriptionLock();
  const showLockContent = isLocked && !isRouteOpenWhileLocked(pathname, subscriptionStatus);
  // Onboarding v2 changes three things this shell owns: whether the chrome renders
  // at all (the `/setup` wizard is bare), whether the old onboarding chrome exists
  // (the classic sidebar's Onboarding entry and coach marks: not with v2), and
  // whether the Mingo-first shell loads the onboarding progress (only for v2: the
  // wizard redirect and the Getting Started tour read it). Gated: a wrong first
  // answer would draw the old onboarding chrome, then tear it down.
  const onboardingV2 = useFeatureFlagGate('onboarding-v2');
  // The wizard renders without the chrome - unless the workspace is locked, in
  // which case the lock screen takes `<main>` inside the usual (disabled) chrome.
  // Bare while the flag is read too: the route exists only for v2, and the chrome's
  // skeleton around it was a whole app that never came.
  const onWizard = onboardingV2 !== 'off' && !showLockContent && isBareChromeRoute(pathname);
  // The landing pages (the dashboard, Mingo's home) wait for the same answer the
  // redirect acts on, so a session bound for `/setup` never sees a frame of it.
  // Bounded like the chrome's own wait: a progress request that never settles
  // releases the page, and the redirect still fires if the answer lands later.
  const setupPending = useSetupPending();
  const dashboardHeld = useFailOpen(
    holdsDashboard(pathname, onboardingV2, setupPending, showLockContent),
    FAIL_OPEN_AFTER_MS,
  );
  // A held landing page draws its skeleton only for a user this device knows is past the setup. Anyone else may be
  // on the way to the wizard, so the screen stays empty until the answer: no Start Work before it (CU-17tkuw6gbbk).
  // The server's HTML holds the skeleton for everyone; there the `<head>` mark hides it (`setupUnknownSeedScript`).
  const awaitingSetup = useSetupDone() === false && dashboardHeld;
  const bareChrome = onWizard || awaitingSetup;
  // Every flag this shell's CHROME depends on, read reactively in one place:
  // the sidebar memo below and the header props both consume these, and a
  // `featureFlags.*` snapshot taken before the flags query answers would leave
  // them stuck on the env defaults with nothing to recompute them.
  // Plain booleans, so each reads `false` until the flags answer. `AppLayoutInner`
  // gates on the SESSION, not on flags, so this shell does render during that window
  // — what `chromeLoading` below covers is how it LOOKS, not whether it mounts.
  // Anything whose wrong value would redirect or change which surface renders needs
  // `useFeatureFlagGate` instead (see the drawer's URL sync).
  const navigationFlags = useNavigationFlags();
  const billingsEnabled = useFeatureFlag('billings');
  /**
   * What the app-wide billing banners have to say, reported by the hydrator
   * mounted below. `default`/`null` cover both "nothing set" and "nowhere near
   * it", which are the same thing to look at: nothing.
   */
  const [billingBars, setBillingBars] = useState<BillingBarsState>(NO_BARS);
  /**
   * The bars the backend's billing notices raise (a declined payment, trial
   * ending, auto top-up switched off). The last two are dismissible, for the
   * workspace: dismissing removes the notice from the store, the hydrator
   * reports it gone. The declined payment goes only when its invoice is paid.
   */
  const [noticeBars, setNoticeBars] = useState<NoticeBarsState>(NO_NOTICE_BARS);
  const dismissBillingNotice = useDismissBillingNotice();
  /**
   * Every bar exists for its action — top up the balance, activate the
   * subscription — so they need a build that can do it: the mobile builds hide
   * every payment surface (App Store Guideline 3.1.1) and the desktop build
   * shows billing read-only — see `billing-visibility.ts`. Neither page these
   * bars would send you to has a top-up or a checkout on them. And only for
   * someone who may see billing (`useBillingAccessGate`): to anyone else the
   * backend strips the money and refuses the notices, and the bars are not theirs.
   */
  const billingAccess = useBillingAccessGate();
  const showBillingBars =
    billingsEnabled &&
    billingAccess === 'allowed' &&
    !isBillingHidden() &&
    !isBillingReadOnly() &&
    sessionReady &&
    !isLocked;
  /**
   * Devices on an OpenFrame client too old to update itself (the server's verdict). Their bar fills the `topBar`
   * slot only after the hub announcement: it is reported here whether the announcement shows.
   */
  const outdatedClientCount = useOutdatedClientCount(sessionReady && !isLocked);

  // Mingo — the composer dock, the chat history, the Mingo rows — is meaningful only
  // inside the full, unlocked app shell (it hits authed endpoints), so the
  // subscription lock suppresses it.
  //
  // And only for a person whose role has Mingo (RBAC, CU-17tkuw6b73x): without View on it the
  // backend refuses every chat and approval request, so none of it is drawn, and nothing is asked
  // before the answer is in. `noMingo` is not the lock: the page is there, with its breadcrumbs.
  const { access: mingoAccess, hidden: noMingo } = useMingoShell(mingoShell);
  const chatEnabled = !isLocked && !noMingo;

  // The chat reads its content (empty state, identity, commands) the moment it
  // mounts. Before the session is in place those reads are refused, and each
  // refusal starts a token refresh that is refused too (a dev-ticket landing
  // mounts the shell before the ticket is exchanged).
  const chatMounted = mingoShell && chatEnabled && sessionReady && mingoAccess === 'shown';

  const [unreadCounts, setUnreadCounts] = useState<UnreadCountsByCategory>({});

  // Onboarding chrome: the sidebar "Onboarding" tab/badge. Progress comes from the
  // backend via the onboarding store, hydrated by `OnboardingProgressHydrator` below.
  // `onboardingLoaded` gates the chrome so nothing flickers before we know the real state.
  const tenantProgress = useOnboardingStore(state => state.tenant);
  const userProgress = useOnboardingStore(state => state.user);
  const onboardingLoaded = useOnboardingStore(state => state.isLoaded);

  // The nav's entries are flag-shaped, so until the answers arrive the chrome renders
  // its own loading state (core `loading` props below) instead of a partly-built or
  // guessed nav. That is also what covers the core header's first render: its
  // mobile/desktop split runs through `useMdUp() ?? false`, which reads "mobile"
  // until an effect has run.
  //
  // Onboarding progress counts as one of those answers: it decides whether the
  // "Onboarding" entry exists AT ALL, and that entry is PREPENDED (see
  // `getNavigationItems`), so learning about it late doesn't append a row — it inserts
  // one at the top and pushes every other item down. Both requests start together the
  // moment the session resolves (flags in `FeatureFlagsLoader`, progress in the
  // hydrator below), so waiting for both costs the difference between two parallel
  // round-trips, not a second one.
  //
  // `sessionReady` guards it because the hydrator only mounts once the session has
  // answered: without that, a signed-out render would wait on a request that is never
  // going to be made. Both stores resolve terminally for a signed-in user — the flags
  // loader marks them loaded on query error, and `fetchOnboardingProgress` does the
  // same on an error or a null payload.
  //
  // `isLocked` is excluded outright, and it is not an error case: a locked workspace
  // has its app requests HELD at the network layer (`subscription-gate.ts`), so the
  // onboarding progress request neither answers nor fails — it simply never settles,
  // and waiting on it left the sidebar and header skeletons up forever behind the lock
  // screen. There is no onboarding chrome to draw on a locked workspace anyway, which
  // is why the hydrator below is not mounted there either.
  //
  // Terminality is necessary but not sufficient, and this used to rely on it alone.
  // It only covers the way IN — "every load eventually answers" — and says nothing
  // about a store being emptied AFTER it answered, which is a reset away and is
  // precisely what pinned this to `true` for whole sessions (see
  // `onboarding-progress-hydrator.tsx`). `useFailOpen` bounds the wait regardless
  // of which of the two signals is stuck, or why.
  //
  // The Mingo-first shell has none of the old onboarding chrome (no Get Started entry,
  // no Initial Setup card), so it never waits for the progress. It loads it only for
  // onboarding v2: the `/setup` redirect and the Getting Started tour read it.
  const withOnboarding = !mingoShell;
  // Asked for beside the flags, not after them: a held landing page waits for both.
  const loadsOnboardingProgress = withOnboarding || onboardingV2 !== 'off';
  const chromeLoading = useChromeLoading(withOnboarding && sessionReady && !isLocked && !onboardingLoaded);

  const userDone = countCompleted(USER_ONBOARDING_STEPS, userProgress?.completedSteps ?? []);
  const userRemaining = USER_ONBOARDING_STEPS.length - userDone;
  // User "Get Started" is live until the user explicitly finishes or skips it.
  const userInProgress = !!userProgress && !userProgress.completed && !userProgress.skipped;
  // Tenant phase ends when an admin clicks the explicit "Complete Setup".
  const initialSetupComplete = tenantProgress?.completed ?? false;
  const showOnboardingChrome = onboardingLoaded;

  // The personal "Get Started" tour (sidebar tab + badge) only appears once the
  // tenant Initial Setup is complete — until then the user is kept on Initial Setup.
  // Onboarding v2 has no such entry: its tour lives in Mingo.
  const userOnboardingActive = showOnboardingChrome && initialSetupComplete && userInProgress && onboardingV2 === 'off';

  const grouped = mingoShell;
  const navigationItems = useMemo(() => {
    const onboarding = userOnboardingActive ? { inProgress: true, remaining: userRemaining } : undefined;
    // Both from the one module table in `navigation-config.tsx`. The grouped entries
    // carry their own `match` rules: the core sidebar resolves the active one from
    // `currentPath`, so they do not depend on the location.
    return grouped
      ? getGroupedNavigationItems(navigationFlags, unreadCounts)
      : getNavigationItems(pathname, navigationFlags, unreadCounts, onboarding);
  }, [grouped, pathname, navigationFlags, unreadCounts, userOnboardingActive, userRemaining]);

  // The breakpoint in JS, for the decisions CSS cannot make in the Mingo-first shell:
  // which of two places MOUNTS the time tracker and the ticket alerts (the phone top bar
  // below md, the sidebar header from md) — both exist in the DOM at every width, and
  // the time tracker's popover follows a shared open state, so a second instance would
  // open a second panel — and whether ⌘K opens the phone drawer. `undefined` until the
  // query answers: neither mounts, they appear a frame late.
  const isMdUp = useMdUp();

  // Mingo-first only: the desktop collapse is the shell's (the classic sidebar keeps
  // its own persisted preference — the same one, under the same key).
  const [sidebarCollapsed, setSidebarCollapsed] = useSidebarCollapsed();
  // Manhattan v2: the right navigation's own collapse.
  const [navCollapsed, setNavCollapsed] = useManhattanNavCollapsed();
  // Manhattan v2: the centre keeps 800px on a desktop — the sidebars that would take it
  // go to their rails and open over the centre instead (plan D19).
  const squeeze = useManhattanSqueeze(manhattan);
  // Until the window is read (the server's markup, the first paint) the compact band is the
  // stylesheet's: both sidebars hide there, then become the closed drawers below.
  const sidebarClassName = squeeze.measured ? 'h-full' : `h-full ${COMPACT_BAND_HIDDEN}`;
  // Without Mingo the left sidebar holds no chats: it is its 56px rail at every width from md, beside the page in the
  // compact band too, where the chats' drawer would open on nothing.
  const chatsAsDrawer = squeeze.compact && !noMingo;
  const modelToastRailVisible = manhattan && !bareChrome && isMdUp === true && !squeeze.compact;
  useEffect(() => {
    if (!modelToastRailVisible) return undefined;
    const sidebar = document.querySelector(`.${MANHATTAN_END_SIDEBAR_CLASS}`);
    if (!sidebar) return undefined;
    const rootStyle = document.documentElement.style;
    const widthProperty = '--of-mingo-model-toast-rail-width';
    const measure = () => rootStyle.setProperty(widthProperty, `${sidebar.getBoundingClientRect().width}px`);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(sidebar);
    return () => {
      observer?.disconnect();
      rootStyle.removeProperty(widthProperty);
    };
  }, [modelToastRailVisible]);
  // Below two rails + 800px the v2 top bar opens the sidebars as drawers: its buttons' reveals,
  // and the chats drawer closes once a chat opens from it (`ManhattanCentre`).
  const [chatsReveal, setChatsReveal] = useState(0);
  const [navReveal, setNavReveal] = useState(0);
  const chatsDismiss = useManhattanCentreStore(s => s.chatsDismiss);
  // ⌘K's reveal command (`NavigationSidebarConfig.revealSignal`): every bump shows the
  // expanded sidebar at the current width — the tablet overlay too, which a change of
  // `collapsed` cannot open while the desktop preference is already "expanded".
  const [revealSignal, setRevealSignal] = useState(0);
  // Mingo-first only: the phone drawer is the shell's too (`AppLayout` `mobileMenuOpen`),
  // so ⌘K can open it and its slots can close it.
  const mobileMenuOpen = useMobileMenuStore(state => state.open);
  const setMobileMenuOpen = useMobileMenuStore(state => state.setOpen);
  const setHistorySearchOpen = useHistorySearchStore(state => state.setOpen);
  // ⌘K / Ctrl+K anywhere: the sidebar (or the phone drawer) opens on the chat-history
  // search. Not on a page that forwards the keyboard to a remote machine, not behind the
  // paywall, where the history is not shown, and not while a Mingo launcher in the page
  // shows ⌘K (the Help Center ask card): the key is the launcher's there.
  useHistorySearchShortcut(mingoShell && chatEnabled && !bareChrome && !forwardsKeyboard(pathname), () => {
    // Desktop: expands a collapsed sidebar (through `onCollapsedChange`); tablet: opens
    // the overlay without touching the desktop preference.
    setRevealSignal(signal => signal + 1);
    // Below md the sidebar is the phone drawer; from md up the drawer is never drawn,
    // and an open state left there would show it on the way down.
    if (isMdUp === false) setMobileMenuOpen(true);
    setHistorySearchOpen(true);
  });
  const currentPath = search ? `${pathname}?${search}` : pathname;

  const sidebarConfig: NavigationSidebarConfig = useMemo(
    () =>
      grouped
        ? {
            variant: 'grouped',
            items: navigationItems,
            currentPath,
            loading: chromeLoading,
            loadingRows: NAVIGATION_LOADING_ROWS.grouped,
            // 264 (the brief), not Figma's 224: at 224 "Needs approval" + its count and
            // "Cloud tenants" + BETA truncate, and the chat titles get 40px more. The
            // pre-paint seed (`sidebarWidthFoucScript`) reads the app mode too, so the
            // first frame is already this wide.
            expandedWidth: GROUPED_SIDEBAR_EXPANDED_WIDTH,
            // The user may drag the expanded width between `SIDEBAR_RESIZE`'s bounds; the
            // choice is kept under its key, which the pre-paint seed reads too, and is
            // the classic shell's as well.
            resizable: SIDEBAR_RESIZE,
            onNavigate: handleNavigate,
            // The Mingo rows (New chat, Needs approval) above the module tree, after
            // the desktop shell's update button as in the classic sidebar.
            topSlot: ({ minimized }) => (
              <>
                <SidebarUpdateButton minimized={minimized} />
                <MingoSidebarRows minimized={minimized} disabled={!chatEnabled} />
              </>
            ),
            // The chat history (stream B2), in the sidebar body's one scroll; in the
            // 56px rail a "Chats" row that opens the chat search. Drawn in the phone
            // drawer too — a second instance.
            // Behind the paywall Mingo is hidden altogether.
            sectionSlot: chatEnabled ? ({ minimized }) => <MingoSidebarHistorySlot minimized={minimized} /> : undefined,
            // The account row, and beside it the time tracker and the bell — the classic
            // header's right end — as compact buttons (stacked over the avatar in the rail;
            // unread support replies are in the account menu); the header is the logo alone. Below md the phone
            // top bar carries them. The phone drawer draws none: it stays mounted from md
            // up, and a second tracker over the shared open state closed the first.
            footerSlot: ({ minimized, inDrawer }) => (
              <div className="flex flex-col-reverse items-center gap-[var(--spacing-system-xxs)] @[140px]/of-nav-sidebar:flex-row">
                <div className="w-full min-w-0 @[140px]/of-nav-sidebar:flex-1">
                  <MingoAccountPopover collapsed={minimized} locked={showLockContent} />
                </div>
                {!inDrawer && <MingoSidebarControls ownsHeaderCells={isMdUp === true} disabled={showLockContent} />}
              </div>
            ),
            collapsed: sidebarCollapsed,
            onCollapsedChange: setSidebarCollapsed,
            revealSignal,
            className: 'h-full',
          }
        : {
            items: navigationItems,
            loading: chromeLoading,
            // The counts this app's nav settles on, so the placeholder is the same
            // height as the loaded rail (see `NAVIGATION_LOADING_ROWS`).
            loadingRows: NAVIGATION_LOADING_ROWS.flat,
            // Resizable like the Mingo-first sidebar: the same bounds, the same stored choice.
            resizable: SIDEBAR_RESIZE,
            onNavigate: handleNavigate,
            // Desktop shell only: renders nothing until the shell reports an update
            // waiting. The slot is a render prop because the same node also draws in
            // the mobile burger menu, where there is no rail to collapse into. `inset`: this
            // sidebar's body pads only top and bottom, so the button brings its own side inset.
            topSlot: ({ minimized }) => <SidebarUpdateButton minimized={minimized} inset />,
            // `h-full` (not `h-screen`) so the sidebar fills the layout row below the
            // optional top bar rather than overflowing the viewport by its height.
            className: 'h-full',
          },
    [
      grouped,
      navigationItems,
      currentPath,
      chromeLoading,
      handleNavigate,
      chatEnabled,
      sidebarCollapsed,
      setSidebarCollapsed,
      revealSignal,
      isMdUp,
      showLockContent,
    ],
  );

  // Manhattan v2: the left sidebar holds the chats (Start Work, the history, the user row);
  // the navigation moves to the right (`endSidebarConfig`). The phone burger keeps the
  // Mingo-first config above (navigation and chats) until the narrow layout lands.
  const manhattanSidebarConfig = useMemo<NavigationSidebarConfig | undefined>(
    () =>
      manhattan
        ? {
            variant: 'grouped',
            items: [],
            surface: 'panel',
            toggle: 'none',
            footerInset: false,
            sectionDivider: false,
            // The chats take the sidebar's spare height: an empty list centres in it (Figma 1409:305752).
            sectionFill: true,
            currentPath,
            expandedWidth: MANHATTAN_CHATS_EXPANDED_WIDTH,
            drawerWidth: MANHATTAN_CHATS_DRAWER_WIDTH,
            resizable: SIDEBAR_RESIZE,
            onNavigate: handleNavigate,
            topSlot: ({ minimized }) => (
              <>
                <SidebarUpdateButton minimized={minimized} />
                {noMingo ? (
                  <ManhattanHomeRow
                    minimized={minimized}
                    active={composerRouteOf(pathname) === 'home'}
                    disabled={showLockContent}
                  />
                ) : (
                  <ManhattanStartWorkRow
                    minimized={minimized}
                    active={composerRouteOf(pathname) === 'home'}
                    disabled={!chatEnabled}
                  />
                )}
              </>
            ),
            // The sidebar's own toggle: the preference on a desktop, the overlay on a tablet.
            sectionSlot: chatEnabled
              ? ({ minimized, toggle }) => (
                  <ManhattanChatsSection
                    minimized={minimized}
                    onExpand={toggle ?? (() => setSidebarCollapsed(false))}
                  />
                )
              : undefined,
            footerSlot: ({ minimized, inDrawer, toggle }) => (
              <ManhattanChatsFooter
                minimized={minimized}
                locked={showLockContent}
                ownsHeaderCells={isMdUp === true}
                inDrawer={inDrawer}
                onToggleCollapsed={noMingo ? undefined : (toggle ?? (() => setSidebarCollapsed(!sidebarCollapsed)))}
              />
            ),
            // The user's choice is kept for when the chats come back.
            collapsed: noMingo || sidebarCollapsed,
            onCollapsedChange: setSidebarCollapsed,
            overlay: chatsAsDrawer ? 'drawer' : undefined,
            // As a drawer it opens under the compact top bar, which carries the logo: no second one over the chats.
            header: !squeeze.compact,
            // No tablet rail between md and lg: v2's sidebars close only with their button.
            desktopFromMd: true,
            revealSignal: revealSignal + chatsReveal,
            dismissSignal: chatsDismiss,
            className: `${noMingo ? 'h-full' : sidebarClassName} ${MANHATTAN_START_SIDEBAR_CLASS}`,
          }
        : undefined,
    [
      manhattan,
      currentPath,
      handleNavigate,
      pathname,
      chatEnabled,
      noMingo,
      chatsAsDrawer,
      setSidebarCollapsed,
      showLockContent,
      isMdUp,
      sidebarCollapsed,
      revealSignal,
      squeeze.compact,
      sidebarClassName,
      chatsReveal,
      chatsDismiss,
    ],
  );
  const sectionedItems = useMemo(
    () => (manhattan ? getSectionedNavigationItems(navigationFlags, unreadCounts) : []),
    [manhattan, navigationFlags, unreadCounts],
  );
  const endSidebarConfig = useMemo<NavigationSidebarConfig | undefined>(
    () =>
      manhattan
        ? {
            variant: 'sectioned',
            surface: 'panel',
            header: false,
            toggle: 'icon',
            expandedWidth: MANHATTAN_NAVIGATION_EXPANDED_WIDTH,
            items: sectionedItems,
            currentPath,
            loading: chromeLoading,
            loadingRows: sectionedNavigationLoadingRows(),
            onNavigate: handleNavigate,
            groupsStorageKey: MANHATTAN_NAVIGATION_FOLDS_KEY,
            collapsed: navCollapsed,
            onCollapsedChange: setNavCollapsed,
            overlay: squeeze.compact ? 'drawer' : undefined,
            desktopFromMd: true,
            revealSignal: navReveal,
            className: modelToastRailVisible ? `${sidebarClassName} ${MANHATTAN_END_SIDEBAR_CLASS}` : sidebarClassName,
          }
        : undefined,
    [
      manhattan,
      sectionedItems,
      currentPath,
      chromeLoading,
      handleNavigate,
      navCollapsed,
      setNavCollapsed,
      squeeze.compact,
      modelToastRailVisible,
      sidebarClassName,
      navReveal,
    ],
  );

  // Manhattan v2's phone burger: the desktop navigation (its sections), from the right, with
  // the account row of the Mingo-first drawer at its foot (Log out stays one tap away).
  const manhattanMobileMenuConfig = useMemo<NavigationSidebarConfig | undefined>(
    () =>
      manhattan && endSidebarConfig
        ? {
            ...endSidebarConfig,
            side: 'right',
            overlay: undefined,
            revealSignal: undefined,
            className: sidebarClassName,
            footerSlot: sidebarConfig.footerSlot,
            // The rail is not drawn on a phone, and there is no chat list to go home from: the way there is here.
            topSlot: noMingo
              ? () => (
                  <ManhattanHomeRow
                    minimized={false}
                    active={composerRouteOf(pathname) === 'home'}
                    disabled={showLockContent}
                  />
                )
              : undefined,
          }
        : undefined,
    [manhattan, endSidebarConfig, sidebarClassName, sidebarConfig.footerSlot, noMingo, pathname, showLockContent],
  );

  // Single `topBar` slot, one bar at a time: the billing bars first, since they
  // ask for an action; otherwise the hub announcement — informational and
  // dismissible, so it only ever fills an empty slot (never stacks, never bumps
  // a bar out); and only while it shows nothing (none published, dismissed, not
  // for this path or shell), the outdated-client bar. That one cannot be
  // dismissed, so above the announcement it would hide every announcement for
  // a tenant with one abandoned old device.
  let topBar: React.ReactNode;
  if (showLockContent) {
    // No band of any kind over the lock screen — whatever it would say, this
    // workspace cannot act on it: the AI and trial bars send you to Billing &
    // Usage. Answered first, so no later branch has to remember the lock.
    topBar = undefined;
  } else if (showBillingBars && noticeBars.paymentFailed) {
    // First of all: a declined invoice stops OpenFrame (a plan) or the agents
    // (a token purchase) unless it is paid, and only Stripe's email says so
    // otherwise. If the same declined charge also switched automatic top-up
    // off, this bar is the one that names the invoice and the way to pay it.
    topBar = (
      <PaymentFailedBar
        notice={noticeBars.paymentFailed}
        onOpenBilling={() => router.push(routes.settings.billingUsage())}
      />
    );
  } else if (showBillingBars && noticeBars.autoTopUpDisabled) {
    // Ahead of the balance bar: a top-up is tried when the balance runs low, so
    // when it fails the balance is low too, and below that bar this one would
    // never show. It names the cause and leads to the same dialog; dismissed,
    // the balance bar takes the slot.
    const { reason, eventKey } = noticeBars.autoTopUpDisabled;
    topBar = (
      <AutoTopUpDisabledBar
        reason={reason}
        onManage={() => router.push(routes.settings.billingUsage({ action: MANAGE_AI_BALANCE_ACTION }))}
        onDismiss={() => dismissBillingNotice(BillingNoticeType.AUTO_TOP_UP_DISABLED, eventKey)}
      />
    );
  } else if (showBillingBars && billingBars.ai.tone !== 'default') {
    // Agents about to stop answering cannot wait, and this state is invisible
    // from every page but Billing & Usage. The CTA lands with the top-up dialog
    // already open.
    topBar = (
      <AiBalanceBar
        tone={billingBars.ai.tone}
        onManage={() => router.push(routes.settings.billingUsage({ action: MANAGE_AI_BALANCE_ACTION }))}
      />
    );
  } else if (showBillingBars && noticeBars.trial) {
    // A trial ending is a deadline, not a failure. A trial has no auto top-up,
    // so the two never compete.
    const { trialEndDate, eventKey } = noticeBars.trial;
    topBar = (
      <TrialEndingBar
        trialEndDate={trialEndDate}
        onActivate={() => router.push(routes.settings.billingUsage())}
        onDismiss={() => dismissBillingNotice(BillingNoticeType.TRIAL_ENDING, eventKey)}
      />
    );
  } else if (withOnboarding ? showOnboardingChrome : sessionReady && !isLocked) {
    // Loaded progress doubles as "a live, unlocked session": the hydrator behind
    // it only runs with one, and the announcement fetches on mount. The
    // Mingo-first shell loads no progress and asks the session directly.
    topBar = (
      <AnnouncementSlot
        whileHidden={
          outdatedClientCount > 0 ? (
            <OutdatedClientBar onManage={() => router.push(OUTDATED_CLIENT_DEVICES_HREF)} />
          ) : undefined
        }
      />
    );
  } else if (!sessionResolved || (sessionReady && !isLocked && withOnboarding && chromeLoading)) {
    // The slot is not open YET (`/me`, or the dashboard shell's onboarding progress, has not answered): the
    // announcement's room, for a stored one that would draw a bar here (`announcement-cache.ts` marks `<html>`
    // before paint; hidden otherwise), so the page does not move down when the bar arrives (CU-17tkuw69v1p). Only
    // while the slot can still open: never on a locked workspace (the lock screen answers first above), and the
    // progress wait is bounded by `chromeLoading`'s fail-open, so the room never outlives the wait.
    topBar = <AnnouncementBarSeed />;
  }

  const avatarUrl = useMemo(() => getFullImageUrl(userImageUrl, userImageHash), [userImageUrl, userImageHash]);

  // The phone top bar's Mingo button, on every page: a phone has no composer under its
  // pages, so this is where Mingo is asked for. With Mingo closed it opens the chat list
  // over the page (the classic drawer's first screen: Start New Chat, My / All Chats, the
  // chats); with Mingo open (that list, a chat over the page, Mingo's home or a chat page)
  // it is the ×: back to the last page outside Mingo, the dashboard when there is none.
  // The chats themselves draw no close of their own on a phone.
  const mingoButton = mingoShell && chatEnabled && !dashboardHeld;
  const onMingoPage = ['home', 'chat'].includes(composerRouteOf(pathname));
  const sheetUp = useMingoSheetStore(state => isSheetUp(state, pathname));
  const listOpen = useMingoSheetStore(state => isListUp(state, pathname));
  const outsidePage = useMingoSheetStore(state => state.outsidePage);
  const showList = useMingoSheetStore(state => state.showList);
  const hideList = useMingoSheetStore(state => state.hideList);
  const hideSheet = useMingoSheetStore(state => state.hide);

  const headerProps = useMemo(
    () => ({
      // Placeholder cells until the flags answer — and, as a side effect, until the
      // core header's own `useMdUp()` has resolved, so its mobile-first render never
      // reaches the screen.
      loading: chromeLoading,
      // This is the ONLY header placeholder — the shell skeleton that used to
      // render one ahead of it is gone, so there is no second copy to stay in step
      // with. See `headerLoadingCells`.
      loadingActionCells: headerLoadingCells(),
      showNotifications: true,
      showTimeTracker: true,
      // No user cell in the header. Profile and Log Out stay reachable from the
      // Settings hub (its pinned "Log Out" button, an OSS tenant's) and, on mobile, from
      // the burger menu; the Mingo-first shell's account menu has both — which is why the
      // user props below are gone rather than kept unused: the core header only reads
      // them under `showUser`.
      showUser: false,
      // Support-ticket alerts cell — Help Center unread indication.
      // Attention-only: renders nothing unless <TicketLiveProvider> is
      // enabled (below), the viewer is authed, AND there are unread replies.
      showTicketAlerts: true,
      // The cell opens the newest unread ticket through the chat runtime's navigation
      // (`OpenframeChatRuntimeProvider`): a soft navigation, so the drawer opens on its row.
      ticketAlertsHref: routes.helpCenter.tickets,
      // The Mingo-first shell draws this header below md only (`desktopHeader`): the
      // phone top bar — burger, logo, time tracker, bell, ticket alerts and Mingo. Mingo
      // opens the chat list, and its × leaves Mingo (above); the burger's drawer has the
      // history too. (`showMingoAI` / `onMingoAI` / `isMingoAIActive` /
      // `mingoAICloseWhenActive` are core `AppHeader` prop names — external API, not ours.)
      ...(mingoShell && {
        loadingActionCells: mingoHeaderLoadingCells(mingoButton),
        showTimeTracker: isMdUp === false,
        showTicketAlerts: isMdUp === false,
        showMingoAI: mingoButton,
        // Manhattan v2: the button stays Mingo's and toggles the chat list, the panel from the left
        // (`useMingoPhoneChatsPanel`), on any page (a chat or Mingo's home included); opening it
        // closes the burger's navigation, so one panel is out at a time.
        onMingoAI: () => {
          if (manhattan) {
            if (listOpen) hideList();
            else {
              setMobileMenuOpen(false);
              showList();
            }
          } else if (listOpen) hideList();
          else if (sheetUp) hideSheet();
          else if (onMingoPage) router.push(outsidePage ?? routes.dashboard);
          else showList();
        },
        // Never "active" in v2: the phone's icon-only button would turn into a × (`HeaderMingoButton`).
        isMingoAIActive: !manhattan && (listOpen || sheetUp || onMingoPage),
        mingoAICloseWhenActive: !manhattan,
      }),
      // Manhattan v2 on a phone: the chats at the left (Mingo), the navigation at the right
      // (the burger, the desktop's sections), on the sidebars' dark panel ground.
      ...(manhattan && { mobileMenuSide: 'end' as const, surface: 'panel' as const }),
    }),
    [
      chromeLoading,
      mingoShell,
      manhattan,
      isMdUp,
      mingoButton,
      onMingoPage,
      sheetUp,
      listOpen,
      outsidePage,
      showList,
      hideList,
      hideSheet,
      router,
      setMobileMenuOpen,
    ],
  );

  const mobileBurgerMenuProps = useMemo(
    () =>
      // The grouped drawer carries the account row in its footer slot instead
      // (`MingoAccountPopover`, with Log out in its menu).
      grouped
        ? {}
        : {
            user: {
              userName: displayName,
              userEmail,
              userAvatarUrl: avatarUrl || null,
              userRole,
            },
            onLogout: handleLogout,
          },
    [grouped, displayName, userEmail, avatarUrl, userRole, handleLogout],
  );

  // An OSS tenant has no slot; behind the paywall it is kept, empty. Held with the
  // landing page: the composer is part of what a session bound for the wizard must
  // not see first. Mingo's home is the exception: its greeting is up while held, centred
  // over the dock, so the dock holds its place in its loading form (`held`) rather than
  // arriving under the greeting and moving it.
  let composerDock: React.ReactNode;
  // The dock itself: Manhattan v2 renders it once and moves it between the dock under the
  // page and the chat column's foot (`ManhattanCentre`).
  const dockShown = mingoShell && chatEnabled && (!dashboardHeld || composerRouteOf(pathname) === 'home');
  const dockChat = <MingoComposerDock held={dashboardHeld} />;
  // Wrapped so the floating walkthrough card can rise above it (`COMPOSER_DOCK_ATTRIBUTE`
  // in walkthrough-video.tsx).
  if (mingoShell) {
    composerDock = dockShown ? <div data-composer-dock="">{dockChat}</div> : null;
  }
  // The open chat over a page, raised from the dock: only with it. Manhattan v2 raises no
  // chat in it (the chat column holds the chat); it stays for a phone's chat list (the top
  // bar's Mingo button).
  const composerSheet = mingoShell && chatEnabled && !dashboardHeld ? <MingoComposerSheet /> : undefined;
  // Manhattan v2's phone chat list, a panel from the left: with the Mingo button (`mingoButton`).
  const phoneChatsPanel = useMingoPhoneChatsPanel(manhattan && mingoButton);
  // Opening the burger's navigation puts the chat list away, so one panel is out at a time.
  const onMobileMenuOpenChange = (open: boolean) => {
    if (open && manhattan) hideList();
    setMobileMenuOpen(open);
  };

  // The page segment's boundary - what the chrome, bare or not, puts in its content
  // slot (`PageSlot`: the landing skeleton while held and until the page can draw
  // itself). Its placement rules are on the core layout below.
  const pageContent = (
    <PageSlot pathname={pathname} manhattan={manhattan} held={dashboardHeld && !showLockContent}>
      {showLockContent ? <SubscriptionLockContent /> : children}
    </PageSlot>
  );

  return (
    <>
      {/* `!isLocked`: the badge count is decorative, and on a locked workspace its
          request is held by the subscription gate — the Suspense below would sit on
          its fallback for the whole visit rather than resolving. */}
      {sessionReady && !isLocked && (
        // Two boundaries, two different failures, both of them real here.
        //
        // ContentErrorBoundary: a trial-expired GraphQL error makes the query return null
        // data, which Relay surfaces as a thrown error. Unbounded it reaches Next's root and
        // shows the full-page "couldn't load" screen instead of degrading silently (the
        // subscription lock UI handles the messaging). Its key also makes every mount of the
        // hydrator read under its own (`useRetryKey`), as the ones further down do.
        //
        // Suspense: `UnreadCountsHydrator` runs `useLazyLoadQuery` (store-and-network) and
        // nothing else in the app fetches `unreadCountsByCategory`, so on a cold store it
        // genuinely suspends. This is the LAST app-owned boundary above it — the shell's
        // and the root layout's are gone as vestigial RSC-era wrappers — so without it the
        // wait for a decorative badge count is served by Next's root and holds the whole
        // app. `null` because there is nothing to draw: the count simply appears.
        <ContentErrorBoundary label="UnreadCounts" fallback={drawNothing}>
          <HydratorBoundary>
            <UnreadCountsHydrator onChange={setUnreadCounts} />
          </HydratorBoundary>
        </ContentErrorBoundary>
      )}
      {/* BOTH providers below are mounted UNCONDITIONALLY and told what to do
          through `enabled`. That is a rule, not a style: their answer
          (`sessionReady`) arrives mid-boot, and a wrapper that
          swaps between `<Provider>{children}</Provider>` and `<>{children}</>`
          changes the element TYPE at this position when they land — React then
          tears down and remounts EVERYTHING below, which here is the whole
          `CoreAppLayout` plus the page in it. It shipped that way: every cold
          load remounted the shell twice (queries refired, page state lost), and
          the visible tell was a chat drawer opened by a `?mingoDialog=` deep
          link replaying its open animation, because the drawer opens before the
          flags answer. Anything else that has to wrap this layout gets an
          `enabled` prop too — never a conditional mount.

          `enabled` itself: `sessionReady` (no request before `/me`
          answers), plus `!isLocked` — a locked workspace has its
          app data refused, so these requests would be parked by the
          subscription gate rather than answered (same reason as the onboarding
          hydrator below). With `enabled={false}` each provides NO context, so
          every surface reading it hides itself exactly as it did when the
          provider was absent. */}
      <TimeTrackerHostProvider enabled={sessionReady && !isLocked}>
        {/* Ticket live stream + unread indication (Help Center). Wraps
            CoreAppLayout so BOTH the header's TicketAlertsButton and the
            /help-center/tickets page (children) read one provider. */}
        <TicketLiveProvider enabled={sessionReady && !isLocked}>
          {/* The Mingo chat state, once for the session, around every surface that
              can show it (the dock, the sidebar history, the page). It runs only
              while one of them is mounted. */}
          <MingoChatProvider enabled={chatMounted} identityEnabled={chatIdentityEnabled}>
            {/* Manhattan v2's centre (chat column, page header, the dock's two places).
                Mounted always, told through `enabled`: see the providers' rule above. */}
            <ManhattanCentre
              enabled={manhattan && !bareChrome}
              compact={squeeze.compact}
              chatEnabled={chatEnabled}
              noMingo={noMingo && !isLocked}
              startWorkLive={!dashboardHeld}
              // An OSS tenant: the page's Back becomes a crumb row above it (`OssPageCrumbs`, CU-17tkuw6e71m).
              crumbRow={!manhattan && !bareChrome}
            >
              {centre =>
                bareChrome ? (
                  <BareAppShell>{awaitingSetup ? <LoadingStatus label="Loading" /> : pageContent}</BareAppShell>
                ) : (
                  <CoreAppLayout
                    // Hook for the native-shell safe-area CSS in globals.css: the layout
                    // root owns the top inset (see `.app-shell-root`). Inert on the web.
                    className="app-shell-root"
                    mainClassName={mainClassName ?? APP_MAIN_CLASS_NAME}
                    sidebarConfig={manhattanSidebarConfig ?? sidebarConfig}
                    // Manhattan v2: the navigation on the right, the phone burger on the full
                    // Mingo-first config, the sidebars' width animated.
                    // While the chat covers the page (chat full screen), no navigation entry is lit:
                    // the active entry is the page on screen (plan AC10).
                    endSidebarConfig={
                      centre?.pageHidden && endSidebarConfig
                        ? { ...endSidebarConfig, currentPath: '' }
                        : endSidebarConfig
                    }
                    mobileMenuConfig={manhattanMobileMenuConfig}
                    animateSidebars={manhattan}
                    mobileBurgerMenuProps={mobileBurgerMenuProps}
                    headerProps={headerProps}
                    // The Mingo-first shell owns the phone drawer (see `useMobileMenuStore`); the
                    // layout still reports every open and close, and closes it on a change of
                    // `sidebarConfig.currentPath`. The OSS shell leaves it to the layout.
                    mobileMenuOpen={grouped ? mobileMenuOpen : undefined}
                    onMobileMenuOpenChange={grouped ? onMobileMenuOpenChange : undefined}
                    // Manhattan v2 on a phone: the chat list from the left (the burger's navigation is on the right).
                    mobileStartPanel={phoneChatsPanel}
                    // Greys the header and nav rail out for the lock: they stay legible —
                    // the user can still see where they are and reach the account menu —
                    // but nothing they lead to is reachable until the workspace is paid for.
                    disabled={showLockContent}
                    // The super user strip is not one of the bars above: it is a
                    // statement about the session, not a notice, so it stacks over
                    // whichever bar won the slot (or none), lock screen included.
                    // Only once the session has answered, so a flag persisted from a
                    // previous session cannot flash it ahead of `/me`.
                    topBar={
                      <>
                        {/* Until then, its room for a session that was a super user's (`super-user-seed.ts`). */}
                        {sessionResolved ? <SuperUserBanner /> : <SuperUserBannerSeed />}
                        {topBar}
                        {/* Before the window is read, in the markup too: the stylesheet shows it in the compact band. */}
                        {centre && (squeeze.compact || !squeeze.measured) && (
                          <ManhattanCompactBar
                            onOpenChats={() => setChatsReveal(n => n + 1)}
                            onOpenNavigation={() => setNavReveal(n => n + 1)}
                            chatsDisabled={showLockContent}
                            noMingo={noMingo}
                            bandOnly={!squeeze.measured}
                          />
                        )}
                      </>
                    }
                    // The Mingo-first shell: no desktop header (the phone top bar stays; the
                    // bell and the time tracker move into the sidebar footer); the composer is
                    // docked under every page — `null` behind the paywall, which keeps the slot
                    // (and the page's layout) while drawing nothing.
                    desktopHeader={!mingoShell}
                    composerDock={
                      centre && mingoShell ? (
                        dockShown ? (
                          <div data-composer-dock="">{centre.wrapDock(dockChat)}</div>
                        ) : null
                      ) : (
                        composerDock
                      )
                    }
                    composerSheet={composerSheet}
                    // Over the page's end on plain pages and home: the page runs on under it.
                    composerDockFloats={
                      centre
                        ? centre.dockFloats(dockViewOf(composerRouteOf(pathname)).floats)
                        : mingoShell && dockViewOf(composerRouteOf(pathname)).floats
                    }
                    // Manhattan v2: the chat column beside the page, the page column's header.
                    // Without Mingo not even hidden: Start Work in it would stay mounted and read its blocks.
                    chatColumn={mingoShell ? (!noMingo && centre?.chatColumn) || null : undefined}
                    workAreaMode={centre?.mode}
                    onWorkAreaShownModeChange={centre?.onShownModeChange}
                    workAreaStorageKey={centre ? MANHATTAN_WORK_AREA_STORAGE_KEY : undefined}
                    // Past the other column's min width the divider squeezes it (down to 30% of it), its
                    // content scrolled sideways, so the column being widened keeps growing.
                    workAreaSqueezeFloor={centre ? MANHATTAN_WORK_AREA_SQUEEZE_FLOOR : undefined}
                    pageHeader={mingoShell ? (centre?.pageHeader ?? null) : undefined}
                    // No `pageSurface` on a chat page: the chat has the centre's one ground
                    // (`[data-work-area]` in globals.css), beside a page or on its own page.
                  >
                    {/* The page segment's boundary. Core used to own it (`loadingFallback`,
              dropped in 0.0.502 — `<main>` now renders `children` bare), so it
              lives here instead.

              It is not idle: the page segment arrives after the layout in the RSC
              stream, so it opens on EVERY route. Keeping it INSIDE `<main>` is the
              point — a page that suspends, or that bails to client rendering
              because it reads `useSearchParams()`, takes only the content area
              with it and the sidebar and header stay up. The app-wide boundary
              this replaces took the whole chrome.

              The fallback draws nothing on purpose: a neutral page shape here was
              a grey block flashed ahead of the real content whenever a browser
              frame landed in the gap. Pages own their real skeleton.

              One shell, two possible contents. The chrome around this never
              unmounts, so moving between them is a swap inside `<main>` and not
              a re-mount of the sidebar + header — which also means the lock
              arriving late costs a content swap, not a second chrome mount. */}
                    {/* An OSS tenant's crumb row, above the page, in place of its Back (CU-17tkuw6e71m). */}
                    {!mingoShell && <OssPageCrumbs />}
                    {pageContent}
                  </CoreAppLayout>
                )
              }
            </ManhattanCentre>
            {/* The chat history's search modal, once (the section is drawn twice). */}
            {grouped && chatEnabled && !bareChrome && <MingoHistorySearch />}
          </MingoChatProvider>
        </TicketLiveProvider>
      </TimeTrackerHostProvider>
      {/* Onboarding progress hydrator (fetches backend progress into the store)
          + coach-mark (shows only when a page was reached from an onboarding step
          via the `setupHint` query param). Gated on the session so the queries
          never fire before `/me` has answered, and on the lock because a locked
          workspace shows no onboarding — and the gateway refuses its request (which
          does not wait for the subscription, see `fetchOnboardingProgress`). */}
      {sessionReady && !isLocked && (
        <>
          {loadsOnboardingProgress && <OnboardingProgressHydrator />}
          {/* The coach mark is the old flow's; the wizard redirect is the new one's.
              Both read the progress the hydrator above loads. */}
          {withOnboarding && onboardingV2 === 'off' && <OnboardingCoachMark />}
          <OnboardingV2Redirect />
        </>
      )}
      {/* Reports what the billing banners above need. Suspends, so it sits in
          its own boundary and renders nothing either way — a shell that waited
          on it would hold the whole app for a banner, and one that failed with
          it would replace the whole app. */}
      {showBillingBars && (
        <ContentErrorBoundary label="BillingBars" fallback={drawNothing}>
          <HydratorBoundary>
            <BillingBarsHydrator onResolved={setBillingBars} />
          </HydratorBoundary>
        </ContentErrorBoundary>
      )}
      {/* The notices are read from another service: a failure costs their bars, nothing else. */}
      {showBillingBars && (
        <ErrorBoundary fallback={null}>
          <HydratorBoundary>
            <BillingNoticesHydrator onResolved={setNoticeBars} />
          </HydratorBoundary>
        </ErrorBoundary>
      )}
      {/* Desktop shell update offer. Also owns the mount-time availability
          check that the sidebar's update button reads. No-op elsewhere. */}
      <DesktopUpdateModal />
      {/* Floating walkthrough/demo video — the same widget every other Flamingo
          platform ships, mounted ONCE for the whole app next to the chat
          drawer. Which bottom corner it pins to is content-managed (the hub
          admin sets it per platform). Left out behind the subscription lock for
          the same reason the Mingo launcher is: that screen is not the app.
          After the session is in place, like the chat: its read is refused before.
          Not on the bare setup wizard either: it offers the clip from its own menu. */}
      {sessionReady && !isLocked && !bareChrome && <WalkthroughVideo />}
    </>
  );
}

function AppLayoutInner({ children, mainClassName }: { children: React.ReactNode; mainClassName?: string }) {
  const { isReady, isAuthenticated } = useAuthSession();
  // A session paused mid-way (`session-health.ts`), or a first `/me` that never answered: the same state, the same
  // screen, which retries on its own and leaves once `/me` answers.
  const sessionPaused = useSessionHealthStore(s => s.health === 'paused' && s.pauseReason === 'transient');
  const sessionNeverResolved = useSessionNeverResolved();
  const sessionUnavailable = sessionPaused || sessionNeverResolved;
  const router = useRouter();
  const pathname = usePathname();

  // Redirect unauthenticated users to auth page in OSS mode
  useEffect(() => {
    if (isReady && isOssTenantMode() && !isAuthenticated && !pathname?.startsWith('/auth')) {
      router.push('/auth');
    }
  }, [isReady, isAuthenticated, pathname, router]);

  // The order is `sessionRootFor`'s: an auth-only surface draws the page alone; signed out on a SaaS tenant gets the
  // overlay (an OSS tenant is being redirected to /auth by the effect above and keeps the shell with the page's own
  // loading state on the way out); a session that could not be re-established or never answered gets the session
  // screen, which owns the paced retry and the exit and replaces the tree so a recovery remounts every query fresh.
  const root = sessionRootFor({
    authOnly: isAuthOnlyMode(),
    saasTenant: isSaasTenantMode(),
    isReady,
    isAuthenticated,
    sessionUnavailable,
  });
  if (root === 'page-only') return <>{children}</>;
  if (root === 'signed-out') return <UnauthorizedOverlay />;
  if (root === 'session-unavailable') return <SessionUnavailableScreen />;

  // The guard wraps EVERYTHING, and that placement is the rule, not a detail.
  // Anything mounted beside it instead of under it cannot read the subscription
  // answer, and a mutation is not held back by the network gate (see
  // `useSubscriptionOpen`) — which is how the presence heartbeat came to beat one
  // failing `recordPresence` every ten seconds behind the lock screen. Leaving no
  // "above the guard" position in this tree is what stops the next one.
  //
  // No `fallback` — the guard does not suspend, so the shell below mounts once
  // and stays mounted through the subscription round-trip.
  return (
    <SubscriptionGuard>
      {/* All three assume a signed-in user (push registration, biometric enrolment,
          presence is an authenticated mutation). The two that talk to the API also
          wait for the subscription answer, from inside — `useSubscriptionOpen`. */}
      {isReady && isAuthenticated && (
        <>
          <NativePushInitializer />
          <PresenceHeartbeat />
          <BiometricEnrollPrompt />
          <SessionHealthWatcher />
          <CustomerAccessWatcher />
        </>
      )}
      {/* Logout confirmation modal — opened from the nav user menu, the Settings
          "Log Out" button (an OSS tenant's), and the lock screen's, all via `useLogoutConfirmStore`.
          Kept ABOVE the shell rather than inside it: all three callers are on the
          same side of the lock swap now, but a modal that outlives the content it
          was opened from is the safer place for it. */}
      <LogoutConfirmModal />
      <AppShell mainClassName={mainClassName}>{children}</AppShell>
    </SubscriptionGuard>
  );
}

export function AppLayout({ children, mainClassName }: { children: React.ReactNode; mainClassName?: string }) {
  return (
    // Nothing inside `AppLayoutInner` suspends on the normal boot path any more
    // (`TimeTrackerHostProvider` and every hydrator carry their own boundary, and
    // `SubscriptionGuard` no longer suspends), so this is a backstop rather than
    // a phase every page load goes through — which is why its fallback is empty.
    // A shell placeholder here drew a second, parallel copy of the chrome that had
    // to be kept in step with the real one and still disagreed with it for a frame.
    //
    // The boundary itself has to STAY, empty or not: the shell reads
    // `useSearchParams()`, which bails out to client rendering during the static
    // prerender, and Next requires a Suspense boundary to bail out to. Without one
    // `next build` fails on every statically generated page under `(app)` — and
    // only in a production build, so a dev-mode build won't tell you.
    <Suspense
      fallback={
        null /* loading-standard-ok(SUSPENSE_FALLBACK): the prerender bail-out boundary, never shown on the client */
      }
    >
      {/* The admin look for every tab strip; the lib's `default` is the hub's. */}
      <TabNavigationVariantProvider variant="admin">
        <AppLayoutInner mainClassName={mainClassName}>{children}</AppLayoutInner>
      </TabNavigationVariantProvider>
    </Suspense>
  );
}

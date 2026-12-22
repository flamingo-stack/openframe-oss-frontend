import type { HeaderLoadingCell } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { isSaasTenantMode } from '@/lib/app-mode';

/**
 * Shell constants the LIVE `AppLayout` needs. The chrome has no separate placeholder
 * copy: its own `loading` props cover that window from inside the real sidebar and
 * header, so nothing here draws a parallel one.
 *
 * Framework-neutral on purpose (no `'use client'`): the (app) group layout, a
 * server-adjacent module, imports it.
 */

/**
 * The trailing header cells the live header reserves while the chrome loads, in the
 * order it renders them: the time tracker, then notifications (an OSS tenant has no
 * Mingo cell). No avatar — the header carries no user cell (`showUser: false`), and
 * reserving one would leave a cell that never fills in.
 */
export function headerLoadingCells(): HeaderLoadingCell[] {
  return ['icon', 'icon'];
}

/**
 * The same for the Mingo-first shell, whose header is the phone top bar only
 * (`desktopHeader: false`): the time tracker and notifications, then the Mingo button
 * at the end (an icon on a phone) wherever the chat is on: a phone has no composer
 * under its pages.
 */
export function mingoHeaderLoadingCells(withMingo: boolean): HeaderLoadingCell[] {
  return withMingo ? ['icon', 'icon', 'icon'] : ['icon', 'icon'];
}

/**
 * Bottom padding the (app) group layout passes to the live `<main>` for standard
 * routes (its `mainClassNameOverride || …` fallback). Defined here — not in
 * app-layout.tsx — because that file imports this one and the constant must be
 * shared without a cycle.
 */
export const APP_MAIN_CLASS_NAME = 'pb-14';

/**
 * Per-route `<main>` padding overrides. Lives here, beside `APP_MAIN_CLASS_NAME`
 * and for the same reason: the (app) group layout imports this file, so the
 * constants must be shared without a cycle.
 */
export function getMainClassNameOverride(pathname: string | null): string | undefined {
  if (!pathname) return undefined;
  if (pathname.startsWith('/devices/details/file-manager')) return 'pb-0 md:pb-0';
  if (pathname.startsWith('/tickets')) return 'pb-0 md:pb-0';
  if (pathname.startsWith('/settings')) return 'pb-0 md:pb-0';
  // The Mingo chat and archive pages fill `<main>` (`h-full`): the default bottom
  // padding would add its height as a scroll under them.
  if (pathname.startsWith('/mingo/chat') || pathname.startsWith('/mingo/archive')) return 'pb-0 md:pb-0';
  return undefined;
}

/**
 * The routes the shell renders BARE - no header, sidebar or Mingo panel: the
 * setup wizard, which the design draws as a full-screen page of its own. A
 * prefix match of the kind ROUTES.md allows for active-state checks; the
 * trailing-slash form is what the static export serves.
 */
export function isBareChromeRoute(pathname: string | null): boolean {
  return pathname === '/setup' || (pathname?.startsWith('/setup/') ?? false);
}

/**
 * A SaaS tenant's `/onboarding`: no page of its own (`app/(app)/onboarding/page.tsx` forwards it
 * to Mingo's home), yet the saas-gateway lands a login whose user has not finished the tour there.
 * The shell treats it as Mingo's home (`composerRouteOf`) and as a landing route, so it draws
 * Start Work and its skeleton on the way, never an "Onboarding" page column beside Start Work
 * (CU-17tkuw69uzp). An OSS tenant's `/onboarding` is the Get Started tour, an ordinary page.
 */
export function isSaasOnboardingRoute(pathname: string | null): boolean {
  return (pathname === '/onboarding' || pathname === '/onboarding/') && isSaasTenantMode();
}

/**
 * Where a session starts (`getLandingPath`) - Mingo's home on a SaaS tenant (a new chat,
 * where a login lands and the Mingo-first shell's setup ends), the dashboard on an OSS one -
 * and the SaaS dashboard beside it, and a SaaS tenant's `/onboarding`, where the gateway
 * lands some logins (`isSaasOnboardingRoute`). The pages the onboarding redirect moves away
 * from; nothing deeper.
 */
export function isLandingRoute(pathname: string | null): boolean {
  return landingPaths().some(path => pathname === path || pathname === `${path}/`);
}

/** The paths of {@link isLandingRoute}, for the root layout's `<head>` script too, which runs before the app. */
export function landingPaths(): string[] {
  return ['/dashboard', '/mingo', '/onboarding'].filter(path => path !== '/onboarding' || isSaasOnboardingRoute(path));
}

/**
 * Whether the landing page (the dashboard, or Mingo's home) must not show yet (`AppShell` draws its skeleton for a
 * user known to be past the setup, an empty screen for anyone else): under onboarding v2 it is where a login lands, and whether this session belongs there
 * or on `/setup` is known only once the flag and the onboarding progress have
 * answered (`useSetupPending`). Until then the page would render in full - stat
 * cards, the Mingo composer - and be torn down a moment later by the redirect.
 * Held while the answer is `unknown` AND once it is `setup`, so no frame of the
 * dashboard shows before the wizard; released on `none`, on the flag `off`
 * (the old flow lives on the dashboard itself) and on a locked workspace (the
 * lock screen takes the slot, and the progress request is parked there anyway).
 */
export function holdsDashboard(
  pathname: string | null,
  onboardingV2: 'loading' | 'on' | 'off',
  pending: 'unknown' | 'setup' | 'none',
  locked: boolean,
): boolean {
  return !locked && onboardingV2 !== 'off' && pending !== 'none' && isLandingRoute(pathname);
}

/**
 * What the shell's root draws for the session's state, in the order the checks run: an auth-only surface
 * (saas-shared) draws the page alone; a session resolved as signed out on a SaaS tenant gets the sign-in overlay (an
 * OSS tenant is redirected to `/auth` and keeps the shell meanwhile); a session paused mid-way or a first `/me` that
 * never answered gets the session screen (CU-17tkuw69v8q); anything else the shell. Signed out wins over unavailable
 * on purpose: a session that has resolved as signed out is answered, not unavailable.
 */
export type SessionRoot = 'page-only' | 'signed-out' | 'session-unavailable' | 'shell';

export function sessionRootFor({
  authOnly,
  saasTenant,
  isReady,
  isAuthenticated,
  sessionUnavailable,
}: {
  authOnly: boolean;
  saasTenant: boolean;
  isReady: boolean;
  isAuthenticated: boolean;
  sessionUnavailable: boolean;
}): SessionRoot {
  if (authOnly) return 'page-only';
  if (isReady && !isAuthenticated && saasTenant) return 'signed-out';
  if (sessionUnavailable) return 'session-unavailable';
  return 'shell';
}

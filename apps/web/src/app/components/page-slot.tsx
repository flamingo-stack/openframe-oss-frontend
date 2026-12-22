'use client';

import { LoadingFallback } from '@flamingo-stack/openframe-frontend-core/components';
import { ContentLoader } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, Suspense } from 'react';
import { DashboardOverviews } from '@/app/(app)/dashboard/components/dashboard-content';
import { ManhattanStartWork } from '@/app/(app)/mingo/home/manhattan-start-work';
import { MingoDashboard } from '@/app/(app)/mingo/home/mingo-dashboard';
import { MingoNewChat } from '@/app/(app)/mingo/home/mingo-new-chat';
import { SetupLoadingFrame } from '@/app/(app)/setup/components/setup-loading-frame';
import { isSaasTenantMode } from '@/lib/app-mode';
import { isBareChromeRoute, isLandingRoute } from './app-shell-chrome';
import { composerRouteOf } from './mingo-shell/mingo-dock-route';
import { PageFallbackProvider } from './page-fallback-context';

/**
 * What the slot draws while the page cannot: the landing page's skeleton (Mingo's home, the dashboard), the setup
 * wizard's first screen on `/setup`. Mingo's home is a new chat: its greeting, nothing that loads; in Manhattan v2 it
 * is Start Work, its "Needs you" in its loading form. On any other route nothing on SaaS, where nothing holds the page
 * and it opens with its own skeleton; on a self-hosted tenant the shell's loader, while the device status gate waits.
 */
function pageFallbackFor(pathname: string | null, manhattan: boolean): ReactNode {
  // The setup wizard, full screen: its own first screen, as the wizard draws it while it reads. The shell's loader there
  // was a list under no chrome, then the wizard's skeleton replaced it.
  if (isBareChromeRoute(pathname)) {
    return (
      <LoadingFallback label="Loading setup" className="flex flex-1 flex-col">
        <SetupLoadingFrame />
      </LoadingFallback>
    );
  }
  if (!isLandingRoute(pathname)) {
    // The shell cannot draw another route's own loading form (it would import every page). On SaaS it does not need to:
    // a loader there only came before the page's skeleton and was replaced by it (CU-17tkuw6g5tv). Self-hosted, drawing
    // nothing left the header over an empty centre while the gate waited (CU-17tkuw6e5x4).
    if (isSaasTenantMode()) return null;
    // loading-standard-ok(LOADER_COMPONENT): the shell's stand-in for any page, above the page's own loading state
    return <ContentLoader variant="list" label="Loading the page" />;
  }
  if (composerRouteOf(pathname) === 'home')
    return manhattan ? <ManhattanStartWork live={false} /> : <MingoNewChat live={false} />;
  return (
    <LoadingFallback label="Loading dashboard">
      {isSaasTenantMode() ? <MingoDashboard live={false} /> : <DashboardOverviews />}
    </LoadingFallback>
  );
}

/**
 * The page segment's boundary: what the chrome, bare or not, puts in its content slot. Every page draws its own
 * loading state (its components in a loading scope, behind its own boundaries), so this one only keeps a read that
 * escapes a page from suspending the chrome around it.
 *
 * Until the page can draw itself the slot draws its stand-in (`pageFallbackFor`): as the boundary's fallback (the
 * page's chunk still loading on a cold cache) and through `PageFallbackProvider` for a self-hosted tenant's device
 * status gate above the page (its probe still out in a new tab). On a landing route that is the landing skeleton, also
 * while the shell holds the page (`held`: the onboarding answer is not in), so the centre never goes empty under the
 * header (CU-17tkuw69uzq).
 */
export function PageSlot({
  pathname,
  manhattan,
  held,
  children,
}: {
  pathname: string | null;
  manhattan: boolean;
  held: boolean;
  children: ReactNode;
}) {
  const fallback = pageFallbackFor(pathname, manhattan);
  return (
    <PageFallbackProvider value={fallback}>
      {/* loading-standard-ok(RAW_SUSPENSE): the segment's backstop, not a reader's: a landing route keeps its skeleton, a self-hosted page the shell's loader */}
      <Suspense fallback={fallback}>{held ? fallback : children}</Suspense>
    </PageFallbackProvider>
  );
}

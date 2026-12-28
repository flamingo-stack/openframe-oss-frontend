'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useRootTarget } from '@/app/(app)/setup/hooks/use-root-target';
import { OnboardingProgressHydrator } from '@/app/components/onboarding-progress-hydrator';
import { getLandingPath } from '@/lib/app-mode';
import { routes } from '@/lib/routes';

export default function Home() {
  const router = useRouter();
  const { path, asksProgress } = useRootTarget();

  // The code of both pages the answer may lead to, fetched while it is out.
  useEffect(() => {
    if (path !== null) return;
    router.prefetch(routes.setup);
    router.prefetch(getLandingPath());
  }, [router, path]);

  useEffect(() => {
    if (path === null) return undefined;

    // Carry the query string and hash over: ad traffic lands on the bare root as
    // `/?fbclid=…&utm_source=…&__hstc=…#distinct_id=…`, and GTM (HubSpot, Meta,
    // GA) and the PostHog bootstrap only read them after this redirect — on /auth.
    const target = () => `${path}${window.location.search}${window.location.hash}`;
    router.replace(target());

    // The GTM PostHog tag used to strip `#distinct_id` with `history.replaceState({}, …)`;
    // landing mid-transition, that empty state wiped the router's tree and the
    // navigation above was dropped: a blank page stuck on `/`. The tag now passes
    // `history.state` through (container fix, 2026-09-15). This hard fallback stays as
    // insurance against the next tag that rewrites the URL.
    const fallback = window.setTimeout(() => {
      if (window.location.pathname === '/') window.location.replace(target());
    }, 1500);
    return () => window.clearTimeout(fallback);
  }, [router, path]);

  // This route only ever redirects — it holds until the effect above lands on the
  // landing page, the setup wizard or /auth. A bare app-background screen for both branches, matching
  // the native splash so the handoff doesn't flash anything. It used to draw the
  // full app-shell placeholder on the authenticated branch; that guessed chrome for
  // a page the user never stays on, and the live shell draws its own loading state
  // the moment it mounts.
  return <div className="min-h-screen bg-ods-bg">{asksProgress && <OnboardingProgressHydrator />}</div>;
}

'use client';

import { useEffect } from 'react';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { FAIL_OPEN_AFTER_MS, useFailOpen } from '@/app/hooks/use-fail-open';
import { getDefaultRedirectPath, getLandingPath } from '@/lib/app-mode';
import { routes } from '@/lib/routes';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { useSetupDone } from './use-setup-done';
import { useSetupPending } from './use-setup-pending';

/**
 * Where `/` sends this visit; `path` is `null` while that is not known.
 *
 * A user this device knows is past the setup goes to the landing page at once, and a visit bound for sign-in to
 * `/auth`. Anyone else waits here for the setup answer, so the wizard opens straight from `/` and the address never
 * shows the landing page on the way. No answer to wait for (signed out, the session check failed or is offline) means
 * the landing page, whose shell owns those screens; so does an answer that never comes.
 *
 * `asksProgress`: the caller mounts the progress request, which the app shell otherwise makes.
 */
export function useRootTarget(): { path: string | null; asksProgress: boolean } {
  const storeAuthenticated = useAuthStore(s => s.isAuthenticated);
  const { isReady, isAuthenticated, isError, isPaused } = useAuthSession();
  const setupDone = useSetupDone();
  const pending = useSetupPending();

  const path = getDefaultRedirectPath(storeAuthenticated);
  const unanswerable = isError || isPaused || (isReady && !isAuthenticated);
  const undecided = path === getLandingPath() && setupDone !== true && !unanswerable;
  const unanswered = undecided && pending === 'unknown';
  const waiting = useFailOpen(unanswered, FAIL_OPEN_AFTER_MS, 'setup answer on /');

  // Given up here: the landing page must not start the same wait over. The shell asks once more on its own.
  const gaveUp = unanswered && !waiting;
  useEffect(() => {
    if (gaveUp) useOnboardingStore.getState().setLoaded();
  }, [gaveUp]);

  if (waiting) return { path: null, asksProgress: waiting && isReady };
  return { path: undecided && pending === 'setup' ? routes.setup : path, asksProgress: false };
}

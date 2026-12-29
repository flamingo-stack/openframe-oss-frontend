'use client';

import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { clearMingoContext } from '@/app/(app)/mingo/stores/mingo-context-store';
import { type MeAccess, onAccessRefused } from '@/lib/access';
import { apiClient, AUTH_UNAVAILABLE_MESSAGE } from '@/lib/api-client';
import { isSaasSharedMode } from '@/lib/app-mode';
import { isDevTicketExchangePending } from '@/lib/dev-ticket-pending';
import { forceLogout } from '@/lib/force-logout';
import { isAppShell } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';
import { isTenantMismatch } from '@/lib/session-health';
import { getBiometricLockState, hasTokensSync, initTokenStore } from '@/lib/token-store';
import { useAuthStore } from '../stores/auth-store';

export const authSessionQueryKey = ['auth', 'session'] as const;

/**
 * How often to re-ask `/me` after it has failed OUTRIGHT — every retry spent and
 * still no answer either way.
 *
 * That state used to be terminal. `retry: 2` + `retryDelay: 1000` spends all
 * three attempts inside ~3 seconds — a gateway pod restarting mid-load loses all
 * of them — and afterwards nothing re-asked: the poll below returned `false`
 * without `data.authenticated`, `refetchOnWindowFocus` is off app-wide, and
 * `staleTime` alone never triggers a fetch. `isReady` stayed false for the life
 * of the tab, and only a reload could clear it.
 *
 * What that cost is bigger than a missing user menu, because "the session hasn't
 * resolved" is an input to things that CAN'T then resolve either:
 *   - the feature-flags query is `enabled` on it, so no flag ever loaded and the
 *     sidebar + header sat in their skeleton (`components/app-layout.tsx`);
 *   - `OnboardingProgressHydrator` mounts on it, so onboarding progress was
 *     never fetched — a tenant mid-setup saw no onboarding chrome at all;
 *   - the request latch in `lib/session-ready.ts` was left neither opened nor
 *     released, so page data went out only once its 10-second fail-open elapsed.
 * The page then WORKED — the session cookie was fine all along, only our answer
 * about it was missing — which is exactly what made the chrome look broken while
 * the content behind it did not.
 *
 * Backed off rather than fixed, because the two cases it has to serve pull in
 * opposite directions. The first recheck is deliberately quicker than the
 * 10-second chrome fail-open in `components/app-layout.tsx`, so a gateway blip is
 * recovered while the shell is still legitimately loading and the user never sees
 * the degraded nav that fail-open draws. A backend that is genuinely down then
 * doubles its way out to a minute, so a tab left open on a dead deployment costs
 * one cheap request a minute instead of twelve.
 *
 * A definite "no user" (a 401, or another tenant's session → `null`) is NOT this case: that resolves the
 * session, and the poll below stays off for it.
 */
const AUTH_RECHECK_BASE_MS = 5_000;
const AUTH_RECHECK_MAX_MS = 60_000;

/** Quick retries for an ordinary transient failure (a gateway pod restarting mid-load). */
const AUTH_SESSION_RETRIES = 2;

/**
 * `/me` failed because the refresh behind its 401 failed (`AUTH_UNAVAILABLE_MESSAGE`):
 * the auth service is unavailable, the session itself is undecided. A class of
 * its own so the retry policy can tell it from a plain transient error.
 */
export class AuthUnavailableError extends Error {
  constructor() {
    super(AUTH_UNAVAILABLE_MESSAGE);
    this.name = 'AuthUnavailableError';
  }
}

/**
 * `retry` for the session query. A refresh failure is NOT retried here: the
 * refresh manager has already made its attempts, and every `/me` retry was one
 * more 401 feeding one more refresh cycle — three `/me` and nine `/oauth/refresh`
 * before the query even reached its error state. The backoff in `refetchInterval`
 * below is the re-ask. Everything else keeps the two quick retries.
 */
export function shouldRetryAuthSession(failureCount: number, error: Error): boolean {
  if (error instanceof AuthUnavailableError) return false;
  return failureCount < AUTH_SESSION_RETRIES;
}

/**
 * How soon after one refused request (`noteAccessRefused`) the session may ask `/me` again: a page whose every query
 * is refused would otherwise ask once per query.
 */
const ACCESS_RECHECK_MIN_GAP_MS = 5_000;
let lastAccessRecheckAt = Number.NEGATIVE_INFINITY;

/**
 * A request was refused for want of a permission, or as another tenant's session: the person's access may have changed
 * under the page (an admin changed their role), or the browser signed in to another tenant, so `/me` is asked again
 * and every gate follows the answer. At most once per
 * {@link ACCESS_RECHECK_MIN_GAP_MS}, however many readers of the session are mounted.
 */
export function recheckAccessAfterRefusal(queryClient: ReturnType<typeof useQueryClient>, now = Date.now()): void {
  if (now - lastAccessRecheckAt < ACCESS_RECHECK_MIN_GAP_MS) return;
  lastAccessRecheckAt = now;
  void queryClient.invalidateQueries({ queryKey: authSessionQueryKey });
}

/** One refusal subscription per client, however many readers of the session are mounted. */
const refusalWatchers = new WeakMap<QueryClient, { readers: number; stop: () => void }>();

/**
 * Has `client` ask `/me` again after a refused request ({@link recheckAccessAfterRefusal}) while at least one reader of
 * the session is mounted; returns the reader's release. Every reader calls it, and they share one subscription, so a
 * refusal is answered once rather than once per mounted reader.
 */
export function watchAccessRefusals(client: QueryClient): () => void {
  let watcher = refusalWatchers.get(client);
  if (!watcher) {
    watcher = { readers: 0, stop: onAccessRefused(() => recheckAccessAfterRefusal(client)) };
    refusalWatchers.set(client, watcher);
  }
  watcher.readers += 1;
  const shared = watcher;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    shared.readers -= 1;
    if (shared.readers > 0) return;
    shared.stop();
    refusalWatchers.delete(client);
  };
}

/** `/api/me`: who is signed in, and (RBAC, `MeAccess`) what they may do. */
export interface MeResponse extends MeAccess {
  authenticated: boolean;
  user?: {
    id?: string;
    userId?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    /** First and last name; without them the email's local part, or the id. */
    displayName?: string;
    role?: string;
    roles?: string[];
    tenantId?: string;
    tenantName?: string;
    /**
     * The session belongs to the super tenant. `tenantId`/`tenantName` above
     * are then the super tenant's, not the tenant whose host answered.
     */
    isSuperUser?: boolean;
    organizationId?: string;
    organizationName?: string;
    status?: string;
    image?: { imageUrl: string; hash: string };
  };
}

/**
 * Whether the backend runs roles for this person (`/me` `features.roles`). A backend from before RBAC sends no
 * `features`, which reads as off.
 */
export function backendRunsRoles(me: MeResponse | null | undefined): boolean {
  return me?.features?.roles === true;
}

/**
 * Whether the backend lets this person read their own full profile. It is a `User` like any other, so where roles run
 * the read needs View on Users and roles. Without it each read was refused, and each refusal asked `/me` again, which
 * read the profile again: twice the traffic of the `/me` poll. The store then keeps what `/me` says of the person.
 */
export function mayReadOwnProfile(me: MeResponse | null | undefined): boolean {
  if (!me) return false;
  return !backendRunsRoles(me) || me.permissions?.includes('USERS_AND_ROLES_VIEW') === true;
}

/**
 * Single source of truth for auth verification.
 */
export function useAuthSession() {
  const queryClient = useQueryClient();
  const storeLogin = useAuthStore(s => s.login);
  const storeLogout = useAuthStore(s => s.logout);
  const setTenantId = useAuthStore(s => s.setTenantId);
  const fetchFullProfile = useAuthStore(s => s.fetchFullProfile);

  const query = useQuery<MeResponse | null>({
    queryKey: authSessionQueryKey,
    queryFn: async () => {
      if (isSaasSharedMode()) {
        return null;
      }
      // Host-less native-shell boot (dynamic tenant, before the first login):
      // there is no gateway to ask yet — an API fetch would hit the bundle's
      // own asset origin and never yield a 401 (Tauri's SPA fallback even
      // answers 200 with HTML). Resolve as signed-out so RouteGuard lands on
      // /auth for tenant discovery instead of an endless shell skeleton.
      if (isAppShell() && !runtimeEnv.tenantHostUrl()) {
        return null;
      }
      if (isAppShell()) {
        // Cold start: wait for the Keychain read (biometric-gated when enabled)
        // so the first /me carries the bearer instead of 401ing into a refresh.
        await initTokenStore();
        // Prompt canceled — the unlock gate owns recovery. Throw (transient) so
        // React Query keeps previous data and the store isn't logged out while
        // the tokens still sit unread in the Keychain.
        if (getBiometricLockState() === 'locked') {
          throw new Error('Biometric unlock pending');
        }
        // No stored tokens ⇒ signed out, no gateway question to ask: the shell
        // is bearer-only (cookies can't cross the capacitor://localhost
        // origin), so a token-less /me is a guaranteed 401. Resolving here
        // skips that round trip — which is what held the cold-start dashboard
        // skeleton on screen before signed-out users were routed to /auth
        // (the splash only covers Keychain hydration, not the /me call).
        if (!hasTokensSync()) {
          return null;
        }
      }
      // Dev-ticket landing: the bearer does not exist until the ticket in the
      // URL is exchanged, and the exchange re-asks this query when it answers
      // (success or failure). Asking before that is a guaranteed 401.
      if (runtimeEnv.enableDevTicketObserver() && !hasTokensSync() && isDevTicketExchangePending()) {
        return null;
      }
      const response = await apiClient.me<MeResponse>();
      if (response.ok && response.data?.authenticated) {
        return response.data;
      }
      // "Not signed in": resolve to null so the user is shown the sign-in page
      // instead of a blank screen / error state. That is a 401, and the one 403
      // that says the browser's session is another tenant's. Any other 403 is a
      // refusal, never a sign-out (RBAC: "sign out only on 401"), and a 503 a
      // lookup that failed (it comes with Retry-After): both fall through to the
      // error below, which keeps the session and asks again.
      if (response.status === 401 || isTenantMismatch(response.status, response.data)) {
        return null;
      }
      // The 401 went through a refresh that failed: not retried here (see
      // `shouldRetryAuthSession`), re-asked on the backoff below.
      if (response.error === AUTH_UNAVAILABLE_MESSAGE) {
        throw new AuthUnavailableError();
      }
      // For transient errors (500, network), throw so React Query retries
      // and preserves previous query.data (doesn't overwrite with null)
      throw new Error(response.error || `Auth check failed with status ${response.status}`);
    },
    staleTime: 4 * 60 * 1000, // 4 minutes
    refetchInterval: liveQuery => {
      if (liveQuery.state.data?.authenticated) return runtimeEnv.authCheckIntervalMs();
      // Failed outright — keep asking, backing off per consecutive failure (see
      // AUTH_RECHECK_BASE_MS). Checked AFTER the signed-in branch so a live
      // session that hits one bad refetch keeps its normal cadence instead of
      // dropping to this one.
      if (liveQuery.state.status === 'error') {
        const failures = Math.max(liveQuery.state.errorUpdateCount, 1);
        return Math.min(AUTH_RECHECK_BASE_MS * 2 ** (failures - 1), AUTH_RECHECK_MAX_MS);
      }
      // Resolved as "no user": answered, nothing to poll for.
      return false;
    },
    // Same recovery, taken sooner: a user coming back to the tab gets the recheck
    // immediately rather than waiting out the interval. Narrowed to the failed
    // case on purpose — the app-wide default is off, and re-asking `/me` on every
    // focus of an already-resolved session is what that default exists to avoid.
    // Except where the backend runs roles: an admin may have changed this
    // person's access while the tab sat in the background, and there is no event
    // for it, so the gates are brought up to date on every return to the tab.
    refetchOnWindowFocus: liveQuery => {
      if (backendRunsRoles(liveQuery.state.data)) return 'always';
      return liveQuery.state.status === 'error';
    },
    retry: shouldRetryAuthSession,
    retryDelay: 1000,
  });

  // A refused request may mean the person's access changed: ask `/me` again (one subscription for all readers).
  useEffect(() => watchAccessRefusals(queryClient), [queryClient]);

  // Sync React Query data to Zustand auth store
  useEffect(() => {
    if (query.isLoading) return;

    if (query.data?.authenticated && query.data.user) {
      const userData = query.data.user;
      storeLogin({
        id: userData.id || userData.userId || '',
        email: userData.email || '',
        firstName: userData.firstName,
        lastName: userData.lastName,
        displayName: userData.displayName,
        role: userData.role,
        roles: userData.roles,
        roleName: backendRunsRoles(query.data) ? (query.data.role?.name ?? 'No role') : null,
        tenantId: userData.tenantId,
        tenantName: userData.tenantName,
        isSuperUser: userData.isSuperUser === true,
        organizationId: userData.organizationId,
        organizationName: userData.organizationName,
        status: userData.status,
        ...(userData.image ? { image: userData.image } : {}),
      });

      const tenantId = userData.tenantId || userData.organizationId;
      if (tenantId) {
        setTenantId(tenantId);
      }

      // Fetch full profile in the background (non-blocking)
      if (mayReadOwnProfile(query.data)) fetchFullProfile();
    } else if (query.data === null && !query.isLoading) {
      // Only logout if we got a definitive "not authenticated" response
      // and we're not still loading
      const currentState = useAuthStore.getState();
      if (currentState.isAuthenticated && query.fetchStatus === 'idle' && !query.isError) {
        // Session expired (401), or it is another tenant's - clear state
        // Skip logout if query is in error state (transient 5xx/network errors)
        storeLogout();
        // As every sign-out does: it names this tenant's devices, tickets and customers.
        clearMingoContext();
      }
    }
  }, [
    query.data,
    query.isLoading,
    query.isError,
    query.fetchStatus,
    storeLogin,
    storeLogout,
    setTenantId,
    fetchFullProfile,
  ]);

  const recheck = () => {
    queryClient.invalidateQueries({ queryKey: authSessionQueryKey });
  };

  /**
   * "The session question has been ANSWERED" — not "no request is in flight".
   *
   * `isLoading` is `isPending && isFetching`, so it reads false for a query that
   * is pending but not fetching. The case that matters is a PAUSED query: with a
   * real connectivity signal (see `lib/connectivity.ts`) react-query pauses `/me`
   * while offline instead of failing it, and paused reports
   * `isPending: true, isFetching: false`. `isReady` therefore came out TRUE with
   * `data === undefined`, `isAuthenticated` false — and the app concluded
   * "signed out" from a request it had never sent.
   *
   * On a cold start in airplane mode that put a signed-in user with valid tokens
   * in the Keychain behind the "Sign in required" overlay, whose only action
   * needs the very network that is missing: tapping Sign In flashed `/auth` and
   * bounced straight back.
   *
   * `isPending` is the honest flag — the same distinction `use-dashboard-stats.ts`
   * documents for the stat cards. Being unable to ask is not an answer, so the
   * overlay and the OSS redirect now wait, and the shell renders from the
   * persisted auth store meanwhile (`app-layout.tsx`'s `storeAuthenticated`).
   * A definitive 401 still resolves to `null` and still signs the user out.
   */
  const isReady = !query.isPending && !(query.isError && query.data === undefined);

  return {
    isReady,
    isAuthenticated: !!query.data?.authenticated,
    isError: query.isError,
    /** Waiting for the network to come back (offline): not asking, so not failing either. */
    isPaused: query.isPaused,
    user: query.data?.user ?? null,
    /**
     * The whole `/me` answer, with its access keys (`MeAccess`), straight from the query: the gates read it here,
     * never from the persisted auth store. `null` until answered or when signed out.
     */
    me: query.data ?? null,
    recheck,
  };
}

/**
 * Invalidate the auth session query from outside React components.
 * Useful for login success handlers that need to trigger a recheck.
 */
export function invalidateAuthSession(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: authSessionQueryKey });
}

/**
 * Hard sign-out that lands on the sign-in flow — for native-shell paths that
 * can't rely on forceLogout's mode-dependent redirect (it skips redirecting in
 * saas-tenant mode) or wait out the warm session cache: clears tokens + auth
 * store, seeds the session query signed-out so the skeleton gates below don't
 * hang on a stale result, then replaces to /auth. Shared by the cold-start
 * unlock gate's "log in another way" and the settings biometric card's
 * enrollment-invalidated path.
 */
export async function signOutToLogin(
  queryClient: ReturnType<typeof useQueryClient>,
  router: ReturnType<typeof useRouter>,
): Promise<void> {
  await forceLogout({ shouldRedirect: false });
  queryClient.setQueryData(authSessionQueryKey, null);
  router.replace(routes.auth.root);
}

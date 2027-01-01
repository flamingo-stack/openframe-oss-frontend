/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { useLocalStorage, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getLandingPath } from '@/lib/app-mode';
import { authApiClient, getRecaptchaCheckedFailureMessage } from '@/lib/auth-api-client';
import { MOBILE_AUTH_ERROR } from '@/lib/mobile-auth-return';
import {
  AppleRegistrationRequiredError,
  nativeLogin,
  NativeLoginError,
  SsoRegistrationRequiredError,
} from '@/lib/native-login';
import { unregisterNativePush } from '@/lib/native-push';
import { nativeErrorCode } from '@/lib/native-shell';
import { isAppShell, isMobileShell } from '@/lib/platform';
import { appendPosthogHandoff, markPendingSignup } from '@/lib/posthog/posthog-events';
import { collectRegistrationAttribution } from '@/lib/registration-attribution';
import { routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';
import { isBearerAuthMode } from '@/lib/token-store';
import { AUTH_ERROR_CODE } from '../constants/auth-error-codes';
import { useAuthStore } from '../stores/auth-store';
import { authSessionQueryKey } from './use-auth-session';
import { useTokenStorage } from './use-token-storage';

interface TenantInfo {
  tenantId?: string;
  tenantName: string;
  tenantDomain: string;
}

export interface TenantDiscoveryResponse {
  email: string;
  has_existing_accounts: boolean;
  tenant_id?: string | null;
  tenant_name?: string | null;
  /** Whether the tenant's built-in OpenFrame login is on; null when no tenant was found. */
  openframe_login_enabled?: boolean | null;
  /** Providers the tenant configured with its OWN app (no platform defaults); null when no tenant was found. */
  custom_providers?: string[] | null;
  domain?: string | null;
}

/** The tenant a provider sign-in goes to. Without one the flow is identity-first. */
export interface SsoLoginTenant {
  tenantId: string;
  /** The tenant's gateway host (discovery's `domain`), when there is one. */
  tenantDomain?: string;
}

interface RegisterRequest {
  tenantName: string;
  tenantDomain: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  /** Links the registration to a git PR for testing (dev environments only). */
  prNumber?: number;
}

/**
 * Dismissing a native sign-in surface (the Apple sheet, or the shell-owned
 * browser session) is a deliberate user action, not a failure — the shell
 * rejects it with USER_CANCELED, which must not raise a toast.
 */
function isUserCanceled(error: unknown): boolean {
  return (
    nativeErrorCode(error) === MOBILE_AUTH_ERROR.USER_CANCELED ||
    (error instanceof Error && error.message === MOBILE_AUTH_ERROR.USER_CANCELED)
  );
}

/** A browser sign-in that never finished gets `NativeLoginError`'s title instead of the generic one. */
function loginFailureTitle(error: unknown): string {
  return error instanceof NativeLoginError ? error.title : 'Login Failed';
}

/**
 * Where a web login lands, pre-encoded for the `redirectTo` query param. Carries the PostHog
 * distinct_id + session_id across the (SaaS) auth-host → tenant-dashboard-host hop so the session
 * recording stays continuous: encoded here, the `#…` handoff rides through the OAuth roundtrip and
 * becomes a live fragment only when the gateway redirects to the landing page.
 */
function landingReturnUrl(): string {
  const hostname = window.location.hostname;
  const protocol = window.location.protocol;
  const port = window.location.port ? `:${window.location.port}` : '';
  const returnUrl =
    hostname === 'localhost' || hostname === '127.0.0.1'
      ? `${protocol}//${hostname}${port}${getLandingPath()}`
      : `${window.location.origin}${getLandingPath()}`;
  return encodeURIComponent(appendPosthogHandoff(returnUrl));
}

/**
 * Auth actions hook - provides login, registration, and logout functions.
 * Does NOT perform auth checking. Use `useAuthSession` for that.
 */
export function useAuth() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();

  const setTenantId = useAuthStore(s => s.setTenantId);
  const { clearTokens } = useTokenStorage();

  const [email, setEmail] = useLocalStorage('auth:email', '');
  const [tenantInfo, setTenantInfo] = useLocalStorage<TenantInfo | null>('auth:tenantInfo', null);
  const [hasDiscoveredTenants, setHasDiscoveredTenants] = useLocalStorage('auth:hasDiscoveredTenants', false);

  const [isLoading, setIsLoading] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  /** The address of the most recent discovery request, so a stale response cannot overwrite it. */
  const latestDiscovery = useRef<string | null>(null);

  // Track when localStorage hooks are initialized
  useEffect(() => {
    /* oxlint-disable-next-line react/set-state-in-effect -- The effect starts a network read, and the state is
     * written by that read's callback. Moving it to react-query is the real fix. */
    setIsInitialized(true);
  }, []);

  const discoverTenants = async (userEmail: string): Promise<TenantDiscoveryResponse | null> => {
    setIsLoading(true);
    // Two lookups can be in flight while the user keeps typing, and they can resolve out of order.
    // The caller's own cancelled-flag protects only its display, not the tenant written below, so
    // a late answer for an abandoned address must not be the one that lands.
    latestDiscovery.current = userEmail;

    if (userEmail !== email) {
      setHasDiscoveredTenants(false);
      setTenantInfo(null);
    }

    setEmail(userEmail);

    try {
      const response = await authApiClient.discoverTenants(userEmail);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = response.data as TenantDiscoveryResponse;
      if (latestDiscovery.current !== userEmail) {
        return data;
      }

      if (data.has_existing_accounts && data.tenant_id) {
        const discovered = {
          tenantId: data.tenant_id,
          tenantName: '',
          tenantDomain: data.domain || 'localhost',
        };
        setTenantInfo(discovered);
        setHasDiscoveredTenants(true);
        setTenantId(data.tenant_id);
      } else {
        // No account for this address — drop any tenant a previous lookup left behind.
        setHasDiscoveredTenants(false);
        setTenantInfo(null);
      }

      return data;
    } catch (error) {
      // A failed lookup for an abandoned address must not toast over, or reset, the current one.
      if (latestDiscovery.current !== userEmail) {
        return null;
      }
      toast({
        title: 'Discovery Failed',
        description: error instanceof Error ? error.message : 'Unable to check for existing accounts',
        variant: 'destructive',
      });
      setHasDiscoveredTenants(false);
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  /** Runs the shell's native sign-in and lands on the landing page (`getLandingPath`); rejects as `nativeLogin` does. */
  const nativeLoginToLanding = async (options: Parameters<typeof nativeLogin>[0]) => {
    const { tenantHostChanged } = await nativeLogin(options);
    if (tenantHostChanged) {
      // replace, not assign: keep /auth out of the history stack so
      // native/browser back can't return to the login screen post-login.
      // Small delay so a just-fired signup_completed (dataLayer/PostHog)
      // flushes before this hard navigation tears down the page context.
      setTimeout(() => window.location.replace(getLandingPath()), 100);
      return;
    }
    // Refetch /me BEFORE leaving the auth screen (its spinner covers the
    // round trip). A fire-and-forget invalidation left the stale
    // signed-out session in cache, so the landing page mounted into a brief
    // "Sign in required" overlay until the refetch resolved.
    await queryClient.refetchQueries({ queryKey: authSessionQueryKey });
    router.replace(getLandingPath());
    setIsLoading(false);
  };

  /**
   * The organization exists but the sign-in that should follow it did not happen. Say so before
   * showing the login screen: otherwise the obvious next move is a second registration, which
   * fails on the address already being taken.
   */
  const signInToContinue = () => {
    toast({
      title: 'Organization Created',
      description: 'Sign in with your email and password to continue.',
      variant: 'success',
    });
    setIsLoading(false);
    router.replace(routes.auth.login);
  };

  const registerOrganization = async (data: RegisterRequest) => {
    setIsLoading(true);

    try {
      const attribution = collectRegistrationAttribution();

      const response = await authApiClient.registerOrganization({
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        password: data.password,
        tenantName: data.tenantName,
        tenantDomain: data.tenantDomain || 'localhost',
        ...(data.prNumber !== undefined ? { prNumber: data.prNumber } : {}),
        ...(attribution ? { attribution } : {}),
      });

      if (!response.ok) {
        // The auth service answers a rejected registration with a code + message
        // body; both are optional because a transport failure carries neither.
        const body = response.data as { code?: string; message?: string } | undefined;
        const code = body?.code;
        const message = getRecaptchaCheckedFailureMessage(response, 'Registration failed');
        let userMessage = 'Registration failed';
        let title = 'Registration Failed';
        const variant = 'destructive' as const;

        switch (code) {
          case AUTH_ERROR_CODE.TENANT_REGISTRATION_BLOCKED:
            title = 'Service Unavailable';
            userMessage = 'Registration is temporarily unavailable. Please try again later.';
            break;
          default:
            userMessage = message;
        }

        toast({ title, description: userMessage, variant });
        throw new Error(userMessage);
      }

      const tenant = response.data as { id?: string; domain?: string } | undefined;

      // Funnel: registration is server-confirmed. `signup_completed` (with the
      // OpenFrame user.id + email) fires once the authenticated session resolves
      // — see PostHogAnalyticsBridge — since no user id exists yet here.
      // Set BEFORE the branches below on purpose: the account exists from this point on, so
      // whichever sign-in lands first - the continue hop, the shell's native login, or a manual
      // login after a dismissed sheet - is this user's first session, which is exactly when the
      // event belongs. The check-email flow relied on the same carry-over until its login.
      markPendingSignup();

      if (!tenant?.id) {
        // The account exists, only the tenant to continue into is missing from the answer.
        signInToContinue();
        return;
      }

      if (isAppShell()) {
        // The shell's session is not this WebView's cookie jar, so the sign-in the server just
        // started is out of reach: run the regular native login for the new tenant instead.
        try {
          await nativeLoginToLanding({
            tenantId: tenant.id,
            provider: 'openframe',
            // 'localhost' is the request's stand-in for "no domain" (see above), not a host.
            tenantDomain: tenant.domain && tenant.domain !== 'localhost' ? tenant.domain : undefined,
            email: data.email,
          });
        } catch (error) {
          if (isUserCanceled(error)) {
            // Dismissing the sign-in sheet is deliberate, but the organization is already there.
            signInToContinue();
            return;
          }
          toast({
            title: loginFailureTitle(error),
            description: error instanceof Error ? error.message : 'Unable to sign in',
            variant: 'destructive',
          });
          setIsLoading(false);
          router.replace(routes.auth.login);
        }
        return;
      }

      // The server signed the new owner into its session with the registration, so the
      // continue hop lands in the new tenant without asking for the password again — the
      // same landing as an SSO signup. A top-level navigation: the chain sets the auth cookies.
      // Loading stays on while the page unloads, so the form cannot submit a second time.
      window.location.replace(authApiClient.continueUrl(tenant.id, landingReturnUrl()));
    } catch (error) {
      toast({
        title: 'Registration Failed',
        description: error instanceof Error ? error.message : 'Unable to create organization',
        variant: 'destructive',
      });
      setIsLoading(false);
    }
  };

  /**
   * Signs in through `provider`, into `tenant` when the caller names one. The caller passes the
   * tenant its screen is showing, never one remembered from an earlier lookup: what the button
   * looked like when it was clicked is what it does.
   */
  const loginWithSso = async (provider: string, tenant?: SsoLoginTenant | null) => {
    setIsLoading(true);

    try {
      if (tenant) {
        setTenantId(tenant.tenantId);
      }

      if (isAppShell()) {
        // Without a tenant the authorization server runs the flow against its onboarding pseudo-tenant
        // and resolves the real one from the identity the provider asserts. That deliberately does NOT
        // honour a tenant's own SSO credentials — those cannot be looked up before the tenant is known.
        // The email on screen is the one discovery resolved this tenant from; without a tenant
        // nothing was typed that names the account.
        await nativeLoginToLanding({ ...tenant, provider, email: tenant ? email : undefined });
        return;
      }

      if (!tenant) {
        // A relative `/sas/...` here is not a misconfiguration: an unset shared host is the
        // same-origin deployment shape, and every other `/sas` call — discovery, email
        // availability, the pending-identity read — already resolves that way through
        // `buildAuthUrl`. Gating this one on a configured host would block sign-in that works.
        window.location.href = authApiClient.ssoLoginUrl(provider);
        return;
      }

      window.location.href = authApiClient.loginUrl(tenant.tenantId, landingReturnUrl(), provider);
    } catch (error) {
      // A verified Apple identity with no account is not a failure — the caller renders the
      // organization form and finishes with the credential this carries. Rethrow so the screen
      // can hold it in memory; it must never be toasted or serialised into a URL.
      if (error instanceof AppleRegistrationRequiredError || error instanceof SsoRegistrationRequiredError) {
        setIsLoading(false);
        throw error;
      }
      if (!isUserCanceled(error)) {
        toast({
          title: loginFailureTitle(error),
          description: error instanceof Error ? error.message : 'Unable to sign in with SSO',
          variant: 'destructive',
        });
      }
      setIsLoading(false);
    }
  };

  const logout = useCallback(async () => {
    const { tenantId: storeTenantId, user: currentUser } = useAuthStore.getState();
    const effectiveTenantId =
      storeTenantId || currentUser?.tenantId || currentUser?.organizationId || tenantInfo?.tenantId;

    // In either shell revoke server-side BEFORE clearing local tokens —
    // logoutAsync needs the stored refresh token to send the Refresh-Token header,
    // and the push-token DELETE is an authenticated call.
    if (isMobileShell()) {
      // Only the mobile shell holds an FCM registration.
      try {
        await unregisterNativePush();
      } catch {
        // Best-effort; the backend also prunes tokens on APNs rejections.
      }
    }
    if (isAppShell()) {
      try {
        await authApiClient.logoutAsync(effectiveTenantId);
      } catch {
        // Best-effort revocation; local sign-out proceeds regardless.
      }
    }

    const { logout: storeLogout } = useAuthStore.getState();
    storeLogout();

    // Clear React Query auth cache
    queryClient.removeQueries({ queryKey: authSessionQueryKey });

    if (isBearerAuthMode()) {
      await clearTokens();
    }

    setEmail('');
    setTenantInfo(null);
    setHasDiscoveredTenants(false);
    setIsLoading(false);

    if (isAppShell()) {
      // No browser redirect in the shell — the route guard shows the sign-in screen.
      return;
    }

    if (effectiveTenantId) {
      authApiClient.logout(effectiveTenantId);
    } else {
      // After an explicit logout the user goes straight to the Login tab.
      // replace, not assign: keep the just-signed-out page out of history.
      const sharedHostUrl = runtimeEnv.sharedHostUrl();
      window.location.replace(`${sharedHostUrl}${routes.auth.login}`);
    }
  }, [clearTokens, setEmail, setTenantInfo, setHasDiscoveredTenants, tenantInfo, queryClient]);

  const reset = () => {
    setEmail('');
    setTenantInfo(null);
    setHasDiscoveredTenants(false);
    setIsLoading(false);
  };

  return {
    email,
    tenantInfo,
    hasDiscoveredTenants,
    isLoading,
    isInitialized,
    discoverTenants,
    registerOrganization,
    loginWithSso,
    logout,
    reset,
  };
}

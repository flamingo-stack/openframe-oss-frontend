import { env } from 'next-runtime-env';
import { APP_SCHEME, getStoredTenantHost } from './native-shell';

/** The `process.env` shim `next-runtime-env` injects into the browser. */
interface WindowWithProcessEnv {
  process?: { env?: Record<string, string | undefined> };
}

function getEnvVar(key: string): string | undefined {
  try {
    const value = env(key);
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return value;
  } catch {
    // next-runtime-env's injected shim, when the module-level accessor above threw.
    const injected = typeof window === 'undefined' ? undefined : (window as unknown as WindowWithProcessEnv).process;
    if (injected?.env) {
      return injected.env[key];
    }
    if (typeof process !== 'undefined' && process.env) {
      return process.env[key];
    }
    return undefined;
  }
}

export const runtimeEnv = {
  tenantHostUrl(): string {
    // Native shell: a host learned at login (callback origin, server-resolved
    // from the tenant registry) backs up the build-time value so one binary
    // can serve any tenant.
    return getEnvVar('NEXT_PUBLIC_TENANT_HOST_URL') || getStoredTenantHost() || '';
  },
  /**
   * The build-time tenant pin ONLY — never the host learned at a previous login.
   *
   * Callers deciding which gateway a NEW sign-in belongs to must use this: the stored host is a
   * previous tenant's and is never cleared (not even on logout), so {@link tenantHostUrl} would
   * confidently hand back the wrong origin for a different organization's identity.
   */
  pinnedTenantHostUrl(): string {
    return getEnvVar('NEXT_PUBLIC_TENANT_HOST_URL') || '';
  },
  sharedHostUrl(): string {
    return getEnvVar('NEXT_PUBLIC_SHARED_HOST_URL') || '';
  },
  /**
   * Homebrew cask of this environment's agent build in the `flamingo-stack/openframe` tap
   * (`openframe-client@stage`, `openframe-client@dev`). Unset — self-hosted OSS, prod — is the
   * prod cask.
   */
  brewCask(): string {
    return getEnvVar('NEXT_PUBLIC_BREW_CASK') || 'openframe-client';
  },
  /**
   * OAuth callback scheme for the native shells. Per-env MOBILE builds
   * (stage/dev) override it so side-by-side installs don't fight over one
   * scheme — the value must match the shell's Info.plist / manifest
   * registration for the same env (iOS: OPENFRAME_URL_SCHEME build setting).
   * The desktop shell injects no override: it registers no scheme with the OS,
   * and the default is the one the gateway allow-lists in every environment.
   */
  appScheme(): string {
    return getEnvVar('NEXT_PUBLIC_MOBILE_APP_SCHEME') || APP_SCHEME;
  },
  gtmContainerId(): string | undefined {
    return getEnvVar('NEXT_PUBLIC_GTM_CONTAINER_ID');
  },
  /**
   * The desktop app's PostHog project key and ingestion host. Only the desktop shell injects them, and
   * only on the shared host its binary was built for (`analytics_setting` in `apps/desktop`).
   */
  posthogKey(): string | undefined {
    return getEnvVar('NEXT_PUBLIC_POSTHOG_KEY');
  },
  posthogHost(): string | undefined {
    return getEnvVar('NEXT_PUBLIC_POSTHOG_HOST');
  },
  /** reCAPTCHA Enterprise site key of the edge firewall's signup check (public, per environment). */
  recaptchaSiteKey(): string | undefined {
    return getEnvVar('NEXT_PUBLIC_RECAPTCHA_SITE_KEY');
  },
  appMode(): string {
    const mode = getEnvVar('NEXT_PUBLIC_APP_MODE');
    return mode || 'oss-tenant';
  },
  appType(): string {
    return getEnvVar('NEXT_PUBLIC_APP_TYPE') || 'openframe-dashboard';
  },
  /**
   * The core lib's platform namespace (its `getAppType()`, not exported): `NEXT_PUBLIC_APP_TYPE` as inlined at BUILD
   * time, else `'openmsp'`. Deliberately not `appType()`: the lib's code reads the build-time value with its own
   * default, and what keys its stores (the announcement dismissal cookie) must be matched exactly.
   */
  libPlatform(): string {
    // oxlint-disable-next-line eslint-js/no-restricted-syntax -- this is the reader every other module goes through
    return process.env.NEXT_PUBLIC_APP_TYPE || 'openmsp';
  },
  /**
   * This install's configured address, or '' when none is set. No default here: the
   * fallback (registry URL in production, localhost in development) is the lib's
   * `getDeploymentUrl` rule, applied by `getAppUrl` in `./utils`.
   */
  appUrl(): string {
    return getEnvVar('NEXT_PUBLIC_APP_URL') || '';
  },
  enableDevTicketObserver(): boolean {
    return (getEnvVar('NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER') || 'false') === 'true';
  },
  /**
   * A developer's switch for a local `next dev` run against an environment whose `audit-log` flag is off
   * (`useAuditLogGate` reads it in development builds only). Unset is off.
   */
  auditLogLocalSwitch(): boolean {
    return (getEnvVar('NEXT_PUBLIC_AUDIT_LOG') || 'false') === 'true';
  },
  /** Shows the optional PR Number field on the signup form (dev environments only). */
  prNumberEnabled(): boolean {
    return (getEnvVar('NEXT_PUBLIC_PR_NUMBER_ENABLED') || 'false') === 'true';
  },
  authCheckIntervalMs(): number {
    const raw = getEnvVar('NEXT_PUBLIC_AUTH_CHECK_INTERVAL') || '300000';
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : 300000;
  },
  authLoginUrl(): string {
    return getEnvVar('NEXT_PUBLIC_SHARED_HOST_URL') || '';
  },
  /** Tenant the native shell logs into — baked into the mobile bundle at build time. */
  mobileTenantId(): string {
    return getEnvVar('NEXT_PUBLIC_MOBILE_TENANT_ID') || '';
  },
  /**
   * Which auth screens the mobile shell shows. Anything but `legacy` is the login-only set — no Sign
   * Up tab, no in-app organization setup — so a build that forgets the variable ships the screens
   * App Review accepts. Baked into the mobile bundle by openframe-mobile's `inject-env.mjs`.
   */
  mobileAuthUi(): 'login-only' | 'legacy' {
    return getEnvVar('NEXT_PUBLIC_MOBILE_AUTH_UI') === 'legacy' ? 'legacy' : 'login-only';
  },
};

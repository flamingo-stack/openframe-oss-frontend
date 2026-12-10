/**
 * Finishing a native signup inside the app. A verified identity with no account (an Apple credential, or a
 * browser-flow SSO identity whose ticket the page or the desktop shell holds) gets its organization on the
 * signup screen (`native-sso-signup-section.tsx`) and is signed in with the session that creates.
 */
import { authApiClient, type PendingSsoIdentity } from './auth-api-client';
import {
  type AppleCredential,
  appleErrorMessage,
  persistTenantHost,
  tenantOrigin,
  type TicketSsoSignup,
  trimBase,
} from './native-login';
import { type NativeAuthPlugin, nativeAuthPlugin, type NativeTokens } from './native-shell';
import { collectRegistrationAttribution } from './registration-attribution';
import { runtimeEnv } from './runtime-config';
import { setTokens } from './token-store';

/**
 * A failed native Apple signup, carrying whether Apple's single-use authorization code was
 * consumed. When it was not, the screen can stay up and accept another submit; when it was, the
 * only way forward is a fresh trip through the Apple sheet.
 */
export class AppleRegisterError extends Error {
  readonly credentialSpent: boolean;
  constructor(message: string, credentialSpent: boolean) {
    super(message);
    this.name = 'AppleRegisterError';
    this.credentialSpent = credentialSpent;
  }
}

/**
 * Fully native Apple signup: creates the tenant for a verified Apple identity and signs in with the
 * SAME authorization code in one request. Only reachable after {@link AppleRegistrationRequiredError}.
 *
 * The gateway answers 204 with Access-Token / Refresh-Token headers on success, and
 * 400 {"error": …} otherwise, where the value is a machine code (`account_exists`) for some cases
 * and a human sentence for others — a taken domain arrives as prose, not a code.
 */
export async function appleNativeRegister(options: {
  credential: AppleCredential;
  tenantName: string;
  tenantDomain: string;
}): Promise<void> {
  const plugin = nativeAuthPlugin();
  if (!plugin?.exchangeApple) {
    throw new Error('This app version cannot complete Apple signup. Please update.');
  }
  const base = trimBase(runtimeEnv.sharedHostUrl());
  if (!base) {
    throw new Error('No shared host configured');
  }

  const result = await plugin.exchangeApple({
    url: `${base}/oauth/apple/native-register`,
    body: {
      identityToken: options.credential.identityToken,
      authorizationCode: options.credential.authorizationCode,
      nonce: options.credential.nonce,
      tenantName: options.tenantName,
      tenantDomain: options.tenantDomain,
      ...(options.credential.firstName ? { firstName: options.credential.firstName } : {}),
      ...(options.credential.lastName ? { lastName: options.credential.lastName } : {}),
    },
  });

  if (!result?.accessToken && !result?.refreshToken) {
    // Two legs, and only the second one redeems the authorization code. The gateway creates the
    // tenant first and reports its failures (a taken domain, `account_exists`) as 400 with a body;
    // the code is still unspent then, so the caller can let the user correct the domain and
    // resubmit rather than sending them back through the Apple sheet. Anything else — the exchange
    // leg, or a transport failure with no status — is treated as spent, which is the safe default.
    throw new AppleRegisterError(
      appleErrorMessage("Couldn't finish creating your organization. Please try again.", result?.body),
      result?.status !== 400,
    );
  }

  await setTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });

  // The tenant was created from `tenantDomain` in this same request, so unlike the exchange the
  // gateway host is known here. Every other native path persists it; without this the app lands on
  // the dashboard with no tenant host and resolves API calls relative to capacitor://localhost.
  const learnedHost = new URL(tenantOrigin(options.tenantDomain)).origin;
  await persistTenantHost(plugin, learnedHost);
}

const SIGNUP_FAILED_MESSAGE = 'Could not finish creating your organization. Please try again.';

/** Who a browser-flow signup is for, or null when its ticket is no longer good (expired, or none held). */
export async function pendingSignupIdentity(pending: TicketSsoSignup): Promise<PendingSsoIdentity | null> {
  if (pending.kind === 'shell') {
    try {
      const identity = await nativeAuthPlugin()?.pendingSignup?.();
      return identity?.email ? identity : null;
    } catch {
      return null;
    }
  }
  const res = await authApiClient.pendingSsoIdentityByTicket(pending.ticket);
  return res.ok && res.data?.email ? res.data : null;
}

/**
 * Finishes a browser-flow SSO signup from inside the app.
 *
 * The organization details are POSTed with the ticket that names the pending identity, and the
 * server answers with a devTicket, redeemed at the same `/oauth/dev-exchange` a login uses. On
 * desktop the shell does both, its ticket never in the page. The tenant host comes from the domain
 * just submitted, exactly as it does for the native Apple signup.
 */
export async function completeNativeSsoSignup(options: {
  pending: TicketSsoSignup;
  tenantName: string;
  tenantDomain: string;
}): Promise<void> {
  const plugin = nativeAuthPlugin();
  if (!plugin) {
    throw new Error('Native auth plugin unavailable');
  }
  const { pending, tenantName, tenantDomain } = options;

  const tokens =
    pending.kind === 'shell'
      ? await completeSignupInShell(plugin, { tenantName, tenantDomain })
      : await completeSignupByTicket(plugin, { ticket: pending.ticket, tenantName, tenantDomain });

  await setTokens(tokens);
  await persistTenantHost(plugin, new URL(tenantOrigin(tenantDomain)).origin);
}

async function completeSignupInShell(
  plugin: NativeAuthPlugin,
  organization: { tenantName: string; tenantDomain: string },
): Promise<NativeTokens> {
  if (!plugin.completeSignup) {
    throw new Error('Native auth plugin unavailable');
  }
  try {
    const { accessToken } = await plugin.completeSignup({
      ...organization,
      attribution: collectRegistrationAttribution(),
    });
    return { accessToken };
  } catch (error) {
    // The gateway's own sentence for a 400 ("This domain is already in use…"), correctable in the
    // form; the shell rejects with null when there is none.
    throw new Error((typeof error === 'string' && error) || SIGNUP_FAILED_MESSAGE);
  }
}

async function completeSignupByTicket(
  plugin: NativeAuthPlugin,
  payload: { ticket: string; tenantName: string; tenantDomain: string },
): Promise<NativeTokens> {
  const res = await authApiClient.completeSsoRegistrationByTicket(payload);
  const body = res.data as { devTicket?: string; error?: string } | undefined;
  if (!res.ok || !body?.devTicket) {
    // A 400 carries the actual reason ("This domain is already in use…") and is correctable in the
    // form; `requestPublic` only synthesises a status line, so read the body before falling back.
    throw new Error((typeof body?.error === 'string' && body.error) || SIGNUP_FAILED_MESSAGE);
  }
  const devTicket = body.devTicket;

  const exchangeBase = trimBase(runtimeEnv.sharedHostUrl());
  const tokens = await plugin.exchangeTicket?.({
    url: `${exchangeBase}/oauth/dev-exchange?ticket=${encodeURIComponent(devTicket)}`,
  });
  if (!tokens?.accessToken && !tokens?.refreshToken) {
    throw new Error('Ticket exchange returned no tokens');
  }
  return tokens;
}

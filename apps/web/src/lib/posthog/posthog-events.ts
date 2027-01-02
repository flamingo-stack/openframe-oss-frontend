/**
 * Signup-funnel analytics for the paid-ads journey (landing → auth → signup →
 * dashboard).
 *
 * On the web PostHog is loaded via GTM — the web never loads the bundled
 * `posthog-js`, which only the desktop app runs (`desktop-posthog.ts`, events
 * only, never on `window.posthog`). Funnel events go to the GTM `dataLayer`; GTM
 * routes them to PostHog / GA / ads / HubSpot. The cross-domain session handoff
 * reads the GTM-loaded `window.posthog` instance directly (same as the marketing hub).
 *
 * GTM must have triggers mapping these dataLayer events to PostHog tags:
 * `signup_started`, `signup_completed`, `identify`.
 */

import { type AppLink, appLinkPage } from '@flamingo-stack/openframe-frontend-core/app-links';
import { detectVisitorOs } from '@flamingo-stack/openframe-frontend-core/utils';
import { clientBundleVersion } from '@/lib/client-identity';
import { isAppShell, isDesktopShell } from '@/lib/platform';
import { captureDesktopEvent } from '@/lib/posthog/desktop-posthog';

/** dataLayer event names for the signup funnel. */
export const FUNNEL_EVENTS = {
  SIGNUP_STARTED: 'signup_started',
  SIGNUP_COMPLETED: 'signup_completed',
  IDENTIFY: 'identify',
} as const;

/** Fire-and-forget dataLayer push. Never throws into the auth flow. */
function pushDataLayer(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    const w = window as unknown as { dataLayer?: Array<Record<string, unknown>> };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push(payload);
  } catch {
    // Analytics is best-effort — never break signup.
  }
}

/** PostHog event for a tap on Sign in on the "Sign in required" overlay. */
export const SIGN_IN_REQUIRED_CLICK_EVENT = 'sign_in_required_click';

export interface SignInRequiredClick {
  app_mode: string;
  shell: string;
  /** Where the tap navigates; null when the auth host is not configured. */
  target_url: string | null;
  /** True when there was nowhere to navigate and the overlay showed an error instead. */
  fallback: boolean;
}

/**
 * Capture on the GTM-loaded `window.posthog` directly rather than through the dataLayer: it needs no GTM trigger,
 * and `sendBeacon` lets the event survive a navigation the same tap starts. False while the SDK has not loaded.
 *
 * Best-effort and silent, and a no-op in the native shells, whose store privacy labels these events are not part of.
 */
function captureDirect(event: string, properties: object): boolean {
  if (typeof window === 'undefined' || isAppShell()) return false;
  try {
    const posthog = (window as unknown as { posthog?: { capture?: unknown } }).posthog;
    if (typeof posthog?.capture !== 'function') return false;
    (posthog.capture as (name: string, props: object, options: object) => void)(event, properties, {
      transport: 'sendBeacon',
    });
    return true;
  } catch {
    // Analytics is best-effort: it never breaks the page it reports on.
    return false;
  }
}

/**
 * Record a tap on the "Sign in required" overlay, so a "Sign in does nothing" report can be
 * checked against what the tap did.
 */
export function captureSignInRequiredClick(properties: SignInRequiredClick): void {
  captureDirect(SIGN_IN_REQUIRED_CLICK_EVENT, properties);
}

/** PostHog events of the paywall, in the order a customer meets them. */
export const PAYWALL_EVENTS = {
  OPENED: 'paywall_opened',
  PAY_CLICKED: 'paywall_pay_clicked',
  NOT_READY_OPENED: 'paywall_not_ready_opened',
  FEEDBACK_SENT: 'paywall_feedback_sent',
} as const;

/** Where the paywall was and what it showed. Never the text of an answer: that goes to HubSpot only. */
export interface PaywallEventProperties {
  /** The lock screen, or the Activate Subscription modal on the billing page. */
  surface: 'lock_screen' | 'modal';
  subscription_status: string;
  plan?: 'monthly' | 'annual';
  /** Due today, in USD. */
  amount_usd?: number;
}

export function capturePaywallEvent(
  event: (typeof PAYWALL_EVENTS)[keyof typeof PAYWALL_EVENTS],
  properties: PaywallEventProperties,
): void {
  captureDirect(event, properties);
}

export type AppLinkResult = 'opened' | 'refused' | 'other_workspace';

/**
 * Record that an open link was followed: the page it opens and where it was clicked, never what it carried. The hub's
 * launch page reports where it sent people, under the same name. Not from the phone app: its store privacy labels do
 * not cover product events.
 */
export function trackAppLinkOpened(link: AppLink, result: AppLinkResult): void {
  const page = appLinkPage(link);
  const properties = { page, source: link.source, system: detectVisitorOs(navigator.userAgent), result };
  if (isDesktopShell()) captureDesktopEvent('app_link_opened', properties);
  else captureDirect('app_link_opened', { ...properties, app_version: clientBundleVersion() });
}

/** How long a page that has just opened waits for GTM to load PostHog. */
const SDK_WAIT_MS = 30_000;
const SDK_RETRY_MS = 1_000;

/**
 * Record that the paywall opened. It is often the first page of a visit, drawn before GTM has loaded PostHog, so it
 * waits for the SDK. Returns the way to stop waiting.
 */
export function capturePaywallOpened(properties: PaywallEventProperties): () => void {
  if (typeof window === 'undefined' || isAppShell()) return () => undefined;
  if (captureDirect(PAYWALL_EVENTS.OPENED, properties)) return () => undefined;
  let waited = 0;
  const timer = setInterval(() => {
    waited += SDK_RETRY_MS;
    if (captureDirect(PAYWALL_EVENTS.OPENED, properties) || waited >= SDK_WAIT_MS) clearInterval(timer);
  }, SDK_RETRY_MS);
  return () => clearInterval(timer);
}

/** Signup form rendered / first interaction. */
export function pushSignupStarted(): void {
  pushDataLayer({ event: FUNNEL_EVENTS.SIGNUP_STARTED });
}

/**
 * Signup succeeded. `userId` is the OpenFrame `user.id` (from `/me`) — the id
 * the backend keys HubSpot on — so PostHog and CRM line up.
 */
export function pushSignupCompleted(userId: string, email?: string): void {
  pushDataLayer({ event: FUNNEL_EVENTS.SIGNUP_COMPLETED, user_id: userId, ...(email ? { email } : {}) });
}

/**
 * Tie the anonymous session to the person (GTM → PostHog + HubSpot identify, both keyed on `email`).
 * No `userId` on the auth host: the account does not exist there yet.
 */
export function pushIdentify({ userId, email }: { userId?: string; email?: string }): void {
  pushDataLayer({ event: FUNNEL_EVENTS.IDENTIFY, ...(userId ? { user_id: userId } : {}), ...(email ? { email } : {}) });
}

const PENDING_SIGNUP_KEY = 'posthog:pending_signup';

/**
 * Mark that the server just confirmed a registration, so `signup_completed`
 * fires once — when the authenticated session (carrying the user id) resolves.
 * Registration has no synchronous point where BOTH "server confirmed" and the
 * OpenFrame `user.id` are available (email flow goes register → login →
 * dashboard; SSO leaves the page for OAuth), so we defer the event to the first
 * identified session and gate it on this marker to avoid firing on plain logins.
 * Set it on EVERY signup path: email + Google/Microsoft SSO.
 */
export function markPendingSignup(): void {
  try {
    sessionStorage.setItem(PENDING_SIGNUP_KEY, '1');
  } catch {
    // Best-effort — no marker just means the event doesn't fire.
  }
}

/** Read-and-clear the pending-signup marker. Returns true at most once per signup. */
export function consumePendingSignup(): boolean {
  try {
    if (sessionStorage.getItem(PENDING_SIGNUP_KEY) === '1') {
      sessionStorage.removeItem(PENDING_SIGNUP_KEY);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Append the live PostHog `distinct_id` + `session_id` (read from the GTM-loaded
 * `window.posthog`) to a cross-domain URL as a `#…` hash handoff, so the SaaS
 * auth-host → tenant-dashboard-host redirect continues the SAME session
 * recording instead of starting a new one. No-op when PostHog isn't loaded. Uses
 * the hash fragment (not query) to keep the ids off the server and out of logs.
 * See posthog.com/tutorials/cross-domain-tracking.
 */
export function appendPosthogHandoff(url: string): string {
  try {
    const ph = (typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>).posthog : undefined) as
      Record<string, unknown> | undefined;
    const getDistinctId = ph?.get_distinct_id;
    const getSessionId = ph?.get_session_id;
    const distinctId = typeof getDistinctId === 'function' ? (getDistinctId as () => string)() : undefined;
    const sessionId = typeof getSessionId === 'function' ? (getSessionId as () => string)() : undefined;
    if (!distinctId && !sessionId) return url;

    const base = typeof window !== 'undefined' ? window.location.origin : undefined;
    const parsed = new URL(url, base);
    const params = new URLSearchParams();
    if (distinctId) params.set('distinct_id', distinctId);
    if (sessionId) params.set('session_id', sessionId);
    parsed.hash = params.toString();
    return parsed.toString();
  } catch {
    return url;
  }
}

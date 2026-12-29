/**
 * Centralized API Client Configuration
 * Handles both cookie-based and header-based authentication automatically
 */

interface ApiRequestOptions extends Omit<RequestInit, 'headers'> {
  headers?: Record<string, string>;
  skipAuth?: boolean;
  /**
   * Issue the request without waiting for either bootstrap latch — the session
   * one (`session-ready.ts`) or the subscription one (`subscription-gate.ts`).
   *
   * ONLY for the two calls that establish those answers in the first place:
   * `/me` and the feature-flags query. Anything else would fetch before `/me`
   * has answered, or during server rendering where there is no user at all —
   * and the feature-flags query is what tells the subscription guard whether to
   * ask at all, so gating it on the guard's answer would deadlock both.
   * The one other: a public endpoint read by a page outside the app (the
   * installer page's `/api/installer/file/{token}/info`), where no session and
   * no subscription guard exist to answer.
   */
  skipSessionGate?: boolean;
  /**
   * Ceiling on this request, in ms. `0` disables it. Defaults to
   * {@link REQUEST_TIMEOUT_MS}.
   */
  timeoutMs?: number;
}

/**
 * How long a single request may run before it is aborted as failed.
 *
 * `fetch` has no timeout of its own, and neither React Query nor Relay adds one:
 * a connection the server accepts and then never answers on stays pending for as
 * long as the OS keeps the socket — minutes, or until the tab is closed. Every
 * loading state in the app is downstream of a request settling, so "never
 * settles" surfaces as a skeleton that never resolves, with no error, no retry
 * and nothing in the console. That failure mode is not hypothetical here: it is
 * the same shape as the chrome skeleton that outlived its own cause, and it can
 * appear behind ANY spinner in the app rather than one specific one.
 *
 * A timeout converts it into an ordinary failed request — which every caller
 * already handles, because that is the same path a 500 takes: React Query
 * retries and then reports an error, Relay's observable errors into the nearest
 * boundary, and `useToast` says so.
 *
 * 30s is chosen to sit above the slowest healthy request here (the wide Fleet and
 * device queries) and well below a user's patience. Long-running transfers do NOT
 * ride this client — uploads and attachment downloads use raw `fetch`, and
 * MeshCentral streams over WebSockets with its own per-operation timeouts — so
 * this ceiling never truncates one.
 */
export const REQUEST_TIMEOUT_MS = 30_000;

/** What `error` says when the answer carries no reason of its own (a proxy's page, an empty body). */
export const requestFailedMessage = (status: number) => `Request failed with status ${status}`;

interface ApiResponse<T = unknown> {
  data?: T;
  headers?: Headers;
  error?: string;
  status: number;
  ok: boolean;
}

/**
 * What a request answers when its 401 could not be resolved because the refresh
 * itself failed — an auth-server 5xx, a WAF 403, a dropped link, our timeout, or
 * the between-cycle backoff (`token-refresh-manager.ts`). The session may be
 * fine; the auth service is not. `use-auth-session.ts` keys its retry policy on
 * it: the refresh has already made its attempts, so `/me` must not add its own.
 */
export const AUTH_UNAVAILABLE_MESSAGE = 'Authentication temporarily unavailable';

import { noteAccessRefused, permissionDeniedMessage } from './access';
import { clientIdentityHeaders } from './client-identity';
import { BailoutToClientRenderError } from './client-render-bailout';
import { isOnline } from './connectivity';
import { forceLogout } from './force-logout';
import { graphqlPath } from './graphql-router';
import { runtimeEnv } from './runtime-config';
import {
  isSessionGone,
  isTenantMismatch,
  markSessionPaused,
  noteGatewayResponse,
  SESSION_GONE_MESSAGE,
  SESSION_GONE_STATUS,
} from './session-health';
import { waitForSessionReady } from './session-ready';
import { waitForSubscriptionGate } from './subscription-gate';
import { refreshTokens } from './token-refresh-manager';
import { getAccessTokenSync, getTokenEpoch, isBearerAuthMode } from './token-store';
import {
  isUpdateRequired,
  noteUpgradeRequired,
  UPDATE_REQUIRED_MESSAGE,
  UPGRADE_REQUIRED_STATUS,
} from './version-check';

/**
 * The 426 as every caller sees it. Answered locally once the gateway has said it
 * once, so no retry policy — react-query's, or a caller's own loop — can put the
 * request on the wire again: it cannot succeed until the app is updated.
 */
function updateRequiredResponse<T>(): ApiResponse<T> {
  return { error: UPDATE_REQUIRED_MESSAGE, status: UPGRADE_REQUIRED_STATUS, ok: false };
}

/**
 * The 410 as every caller sees it, answered locally once the gateway has said it
 * once: a deleted tenant answers every path the same way, so nothing is gained by
 * asking again.
 */
function sessionGoneResponse<T>(): ApiResponse<T> {
  return { error: SESSION_GONE_MESSAGE, status: SESSION_GONE_STATUS, ok: false };
}

/**
 * Whether a request goes to the tenant gateway — the only host whose answers say
 * anything about the session. `external()` can point anywhere.
 */
function isGatewayUrl(url: string): boolean {
  if (!/^https?:\/\//.test(url)) return true;
  try {
    const gateway = runtimeEnv.tenantHostUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
    return !!gateway && new URL(url).origin === new URL(gateway).origin;
  } catch {
    return false;
  }
}

/** `/tools/{toolId}/*` on the gateway, relative or absolute (the Fleet client sends the latter). */
const TOOL_PROXY_PATH = /^(?:https?:\/\/[^/]+)?\/tools\//;

const ME_PATH = '/api/me';

/**
 * A REST 403 from a permission check: `{ code: 'FORBIDDEN', message, timestamp, permission }`, `permission` only when
 * one catalogue permission applies. `null` for any other 403 (a WAF block, a grant refusal, which carries `reason`).
 */
function readRefusal(body: unknown): { permission: string | null } | null {
  const refusal = body as { code?: unknown; permission?: unknown } | null | undefined;
  const permission = typeof refusal?.permission === 'string' && refusal.permission ? refusal.permission : null;
  if (refusal?.code !== 'FORBIDDEN' && !permission) return null;
  return { permission };
}

class ApiClient {
  /**
   * Get authentication headers based on current configuration
   */
  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};

    // In bearer mode (dev-ticket web or native shell), attach the stored token
    if (isBearerAuthMode()) {
      const accessToken = getAccessTokenSync();
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
    }

    return headers;
  }

  /**
   * Build full URL from path
   */
  private buildUrl(path: string): string {
    // Absolute URLs pass through
    if (path.startsWith('http://') || path.startsWith('https://')) return path;

    const tenantHost = runtimeEnv.tenantHostUrl();

    const cleanPath = graphqlPath(path.startsWith('/') ? path : `/${path}`);
    if (tenantHost) return `${tenantHost}${cleanPath}`;

    // Default: use relative path (no host)
    return cleanPath;
  }

  /**
   * Force logout the user using unified logout utility
   */
  private async forceLogout(): Promise<void> {
    await forceLogout({
      reason: 'API Client - Authentication failure',
    });
  }

  /**
   * Make an authenticated API request
   */
  async request<T = unknown>(
    path: string,
    options: ApiRequestOptions = {},
    isRetry: boolean = false,
  ): Promise<ApiResponse<T>> {
    return this.send<T>(path, options, isRetry, false);
  }

  /** A request answered with bytes (a PDF): `data` is the body as a Blob, with the response's headers. */
  requestBlob(path: string, options: ApiRequestOptions): Promise<ApiResponse<Blob>> {
    return this.send<Blob>(path, options, false, true);
  }

  private async send<T>(
    path: string,
    options: ApiRequestOptions,
    isRetry: boolean,
    readBlob: boolean,
  ): Promise<ApiResponse<T>> {
    const {
      skipAuth = false,
      skipSessionGate = false,
      timeoutMs = REQUEST_TIMEOUT_MS,
      headers = {},
      ...fetchOptions
    } = options;

    // Nothing goes out during a server render: the Node process has no user session, so the gateway would refuse it. Only
    // a suspending query (`useSuspenseQuery`) asks there; the throw settles its boundary, the server sends the page's own
    // loading form and the browser reads. Relay's network layer does the same.
    if (typeof window === 'undefined') throw new BailoutToClientRenderError();

    const url = this.buildUrl(path);
    const toGateway = isGatewayUrl(url);

    if (isUpdateRequired()) return updateRequiredResponse<T>();
    if (toGateway && isSessionGone()) return sessionGoneResponse<T>();

    // App data waits for the session; the bootstrap pair opts out. Retries keep
    // whatever the first attempt decided (the latch is already open by then).
    if (!skipSessionGate && !isRetry) {
      await waitForSessionReady();
      // ...and then for the subscription answer. Most of the app's GraphQL
      // traffic still goes out through here rather than through Relay (customers,
      // devices, logs, tickets, monitoring, dashboard), so gating only the Relay
      // network layer left the larger half of the requests firing into a locked
      // workspace. See `subscription-gate.ts`.
      await waitForSubscriptionGate();
      // A 426 or a 410 may have landed while this request was parked on the gates.
      if (isUpdateRequired()) return updateRequiredResponse<T>();
      if (toGateway && isSessionGone()) return sessionGoneResponse<T>();
    }

    // Build headers
    const requestHeaders: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...clientIdentityHeaders(),
      ...headers, // Custom headers from caller
    };

    // Add auth headers unless explicitly skipped
    if (!skipAuth) {
      Object.assign(requestHeaders, this.getAuthHeaders());
    }

    // Captured BEFORE the request goes out: a 401 that comes back after the
    // credential has already rotated needs a retry, not another rotation.
    const sentAtEpoch = getTokenEpoch();

    // Own controller rather than `AbortSignal.timeout()`, for two reasons: a
    // caller-supplied signal still has to be honored (chained below), and the
    // `timedOut` flag is what lets the catch tell a timeout apart from a
    // deliberate cancellation — they abort identically but mean opposite things
    // to the caller.
    const timeoutController = timeoutMs > 0 ? new AbortController() : undefined;
    let timedOut = false;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

    if (timeoutController) {
      timeoutTimer = setTimeout(() => {
        timedOut = true;
        timeoutController.abort();
      }, timeoutMs);

      const callerSignal = fetchOptions.signal;
      if (callerSignal) {
        if (callerSignal.aborted) timeoutController.abort();
        else callerSignal.addEventListener('abort', () => timeoutController.abort(), { once: true });
      }
    }

    try {
      // Built again rather than reusing `url`: a GraphQL path follows the
      // `graphql-router` flag (`graphqlPath`), which may answer while this
      // request is parked on the gates above. Only the path can change.
      const response = await fetch(this.buildUrl(path), {
        ...fetchOptions,
        headers: requestHeaders,
        credentials: 'include', // Always include cookies for cookie-based auth
        signal: timeoutController?.signal ?? fetchOptions.signal,
      });

      // Before the 401 branch on principle: a too-old bundle says nothing about
      // the session, and must never reach refresh or logout.
      if (await noteUpgradeRequired(response)) return updateRequiredResponse<T>();
      if (toGateway && noteGatewayResponse(response)) return sessionGoneResponse<T>();

      // Handle 401 Unauthorized - attempt token refresh ONLY ONCE
      if (response.status === 401 && !skipAuth && !isRetry) {
        // Check if on auth page - skip refresh/logout to prevent loops
        const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
        const isAuthPage = currentPath.startsWith('/auth');

        if (isAuthPage) {
          return {
            data: undefined,
            error: 'Unauthorized',
            status: 401,
            ok: false,
          };
        }

        // No local queue: `refreshTokens` is already single-flight, so a
        // concurrent 401 joins the in-flight rotation instead of starting one,
        // and a 401 that lands after it finished short-circuits on `sentAtEpoch`
        // to a plain retry. Parking these in an ApiClient-owned queue meant only
        // an ApiClient-driven refresh could release them — when the rotation was
        // started by Relay, the embed auth adapter, auth-api-client or the MeshCentral
        // socket (all sharing this same flag), nothing drained the queue and the
        // caller's promise never settled, hanging its react-query `queryFn`.
        const outcome = await refreshTokens(sentAtEpoch);

        if (outcome === 'refreshed') {
          return this.send<T>(path, options, true, readBlob);
        }

        // A refresh that failed for a reason unrelated to the credential (5xx,
        // WAF 403, dropped link, timeout) is not a rejected session: fail THIS
        // request and leave the session alone. Mirrors `relay/environment.ts` —
        // both halves of the data layer have to agree.
        if (outcome === 'transient') {
          markSessionPaused('transient');
          return { error: isOnline() ? AUTH_UNAVAILABLE_MESSAGE : 'Offline', status: 0, ok: false };
        }

        await this.forceLogout();

        return {
          error: 'Authentication failed - please login again',
          status: 401,
          ok: false,
        };
      }

      // A token the refresh just issued was refused: nothing in-process can fix
      // that, so background polling stops until the session is re-validated. Not
      // for the tool proxies: a 401 there is the tool's own answer (Fleet's
      // "missing tenant"), past the gateway's JWT check, and says nothing about
      // the session.
      if (response.status === 401 && isRetry && !skipAuth && toGateway && !TOOL_PROXY_PATH.test(url)) {
        markSessionPaused('rejected');
      }

      const shouldReadBlob = response.ok && readBlob;
      if (shouldReadBlob) {
        return {
          data: (await response.blob()) as T,
          headers: response.headers,
          status: response.status,
          ok: true,
        };
      }

      // Parse response
      let data: T | undefined;
      const contentType = response.headers.get('content-type');

      const shouldParseJson =
        contentType?.includes('application/json') === true || (readBlob && contentType?.includes('+json') === true);
      if (shouldParseJson) {
        try {
          data = await response.json();
        } catch (error) {
          console.error('[API Client] Failed to parse JSON response:', error);
        }
      }

      // Extract error message from response body if available
      let errorMessage: string | undefined;
      if (!response.ok) {
        const errorData = data as { message?: string; error?: string; detail?: string } | undefined;
        errorMessage =
          errorData?.message || errorData?.error || errorData?.detail || requestFailedMessage(response.status);
      }

      // A refused permission check (RBAC): the message names the permission the backend did, and the session asks
      // `/me` again (`noteAccessRefused`). Never a sign-out: only `/me` decides that. Not for `/me` itself, whose own
      // 403 would only ask it again, nor for the tool proxies, whose 403 is the tool's. The gateway refuses another
      // tenant's session on every path, the tool proxies too, and `/me` then answers that nobody is signed in here.
      if (response.status === 403 && toGateway && path !== ME_PATH) {
        const refusal = TOOL_PROXY_PATH.test(url) ? null : readRefusal(data);
        if (refusal?.permission) errorMessage = permissionDeniedMessage(refusal.permission);
        if (refusal || isTenantMismatch(response.status, data)) noteAccessRefused(refusal?.permission ?? null);
      }

      return {
        data,
        error: errorMessage,
        status: response.status,
        ok: response.ok,
      };
    } catch (error) {
      // Aborted requests should never trigger auth refresh or logout
      if (error instanceof DOMException && error.name === 'AbortError') {
        // Our own ceiling fired: report it as the failure it is, so the caller
        // shows an error and React Query retries. A caller-driven cancellation
        // keeps the quieter message — nobody is waiting on it.
        return {
          error: timedOut ? `Request timed out after ${timeoutMs}ms` : 'Request aborted',
          status: 0,
          ok: false,
        };
      }

      return {
        error: error instanceof Error ? error.message : 'Network error',
        status: 0,
        ok: false,
      };
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
    }
  }

  /**
   * Convenience methods for common HTTP methods
   */
  async get<T = unknown>(path: string, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'GET' });
  }

  async post<T = unknown>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async put<T = unknown>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async patch<T = unknown>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async delete<T = unknown>(path: string, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'DELETE' });
  }

  /**
   * Special method for requests to external APIs (non-base URL)
   */
  async external<T = unknown>(url: string, options: ApiRequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>(url, options);
  }

  me<T = unknown>() {
    // Bootstrap call: this is what opens the session latch.
    return this.request<T>(ME_PATH, { skipSessionGate: true });
  }
}

// Create singleton instance
const apiClient = new ApiClient();

// Export instance and class
export { apiClient, ApiClient };
export type { ApiResponse, ApiRequestOptions };

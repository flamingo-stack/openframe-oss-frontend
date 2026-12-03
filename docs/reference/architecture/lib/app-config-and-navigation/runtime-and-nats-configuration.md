# Runtime And Nats Configuration

The Runtime And Nats Configuration module centralizes browser and native-shell runtime configuration, then adapts that configuration into the application’s NATS WebSocket connection contract. It supplies the current tenant origin, authentication state, user identity, bearer-aware WebSocket URL, URL revision, and reconnect policy to the shared NATS provider.

The module has two source files:

- [`nats-app-config.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/nats/nats-app-config.tsx) defines the application-facing NATS configuration context and reconnect decisions.
- [`runtime-config.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/runtime-config.ts) defines the runtime environment accessor and its browser, server, and native-shell fallbacks.

## Responsibilities

Runtime And Nats Configuration has four closely related responsibilities:

1. **Resolve the service origin.** It selects the configured tenant host and falls back to the browser origin when no tenant host is configured.
2. **Build connection-ready NATS configuration.** It converts authentication and tenant state into a WebSocket URL, a revision key, and provider callbacks.
3. **Keep bearer URLs current.** In bearer-authentication mode, token changes cause the configuration to be observed again and force the shared provider to acquire a URL containing the current token.
4. **Control reconnect pressure.** It checks session health before repeated dialing, pauses or terminates reconnect attempts when appropriate, and performs a rate-limited token refresh for a live session whose NATS connection continues to fail.

## Architecture Overview

The application-specific provider sits between runtime configuration and the shared NATS provider. Runtime environment values determine the base origin, while authentication and token stores determine whether a connection can be created and which bearer belongs in its URL.

```mermaid
flowchart LR
    RuntimeEnv["Runtime environment"] --> ConfigState["Nats app configuration state"]
    AuthStore["Auth store"] --> ConfigState
    TokenStore["Token store"] --> ConfigState
    ConfigState --> AppContext["NatsAppConfig context"]
    AppContext --> NatsProvider["Shared NATS provider"]
    NatsProvider --> WebSocket["NATS WebSocket connection"]
    SessionHealth["Session health"] --> Reconnect["Reconnect decision"]
    ApiClient["API client"] --> Reconnect
    TokenRefresh["Token refresh"] --> Reconnect
    Reconnect --> NatsProvider
```

The module does not own the NATS transport, subscription lifecycle, or message handling. Those concerns remain in the shared NATS implementation. This module supplies application policy and connection inputs to that implementation.

## Core Contract: `NatsAppConfig`

`NatsAppConfig` is the context value consumed by the application’s NATS provider. It contains:

| Field | Purpose |
| --- | --- |
| `getWsUrl` | Lazily returns the current NATS WebSocket URL, or `null` when the application cannot establish a user connection. |
| `onBeforeReconnect` | Applies session-health and token-refresh policy before a reconnect attempt. |
| `urlRevision` | Changes when connection identity or URL inputs change, allowing the provider to reacquire the connection. |
| `isAuthenticated` | Reflects authentication state from the application auth store. |
| `userId` | Identifies the authenticated user, or `null` when there is no user. |

`NatsAppConfigProvider` computes this value and exposes it through `useNatsAppConfig`. The hook deliberately throws when used outside the provider, making an incorrectly mounted NATS consumer fail immediately instead of silently operating without connection configuration.

## Connection URL Construction

`getApiBaseUrl` resolves the API and NATS origin once for the provider state:

1. Read `runtimeEnv.tenantHostUrl()`.
2. If no runtime tenant host exists in a browser, use `window.location.origin`.
3. Otherwise return `null`.

`getWsUrl` then requires all of the following:

- the user is authenticated;
- a user ID is present;
- an API base URL is available; and
- when bearer mode is enabled, an access token is available.

When those prerequisites are satisfied, it calls `buildNatsWsUrl` from the OpenFrame frontend core library with the following application-specific options:

| Option | Value |
| --- | --- |
| Base URL | Resolved tenant host or browser origin |
| `token` | Current access token in bearer mode; otherwise omitted |
| `includeAuthParam` | Whether bearer mode is active |
| `source` | `dashboard` |

A missing prerequisite returns `null`, allowing the shared provider to avoid dialing an unauthenticated or incomplete connection.

```mermaid
flowchart TD
    Start["Request WebSocket URL"] --> Authenticated{"Authenticated and user identified?"}
    Authenticated -->|"No"| NoUrl["Return null"]
    Authenticated -->|"Yes"| BaseUrl{"Base URL available?"}
    BaseUrl -->|"No"| NoUrl
    BaseUrl -->|"Yes"| BearerMode{"Bearer mode enabled?"}
    BearerMode -->|"No"| BuildUrl["Build dashboard NATS URL"]
    BearerMode -->|"Yes"| TokenAvailable{"Access token available?"}
    TokenAvailable -->|"No"| NoUrl
    TokenAvailable -->|"Yes"| BuildUrl
    BuildUrl --> ReturnUrl["Return WebSocket URL"]
```

## Token Synchronization and URL Revisions

Bearer mode has a subtle timing requirement. The NATS library can request a fresh URL immediately after `onBeforeReconnect` resolves, before React has rendered a new context value. For that reason, `getWsUrl` reads the token directly from the token store rather than closing over the token returned by React state.

The provider observes token changes through two mechanisms:

- a browser `storage` event for a token rotation performed in another tab;
- the token store’s own subscription for changes in the current tab, including native-token changes that do not use `localStorage`.

`useSyncExternalStore` supplies the observed bearer and a server snapshot of `null`. The observed value contributes to `urlRevision`, together with authentication state, user ID, base URL, and bearer-mode state. A revision change tells the shared provider that the connection identity or URL has changed and that it should reacquire the connection.

```mermaid
sequenceDiagram
    participant Auth as Auth or token store
    participant Config as NatsAppConfig provider
    participant Provider as Shared NATS provider
    participant Socket as NATS WebSocket
    Auth->>Config: Token or identity changes
    Config->>Config: Update external-store snapshot and urlRevision
    Config->>Provider: Expose revised connection configuration
    Provider->>Config: Request getWsUrl()
    Config->>Auth: Read current token synchronously
    Config-->>Provider: Return URL with current bearer
    Provider->>Socket: Acquire or replace connection
```

## Reconnect Policy

`decideReconnect` is the `onBeforeReconnect` callback. It returns one of the shared NATS reconnect verdicts: `terminal`, `pause`, or `continue`.

The decision order is intentional:

1. **Terminal session:** If `isSessionGone()` reports that the session or tenant is gone, return `terminal`. The provider should stop trying to reconnect.
2. **Already paused rejected session:** If the session is paused for `rejected`, return `continue`. The connection’s own auto-pause behavior bounds the attempt, while avoiding another authentication-driven refresh cycle.
3. **Session check:** Call `apiClient.me()`. If the request fails without a usable response, return `continue` and let the connection policy proceed.
4. **Session disappears during the check:** Re-evaluate `isSessionGone()` and return `terminal` if necessary.
5. **Rejected session:** If the response status is `401`, return `pause`.
6. **Repeated dial failures with a live session:** When the response is successful and consecutive NATS failures reach `NATS_DEFAULTS.PAUSE_AFTER_FAILURES`, attempt one forced token refresh within the cooldown window, then return `pause`.
7. **Normal reconnect:** Return `continue` when none of the preceding conditions applies.

```mermaid
flowchart TD
    Reconnect["Reconnect requested"] --> Gone{"Session is gone?"}
    Gone -->|"Yes"| Terminal["Return terminal"]
    Gone -->|"No"| Paused{"Paused as rejected?"}
    Paused -->|"Yes"| ContinuePaused["Return continue"]
    Paused -->|"No"| Me["Call apiClient.me()"]
    Me --> Response{"Usable response?"}
    Response -->|"No"| Continue["Return continue"]
    Response -->|"Yes"| GoneAgain{"Session is now gone?"}
    GoneAgain -->|"Yes"| Terminal
    GoneAgain -->|"No"| Unauthorized{"Status is 401?"}
    Unauthorized -->|"Yes"| Pause["Return pause"]
    Unauthorized -->|"No"| Threshold{"Live session and failure threshold reached?"}
    Threshold -->|"No"| Continue
    Threshold -->|"Yes"| Refresh["Rate-limited forced token refresh"]
    Refresh --> FinalPause["Return pause"]
```

### Forced Refresh Cooldown

The forced refresh cooldown is 30 minutes. It prevents a token rotation from creating a new bearer URL that immediately repeats the same failing dial and triggers another rotation. Each accepted rotation retires the previous refresh token, so repeated refreshes during a connection failure could otherwise create a loop.

If the forced refresh returns `terminal`, the module calls `forceLogout` with the reason `NATS - forced token refresh failed`. Regardless of whether the refresh succeeds, the reconnect verdict for the threshold case is `pause`.

## Runtime Environment Resolution

`runtime-config.ts` provides `runtimeEnv`, a small accessor around `next-runtime-env`. `getEnvVar` treats empty values as unset and uses a fallback chain when the primary accessor throws:

1. the `next-runtime-env` accessor;
2. the browser’s injected `window.process.env` shim;
3. `process.env` when available;
4. `undefined`.

`WindowWithProcessEnv` documents the minimal browser-side shape expected from the injected shim. It is a type boundary only; it does not create or mutate the shim.

### Runtime Accessors

| Accessor | Behavior and use |
| --- | --- |
| `tenantHostUrl()` | Returns the configured tenant host, then the native shell’s stored tenant host, or an empty string. Used by NATS base-URL resolution. |
| `pinnedTenantHostUrl()` | Returns only the build-time tenant host. It intentionally ignores a host stored from a previous native login. |
| `sharedHostUrl()` | Returns the shared host or an empty string. |
| `brewCask()` | Returns the configured agent Homebrew cask, defaulting to `openframe-client`. |
| `appScheme()` | Returns the configured mobile OAuth callback scheme or the native default. |
| `gtmContainerId()` | Returns the optional Google Tag Manager container ID. |
| `posthogKey()` and `posthogHost()` | Return optional desktop analytics configuration. |
| `recaptchaSiteKey()` | Returns the public reCAPTCHA Enterprise site key. |
| `appMode()` | Returns the configured application mode, defaulting to `oss-tenant`. |
| `appType()` | Returns the configured application type, defaulting to `openframe-dashboard`. |
| `libPlatform()` | Matches the frontend core library’s build-time platform default, `openmsp`, rather than the runtime `appType()` accessor. |
| `appUrl()` | Returns the configured installation address or an empty string so downstream deployment-url fallback logic can apply. |
| `enableDevTicketObserver()` | Parses the development ticket observer flag as a strict `true` check. |
| `prNumberEnabled()` | Parses the optional signup PR-number field flag as a strict `true` check. |
| `authCheckIntervalMs()` | Parses the authentication check interval and falls back to 300,000 milliseconds for invalid values. |
| `authLoginUrl()` | Returns the shared host as the authentication login URL. |
| `mobileTenantId()` | Returns the tenant ID baked into a mobile bundle. |
| `mobileAuthUi()` | Returns `legacy` only when explicitly configured; all other values produce the safer `login-only` mode. |

## Tenant Host Semantics

The distinction between `tenantHostUrl()` and `pinnedTenantHostUrl()` is important for native applications:

- `tenantHostUrl()` is appropriate for an already established session. A native shell can learn the tenant host at login and retain it for subsequent runtime API and NATS operations.
- `pinnedTenantHostUrl()` is appropriate when deciding which gateway a new sign-in belongs to. It never reuses a host learned for a previous organization, because that could route a new identity to the wrong tenant.

Runtime And Nats Configuration uses `tenantHostUrl()` because it constructs a connection for the current authenticated application session, not a new sign-in destination.

## Integration Boundaries

| Boundary | Contract |
| --- | --- |
| Authentication store | Provides `isAuthenticated` and the current user ID. |
| Token store | Provides synchronous access to the current bearer and change notifications. |
| Session health | Reports terminal sessions and rejected pauses. |
| API client | Provides the `/me`-equivalent session check before repeated reconnects. |
| Token refresh manager | Rotates credentials after repeated NATS failures. |
| Force logout | Ends the local session when forced refresh cannot recover it. |
| OpenFrame frontend core | Supplies NATS URL construction, reconnect types, and default failure thresholds. |
| Shared NATS provider | Consumes `NatsAppConfig` and owns transport and connection lifecycle. |
| Native shell configuration | Supplies the stored tenant host and default application scheme. |

The OpenFrame frontend core dependency is consumed through the repository’s pinned package artifact `@flamingo-stack/openframe-frontend-core`. The NATS transport dependency is supplied by the repository’s NATS Rust client integration; this module only configures the browser-facing WebSocket side.

## Operational Scenarios

### Initial Authenticated Load

The provider reads the tenant host, authentication state, and user ID. If all connection prerequisites are present, the shared provider calls `getWsUrl` and opens a dashboard NATS WebSocket connection.

### Logout or Tenant Removal

Authentication state or session health changes. `getWsUrl` begins returning `null`, and `decideReconnect` returns `terminal` once the session is known to be gone. This prevents a removed tenant or logged-out user from producing endless connection attempts.

### Token Rotation in Another Tab

The browser storage event triggers the bearer subscription. The resulting revision change causes the shared provider to reacquire its configuration. The next URL is read directly from the token store, so it contains the rotated token even if React has not yet rendered.

### Repeated Socket Failure with a Healthy REST Session

The `/me` check confirms that the session is still valid while the NATS dial continues to fail. After the shared failure threshold, the module attempts one forced token refresh subject to the 30-minute cooldown and pauses further dialing. This handles a bearer accepted by REST but rejected by the socket without creating a refresh loop.

## Failure Modes and Diagnostics

- **`getWsUrl` returns `null`:** Check authentication state, user identity, tenant host resolution, and bearer availability when bearer mode is enabled.
- **Reconnects stop with `terminal`:** Inspect session health and the result of the forced token refresh. The session may have been deleted, rejected, or unable to refresh credentials.
- **Reconnects stop with `pause`:** A 401 response or repeated NATS failures caused the provider to pause. Check REST session validity, token freshness, and WebSocket reachability.
- **A native build uses the wrong tenant:** Verify whether the caller is using `pinnedTenantHostUrl()` for new sign-in routing or `tenantHostUrl()` for an established session.
- **A mobile callback fails:** Confirm that `appScheme()` matches the scheme registered by the corresponding native build and environment.
- **Runtime values appear missing:** Check the `next-runtime-env` injection and the browser `window.process.env` fallback shape. Empty strings are intentionally treated as unset.

## Extension Guidelines

When changing this module:

1. Preserve the distinction between build-time configuration and stored native-session configuration.
2. Keep URL construction lazy and read bearer tokens synchronously at the point of URL creation.
3. Update `urlRevision` whenever a value that changes connection identity or URL contents changes.
4. Maintain terminal checks before and after the API session check.
5. Do not remove the forced-refresh cooldown without proving that bearer rotation cannot cause a reconnect loop.
6. Keep environment parsing explicit, including safe defaults for booleans, numbers, and mobile authentication UI modes.
7. Treat the context provider as a required integration boundary; consumers should use `useNatsAppConfig` rather than reconstructing connection policy locally.

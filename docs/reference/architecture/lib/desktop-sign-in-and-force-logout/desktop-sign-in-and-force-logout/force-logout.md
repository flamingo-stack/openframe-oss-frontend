# Force Logout

The Force Logout module provides the application-wide emergency sign-out path for browser and desktop-shell sessions. It removes locally stored authentication state, settles the cached authentication session, clears user-specific Mingo context, and optionally redirects the user to an unauthenticated route.

The module is intentionally small and low-level. It uses dynamic imports for higher-level stores so authentication cleanup does not create a static dependency on the Mingo feature or the authentication store.

## Module Location

- **Source:** [`apps/web/src/lib/force-logout.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/force-logout.ts)
- **Primary operation:** `forceLogout`
- **Supporting operations:** `hasStoredTokens`, `clearStoredTokens`
- **Scope:** Web application and desktop-shell authentication recovery

## Responsibilities

The module has four responsibilities:

1. Detect whether it can safely operate in a browser context.
2. Remove authentication tokens unless biometric recovery currently owns a locked cold-start state.
3. Reset all in-memory and cached state that could continue to represent the previous user.
4. Redirect to the configured unauthenticated destination when the caller requests it and the current page is not already an authentication page.

It does not render UI, revoke a server-side session directly, or perform a new authentication request.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Authentication Failure Or Explicit Sign Out"] --> ForceLogout["forceLogout(options)"]
    ForceLogout --> BrowserCheck["Browser Context Check"]
    BrowserCheck --> BiometricCheck["Biometric Lock Check"]
    BiometricCheck --> TokenCleanup["Clear Stored Tokens"]
    TokenCleanup --> SessionCleanup["Set Session Query To Null"]
    SessionCleanup --> AuthStoreCleanup["Reset Auth Store"]
    AuthStoreCleanup --> MingoCleanup["Clear Mingo Context"]
    MingoCleanup --> RedirectDecision["Evaluate Redirect"]
    RedirectDecision --> Redirect["Replace Current Location"]
    RedirectDecision --> Stay["Remain On Current Page"]
```

The cleanup stages are ordered. In particular, the session query is settled before the stores are reset. That ordering allows the application shell to stop treating the user as authenticated before session-gated children are unmounted and the remaining stores are cleared.

## Public API

### `ForceLogoutOptions`

`ForceLogoutOptions` controls the behavior of `forceLogout`:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `reason` | `string` | Not set | Describes why logout occurred. The current implementation accepts the value but does not use it during cleanup or redirect selection. |
| `shouldRedirect` | `boolean` | `true` | Enables the post-cleanup redirect when the current path is not under `/auth`. |
| `redirectPath` | `string` | Not set | Overrides the default unauthenticated destination when a redirect is performed. |

### `forceLogout(options)`

```typescript
async function forceLogout(options: ForceLogoutOptions = {}): Promise<void>
```

`forceLogout` is asynchronous because token cleanup and the supporting dynamic imports may require asynchronous work. It resolves without throwing for the cleanup failures handled internally; those failures are logged with the `[Force Logout]` prefix.

### `hasStoredTokens()`

```typescript
function hasStoredTokens(): boolean
```

This synchronous helper reports whether the token store currently has stored tokens. It is useful for guards or startup decisions that need a lightweight presence check.

### `clearStoredTokens()`

```typescript
function clearStoredTokens(): void
```

This fire-and-forget helper starts token cleanup without awaiting it. Callers that need to observe completion should call `forceLogout` instead.

## Force Logout Process

```mermaid
sequenceDiagram
    participant Caller
    participant Logout as Force Logout
    participant Tokens as Token Store
    participant Query as Session Query
    participant Auth as Auth Store
    participant Mingo as Mingo Context
    participant Window as Browser Location
    Caller->>Logout: forceLogout(options)
    Logout->>Logout: Check window and current pathname
    alt Server-side or non-browser execution
        Logout-->>Caller: Resolve without changing state
    else Biometric cold-start lock is active
        Logout-->>Caller: Resolve and preserve Keychain state
    else Normal logout
        Logout->>Tokens: clearTokens()
        Tokens-->>Logout: Complete or log failure
        Logout->>Query: set auth session data to null
        Query-->>Logout: Session becomes unauthenticated
        Logout->>Auth: logout()
        Auth-->>Logout: Clear auth store
        Logout->>Mingo: clearMingoContext()
        Mingo-->>Logout: Clear persisted and live context
        alt Redirect requested and current path is not under /auth
            Logout->>Window: replace(target path)
        else Redirect not needed
            Logout-->>Caller: Resolve without navigation
        end
    end
```

### 1. Browser Guard

When `window` is unavailable, `forceLogout` returns immediately. This prevents server-side rendering or other non-browser execution from attempting to access browser location state or mutate client-only stores.

### 2. Biometric Lock Guard

The function checks `getBiometricLockState()` before clearing tokens. If the state is `locked`, the function returns without wiping the token store.

This protects the desktop cold-start recovery flow. Tokens may still exist in the native Keychain while the unlock prompt has not successfully read them. An authentication failure during that interval is not sufficient evidence that the Keychain contents should be destroyed; the biometric unlock gate remains responsible for retry and recovery.

### 3. Token Cleanup

For a normal logout, `clearTokens()` is awaited first. If token cleanup fails, the error is logged and the remaining cleanup stages still run. This makes the operation best-effort across storage implementations while ensuring that cached and in-memory state is also reset.

### 4. Session Query Settlement

The session query identified by `authSessionQueryKey` is explicitly set to `null`. The module does not invalidate the query because invalidation would refetch `/me`. A failed refetch could route back through the API client and invoke `forceLogout` again.

Setting the query to `null` is also the terminal unauthenticated shape used by other sign-out paths. It ensures that the application shell no longer derives `sessionReady` from stale authenticated data.

### 5. Authentication Store Reset

The module dynamically imports the authentication store and invokes its `logout` action. The import is intentionally deferred so this low-level utility does not add the authentication store to its static dependency graph.

### 6. Mingo Context Reset

The module dynamically imports `clearMingoContext` and clears both the persisted `recentViews` data and the live Mingo store. Clearing the live store is important in SaaS-tenant mode because that path can finish without reloading the page.

This prevents the next authenticated user from inheriting the previous user's working context.

### 7. Redirect Selection

Redirect handling occurs only when all of the following are true:

- `shouldRedirect` is `true`.
- The current pathname does not start with `/auth`.
- The application is not in SaaS-tenant mode.

The target is `redirectPath` when supplied; otherwise it is returned by `getDefaultRedirectPath(false)`. Navigation uses `window.location.replace`, rather than an assignment, so the signed-out page is not retained in browser history. If target selection or navigation setup throws, the fallback target is `/auth`.

## Redirect Decision Flow

```mermaid
flowchart TD
    Start["Cleanup Complete"] --> Requested{{"Redirect Requested?"}}
    Requested -->|"No"| Finish["Resolve Without Navigation"]
    Requested -->|"Yes"| AuthPath{{"Current Path Starts With /auth?"}}
    AuthPath -->|"Yes"| Finish
    AuthPath -->|"No"| TenantMode{{"SaaS Tenant Mode?"}}
    TenantMode -->|"Yes"| Finish
    TenantMode -->|"No"| ExplicitPath{{"Explicit Redirect Path?"}}
    ExplicitPath -->|"Yes"| UseExplicit["Use redirectPath"]
    ExplicitPath -->|"No"| UseDefault["Use Default Redirect Path"]
    UseExplicit --> Replace["window.location.replace"]
    UseDefault --> Replace
    Replace -->|"Failure"| AuthFallback["Replace With /auth"]
    Replace -->|"Success"| Complete["Unauthenticated Route Loaded"]
    AuthFallback --> Complete
```

## Mode-Specific Behavior

| Situation | Token Store | Session Query | Auth Store | Mingo Context | Navigation |
| --- | --- | --- | --- | --- | --- |
| Non-browser execution | Unchanged | Unchanged | Unchanged | Unchanged | None |
| Biometric lock is `locked` | Preserved | Unchanged | Unchanged | Unchanged | None |
| Normal logout in standard mode | Cleared | Set to `null` | Logged out | Cleared | Replaced with explicit or default path when eligible |
| Normal logout in SaaS-tenant mode | Cleared | Set to `null` | Logged out | Cleared | No reload; the current application instance remains mounted outside authenticated content |
| Already on an `/auth` path | Cleared | Set to `null` | Logged out | Cleared | None |

## Error Handling And Ordering

Each cleanup subsystem is isolated in its own `try`/`catch` block:

- Token-store failures are logged but do not prevent query cleanup.
- Session-query failures are logged but do not prevent auth-store cleanup.
- Auth-store failures are logged but do not prevent Mingo cleanup.
- Mingo cleanup failures are logged but do not prevent redirect evaluation.
- Redirect failures fall back to `/auth`.

This design favors converging toward an unauthenticated client state even when one storage or store operation is unavailable.

The session-query step is the key ordering constraint. Resetting it before the other stores causes the shell to drop `sessionReady` and unmount session-gated children before those stores are emptied. That avoids a departing component issuing another authenticated request while logout is in progress.

## Dependencies And Ownership

```mermaid
flowchart LR
    ForceLogout["force-logout.ts"] --> AppMode["app-mode.ts"]
    ForceLogout --> TokenStore["token-store.ts"]
    ForceLogout --> QueryClient["query-client.ts"]
    ForceLogout --> SessionHook["use-auth-session.ts"]
    ForceLogout --> AuthStore["auth-store.ts"]
    ForceLogout --> MingoStore["mingo-context-store.ts"]
    AppMode --> RedirectConfig["Application Mode And Landing Path"]
    TokenStore --> NativeAuth["Native Or Browser Token Storage"]
    SessionHook --> SessionCache["Cached /me Session"]
    AuthStore --> AuthState["Client Authentication State"]
    MingoStore --> UserContext["Persisted And Live Mingo Context"]
```

The direct `app-mode` and `token-store` imports are static. The query client, session hook, authentication store, and Mingo store are loaded dynamically at runtime. This separation keeps the force-logout utility usable from low-level authentication and API error paths without eagerly loading feature-level state.

## Runtime Invariants

After a normal successful invocation, the following invariants should hold:

- No usable locally stored authentication tokens remain.
- The cached authentication session is `null`, not stale authenticated data.
- The authentication store reports a logged-out state.
- The Mingo working context does not contain the prior user's persisted or live state.
- Standard-mode navigation leaves the old signed-out page out of browser history.
- SaaS-tenant mode can remain in the current application instance without retaining authenticated session state.

The biometric-lock early return is an intentional exception to these invariants because the unlock flow must retain the native token material for recovery.

## Operational Considerations

### Calling From Authentication Or API Failure Paths

Callers should use `forceLogout` when an authentication failure means the local session must be discarded. The function is safe to call more than once in normal browser execution: subsequent calls repeat cleanup and avoid redirecting when already on an authentication page.

### Suppressing Navigation

Use `{ shouldRedirect: false }` when a caller owns the next navigation or needs to complete additional local transitions after cleanup. The state-reset behavior still runs unless the browser or biometric guards return early.

### Selecting A Destination

Use `redirectPath` only for a destination appropriate to the current application mode. If it is omitted, the module delegates to `getDefaultRedirectPath(false)` so the application mode remains the source of truth for the default unauthenticated landing route.

### Observability

Failures are reported through `console.error` with subsystem-specific messages beginning with `[Force Logout]`. The function does not expose a structured result, so callers that need telemetry should instrument the triggering authentication failure or wrap the call at the integration boundary.

## Testing Focus

Tests for this module should cover:

1. No-op behavior when `window` is unavailable.
2. Preservation of tokens when biometric state is `locked`.
3. Token cleanup followed by session-query settlement, auth-store reset, and Mingo cleanup.
4. The explicit redirect path and the default redirect path.
5. No redirect when `shouldRedirect` is false or the current path starts with `/auth`.
6. No reload in SaaS-tenant mode.
7. Fallback navigation to `/auth` when redirect handling fails.
8. Continued cleanup when an individual subsystem rejects.
9. Synchronous token presence behavior in `hasStoredTokens`.
10. Fire-and-forget behavior of `clearStoredTokens`.

## Source References

- [`force-logout.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/force-logout.ts)
- [`app-mode.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/app-mode.ts)
- [`token-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/token-store.ts)
- [`use-auth-session.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28auth%29/auth/hooks/use-auth-session.ts)
- [`auth-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28auth%29/auth/stores/auth-store.ts)
- [`mingo-context-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-context-store.ts)

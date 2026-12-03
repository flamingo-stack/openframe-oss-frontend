# Desktop Sign In And Force Logout

The Desktop Sign In And Force Logout module coordinates two security-sensitive browser experiences in the OpenFrame desktop application:

- It exposes a small, process-local wait store while a desktop authentication flow is completed in the browser.
- It provides a defensive, reusable forced-sign-out path that clears credentials and session state before optionally redirecting the user.

The module lives in the web application, while the desktop shell owns the native login timeout. Keeping the browser wait state in a plain module store lets non-React code publish authentication progress and lets authentication screens react to it without coupling the flow to one component instance.

## Architecture Overview

The module has two independent responsibilities. Desktop sign-in wait state is published and observed in memory. Forced logout performs an ordered cleanup across token storage, the session query, authentication state, and Mingo context, then applies mode-aware navigation.

```mermaid
flowchart LR
    NativeLogin["Native login flow"] --> WaitStore["Desktop sign-in wait store"]
    WaitStore --> AuthScreens["Authentication screens"]
    Browser["Browser sign-in tab"] --> NativeLogin
    AuthFailure["Authentication failure"] --> ForceLogout["Force logout"]
    ForceLogout --> TokenStore["Token storage"]
    ForceLogout --> SessionQuery["Session query"]
    ForceLogout --> AuthStore["Authentication store"]
    ForceLogout --> MingoStore["Mingo context store"]
    ForceLogout --> Redirect["Mode-aware redirect"]
```

## Responsibilities

### Desktop Sign-In Wait

The desktop sign-in wait contract describes the browser handoff currently being completed. It includes the login URL, an optional email address for presentation, and an absolute deadline in epoch milliseconds. The module exposes a subscription-based store so authentication screens can render a waiting state, show or reopen the browser URL, and stop waiting when the shell completes or abandons the handoff.

See [Desktop Sign-In Wait](desktop-sign-in-and-force-logout/desktop-sign-in-wait.md) for the state contract, lifecycle, timeout semantics, and supersession behavior.

### Force Logout

The force-logout operation is an idempotent-style recovery boundary for authentication failures. It is safe to call from browser code only, preserves a biometric cold-start recovery path, clears the session query before dependent stores, resets authentication and Mingo state, and redirects only when the current route and application mode permit it.

See [Force Logout](desktop-sign-in-and-force-logout/force-logout.md) for the cleanup order, redirect behavior, failure handling, and integration constraints.

## End-To-End Flows

### Desktop Browser Sign-In

A native login flow publishes a wait record before or while it opens the browser. The authentication UI subscribes to the record and replaces its form with the waiting experience. The returned end function clears only the wait it created, preventing an older browser flow from dismissing a newer one.

```mermaid
sequenceDiagram
    participant Native as "Native login"
    participant Store as "Wait store"
    participant Screen as "Auth screen"
    participant Browser as "Browser"

    Native->>Store: Publish login URL and deadline
    Store->>Screen: Notify subscribers
    Screen->>Browser: Open or reopen login URL
    Browser-->>Native: Complete sign-in
    Native->>Store: End matching wait
    Store->>Screen: Notify subscribers
    Screen->>Screen: Restore authenticated or initial state
```

### Forced Sign-Out

Forced logout first exits when running outside a browser or when a biometric unlock gate owns recovery. Otherwise it attempts each cleanup stage independently, logging failures without preventing later stages. The session query is settled to `null` before stores are reset so session-gated UI unmounts before dependent state is cleared.

```mermaid
flowchart TD
    Start["Force logout requested"] --> BrowserCheck{"Browser runtime?"}
    BrowserCheck -->|"No"| Done["Return"]
    BrowserCheck -->|"Yes"| BiometricCheck{"Biometric lock active?"}
    BiometricCheck -->|"Yes"| Done
    BiometricCheck -->|"No"| Tokens["Clear tokens"]
    Tokens --> Session["Set session query to null"]
    Session --> Auth["Reset auth store"]
    Auth --> Mingo["Clear Mingo context"]
    Mingo --> RedirectCheck{"Redirect requested and not on auth page?"}
    RedirectCheck -->|"No"| Done
    RedirectCheck -->|"SaaS tenant mode"| Done
    RedirectCheck -->|"Other mode"| Navigate["Replace current location"]
    Navigate --> Done
```

## State And Ordering Guarantees

- A desktop wait is global to the web module, not local to a React component.
- A wait end function is identity-scoped: it can clear its own record only if that record is still current.
- The shell timeout is represented by `DESKTOP_LOGIN_TIMEOUT_MS`, which is five minutes and is aligned with the desktop shell's `LOGIN_TIMEOUT`.
- Forced logout does not wipe tokens when the biometric lock is active. The unlock gate must retain ownership of retry and recovery.
- Cleanup errors are logged independently. A failure to clear one store does not skip the remaining cleanup stages.
- The session query is set to `null`, rather than invalidated, to avoid refetching `/me` and recursively triggering authentication failure handling.
- Redirect uses `window.location.replace`, avoiding a stale signed-out page in browser history.
- SaaS tenant mode can return without reloading, so in-memory state must be cleared as well as persisted state.

## Integration Notes

The module is intentionally low-level. Callers should provide the browser handoff data when starting a desktop sign-in and should use forced logout for authentication failures that invalidate the current session. Callers should not independently clear the biometric keychain as part of this flow, and should not reorder session-query settlement after store cleanup.

The module consumes authentication and application-mode services from the web application. Its published artifact is part of the OpenFrame OSS Frontend application rather than a separately documented public package.

## Source Files

- [desktop-sign-in-wait.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/desktop-sign-in-wait.ts)
- [force-logout.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/force-logout.ts)

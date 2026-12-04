# Feature Flags

The Feature Flags module bootstraps server-provided feature configuration for the web application and exposes it through a reactive store. It deliberately keeps application rendering non-blocking: the application shell mounts immediately, while consumers that must not make a visible or routing decision until flags are known can render their own loading state.

The module is centered on `FeatureFlagsLoader` in `apps/web/src/components/feature-flags-loader.tsx`. It coordinates authentication readiness, the feature-flag query, session lifecycle latches, subscription state, and the feature-flag store.

## Purpose And Responsibilities

The Feature Flags module is responsible for:

- Starting the feature-flag request only after an authenticated session is available.
- Avoiding the request entirely in SaaS shared mode, where the surface is authentication-only.
- Copying server results into the reactive feature-flag store.
- Marking flags as resolved when the request succeeds, fails, or the application is offline.
- Preserving an explicit unresolved state so consumers do not confuse an unanswered flag with a disabled flag.
- Resetting session-dependent coordination when a user signs out.
- Allowing flag-sensitive UI to gate only its own content rather than blocking the whole application.

It does not decide how individual features are presented. Components and routes consume the store through feature-flag hooks and choose whether an unresolved result should be represented by a skeleton, a loading branch, or an environment fallback.

## Architecture Overview

```mermaid
flowchart TD
    Auth["Authentication Session"] --> Loader["Feature Flags Loader"]
    Mode["Application Mode"] --> Loader
    Loader --> Query["Feature Flags Query"]
    Query --> GraphQL["GraphQL API"]
    Query --> Store["Feature Flags Store"]
    Loader --> Session["Session Ready Latch"]
    Loader --> Subscription["Subscription Gate"]
    Store --> FlagHook["Feature Flag Hooks"]
    FlagHook --> Consumers["Routes And Components"]
```

### Core Components

| Component | Role |
| --- | --- |
| `FeatureFlagsLoader` | Application-level coordinator. It renders children unconditionally, starts the query when eligible, and synchronizes session lifecycle state. |
| `useFeatureFlagsQuery` | Fetches the server flag set through the GraphQL API and translates success, failure, and offline conditions into store updates. |
| `FeatureFlagsState` | Store contract containing the flag map, resolution state, and state-transition actions. |
| `FeatureFlag` | Server result shape containing a string `name` and boolean `enabled`. |
| `useFeatureFlag` | Reads one flag reactively and returns the server value only after resolution; otherwise it returns the supplied environment fallback. |
| `useFeatureFlagGate` | Returns `loading`, `on`, or `off`, making unresolved state explicit for UI that must gate its own rendering. |
| `useFeatureFlagsReady` | Exposes the store's `isLoaded` state for consumers that need a simple readiness check. |

## State Model

The store contains two related pieces of state:

- `flags`: a `Record<string, boolean>` keyed by flag name.
- `isLoaded`: whether the server has answered or the application has reached a terminal fallback condition.

Before `isLoaded` becomes true, a flag has no authoritative value. This is distinct from a resolved flag whose value is `false`.

```mermaid
stateDiagram-v2
    [*] --> Unresolved
    Unresolved --> ResolvedWithServerFlags: "Successful query"
    Unresolved --> ResolvedWithDefaults: "Query error or offline"
    Unresolved --> ResolvedWithDefaults: "SaaS shared mode"
    ResolvedWithServerFlags --> Unresolved: "Store reset for new session"
    ResolvedWithDefaults --> Unresolved: "Store reset for new session"
```

The available store actions are:

- `setFlags(flags)`: stores the returned `FeatureFlag[]` and represents a successful answer.
- `setLoaded()`: marks the store terminally resolved without requiring a non-empty flag list.
- `reset()`: clears session-specific state so a subsequent sign-in cannot reuse another session's answer.

The loader itself calls `setLoaded()` for SaaS shared mode. The query calls `setFlags()` on data and `setLoaded()` on error or offline. The query's success path is therefore authoritative for tenant-mode requests, while the loader's mode-specific path handles the intentionally unauthenticated shared surface.

## Bootstrap And Authentication Flow

The query is enabled with the following effective condition:

`!saasShared && isReady && isAuthenticated`

This means all of the following must be true before a tenant-mode request starts:

1. The application is not in SaaS shared mode.
2. Authentication discovery has completed.
3. The user is authenticated.

The request uses the API client's GraphQL endpoint at `/api/graphql`. It is a bootstrap request and passes `skipSessionGate: true`, because it is the request that establishes the flag state immediately after the session resolves; waiting on the general session latch would create a circular dependency.

```mermaid
flowchart TD
    Start["Application Mounts"] --> Session["Read Authentication Session"]
    Session --> Ready{{"Session Ready?"}}
    Ready -->|"No"| Wait["Wait Without Fetching"]
    Ready -->|"Yes"| Authenticated{{"Authenticated?"}}
    Authenticated -->|"No"| SignedOut["Reset Session Coordination"]
    Authenticated -->|"Yes"| Shared{{"SaaS Shared Mode?"}}
    Shared -->|"Yes"| SharedLoaded["Mark Flags Loaded"]
    Shared -->|"No"| Fetch["Fetch Feature Flags"]
    Fetch --> Result{{"Request Result"}}
    Result -->|"Success"| SetFlags["Store Server Flags"]
    Result -->|"Error"| Defaults["Mark Loaded, Use Defaults"]
    Result -->|"Offline"| Defaults
```

## Loader Behavior

`FeatureFlagsLoader` accepts one prop, `children`, and always returns those children. It is not an application-wide loading gate.

This behavior is intentional. Earlier blocking behavior held the entire app shell behind authentication and flag resolution. The current design localizes waiting to components whose visible output or redirect decision genuinely depends on a flag. This prevents duplicate shell mounting and avoids requiring a route-to-skeleton registry.

### Authenticated Session

When authentication is ready and the user is authenticated, the loader:

- Enables `useFeatureFlagsQuery` unless the app is in SaaS shared mode.
- Calls `markSessionReady()` so ordinary application requests may proceed.
- Leaves the flag store unresolved until the query reports success, failure, or offline status in tenant mode.

### Signed-Out Session

When authentication is ready and no user is authenticated, the loader:

- Calls `resetSessionReady()` so requests cannot continue to use a dead credential.
- Calls `resetSubscriptionGate()` so subscription state from the previous session cannot remain visible or block the next session.
- Does not globally mark flags loaded in tenant modes. The next sign-in must obtain a new answer rather than inheriting an empty, authoritative-looking result.

### SaaS Shared Mode

SaaS shared mode is an authentication-only surface and does not fetch feature flags. The loader marks the store as loaded regardless of authentication state so login-page consumers do not remain in a permanent loading state.

This behavior is deliberately scoped to the mode check. Treating every signed-out render as loaded would be unsafe in tenant modes because that result could survive into the next authenticated render.

## Query And Failure Semantics

`useFeatureFlagsQuery` uses a query key dedicated to feature flags and requests the server's `feFeatureFlags` result. The response contract is:

```typescript
interface FeatureFlag {
  name: string;
  enabled: boolean;
}

interface FeFeatureFlagsResponse {
  data?: {
    feFeatureFlags: FeatureFlag[];
  };
  errors?: Array<{
    message: string;
    extensions?: {
      classification?: string;
    } | null;
  }>;
}
```

The query has these operational settings:

- One retry after a failed request.
- A 30-minute stale time.
- No refetch when the browser window receives focus.
- Execution controlled by the loader's `enabled` condition.

A response is considered unsuccessful when the HTTP/API response is not OK or when the GraphQL response contains errors. The first available GraphQL or transport error is surfaced as the query error. GraphQL errors are also passed to trial-expiration detection before the request is rejected.

On failure, the module logs the error and calls `setLoaded()`. Consumers then use their environment fallback rather than waiting forever. Offline connectivity follows the same policy: safe defaults are preferable to withholding the page, so loss of connectivity also resolves the gate.

## Consumer Semantics

Feature flag consumers should choose the hook that matches their risk:

### Value-Oriented Consumption

`useFeatureFlag(flagName, envFallback)` returns:

- The server value when the store is loaded and the flag exists.
- `envFallback` when the store is unresolved.
- `envFallback` when the store is loaded but the server did not return that flag.

The default fallback is `false`. This is appropriate for non-critical enhancements where rendering with a safe default is acceptable.

### Gate-Oriented Consumption

`useFeatureFlagGate(flagName, envFallback)` returns:

- `loading` while the store is unresolved.
- `on` when the resolved flag is enabled.
- `off` when the resolved flag is disabled or absent, using the optional fallback when appropriate.

Use this hook when an incorrect early value could be visible to users or could cause a redirect. The consumer should render a local loading branch rather than blocking the entire application.

### Readiness Consumption

`useFeatureFlagsReady()` returns the store's `isLoaded` boolean. It is useful for coordinating a local state transition when the consumer does not need a particular flag value yet.

```mermaid
flowchart LR
    Store["Feature Flags Store"] --> Ready["useFeatureFlagsReady"]
    Store --> Value["useFeatureFlag"]
    Store --> Gate["useFeatureFlagGate"]
    Ready --> LocalReady["Local Readiness UI"]
    Value --> DefaultUI["Default-Or-Enabled UI"]
    Gate --> GateUI["Loading, On, Or Off UI"]
```

## Session Lifecycle And Reset Rules

Feature flags are session-sensitive. A flag answer fetched for one tenant or user must not become authoritative for another.

The lifecycle is:

1. Authentication resolves.
2. An authenticated session opens the session-ready latch.
3. The feature-flags query bootstraps independently of that latch.
4. Query success stores the server flags; query failure or offline status stores a terminal default state.
5. Sign-out closes the session-ready latch and resets the subscription gate.
6. Tenant-mode flag state remains unresolved until the next authenticated session's query answers.

```mermaid
sequenceDiagram
    participant App as "Application"
    participant Loader as "Feature Flags Loader"
    participant Auth as "Auth Session"
    participant Query as "Feature Flags Query"
    participant Store as "Feature Flags Store"
    App->>Loader: "Mount with children"
    Loader->>Auth: "Read readiness and authentication"
    Auth-->>Loader: "Ready and authenticated"
    Loader->>Loader: "Mark session ready"
    Loader->>Query: "Enable bootstrap query"
    Query->>Query: "Call GraphQL without session gate"
    Query-->>Store: "Set server flags or loaded defaults"
    Store-->>App: "Notify reactive consumers"
    Auth-->>Loader: "Ready and signed out"
    Loader->>Loader: "Reset session and subscription coordination"
```

## Dependency Boundaries

The module coordinates several adjacent application concerns without owning them:

- Authentication is supplied by `useAuthSession` from the authentication hooks.
- Application mode is supplied by `isSaasSharedMode` from the app-mode library.
- Network access is supplied by `apiClient`.
- Session request coordination is supplied by `session-ready`.
- Subscription request coordination is supplied by `subscription-gate`.
- Persistent reactive state is supplied by the feature-flags store.
- Feature-specific rendering remains in route and component consumers.

This separation keeps the loader focused on lifecycle orchestration. It does not duplicate authentication, API, subscription, or feature presentation logic.

## Operational Considerations

### Safe Defaults

A missing flag, a failed request, and an offline application can all result in an environment fallback. Callers should select fallbacks conservatively, especially for features that expose data, alter navigation, or affect authorization-related presentation.

### Avoid One-Shot Store Reads

Consumers should subscribe through the feature-flag hooks rather than relying on a one-time `useFeatureFlagsStore.getState()` snapshot. A one-shot read can observe an environment default before the server answer and never update when the answer arrives.

### Keep Waiting Local

Only flag-sensitive UI should use a loading gate. The loader intentionally renders children immediately, so adding a global shell block would undo the module's lifecycle and rendering guarantees.

### Session Isolation

Do not mark flags loaded merely because the application is signed out unless the surface is explicitly SaaS shared mode. In tenant modes, an empty loaded state can leak across sign-in boundaries and make defaults appear authoritative.

## Testing And Troubleshooting Guidance

When diagnosing a flag-dependent behavior, inspect the following in order:

1. Confirm whether the application is in SaaS shared mode.
2. Confirm that authentication reports both `isReady` and `isAuthenticated` as expected.
3. Confirm that the query is enabled under the loader's condition.
4. Inspect the `/api/graphql` response for transport failures or GraphQL errors.
5. Check whether the store has `isLoaded === true` and whether the requested flag name exists in `flags`.
6. Determine whether the consumer uses value semantics or gate semantics.
7. Check for stale session state after sign-out and sign-in transitions.

A query error is not necessarily a reason for a blank application. The designed result is a resolved store using safe defaults, while gate-oriented consumers leave their loading state and render their fallback path.

## Source Boundary

The primary implementation is `apps/web/src/components/feature-flags-loader.tsx`. Supporting behavior is defined by the feature-flag query hook, feature-flag store, feature-flag consumer hooks, authentication session hook, app-mode helper, session-ready latch, and subscription gate in the web application source tree.

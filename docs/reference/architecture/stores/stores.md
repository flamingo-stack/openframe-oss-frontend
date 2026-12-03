# Stores

The Stores module provides shared client-side state for the OpenFrame web application. It uses Zustand for store creation, Zustand DevTools for inspection, and Immer in the mutable stores so updates remain concise while preserving immutable state transitions.

The module centralizes state that is read by unrelated UI subtrees or that must remain consistent across routes. It contains four focused stores:

- **Desktop Update Store** coordinates update availability and update-application progress in the native desktop shell.
- **Devices Store** owns the device collection, selection, filtering, sorting, loading state, and derived device views.
- **Feature Flags Store** holds server-authoritative feature flags and explicitly represents the period before the server responds.
- **Onboarding Store** mirrors tenant and user onboarding progress so the application shell, dashboard, and onboarding surfaces update together.

The source files are `apps/web/src/stores/desktop-update-store.ts`, `apps/web/src/stores/devices-store.ts`, `apps/web/src/stores/feature-flags-store.ts`, and `apps/web/src/stores/onboarding-store.ts`.

## Architecture Overview

Each store exposes a typed Zustand hook. Consumers subscribe to the smallest state or selector they need, while actions provide the sanctioned mutation boundary. DevTools names make the stores independently inspectable during development.

```mermaid
flowchart LR
    Shell["Application Shell"] --> Update["Desktop Update Store"]
    DeviceViews["Device Views"] --> Devices["Devices Store"]
    FeatureConsumers["Feature-Gated UI"] --> Flags["Feature Flags Store"]
    OnboardingViews["Onboarding Surfaces"] --> Onboarding["Onboarding Store"]
    NativeShell["Tauri Desktop Shell"] --> Update
    DeviceApi["Device Data Boundary"] --> Devices
    FlagQuery["Server Feature Flag Query"] --> Flags
    ProgressHydrator["Onboarding Progress Hydrator"] --> Onboarding
    OnboardingMutations["Onboarding Mutation Hooks"] --> Onboarding
```

The stores do not implement transport. External queries, hydrators, mutation hooks, and native-shell adapters feed them through their action APIs. This keeps presentation state and server or shell integration separate.

## State Ownership And Lifecycle

```mermaid
flowchart TD
    Input["External Result"] --> Action["Typed Store Action"]
    Action --> State["In-Memory Zustand State"]
    State --> Selector["Hook Or Selector"]
    Selector --> Surface["UI Surface"]
    Surface --> UserAction["User Action"]
    UserAction --> Action
    Reset["Route, Session, Or Explicit Reset"] --> State
```

All four stores are in-memory stores. The feature flag and onboarding stores intentionally do not persist state. A reload or explicit reset returns them to an unanswered state, preventing stale server data from masquerading as current data.

## Desktop Update Store

**Source:** `apps/web/src/stores/desktop-update-store.ts`

The Desktop Update Store coordinates the update modal and the sidebar entry that can reopen it. Those controls live in separate parts of the application tree, so the store provides their shared session state.

It is populated only by the Tauri desktop shell. Web and mobile consumers observe the default state and render no update UI. The normal desktop path applies updates silently at launch; this store is the fallback path for an update discovered while the application is running, an offline launch, a failed download, a disabled self-update, or a release that appears after startup.

### State Model

`DesktopUpdateState` contains:

- `available`, `version`, and `releaseNotesUrl` describe the pending release.
- `isModalOpen` controls whether the update dialog is visible.
- `dismissedVersion` records the version dismissed during the current session. Recording the version rather than a boolean allows a newer release to be announced.
- `phase` is one of `idle`, `downloading`, `installing`, or `error`.
- `downloaded` and nullable `total` drive determinate or indeterminate progress UI.
- `error` describes the current apply failure, while `blocked` records a session-level location constraint that prevents retrying.

### Update Flow

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Idle: announce unavailable
    Idle --> Offered: announce available release
    Offered --> Offered: dismiss
    Offered --> Downloading: startApply
    Downloading --> Downloading: setProgress
    Downloading --> Installing: setInstalling
    Downloading --> Error: fail ordinary error
    Installing --> [*]: shell completes or restarts
    Error --> Offered: openModal
    Offered --> Offered: announce newer release
    Offered --> Idle: fail gone
```

Important invariants are enforced in the action implementations:

- `announce` ignores unavailable results and does not reset an apply already in progress for the same version.
- `dismiss` hides the modal but leaves the update available so the sidebar can reopen it.
- `setProgress` is ignored after installation begins, preventing late download frames from regressing the UI.
- A `busy` failure leaves the pending state intact because another apply owns the restart.
- A `gone` failure clears the offer because the release was already installed or withdrawn.
- A `location` failure is retained in `blocked`, separate from the reopenable modal error.

## Devices Store

**Source:** `apps/web/src/stores/devices-store.ts`

The Devices Store is the client-side collection and view state for managed devices. `Device` models identity, platform type, operational status, last-seen time, optional agent and operating-system information, network and location metadata, tags, and resource metrics.

### State And Actions

`DevicesState` contains the device list, the selected device, a `DeviceFilter`, sort field and order, loading and error state, and the timestamp of the last successful `setDevices` call.

Actions are grouped by responsibility:

- **Collection:** `setDevices`, `addDevice`, `updateDevice`, and `removeDevice`.
- **Selection:** `selectDevice` and automatic deselection when the selected device is removed.
- **View controls:** `setFilter`, `setSorting`, and `clearFilters`.
- **Request lifecycle:** `setLoading`, `setError`, and `refreshDevices`.
- **Store lifecycle:** `reset`.

Immer allows these actions to use direct assignments and array mutation against a draft. Zustand still publishes the resulting immutable state to subscribers.

### Filtering And Sorting

`selectFilteredDevices` derives a new list in two stages:

1. It applies status, device type, tag, and case-insensitive text filters. A tag filter matches a device when any requested tag is present. Text searches cover the device name, IP address, and location.
2. It sorts the remaining devices by name, last-seen timestamp, status, or type, reversing the comparison for descending order.

`selectDeviceStats` derives total, online, offline, idle, and error counts from the complete collection rather than the filtered view. This distinction lets dashboards show fleet totals while tables show a narrowed result.

### Sorting Toggle Behavior

When `setSorting` receives an explicit order, it uses that order. Without an order, the current implementation assigns `sortBy` first and then compares the updated value, so it toggles the order for every call rather than only when the requested field was already selected. The source comment describes the intended behavior as toggling the same field and using ascending order for a new field; callers that need that distinction should pass `sortOrder` explicitly until the implementation is corrected. Consumers should still treat the action as the single sorting entry point so sorting behavior remains consistent across device views.

## Feature Flags Store

**Source:** `apps/web/src/stores/feature-flags-store.ts`

The Feature Flags Store holds server-loaded feature flags in a `Record<string, boolean>`. `FeatureFlag` is the wire-shaped input containing `name` and `enabled`; `FeatureFlagsState` stores the normalized record and the `isLoaded` lifecycle marker.

The store is deliberately not cached in local storage or cookies. Flags are authoritative only when supplied by the server, and a stale value could keep a changed feature enabled or disabled for the lifetime of a long-running native session.

### Loading Contract

`isLoaded === false` is a meaningful state, not an implicit disabled value. Consumers must represent the unanswered state while the feature-flag query is pending. `setFlags` replaces the complete map and marks the store loaded; it does not merge old flags into the new response. `setLoaded` supports a terminal response that contains no flags or a terminal failure. `reset` removes all values and returns the store to its initial unanswered state.

```mermaid
flowchart TD
    Start["Store Starts"] --> Waiting["isLoaded False, No Flag Values"]
    Waiting --> Response["Server Response"]
    Response --> Values["setFlags: Replace Map"]
    Response --> Empty["setLoaded: Mark Terminal"]
    Values --> Ready["isLoaded True"]
    Empty --> Ready
    Ready --> Reset["reset"]
    Reset --> Waiting
```

This contract prevents the application from treating an environment default as a server answer and makes first-render behavior explicit for flag-gated routes and chrome.

## Onboarding Store

**Source:** `apps/web/src/stores/onboarding-store.ts`

The Onboarding Store mirrors backend tenant and user progress. `TenantOnboardingProgress` tracks completed tenant steps, completion, and completion time. `UserOnboardingProgress` adds skipped state, skip time, the Mingo tour dialog identifier, and `setupSeen`, which records that the setup wizard reached its final screen.

`OnboardingState` stores the tenant progress, user progress, and a shared `isLoaded` marker. It exposes `setTenant`, `setUser`, `setLoaded`, and `reset`.

### Synchronization Model

The store is initially empty and is fed by an onboarding progress hydrator. Onboarding mutation hooks keep it current by writing the complete progress object returned by each mutation. Because all onboarding surfaces consume the same store, one completion action updates the application-layout top bar, sidebar badge, dashboard initial-setup card, and Get Started page together.

The store is intentionally non-suspending. Decorative shell chrome must not block the application from rendering. Consumers should treat `isLoaded === false` as loading and avoid interpreting null progress as completed or skipped progress.

```mermaid
sequenceDiagram
    participant Hydrator
    participant Store as "Onboarding Store"
    participant Shell as "App Shell"
    participant Page as "Onboarding Page"
    Hydrator->>Store: setTenant and setUser
    Store-->>Shell: tenant and user progress
    Store-->>Page: tenant and user progress
    Page->>Store: mutation result with full progress
    Store-->>Shell: synchronized progress
    Store-->>Page: synchronized progress
```

## Cross-Store Design Principles

### Explicit Loading And Error States

Stores distinguish unanswered, loading, successful, and failed states where the UI needs that distinction. Feature flags and onboarding use `isLoaded`; devices use `isLoading` and `error`; desktop updates use an explicit phase and separate error categories.

### Derived Views Stay Derived

The Devices Store keeps the canonical device collection and computes filtered devices and statistics through selectors. It does not duplicate filtered arrays or counters in mutable state, which reduces synchronization bugs.

### Session Scope Is Intentional

Desktop update dismissal and blocked-location information are session concerns. Feature flags and onboarding progress are current server snapshots rather than persisted client preferences. A full reset is available for device, feature-flag, and onboarding state where the surrounding lifecycle requires it.

### DevTools Observability

Each store is wrapped with Zustand DevTools and has a stable name: `desktop-update-store`, `devices-store`, `feature-flags-store`, or `onboarding-store`. Action labels in the Desktop Update Store make update transitions especially easy to inspect; the other stores expose state transitions through their named store boundaries.

## Extension Guidance

When adding state to Stores:

1. Keep one domain per store and expose a typed state interface.
2. Put server or native integration outside the store; feed results through explicit actions.
3. Represent loading, empty, and terminal-failure states separately when consumers need to distinguish them.
4. Prefer selectors for computed lists, counts, and projections instead of storing duplicate derived data.
5. Preserve reset semantics and update DevTools names when introducing a new store.
6. For persisted behavior, document the persistence boundary explicitly; the existing feature-flag and onboarding stores should not be treated as persistence examples.

## Component Inventory

| Source file | Core components | Responsibility |
| --- | --- | --- |
| `desktop-update-store.ts` | `DesktopUpdateState` | Desktop update availability, modal visibility, progress, and failures |
| `devices-store.ts` | `Device`, `DeviceFilter`, `DevicesState` | Device collection, selection, view controls, lifecycle, and selectors |
| `feature-flags-store.ts` | `FeatureFlag`, `FeatureFlagsState` | Server-authoritative feature flags and readiness |
| `onboarding-store.ts` | `TenantOnboardingProgress`, `UserOnboardingProgress`, `OnboardingState` | Tenant and user onboarding progress synchronization |

## Related Runtime Dependencies

The Stores module consumes Zustand and its `devtools` and `immer` middleware. The desktop update types come from the local native-shell integration, while onboarding step types come from generated schema enums. Device data, feature-flag responses, onboarding hydration, and native update events are supplied by surrounding application boundaries rather than fetched directly by these stores.

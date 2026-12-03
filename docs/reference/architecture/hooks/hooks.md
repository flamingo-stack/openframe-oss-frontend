# Hooks

The Hooks module contains reusable client-side React hooks for the OpenFrame web application. It centralizes cross-cutting interaction patterns that would otherwise be repeated across tables, forms, navigation, loading states, deployment detection, feature flags, and content presentation.

The module is primarily an orchestration layer. It combines React state and effects with shared capabilities from the OpenFrame frontend core package, React Query, Zustand, URL parameter helpers, session health, subscription state, and application services. The hooks do not define a single business domain; instead, they provide stable behavior for screens throughout the application.

## Responsibilities

The Hooks module provides the following capabilities:

- Resolve the tenant-wide administrator AI model and its display label.
- Coordinate URL-backed refresh controls, cursor pagination, deferred query variables, and stale cursor recovery.
- Keep loading indicators visually stable rather than flashing for fast responses.
- Provide safe clipboard, collapse, search, form-seeding, and back-navigation behavior.
- Detect and cache the current deployment type.
- Bootstrap feature flags and publish them to the feature-flag store.
- Select between card and grid table layouts without rendering one layout and then replacing it with another.
- Load walkthrough-video content once for all application surfaces that display it.

## Architecture Overview

The Hooks module sits between application pages and shared platform services. Most hooks expose view-ready state and callbacks, while a smaller set also owns synchronization with URL state, browser APIs, or global stores.

```mermaid
flowchart LR
    Pages["Application pages and components"] --> DomainHooks["Domain-facing hooks"]
    DomainHooks --> QueryHooks["Query and pagination hooks"]
    DomainHooks --> InteractionHooks["Interaction hooks"]
    DomainHooks --> EnvironmentHooks["Environment and configuration hooks"]
    QueryHooks --> UrlState["URL parameter state"]
    QueryHooks --> SessionState["Session and subscription state"]
    QueryHooks --> QueryRuntime["React Query and Relay-compatible data"]
    EnvironmentHooks --> GlobalStores["Zustand and feature-flag stores"]
    InteractionHooks --> BrowserApis["Browser APIs and React state"]
    DomainHooks --> CorePackage["OpenFrame frontend core"]
```

## Query, Refresh, And Pagination

The query-oriented hooks establish a consistent table lifecycle. URL state remains the source of truth for filters, search, refresh intervals, and cursors. Query variables can temporarily lag live controls so existing rows remain visible while a request is in flight.

### Auto Refresh

`useAutoRefresh` returns a refresh control, the selected interval in milliseconds, and a React Query-compatible interval callback. The default interval is 30 seconds and is represented implicitly: the default is omitted from the URL, while explicitly choosing Off writes `refresh=off`.

Refreshing is gated by all of the following conditions:

- The selected interval is enabled.
- The session is healthy.
- The subscription is open.
- The document is visible.

The hook uses a timeout rather than an interval so that only one refetch can be active at a time. It also remembers the last refresh time. When a hidden tab becomes visible again, the hook catches up immediately if the interval has elapsed instead of restarting the entire interval and leaving a table stale.

The returned `queryInterval` is suitable for React Query lists that perform polling internally. When an explicit `refetch` callback is supplied, the hook also supports silent page refreshes and ignores individual refresh failures so the next tick can retry.

Source: [use-auto-refresh.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-auto-refresh.ts)

### Client-Side Paging

`useClientPager` adapts a complete in-memory list to the same cursor-style footer contract used by server-paged tables. The cursor is an integer offset in the URL. Forward navigation starts at that offset; backward navigation subtracts one page size to reconstruct the previous slice.

While the list is loading or unavailable, the hook returns no rows and no pager but preserves the URL cursor. Invalid or out-of-range cursors are dropped after the list is available, returning the user to the first usable page.

Source: [use-client-pager.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-client-pager.ts)

### Paged Table Wiring

`usePagedTable` is the common adapter for Relay-style paged tables. It combines:

- The cursor pager's footer properties.
- Stale-page detection and cursor removal.
- The auto-refresh control and timer.

A page is considered stale only after a response has arrived. This prevents a deferred request from dropping a cursor while the table is still showing the previous page. Callers can disable the auto-refresh timer for views that already have another live-update mechanism.

`useQueryPage` provides the equivalent adapter for React Query pages, such as raw POST or GraphQL-backed APIs. It adds each page to the query key, keeps the previous page visible when the same logical scope changes, dims that placeholder state through `isPending`, and treats cursor-refusal errors as recoverable navigation events rather than ordinary page errors. Failed reads preserve the cursor so Retry reads the same page.

```mermaid
sequenceDiagram
    participant User
    participant Controls as "Table controls"
    participant Pager as "Cursor pager"
    participant Query as "Query page hook"
    participant API as "Page API"
    participant Table as "Table view"

    User->>Controls: Change filter or page
    Controls->>Pager: Update URL variables
    Pager->>Query: Provide page variables
    Query->>Table: Keep previous rows visible
    Query->>API: Fetch requested page
    API-->>Query: Return page or cursor error
    Query->>Pager: Validate page information
    Pager-->>Table: Render rows, pager, or first page
```

Sources: [use-paged-table.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-paged-table.ts) and [use-query-page.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-query-page.ts)

### Deferred Query Variables

`useDeferredQuery` applies React's `useDeferredValue` to filters, search, and page variables. The live values continue driving controls immediately, while deferred values drive the query. `isPending` is an identity comparison that tells the view that its rows belong to previous variables and should not be interpreted as an empty result.

The filters object must be reference-stable for this comparison to be meaningful. Callers should normally construct it with `useMemo` from URL parameter state.

Source: [use-deferred-query.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-deferred-query.ts)

## Search, Forms, And Interaction State

### Search Parameter Synchronization

`useSearchParam` separates immediate input state from debounced URL state. Typing updates the controlled input synchronously. After the debounce delay, the value is written upward through the supplied callback and can be used as a query variable.

The hook also synchronizes genuine browser back and forward changes downward into the input. It tracks the last value it wrote so the URL echo from its own update cannot overwrite characters typed while a request is running.

Source: [use-search-param.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-search-param.ts)

### Form Seeding

`useSeedForm` fills a React Hook Form after its record arrives without replacing the real form with a loading skeleton. It applies the initial values in a layout effect owned by the component that owns `useForm`, ensuring that fields have subscribed before `reset` runs.

Each record is seeded once. A background refresh can supply a new record while the user is editing, but a dirty form is never overwritten. The returned record is the record whose values were actually seeded, which keeps the form's displayed values and comparison baseline consistent.

Source: [use-seed-form.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-seed-form.ts)

### Clipboard Copy

`useCopyToClipboard` wraps the browser clipboard API and the shared core `useToast` hook. It returns a `copy` callback and a temporary `copied` state. Success and failure messages are configurable, and a second copy replaces the prior reset timer.

Unmount cleanup prevents a late clipboard response or timeout from updating an unmounted component. The toast is still emitted because it is global, but component-local state is updated only while the component remains mounted.

Source: [use-copy-to-clipboard.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-copy-to-clipboard.ts)

### Collapse Animation

`useCollapsePhase` models a collapsible body's lifecycle as `opening`, `open`, `closing`, or unmounted (`null`). Opening uses two animation frames so the browser first mounts the collapsed body and then paints the expanded state. Closing keeps the body mounted until the transition ends, after which the caller invokes `collapsed`.

Reduced-motion users bypass transitions and unmount immediately because no transition-end event is expected. This avoids leaving a closing body mounted indefinitely.

Source: [use-collapse-phase.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-collapse-phase.ts)

### Deferred Loading

`useDeferredLoading` prevents loading indicators from flashing on cache hits and fast responses. It waits 150 milliseconds before showing a loader by default. Once shown, the loader remains visible for at least 300 milliseconds by default. This creates a stable three-state behavior: no flash for fast loads, a minimum visible duration for borderline loads, and immediate hiding for long-running loads after completion.

Source: [use-deferred-loading.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-deferred-loading.ts)

## Environment And Configuration

### AI Model Resolution

`useAiModelStatus` reads the tenant-wide administrator AI configuration through `useAdminAiConfig` and resolves a human-readable model label through `useSupportedModels`. It returns `null` until a provider model is configured and reports loading while either source is loading. `useAiModel` is the value-only convenience form.

This hook describes the administrator, or Mingo, assistant model. Client conversations can use a per-customer model and should not infer their effective model from this hook.

Source: [use-ai-model.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-ai-model.ts)

### Deployment Detection

`useDeployment` initializes a Zustand-backed deployment store once, caches the result from `detectDeployment`, and exposes both the complete deployment information and convenience properties such as `isCloud`, `isSelfHosted`, `isDevelopment`, `deploymentType`, and `hostname`.

Initialization is deferred to an effect so detection occurs in a browser-safe context. Static helpers are available for non-component code, including `getDeployment`, `isCloudDeployment`, `isSelfHostedDeployment`, `isDevelopmentDeployment`, and `getDeploymentType`. `reset` exists primarily for controlled reinitialization and tests.

Source: [use-deployment.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-deployment.ts)

### Feature Flags

`useFeatureFlagsQuery` bootstraps the feature-flag set through the GraphQL `feFeatureFlags` query. It uses the shared API client with the session gate skipped because the request runs as soon as the session resolves and must not wait for application-data polling.

Successful results populate the feature-flag store. Errors fall back to safe defaults and mark the store as loaded. Offline connectivity also marks the store as answered, preventing routes from remaining on a skeleton forever when a disabled query cannot enter React Query's paused state.

The query has a 30-minute stale time and does not refetch on window focus. GraphQL errors are also passed to subscription-expiry detection before the request result is rejected.

Source: [use-feature-flags-query.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-feature-flags-query.ts)

### Table Layout Selection

`useTableGridGate` reads the `data-table-grid` feature flag and supports a development-only `NEXT_PUBLIC_DATA_TABLE_GRID=true` override. `tableLayoutFor` maps the gate to either `grid` or `cards`, defaulting to cards while the flag is unresolved.

`useGridTableProps` returns the complete layout contract for a table: loading state, selected layout, optional fill-height behavior, and grid settings. The settings object is memoized so the table's saved column-layout key remains stable. The loading state lets callers delay rendering until the flag is known instead of drawing one layout and swapping to another.

Source: [use-table-layout.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-table-layout.ts)

## Navigation And Content

### Safe Back Navigation

`useSafeBack` uses the browser Navigation API defensively. If same-document history is available, it navigates back while skipping entries that represent the current page's own state, such as pushed pagination entries. If the API is unavailable or no previous page can be established, it navigates to the supplied fallback.

`safeBackOrReplace` supports form submissions: it pops the form entry when back navigation is safe and otherwise replaces the current entry with the fallback, keeping the form out of browser history without risking navigation outside the application.

Source: [use-safe-back.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-safe-back.ts)

### Walkthrough Video Data

`useWalkthroughVideoData` is the shared React Query reader for `/content/api/walkthrough-video`. It uses the authenticated embedded-content fetcher rather than a bare fetch, which supports gateway role checks in development-ticket mode and the native shell.

The query treats 404 and 410 as a valid absence of configured video, while other failures are retried. It uses `no-store` to avoid pinning a deleted video's response in the browser cache. Relative caption paths are rewritten to the content base before caching. A platform-specific dismissal-cookie key is exported so the app shell and onboarding surfaces share one dismissal decision.

Source: [use-walkthrough-video-data.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-walkthrough-video-data.ts)

## Common Data Flow

A typical paged table combines several Hooks module primitives. URL controls update immediately, search is debounced, query variables are deferred, and the page hook keeps old rows visible until the new answer arrives. Session and visibility gates control background refresh, while stale-page checks repair cursors that no longer describe available data.

```mermaid
flowchart TD
    Controls["Search, filters, and pager controls"] --> Search["useSearchParam"]
    Search --> Deferred["useDeferredQuery"]
    Controls --> Pager["useCursorPager from core"]
    Pager --> Deferred
    Deferred --> Page["useQueryPage or usePagedTable"]
    Page --> Data["React Query or Relay response"]
    Data --> Stale["Stale cursor check"]
    Stale --> Pager
    Page --> Refresh["useAutoRefresh"]
    Refresh --> Gates["Session, subscription, visibility"]
    Gates --> Page
    Page --> View["Table rows and footer"]
```

## Integration Guidance

When adding a hook or using an existing one:

1. Keep URL-backed state in the URL helper layer and avoid duplicating router synchronization in a component.
2. Preserve previous query data when the logical scope is unchanged; use `isPending` to distinguish stale rows from an empty result.
3. Treat cursor refusal and stale-page responses as navigation recovery, not as an empty dataset.
4. Gate polling on session health, subscription state, and document visibility.
5. Use layout effects only where timing with child subscriptions or first paint requires them, as in `useSeedForm`.
6. Clean up timers, event listeners, and asynchronous callbacks on unmount.
7. Keep feature-flag-dependent layouts in a loading scope until the flag has answered.
8. Use the shared authenticated content and API clients rather than introducing parallel fetch behavior.

## Module Boundaries

The Hooks module owns application-level composition and policy. Shared primitives such as cursor pagination, toasts, debouncing, authenticated content fetching, and table contracts come from `@flamingo-stack/openframe-frontend-core`. Domain modules own their domain-specific query shapes and presentation; they consume these hooks to obtain consistent behavior.

The module therefore provides a stable seam between feature code and infrastructure concerns without becoming a replacement for domain services. Changes to refresh semantics, URL synchronization, stale cursor handling, or browser safety should be evaluated for their effect on every feature that uses the corresponding hook.

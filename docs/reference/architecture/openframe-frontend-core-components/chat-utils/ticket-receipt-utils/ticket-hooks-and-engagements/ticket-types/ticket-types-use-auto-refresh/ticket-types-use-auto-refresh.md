# Ticket Types Use Auto Refresh

## Purpose

The Ticket Types Use Auto Refresh module is the shared application-layer hook and utility surface for responsive list and detail experiences in the OpenFrame web application. Although its name is derived from the ticket-types aggregation, the supplied components cover more than ticket refresh: they coordinate URL state, cursor pagination, deferred queries, loading transitions, access decisions, deployment and feature-flag state, assignment data, table layout, and selected cross-cutting UI concerns.

The module is implemented primarily in `apps/web/src/app/hooks`, `apps/web/src/components/assignments`, and supporting `apps/web/src/lib` and `apps/web/src/graphql` files. It consumes the pinned `@flamingo-stack/openframe-frontend-core` package and uses React, React Query, Relay, Zustand, and application API clients at runtime.

## Architectural Overview

The module sits between page-level screens and lower-level data and UI infrastructure. Page components provide query variables, rows, permissions, and callbacks. This module stabilizes those inputs, coordinates loading and refresh behavior, and returns view-ready state to tables, forms, and panels.

```mermaid
flowchart TD
    Screens["Ticket and list screens"] --> Hooks["Application hooks"]
    Screens --> Assignments["Assignment components"]
    Hooks --> UrlState["URL parameters and navigation"]
    Hooks --> QueryState["React Query and Relay"]
    Hooks --> SessionState["Session, subscription, and connectivity"]
    Assignments --> Graphql["GraphQL and ticket services"]
    Assignments --> TableUi["Core table and feature components"]
    QueryState --> Api["API clients and backend services"]
    SessionState --> Api
    UrlState --> Screens
    TableUi --> Screens
```

### Runtime Dependencies

- **OpenFrame frontend core:** provides `useApiParams`, `useCursorPager`, core table controls, table bodies, icons, debouncing, cursor types, and shared feature components. The repository consumes `@flamingo-stack/openframe-frontend-core` from the pinned package URL recorded in the repository ecosystem facts.
- **React:** supplies client hooks such as `useEffect`, `useMemo`, `useRef`, `useState`, `useSyncExternalStore`, `useDeferredValue`, and `useLayoutEffect`.
- **React Query:** owns remote query lifecycles, retry behavior, query keys, placeholder data, invalidation, and parallel assignment reads.
- **Relay:** supplies cursor variables and page information for Relay-backed tables.
- **Zustand:** stores deployment, session health, feature flags, and other application-wide state.
- **Backend boundaries:** raw GraphQL assignment and search operations, ticket services, the centralized API client, and the session/subscription gates.

## Component Groups

### Refresh And Paging

#### `useAutoRefresh`

`useAutoRefresh` is the central refresh policy for tables. It stores the selected interval in URL parameters, using a default of 30 seconds without writing the default into the URL. An explicit Off selection is represented as `refresh=off`.

A refresh runs only when all of the following are true:

1. A recognized refresh option is selected.
2. Session health is `healthy`.
3. The subscription is open.
4. The document is visible.
5. A page-level refetch callback exists.

The timer is implemented with a recursive timeout rather than an interval. The callback waits for the previous refetch to settle, so only one refresh request is in flight. A failed refresh keeps the current page and cursor, records the tick time, and allows a later tick to retry. When a hidden tab becomes visible again, the hook catches up according to the last refresh time instead of restarting a complete interval and potentially leaving the table stale for nearly two intervals.

When the caller does not provide `refetch`, the hook returns a React Query-compatible `queryInterval`. This delegates polling to the query layer and gates it through `sessionInterval`.

#### `usePagedTable`

`usePagedTable` standardizes the wiring for Relay-style paged tables. It:

- Drops a cursor when the returned page proves that the cursor is stale.
- Exposes the pager footer props expected by `LiveTable`.
- Exposes the auto-refresh control expected by the table.
- Preserves the distinction between a loading table and a loaded table.
- Allows a caller to disable the timer for a surface that already has its own live bridge.

`useLoadingPagedTable` supplies the same refresh control during the initial loading state while keeping the pager absent. This prevents controls from appearing only after data arrives and shifting the table vertically.

#### `useQueryPage`

`useQueryPage` adapts cursor-paged data to React Query. Each page is part of the query key, while a stable scope controls whether the previous page remains visible during a page transition. For the same scope, the previous page is supplied as placeholder data and marked pending; for a new scope, the old page is removed and the caller receives a loading state.

The hook treats a refused cursor and an answered stale page differently from transport failures. A refused or demonstrably stale cursor is dropped so page one can be read. Offline, paused, and failed requests retain the cursor so Retry can reproduce the same request.

#### `useClientPager`

`useClientPager` applies cursor-style URL navigation to a complete in-memory list. The URL cursor is interpreted as a numeric offset. Forward navigation starts at that offset, while a backward shared link slices the preceding range locally. Invalid or out-of-range offsets are removed after the rows are available. During loading or failure, the cursor is retained and no empty page is claimed.

```mermaid
flowchart LR
    Url["URL cursor and page"] --> Pager["Pager variables"]
    Pager --> Query["Page query"]
    Query --> Answer["Page answer"]
    Answer --> Stale{{"Cursor stale?"}}
    Stale -->|"Yes"| Drop["Drop cursor and return to page one"]
    Stale -->|"No"| Footer["Render rows and pager"]
    Drop --> Query
```

### Query Continuity And Loading

#### `useDeferredQuery`

`useDeferredQuery` keeps the live filter, search, and page controls responsive while the query variables lag behind during a refetch. The old rows remain visible and can be dimmed. `isPending` is an identity comparison, so filters must be reference-stable, normally through `useMemo`.

This is especially important for paged tables: a user can change a filter immediately without the table briefly rendering an empty state or suspending to a full-page fallback.

#### `useDeferredLoading`

`useDeferredLoading` prevents loading indicators from flashing for fast responses. It waits 150 milliseconds before showing a loader by default and keeps it visible for at least 300 milliseconds once shown. The hook cancels pending show and hide timers when the loading state changes and cleans both up on unmount.

#### `useCollapsePhase`

`useCollapsePhase` models a collapsible body as `opening`, `open`, `closing`, or unmounted. Opening uses two animation frames so the browser paints the collapsed element before transitioning to the open state. Closing leaves the body mounted until the transition ends. Reduced-motion users bypass transitions and unmount immediately because no transition-end event is expected.

#### `useSeedForm`

`useSeedForm` safely fills a React Hook Form after a record arrives. It is intentionally owned by the component that owns `useForm`, not by a fetching child, because React Hook Form field subscriptions may not exist when a sibling's reset runs. The hook applies each record once, uses a layout effect to avoid a visible empty frame, and refuses to overwrite a dirty form when a background refresh returns a new object.

### URL And Interaction State

#### `useSearchParam`

`useSearchParam` separates the immediate controlled input value from the debounced query parameter. Typing never gets overwritten by an in-flight router update. A debounced value is written upward only when it differs from the last value written, while genuine browser back and forward changes synchronize downward into the input.

#### `useCopyAppLink`

`useCopyAppLink` builds a shareable application URL from the tenant web origin and a route path. Native shell origins are not copied because they are not resolvable outside the installed application. If no valid HTTP or HTTPS workspace origin is known, the hook reports a destructive toast rather than placing an unusable link on the clipboard.

### Access, Session, And Environment

#### `useEditAccess` and `usePeopleAccess`

`useEditAccess` combines role and permission gates into a stable view model for edit controls. Controls can remain visible but disabled while access is loading or denied, allowing the UI to explain the required Manage permission. `usePeopleAccess` applies the Users and Roles View permission to people lists and provides privacy-safe naming: the signed-in person may be named, while another inaccessible person is shown as Hidden.

#### `useFeatureFlagsQuery` and `FeatureFlagsLoader`

`useFeatureFlagsQuery` loads the server feature flags through the GraphQL endpoint, updates the feature-flag store, and marks flags as loaded on errors or offline. It uses a long stale time and does not refetch on focus. `FeatureFlagsLoader` deliberately does not block the entire application while flags load. Consumers that need a definitive answer use a loading gate locally, avoiding a full chrome remount on cold start.

#### `useDeployment`

`useDeployment` performs one cached deployment detection using hostname patterns. Cloud hostnames are identified explicitly, local hostnames are development, and other custom domains are treated as self-hosted. The hook returns convenience booleans, hostname, deployment type, initialization state, and a reset action. Static helpers expose the same store to non-component code.

#### Session and request support

The refresh hooks rely on supporting session modules supplied in the component set:

- `session-health` stops background polling after transient authentication failure or a deleted workspace.
- `api-client` waits for session and subscription gates, handles authentication refresh, applies request timeouts, and reports permission refusals.
- `query-state` distinguishes loading, offline, terminal error, refresh error, and a data-backed empty state.
- `query-client` configures React Query retries and the connectivity-aware online manager.

### Table Layout And Presentation

#### `useTableGridGate` and `useGridTableProps`

`useTableGridGate` reads the shared `data-table-grid` feature flag and optionally supports the development-only `NEXT_PUBLIC_DATA_TABLE_GRID` switch. `useGridTableProps` maps the gate to a stable table layout and settings object. While the flag is unresolved, callers render loading rows in the eventual layout, preventing a card-to-grid swap after the answer arrives.

Grid settings use a caller-provided storage key, so a viewer's column choices persist independently for each table. The Ticket Types Use Auto Refresh consumers use the same policy for ticket and device tables.

### Assignment Data Flow

The assignment components form a cohesive sub-system used by tickets, knowledge articles, and insights.

#### Data retrieval

`useAssignedItems` runs one React Query request for each server-supported target type: organizations, devices, tickets, and knowledge articles. Each request uses the normalized global item ID and a query key containing the item type, item ID, and target type. The query uses a safety cap of 100 results per kind; this is a read cap, not a visible page size.

The raw GraphQL query reads a union and aliases colliding fields such as `status`, `type`, and `organizationId`. The mapping functions then reconstruct the shapes expected by existing customer, device, knowledge-base, and ticket table readers. Ticket global IDs are decoded back to raw IDs before being placed in ticket routes because ticket detail URLs expect raw IDs.

The combined result reports per-kind loading and failure, offline state, readiness, and a retry callback. It never interprets an unavailable or failed kind as an empty assignment, protecting edit forms from accidentally saving an empty list over real assignments.

#### Assignment view

`AssignedItemsView` reads assignments and delegates to `AssignedItemsContent`. The content component derives active tabs from the returned assignment references. Before the answer arrives it shows the typical target kind for the item, then adds tabs only when multiple kinds are known. If no assignments exist, the section is omitted. If the read failed, it renders a load error instead of claiming that nothing is assigned.

`TargetMeta` and `TARGET_CONFIG` define labels, icons, and pickability separately from server target support. `INSIGHT` is a client-only form target: a ticket's incident relationship is represented by `insightId`, not by the generic assignment mutation.

#### Assignment search and writes

`useAssignmentSearch` provides debounced type-ahead options. Customer and device searches use lean GraphQL documents. Ticket search uses the ticket service and waits for the shared non-archived status snapshot. Knowledge articles load their tree once and filter it locally.

`useApplyAssignmentsDiff` compares previous and next assignment sets, normalizes IDs, runs additions and removals in parallel, invalidates the shared assigned-items query key on success, and reports mutation failures through a toast. `assignedTargetIds` supports whole-list form inputs while emitting only kinds that changed, so an incomplete read cannot unintentionally replace untouched assignments.

```mermaid
flowchart TD
    Item["Ticket, article, or insight"] --> Reads["Four parallel assignedItems reads"]
    Reads --> Combine["Combine refs, rows, loading, and failures"]
    Combine --> View["Assigned items panel"]
    View --> Tabs["Target tabs"]
    Tabs --> Customer["Customer table"]
    Tabs --> Device["Device table"]
    Tabs --> Ticket["Ticket table"]
    Tabs --> Article["Knowledge article table"]
    Search["Assignment search"] --> Form["Assignment form"]
    Form --> Diff["Compute assignment diff"]
    Diff --> Mutations["assignItem and unassignItem"]
    Mutations --> Invalidate["Invalidate assigned-items queries"]
```

#### Assignment tables

`CustomersAssignedTable`, `DevicesAssignedTable`, and `TicketsAssignedTable` provide local debounced search and delegate row rendering to shared table bodies. Device and ticket tables use the feature-flagged grid/card layout. Each table supplies a stable empty-state message and a small loading skeleton count appropriate for an embedded page section.

### Supporting GraphQL And Domain Utilities

The supplied GraphQL and library utilities are not all direct auto-refresh implementations, but they are part of the aggregated ticket-types component set and provide the domain contracts surrounding the shared hooks:

- `toRelayDeviceFilter` validates string URL filters against generated GraphQL enums before sending them, dropping unknown values instead of blanking the query.
- Directory field mappers normalize customer claims and linked machines for user and device views.
- Notification helpers maintain unread connections, category counts, entity unread counts, and idempotent read/delete updates.
- Onboarding progress synchronizes tenant and user progress into a Zustand store using a network-only read.
- Time-tracker helpers normalize calendar-day values, calculate active timer duration, and maintain Relay timer connections.
- User summary fields provide consistent names, email privacy, avatar URLs, and deleted-user status.

These utilities follow the same boundary principle as the refresh hooks: normalize backend or URL data once, preserve uncertainty explicitly, and let the presentation layer render a truthful state.

## Typical Table Integration

A Relay-backed table generally composes the hooks in this order:

1. Read URL filters and cursor variables with the core library hooks.
2. Memoize query filters and pass them through `useDeferredQuery`.
3. Fetch the page and expose its `pageInfo`, row count, and refetch callback.
4. Pass those values to `usePagedTable`.
5. Render `refresh` and `pager` in the table chrome, including their loading-state versions.
6. Keep stale or pending rows visible until the new answer is available.

A React Query table follows the same policy through `useQueryPage`, which owns the page query key, placeholder page, retry policy, stale-cursor handling, pager footer, and refresh control.

## State And Failure Semantics

The module intentionally distinguishes states that otherwise look similar in a table:

| State | Meaning | Expected UI |
| --- | --- | --- |
| Loading | A request is expected to answer and has not produced data | Skeleton or loading rows |
| Pending | Controls changed and old rows are still shown | Existing rows remain, usually dimmed |
| Offline | The query is paused with no data | Offline message, no inert Retry button |
| Refresh error | A prior answer exists but a later refresh failed | Keep rows and show a non-destructive refresh error |
| Stale cursor | The server answered an invalid or empty page for a cursor | Drop the cursor and read the first page |
| Empty | A successful answer contains no rows | Empty-state copy |
| Access pending | Permission is unresolved | Show disabled controls or a local loading gate |
| Access denied | Permission is definitely absent | Explain the required permission |

The key invariant is that an empty state is shown only after an answer with data. A paused or failed query must never be mistaken for a tenant with no records.

## Performance And Lifecycle Characteristics

- Refresh timers stop in hidden tabs and while the session or subscription is unhealthy.
- Recursive refresh scheduling prevents overlapping page reads.
- React Query placeholder data and deferred values preserve useful rows during navigation.
- Assignment reads run in parallel and use independent cache keys per target type.
- Search requests are debounced by 300 milliseconds.
- Feature flags and walkthrough data use explicit stale times to avoid repeated bootstrap traffic.
- Event listeners, timers, animation frames, and store subscriptions are cleaned up on unmount.
- Form seeding and loading transitions are designed to avoid visible layout shifts and accidental data loss.

## Maintenance Guidance

When adding a new table that needs these behaviors, prefer extending the shared composition rather than adding a local interval or cursor implementation. In particular:

- Use `useAutoRefresh` or `useQueryPage` instead of `setInterval` in a page component.
- Preserve URL prefixing so refresh, search, and cursor state cannot collide between tables.
- Do not drop a cursor merely because a request is pending, paused, or failed.
- Do not render an empty state until the query has produced data.
- Keep `isPending` separate from `isLoading`; pending rows are still meaningful data.
- Normalize global and raw IDs at API boundaries.
- Add assignment target types to the server target list, target configuration, query mapping, and exhaustive switches together.
- Keep feature-flagged table layouts in a loading scope until the flag answer is known.
- Treat permissions as asynchronous state and never gate on role names or display levels.

## Source Scope

This documentation describes the supplied core components for the Ticket Types Use Auto Refresh module. It does not claim that every module-tree sibling is part of the runtime path for every screen. The module tree aggregates shared application hooks, ticket-related utilities, assignment surfaces, and cross-cutting infrastructure so maintainers can understand the contracts that ticket and list pages rely on.

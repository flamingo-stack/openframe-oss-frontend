# Graphql

The Graphql module is the application boundary between OpenFrame's web experience and its Relay-backed GraphQL API. It defines schema-aware fragments, query adapters, input normalizers, domain mappers, cache updaters, and mutation orchestration for devices, directory relationships, notifications, onboarding, time tracking, and user summaries.

The module is intentionally defensive at the boundary. URL values and backend payloads are normalized before they reach generated GraphQL operations or shared presentation components. Relay global IDs, raw service IDs, enum values, nullable fields, pagination state, and live notification events are handled explicitly rather than through unchecked casts.

## Responsibilities

- Convert application filter values into generated GraphQL input shapes.
- Define inline Relay fragments for reusable directory, machine, notification, and user data.
- Fetch and normalize paginated approval notifications.
- Keep notification connections, unread counters, and entity counters consistent after mutations and live events.
- Hydrate onboarding progress into the Zustand onboarding store.
- Convert time-tracker values between API instants, calendar days, display values, and Relay mutation inputs.
- Present backend users, machines, customers, notifications, and time entries through stable application contracts.

## Architecture Overview

Graphql is a supporting integration layer rather than a page-level feature. Page hooks and components consume its typed results and updater factories, while Relay supplies the normalized store and generated operation types.

```mermaid
flowchart TD
    Inputs["URL Filters and User Actions"] --> Adapters["Graphql Adapters"]
    Backend["GraphQL Backend"] --> Relay["Relay Environment and Store"]
    Relay --> Fragments["Inline Fragments and Query Readers"]
    Fragments --> Mappers["Domain Mappers"]
    Adapters --> Relay
    Mappers --> Surfaces["Web Pages and Shared Components"]
    Mutations["Relay Mutations and Live Events"] --> Updaters["Store Updaters"]
    Updaters --> Relay
    Onboarding["Onboarding Progress"] --> Store["Onboarding Store"]
    Relay --> Onboarding
```

The module depends on generated schema enums and Relay types, shared presentation utilities from the frontend core library, application stores, and utility modules such as Relay ID conversion, image URL construction, date formatting, and GraphQL scalar parsing. The frontend consumes the `@flamingo-stack/openframe-frontend-core` package at the pinned package URL recorded in the repository ecosystem metadata.

## Component Areas

### Device Filter Normalization

`RelayDeviceFilter` is the enum-typed input expected by generated Relay operations. `toRelayDeviceFilter` accepts the broader application `DeviceFilterInput` and produces a safe, nullable Relay filter.

The adapter performs several important transformations:

- Unknown URL-provided enum strings are removed with `knownValues` instead of being sent to GraphQL, preventing enum coercion failures.
- Statuses are expanded with `expandDeviceStatuses`, including the UI meaning of `MANAGED` and legacy online/offline values.
- `isManagedStatusSupported` controls whether the backend receives the newer managed status.
- Optional directory fields are omitted when unset. This preserves compatibility with backends whose input schema does not expose those fields.
- `clientOutdated` preserves an explicit `false`, while omission keeps older backends valid.
- String collections such as operating systems, organization IDs, tag keys, and tag values remain nullable application filters.

This makes the function a real schema boundary, not a type assertion: malformed or stale query parameters cannot invalidate an otherwise valid device query.

### Directory Customer And Machine Fields

The directory fragments provide compact records for user and device linking surfaces.

`customerClaimFieldsFragment` reads an organization's display option, the rule that brought it into the result, and the relationship's `via` value. `toCustomer` creates an unclaimed `ClaimingCustomer`, while `toClaimingCustomer` adds a human-readable claim such as a rule kind and source. Image URLs are resolved through the shared image URL utility, and rule labels come from tenant presentation utilities.

`linkMachineFieldsFragment` reads the machine identity and display facts required by the user's Devices tab and link modal. `toLinkMachine` deliberately exposes both identifiers:

- `id` is the Relay global record ID.
- `machineId` is the agent identifier used by directory-link operations and device pages.

The mapper also derives a display name, machine summary, and machine facts using shared device presentation helpers. Connectivity and last-seen values remain nullable so machines that have never reported are represented accurately.

### Notification Queries And Domain Mapping

Notification support is the largest area of the module. It combines Relay fragments and queries with normalized-store updates and entity counter refreshes.

`ApprovalNotificationsPage` defines a network-only paginated query for unread ticket-approval and Mingo-approval notifications. The query uses a page size of 20, applies server-side type and unread filters, maps each node through the shared notification helpers, and attaches category icons before returning the page to the Needs Approval surface.

`NotificationEntityRefs` extracts raw device and insight IDs from notification attributes. It supports two refresh strategies:

- Query loaded `Machine` records in one batch.
- Query loaded `Insight` records individually when their records are present in the Relay store.

The refresh functions are best effort. A failed count request does not erase a count that may still be correct, and unloaded entities are intentionally skipped until their rows are rendered.

The notification helper layer provides the shared notification contract:

- `NotificationEntityScope` represents a raw backend entity ID and its `NotificationEntityType`.
- `notificationsConnectionFilters` produces matching unread/read variables for the drawer and notifications page.
- `NotificationConnectionPair` keeps the two connection identities together.
- `adjustUnreadCount` and `clearUnreadCounts` update category buckets in the same local transaction as connection changes.
- Read-status helpers distinguish unread, read, and archived records.
- Updater factories remove or transition records idempotently, which is important when an optimistic mutation and a live event describe the same change.
- Severity helpers normalize future enum values and translate backend severity into shared notification variants.
- Incident notifications use incident attributes to determine their displayed severity, rather than blindly using the stamped backend severity.
- `stripNotificationMarkup` protects drawer rows, tables, and operating-system previews from legacy Markdown or HTML artifacts.
- `parseCreatedAt` accepts numeric seconds, numeric milliseconds, ISO values, and invalid input fallback behavior.
- `mapNotificationNode` carries backend attributes into notification metadata and converts approval tool-call attributes into the array shape expected by the core library.

The notification mutation hook exposes user-facing operations: mark one read, automatically mark one read, mark all read, mark one entity's notifications read, delete one notification, and delete all read notifications. It combines Relay mutations, optimistic store updaters, toast errors, unread-count refreshes, entity-count refreshes, and completion callbacks. Automatic reads intentionally log failures without showing a toast because they are background actions.

```mermaid
sequenceDiagram
    participant User as "User or Live Event"
    participant Hook as "Notification Mutation Hook"
    participant Relay as "Relay Store"
    participant API as "GraphQL API"
    participant Counts as "Unread Count Queries"

    User->>Hook: Read, delete, or mark a scope complete
    Hook->>Relay: Apply optimistic updater
    Hook->>API: Commit mutation
    API-->>Hook: Completed or failed
    Hook->>Relay: Reconcile connection and category buckets
    Hook->>Counts: Refresh loaded entity and category counts
    Counts-->>Relay: Update normalized records
```

### Onboarding Progress

`onboardingProgressRelayQuery` reads tenant-level and user-level progress in one network-only operation. `OnboardingProgress` is the store-ready pair returned by the parser.

`syncOnboardingStore` converts generated step arrays to the application enum arrays and normalizes nullable timestamps and optional dialog IDs. It then writes both scopes into the onboarding store. `fetchOnboardingProgress` treats the backend as the source of truth for the current session, which prevents stale progress after a tenant switch. Null responses and network failures mark the store as loaded and return `null`, allowing non-suspending onboarding chrome to degrade gracefully. `refreshOnboardingProgress` provides the fire-and-forget app-shell entry point.

### Time Tracker Helpers

The time-tracker area centralizes all conversion and Relay cache behavior for timer state and manual entries.

`TimeEntryNodeShape` describes the subset of a time-entry node needed by the tracker. `TrackerClockState` is the shared display contract. `mapTimerToTrackerState` derives live worked time from the start instant and completed break duration, because the backend keeps active `durationSeconds` at zero. Paused timers use the pause instant, while running timers shift the live clock start by completed breaks.

Calendar-day helpers anchor date-only values at UTC midnight. This preserves the selected civil date across time zones. `moveInstantToCalendarDay` changes the day while retaining the UTC time of day, which prevents editing a timer entry from collapsing its real start time to midnight.

Other helpers provide:

- Inclusive local-day instant ranges for list filters.
- Safe parsing and formatting of `HH:MM:SS` durations.
- Conversion of raw ticket and organization IDs into Relay global IDs.
- Explicit global-ID encodings for clearing ticket or organization associations.
- Presentation mapping for recent completed entries.
- Relay updaters for starting, pausing, resuming, stopping, creating, deleting, and cancelling entries.
- A subscription set that tells mounted work-time surfaces when entries changed for a particular raw user ID.

```mermaid
flowchart LR
    TimerNode["Timer Node"] --> TimerMapper["mapTimerToTrackerState"]
    TimerMapper --> Clock["Tracker Clock"]
    CalendarInput["Calendar Date"] --> CalendarCodec["UTC Calendar-Day Codec"]
    CalendarCodec --> GraphqlInstant["GraphQL Instant"]
    Mutation["Timer Mutation"] --> CacheUpdater["Relay Cache Updater"]
    CacheUpdater --> RecentEntries["Recent Entries Connection"]
    CacheUpdater --> CurrentTimer["Current Timer Root Field"]
```

### User Summary

`userSummaryFieldsFragment` defines the one reusable user selection used by tables, pickers, chips, incident assignees, and related surfaces. `toUserSummary` standardizes name fallback, avatar URL construction, raw ID extraction, and deletion state.

The mapper preserves the distinction between a deleted user and a self-deleted user. Self-deleted users receive a null email because the stored email is a placeholder, while `deleted` and `selfDeleted` remain explicit flags for presentation and filtering.

## Data And Cache Invariants

The module relies on several invariants that should be preserved when extending it:

1. **Do not cast untrusted strings to GraphQL enums.** Normalize them and discard unknown values first.
2. **Distinguish omitted fields from explicit null.** Backend schema compatibility depends on omission for some optional inputs.
3. **Keep raw IDs and Relay global IDs separate.** Mutation inputs often require global IDs, while entity-scoped notification APIs and display contracts use raw IDs.
4. **Make optimistic updaters idempotent.** The same server event may arrive after an optimistic mutation or from another tab.
5. **Refresh aggregates after local updates.** Connection edits cannot recompute server-side category or employee aggregates.
6. **Treat the backend as authoritative after tenant changes.** Network-only onboarding hydration avoids acting on a stale client snapshot.
7. **Preserve nullable backend semantics.** Null connectivity, timestamps, images, and optional relationships carry meaningful state.

## Operational Flow

A typical page interaction follows this path:

1. A page or hook obtains application input, often from URL state or a form.
2. Graphql adapters normalize IDs, enum values, nullable fields, and date ranges.
3. Relay executes a generated query or mutation against the current environment.
4. Inline fragments are read once and mapped into stable domain contracts.
5. Relay updaters modify relevant connections and counters without waiting for a full page reload.
6. Aggregate or entity counts are refreshed when local cache changes cannot provide authoritative values.
7. Shared components render the normalized result.

## Testing And Change Guidance

When changing this module, test both the normal schema path and compatibility paths. Device filters should cover unknown enum values, empty-but-set selections, unsupported optional fields, and explicit false booleans. Notification changes should cover optimistic updates, duplicate live events, read versus archived transitions, category count changes, and unloaded entities. Time-tracker changes should cover UTC date round trips, paused and running timers, malformed duration labels, and raw-to-global ID conversion. User and directory mappers should cover missing names, images, connectivity, and deleted-account states.

Generated Relay operation types and schema enums should remain the source of truth for GraphQL shapes. If a backend field is optional or version-gated, preserve the omission behavior documented in the adapter rather than sending an undefined or null key by default.

## Ecosystem Context

OpenFrame OSS Frontend is an application that publishes the `openframe_console` Cargo artifact at version `0.1.0`. It consumes the `@flamingo-stack/openframe-frontend-core` package from the pinned package URL recorded in the repository ecosystem metadata and uses the NATS Rust client in the wider application. The Graphql module itself is part of the web application and does not publish a separate artifact.

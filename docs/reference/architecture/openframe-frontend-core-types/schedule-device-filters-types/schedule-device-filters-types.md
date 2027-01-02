# Schedule Device Filters Types

The Schedule Device Filters Types module documents the option contract for loading device filter facets for a schedule editor. Its implementation is the `useScheduleDeviceFilters` hook in [`use-schedule-device-filters.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/hooks/use-schedule-device-filters.ts).

The hook resolves filter facets for either the devices already assigned to a schedule or the devices available for assignment. It combines schedule-scoped Relay data with fleet-wide tag facets and returns the shared `DeviceFilters` shape used by device filtering controls.

## Purpose And Scope

Schedule editing exposes two related device sets:

- **Assigned devices**: devices currently selected to run the schedule.
- **Available devices**: devices eligible for selection, scoped by the schedule's supported platforms.

The module keeps those sets separate because their facet values and counts represent different populations. A fleet-wide device filter would describe every machine in the tenant rather than the rows shown by the schedule editor.

The module contains one public type:

| Type | Shape | Purpose |
| --- | --- | --- |
| `ScheduleDeviceFiltersOptions` | `prefetchOtherHalf?: boolean` | Controls whether the hook loads both assigned and available facet sets in one query. |

The file also defines the internal `ScheduleDeviceHalf` union, whose values are `assigned` and `available`, and exports the `useScheduleDeviceFilters` hook that consumes it.

## Architecture Overview

The module is an adapter between schedule-specific GraphQL fields, the fleet-wide device-filter hook, and the normalized filter model expected by the UI.

```mermaid
flowchart LR
    Editor["Schedule Editor"] --> Hook["useScheduleDeviceFilters"]
    Hook --> Relay["Relay Schedule Query"]
    Relay --> Scoped["Assigned Or Available Facets"]
    Hook --> Fleet["useDeviceFilters"]
    Fleet --> Tags["Fleet-Wide Tag Keys"]
    Scoped --> Mapper["toDeviceFilters"]
    Tags --> Mapper
    Mapper --> Model["DeviceFilters"]
    Model --> Funnel["Device Filter Controls"]
```

### Responsibilities

1. Accept the schedule identifier and the selected schedule half.
2. Build a deliberately unfiltered Relay request.
3. Optionally request both schedule halves to make tab switching synchronous after data is available.
4. Select the facet set matching the requested half.
5. Obtain fleet-wide tag keys as a temporary source for tag facets.
6. Normalize the two inputs with `toDeviceFilters`.
7. Memoize the normalized result so filter and table configuration objects remain stable between unrelated renders.

The hook does not apply the current device-list narrowing itself. The corresponding device list owns the narrowed query and reports its matching row total through its connection's `filteredCount`.

## Public Contract

### `ScheduleDeviceFiltersOptions`

`ScheduleDeviceFiltersOptions` is an optional configuration object:

```typescript
interface ScheduleDeviceFiltersOptions {
  prefetchOtherHalf?: boolean;
}
```

When omitted, `prefetchOtherHalf` is `false`. The hook requests only the half currently being viewed. When set to `true`, the Relay variables enable both `available` and `assigned` fields, allowing a picker to switch tabs without changing query variables or suspending the editor during the click.

### `ScheduleDeviceHalf`

The hook recognizes two facet populations:

```typescript
type ScheduleDeviceHalf = 'assigned' | 'available';
```

The value affects which response field is read after the query resolves. With prefetching enabled, it does not independently alter the Relay variables; both populations are requested together.

### Hook Signature

```typescript
function useScheduleDeviceFilters(
  scheduleId: string,
  half: ScheduleDeviceHalf,
  options?: ScheduleDeviceFiltersOptions,
): DeviceFilters;
```

The returned `DeviceFilters` value is suitable for the shared device-filter UI. The type is imported from the OpenFrame frontend core components package rather than declared by this module.

## Query Construction

The hook calls `useLazyLoadQuery` with the generated `ScheduleDeviceFiltersQueryType` and `scheduleDeviceFiltersRelayQuery`.

The variables are constructed as follows:

| Variable | Value | Meaning |
| --- | --- | --- |
| `scheduleId` | The hook argument | Identifies the schedule whose device sets are described. |
| `filter` | `toRelayDeviceFilter(UNFILTERED)` | Requests facet populations without applying the current funnel selection. |
| `search` | `null` | Does not narrow facet discovery by a text search. |
| `available` | `bothHalves || half === 'available'` | Requests available-device facets when selected or prefetched. |
| `assigned` | `bothHalves || half === 'assigned'` | Requests assigned-device facets when selected or prefetched. |

The query uses the following Relay options:

- `fetchPolicy: 'store-and-network'`, which permits cached data while refreshing from the network.
- `fetchKey: retryKey`, supplied by `useRetryKey`, so an error-boundary retry can force a fresh read.

```mermaid
flowchart TD
    Start["Hook Render"] --> Prefetch{"Prefetch Other Half?"}
    Prefetch -->|"Yes"| Both["Request Available And Assigned"]
    Prefetch -->|"No"| One{"Which Half?"}
    One -->|"available"| Available["Request Available Only"]
    One -->|"assigned"| Assigned["Request Assigned Only"]
    Both --> Query["Relay Query With Unfiltered Input"]
    Available --> Query
    Assigned --> Query
    Query --> Response["Schedule Response"]
```

## Facet Selection And Normalization

After Relay resolves, the hook reads `data.scriptSchedule`. It selects exactly one facet collection for the requested half:

- `assigned` selects `schedule?.assignedDeviceFilters`.
- `available` selects `schedule?.availableDeviceFilters`.

It then calls `useDeviceFilters(UNFILTERED)` to obtain fleet-wide facets. Only `fleetFacets.tagKeys` is passed to `toDeviceFilters`; the schedule-scoped response remains the source for the other facet dimensions.

This arrangement is intentional. Schedule-scoped fields describe the rows in the relevant set, while fleet-wide tag keys preserve tag choices even when a tag is absent from the currently assigned population. The implementation comment identifies this as a transitional behavior until scoped fields carry tags themselves.

```mermaid
flowchart TD
    ScheduleData["Schedule Facets"] --> Select["Select Requested Half"]
    FleetData["Fleet-Wide Device Facets"] --> TagKeys["Read Tag Keys Only"]
    Select --> Normalize["toDeviceFilters"]
    TagKeys --> Normalize
    Normalize --> Result["Normalized DeviceFilters"]
```

If `scriptSchedule` or the selected facet field is unavailable, the optional facet value is still passed to the mapper. The module therefore delegates empty-state and shape normalization behavior to `toDeviceFilters` instead of manufacturing a second default representation.

## Why The Query Is Unfiltered

The hook always sends `UNFILTERED`, including when the user has already selected values in the funnel. This is required for usable faceted search:

- The filter menu must continue offering values from dimensions the user has not selected.
- Applying the current selection to every facet query would cause the menu to collapse behind the first choice.
- The current schema cannot exclude only the facet's own dimension in a single request.

Consequently, the returned facet counts are totals for the selected schedule half, not counts matching every value currently displayed in the device table. The table query is responsible for narrowing rows and exposing the narrowed total through `filteredCount`.

## Interaction Flow

The following flow describes a typical schedule-device picker interaction.

```mermaid
sequenceDiagram
    participant Picker as Schedule Picker
    participant Hook as Filter Hook
    participant Relay as Relay Store And Network
    participant List as Device List
    Picker->>Hook: Request assigned or available facets
    Hook->>Relay: Read schedule facets with UNFILTERED
    Hook->>Relay: Read fleet tag keys with UNFILTERED
    Relay-->>Hook: Return scoped facets and tag keys
    Hook-->>Picker: Return normalized DeviceFilters
    Picker->>List: Apply selected device filter
    List-->>Picker: Report narrowed rows through filteredCount
    Picker->>Hook: Switch schedule half
    Hook-->>Picker: Read prefetched half without changing variables
```

With `prefetchOtherHalf` enabled, both facet collections are stored during the initial read. Switching between `assigned` and `available` changes the selected response field but keeps the query variables stable, avoiding an additional suspense transition in the picker.

## Rendering, Suspense, And Errors

`useLazyLoadQuery` can suspend while the schedule facet request is pending. The implementation is designed to render under the same Suspense boundary as the device list it narrows. A separate error boundary should own the facet funnel so a failed facet request removes or retries the filter controls without taking down the device rows.

The hook has no changing narrowing variable of its own. Once its unfiltered data settles, selecting values in the UI should be handled by the list query rather than by repeatedly reloading this hook's facet request.

A retry uses the `retryKey` returned by `useRetryKey`. The caller should preserve the intended error-boundary retry behavior rather than bypassing the hook with a manually constructed query.

## Performance Characteristics

### Prefetch Trade-Off

`prefetchOtherHalf` trades initial work for responsive tab switching:

- `false`: smaller initial response and one facet population per surface.
- `true`: both facet populations are fetched up front, reducing work during later tab changes.

A two-tab picker is the primary use case for prefetching. A surface that displays only one list should leave it disabled.

### Memoized Result

The final `toDeviceFilters` call is wrapped in `useMemo` with `facets` and `fleetFacets.tagKeys` as dependencies. This prevents a fresh filter object from being created on every render, which would otherwise rebuild table column definitions and filter groups during events such as typing in a search box.

The memoized value is recomputed when either the selected schedule facet collection changes or the fleet-wide tag-key list changes.

## Dependency Roles

| Dependency | Role in this module |
| --- | --- |
| `react` | Supplies `useMemo` for stable normalized output. |
| `react-relay` | Supplies `useLazyLoadQuery` for generated schedule facet data. |
| `@flamingo-stack/openframe-frontend-core/components/features` | Provides the shared `DeviceFilters` return type. |
| `useDeviceFilters` | Supplies fleet-wide tag keys. |
| `useRetryKey` | Provides a retry-sensitive Relay fetch key. |
| `toDeviceFilters` | Converts schedule facets and tag keys to the shared filter model. |
| `toRelayDeviceFilter` | Converts the local unfiltered criterion to Relay input. |
| `scheduleDeviceFiltersRelayQuery` | Defines the generated schedule facet read. |
| `UNFILTERED` | Documents and enforces the no-narrowing facet request. |

These dependencies are used as adapters and data sources; the module does not own device filtering, schedule mutation, device assignment, or row pagination.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between assigned and available populations.
2. Keep facet discovery unfiltered unless the GraphQL schema gains support for excluding the active dimension.
3. Keep `filteredCount` responsibility with the device list rather than presenting facet totals as visible-row totals.
4. Update both prefetch branches if Relay variable names or schedule response fields change.
5. Retain fleet-wide tag fallback until the scoped schedule fields provide equivalent tag coverage.
6. Preserve memoization unless all consumers are proven insensitive to object identity.
7. Keep the hook inside an appropriate Suspense boundary and isolate facet failures with a dedicated error boundary.

## Source Reference

The implementation documented here is maintained in [`apps/web/src/app/(app)/scripts/schedule/hooks/use-schedule-device-filters.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/hooks/use-schedule-device-filters.ts).
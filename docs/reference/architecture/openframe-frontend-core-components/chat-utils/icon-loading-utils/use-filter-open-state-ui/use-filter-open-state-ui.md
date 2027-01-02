# Use Filter Open State Ui

The Use Filter Open State Ui module provides lifecycle and query-state helpers for filter panels and filter sheets. It keeps per-list search text isolated, clears that text at the beginning of a new opening, and reports opening and closing transitions at layout-effect timing so consumers can prepare their first visible frame before the panel is painted.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in this repository. Its source is [`use-filter-open-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/use-filter-open-state.ts).

## Purpose And Scope

Use Filter Open State Ui covers three related concerns:

- **Filter query state:** Stores search text by list or section identifier while a filter panel is active.
- **Single-panel lifecycle notification:** Calls a host callback once when a panel opens and once when it closes or unmounts while open.
- **Grouped lifecycle notification:** Notifies eligible filter-sheet groups in one synchronous pass, allowing a host to batch the resulting loading or data requests.

The module does not render a panel, fetch options, manage URL parameters, or define filter-group presentation. It supplies state and lifecycle coordination for those higher-level components.

## Module Architecture

The module contains three exported hooks and one internal shared value. The hooks use React state and refs, together with the library's `useIsomorphicLayoutEffect`, to coordinate state changes with browser layout timing.

```mermaid
flowchart TD
    Host["Filter Panel Or Sheet Host"] --> QueryHook["useFilterQueries"]
    Host --> CallbackHook["useOpenChangeCallback"]
    Host --> GroupsHook["useGroupsOpenChange"]
    QueryHook --> QueryState["Queries By List Id"]
    CallbackHook --> PanelCallback["Single Open Change Callback"]
    GroupsHook --> GroupCallbacks["Eligible Group Callbacks"]
    QueryState --> FilterInputs["Search Fields"]
    PanelCallback --> Loading["Host Loading Or Options Request"]
    GroupCallbacks --> Batch["Synchronous Group Notification Pass"]
    Batch --> Loading
    LayoutEffect["Isomorphic Layout Effect"] --> CallbackHook
    LayoutEffect --> GroupsHook
```

### Runtime Dependency

All three hooks depend on React primitives:

- `useState` stores query values and the previous open-state marker.
- `useRef` preserves the latest callbacks and group collection without making callback identity part of the lifecycle dependency list.
- `useIsomorphicLayoutEffect` runs lifecycle synchronization at layout-effect timing in the browser while remaining suitable for environments that render on the server.

The source module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. The repository ecosystem records that artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Exported API

### `useFilterQueries`

```typescript
function useFilterQueries(isOpen: boolean): {
  queries: Record<string, string>;
  setQuery: (id: string, query: string) => void;
}
```

`useFilterQueries` manages search text for the lists or sections inside a filter panel. The returned `queries` object maps an arbitrary list identifier to its current query string. `setQuery` updates one identifier while preserving the other identifiers through a functional state update.

#### Opening Behavior

The hook tracks whether the query collection was open during the previous render. When `isOpen` changes to `true`, it replaces the current query object with the shared empty `NO_QUERIES` object. This means every new opening starts without search terms from an earlier session.

The reset happens on the opening edge rather than the closing edge. Consequently, a panel that is fading out can continue to read the queries associated with the state in which it was closed. A closed panel does not receive a new query object merely because it closed.

#### Query Isolation

Each list identifier has an independent value. Updating one list is conceptually equivalent to this operation:

```typescript
setQuery("operating-system", "macOS");
```

The hook does not trim, normalize, debounce, validate, or submit the query. Those responsibilities belong to the host or the search control that consumes the returned value.

### `useOpenChangeCallback`

```typescript
function useOpenChangeCallback(
  isOpen: boolean,
  onOpenChange: ((open: boolean) => void) | undefined,
): void;
```

`useOpenChangeCallback` turns the open state of one panel into lifecycle notifications:

- It calls the latest callback with `true` when an open lifecycle begins.
- It calls the latest callback with `false` when that open lifecycle ends.
- It also calls `false` when the component unmounts while still open.
- It does not call anything while `isOpen` is `false`.

The callback is stored in a ref. Therefore, a host may create a new callback function on each render without causing duplicate open or close notifications. The effect depends only on `isOpen`, while the ref is refreshed with the latest callback before lifecycle work runs.

### `useGroupsOpenChange`

```typescript
function useGroupsOpenChange(
  isOpen: boolean,
  groups: Array<{
    id: string;
    loadOnOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
  }>,
): void;
```

`useGroupsOpenChange` coordinates lifecycle notifications for filter-sheet groups. On an opening edge, it selects groups that have both `loadOnOpen` enabled and an `onOpenChange` callback. It then calls every selected callback with `true` in one synchronous loop.

On cleanup, it calls the corresponding group callback with `false`. The close callback is resolved from the latest `groups` collection by matching `id`; if a matching group is no longer present, the callback captured when the group opened is used as a fallback.

This preserves the invariant that a group notified of an opening is also notified of the corresponding close, even if the host rebuilds or changes the group list while the sheet is open.

## State And Lifecycle Model

The hooks distinguish between an opening transition and ordinary renders. Callback identity and group-array identity do not themselves start a new lifecycle.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Opening: isOpen becomes true
    Opening --> Open: layout effect notifies host
    Open --> Open: rerender or callback identity changes
    Open --> Closing: isOpen becomes false
    Open --> Unmounting: host unmounts while open
    Closing --> Closed: cleanup notifies false
    Unmounting --> Closed: cleanup notifies false
    Closed --> Closed: render while closed
```

For `useFilterQueries`, the related state transition is:

```mermaid
flowchart LR
    ClosedWithQueries["Closed With Previous Queries"] -->|"isOpen becomes true"| EmptyQueries["Shared Empty Query Object"]
    EmptyQueries -->|"setQuery"| ActiveQueries["Queries By List Id"]
    ActiveQueries -->|"isOpen becomes false"| ClosingQueries["Retain Queries During Fade Out"]
    ClosingQueries -->|"next opening"| EmptyQueries
```

## Opening Data Flow

The following flow describes a typical filter-sheet opening sequence:

```mermaid
sequenceDiagram
    participant Host as Filter Sheet Host
    participant Groups as useGroupsOpenChange
    participant Callback as useOpenChangeCallback
    participant Panel as Filter Panel
    participant Source as Options Source

    Host->>Groups: Render isOpen true and group definitions
    Host->>Callback: Render isOpen true and callback
    Groups->>Groups: Select loadOnOpen groups with callbacks
    Groups->>Host: Notify selected groups with true
    Callback->>Host: Notify panel with true
    Host->>Source: Start option loading or request
    Host->>Panel: Render loading rows and filter controls
    Source-->>Host: Return options
    Host->>Panel: Render loaded options
```

Because lifecycle work uses a layout effect, a host can update loading state before the browser paints the opened panel. The intended result is that the first visible frame contains loading rows rather than a stale or empty options state.

## Closing And Unmount Behavior

Closing and unmounting are handled through effect cleanup:

1. A hook opens when `isOpen` is `true` and emits `true`.
2. The panel may rerender any number of times while open without another `true` notification.
3. When `isOpen` becomes `false`, cleanup emits `false` for the active lifecycle.
4. If the component is removed while `isOpen` remains `true`, cleanup still emits `false`.
5. `useFilterQueries` does not clear query state during this cleanup, allowing an exiting panel to finish rendering with its last active values.
6. The next opening resets queries to the shared empty object.

This behavior is especially important when a filter panel is conditionally mounted or when a header, route, or responsive layout removes the component without first rendering it closed.

## Group Notification Semantics

The group hook applies the following selection and matching rules:

| Stage | Behavior |
| --- | --- |
| Opening selection | Include only groups with `loadOnOpen` truthy and `onOpenChange` defined. |
| Opening notification | Invoke every selected callback with `true` in one synchronous pass. |
| Rerender while open | Do not select or notify a new set of groups. |
| Closing notification | Match each originally notified group by `id` in the latest group collection. |
| Current callback | Use the matching group's latest callback when available. |
| Removed group | Fall back to the callback captured at opening. |
| Unmount while open | Run the same cleanup path and notify `false`. |

The `id` field is therefore a lifecycle identity, not merely display metadata. Hosts should keep it stable for the lifetime of a logical group.

## Recommended Integration Pattern

A host can combine the hooks when a filter sheet has both panel-level loading and group-level option loading:

```typescript
function FilterSheetHost({ isOpen, groups }: Props) {
  const { queries, setQuery } = useFilterQueries(isOpen);

  useOpenChangeCallback(isOpen, open => {
    if (open) {
      // Prepare panel-level data.
    } else {
      // Stop or release panel-level activity.
    }
  });

  useGroupsOpenChange(isOpen, groups);

  return renderFilterSheet({ queries, setQuery, groups });
}
```

The example shows the coordination contract rather than a complete UI implementation. The host remains responsible for rendering, request cancellation, loading-state storage, and handling returned option data.

## Design Invariants

The implementation establishes several useful invariants:

- **One notification per open lifecycle:** Callback changes do not retrigger an already active lifecycle.
- **Latest callback delivery:** Ref-backed callbacks avoid invoking stale host functions during cleanup.
- **Opening-edge query reset:** Query state is fresh when a new panel session begins but remains available during exit animation.
- **Stable empty state:** `NO_QUERIES` is a frozen shared object used when no list has a query.
- **Atomic group opening pass:** Eligible groups are all notified synchronously, which supports host-side batching.
- **Opening and closing symmetry:** Every group selected for `true` is paired with a `false` notification during cleanup.
- **Unmount safety:** An open component cannot silently disappear without receiving its close lifecycle notification.

## Edge Cases And Operational Guidance

### The Panel Starts Open

If `isOpen` is initially `true`, the hooks treat the initial layout-effect run as an opening lifecycle. This supports panels that are opened by a route, server-provided state, or a parent that mounts them already open.

### The Panel Is Closed Initially

No callback is invoked while initially closed. Query state begins at the shared empty object and is populated only through `setQuery`.

### Callback Functions Change During Opening

A newly rendered callback is stored before lifecycle cleanup runs. The close notification therefore uses the current callback for a still-present group or panel, rather than the callback from the original opening render.

### A Group Is Removed While Open

For groups, removal does not prevent the close notification. The hook falls back to the callback captured during the opening selection. Hosts should still use stable identifiers so replacement groups are not accidentally treated as the same logical group.

### Repeated Open And Close Cycles

Each transition from closed to open creates a fresh query session. Closing retains the current values until the next opening, at which point the query object is reset.

## Testing Considerations

Tests for consumers of Use Filter Open State Ui should verify behavior rather than implementation details:

- A query is stored under the correct identifier.
- Updating one identifier preserves other query values.
- Opening after a prior session starts with no queries.
- Closing does not prematurely clear queries needed by an exit animation.
- A single panel receives exactly one `true` and one `false` notification per lifecycle.
- Unmounting an open panel emits `false`.
- Groups without `loadOnOpen` are ignored.
- Groups without callbacks are ignored.
- All eligible groups receive `true` in the opening pass.
- The matching current callback receives `false` on cleanup.
- A removed group uses its opening callback as the close fallback.
- Callback identity changes do not produce duplicate lifecycle events.

## Relationship To The Frontend System

Use Filter Open State Ui is a small coordination layer inside the OpenFrame Frontend Core component library. It is most relevant to filter controls that load options lazily, including column-dropdown sections and filter-sheet groups. The module works alongside the consuming application's filter UI and option-loading code but does not own those components.

For implementation details, consult the verified source file in the OpenFrame OSS Library: [`use-filter-open-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/use-filter-open-state.ts).

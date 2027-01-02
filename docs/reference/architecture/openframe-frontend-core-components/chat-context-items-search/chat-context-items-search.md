# Chat Context Items Search

The Chat Context Items Search module provides the item-level search experience used when a user selects records for chat context, a playbook, or a record field. It owns the transient search state, delays host data reads until typing settles, focuses the search control when the level opens, and coordinates loading and retry behavior around host-rendered results.

The module is supplied by the OpenFrame Frontend Core artifact and runs inside this repository's web application. Its implementation is in [`context-items-search.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/context-items-search.tsx).

## Responsibilities

The module has four primary responsibilities:

- Maintain the immediate query and its debounced counterpart.
- Render an accessible search input for one `ChatContextEntityType`.
- Pass stable search arguments to a host-provided `renderItems` function.
- Provide loading, error, retry, selection, and search-level reset behavior without owning the host's record data.

It is deliberately an item-level component rather than a complete picker. The surrounding picker decides which entity type is active, which items are selected, and how the selected items are ultimately attached to a conversation or form.

## Module Position

The module is part of the chat context-selection surface in `@flamingo-stack/openframe-frontend-core`. It sits between a picker or record-field shell and the host-specific list implementation:

```mermaid
flowchart TD
    PickerShell["Chat Context Picker or Record Field"] --> SearchLevel["Context Items Search"]
    SearchLevel --> SearchState["useItemsSearch"]
    SearchLevel --> HostRenderer["Host renderItems Function"]
    HostRenderer --> ItemsBoundary["Context Items Loading and Error Boundary"]
    ItemsBoundary --> ItemsList["Context Items List"]
    ItemsList --> Selection["Selected Keys and onToggle"]
```

The source file is part of the OpenFrame Frontend Core library, while the host callback determines how items are fetched and rendered for a specific application. This keeps entity-specific data access outside the reusable search level.

## Core Components

### `useItemsSearch`

`useItemsSearch(initial = '')` is the stateful search hook. It returns an `ItemsSearch` object with these members:

| Member | Purpose |
| --- | --- |
| `query` | The value currently shown in the input. |
| `setQuery` | Updates the immediate input value. |
| `debounced` | The trimmed value exposed to the data-rendering layer after the debounce interval. |
| `clear` | Clears both the visible query and the debounced query. |
| `current` | Returns the latest trimmed query synchronously. |

The hook starts both query values at `initial`. Each query change schedules a timer for `RECORD_SEARCH_DEBOUNCE_MS`, which is 300 milliseconds. A later change cancels the previous timer. When the timer completes, the hook trims the input before updating `debounced`.

The hook also stores the latest query in a ref. This allows `current` to remain a stable callback while still returning the newest trimmed value, which is useful when a close or submit action needs the value immediately rather than waiting for a render.

```mermaid
sequenceDiagram
    participant User as User
    participant Input as Search Input
    participant Hook as useItemsSearch
    participant Timer as Debounce Timer
    participant Host as Host Renderer

    User->>Input: Types text
    Input->>Hook: setQuery(value)
    Hook->>Timer: Schedule 300 millisecond update
    User->>Input: Continues typing
    Hook->>Timer: Cancel previous timer
    Hook->>Timer: Schedule new update
    Timer-->>Hook: Timer completes
    Hook->>Hook: Trim query
    Hook->>Host: Re-render with debounced query
```

### `ContextItemsSearchProps`

`ContextItemsSearchProps` defines the contract between the search level and its host:

| Property | Role |
| --- | --- |
| `type` | The active `ChatContextEntityType`; its `label` is used in the placeholder and accessible label, and its `type` is passed to the host renderer. |
| `search` | The `ItemsSearch` state returned by `useItemsSearch` or an equivalent implementation. |
| `renderItems` | A host-provided renderer that receives the entity type, debounced query, selected keys, toggle handler, and limit state. |
| `selectedKeys` | The keys currently selected by the surrounding picker. |
| `onToggle` | Called by the rendered list when a `ChatContextItem` is selected or deselected. |
| `atLimit` | Indicates that the surrounding picker has reached its selection limit. |
| `onEnter` | Optional callback invoked when Enter is pressed on a non-composing search input. |

The component does not interpret item contents. It forwards selection and limit information to the host-rendered list, preserving the host's control over item presentation and behavior.

### `ContextItemsSearch`

`ContextItemsSearch` renders the complete item-level view:

1. It creates a search input with a search icon.
2. It focuses that input on mount using `requestAnimationFrame`.
3. It uses the entity type label in `aria-label` and placeholder text.
4. It forwards input changes to `search.setQuery`.
5. It invokes `onEnter` only when Enter is pressed, an `onEnter` callback exists, and the input is not in an IME composition state.
6. It renders host items through the loading and error boundary chain.

The input is controlled by `search.query`, so the visible value always reflects the search state supplied by the parent.

### `ContextItems`

`ContextItems` wraps the host-rendered list in `LoadingSuspense` with the label `Loading items`. Its purpose is to provide the loading scope in which the fallback list is rendered. It does not fetch records itself.

### `ItemsSearch`

`ItemsSearch` is the public state shape shared by the search input and its parent. The separation between `query` and `debounced` is important: typing remains responsive, while the host data layer receives fewer reads.

### `ContextItems`

The `ContextItems` function is the loading-aware entry point for rendering results. It delegates the actual result rendering to an internal reader so the same component can display a list skeleton while the host renderer is suspended.

## Rendering and Loading Flow

The result area uses two independent control layers:

- `QueryErrorResetBoundary` resets React Query's cached suspense error state.
- `ContextErrorBoundary` displays the user-facing failure row and resets when the entity type or debounced query changes.
- `LoadingSuspense` displays the loading state while the host renderer is suspended.
- `ContextItemsReader` chooses between a deterministic skeleton list and the host renderer.

```mermaid
flowchart TD
    Start["Debounced Type or Query Changes"] --> ResetKey["Build reset key from type and query"]
    ResetKey --> QueryBoundary["Query Error Reset Boundary"]
    QueryBoundary --> ContextBoundary["Context Error Boundary"]
    ContextBoundary --> Suspense["Loading Suspense"]
    Suspense --> Reader["Context Items Reader"]
    Reader --> LoadingCheck{{"Loading Scope Active?"}}
    LoadingCheck -->|"Yes"| Skeleton["Empty Context Items List with Loading Scope"]
    LoadingCheck -->|"No"| Host["Call Host renderItems"]
    Host --> Success["Render Host Items"]
    Host --> Failure["Render Failed to Load Row"]
    Failure --> Retry["Reset Query Error and Retry Boundary"]
    Retry --> QueryBoundary
```

### Loading State

When `useLoadingScope()` reports an active loading scope, `ContextItemsReader` renders `ContextItemsList` with:

- An empty item array.
- An empty `NO_SELECTED_KEYS` set.
- `LOADING_NOOP` as the toggle handler.
- `atLimit` set to `false`.

This gives the list component a stable, non-selectable input while its own skeleton rows are displayed. The loading state cannot mutate the parent's selection.

### Successful State

Outside the loading scope, the reader invokes `renderItems(args)`. The argument object contains:

```text
{
  type: type.type,
  query: search.debounced,
  selectedKeys,
  onToggle,
  atLimit
}
```

The host renderer owns the data-fetching strategy and returns the list UI. The search module therefore supports different record sources without embedding a particular API, query library, or entity schema.

### Error State and Retry

A failed suspended read displays a compact row containing `Failed to load` and a `Retry` action. The retry action performs both operations required for a React Query suspense failure:

1. Calls `reset()` from `QueryErrorResetBoundary` to clear the cached error state.
2. Calls the error boundary's retry function to retry rendering.

The `ContextErrorBoundary` receives a reset key in the form `type.type:debounced query`. Changing entity type or settled query causes a fresh boundary state, preventing a previous failure from persisting across a new search.

## Input Behavior

The input is intentionally controlled and keyboard-aware.

### Focus

On mount, the component schedules focus with `requestAnimationFrame`. This lets the surrounding picker finish its render before focus is applied. The scheduled frame is canceled during unmount, preventing a stale focus attempt.

### Debouncing and Trimming

The input displays exactly what the user has typed, including temporary leading or trailing spaces. The host renderer receives a trimmed query only after 300 milliseconds without another change. This avoids unnecessary data-layer work for every keystroke and avoids searching for accidental surrounding whitespace.

Calling `clear()` immediately sets both values to an empty string. This is useful when leaving an item level or entering a new level because stale settled results should not remain visible.

### Enter Handling

If `onEnter` is supplied, Enter invokes it after preventing the browser's default behavior. Enter is ignored when:

- No `onEnter` callback was supplied.
- The key is not Enter.
- The input is in an active composition sequence, such as an IME text-entry session.

The composition guard prevents a partially composed character from being treated as a submit action.

## Selection and Limits

Selection is owned by the surrounding picker or record field. The module receives a `Set<string>` through `selectedKeys` and passes it to the host renderer. When a rendered item is toggled, the host list calls `onToggle` with the full `ChatContextItem`.

The module also forwards `atLimit`. It does not disable or reinterpret selection itself; the host-rendered list decides how the limit affects each row. During loading, the limit is forced to `false` because no selectable records are present.

```mermaid
flowchart LR
    ParentState["Picker Selection State"] --> SelectedKeys["selectedKeys Set"]
    ParentState --> Limit["atLimit"]
    SearchModule["Context Items Search"] --> HostArgs["Host renderItems Arguments"]
    SelectedKeys --> HostArgs
    Limit --> HostArgs
    HostArgs --> Rows["Host Rendered Rows"]
    Rows --> Toggle["onToggle Chat Context Item"]
    Toggle --> ParentState
```

## Integration Contract

A host integrating the module should:

1. Create search state with `useItemsSearch`.
2. Provide one `ChatContextEntityType` for the active level.
3. Implement `renderItems` using the host's data access and item presentation.
4. Supply the current selected key set and a selection toggle callback.
5. Pass the current selection-limit state.
6. Optionally handle Enter through `onEnter`.

The host renderer should treat `args.query` as the settled, trimmed query and should key its data reads on the supplied `type` and `query`. It should render a `ContextItemsList` or an equivalent result surface and preserve the selection contract.

The module is designed to be reused by multiple surfaces represented in the surrounding component tree, including the chat context picker, a playbook record picker, and a playbook record field. Those surfaces can share the search behavior while providing different item sources and selection policies.

## Data and Dependency Boundaries

The module's direct implementation dependencies are small:

| Dependency | Function in this module |
| --- | --- |
| React state and lifecycle APIs | Manage query state, delayed updates, input focus, and callback stability. |
| TanStack Query `QueryErrorResetBoundary` | Reset suspense query errors during retry. |
| `SearchIcon` | Displays the search affordance. |
| `LoadingSuspense` | Establishes the loading fallback and loading scope. |
| `Button` | Renders the retry action. |
| `useLoadingScope`, `LOADING_NOOP` | Detect loading mode and prevent selection mutation in the fallback. |
| `ContextErrorBoundary` | Provides query-keyed error recovery. |
| `ContextItemsList` | Supplies the list and loading-row presentation. |
| Chat context item types | Define entity type, item, and picker-renderer contracts. |

It has no direct network call, cache query, or record normalization logic. Those concerns belong to the `renderItems` implementation supplied by the application or host component.

## State Transition Summary

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Typing: "setQuery called"
    Typing --> Typing: "Input changes before 300 milliseconds"
    Typing --> Settled: "Timer completes"
    Settled --> Loading: "Host renderer suspends"
    Settled --> Results: "Host renderer succeeds"
    Settled --> Error: "Host renderer fails"
    Loading --> Results: "Host renderer resolves"
    Loading --> Error: "Host renderer rejects"
    Error --> Loading: "Retry pressed"
    Error --> Settled: "Type or query reset key changes"
    Results --> Typing: "User changes input"
    Results --> Ready: "clear called"
    Settled --> Ready: "clear called"
```

## Operational Considerations

- **Request volume:** The 300-millisecond debounce limits reads during rapid typing, but the host remains responsible for cancellation, caching, pagination, and result freshness.
- **Whitespace:** Only the settled query is trimmed. This preserves natural input editing while ensuring the data layer receives a normalized search term.
- **Error recovery:** Retry must reset both the query error boundary and the React Query suspense error. The implementation intentionally performs both actions.
- **Selection safety:** The loading fallback uses an empty selection set and a no-op toggle callback, so skeleton rows cannot change application state.
- **Entity isolation:** The error reset key includes the entity type, ensuring a failure for one record type does not incorrectly carry over to another.
- **Accessibility:** The input has an entity-specific accessible label and placeholder. The host-rendered rows remain responsible for their own row semantics and keyboard behavior.
- **IME support:** Enter is not treated as submit while composition is active, which is required for reliable multilingual input.

## Testing Guidance

Tests for this module should cover behavior rather than implementation details:

- The initial query and debounced value equal the supplied initial value.
- A query update changes the visible value immediately but updates `debounced` only after the debounce interval.
- A later query update cancels the previous pending update.
- Settled queries are trimmed before reaching `renderItems`.
- `clear()` empties both query values.
- `current()` returns the latest trimmed query without requiring a new render.
- The input receives focus after the component mounts and does not focus after unmount.
- Enter calls `onEnter` and prevents the default action when composition is inactive.
- Enter does not call `onEnter` during composition.
- The host renderer receives type, settled query, selected keys, toggle callback, and limit state.
- Loading mode renders an empty, non-selectable list.
- A rendering failure shows the failure row.
- Retry resets the query error boundary and retries the failed render.
- Changing the type or settled query resets the error boundary.

## Summary

Chat Context Items Search is a reusable coordination layer for searching and selecting context records. `useItemsSearch` separates responsive input from settled search terms, `ContextItemsSearch` provides the interaction surface, and `ContextItems` supplies loading and failure handling around a host-owned renderer. The result is a consistent picker experience without coupling the core component to any one record backend or entity type.

# Hooks State Use Cursor Pagination State

The Hooks State Use Cursor Pagination State module provides shared React state and event handling for cursor-based list pagination. It combines URL-backed search and cursor parameters with initial-load coordination, search-change detection, and asynchronous next-page and reset handlers.

The module is published by the OpenFrame Frontend Core library and consumed at runtime by the OpenFrame frontend application. Its primary entry point is `useCursorPaginationState`.

## Purpose and Responsibilities

The Hooks State Use Cursor Pagination State module removes repeated pagination coordination from list components. It is responsible for:

- Reading `search` and `cursor` from URL state through `useApiParams`.
- Maintaining an editable local search value.
- Synchronizing search changes back to the URL and clearing the cursor when the search changes.
- Calling the initial-load callback exactly once for the current URL state.
- Waiting for an asynchronous initial load before enabling the remaining synchronization effects.
- Detecting search changes after the initial load and resetting page-progress state.
- Updating the cursor before fetching the next page or returning to the first page.
- Exposing the underlying URL parameter accessors for advanced list integrations.

The hook does not fetch records itself. The consuming component supplies the callbacks and fetch functions that know how to call the relevant API.

## Module Architecture

The module is a coordination layer between a list component, URL state, and the component's data-fetching implementation.

```mermaid
flowchart TD
    ListComponent["Paginated List Component"] --> Hook["useCursorPaginationState"]
    Hook --> ApiParams["useApiParams"]
    ApiParams --> Url["URL search and cursor"]
    Hook --> InitialLoad["onInitialLoad callback"]
    Hook --> SearchChange["onSearchChange callback"]
    Hook --> PageFetch["Consumer fetch functions"]
    PageFetch --> DataSource["API or GraphQL data source"]
```

`useCursorPaginationState` owns coordination state, while the list component owns records, loading state, errors, and the actual data request. The hook's dependency on `useApiParams` is therefore a state-management dependency rather than a data-access dependency.

## Core API

### `UseCursorPaginationStateOptions`

The options object contains the callbacks required to connect pagination state to a list's data-loading logic.

| Option | Type | Purpose |
| --- | --- | --- |
| `debounceMs` | `number`, optional | Documents the intended search debounce delay and defaults conceptually to 300 milliseconds. In the current implementation, this option is declared but is not read by the hook. |
| `onInitialLoad` | `(search: string, cursor: string \| null) => void \| Promise<unknown>` | Runs once after mount using the current URL search and cursor. |
| `onSearchChange` | `(search: string) => void \| Promise<unknown>` | Runs after the initial load when the URL-backed search value changes. |

The initial-load callback receives `null` when no cursor is present. This distinguishes the first page from a cursor supplied by a refreshed or deep-linked URL.

### `CursorPaginationStateReturn`

The return value exposes four groups of capabilities.

| Group | Members | Description |
| --- | --- | --- |
| Search | `searchInput`, `setSearchInput` | Local editable search state and its setter. |
| Page-progress tracking | `hasLoadedBeyondFirst`, `setHasLoadedBeyondFirst` | Indicates whether the consumer has successfully loaded beyond the first page. |
| Pagination handlers | `handleNextPage`, `handleResetToFirstPage` | Coordinated cursor updates and asynchronous fetch completion. |
| Advanced URL access | `params`, `setParam`, `setParams` | Parsed URL state and the underlying parameter write functions. |

The `params` object follows the local schema and contains `search` and `cursor` as strings. Empty values are represented as empty strings because both schema entries declare an empty-string default.

## URL State Model

The hook defines this URL schema:

```typescript
const urlSchema = {
  search: { type: 'string', default: '' },
  cursor: { type: 'string', default: '' },
};
```

The URL is the durable source for the current search and cursor. The local `searchInput` state is an editing surface that is initialized from `params.search`. When a search value is written back to the URL, the cursor is cleared in the same parameter update so a new search starts at the first page.

```mermaid
flowchart LR
    Input["Search input"] --> LocalState["searchInput state"]
    LocalState --> UrlWrite["setParams search and cursor"]
    UrlWrite --> Url["URL"]
    Url --> Parsed["params.search and params.cursor"]
    Parsed --> Initial["Initial load"]
    Parsed --> SearchEffect["Search-change detection"]
```

`useApiParams` also provides the lower-level `setParam` and `setParams` functions. The hook uses `setParams` for the coupled search-and-cursor update, `setParam` for cursor-only page transitions, and returns both for consumers that need additional URL-backed state behavior.

## Initial Load Lifecycle

Initial loading is guarded by two pieces of state:

- `initialLoadCount` starts at `0` and changes to `1` after the initial callback settles.
- `isInitialLoadInProgress` starts as `true` and gates all other synchronization effects until the initial callback completes.

The initial-load effect reads the latest `params` through `paramsRef`, records the initial search in `lastSearchRef`, marks the hook as beyond the first page when the URL already contains a cursor, and then invokes `onInitialLoad`.

Both synchronous and asynchronous callbacks are supported. A rejected promise is logged, and the `finally` path still unlocks the hook so a failed initial request does not leave URL synchronization permanently disabled.

```mermaid
stateDiagram-v2
    [*] --> Initializing
    Initializing --> InitialCallback: mount
    InitialCallback --> Ready: callback resolves or rejects
    Ready --> SearchChanged: URL search changes
    SearchChanged --> Ready: onSearchChange settles
    Ready --> NextPage: next-page handler
    NextPage --> Ready: fetch completes
    Ready --> FirstPage: reset handler
    FirstPage --> Ready: fetch completes
```

## Search Synchronization

Search behavior has two directions.

### Local Input to URL

After initial loading has completed, the hook compares `searchInput` with `params.search`. When they differ, it writes both values through `setParams`:

- `search` becomes the new input value.
- `cursor` becomes an empty string.

This ensures that changing the search term invalidates the old cursor.

### URL to Local Input

The hook also watches `params.search` for external URL changes, such as a tab switch or another component clearing parameters. When the URL value differs from the latest local input, it updates `searchInput` and sets a short-lived `isSyncingFromUrl` guard. That guard prevents the URL-to-input update from immediately being written back as a second local-to-URL update.

The hook stores the latest search input, callback references, and parameter object in refs. These refs let synchronization effects use current values without making the mount-only initial-load effect re-run whenever a callback identity or parameter object changes.

## Search-Change Detection

After the initial load is complete, the hook compares the current URL search value with `lastSearchRef`.

When the value changes, it:

1. Updates `lastSearchRef`.
2. Sets `hasLoadedBeyondFirst` to `false`.
3. Calls `onSearchChange` with the new search value.
4. Logs a rejected asynchronous callback instead of leaving an unhandled promise rejection.

The callback is triggered from the URL-backed value, not directly from `setSearchInput`. This means the URL write is the boundary at which a search is considered active.

## Pagination Handlers

### `handleNextPage`

`handleNextPage(endCursor, fetchFn)` performs the following sequence:

1. Writes `endCursor` to the URL's `cursor` parameter.
2. Awaits the supplied `fetchFn`.
3. Sets `hasLoadedBeyondFirst` to `true` after the fetch completes.

The state flag therefore represents a completed next-page fetch rather than merely an attempted navigation.

### `handleResetToFirstPage`

`handleResetToFirstPage(fetchFn)` performs the inverse sequence:

1. Clears the URL's `cursor` parameter.
2. Awaits the supplied `fetchFn`.
3. Sets `hasLoadedBeyondFirst` to `false` after the fetch completes.

The hook does not catch errors from either supplied fetch function. Consumers should handle request failures in their own data-loading layer if they need error-specific UI or recovery behavior.

```mermaid
sequenceDiagram
    participant User as List User
    participant List as Paginated List
    participant Hook as Pagination Hook
    participant Url as URL State
    participant Api as Data API
    User->>List: Request next page
    List->>Hook: handleNextPage(endCursor, fetchFn)
    Hook->>Url: Set cursor
    Hook->>Api: Invoke fetchFn
    Api-->>Hook: Page result
    Hook-->>List: Set hasLoadedBeyondFirst true
    User->>List: Return to first page
    List->>Hook: handleResetToFirstPage(fetchFn)
    Hook->>Url: Clear cursor
    Hook->>Api: Invoke fetchFn
    Api-->>Hook: First-page result
    Hook-->>List: Set hasLoadedBeyondFirst false
```

## Component Integration

A consuming list normally connects the hook to its own query or request function. The callbacks should use the search and cursor arguments supplied by the hook rather than reading stale values from a render closure.

```typescript
const pagination = useCursorPaginationState({
  onInitialLoad: (search, cursor) =>
    fetchRows({ search, cursor }),
  onSearchChange: (search) =>
    fetchRows({ search, cursor: null }),
});

const loadNext = (endCursor: string) =>
  pagination.handleNextPage(endCursor, () =>
    fetchRows({
      search: pagination.params.search,
      cursor: endCursor,
    }),
  );
```

The exact query shape is application-specific. The hook only standardizes the state transition and the ordering between URL updates, fetch completion, and page-progress flags.

## Interaction With Cursor Pagination Infrastructure

The module is the state layer for a broader cursor-pagination pattern. The adjacent cursor pager utilities determine how a server cursor is interpreted, including forward and backward traversal, stale cursor detection, and previous-page history. The present hook does not implement those server-side page semantics; it exposes the cursor and transition handlers that a pager or list component can use.

The broader integration commonly has these responsibilities:

| Layer | Responsibility |
| --- | --- |
| Hooks State Use Cursor Pagination State | URL search and cursor state, lifecycle gates, and fetch sequencing. |
| Cursor pager logic | Page direction, page size, previous-page behavior, and stale-cursor interpretation. |
| List or table component | Rows, loading state, errors, empty states, and rendering. |
| Data client | API or GraphQL request execution and response normalization. |

A cursor-dependent list should also ensure that filters, sorting, and search invalidate a cursor that was produced under older query conditions. The hook itself resets its own cursor when search changes; additional filter or sort invalidation must be coordinated by the surrounding URL-state configuration.

## State and Effect Invariants

The implementation maintains several important invariants:

- `onInitialLoad` is invoked once per hook mount.
- Search-change detection is disabled until the initial callback has settled.
- A cursor present on the initial URL marks the state as beyond the first page.
- Search changes clear the cursor before the new search is fetched.
- URL-originated search changes do not create a synchronization loop.
- `hasLoadedBeyondFirst` changes to `true` only after a next-page fetch resolves.
- `hasLoadedBeyondFirst` changes to `false` after a reset fetch resolves or after a search change is detected.
- Rejected initial-load and search-change callbacks are logged by the hook.
- The hook does not own record data or request cancellation.

## Error and Concurrency Considerations

The hook intentionally separates coordination from request policy.

- Initial-load and search-change callback failures are caught and logged internally.
- Next-page and reset fetch failures propagate to the caller because those handlers are `async` and do not catch the supplied fetch function's rejection.
- A consumer should avoid starting conflicting page transitions from multiple controls unless its request layer serializes or cancels them.
- The URL is updated before the supplied page fetch begins. A failed request can therefore leave the URL describing the attempted page; the consuming component must decide whether to restore the previous cursor.
- Callback identities are stabilized internally through refs for initial loading, but `onSearchChange` remains an effect dependency because search-change behavior must follow the current callback.

## Testing Guidance

Tests for a consumer or a future change to this module should cover:

1. Mounting with no URL parameters calls `onInitialLoad` with an empty search and `null` cursor.
2. Mounting with a cursor passes that cursor to `onInitialLoad` and marks the state beyond the first page.
3. An asynchronous initial callback blocks search synchronization until it settles.
4. A rejected initial callback still unlocks the hook and logs the failure.
5. Changing local search writes the new search and clears the cursor.
6. An external URL search change updates the local input without causing a write loop.
7. A post-load search change resets page-progress state and invokes `onSearchChange` once.
8. `handleNextPage` writes the cursor, awaits the fetch, and then marks the state beyond the first page.
9. `handleResetToFirstPage` clears the cursor, awaits the fetch, and then clears page-progress state.
10. A rejected next-page or reset fetch remains observable to the caller.

## Source and Ownership

The implementation is defined in the OpenFrame OSS Library source file:

[View `use-cursor-pagination-state.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/use-cursor-pagination-state.ts)

The OpenFrame OSS Frontend application consumes the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded for this repository. Changes to this module should therefore be reviewed as library behavior changes even when the immediate consumer is an application list or table.

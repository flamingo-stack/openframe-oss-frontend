# Hooks Ui Use Search

The Hooks Ui Use Search module provides reusable asynchronous search state management for OpenFrame frontend applications. It owns the raw query, debounces user input, enforces a minimum query length, invokes an application-supplied search function, converts domain records into UI search results, and exposes loading, error, and reset state.

The module is implemented and published by the OpenFrame frontend core library consumed by this repository. The source implementation is [`use-search.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-search.ts).

## Module Role

Hooks Ui Use Search is an adapter between an input component and an asynchronous search backend:

- The caller supplies `searchFn` for retrieving raw records.
- The caller supplies `mapResult` for converting each record into a `SearchResult`.
- The hook controls query and result state across renders.
- Debouncing limits requests while the user is typing.
- A minimum query length prevents searches for incomplete input.
- Cancellation guards prevent an obsolete request from overwriting newer state.

The hook is deliberately backend-agnostic. It does not know whether the search function uses GraphQL, REST, local data, or another transport.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Search Consumer"] --> Hook["useSearch Hook"]
    Hook --> Debounce["useDebounce"]
    Hook --> SearchFn["Caller Search Function"]
    SearchFn --> Backend["Search Backend"]
    Hook --> Mapper["Caller Result Mapper"]
    Mapper --> Result["SearchResult[]"]
    Result --> Input["Search Input UI"]
    Hook --> State["Loading And Error State"]
    State --> Input
```

The hook is part of the `openframe-frontend-core` artifact rather than an application-specific search page. Applications compose it with a search input or another result presentation component. The related `SearchResult` contract is defined by the library's UI search-input component and includes an `id`, a `title`, and optional description, path, type, icon, and metadata fields.

## Core Components

### UseSearchConfig

`UseSearchConfig<T>` describes the integration points and timing policy:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `searchFn` | `(query: string) => Promise<T[]>` | Required | Asynchronously retrieves raw records for a query. |
| `mapResult` | `(item: T) => SearchResult` | Required | Converts one raw record into a display-ready result. |
| `debounceMs` | `number` | `300` | Delay before the current query becomes searchable. |
| `minQueryLength` | `number` | `2` | Minimum debounced query length required to search. |

The generic parameter `T` lets the hook preserve the application's domain type until mapping occurs. The hook itself always returns normalized `SearchResult` values.

### UseSearchReturn

`UseSearchReturn` exposes the state and controls needed by a search surface:

| Property | Type | Description |
| --- | --- | --- |
| `query` | `string` | Current, immediately updated input value. |
| `setQuery` | `(q: string) => void` | Updates the current query. |
| `results` | `SearchResult[]` | Mapped results from the latest accepted search. |
| `isLoading` | `boolean` | Indicates that an eligible search is running. |
| `error` | `string \| null` | Error message from the latest accepted failed search. |
| `clearResults` | `() => void` | Clears results and the error without changing the query. |

### useSearch

`useSearch<T>(config)` is the stateful hook. It initializes with an empty query, no results, no error, and a non-loading state. It returns the `UseSearchReturn` object described above.

## Search Lifecycle

```mermaid
flowchart TD
    Start["User Changes Query"] --> Immediate["Update query Immediately"]
    Immediate --> Wait["Wait For debounceMs"]
    Wait --> Threshold{"Meets minQueryLength?"}
    Threshold -->|"No"| Reset["Clear Results, Loading, And Error"]
    Threshold -->|"Yes"| Begin["Set Loading And Clear Error"]
    Begin --> Request["Call searchFn"]
    Request --> Success{"Request Succeeds?"}
    Success -->|"Yes"| Map["Map Raw Items With mapResult"]
    Map --> Publish["Publish Results And Stop Loading"]
    Success -->|"No"| Failure["Publish Error And Empty Results"]
    Failure --> Stop["Stop Loading"]
    Publish --> Stop
    Reset --> Ready["Ready For Next Query"]
    Stop --> Ready
```

### Query And Debounce State

`query` changes immediately when `setQuery` is called. The hook passes that value to the shared `useDebounce` utility with the configured delay. The debounced value is the value used for eligibility checks and backend requests, so rapid keystrokes normally produce one request after typing pauses.

A delay of `0` is valid and effectively removes the waiting period, subject to the normal React effect scheduling behavior. Negative or otherwise invalid timing values are not normalized by this hook; callers should provide a sensible delay.

### Minimum Query Length

The hook considers a query searchable only when both conditions are true:

1. The debounced query is non-empty.
2. Its length is at least `minQueryLength`.

When the debounced query falls below the threshold, the hook clears the result list, sets loading to `false`, and clears the error. This reset occurs during the render that observes the eligibility change so stale results do not remain visible for an extra painted frame.

### Request Execution

For an eligible query, an effect starts an asynchronous request. Before calling `searchFn`, it sets `isLoading` to `true` and clears the previous error. On success, it maps every raw item with `mapResult` and stores the resulting `SearchResult[]`. On failure, it stores the error message and replaces the results with the shared empty result array.

The hook uses the original `Error.message` when the thrown value is an `Error`. For other thrown values, it reports `Search failed`.

### Cancellation And Stale Requests

Each request gets a local `cancelled` flag. Cleanup marks that request as cancelled when the debounced query or relevant search configuration changes, or when the component unmounts. Result, error, and loading updates are performed only while the request remains current.

This prevents an older, slower response from replacing the result of a newer query. Cancellation does not abort the underlying promise or network request; it prevents its state updates from being applied.

```mermaid
sequenceDiagram
    participant User
    participant Hook
    participant Backend
    participant UI
    User->>Hook: Set query
    Hook->>Hook: Debounce query
    Hook->>Backend: Search eligible query
    Hook->>UI: isLoading becomes true
    User->>Hook: Set a newer query
    Hook->>Hook: Mark prior request cancelled
    Backend-->>Hook: Prior response arrives
    Hook-->>UI: Ignore cancelled response
    Hook->>Backend: Search newer query
    Backend-->>Hook: Current response arrives
    Hook->>UI: Publish mapped results
```

## Function Identity Strategy

Callers commonly define `searchFn` and `mapResult` inline. Their function identities can therefore change whenever the parent renders, even when the query has not changed. If those functions were direct effect dependencies, the hook could repeat a search on unrelated parent renders.

To avoid that behavior, the hook stores both functions in refs and refreshes the refs after rendering. The search effect depends on the debounced query, `minQueryLength`, and the derived searchable state, while the request uses the latest function values from the refs. This gives the hook two properties at once:

- Search execution is driven by query eligibility rather than incidental callback identity changes.
- A request uses the most recent callback supplied by the caller.

Callers should still treat `searchFn` and `mapResult` as pure integration callbacks with stable expectations: `searchFn` should resolve raw records for the requested query, and `mapResult` should synchronously return a valid `SearchResult`.

## Result Mapping Contract

The mapping boundary keeps backend data out of the presentation layer. A mapper should provide at least the required result identity and title, and may add fields used by the result renderer.

```typescript
const search = useSearch({
  searchFn: async (query) => fetchRecords(query),
  mapResult: (record) => ({
    id: record.id,
    title: record.name,
    description: record.summary,
    path: record.path,
    type: record.kind,
    metadata: { source: record.source },
  }),
  debounceMs: 300,
  minQueryLength: 2,
});
```

The example illustrates the contract without prescribing a transport or a route. The application remains responsible for connecting `search.query`, `search.setQuery`, `search.results`, `search.isLoading`, and `search.error` to its chosen UI.

## State Invariants

The implementation maintains the following observable behavior:

- Initial `query` is an empty string.
- Initial `results` is an empty array.
- Initial `isLoading` is `false`.
- Initial `error` is `null`.
- Ineligible debounced queries expose no results and no error.
- Starting an eligible request clears a previous error.
- A successful request exposes mapped results and ends loading.
- A failed current request exposes no results, an error message, and ends loading.
- A cancelled request cannot publish results, errors, or a loading completion.
- `clearResults` does not clear the current query or cancel an in-flight request; it only clears results and error state. A still-current request may later publish new results.

## Shared Empty Result Identity

The hook defines one shared `NO_RESULTS` array and reuses it whenever results are cleared. This avoids allocating a new empty array for every reset and helps consumers that use result-array identity as a render optimization.

Consumers should treat `results` as read-only output. To clear the list, call `clearResults` or change the query so that it falls below the configured threshold rather than mutating the returned array.

## Integration Guidance

### Connecting To A Search Input

A search input can use the hook as a controlled search model:

```typescript
<SearchInput
  value={search.query}
  onChange={search.setQuery}
  results={search.results}
  isLoading={search.isLoading}
/>
```

The input component may offer its own display-level debounce and minimum-length options. When both layers are used, configure them intentionally: this hook controls backend execution, while the input component controls its own presentation behavior.

### Handling Errors

The hook exposes a string rather than an error object. Render `error` as user-facing or diagnostic copy appropriate to the application. Do not assume every failure is an `Error` instance because the hook intentionally falls back to `Search failed` for unknown thrown values.

### Handling Empty Queries

When the user deletes text, the next debounced value becomes ineligible and the hook clears stale results. If an immediate clear is required before the debounce delay elapses, call `clearResults` in the input's clear handler as well.

### Choosing A Minimum Length

The default minimum is two characters. Increase it for expensive or broad searches, or lower it only when the backend can efficiently handle shorter terms. The comparison is based on JavaScript string length and does not trim whitespace or normalize case; perform such normalization in the caller's `searchFn` if required.

## Error And Race-Condition Behavior

| Situation | Results | Loading | Error |
| --- | --- | --- | --- |
| Initial render | Empty | `false` | `null` |
| Query is below threshold | Empty | `false` | `null` |
| Eligible request starts | Previous results remain until response | `true` | `null` |
| Current request succeeds | Mapped response | `false` | `null` |
| Current request fails | Empty | `false` | Failure message |
| Cancelled request resolves | Unchanged by that request | Unchanged by that request | Unchanged by that request |

One subtle consequence is that an eligible request does not clear old results when it starts. Existing results remain visible while loading until the current request succeeds or fails. Applications that want a blank loading panel can call `clearResults` when initiating a new query, but should do so with awareness that the hook itself will still manage the request lifecycle.

## Testing Considerations

Tests for consumers of Hooks Ui Use Search should cover:

- The default debounce delay and a configured delay.
- The minimum query threshold, including transitions from searchable to non-searchable input.
- Mapping of raw records into the expected `SearchResult` shape.
- Loading state before, during, and after a request.
- Error messages for both `Error` instances and non-Error thrown values.
- A slow earlier request resolving after a newer request and being ignored.
- Component unmount during an in-flight request.
- `clearResults` clearing results and errors while preserving the query.
- Inline callback functions changing identity without causing an unrelated repeat search.

Use controllable promises and fake timers where appropriate so debounce and cancellation behavior can be asserted deterministically.

## Performance And Accessibility Notes

The hook itself does not render markup, announce loading state, or manage focus. Those responsibilities belong to the consuming search UI. Consumers should expose `isLoading` accessibly, provide meaningful result titles, preserve stable result identifiers, and ensure keyboard selection and empty-result states are handled by the presentation component.

The shared empty-array identity and callback refs reduce avoidable rerenders and duplicate searches, but they do not replace list virtualization or backend pagination for large result sets.

## Dependency And Ownership Summary

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Core["openframe-frontend-core"]
    Core --> SearchHook["Hooks Ui Use Search"]
    SearchHook --> DebounceHook["useDebounce"]
    SearchHook --> SearchContract["SearchResult Contract"]
    SearchHook --> CallerBackend["Caller-Owned Async Search"]
```

Hooks Ui Use Search is delivered through the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The hook owns orchestration and state safety, while the application owns data access, domain-to-result mapping, routing decisions, and visual presentation.

## Source Reference

- [`use-search.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-search.ts)

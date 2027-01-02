# Ui Search Hooks

The Ui Search Hooks module provides a reusable, client-side React hook for asynchronous search experiences. It owns query state, debounces user input, enforces a minimum query length, maps domain results into the shared `SearchResult` shape, and exposes loading, error, and reset state to a consuming component.

The implementation is provided by the OpenFrame OSS Library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose And Scope

Ui Search Hooks is intentionally a coordination layer rather than a search backend. Callers supply two domain-specific functions:

- `searchFn`, which asynchronously retrieves raw items for a query.
- `mapResult`, which converts each raw item into a UI-oriented `SearchResult`.

The hook does not define how data is fetched, which API is called, or how results are rendered. This keeps transport and domain concerns outside the hook while standardizing the behavior users expect from a search field.

## Source And Ownership

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [`use-search.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-search.ts)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Role in this repository:** shared runtime library used by the web application

## Architecture Overview

Ui Search Hooks sits between a search control and a caller-owned asynchronous search implementation. The hook translates rapidly changing input into a controlled, debounced search lifecycle.

```mermaid
flowchart LR
    SearchControl["Search Control"] -->|"setQuery"| SearchHook["useSearch"]
    SearchHook -->|"debounced query"| SearchFunction["Caller searchFn"]
    SearchFunction -->|"raw items"| ResultMapper["Caller mapResult"]
    ResultMapper -->|"SearchResult list"| SearchHook
    SearchHook -->|"query, results, status"| SearchControl
    Debounce["useDebounce"] -->|"debounced value"| SearchHook
```

The hook is generic over the raw item type. A caller can search any domain object as long as it supplies a mapper that produces the shared result representation expected by the search UI.

## Public Contracts

### Use Search Config

`UseSearchConfig<T>` defines the caller-provided search behavior:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `searchFn` | `(query: string) => Promise<T[]>` | Required | Performs the asynchronous search and returns raw items. |
| `mapResult` | `(item: T) => SearchResult` | Required | Converts one raw item into a renderable search result. |
| `debounceMs` | `number` | `300` | Delay, in milliseconds, before the current query is considered stable. |
| `minQueryLength` | `number` | `2` | Minimum debounced query length required to search. |

### Use Search Return

`UseSearchReturn` exposes the state and controls needed by a search surface:

| Property | Type | Description |
| --- | --- | --- |
| `query` | `string` | Current input value. |
| `setQuery` | `(q: string) => void` | Updates the current input value. |
| `results` | `SearchResult[]` | Mapped results from the latest completed search, or the shared empty result list. |
| `isLoading` | `boolean` | Indicates that an eligible search is currently running. |
| `error` | `string \| null` | Error message from the latest unsuccessful search, when present. |
| `clearResults` | `() => void` | Clears results and the current error without changing the query. |

`SearchResult` is imported from the library's search-input component contract. The hook treats it as an output shape and does not construct or inspect its fields itself.

## Search Lifecycle

The lifecycle has three main phases: input collection, eligibility evaluation, and asynchronous execution.

```mermaid
flowchart TD
    Input["User changes input"] --> QueryState["Update query state"]
    QueryState --> DebounceStep["Wait for debounce delay"]
    DebounceStep --> Eligibility{{"Meets minimum length?"}}
    Eligibility -->|"No"| Reset["Clear results, loading, and error"]
    Eligibility -->|"Yes"| Start["Start asynchronous search"]
    Start --> Success{{"Search succeeds?"}}
    Success -->|"Yes"| Map["Map raw items to SearchResult"]
    Map --> Publish["Publish results and stop loading"]
    Success -->|"No"| Failure["Publish error and empty results"]
    Failure --> Stop["Stop loading"]
```

### Input And Debouncing

The hook initializes `query` to an empty string. Calling `setQuery` updates that value, which is passed to the library's `useDebounce` hook with the configured delay. The default delay is 300 milliseconds.

The search effect uses the debounced value, not the immediate keystroke value. Consequently, rapid typing normally produces one search after the input settles instead of one request per keystroke.

### Eligibility Threshold

A query is searchable only when both conditions hold:

1. The debounced query is truthy.
2. Its length is at least `minQueryLength`.

The default threshold is two characters. When a query becomes ineligible, the hook clears stale results, clears the error, and sets loading to false. This reset occurs during the render that observes the eligibility change so an old result list is not intentionally painted for an ineligible query.

### Search Execution

For an eligible query, the effect creates an asynchronous run:

1. Set `isLoading` to `true`.
2. Clear the previous error.
3. Call the current `searchFn` with the debounced query.
4. Map every returned raw item with the current `mapResult`.
5. Publish results and set `isLoading` to `false`.

The hook invokes the asynchronous run with `void`, making the effect's promise handling explicit while keeping the effect callback itself synchronous.

## Stale Request Protection

Each search effect instance owns a `cancelled` flag. Its cleanup function sets that flag to `true`. Result, error, and loading writes are gated by the flag, so a request that finishes after a newer query has caused cleanup cannot overwrite the state for the newer search.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Hook as "useSearch"
    participant Backend as "searchFn"
    User->>Hook: "Enter query A"
    Hook->>Backend: "Search A"
    User->>Hook: "Enter query B"
    Hook->>Hook: "Cleanup search A and mark it cancelled"
    Hook->>Backend: "Search B"
    Backend-->>Hook: "Search A response"
    Hook-->>Hook: "Ignore cancelled response"
    Backend-->>Hook: "Search B response"
    Hook-->>User: "Publish mapped results for B"
```

This protection prevents an older, slower request from replacing results for a newer query. It does not cancel the underlying transport request; it prevents cancelled work from committing state.

## Callback Freshness

`searchFn` and `mapResult` are stored in refs and refreshed after rendering. The search effect depends on the debounced query, the minimum query length, and the derived searchable state rather than on the callback identities.

This design addresses a common React usage pattern in which callers define the functions inline. A newly created callback identity on every parent render does not by itself restart the search effect. When a search does run, it reads the latest callback implementations from the refs.

## State And Reset Semantics

### Initial State

The initial state is:

- `query`: empty string
- `results`: a module-level shared empty array
- `isLoading`: `false`
- `error`: `null`

The shared `NO_RESULTS` array is reused when the hook has no results. Reusing its identity avoids unnecessary downstream renders for consumers that compare the result list by reference.

### Clear Results

`clearResults` resets `results` to `NO_RESULTS` and clears `error`. It intentionally leaves `query` and `isLoading` unchanged. This makes it suitable for UI actions that hide or dismiss the current result panel without modifying the input value.

### Query Below The Threshold

When the debounced query becomes too short, the hook resets results, loading, and error. This is distinct from `clearResults`: threshold handling is automatic and also stops the loading state, whereas `clearResults` is an explicit consumer action and does not alter loading.

### Successful Search

A successful response replaces the existing result list with the mapped response. An empty response therefore publishes an empty list and is treated as a successful, non-error search.

### Failed Search

If `searchFn` throws or rejects, the hook:

- Stores the exception message when the thrown value is an `Error`.
- Uses `Search failed` for non-`Error` thrown values.
- Replaces results with `NO_RESULTS`.
- Sets `isLoading` to `false`, unless the effect has already been cancelled.

## Component Interaction Model

The hook is designed to be paired with a search input or result panel. The consumer controls presentation and navigation while the hook controls search state.

```mermaid
flowchart TD
    Consumer["Search Consumer"] -->|"Provides config"| Hook["useSearch"]
    Consumer -->|"Reads query"| Input["Input value"]
    Consumer -->|"Reads results"| Panel["Results panel"]
    Consumer -->|"Reads isLoading"| Loading["Loading indicator"]
    Consumer -->|"Reads error"| ErrorView["Error message"]
    Consumer -->|"Calls clearResults"| Hook
    Hook -->|"Returns state and controls"| Consumer
```

A typical consumer should bind its input value to `query`, call `setQuery` for input changes, render a loading state from `isLoading`, and render `error` when it is non-null. It should decide how a `SearchResult` is displayed and what happens when a result is selected.

## Representative Usage

The following example shows the intended integration shape. The raw item type and search implementation are application-specific.

```typescript
interface Contact {
  id: string;
  name: string;
}

const search = useSearch<Contact>({
  searchFn: async (query) => fetchContacts(query),
  mapResult: (contact) => mapContactToSearchResult(contact),
  debounceMs: 250,
  minQueryLength: 2,
});

const {
  query,
  setQuery,
  results,
  isLoading,
  error,
  clearResults,
} = search;
```

The example deliberately leaves transport and result-field construction to the consuming application. Those details are not part of Ui Search Hooks' contract.

## Dependency And Integration Boundaries

| Dependency or boundary | Responsibility |
| --- | --- |
| React state and effect APIs | Store query and result state, synchronize callbacks, and run eligible searches. |
| `useDebounce` | Produce a delayed version of the current query. |
| `SearchResult` | Define the result representation expected by the search UI. |
| Caller-provided `searchFn` | Retrieve raw domain data. |
| Caller-provided `mapResult` | Adapt raw domain data to `SearchResult`. |
| Consuming component | Render input, results, loading, errors, and selection behavior. |

The module therefore has no direct API, database, NATS, or routing dependency in the supplied implementation. Those concerns enter only through the functions and UI contracts supplied by callers.

## Operational Considerations

### Request Volume

Debouncing reduces requests during continuous typing, but it does not impose caching, deduplication, pagination, or retry behavior. If those capabilities are required, they belong in `searchFn` or in a higher-level data-access layer.

### Query Normalization

The hook checks the query exactly as received. It does not trim whitespace, lowercase text, normalize Unicode, or otherwise transform the query before passing it to `searchFn`. A caller that needs normalization should perform it in its input handling or search function.

### Error Presentation

The hook exposes a string rather than a structured error object. Consumers should treat `error` as display-ready text for basic search feedback. If an application needs typed errors, it must translate them inside `searchFn` or add a separate error-handling layer.

### Unmounting And Query Changes

Effect cleanup marks in-flight work as cancelled when the component unmounts or when the effect dependencies change. The implementation protects React state from late completions, but it does not abort network activity. An abortable `searchFn` can add transport cancellation independently.

## Testing Guidance

Tests for consumers or for the shared hook should cover the observable contract:

1. The initial query is empty and the result list is empty.
2. Input shorter than `minQueryLength` does not call `searchFn`.
3. The default minimum length is two characters.
4. The configured debounce delay is respected.
5. A successful response is mapped item by item.
6. `isLoading` is true during an eligible search and false afterward.
7. An `Error` rejection exposes its message.
8. A non-`Error` rejection exposes `Search failed`.
9. Failed searches clear prior results.
10. A late response from a cancelled search cannot replace newer results.
11. `clearResults` clears results and errors without changing the query.
12. Inline callback identities do not restart a search solely because a parent re-rendered.

## Design Summary

Ui Search Hooks standardizes the mechanics of asynchronous search without coupling the application to a particular data source. Its central guarantees are debounced input, minimum-length gating, generic result mapping, explicit loading and error state, stable empty-result identity, fresh callback behavior, and protection against stale asynchronous writes.

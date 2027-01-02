# Use Record Search

The Use Record Search module is a client-side React hook from the OpenFrame Frontend Core library. It provides debounced record search, response validation, result mapping, and result navigation for hosts that expose a search endpoint. The OpenFrame OSS Frontend consumes this library functionality through its web application, while the hook itself remains host-neutral by accepting the search source, route prefix, optional table filters, and navigation integration as configuration.

Source implementation: [Use Record Search in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/use-record-search.ts)

## Purpose And Scope

Use Record Search is the orchestration layer for the record-search experience. It does not render the search field or dropdown. Instead, it returns state and callbacks that a host component can connect to a record-search bar and result list.

The hook is responsible for:

- Holding the current query and exposing a `setQuery` updater.
- Waiting 300 milliseconds after input changes before searching.
- Requiring at least two non-whitespace characters before issuing a request.
- Calling a configurable search endpoint with the query, source discriminator, result limit, and optional table identifiers.
- Validating the `{ success, data }` response envelope before accepting rows.
- Dropping malformed rows and rows without titles.
- Mapping validated records into UI search results.
- Resolving whether a selected result navigates, opens in a new tab, asks the AI assistant, or performs no action.
- Supporting host-provided in-page navigation for documentation-like routes.
- Preventing stale asynchronous responses from updating the current dropdown.
- Exposing loading and dropdown-open state to the consuming UI.

The hook deliberately does not own a visual layout, routing library, reverse-proxy implementation, telemetry system, or record-specific page. Those concerns are supplied by the host application or by the shared navigation and action utilities used by the library.

## Package And Runtime Context

The implementation is published as part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend. The hook runs in a client component and relies on browser APIs such as `URLSearchParams`, `window.dispatchEvent`, and imperative navigation.

At runtime, the host must provide:

1. A search route compatible with the request shape described below.
2. A `source` discriminator understood by that route.
3. A `baseRoute` describing the route tree in which in-page swaps may be attempted.
4. A navigation environment compatible with the shared navigation executor.
5. A chat runtime when embed-specific endpoint or navigation behavior is required.

The default endpoint is `/api/search`. A host can override it directly or allow the chat runtime to provide its configured search URL.

## Architecture Overview

Use Record Search sits between a search input, the content-search endpoint, result normalization, and navigation execution. The hook coordinates these pieces but leaves presentation to the caller.

```mermaid
flowchart LR
    SearchInput["Record Search Input"] -->|"setQuery"| UseHook["Use Record Search"]
    UseHook -->|"debounced request"| ContentFetch["Content Fetch"]
    ContentFetch -->|"GET search request"| SearchApi["Search Endpoint"]
    SearchApi -->|"success data envelope"| Decode["Response Validation"]
    Decode --> MapResults["Result Mapping"]
    MapResults --> SearchRows["Search Result Rows"]
    SearchRows -->|"selection"| ActionResolver["Search Action Resolver"]
    ActionResolver --> Navigation["Imperative Navigation"]
    ActionResolver --> AskAi["Ask AI Reference Event"]
    Navigation --> HostPage["Host Record Page"]
    UseHook -->|"state and callbacks"| SearchInput
```

### Module Boundaries

| Boundary | Responsibility | Owned By |
| --- | --- | --- |
| Search input and dropdown | Renders query controls, loading rows, empty states, and result rows | Host UI using the hook and shared record-search components |
| Use Record Search | Coordinates query state, fetching, validation, mapping, and selection handling | OpenFrame Frontend Core |
| Content fetch | Performs the request using the host's content-fetch behavior | OpenFrame Frontend Core utility |
| Search endpoint | Searches the source's records and returns the response envelope | Host reverse proxy and backend service |
| Result mapper | Converts validated protocol records into UI search results | OpenFrame Frontend Core |
| Action resolver | Determines navigation, AI, or no-op behavior | OpenFrame Frontend Core |
| Navigation executor | Applies same-tab, new-tab, host-route, and platform-specific behavior | OpenFrame Frontend Core |

## Configuration

The hook accepts a `UseRecordSearchConfig` object.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `source` | `string` | Yes | Discriminator sent as the `source` query parameter. For example, an embed may use `openframe`. |
| `baseRoute` | `string` | Yes | Route prefix used to identify results eligible for the optional in-page swap callback. |
| `tableIds` | `string[]` | No | Optional record-table identifiers sent as a comma-separated `tableIds` parameter. |
| `onInPageSwap` | `(path: string) => boolean` | No | Host callback for same-tab results under `baseRoute`. Returning `true` marks the result as handled without full navigation. |
| `searchEndpoint` | `string` | No | Endpoint override. If omitted, the hook uses the chat runtime endpoint when available, then `/api/search`. |

### Endpoint Resolution

The endpoint is selected in this order:

1. `searchEndpoint` from the configuration.
2. `runtime.endpoints.searchUrl` from the optional chat runtime.
3. `/api/search`.

This permits a host application to use an explicit route while retaining a runtime-based proxy-prefix fallback for embedded deployments.

## Search Request Contract

When the trimmed, debounced query contains at least two characters, the hook sends a `GET` request to the resolved endpoint. The request includes a URL-encoded query string with the following values:

| Parameter | Value | Behavior |
| --- | --- | --- |
| `q` | Debounced query | The query is preserved as entered after debounce; the two-character check uses its trimmed length. |
| `source` | `config.source` | Identifies the search source or standing search set. |
| `limit` | `10` | Caps the requested result set at ten rows. |
| `tableIds` | Comma-separated `config.tableIds` | Included only when at least one table identifier is configured. |

A representative request shape is:

```text
/api/search?q=printer+offline&source=openframe&limit=10&tableIds=onboarding-guides
```

The endpoint path and source value are configuration-dependent. The example shows the default path and an illustrative source value, not a guarantee that every host exposes the same table set.

## Response Validation

The hook treats the response body as unknown and accepts it only when all of the following are true:

1. The payload is a non-null object.
2. `success` is truthy.
3. `data` is an array.
4. Each accepted entry is an object.
5. The decoded entry has a non-empty title.

The decoder uses `recordSearchFieldsOf` to read the record-search fields. Accepted rows are normalized to the library's `RecordSearchResult` shape:

- `sourceId` is copied from the decoded record.
- `title` is required.
- `url` is included only when present.
- `type` is `folder` only for an explicit folder entry; every other value becomes `file`.
- `snippet` defaults to an empty string when it is not a string.
- `matchType` is `title` only for an explicit title match; every other value becomes `content`.

Malformed entries are skipped rather than invalidating the entire successful result set. A successful envelope with no valid titled rows becomes an empty result list. A non-successful envelope, non-array `data`, non-OK HTTP response, JSON failure, or other fetch error clears the dropdown results.

## State Model

The hook returns the following public values:

| Return Value | Type | Meaning |
| --- | --- | --- |
| `query` | `string` | The current input value. |
| `setQuery` | React state updater | Updates the input value and starts the debounce cycle. |
| `results` | `SearchResult[]` | Mapped results for the latest accepted request, or a stable empty array. |
| `isLoading` | `boolean` | True while a qualifying query is waiting for debounce or while its request is in flight. |
| `handleResultSelect` | Callback | Resolves and executes the action for a selected result. |
| `keepDropdownOpen` | `boolean` | Indicates that the dropdown should remain open after a new-tab navigation. |

### Query And Debounce Lifecycle

The hook keeps the immediate input in `query` and derives `debouncedQuery` with a 300 millisecond debounce. A request is eligible only when the debounced value has at least two non-whitespace characters.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Waiting: "query reaches two characters"
    Waiting --> Waiting: "query changes before 300 ms"
    Waiting --> Searching: "debounce completes"
    Searching --> Results: "valid successful response"
    Searching --> Empty: "error or invalid envelope"
    Results --> Waiting: "query changes"
    Results --> Empty: "query falls below two characters"
    Empty --> Empty: "query remains below two characters"
```

The hook resets results during render when a query falls below the searchable threshold. This avoids displaying the previous query's matches for an extra committed frame. It also resets the keep-open flag during render when the query changes, so a new query does not inherit the open state of a previous new-tab action.

### Loading Semantics

`isLoading` is derived from the immediate query and the request state:

- The immediate query must contain at least two characters.
- Loading is true while the immediate query differs from the debounced query.
- Loading remains true while the request is fetching.

This lets the dropdown show loading rows during both the debounce interval and the network request, rather than briefly displaying an empty-state message between them.

## Fetching And Cancellation

The effect that performs the search is keyed by:

- `debouncedQuery`
- Searchability
- `source`
- The stable comma-separated table identifier key
- The resolved endpoint

Each effect instance creates a local `cancelled` flag. Cleanup marks that instance as cancelled. Result, loading, and error-state writes are gated so an obsolete request cannot replace results belonging to a newer query.

The request path follows this process:

```mermaid
flowchart TD
    QueryChange["Input Changes"] --> Debounce["Wait 300 ms"]
    Debounce --> Threshold{{"At Least Two Characters?"}}
    Threshold -->|"No"| Clear["Clear Results And Loading State"]
    Threshold -->|"Yes"| Request["Build URL And Fetch"]
    Request --> Status{{"HTTP Response Is OK?"}}
    Status -->|"No"| ErrorState["Log Error And Clear Results"]
    Status -->|"Yes"| Parse["Parse JSON As Unknown"]
    Parse --> Envelope{{"Successful Envelope With Array Data?"}}
    Envelope -->|"No"| EmptyState["Clear Results"]
    Envelope -->|"Yes"| Validate["Drop Invalid Or Untitled Rows"]
    Validate --> Map["Map Record Results"]
    Map --> Publish["Publish Results If Current"]
    ErrorState --> Finish["Stop Loading If Current"]
    EmptyState --> Finish
    Publish --> Finish
```

The request is intentionally never allowed to reject out of the effect. Errors are logged with `Search error:` and the current result list is cleared. A request that completes after cleanup may still finish at the network level, but it cannot update hook state.

## Result Selection And Navigation

`handleResultSelect` accepts a mapped `SearchResult` and optional mouse or keyboard modifier information. It delegates the initial decision to `resolveSearchResultAction`, ensuring that record cards, chips, and search results can use the same destination policy.

The resulting action is handled as follows:

| Action | Behavior |
| --- | --- |
| `navigate-same-tab` | Attempts the optional in-page swap for a matching `baseRoute`; otherwise invokes the shared navigation executor. |
| `navigate-new-tab` | Invokes the shared navigation executor and keeps the dropdown open. |
| `ask-ai` | Dispatches the `ASK_AI_OPEN_WITH_REF_EVENT` custom event with the action detail and closes the dropdown state. |
| `noop` | Performs no navigation or state transition. |

### Same-Tab In-Page Swaps

For a same-tab action, the hook checks whether the resolved URL starts with `${baseRoute}/`. If it does, the hook removes the base-route prefix and calls `onInPageSwap` with the remaining path. A truthy return value means the host handled the result in place, so no full navigation occurs.

If the callback is absent, the URL is outside the base route, or the callback returns `false`, the hook delegates to `executeNavigationImperative` with the resolved destination and path.

This design allows a documentation tree or similar host-owned view to replace content without a full route transition while preserving a normal navigation fallback.

### Modifier And Non-Primary Clicks

Search rows are rendered as a `div` rather than a native anchor. Consequently, browser behavior for Command-click, Control-click, Shift-click, Alt-click, or non-primary mouse buttons is not automatic. The hook explicitly detects these inputs with `isModifierClick` and forces a new-tab navigation.

When a modifier or non-primary click is detected:

1. `keepDropdownOpen` is set to `true`.
2. The action is executed with `clickedForNewTab: true`.
3. The normal same-tab versus new-tab decision is overridden.

Plain keyboard selection does not provide a modifier object and follows the action resolver's normal decision.

### Ask AI Results

Some records are searchable but do not have an openable URL. The action resolver represents those records as `ask-ai`. The hook dispatches `ASK_AI_OPEN_WITH_REF_EVENT` on `window`, passing the resolver's detail object. The global Ask AI integration can then open chat and drill into the referenced entity using the primary-key reference.

## Component Interaction

The hook is designed to be paired with the shared record-search presentation components. The input component owns text entry, while the result-row component calls `handleResultSelect` with the selected result and any available click metadata.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Bar as "Record Search Bar"
    participant Hook as "Use Record Search"
    participant Api as "Search Endpoint"
    participant Resolver as "Action Resolver"
    participant Executor as "Navigation Executor"

    User->>Bar: "Enter query"
    Bar->>Hook: "setQuery(query)"
    Hook->>Hook: "Debounce and apply threshold"
    Hook->>Api: "GET q, source, limit, tableIds"
    Api-->>Hook: "Search envelope"
    Hook->>Hook: "Validate and map rows"
    Hook-->>Bar: "results and isLoading"
    User->>Bar: "Select result"
    Bar->>Hook: "handleResultSelect(result, modifiers)"
    Hook->>Resolver: "Resolve destination or AI action"
    Resolver-->>Hook: "Search result action"
    Hook->>Executor: "Execute navigation when applicable"
```

## Integration Example

The following example shows the shape of a host integration without assuming a particular component library or router.

```typescript
const recordSearch = useRecordSearch({
  source: 'openframe',
  baseRoute: '/onboarding-guides',
  tableIds: ['onboarding-guides'],
  onInPageSwap: (path) => documentationNavigation.navigate(path),
});

<RecordSearchBar
  query={recordSearch.query}
  onQueryChange={recordSearch.setQuery}
  results={recordSearch.results}
  isLoading={recordSearch.isLoading}
  onSelect={recordSearch.handleResultSelect}
  keepOpen={recordSearch.keepDropdownOpen}
/>
```

The component names in this example describe the expected integration points. The hook itself returns data and callbacks; the host chooses how to bind them to its actual input and result-list components.

## Failure Handling And Edge Cases

### Short Queries

Queries shorter than two non-whitespace characters do not issue requests. Results and fetching state are cleared immediately when the debounced query becomes non-searchable.

### Empty Or Malformed Data

Rows without a usable title are omitted. Missing snippets become empty strings, and unknown record types or match types fall back to `file` and `content` respectively.

### Failed Requests

Non-OK responses and thrown errors clear the current results. The error is logged, but the hook exposes no separate error value; callers should represent failure as an empty result state unless they add their own endpoint-level instrumentation.

### Stale Requests

When a query changes while a previous request is pending, cleanup marks the earlier request as cancelled. The earlier request cannot publish results or toggle loading after the newer effect has taken ownership.

### New-Tab Selection

A result opened in a new tab leaves the dropdown open so the user can make another selection without repeating the search. Changing the query resets this behavior.

### Embed Runtime

When a chat runtime is present and its mode or navigation policy requires embed behavior, the action resolver and navigation executor receive that runtime. The hook itself does not duplicate those policies; it passes the runtime through to the shared action and navigation layers.

## Design Rationale

### Centralized Destination Resolution

The hook does not construct record URLs independently. It uses the shared action resolver and then passes the resolved action to the shared navigation executor. This keeps search-result destinations aligned with other record entry points.

### Runtime Dependency Is Optional

`useChatRuntime` may return no runtime in a normal host. The hook therefore supports a standalone reverse-proxy deployment with `/api/search` while still allowing embedded hosts to provide an endpoint and navigation context through the runtime.

### Stable Empty Results

The shared `NO_RESULTS` array avoids creating a new empty array for every reset. This gives consumers a stable identity for the common no-match state and can reduce unnecessary downstream updates.

### Render-Time Resets

The hook resets non-searchable results and query-specific open state during render rather than in an effect. The state is derived directly from the current render inputs, so the dropdown does not display stale matches or remain open for an extra frame after the user changes the query.

## Operational Considerations

- The backend must understand the configured `source` value and optional `tableIds` filter.
- The endpoint should return the successful envelope expected by the decoder: a truthy `success` value and an array in `data`.
- Search results should include a usable title if they are intended to appear in the dropdown.
- Hosts that use in-page documentation navigation should return `true` from `onInPageSwap` only after the path has actually been handled.
- Hosts that render search rows as non-anchor elements should preserve the modifier metadata supplied to `handleResultSelect` so new-tab behavior remains consistent with anchor-based surfaces.
- A host that needs visible error messaging must add that behavior around the hook because the hook intentionally exposes loading and results, but not a public error state.

## Summary

Use Record Search is a reusable search orchestration hook for OpenFrame record experiences. It combines a two-character threshold, 300 millisecond debounce, guarded asynchronous fetching, strict response normalization, shared result mapping, and centralized action execution. Its configuration points keep host-specific concerns—search source, route prefix, table scope, endpoint location, and in-page navigation—outside the library while preserving consistent behavior across standard and embedded deployments.

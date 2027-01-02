# Roadmap View

The Roadmap View module is a client-side, self-contained surface for loading and displaying roadmap items. It coordinates URL-driven search and status filtering, optional server-side hydration, loading and error states, synchronization metadata, deep-link scrolling, quarter grouping, and optimistic or refreshed vote updates.

The component is provided by the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend. Its implementation is available in the [Roadmap View source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/roadmap/roadmap-view.tsx).

## Purpose and Responsibilities

`RoadmapView` is the orchestration layer for the full-page roadmap experience. It deliberately keeps the presentation grid controlled while owning the concerns that require access to the host page or network lifecycle:

- Builds the list request from the configured endpoint and URL search parameters.
- Uses the shared self-fetching mechanism to retrieve roadmap items and synchronization metadata.
- Accepts optional server-rendered items to avoid an unnecessary initial client fetch.
- Renders the appropriate loading, error, or loaded state.
- Delegates item layout, quarter grouping, filtering visibility, and vote controls to `RoadmapGrid`.
- Keeps the URL as part of the request identity so changing search or status causes a distinct fetch.
- Supports deep links such as a roadmap item hash and waits for lazy-mounted content before scrolling.
- Patches an updated item back into the current list after a vote refresh.

The component does not define the roadmap data model, implement the grid layout, or directly implement voting. Those concerns are supplied by the shared roadmap types, `RoadmapGrid`, and the voting options passed to the grid.

## Module Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The Roadmap View module is part of that shared component library rather than an application-specific route. The host application supplies API routes and optional configuration through `RoadmapViewProps`.

```mermaid
flowchart LR
    HostApp["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame Frontend Core"]
    CorePackage --> RoadmapView["Roadmap View"]
    RoadmapView --> SelfFetch["Shared Self Fetch"]
    RoadmapView --> RoadmapGrid["Roadmap Grid"]
    RoadmapView --> ScrollHook["Scroll To Hash Hook"]
    RoadmapView --> SyncLine["Data Sync Line"]
    RoadmapView --> LoadError["Load Error"]
```

## Architecture Overview

`RoadmapView` is a thin container around a controlled `RoadmapGrid`. The container reads navigation state, creates the fetch URL, and manages the response lifecycle. The grid receives the current item collection and the interaction configuration.

```mermaid
flowchart TD
    SectionChrome["Section Chrome"] -->|"Writes search and status parameters"| RoadmapViewNode["Roadmap View"]
    RoadmapViewNode -->|"GET filtered list"| ListEndpoint["Roadmap List Endpoint"]
    ListEndpoint -->|"items and optional sync"| FetchState["Fetch State"]
    FetchState --> GridNode["Roadmap Grid"]
    GridNode -->|"Vote refresh"| ItemEndpoint["Per Task Refresh Endpoint"]
    ItemEndpoint -->|"Updated item"| GridNode
    GridNode -->|"Updated item callback"| RoadmapViewNode
    RoadmapViewNode --> SyncNode["Data Sync Line"]
    RoadmapViewNode --> ErrorNode["Load Error"]
```

### Runtime Dependencies

The implementation imports the following shared capabilities:

| Capability | Role in Roadmap View |
| --- | --- |
| `useSearchParams` | Reads the search and status values written by the surrounding section controls. |
| `useScrollToHash` | Resolves item deep links and scrolls after lazily mounted content becomes available. |
| `useSelfFetch` | Loads the list, exposes loading and error state, reloads failed requests, and permits response patching. |
| `RoadmapItem` | Supplies the item type used by the list and update callback. |
| `usePageDataSync` | Determines whether the surrounding page already renders synchronization information. |
| `DataSyncLine` | Renders synchronization status when the page does not render it. |
| `LoadError` | Presents a retryable list-load failure. |
| `RoadmapGrid` | Renders the roadmap items, quarter groups, loading form, filters, and voting interaction. |
| `UseRoadmapVotingOptions` | Configures voting behavior passed through to the grid. |

## Component Contract

### `RoadmapViewProps`

The component accepts an optional props object. It can also be invoked without props because defaults are supplied for the endpoint and URL parameter keys.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `string` | `/api/roadmap` | GET endpoint that returns an object containing an optional `items` array and optional `sync` metadata. |
| `initialItems` | `RoadmapItem[]` | Not set | Server-rendered items used as initial fetch data. |
| `showLeftMargin` | `boolean` | Not set | Passed to `RoadmapGrid` to control its left margin presentation. |
| `buildRefreshUrl` | `(taskId: string) => string` | Not set | Builds the per-task URL used when a vote requires refreshing an item. |
| `votingOptions` | `UseRoadmapVotingOptions` | Not set | Supplies vote endpoint and storage configuration to the grid's voting behavior. |
| `searchParamKey` | `string` | `search` | URL parameter read for text search. It must match the key written by the section chrome. |
| `statusParamKey` | `string` | `status` | URL parameter read for status filtering. The value `all` means no status filter. |

The `endpoint`, `buildRefreshUrl`, and voting configuration are intentionally host-configurable. This lets an application adapt the shared view to its own API routes without forking the component.

### Response Shape

The fetch is typed as an object with optional fields:

```typescript
interface RoadmapResponse {
  items?: RoadmapItem[];
  sync?: DataSync;
}
```

A response without `items` is treated as an empty list after the initial request. It does not leave the view in a perpetual loading state.

## Request Construction

On every render, the view reads the configured search and status keys through `useSearchParams`:

1. The search value defaults to an empty string.
2. The status value defaults to `all`.
3. Empty search values are omitted from the query string.
4. The `all` status is omitted from the query string.
5. Any remaining parameters are appended to the configured endpoint.

For example, with the default keys, a search for `backup` and a status of `planned` produces a request equivalent to `/api/roadmap?search=backup&status=planned`. The URL is passed directly to `useSelfFetch`, making the filtered URL the fetch and cache identity.

```mermaid
flowchart TD
    ReadParams["Read URL Parameters"] --> ReadSearch["Read Search Key"]
    ReadParams --> ReadStatus["Read Status Key"]
    ReadSearch --> IncludeSearch{{"Search Is Non Empty?"}}
    ReadStatus --> IncludeStatus{{"Status Is Not All?"}}
    IncludeSearch -->|"Yes"| AddSearch["Add Search Parameter"]
    IncludeSearch -->|"No"| BuildUrl["Build Endpoint URL"]
    IncludeStatus -->|"Yes"| AddStatus["Add Status Parameter"]
    IncludeStatus -->|"No"| BuildUrl
    AddSearch --> BuildUrl
    AddStatus --> BuildUrl
    BuildUrl --> FetchList["Fetch Roadmap List"]
```

The parameter keys are sourced from the shared development-section registry by default. Keeping the reader and the section chrome on the same registry prevents controls from writing one key while the view reads another.

## Rendering Lifecycle

### Initial Request Without Hydration

When no `initialItems` are provided, `useSelfFetch` begins without response data. While the first request is in flight, the view renders a `DataSyncLine` in loading mode unless the surrounding page already owns the sync line, followed by an empty `RoadmapGrid` in loading mode. The grid is responsible for drawing its loading form.

### Initial Request With Hydration

When `initialItems` are supplied, the view wraps them as `{ items: initialItems }` and passes that object as stable initial data. Memoizing the wrapper is important: a new object on every render could cause the fetch hook to resynchronize initial data and overwrite an optimistic vote patch.

### Successful Response

After data is available, the view renders:

- A synchronization line when the page has not already rendered one.
- The response items, or an empty array when `items` is absent.
- A quarter-grouped `RoadmapGrid`.
- `hasActiveFilters` when search or status filtering is active, allowing matching quarters to be expanded rather than hidden in collapsed groups.

### Failed Response

When the fetch reports an error, the view returns `LoadError` with the message `Failed to load roadmap.` The retry action is connected to the fetch hook's `reload` function, so the user can retry without navigating away.

```mermaid
stateDiagram-v2
    [*] --> Fetching
    Fetching --> Hydrated: initialItems provided
    Fetching --> LoadingGrid: no response data
    Fetching --> ErrorState: request fails
    Hydrated --> Loaded
    LoadingGrid --> Loaded: response arrives
    ErrorState --> Fetching: retry
    Loaded --> Fetching: URL parameters change
    Loaded --> Loaded: item vote update
```

## Deep-Link Behavior

The view calls `useScrollToHash` with the current response data and a sticky-header offset. This supports links such as a search parameter identifying an item together with a roadmap hash.

The shared hook owns polling until the target mounts and listening for hash changes. This is required because quarter groups can be lazily mounted by the grid. When active filters are present, the grid expands the relevant groups so an item identified by a deep link is not hidden inside a collapsed quarter.

```mermaid
sequenceDiagram
    participant User as User or Chat Card
    participant View as Roadmap View
    participant Fetch as List Endpoint
    participant Grid as Roadmap Grid
    participant Scroll as Scroll To Hash Hook
    User->>View: Open URL with search and roadmap hash
    View->>Fetch: Request filtered roadmap
    Fetch-->>View: Return roadmap data
    View->>Grid: Render filtered quarter groups
    Scroll->>Grid: Poll until target item mounts
    Grid-->>Scroll: Target item is available
    Scroll-->>User: Scroll to item with sticky-header offset
```

## Vote Update Flow

Voting is configured through `votingOptions` and rendered by the controlled grid. After a vote refreshes a task, the grid invokes `onItemUpdate` with the returned item. `RoadmapView` then uses `setData` to replace only the item with the matching identifier while preserving the rest of the response, including synchronization metadata.

This localized patch keeps vote counts current without refetching the entire list or discarding unrelated response data.

```mermaid
flowchart LR
    VoteControl["Vote Control"] --> RefreshTask["Refresh Task"]
    RefreshTask --> UpdatedItem["Updated Roadmap Item"]
    UpdatedItem --> UpdateCallback["onItemUpdate"]
    UpdateCallback --> PatchData["Patch Matching Item"]
    PatchData --> CurrentGrid["Current Roadmap Grid"]
```

## Data Synchronization Display

The response may include `sync` metadata describing the freshness or source state of the roadmap. `usePageDataSync` checks whether the parent page already displays this information:

- If the page owns the synchronization line, `RoadmapView` does not duplicate it.
- If the page does not own it, the view renders `DataSyncLine` above the list.
- During the first loading state, the view renders the loading form of the line when no page-level sync line is present.

This prevents duplicate attribution while ensuring a standalone roadmap still communicates data synchronization state.

## Grid Configuration

The view consistently configures the grid for a full-page roadmap:

| Grid input | Value or source | Effect |
| --- | --- | --- |
| `items` | Fetched response or empty array | Supplies the current roadmap collection. |
| `isLoading` | `true` only before the first response | Lets the grid render its loading form. |
| `groupByQuarter` | `true` | Displays the full-page roadmap in collapsible quarter groups. |
| `hasActiveFilters` | Search is non-empty or status is not `all` | Expands groups when filtering is active. |
| `showLeftMargin` | `RoadmapViewProps.showLeftMargin` | Preserves host layout preferences. |
| `buildRefreshUrl` | `RoadmapViewProps.buildRefreshUrl` | Supplies per-task refresh URL construction. |
| `votingOptions` | `RoadmapViewProps.votingOptions` | Configures voting behavior. |
| `onItemUpdate` | Internal patch callback | Keeps the displayed item current after updates. |

The view passes `isLoading` only in the no-data branch. Once a response exists, even a malformed response without `items`, the grid receives an empty list instead of an indefinitely displayed skeleton.

## Integration Guidance

### Supplying an API Endpoint

Use `endpoint` when the application exposes the roadmap list at a route other than the default. The endpoint should return the response shape described above and should honor the search and status query keys if server-side filtering is expected.

```tsx
<RoadmapView endpoint="/api/product-roadmap" />
```

### Hydrating Server-Rendered Items

Pass `initialItems` when the host already has roadmap items during server rendering. The view uses those items immediately and still uses the configured endpoint for subsequent fetch behavior.

```tsx
<RoadmapView initialItems={serverRoadmapItems} />
```

### Matching Section Controls

If the surrounding section chrome uses custom parameter names, pass the same names to the view. The writer and reader must use identical keys.

```tsx
<RoadmapView searchParamKey="query" statusParamKey="stage" />
```

Use `all` as the unfiltered status value unless the surrounding control and endpoint contract intentionally define a different convention and the view is adapted accordingly.

## Operational Considerations

### URL State Is Request State

Because the complete filtered URL is passed to `useSelfFetch`, changes to the search or status controls trigger a new list identity. Integrations should ensure that the endpoint accepts the query parameters generated by the configured keys.

### Stable Hydration Data

Do not recreate an equivalent hydration wrapper outside the component and expect it to behave like a stable value. The component memoizes its own `{ items }` object specifically to prevent initial-data synchronization from overwriting post-fetch or optimistic item changes.

### Error Recovery

The error state is intentionally local to the list. The retry callback calls the shared fetch hook's reload operation, allowing the host page and URL state to remain unchanged.

### Empty or Partial Responses

The view tolerates a response with no `items` field by rendering an empty grid after loading completes. This behavior avoids a stuck skeleton but does not replace endpoint validation; an endpoint should still return the expected response contract.

### Deep Links and Lazy Content

A deep link should include the roadmap item hash expected by the grid. The scroll hook accounts for delayed mounting, while the view tells the grid that active filters exist so matching quarter groups can be expanded.

## Testing Checklist

Tests or manual verification for an integration should cover:

1. The default endpoint is requested when no endpoint prop is supplied.
2. Search and non-`all` status values are encoded into the request URL.
3. Empty search and `all` status are omitted from the URL.
4. Hydrated items render without an initial empty-list flash.
5. The first request displays the loading line and grid loading form when no page-level sync line exists.
6. A failed request displays the retryable `Failed to load roadmap.` state.
7. A response without `items` renders an empty grid after loading.
8. Active filters cause quarter groups to expand for matching results.
9. A vote update replaces only the matching item.
10. Synchronization metadata is rendered once, either by the page or by the view.
11. A roadmap hash scrolls to an item after lazy content mounts.
12. Custom parameter keys remain aligned with the surrounding section controls.

## Source Reference

- [Roadmap View implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/roadmap/roadmap-view.tsx)

The source reference is maintained in the OpenFrame OSS Library because the Roadmap View module is consumed as part of the shared OpenFrame Frontend Core artifact.

# Roadmap View

The Roadmap View module is the self-contained, full-page roadmap list surface provided by the OpenFrame Frontend Core library. It reads search and status filters from the URL, fetches roadmap data, presents loading and error states, renders roadmap items through a quarter-grouped grid, supports deep links to individual items, and keeps vote totals current after a successful vote.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The primary implementation is [`roadmap-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-view.tsx).

## Purpose And Scope

Roadmap View coordinates page-level behavior around the lower-level `RoadmapGrid` component. It intentionally keeps the grid controlled: the view owns fetching, URL-derived filtering, synchronization metadata, retry behavior, and list updates, while the grid owns roadmap card and quarter-group presentation.

The module is appropriate for a complete roadmap page. Related-content rails and internal surfaces can use `RoadmapGrid` directly when they need a flat or narrower layout, different column count, or disabled voting. Roadmap View always enables the full-page quarter-grouped presentation.

## Responsibilities

- Build the list request URL from the configured endpoint and URL filter parameters.
- Use optional server-rendered items as initial client data.
- Fetch and refresh the roadmap list through the shared self-fetch abstraction.
- Render a synchronized data-attribution line when the containing page has not already rendered one.
- Render the grid's loading skeleton only during the first request.
- Show a retryable load error when the list request fails.
- Enable quarter grouping and expand all quarters when a search or status filter is active.
- Dispatch hash deep links after data and lazily mounted roadmap cards become available.
- Pass voting configuration to the grid and patch the updated item into the current list after a vote.

## Architecture Overview

```mermaid
flowchart TD
    Host["Roadmap Page Host"] --> View["Roadmap View"]
    View --> Params["URL Search And Status Parameters"]
    View --> Fetch["Self Fetch Request"]
    Fetch --> Api["Configured Roadmap API"]
    Api --> Data["Roadmap Items And Sync Metadata"]
    View --> Grid["Quarter Grouped Roadmap Grid"]
    Grid --> Cards["Roadmap Cards And Vote Controls"]
    Cards --> Vote["Configured Vote API"]
    Vote --> Refresh["Per Task Refresh URL"]
    Refresh --> Grid
    Grid --> View
    View --> Sync["Data Sync Line"]
    View --> Hash["Hash Scroll Coordinator"]
```

Roadmap View is a client component. The host configures API routes and optional presentation behavior; the component supplies the page-level orchestration. The actual endpoint implementations are outside this module.

## Component Relationships

### Roadmap View

`RoadmapView` is the public page-level component. It converts URL state into a request URL, owns the fetched response, and chooses among error, initial-loading, and loaded render states.

### Roadmap Grid

`RoadmapGrid` receives the current item list and renders the roadmap surface. Roadmap View supplies these important settings:

- `groupByQuarter`: enabled for collapsible quarter sections.
- `hasActiveFilters`: true when search is non-empty or status is not `all`, allowing filtered results to remain visible even when their quarter would normally be collapsed.
- `showLeftMargin`: forwarded from the host.
- `buildRefreshUrl` and `votingOptions`: forwarded for vote handling.
- `onItemUpdate`: used to replace the matching item in the fetched list.

During the first request, the grid receives an empty item array and `isLoading`, allowing it to draw its own loading form.

### Self Fetch And Data Synchronization

The view calls the shared self-fetch hook with a response shape containing optional `items` and optional `sync` metadata. The request URL includes the active filters, making each filtered URL the fetch cache key. The synchronization line is rendered by the view only when the containing page has not already claimed responsibility for displaying it.

### Hash Navigation

The shared hash-scroll behavior receives the loaded response and a sticky-header offset. This supports deep links such as a search parameter identifying an item together with a roadmap hash. The scroll coordinator waits for the matching card to mount, which is important because quarter sections can be lazily mounted or initially collapsed.

### Voting

The grid and its cards use the supplied voting options. After the vote flow obtains a refreshed item, Roadmap View replaces that item by ID in its local fetched response. This keeps displayed vote counts synchronized without refetching the entire list.

## Request And Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant View as Roadmap View
    participant Params as URL Parameters
    participant Api as Roadmap API
    participant Grid as Roadmap Grid
    participant Vote as Vote API

    Host->>View: Mount with optional configuration
    View->>Params: Read search and status values
    View->>Api: GET endpoint with active filters
    Api-->>View: items and optional sync metadata
    View->>Grid: Render quarter grouped items
    Grid-->>Host: Display cards and controls
    Host->>Grid: Select a vote
    Grid->>Vote: POST vote action
    Vote-->>Grid: Return vote result
    Grid->>Api: Refresh the affected task
    Api-->>Grid: Return updated item
    Grid->>View: Emit updated item
    View->>View: Replace matching item by ID
```

## URL Filtering

Roadmap View reads two configurable URL parameter keys:

| Parameter | Default | Behavior |
| --- | --- | --- |
| Search | `search` | Included in the request when non-empty. |
| Status | `status` | Included when present and not equal to `all`. |

The component creates a new `URLSearchParams` instance and appends only active values. Therefore, with default keys, the request is one of the following forms:

- `/api/roadmap` when no filters are active.
- `/api/roadmap?search=term` when only search is active.
- `/api/roadmap?status=in-progress` when only status is active.
- `/api/roadmap?search=term&status=in-progress` when both are active.

The endpoint itself is configurable. The search and status keys must match the keys written by the surrounding section controls; changing only the view's keys can make the controls and the fetch logic disagree.

## Rendering States

### Initial Loading

When the first request is in flight and no response data exists, the view renders a vertical synchronized list container. It adds a loading data-sync line unless the page-level synchronization context already owns that line, then delegates the skeleton to `RoadmapGrid` with quarter grouping enabled.

The first-loading check is deliberately based on the absence of data. If a response arrives without an `items` property, the view treats the list as empty and renders the grid rather than leaving the page in an indefinite loading state.

### Load Error

When the fetch hook reports an error, the view returns a `LoadError` with the message `Failed to load roadmap.` The retry action calls the hook's reload function, allowing the host to recover without remounting the page.

### Loaded Or Empty

After data is available, the view renders the synchronization metadata when needed and passes `data.items` or an empty array to the grid. An empty or malformed item list therefore produces the grid's empty presentation rather than a separate view-level failure.

## Initial Data And Hydration

The `initialItems` property supports server-rendered hydration. When provided, the view wraps the items in the fetch hook's expected response shape:

```typescript
{ items: initialItems }
```

That wrapper is memoized by the `initialItems` reference. Stable identity matters because the fetch hook can synchronize its initial data; recreating the wrapper on every render could overwrite an optimistic vote update on subsequent renders.

Initial data does not prevent later request behavior when URL-derived filters change. The filtered request URL remains the source of the list for the active filter state.

## Quarter Grouping And Deep Links

Full-page roadmap usage enables quarter grouping. The grid can normally keep older quarters collapsed, but Roadmap View passes `hasActiveFilters` whenever search or status filtering is active. This ensures that a matching item is not hidden inside a collapsed quarter.

The view also forwards the loaded data to hash-scroll handling with a sticky-header offset. This supports links from other surfaces, including chat cards, that identify a roadmap item by hash. The scroll behavior accounts for the fact that the matching card may mount after the response arrives and that an accordion section may initially be collapsed.

## Voting And Local State Updates

Voting behavior is configured through `votingOptions` and delegated to the grid's card-level controls. The supported configuration is:

| Option | Default | Purpose |
| --- | --- | --- |
| `voteApiEndpoint` | `/api/roadmap/vote` | Endpoint receiving vote actions. |
| `storageKey` | `roadmap_votes_v1` | Browser storage namespace for the user's local vote state. |

The voting hook maintains the user's up or down vote locally, supports toggling the same vote off, and can remove an opposite vote before adding a new one. It performs an optimistic local update and reverts that local update if the vote request fails. Humanity signals are included in vote requests by the shared voting implementation.

After a successful card-level refresh, the grid invokes `onItemUpdate`. Roadmap View maps over the current items and replaces only the item whose ID matches the updated item. This keeps unrelated cards stable and updates counts in place.

## Configuration Reference

### `endpoint`

The GET list endpoint. It defaults to `/api/roadmap` and is extended with the active search and status query parameters.

The endpoint is expected to return an object with an `items` array. It may also return `sync` metadata for the data-attribution line.

### `initialItems`

Optional array of server-rendered roadmap items used to hydrate the initial fetch state.

### `showLeftMargin`

Controls whether the grid receives the desktop left alignment margin. The value is forwarded unchanged to `RoadmapGrid`.

### `buildRefreshUrl`

Optional function that builds the per-task refresh URL after a vote. The default convention is `/api/roadmap/<id>`.

### `votingOptions`

Optional vote endpoint and browser-storage configuration. The object is passed through to the grid's voting implementation.

### `searchParamKey`

URL key read for search. It defaults to `search` and should match the surrounding section chrome.

### `statusParamKey`

URL key read for status. It defaults to `status`. The value `all` means that no status filter is sent.

## Operational Flow

```mermaid
flowchart TD
    Start["Render Roadmap View"] --> Read["Read URL Filters"]
    Read --> Build["Build Request URL"]
    Build --> Request["Fetch Roadmap Data"]
    Request --> Failed{"Request Failed?"}
    Failed -->|"Yes"| Error["Render Retryable Load Error"]
    Failed -->|"No"| HasData{"Response Data Available?"}
    HasData -->|"No"| Skeleton["Render Sync Line And Grid Skeleton"]
    HasData -->|"Yes"| Render["Render Sync Line And Roadmap Grid"]
    Render --> Filtered{"Search Or Status Active?"}
    Filtered -->|"Yes"| Expand["Expand Matching Quarter Sections"]
    Filtered -->|"No"| Collapse["Use Quarter Defaults"]
    Render --> DeepLink["Resolve Hash After Card Mount"]
```

## Integration Guidance

1. Provide a list endpoint that returns an object containing `items`.
2. Use the same search and status parameter names in the section controls and in `RoadmapViewProps`.
3. Provide `initialItems` when the host already has server-rendered roadmap data.
4. Configure `buildRefreshUrl` when task refreshes do not follow the default route convention.
5. Scope `votingOptions.storageKey` when multiple independent roadmap surfaces share the same browser origin.
6. Ensure the host serves the configured list, vote, and per-task refresh routes.
7. Keep the view-level data sync line coordinated with the containing page so the same synchronization status is not rendered twice.

## Failure Modes And Recovery

| Condition | Result | Recovery |
| --- | --- | --- |
| List request fails | Retryable load error | Invoke the rendered retry action. |
| Response omits `items` | Empty roadmap grid | Correct the response contract if items were expected. |
| Filter key mismatch | Controls and request can diverge | Align `searchParamKey` and `statusParamKey` with the section chrome. |
| Vote request fails | Local vote state is reverted | Retry the vote; inspect the configured vote endpoint. |
| Refreshed item cannot be matched | Existing list remains unchanged | Ensure the refresh response preserves the roadmap item's ID. |
| Hash target mounts late | Scroll waits for the target | Ensure the target card exposes the expected roadmap hash. |

## Performance And Consistency Considerations

- The request URL includes active filters, so changing filters produces a distinct fetch key.
- The initial-data wrapper is memoized to protect optimistic updates from unnecessary synchronization.
- Item updates are patched by ID instead of replacing the complete list or forcing a full-page reload.
- Loading is delegated to the grid so the skeleton follows the same quarter-grouped layout as the loaded surface.
- Filter-aware expansion prevents a correct filtered response from appearing empty merely because its quarter is collapsed.
- Hash scrolling is coordinated with lazy mounting rather than assuming all cards exist immediately after the fetch resolves.

## Module Boundaries

Roadmap View does not define roadmap persistence, filtering semantics on the server, vote authorization, or endpoint routing. Those concerns belong to the host application and its configured API routes. The module defines the client-side contract and orchestration around those services.

The view also does not duplicate the grid's card layout or voting control implementation. It supplies data and callbacks to the shared grid, preserving a reusable separation between a page surface and lower-level roadmap presentation.

## Summary

Roadmap View is the page-level composition point for OpenFrame's roadmap experience. It combines URL-aware fetching, optional SSR hydration, synchronization metadata, resilient loading and error states, quarter-aware presentation, deep-link scrolling, and live post-vote item updates. Its integration surface is intentionally small: configure the list endpoint, optional refresh and voting routes, and URL parameter names that match the surrounding page controls.

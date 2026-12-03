# Roadmap View

Roadmap View is the self-contained full-page roadmap surface from `@flamingo-stack/openframe-frontend-core`. It reads URL filters, fetches the roadmap list, coordinates synchronization metadata, handles initial loading and retryable errors, and supplies a quarter-grouped `RoadmapGrid`.

## Request Lifecycle

The default list endpoint is `/api/roadmap`. `searchParamKey` defaults to `search`, and `statusParamKey` defaults to `status`; status value `all` is omitted. Active values are appended to the request URL, making each filtered URL the fetch key.

```mermaid
flowchart TD
    Start["Mount Roadmap View"] --> Params["Read search and status"]
    Params --> Request["Fetch configured endpoint"]
    Request --> Error{"Request failed?"}
    Error -->|"Yes"| Retry["Render retryable load error"]
    Error -->|"No"| Data["Render sync metadata and grid"]
    Data --> Filter["Mark active filters"]
    Filter --> Expand["Expand matching quarters"]
```

## Data And Hydration

The response may contain `items` and `sync`. `initialItems` can provide server-rendered data and is wrapped in a memoized `{ items }` object so fetch-hook synchronization does not overwrite optimistic updates. The view treats an available response without `items` as an empty list rather than an indefinitely loading request.

The view uses the shared `useSelfFetch` hook. It displays a loading data-sync line only when the containing page has not already claimed that responsibility, then delegates the grouped loading skeleton to `RoadmapGrid`.

## Deep Links And Filtering

Loaded data is passed to the shared hash-scroll behavior with the sticky-header offset. Roadmap cards expose IDs derived from the roadmap section and task ID, allowing links to wait for data and lazily mounted accordion content before scrolling.

When search or status is active, `hasActiveFilters` is passed to the grid. The grid expands all quarters so a matching item is not hidden in a collapsed section.

## Voting Updates

`buildRefreshUrl` defaults to `/api/roadmap/<taskId>`, and `votingOptions` is forwarded to the grid. After a successful vote and single-task refresh, the view replaces only the matching item by ID in its fetched response. The complete list is not refetched.

## Public Props

| Prop | Purpose |
| --- | --- |
| `endpoint` | List URL; default `/api/roadmap`. |
| `initialItems` | Optional server-rendered list. |
| `showLeftMargin` | Forwarded to the grid. |
| `buildRefreshUrl` | Builds the per-task refresh URL. |
| `votingOptions` | Configures vote API and local storage. |
| `searchParamKey` | Search query key; default `search`. |
| `statusParamKey` | Status query key; default `status`. |

## Error And Loading Behavior

A failed list request renders `LoadError` with `Failed to load roadmap.` and a retry callback. During the first request with no data, the view renders the grouped roadmap skeleton. A completed empty or malformed list reaches the grid's empty state.

## Module Boundary

Roadmap View does not implement API routes, persistence, authorization, or server-side filtering. The host must serve the configured list, vote, and single-task refresh routes and keep filter parameter names aligned with the surrounding section controls.

## Source

[Roadmap View source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-view.tsx)

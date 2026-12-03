# Shared Roadmap

The Shared Roadmap module is the reusable roadmap presentation and voting surface supplied by the `@flamingo-stack/openframe-frontend-core` library. In this repository it is consumed by the web application as a library feature rather than implemented locally. The module combines a self-fetching full-page view, a controlled roadmap grid, quarter grouping, loading and empty states, deep-link navigation, and optimistic per-user voting.

The implementation is available in the [OpenFrame OSS Library roadmap source](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap). The frontend consumes the library through the pinned `@flamingo-stack/openframe-frontend-core` preview package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Purpose and Scope

Shared Roadmap provides two integration levels:

- `RoadmapView` is a self-contained list surface. It reads search and status state from the URL, fetches roadmap data, displays synchronization information, handles first-load errors, and configures grouped rendering.
- `RoadmapGrid` is the reusable controlled rendering surface. It can render a flat grid for related-content rails or group items into collapsible quarter sections for a full roadmap page.
- `useRoadmapVoting` owns browser-local vote state and the server mutation protocol. Its state is shared by every card rendered by one grid, including cards in different quarters.

The module does not define the roadmap data model in this repository. It consumes `RoadmapItem` from the library's chat entity types and expects the host API to return a list shaped like `{ items }`, optionally with a `sync` value.

## Architecture Overview

```mermaid
flowchart TD
    Host["Web application host"] --> View["RoadmapView"]
    View --> Params["URL search and status parameters"]
    View --> Fetch["useSelfFetch and roadmap endpoint"]
    Fetch --> Data["Roadmap items and sync metadata"]
    View --> Grid["RoadmapGrid"]
    Grid --> Group["Quarter grouping or flat grid"]
    Grid --> Voting["useRoadmapVoting"]
    Group --> Cards["RoadmapCard instances"]
    Voting --> Cards
    Cards --> VoteApi["Vote endpoint"]
    Grid --> Refresh["Single-task refresh endpoint"]
    Refresh --> Patch["Parent list item update"]
```

`RoadmapView` owns acquisition and page-level coordination. `RoadmapGrid` owns presentation, grouping, loading shape, and the post-vote refresh bridge. `useRoadmapVoting` owns persisted client preference state and vote requests. The card component remains a library dependency and receives the resolved vote, loading, and callback state from the grid.

## Module Components

| Component | Responsibility | Documentation |
| --- | --- | --- |
| Roadmap Grid | Renders loading, empty, flat, and quarter-grouped roadmap states; sorts items; coordinates voting and refreshes. | [Roadmap Grid](shared-roadmap/roadmap-grid/roadmap-grid.md) |
| Roadmap View | Fetches the list, applies URL filters to the request URL, exposes retry behavior, and configures the grouped grid. | [Roadmap View](shared-roadmap/roadmap-view/roadmap-view.md) |
| Roadmap Voting | Provides localStorage-backed optimistic voting, vote switching, rollback, and endpoint configuration. | [Roadmap Voting](shared-roadmap/roadmap-voting/roadmap-voting.md) |

## Request and Interaction Flow

```mermaid
sequenceDiagram
    participant Browser
    participant View as "RoadmapView"
    participant API as "Roadmap API"
    participant Grid as "RoadmapGrid"
    participant Vote as "Vote endpoint"
    participant Refresh as "Single-task endpoint"

    Browser->>View: Open roadmap surface
    View->>API: GET /api/roadmap with URL filters
    API-->>View: items and optional sync metadata
    View->>Grid: Render items with grouped quarters
    Browser->>Grid: Select a vote
    Grid->>Vote: POST vote mutation
    Vote-->>Grid: Success or failure
    Grid->>Refresh: GET /api/roadmap/<id> after success
    Refresh-->>Grid: Updated item
    Grid-->>View: onItemUpdate patches the fetched list
```

A vote is optimistic at the hook level: the card changes immediately, while an unsuccessful request restores the previous local vote. After a successful mutation, the grid refreshes only the affected task and passes the returned item to the view's `onItemUpdate` callback. This keeps displayed counts current without refetching the entire list.

## Rendering Modes

### Full-Page Roadmap

`RoadmapView` passes `groupByQuarter` to `RoadmapGrid`. Items are bucketed by their quarter, with missing quarters placed in `Backlog`. Quarters are sorted chronologically and each item within a quarter is ordered by status priority: complete, working or in progress, review, to-do or planned, then other statuses.

The initial expanded state is calculated in a client-only effect to keep server-rendered markup hydration-safe. Current and future quarters open by default, recent past quarters remain open according to `quartersToKeepClosed`, and `Backlog` is always open. When search or status filtering is active, every quarter expands so matching items cannot remain hidden.

### Flat Related-Content Surface

`RoadmapGrid` defaults to `groupByQuarter={false}`. This mode renders the supplied item slice directly in a responsive grid and is intended for narrow or related-content surfaces. Hosts can use one column when two columns would make roadmap cards too narrow, and can disable voting with `votes={false}` for internal or read-only displays.

## Loading, Empty, and Error States

The view and grid separate the first request from subsequent data updates:

- `RoadmapView` renders a grouped quarter skeleton while the first fetch is pending and no data exists.
- `RoadmapGrid` renders a flat or grouped skeleton when it is placed inside a loading scope or receives `isLoading`.
- An empty, completed request renders the library `EmptyState` with a no-items message.
- A failed view request renders `LoadError` and exposes the fetch hook's reload operation.
- The grid's skeleton uses roadmap cards and can be sized with `skeletonCount`; it does not present an empty state while data is still unknown.

## Filtering and Deep Links

`RoadmapView` reads configurable search and status parameter names, defaulting to `search` and `status`. Non-default values are folded into the fetch URL, making the URL the cache key and causing filtered data to refetch when controls change. The view marks the grid as having active filters whenever a search value exists or status is not `all`.

Roadmap cards receive an anchor derived from the roadmap section key and item ID. `RoadmapView` uses the shared hash-scrolling hook with the sticky-header offset, allowing a URL such as `?search=<id>#roadmap-<id>` to locate a card after data and accordion content mount.

## Integration Contract

A host integrating the module supplies only the data and route configuration that differs from the defaults:

- `endpoint`: list URL, default `/api/roadmap`.
- `initialItems`: optional server-rendered list used to avoid the initial client fetch.
- `buildRefreshUrl`: per-task refresh URL builder, default `/api/roadmap/<taskId>`.
- `votingOptions.voteApiEndpoint`: vote URL, default `/api/roadmap/vote`.
- `votingOptions.storageKey`: browser storage namespace, default `roadmap_votes_v1`.
- `showLeftMargin`: whether the grid aligns with a page hero.
- `searchParamKey` and `statusParamKey`: parameter names shared with the surrounding section controls.

The list endpoint is expected to provide `items`, with optional `sync` metadata. A successful single-task refresh is expected to provide an `item` property. The vote endpoint accepts a task ID, vote direction, action, and humanity-signal fields generated by the shared hook.

## Library and Repository Boundaries

The roadmap implementation belongs to the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), while this repository's application consumes it through `@flamingo-stack/openframe-frontend-core`. The library implementation composes shared library facilities including `RoadmapCard`, `useSelfFetch`, `useScrollToHash`, `DataSyncLine`, `LoadingRegion`, `Accordion`, and `contentFetch`. Route handlers and backend persistence are outside the provided Shared Roadmap components and must be supplied by the host application.

## Operational Considerations

- Keep the list, vote, and single-task refresh routes aligned when embedding the module behind a reverse proxy.
- Use distinct storage keys when multiple roadmap surfaces on the same origin should not share vote selections.
- Preserve the section chrome's parameter names when customizing `searchParamKey` or `statusParamKey`; a mismatch prevents controls and fetching from describing the same state.
- Prefer one grid-level voting hook rather than independent hooks per quarter. The shared state prevents concurrent quarter surfaces from racing separate vote maps.
- Use one column for narrow hosts to preserve card readability.

## Source Components

- [Roadmap Grid source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-grid.tsx)
- [Roadmap View source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-view.tsx)
- [Roadmap Voting source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/use-roadmap-voting.ts)

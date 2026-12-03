# Roadmap Grid

## Overview

The Roadmap Grid is a shared client-side React component from the `@flamingo-stack/openframe-frontend-core` package. It renders roadmap items as responsive cards, supports optional quarter grouping, and centralizes voting state for every card in the rendered surface.

The OpenFrame OSS Frontend application consumes this component from the OpenFrame OSS Library. The implementation is defined in [`roadmap-grid.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-grid.tsx).

The component supports two presentation modes:

- **Flat mode**, the default, for related-content rails and other pre-filtered item lists.
- **Quarter-grouped mode**, enabled with `groupByQuarter`, for a full roadmap page with collapsible quarter sections.

Both modes use the same card rendering, loading behavior, vote handling, and item-refresh mechanism.

## Responsibilities

Roadmap Grid is responsible for:

1. Rendering an empty state when the loaded item list is empty.
2. Rendering responsive one- or two-column card layouts.
3. Bucketing items by quarter when grouping is enabled.
4. Sorting roadmap items by status priority within each quarter.
5. Sorting quarters chronologically, with Backlog last.
6. Managing hydration-safe accordion expansion state.
7. Sharing voting state and in-flight request tracking across all cards and quarters.
8. Refreshing an individual roadmap item after a successful vote.
9. Updating the parent list through `onItemUpdate` when refreshed item data is available.
10. Rendering list-shaped or quarter-shaped skeletons while data is loading.

It does not fetch the initial roadmap collection. The host supplies `items` and controls the initial loading signal with `isLoading` or an enclosing loading scope.

## Position In The Frontend

The component is part of the shared roadmap presentation layer in the OpenFrame OSS Library. Application pages and embedded surfaces provide data and configuration, while Roadmap Grid owns the common list behavior.

```mermaid
flowchart LR
    Host["Roadmap host"] --> Grid["Roadmap Grid"]
    Grid --> Cards["Roadmap cards"]
    Grid --> Loading["Loading and empty states"]
    Grid --> Voting["Roadmap voting hook"]
    Voting --> VoteEndpoint["Vote endpoint"]
    Grid --> RefreshEndpoint["Single-item refresh endpoint"]
    RefreshEndpoint --> HostUpdate["Host item update callback"]
    HostUpdate --> Host
```

### Consuming Artifact

The implementation belongs to the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The frontend application consumes the pinned package URL recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The component also relies on shared library primitives for cards, accordions, loading regions, loading scopes, empty states, content fetching, anchor IDs, and class-name composition.

## Component Architecture

Roadmap Grid is composed of a public component and several internal helpers.

```mermaid
flowchart TD
    Props["RoadmapGrid props"] --> RoadmapGrid["RoadmapGrid"]
    RoadmapGrid --> Bucket["Quarter bucketing and sorting"]
    RoadmapGrid --> Expansion["Accordion expansion state"]
    RoadmapGrid --> VoteState["Shared vote state"]
    RoadmapGrid --> LoadingBranch["Loading branch"]
    RoadmapGrid --> EmptyBranch["Empty branch"]
    RoadmapGrid --> FlatBranch["Flat branch"]
    RoadmapGrid --> GroupedBranch["Grouped branch"]
    LoadingBranch --> GridSkeleton["RoadmapGridSkeleton"]
    LoadingBranch --> QuarterSkeleton["RoadmapGridQuarterSkeleton"]
    FlatBranch --> SingleGrid["RoadmapGridSingle"]
    GroupedBranch --> Accordion["Accordion by quarter"]
    Accordion --> SingleGrid
    SingleGrid --> Card["RoadmapCard"]
    VoteState --> Card
```

### Public Component

`RoadmapGrid` coordinates all behavior:

- Applies defaults for layout, voting, grouping, loading, and quarter expansion.
- Creates one `useRoadmapVoting` instance for the entire rendered grid.
- Tracks task IDs currently being voted on in a `Set<string>`.
- Builds quarter groups on each render.
- Selects the loading, empty, flat, or grouped output branch.

### Single Grid Renderer

`RoadmapGridSingle` renders one item collection in a CSS grid. It receives voting state from its parent rather than creating its own hook instance. This is important in grouped mode: cards in different quarters share the same vote state and cannot independently race updates for the same task.

Each item is rendered through `RoadmapCard` with:

- A stable roadmap anchor ID based on the item ID.
- The current user vote.
- A vote callback when voting is enabled.
- An in-flight flag while that item is being updated.

### Loading Renderers

`RoadmapGridSkeleton` renders card-shaped placeholders using `RoadmapCard`'s loading mode. `RoadmapGridQuarterSkeleton` additionally mirrors the grouped layout with collapsed quarter headings and one expanded quarter containing card placeholders.

The skeleton count defaults to four cards. Hosts can provide `skeletonCount` when they know the expected number of items. The deprecated `fold` prop is accepted by the public type but is not used.

## Data And Ordering Model

### Input Items

The required `items` prop is an array of `RoadmapItem` values. The component reads each item's:

- `id`, for React keys, anchors, vote state, and refresh requests.
- `quarter`, for grouping. Missing or empty values are placed in `Backlog`.
- `status`, for ordering within a quarter.

The component does not paginate or limit the supplied collection. The host determines which items are supplied.

### Status Ordering

Within each quarter, status values are converted to a priority:

| Priority | Matching status text |
| --- | --- |
| 1 | `complete` or `done` |
| 2 | `working` or `progress` |
| 3 | `review` |
| 4 | `to do` or `plan` |
| 5 | Any other status |

Matching is case-insensitive and uses substring checks. Items with the same priority retain the order produced by the JavaScript sort implementation for the supplied array.

### Quarter Ordering

Quarter labels are parsed using the `Q<number> <year>` format. Valid quarter labels are sorted by year and then quarter. `Backlog` is always placed after parsed and unparseable quarter labels. An unparseable non-Backlog label receives a zero-valued fallback for comparison, so hosts should use the expected quarter format when they want predictable chronology.

## Rendering Modes

### Flat Mode

Flat mode is the default because `groupByQuarter` defaults to `false`. The component renders every supplied item in one grid and does not create an accordion. This mode is appropriate for a small, already-filtered item slice such as a related-content rail.

The `columns` prop controls the layout at the content breakpoint:

- `1`: one column at all supported widths.
- `2`: one column initially and two columns at the content breakpoint.

The `showLeftMargin` prop adds the desktop left margin used to align the public roadmap with its hero title. Narrow surfaces should generally set it to `false`.

### Quarter-Grouped Mode

When `groupByQuarter` is `true`, items are grouped into accordion sections. Each section displays:

- The quarter label.
- The number of items in that quarter.
- A collapsed-state prompt after initialization: `Click to expand`.
- A grid containing the quarter's cards when expanded.

The accordion allows multiple sections to remain open. Quarter IDs are generated by lowercasing the label and replacing whitespace with hyphens.

```mermaid
flowchart TD
    Input["Roadmap items"] --> Missing["Missing quarter"]
    Input --> Known["Quarter value"]
    Missing --> Backlog["Backlog bucket"]
    Known --> Buckets["Quarter buckets"]
    Backlog --> Buckets
    Buckets --> StatusSort["Sort by status priority"]
    StatusSort --> QuarterSort["Sort quarters chronologically"]
    QuarterSort --> Sections["Accordion sections"]
    Sections --> Cards["Roadmap cards"]
```

## Accordion Initialization And Hydration

The grouped grid deliberately initializes `expandedQuarters` to an empty array. It populates the initial expansion state in a client-only effect rather than calculating it during render. This keeps server-rendered markup aligned with the first client render and avoids using the browser clock during server rendering.

After items arrive, the component computes default expansion as follows:

- Current and future quarters are expanded.
- Past quarters within `quartersToKeepClosed` of the current quarter are expanded. The default window is two quarters.
- Older past quarters are collapsed.
- `Backlog` is always expanded when present.
- If `hasActiveFilters` is true, all quarters are expanded so filtered results are not hidden.

When filters change after initialization:

- Enabling filters expands every available quarter.
- Disabling filters restores the current-quarter and recent-past defaults.

The current quarter is calculated from the browser's current month and year inside an effect-driven path. This means default expansion is time-sensitive and can change as the calendar quarter changes.

## Voting Flow

Voting is enabled by default with `votes={true}`. The component uses one `useRoadmapVoting` instance and one in-flight task set for the whole grid.

```mermaid
sequenceDiagram
    participant User
    participant Card as Roadmap Card
    participant Grid as Roadmap Grid
    participant Hook as Voting Hook
    participant Vote as Vote Endpoint
    participant Refresh as Refresh Endpoint
    participant Host as Host Page

    User->>Card: Select up or down vote
    Card->>Grid: Send task ID and vote type
    Grid->>Grid: Reject duplicate in-flight task
    Grid->>Hook: Toggle vote
    Hook->>Vote: Submit vote
    Vote-->>Hook: Return vote result
    alt Vote succeeds
        Grid->>Refresh: Fetch one task
        Refresh-->>Grid: Return updated item
        Grid->>Host: Call onItemUpdate
    else Vote fails
        Grid->>Grid: Keep existing item data
    end
    Grid->>Grid: Remove task from in-flight set
```

### Vote Request Behavior

1. If the task ID is already in `votingTasks`, the request is ignored.
2. Otherwise, the task ID is added to the set.
3. `toggleVote` is called with the task ID and vote type.
4. On success, the component fetches `buildRefreshUrl(taskId)` using `contentFetch`.
5. The default refresh URL is `/api/roadmap/<task-id>`.
6. If the refresh response is successful and contains an `item`, `onItemUpdate` receives that item.
7. The task ID is removed from the in-flight set in a `finally` block, including failure paths.

The `votes` prop only controls whether cards receive vote controls and whether the grid supplies a vote callback. It does not remove the shared vote hook from the component.

## Loading And Empty States

### Loading Detection

Roadmap Grid shows a skeleton instead of an empty state when either condition is true:

- The component is inside a loading scope returned by `useLoadingScope()`.
- The host sets `isLoading={true}`.

In a surrounding loading scope, the flat skeleton does not announce its own loading region. Outside a scope, it announces `Loading the roadmap`. The grouped skeleton mirrors quarter structure and uses the same card count and layout settings as the loaded grid.

### Empty State

When loading has completed and `items` is empty, the component renders a generic empty state with:

- Title: `No roadmap items`
- Description: `Check back soon for upcoming features and improvements!`

An empty list never renders empty accordion sections.

## Public API

The following props define the integration contract.

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `items` | `RoadmapItem[]` | Required | Roadmap data supplied by the host. |
| `onItemUpdate` | `(updatedItem: RoadmapItem) => void` | Unset | Receives refreshed item data after a successful vote. |
| `showLeftMargin` | `boolean` | `true` | Aligns the grid with the desktop roadmap hero. |
| `columns` | `1 \| 2` | `2` | Selects the responsive grid width. |
| `buildRefreshUrl` | `(taskId: string) => string` | `/api/roadmap/<task-id>` | Builds the single-item refresh URL. |
| `votingOptions` | `UseRoadmapVotingOptions` | Hook defaults | Configures the voting hook, including endpoint and storage behavior. |
| `votes` | `boolean` | `true` | Enables card vote controls and callbacks. |
| `groupByQuarter` | `boolean` | `false` | Enables quarter bucketing and accordions. |
| `hasActiveFilters` | `boolean` | `false` | Expands all quarters while filters are active. |
| `quartersToKeepClosed` | `number` | `2` | Controls the recent-past expansion window. |
| `isLoading` | `boolean` | `false` | Tells the grid that the host query is still running. |
| `skeletonCount` | `number` | `4` | Sets the number of card placeholders. |
| `fold` | `number` | Unused | Deprecated compatibility prop. |

## Integration Guidance

### Full Roadmap Surface

Use grouped mode for a full roadmap page:

- Pass the complete item collection.
- Set `groupByQuarter` to `true`.
- Pass `hasActiveFilters` when search or filters are active.
- Keep `columns={2}` for a wide page.
- Provide `onItemUpdate` so a successful vote updates the page's source list.

### Related-Content Rail

Use flat mode for a narrow related-content surface:

- Pass a small pre-filtered item slice.
- Leave `groupByQuarter` disabled.
- Set `columns={1}` when the host is narrow.
- Set `showLeftMargin={false}` to avoid applying the full-page alignment offset.
- Set `votes={false}` when the surface must be read-only.

### Custom Backend Routes

If the host uses a route other than `/api/roadmap/<task-id>`, provide `buildRefreshUrl`. The callback should return the URL for a single-task read whose successful response has the shape `{ item }`.

The grid does not expose errors directly. A failed vote or failed refresh ends the in-flight state, but the existing card data remains unchanged unless the host's callback receives a refreshed item.

## Anchors And Navigation

Each card receives an ID generated from the `roadmap` section key and the item's ID. This supports deep links and hash-based scrolling to a specific roadmap card. Quarter sections also receive IDs derived from their labels.

The card anchor is assigned to the `RoadmapCard` through its `id` prop. The surrounding `div` is only the grid item wrapper and carries layout and loading-measurement attributes.

## Accessibility And User Feedback

The implementation provides several user-facing signals through shared primitives:

- Loading regions announce roadmap loading when the grid is not already inside another loading scope.
- Loading cards preserve the visual structure of loaded cards.
- Accordion triggers expose quarter sections and their expanded state through the shared accordion primitive.
- Collapsed initialized quarters show an explicit expansion prompt.
- Vote requests mark the affected card as voting and block duplicate requests for the same task.
- Empty results use the shared generic empty-state component.

## Performance Characteristics

Quarter bucketing and sorting are recomputed during render. The implementation is intentionally simple and appropriate for a roadmap collection that is rendered in full rather than paginated. It does not memoize the derived buckets or sorted quarter list.

The main stateful work is limited to:

- One vote hook instance.
- One set of in-flight task IDs.
- Expansion state for grouped mode.
- Refs used to coordinate hydration-safe effects and avoid unstable array dependencies.

The component renders only the supplied items. It does not perform an initial collection fetch or maintain a separate cache of all roadmap data.

## Operational Edge Cases

- **Missing quarter:** The item is placed in `Backlog`.
- **Malformed quarter label:** The label is displayed, but chronological ordering is less predictable than for `Q<number> <year>` labels.
- **No items during loading:** The skeleton wins over the empty state while loading is active.
- **No items after loading:** The generic empty state is shown.
- **Filter enabled before initialization:** All quarters expand when the initial state is established.
- **Filter toggled after initialization:** The expansion state is recalculated immediately through an effect.
- **Repeated vote click:** A task already in `votingTasks` is ignored until its request finishes.
- **Successful vote with failed refresh:** The vote request completes, but the card is not locally patched because no refreshed item is available.
- **Read-only surface:** `votes={false}` prevents vote callbacks from being passed to cards.
- **Narrow host:** `columns={1}` avoids compressing card content into two narrow columns.

## Maintenance Notes

When changing Roadmap Grid, preserve these invariants:

1. Keep voting state at the parent grid level so grouped quarters share one source of truth.
2. Keep the loading branch ahead of the empty branch so an in-flight query never flashes an empty state.
3. Keep quarter expansion initialization client-only to preserve hydration behavior.
4. Keep `Backlog` after chronological quarters and always open by default when present.
5. Keep the single-item refresh response contract compatible with `{ item }`.
6. Keep card anchor IDs stable so deep links continue to work.
7. Update both flat and grouped skeleton layouts when changing the loaded grid structure.
8. Use the supplied source implementation as the authority for behavior shared by downstream applications.

## Source Reference

- [Roadmap Grid implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-grid.tsx) — source file containing `RoadmapGrid`, its public props, loading renderers, quarter helpers, and flat-grid renderer.

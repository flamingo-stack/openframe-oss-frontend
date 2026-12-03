# Roadmap Grid

The Roadmap Grid is the shared client-side rendering surface for roadmap items from `@flamingo-stack/openframe-frontend-core`. It accepts a controlled `RoadmapItem[]` collection and renders a flat responsive grid by default, or collapsible quarter sections when `groupByQuarter` is enabled.

## Responsibilities

- Render loading, empty, flat, and quarter-grouped states.
- Bucket missing-quarter items into `Backlog`.
- Sort items by status priority and quarters chronologically.
- Share one voting hook and one in-flight task set across every card.
- Refresh one task after a successful vote and report it through `onItemUpdate`.
- Provide hydration-safe accordion expansion and roadmap hash anchors.

The component does not fetch the initial collection. Its host supplies `items` and may set `isLoading` or provide a loading scope.

## Rendering Modes

### Flat Mode

Flat mode is the default. It is suited to related-content rails and pre-filtered slices. `columns` selects one or two columns at the content breakpoint, while `showLeftMargin={false}` avoids the full-page hero alignment on narrow surfaces.

### Quarter-Grouped Mode

With `groupByQuarter`, items are grouped into accordion sections. Items within a quarter are ordered by complete, working or in-progress, review, to-do or planned, and then other statuses. Valid `Q<number> <year>` labels are ordered chronologically and `Backlog` is last.

Current and future quarters open by default. Recent past quarters remain open according to `quartersToKeepClosed`, older quarters collapse, and `Backlog` opens when present. Active filters expand all quarters so results are not hidden.

```mermaid
flowchart TD
    Items["Roadmap items"] --> Bucket["Bucket by quarter"]
    Bucket --> Status["Sort by status priority"]
    Status --> Quarters["Sort quarters chronologically"]
    Quarters --> Accordion["Accordion sections"]
    Accordion --> Cards["Roadmap cards"]
```

## Loading And Empty States

While the host query is pending, or while the grid is inside a loading scope, the component renders card skeletons rather than an empty state. Grouped mode mirrors quarter headings and an expanded quarter. `skeletonCount` controls the card placeholder count and defaults to four. The deprecated `fold` property is ignored.

Once loading completes, an empty list renders the shared generic empty state titled `No roadmap items`.

## Voting And Refresh

One `useRoadmapVoting` instance is created at grid level. Each card receives its current vote and an in-flight flag. Duplicate requests for the same task are ignored. On successful voting, the grid calls the configured single-task refresh URL, expects `{ item }`, and invokes `onItemUpdate` when an item is returned. `votes={false}` removes card vote callbacks for read-only surfaces.

## Public Props

| Prop | Purpose |
| --- | --- |
| `items` | Required roadmap item collection. |
| `groupByQuarter` | Enables quarter grouping; default `false`. |
| `columns` | One or two responsive columns; default `2`. |
| `showLeftMargin` | Applies full-page alignment; default `true`. |
| `votes` | Enables vote controls; default `true`. |
| `hasActiveFilters` | Expands all quarters when true. |
| `quartersToKeepClosed` | Recent-past expansion window; default `2`. |
| `isLoading` | Host query loading signal. |
| `skeletonCount` | Number of card placeholders; default `4`. |
| `buildRefreshUrl` | Builds the post-vote single-task URL. |
| `votingOptions` | Configures vote endpoint and storage key. |
| `onItemUpdate` | Receives refreshed item data. |

## Source

[Roadmap Grid source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/roadmap/roadmap-grid.tsx)

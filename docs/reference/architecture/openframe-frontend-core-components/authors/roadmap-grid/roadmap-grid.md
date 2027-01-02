# Roadmap Grid

The Roadmap Grid module is the shared client-side list surface for roadmap items in OpenFrame. It is published by the OpenFrame Frontend Core library and consumed by the frontend application. The component supports both a flat related-content grid and a full roadmap view grouped into collapsible quarters. It also centralizes voting state, loading behavior, responsive layout, anchor navigation, and post-vote item refreshes.

The implementation is defined in [`roadmap-grid.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/roadmap/roadmap-grid.tsx). The module tree identifies `RoadmapGridProps` as its core public component contract.

## Module Role

Roadmap Grid sits between roadmap data supplied by a host page and the reusable roadmap card used to present each item. It does not fetch the initial collection itself. Instead, the host supplies `items` and optionally supplies a callback to receive the refreshed item after a successful vote.

Its responsibilities are:

- Render roadmap cards in one or two responsive columns.
- Optionally align the grid with the page hero using a desktop left margin.
- Render a loading skeleton while a host query or loading scope is active.
- Render an empty state when loading has completed and no items are available.
- Group items by quarter when the full roadmap presentation requires accordions.
- Sort quarters chronologically and sort items within each quarter by status.
- Preserve hydration-safe accordion initialization.
- Share voting state and in-flight task tracking across every rendered quarter.
- Refresh one item after a successful vote and pass the updated item to the host.
- Expose stable roadmap anchors for hash navigation.

## Architecture Overview

The module is a presentation and interaction boundary. Collection ownership remains with the host, while Roadmap Grid owns the rendering policy and per-item voting workflow.

```mermaid
flowchart TD
    HostPage["Roadmap Host Page"] -->|"items and options"| RoadmapGrid["Roadmap Grid"]
    RoadmapGrid -->|"status sorting and quarter bucketing"| QuarterModel["Quarter Presentation Model"]
    RoadmapGrid -->|"shared vote state"| VotingHook["Roadmap Voting Hook"]
    RoadmapGrid -->|"one card per item"| RoadmapCard["Roadmap Card"]
    RoadmapGrid -->|"loading scope"| LoadingScope["Loading Scope"]
    RoadmapGrid -->|"single-task refresh"| ContentFetch["Content Fetch"]
    ContentFetch -->|"updated item"| HostPage
    RoadmapCard -->|"vote action"| RoadmapGrid
```

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact. The frontend application supplies the runtime host and receives the shared component behavior from that library.

## Public Contract

The public contract is `RoadmapGridProps`.

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `items` | `RoadmapItem[]` | Required | Roadmap records to render. |
| `onItemUpdate` | `(updatedItem: RoadmapItem) => void` | Not set | Receives a refreshed item after a successful vote. |
| `showLeftMargin` | `boolean` | `true` | Adds the desktop margin used to align the grid with the page hero. |
| `columns` | `1 \| 2` | `2` | Selects one or two columns at the medium breakpoint and above. |
| `buildRefreshUrl` | `(taskId: string) => string` | `/api/roadmap/{taskId}` | Builds the endpoint used to refresh a voted item. |
| `votingOptions` | `UseRoadmapVotingOptions` | Not set | Configures the roadmap voting hook, including its endpoint and storage key. |
| `votes` | `boolean` | `true` | Enables vote controls on cards. Set to `false` for read-only surfaces. |
| `groupByQuarter` | `boolean` | `false` | Enables quarter buckets and accordions. Flat rendering is the compatibility default. |
| `hasActiveFilters` | `boolean` | `false` | Expands every quarter while search or filtering is active. |
| `quartersToKeepClosed` | `number` | `2` | Controls how many recent past quarters remain open by default. |
| `isLoading` | `boolean` | `false` | Tells the grid that the host is still reading items. |
| `skeletonCount` | `number` | `4` | Number of loading cards to draw when the host knows its expected count. |
| `fold` | `number` | Deprecated | Ignored. The grid renders `skeletonCount` rather than folding the list. |

`RoadmapGridProps` depends on the shared `RoadmapItem` entity type and `UseRoadmapVotingOptions` voting configuration. The component also uses the shared roadmap card, empty state, loading primitives, accordion primitives, content fetch helper, anchor helper, and class-name utility.

## Rendering Modes

### Flat Grid Mode

Flat mode is selected by leaving `groupByQuarter` at its default value of `false`. It is intended for related-content rails and other hosts that already provide a small, pre-filtered collection.

The component renders one `RoadmapGridSingle` instance. Items are not wrapped in quarter accordions, but voting, card anchors, responsive columns, and loading behavior remain available.

### Grouped Quarter Mode

Grouped mode is selected with `groupByQuarter={true}`. The component:

1. Uses `item.quarter`, falling back to `Backlog` when no quarter is present.
2. Sorts items in each bucket by status priority.
3. Sorts quarter labels chronologically, with `Backlog` last.
4. Renders each bucket as an accordion item.
5. Renders a count beside each quarter heading.
6. Shares the same vote state across all quarter grids.

Grouped mode is intended for full-page roadmap views, where the component manages the quarter navigation rather than receiving one already-selected quarter at a time.

```mermaid
flowchart LR
    Items["Roadmap Items"] --> Bucket["Bucket by quarter"]
    Bucket --> StatusSort["Sort by status priority"]
    StatusSort --> QuarterSort["Sort quarters chronologically"]
    QuarterSort --> Accordion["Render quarter accordions"]
    Accordion --> QuarterGrid["Render card grid per quarter"]
```

## Quarter Ordering And Expansion

### Quarter Parsing

Quarter labels are expected in the form `Q<n> <year>`, such as `Q3 2026`. The parser extracts the quarter number and year. Labels that cannot be parsed are still retained in the data buckets, but they sort using a zero-valued fallback and are not selected by the default expansion calculation. `Backlog` is treated as a special label and is always placed after parsed quarters.

### Item Status Priority

Items within a quarter are sorted using a case-insensitive status classifier:

1. Complete or done.
2. Working or in progress.
3. Review.
4. To do or planned.
5. Any other status.

This makes completed work appear before active and planned work while keeping unknown statuses visible.

### Default Expansion

The current quarter is computed in the browser from the current date. On initial data load, the grid opens:

- The current quarter.
- All future quarters.
- Recent past quarters within `quartersToKeepClosed` quarters of the current quarter.
- `Backlog`, whenever it is present.

Older quarters remain collapsed. The name `quartersToKeepClosed` describes the implementation's existing API even though its value defines the recent-past window that remains open.

When `hasActiveFilters` is true, every quarter expands so a matching item cannot be hidden inside a collapsed section. When filters are cleared, the grid returns to the normal current-and-recent expansion policy.

## Hydration-Safe Accordion State

The initial `expandedQuarters` state is an empty array. The component calculates browser-dependent defaults inside an effect rather than during server rendering. This prevents the server markup from depending on the current date and keeps the first client render compatible with server-rendered markup.

The initialization sequence is:

```mermaid
sequenceDiagram
    participant Server as Server Render
    participant Grid as Roadmap Grid
    participant Effect as Client Effect
    participant User as User
    Server->>Grid: Render with empty expanded state
    Grid-->>Server: Stable accordion markup
    Effect->>Grid: Read current quarter after hydration
    Effect->>Grid: Apply defaults or expand all for active filters
    User->>Grid: Toggle a quarter
    Grid-->>User: Update controlled accordion state
```

The component tracks whether initial state has been set and detects the transition from an empty collection to loaded data. This allows a grid that first renders without items to initialize its quarter state when data arrives.

## Voting Workflow

Voting is intentionally owned at the top-level grid rather than by each quarter. This prevents separate quarter grids from racing independent vote state for the same task.

For each vote request, the component:

1. Rejects a duplicate request while the task is already in `votingTasks`.
2. Adds the task ID to the in-flight set.
3. Calls `toggleVote` from `useRoadmapVoting`.
4. If the vote succeeds, builds a single-task refresh URL.
5. Calls `contentFetch` for the refreshed item.
6. Reads the `{ item }` response shape when the request succeeds.
7. Calls `onItemUpdate` if a refreshed item and callback are available.
8. Removes the task ID from the in-flight set in a `finally` block.

```mermaid
flowchart TD
    Click["User selects vote"] --> Guard{"Task already voting?"}
    Guard -->|"Yes"| Ignore["Ignore duplicate request"]
    Guard -->|"No"| Mark["Add task to in-flight set"]
    Mark --> Toggle["Call roadmap voting hook"]
    Toggle --> Success{"Vote succeeded?"}
    Success -->|"No"| Clear["Remove task from in-flight set"]
    Success -->|"Yes"| Refresh["Fetch one refreshed roadmap item"]
    Refresh --> Response{"Response is successful?"}
    Response -->|"Yes"| Patch["Call onItemUpdate with item"]
    Response -->|"No"| Clear
    Patch --> Clear
```

Setting `votes={false}` omits vote handlers from cards. The grid still renders roadmap content and loading placeholders, but the surface cannot cast public votes through this component.

## Loading And Empty States

Roadmap Grid distinguishes an unknown collection from a known empty collection:

- While the enclosing loading scope is active, it renders a quarter-shaped skeleton in grouped mode or a card skeleton grid in flat mode.
- While `isLoading` is true, it renders the same appropriate skeleton regardless of the enclosing scope.
- Once loading is complete and `items` is empty, it renders the generic empty state titled `No roadmap items`.
- Once items are available, it renders loaded cards and no loading placeholders.

The loading skeleton mirrors the loaded layout. It can include vote rows, use one or two columns, apply the desktop left margin, and draw a caller-provided `skeletonCount`. Grouped mode also represents collapsed historical quarter headings before an open quarter's card skeletons.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Empty: "items empty after loading"
    Loading --> Loaded: "items available"
    Loaded --> Loading: "host starts another read"
    Empty --> Loading: "host starts another read"
    Loaded --> Loaded: "vote refresh updates one item"
```

When the grid is inside another loading region, it suppresses a duplicate loading announcement. When it owns the loading state through `isLoading`, it announces `Loading the roadmap` through `LoadingRegion`.

## Layout And Anchors

The layout always starts with one column. When `columns` is `2`, it switches to two columns at the `content-md` breakpoint. Narrow hosts should use `columns={1}` so card titles, status badges, target versions, and vote rows retain usable width.

`showLeftMargin` adds the desktop margin used by the main roadmap page. Related-content rails and other narrow surfaces can set it to `false`.

Each loaded card receives an ID created from the roadmap section name and item ID. This supports hash navigation and lets the roadmap view scroll to a specific card while accounting for the shared anchor convention. Quarter accordion items receive IDs derived from their quarter labels.

## Component Interaction

```mermaid
classDiagram
    class RoadmapGrid {
        +items: RoadmapItem[]
        +groupByQuarter: boolean
        +columns: 1 or 2
        +votes: boolean
        +render()
    }
    class RoadmapGridSingle {
        +render(items)
        +render one card grid
    }
    class RoadmapCard {
        +item: RoadmapItem
        +userVote
        +isVoting
        +onVote
    }
    class UseRoadmapVoting {
        +getVote(taskId)
        +toggleVote(taskId, voteType)
    }
    class Accordion {
        +expandedQuarters
        +onValueChange
    }
    RoadmapGrid --> RoadmapGridSingle : creates flat grids
    RoadmapGrid --> Accordion : grouped mode
    RoadmapGridSingle --> RoadmapCard : renders cards
    RoadmapGrid --> UseRoadmapVoting : shares voting state
    Accordion --> RoadmapGridSingle : contains quarter grid
```

## Data And Side Effects

The component derives quarter buckets and sorted lists during render from the supplied `items`. It does not mutate the original collection; it builds a new record of bucket arrays and sorts those arrays in place after they have been populated.

Stateful behavior is limited to:

- `votingTasks`, the set of task IDs currently being voted on.
- `expandedQuarters`, the controlled accordion values.
- `isInitialized`, which indicates that initial quarter expansion has been calculated.
- Refs used to detect first data arrival and to provide the latest derived quarter and filter values to effects.

Network activity occurs only after a vote succeeds. Initial collection loading belongs to the host. A failed vote or failed refresh does not throw from the component; the in-flight marker is cleared, and the current card data remains in place.

## Integration Guidance

### Full Roadmap Page

Use grouped mode for a full roadmap page:

- Pass the complete item collection.
- Set `groupByQuarter` to `true`.
- Thread search or filter state through `hasActiveFilters`.
- Keep the default two-column layout when the page has sufficient width.
- Provide `onItemUpdate` so the host can patch its collection after voting.

### Related-Content Rail

Use flat mode for a small related-content slice:

- Leave `groupByQuarter` at `false`.
- Set `showLeftMargin` to `false` when the rail does not align with the page hero.
- Use `columns={1}` for narrow rails.
- Pass a smaller `skeletonCount` when the host reads a bounded number of items.

### Read-Only Internal Surface

For a surface where roadmap items are informational only:

- Set `votes={false}`.
- The grid continues to render cards and loading states.
- The cards do not receive vote handlers, so the surface does not require a vote route.

## Operational Considerations

- The default refresh URL is `/api/roadmap/{taskId}`. Hosts with a different route must provide `buildRefreshUrl`.
- The refresh response is expected to expose the updated record as `item`.
- A successful vote without a successful refresh leaves the displayed card unchanged until the host performs another read.
- Invalid quarter labels remain visible but do not participate in normal parsed-quarter expansion logic.
- `Backlog` is not parsed as a date quarter and is always ordered last and opened by default.
- The deprecated `fold` prop has no effect and should not be used for new integrations.
- The component is client-only because it uses React state, effects, refs, and browser-dependent current-quarter calculation.

## Testing Focus

Tests and maintenance work should cover the following behavior boundaries:

1. Flat mode renders cards without accordion wrappers.
2. Grouped mode buckets missing quarters into `Backlog`.
3. Quarter ordering is chronological and places `Backlog` last.
4. Status ordering places completed work before working, review, planned, and unknown statuses.
5. Current, future, recent past, and backlog expansion defaults are correct.
6. Active filters expand every quarter and clearing filters restores defaults.
7. Server and first-client markup do not depend on the current quarter.
8. Duplicate votes for the same task are ignored while a request is in flight.
9. A successful vote refreshes one item and calls `onItemUpdate` with the response item.
10. Failed vote and refresh paths always clear the in-flight state.
11. Loading scopes render skeletons instead of the empty state.
12. Completed loading with no items renders the generic empty state.
13. One-column layouts remain usable in narrow hosts.
14. Roadmap card and quarter anchors are stable for hash navigation.

## Dependency Summary

Roadmap Grid is assembled from shared OpenFrame Frontend Core building blocks:

- `RoadmapCard` presents each `RoadmapItem` and its vote row.
- `useRoadmapVoting` persists and toggles a user's vote state.
- `contentFetch` performs the post-vote single-item read.
- `devSectionAnchorId` creates stable card anchors.
- `LoadingRegion`, `LoadingItems`, `TextLineSkeleton`, and `useLoadingScope` provide loading presentation and announcements.
- `Accordion` primitives provide controlled quarter expansion.
- `EmptyState` handles the completed-but-empty collection.
- `cn` composes conditional presentation classes.

Together, these dependencies keep Roadmap Grid focused on collection presentation, quarter organization, and coordination of item-level interactions rather than duplicating card, data, or loading implementations.

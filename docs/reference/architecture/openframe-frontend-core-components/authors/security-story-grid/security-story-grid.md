# Security Story Grid

The Security Story Grid module renders a responsive collection of security-story cards for list pages, home-page sections, and filtered result views. It coordinates loading placeholders, loaded story summaries, stable list height, and responsive card sizing while delegating individual card presentation to `SecurityStoryCard`.

The module is provided by the OpenFrame Frontend Core library and is consumed by this repository's web application.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`security-story-grid.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-grid.tsx)
- **Runtime boundary:** Client-side React component
- **Primary input:** `SecurityStorySummary[]`
- **Primary child:** `SecurityStoryCard`

## Purpose

Security Story Grid provides the collection-level layout for security stories. Its responsibilities are deliberately narrow:

1. Choose between real stories and loading cells.
2. Render each cell as an equal-height, full-width card.
3. Maintain a responsive grid with no more than three cards per row.
4. Preserve the expected vertical space when a filtered result contains fewer stories than the page normally displays.
5. Mark loading cells for the surrounding loading and testing infrastructure.
6. Keep reserved filler cells out of the accessibility reading order.

It does not fetch stories, filter story data, calculate story-specific metadata, or render the internal contents of a card.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Page or Section Consumer"] --> Grid["Security Story Grid"]
    Grid --> Scope["Loading Scope"]
    Grid --> Cells["Resolved Grid Cells"]
    Cells --> Card["Security Story Card"]
    Card --> Summary["Security Story Summary"]
    Grid --> Filler["Invisible Reserved Slots"]
```

The page or section supplies story summaries and layout policy. The grid resolves the effective loading state, constructs the cells to display, and passes each cell to the card component. When space must be preserved, it adds invisible card-shaped fillers after the visible cells.

## Component Contract

### Security Story Grid Props

| Prop | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `stories` | `SecurityStorySummary[]` | No | `[]` | Story summaries rendered as cards after loading completes. |
| `loading` | `boolean` | No | Not set | Explicitly marks the grid as loading. |
| `skeletonCount` | `number` | Yes | None | Number of loading cards to render when the grid is loading. |
| `reserveSlots` | `number` | No | `0` | Minimum number of card slots to preserve after the current cells are calculated. |
| `className` | `string` | No | Not set | Additional classes merged into the grid's base class list. |

The `skeletonCount` prop is required because the grid cannot infer the intended page size from the story array while a request is in flight. Consumers should pass the page size or section limit that the loading state represents.

### Effective Loading State

The component combines two loading signals:

```text
loading = useLoadingScope() OR Boolean(loading prop)
```

This means a surrounding loading scope can put the grid into loading mode even when the local `loading` prop is omitted. Conversely, a consumer can explicitly enable loading for the grid with the `loading` prop.

## Rendering Behavior

### Loading State

When loading is active, the component creates an array with `skeletonCount` entries. Each entry is `undefined`, which signals `SecurityStoryCard` to render its loading skeleton rather than a story.

The supplied `stories` array is intentionally ignored while loading. This prevents a partially refreshed page from mixing stale story cards with the loading representation for the current request.

Each loading cell has the following characteristics:

- It is rendered inside a list item.
- It receives `data-loading-item`.
- It stretches the child card to the available cell height and width.
- Its key is based on its index because it has no story slug.

### Loaded State

When loading is inactive, the component renders the supplied `stories` array. Each story is passed to `SecurityStoryCard` with loading disabled. The story slug is used as the preferred React key, with an index-based fallback for summaries without a slug.

The grid does not clone, transform, or sort story summaries. Ordering is therefore controlled by the consumer or by the upstream data source.

### Reserved Slots

`reserveSlots` keeps a filtered or short result set from collapsing the page vertically. The component calculates the number of fillers as follows:

```text
fillers = max(0, reserveSlots - cells.length)
```

For every filler, it renders a loading-shaped card inside an invisible list item. The filler is:

- `invisible`, so it occupies layout space without displaying content;
- `aria-hidden="true"`, so it is excluded from the accessibility reading order;
- full width and height within its grid cell, matching normal cards.

Fillers are only added when the current cell count is below `reserveSlots`; they never remove visible stories or loading cells.

## Responsive Layout

The grid uses a CSS grid with a configurable spacing token and an auto-fill column definition. A card column must be at least 360 pixels wide, while the available width also permits up to three equal columns after accounting for two gaps.

Conceptually, the column width is constrained by these values:

```text
minimumColumnWidth = max(100% of a narrow container, 360px)
threeColumnWidth = (containerWidth - 2 * gap) / 3 - 1px
columnWidth = max(minimumColumnWidth, threeColumnWidth)
```

The implementation expresses this policy through `minmax()` and `repeat(auto-fill, ...)`. The result is:

- one column when the container cannot support two cards at the minimum width;
- two columns when two minimum-width cards fit;
- at most three columns on wide screens;
- equal-width cards within a row;
- no horizontal overflow caused by a card column narrower than 360 pixels.

The one-pixel adjustment in the three-column calculation accounts for rounding and ensures the maximum-width layout does not accidentally create an additional column.

## Data Flow

```mermaid
flowchart LR
    Input["Stories and Props"] --> ScopeCheck["Resolve Loading Scope"]
    ScopeCheck --> Decision{{"Loading Active?"}}
    Decision -->|"Yes"| Skeletons["Create skeletonCount Undefined Cells"]
    Decision -->|"No"| Stories["Use Story Summaries"]
    Skeletons --> Reserve["Calculate Reserved Fillers"]
    Stories --> Reserve
    Reserve --> List["Render Grid List"]
    List --> Cards["Render Security Story Cards"]
    List --> Slots["Render Invisible Filler Slots"]
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Page Consumer
    participant Grid as Security Story Grid
    participant Scope as Loading Scope
    participant Card as Security Story Card

    Consumer->>Grid: Pass stories, loading, skeletonCount, and reserveSlots
    Grid->>Scope: Read loading scope
    Scope-->>Grid: Return scoped loading state
    Grid->>Grid: Resolve effective cells
    Grid->>Card: Render each story or loading cell
    Grid->>Grid: Add invisible reserved slots when needed
    Grid-->>Consumer: Return responsive grid list
```

## Process Flows

### Loading-to-Loaded Transition

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Loading: Loading scope or prop remains active
    Loading --> Loaded: Both loading signals are inactive
    Loaded --> Loading: A new request enables loading
    Loaded --> Loaded: Story summaries update
```

The grid's layout remains structurally consistent across the transition because both loading and loaded states render list items containing full-size cards. Consumers can further stabilize the result height with `reserveSlots`.

### Reserved Slot Calculation

```mermaid
flowchart TD
    Start["Start With Effective Cells"] --> Compare{{"reserveSlots Greater Than Cell Count?"}}
    Compare -->|"No"| None["Render No Fillers"]
    Compare -->|"Yes"| Difference["Create reserveSlots Minus Cell Count Fillers"]
    Difference --> Hidden["Render Invisible Aria-Hidden Cards"]
    None --> EndState["Complete Grid"]
    Hidden --> EndState
```

## Accessibility And Semantics

The outer collection is an unordered list, and every visible or loading cell is represented by a list item. This gives assistive technologies a meaningful collection structure without requiring the grid to know the card's internal semantics.

Reserved fillers are explicitly marked as hidden from assistive technology. They preserve the visual layout only and must not be interpreted as empty stories or actionable content.

The grid itself does not add labels, headings, or interactive controls. Those concerns belong to the containing page and to `SecurityStoryCard`.

## Styling And Layout Invariants

The component applies these layout invariants to every rendered card cell:

- `min-w-0` allows content to shrink within a grid track instead of forcing overflow.
- `flex` makes the list item a flexible card container.
- `h-full w-full` makes the card fill its grid cell.
- The grid gap uses `var(--spacing-system-lf)` rather than a hard-coded spacing value.
- Additional consumer classes are merged with `cn`, allowing page-level layout customization without replacing the base grid behavior.

The component-level grid class is kept as a constant so the responsive layout policy is shared by every instance and is not recreated during render.

## Usage Pattern

A consumer supplies the expected loading count and optionally reserves the page's normal number of slots:

```tsx
<SecurityStoryGrid
  stories={stories}
  loading={isLoading}
  skeletonCount={pageSize}
  reserveSlots={pageSize}
/>
```

For a section that should not preserve extra height, omit `reserveSlots` or set it to `0`:

```tsx
<SecurityStoryGrid
  stories={latestStories}
  loading={isLoading}
  skeletonCount={latestStoryLimit}
/>
```

These examples describe the component contract; the surrounding application remains responsible for obtaining `stories`, selecting the page size, and deciding whether stable filtered-page height is desirable.

## Operational Considerations

### Choosing `skeletonCount`

Set `skeletonCount` to the number of cards users expect to see for the current section or page. A value that is too small produces a shorter loading layout than the eventual content, while a value that is too large creates unnecessary skeletons.

### Choosing `reserveSlots`

Use `reserveSlots` when the page should retain the normal grid height after filtering or when a section has a fixed visual footprint. Do not use it as a pagination mechanism: fillers do not represent data and cannot be interacted with.

### Stable Story Keys

Stories with stable slugs receive stable React keys. If a summary has no slug, the component falls back to an index key. Consumers should provide slugs whenever possible to minimize remounting when story data changes.

### Loading Scope Coordination

Because the loading scope is ORed with the local prop, a parent loading scope can override an apparently false local state. When diagnosing unexpected skeletons, inspect both the nearest loading scope and the `loading` prop supplied to the grid.

## Boundaries And Non-Responsibilities

Security Story Grid does not:

- fetch or cache security stories;
- determine whether a story is urgent or affected;
- render story metadata, evidence, figures, or action rails;
- decide navigation destinations;
- implement filtering, pagination, or sorting;
- provide a page heading or empty-state message;
- measure the viewport directly.

Those behaviors belong to the page, data hooks, utility modules, or the child card component. Keeping the grid focused on collection layout makes it reusable for both home-page sections and complete story lists.

## Summary

Security Story Grid is the collection-level layout primitive for Security Story content. It turns story summaries into a responsive, maximum-three-column card grid, provides predictable loading skeletons, and optionally preserves the layout height of a filtered result. Its loading-scope integration and filler-slot behavior allow parent pages to coordinate visual stability without coupling the grid to data-fetching or page-specific logic.

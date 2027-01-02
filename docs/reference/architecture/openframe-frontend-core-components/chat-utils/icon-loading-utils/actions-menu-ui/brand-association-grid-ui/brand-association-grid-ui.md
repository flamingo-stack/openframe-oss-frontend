# Brand Association Grid Ui

The Brand Association Grid Ui module provides a responsive, card-based layout for presenting a collection of brand or platform associations. It owns row grouping, responsive column selection, and the separator hairlines between cards. Individual card content and actions are delegated to the Brand Association Card component from the OpenFrame frontend core library.

## Module Role

Brand Association Grid Ui is a presentational component. It does not fetch data, manage selection state, or perform navigation itself. A host supplies an ordered list of association items, and the component renders those items in rows containing two or three cards at the configured content breakpoint.

The implementation is published by the OpenFrame frontend core library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

Source implementation: [brand-association-grid.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/brand-association-grid.tsx)

## Responsibilities

- Accept an ordered collection of `BrandAssociationItem` values.
- Choose a two-column or three-column responsive layout.
- Partition the collection into rows based on the selected column count.
- Render each item through `BrandAssociationCard`.
- Apply consistent borders between cards and suppress the bottom border on the final row.
- Allow the host to add classes to the outer grid surface and to provide the card surface classes.
- Preserve the card component's platform-aware or external-link behavior without duplicating that logic.

The component intentionally contains no API, storage, event, or state-management integration.

## Architecture Overview

```mermaid
flowchart LR
    Host["Host Application"] -->|"items and layout props"| Grid["Brand Association Grid"]
    Grid -->|"row grouping and border classes"| Rows["Responsive Grid Rows"]
    Rows -->|"item and separator classes"| Card["Brand Association Card"]
    Card -->|"icon, text, and action"| Surface["Rendered Association Surface"]
    Card -->|"optional platform target"| Platform["Shared Platform Navigation"]
    Card -->|"plain link"| External["External Link in New Tab"]
```

The grid is the orchestration layer. The card is the rendering layer. This separation keeps layout policy in Brand Association Grid Ui while keeping icon rendering, content typography, and browse-button behavior in Brand Association Card.

## Public API

### Brand Association Grid

`BrandAssociationGrid` accepts the following properties:

| Property | Type | Default | Description |
|---|---|---|---|
| `items` | `BrandAssociationItem[]` | Required | Ordered card data to render. |
| `columns` | `2 \| 3` | `2` | Number of cards per row at the configured responsive breakpoint. |
| `className` | `string` | `''` | Additional classes applied to the outer grid surface. |
| `cardClassName` | `string` | `bg-ods-card border border-ods-border rounded-lg p-0 overflow-hidden` | Classes applied to the outer surface that contains all rows and cards. |

The `columns` property is deliberately limited to `2` and `3`. This lets the implementation keep the responsive Tailwind class names statically visible to the build system.

### Brand Association Item

Each element of `items` has the following shape, supplied by the related Brand Association Card API:

| Property | Type | Description |
|---|---|---|
| `icon` | React component type or React element | Icon or already-created icon element displayed at the top of the card. |
| `title` | `string` | Card heading. |
| `description` | `string` | Supporting card copy. |
| `buttonText` | `string` | Text used by the browse action. |
| `link` | `string` | Destination for the association. |
| `targetPlatform` | `string \| null \| undefined` | Optional host-platform name. When present, the card uses platform-aware navigation; when absent, it uses a normal external-link action. |

The grid treats each item as opaque data. It does not inspect or transform the item fields.

## Layout Behavior

The implementation derives the number of rows with:

`rows = Math.ceil(items.length / columns)`

For every row, it slices the source array from the row's start index through the next `columns` items. Each row uses a single-column grid by default and switches to the configured multi-column layout at a content breakpoint:

| `columns` | Responsive grid class | Responsive border breakpoint |
|---|---|---|
| `2` | `content-md:grid-cols-2` | `content-md` |
| `3` | `content-lg:grid-cols-3` | `content-lg` |

This means narrow viewports always stack cards vertically. Two-column layouts begin at the medium content breakpoint, while three-column layouts wait for the larger content breakpoint so a card does not become narrower than its browse button.

```mermaid
flowchart TD
    Start["Receive ordered items"] --> Count["Read columns, defaulting to two"]
    Count --> Rows["Calculate row count with ceiling division"]
    Rows --> Slice["Slice items into row-sized groups"]
    Slice --> RenderRow["Render a responsive row grid"]
    RenderRow --> RenderCard["Render each item as a Brand Association Card"]
    RenderCard --> MoreRows{{"More rows?"}}
    MoreRows -->|"Yes"| Slice
    MoreRows -->|"No"| Finish["Return the composed grid"]
```

## Border And Separator Logic

The component applies `border-ods-border` to every card and then derives the directional borders from the card position:

- Every item except the final item in the complete collection receives a bottom border.
- Cards that are not the last item in their row receive a right border at the selected responsive breakpoint.
- Non-final rows use the configured row border class.
- The final row uses the configured `border-b-0` class at the selected breakpoint.

The global item index is used for the collection-level bottom-border check, while the row-local item index determines whether a card is at the row edge. This distinction matters for incomplete final rows: the final visible card is not treated as though the row were full.

```mermaid
flowchart TD
    CardPosition["Inspect card position"] --> LastInRow{{"Last card in row?"}}
    LastInRow -->|"No"| RightBorder["Add responsive right border"]
    LastInRow -->|"Yes"| NoRightBorder["Do not add inter-column border"]
    RightBorder --> LastRow{{"Final row?"}}
    NoRightBorder --> LastRow
    LastRow -->|"Yes"| FinalRow["Use responsive bottom-border removal"]
    LastRow -->|"No"| RegularRow["Use responsive row border"]
    FinalRow --> CollectionEnd{{"Final item in collection?"}}
    RegularRow --> CollectionEnd
    CollectionEnd -->|"No"| BottomBorder["Keep collection separator"]
    CollectionEnd -->|"Yes"| Done["Finish card classes"]
    BottomBorder --> Done
```

The outer surface also receives the default card-like background, border, rounded corners, zero padding, and overflow clipping. Hosts can replace that surface contract by supplying `cardClassName`.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Grid as Brand Association Grid
    participant Row as Responsive Row
    participant Card as Brand Association Card
    participant Action as Browse Action

    Host->>Grid: Provide items and optional layout classes
    Grid->>Grid: Select two-column or three-column layout
    Grid->>Grid: Group items into rows
    loop For each row
        Grid->>Row: Render row with responsive grid classes
        loop For each item in row
            Grid->>Grid: Derive border classes from row and global indexes
            Grid->>Card: Pass item and border classes
            Card->>Card: Render icon, title, and description
            alt targetPlatform is present
                Card->>Action: Use platform-aware browse behavior
            else targetPlatform is absent
                Card->>Action: Use link in a new tab
            end
        end
    end
    Grid-->>Host: Return the composed card grid
```

## Component Interaction

### Brand Association Grid

`BrandAssociationGrid` owns collection-level concerns:

- Defaulting `columns` to `2`.
- Defaulting `className` to an empty string.
- Providing the default outer surface classes.
- Calculating row boundaries and global indexes.
- Selecting static responsive classes from `COLUMN_LAYOUT`.
- Combining border classes with the shared `cn` utility.

The component returns an outer `div`, one row `div` per group, and one Brand Association Card for each item.

### Brand Association Card

Brand Association Card owns item-level concerns. It renders the icon, title, description, and browse action. It accepts the grid's calculated border classes through its `className` property, so the grid can control separators without knowing how the card's internal content is arranged.

When `icon` is already a React element, the card uses it directly. When `icon` is a component type, the card creates it with a size of `120`, the current text color, and the `h-20 w-20` classes.

The card selects its action as follows:

```mermaid
flowchart TD
    Item["Brand Association Item"] --> Target{{"targetPlatform present?"}}
    Target -->|"Yes"| PlatformAction["Platform-aware browse button"]
    Target -->|"No"| LinkAction["Outline button with external-link icon"]
    PlatformAction --> Destination["Association destination"]
    LinkAction --> Destination
```

Source implementation for the delegated card: [brand-association-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/brand-association-card.tsx)

## Usage Pattern

The host should construct the item list and pass it to the grid. The exact import path is determined by the consuming application's configured exports for the pinned OpenFrame frontend core artifact.

```typescript
const associations = [
  {
    icon: BrandIcon,
    title: 'Example Platform',
    description: 'A platform association presented to the user.',
    buttonText: 'Example Platform',
    link: 'https://example.com',
  },
  {
    icon: <BrandIcon />,
    title: 'Hosted Platform',
    description: 'An association that uses shared platform navigation.',
    buttonText: 'Hosted Platform',
    link: '/platform',
    targetPlatform: 'hosted-platform',
  },
];

<BrandAssociationGrid items={associations} columns={2} />;
```

The example demonstrates both supported icon forms and both browse-action modes. A host should replace the example destinations and icon with application-owned values.

## Responsive And Accessibility Considerations

- Cards stack on narrow viewports, avoiding a fixed minimum width assumption.
- Three-column layouts are delayed until the larger content breakpoint to preserve usable card width.
- Titles and descriptions are visually clamped by Brand Association Card to keep rows aligned.
- The browse control is supplied by the card component, which provides the link semantics and visible action label.
- The grid itself does not add interactive behavior, keyboard handlers, or ARIA state because it is a layout component.
- Hosts should provide meaningful `title`, `description`, and `buttonText` values. Icons should complement, rather than replace, the textual association label.

## Data And State Boundaries

Brand Association Grid Ui is stateless:

- It does not mutate `items`.
- It does not retain row or selection state.
- It does not perform data loading.
- It does not catch or transform navigation errors.
- It does not determine whether a platform target is valid.

The host is responsible for producing stable item data and for ensuring that platform names and links are valid for the host runtime. The card and shared navigation layers are responsible for interpreting `targetPlatform`.

## Dependency Summary

| Dependency | Role |
|---|---|
| `cn` from the frontend core utilities | Combines conditional and responsive class names. |
| `BrandAssociationCard` | Renders each association item and its browse action. |
| `BrandAssociationItem` | Defines the data contract consumed by both grid and card. |
| OpenFrame design tokens | Supplies classes such as `bg-ods-card`, `border-ods-border`, and `border-ods-border`. |
| Tailwind responsive utilities | Provides the statically declared `content-md` and `content-lg` layout and border classes. |

The module has no direct NATS, API, persistence, or application-state dependency. The repository's ecosystem metadata identifies the implementation as coming from the pinned OpenFrame frontend core npm artifact.

## Maintenance Notes

When changing this module:

1. Keep the `2 | 3` column contract synchronized with `COLUMN_LAYOUT`.
2. Keep responsive class names spelled out in source so Tailwind can detect and emit them.
3. Test collections with zero items, one item, an exact multiple of the column count, and an incomplete final row.
4. Verify both two-column and three-column layouts at their respective content breakpoints.
5. Check separator behavior after changing row slicing or border conditions.
6. Preserve delegation of card content and navigation to Brand Association Card rather than duplicating its action logic.
7. Validate platform-aware navigation in a host that mounts the required chat or navigation runtime.

## Source And Version Context

The documented implementation is the `BrandAssociationGrid` export and its `BrandAssociationGridProps` interface from the OpenFrame OSS Library. This repository consumes the `@flamingo-stack/openframe-frontend-core` artifact at the pinned prerelease URL recorded in the repository ecosystem metadata. The source links above point to the exact library revision represented by the supplied component code.

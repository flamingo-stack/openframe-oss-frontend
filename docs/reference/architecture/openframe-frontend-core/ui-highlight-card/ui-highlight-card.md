# Ui Highlight Card

The Ui Highlight Card module provides a small, presentational card system for displaying category-focused highlights. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by the frontend application. The module contains a single card component and a responsive grid component that composes multiple cards.

The implementation is intentionally stateless: callers provide the category text, category color, highlight background color, and trailing description. The components calculate layout-specific highlight widths and border placement during rendering.

## Module Scope

The module is defined by the following shared-library source file:

- [highlight-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/highlight-card.tsx)

The OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library artifact. No application-owned implementation is present in the supplied component set.

## Architecture Overview

Ui Highlight Card has two layers:

1. `HighlightCardItem` defines the content and colors for one highlight.
2. `HighlightCard` renders one item, while `HighlightCardGrid` groups items into responsive rows and delegates each cell to `HighlightCard`.

```mermaid
flowchart TD
    Data["HighlightCardItem data"] --> Grid["HighlightCardGrid"]
    Grid --> Rows["Responsive row grouping"]
    Rows --> Card["HighlightCard"]
    Card --> Category["Colored category text"]
    Card --> Highlight["Background highlight strip"]
    Card --> Description["Description text"]
```

The grid owns collection-level concerns such as column count and borders. The card owns the visual treatment of one item, including the category-derived width of the background strip.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `HighlightCardItem` | Interface | Describes the content and colors rendered by one card. |
| `HighlightCardProps` | Interface | Describes the card input and optional class-name extension. |
| `HighlightCard` | React component | Renders one responsive highlight card. |
| `HighlightCardGridProps` | Interface | Describes grid items, column count, and class-name extensions. |
| `HighlightCardGrid` | React component | Renders cards in responsive rows with calculated borders. |

## Data Model

### Highlight Card Item

`HighlightCardItem` has four required string fields:

| Field | Type | Rendering Role |
| --- | --- | --- |
| `category` | `string` | Category text inserted between “Your” and the description. Its length also determines highlight width. |
| `categoryColor` | `string` | Inline text color applied to the category. |
| `highlightBg` | `string` | Inline background color applied to the decorative highlight strip. |
| `description` | `string` | Text rendered after the category. |

The component does not validate, normalize, or sanitize these values. Color strings are passed to React inline styles, so callers should provide valid CSS color values and presentation-safe text.

### Card Props

`HighlightCardProps` contains:

- `item: HighlightCardItem`, the required content model.
- `className?: string`, an optional class string appended to the card’s base classes. The grid uses this extension point to add border classes.

### Grid Props

`HighlightCardGridProps` contains:

- `items: HighlightCardItem[]`, the collection to render.
- `columns?: 2 | 3`, the desktop column count, defaulting to `2`.
- `className?: string`, an optional class string appended to the grid container.
- `cardClassName?: string`, an optional replacement for the grid container’s card styling. Its default is `bg-ods-card border border-ods-border rounded-lg p-0 overflow-hidden`.

The `columns` type intentionally limits callers to two- or three-column desktop layouts. Mobile always collapses to one column.

## Rendering A Single Card

`HighlightCard` renders a relative container with OpenFrame Design System background and responsive padding. Inside it, the heading is positioned above a decorative background strip.

The visible sentence follows this structure:

```tsx
<h3>
  Your <span>{item.category}</span> {item.description}
</h3>
```

The actual implementation applies the category color to the span and uses the `text-ods-text-primary` and `text-h2` utility classes on the heading.

### Responsive Highlight Width

The component derives two widths from the category length:

```typescript
const mobileWidth = item.category.length * 12;
const desktopWidth = item.category.length * 14;
```

It renders both variants in the DOM and uses responsive utility classes to select one:

- Mobile: a strip with height `2rem`, left offset `80px`, and width `category.length * 12` pixels.
- Desktop content breakpoint and above: a strip with height `2.5rem`, left offset `95px`, and width `category.length * 14` pixels.

The strip is decorative and remains behind the heading because the heading has a higher stacking order. The card does not measure rendered text, so width is an approximation based on the number of characters rather than the font metrics.

```mermaid
flowchart LR
    Category["Category string"] --> Length["category.length"]
    Length --> Mobile["Multiply by 12"]
    Length --> Desktop["Multiply by 14"]
    Mobile --> MobileStrip["Mobile highlight width"]
    Desktop --> DesktopStrip["Desktop highlight width"]
```

## Rendering The Grid

`HighlightCardGrid` creates a grid container using the configured card classes. It calculates the number of rows with:

```typescript
const itemsPerRow = columns;
const rows = Math.ceil(items.length / itemsPerRow);
```

For every row, it slices the source array and renders a nested grid. Each item is passed to `HighlightCard` with border classes computed from its row and column position.

```mermaid
flowchart TD
    Items["items array"] --> Columns["columns: 2 or 3"]
    Columns --> Rows["Ceiling of item count divided by columns"]
    Rows --> Slice["Slice one row at a time"]
    Slice --> Cell["Render HighlightCard per item"]
    Cell --> Borders["Apply responsive border classes"]
```

The source array order is preserved. A final row may contain fewer cards than the configured column count; border decisions use the actual row length, so the last visible item in a short row is treated as the row’s last item.

## Border And Layout Rules

The grid uses two responsive layouts:

- Mobile: one column, with a bottom border between cards.
- Desktop: two or three columns, with right borders between cells and bottom borders between rows.

For each item, `getBorderClasses` receives whether the row is the last row, whether the item is last in its row, and the item’s global index.

| Condition | Result |
| --- | --- |
| Item is not last in its row | Add a desktop right border. |
| Item is not the final source item | Add a bottom border. |
| Row is not the final row | Add a desktop bottom border. |
| Row is the final row | Remove the desktop bottom border. |

The mobile bottom border is intentionally based on the global final-item check. This prevents a trailing border after the final card while keeping separators between all preceding cards.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller as "Parent component"
    participant Grid as "HighlightCardGrid"
    participant Card as "HighlightCard"
    participant Browser as "Browser layout"
    Caller->>Grid: Provide items and optional layout props
    Grid->>Grid: Determine column count and row count
    Grid->>Grid: Slice items into rows
    Grid->>Card: Provide item and calculated border classes
    Card->>Card: Calculate mobile and desktop strip widths
    Card->>Browser: Render heading, strip, and responsive classes
    Browser-->>Caller: Display one-column or multi-column layout
```

`HighlightCard` has no callback props and emits no events. Interaction is limited to whatever behavior a parent adds around the rendered component.

## Styling And Theming

The module relies on utility classes and inline color styles:

- `bg-ods-bg` supplies the individual card background.
- `bg-ods-card` supplies the default grid surface.
- `border-ods-border` supplies separators and the default outer border.
- `text-ods-text-primary` supplies heading text color.
- `text-h2` supplies heading typography.
- `content-md:*` switches from mobile presentation to the desktop content breakpoint.

The category and highlight colors are data-driven. The module does not select palette tokens itself, so a caller that needs theme consistency should resolve colors before creating the item model.

## Usage Pattern

A caller constructs item data and chooses whether to render one card or a grid. The following example shows the public shape without assuming an application-specific import path:

```tsx
const highlights = [
  {
    category: 'faster',
    categoryColor: '#2563eb',
    highlightBg: '#dbeafe',
    description: 'ticket resolution',
  },
  {
    category: 'clearer',
    categoryColor: '#047857',
    highlightBg: '#d1fae5',
    description: 'customer communication',
  },
];

<HighlightCardGrid items={highlights} columns={2} />;
```

Use `HighlightCard` directly when the parent already controls the surrounding layout. Use `HighlightCardGrid` when the cards should share the module’s row grouping and separator behavior.

## Data Flow And State Model

The module has no internal state, effects, data fetching, context, or persistence. Rendering is a pure transformation of props into markup and classes.

```mermaid
flowchart LR
    Props["Caller props"] --> Model["HighlightCardItem values"]
    Model --> Text["Heading content"]
    Model --> Colors["Inline text and strip colors"]
    Model --> Width["Category-length width calculation"]
    GridProps["Grid props"] --> Layout["Rows, columns, and borders"]
    Text --> View["Rendered card view"]
    Colors --> View
    Width --> View
    Layout --> View
```

Because there is no stateful behavior, updates occur whenever the parent supplies new props. Changing `category` changes both visible text and calculated strip width; changing either color updates the corresponding inline style.

## Edge Cases And Maintenance Notes

- An empty `items` array produces an empty grid container. Since the row count is zero, no card rows are rendered.
- A category with an empty string produces a zero-width highlight strip while still rendering the surrounding sentence.
- Long category strings produce proportionally wider strips. The component does not clamp the width or account for available card width.
- The grid accepts only `2` or `3` through its TypeScript type. JavaScript callers should preserve that contract because other values select the three-column branch.
- The final row can be incomplete. Its cells still use the actual row length when deciding right borders.
- `className` and `cardClassName` are appended directly to generated class strings. Consumers should pass utility classes intentionally to avoid conflicting with the responsive layout classes.
- The module is marked `'use client'`, so it is intended for client-capable rendering environments even though the components themselves do not use browser APIs.

## Dependency Boundary

The module belongs to the shared OpenFrame OSS Library rather than the application repository. The application consumes the published frontend-core artifact, while the component source and its design-system utility conventions are maintained in that library.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core artifact"]
    Package --> Module["Ui Highlight Card"]
    Module --> Utilities["OpenFrame utility classes"]
    Module --> React["React component rendering"]
```

The supplied component has no direct dependency on networking, GraphQL, NATS, authentication, routing, or application stores. Those concerns remain outside the module and should be handled by the parent feature that supplies its props.

## Testing Considerations

Tests for consumers of Ui Highlight Card should focus on observable rendering behavior:

1. Verify that the category and description appear in the expected sentence order.
2. Verify that `categoryColor` is applied to the category text.
3. Verify that `highlightBg` is applied to the decorative strip.
4. Verify the default two-column desktop configuration and the explicit three-column configuration.
5. Verify that mobile cards use one column and separators stop after the final item.
6. Verify incomplete final rows, including their right- and bottom-border behavior.
7. Verify that custom `className` and `cardClassName` values are retained.

Since the module has no asynchronous behavior or state transitions, tests do not need request mocking, timers, or storage setup.

## Summary

Ui Highlight Card is a reusable, data-driven presentation module composed of `HighlightCard` and `HighlightCardGrid`. The card renders a highlighted category phrase, while the grid adds responsive row grouping and separator logic. Its behavior is deterministic and lightweight: callers own the content and colors, and the module owns responsive sizing, composition, and border presentation.

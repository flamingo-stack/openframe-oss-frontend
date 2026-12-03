# Ui Brand Association Grid

The Ui Brand Association Grid module provides a responsive, card-based presentation for associations between OpenFrame and related brands or platforms. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications such as `apps/web` in this repository.

The module has one composition component, `BrandAssociationGrid`, and delegates the rendering of each item to `BrandAssociationCard`. The grid controls column selection, row grouping, responsive borders, and container styling; the card controls icons, copy, and navigation actions.

## Module Identity

| Property | Value |
| --- | --- |
| Display name | Ui Brand Association Grid |
| Primary component | `BrandAssociationGrid` |
| Props interface | `BrandAssociationGridProps` |
| Upstream artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | [`brand-association-grid.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/brand-association-grid.tsx) |
| Runtime model | Client component |

The source file is owned by the OpenFrame OSS Library rather than this repository. The frontend repository consumes the published frontend-core artifact at the pinned prerelease reference recorded in the repository ecosystem metadata.

## Responsibilities

Ui Brand Association Grid is responsible for:

- Accepting an ordered list of `BrandAssociationItem` values.
- Supporting either two or three desktop columns.
- Collapsing to one column below the content breakpoint.
- Grouping items into explicit rows so border rules can distinguish row edges.
- Applying responsive right and bottom borders without requiring callers to calculate CSS classes.
- Passing each item to `BrandAssociationCard` for visual and interaction rendering.
- Providing container and card class overrides for design-system integration.

It does not fetch data, perform filtering, manage selection, or own navigation state. Those concerns belong to the calling feature and to the card's shared navigation behavior.

## Architecture Overview

The module is a thin layout layer around the shared card component. The caller supplies data and optional presentation overrides. The grid derives row boundaries and border classes, then renders one card for each item.

```mermaid
flowchart TD
    Caller["Feature or Page"] --> Grid["BrandAssociationGrid"]
    Grid --> Layout["Column and Row Calculation"]
    Grid --> Borders["Responsive Border Calculation"]
    Grid --> Card["BrandAssociationCard"]
    Card --> Icon["Icon Element or Component"]
    Card --> Action["Platform or External Browse Action"]
    Action --> Runtime["Shared Navigation Runtime"]
```

### Component Relationships

- `BrandAssociationGrid` is the public composition component documented by this module.
- `BrandAssociationGridProps` defines the grid's public input contract.
- `BrandAssociationCard` renders each individual association.
- `BrandAssociationItem` is the item contract consumed by the grid and card.
- The card uses a platform-aware browse button when `targetPlatform` is present. Otherwise, it renders an external button using `link` and opens it in a new tab.

The card implementation is part of the same upstream frontend-core artifact. Its source file is the sibling `brand-association-card.tsx` module in that artifact.

## Public API

### BrandAssociationGridProps

```typescript
export interface BrandAssociationGridProps {
  items: BrandAssociationItem[];
  columns?: 2 | 3;
  className?: string;
  cardClassName?: string;
}
```

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `BrandAssociationItem[]` | Required | Ordered associations to render. |
| `columns` | `2 \| 3` | `2` | Number of columns at the content breakpoint and above. |
| `className` | `string` | `''` | Additional classes appended to the outer container. |
| `cardClassName` | `string` | `bg-ods-card border border-ods-border rounded-lg p-0 overflow-hidden` | Classes applied to the outer grid container. The name reflects historical usage even though it styles the container around the cards. |

The component accepts only two supported column counts. This constrained type keeps layout behavior predictable and ensures that the border algorithm has a known row width.

### BrandAssociationItem

The grid passes each item through to `BrandAssociationCard`. The item contract is:

```typescript
export interface BrandAssociationItem {
  icon: React.ComponentType<{
    size?: number;
    color?: string;
    className?: string;
  }> | React.ReactElement;
  title: string;
  description: string;
  buttonText: string;
  link: string;
  targetPlatform?: string | null;
}
```

The `icon` field accepts either an already-created React element or a component type. A component type is rendered by the card with a size of `120`, the color `currentColor`, and the classes `h-20 w-20`. The remaining fields provide the card title, supporting description, browse label, and destination.

When `targetPlatform` is omitted or null, the card treats `link` as an outside destination. When it is set, the card uses the shared platform navigation rule and requires the host application to mount the chat runtime.

## Rendering Process

The grid performs the following steps on every render:

1. Resolve `columns` to `2` unless the caller provides `3`.
2. Select the responsive grid class:
   - Two columns: `grid-cols-1 content-md:grid-cols-2`.
   - Three columns: `grid-cols-1 content-md:grid-cols-3`.
3. Compute the number of rows with `Math.ceil(items.length / columns)`.
4. Slice the item list into consecutive row arrays.
5. For each item, determine its global index, row position, and whether it is the last item in its row.
6. Calculate border classes from those positions.
7. Render one `BrandAssociationCard` with the item and the calculated border classes.

```mermaid
flowchart TD
    Start["Receive Items and Options"] --> Defaults["Apply Column and Class Defaults"]
    Defaults --> Count["Compute Rows with Ceiling Division"]
    Count --> Slice["Slice Items into Rows"]
    Slice --> Position["Determine Row and Item Positions"]
    Position --> Border["Derive Responsive Borders"]
    Border --> Render["Render Brand Association Cards"]
```

The source does not mutate the input array. Row arrays are derived with `slice`, and item identity is preserved when each card is rendered.

## Responsive Layout And Borders

### Layout Behavior

The grid is one column by default and changes to the selected two- or three-column layout at the `content-md` breakpoint. This means mobile users see a vertical sequence, while larger content areas see a denser matrix.

For `columns = 2`, four items are arranged as two rows of two. For `columns = 3`, five items are arranged as one complete row of three and one partial row of two.

```mermaid
flowchart LR
    Mobile["Mobile: One Column"] --> Breakpoint["content-md Breakpoint"]
    Breakpoint --> Two["Desktop: Two Columns"]
    Breakpoint --> Three["Desktop: Three Columns"]
```

### Border Rules

The grid intentionally applies different rules for mobile and desktop:

- **Mobile right borders:** never shown, because the layout has one column.
- **Desktop right borders:** shown for every item except the last item in its row.
- **Mobile bottom borders:** shown for every item except the final item in the complete item list.
- **Desktop bottom borders:** shown for every row except the final row.
- **Final desktop row:** its bottom border is explicitly removed with `content-md:border-b-0`.

The implementation combines the mobile border classes with desktop breakpoint overrides. This allows a partial final row to retain vertical separation between its populated cells while avoiding an unnecessary bottom edge beneath the final row.

### Border Decision Model

```mermaid
flowchart TD
    Item["Current Item"] --> LastInRow{{"Last Item in Row?"}}
    LastInRow -->|"No"| Right["Add Desktop Right Border"]
    LastInRow -->|"Yes"| NoRight["Do Not Add Right Border"]
    Right --> LastItem{{"Final Item Overall?"}}
    NoRight --> LastItem
    LastItem -->|"No"| MobileBottom["Add Mobile Bottom Border"]
    LastItem -->|"Yes"| NoMobileBottom["No Mobile Bottom Border"]
    MobileBottom --> LastRow{{"Final Row?"}}
    NoMobileBottom --> LastRow
    LastRow -->|"No"| DesktopBottom["Keep Desktop Bottom Border"]
    LastRow -->|"Yes"| RemoveDesktopBottom["Remove Desktop Bottom Border"]
```

The border helper receives `isLastRow`, `isLastInRow`, and `globalIndex`. It uses the global index for the mobile final-item check, which is important when the last row is incomplete.

## Card Rendering Contract

Each generated card receives the following class composition:

```text
cardClassName + className + calculatedBorderClasses
```

The default container classes create a bordered, rounded surface with hidden overflow. Each card then renders its own background, spacing, icon, title, description, and browse action.

The card's rendering flow is:

1. Resolve the icon representation.
2. Display the icon in a fixed `h-20 w-20` slot.
3. Display `title` as the card heading.
4. Display `description` as secondary text.
5. Choose platform-aware or external navigation based on `targetPlatform`.
6. Use `buttonText` in the browse action label.

The grid does not inspect or transform these fields. This separation lets the card evolve its visual treatment without changing row calculation or border behavior.

## Usage Example

The following example shows the intended composition shape. The icon can be a React element or a component type supplied by the caller.

```tsx
import { BrandAssociationGrid } from '@flamingo-stack/openframe-frontend-core';
import { CloudIcon, ShieldIcon, WrenchIcon } from 'your-icon-library';

const associations = [
  {
    icon: CloudIcon,
    title: 'Cloud Operations',
    description: 'Manage cloud services from the associated platform.',
    buttonText: 'Cloud Operations',
    link: cloudDestination,
  },
  {
    icon: <ShieldIcon aria-hidden="true" />,
    title: 'Security Center',
    description: 'Review security capabilities and platform controls.',
    buttonText: 'Security Center',
    link: securityDestination,
    targetPlatform: 'security',
  },
  {
    icon: WrenchIcon,
    title: 'Service Tools',
    description: 'Open tools for day-to-day service operations.',
    buttonText: 'Service Tools',
    link: toolsDestination,
  },
];

export function BrandAssociations() {
  return <BrandAssociationGrid items={associations} columns={3} />;
}
```

The destinations in this example are illustrative only. Applications must provide real, validated destinations and platform names supported by their runtime configuration.

## Integration Guidance

### Choosing A Column Count

Use two columns when descriptions are longer, the page has limited content width, or the cards need more horizontal space. Use three columns for short descriptions and a compact brand directory.

### Supplying Icons

Use a component type when the icon should receive the card's standard sizing and color props. Use a React element when the caller needs explicit element-level configuration. Keep icon artwork legible within the card's fixed icon slot.

### Using Platform Navigation

Set `targetPlatform` only when `link` points to another platform owned by the host application and the host mounts the required chat runtime. Leave it unset for ordinary external destinations so the card uses its new-tab behavior.

### Overriding Classes

Use `className` for page-specific container adjustments. Use `cardClassName` when the outer surface needs a different border, radius, padding, or overflow treatment. Preserve enough contrast between the container and cards for the responsive borders to remain visible.

## Edge Cases

- An empty `items` array produces an outer container with zero rows and no cards.
- A single item renders in one mobile and desktop cell without a bottom border on mobile and without a desktop bottom border.
- A partial final row renders only the remaining items; row detection uses the actual sliced row length.
- The component does not validate URLs, platform names, icon accessibility, or duplicate items.
- A caller-provided `className` is appended after the default card container classes, so utility precedence depends on the CSS utility strategy used by the consuming application.
- The `columns` type prevents unsupported values at compile time, but runtime JavaScript callers should still pass only `2` or `3`.

## Testing Considerations

Tests for Ui Brand Association Grid should verify observable layout and delegation behavior rather than implementation details alone:

- The default layout uses two desktop columns.
- Three-column mode uses three desktop columns.
- Both modes remain one column below `content-md`.
- Items are rendered in their original order.
- The final item in each desktop row has no right border.
- Items in non-final desktop rows retain bottom borders.
- The final desktop row removes its bottom border.
- The final item overall does not receive a mobile bottom border.
- Partial final rows do not create empty card slots.
- `className` and `cardClassName` are applied to the expected container.
- Platform-targeted and ordinary links are passed correctly to `BrandAssociationCard`.

Because the implementation uses Tailwind-style utility classes, visual regression coverage is useful for confirming breakpoint overrides and border precedence.

## Dependencies And Ownership

Ui Brand Association Grid depends directly on `BrandAssociationCard` and its `BrandAssociationItem` contract. Both are provided by the OpenFrame OSS Library's frontend-core artifact. The application repository supplies the data and hosting runtime but does not own the shared component implementation.

The module has no direct data-service, GraphQL, NATS, or browser-storage dependency. Its runtime behavior is presentational, with navigation behavior delegated to the card and, for platform links, the host's shared navigation runtime.

## Maintenance Notes

When changing this module:

1. Preserve the `2 | 3` column contract unless the border algorithm is redesigned for arbitrary widths.
2. Update the row and border tests together with any breakpoint changes.
3. Keep the grid focused on composition and layout; place content or navigation policy in the card or caller.
4. Verify the upstream library source and published artifact version when changing shared behavior.
5. Check incomplete final rows explicitly, since their border behavior differs from complete rows.

The authoritative implementation currently resides in the upstream source file linked in [Module Identity](#module-identity).
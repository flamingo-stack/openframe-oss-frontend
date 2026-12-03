# Ui Feature Card

The Ui Feature Card module provides a reusable, responsive card-grid primitive for presenting feature summaries, supporting content, status badges, media, and calls to action. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame frontend application.

The module is intentionally presentation-focused. Callers provide the feature data and React content; the module arranges that content into responsive rows, applies borders and surfaces, and coordinates loading placeholders with the shared loading scope.

## Purpose and Scope

Ui Feature Card is designed for pages that need a group of similarly structured feature cells rather than a single standalone card. Its responsibilities are to:

- Render one to four columns at the widest configured breakpoint.
- Preserve a consistent cell structure while content is loading.
- Render optional icons, media, eyebrow labels, subtitles, badges, body content, and footers.
- Draw responsive hairline borders without requiring an outer visual frame.
- Allow individual cards to remove borders, remove the default background, or provide a custom background.
- Keep footer content at the bottom of cells so items in the same row align visually.

It does not fetch feature data, define navigation destinations, or impose a schema on the injected `content` and `footer` nodes.

## Architecture Overview

The module has one public renderer and three public data contracts. The renderer selects either the normal grid view or a loading-grid view. The normal view delegates visual primitives to the shared `Card`, `StatusBadge`, `TextLineSkeleton`, `UnifiedSkeleton`, and loading-scope utilities from the same frontend core library.

```mermaid
flowchart TD
    Caller["OpenFrame page or feature section"] --> Grid["FeatureCardGrid"]
    Grid --> Scope["useLoadingScope"]
    Scope --> Decision{"""Loading scope active and items empty?"""}
    Decision -->|"Yes"| Skeleton["FeatureCardGridSkeleton"]
    Decision -->|"No"| View["FeatureCardGridView"]
    Skeleton --> View
    View --> Card["Card surface"]
    View --> Badge["StatusBadge"]
    View --> Lines["TextLineSkeleton"]
    View --> Box["UnifiedSkeleton"]
    View --> Cells["Responsive feature cells"]
```

The `FeatureCardGrid` export is the public entry point. `FeatureCardGridView` and `FeatureCardGridSkeleton` are internal implementation details, while the item and configuration interfaces are public contracts.

## Component Relationships

```mermaid
flowchart LR
    Item["FeatureCardItem"] --> Props["FeatureCardGridProps"]
    Shape["FeatureCardGridSkeletonShape"] --> Props
    Props --> Grid["FeatureCardGrid"]
    Grid --> Normal["FeatureCardGridView"]
    Grid --> Loading["FeatureCardGridSkeleton"]
    Loading --> Placeholder["Placeholder FeatureCardItem values"]
    Placeholder --> Normal
```

This structure means the loading grid reuses the normal layout rather than maintaining a separate visual implementation. As a result, column count, item padding, border rules, title sizing, subtitle sizing, and card customization remain consistent between loaded and loading states.

## Public Contracts

### FeatureCardItem

`FeatureCardItem` describes one cell in the grid.

| Property | Type | Purpose |
| --- | --- | --- |
| `icon` | `React.ComponentType<{ size?: number; color?: string; className?: string }>` | Optional icon component. It is rendered at size `80` and receives `iconColor` as its color. |
| `iconColor` | `string` | Color passed to the icon component. |
| `title` | `string` | Main item heading. |
| `eyebrow` | `string` | Small label above the title, such as an index or category. |
| `subtitle` | `string` | Accent line below the title. |
| `media` | `React.ReactNode` | Optional media placed to the left of the title and content block. |
| `badge` | `{ text, variant?, colorScheme? }` | Optional status badge. Supported variants are `card` and `button`; supported color schemes are `cyan`, `pink`, `yellow`, `green`, `purple`, and `default`. |
| `content` | `React.ReactNode` | Required body content supplied by the caller. |
| `footer` | `React.ReactNode` | Optional content pinned to the bottom of the cell. |
| `removeAllBorders` | `boolean` | Removes the cell borders. If every item sets it, the outer card surface also loses its frame and shadow. |
| `noBackground` | `boolean` | Replaces the default item background with a transparent background. |
| `customBackground` | `string` | Supplies a custom background value. It is used both in class replacement and as an inline `backgroundColor` style. |

The icon and media paths are independent. An item can have an icon without media, media without an icon, both, or neither.

### FeatureCardGridProps

`FeatureCardGridProps` controls the grid and its loading behavior.

| Property | Type | Default or behavior |
| --- | --- | --- |
| `items` | `FeatureCardItem[]` | Required list of items. |
| `columns` | `1 \| 2 \| 3 \| 4` | Defaults to `3`. It represents the number of columns at the widest configured breakpoint. |
| `className` | `string` | Additional classes on the outer `Card`. |
| `cardClassName` | `string` | Classes for the outer card. Defaults to a transparent, borderless, shadowless, unrounded surface with no padding. |
| `itemClassName` | `string` | Classes for each item. Defaults to a transparent item background with `p-10`. |
| `showBorders` | `boolean` | Defaults to `true`; controls generated hairline borders. |
| `roundedCorners` | `boolean` | Adds `rounded-lg` to every item when enabled. |
| `cardGap` | `string` | Adds a caller-provided grid gap class to each row. |
| `loading` | `boolean` | Keeps the same grid and renders title, eyebrow, and subtitle skeleton bars for supplied placeholder items. |
| `titleClassName` | `string` | Added to every title and title placeholder. |
| `subtitleClassName` | `string` | Added to every subtitle and subtitle placeholder. |
| `accentClassName` | `string` | Controls subtitle color. Defaults to `text-ods-accent`. |
| `skeleton` | `FeatureCardGridSkeletonShape` | Describes the grid shown when the loading scope is active and `items` is empty. |

### FeatureCardGridSkeletonShape

`FeatureCardGridSkeletonShape` is used for a page-level loading state where the real item list has not been read yet.

| Property | Type | Behavior |
| --- | --- | --- |
| `count` | `number` | Number of placeholder items. Defaults to `columns`, or three when neither is supplied. |
| `eyebrow` | `boolean \| 'index'` | Adds an eyebrow bar, or preserves a generated two-digit item index when set to `'index'`. |
| `subtitle` | `boolean` | Adds a subtitle placeholder. |
| `media` | `string` | Class string for a rectangular `UnifiedSkeleton` media box. |
| `contentLines` | `1 \| 2 \| 3` | Number of body-copy skeleton lines. |
| `contentType` | `'h4' \| 'h6'` | Skeleton text step for body copy. Defaults to `h4`. |

## Responsive Layout

The grid uses explicit class mappings so the utility CSS compiler can discover every responsive class:

- `columns: 1` remains one column.
- `columns: 2` is one column by default and two columns at the medium content breakpoint.
- `columns: 3` is one column by default and three columns at the medium content breakpoint.
- `columns: 4` is one column by default, two columns at the medium content breakpoint, and four columns at the large content breakpoint.

The four-column configuration is special: its border helper calculates the two-column intermediate rows and the four-column wide rows separately. This prevents an incorrect right or bottom hairline when the same items reflow between breakpoints.

```mermaid
flowchart TD
    Mobile["Small content width: one column"] --> Medium["Medium content width"]
    Medium --> Two["Two-column intermediate layout for columns 4"]
    Medium --> Three["Three-column layout for columns 3"]
    Two --> Wide["Large content width: four-column layout"]
    Three --> WideThree["Three-column layout remains"]
```

For configurations other than four columns, the renderer determines whether an item is last in its row and whether its row is the last row. It then combines mobile bottom borders with medium-breakpoint right and bottom overrides.

## Rendering and Interaction Flow

```mermaid
sequenceDiagram
    participant Page as "Feature page"
    participant Grid as "FeatureCardGrid"
    participant Scope as "Loading scope"
    participant Renderer as "Grid renderer"
    participant Surface as "Card and item surfaces"

    Page->>Grid: Provide items and presentation options
    Grid->>Scope: Read loading-scope state
    alt scope active and items empty
        Grid->>Renderer: Build placeholder items from skeleton shape
        Renderer->>Surface: Render the same responsive grid with loading bars
    else items available or scope inactive
        Grid->>Renderer: Render supplied items
        Renderer->>Surface: Apply cell layout, borders, badges, and content
    end
    Surface-->>Page: Display the feature grid
```

The explicit `loading` prop and the loading-scope fallback serve different situations:

1. **Known item count:** pass placeholder items and set `loading` to `true`. The normal view preserves the supplied item count and content shape.
2. **Unknown item list:** provide an active loading scope, an empty `items` array, and a `skeleton` shape. The public component synthesizes placeholder items and renders them through the same view.

## Item Rendering Rules

### Header Variants

The renderer chooses one of three title layouts:

1. With `media`, it creates a horizontal row. Media occupies a non-shrinking left slot; eyebrow, title, subtitle, and content occupy the flexible right slot.
2. Without `media`, but with `eyebrow` or `subtitle`, it creates a vertical title block with the optional eyebrow, title, and subtitle.
3. Without `media`, `eyebrow`, or `subtitle`, it renders only the title heading before the content.

An icon is rendered above the title block and aligned with an optional badge. When there is no icon, a badge is rendered in its own right-aligned row.

### Content and Footers

`content` is rendered after the title structure. For media items, it is rendered inside the right-hand media column; for other items, it follows the title block. This allows callers to inject paragraphs, lists, controls, links, or other React content without the grid needing to understand those structures.

When `footer` is present, the cell becomes a full-height flex column with a gap and the footer receives `mt-auto`. This pins footers to the bottom of cells in the same row even when body copy has different lengths.

### Borders and Surfaces

The outer `Card` is configured as a layout container by default, not as a visible frame. Borders are applied to individual cells so the grid can express internal hairlines and adapt them at responsive breakpoints.

The renderer also derives outer-card classes from the item collection:

- If every item has `noBackground`, `bg-ods-card` is replaced with `bg-transparent` on the outer card.
- If every item has `removeAllBorders`, the outer card is replaced with a transparent, borderless, shadowless, unrounded, zero-padding surface.
- An individual `noBackground` item replaces the default item background.
- An individual `customBackground` item replaces the background class where possible and receives an inline `backgroundColor` style.
- `removeAllBorders` on an individual item suppresses generated border classes for that cell.

## Loading Behavior

Ui Feature Card uses two skeleton primitives:

- `TextLineSkeleton` represents eyebrow, title, subtitle, and body-copy lines while preserving the intended text step.
- `UnifiedSkeleton` represents optional media boxes in the page-level skeleton.

The page-level skeleton defaults to one row. Its item count is selected in this order:

1. `skeleton.count`, when supplied.
2. `columns`, when supplied.
3. Three items, matching the default three-column layout.

Generated eyebrow indexes use two-digit strings such as `01`, `02`, and `03`. These indexes are rendered as real text only when `skeleton.eyebrow` is `'index'`; otherwise the eyebrow is represented by a short skeleton bar.

## Usage Pattern

The following example shows the normal, known-count loading pattern. The placeholder items have the same structural fields as the eventual items, allowing the grid to retain its shape while data is fetched.

```tsx
import { FeatureCardGrid } from '@flamingo-stack/openframe-frontend-core';

const items = [
  {
    eyebrow: '01',
    title: 'Device visibility',
    subtitle: 'See the state of every endpoint',
    content: <p>Monitor device health and connectivity from one view.</p>,
    footer: <a href="/devices">Open devices</a>,
  },
  {
    title: 'Automated workflows',
    content: <p>Run repeatable technician actions across managed devices.</p>,
    badge: { text: 'New', colorScheme: 'cyan' },
  },
];

export function FeatureSection() {
  return (
    <FeatureCardGrid
      items={items}
      columns={2}
      showBorders
      titleClassName="min-h-[2lh]"
      subtitleClassName="min-h-[1lh]"
    />
  );
}
```

For an unknown item list, configure the skeleton shape and render the component inside the application's loading scope.

```tsx
<FeatureCardGrid
  items={[]}
  columns={3}
  skeleton={{
    count: 3,
    eyebrow: 'index',
    subtitle: true,
    media: 'size-16 rounded-lg',
    contentLines: 2,
    contentType: 'h6',
  }}
/>
```

The loading-scope behavior is provided by the shared library context. The component does not start a request or change loading state itself.

## Integration Boundaries

Ui Feature Card belongs to the shared frontend component library rather than the application-specific feature modules. The current application consumes the library artifact at the pinned package URL recorded for OpenFrame OSS Library. Runtime responsibilities are divided as follows:

- **OpenFrame application:** obtains feature data, chooses item content, and supplies navigation or action elements.
- **Ui Feature Card:** arranges items, applies responsive layout and visual state, and selects the appropriate loading representation.
- **Shared library primitives:** provide card surfaces, status badges, loading bars, media skeletons, and loading-scope state.

The implementation source is available in [the OpenFrame frontend core feature-card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/feature-card.tsx).

## Maintenance Guidance

When changing this module:

- Keep the normal and skeleton paths structurally aligned so loading does not cause layout shift.
- Update explicit responsive class mappings when adding a column mode; dynamically assembled utility classes may not be emitted by the CSS build.
- Test four-column grids at the small, medium, and large content breakpoints because their border algorithm has separate row calculations.
- Test incomplete final rows, especially with four columns, to ensure no trailing right or bottom hairlines appear.
- Preserve the distinction between `loading` with placeholder items and an empty list inside an active loading scope.
- Verify footer alignment with items whose body content has different heights.
- Keep injected content opaque to the grid; layout changes should not require a narrower content contract.

## Summary

Ui Feature Card is a composable feature presentation layer built around `FeatureCardGrid`. Its key design choice is to reuse one grid view for both real and placeholder items. That keeps responsive columns, hairline borders, cell customization, title structure, media placement, and footer alignment consistent across loading and loaded states while leaving data retrieval and feature-specific content to the caller.

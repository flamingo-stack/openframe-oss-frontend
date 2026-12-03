# Ui No Data Styles

The Ui No Data Styles module provides shared style atoms for the NoData, or empty-state, component family. It centralizes the visual treatment of leading icons and action or information groups so that empty states can share stable sizing, responsive behavior, borders, and corner treatment without duplicating class strings in component markup.

The module is implemented in the OpenFrame Frontend Core library and is consumed by this application through the `@flamingo-stack/openframe-frontend-core` package. Its source is [no-data-styles.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/no-data/no-data-styles.ts).

## Purpose And Scope

Ui No Data Styles is a presentation-only module. It does not fetch data, determine whether a collection is empty, render an empty-state component, or define user actions. Instead, it supplies reusable class-name contracts for components that perform those responsibilities elsewhere.

The module has two style exports:

- `noDataIconClasses` defines the layout and responsive scale of a leading icon slot.
- `noDataActionsVariants` defines the surface styling for a group of empty-state information or action blocks.

It also exports the `NoDataActionsVariant` type, derived from the variant configuration of `noDataActionsVariants`.

## Architecture Overview

The module is a small leaf in the UI styling layer. A NoData component or another empty-state surface supplies its own markup and content, then applies these style atoms. The class-variance-authority dependency handles variant composition for the bordered group surface.

```mermaid
flowchart LR
    Consumer["NoData or empty-state consumer"] --> Icon["noDataIconClasses"]
    Consumer --> Actions["noDataActionsVariants"]
    Actions --> CVA["class-variance-authority"]
    Icon --> IconLayout["Responsive icon-slot layout"]
    Actions --> ActionSurface["Bordered action-group surface"]
```

### Module Boundaries

| Responsibility | Owned By Ui No Data Styles | Not Owned By Ui No Data Styles |
| --- | --- | --- |
| Icon slot dimensions | Yes | — |
| Responsive icon glyph sizing | Yes | — |
| Empty-state action-group surface classes | Yes | — |
| Variant selection for the action-group surface | Yes | — |
| Empty-state copy and content | No | Consumer component |
| Data loading and empty-result detection | No | Feature or page logic |
| Action callbacks and navigation | No | Consumer component |
| Icon loading or icon selection | No | Icon or feature component |

## Exported Components And Types

### `noDataIconClasses`

`noDataIconClasses` is a static class-name string for a leading icon slot. It establishes the slot as an inline-flex container that:

- Uses a 16-pixel slot on the default layout.
- Uses a 24-pixel slot at the `content-md` responsive breakpoint.
- Prevents the slot from shrinking.
- Centers content horizontally and vertically.
- Applies matching height and width to descendant SVG elements.
- Leaves color unspecified so the icon inherits the surrounding text color.

The slot dimensions are deliberately applied to the container as well as the SVG. This prevents adjacent text from moving when an icon is loaded asynchronously or rendered after the surrounding content.

### `noDataActionsVariants`

`noDataActionsVariants` is a class-variance-authority configuration with a base class and one configured variant:

| Part | Value | Effect |
| --- | --- | --- |
| Base classes | `overflow-hidden rounded-md` | Clips content to the outer boundary and rounds the group container corners. |
| `variant: outline` | `border border-ods-border` | Adds a border using the OpenFrame design-system border token. |
| Default variant | `outline` | Applies the outlined surface when no variant is specified. |

The `overflow-hidden` behavior is intentional. It keeps only the outside blocks rounded while allowing inner blocks to remain square within the grouped surface.

### `NoDataActionsVariant`

`NoDataActionsVariant` is a TypeScript type derived from the variant properties accepted by `noDataActionsVariants`. The current non-null variant value is `outline`. Deriving the type from the CVA configuration keeps the type contract synchronized with future variant additions.

## Style Composition

The two exports address different layers of an empty state:

```mermaid
flowchart TD
    EmptyState["Empty-state surface"] --> LeadingArea["Leading content area"]
    EmptyState --> InfoGroup["Information or action group"]
    LeadingArea --> IconSlot["noDataIconClasses"]
    IconSlot --> MobileIcon["16-pixel icon slot"]
    IconSlot --> DesktopIcon["24-pixel icon slot at content-md"]
    InfoGroup --> ActionVariants["noDataActionsVariants"]
    ActionVariants --> GroupShape["Rounded, clipped group"]
    ActionVariants --> Outline["Outlined design-system surface"]
```

This separation allows a consumer to use the icon style without the action-group surface, or to use the action-group surface without requiring a particular icon implementation.

## Usage Pattern

A consumer typically imports the style atoms from the package entry point exposed by OpenFrame Frontend Core and applies them to the relevant elements. The action surface is generated by calling the CVA function; the icon classes are applied directly.

```typescript
import {
  noDataActionsVariants,
  noDataIconClasses,
} from '@flamingo-stack/openframe-frontend-core';

const iconClassName = noDataIconClasses;
const actionGroupClassName = noDataActionsVariants({ variant: 'outline' });
```

Because `outline` is the default variant, the equivalent call without an argument is also supported:

```typescript
const actionGroupClassName = noDataActionsVariants();
```

The module supplies class names only. A consumer remains responsible for choosing the element, supplying accessible text, rendering the icon, and wiring buttons or links to application behavior.

## Rendering And Layout Flow

The following flow describes how the style contracts affect rendering. It does not imply that this module performs asynchronous loading; it documents the layout stability that the classes are designed to preserve when a consumer has asynchronously rendered content.

```mermaid
sequenceDiagram
    participant Consumer as NoData consumer
    participant Styles as Ui No Data Styles
    participant Browser as Browser layout
    Consumer->>Styles: Read noDataIconClasses
    Styles-->>Consumer: Return icon-slot class string
    Consumer->>Styles: Call noDataActionsVariants
    Styles-->>Consumer: Return composed group classes
    Consumer->>Browser: Render icon slot and action group
    Browser-->>Consumer: Preserve icon slot dimensions across icon arrival
```

## Responsive Behavior

The icon style uses the design system's `content-md` responsive utility rather than changing icon size in component logic. This keeps the responsive rule declarative and ensures the slot and its SVG glyph scale together.

| Layout context | Slot size | Descendant SVG size |
| --- | --- | --- |
| Default or narrow content | 16 by 16 pixels | 16 by 16 pixels |
| `content-md` and wider content | 24 by 24 pixels | 24 by 24 pixels |

No responsive behavior is defined for the action-group surface in this module. Its rounded border and overflow behavior remain consistent across layouts.

## Design-System Integration

The action-group outline uses `border-ods-border`, an OpenFrame design-system utility. The module does not hard-code a color value, allowing the surface to follow the active design-system theme.

The icon style intentionally omits a text or fill color. This lets the consumer determine the semantic emphasis through inherited text styling and allows the same icon slot to work in different empty-state contexts.

## Stability And Composition Considerations

### Layout Stability

The icon class applies dimensions to the slot itself, not only to the SVG. This matters when:

- An icon is loaded from a remote or deferred source.
- An agent mark or other glyph becomes available after the initial render.
- A component renders its frame before its final icon content.

The reserved slot prevents the title or label beside the icon from jumping when the glyph appears.

### Grouped Surface Geometry

The action-group style uses rounded corners on the outer container and `overflow-hidden` to clip its contents to that boundary. Consumers should apply the style to the group container, not independently to every inner block, when they want one continuous bordered surface.

### Variant Extensibility

The CVA configuration provides a controlled extension point. A future visual treatment can be added as another `variant` value while preserving the existing consumer API and keeping the markup unchanged. The derived `NoDataActionsVariant` type will then expose the additional value to TypeScript consumers.

## Dependency And Delivery Context

Ui No Data Styles is supplied by the OpenFrame Frontend Core library, which this repository consumes at the pinned package-preview reference recorded for the application. The direct runtime styling dependency in the source file is `class-variance-authority`, used for variant composition and type inference.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["openframe-frontend-core package"]
    CorePackage --> NoDataModule["Ui No Data Styles"]
    NoDataModule --> CVA["class-variance-authority"]
    NoDataModule --> Consumers["Empty-state UI consumers"]
```

The module publishes no endpoints, persistence, network messages, or configuration values. Its observable output is limited to class-name strings and the associated TypeScript variant type.

## Testing And Maintenance Guidance

When changing this module, verify the following behavior at the consumer level:

1. The icon slot remains non-shrinking and aligned when the glyph is delayed.
2. The default icon and SVG dimensions remain 16 pixels in the narrow layout.
3. The `content-md` rule changes both the slot and SVG dimensions to 24 pixels.
4. The action-group container remains rounded and clips its outer contents.
5. The default action-group invocation produces the outlined surface.
6. Explicitly passing `variant: 'outline'` produces the same surface as the default.
7. The border continues to use the `border-ods-border` design-system token.
8. The generated `NoDataActionsVariant` type stays aligned with the configured CVA variants.

Avoid moving icon color or empty-state semantics into this module. Those concerns belong to the consuming component or to the icon and design-system layers, preserving Ui No Data Styles as a focused, reusable style contract.

## Source Reference

- [Ui No Data Styles source in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/no-data/no-data-styles.ts)

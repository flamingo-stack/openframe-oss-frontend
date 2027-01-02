# No Data Styles Ui

The No Data Styles Ui module provides shared style primitives for the NoData, or empty-state, component family in the OpenFrame frontend. It centralizes the responsive leading-icon slot and the bordered action-group surface so related components can share consistent layout behavior without duplicating class strings.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its verified source is [`no-data-styles.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/no-data/no-data-styles.ts).

## Module Scope

No Data Styles Ui is a style-only module. It does not render a component, fetch data, manage state, or perform side effects. Instead, it exports two class-building primitives and one inferred variant type:

- `noDataIconClasses` — a fixed responsive class string for a leading icon slot.
- `noDataActionsVariants` — a Class Variance Authority configuration for an info-block or action-group surface.
- `NoDataActionsVariant` — the TypeScript union derived from the supported `variant` values.

```mermaid
flowchart TD
    Consumer["NoData Family Consumer"] --> Icon["noDataIconClasses"]
    Consumer --> Actions["noDataActionsVariants"]
    Actions --> Variant["NoDataActionsVariant"]
    Icon --> Markup["Consistent Empty-State Markup"]
    Actions --> Markup
```

## Architecture Overview

The module follows a small, declarative architecture:

1. A consuming NoData component imports the style primitives.
2. The component applies `noDataIconClasses` to the leading-icon slot.
3. The component calls `noDataActionsVariants` with a supported variant, or relies on its default.
4. The resulting class strings are applied to existing markup.
5. The rendered layout inherits color from its surrounding text and uses responsive sizing supplied by the class definitions.

The module depends directly on `class-variance-authority` for variant composition and on the TypeScript type exported by that package. It does not depend on application data, OpenFrame contexts, hooks, or browser APIs.

```mermaid
flowchart LR
    CVA["class-variance-authority"] --> Factory["noDataActionsVariants"]
    Factory --> Classes["Generated Surface Classes"]
    TypeAPI["VariantProps Type"] --> Type["NoDataActionsVariant"]
    IconConst["Responsive Icon Class String"] --> Classes
    Classes --> EmptyState["NoData Empty-State UI"]
    Type --> ConsumerTypes["Consumer Type Checking"]
```

## Exported API

### `noDataIconClasses`

`noDataIconClasses` is an exported string containing the shared class list for a leading icon slot.

Its behavior is:

- Uses an inline-flex box so the slot participates naturally in inline or flex-based layouts.
- Sets the slot to `size-4` on smaller viewports, corresponding to a 16-pixel box.
- Changes the slot to `size-6` at the `content-md` breakpoint, corresponding to a 24-pixel box.
- Prevents the slot from shrinking with `shrink-0`.
- Centers content horizontally and vertically with `items-center`, `justify-center`, and `content-center`.
- Applies matching dimensions to descendant SVG elements at both responsive sizes.
- Omits an explicit color so the icon inherits the current text color.

The slot is intentionally sized independently from the glyph. This preserves the title or label position when an icon is delayed, loaded asynchronously, or rendered after its surrounding content.

```typescript
import { noDataIconClasses } from '@flamingo-stack/openframe-frontend-core';

const leadingIconClassName = noDataIconClasses;
```

The module does not define the icon itself. Consumers provide the glyph or icon component inside the slot. As a result, icon loading and icon selection remain responsibilities of the consuming component or the broader icon system.

### `noDataActionsVariants`

`noDataActionsVariants` is a Class Variance Authority factory with a shared base class and a `variant` option.

The base classes are:

- `overflow-hidden` — clips child content to the outer surface.
- `rounded-md` — rounds the group container.

The supported variant is:

| Variant | Generated class | Purpose |
| --- | --- | --- |
| `outline` | `border border-ods-border` | Adds the OpenFrame design-system border around the group. |

The default variant is `outline`, so a consumer can use the factory without passing a variant when the outlined surface is desired.

```typescript
import { noDataActionsVariants } from '@flamingo-stack/openframe-frontend-core';

const className = noDataActionsVariants();
const outlinedClassName = noDataActionsVariants({ variant: 'outline' });
```

Both calls produce the same effective styling under the current configuration because `outline` is the default. Using the factory rather than copying the class string leaves room for future variants without requiring markup changes across the NoData family.

### `NoDataActionsVariant`

`NoDataActionsVariant` is inferred from the `variant` property accepted by `noDataActionsVariants`:

```typescript
type NoDataActionsVariant = 'outline';
```

The type is wrapped in `NonNullable`, ensuring that the exported type describes actual variant names rather than also including `null` or `undefined`. If additional variants are added to the factory, the type expands automatically.

## Responsive Icon Behavior

The icon primitive protects layout stability while adapting the visual scale to the viewport.

```mermaid
flowchart TD
    Slot["Leading Icon Slot"] --> Small["Small Viewport: 16px Box and 16px SVG"]
    Slot --> Medium["content-md Viewport: 24px Box and 24px SVG"]
    Small --> Stable["Fixed Slot Prevents Layout Shift"]
    Medium --> Stable
    Stable --> Inherited["Glyph Inherits Current Text Color"]
```

The outer slot and descendant SVG are sized together. This avoids a mismatch where the container grows but the glyph remains at its smaller dimensions. `shrink-0` is particularly important when the icon is placed beside text in a constrained flex row: the icon remains available while text absorbs available wrapping or truncation pressure.

The class string does not set a color. This is deliberate because the same empty-state structure may be used with different text tones or states. Consumers can control the surrounding text color without having to override a hard-coded icon color.

## Action Surface Behavior

The action-group primitive creates a single visual surface around related empty-state information or actions.

```mermaid
flowchart TD
    Group["NoData Actions Group"] --> Base["Overflow Hidden and Rounded Medium"]
    Base --> Outline["Outline Variant"]
    Outline --> Border["Design-System Border"]
    Group --> Children["Inner Blocks"]
    Children --> Square["Inner Blocks Remain Square"]
```

`overflow-hidden` clips only at the outer boundary. This means the outer group receives the rounded treatment while nested blocks do not need to be individually rounded. The design keeps the group visually cohesive and prevents child content from protruding beyond the container corners.

The only currently declared variant is `outline`. The use of a CVA factory is still valuable because it establishes a stable extension point for alternate action surfaces, such as a filled or muted treatment, without changing the consumer API shape.

## Component Interaction Model

No Data Styles Ui is consumed by presentation components rather than orchestrating them. The interaction is therefore one-way: a consumer supplies markup and selects the style primitive, and the primitive returns classes.

```mermaid
sequenceDiagram
    participant Consumer as NoData Consumer
    participant IconStyle as noDataIconClasses
    participant ActionStyle as noDataActionsVariants
    participant Browser as Rendered UI
    Consumer->>IconStyle: Read shared icon slot classes
    IconStyle-->>Consumer: Return responsive class string
    Consumer->>ActionStyle: Request default or named variant
    ActionStyle-->>Consumer: Return composed surface classes
    Consumer->>Browser: Apply classes to empty-state markup
    Browser-->>Consumer: Display stable icon slot and action surface
```

There is no runtime request, subscription, mutation, or state transition in this flow. Any loading, retry, navigation, or data-fetch behavior belongs to the component that uses these styles.

## Dependency And Packaging Context

The source file belongs to the OpenFrame OSS Library repository and is consumed through the pinned frontend-core package recorded for OpenFrame OSS Frontend. The dependency boundary is important:

- The library owns the style definitions and their public exports.
- OpenFrame OSS Frontend and other consuming applications apply those exports to their own markup.
- `class-variance-authority` supplies the factory and inferred variant-property type.
- Tailwind-style utility classes and the `ods-border` design token are interpreted by the consuming application's styling pipeline.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] --> Package["openframe-frontend-core Package"]
    Package --> Styles["No Data Styles Ui"]
    Styles --> App["OpenFrame OSS Frontend"]
    CVA["class-variance-authority"] --> Styles
    Theme["ODS Border Token and Utility CSS"] --> App
    App --> Render["Empty-State Rendering"]
```

Because the module exports classes rather than generated CSS, the consuming application must include the relevant utility-class processing and design-token definitions. The module itself does not inject stylesheets or configure the build system.

## Usage Guidance

Use `noDataIconClasses` when an empty-state layout has a leading icon whose dimensions should remain stable across loading and responsive breakpoints.

Use `noDataActionsVariants` when a group of empty-state information or actions should share one bordered, clipped, rounded surface.

Prefer the exported primitives over locally copied class strings. Centralized usage keeps responsive dimensions, border tokens, and future variant additions consistent across the NoData family.

A typical composition is:

```tsx
import { noDataActionsVariants, noDataIconClasses } from '@flamingo-stack/openframe-frontend-core';

export function EmptyStateExample() {
  return (
    <section className={noDataActionsVariants()}>
      <div className="flex items-center gap-2">
        <span className={noDataIconClasses} aria-hidden="true">
          {/* Consumer-provided icon renders here. */}
        </span>
        <p>No matching data is available.</p>
      </div>
    </section>
  );
}
```

The example demonstrates composition only. The module does not prescribe the surrounding layout, accessible naming, icon implementation, copy, actions, or empty-state semantics.

## Design Constraints And Extension Points

### Design Constraints

- The icon primitive intentionally does not set color.
- The icon slot is non-shrinking to preserve alignment.
- The responsive breakpoint is encoded in the shared class string and should not be duplicated in consumers.
- The action surface currently supports only `outline`.
- The action surface's rounded clipping applies to the outer group, not its inner blocks.
- The module contains no data or behavior logic.

### Extension Points

Future changes can add variants to `noDataActionsVariants` while preserving the existing default. When a new variant is added, `NoDataActionsVariant` will be updated through type inference. Any new icon scale or breakpoint should be changed in `noDataIconClasses` so all consumers receive the same layout behavior.

Changes should be evaluated for both mobile and `content-md` layouts, for delayed icon rendering, and for nested action blocks that meet the outer rounded boundary.

## Testing And Verification Considerations

The module is small enough that verification should focus on generated class contracts and integration behavior:

1. Confirm the icon class string contains the small and `content-md` slot dimensions.
2. Confirm descendant SVG dimensions track the slot at both breakpoints.
3. Confirm the icon slot remains non-shrinking in a constrained flex layout.
4. Confirm the default action-surface variant is `outline`.
5. Confirm the outlined surface includes the ODS border token.
6. Confirm nested content is clipped by the outer rounded container.
7. Confirm the inferred variant type rejects unsupported variant names at compile time.
8. Confirm consumers can override surrounding text color without an icon-specific color override.

## Source Reference

- [No Data Styles Ui source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/no-data/no-data-styles.ts)

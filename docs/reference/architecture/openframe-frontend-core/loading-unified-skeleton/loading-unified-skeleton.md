# Loading Unified Skeleton

The Loading Unified Skeleton module provides the shared loading-placeholder primitives used by OpenFrame frontend surfaces. It standardizes skeleton color, pulse behavior, geometry, responsive text sizing, semantic markup, and accessibility so loading states occupy the same space as their eventual content without introducing layout drift.

The module is implemented in the OpenFrame frontend core library and consumed by this application through `@flamingo-stack/openframe-frontend-core` version `0.0.977`.

## Purpose And Scope

The module is a presentation-only layer. It does not fetch data, own request state, or decide when a screen is loading. A parent feature supplies loading state and composes these primitives into a page, card, form, list, or interactive control placeholder.

Its responsibilities are to:

- Provide one base `UnifiedSkeleton` surface with consistent shape and animation behavior.
- Preserve the geometry of loaded content with text-line, breakpoint, aspect-ratio, and control-specific variants.
- Support valid phrasing-content markup through `as="span"`.
- Hide decorative bars from assistive technology by default while allowing a standalone bar to announce itself.
- Reuse existing button, input, skeleton-surface, typography, and class-merging tokens instead of duplicating visual rules.

## Module Location And Ownership

The source file is `openframe-frontend-core/src/components/loading/unified-skeleton.tsx` in the OpenFrame frontend core library. The source is available in the upstream library at [Unified Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/loading/unified-skeleton.tsx).

The module exposes the following core symbols:

| Symbol | Role |
| --- | --- |
| `UnifiedSkeleton` | Base shape and accessibility primitive. |
| `TextLineSkeletonProps` | Props contract for line-height-based text placeholders. |
| `TextLinesByBreakpoint` | Line-count model for responsive text. |
| `TextLineSkeleton` | Multi-line placeholder that reserves the loaded text's height. |
| `TextLinesByBreakpointSkeleton` | Responsive wrapper that renders one line-count variant per content breakpoint. |
| `TextSkeleton` | Fixed-height heading, subheading, body, and caption presets. |
| `InteractiveSkeleton` | Button, input, and filter-chip presets. |
| `MediaSkeleton` | Avatar, card-image, and icon presets. |

## Architecture Overview

The module has a small base primitive and specialized composition layers. The base primitive owns semantics and surface styling; higher-level presets only add geometry sourced from the corresponding design tokens.

```mermaid
flowchart TD
    Consumer["Feature loading state"] --> Presets["Text, interactive, or media presets"]
    Consumer --> Base["UnifiedSkeleton"]
    Presets --> Base
    Base --> Surface["One ODS skeleton surface and pulse"]
    Base --> Semantics["ARIA and reduced-motion behavior"]
    Base --> Geometry["Variant, width, height, and display geometry"]
    Geometry --> Loaded["Loaded-content space reservation"]
```

## Dependency Structure

The implementation imports four categories of shared infrastructure:

- `TEXT_LINES_HEIGHT` supplies static height classes for common line counts.
- `cn` merges conditional and caller-provided classes.
- `BUTTON_SIZE_CLASS` and `ButtonSizeKey` keep button placeholders aligned with real button sizes.
- `INPUT_HEIGHT_CLASS` and `INPUT_RADIUS_CLASS` align input placeholders with real inputs.
- `SKELETON_SURFACE_CLASS` supplies the canonical ODS skeleton token and pulse.

```mermaid
flowchart LR
    Skeleton["Loading Unified Skeleton"] --> Sizes["Component size tokens"]
    Skeleton --> Classes["Class merge utility"]
    Skeleton --> Controls["Button and input tokens"]
    Skeleton --> Surface["Skeleton surface token"]
    Sizes --> Text["Text line geometry"]
    Controls --> Interactive["Control geometry"]
    Surface --> Visual["Shared loading appearance"]
```

These dependencies are visual and structural rather than behavioral. No network client, store, router, or data model is required by the module.

## Base Unified Skeleton

`UnifiedSkeleton` accepts normal `HTMLDivElement` attributes except `children`. It deliberately rejects children because a skeleton is a shape, not a container for another loading tree.

### Props

| Prop | Values | Behavior |
| --- | --- | --- |
| `variant` | `default`, `text`, `circular`, `rectangular` | Selects corner geometry. The default is `default`. |
| `width` | String or number | Applies an inline width after caller style is copied. |
| `height` | String or number | Applies an inline height after caller style is copied. |
| `animate` | Boolean | Uses the canonical animated surface when true and a static ODS skeleton background when false. Defaults to true. |
| `aria-label` | String | Makes the individual bar a named `status`. |
| `as` | `div` or `span` | Chooses the rendered element. Defaults to `div`. |
| `className` | String | Adds or overrides geometry and display classes. |

The implementation preserves `props.style`, then applies `width` and `height` when supplied. This allows callers to retain styles such as an image aspect ratio while still giving explicit dimensions precedence.

### Variant Geometry

| Variant | Corner treatment | Default height | Default width |
| --- | --- | --- | --- |
| `default` | Medium rounded corners | `h-4` | Full width |
| `text` | Small rounded corners | `h-4` | Full width |
| `circular` | Fully rounded | `h-12 w-12` | Supplied by the circular default |
| `rectangular` | Square corners | `h-4` | Full width |

A class containing an `aspect-*` utility suppresses the default height. This prevents a default `h-4` class from overriding an aspect-ratio box, which is important for `MediaSkeleton.CardImage`.

For an unstyled `span`, the component adds `inline-block`, `max-w-full`, and `align-middle`. If the caller already supplies an unprefixed display class, the component leaves display ownership to the caller. Responsive-only display classes do not count as a base display, avoiding zero-size bars below the responsive breakpoint.

## Accessibility And Motion

Skeleton bars are decorative by default. Without `aria-label`, `UnifiedSkeleton` applies `aria-hidden="true"`. This lets an enclosing loading region announce the loading state once rather than causing every bar to be read independently.

When `aria-label` is provided, the bar receives `role="status"` and the supplied label. This is intended for a standalone loading bar whose meaning is not already announced by a parent loading region.

Animation is controlled through `animate`. Animated placeholders use `SKELETON_SURFACE_CLASS`; static placeholders use the ODS skeleton background token. Callers can disable animation for reduced-motion experiences or for contexts where a static placeholder is preferable. The component does not itself inspect a media query; motion policy is expressed by the caller or shared surface styling.

```mermaid
sequenceDiagram
    participant Parent as Loading container
    participant Bar as Unified Skeleton
    participant Assistive as Assistive technology
    Parent->>Bar: Render decorative placeholder
    Bar-->>Assistive: aria-hidden true
    Parent-->>Assistive: Announce loading once
    Parent->>Bar: Render standalone named placeholder
    Bar-->>Assistive: role status and aria-label
```

## Text Placeholder System

### TextLineSkeleton

`TextLineSkeleton` is the preferred primitive for text whose loaded height must remain stable. It models the text's own typography step and reserves exactly `lines` line heights rather than approximating the result with a fixed pixel height.

The `type` prop maps to static ODS typography classes: `h1`, `h2`, `h3`, `h4`, `h5`, `h6`, `code`, or `inherit`. The `inherit` option leaves the type class empty so the surrounding element controls line height.

Each line is rendered as a row with `h-[1lh]`, and the visible bar is `h-[0.7lh]` centered within that row. For multi-line text, the final bar is shortened to `w-3/5` to resemble a paragraph's shorter final line. For line counts covered by `TEXT_LINES_HEIGHT`, the module uses a static height class. For larger or otherwise unmapped counts, it falls back to an inline `${lines}lh` height.

The `as` prop applies to both the outer run and its line rows. Use `as="span"` when the placeholder appears inside a paragraph, heading, label, or other phrasing-content context. This avoids invalid markup and the layout changes that browsers can introduce when they repair invalid nesting.

### TextLinesByBreakpointSkeleton

`TextLinesByBreakpointSkeleton` handles text that wraps differently as the content area grows. Its `lines` object requires `phone`, `md`, and `lg` counts, with an optional `xl` count. It renders one `TextLineSkeleton` for each content-width range and uses responsive visibility classes so exactly one version is visible.

| Field | Meaning |
| --- | --- |
| `phone` | Lines below the medium content breakpoint. |
| `md` | Lines from the medium through the large content breakpoint. |
| `lg` | Lines from the large breakpoint, or through extra-large when `xl` is supplied. |
| `xl` | Optional lines from the extra-large content breakpoint onward. |

This approach reserves the correct amount of space at each breakpoint and prevents a heading or paragraph from shifting the surrounding layout when real content replaces the skeleton.

```mermaid
flowchart TD
    Width["Current content width"] --> Phone{{"Below content-md?"}}
    Phone -->|"yes"| PhoneLines["Use phone line count"]
    Phone -->|"no"| Medium{{"Below content-lg?"}}
    Medium -->|"yes"| MediumLines["Use md line count"]
    Medium -->|"no"| Large{{"xl count supplied?"}}
    Large -->|"no"| LargeLines["Use lg line count"]
    Large -->|"yes"| Extra{{"Below content-xl?"}}
    Extra -->|"yes"| LargeLines
    Extra -->|"no"| ExtraLines["Use xl line count"]
```

### TextSkeleton Presets

`TextSkeleton` provides fixed-height placeholders when exact text wrapping is not required:

- `TextSkeleton.Heading`: large heading height, scaling from `h-8` to `h-12`.
- `TextSkeleton.Subheading`: medium heading height, scaling from `h-6` to `h-8`.
- `TextSkeleton.Body`: body text height, scaling from `h-4` to `h-5`.
- `TextSkeleton.Caption`: small metadata height, scaling from `h-3` to `h-4`.

These presets are convenience wrappers around `UnifiedSkeleton` with `variant="text"`. They accept the base skeleton props except `variant`, which is fixed by the preset.

## Interactive Skeletons

`InteractiveSkeleton` aligns loading controls with the controls they replace.

### Button

`InteractiveSkeleton.Button` uses `BUTTON_SIZE_CLASS[size]`, so height and responsive padding follow the same size map used by the real button. It defaults to the `default` button size. Non-icon buttons receive `w-24` to represent a short label; icon button sizes do not receive that label width because their icon size already determines their box. A caller's `className` is applied last, allowing a longer label width or custom geometry.

### Input

`InteractiveSkeleton.Input` combines full width with `INPUT_HEIGHT_CLASS` and `INPUT_RADIUS_CLASS`. The placeholder therefore follows the real input control's height and radius rather than relying on a generic skeleton height.

### Chip

`InteractiveSkeleton.Chip` represents a filter chip with `h-8 w-20 rounded-full`. It uses the base default surface and permits caller overrides.

## Media Skeletons

`MediaSkeleton` supplies placeholders for common visual assets:

- `MediaSkeleton.Avatar` uses a circular variant with `sm`, `md`, and `lg` sizes of `8`, `12`, and `16` units respectively.
- `MediaSkeleton.CardImage` uses `aspect-[1200/630] w-full`, matching the default entity-card image ratio. The aspect-ratio detection in `UnifiedSkeleton` prevents a fixed default height from collapsing the image placeholder.
- `MediaSkeleton.Icon` uses square `sm`, `md`, and `lg` sizes of `4`, `6`, and `8` units respectively.

## Loading Flow

The module is normally used after a feature has determined that data is pending. The feature selects a shape that mirrors the loaded component, renders it without children, and replaces it with the loaded content when data becomes available. The skeleton does not participate in the data transition beyond preserving geometry.

```mermaid
flowchart LR
    Request["Feature request pending"] --> Loading["Feature chooses loading composition"]
    Loading --> Primitive["Render skeleton primitive"]
    Primitive --> Stable["Reserve loaded geometry"]
    Request --> Result{{"Data available?"}}
    Result -->|"no"| Loading
    Result -->|"yes"| Content["Render loaded content"]
    Stable --> Content
```

## Composition Guidelines

1. Use `TextLineSkeleton` when the loaded text's line height and occupied space matter. Prefer `TextLinesByBreakpointSkeleton` when wrapping changes by content width.
2. Use `TextSkeleton` for simple fixed-height labels, headings, body text, or metadata.
3. Use `InteractiveSkeleton` for controls rather than manually rebuilding button or input dimensions.
4. Use `MediaSkeleton.CardImage` for 1200 by 630 card media so the loading and loaded states share an aspect ratio.
5. Use `as="span"` inside phrasing content and set a base display class when the caller needs a specific inline layout.
6. Do not nest skeletons. The base prop contract intentionally disallows children.
7. Do not create a second loading color, pulse, or animation. Reuse the canonical skeleton surface.
8. Let a parent loading region announce a composite loading state; add `aria-label` only when one bar is intentionally standalone.
9. Pass explicit `width` or `height` only when the loaded geometry cannot be expressed by the existing static classes. Caller styles remain available for cases such as held media aspect ratios.
10. Use caller class names to override preset widths and shapes when the expected loaded content is longer or otherwise specialized.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Correction |
| --- | --- | --- |
| An image placeholder is only a thin bar | A default height is overriding the aspect ratio | Include an `aspect-*` class, preferably `MediaSkeleton.CardImage`. |
| A span placeholder has no visible size | It has no base display class | Use the component's default span behavior or supply an unprefixed display class. |
| Screen readers announce every loading bar | Bars are individually named | Remove `aria-label` from decorative bars and let the parent loading region announce once. |
| A text replacement shifts the page | A fixed-height preset was used for wrapping text | Use `TextLineSkeleton` or `TextLinesByBreakpointSkeleton`. |
| A button placeholder does not match its loaded button | Generic dimensions were used | Use `InteractiveSkeleton.Button` with the same button size. |
| The placeholder does not match an input radius or height | Input geometry was manually approximated | Use `InteractiveSkeleton.Input`. |
| A static loading state still pulses | The caller left `animate` enabled | Pass `animate={false}` for that skeleton. |

## Testing Considerations

Tests and visual reviews should verify the following contracts:

- Each variant has the expected corner treatment and default geometry.
- Explicit `width`, `height`, and `style` values are retained with the documented precedence.
- Aspect-ratio classes suppress the default height.
- Span output remains usable in phrasing-content contexts.
- Decorative bars are hidden from assistive technology, while named bars expose a status role.
- Text line counts reserve the expected number of line-height rows, including the shortened final row.
- Breakpoint wrappers expose only the intended line-count variant at each content width.
- Button, input, chip, avatar, card-image, and icon presets track their source design tokens.
- Animation can be disabled without changing placeholder geometry.

## Summary

Loading Unified Skeleton is the shared geometry and semantics layer for loading UI in OpenFrame frontend core. Its central design rule is that a skeleton represents the shape of one eventual element, not a container for another skeleton. The base primitive provides consistent surface and accessibility behavior, while text, breakpoint, interactive, and media compositions preserve the dimensions of the loaded interface across content widths and loading transitions.

# Styles Component Sizes

The Styles Component Sizes module is the centralized size vocabulary for the OpenFrame frontend component library. It defines static Tailwind CSS class strings and a small pixel scale for recurring visual primitives such as avatars, icons, status dots, tiles, text blocks, media frames, and form controls.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by the frontend application. Its source is [component-sizes.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/styles/component-sizes.ts).

## Purpose

The module has three design goals:

- **Single source of truth:** A component and its loading skeleton can use the same entry instead of maintaining separate dimensions.
- **Responsive correctness:** Text heights follow the consuming element's computed line height, and responsive classes remain explicit.
- **Tailwind discoverability:** Every class is a complete static string, allowing Tailwind's source scanner to discover it during the build.

The module deliberately contains sizes only. Component-specific layout concerns such as borders, gaps, frames, and radii remain beside the component that owns them.

## Role in the Frontend Architecture

The frontend application receives the size vocabulary through the shared frontend-core library. Consumers use the exported maps while rendering production components and their loading states. Because the module has no imports, it can also be read by server-side modules or configuration code without introducing a runtime dependency chain.

```mermaid
flowchart LR
    App["Frontend Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Sizes["Styles Component Sizes"]
    Sizes --> Components["UI Components"]
    Sizes --> Skeletons["Loading Skeletons"]
    Sizes --> Config["Server Or Configuration Code"]
```

The module is a leaf-like style definition: it does not fetch data, manage state, access the browser, or coordinate rendering. Its output is a set of immutable objects and one type alias.

## Size Vocabulary

### Text Line Dimensions

`TEXT_LINES_MIN` defines minimum heights for content boxes that must reserve space for one, two, or three lines of their own text style. The corresponding class uses the CSS `lh` unit, so the minimum tracks the line height computed by the same element.

`TEXT_LINES_HEIGHT` defines exact heights for text skeletons from one through six lines. These values are intended for placeholder content where the skeleton should occupy the same vertical space as a known number of text rows.

| Export | Keys | Output pattern | Primary use |
| --- | --- | --- | --- |
| `TEXT_LINES_MIN` | `1`, `2`, `3` | `min-h-[Nlh]` | Reserve a minimum number of text lines |
| `TEXT_LINES_HEIGHT` | `1` through `6` | `h-[Nlh]` | Size text skeleton rows exactly |

A text class such as `text-h3` or `text-h6` must be placed on the same element that receives the line-height-based size. This keeps the reserved height coupled to the element's actual typography rather than to a manually calculated pixel value.

### Media Shapes

`MEDIA_ASPECT` standardizes the aspect ratio of cover and media boxes.

| Key | Class | Meaning |
| --- | --- | --- |
| `og` | `aspect-[1200/630]` | Open Graph link-preview shape |
| `video` | `aspect-video` | Standard video ratio |
| `square` | `aspect-square` | Square media |
| `photo` | `aspect-[3/2]` | General photo ratio |

The `og` entry represents the 1200 by 630 shape used by link-preview cards and content covers.

### Avatar Dimensions

`AVATAR_SIZE` supplies the Tailwind box classes for person photos and organization logos. It includes both general scale steps and named presentation contexts.

| Key | Class | Nominal size |
| --- | --- | --- |
| `xs` | `h-6 w-6` | 24 pixels |
| `sm` | `h-8 w-8` | 32 pixels |
| `md` | `h-10 w-10` | 40 pixels |
| `lg` | `h-12 w-12` | 48 pixels |
| `byline` | `h-14 w-14` | 56 pixels |
| `xl` | `h-16 w-16` | 64 pixels |
| `profile` | `h-24 w-24` | 96 pixels |

`AVATAR_SIZE_PX` mirrors the same keys with numeric values for intrinsic image `width` and `height` attributes. The layout itself still comes from the Tailwind class. The `satisfies Record<keyof typeof AVATAR_SIZE, number>` constraint ensures that the pixel scale cannot silently lose or add a size key compared with the class scale.

`AvatarSize` is the type union of the avatar keys. It allows APIs that accept an avatar scale to remain aligned with the source map.

### Icon Dimensions

`ICON_SIZE` sizes glyphs drawn inside text, buttons, and other controls.

| Key | Class | Notes |
| --- | --- | --- |
| `xs` | `size-3` | Small inline glyph |
| `sm` | `size-4` | Small control glyph |
| `md` | `size-5` | Default glyph |
| `lg` | `size-6` | Large glyph |
| `step` | `size-5 md:size-6` | Responsive step up at the medium breakpoint |

### Status Dots

`DOT_SIZE` defines the small circular visual indicators used for status lights and live indicators.

| Key | Class |
| --- | --- |
| `sm` | `size-2` |
| `md` | `size-3` |

### Tiles

`TILE_SIZE` defines square containers for icons, logos, QR codes, thumbnails, and touch targets.

| Key | Class | Intended context |
| --- | --- | --- |
| `sm` | `size-8` | Small tile |
| `md` | `size-9` | Medium tile |
| `lg` | `size-10` | Large tile |
| `xl` | `size-12` | Extra-large tile |
| `thumb` | `size-14` | Thumbnail |
| `feature` | `size-16` | Feature or promotional tile |
| `entity` | `size-[52px] content-md:size-[60px]` | Entity logo beside a name |
| `touch` | `size-11 md:size-12` | Touch target, 44 pixels on phones and 48 pixels from the medium breakpoint |
| `qr` | `size-36` | Scannable QR code |

The `entity` and `touch` entries are responsive. Their breakpoint behavior is encoded in the complete class string rather than assembled dynamically.

### Form Controls

`CONTROL_SIZE` describes the box dimensions of common form controls.

| Key | Class | Intended context |
| --- | --- | --- |
| `checkbox` | `size-4` | Checkbox control |
| `selection` | `size-6` | Selection control |
| `textarea` | `min-h-[96px]` | Textarea with space for four `text-h4` rows |

The textarea value is a minimum height rather than a fixed height, allowing content to grow while preserving the baseline space for four rows.

## Architecture and Data Relationships

The exports are independent maps, but they serve related presentation layers. Avatar classes and pixel metadata form a paired representation. Text minimum heights and exact text heights form a complementary pair for loaded content and placeholders. The remaining maps provide reusable primitives for media, icons, dots, tiles, and controls.

```mermaid
flowchart TD
    Module["Styles Component Sizes"] --> Text["Text Line Maps"]
    Module --> Media["Media Aspect Map"]
    Module --> Avatar["Avatar Class Map"]
    Module --> AvatarPx["Avatar Pixel Map"]
    Module --> Icon["Icon Size Map"]
    Module --> Dot["Dot Size Map"]
    Module --> Tile["Tile Size Map"]
    Module --> Control["Control Size Map"]
    Avatar --> AvatarPx
    Text --> Loaded["Loaded Text"]
    Text --> Skeleton["Text Skeleton"]
    Avatar --> AvatarConsumers["Avatar Components"]
    AvatarPx --> ImageAttrs["Image Intrinsic Attributes"]
```

The arrow between the avatar maps represents a key-level contract, not a runtime call. `AVATAR_SIZE_PX` is checked against the keys of `AVATAR_SIZE` by TypeScript.

## Rendering and Loading-State Flow

A typical consumer selects a semantic key, applies the complete class string to the rendered element, and optionally uses the paired metadata for image attributes. The same selection can be passed to a skeleton so loading and loaded states occupy the same footprint.

```mermaid
sequenceDiagram
    participant Consumer as UI Consumer
    participant Scale as Size Map
    participant View as Rendered Component
    participant Placeholder as Loading Skeleton
    Consumer->>Scale: Select semantic size key
    Scale-->>Consumer: Return complete static class
    Consumer->>View: Apply class to component
    Consumer->>Placeholder: Apply matching class during loading
    View-->>Consumer: Preserve layout after content loads
```

For text, the important relationship is between typography and the `lh` unit. A component should place its text class and its line-based height class on the same element so both values respond to the same computed line height.

```mermaid
flowchart LR
    TextClass["Text Class"] --> LineHeight["Computed Line Height"]
    LineHeight --> MinHeight["Minimum Or Exact Height"]
    MinHeight --> TextSurface["Loaded Text Or Skeleton"]
```

## Static Class Strategy

Every value is a complete Tailwind class string. This is intentional:

1. Tailwind can discover each class by scanning source files.
2. Consumers do not need to construct class names from fragments.
3. Responsive behavior is visible at the definition site.
4. The same value can be used by application code, a server module, or configuration code.

A consumer should select from an exported map rather than recreate a class locally. For example, the implementation pattern is a semantic lookup followed by class application:

```typescript
const avatarClass = AVATAR_SIZE[avatarScale]
const avatarWidth = AVATAR_SIZE_PX[avatarScale]
```

The example illustrates the relationship between the two avatar maps. The actual imports depend on the consuming package entry point.

## Component Interaction Boundaries

The module supports, but does not own, the following component responsibilities:

- **Avatar components and avatar skeletons:** Read `AVATAR_SIZE`; image elements may also read `AVATAR_SIZE_PX`.
- **Text content and text skeletons:** Read `TEXT_LINES_MIN` or `TEXT_LINES_HEIGHT` while owning the text class.
- **Media and cover components:** Read `MEDIA_ASPECT` while owning the frame, border, and crop behavior.
- **Icon and status components:** Read `ICON_SIZE` or `DOT_SIZE` while owning color, alignment, and accessibility semantics.
- **Tile and QR components:** Read `TILE_SIZE` while owning internal alignment and content rendering.
- **Form controls:** Read `CONTROL_SIZE` while owning labels, validation, focus state, and interaction behavior.

This boundary prevents the size module from becoming a general layout system. It standardizes dimensions without dictating how a component arranges or decorates its contents.

## Responsive Behavior

Most entries are fixed at their selected scale. A small number encode responsive changes directly:

- `ICON_SIZE.step` changes from `size-5` to `size-6` at the medium breakpoint.
- `TILE_SIZE.entity` changes from 52 pixels to 60 pixels at the `content-md` breakpoint.
- `TILE_SIZE.touch` changes from 44 pixels to 48 pixels at the medium breakpoint.

The responsive class is stored as one static string. Consumers should not split it into a base class and a breakpoint-specific fragment because doing so would undermine Tailwind scanning and make the size contract harder to audit.

## Type Safety and Immutability

The maps use `as const`, which preserves literal keys and literal values. This provides:

- Narrow key unions for semantic size selectors.
- Read-only-like literal inference for the exported definitions.
- Better autocomplete and compile-time checking for consumers.
- Stable relationships between maps, especially the avatar class and pixel scales.

The explicit `AvatarSize` alias is the public type for avatar scale selection. Other map key types can be derived from the corresponding map when a consumer needs a similarly constrained API.

## Maintenance Workflow

When adding or changing a size:

1. Decide whether the value is a reusable component size or a component-owned layout concern.
2. Add a complete static class string to the appropriate map.
3. If the value has intrinsic image metadata, update the paired pixel map as well.
4. Preserve semantic keys instead of encoding a page or component name into a general scale.
5. Check both loaded and skeleton states that use the entry.
6. Verify that responsive classes are present as complete strings and remain discoverable by Tailwind.

When changing text dimensions, test the text class and line-based height class together. Do not replace `lh`-based values with a pixel height derived from a current font size, because typography can change across breakpoints.

## Non-Responsibilities

Styles Component Sizes does not provide:

- Color tokens or theme selection.
- Spacing, gap, border, or radius definitions.
- Component markup or React rendering logic.
- Image loading, cropping, or optimization.
- Accessibility labels or interaction behavior.
- Runtime configuration or network access.

Those concerns remain with the consuming component or with the relevant shared style and utility modules.

## Summary

Styles Component Sizes is a small but foundational contract in the shared frontend-core library. Its maps make recurring dimensions explicit, keep loaded and loading states aligned, preserve responsive behavior in static Tailwind classes, and provide a typed bridge between CSS sizing and image metadata. Consumers should reuse these semantic entries rather than introducing per-file copies or hand-calculated dimensions.

# Image Sizes

The Image Sizes module is the canonical image-sizing policy for OpenFrame frontend applications. It centralizes responsive width ladders, fixed-size image boxes, server-rendered image frames, responsive `sizes` values, and the lookup logic that maps a rendered width to a shared image variant.

The module is supplied by the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications built from this frontend. Its source is available in [`image-sizes.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/image-sizes.ts).

## Purpose

Image Sizes prevents each component and image-producing service from inventing its own dimensions, quality values, and responsive breakpoints. A resized image is cached by its exact URL, so every additional width, quality, or ad hoc pixel value creates another cache entry and can cause an image host to generate a fresh variant.

The module therefore provides one shared policy for:

- Responsive `srcset` widths.
- Fixed-size avatars, logos, thumbnails, tiles, and covers.
- A single encoded image quality.
- Maximum upload and fetch width.
- Semantic responsive slots such as hero, card, panel, and inline.
- Fixed-box `sizes` values for fill-style images.
- Server-generated social, email, and video-poster frames.
- Mapping a measured display width to the nearest supported responsive width.

## Design Goals

### Keep Image Variants Reusable

Responsive images use a short width ladder rather than component-specific pixel values. This reduces the number of generated and cached copies while still covering common phone, desktop-column, and retina-desktop requirements.

### Express Layout Intent

Components choose a semantic slot, such as `IMAGE_SLOT.card`, instead of selecting a raw width or quality. The browser uses the slot's `sizes` expression together with the responsive width ladder to select the most appropriate resource.

### Keep Fixed Images Predictable

Fixed-size images declare their CSS pixel box through `IMAGE_FIXED_PX`. The `fixedImageSlot` helper turns that box into the exact `sizes` value needed by a fill-style image.

### Share Server and Client Dimensions

`IMAGE_FRAME` describes one canonical output size for server-created images such as social cards, email imagery, and video posters. The same policy can consequently be used by browser components and server-side image producers.

## Architecture Overview

```mermaid
flowchart TD
    ImageSizes["Image Sizes policy"] --> ResponsiveWidths["Responsive width ladder"]
    ImageSizes --> FixedWidths["Fixed image width ladder"]
    ImageSizes --> Slots["Responsive slot sizes"]
    ImageSizes --> FixedBoxes["Fixed pixel boxes"]
    ImageSizes --> Frames["Server image frames"]
    ImageSizes --> Helpers["Width and slot helpers"]
    ResponsiveWidths --> Browser["Browser srcset selection"]
    Slots --> Browser
    FixedWidths --> FixedImages["Avatar, logo, thumbnail, and tile variants"]
    FixedBoxes --> FixedImages
    Frames --> ServerImages["Social, email, and poster generation"]
    Helpers --> MeasuredImages["Measured or programmatic image requests"]
```

The module is intentionally data-oriented. Most exports are immutable constant tables, while the two functions provide small translations over those tables:

- `fixedImageSlot` converts a fixed-size name into a pixel `sizes` string.
- `imageWidthFor` converts a density-adjusted drawn width into the smallest supported responsive width that covers it.

## Responsive Image Policy

### `IMAGE_WIDTHS`

`IMAGE_WIDTHS` is the responsive `srcset` ladder:

```typescript
export const IMAGE_WIDTHS = [640, 828, 1200, 1920] as const;
```

The values are in CSS pixels and are shared by responsive images of every kind. They cover the principal layout cases described by the source module:

| Width | Typical coverage |
| ---: | --- |
| `640` | Small desktop columns and larger phone layouts |
| `828` | Phone layouts, including high-density phone use cases |
| `1200` | Larger phone density targets and social-scale responsive content |
| `1920` | Wide desktop and retina desktop layouts |

The ladder is also the source of `IMAGE_MAX_WIDTH`, so the maximum is derived rather than duplicated.

### `IMAGE_QUALITY`

`IMAGE_QUALITY` is the single encoded quality for resized images:

```typescript
export const IMAGE_QUALITY = 75;
```

Using one value avoids generating a separate cache copy for every quality choice. Components should use the shared value through the host image configuration rather than introducing a local quality.

### `IMAGE_MAX_WIDTH`

`IMAGE_MAX_WIDTH` is computed as the final entry of `IMAGE_WIDTHS`:

```typescript
export const IMAGE_MAX_WIDTH = IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1];
```

Its current value is `1920`. It represents the widest image that should be stored or fetched under this policy and is also the fallback returned by `imageWidthFor` when a requested width exceeds the ladder.

## Responsive Slots

`IMAGE_SLOT` contains semantic `sizes` expressions. These expressions describe how wide an image is expected to render at different viewport widths. They do not directly select a file; the browser combines them with the `srcset` generated from `IMAGE_WIDTHS`.

| Slot | `sizes` expression | Intended use |
| --- | --- | --- |
| `full` | `100vw` | Full-window backgrounds and lightboxes |
| `hero` | `(max-width: 1440px) 100vw, 1440px` | Main article or page imagery capped at a 1440 px column |
| `half` | `(min-width: 1024px) 50vw, 100vw` | Split heroes and program covers |
| `card` | `(max-width: 768px) 100vw, (max-width: 1519px) 50vw, 33vw` | Two- or three-column card grids |
| `cardSmall` | `(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw` | Three- or four-column card grids |
| `wall` | `(min-width: 1024px) 25vw, 50vw` | Photo-wall columns |
| `panel` | `(max-width: 768px) 100vw, 400px` | Side panels and previews |
| `inline` | `(max-width: 400px) 100vw, 400px` | Running-text and markdown images |
| `aside` | `(max-width: 768px) 100vw, 256px` | Covers displayed beside text |
| `column` | `(max-width: 768px) 100vw, 768px` | Modal media and reading columns |

The `ImageSlot` type is derived from the object keys, so adding or removing a slot changes the type and the runtime table together:

```typescript
export type ImageSlot = keyof typeof IMAGE_SLOT;
```

### Responsive Selection Flow

```mermaid
sequenceDiagram
    participant Component
    participant Browser
    participant ImageHost
    Component->>Browser: Provide slot sizes and responsive sources
    Browser->>Browser: Estimate rendered width from viewport and density
    Browser->>Browser: Choose the smallest covering IMAGE_WIDTHS value
    Browser->>ImageHost: Request the selected cached variant
    ImageHost-->>Browser: Return the resized image
    Browser-->>Component: Render the selected image
```

A component should describe the slot it occupies, not reproduce the breakpoint expression locally. This keeps responsive behavior consistent across components.

## Fixed-Size Image Policy

### `IMAGE_FIXED_WIDTHS`

`IMAGE_FIXED_WIDTHS` is the fixed-image variant ladder:

```typescript
export const IMAGE_FIXED_WIDTHS = [32, 64, 128, 256, 384] as const;
```

It is intended for images whose display box is known: avatars, logos, thumbnails, and other small visual assets. The ladder supplies one- and two-density variants rounded up to a shared set of files.

### `IMAGE_FIXED_PX`

`IMAGE_FIXED_PX` defines the CSS pixel boxes used by fixed-size images:

| Name | Pixels | Typical use |
| --- | ---: | --- |
| `icon` | `16` | Small icons |
| `glyph` | `20` | Glyph-sized imagery |
| `logo` | `32` | Standard logos |
| `logoLg` | `40` | Larger logos |
| `tile` | `56` | Compact tiles |
| `thumb` | `64` | Thumbnails |
| `mark` | `96` | Marks and identity images |
| `feature` | `128` | Feature-sized fixed images |
| `preview` | `192` | Preview boxes |
| `cover` | `240` | Fixed covers |

The `ImageFixedSize` type is derived from this table:

```typescript
export type ImageFixedSize = keyof typeof IMAGE_FIXED_PX;
```

Avatar sizing is coordinated with the avatar scale elsewhere in the design system. Other fixed images use one of the names in `IMAGE_FIXED_PX`.

## Helper Functions

### `fixedImageSlot`

Signature:

```typescript
export function fixedImageSlot(size: ImageFixedSize): `${number}px`
```

`fixedImageSlot` converts a fixed-size key into a pixel `sizes` string. For example:

```typescript
const sizes = fixedImageSlot('thumb');
// "64px"
```

This is useful for a fill-style image whose containing box is fixed. The helper ensures that the `sizes` declaration remains synchronized with `IMAGE_FIXED_PX` instead of duplicating a literal in a component.

### `imageWidthFor`

Signature:

```typescript
export function imageWidthFor(drawnPx: number): number
```

The function scans `IMAGE_WIDTHS` from smallest to largest and returns the first width greater than or equal to `drawnPx`. If the requested width is larger than every ladder entry, it returns `IMAGE_MAX_WIDTH`.

| Input | Result | Reason |
| ---: | ---: | --- |
| `500` | `640` | First ladder width that covers the request |
| `828` | `828` | Exact ladder match |
| `1000` | `1200` | Next covering ladder width |
| `2500` | `1920` | Maximum width caps the request |

The caller is responsible for passing a density-adjusted width when it is measuring a display slot for a single URL. This allows measured images, such as a photo-wall column, to land on the same variants used by responsive `srcset` images.

## Server-Generated Image Frames

`IMAGE_FRAME` defines the canonical dimensions for images generated as standalone files rather than selected from a browser `srcset`:

| Frame | Width | Height | Intended use |
| --- | ---: | ---: | --- |
| `social` | `1200` | `630` | Open Graph, X, Slack, and LinkedIn link previews |
| `emailHero` | `1120` | `630` | Email lead imagery at 2x a 560 px column |
| `emailCard` | `240` | `160` | Email card imagery at 2x a 120 px box |
| `poster` | `560` | `315` | Video posters when the caller supplies no size |

The `ImageFrame` type is derived from the frame keys:

```typescript
export type ImageFrame = keyof typeof IMAGE_FRAME;
```

These dimensions are intentionally separate from `IMAGE_WIDTHS`: a server-generated frame is a concrete output file with a defined aspect ratio, while a responsive image is selected from a width ladder at display time.

## End-to-End Data Flow

```mermaid
flowchart LR
    Layout["Component layout"] --> Slot["Select semantic IMAGE_SLOT or fixed box"]
    Slot --> Sizes["Produce sizes expression"]
    Widths["IMAGE_WIDTHS"] --> Sources["Build responsive source set"]
    Sizes --> Browser["Browser estimates display width"]
    Sources --> Browser
    Browser --> Variant["Select shared width variant"]
    Variant --> Cache["Image host cache"]
    Fixed["Measured fixed image"] --> Resolver["imageWidthFor"]
    Resolver --> Cache
    Frame["Server image request"] --> Frames["IMAGE_FRAME"]
    Frames --> Generated["Generate one canonical file"]
```

## Component Interaction Guidance

### Responsive Components

1. Identify the layout role of the image.
2. Select the closest semantic member of `IMAGE_SLOT`.
3. Pass the slot expression as the image `sizes` value.
4. Generate responsive sources from `IMAGE_WIDTHS`.
5. Let the browser choose the width based on viewport and pixel density.

### Fixed-Box Components

1. Select a member of `IMAGE_FIXED_PX` that matches the visual box.
2. Use `fixedImageSlot` for the `sizes` value when the image uses a fill layout.
3. Select the corresponding fixed-image variant from `IMAGE_FIXED_WIDTHS` through the host image integration.
4. Avoid creating component-local pixel sizes unless the design system adds a new named fixed box.

### Server Image Producers

1. Identify whether the output is a social preview, email image, or video poster.
2. Select the appropriate `IMAGE_FRAME` entry.
3. Generate the image at that exact width and height.
4. Do not create another near-duplicate frame for a caller-specific variant without extending the shared policy.

## Invariants and Maintenance Rules

- `IMAGE_WIDTHS` is the source of truth for responsive widths.
- `IMAGE_MAX_WIDTH` must remain derived from the final responsive width.
- `IMAGE_QUALITY` should remain singular unless the cache strategy intentionally changes.
- Components should choose slots, not raw responsive widths.
- Fixed-size boxes should be represented by `IMAGE_FIXED_PX` names.
- `fixedImageSlot` must continue to return a pixel string that matches the selected fixed box.
- `imageWidthFor` must return a ladder value and must never exceed `IMAGE_MAX_WIDTH`.
- `IMAGE_FRAME` dimensions should remain stable because social cards, emails, and posters can be cached or embedded by external systems.
- Changes to the tables can affect browser host configuration, upload limits, cache reuse, generated emails, link previews, and video posters. Treat them as cross-cutting design-system changes rather than local component tweaks.

## Testing Considerations

Tests and review should verify the policy at its boundaries:

- The responsive ladder is ordered from smallest to largest.
- `IMAGE_MAX_WIDTH` equals the final responsive ladder entry.
- `imageWidthFor` returns the first covering width for values below, equal to, and between ladder entries.
- `imageWidthFor` caps values above the maximum.
- Every `IMAGE_FIXED_PX` key returns the expected pixel string through `fixedImageSlot`.
- Slot expressions preserve their intended mobile and desktop behavior.
- Server frame dimensions retain their required aspect ratios and output sizes.
- Consumers do not introduce local quality values or ad hoc image widths that bypass the shared cache policy.

## Summary

Image Sizes is the shared image contract for OpenFrame frontend applications. It aligns browser selection, fixed image rendering, server-side image generation, upload limits, and image-host caching around a small set of stable values. The central rule is simple: components describe the slot or fixed box they need, while this module owns the widths, quality, dimensions, and lookup behavior that produce the actual image variants.

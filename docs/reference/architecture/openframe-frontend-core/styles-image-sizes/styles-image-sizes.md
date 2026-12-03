# Styles Image Sizes

The Styles Image Sizes module is the shared image-sizing policy used by OpenFrame frontend applications. It defines the responsive width ladder, fixed-size image boxes, server-rendered image frames, and helper functions that keep browser requests and server-generated media aligned.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The application consumes that artifact at the pinned preview version documented by the repository ecosystem: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

Source implementation: [OpenFrame OSS Library `image-sizes.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/styles/image-sizes.ts)

## Purpose And Design

Image resizing is treated as a platform-wide cache policy rather than a decision made independently by each component. Resized media is cached by its exact URL, so every additional width, quality, or ad hoc size can create another cache entry. The module therefore provides:

- A short responsive width ladder for `srcset`-based images.
- A separate fixed-width ladder for avatars, logos, thumbnails, and other bounded images.
- One encoding quality for resized images.
- Named responsive slots for the HTML `sizes` value.
- Named fixed boxes with pixel dimensions.
- Server-side output frames for social cards, email media, and video posters.
- A width-selection helper for code that measures a layout slot directly.

Components choose a semantic slot such as `card` or `hero`; they do not choose arbitrary image widths or qualities. The browser then selects the closest available width from the shared ladder.

## Architecture Overview

```mermaid
flowchart LR
    Policy["Styles Image Sizes Policy"] --> Browser["Browser Image Components"]
    Policy --> Host["Image Host Configuration"]
    Policy --> Server["Server Media Generators"]
    Browser --> Responsive["Responsive Images"]
    Browser --> Fixed["Fixed-Size Images"]
    Server --> Social["Social Preview Files"]
    Server --> Email["Email Images"]
    Server --> Poster["Video Posters"]
    Host --> Cache["Shared Resize Cache"]
    Responsive --> Cache
    Fixed --> Cache
```

The policy is consumed by three cooperating areas:

1. **Browser components** use responsive slots, fixed boxes, and `imageWidthFor` when rendering media.
2. **The image host configuration** derives supported device sizes, image sizes, and quality settings from the same policy rather than duplicating numeric values.
3. **Server media generators** use `IMAGE_FRAME` for one-size outputs such as Open Graph images, email images, and video posters.

This keeps media generated ahead of time compatible with media requested at runtime.

## Public API

### Responsive Width Constants

`IMAGE_WIDTHS` is the responsive source-set ladder:

| Width | Typical role |
| ---: | --- |
| 640 px | Small desktop or wide mobile rendering |
| 828 px | High-density phone rendering |
| 1200 px | Main desktop column and hero rendering |
| 1920 px | High-density desktop rendering and maximum stored width |

The ladder is declared as a readonly tuple, so consumers receive literal width values rather than a mutable general-purpose array. `IMAGE_MAX_WIDTH` is derived from the final entry and is therefore always the maximum supported responsive width.

The fixed-size ladder is provided by `IMAGE_FIXED_WIDTHS`:

| Width | Typical role |
| ---: | --- |
| 32 px | Small logo or icon-scale asset |
| 64 px | Thumbnail-scale asset |
| 128 px | Feature or larger compact asset |
| 256 px | Cover-scale fixed asset |
| 384 px | Largest fixed-size request |

Fixed boxes up to 192 CSS pixels are rounded up to one of these cached files for one-times and two-times screen density. The fixed ladder is intentionally distinct from the responsive ladder because a fixed visual box has different cache and density requirements.

### Image Quality

`IMAGE_QUALITY` is the single resize encoding quality, currently `75`. Using one quality avoids producing a second cache copy of every image solely because a component selected a different quality.

Changing this value is a cache-policy change, not merely a visual styling change. It affects every resized image and should be evaluated for bandwidth, visual quality, and cache reuse together.

### Responsive Slots

`IMAGE_SLOT` maps semantic image roles to responsive `sizes` expressions. Each value tells the browser how wide the image is expected to render at different viewport widths.

| Slot | Responsive behavior | Example use |
| --- | --- | --- |
| `full` | The full viewport width | Background or lightbox media |
| `hero` | Full width up to a 1200 px column | Article or page main image |
| `half` | Half the viewport from 1024 px upward, otherwise full width | Split hero or program cover |
| `card` | Full width on mobile, half width on medium layouts, one-third on wide layouts | Two- or three-column card grid |
| `cardSmall` | Half width on mobile, one-third on medium layouts, one-quarter on larger layouts | Three- or four-column card grid |
| `wall` | One-quarter width on large screens, half width on phones | Photo wall column |
| `panel` | Full width on mobile, up to 400 px otherwise | Side panel or preview |
| `inline` | Full width only on narrow phones, up to 400 px otherwise | Markdown or running-text image |
| `aside` | Full width on mobile, up to 256 px otherwise | Cover beside text or release card |
| `column` | Full width on mobile, up to 768 px otherwise | Modal media or reading column |

`ImageSlot` is the union of the keys in `IMAGE_SLOT`. It allows callers to accept only supported semantic roles and prevents arbitrary slot names from silently bypassing the policy.

A responsive component should select a slot based on its layout role. It should not calculate a pixel width from the current viewport and should not invent a new `sizes` expression for a layout that matches an existing role.

### Fixed Image Boxes

`IMAGE_FIXED_PX` defines the CSS-pixel dimensions for fixed-size images:

| Key | CSS size | Typical use |
| --- | ---: | --- |
| `icon` | 16 px | Small interface icon image |
| `glyph` | 20 px | Glyph-scale image |
| `logo` | 32 px | Standard logo |
| `logoLg` | 40 px | Larger logo |
| `tile` | 56 px | Tile image |
| `thumb` | 64 px | Thumbnail |
| `mark` | 96 px | Brand mark or identity image |
| `feature` | 128 px | Feature image |
| `preview` | 192 px | Preview image |
| `cover` | 240 px | Fixed cover image |

`ImageFixedSize` is the union of the fixed-box keys. The avatar system is a related consumer of the shared sizing policy and uses its own avatar scale where appropriate; other fixed images should use one of the named keys rather than a literal width.

### `fixedImageSlot`

```typescript
fixedImageSlot(size: ImageFixedSize): `${number}px`
```

`fixedImageSlot` converts a fixed-box key into the CSS pixel string required by a `sizes` value or equivalent image configuration. For example, `fixedImageSlot('tile')` resolves to `"56px"`.

The helper centralizes the conversion so a component cannot accidentally describe a 56 px box as `"56"`, use a stale number, or disagree with the width and height attributes it renders.

### Server Image Frames

`IMAGE_FRAME` defines the dimensions of images generated as standalone files rather than browser-selected `srcset` variants:

| Frame | Dimensions | Intended output |
| --- | --- | --- |
| `social` | 1200 × 630 | Open Graph, X, Slack, and LinkedIn preview card |
| `emailHero` | 1120 × 630 | Email lead image at two times a 560 px column |
| `emailCard` | 240 × 160 | Email card image at two times a 120 px box |
| `poster` | 560 × 315 | Video poster when no caller-specific size is supplied |

`ImageFrame` is the union of the frame keys. These dimensions are part of the output contract for generated media, so callers should select a named frame instead of introducing one-off server dimensions.

## Width Selection

### `imageWidthFor`

```typescript
imageWidthFor(drawnPx: number): number
```

`imageWidthFor` maps a measured display width to the smallest responsive ladder entry that covers it. If the requested width is larger than every ladder entry, the function returns `IMAGE_MAX_WIDTH`.

Examples:

| Drawn width | Selected width |
| ---: | ---: |
| 500 px | 640 px |
| 640 px | 640 px |
| 700 px | 828 px |
| 1000 px | 1200 px |
| 1500 px | 1920 px |
| 2400 px | 1920 px |

The input should already include the screen-density multiplier when the caller is selecting a single URL from a measured slot. This makes measured, one-URL requests land on the same files that responsive `srcset` images can reuse.

The function performs a linear scan over a four-entry ladder. That is deliberate: the policy is short, the behavior is easy to audit, and the function does not need a more complex search structure.

## Data Flow

```mermaid
flowchart TD
    Layout["Component Layout Role"] --> Slot["Named Image Slot"]
    Slot --> Sizes["HTML sizes Expression"]
    Sizes --> Browser["Browser Estimates Drawn Width"]
    Browser --> SourceSet["Browser Selects IMAGE_WIDTHS Entry"]
    SourceSet --> Request["Image URL Request"]
    Request --> Cache["Resize Cache"]
    Box["Fixed Image Box"] --> FixedSlot["fixedImageSlot"]
    FixedSlot --> FixedRequest["Fixed-Box Image Request"]
    FixedRequest --> Cache
    Measured["Measured Slot Width"] --> Width["imageWidthFor"]
    Width --> DirectRequest["Single URL On Shared Ladder"]
    DirectRequest --> Cache
```

The important invariant is that all browser paths converge on the same cacheable width values. Semantic slots affect the browser's choice, but they do not expand the set of permitted widths.

## Component Interaction

```mermaid
sequenceDiagram
    participant Component as Image Component
    participant Policy as Styles Image Sizes
    participant Browser as Browser
    participant Host as Image Host
    participant Cache as Resize Cache
    Component->>Policy: Select semantic slot or fixed box
    Policy-->>Component: Return sizes expression or pixel slot
    Component->>Browser: Render image with shared policy values
    Browser->>Host: Request an available ladder width
    Host->>Cache: Look up exact resized image URL
    Cache-->>Host: Return cached image or create resize
    Host-->>Browser: Return image response
```

For server-generated media, the same policy is used without browser negotiation:

```mermaid
flowchart TD
    Generator["Server Media Generator"] --> Frame["Named IMAGE_FRAME"]
    Frame --> Dimensions["Canonical Width And Height"]
    Dimensions --> Output["Standalone Media File"]
    Output --> Consumer["Social, Email, Or Video Consumer"]
```

## Usage Guidance

### Responsive Images

Use a semantic member of `IMAGE_SLOT` for images whose rendered width changes with the layout. The component should pass the corresponding value as its image `sizes` configuration and let the browser choose among `IMAGE_WIDTHS`.

Conceptually, a card image uses the `card` slot, while a page's main image uses the `hero` slot. The slot describes the layout, not the source URL and not the requested output width.

### Fixed Images

Use `IMAGE_FIXED_PX` for images drawn in a known CSS box. Use `fixedImageSlot` when the image implementation needs the matching pixel-valued `sizes` string. Keep the CSS dimensions, width and height attributes, and image slot aligned so the browser has an accurate request hint and the layout remains stable.

### Measured Layouts

Use `imageWidthFor` only when code measures a slot or otherwise needs one URL rather than a browser-managed source set. Pass a density-adjusted width, and accept the ladder's upper bound when the measurement exceeds the maximum.

### Server-Generated Media

Use `IMAGE_FRAME` for fixed-output media such as social cards, email images, and default video posters. The frame names communicate intent and ensure server output remains consistent with the dimensions expected by external consumers.

## Invariants And Maintenance Rules

- Every responsive image width must come from `IMAGE_WIDTHS`.
- Every fixed-size image should use a named `IMAGE_FIXED_PX` box or the separately defined avatar scale.
- Every resized image should use `IMAGE_QUALITY` unless the policy is intentionally changed for all consumers.
- Responsive components should select semantic slots, not arbitrary `sizes` expressions.
- Server-generated one-size media should select an `IMAGE_FRAME`.
- `IMAGE_MAX_WIDTH` must remain derived from the responsive ladder rather than duplicated.
- Upload and storage limits should respect `IMAGE_MAX_WIDTH`.
- A ladder or quality change should be treated as a cache migration and performance change because it changes exact image URLs and cache reuse.
- New layout roles should reuse the closest existing slot when the resulting ladder choice is equivalent; add a slot only when its responsive behavior is materially different.

## Performance Rationale

The module favors a small, shared set of image variants over maximum numeric precision. A highly fragmented set of widths and qualities reduces cache hit rates because visually similar requests still have different addresses. A shared ladder increases the chance that an image requested by one page or component already exists for another.

The policy also separates three concerns:

1. **How an image is laid out**, represented by `IMAGE_SLOT`.
2. **Which browser variants are available**, represented by `IMAGE_WIDTHS` and `IMAGE_FIXED_WIDTHS`.
3. **Which standalone files are generated**, represented by `IMAGE_FRAME`.

This separation lets components describe intent while the host and server remain synchronized with the same source of truth.

## Testing And Verification

When changing this module, verify the following behaviors:

- Each responsive slot produces the intended `sizes` expression at its breakpoint boundaries.
- A value below the first responsive width selects the first ladder entry.
- An exact ladder value selects that value rather than the next larger value.
- A value between ladder entries selects the next larger entry.
- A value above `IMAGE_MAX_WIDTH` is capped at `IMAGE_MAX_WIDTH`.
- Every fixed-size key produces a pixel string matching `IMAGE_FIXED_PX`.
- Every server frame retains its documented aspect ratio and intended consumer dimensions.
- Host configuration, browser components, and server generators continue to derive their values from this module rather than local numeric copies.

## Module Boundaries

Styles Image Sizes is a policy module, not an image-rendering component. It does not fetch images, perform cropping, upload files, generate URLs, or render markup. Those responsibilities belong to its consumers. The module supplies the dimensions and selection rules those consumers must share.

The implementation is owned by the OpenFrame OSS Library and is assembled into this repository through the `@flamingo-stack/openframe-frontend-core` dependency. Application code should therefore consume the exported policy rather than copy the constants into local components.

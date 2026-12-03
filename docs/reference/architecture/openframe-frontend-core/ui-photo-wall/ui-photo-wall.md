# Ui Photo Wall

The Ui Photo Wall module provides a reusable, client-side photo-wall component for displaying image URLs as vertically scrolling columns. It determines each image's natural orientation, assigns images to balanced columns, repeats short columns to avoid visible gaps, and delegates motion behavior to the shared `MarqueeWall` component.

The module is implemented in the OpenFrame Frontend Core artifact and consumed by this application through the `@flamingo-stack/openframe-frontend-core` dependency. The implementation source is [`photo-wall.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/photo-wall.tsx).

## Purpose And Scope

Ui Photo Wall is intentionally a presentation component rather than a media-management feature. Callers provide an ordered list of image records and optional layout and motion settings. The module is responsible for:

- Measuring image orientation from natural dimensions when dimensions are not supplied.
- Selecting a responsive image request width for each column.
- Preserving layout stability while images are being measured.
- Removing duplicate URLs and excluding images that fail to load.
- Distributing images across columns with alternating orientations and approximately equal visual height.
- Repeating each column enough times to exceed the visible wall height.
- Rendering alternating vertical marquee directions with top and bottom fades.
- Providing skeleton frames while the wall or its images are loading.

The wall is rendered with `aria-hidden="true"`, which indicates that it is decorative and should not be treated as an interactive or screen-reader content surface.

## Architecture Overview

The component combines input normalization, image measurement, layout calculation, and column animation. `PhotoWall` owns the orchestration; the pure helpers make orientation and arrangement deterministic; `MarqueeWall` provides the animation runtime; and the image and skeleton primitives provide the visual surface.

```mermaid
flowchart TD
    Caller["Caller supplies images and options"] --> Wall["PhotoWall"]
    Wall --> Scope["Loading scope"]
    Wall --> Box["ResizeObserver measures wall box"]
    Wall --> Width["photoWallRequestWidth"]
    Wall --> Probe["Browser image probes"]
    Wall --> Known["Known image dimensions"]
    Width --> Source["Responsive or resized image source"]
    Probe --> Orientation["photoOrientation"]
    Known --> Orientation
    Orientation --> Arrange["arrangePhotoWall"]
    Arrange --> Repeat["Column fill and repeat calculation"]
    Repeat --> Marquee["MarqueeWall columns"]
    Marquee --> Image["Image frames"]
    Scope --> Skeleton["UnifiedSkeleton placeholders"]
    Box --> Repeat
```

## Public API

### PhotoWallImage

`PhotoWallImage` is the input record for one image:

- `url`: Required image URL. It is also used as the deduplication key.
- `alt`: Optional alternative text. The component falls back to an empty string when omitted.
- `width`: Optional source pixel width. Supplying it allows orientation to be known without probing.
- `height`: Optional source pixel height. Supplying it with `width` enables immediate orientation classification.

A URL is rendered only once, even when it occurs multiple times in the input array. The first record for a repeated URL wins, including its `alt`, `width`, and `height` values.

### PhotoWallProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `images` | `ReadonlyArray<PhotoWallImage>` | Required | Images to arrange into the wall. |
| `columns` | `number` | `2` | Requested number of visual columns. Values below one are normalized to one for layout calculations. |
| `speed` | `number` | `24` | Vertical marquee speed in pixels per second. Odd-numbered columns receive a 15% speed increase. |
| `fadeColor` | `string` | Page background behavior | Surface color used by the top and bottom marquee fades. |
| `className` | `string` | None | Additional classes. The caller should provide a height, such as `h-[420px] md:h-[560px]`. |
| `loading` | `boolean` | `false` | Forces the placeholder wall while images are being fetched or prepared. |
| `sizes` | `string` | None | Image `sizes` value used for server-first responsive image loading when every image has dimensions. |

### PhotoOrientation And PHOTO_WALL_FRAME

`PhotoOrientation` has three values:

- `tall`: Natural width-to-height ratio at or below `0.9`.
- `wide`: Natural width-to-height ratio at or above `1.2`.
- `square`: Ratios between those thresholds.

`PHOTO_WALL_FRAME` maps these classifications to the displayed frame aspect ratios:

| Orientation | Frame ratio | Visual intent |
| --- | ---: | --- |
| `tall` | `4 / 5` | Portrait frame |
| `wide` | `16 / 10` | Landscape frame |
| `square` | `1` | Square frame |

The source image's natural ratio determines the frame category, while the frame ratio determines the reserved display geometry. Images use `object-cover`, so source pixels may be cropped to fill the selected frame.

## Image Measurement And Loading

Ui Photo Wall supports two layout paths.

### Sized-Up-Front Path

When `sizes` is supplied and every image has both `width` and `height`, the wall can classify images immediately. This path supports server-rendered layout and lets the image component choose an appropriate file through its `srcset` behavior. It avoids waiting for a browser measurement pass before the first real frames are rendered.

The orientation is computed from the supplied dimensions. The original URL is passed to the image component, together with the caller's `sizes` value.

### Measured Path

When any image lacks dimensions, the component first measures its wall box. A `ResizeObserver` updates the width and height only when either value changes. Once the column width is known, `photoWallRequestWidth` selects the image-size ladder entry used to request the image.

The component creates browser image probes for the resized URLs. Each probe settles on one of the following outcomes:

1. A successful load produces `tall`, `wide`, or `square` using the natural dimensions.
2. A failed load produces no orientation, so that image is omitted from the wall.
3. A probe that has not settled within four seconds is treated as `wide` by the timeout fallback.

The wall does not create its final layout until all probes have settled or the timeout has fired. This prevents the column arrangement from repeatedly reshuffling in front of the user.

```mermaid
flowchart TD
    Start["Receive image list"] --> Dimensions{{"All images have dimensions and sizes is set?"}}
    Dimensions -->|"Yes"| Immediate["Classify from supplied dimensions"]
    Dimensions -->|"No"| Box["Wait for non-zero wall dimensions"]
    Box --> Request["Choose request width"]
    Request --> Probe["Probe resized image URLs"]
    Probe --> Settled{{"Probe loaded, failed, or timed out?"}}
    Settled -->|"Loaded"| Classify["Classify natural orientation"]
    Settled -->|"Failed"| Omit["Exclude image"]
    Settled -->|"Timed out"| Fallback["Use wide fallback"]
    Immediate --> Arrange["Arrange columns"]
    Classify --> Arrange
    Omit --> Arrange
    Fallback --> Arrange
```

### Request Width Selection

`photoWallRequestWidth(columnWidth, pixelDensity)` converts the rendered column width into an image-size-table request. Pixel density is clamped to the range `1` through `2`, then passed to `imageWidthFor`.

This limits dense-screen requests to at most twice the CSS column width and encourages equivalent walls to reuse the same responsive image asset. It also means that a small layout change does not necessarily trigger a new image request when both widths resolve to the same ladder step.

The measured path uses the resized URL for both probing and rendering. This avoids measuring one source file and drawing another source file with potentially different natural dimensions.

## Column Arrangement

`arrangePhotoWall` is a pure helper. It accepts records carrying an `orientation` and a requested column count, then returns non-empty columns.

The algorithm has two goals:

1. Avoid long runs of identical frame shapes.
2. Keep the cumulative visual heights of columns close to one another.

It first places records into `tall`, `wide`, and `square` buckets while preserving input order within each bucket. It repeatedly selects the orientation with the most remaining records, avoiding the orientation used for the previous placement whenever another bucket is available. Each selected record is assigned to the currently shortest column, where the estimated height contribution is the reciprocal of the frame aspect ratio.

The result is deterministic for a given input list and column count. The function normalizes a non-positive column count to one and removes empty columns from the returned array.

```mermaid
sequenceDiagram
    participant Wall as PhotoWall
    participant Measure as Orientation measurement
    participant Arrange as arrangePhotoWall
    participant Columns as Column renderer
    Wall->>Measure: Resolve each image orientation
    Measure-->>Wall: Orientation map
    Wall->>Arrange: Pass unique images and target columns
    Arrange->>Arrange: Bucket by orientation
    Arrange->>Arrange: Select the most available non-repeating orientation
    Arrange->>Arrange: Place item in shortest column
    Arrange-->>Wall: Balanced non-empty columns
    Wall->>Columns: Repeat columns to exceed visible height
    Columns-->>Wall: Animated vertical tracks
```

### Fill And Repetition

After arrangement, `PhotoWall` calculates the rendered height of each column using the selected column width, the frame ratio, and the 12-pixel column gap. A column is repeated until its content height is at least `1.25` times the wall height. Repetition is capped at eight copies to prevent unbounded DOM growth.

The repeated content is passed to `MarqueeWall`, which can clone its track for seamless looping. Because the source column is already taller than the visible area, the loop does not expose a gap while the track moves.

## Rendering And Motion

The final root is a CSS grid with one track per rendered column. It has an overflow-hidden surface and a 12-pixel gap. Every image frame is a non-growing relative container with:

- A rounded card surface.
- An orientation-derived `aspectRatio`.
- A cover-cropped image.
- Eager loading for the first two images in each column.
- High fetch priority only for the first image in the first column.
- Lazy loading for later images.

Each column is rendered through `MarqueeWall` with vertical movement, top and bottom fades, and hover pausing disabled. Neighboring columns reverse direction. Odd columns also move 15% faster so frames do not remain aligned for long periods.

`MarqueeWall` is the shared motion boundary for the wall. Its responsibilities include track cloning, fade rendering, stopping work when off screen, and honoring reduced-motion preferences. Ui Photo Wall supplies content and column-specific settings rather than implementing a second animation engine.

## Loading And Placeholder States

The component combines its explicit `loading` prop with the ambient `useLoadingScope` state. Either source can put the wall into loading mode.

While loading, or while the wall has not yet acquired enough information to build its layout, the root keeps the requested number of columns and renders three placeholder frames per column. Placeholder orientation alternates by column:

- Even columns use tall, wide, and square frames.
- Odd columns use wide, tall, and wide frames.

This gives the loading state the same general geometry as the eventual wall and avoids a blank region while image requests are pending. An empty image list returns no markup when loading is false. An empty list still renders the placeholder surface when loading is true.

## Layout Lifecycle

```mermaid
stateDiagram-v2
    [*] --> WaitingForImages
    WaitingForImages --> PlaceholderWall: Loading scope or loading prop
    WaitingForImages --> WaitingForBox: Images available
    WaitingForBox --> MeasuringImages: Wall has width
    MeasuringImages --> Arranging: All probes settle or timeout
    Arranging --> RenderingColumns: Orientations and dimensions resolved
    RenderingColumns --> RenderingColumns: Resize with changed wall box
    PlaceholderWall --> WaitingForBox: Loading ends
    RenderingColumns --> [*]: Component unmounts
```

The lifecycle deliberately favors stable visual output over immediate partial rendering. In particular, the measured path waits for the complete probe set before committing the arrangement. A changed wall size updates the column width and fill calculation, while the resize effect retains the previous box state when the dimensions are unchanged.

## Integration Guidance

### Provide A Height

The component cannot infer a useful display height from its image content. Give `className` a fixed or responsive height so the wall can calculate repetition and the marquee has a bounded viewport.

```tsx
<PhotoWall
  images={images}
  columns={3}
  className="h-[420px] md:h-[560px]"
  sizes="(min-width: 1024px) 33vw, 50vw"
/>
```

### Prefer Known Dimensions For Important Walls

For hero or above-the-fold walls, provide `width`, `height`, and `sizes` for every image. This allows the sized-up-front path to classify frames without browser probes and enables responsive image discovery earlier in the page lifecycle.

For dynamically discovered media, omit dimensions when necessary. The component will measure the images, retain placeholders during that process, and use the four-second fallback for probes that remain unresolved.

### Choose A Reasonable Column Count

The requested count is a layout target, not a guarantee that every column will contain content. If there are fewer usable images than requested columns, the arrangement returns only non-empty columns, and the rendered grid follows that result. During loading, the placeholder grid uses the requested count.

### Treat The Wall As Decorative

The component marks its root as hidden from assistive technology. Do not use it as the only way to convey information, captions, or controls. If an image gallery needs selection, keyboard navigation, or meaningful alternative text, pair the wall with an accessible gallery or another semantic presentation.

## Performance Characteristics

- The measured path performs one browser probe per unique, dimensionless drawn URL.
- Duplicate URLs are removed before probing and rendering.
- Failed images are not placed in the final columns.
- The request width is bounded by two times the CSS column width for high-density displays.
- The first two frames per column are eager; remaining frames are lazy.
- Only the first image in the first column receives high fetch priority.
- Repetition is capped at eight copies per column.
- Resize observations are ignored when the measured dimensions have not changed.
- Animation, cloning, and off-screen behavior are delegated to `MarqueeWall`.

## Edge Cases And Failure Behavior

| Situation | Behavior |
| --- | --- |
| No images and not loading | Returns `null`. |
| No images while loading | Shows placeholder columns. |
| `columns` is zero or negative | Arrangement uses one column; the loading grid uses the original requested value in its CSS repeat expression, so callers should provide a positive value. |
| Duplicate URL | Keeps the first occurrence only. |
| Image load failure | Excludes the image from the final wall. |
| Invalid or unavailable natural dimensions | Classifies as `wide`. |
| Probe unresolved after four seconds | Classifies as `wide` so layout can complete. |
| All images fail | Arrangement is empty, while the root still exists because the input list was non-empty. |
| Wall has no measurable width yet | Keeps placeholders and does not request measured-path image assets. |
| Wall is hidden at a breakpoint | A zero-width box prevents measured-path requests until a visible width is available. |
| Reduced-motion preference | The shared marquee implementation controls motion reduction behavior. |

## Maintenance Notes

When changing this module, preserve the separation between pure layout logic and browser-dependent measurement:

- Keep `photoOrientation`, `photoWallRequestWidth`, and `arrangePhotoWall` deterministic and independently testable.
- Avoid using rendered image dimensions as a substitute for natural source dimensions when classifying orientation.
- Maintain the invariant that measured images are probed from the same drawn URL used for rendering.
- Keep placeholder geometry aligned with `PHOTO_WALL_FRAME` so loading does not cause a large visual shift.
- Recheck eager loading and fetch priority changes against the largest-paint behavior of pages that use the wall.
- Reuse `MarqueeWall` for motion behavior rather than adding a competing animation loop.
- Preserve cleanup of resize observers, timeout handles, and image probe callbacks when props change or the component unmounts.

## Source Reference

The implementation and inline rationale are maintained in the OpenFrame Frontend Core repository: [Ui Photo Wall source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/photo-wall.tsx).

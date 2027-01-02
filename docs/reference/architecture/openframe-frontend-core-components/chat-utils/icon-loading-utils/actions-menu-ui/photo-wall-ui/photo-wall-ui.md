# Photo Wall Ui

Photo Wall Ui is a reusable, client-side photo-wall component from the OpenFrame frontend core library. It accepts a plain list of image URLs, determines each image's natural orientation, distributes the images into balanced vertical columns, and animates those columns as alternating vertical marquees.

The component is designed for image-heavy surfaces such as promotional sections, galleries, and hero layouts. Callers provide images and sizing information rather than managing orientation, column assignment, placeholders, responsive image requests, or marquee repetition themselves.

The implementation is provided by the [Photo Wall Ui source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/photo-wall.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Responsibilities

Photo Wall Ui has five primary responsibilities:

1. Measure image orientation from server-provided dimensions or browser image probes.
2. Remove duplicate URLs and omit images that fail to load.
3. Arrange images into columns that alternate orientations where possible and stay visually balanced.
4. Repeat each column sufficiently to cover the wall height without a visible gap.
5. Render each column through the shared `MarqueeWall` animation engine with responsive image loading and loading placeholders.

It does not fetch a gallery data set, provide interactive controls, expose image selection behavior, or convey image semantics to assistive technology. The rendered wall is explicitly marked as decorative with `aria-hidden="true"`.

## Architecture Overview

Photo Wall Ui is a composition layer over the frontend core image, loading, sizing, utility, and marquee primitives. The component owns the layout state and orchestration, while the lower-level primitives own image rendering, loading indicators, class composition, and animation mechanics.

```mermaid
flowchart TD
    Caller["Caller Provides Images And Options"] --> PhotoWall["Photo Wall Ui"]
    PhotoWall --> Measure["Orientation Measurement"]
    PhotoWall --> Arrange["Column Arrangement"]
    PhotoWall --> Repeat["Height-Based Repetition"]
    PhotoWall --> ImageAdapter["Image Adapter And Resizing"]
    PhotoWall --> LoadingScope["Loading Scope"]
    PhotoWall --> Skeleton["Unified Skeleton"]
    PhotoWall --> Marquee["Marquee Wall"]
    Arrange --> Marquee
    Repeat --> Marquee
    ImageAdapter --> RenderedImages["Cover-Fit Image Frames"]
    Marquee --> RenderedImages
```

The component is part of the `openframe-frontend-core-components` module tree, but its implementation is supplied at runtime through the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The dependency is pinned to the package preview version recorded for this application: `0.0.1124`.

## Component API

### `PhotoWallImage`

Each input image has the following shape:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Source URL for the image. Duplicate URLs are reduced to the first entry. |
| `alt` | `string` | No | Alternative text passed to the rendered image. It defaults to an empty string. |
| `width` | `number` | No | Known source width in pixels. When paired with `height`, orientation can be calculated without probing. |
| `height` | `number` | No | Known source height in pixels. When paired with `width`, orientation can be calculated without probing. |

### `PhotoWallProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `images` | `ReadonlyArray<PhotoWallImage>` | — | Images to display. An empty list renders nothing unless loading is active. |
| `columns` | `number` | `2` | Requested number of columns. Values below one are normalized to one for layout calculations. |
| `speed` | `number` | `24` | Vertical marquee speed in pixels per second. Odd columns receive a small speed increase so neighboring columns do not remain aligned. |
| `className` | `string` | — | Additional classes applied to the root grid. The caller should provide a height, such as a responsive fixed-height utility. |
| `loading` | `boolean` | `false` | Forces placeholder frames instead of measuring and rendering images. |
| `sizes` | `string` | — | Responsive image `sizes` value. When every image has dimensions, this enables layout and image requests before client measurement. |

The wall needs a height to determine how many copies of each arranged column are needed. The component does not invent a height; it measures the rendered root element and expects the caller's layout classes or parent constraints to establish one.

## Orientation Model

The component maps a natural image ratio to one of three presentation orientations:

| Orientation | Natural width divided by natural height | Frame ratio |
| --- | --- | --- |
| `tall` | At most `0.9` | `4 / 5` |
| `square` | Greater than `0.9` and less than `1.2` | `1` |
| `wide` | At least `1.2` | `16 / 10` |

Invalid or unavailable dimensions default to `wide` when the standalone orientation helper is called. During browser probing, an image that fails to load is instead removed from the wall. If a probe has not completed within four seconds, the remaining images are treated as `wide` so the layout can settle rather than waiting indefinitely.

The exported frame map is `PHOTO_WALL_FRAME`. It is used both for CSS `aspect-ratio` and for the balancing calculation, so the visual frame and the placement model remain consistent.

## Measurement And Image Loading

Photo Wall Ui supports two sizing paths.

### Sized Up Front

The up-front path is enabled when `sizes` is present, the image list is non-empty, and every image has a positive `width` and `height`.

In this path:

- Orientation is calculated from the supplied dimensions.
- The original URLs are rendered through the image adapter with the supplied `sizes` value.
- The wall can be laid out during server rendering without waiting for a client-side root measurement.
- The browser can request initial images through the host's responsive `srcset` behavior before client scripts finish.

This path is useful when the host already read image metadata and can state the column's responsive width accurately through `sizes`.

### Browser-Measured

When dimensions are missing, the component first measures the root element with `ResizeObserver`. It computes one requested image width from the available width, column count, gap, and device-pixel ratio. It then probes the resized URLs with `window.Image` to obtain natural dimensions.

The requested width is selected by `photoWallRequestWidth` from the shared image-size ladder. Device-pixel density is clamped between one and two, preventing very dense displays from requesting arbitrarily large assets. Until the probes settle, the wall keeps its placeholder layout and does not reshuffle already visible content.

Images are deduplicated before probing. A URL that appears more than once contributes only its first input entry. Probe cleanup cancels handlers and clears the timeout when the URL set changes or the component unmounts.

```mermaid
flowchart TD
    Start["Receive Image List"] --> HasImages{{"Images Present?"}}
    HasImages -->|"No And Not Loading"| Empty["Render Nothing"]
    HasImages -->|"Yes"| UpFront{{"Sizes And Dimensions Available?"}}
    UpFront -->|"Yes"| Known["Calculate Orientations From Metadata"]
    UpFront -->|"No"| MeasureRoot["Measure Root With Resize Observer"]
    MeasureRoot --> Width["Calculate Column Request Width"]
    Width --> Probe["Probe Resized URLs"]
    Probe --> Settled{{"All Probes Settled?"}}
    Settled -->|"No After Four Seconds"| Fallback["Treat Remaining Images As Wide"]
    Settled -->|"Yes"| Orientations["Build Orientation Map"]
    Fallback --> Orientations
    Known --> Orientations
    Orientations --> Layout["Arrange And Repeat Columns"]
```

## Column Arrangement

`arrangePhotoWall` is a pure helper that accepts objects carrying an `orientation` and a requested column count. It returns arrays of those objects, one array per non-empty column.

The algorithm works in two stages:

1. It buckets images by `tall`, `wide`, and `square` orientation while preserving input order within each bucket.
2. It repeatedly selects the orientation with the most remaining images, avoiding the orientation placed immediately before it when another choice exists. Each selected image is assigned to the currently shortest column.

Column height is represented as a normalized value based on the inverse frame ratio. This favors a balanced visual result: a tall frame contributes more normalized height than a wide frame, matching the fact that a fixed-width tall frame consumes more vertical space.

The requested column count is capped by the number of successfully measured images, so the wall does not produce empty animated columns. The helper always normalizes a non-positive column count to at least one internally, then returns only columns containing images.

```mermaid
flowchart LR
    Input["Measured Photos"] --> Buckets["Bucket By Orientation"]
    Buckets --> Pick["Pick Most Numerous Remaining Orientation"]
    Pick --> Avoid{{"Can Avoid Previous Orientation?"}}
    Avoid -->|"Yes"| Different["Choose Different Orientation"]
    Avoid -->|"No"| Same["Use Remaining Orientation"]
    Different --> Shortest["Find Shortest Column"]
    Same --> Shortest
    Shortest --> Place["Append Photo And Add Frame Height"]
    Place --> More{{"Photos Remaining?"}}
    More -->|"Yes"| Pick
    More -->|"No"| Columns["Balanced Non-Empty Columns"]
```

The helper does not mutate the input array or its elements. This makes it suitable for memoized layout calculation and predictable testing.

## Height Filling And Animation

After arrangement, each column is repeated as a complete sequence. The repeat count is calculated from:

- The measured root height.
- The computed column width.
- Each frame's orientation ratio.
- The 12-pixel gap between frames.
- A `1.25` fill factor so the marquee has content beyond the visible wall.

The repeat count is at least one and is capped at eight. The cap prevents unusually small images or unusually tall containers from producing an unbounded DOM. Repetition occurs before rendering, so each `MarqueeWall` receives a continuous sequence that can clone and animate without exposing a gap.

Each column is rendered with these animation characteristics:

- Vertical axis.
- Alternating direction by column index.
- A 15 percent speed increase on odd columns.
- Hover does not pause the wall.
- Top and bottom fade masks are enabled.
- The shared 12-pixel copy gap is used both inside the content and between marquee copies.
- The column content is a vertical flex layout.

`MarqueeWall` remains responsible for the marquee engine behavior, including cloned tracks, off-screen stopping, fade handling, and reduced-motion behavior. Photo Wall Ui only supplies the column content and animation options.

## Rendering States

### Empty State

If `images` is empty and loading is false, the component returns no output. This prevents an empty grid from taking up layout space.

### Loading State

Loading is active when either the `loading` prop is true or the surrounding loading scope reports an active loading state. The component renders one placeholder stack per requested column. Placeholder frame orientations alternate between a tall, wide, and square sequence, with a different sequence beginning in alternating columns.

The placeholder frames use `UnifiedSkeleton`, the same frame ratios as real photos, rounded corners, and the shared card background. This preserves the approximate wall geometry while the real image list or measurements are unavailable.

### Waiting For Measurement

For browser-measured walls, placeholders remain visible until the root has a usable width and all probes have either settled, failed, or reached the timeout. This avoids displaying a temporary layout that would immediately reorder when natural image sizes become available.

### Measured State

Once layout is ready, each image is placed in a rounded, overflow-hidden frame with `object-cover`. The first two frames in every column use eager loading because they are expected to be visible when the wall appears. The first frame of the first column also receives high fetch priority.

## Data Flow

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Wall as Photo Wall Ui
    participant Browser as Browser Image Loader
    participant Layout as Layout Helpers
    participant Marquee as Marquee Wall
    Caller->>Wall: Provide images and display options
    Wall->>Wall: Measure root when needed
    Wall->>Browser: Probe resized image URLs
    Browser-->>Wall: Natural dimensions or load failure
    Wall->>Layout: Convert dimensions to orientations
    Layout-->>Wall: Arrange balanced columns
    Wall->>Layout: Calculate repeated column content
    Wall->>Marquee: Render one vertical marquee per column
    Marquee-->>Caller: Display drifting image frames
```

## Performance Characteristics

Photo Wall Ui includes several safeguards for image-heavy surfaces:

- Known dimensions bypass browser orientation probes.
- Missing dimensions are probed at the calculated column width rather than at the original asset size.
- Pixel density is capped at two times the column width.
- A shared image-size ladder reduces near-duplicate responsive requests.
- Duplicate URLs are removed before measurement and rendering.
- Only the first two frames per column are eager-loaded; subsequent frames are lazy-loaded.
- The first visible frame receives high fetch priority.
- A four-second probe timeout prevents a permanently blocked image from holding the entire wall.
- Failed images are omitted instead of creating blank frames.
- Column repetition is capped at eight copies.
- Resize updates that do not change the root dimensions preserve the existing state and avoid unnecessary relayout.
- The component requests no measured image width while the wall is hidden or has no usable width.

## Accessibility And Semantics

The root wall has `aria-hidden="true"`, which treats the animated collage as decorative content. Image `alt` values are still passed to the underlying image component, but consumers should not use Photo Wall Ui as the only presentation of information that users need to understand.

The component does not expose keyboard controls because the wall has no interactive behavior. The animation policy, including reduced-motion handling, is delegated to `MarqueeWall`.

## Integration Guidance

Use Photo Wall Ui when the caller has a collection of decorative or supporting images and wants the component to own the layout. A typical integration should:

1. Provide a stable image list.
2. Provide `width` and `height` when metadata is available.
3. Provide a responsive `sizes` value when dimensions are known so the wall can render without client-side orientation measurement.
4. Give the wall an explicit height through `className` or its containing layout.
5. Choose a modest column count appropriate for the available width.
6. Use `alt` values consistent with the decorative nature of the wall, generally empty values when the images add no independent information.

```tsx
<PhotoWall
  images={images}
  columns={2}
  speed={24}
  sizes="(min-width: 1024px) 320px, 45vw"
  className="h-[420px] md:h-[560px]"
/>
```

The example assumes the host has already supplied `images`; it does not imply a particular data-fetching or routing mechanism.

## Operational Considerations

### Changing The Image List

The orientation probe cache is keyed by the newline-joined URL list. Replacing, reordering, or changing the list causes a new measurement cycle. Because duplicate URLs are removed for rendering, callers should use stable URL values and avoid changing list identity without changing the underlying content where possible.

### Changing The Container Size

A resize updates the measured box only when its width or height changes. Width changes can alter the requested image width, column width, and repetition count. Height changes affect repetition but not the selected image request width.

### Broken Or Slow Sources

A source that reports an error is excluded from the final layout. A source that remains unresolved until the timeout is assigned the wide orientation, allowing the wall to continue. The image element itself still receives the source URL and therefore remains subject to the host image component's normal error behavior.

### Reduced Motion

Photo Wall Ui does not implement its own motion preference check. Consumers should rely on the shared `MarqueeWall` implementation, which is the designated marquee engine for this component family and handles reduced-motion behavior consistently.

## Exported Symbols

| Symbol | Kind | Purpose |
| --- | --- | --- |
| `PhotoWall` | React component | Renders the responsive, measured, animated photo wall. |
| `PhotoWallImage` | TypeScript interface | Describes an image URL, optional alternative text, and optional dimensions. |
| `PhotoOrientation` | TypeScript union | Represents `tall`, `wide`, or `square`. |
| `PHOTO_WALL_FRAME` | Constant | Maps orientations to their presentation frame ratios. |
| `photoWallRequestWidth` | Function | Selects a responsive request width from column width and pixel density. |
| `photoOrientation` | Function | Converts natural dimensions into an orientation. |
| `arrangePhotoWall` | Function | Distributes oriented photos into balanced, varied columns. |

## Summary

Photo Wall Ui turns a URL-oriented image list into a stable animated collage. Its key design choice is to delay the final layout until image orientation is known, while preserving visual space with matching placeholders. Metadata-aware callers can bypass that delay by supplying dimensions and `sizes`; other callers receive measured, deduplicated, timeout-bounded behavior. The resulting columns are balanced, repeated to cover the viewport, and animated through the shared Marquee Wall primitive.

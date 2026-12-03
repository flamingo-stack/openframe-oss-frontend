# Shared Media Gallery Strip

The Shared Media Gallery Strip is a reusable, read-only media presentation component from the `@flamingo-stack/openframe-frontend-core` artifact. It renders a horizontally scrollable row of fixed-size image and video tiles for detail pages. Images open in an image lightbox, while video and demo media play inline.

The component centralizes the media-strip behavior previously implemented separately in detail pages. It also keeps the lightbox position correct when video clips are interleaved with images.

## Module Location and Ownership

The Shared Media Gallery Strip is implemented in the OpenFrame frontend core library rather than directly in this repository:

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source file:** [media-gallery-strip.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/media-gallery-strip.tsx)
- **Runtime consumer:** apps/web in OpenFrame OSS Frontend

The module is represented by three public definitions: `MediaGalleryStrip`, `MediaGalleryStripItem`, and `MediaGalleryStripProps`.

## Purpose and Responsibilities

The Shared Media Gallery Strip is responsible for:

1. Rendering media items in their supplied order.
2. Providing a horizontally scrollable strip with consistent tile dimensions.
3. Rendering still images as keyboard-accessible buttons.
4. Opening still images in `ImageGalleryModal` at the correct image-only index.
5. Rendering `video` and `demo` items through the shared `Video` component.
6. Showing a strip-sized loading skeleton while media is being read inside a loading scope.
7. Returning no content when the loaded media collection is empty.
8. Preserving stable item identity when an item supplies an `id`.

It does not fetch media, upload files, mutate media records, or manage video playback controls itself. Those concerns belong to the consuming page and the shared media or video components supplied by the library.

## Architecture Overview

The component is a presentation boundary between a detail page's media data and shared visual primitives from OpenFrame frontend core.

```mermaid
flowchart LR
    Page["Detail Page"] --> Strip["MediaGalleryStrip"]
    Strip --> Classify["Classify Media Type"]
    Classify --> ImageTile["Image Tile"]
    Classify --> VideoTile["Video Tile"]
    ImageTile --> Modal["ImageGalleryModal"]
    VideoTile --> Video["Video"]
    Strip --> Loading["Loading Scope"]
    Loading --> Skeleton["UnifiedSkeleton"]
```

### Component Relationships

| Component or definition | Role |
| --- | --- |
| `MediaGalleryStrip` | Coordinates classification, layout, local lightbox state, and tile rendering. |
| `MediaGalleryStripItem` | Describes one media entry supplied by the consuming page. |
| `MediaGalleryStripProps` | Defines the strip input collection and optional layout class name. |
| `Image` | Renders still-image thumbnails using the library's Next Image shim. |
| `Video` | Renders inline video or demo media with native layout. |
| `ImageGalleryModal` | Displays the image-only collection in a lightbox. |
| `Button` | Supplies the image tile's card styling and keyboard interaction. |
| `LoadingItems` and `UnifiedSkeleton` | Render loading placeholders when the media list is not yet available. |
| `useLoadingScope` | Determines whether an empty item list represents loading or a loaded empty state. |
| `IMAGE_FIXED_PX` | Provides the fixed image width used by the thumbnail. |
| `cn` | Combines shared class names for frames and skeleton tiles. |

## Data Model

### `MediaGalleryStripItem`

Each item has the following shape:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `media_type` | `string` | Yes | Determines whether the item is an image or an inline clip. Every value other than `video` and `demo` is treated as an image. |
| `media_url` | `string` | Yes | Source URL used by the image or video renderer. |
| `title` | `string \| null \| undefined` | No | Used for image alternative text and the image button's accessible label. |
| `id` | `string \| undefined` | No | Stable React key when available. The item index is used as a fallback. |

The component intentionally accepts a string for `media_type`. Classification is deliberately narrow: `video` and `demo` are clips; all other values are gallery images.

### `MediaGalleryStripProps`

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `MediaGalleryStripItem[]` | Yes | Ordered media entries to render. |
| `className` | `string \| undefined` | No | Additional class names applied to the outer strip. |

## Rendering Behavior

### Empty, Loading, and Loaded States

The component uses the loading scope to distinguish an empty list that is still being read from a genuinely empty loaded result.

```mermaid
flowchart TD
    Start["Render MediaGalleryStrip"] --> Scope["Loading scope active?"]
    Scope -->|"Yes"| Items["Items available?"]
    Items -->|"No"| Skeleton["Render strip skeleton"]
    Items -->|"Yes"| Loaded["Render supplied items"]
    Scope -->|"No"| Empty["Items empty?"]
    Empty -->|"Yes"| Null["Render nothing"]
    Empty -->|"No"| Loaded
```

The practical states are:

- **Loading scope active and no items:** renders four skeleton tiles by default.
- **Loading scope active and items present:** renders those items immediately; the items are treated as the page's available content.
- **Loaded with no items:** returns `null`, so the page does not reserve empty media space.
- **Loaded with items:** renders the strip and, when at least one image exists, the lightbox modal.

The skeleton uses the same strip and tile dimensions as the loaded view. This avoids a layout shift between loading and loaded states.

### Image Tiles

An image is any item whose `media_type` is not `video` or `demo`. Image items are rendered as:

- A shared `Button` with the `card` variant.
- A fixed `240px` by `200px` tile box.
- A bordered, rounded frame with the shared ODS border and background classes.
- A cover-cropped image that fills the frame.
- An accessible name in the form `Open <title> in gallery`, or a generated media label when no title exists.

The image element receives a fixed width from `IMAGE_FIXED_PX.cover` and a height calculated at a five-to-six ratio. The containing tile remains `240px` by `200px`, so the image presentation is controlled by the tile's cover styling.

### Video and Demo Tiles

Items with `media_type` equal to `video` or `demo` are rendered inside a plain `div` using the shared `Video` component with `layout="native"`.

Video tiles are not buttons because the `Video` component owns its playback controls. The strip supplies the tile frame, while playback behavior remains inside the shared video implementation.

## Layout and Styling

The layout is defined by shared constants in the source file:

| Constant | Behavior |
| --- | --- |
| `STRIP_CLASS` | Full-width flex row with a six-unit gap and horizontal overflow. |
| `TILE_BOX_CLASS` | Non-shrinking `240px` by `200px` tile box. |
| `TILE_SIZE_CLASS` | Tile size plus rounded corners. |
| `TILE_FRAME_CLASS` | Clipped, rounded, bordered frame with ODS surface colors. |
| `TILE_CLASS` | Combined tile size and frame classes for clip containers. |
| `MEDIA_GALLERY_STRIP_SKELETON_COUNT` | Default skeleton count of four tiles. |

The `className` prop is appended to the strip's base classes. Consumers can therefore add page-specific layout behavior without replacing the module's required horizontal-scroll and full-width behavior.

## Image Gallery Interaction

The lightbox is built from an image-only projection of the supplied collection:

```text
Gallery images = items filtered to exclude media_type values video and demo
```

When an image tile is activated, the component calculates the number of image items before that tile. That count becomes `ImageGalleryModal`'s `initialIndex`.

This distinction is important when the input contains mixed media. For example, with the sequence image, video, image, the second image opens at lightbox index `1`, not raw item index `2`.

```mermaid
sequenceDiagram
    participant User as User
    participant Strip as MediaGalleryStrip
    participant Modal as ImageGalleryModal
    User->>Strip: Activate image tile
    Strip->>Strip: Count prior image items
    Strip->>Modal: Open with image-only list and initial index
    Modal-->>User: Show selected image
    User->>Modal: Close lightbox
    Modal-->>Strip: Invoke onClose
    Strip->>Strip: Set galleryOpen to false
```

The modal is only mounted when the image-only collection contains at least one URL. Video-only collections therefore render inline clips without creating an unused lightbox.

## Accessibility

The Shared Media Gallery Strip provides several accessibility behaviors through its composition:

- Image tiles are actual buttons, so they can receive keyboard focus and respond to Enter and Space activation.
- Image buttons expose an `aria-label` describing the gallery action and the selected media title when available.
- Image alternative text uses the item title or a generated `Media N` label.
- The loading skeleton is marked `aria-hidden` because it is decorative placeholder content.
- Video tiles remain containers so that the nested `Video` component can expose and manage its own controls.

Consumers should provide meaningful `title` values whenever possible. Without a title, the component falls back to positional labels such as `Media 1`.

## Process Flow

```mermaid
flowchart TD
    Input["Receive media items"] --> LoadingCheck["Check loading scope"]
    LoadingCheck -->|"Empty while loading"| DrawSkeleton["Draw four strip-sized skeleton tiles"]
    LoadingCheck -->|"Loaded"| EmptyCheck["Check collection length"]
    EmptyCheck -->|"Zero"| RenderNothing["Return null"]
    EmptyCheck -->|"Nonzero"| Split["Build image-only lightbox list"]
    Split --> Iterate["Iterate items in supplied order"]
    Iterate --> TypeCheck{{"Image or clip?"}}
    TypeCheck -->|"Image"| DrawButton["Draw image card button"]
    TypeCheck -->|"Video or demo"| DrawClip["Draw inline Video tile"]
    DrawButton --> Wait["Wait for user activation"]
    Wait --> Index["Calculate image-only index"]
    Index --> Open["Open ImageGalleryModal"]
    DrawClip --> Done["Rendered strip"]
    Open --> Done
```

## Integration Contract

A consuming detail page should:

1. Obtain or construct an ordered array of `MediaGalleryStripItem` values.
2. Pass that array through `items`.
3. Provide stable `id` values when the backing records have them.
4. Provide descriptive `title` values for accessible image labels.
5. Place the component inside the page's loading scope when the page needs the built-in skeleton behavior.
6. Avoid duplicating image buttons, video tile markup, or lightbox index calculations in the page.

The component is read-only. Uploading, deleting, ordering, authorization, and media URL generation must happen outside the strip.

## Dependency and Runtime Flow

The frontend application consumes the component from the OpenFrame frontend core package. At runtime, the component assembles the package's image, video, button, modal, loading, sizing, and class-name utilities.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend apps/web"] --> Package["openframe-frontend-core 0.0.977"]
    Package --> Strip["MediaGalleryStrip"]
    Strip --> Image["Image shim"]
    Strip --> Video["Video feature"]
    Strip --> Modal["Image gallery modal"]
    Strip --> Loading["Loading scope and skeleton"]
```

No network request or persistence operation is initiated by the strip itself. Media URLs and item metadata are fully supplied by the caller.

## Edge Cases and Maintenance Notes

- **Unknown media types:** Any value other than `video` or `demo` is treated as an image. Adding a new clip type requires updating the classification rule.
- **Duplicate or missing identifiers:** React keys use `id` when truthy and otherwise fall back to the item index. Stable identifiers are preferred for changing lists.
- **Missing titles:** The component remains usable, but generated labels are less descriptive.
- **Video-only content:** The strip renders clips and does not mount the image modal.
- **Image-only content:** Every image is a button and the modal list has the same order as the visible image tiles.
- **Mixed content:** Lightbox indexes are based on image rank, not the original mixed-media index.
- **Optional media sections:** A parent page can omit the strip while its media is absent; when rendered inside a loading scope with no items, the strip itself displays its skeleton.
- **Client-side behavior:** The source is a client component because it owns interactive gallery state with React `useState`.

## Summary

The Shared Media Gallery Strip is the single reusable surface for compact media presentation on OpenFrame detail pages. It standardizes a horizontal `240px` by `200px` tile layout, separates inline video playback from image lightbox interaction, preserves keyboard access for images, and prevents loading layout shifts with a matching skeleton. Its only application-level input is the ordered media collection, which keeps data retrieval and media lifecycle concerns outside the presentation component.

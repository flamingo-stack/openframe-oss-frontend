# Media Gallery Strip

The Media Gallery Strip is a reusable, read-only React component from the OpenFrame Frontend Core library. It presents a horizontal, scrollable collection of image and video media in a consistent set of tiles. Images open in an image-gallery lightbox, while video and demo media play inline.

The component is consumed by applications in the OpenFrame OSS Frontend repository through the `@flamingo-stack/openframe-frontend-core` artifact. The pinned dependency is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Source And Ownership

- **Library:** OpenFrame OSS Library
- **Source file:** [`media-gallery-strip.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/media-gallery-strip.tsx)
- **Package area:** `openframe-frontend-core`
- **Runtime surface:** Client-side React component
- **Primary responsibility:** Render mixed media as a consistent strip and coordinate image-lightbox state

The Media Gallery Strip centralizes presentation previously implemented separately in product-release and “What I Shipped” detail pages. It also fixes the indexing problem that occurs when video clips appear between images: the lightbox index is calculated among image items only.

## Responsibilities And Boundaries

### Responsibilities

The component:

- Accepts an ordered list of media records.
- Classifies `video` and `demo` records as inline clips.
- Treats every other media type as an image for gallery purposes.
- Renders a horizontally scrollable strip of fixed-size tiles.
- Makes image tiles keyboard-activatable buttons.
- Opens the image lightbox at the selected image's image-only position.
- Renders a loading skeleton when its loading scope is active and no media has been read.
- Returns no content when a loaded record has no media.

### Non-Responsibilities

The component does not:

- Fetch media records.
- Upload or transform media.
- Validate URLs or media-type values.
- Provide a carousel controller or selected-thumbnail state.
- Add interactive controls around video playback; those controls belong to `Video`.
- Define the image lightbox implementation; that behavior belongs to `ImageGalleryModal`.

## Architecture Overview

The component is a presentation boundary between page data and shared media UI. The parent supplies normalized media records. The strip chooses a renderer for each record, while shared library components provide image rendering, video playback, loading behavior, buttons, and the modal.

```mermaid
flowchart LR
    ParentPage["Detail Page"] --> MediaGalleryStrip["Media Gallery Strip"]
    MediaGalleryStrip --> Classification["Media Type Classification"]
    Classification --> ImageTile["Image Tile"]
    Classification --> VideoTile["Video Tile"]
    ImageTile --> NextImage["Image Adapter"]
    ImageTile --> CardButton["Card Button"]
    ImageTile --> GalleryModal["Image Gallery Modal"]
    VideoTile --> VideoPlayer["Inline Video"]
    MediaGalleryStrip --> LoadingScope["Loading Scope"]
    LoadingScope --> StripSkeleton["Strip Skeleton"]
```

### Component Relationships

| Component or value | Role in the Media Gallery Strip |
| --- | --- |
| `MediaGalleryStrip` | Owns rendering, media classification, and lightbox state. |
| `MediaGalleryStripItem` | Describes one media record supplied by the parent. |
| `MediaGalleryStripProps` | Defines the strip input contract. |
| `Image` from the embed image shim | Renders image tiles with fixed dimensions and cover cropping. |
| `Video` | Plays `video` and `demo` items inline using native layout. |
| `ImageGalleryModal` | Displays image-only media in a lightbox. |
| `Button` | Provides a semantic, keyboard-accessible image tile. |
| `useLoadingScope` | Distinguishes unread media from an intentionally empty loaded result. |
| `LoadingItems` and `UnifiedSkeleton` | Render the strip-sized loading placeholder. |
| `IMAGE_FIXED_PX.cover` | Supplies the image width used by each image tile. |
| `cn` | Combines shared utility classes with component-specific classes. |

## Data Contract

### `MediaGalleryStripItem`

Each item has the following shape:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `media_type` | `string` | Yes | Determines whether the item is an inline clip. The values `video` and `demo` render through `Video`; all other values are treated as images. |
| `media_url` | `string` | Yes | Source URL passed to the image adapter, video player, or lightbox. |
| `title` | `string \| null` | No | Used for image alternative text and the image tile's accessible label. |
| `id` | `string` | No | Stable React key when available. The item index is the fallback key. |

### `MediaGalleryStripProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `MediaGalleryStripItem[]` | Yes | Ordered media records to render. |
| `className` | `string` | No | Additional class names applied to the outer strip or skeleton. |

The implementation checks `items` defensively even though the TypeScript contract marks it as required. An empty or missing collection is therefore safe at runtime.

## Layout And Visual Model

The strip uses one shared layout definition for both loaded content and its skeleton:

- The outer strip is full width, horizontally scrollable, and uses a gap of `1.5rem` through the `gap-6` utility.
- Every tile is non-shrinking and measures `240px` wide by `200px` high.
- Tile frames have rounded corners, an ODS border, and an ODS background.
- Image content fills the frame and uses `object-cover`, so the image is cropped to the tile rather than letterboxed.
- The skeleton uses the same tile dimensions, preventing layout shift while media is loading.

```mermaid
flowchart TD
    Strip["Full Width Horizontal Strip"] --> TileA["240 by 200 Image Tile"]
    Strip --> TileB["240 by 200 Video Tile"]
    TileA --> FrameA["Rounded Bordered Frame"]
    TileA --> CoverImage["Cover-Cropped Image"]
    TileB --> FrameB["Rounded Bordered Frame"]
    TileB --> NativeVideo["Native Video Layout"]
```

The layout intentionally does not wrap items. On narrow viewports, users can scroll horizontally to reach later media.

## Rendering And Interaction Flow

The render path has three high-level outcomes:

1. If the loading scope is active and no items are available, render the skeleton.
2. If the component is outside that loading condition and has no items, render nothing.
3. Otherwise, render one tile for each item and mount the lightbox only when at least one image exists.

```mermaid
flowchart TD
    Start["Receive Media Items"] --> LoadingCheck{"Loading Scope Active And Empty?"}
    LoadingCheck -->|"Yes"| Skeleton["Render Strip Skeleton"]
    LoadingCheck -->|"No"| EmptyCheck{"Items Empty?"}
    EmptyCheck -->|"Yes"| NoOutput["Render Nothing"]
    EmptyCheck -->|"No"| MapItems["Map Items In Input Order"]
    MapItems --> TypeCheck{"Media Type Is Video Or Demo?"}
    TypeCheck -->|"Yes"| InlineClip["Render Inline Video Tile"]
    TypeCheck -->|"No"| ImageButton["Render Image Button Tile"]
    ImageButton --> ModalCheck{"Any Gallery Images?"}
    InlineClip --> ModalCheck
    ModalCheck -->|"Yes"| MountModal["Mount Image Gallery Modal"]
    ModalCheck -->|"No"| Complete["Complete"]
    MountModal --> Complete
```

### Image Tile Interaction

An image tile is rendered as a real button rather than a clickable non-semantic container. Its behavior is:

1. Determine the number of image items before the clicked item.
2. Store that count as `galleryIndex`.
3. Set `galleryOpen` to `true`.
4. Pass the image-only URL list and the stored index to `ImageGalleryModal`.
5. Close the modal through the modal's `onClose` callback.

The index calculation is important because clips are present in the source item array but absent from `galleryImages`. For example, in the sequence image, video, image, the second image opens at lightbox index `1`, not source-array index `2`.

```mermaid
sequenceDiagram
    participant User as User
    participant Strip as Media Gallery Strip
    participant Modal as Image Gallery Modal
    User->>Strip: Activate image tile
    Strip->>Strip: Count earlier image items
    Strip->>Strip: Store image-only index
    Strip->>Modal: Open with image URLs and index
    Modal-->>User: Display selected image
    User->>Modal: Close gallery
    Modal-->>Strip: Invoke onClose
    Strip->>Strip: Set gallery open to false
```

### Video Tile Interaction

Video and demo items remain plain container tiles. The `Video` component owns playback controls and media interaction. The strip does not add a button around these tiles, avoiding a nested or competing interaction model.

## Loading Behavior

The loading behavior distinguishes an unread media field from a deliberately empty media field:

- When `useLoadingScope()` is truthy and `items` has no entries, the component renders `MediaGalleryStripSkeleton`.
- The skeleton defaults to `MEDIA_GALLERY_STRIP_SKELETON_COUNT`, which is `4`.
- Each placeholder is a `240px` by `200px` `UnifiedSkeleton` with `data-loading-item`.
- The skeleton uses `overflow-hidden` so its placeholders do not expose a horizontal scrollbar during loading.
- When loaded data is empty outside the loading condition, the component returns `null`.
- When the loading scope contains actual items, those items are rendered normally rather than replaced by placeholders.

This allows a page to decide whether an optional media field should appear in its loading layout without making the gallery itself guess whether an empty result is still pending.

## Accessibility Behavior

The component includes several accessibility-oriented decisions:

- Image tiles use semantic buttons and can be reached and activated with keyboard focus, Enter, or Space.
- Each image button receives an `aria-label` in the form `Open {title} in gallery`; when no title exists, it falls back to a numbered media label.
- Each image receives alternative text from `title`, with a numbered `Media {position}` fallback.
- Video tiles are not wrapped in an additional button because `Video` owns its controls.
- The loading skeleton is marked `aria-hidden`, preventing placeholder content from being announced as media.

Consumers should provide meaningful `title` values whenever possible. The fallback labels preserve orientation but are less descriptive.

## State Model

The component has two local state values:

| State | Initial value | Meaning |
| --- | --- | --- |
| `galleryOpen` | `false` | Whether the image lightbox is visible. |
| `galleryIndex` | `0` | The selected image's rank in the image-only list. |

There is no local state for video playback, scroll position, item selection, or media loading. Those concerns remain with the corresponding shared components or the browser.

## Dependency And Runtime Context

The Media Gallery Strip is supplied by the OpenFrame OSS Library and consumed by the OpenFrame OSS Frontend application. It is a client component because it uses React state and the loading-scope hook.

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame Frontend Core"]
    CorePackage --> GalleryModule["Media Gallery Strip"]
    GalleryModule --> ReactState["React useState"]
    GalleryModule --> SharedMedia["Shared Image And Video UI"]
    GalleryModule --> LoadingPrimitives["Shared Loading UI"]
```

The broader repository ecosystem also identifies `async_nats` and `openframe_common` as upstream dependencies of the application, but neither is used directly by this presentation component. The Media Gallery Strip is a frontend-core concern and does not perform messaging, persistence, or network fetching itself.

## Usage Guidance

A parent should pass records in the order in which they should appear to the user. A typical integration pattern is:

```tsx
<MediaGalleryStrip items={mediaItems} className="mt-6" />
```

The example assumes `mediaItems` is already normalized to `MediaGalleryStripItem[]`. The component does not convert API-specific field names, so mapping belongs in the page, hook, or view-model layer.

### Recommended Input Practices

- Supply a stable `id` for records that may be reordered or updated.
- Supply a descriptive `title` for every image.
- Use `media_type: 'video'` or `media_type: 'demo'` only for records intended for inline playback.
- Keep `media_url` suitable for the consuming image or video component.
- Preserve the desired display order in `items`.
- Use `className` for placement and surrounding spacing rather than changing the tile contract.

## Edge Cases And Expected Outcomes

| Condition | Result |
| --- | --- |
| `items` is empty while a loading scope is active | Four skeleton tiles are displayed by default. |
| `items` is empty after loading | No markup is returned. |
| Only video or demo items are supplied | Video tiles render, and no image modal is mounted. |
| Only image items are supplied | Image buttons render, and the modal receives all image URLs. |
| Mixed image and clip items are supplied | Images open in image-only order; clips play inline. |
| An item has no `id` | Its array index is used as the React key. |
| An image has no `title` | Numbered accessible label and alternative text are used. |
| `media_type` is an unrecognized value | It is treated as a still image. |
| `className` is omitted | The base strip or skeleton classes are used without an extra class suffix. |

## Maintenance Considerations

When changing this component, preserve the relationship between the rendered tile order and the lightbox image order. Any change that adds a new inline media type must update `isGalleryImage`; otherwise the new type will be treated as an image and may receive an incorrect renderer.

Keep `STRIP_CLASS`, `TILE_BOX_CLASS`, and `TILE_SIZE_CLASS` aligned between loaded and loading states. Changing only the loaded tile dimensions causes layout shift and makes the loading placeholder inaccurate.

Changes to the image source behavior should consider the current `unoptimized` setting. The component deliberately passes the media URL directly through the image adapter, so optimization, authentication, proxying, or URL rewriting should be handled by the adapter or by the caller's prepared URL rather than silently assumed here.

## Related Source Components

The following dependencies are imported directly by the source file and are the authoritative implementation locations for their respective concerns:

- [`Image` embed shim](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-image.tsx) for image rendering integration.
- [`Video`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/video.tsx) for inline clip playback.
- [`ImageGalleryModal`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/image-gallery-modal.tsx) for image lightbox behavior.
- [`LoadingItems` and `useLoadingScope`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/loading-scope.tsx) for loading-scope coordination.
- [`UnifiedSkeleton`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/loading/unified-skeleton.tsx) for placeholder rendering.
- [`Button`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/button.tsx) for semantic image-tile interaction.

These links point to verified source files in the OpenFrame OSS Library, where the imported implementations live.

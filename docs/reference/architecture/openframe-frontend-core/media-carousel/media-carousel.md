# Media Carousel

The Media Carousel is a reusable, client-side single-viewport viewer for image, file-video, and YouTube media. It is published by the OpenFrame frontend core library and consumed by the OpenFrame web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The component presents one media item at a time, supports dot-based selection, optional hover navigation arrows, keyboard navigation, and horizontal touch swipes. It also provides fixed aspect-ratio layout, image loading feedback, broken-image recovery, optional image URL transformation, and first-slide loading priority.

**Library source:** [`media-carousel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/media-carousel.tsx)

## Module Scope

The Media Carousel module contains two public identities:

| Identity | Role |
| --- | --- |
| `MediaCarousel` | Memoized React component that renders the viewport, media content, controls, and pagination. |
| `MediaCarouselProps` | Public configuration contract for media data, layout, navigation, loading, and URL transformation. |

The module does not fetch media, upload files, persist the selected slide, or manage video playback directly. It delegates video behavior to the shared `Video` component and expects callers to provide an already assembled `MediaItem[]` collection.

## Architecture Overview

The component is a presentation layer around a small amount of local interaction state. Images are rendered through the library image shim, while both `video` and `youtube` items are routed through the shared `Video` implementation.

```mermaid
flowchart TD
    Consumer["OpenFrame Web Consumer"] --> Props["MediaCarouselProps"]
    Props --> Carousel["MediaCarousel"]
    Carousel --> State["Selection And Loading State"]
    Carousel --> Viewport["Fixed Aspect-Ratio Viewport"]
    Viewport --> ImagePath["Image Rendering Path"]
    Viewport --> VideoPath["Video Rendering Path"]
    ImagePath --> ImageShim["Image Shim"]
    ImagePath --> Skeleton["Unified Skeleton"]
    ImagePath --> Failure["Unavailable Image Fallback"]
    VideoPath --> Video["Shared Video Component"]
    Video --> YouTube["YouTube Facade"]
    Video --> FilePlayer["File Video Player"]
    Carousel --> Controls["Arrows And Dot Buttons"]
```

### Package Boundary

The implementation belongs to `openframe-oss-lib`, not to application-specific code. The frontend application consumes it from the pinned package artifact `@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    App["OpenFrame Web App"] --> Package["openframe-frontend-core 0.0.977"]
    Package --> Component["Media Carousel"]
    Component --> Shared["Shared Media And UI Primitives"]
    Shared --> Browser["Browser Image, Keyboard, And Touch APIs"]
```

## Public Contract

### MediaCarouselProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `media` | `MediaItem[]` | Required | Ordered collection of slides. An empty collection renders nothing. |
| `className` | `string` | None | Additional class names applied to the outer carousel wrapper. |
| `aspectRatio` | `'16/9' \| '4/3' \| '3/2' \| '1/1'` | `'16/9'` | Selects the viewport aspect-ratio utility class. |
| `showArrows` | `boolean` | `true` | Enables hover-revealed previous and next buttons when more than one item exists. |
| `objectFit` | `'contain' \| 'cover'` | `'contain'` | Controls how image content fits its viewport. |
| `posterPriority` | `boolean` | `false` | Gives the first slide's image or video poster eager/priority loading behavior. |
| `transformImageSrc` | `(url: string) => string` | None | Rewrites image URLs and derived image posters. It does not rewrite video URLs. |
| `reserveDotRow` | `boolean` | `false` | Reserves a 24-pixel pagination row even when there is one slide. |

### MediaItem

`MediaItem` is supplied by the media-carousel utility contract:

```typescript
interface MediaItem {
  id?: string;
  type: 'image' | 'video' | 'youtube';
  src: string;
  alt?: string;
  title?: string;
  caption?: string;
  poster?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  duration?: number;
}
```

Only `type` and `src` affect the carousel's primary rendering decision. The current implementation uses `alt` for accessible image text and video titles, `poster` for video posters, and ignores the other optional metadata at this layer.

## Rendering Model

### Image Slides

Image slides follow this sequence:

1. Trim the supplied `src`.
2. If the resulting URL is empty, render a no-URL message.
3. If the raw URL has previously failed, render an unavailable-image state with an external `Open link` action.
4. Otherwise, render a skeleton until the exact raw URL reports `onLoad`.
5. Render the image with the configured object fit, full-slot responsive sizing, and optional eager loading.

The loaded state is keyed by the raw URL rather than by a shared boolean. This prevents a late load event from a previous slide from revealing the image currently occupying the viewport.

```mermaid
flowchart TD
    Start["Image Slide Selected"] --> Trim["Trim Raw Source"]
    Trim --> HasUrl{{"Has Image URL?"}}
    HasUrl -->|"No"| NoUrl["Render No URL Message"]
    HasUrl -->|"Yes"| Failed{{"Previously Failed?"}}
    Failed -->|"Yes"| Unavailable["Render Unavailable State And Link"]
    Failed -->|"No"| Loading["Render Skeleton And Hidden Image"]
    Loading --> Loaded{{"Image Load Succeeds?"}}
    Loaded -->|"Yes"| Visible["Reveal Image"]
    Loaded -->|"No"| Record["Record Failed Raw URL"]
    Record --> Unavailable
```

`transformImageSrc` is applied only to the URL passed to the image shim. Failure tracking remains keyed by the original trimmed URL, so a caller can change delivery hosts without changing the identity of the failed resource within the current component instance.

### Video And YouTube Slides

Both `video` and `youtube` item types use the shared `Video` component. The carousel deliberately does not inspect URLs to distinguish YouTube from file video. The shared component owns kind resolution, near-viewport mounting, poster display, YouTube facade behavior, and file-player behavior.

The carousel passes `layout="fill"`, `muted`, the optional transformed poster, an accessible title fallback, and first-slide priority. Video URLs are passed through unchanged.

```mermaid
flowchart TD
    Selected["Video Or YouTube Item"] --> SharedVideo["Shared Video Component"]
    SharedVideo --> NearViewport{{"Near Viewport?"}}
    NearViewport -->|"No"| Poster["Poster Placeholder"]
    NearViewport -->|"Yes"| Resolve["Resolve Media Kind"]
    Resolve --> YouTubeKind{{"YouTube Kind?"}}
    YouTubeKind -->|"Yes"| Facade["Lite YouTube Facade"]
    YouTubeKind -->|"No"| File["File Player Or Mux Playback"]
```

## Interaction And Navigation

### Selection State

The component stores a requested index beginning at zero. The rendered index is derived from that request and the current `media.length`:

- If the collection is empty, the component returns `null`.
- If the collection shrinks while the selected index is out of range, rendering clamps to the last available item immediately.
- The requested index is not corrected by an effect, avoiding an intermediate out-of-range paint.
- Navigation callbacks step from the clamped position, so a stale request cannot cause navigation to begin from an invisible slide.

### Arrow Controls

When `showArrows` is enabled and there is more than one item, previous and next buttons are positioned over the viewport. They are visually revealed on hover and expose `Previous media` and `Next media` accessible names.

The next operation wraps from the final item to the first. The previous operation wraps from the first item to the final item.

### Dot Pagination

Dots are grouped below the viewport. Each dot has a 24-pixel hit target and an 8-pixel visual dot. The active dot uses the platform accent color and exposes `aria-current="true"`.

The dots are intentionally ordinary grouped buttons rather than a tablist. The component uses the carousel viewport's arrow-key model for keyboard navigation and uses dot buttons for direct selection.

`reserveDotRow` keeps the six-unit row in the layout for single-slide collections. This is useful when a parent replaces one media set with another and should not shift surrounding content.

### Keyboard Navigation

The viewport becomes focusable only when there are multiple slides. While focused:

- `ArrowLeft` selects the previous slide.
- `ArrowRight` selects the next slide.
- The default browser action is prevented for those keys.

The viewport exposes a region label describing the arrow-key interaction. A one-slide carousel does not receive the carousel role or keyboard handler.

### Touch Navigation

Touch handling records the horizontal start and end coordinates. A movement of more than 50 pixels selects the corresponding neighboring slide. Explicit `null` checks preserve valid swipes that begin or end at horizontal coordinate zero.

```mermaid
sequenceDiagram
    participant User
    participant Viewport
    participant Carousel
    participant Content
    User->>Viewport: Touch start
    Viewport->>Carousel: Store start X coordinate
    User->>Viewport: Touch move
    Viewport->>Carousel: Store latest X coordinate
    User->>Viewport: Touch end
    Carousel->>Carousel: Compare distance with 50 pixel threshold
    alt Left swipe
        Carousel->>Content: Select next slide
    else Right swipe
        Carousel->>Content: Select previous slide
    else Short movement
        Carousel->>Content: Keep current slide
    end
```

## Layout And Loading Behavior

The outer wrapper uses a vertical layout with spacing between the viewport and the pagination row. The viewport has:

- Full available width.
- A fixed aspect ratio selected by `aspectRatio`.
- Rounded corners and a semantic border.
- A semantic background surface.
- The media-frame shadow token.
- Overflow clipping so media and controls remain inside the frame.

Images use `IMAGE_SLOT.full` for responsive sizing and fixed fallback dimensions of 1428 by 802. They are marked `unoptimized`, allowing the supplied image URL to be used directly by the image shim. The first image can be loaded eagerly when `posterPriority` is enabled; other images use lazy loading.

Video posters receive the equivalent first-slide priority through the shared `Video` component. The carousel itself does not control playback, pause, or resume behavior when slides change.

## Error And Empty States

The component has several defensive paths:

| Condition | Result |
| --- | --- |
| `media` is empty | Returns `null`; no wrapper is rendered. |
| Current item cannot be resolved | Returns `null` as an additional safety guard. |
| Image source is blank after trimming | Shows `No image URL for this slide.` |
| Image load fails | Records the raw URL and shows an unavailable state. |
| Failed image has a URL | Provides an external link with `noopener noreferrer`. |
| Video source is missing | The shared `Video` component determines its empty-source behavior. |

Failure tracking is local to the component instance and stores raw URL keys. Re-rendering with a different media collection does not automatically clear the failure map.

## Accessibility Model

The component includes the following accessibility behavior:

- Image `alt` text comes from `item.alt`, with a positional fallback.
- Video titles come from `item.alt`, with a positional fallback.
- The multi-slide viewport is a labeled region.
- Arrow buttons have explicit previous and next labels.
- Dot buttons have explicit slide labels.
- The active dot uses `aria-current`.
- Loading skeletons are hidden from assistive technology.
- Broken-image recovery exposes a readable message and a usable external link.

The component does not implement a full roving-tabindex carousel pattern. Focus moves to the viewport and its controls according to normal browser focus order, while arrow-key handling is enabled only on the focused viewport.

## Component Interaction Summary

```mermaid
flowchart LR
    Input["MediaItem Array"] --> Resolver["Current Item Resolver"]
    Resolver --> Renderer["Media Type Renderer"]
    Renderer -->|"image"| ImageState["Image Load And Failure State"]
    Renderer -->|"video"| VideoState["Shared Video Lifecycle"]
    Renderer -->|"youtube"| VideoState
    UserInput["Arrow, Dot, Or Swipe Input"] --> Navigation["Navigation Callbacks"]
    Navigation --> Index["Requested And Clamped Index"]
    Index --> Resolver
    ImageState --> Viewport["Viewport"]
    VideoState --> Viewport
```

## Usage Pattern

A caller supplies media items and chooses only the presentation options relevant to its surface. The component handles navigation and media rendering internally.

```tsx
<MediaCarousel
  media={mediaItems}
  aspectRatio="16/9"
  objectFit="cover"
  posterPriority
  transformImageSrc={rewriteImageUrl}
  reserveDotRow
/>
```

Use `transformImageSrc` for image delivery concerns such as host rewrites or mixed-content avoidance. Do not use it as a video URL adapter: video and YouTube sources are intentionally passed to `Video` unchanged.

## Design And Maintenance Notes

- Keep URL-kind detection in the shared `Video` component rather than adding a second detection fork to the carousel.
- Preserve URL-keyed image loading state; a single boolean can reveal a new slide before its own image has loaded.
- Keep clamping derived from the current collection length so collection shrinkage cannot paint an invalid frame.
- Preserve explicit `null` checks in touch handling because zero is a valid client coordinate.
- Treat the pagination row as a grouped control surface, not a tablist, unless the interaction model is intentionally redesigned.
- Keep the 24-pixel dot hit target even though the visual dot is smaller.
- When changing the loading strategy, consider the first visible image's largest-contentful-paint role and the shared `Video` component's near-viewport behavior.
- When adding media types, update the `MediaItem` contract and the primary rendering switch together.

## Module Boundary And Dependencies

The Media Carousel depends on shared library primitives for:

- Media item shape and carousel utility types.
- Image sizing through `IMAGE_SLOT.full`.
- Image and link embedding shims.
- Shared video routing and playback.
- Unified loading skeletons.
- Common button styling and behavior.
- Generated image-unavailable iconography.
- Class-name composition.

It has no direct API, GraphQL, NATS, storage, or routing dependency. Data retrieval and media conversion belong to the consuming feature or application layer.

## Verification Checklist

When modifying or integrating the Media Carousel, verify:

1. Empty media renders no layout residue.
2. One slide renders media correctly and hides navigation arrows and dots unless the dot row is reserved.
3. Multiple slides support arrows, dots, keyboard arrows, and swipes.
4. A shrinking media collection never displays an out-of-range slide.
5. A late image load from a previous slide cannot reveal the current slide prematurely.
6. Blank and failed image URLs render the intended fallback states.
7. YouTube and file-video items both remain delegated to the shared `Video` component.
8. The first image or video poster honors `posterPriority`.
9. Image URL transformation does not alter video URLs.
10. Focus and accessible labels remain present for all interactive controls.

# Utils Media Carousel Utils Stub

The Utils Media Carousel Utils Stub module defines the small, shared media-item contract and accessor functions used by carousel-oriented UI code. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by OpenFrame frontend applications.

The module is intentionally lightweight: it does not fetch media, validate URLs, manage carousel state, render controls, or transform media records. Instead, it gives consumers a stable way to describe an image or video-like item and to retrieve the values a carousel renderer needs.

## Module Role

The Utils Media Carousel Utils Stub module sits between media-item producers and presentation components. Producers create objects that satisfy `MediaItem`; presentation code reads those objects through the accessor functions rather than depending on the object layout directly.

```mermaid
flowchart LR
    Producer["Media Item Producer"] --> Contract["MediaItem Contract"]
    Contract --> Accessors["Media Accessors"]
    Accessors --> Carousel["Carousel Presentation"]
    Carousel --> Browser["Browser Media Elements"]
```

The module contains four public definitions:

| Definition | Kind | Responsibility |
| --- | --- | --- |
| `MediaItem` | TypeScript interface | Describes one image, hosted video, or YouTube item. |
| `getMediaType` | Function | Returns the item's media discriminator. |
| `getMediaSrc` | Function | Returns the item's primary source string. |
| `getMediaPoster` | Function | Returns an optional video poster. |

## Source And Ownership

The implementation is part of the OpenFrame OSS Library rather than application-local code:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Source file: [media-carousel-utils-stub.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/media-carousel-utils-stub.ts)

In the frontend repository, this module is therefore an upstream library capability. Changes to the interface or accessors should be coordinated with the library version consumed by the application.

## Architecture Overview

The module has no internal subcomponents or mutable state. Its architecture is a direct contract-and-accessor design:

```mermaid
flowchart TD
    Input["Media Item Object"] --> Type["getMediaType"]
    Input --> Source["getMediaSrc"]
    Input --> Poster["getMediaPoster"]
    Type --> Renderer["Renderer Decisions"]
    Source --> Renderer
    Poster --> Renderer
    Renderer --> Image["Image Rendering"]
    Renderer --> Video["Video Rendering"]
    Renderer --> YouTube["YouTube Rendering"]
```

The accessors are deliberately transparent. They do not normalize fields, infer a type from a file extension, generate a poster, or rewrite the source URL. Those responsibilities remain with the caller or with other media-specific modules.

## MediaItem Contract

`MediaItem` is the canonical shape for one carousel entry:

```typescript
export interface MediaItem {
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

### Required Fields

- `type` identifies the presentation family. The allowed values are `image`, `video`, and `youtube`.
- `src` contains the primary source string. Its interpretation depends on `type` and on the consumer that renders the item.

### Optional Fields

- `id` is an optional stable key for callers that need an external identity. The implementation comment notes that the carousel itself keys slides by index, so converters may omit this field.
- `alt` supplies alternative text for accessible image or thumbnail presentation.
- `title` supplies a display title when the consumer supports one.
- `caption` supplies descriptive text associated with the item.
- `poster` supplies a poster image, primarily for video playback.
- `thumbnail` supplies a preview image distinct from the primary source.
- `width` and `height` provide optional intrinsic dimensions.
- `duration` provides optional video duration information.

The interface does not require every optional field to be populated for every media type. Consumers should apply type-specific behavior instead of assuming that, for example, `poster` or `duration` exists on an image.

## Accessor Functions

### getMediaType

`getMediaType(item)` returns the exact `type` field from a `MediaItem`.

```typescript
const kind = getMediaType(item);

if (kind === 'image') {
  // Render an image-oriented surface.
} else if (kind === 'video') {
  // Render a file-video surface.
} else {
  // Render a YouTube-oriented surface.
}
```

The return type is the same literal union as the interface discriminator. No inference or conversion occurs.

### getMediaSrc

`getMediaSrc(item)` returns the exact `src` field from a `MediaItem`.

```typescript
const source = getMediaSrc(item);
```

The function does not check whether the source is absolute, same-origin, authenticated, playable, or a valid YouTube URL. URL policy and playback handling belong to the consuming layer.

### getMediaPoster

`getMediaPoster(item)` returns `item.poster`, or `undefined` when no poster is present.

```typescript
const poster = getMediaPoster(item);

if (poster) {
  // Pass the poster to a video surface or preview component.
}
```

Although the field is documented for videos, the accessor does not enforce that restriction. It simply exposes the optional value supplied by the caller.

## Data Flow

A typical rendering path uses the three accessors to translate one contract object into renderer inputs:

```mermaid
sequenceDiagram
    participant Producer as Producer
    participant Adapter as Media Accessors
    participant Surface as Carousel Surface
    Producer->>Adapter: Provide MediaItem
    Surface->>Adapter: Read getMediaType(item)
    Adapter-->>Surface: Return image, video, or youtube
    Surface->>Adapter: Read getMediaSrc(item)
    Adapter-->>Surface: Return source string
    Surface->>Adapter: Read getMediaPoster(item)
    Adapter-->>Surface: Return poster or undefined
    Surface->>Surface: Select type-specific presentation
```

The accessors are synchronous and deterministic. For a given object, each function returns the corresponding property without I/O or side effects.

## Rendering Decision Flow

The module supplies enough information for a caller to select a media renderer, but it does not make that decision itself:

```mermaid
flowchart TD
    Start["Receive MediaItem"] --> ReadType["Read media type"]
    ReadType --> IsImage{"image?"}
    IsImage -->|"yes"| ImageSurface["Use image surface"]
    IsImage -->|"no"| IsVideo{"video?"}
    IsVideo -->|"yes"| VideoSurface["Use video surface and optional poster"]
    IsVideo -->|"no"| YouTubeSurface["Use YouTube surface"]
    ImageSurface --> ReadSource["Read source"]
    VideoSurface --> ReadSource
    YouTubeSurface --> ReadSource
    ReadSource --> Display["Display current slide"]
```

The final branch is safe because the interface restricts `type` to three literal values. Runtime callers using untyped data should still validate or map external payloads before constructing a `MediaItem`.

## Integration Boundaries

### Media Producers

Media producers are responsible for mapping source records into the contract. They should decide:

- Which media type applies.
- Which source URL or identifier belongs in `src`.
- Whether a preview belongs in `thumbnail`.
- Whether a video poster belongs in `poster`.
- Which human-readable metadata belongs in `alt`, `title`, and `caption`.
- Whether dimensions and duration are available and trustworthy.

The module does not contain a converter for vendor, profile, category, or other domain records.

### Carousel Presentation

A carousel or gallery component is responsible for:

- Ordering items.
- Tracking the active slide.
- Choosing keys and handling duplicate or missing `id` values.
- Rendering navigation and interaction controls.
- Applying responsive sizing and accessibility behavior.
- Selecting an image, file-video, or YouTube implementation.

The `MediaCarousel` component in the upstream library is the likely presentation counterpart in the module tree, but this utility file itself has no import or rendering dependency on that component.

### Media Type Utilities

The module tree also contains broader media-type utilities. Those utilities may classify, partition, or validate media records, whereas this module only exposes the already-selected `MediaItem.type`. They should not be treated as implicit dependencies of these accessors without checking the consuming source.

## Behavioral Properties

| Property | Behavior |
| --- | --- |
| Purity | Each function reads one property and returns it. |
| Synchrony | Calls complete immediately without promises or callbacks. |
| Side effects | None. The functions do not mutate the item or global state. |
| Error handling | No explicit errors are raised by the implementation. |
| Type enforcement | Compile-time enforcement comes from the `MediaItem` interface and literal union. |
| URL handling | No URL parsing, rewriting, authorization, or safety checks are performed. |
| Media probing | No network request or browser media inspection is performed. |
| Fallback behavior | `getMediaPoster` returns `undefined` when `poster` is absent. |

## Example Usage

The following example shows the intended adapter role without coupling the caller to direct property access:

```typescript
import {
  getMediaPoster,
  getMediaSrc,
  getMediaType,
  type MediaItem,
} from '@flamingo-stack/openframe-frontend-core';

function renderMediaItem(item: MediaItem) {
  const type = getMediaType(item);
  const src = getMediaSrc(item);
  const poster = getMediaPoster(item);

  return {
    type,
    src,
    poster,
    label: item.alt ?? item.title ?? 'Media item',
  };
}
```

The example intentionally leaves actual rendering to the caller. A renderer can use the returned discriminator to select its implementation and can pass the optional poster only where supported.

## Testing Considerations

Tests for this module can remain small because the implementation is intentionally direct. Useful cases include:

1. An image item returns `image` from `getMediaType`.
2. A video item returns `video` from `getMediaType`.
3. A YouTube item returns `youtube` from `getMediaType`.
4. `getMediaSrc` preserves the exact source string, including query parameters or fragments.
5. `getMediaPoster` returns the supplied poster.
6. `getMediaPoster` returns `undefined` when the field is omitted.
7. Optional metadata does not affect any accessor result.

Integration tests belong to the consuming carousel or media renderer. They should cover keyboard navigation, focus behavior, poster fallback, source loading failures, responsive layout, and accessibility semantics because those behaviors are outside this utility module.

## Maintenance Guidance

When extending this contract, preserve the separation between data description and presentation behavior:

- Add fields only when multiple consumers need a shared representation.
- Keep accessors transparent unless normalization is explicitly part of the contract.
- Avoid adding network access, browser-only behavior, or carousel state here.
- Update downstream renderers when adding a new `type` value; the current union has three supported values.
- Treat `id` as optional because existing converters may rely on index-based slide keys.
- Keep `poster` optional and preserve the `undefined` result for missing values.
- Coordinate public API changes with the OpenFrame OSS Library release consumed by this repository.

## Summary

Utils Media Carousel Utils Stub is a deliberately minimal compatibility layer. `MediaItem` describes the data required by media-oriented presentation code, while `getMediaType`, `getMediaSrc`, and `getMediaPoster` provide stable, side-effect-free access to the fields most renderers need. All media loading, URL policy, type-specific rendering, carousel interaction, and validation remain responsibilities of the surrounding application and upstream UI components.

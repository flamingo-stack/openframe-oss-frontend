# Media Types

The Media Types module defines the shared `Media` contract used to describe image and video assets across the OpenFrame frontend. It is a small, dependency-owned type module: the interface is implemented in the OpenFrame OSS Library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` package.

The contract keeps asset identity, source URLs, descriptive metadata, presentation dimensions, and video-specific metadata in one shape. Components can therefore render media without coupling themselves to a particular storage provider or content-management system.

## Module Scope

The module contains one core component:

- `Media` — a TypeScript interface for image and video asset metadata.

The source implementation is maintained in the [OpenFrame OSS Library media type definition](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/media.ts).

## Architecture Overview

Media Types belongs to the shared frontend type layer rather than to a rendering component. The application imports the contract from the published frontend-core dependency, then passes typed values to image, video, gallery, card, or attachment renderers.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Core["openframe-frontend-core Package"]
    Core --> Media["Media Interface"]
    Media --> ImageRenderer["Image Renderer"]
    Media --> VideoRenderer["Video Renderer"]
    Media --> GalleryRenderer["Gallery or Card Renderer"]
```

This module does not fetch assets, validate URLs, upload files, select a media provider, or render DOM elements. Those responsibilities remain with the surrounding application and component layers.

## Dependency And Ownership Model

The repository consumes the `@flamingo-stack/openframe-frontend-core` npm artifact from the OpenFrame OSS Library. The `Media` definition is owned by that library and is assembled into the frontend application through the package boundary.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Package["@flamingo-stack/openframe-frontend-core"]
    Package --> Contract["Media Contract"]
    Contract --> Frontend["OpenFrame OSS Frontend"]
    Frontend --> Consumers["Typed Media Consumers"]
```

The repository ecosystem records the dependency at the preview package URL `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. Changes to the upstream interface can therefore affect every application component that imports or structurally implements `Media`.

## The Media Interface

`Media` describes a single asset:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the asset. |
| `type` | `'image' \| 'video'` | Yes | Selects the media category and the expected rendering path. |
| `src` | `string` | Yes | Primary source URL or source reference used to load the asset. |
| `alt` | `string` | No | Alternative text for accessible image presentation. |
| `title` | `string` | No | Optional display or semantic title. |
| `caption` | `string` | No | Optional explanatory text associated with the asset. |
| `poster` | `string` | No | Poster image URL for video presentation. |
| `thumbnail` | `string` | No | Smaller preview or listing image URL. |
| `width` | `number` | No | Intrinsic or intended width. |
| `height` | `number` | No | Intrinsic or intended height. |
| `duration` | `number` | No | Video duration; the source marks this as video-specific. |

The interface uses a discriminating `type` value, but the remaining optional properties are not expressed as separate image and video variants. Consumers should use `type` before deciding whether to read `poster` or `duration`.

## Data Flow

The normal flow is metadata-oriented. A producer creates or receives a `Media` object, a consumer selects a renderer from `type`, and the renderer uses the available URLs and presentation metadata.

```mermaid
flowchart TD
    Source["Content or API Source"] --> Record["Media Record"]
    Record --> TypeCheck{{"Media Type"}}
    TypeCheck -->|"image"| Image["Image Presentation"]
    TypeCheck -->|"video"| Video["Video Presentation"]
    Record --> Metadata["Alt, Title, Caption, Dimensions"]
    Record --> Preview["Thumbnail or Poster"]
    Metadata --> Image
    Metadata --> Video
    Preview --> Image
    Preview --> Video
```

The interface is intentionally transport-neutral. `src`, `thumbnail`, and `poster` are strings, so the module does not prescribe whether the values point to a public URL, an authenticated proxy, a CDN, or another application-specific asset route.

## Component Interaction

A renderer should treat `id` and `type` as the minimum identity and dispatch information. Optional fields should be applied progressively so that a record containing only the required properties remains valid.

```mermaid
sequenceDiagram
    participant Producer as Media Producer
    participant Consumer as Typed Consumer
    participant Renderer as Media Renderer
    Producer->>Consumer: Provide Media record
    Consumer->>Consumer: Read type and required fields
    alt image record
        Consumer->>Renderer: Render src with optional alt and dimensions
    else video record
        Consumer->>Renderer: Render src with optional poster and duration
    end
    Renderer-->>Consumer: Present asset and available metadata
```

## Usage Pattern

A consumer can import the shared contract and construct a minimal image or video record. The examples show the shape of the contract; they do not prescribe a particular application component or URL strategy.

```typescript
import type { Media } from '@flamingo-stack/openframe-frontend-core'

const image: Media = {
  id: 'asset-image-1',
  type: 'image',
  src: 'https://cdn.example.test/assets/image-1.webp',
  alt: 'Example asset',
  width: 1200,
  height: 800,
}

const video: Media = {
  id: 'asset-video-1',
  type: 'video',
  src: 'https://cdn.example.test/assets/video-1.mp4',
  poster: 'https://cdn.example.test/assets/video-1-poster.webp',
  duration: 42,
}
```

A type-aware renderer can branch on `type` while preserving the shared metadata shape:

```typescript
function describeMedia(media: Media): string {
  if (media.type === 'video') {
    return media.duration === undefined
      ? 'Video with unknown duration'
      : `Video lasting ${media.duration} seconds`
  }

  return media.alt ?? 'Image without alternative text'
}
```

## Validation And Accessibility Considerations

`Media` is a compile-time contract only. It does not validate that:

- `id` values are unique;
- `src`, `poster`, or `thumbnail` values are reachable or safe;
- `width`, `height`, or `duration` are positive;
- `duration` is expressed in a particular unit; or
- an image has suitable alternative text.

Applications should apply runtime validation at external data boundaries. Image renderers should also make an explicit accessibility decision when `alt` is absent. For meaningful images, callers should provide descriptive alternative text; decorative images may require the renderer’s own decorative-image behavior.

For videos, `poster` is an optional preview asset and `duration` is optional metadata. A video consumer must remain functional when either value is missing.

## Evolution And Compatibility

The required fields form the stable minimum for all media records: `id`, `type`, and `src`. Adding optional fields is generally backward-compatible for existing producers and consumers. Changing the allowed `type` values, changing a required field, or changing the meaning or unit of `duration` requires coordinated updates across the upstream library and downstream renderers.

Because the interface is published by the OpenFrame OSS Library, maintainers should update the library definition first, then verify the frontend package version consumed by this repository. Consumers should avoid assuming that optional metadata is present merely because another producer currently supplies it.

## Operational Summary

- **Purpose:** Provide a shared representation for image and video assets.
- **Core component:** `Media`.
- **Required identity:** `id`, `type`, and `src`.
- **Optional presentation metadata:** `alt`, `title`, `caption`, `thumbnail`, `width`, and `height`.
- **Video-oriented metadata:** `poster` and `duration`.
- **Runtime behavior:** None; the module defines types only.
- **Ownership:** OpenFrame OSS Library, consumed through `@flamingo-stack/openframe-frontend-core`.

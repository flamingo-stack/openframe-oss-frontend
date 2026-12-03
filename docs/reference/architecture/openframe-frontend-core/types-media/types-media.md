# Types Media

The Types Media module defines the shared `Media` contract used to describe image and video assets across OpenFrame frontend experiences. It belongs to the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications in this repository through that library.

The contract intentionally combines common asset metadata with optional presentation and playback fields. This lets galleries, cards, attachment views, video players, and content editors exchange media records without each feature introducing a separate shape.

## Module Overview

The Types Media module is a type-only boundary. It does not fetch files, validate URLs, render media, or transform asset data. Instead, it provides a stable structural contract for values passed between data, presentation, and playback layers.

```mermaid
flowchart LR
    Producers["Media producers"] --> Contract["Media contract"]
    Contract --> ImageViews["Image views"]
    Contract --> VideoViews["Video views"]
    Contract --> Galleries["Galleries and cards"]
```

The module is implemented in the upstream OpenFrame frontend library:

- [media.ts in openframe-oss-lib](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/media.ts)

## Architecture Role

`Media` sits at the shared-model layer. Producers may obtain records from APIs, content-management flows, upload workflows, or application state. Consumers can then select the fields they need for an image preview, video player, media gallery, or compact card.

```mermaid
flowchart TD
    Source["API or content source"] --> Record["Media record"]
    Record --> Shared["Media interface"]
    Shared --> Metadata["Metadata presentation"]
    Shared --> Image["Image rendering"]
    Shared --> Video["Video rendering"]
    Shared --> Collection["Gallery or carousel"]
```

The interface does not encode a particular transport format or UI framework. Its primitive field types make it suitable for serialized records and for in-memory values passed to TypeScript components.

## Media Interface

The module exposes one core component, the `Media` interface.

```typescript
export interface Media {
  id: string;
  type: 'image' | 'video';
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

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable identifier for the media item. It can be used for list keys, selection state, or record correlation. |
| `type` | `'image' \| 'video'` | Discriminator describing the supported media kind. |
| `src` | `string` | Primary source reference used to load the asset. |

The `type` field is a literal union rather than an unconstrained string. This allows consumers to narrow behavior safely and prevents unsupported media kinds from being represented accidentally.

### Optional Descriptive Fields

| Field | Type | Purpose |
| --- | --- | --- |
| `alt` | `string` | Alternative text for accessible image presentation. |
| `title` | `string` | Human-readable title or label for the asset. |
| `caption` | `string` | Supporting text displayed alongside or below the asset. |

These fields are optional because a source may provide only an identifier and URL, while richer content-management records may include all three.

### Optional Preview and Playback Fields

| Field | Type | Purpose |
| --- | --- | --- |
| `poster` | `string` | Poster image reference for video playback. |
| `thumbnail` | `string` | Smaller preview representation for lists, cards, or galleries. |
| `width` | `number` | Intrinsic or known display width. |
| `height` | `number` | Intrinsic or known display height. |
| `duration` | `number` | Video duration. The source comment identifies this field as video-specific. |

The interface does not impose runtime rules that `poster` or `duration` must be present when `type` is `video`. Consumers that require those values should validate them at the application boundary or handle their absence with a fallback.

## Data Flow

A typical flow carries a media record from a producer into a consumer that chooses presentation behavior based on `type`.

```mermaid
sequenceDiagram
    participant Producer as Producer
    participant Model as Media model
    participant Consumer as Consumer
    participant Viewer as Viewer
    Producer->>Model: Create or receive id, type, and src
    Model-->>Consumer: Pass shared Media value
    Consumer->>Consumer: Narrow behavior using type
    alt image media
        Consumer->>Viewer: Render src with optional alt and dimensions
    else video media
        Consumer->>Viewer: Render src with optional poster and duration
    end
```

The model remains passive throughout this flow. It carries data but does not decide when an asset should be loaded, whether a URL is trusted, or how playback controls should behave.

## Usage Patterns

### Image Consumption

Image consumers normally use `src` as the primary resource and may use `alt`, `thumbnail`, `width`, and `height` to improve accessibility and layout stability.

```typescript
function imageSource(media: Media): string {
  return media.thumbnail ?? media.src;
}
```

When an image is presented as meaningful content, consumers should prefer `alt`. If an image is purely decorative, the consuming presentation layer should make that decision explicitly rather than treating a missing `alt` value as proof that the image is decorative.

### Video Consumption

Video consumers use `src` for playback and may use `poster` for the pre-playback frame. `thumbnail` is useful when the same record appears in a list before playback begins. `duration` can support duration labels, progress displays, or media selection decisions.

```typescript
function videoPreview(media: Media): string {
  return media.poster ?? media.thumbnail ?? media.src;
}
```

The interface does not prescribe units for `duration`. A consumer should rely on the producing system's documented convention and normalize the value before displaying it to users.

### Collection and Selection

The required `id` field supports stable identity when records are rendered in collections or selected in a gallery. Consumers should use the identifier rather than the source URL as the primary identity because the same source may be represented with different previews or metadata.

```typescript
function mediaKey(media: Media): string {
  return media.id;
}
```

## Component Interaction

The module commonly participates in three conceptual layers:

| Layer | Responsibility | Relationship to `Media` |
| --- | --- | --- |
| Producers | Build records from application or content data. | Supply required fields and any known metadata. |
| Shared model | Define the common shape. | Exposes `Media` without runtime behavior. |
| Consumers | Render, select, preview, or play assets. | Narrow by `type` and apply presentation-specific fallbacks. |

```mermaid
flowchart TD
    Producer["Producer"] --> Required["id, type, src"]
    Producer --> Optional["alt, title, caption"]
    Producer --> Playback["poster, thumbnail, dimensions, duration"]
    Required --> Media["Media"]
    Optional --> Media
    Playback --> Media
    Media --> Accessibility["Accessibility presentation"]
    Media --> Preview["Preview presentation"]
    Media --> PlaybackUI["Playback presentation"]
```

This separation keeps asset identity and metadata consistent while allowing each consumer to determine its own rendering requirements.

## Type Safety and Validation Boundaries

`Media` provides compile-time structure, but TypeScript interfaces do not validate untrusted runtime input. Data arriving from an API, storage system, or user-controlled upload flow should be checked before it is treated as a `Media` value.

Recommended boundary checks include:

1. Confirm that `id` and `src` are usable strings.
2. Confirm that `type` is exactly `image` or `video`.
3. Confirm that numeric fields are finite and non-negative where the consuming feature requires that constraint.
4. Confirm that optional URLs are acceptable to the relevant asset-loading policy.
5. Apply video-specific requirements, such as a poster or duration, only when the consumer needs them.

The interface itself deliberately does not prescribe URL safety, file-size limits, MIME detection, or media existence checks. Those concerns belong to the producer or consumer responsible for the relevant boundary.

## Design Considerations

### Discriminated Media Kinds

The `type` union provides a compact discriminator for branching between image and video behavior. It also leaves room for future extension if the library later adds another supported media kind; such an extension would require reviewing all consumers that narrow on `type`.

### Optional Metadata

Optional fields support records with different levels of enrichment. Minimal records can render from `id`, `type`, and `src`, while richer records can provide accessibility text, captions, dimensions, previews, and playback details.

### Presentation Independence

The interface stores references and metadata rather than UI state. It does not include loading status, error state, selected state, playback position, or component callbacks. Those values should remain local to the consuming feature or its state model.

## Maintenance Guidance

When extending `Media`:

- Preserve the required-versus-optional distinction unless every producer can provide a field reliably.
- Treat changes to `type` as a cross-consumer compatibility change.
- Document units for numeric fields, especially `duration`, before adding new consumers.
- Keep transient UI state out of the shared interface.
- Update runtime validation at data boundaries when new fields introduce new assumptions.
- Review image and video consumers together so previews and accessibility behavior remain consistent.

## Summary

The Types Media module is a small but important shared contract in the OpenFrame frontend core library. It standardizes identity, media kind, source references, descriptive metadata, preview information, dimensions, and video duration. By keeping this contract declarative and presentation-independent, it allows multiple frontend features to exchange image and video records while retaining responsibility for validation and rendering in the appropriate layers.

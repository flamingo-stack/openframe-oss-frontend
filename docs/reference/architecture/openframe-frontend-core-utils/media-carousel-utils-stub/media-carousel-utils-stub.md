# Media Carousel Utils Stub

The Media Carousel Utils Stub module defines the small media-item contract and accessor functions used by carousel-oriented UI code. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this repository's web application.

The module is intentionally minimal: it stores media metadata in a discriminated object and exposes direct accessors for the media type, source URL, and video poster URL. It does not fetch media, validate URLs, transform metadata, or manage carousel position.

## Module Location And Ownership

- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Upstream source file:** [`media-carousel-utils-stub.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/media-carousel-utils-stub.ts)
- **Runtime consumer:** OpenFrame OSS Frontend web applications
- **Local module role:** A compatibility and presentation contract for carousel media items

## Responsibilities

The module has four responsibilities:

1. Define `MediaItem`, the data shape for image, video, and YouTube entries.
2. Preserve optional descriptive and presentation metadata such as `alt`, `title`, `caption`, `thumbnail`, dimensions, and duration.
3. Return the declared media discriminator through `getMediaType`.
4. Return the declared source and optional poster values through `getMediaSrc` and `getMediaPoster`.

The carousel itself is outside this module. In particular, the source contract states that carousel consumers key slides by index; the optional `id` is available as a stable key for converters and integrations that provide one, but it is not required.

## Architecture Overview

The module sits between media-producing converters and media-rendering carousel components. Producers construct `MediaItem` values, while consumers use the accessors to select an appropriate rendering path and source attributes.

```mermaid
flowchart LR
    Producer["Media Producer"] -->|"MediaItem"| Contract["Media Carousel Utils Stub"]
    Contract --> TypeAccessor["getMediaType"]
    Contract --> SourceAccessor["getMediaSrc"]
    Contract --> PosterAccessor["getMediaPoster"]
    TypeAccessor --> Renderer["Carousel Renderer"]
    SourceAccessor --> Renderer
    PosterAccessor --> Renderer
```

## Component Inventory

| Component | Kind | Purpose |
|---|---|---|
| `MediaItem` | TypeScript interface | Describes one image, video, or YouTube media entry. |
| `getMediaType` | Function | Returns `item.type` without transformation. |
| `getMediaSrc` | Function | Returns `item.src` without transformation. |
| `getMediaPoster` | Function | Returns `item.poster`, including `undefined` when no poster is supplied. |

## Media Item Contract

`MediaItem` is a discriminated media record. The required `type` field determines which of the three supported media categories a consumer should render:

- `image` for still image content.
- `video` for video content, optionally accompanied by `poster` and `duration`.
- `youtube` for YouTube-backed content represented by the item's `src` value.

The required `src` field is the media source string. All other fields are optional.

| Field | Type | Required | Meaning |
|---|---|---:|---|
| `id` | `string` | No | Optional stable identifier. Carousel slide keys remain index-based according to the source contract. |
| `type` | `'image' \| 'video' \| 'youtube'` | Yes | Media discriminator. |
| `src` | `string` | Yes | Source URL or source identifier used by the renderer. |
| `alt` | `string` | No | Alternative text for accessible image presentation. |
| `title` | `string` | No | Display title associated with the item. |
| `caption` | `string` | No | Supporting caption text. |
| `poster` | `string` | No | Poster image for video content. |
| `thumbnail` | `string` | No | Thumbnail source for previews or navigation UI. |
| `width` | `number` | No | Source or presentation width. |
| `height` | `number` | No | Source or presentation height. |
| `duration` | `number` | No | Duration metadata for video content. |

## Accessor Behavior

### Get Media Type

`getMediaType(item)` returns the item's declared `type` value. It does not infer a type from the URL, inspect file extensions, or normalize values.

```typescript
const item: MediaItem = {
  type: 'video',
  src: '/media/demo.mp4',
  poster: '/media/demo-poster.jpg',
};

const type = getMediaType(item); // 'video'
```

### Get Media Source

`getMediaSrc(item)` returns the item's `src` field exactly as provided. URL resolution, authentication, proxying, and media loading remain responsibilities of the caller or a downstream media component.

```typescript
const source = getMediaSrc(item); // '/media/demo.mp4'
```

### Get Media Poster

`getMediaPoster(item)` returns the optional `poster` field. When the item has no poster, the function returns `undefined`; it does not derive a poster from `thumbnail`, `src`, or a YouTube URL.

```typescript
const poster = getMediaPoster(item); // '/media/demo-poster.jpg'
```

## Data Flow

A typical flow is a synchronous pass-through from item creation to rendering. There is no asynchronous work or mutable module state.

```mermaid
flowchart TD
    Input["Media Item Input"] --> Discriminator["Read type"]
    Input --> Source["Read src"]
    Input --> Poster["Read optional poster"]
    Discriminator --> Branch["Select media renderer"]
    Source --> Element["Set media source"]
    Poster --> Element
    Branch --> Element
```

## Component Interaction

The accessors deliberately separate the contract from rendering decisions. A renderer can obtain the three values independently, which keeps the module usable by image, video, and YouTube presentation paths without requiring a common DOM implementation.

```mermaid
sequenceDiagram
    participant Converter as Media Converter
    participant Item as MediaItem
    participant Adapter as Accessor Functions
    participant Carousel as Carousel Renderer
    Converter->>Item: Construct media record
    Carousel->>Adapter: Request media type
    Adapter-->>Carousel: Return item.type
    Carousel->>Adapter: Request media source
    Adapter-->>Carousel: Return item.src
    Carousel->>Adapter: Request poster
    Adapter-->>Carousel: Return item.poster or undefined
    Carousel->>Carousel: Render selected media view
```

## Processing Flow

The processing path is intentionally transparent:

1. A producer creates an object satisfying `MediaItem`.
2. The caller passes that object to an accessor.
3. The accessor reads one property.
4. The caller uses the returned value to configure or select a renderer.

```mermaid
flowchart TD
    Start["Receive MediaItem"] --> ValidateShape["TypeScript Shape Check"]
    ValidateShape --> Access["Call Accessor"]
    Access --> Property["Read One Property"]
    Property --> Return["Return Value"]
    Return --> Consumer["Carousel Consumer"]
```

The shape check above represents compile-time typing rather than runtime validation. The implementation contains no explicit runtime guard, fallback, coercion, or exception path.

## Dependency And Integration Boundaries

The module has no imports and no runtime dependency on a carousel library, browser APIs, network clients, or media decoders. Its integration boundaries are therefore simple:

- **Upstream boundary:** A converter or application layer supplies a `MediaItem` object.
- **Contract boundary:** `type` and `src` are required; all other metadata is optional.
- **Downstream boundary:** A carousel or media renderer interprets the returned values.
- **Infrastructure boundary:** URL loading, authorization, proxying, poster generation, and playback are handled elsewhere.

The module belongs to the OpenFrame OSS Library rather than this frontend repository. The frontend consumes the published core artifact at the pinned package reference recorded for this application.

## Type And Rendering Semantics

The `type` field is authoritative. Consumers should branch on the returned discriminator instead of attempting to infer media type from `src`. This is especially important for `youtube`, where the source may be a URL or another source representation understood by the renderer.

For video items, `poster` and `duration` are optional metadata rather than requirements enforced by the module. For all item types, `thumbnail`, dimensions, and descriptive fields may be absent. Consumers should provide suitable UI fallbacks when those values are missing.

## Error And Edge-Case Behavior

Because the accessors are direct property reads, they have deliberately limited behavior:

- A correctly typed item returns its corresponding property.
- An omitted optional `poster` produces `undefined` from `getMediaPoster`.
- The functions do not check whether a source is reachable or well-formed.
- The functions do not check whether a poster is appropriate for the selected media type.
- The functions do not normalize empty strings, URLs, dimensions, or durations.
- The functions do not create IDs when `id` is omitted.

Runtime callers that accept untrusted or externally decoded data should validate it before passing it to these accessors.

## Usage Example

The following example shows the intended adapter-style use without coupling the utility to a specific carousel implementation:

```typescript
function describeMedia(item: MediaItem) {
  return {
    kind: getMediaType(item),
    source: getMediaSrc(item),
    poster: getMediaPoster(item),
  };
}

const slides: MediaItem[] = [
  {
    id: 'intro-image',
    type: 'image',
    src: '/media/intro.jpg',
    alt: 'Product overview',
  },
  {
    id: 'intro-video',
    type: 'video',
    src: '/media/intro.mp4',
    poster: '/media/intro-poster.jpg',
    duration: 42,
  },
  {
    type: 'youtube',
    src: 'https://www.youtube.com/watch?v=example',
    title: 'Product introduction',
  },
];

const renderInputs = slides.map(describeMedia);
```

The YouTube value in this example is illustrative only; the utility does not verify or resolve external video identifiers.

## Testing Considerations

Tests for this module should focus on its contract and its pass-through behavior:

- Confirm that each supported discriminator is returned unchanged.
- Confirm that `src` is returned unchanged for representative source strings.
- Confirm that a supplied poster is returned unchanged.
- Confirm that an omitted poster returns `undefined`.
- Confirm that optional metadata does not affect accessor results.
- Keep URL reachability, playback, image loading, and carousel navigation tests in the components that own those concerns.

## Maintenance Guidance

When extending this module, preserve its role as a small contract adapter. Changes should be evaluated for compatibility with every producer and renderer that constructs or consumes `MediaItem` values. In particular:

- Add a new media type only with a corresponding renderer strategy.
- Keep `getMediaSrc` and `getMediaPoster` predictable and side-effect free.
- Avoid introducing network access or browser-only behavior into the utility layer.
- Treat optional fields as optional at all call sites.
- Preserve the distinction between an omitted `id` and an identifier generated by a higher-level converter.

## Summary

Media Carousel Utils Stub provides a stable, dependency-free media contract for carousel integrations. `MediaItem` carries the metadata, while `getMediaType`, `getMediaSrc`, and `getMediaPoster` expose the three values most commonly needed by a renderer. The implementation intentionally performs no transformation or validation, leaving loading, playback, accessibility presentation, and carousel state to the surrounding application layers.

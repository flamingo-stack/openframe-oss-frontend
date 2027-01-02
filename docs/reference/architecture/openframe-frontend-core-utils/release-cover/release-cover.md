# Release Cover

The Release Cover module centralizes cover-image selection for product-release cards. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed by OpenFrame frontend surfaces that render release cards, including catalog rows and chat-based card renderers.

The module exposes a small, deterministic API: a source contract, a result contract, and `resolveReleaseCover`. The resolver applies the product-defined fallback order once, so every caller presents the same image and video-overlay behavior.

## Purpose and Scope

Release Cover solves two related presentation problems:

- Select the best available cover image for a product release.
- Indicate whether the selected cover came from a video thumbnail and may therefore display a play overlay.

The resolver does not fetch images, validate URLs, transform media, or render a placeholder. It returns either the selected string or `null`; the caller owns image loading, placeholder rendering, and visual composition.

## Architecture Overview

Release Cover is a pure utility at the boundary between release data and card presentation. Release data enters through `ReleaseCoverSource`, the resolver applies ordered fallback logic, and a product-release card consumes `ReleaseCoverResult`.

```mermaid
flowchart LR
    ReleaseData["Product release data"] --> Source["ReleaseCoverSource"]
    Source --> Resolver["resolveReleaseCover"]
    Resolver --> Result["ReleaseCoverResult"]
    Result --> Card["Product release card"]
    Card --> Image["Cover image or placeholder"]
    Card --> Overlay["Optional play overlay"]
```

### Library Ownership

The implementation lives in the OpenFrame OSS Library rather than in an individual application surface. This makes the fallback policy available to the library's rich card-prop builders and to any embedder using the shared frontend core package.

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Implementation:** [`release-cover.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/release-cover.ts)
- **Current frontend role:** OpenFrame OSS Frontend consumes this shared utility from its web application.

## Core Contracts

### Release Cover Source

`ReleaseCoverSource` describes the optional image candidates supplied by a product release:

```typescript
interface ReleaseCoverSource {
  featured_image?: string | null;
  highlight_video_thumbnail?: string | null;
  main_video_thumbnail?: string | null;
  og_image_url?: string | null;
}
```

Every field is optional and accepts `null`. The resolver also treats an empty string as unavailable, which is important for records containing blank database values.

The fields have distinct presentation meanings:

| Field | Meaning | Fallback priority |
| --- | --- | ---: |
| `featured_image` | Editor-curated still cover | 1 |
| `highlight_video_thumbnail` | Thumbnail for an AI-generated highlight reel | 2 |
| `main_video_thumbnail` | Thumbnail for the full-release video | 3 |
| `og_image_url` | Search and social metadata image used as a final image fallback | 4 |

### Release Cover Result

`ReleaseCoverResult` is the normalized output consumed by card presenters:

```typescript
interface ReleaseCoverResult {
  cover: string | null;
  hasVideoCover: boolean;
}
```

- `cover` is the first usable candidate, or `null` when no candidate is available.
- `hasVideoCover` is `true` only when the selected cover is a video thumbnail.

A `true` value means the active cover was selected from `highlight_video_thumbnail` or `main_video_thumbnail`. A configured `featured_image` always suppresses the video indicator, even if video thumbnails are also present.

## Resolution Algorithm

The resolver evaluates candidates from most intentional to least intentional:

1. Use `featured_image` when it is non-empty.
2. Otherwise use `highlight_video_thumbnail` when it is non-empty.
3. Otherwise use `main_video_thumbnail` when it is non-empty.
4. Otherwise use `og_image_url` when it is non-empty.
5. Otherwise return `cover: null`.

The implementation uses JavaScript's logical OR behavior rather than nullish coalescing. Consequently, both `null` and an empty string fall through to the next candidate.

```mermaid
flowchart TD
    Start["Receive release cover sources"] --> Featured{"featured_image available?"}
    Featured -->|"Yes"| FeaturedResult["Return featured image and no video overlay"]
    Featured -->|"No"| Highlight{"highlight video thumbnail available?"}
    Highlight -->|"Yes"| HighlightResult["Return highlight thumbnail with video overlay"]
    Highlight -->|"No"| MainVideo{"main video thumbnail available?"}
    MainVideo -->|"Yes"| MainVideoResult["Return main thumbnail with video overlay"]
    MainVideo -->|"No"| OgImage{"og image URL available?"}
    OgImage -->|"Yes"| OgResult["Return OG image and no video overlay"]
    OgImage -->|"No"| EmptyResult["Return null cover and no video overlay"]
```

The equivalent implementation is intentionally compact:

```typescript
function resolveReleaseCover(r: ReleaseCoverSource): ReleaseCoverResult {
  const cover =
    r.featured_image ||
    r.highlight_video_thumbnail ||
    r.main_video_thumbnail ||
    r.og_image_url ||
    null;

  const hasVideoCover =
    !r.featured_image &&
    !!(r.highlight_video_thumbnail || r.main_video_thumbnail);

  return { cover, hasVideoCover };
}
```

## Component Interaction

The resolver separates data policy from rendering policy. Card surfaces should pass the release's candidate fields to the resolver and use the result without independently reconstructing the priority order.

```mermaid
sequenceDiagram
    participant Surface as Card surface
    participant Resolver as Release Cover resolver
    participant Card as Card presenter
    Surface->>Resolver: Pass release image candidates
    Resolver-->>Surface: Return cover and hasVideoCover
    Surface->>Card: Build card props from result
    Card->>Card: Render selected image or placeholder
    Card->>Card: Render play overlay only when hasVideoCover is true
```

This arrangement prevents surface-specific drift. Adding a new source or changing priority belongs in the shared resolver rather than in each catalog, chat, or embedder implementation.

## Behavioral Matrix

| Input condition | `cover` | `hasVideoCover` | Expected presentation |
| --- | --- | ---: | --- |
| Non-empty featured image | Featured image | `false` | Still cover without a play overlay |
| No featured image, non-empty highlight thumbnail | Highlight thumbnail | `true` | Video cover with a play overlay |
| No featured or highlight image, non-empty main thumbnail | Main thumbnail | `true` | Video cover with a play overlay |
| Only OG image is non-empty | OG image | `false` | Still fallback without a play overlay |
| All fields missing, `null`, or empty | `null` | `false` | Caller renders the entity placeholder |
| Featured image plus any video thumbnail | Featured image | `false` | Curated still image wins; video affordance is suppressed |
| Empty higher-priority field plus lower-priority image | Lower-priority image | Based on selected video field | Blank values do not block fallback resolution |

## Data Flow and Rendering Responsibilities

Release Cover ends at the normalized result. The consuming surface is responsible for the remaining presentation steps:

1. Obtain release data from its existing data source.
2. Map the relevant fields into `ReleaseCoverSource`.
3. Call `resolveReleaseCover`.
4. Pass `cover` to the image component when it is non-null.
5. Render the product-release placeholder when `cover` is null.
6. Render a play affordance only when `hasVideoCover` is true.

```mermaid
flowchart LR
    Record["Release record"] --> Mapping["Map cover fields"]
    Mapping --> Resolve["Resolve cover"]
    Resolve --> HasCover{"Cover selected?"}
    HasCover -->|"Yes"| RenderCover["Render selected cover"]
    HasCover -->|"No"| RenderPlaceholder["Render entity placeholder"]
    Resolve --> VideoFlag{"Video cover?"}
    VideoFlag -->|"Yes"| RenderPlay["Render play affordance"]
    VideoFlag -->|"No"| NoPlay["Do not render play affordance"]
```

## Usage Example

A card presenter can keep its rendering logic independent of the fallback policy:

```typescript
import { resolveReleaseCover } from '@flamingo-stack/openframe-frontend-core';

const { cover, hasVideoCover } = resolveReleaseCover({
  featured_image: release.featured_image,
  highlight_video_thumbnail: release.highlight_video_thumbnail,
  main_video_thumbnail: release.main_video_thumbnail,
  og_image_url: release.og_image_url,
});

const imageSource = cover ?? placeholderSource;
const showPlayOverlay = hasVideoCover;
```

The example uses `??` only after resolution, where the caller chooses a rendering placeholder for the resolver's explicit `null` result. The resolver itself uses truthiness-based fallback so blank strings are ignored.

## Edge Cases and Invariants

### Empty Strings Are Missing Values

A database value of `""` must not become an image source. Because resolution uses logical OR, an empty higher-priority field falls through to the next candidate. This avoids passing an empty source to an image component.

### Curated Still Images Override Video Metadata

When `featured_image` is present, it is the active cover regardless of available video thumbnails. The result therefore sets `hasVideoCover` to `false`. This prevents a play overlay from implying that the displayed still image is the video entry point.

### OG Images Are Not Video Covers

`og_image_url` is an image fallback. Even if a release also contains no other media, selecting the OG image does not set `hasVideoCover`.

### No Cover Is a Valid Result

`cover: null` is intentional, not an error. Callers should render their release or entity placeholder and should not attempt to construct an image URL from the missing result.

### No Network or URL Validation

`resolveReleaseCover` does not verify that a URL is reachable or same-origin. URL policy, authentication, optimization, and loading errors remain responsibilities of the consuming image and media layers.

## Maintenance Guidance

When changing this module:

- Preserve the documented priority order unless product requirements explicitly change it.
- Update `ReleaseCoverSource` when adding a candidate field.
- Update `ReleaseCoverResult` only when all consumers can handle the new output contract.
- Revisit `hasVideoCover` whenever a new video-derived source is introduced.
- Keep the resolver pure and synchronous; fetching or media transformation would make the utility harder to reuse.
- Update every behavioral example and matrix entry when fallback semantics change.

The main regression risk is implementing fallback logic independently in a card surface. Consumers should call `resolveReleaseCover` instead of using their own chained expressions, so catalog and chat surfaces remain consistent.

## Summary

Release Cover is the shared cover-selection policy for product-release cards. It prioritizes editorial imagery, falls back through video thumbnails and SEO imagery, treats blank values as absent, and exposes an explicit video-cover flag. Its small pure API keeps image selection consistent across OpenFrame frontend surfaces while leaving rendering and placeholder behavior to each caller.

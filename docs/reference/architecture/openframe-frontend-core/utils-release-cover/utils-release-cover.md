# Utils Release Cover

The Utils Release Cover module provides the shared cover-image resolution policy for product releases. It selects the best available image from editor-curated, video-derived, and SEO metadata, and reports whether the selected cover represents a video thumbnail.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` package. The source file is [`release-cover.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/release-cover.ts).

## Purpose and Scope

The Utils Release Cover module is the single source of truth for cover selection used by product-release surfaces. Its responsibilities are deliberately narrow:

- Select one usable cover image from a release-like object.
- Preserve a deterministic fallback order.
- Identify whether the selected cover is a video thumbnail.
- Return `null` when no usable cover is available so the caller can render its entity placeholder.

The module does not fetch images, validate URLs, render cards, display play controls, or provide a placeholder component. Those concerns remain with the consuming product-release and chat surfaces.

## Position in the System

The module belongs to the `utils-release-cover` area of OpenFrame Frontend Core. It is a library utility rather than an application route or page. Product-release card implementations can use it from multiple rendering contexts without duplicating fallback logic.

The repository consumes this functionality from the following artifact version recorded in the repository ecosystem facts:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source artifact: OpenFrame OSS Library
- Pinned preview version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

### Architectural Context

```mermaid
flowchart LR
    ReleaseData["Product release data"] --> Resolver["resolveReleaseCover"]
    Resolver --> Catalog["Product release catalog card"]
    Resolver --> ChatInline["Chat inline dispatcher"]
    Resolver --> ChatWrapper["Chat product release wrapper"]
    Resolver --> Placeholder["Entity placeholder when cover is null"]
    Resolver --> VideoOverlay["Play overlay when hasVideoCover is true"]
```

The resolver centralizes policy while callers remain responsible for presentation. This prevents the catalog, inline chat, and wrapper surfaces from selecting different images for the same release.

## Core Components

### `ReleaseCoverSource`

`ReleaseCoverSource` is the input shape accepted by `resolveReleaseCover`. Every property is optional and accepts either a string or `null`, allowing the helper to receive partially populated release records.

| Property | Role | Priority |
| --- | --- | ---: |
| `featured_image` | Editor-curated still cover | 1 |
| `highlight_video_thumbnail` | Thumbnail from an AI-generated highlight reel | 2 |
| `main_video_thumbnail` | Thumbnail from the full-release video | 3 |
| `og_image_url` | SEO or Open Graph fallback image | 4 |

An empty string is treated as unavailable, just like `null` or `undefined`.

### `ReleaseCoverResult`

`ReleaseCoverResult` contains the normalized decision made by the resolver:

| Field | Type | Meaning |
| --- | --- | --- |
| `cover` | `string \| null` | The first usable image according to the fallback priority, or `null` when none is available. |
| `hasVideoCover` | `boolean` | Whether the active cover is supplied by a video-thumbnail field rather than `featured_image`. |

The result intentionally exposes the video state separately from the URL. A caller can use the same result to render both the image and an appropriate play affordance.

### `resolveReleaseCover`

Signature:

```typescript
function resolveReleaseCover(r: ReleaseCoverSource): ReleaseCoverResult
```

The function is pure: it reads the supplied object, performs no I/O, and returns a new result object. It does not mutate the input.

## Cover Resolution Policy

The resolver evaluates the fields from highest to lowest priority:

1. `featured_image`
2. `highlight_video_thumbnail`
3. `main_video_thumbnail`
4. `og_image_url`
5. `null`

The first truthy value becomes `cover`. The implementation uses logical OR rather than nullish coalescing. Consequently, empty-string values fall through to the next candidate instead of producing an invalid image source.

```mermaid
flowchart TD
    Start["Release cover input"] --> Featured{"featured_image available?"}
    Featured -->|"yes"| FeaturedResult["Use featured_image"]
    Featured -->|"no"| Highlight{"highlight_video_thumbnail available?"}
    Highlight -->|"yes"| HighlightResult["Use highlight_video_thumbnail"]
    Highlight -->|"no"| MainVideo{"main_video_thumbnail available?"}
    MainVideo -->|"yes"| MainVideoResult["Use main_video_thumbnail"]
    MainVideo -->|"no"| OgImage{"og_image_url available?"}
    OgImage -->|"yes"| OgResult["Use og_image_url"]
    OgImage -->|"no"| NoCover["Return null"]
```

## Video-Cover Semantics

`hasVideoCover` is true only when:

- `featured_image` is unavailable, and
- at least one video thumbnail is available.

This means a curated `featured_image` always suppresses the video state, even if video thumbnails are also present. That behavior is intentional: showing a play overlay on an editor-selected still image would imply that the still image itself is an interactive video surface.

The following cases illustrate the distinction:

| Input state | Selected `cover` | `hasVideoCover` |
| --- | --- | ---: |
| `featured_image` only | Featured image | `false` |
| Featured image plus video thumbnails | Featured image | `false` |
| Highlight thumbnail only | Highlight thumbnail | `true` |
| Main-video thumbnail only | Main-video thumbnail | `true` |
| Open Graph image only | Open Graph image | `false` |
| No usable values | `null` | `false` |

## Component Interaction

The utility is intended to sit between release data mapping and visual card rendering. A typical caller performs three steps:

1. Pass the release fields that can act as cover sources.
2. Use `cover` as the image source when it is non-null.
3. Use `hasVideoCover` to decide whether a play overlay or video-related affordance is appropriate.

```mermaid
sequenceDiagram
    participant Surface as Release surface
    participant Resolver as resolveReleaseCover
    participant Card as Product release card

    Surface->>Resolver: Provide release cover fields
    Resolver-->>Surface: Return cover and hasVideoCover
    Surface->>Card: Pass selected cover
    Surface->>Card: Pass video-overlay state
    Card-->>Surface: Render image or placeholder
```

The resolver does not require a particular card implementation. This makes it suitable for catalog rows, chat-inline dispatch, and chat wrappers, as described by the source module documentation.

## Data and State Behavior

### Truthiness Rules

The function uses the following effective availability rule for each source:

- Non-empty string: available.
- Empty string: unavailable and skipped.
- `null`: unavailable and skipped.
- `undefined`: unavailable and skipped.

Because the function uses JavaScript truthiness, it is designed for URL-like string fields rather than arbitrary values.

### No-Cover Behavior

When every candidate is empty, `null`, or `undefined`, the function returns:

```typescript
{
  cover: null,
  hasVideoCover: false,
}
```

The caller should use this state to render its normal entity placeholder. The utility does not choose or manufacture a placeholder asset.

### Input Immutability

The input object is read-only in practice. The function does not assign to any source property or retain the object after returning. The result is safe to derive during render-time data mapping, provided the caller supplies stable release data according to its own rendering strategy.

## Examples

### Curated Image Takes Precedence

```typescript
const result = resolveReleaseCover({
  featured_image: "/media/release-cover.png",
  highlight_video_thumbnail: "/media/highlight.jpg",
  main_video_thumbnail: "/media/main-video.jpg",
  og_image_url: "/media/og.jpg",
});

// result.cover === "/media/release-cover.png"
// result.hasVideoCover === false
```

### Video Thumbnail Is Selected

```typescript
const result = resolveReleaseCover({
  featured_image: "",
  highlight_video_thumbnail: "/media/highlight.jpg",
  main_video_thumbnail: "/media/main-video.jpg",
});

// result.cover === "/media/highlight.jpg"
// result.hasVideoCover === true
```

### SEO Fallback Is Used

```typescript
const result = resolveReleaseCover({
  featured_image: null,
  highlight_video_thumbnail: null,
  main_video_thumbnail: null,
  og_image_url: "/media/open-graph.jpg",
});

// result.cover === "/media/open-graph.jpg"
// result.hasVideoCover === false
```

### No Cover Is Available

```typescript
const result = resolveReleaseCover({
  featured_image: "",
  highlight_video_thumbnail: null,
  main_video_thumbnail: undefined,
  og_image_url: "",
});

// result.cover === null
// result.hasVideoCover === false
```

## Maintenance Guidance

The fallback order is product behavior, not merely an implementation detail. Changes affect every surface that uses the shared resolver. When adding a new cover source or changing priority:

1. Update `ReleaseCoverSource` with the new optional field.
2. Update the `cover` expression in `resolveReleaseCover`.
3. Re-evaluate the `hasVideoCover` condition if the new source is video-derived.
4. Update callers only if the result contract changes.
5. Add or update tests for precedence, empty strings, video-state reporting, and the no-cover case.
6. Review all product-release card surfaces for visual behavior, especially play overlays and placeholders.

The source module explicitly treats this helper as the single edit point for fallback policy. Duplicating the priority logic in a caller undermines that guarantee and can cause inconsistent covers between catalog and chat surfaces.

## Testing Considerations

A focused test suite should cover the following matrix:

- Each individual source selected in isolation.
- All sources present, confirming the complete priority order.
- A featured image combined with one or both video thumbnails, confirming `hasVideoCover` remains false.
- Highlight and main-video fallback ordering.
- Empty strings falling through to later candidates.
- `null` and `undefined` values being skipped.
- Open Graph fallback behavior.
- All values unavailable, returning `cover: null` and `hasVideoCover: false`.
- Input remaining unchanged after resolution.

Since the function is synchronous and side-effect free, these tests can be unit tests without network, browser, image, or rendering dependencies.

## Operational Boundaries

The Utils Release Cover module does not:

- Confirm that a URL is reachable.
- Distinguish local, remote, authenticated, or proxied media URLs.
- Download, resize, or optimize images.
- Infer a cover from fields not included in `ReleaseCoverSource`.
- Render a fallback placeholder.
- Decide whether a card itself is clickable or playable.

Those decisions belong to the consuming application or to the relevant media and product-release components in OpenFrame Frontend Core.

## Summary

Utils Release Cover is a small, deterministic policy module with a broad consistency benefit. It standardizes product-release cover selection across catalog and chat rendering contexts, preserves editor intent, exposes explicit video-thumbnail semantics, and gives callers a clear no-cover state. Its implementation is maintained in OpenFrame OSS Library and consumed by this repository through OpenFrame Frontend Core.

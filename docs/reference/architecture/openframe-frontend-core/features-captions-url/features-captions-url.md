# Features Captions Url

The Features Captions Url module centralizes construction and rebasing of caption URLs for video entities. It supports both same-origin applications and embedders that proxy the captions route under a different path. The module also provides shared derivation helpers for main-video and highlight-reel subtitle tracks, preventing individual views from duplicating URL logic.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. See the verified [captions URL source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/captions-url.ts).

## Purpose And Scope

Features Captions Url addresses the boundary between video metadata and the captions API. Its responsibilities are:

- Determine whether caption content exists before generating a content-aware URL.
- Build URLs for the main video captions and the optional highlight variant.
- Add a cache-busting token when SRT content is available.
- Rebase relative captions URLs for proxied or embedded hosts.
- Derive both caption URLs from a complete entity row or from identity alone.
- Normalize the one known chat document-type alias for podcast episodes.

The module does not fetch caption files, parse SRT or VTT data, authenticate requests, or render video controls. A consumer typically passes the resulting URL to a video track integration such as the host application's captions or media playback layer.

## Architecture Overview

The module is a small, functional URL-derivation layer. Endpoint configuration enters through `CaptionsEndpoints`; pure helpers then produce a relative URL, optionally rebase it, and return it to the caller.

```mermaid
flowchart LR
    Entity["Video entity or identity"] --> Derive["Caption URL derivation"]
    Runtime["Chat runtime endpoints"] --> Config["CaptionsEndpoints"]
    Config --> Derive
    Derive --> Default["Same-origin captions path"]
    Derive --> Proxy["Embedder captions path"]
    Default --> Track["Video track consumer"]
    Proxy --> Track
    Track --> Api["Captions API"]
```

### Runtime Placement

The application consumes this functionality from the upstream frontend-core artifact rather than defining a local captions implementation. The current ecosystem facts identify that dependency as the preview package version `0.0.977`. The module is therefore reusable across views and host applications while allowing each host to provide its own endpoint prefix.

## Core Types

### Captions Endpoints

`CaptionsEndpoints` is the endpoint configuration slice required by this module:

- `captionsUrlPrefix?: string` — a plain path base for the captions route, without query parameters.
- When unset or empty, the module uses `/api/captions`.
- An embedder can provide a path such as `/content/api/captions`.

The type is intentionally small so consumers can pass the relevant portion of `ChatRuntime.endpoints` without adapting the complete runtime object.

### Caption SRT Fields

`CaptionSrtFields` describes the minimum entity shape needed for content-aware URL derivation:

- `id: string | number` — the entity identifier.
- `srt_content?: string | null` — main-video subtitle content.
- `highlight_srt_content?: string | null` — highlight-reel subtitle content.

Both content fields are optional and nullable because an entity may not have generated subtitles yet.

### Entity Caption Urls

`EntityCaptionUrls` contains the derived fields:

- `captionsUrl?: string` — the main-video captions URL.
- `highlightCaptionsUrl?: string` — the highlight-reel captions URL.

`getEntityCaptionUrlsById` returns the same two fields as required strings because identity-only derivation always produces route addresses, even when the server later responds with no caption content.

## URL Model

The default route is `/api/captions`. A URL consists of an entity type, an entity identifier, and, when content is available, a cache-busting query value.

```text
/api/captions/{entityType}/{entityId}?v={contentHash}
/api/captions/{entityType}/{entityId}?v={contentHash}&variant=highlight
```

For an embedder with `captionsUrlPrefix` set to `/content/api/captions`, the same logical URLs are rebased to:

```text
/content/api/captions/{entityType}/{entityId}?v={contentHash}
/content/api/captions/{entityType}/{entityId}?v={contentHash}&variant=highlight
```

The `entityType` value is intentionally a string rather than a closed local enum. The receiving reverse-proxied route determines which entity-type discriminators it accepts.

## Public Functions

### `getCaptionsUrl`

`getCaptionsUrl(entityType, entityId, srtContent?, options?)` builds a same-origin relative URL.

Behavior:

1. If `srtContent` is absent, empty, or null, return `undefined`.
2. Compute a cache token from the SRT content length and its first eight characters after whitespace removal.
3. Append `variant=highlight` when `options.variant` is `highlight`.
4. Return a URL rooted at `/api/captions`.

The cache token changes when generated content changes in common cases, helping iOS Safari avoid reusing a stale `<track>` source after subtitle regeneration.

### `rebaseCaptionsUrl`

`rebaseCaptionsUrl(endpoints, url)` changes only URLs that begin with `/api/captions/`.

- A missing URL is returned unchanged.
- A non-captions URL is returned unchanged.
- An unset or default prefix leaves the URL unchanged.
- A custom prefix replaces only the default route prefix and preserves the entity path and query string.

The generic return type preserves `null` and `undefined` values for pass-through inputs, while a rebased URL is returned as a string.

### `buildCaptionsUrl`

`buildCaptionsUrl(endpoints, entityType, entityId, srtContent?, options?)` combines `getCaptionsUrl` and `rebaseCaptionsUrl`. It is the preferred function when a caller has runtime endpoint configuration because it supports both the hub and proxied embedders through one entry point.

### `getEntityCaptionUrls`

`getEntityCaptionUrls(endpoints, entityType, entity)` is the complete-entity helper. It derives the main and highlight URLs from `srt_content` and `highlight_srt_content` respectively.

If the entity is null or undefined, it returns an empty object. If only one SRT field exists, only its corresponding URL is defined. The highlight URL is generated with `variant=highlight`, while the main URL has no variant parameter.

### `getEntityCaptionUrlsById`

`getEntityCaptionUrlsById(endpoints, entityType, entityId)` is intended for lightweight surfaces that have an entity identity but intentionally omit large SRT columns, such as hydrated chat-card rows.

It returns both route addresses without a `v` cache token:

- Main captions: `{base}/{entityType}/{entityId}`
- Highlight captions: `{base}/{entityType}/{entityId}?variant=highlight`

This can cause a silent 404 track request for an entity without subtitles. The function accepts that trade-off so callers do not need to load heavy caption content merely to construct a track URL.

### `captionsEntityTypeForDocType`

`captionsEntityTypeForDocType(docType)` maps a chat document type to the captions route entity type. It returns `podcast_episode` for the special input `podcast`; all other document types pass through unchanged.

This keeps the alias in one place instead of requiring each card or view to implement its own podcast mapping.

## Data And Control Flow

The content-aware path uses SRT metadata to decide whether a URL should exist and to derive its cache token. Endpoint configuration affects only the base path; it does not alter entity identifiers, variants, or cache-token calculation.

```mermaid
flowchart TD
    Start["Receive entity and endpoint configuration"] --> Present{{"Entity present?"}}
    Present -->|"No"| Empty["Return empty caption URL object"]
    Present -->|"Yes"| Main["Read main SRT content"]
    Main --> MainPresent{{"Main content present?"}}
    MainPresent -->|"Yes"| MainUrl["Build main URL with content hash"]
    MainPresent -->|"No"| Highlight["Read highlight SRT content"]
    MainUrl --> Highlight
    Highlight --> HighlightPresent{{"Highlight content present?"}}
    HighlightPresent -->|"Yes"| HighlightUrl["Build highlight URL with variant"]
    HighlightPresent -->|"No"| Rebase["Resolve configured captions base"]
    HighlightUrl --> Rebase
    Rebase --> Result["Return caption URL fields"]
```

For identity-only callers, both URLs are created directly from the resolved base. No SRT hash is possible because the content is deliberately unavailable.

## Component Interaction

A typical complete-entity consumer follows this interaction sequence:

```mermaid
sequenceDiagram
    participant View as Video view
    participant Core as Features Captions Url
    participant Runtime as Runtime endpoints
    participant Track as Track consumer
    participant Api as Captions API
    View->>Core: Provide entity type, entity row, and endpoints
    Core->>Runtime: Read captionsUrlPrefix
    Runtime-->>Core: Return configured prefix or none
    Core-->>View: Return main and highlight URLs
    View->>Track: Assign selected URL to caption track
    Track->>Api: Request caption resource
    Api-->>Track: Return caption content or not found
```

The module is not involved after URL derivation. Track loading, server responses, and fallback behavior remain responsibilities of the consuming media feature.

## Cache-Busting Semantics

When content is supplied, `getCaptionsUrl` computes:

```text
{length}-{first-eight-non-whitespace-characters}
```

The token is not a cryptographic digest. It is a lightweight freshness marker designed for the browser caching behavior described in the source implementation. It is attached as the `v` query parameter and is recalculated independently for main and highlight SRT content.

When the URL is built by identity alone, no token is added. The server's cache headers then control freshness. Consumers that need immediate freshness after regeneration should use `getEntityCaptionUrls` or `buildCaptionsUrl` with the relevant SRT content instead.

## Integration Guidance

### Use A Configured Runtime Prefix

Pass the endpoint slice directly when the host serves captions under a proxy path:

```typescript
const urls = getEntityCaptionUrls(
  runtime?.endpoints,
  entityType,
  videoEntity,
)
```

When `runtime?.endpoints` has no `captionsUrlPrefix`, the result uses the same-origin `/api/captions` route. When it has a custom prefix, both URLs use that prefix.

### Choose The Correct Derivation Helper

Use `getEntityCaptionUrls` when the entity includes SRT fields and content-aware cache busting is useful. Use `getEntityCaptionUrlsById` when only the entity type and ID are available or when loading SRT columns would be unnecessarily expensive.

Use `buildCaptionsUrl` for a single URL when the caller already knows which SRT field and variant it needs. Prefer the shared entity helper when both main and highlight tracks are relevant.

### Preserve The Variant Contract

The only supported variant in this module is `highlight`. Do not encode the highlight column by inventing a second route or an ad hoc query key. The module's contract is:

- Main video captions use the base route with no `variant` parameter.
- Highlight captions use the same route with `variant=highlight`.

### Keep Endpoint Prefixes As Path Bases

`captionsUrlPrefix` should be a path base without query parameters. Query parameters belong to the URL builder so that cache tokens and the highlight variant remain correctly composed.

## Edge Cases And Failure Modes

| Situation | Result |
|---|---|
| Main SRT content is null or empty | Main URL is undefined for content-aware derivation. |
| Highlight SRT content is null or empty | Highlight URL is undefined for content-aware derivation. |
| Entity is null or undefined | `getEntityCaptionUrls` returns an empty object. |
| Endpoint prefix is omitted | The default `/api/captions` base is used. |
| Endpoint prefix is empty | The default `/api/captions` base is used. |
| Existing URL is not under `/api/captions/` | `rebaseCaptionsUrl` returns it unchanged. |
| Existing URL is already on the default base | No rebasing occurs. |
| Identity-only entity has no subtitles | A route URL is still returned; the track request may receive a 404. |
| Document type is `podcast` | It maps to the route entity type `podcast_episode`. |
| Any other document type | It passes through unchanged. |

## Testing Considerations

Tests for this module should verify observable URL behavior rather than implementation details:

- Empty, null, and non-empty SRT inputs.
- Numeric and string entity IDs.
- Main and highlight URL construction.
- Cache-token changes when content length or leading non-whitespace content changes.
- Default and custom endpoint prefixes.
- Rebase pass-through for null, undefined, non-captions, and already-default URLs.
- Entity-level derivation with missing fields and missing entities.
- Identity-only URLs without a cache token.
- The `podcast` to `podcast_episode` document-type alias.

Because the module is pure and has no network or browser state, these cases can be covered with focused unit tests. Integration tests belong in the media or captions consumer that actually assigns URLs to tracks and handles API responses.

## Operational Boundaries

The module assumes that the configured captions route understands the selected entity type, entity ID, and optional `variant=highlight` query parameter. It does not validate those values against a server schema. A mismatch between the configured prefix and the host's reverse-proxy route will produce an invalid or unavailable resource even though URL construction succeeds.

The module also assumes that SRT content is represented as a string. It does not normalize line endings, validate subtitle syntax, or convert SRT to VTT. The captions API is responsible for serving the browser-compatible caption representation.

## Summary

Features Captions Url provides one consistent contract for caption URL generation across OpenFrame video surfaces. It separates route configuration from entity identity, uses available SRT content for lightweight cache invalidation, supports both main and highlight subtitles, and preserves a simple identity-only path for lightweight consumers. Keeping these rules in the shared frontend-core artifact ensures that hub views and proxied embedders address the same captions API semantics without duplicating route or document-type logic.

# Features Mux Origins

The Features Mux Origins module provides the server-safe Mux CDN origins and playback URL helpers used by OpenFrame video features. Its primary responsibility is to constrain small preview players to an appropriate HLS rendition without changing URLs that are not safe or eligible for the Mux optimization.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [mux-origins.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/mux-origins.ts).

## Module Scope

Features Mux Origins is a small, dependency-light boundary between application video features and Mux's public CDN contract. It contains:

- `MUX_STREAM_ORIGIN`, the canonical origin for HLS playback manifests, media segments, and per-asset MP4 renditions.
- `MUX_IMAGE_ORIGIN`, the canonical origin for server-generated Mux thumbnails.
- `MuxMaxResolution`, the supported rendition cap values.
- `toMuxPreviewUrl`, the URL transformation function used for preview playback.

The module is intentionally not a client-marked module. Server-side code can therefore import the origin constants and perform URL or hostname comparisons without receiving a client-reference stub from the framework.

## Ownership And Packaging

| Concern | Implementation |
| --- | --- |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend |
| Source module | `openframe-frontend-core/src/components/features/mux-origins.ts` |
| Public helper | `toMuxPreviewUrl` |
| Module shape | Server-safe TypeScript module |
| Direct external service | Mux CDN |

The frontend application does not reimplement this helper locally. It receives the implementation through the pinned preview package dependency recorded for OpenFrame OSS Frontend.

## Architecture Overview

The module separates stable CDN identity from playback policy. Origin constants identify which URLs belong to Mux, while `toMuxPreviewUrl` applies a manifest-level rendition limit only when the URL can safely accept the `max_resolution` modifier.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Origins["Mux Origin Constants"]
    Core --> Preview["toMuxPreviewUrl"]
    Preview --> Stream["Mux Stream CDN"]
    Origins --> Stream
    Origins --> Images["Mux Image CDN"]
```

## Public Components

### Mux Stream Origin

`MUX_STREAM_ORIGIN` is `https://stream.mux.com`. It represents the Mux playback host for HLS manifests, media segments, and per-asset MP4 renditions.

Consumers should use this constant instead of duplicating the hostname when they need to identify Mux playback URLs. Keeping the value in one server-safe module also permits server-side code to construct a `URL` and inspect its hostname.

### Mux Image Origin

`MUX_IMAGE_ORIGIN` is `https://image.mux.com`. It represents Mux's thumbnail endpoint, whose paths commonly include a playback identifier followed by a thumbnail filename such as `thumbnail.jpg`.

The module does not build thumbnail paths itself. It only exposes the canonical origin so other URL builders and origin checks can share the same value.

### Mux Max Resolution

`MuxMaxResolution` restricts the accepted rendition caps to the following values:

- `720p`
- `1080p`
- `1440p`
- `2160p`

The default used by `toMuxPreviewUrl` is `720p`, which is appropriate for compact preview surfaces such as hover cards.

### To Mux Preview URL

`toMuxPreviewUrl(url, maxResolution = '720p')` returns a URL string. It adds or replaces the `max_resolution` query parameter only when all eligibility checks pass.

The function performs the following steps:

1. Parse the input with the platform `URL` constructor.
2. Return the original string if parsing fails.
3. Require the parsed origin to equal `MUX_STREAM_ORIGIN`.
4. Require the pathname to end in `.m3u8`.
5. Leave signed URLs containing a `token` query parameter unchanged.
6. Set `max_resolution` to the requested supported value.
7. Return the serialized URL.

```typescript
export function toMuxPreviewUrl(
  url: string,
  maxResolution: MuxMaxResolution = '720p',
): string
```

The helper is deliberately a pass-through for non-Mux hosts, non-HLS paths, signed playback URLs, and malformed input. This makes it safe to use at a shared video boundary where the source may be a Mux stream, a Supabase-hosted MP4, a YouTube URL, or another provider.

## URL Eligibility Flow

```mermaid
flowchart TD
    Start["Input playback URL"] --> Parse["Parse with URL constructor"]
    Parse -->|"Parse fails"| ReturnOriginal["Return original URL"]
    Parse -->|"Parsed"| Host["Origin is stream.mux.com?"]
    Host -->|"No"| ReturnOriginal
    Host -->|"Yes"| Hls["Path ends with .m3u8?"]
    Hls -->|"No"| ReturnOriginal
    Hls -->|"Yes"| Signed["Contains token query parameter?"]
    Signed -->|"Yes"| ReturnOriginal
    Signed -->|"No"| Modifier["Set max_resolution"]
    Modifier --> ReturnModified["Return modified URL"]
```

## Data Flow

The function changes the URL at the manifest boundary rather than relying on a player-only setting. This is important because the consuming playback surface passes a `src` URL, and Mux's player-level `maxResolution` option applies when a player is configured with a playback identifier instead.

```mermaid
sequenceDiagram
    participant Surface as Preview Surface
    participant Helper as toMuxPreviewUrl
    participant Mux as Mux Stream CDN
    Surface->>Helper: Provide playback URL and optional resolution
    Helper->>Helper: Parse URL and validate origin, path, and token state
    alt Eligible unsigned Mux HLS URL
        Helper-->>Surface: URL with max_resolution
        Surface->>Mux: Request capped HLS manifest
        Mux-->>Surface: Manifest and selected rendition segments
    else Ineligible URL
        Helper-->>Surface: Original URL unchanged
        Surface->>Mux: Request original source URL
    end
```

## Why The Modifier Is Applied To The Manifest

A manifest-level modifier controls the renditions advertised by Mux before playback begins. This is particularly important for Safari, where native HLS playback does not use `hls.js`; therefore, an `hls.js` option such as `capLevelToPlayerSize` cannot provide the same protection.

The approach also works for the module's source-based playback model. The application passes a complete URL through `src`, so the URL itself is the reliable place to express the rendition cap.

## Pass-Through Behavior

| Input condition | Result | Reason |
| --- | --- | --- |
| Malformed URL string | Original string | The helper must not make unrelated media fail because parsing failed. |
| Non-Mux origin | Original URL | The helper must not attach Mux-specific parameters to another provider. |
| Mux URL without an HLS path | Original URL | MP4 renditions and other paths do not accept this manifest modifier. |
| Mux HLS URL with `token` | Original URL | Mux signed URLs require modifiers to be represented in the token claims. |
| Unsigned Mux `.m3u8` URL | URL with `max_resolution` | The URL is eligible for the preview rendition cap. |

For an eligible URL, an existing `max_resolution` value is replaced with the requested value. The function uses URL query parsing and serialization rather than string concatenation, preserving unrelated query parameters while applying the selected cap.

## Server-Safety Design

The source file is intentionally separate from client-marked video hooks. Server-side hub modules need to use the Mux origins for webhook handling, URL construction, or hostname comparison. If those constants are imported from a module marked `use client`, the framework can replace them with client references that cannot be evaluated safely on the server.

The separation prevents that client-reference poisoning and keeps the constants available to both server and client consumers. The module also has no browser-only APIs, React dependencies, or runtime configuration requirements.

## Integration With Video Features

The code graph identifies `VideoHoverPreviewSurface` in the OpenFrame Frontend Core artifact as a caller of `toMuxPreviewUrl`. This usage supports compact preview players, where a `720p` manifest cap reduces unnecessary rendition selection for a small display area.

Other video surfaces can use the same helper when they meet the same contract:

1. Pass the source URL rather than a playback identifier.
2. Select one of the supported `MuxMaxResolution` values.
3. Treat the return value as the playback source.
4. Allow pass-through behavior for non-Mux and signed sources.

The helper should remain a URL policy utility, not a player component. Player lifecycle, autoplay, controls, captions, and playback error handling belong to the consuming video feature.

## Example Usage

```typescript
import { toMuxPreviewUrl } from '@flamingo-stack/openframe-frontend-core'

const previewSource = toMuxPreviewUrl(
  'https://stream.mux.com/example-playback-id.m3u8',
  '720p',
)

// Use previewSource as the video element or player source.
```

For a non-Mux source, the result remains unchanged:

```typescript
const source = 'https://media.example.test/video.mp4'
const previewSource = toMuxPreviewUrl(source)

// previewSource === source
```

## Maintenance Guidance

When modifying this module:

- Keep the Mux origins in this server-safe file.
- Treat the origin values as part of Mux's public API contract.
- Preserve pass-through behavior for malformed, non-Mux, non-HLS, and signed URLs.
- Add a new `MuxMaxResolution` value only when Mux supports it and the preview policy requires it.
- Avoid moving the constants into a client-marked module.
- Update consumers and tests in the owning library when changing URL eligibility or serialization behavior.

## Testing Considerations

The most valuable test cases are table-driven URL transformations covering:

- An unsigned Mux HLS URL with the default `720p` cap.
- An unsigned Mux HLS URL with each supported cap.
- An HLS URL that already has unrelated query parameters.
- An existing `max_resolution` parameter that must be replaced.
- A signed HLS URL containing `token`.
- A Mux MP4 URL.
- A non-Mux HLS URL.
- A malformed URL string.

Tests should assert both the exact pass-through string for excluded inputs and the parsed query parameters for transformed inputs. This guards the module's most important contract: apply a narrowly scoped Mux optimization without altering unrelated media sources.

## Operational Summary

Features Mux Origins is a shared URL policy boundary rather than a standalone UI feature. It centralizes Mux CDN identity, keeps server-side imports safe, and applies a manifest-level rendition cap for eligible preview playback. Its conservative pass-through behavior lets the same video pipeline support Mux, signed Mux playback, MP4 assets, and other media providers without provider-specific branching in every caller.

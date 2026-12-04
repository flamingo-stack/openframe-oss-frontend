# Utils Youtube Poster

The Utils Youtube Poster module defines the canonical poster-image URL for public YouTube videos. It provides one small, server-safe utility that is shared by video playback and server-rendered metadata so that the application uses a reliable thumbnail size instead of guessing among YouTube's optional thumbnail variants.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its source is [`youtube-poster.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/youtube-poster.ts).

## Purpose and Scope

The module has one responsibility:

- Convert a YouTube video identifier into the stable `hqdefault.jpg` poster URL served by `i.ytimg.com`.

It deliberately does not:

- Validate whether a video identifier exists.
- Fetch or probe remote thumbnails.
- Select a thumbnail size based on video quality.
- Render React components.
- Access browser APIs.
- Provide a sharper custom poster when a caller already knows that a different thumbnail exists.

This narrow scope makes the utility suitable for both browser and server execution.

## Module Architecture

`youtubePosterUrl` is a pure formatting function. The caller supplies a video identifier, and the function returns a deterministic URL. No application state, network request, configuration, or external runtime service is required by the function itself.

```mermaid
flowchart LR
    Caller["Video Player or Server Metadata"] --> Utility["youtubePosterUrl"]
    Utility --> Encoder["encodeURIComponent(videoId)"]
    Encoder --> Poster["i.ytimg.com/vi/<id>/hqdefault.jpg"]
    Poster --> Consumer["Poster Image or Metadata Consumer"]
```

### Core Component

| Component | Role | Runtime Characteristics |
| --- | --- | --- |
| `youtubePosterUrl(videoId: string): string` | Builds the canonical YouTube poster URL | Pure, synchronous, server-safe, and free of React and browser APIs |

## Canonical Poster Policy

The module always uses `hqdefault.jpg`, rather than selecting a seemingly higher-resolution thumbnail such as `maxresdefault.jpg` or `sddefault.jpg`.

This policy addresses several reliability constraints documented next to the implementation:

- `maxresdefault` is only produced for uploads of 720p or higher.
- `sddefault` is absent for some older videos.
- WebP thumbnail copies can be absent at every size.
- A missing WebP source can prevent a picture-based image from falling back to its JPEG image.
- A poster URL that returns `404` can produce a blank poster and unnecessary crawl errors.
- `hqdefault.jpg` is expected to exist for every public video.

The result is a conservative, reliable default. A caller may supply a sharper poster independently when it has authoritative knowledge that the selected source exists.

## URL Construction

For an input video identifier, the function performs two operations:

1. Encode the identifier with `encodeURIComponent`.
2. Insert the encoded value into the fixed URL template:

`https://i.ytimg.com/vi/<encoded-video-id>/hqdefault.jpg`

```typescript
export function youtubePosterUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}
```

The function does not normalize, trim, parse, or otherwise interpret the identifier. Encoding is the only transformation applied to the caller-provided value.

## Data Flow

The data flow is intentionally linear and has no asynchronous stage.

```mermaid
flowchart TD
    Input["Video ID string"] --> Encode["Encode identifier for URL path"]
    Encode --> Compose["Compose fixed YouTube URL"]
    Compose --> Output["Poster URL string"]
    Output --> Browser["Image Request by Consumer"]
```

The utility itself stops at the poster URL string. The subsequent image request is made by the consuming player, image element, metadata processor, or crawler, not by `youtubePosterUrl`.

## Component Interaction

The function is intended to be the shared rule for at least two classes of consumers:

- The video player, including the YouTube video path represented by the source comment as `<Video kind="youtube">`.
- Servers or server-side processes that state a video's thumbnail, including structured data and stored poster values.

```mermaid
sequenceDiagram
    participant Player as Video Player
    participant Metadata as Server Metadata
    participant Utility as youtubePosterUrl
    participant YouTube as YouTube Image Host
    Player->>Utility: Provide video identifier
    Utility-->>Player: Return canonical hqdefault JPEG URL
    Metadata->>Utility: Provide video identifier
    Utility-->>Metadata: Return canonical hqdefault JPEG URL
    Player->>YouTube: Request poster when needed
    Metadata-->>YouTube: Reference poster URL in generated output
```

Both consumers use the same URL rule, which avoids a mismatch where the player and structured metadata choose different thumbnail variants.

## Process Flow

```mermaid
flowchart TD
    Start["Receive video ID"] --> Encode["Apply encodeURIComponent"]
    Encode --> FixedPath["Use fixed vi path"]
    FixedPath --> FixedSize["Use hqdefault.jpg"]
    FixedSize --> Return["Return URL without network access"]
```

There are no conditional branches in the implementation. Thumbnail availability checks and custom poster selection belong to callers that have additional knowledge about the video or its media source.

## Reliability and Media Behavior

YouTube's thumbnail paths are predictable, but thumbnail availability is not uniform across videos. The module therefore optimizes for a dependable fallback rather than maximum possible resolution.

The selected image is documented as a 4:3 image with the video's 16:9 content letterboxed inside it. When a consumer displays it in a 16:9 frame with `object-cover`, the surrounding black bars are cropped away. This allows the stable `hqdefault.jpg` asset to serve as a practical poster in a widescreen presentation.

The module does not use WebP. This is intentional: a missing WebP asset can make a `<picture>` source fail without reliably falling back to the JPEG image. Using the JPEG URL directly avoids that failure mode for the canonical poster.

## API Contract

### `youtubePosterUrl`

**Signature:** `youtubePosterUrl(videoId: string): string`

**Input:**

- `videoId`: The identifier to place in the YouTube thumbnail path. The function accepts a string and does not perform semantic YouTube ID validation.

**Output:**

- A string using the fixed `https://i.ytimg.com/vi/` host, the encoded input, and the `hqdefault.jpg` filename.

**Side effects:**

- None. The function does not access the network, mutate state, read configuration, or interact with the DOM.

**Error behavior:**

- The implementation does not explicitly throw for invalid video content because it performs no validation or network lookup. JavaScript's `encodeURIComponent` behavior applies to the supplied string.

## Usage Pattern

A consumer can use the function wherever it needs the shared canonical poster rule:

```typescript
const posterUrl = youtubePosterUrl(videoId);
```

The returned value can then be passed to the consumer's video or image configuration. A caller with a verified, higher-resolution asset may use that asset instead of this default, but should preserve this utility as the fallback rule when thumbnail availability is uncertain.

## Testing Considerations

Tests for this module should focus on the observable URL contract:

1. A normal identifier is inserted into the expected YouTube path.
2. The filename is always `hqdefault.jpg`.
3. Reserved characters are percent-encoded before insertion.
4. The function is deterministic for the same input.
5. Calling the function does not require a browser environment or network access.

Because the function is pure and synchronous, unit tests do not need a DOM, React renderer, mocked fetch implementation, or YouTube service.

## Operational Considerations

- The returned URL points to an external YouTube image host, so the consuming application remains subject to remote availability and content policies after URL construction.
- The utility guarantees a stable URL policy, not that a private, removed, or otherwise inaccessible video will display successfully.
- The function does not protect against an empty or malformed identifier. Validation, required-field handling, and user-facing fallback behavior belong to the caller.
- Any change to the thumbnail filename or host should be treated as a cross-consumer behavior change because the utility is intended to coordinate player posters and server-generated thumbnail references.

## Summary

Utils Youtube Poster is a focused shared utility around `youtubePosterUrl`. It encodes the supplied video identifier and returns the reliable JPEG thumbnail path `hqdefault.jpg`. By avoiding optional resolution variants, WebP assets, browser APIs, and network probes, the module provides one deterministic poster rule that can be reused consistently by playback and server-side metadata generation.

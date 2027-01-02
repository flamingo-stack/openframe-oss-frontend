# Youtube Poster

The Youtube Poster module defines the canonical fallback poster URL for public YouTube videos. It is a small, server-safe utility from the OpenFrame Frontend Core library, consumed by the player and by server-side code that emits video thumbnails, structured data, or stored poster references.

The module intentionally favors a thumbnail that is consistently available over a potentially sharper thumbnail that may return `404 Not Found`. Callers that have independently verified a larger YouTube thumbnail can still provide that image as their own poster.

## Purpose

Youtube Poster centralizes one rule for poster selection:

- Always use YouTube's `hqdefault.jpg` thumbnail.
- Encode the supplied video ID as a URL component.
- Return a fully qualified URL on `i.ytimg.com`.
- Keep the implementation independent of React and browser APIs so it can run in both browser and server environments.

The exported function is `youtubePosterUrl(videoId: string): string`.

## Module Location and Ownership

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source file is [`youtube-poster.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/youtube-poster.ts).

The OpenFrame OSS Frontend application consumes the library artifact at the pinned package reference recorded for this repository. This module does not publish an independent runtime service or make a network request itself; it constructs a URL for the eventual image consumer.

## Architecture Overview

Youtube Poster is deliberately a leaf utility. The player and server-side presentation paths depend on the same URL builder, while YouTube serves the resulting image when a browser, crawler, or image loader requests it.

```mermaid
flowchart LR
    Player["YouTube Video Player"] --> Poster["youtubePosterUrl"]
    Structured["Structured Data"] --> Poster
    Stored["Stored Poster Metadata"] --> Poster
    Poster --> URL["i.ytimg.com Thumbnail URL"]
    URL --> YouTube["YouTube Image Delivery"]
```

This arrangement prevents different parts of the application from independently guessing thumbnail sizes or formats.

## Public API

### `youtubePosterUrl`

```typescript
export function youtubePosterUrl(videoId: string): string
```

The function accepts a YouTube video identifier and returns this shape:

```text
https://i.ytimg.com/vi/<encoded-video-id>/hqdefault.jpg
```

For example, an identifier such as `pqeJFYwnkjE` produces:

```text
https://i.ytimg.com/vi/pqeJFYwnkjE/hqdefault.jpg
```

The function does not validate whether the identifier exists on YouTube, fetch the image, inspect its dimensions, or select among multiple thumbnail sizes. Those responsibilities remain with the caller or with YouTube's image delivery service.

## URL Construction

The construction process has three deterministic steps:

1. Receive the video ID as a string.
2. Apply `encodeURIComponent` to protect the path segment from characters that could change URL interpretation.
3. Insert the encoded value into YouTube's stable `hqdefault.jpg` path.

```mermaid
flowchart TD
    Input["Video ID"] --> Encode["Encode Path Segment"]
    Encode --> Compose["Compose i.ytimg.com URL"]
    Compose --> Output["hqdefault.jpg Poster URL"]
```

Because the video ID is encoded before interpolation, callers can safely pass identifiers containing characters that require URL escaping. The function still treats the entire input as one identifier and does not parse watch URLs, short URLs, query parameters, or fragments.

## Thumbnail Selection Policy

### Why `hqdefault.jpg` Is the Default

YouTube exposes several thumbnail sizes, but availability is not uniform across public videos:

- `maxresdefault` is generally available only for uploads with sufficiently high source resolution.
- `sddefault` is absent for some older videos.
- WebP variants under `/vi_webp/` are absent for some videos at every size.
- A missing WebP source in a `picture`-based implementation can prevent the JPEG fallback from being used as intended.

The module therefore uses `hqdefault.jpg`, documented by the implementation as the thumbnail that exists for every public video. This reduces broken image requests during page crawls and avoids blank posters in the player.

### Aspect Ratio Behavior

The `hqdefault.jpg` image is 4:3, with the video's 16:9 frame letterboxed inside it. When a caller displays the image in a 16:9 box using `object-cover`, the surrounding black bars are cropped away. The utility itself does not apply CSS or manipulate the image; it only supplies the stable source URL.

### Sharper Posters

A caller may use a sharper poster when it has verified that the selected thumbnail exists. That poster should be treated as an explicit override rather than as a replacement for the fallback policy. `youtubePosterUrl` remains the safe default when availability is unknown.

## Data Flow

The function has no internal state and no side effects. Data flows from a caller's video ID to a string result.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Utility as youtubePosterUrl
    participant Consumer as Image Consumer
    participant YouTube as YouTube Image Delivery
    Caller->>Utility: videoId
    Utility-->>Caller: encoded hqdefault URL
    Caller->>Consumer: poster URL
    Consumer->>YouTube: request JPEG thumbnail
    YouTube-->>Consumer: poster image or HTTP response
```

The image request occurs after the function returns and is outside the utility's control. Consequently, network failures, deleted videos, privacy restrictions, and remote service behavior must be handled by the consuming player or rendering surface.

## Component Interaction

The module supports two primary integration paths:

### Player Integration

The YouTube player can use the returned URL as its default poster. This gives the player a known-good JPEG source even when higher-resolution or WebP variants are unavailable. A caller-provided poster can take precedence when the caller has already established that the source exists.

### Server-Side Integration

Server-side rendering and metadata generation can call the same utility without importing React or accessing browser globals. This keeps the poster in structured data, persisted metadata, and the interactive player aligned.

```mermaid
flowchart TD
    VideoId["Video ID"] --> Shared["youtubePosterUrl"]
    Shared --> PlayerPoster["Player Poster"]
    Shared --> StructuredPoster["Structured Data Thumbnail"]
    Shared --> StoredPoster["Stored Poster Reference"]
```

Using one constructor across these surfaces avoids a mismatch where the player displays one image while metadata or stored records reference a different, unavailable size.

## Contract and Invariants

The following behaviors are part of the module's effective contract:

| Concern | Contract |
| --- | --- |
| Input | A string representing a YouTube video ID |
| Output | A string containing an `i.ytimg.com` JPEG URL |
| Thumbnail path | Always `/vi/<encoded-id>/hqdefault.jpg` |
| Encoding | The ID is passed through `encodeURIComponent` |
| Runtime | Safe for browser and server execution |
| Side effects | None |
| Network activity | None inside the function |
| Format negotiation | None; the result is always a JPEG URL |
| Availability checks | None; the function relies on the stable fallback policy |

## Error and Edge-Case Behavior

`youtubePosterUrl` is a pure string formatter, so it does not throw for ordinary string input and does not report remote availability. Important edge cases are therefore defined by URL encoding and by the caller's input quality:

- An empty string creates the `hqdefault.jpg` path with an empty identifier. Callers should prevent empty IDs when a valid video is required.
- Whitespace and reserved characters are encoded as part of the path segment rather than being interpreted as URL syntax.
- A complete YouTube watch URL is not extracted or normalized. Passing one as `videoId` encodes the URL as a single path segment and is not equivalent to passing its video ID.
- A syntactically valid ID can still refer to a removed, private, or unavailable video. The utility does not verify access.
- The function does not distinguish between `youtube.com`, `youtu.be`, or other YouTube URL forms because it accepts IDs, not URLs.

## Operational Considerations

### Reliability

The fixed `hqdefault.jpg` path minimizes avoidable `404` responses compared with guessing `maxresdefault`, `sddefault`, or WebP paths. It is especially important for pages that are crawled frequently or rendered before a caller can perform an availability check.

### Performance

The function performs only string interpolation and URL encoding. It does not add a fetch, cache, retry loop, or image transformation. Performance and caching of the resulting image are controlled by the browser, image component, CDN, or remote image service that consumes the URL.

### Security

Encoding the video ID prevents input characters from being inserted into the URL path as separators or query syntax. This is URL construction hygiene, not authorization: the function does not authenticate requests, sanitize arbitrary HTML, or verify that a video belongs to a particular tenant or user.

## Testing Guidance

Tests for this module should focus on the stable contract rather than on making live requests to YouTube:

1. Verify that a normal video ID produces the `/vi/<id>/hqdefault.jpg` path.
2. Verify that reserved characters are encoded with `encodeURIComponent` semantics.
3. Verify that the result always uses the `hqdefault.jpg` filename.
4. Verify that the function does not add query parameters, fragments, or alternate formats.
5. Verify that the function returns a string without requiring browser globals.

A test should not assume that a larger YouTube thumbnail exists for every video, because the module's purpose is to avoid that assumption.

## Summary

Youtube Poster provides the single canonical fallback for YouTube poster images in OpenFrame Frontend Core. `youtubePosterUrl` converts a video ID into an encoded `hqdefault.jpg` URL, giving players and server-side presentation code a shared, predictable, and broadly available JPEG source. It deliberately leaves validation, rendering, image loading, and optional high-resolution overrides to its callers.

# Features Video

## Overview

The Features Video module is the shared video-rendering boundary for Flamingo platform consumers. It centralizes source selection, YouTube identifier parsing, poster rendering, lazy loading, responsive layout, file playback, captions, and playback failure handling behind one video surface.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The relevant library source is [video.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video.tsx).

The module has one explicitly indexed core utility, `extractYouTubeId`, and the same source file also defines the public `Video` rendering boundary. Callers should use the boundary rather than reimplementing source detection or embedding behavior.

## Module Responsibilities

The Features Video module is responsible for:

- Classifying a source as YouTube, a file, or an automatically detected source.
- Extracting YouTube identifiers from bare IDs and supported URL forms.
- Reserving visual space with a poster or skeleton before a player is ready.
- Deferring below-the-fold playback code until the video approaches the viewport.
- Loading the file player only when a file video is actually drawn.
- Rendering YouTube through a privacy-enhanced iframe facade.
- Rendering HLS and MP4 sources through the file-player path.
- Supporting captions through native track handling in the file-player path.
- Providing centered, fill, wide, and native layout modes.
- Handling first-frame-only previews without introducing a second file-decoding path.
- Reporting explicit playback failures and offering retry behavior for failed YouTube embeds.

## Architecture Overview

The module is a policy and composition layer. It keeps source classification and visual lifecycle decisions in `Video`, while delegating actual file playback to the dynamically loaded file player and YouTube playback to the facade branch.

```mermaid
flowchart TD
    Caller["Feature or page caller"] --> Video["Video boundary"]
    Video --> Classifier["Source classification"]
    Video --> Viewport["Near-viewport gate"]
    Video --> Layout["Layout wrapper"]
    Classifier --> YouTube["YouTube facade"]
    Classifier --> File["File player"]
    File --> Mux["Mux player for HLS or MP4"]
    YouTube --> Iframe["YouTube privacy-enhanced iframe"]
    Video --> Poster["Poster or skeleton"]
    File --> Captions["Native captions track"]
    YouTube --> Failure["Playback failure overlay"]
    File --> Failure
```

## Source Classification

### Explicit Kind Selection

A caller may select a source kind explicitly:

- `kind="youtube"` selects the YouTube facade.
- `kind="file"` selects the file-player path.
- `kind="auto"`, or an omitted kind, selects based on the URL.

Explicit selection is useful when a source is known by the caller but does not use a canonical URL shape. The file path handles both HLS playlists and MP4 files through the same player component.

### Automatic Detection

Automatic detection treats a source as YouTube when it is either:

1. A bare 11-character identifier using the YouTube-safe base62-style alphabet, including `_` and `-`.
2. A URL whose hostname is one of the supported YouTube hosts.

All other values are routed to the file path. URL parsing uses the standard `URL` parser with a placeholder origin so protocol-relative and protocol-less inputs can be classified without requiring a fully qualified URL.

```mermaid
flowchart TD
    Start["Receive video URL"] --> Explicit{{"Explicit kind?"}}
    Explicit -->|"youtube"| YouTube["Use YouTube facade"]
    Explicit -->|"file"| File["Use file player"]
    Explicit -->|"auto or omitted"| Bare{{"Bare 11-character ID?"}}
    Bare -->|"yes"| YouTube
    Bare -->|"no"| Host{{"Supported YouTube hostname?"}}
    Host -->|"yes"| YouTube
    Host -->|"no"| File
```

## `extractYouTubeId`

`extractYouTubeId(url: string): string | null` is the module's indexed core utility. It accepts a possible YouTube source and returns the video ID when the input matches a supported shape. It returns `null` for empty, malformed, or non-YouTube inputs.

### Supported Input Shapes

The utility recognizes:

- A bare 11-character ID, such as `dQw4w9WgXcQ`.
- A `youtu.be/<id>` URL, using the first non-empty path segment.
- A `youtube.com/watch?v=<id>` URL, using the `v` query parameter.
- A `youtube.com/embed/<id>` URL.
- A `youtube.com/v/<id>` URL.
- A `youtube.com/shorts/<id>` URL.
- Protocol-relative and protocol-less forms that can be parsed against the placeholder origin.

Supported hostnames include `youtube.com`, `www.youtube.com`, `m.youtube.com`, `youtu.be`, `youtube-nocookie.com`, and `www.youtube-nocookie.com`.

### Validation And Safety

The bare-ID expression is anchored and restricted to the expected character set. Path matching is also anchored to the supported YouTube path forms. This avoids the older broad `.*v=` style expression and prevents polynomial-time backtracking on adversarial input.

The function parses the URL before reading its hostname, query parameters, or path. Non-YouTube hosts are rejected even if their paths resemble an embed path.

### Relationship To Rendering

The YouTube facade calls `extractYouTubeId` after the source branch has been selected. If extraction fails, the facade returns no player surface rather than constructing an invalid iframe URL. Automatic kind resolution uses the same bare-ID rule so classification and extraction remain consistent.

## Rendering Lifecycle

The video lifecycle is designed to avoid empty boxes, layout shifts, and unnecessary player code.

```mermaid
sequenceDiagram
    participant Caller
    participant Video
    participant Browser
    participant Player
    Caller->>Video: Provide source and display options
    Video->>Browser: Render poster or skeleton box
    Browser->>Video: Video approaches viewport
    Video->>Player: Mount selected playback branch
    Player-->>Video: Report playback state or failure
    Video-->>Caller: Display playback surface or recovery action
```

### Loading Scope And Missing Sources

When a loading scope is active and no URL is available, or when the caller sets the loading option, the module renders a rectangular unified skeleton. When loading is complete but no URL exists, it renders nothing.

This distinction allows a page to reserve space while data is loading without presenting a non-functional player after the data model has settled.

### Lazy Viewport Loading

Lazy loading is enabled by default. A video below the near-viewport threshold renders its poster into the reserved target. Once the target approaches the viewport, the selected player branch is mounted.

Setting `lazy={false}` bypasses this gate. This is intended for callers that need the player mounted immediately, such as a surface that controls playback before it becomes visible.

### File Player Loading

The file player module is loaded dynamically the first time a visible file video subscribes to it. The module keeps a shared loaded component and a listener set, so multiple file videos reuse the same loaded player rather than starting separate imports.

During the import, `FilePlayerFallback` preserves the player-sized poster box. If the import fails, the load state is cleared so a later file video can retry the import.

## Playback Branches

### YouTube Facade

The YouTube branch initially displays a poster and a shared play badge. The iframe is not mounted until the user activates the facade or a caller requests automatic activation.

The embed uses `youtube-nocookie.com`, enables the YouTube postMessage state channel, and includes the parent page origin when running in a browser. The facade also sets a strict-origin referrer policy so YouTube can authorize embedding when the surrounding page uses a restrictive referrer policy.

The facade handles the following states:

- **Inactive:** poster, play affordance, optional caption, and no iframe.
- **Activated:** iframe mounted and playback controlled by the YouTube embed.
- **Playing:** the iframe is blurred after a short delay to accelerate control fading.
- **Ended:** the iframe is removed so the residual recommendation grid is not left visible.
- **Explicit error:** an error overlay is shown and retry remounts a fresh iframe.
- **Suspended:** a transition posts `pauseVideo` or `playVideo` before a surrounding close animation unmounts the iframe.

The implementation deliberately does not stop playback for outside clicks, Escape, or tab switching. Natural completion and explicit embed errors are the state changes that tear down or replace the active player.

Poster selection tries the caller-provided poster first, then the configured poster resolver, and finally YouTube's `hqdefault` poster. Failed poster candidates are skipped in order.

### File Playback

The file branch delegates to the dynamically loaded file player. The underlying Mux player supports both:

- HLS playlists using `.m3u8`, with browser-appropriate HLS handling.
- Plain `.mp4` files through the underlying video element.

The branch accepts playback properties selected by `pickFilePlayback`, including the caller's poster, mute state, playback controls, captions URL, and other file-specific options represented by the shared video types.

### First-Frame Preview

When `firstFrameOnly` is enabled for a file source, the module uses the same file-player pipeline with a `#t=0.1` media fragment, muted playback, and chromeless presentation. Reusing the file-player path is important for HLS sources, which a plain video element may not decode in Chromium.

The preview uses a transparent media background so the card surface remains visible until the first frame is decoded. It also retains the shared preload and Save-Data behavior.

## Layout Modes

The layout wrapper is applied after the playback branch is selected so both YouTube and file surfaces receive consistent geometry.

| Layout | Behavior | Typical Use |
| --- | --- | --- |
| `centered` | Centers a bordered, rounded 16:9 surface with a maximum width of `max-w-3xl`. | Detail pages |
| `fill` | Positions the video absolutely across the containing box. | Carousel slides and media overlays |
| `wide` | Creates a full-width, in-flow 16:9 theater surface with a dark background. | Wide dialogs and entity video surfaces |
| `native` | Leaves sizing to the caller and preserves the source surface's intrinsic or supplied aspect ratio. | Cards, bites, and blog layouts |

YouTube always reserves a 16:9 box. Native callers are expected to provide their own aspect-ratio container when they need portrait, square, or non-16:9 presentation.

## Poster And Skeleton Strategy

The module uses real image elements for posters instead of CSS background images. This makes posters discoverable by browser image prioritization and allows priority posters to be fetched early. The poster occupies the same reserved geometry as the eventual player to prevent layout movement during hydration, dynamic import, and metadata loading.

A caller-provided poster takes precedence. For YouTube, the module can use a configured poster resolver and then fall back to the stable `hqdefault` thumbnail. For file playback, the supplied poster is passed to the file player and its loading fallback.

## Captions And Accessibility

File captions are passed through the file-player path and rendered as native track children when a captions URL is available. This keeps caption behavior aligned with browser media controls.

The YouTube facade provides an accessible iframe title and gives its inactive button an accessible label in the form `Play: <title>`. Poster images use meaningful alternative text in the interactive facade and empty alternative text in the non-interactive reserved poster box because the latter is decorative.

The shared play badge communicates the primary activation affordance. Minimal controls can be enabled for surfaces that provide their own surrounding interaction model; this disables YouTube controls, fullscreen, keyboard controls, and selected overlays in the embed URL.

## Failure Handling

Playback failures are treated separately from poster failures:

- A poster load failure advances to the next known candidate when one exists.
- A YouTube embed error displays `VideoErrorOverlay` and records the failure through `reportPlaybackFailure`.
- Retrying a YouTube error increments a reload nonce, which forces a new iframe element and therefore a clean cross-origin player initialization.
- A failed dynamic file-player import is forgotten so a subsequent mount can attempt loading again.

The implementation intentionally avoids a timeout-based YouTube watchdog. A player that does not report `PLAYING` may still be healthy, blocked by browser autoplay policy, or waiting for user interaction; only an explicit embed error is considered definitive.

## Dependency Relationships

The supplied implementation comes from the OpenFrame frontend library rather than being defined locally in the OpenFrame OSS Frontend application. The application consumes the pinned preview artifact `@flamingo-stack/openframe-frontend-core@0.0.977`.

Within the library source, the module composes these verified neighboring concerns:

- Shared video types and source-specific property selection from the video-shared implementation.
- The file player implementation, dynamically imported only for visible file videos.
- The shared video play badge for YouTube activation.
- Near-viewport observation for lazy mounting.
- Endpoint runtime configuration for optional YouTube poster resolution.
- Image sizing and image rendering shims for poster delivery.
- Loading-scope and unified-skeleton primitives for data-loading states.

These dependencies are implementation details behind the `Video` boundary. Callers should not duplicate their routing, poster fallback, or player-loading policies.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Artifact["Frontend core artifact"]
    Artifact --> Video["Features Video"]
    Video --> Types["Shared video types"]
    Video --> Runtime["Endpoint runtime"]
    Video --> Viewport["Near-viewport hook"]
    Video --> Image["Image and poster utilities"]
    Video --> File["Lazy file player"]
    Video --> Badge["Shared play badge"]
```

## Integration Guidance

### Choosing A Source Kind

Use automatic detection for ordinary YouTube URLs, bare YouTube IDs, HLS URLs, and MP4 URLs. Use an explicit kind when the input is supplied by an external model or database whose format is known independently of its URL.

### Choosing A Layout

Use `native` when the parent owns the aspect-ratio contract. Use `centered` for a standalone detail surface, `wide` for a full-width in-flow theater, and `fill` only when the parent already establishes a positioned media frame.

### Choosing Lazy Behavior

Keep the default lazy behavior for below-the-fold content, galleries, cards, and lists. Disable lazy behavior only when immediate mounting is required for programmatic playback or a visible player that must respond before intersection observation completes.

### Providing Posters

Prefer a known poster URL from the content model. This avoids an avoidable poster lookup and gives the page control over the visual cover. YouTube still retains resolver and `hqdefault` fallbacks when the supplied poster is unavailable.

## Operational Considerations

- The file player and HLS support are intentionally not part of the initial page script for pages that do not draw file videos.
- Posters reserve geometry before hydration and player import, reducing cumulative layout movement.
- YouTube embeds use the privacy-enhanced host and do not mount until activation unless automatic activation is requested.
- URL parsing is strict and anchored, which limits malformed-input ambiguity and avoids the previously risky broad regular-expression pattern.
- The module is client-side code and expects browser APIs for viewport observation, iframe messaging, image loading, and media playback.

## Testing Considerations

Tests and integrations should cover:

- Every accepted `extractYouTubeId` input shape.
- Rejection of non-YouTube hosts and malformed URLs.
- Agreement between automatic kind resolution and bare-ID extraction.
- Poster fallback ordering when one or more images fail.
- Lazy poster rendering followed by player mounting near the viewport.
- Dynamic file-player loading and fallback behavior.
- HLS, MP4, first-frame, and captions configurations.
- YouTube activation, suspension, natural end, explicit errors, and retry.
- Geometry consistency across all layout modes.
- Accessible titles and play labels.

## Summary

Features Video is the single rendering boundary for public video surfaces. Its central design choice is to separate lightweight initial presentation from expensive playback resources: posters and skeletons appear immediately, YouTube iframes mount on activation, and the file player is dynamically loaded only when a visible file video requires it. `extractYouTubeId` provides the strict, reusable identifier parser that keeps routing, poster selection, and carousel-style inputs consistent.
# Features Video File Player

The Features Video File Player module provides the file-backed video renderer used by the shared video system. It wraps `MuxPlayer` for on-demand HLS and MP4 playback, then coordinates authenticated captions, hover playback, autoplay policy handling, playback health, retry behavior, iOS fullscreen behavior, and optional player chrome.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed through the library's higher-level `Video` entry point. The player is intentionally lazy-loaded so Mux Player and its HLS-related runtime are fetched only on pages that render file video.

**Source:** [video-file-player.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-file-player.tsx)

## Module Scope

The module has two public exports:

| Export | Kind | Purpose |
| --- | --- | --- |
| `FilePlayer` | React component | Renders and controls an on-demand file video. |
| `FilePlayerProps` | TypeScript interface | Combines the file URL and visual options with the shared playback contract. |

`FilePlayer` is not intended to be imported directly by application pages. The source explicitly defines the shared `Video` component as the public entry point, allowing that component to select and load the file-player implementation on demand.

## Architecture Overview

The player separates rendering from playback policy. `FilePlayer` owns the rendered `MuxPlayer`, while focused hooks own sound state, hover lifecycle, health monitoring, authenticated asset resolution, and platform-specific fullscreen behavior.

```mermaid
flowchart TD
    VideoEntry["Shared Video entry point"] --> FilePlayer["FilePlayer"]
    FilePlayer --> MuxPlayer["MuxPlayer"]
    FilePlayer --> Sound["usePlaybackSound"]
    FilePlayer --> Hover["useHoverPlayback"]
    FilePlayer --> Health["usePlaybackHealth"]
    FilePlayer --> Captions["useAuthedAssetSrc for captions"]
    FilePlayer --> IOS["useIosNativeVideoFullscreen"]
    FilePlayer --> Environment["muxViewerId and player environment"]
    Sound --> MediaElement["Media element"]
    Hover --> MediaElement
    Health --> MediaElement
    Captions --> Track["Native captions track"]
    MuxPlayer --> MediaElement
```

### Library Boundaries

The module assembles behavior from neighboring library features rather than implementing a second playback system:

- `use-file-playback` handles sound, autoplay fallback, hover ownership, event cleanup, and the imperative player handle.
- `video-shared` supplies `VideoFilePlaybackProps`, shared video contracts, failure reporting, and `VideoErrorOverlay`.
- `mux-player-environment` supplies the stable Mux viewer identifier used as metadata.
- `use-video-warmup` detects the browser's Save-Data preference.
- `use-ios-native-video-fullscreen` adapts fullscreen requests for the iOS application shell.
- `video-center-badge` supplies the visual unmute glyph.
- The authenticated asset hook resolves captions for hosts that require request authentication.

## Component Contract

### `FilePlayer`

`FilePlayer` accepts a file URL and shared playback options, creates one media reference, and passes that reference to the playback hooks and `MuxPlayer`.

```typescript
interface FilePlayerProps extends VideoFilePlaybackProps {
  url: string
  poster?: string | null
  muted?: boolean
  className?: string
}
```

The component does not fetch or transform the video URL. The caller supplies `url`; the player passes it to Mux Player as `src`.

### Input Categories

| Category | Props | Behavior |
| --- | --- | --- |
| Source | `url`, `poster` | Identifies the media and optional poster image. |
| Native sound | `muted`, `startMuted`, `autoPlayUnmuted`, `mutedIntent` | Controls initial mute state, autoplay attempts, and host mute intent. |
| Playback | `autoPlay`, `loop`, `startTime`, `preload` | Controls on-demand playback, repetition, load policy, and initial position. |
| Hover | `playOnHover`, `playWhenHovered` | Enables internally owned or externally controlled hover playback. |
| Presentation | `chromeless`, `fit`, `className` | Controls player chrome, media object-fit, and caller styling. |
| Captions | `captionsUrl` | Adds an English default captions track when a usable URL is resolved. |
| Integration | `playerHandleRef`, `onEnded`, `onMutedFallbackChange`, `hideMutedBadge` | Exposes control state, lifecycle notifications, and overlay ownership. |

`playOnHover` and `playWhenHovered` represent different ownership models. `playOnHover` makes the player wrapper listen for pointer entry and exit. `playWhenHovered` lets the host control the state, which is useful for a card or gallery that owns interaction coordination.

## Rendering Model

`FilePlayer` constructs the Mux Player first and then decides whether to wrap it in an overlay container.

- A player is rendered bare when it is chromeless, has no hover behavior, has no controlled hover state, and does not need autoplay or muted-start overlays.
- Otherwise, the player is placed in a relative, full-size wrapper.
- The wrapper receives hover pointer handlers when hover playback is internally owned.
- The player itself does not receive the hover handlers, which keeps the overlay region and media surface coordinated.
- The wrapper renders the internal unmute control and playback failure overlay above the media when needed.

### Player Styling

The player always receives `width: 100%` and `height: 100%`, allowing the caller's aspect-ratio container to determine geometry before media metadata arrives. When enabled:

- `chromeless` maps to Mux's `--controls: none` custom property.
- `fit="cover"` maps to Mux's `--media-object-fit: cover` custom property.
- The accent uses `var(--ods-accent, var(--color-accent-primary))`, preserving the platform accent before Mux's built-in fallback.

```mermaid
flowchart LR
    Props["FilePlayer props"] --> Style["playerStyle"]
    Style --> Size["Full-size media box"]
    Style --> Chrome["Optional chromeless controls"]
    Style --> Fit["Optional cover fit"]
    Size --> Render["MuxPlayer render"]
    Chrome --> Render
    Fit --> Render
```

## Playback Flow

The normal playback path is coordinated by the sound and hover hooks. Autoplay behavior is deliberately explicit because browser policies can reject unmuted playback and, on some platforms, muted playback as well.

```mermaid
sequenceDiagram
    participant Host as Host surface
    participant Player as FilePlayer
    participant Mux as MuxPlayer
    participant Sound as Playback sound
    participant Health as Playback health
    Host->>Player: Render with source and playback options
    Player->>Mux: Mount source, poster, preload, and metadata
    Player->>Sound: Register media reference
    Player->>Health: Register media events when monitored
    alt Autoplay requested
        Sound->>Mux: Attempt muted or unmuted play
        Mux-->>Sound: Playing or refusal
        Sound-->>Player: Muted fallback state
    else Hover requested
        Host->>Player: Pointer enters or controlled hover becomes true
        Player->>Sound: Start hover playback
        Sound->>Mux: Attempt sound after interaction, otherwise muted
        Mux-->>Sound: Playback result
    end
    Mux-->>Health: Error, waiting, stalled, playing, or time update
    Health-->>Player: Failure state or recovered state
```

### Sound and Autoplay

`usePlaybackSound` provides the sound policy:

1. `startMuted` seeds the muted-fallback state before the first paint.
2. `autoPlayUnmuted` attempts playback with sound when the player mounts.
3. If an unmuted attempt is refused while still wanted, playback is retried muted.
4. A muted fallback displays the centered unmute button unless `hideMutedBadge` is true.
5. Clicking the button stops propagation, unmutes the live media element, restores the configured sound volume, and asks the element to play.
6. Any later `volumechange` event that leaves the element unmuted clears the fallback state.
7. If even muted playback is blocked, the shared muted-fallback callback receives a blocked state.

`autoPlay` is passed to Mux Player as `autoPlay="muted"`. `autoPlayUnmuted` is passed as `autoPlay="any"`; the hook still owns the fallback decision. `startMuted` by itself mutes the element but does not start playback unless `autoPlay` is also enabled.

### Hover Playback

`useHoverPlayback` treats one pointer hover as one playback transaction:

- Pointer entry starts playback and records cleanup actions for that hover.
- Pointer exit pauses the media, clears the hover fallback, and prevents late promise settlements from restarting playback.
- Before the page has received a user gesture, playback begins muted and waits for the first activation to restore sound.
- Once the visitor has interacted, the hook attempts sound while respecting `mutedIntent`.
- Interrupted `play()` attempts can be retried while the pointer remains over the player.
- Controlled hover uses the same lifecycle without installing pointer handlers on the wrapper.
- Unmount cleanup ends any active hover transaction.

This design prevents a delayed autoplay refusal or load interruption from starting playback after the user has already left the preview.

## Preloading and Network Behavior

The component always states a preload policy to Mux Player:

- An explicit `preload` prop wins.
- Otherwise, a Save-Data connection uses `preload="none"`.
- Otherwise, the default is `preload="metadata"`.

The metadata default loads enough information for responsive interaction while avoiding a full eager download. Save-Data suppresses even metadata loading until playback is requested.

The component also sets `streamType="on-demand"`, `playsInline`, and `preferCmcd="header"`. Mux cookies are disabled with `disableCookies`; the stable viewer identifier is instead supplied through `metadata.viewer_user_id`.

## Captions and Authenticated Assets

When `captionsUrl` is present, the player resolves it through the authenticated asset mechanism using the accepted content types `text/vtt, */*`. This is important because a native captions `track` request is a browser subresource and does not carry arbitrary application headers.

The resulting URL is rendered as a native English default track:

```text
kind="captions"
srcLang="en"
label="English"
default
```

If the URL is absent or cannot be resolved, no track is rendered. The video itself remains independent of caption availability.

## Playback Health and Recovery

Health monitoring is enabled only when the player is not chromeless. This keeps decorative first-frame surfaces and hover previews from producing noisy failure reports while still monitoring videos a user is actively watching.

The health hook listens to Mux Player events:

| Event | Response |
| --- | --- |
| `error` | Marks playback failed and reports a file playback failure. |
| `waiting` or `stalled` | Starts a stall timer while active playback is expected. |
| `playing` or `timeupdate` | Clears a stall timer and removes the failure state. |
| `pause` | Stops stall monitoring. |

A stall is reported only after the configured stall timeout. The failure overlay says that the video failed to play and exposes a `Try again` action. Retry reloads the media, retains the current time when possible, restores that position after metadata loads, and requests playback again.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Playing: playing
    Playing --> Waiting: waiting or stalled
    Waiting --> Failed: stall timeout
    Waiting --> Playing: playing or timeupdate
    Playing --> Failed: error
    Failed --> Ready: retry
    Failed --> Playing: recovered playback
    Playing --> Ready: pause
```

## Fullscreen and Platform Behavior

`useIosNativeVideoFullscreen` is installed for every player, but it acts only inside the iOS application shell. When Mux requests fullscreen and the underlying WebKit video supports native fullscreen, the hook redirects the request to Apple's `webkitEnterFullscreen()` API.

This avoids element fullscreen behavior that can break safe-area handling in the iOS shell. On browsers and shells without the required capability, the hook does nothing and leaves the normal player behavior intact.

## Imperative Integration

When `playerHandleRef` is supplied, the sound hook exposes an imperative `VideoPlayerHandle` backed by the live media element. The handle supports:

- Reading current time, duration, paused state, and muted state.
- Calling `play()` and `pause()`.
- Calling `setMuted(muted)` while keeping the muted-fallback state consistent.

The handle is suitable for a host surface that transfers playback between a card, a theater view, or a mini-player. `onEnded` is fired from the media element's `ended` event so the host can complete that handoff.

## Data Flow and Failure Boundaries

```mermaid
flowchart TD
    Source["Caller supplies file URL"] --> Player["FilePlayer"]
    Player --> SourceConfig["Mux source configuration"]
    Player --> CaptionConfig["Caption URL resolution"]
    SourceConfig --> Browser["Browser media element"]
    CaptionConfig --> Track["Native VTT track"]
    Browser --> Events["Playback events"]
    Events --> Health["Health monitor"]
    Health --> Overlay["Retry overlay"]
    Health --> Report["Playback failure telemetry"]
    Browser --> SoundState["Mute and autoplay state"]
    SoundState --> Unmute["Reachable unmute control"]
```

The main failure boundaries are intentionally independent:

- A caption resolution failure does not prevent video playback.
- A rejected unmuted autoplay attempt becomes muted playback when the request is still active.
- A rejected muted attempt is represented as blocked state rather than forcing sound.
- A health failure is visible only for monitored players and can be retried without losing the prior position when the source permits it.
- Missing local storage access removes the Mux viewer identifier but does not prevent rendering.

## Integration Guidance

Use the shared `Video` component when adding a new video surface. Select options according to the surface:

- Use `chromeless` for decorative or custom-controlled previews.
- Use `playOnHover` for a self-contained card preview.
- Use `playWhenHovered` when a parent owns hover state across multiple cards.
- Use `hideMutedBadge` only when the host supplies an equivalent reachable unmute control.
- Use `startTime` for a known initial offset; it is applied when the media loads.
- Use `playerHandleRef` when playback must continue across view transitions.
- Provide `captionsUrl` for accessible VTT captions, especially when the host already has an authenticated asset route.
- Avoid using the internal failure telemetry for purely decorative previews; `chromeless` also disables health monitoring.

## Operational Considerations

- The player depends on browser media autoplay policy. Applications should treat muted fallback as a normal state, not an exceptional error.
- Captions must be served as a VTT-compatible resource and must be reachable through the configured asset authentication path when the host requires authentication.
- The caller should reserve the aspect-ratio box before mounting the player so the full-size layout contract can take effect immediately.
- Retry preserves the current position only after the refreshed source reports metadata and only when the new source is long enough to contain that position.
- The module's Mux viewer identity is stored in local storage when available and is sent as metadata rather than through a Mux cookie.

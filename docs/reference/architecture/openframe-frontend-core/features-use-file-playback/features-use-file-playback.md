# Features Use File Playback

The Features Use File Playback module provides the playback behavior used by file-backed video surfaces in OpenFrame. It does not render a player. Instead, it coordinates browser media APIs, autoplay policy fallbacks, hover lifecycle, playback health, retry behavior, and host-controlled player handles.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications such as `apps/web`. Its source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/use-file-playback.ts).

## Purpose and Scope

The Features Use File Playback module answers three operational questions for file video playback:

1. **How should playback start?** It attempts sound when allowed, otherwise starts muted and exposes an unmute path.
2. **When should playback run?** It supports both player-owned pointer hover and host-controlled hover state.
3. **Is playback still healthy?** It detects media errors and prolonged stalls, reports failures, and retries from the previous position.

The module is deliberately separated from visual rendering. A file player, such as the shared `FilePlayer`, supplies the media element and uses the returned state, callbacks, and event handlers to draw controls and overlays.

## Architecture Overview

The module has three cooperating hooks around a small media-element abstraction. `usePlaybackSound` owns autoplay and mute state, `useHoverPlayback` owns hover sessions, and `usePlaybackHealth` owns error and stall state.

```mermaid
flowchart TD
    Host["File Player Host"] --> Sound["usePlaybackSound"]
    Host --> Hover["useHoverPlayback"]
    Host --> Health["usePlaybackHealth"]
    Sound --> Media["Media Element"]
    Hover --> Media
    Health --> Media
    Sound --> Shared["Video Shared Utilities"]
    Health --> Shared
    Sound --> Controls["Mute And Player Controls"]
    Hover --> Controls
    Health --> Overlay["Failure Overlay And Retry"]
```

The module consumes shared video primitives from the neighboring `video-shared` implementation, including autoplay interaction state, failure reporting, stall timeout configuration, file-playback props, and the imperative player-handle type. Those shared definitions establish the contract; this module implements the runtime behavior.

## Core Components

### MediaElement

`MediaElement` is a narrow structural interface for the media object controlled by the hooks. It supports the subset of browser or custom-player behavior required by this module:

- Playback commands: `play`, `pause`, and `load`.
- Playback state: `paused`, `ended`, `currentTime`, and `duration`.
- Audio state: `muted` and `volume`.
- Lifecycle events through `addEventListener` and `removeEventListener`.

This abstraction allows the hooks to work with a native media element or a compatible custom player without depending on a concrete DOM element type. `MediaRef` is the React ref shape used to access it.

### PlaybackSound

`PlaybackSound` is the return contract of `usePlaybackSound`. It exposes:

- `mutedFallback`, indicating that playback is currently running muted because sound was not available or was explicitly requested as muted.
- `playWithSound`, which attempts playback with the requested mute state and falls back to muted playback only when the browser refuses the attempt.
- `playMuted`, which starts muted playback and records that the player is in a muted fallback state.
- `endMutedFallback`, which clears the fallback state.
- `unmute`, the gesture-backed control handler that enables sound and starts playback.

### HoverPlayback

`HoverPlayback` describes how a host starts and stops hover playback:

- `controlled` is true when `playWhenHovered` is explicitly supplied by the host.
- `pointerHandlers` contains `onPointerEnter` and `onPointerLeave` only when the hook owns hover detection through `playOnHover`.

This prevents two sources from competing over the same hover lifecycle. A controlled host receives no pointer handlers, while an independently rendered player receives its own handlers.

### PlaybackHealth

`PlaybackHealth` exposes:

- `failed`, which is true only for a monitored player whose media has failed or stalled.
- `retry`, which reloads the source and attempts to resume from the previous position.
- `playerEvents`, a set of event callbacks intended to be attached by the rendering player.

Decorative players, such as first-frame previews and hover-only surfaces, can set `monitored` to false so they do not report failures or display a retry overlay.

## Sound And Autoplay Behavior

Browsers commonly reject autoplay with sound unless the user has interacted with the page. The sound hook treats that refusal differently from an interrupted playback request:

- A `NotAllowedError` is classified as `refused`.
- Other rejected `play()` calls are classified as `interrupted`.
- Only `refused` playback falls back to muted playback.
- An interruption, such as a rapid hover-out or source replacement, does not silently restart a no-longer-wanted playback request.

The default sound volume is `0.5`. The hook reports muted and blocked state through `onMutedFallbackChange`, allowing a host that draws its own mute badge to stay synchronized.

```mermaid
flowchart TD
    Request["Playback Requested"] --> Attempt["Call play()"]
    Attempt --> Result{{"Playback Result"}}
    Result -->|"Playing"| Playing["Keep Requested Audio State"]
    Result -->|"NotAllowedError"| Refused["Start Muted Fallback"]
    Result -->|"Other Rejection"| Interrupted["Return Interrupted"]
    Refused --> Gesture["User Gesture Or Unmute"]
    Gesture --> SoundOn["Enable Sound And Play"]
```

### Initial Playback

On the first committed render for which the media element exists, the hook can initialize playback based on its options:

- `autoPlayUnmuted` attempts to start with sound.
- `startMuted` sets the element muted immediately.
- `startMuted` combined with `autoPlay` starts muted playback.
- A startup attempt is latched only after the element is available, so a player that mounts later still receives its initialization attempt.

The `volumechange` event clears the muted fallback when any path turns sound on. The `playing` event also clears the blocked flag because successful playback proves that the media is no longer blocked.

### Unmute Control

`unmute` is designed to run from a user click. It stops propagation, prevents the default action, sets `muted` to false, restores the default volume, invokes `play()`, and clears the fallback state. The click is important because it supplies the user gesture that autoplay policy requires.

### Imperative Player Handle

When `playerHandleRef` is provided, `usePlaybackSound` exposes a `VideoPlayerHandle` with operations for:

- Reading current time, duration, paused state, and mute state.
- Calling `play` and `pause`.
- Calling `setMuted` while keeping fallback state consistent.

Element operations are guarded by `onLiveElement`, which absorbs exceptions caused by a player being torn down between an event and its handler.

## Hover Playback

A hover is modeled as one cancellable playback session. Starting a new session closes the previous session, and ending a session runs all registered cleanup functions before pausing the media element.

The hook supports two modes:

1. **Controlled mode:** The host supplies `playWhenHovered`. The hook starts or stops playback when that boolean changes.
2. **Player-owned mode:** The hook returns pointer handlers when `playOnHover` is enabled and no controlled value is supplied.

The host's `mutedIntent` is read when a hover begins. It is not treated as a restart dependency, which prevents a mute toggle from repeatedly restarting playback during an active hover.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> HoverStarting: pointer enter or controlled true
    HoverStarting --> Playing: play succeeds
    HoverStarting --> MutedPlaying: no prior gesture or sound refused
    HoverStarting --> HoverStarting: interrupted and retry remains
    Playing --> Idle: pointer leave or controlled false
    MutedPlaying --> Playing: first gesture enables sound
    MutedPlaying --> Idle: pointer leave or controlled false
    Playing --> [*]: player unmounts
    MutedPlaying --> [*]: player unmounts
```

### Retry Of Interrupted Hover Plays

A player can reject a `play()` call as interrupted while its source is still attaching or loading. This is common when a hover causes a player to mount and the player then loads a source. While the hover remains active, the hook retries up to two additional times when the element is still paused.

The `wanted` predicate prevents late promises from changing state after hover-out. Every asynchronous playback result therefore belongs to the hover session that requested it.

### First-Gesture Activation

If the page has not recorded a user interaction, hover playback starts muted without waiting for a refusal. The hook registers a temporary activation waiter. The first gesture unmutes the still-active hover, restores the default volume, and ends the muted fallback. Ending the hover removes the waiter.

### Hover Diagnostics

Hover-to-playing latency is measured in development. In production it is measured only when `localStorage` contains `VIDEO_PERF_DEBUG`. The diagnostic records the time from hover start until the next `playing` event and logs the result through `console.debug`.

## Playback Health And Recovery

`usePlaybackHealth` monitors only when `monitored` is true. It receives the source URL so that failure telemetry can identify the file being played.

The event model is:

| Event | Behavior |
| --- | --- |
| `error` | Immediately marks playback as failed and reports an `error` failure. |
| `waiting` | Starts a stall timer when playback is active. |
| `stalled` | Starts the same stall timer as `waiting`. |
| `playing` | Clears the stall timer and removes the failed state. |
| `timeupdate` | Treats progress as proof that playback is alive and clears failure state. |
| `pause` | Clears the stall timer because paused media is not stalled. |

Waiting does not immediately display an error. The player must remain active and unable to progress until `VIDEO_STALL_TIMEOUT_MS` elapses. This avoids reporting normal buffering as a permanent failure.

```mermaid
flowchart TD
    Event["Media Event"] --> Error["error"]
    Event --> Buffer["waiting or stalled"]
    Event --> Progress["playing or timeupdate"]
    Event --> Pause["pause"]
    Error --> Failed["Set failed and report error"]
    Buffer --> Active{{"Active and not ended?"}}
    Active -->|"Yes"| Timer["Start stall timeout"]
    Active -->|"No"| Ignore["Do not start timer"]
    Timer --> Timeout["Timeout expires"]
    Timeout --> Stall["Set failed and report stall"]
    Progress --> Recover["Clear timer and failed state"]
    Pause --> Clear["Clear timer"]
```

### Retry Semantics

Retry first clears the failure state, captures the current position, and calls `load()`. Calling `load()` is intentional: `play()` alone cannot restart a failed source. Since loading can rewind the media, the hook waits for `loadedmetadata` and restores the captured `currentTime` when it is greater than zero.

If the refreshed source is shorter than the saved position, the browser's media behavior determines the valid position, effectively allowing playback to begin at the start rather than seeking beyond the new duration. The hook then calls `play()` again. A subsequent autoplay refusal or stall is handled by the normal event callbacks.

## End-To-End Playback Flow

The following sequence shows how a typical monitored hover preview behaves.

```mermaid
sequenceDiagram
    participant Host as File Player Host
    participant Hover as Hover Hook
    participant Sound as Sound Hook
    participant Media as Media Element
    participant Health as Health Hook
    Host->>Hover: Start hover
    Hover->>Sound: Request sound or muted playback
    Sound->>Media: Set muted state and call play()
    Media-->>Sound: playing or rejected promise
    Sound-->>Hover: Return play outcome
    Media-->>Health: Emit playing, waiting, or timeupdate
    Health-->>Host: Update failed state
    Host->>Hover: End hover
    Hover->>Media: Pause and run session cleanup
```

## Integration Contract

A rendering component integrating this module generally performs the following steps:

1. Create a `MediaRef` pointing at the native or custom file player.
2. Call `usePlaybackSound` with autoplay, mute, callback, and optional handle settings.
3. Pass the returned sound controller to `useHoverPlayback` with either controlled or player-owned hover options.
4. Call `usePlaybackHealth` with the media ref, source URL, and a monitoring decision.
5. Attach `playerEvents` to the rendered player and use `failed` to render a retry surface.
6. Use `mutedFallback` and the callback payload from `onMutedFallbackChange` to render mute or blocked indicators.
7. Apply the returned pointer handlers when `controlled` is false.

The hooks do not assume that a particular visual player, overlay, badge, or button exists. Those concerns remain in the consuming file-player and video-preview components.

## Dependency Relationships

The module is part of the shared OpenFrame frontend library rather than an application-local implementation. The application consumes the published `@flamingo-stack/openframe-frontend-core` artifact at the repository's pinned preview version. The file-playback hook relies on the library's neighboring video-shared contracts for:

- `VideoFilePlaybackProps`, which supplies playback options and callbacks.
- `VideoPlayerHandle`, which defines the imperative player API.
- `hasUserInteracted` and `activationWaiters`, which coordinate page-level gesture state.
- `reportPlaybackFailure`, which records file playback failures.
- `VIDEO_STALL_TIMEOUT_MS`, which defines the stall threshold.
- `VideoFailureReason`, which constrains failure telemetry reasons.

The shared video file player consumes this behavior to provide a complete rendered experience, while higher-level video surfaces can reuse the same behavior for cards, previews, and theater-style playback.

## Operational Considerations

- **Browser policy:** Sound is opportunistic. A refused sound attempt must be expected and is represented as a muted fallback rather than an immediate hard failure.
- **Unmount safety:** Media operations and event registration are guarded because asynchronous callbacks can outlive the media element.
- **Race safety:** The `wanted` predicate and hover cleanup prevent late `play()` promises from restarting playback after the user has left.
- **Monitoring scope:** Set `monitored` only for a player whose failure should be visible to the user. Decorative media should not produce failure telemetry.
- **Stall handling:** Buffering is tolerated for the configured timeout. Any progress clears the error state automatically.
- **Resume behavior:** Retry preserves the last known position when metadata permits, but source changes can make that position invalid.
- **Diagnostics:** Development latency logging is automatic; production logging is opt-in through `VIDEO_PERF_DEBUG`.

## Source Reference

The complete implementation is maintained in the OpenFrame OSS Library:

- [use-file-playback.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/use-file-playback.ts)

The source reference is external because this module is supplied by the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend.

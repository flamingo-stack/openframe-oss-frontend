# Features Video Shared

The Features Video Shared module is the common contract and runtime coordination layer for video playback in OpenFrame applications. It is provided by the `@flamingo-stack/openframe-frontend-core` library and is consumed by the application's video entry points, including the YouTube facade and the on-demand file player.

The module centralizes four concerns:

- Shared public prop types for file, YouTube, and automatic video selection.
- Browser interaction tracking for autoplay and hover-preview decisions.
- Playback-failure reporting and retry presentation.
- Narrow forwarding helpers that prevent props from drifting between video layers.

Source: [video-shared.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-shared.tsx)

## Module Role

Features Video Shared is intentionally positioned below the user-facing video components. The YouTube facade and file player import the shared module rather than importing one another. This keeps the implementations independent while ensuring that both branches expose compatible behavior.

The module is not a complete video player. It supplies contracts, browser state, failure recovery, and dispatch-time prop selection. Rendering and vendor-specific playback remain in the video facade and file-player modules.

```mermaid
flowchart LR
    Consumer["Application video surface"] --> Dispatcher["Video dispatcher"]
    Dispatcher --> Shared["Features Video Shared"]
    Shared --> YouTube["YouTube facade"]
    Shared --> FilePlayer["File player"]
    Shared --> Browser["Browser interaction state"]
    Shared --> Failure["Failure event and retry UI"]
```

## Architecture Overview

The module has three cooperating layers:

1. **Public contracts** define the props and handles used by all video variants.
2. **Module-scope browser state** records visitor input and user activation once per page.
3. **Recovery coordination** converts playback failures into a retryable overlay and a host-observable browser event.

The shared file also contains compile-time safeguards. Prop key lists are checked for extra keys and for complete coverage, then `pickFilePlayback` and `pickYouTube` copy only keys that are actually present on the union member.

```mermaid
flowchart TD
    Contracts["Shared prop and handle contracts"] --> FileProps["VideoFileProps"]
    Contracts --> YouTubeProps["VideoYouTubeProps"]
    Contracts --> AutoProps["VideoAutoProps"]
    FileProps --> FileBranch["File playback branch"]
    YouTubeProps --> YouTubeBranch["YouTube playback branch"]
    AutoProps --> Selector["Automatic source selection"]
    BrowserState["Interaction trackers"] --> Autoplay["Autoplay and hover decisions"]
    Recovery["Failure reporting and overlay"] --> Retry["Retry or external watch action"]
```

## Public Type Model

### VideoCommonProps

`VideoCommonProps` contains options shared by every video source:

| Property | Purpose |
| --- | --- |
| `layout` | Selects the wrapper layout: `centered`, `fill`, `native`, or `wide`. |
| `poster` | Supplies a poster or thumbnail URL. |
| `muted` | Requests muted playback by default, especially for autoplay surfaces. |
| `priority` | Marks the poster as high priority for the YouTube facade and LCP-sensitive surfaces. |
| `className` | Adds classes to the underlying player root. |
| `title` | Provides the accessible label for a play control. |
| `lazy` | Controls near-viewport mounting. It defaults to lazy mounting. |
| `minimalControls` | Requests reduced YouTube chrome; it has no effect on file playback. |
| `loading` | Shows the layout skeleton and prevents player mounting while data is loading. |

Lazy mounting keeps the caller's layout box in charge of dimensions. A grid can therefore render posters first and mount players only as their boxes approach the viewport.

### VideoFilePlaybackProps

`VideoFilePlaybackProps` is the single source of truth for file-player behavior. It is mixed into the public file and automatic variants and is also forwarded to the internal file player.

| Property | Purpose |
| --- | --- |
| `captionsUrl` | HTTPS VTT captions URL rendered as a native track. |
| `autoPlay` | Starts muted autoplay on mount. |
| `loop` | Repeats short previews or bites. |
| `chromeless` | Hides file-player controls. |
| `playOnHover` | Attempts hover playback, first with sound and then muted if browser policy rejects sound. |
| `playWhenHovered` | Controlled hover-playback variant where the host owns hover state. |
| `preload` | Selects `none`, `metadata`, or `auto`. |
| `fit` | Chooses `contain` or `cover` object fitting. |
| `startTime` | Sets the initial playback position at load time. |
| `playerHandleRef` | Exposes imperative playback state and controls. |
| `autoPlayUnmuted` | Attempts unmuted autoplay and falls back to muted playback when rejected. |
| `startMuted` | Arms host-managed muted-fallback behavior. |
| `mutedIntent` | Preserves the host's standing mute preference during hover playback. |
| `hideMutedBadge` | Suppresses the internal unmute glyph when the host supplies its own control. |
| `onMutedFallbackChange` | Reports whether fallback playback is muted or blocked. |
| `onEnded` | Receives the media element's ended notification. |

The `VIDEO_FILE_PLAYBACK_KEYS` list and `AllKeysForwarded` type provide a build-time check that every file playback property reaches the file player. This avoids silent behavior loss when a new optional property is added.

### VideoYouTubeFacadeProps

`VideoYouTubeFacadeProps` describes behavior specific to the poster and iframe facade:

- `autoActivate` mounts the iframe immediately for surfaces where the opening gesture is the play gesture.
- `suspended` is an edge-triggered pause signal sent through the existing YouTube JavaScript API channel.
- `caption` supplies a title and optional metadata line over the poster.
- `onPlay` reports a user-initiated poster play action.

`VideoCaption` contains a required `title` and optional `meta` string. A newline in the title can be used to split the displayed title across lines.

### Video Variants

The public `VideoProps` union has three forms:

| Variant | Discriminator | Source behavior |
| --- | --- | --- |
| `VideoFileProps` | `kind: 'file'` | Plays a file URL such as MP4 or HLS through the file-player branch. |
| `VideoYouTubeProps` | `kind: 'youtube'` | Uses a YouTube URL or video ID through the facade branch. |
| `VideoAutoProps` | `kind?: 'auto'` | Accepts the shared file and YouTube options while allowing the dispatcher to choose the source. |

`VideoFileProps` adds the required `url`, `kind: 'file'`, and optional `firstFrameOnly`. `VideoYouTubeProps` adds the required `url` and `kind: 'youtube'`. `VideoAutoProps` accepts an optional `kind`, a required `url`, and the file-oriented `firstFrameOnly` option.

## Interaction Tracking

The module maintains two deliberately different interaction signals.

### User Activation

`hasUserInteracted` becomes true after the first captured pointer press or key press. The module also exposes `activationWaiters`, a set of callbacks invoked once when activation occurs.

This signal maps to browser autoplay policy: an unmuted `play()` call may be rejected until the visitor has performed a qualifying gesture. Pointer movement alone does not qualify.

The tracker is initialized only once per window by the `__VIDEO_ACTIVATION_TRACKED__` marker. After the first qualifying event it removes both global listeners, invokes waiters defensively, and clears the set.

### Visitor Activity

`useVisitorActed` tracks the broader first-input boundary. It treats pointer movement, pointer down, keyboard input, and wheel input as activity. The hook uses `useSyncExternalStore`, returning `false` during server rendering.

This broader signal is useful for hover previews: a visitor may move the pointer before clicking, so the preview can avoid loading a player until there is evidence that the page is being used.

```mermaid
sequenceDiagram
    participant Page as Page
    participant Shared as Features Video Shared
    participant Preview as Hover preview
    participant Player as Video player
    Page->>Shared: pointer movement, wheel, click, or key press
    Shared-->>Preview: visitor acted state
    Shared-->>Player: activation state and waiters
    Preview->>Player: mount or enable preview when appropriate
    Player->>Shared: attempt playback
    Shared-->>Player: unmuted or muted policy decision
```

## Playback Failure Handling

The module defines a source-independent failure model:

- `VideoFailureKind` is `file` or `youtube`.
- `VideoFailureReason` is `error` or `stall`.
- `VideoPlaybackFailureDetail` includes the source kind, source identifier, reason, and an optional YouTube IFrame error code.

`VIDEO_PLAYBACK_FAILED_EVENT` is the browser event name `flamingo:video-playback-failed`. `reportPlaybackFailure` dispatches a `CustomEvent` with the failure detail on `window`. It does nothing during server rendering and catches dispatch errors so analytics or host instrumentation cannot break playback recovery.

The source value is either the file URL or YouTube video ID. That gives a host enough information to group failures without requiring this shared module to depend on a particular analytics vendor.

### Stall Timeout

`VIDEO_STALL_TIMEOUT_MS` is set to 15,000 milliseconds. A player that remains buffering while playback is expected is treated as stalled rather than left on an endless loading spinner. This covers failures that do not trigger a media `error` callback, such as a video that starts successfully and then stops progressing.

### VideoErrorOverlay

`VideoErrorOverlay` presents a recovery surface with:

- A failure message.
- A `Try again` action wired to `onRetry`.
- An optional `Watch on YouTube` action when `watchOnYouTubeId` is available.

The external YouTube action is useful when an embed is unavailable or has disabled playback. The overlay uses the shared `Button` component and is positioned as an absolute layer over the player.

```mermaid
flowchart TD
    Expected["Playback expected"] --> Playing["Playback progresses"]
    Expected --> Buffering["Buffering persists"]
    Playing --> Error["Media or embed error"]
    Buffering --> Timeout["15 second stall timeout"]
    Error --> Report["reportPlaybackFailure"]
    Timeout --> Report
    Report --> Overlay["VideoErrorOverlay"]
    Overlay --> Retry["Retry callback"]
    Overlay --> YouTube["Optional YouTube fallback"]
```

## Imperative Playback Handoff

`VideoPlayerHandle` supports surfaces that transfer or preserve playback state without remounting the player. It exposes:

- `getCurrentTime()` and `getDuration()` for close-time snapshots and end detection.
- `getPaused()` and `getMuted()` for state inspection.
- `play()` and `pause()` for playback control.
- `setMuted(muted)` for sound handoff.

The handle is used by host features such as a floating walkthrough or mini-player continuation. The shared contract intentionally keeps this API small so a host can snapshot and resume playback without knowing whether the underlying implementation is a file player.

## Prop Forwarding and Source Selection

`pickFilePlayback` and `pickYouTube` are dispatcher helpers. They receive the complete `VideoProps` union and return only the props belonging to the selected implementation.

The forwarding path is intentionally presence-aware. `pickForwardedKeys` checks whether a key exists on the supplied object before copying it, so an absent optional prop remains absent instead of being materialized as `undefined`.

```mermaid
flowchart LR
    Props["VideoProps union"] --> Kind{"Source kind?"}
    Kind -->|"file"| FilePick["pickFilePlayback"]
    Kind -->|"youtube"| YouTubePick["pickYouTube"]
    Kind -->|"auto"| AutoResolve["Automatic source resolution"]
    FilePick --> FileOptions["VideoFilePlaybackProps"]
    YouTubePick --> YouTubeOptions["VideoYouTubeFacadeProps"]
    AutoResolve --> FileOptions
    AutoResolve --> YouTubeOptions
```

The two key arrays are checked in both directions:

1. `satisfies` rejects misspelled or extra keys.
2. `AllKeysForwarded` rejects a list that omits an interface key.

This is especially important because the dispatcher forwards props with a spread. Without the completeness assertion, adding a new optional property could compile successfully while silently failing to reach the internal player.

## Runtime Lifecycle

A typical lazy file-video lifecycle is:

1. The host renders a fixed-size video box with `loading` or a poster.
2. The near-viewport policy permits the player to mount.
3. The file player reads the shared playback props.
4. Autoplay or hover playback checks the interaction state and browser policy.
5. A rejected unmuted attempt falls back to muted playback when possible.
6. A persistent stall or explicit playback error reports the failure.
7. The shared overlay offers retry and, for YouTube sources, an external fallback.
8. A host may use `VideoPlayerHandle` to pause, snapshot, or resume playback.

## Integration Guidance

### Choosing a Variant

- Use `kind: 'file'` when the source is a directly playable media URL and file controls are required.
- Use `kind: 'youtube'` when the source is a YouTube URL or ID and the poster facade should own activation.
- Use the automatic variant when the source can resolve to either branch and the caller wants one prop contract.

### Autoplay and Hover Preview

Use `muted`, `autoPlay`, `playOnHover`, or `playWhenHovered` for preview surfaces. Do not assume that a hover implies permission for sound. The shared activation tracker exists to let the player make a policy-aware decision before issuing an unmuted play request.

When the host owns the unmute or play control, combine `startMuted`, `hideMutedBadge`, and `onMutedFallbackChange`. Treat `blocked: true` as a play affordance rather than merely an unmute affordance because even muted playback may be rejected on some mobile configurations.

### Failure Recovery

Always provide a meaningful retry path for surfaces that can stall. Hosts that subscribe to `flamingo:video-playback-failed` should treat the event as observational; playback recovery remains owned by the player and `VideoErrorOverlay`.

### Captions and Accessibility

Provide `captionsUrl` for file playback when captions are available, and provide `title` for the play control. YouTube poster captions are presentation metadata and do not replace an accessible title.

## Relationship to Nearby Video Features

Features Video Shared is a foundational contract module for the surrounding video feature family. The provided module tree identifies related consumers and collaborators such as file playback, hover previews, walkthrough video, video source selection, video bites, and video center controls. Those features should use this module's contracts rather than recreating autoplay state, failure details, or playback handles.

The implementation itself comes from the OpenFrame OSS Library artifact, pinned by this application through `@flamingo-stack/openframe-frontend-core`. The repository's ecosystem facts record that dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Maintenance Considerations

- Keep file-player props in `VideoFilePlaybackProps`; do not duplicate them in the dispatcher or internal player.
- Add every new file prop to `VIDEO_FILE_PLAYBACK_KEYS` so the completeness assertion remains meaningful.
- Keep YouTube-facade props in `VideoYouTubeFacadeProps` and update `VIDEO_YOUTUBE_FACADE_KEYS` together.
- Preserve server-safe behavior: browser listeners and event dispatch must remain guarded by `window` checks.
- Keep interaction trackers at module scope so activation that occurs before a lazy player loads is not lost.
- Preserve failure-event isolation. Analytics or host listeners must never be allowed to break retry behavior.
- Treat `VIDEO_STALL_TIMEOUT_MS` as part of the user-facing recovery contract when changing buffering behavior.

## Reference Summary

| Symbol | Responsibility |
| --- | --- |
| `VideoCommonProps` | Shared layout, poster, loading, accessibility, and lazy-mount options. |
| `VideoFilePlaybackProps` | File playback behavior and host-controlled fallback options. |
| `VideoYouTubeFacadeProps` | YouTube facade activation, suspension, caption, and play reporting. |
| `VideoFileProps` | Public file-video union member. |
| `VideoYouTubeProps` | Public YouTube-video union member. |
| `VideoAutoProps` | Public automatic-source union member. |
| `VideoProps` | Complete public video prop union. |
| `VideoPlayerHandle` | Imperative playback snapshot and control API. |
| `VideoMutedFallbackState` | State reported to host-owned mute or play controls. |
| `VideoPlaybackFailureDetail` | Normalized playback failure payload. |
| `hasUserInteracted` | Synchronous page activation query. |
| `useVisitorActed` | Reactive first-input hook with server-safe snapshot. |
| `reportPlaybackFailure` | Browser event publisher for playback failures. |
| `pickFilePlayback` | Presence-aware file prop selector. |
| `pickYouTube` | Presence-aware YouTube facade prop selector. |
| `VideoErrorOverlay` | Retry and optional external-watch recovery UI. |

# Use Recording Player Types

The Use Recording Player Types module defines the public contract and React orchestration layer for session-recording playback in the device remote-sessions experience. It exposes the `useRecordingPlayer` hook and its `UseRecordingPlayerResult` return type, connecting asynchronous recording-segment loading, protocol-specific rendering, playback controls, timeline metadata, and React-managed presentation state.

The module contains one documented core component:

- `UseRecordingPlayerResult` — the return contract for `useRecordingPlayer`.

The implementation is in `apps/web/src/app/(app)/devices/components/remote-sessions/use-recording-player.ts`.

## Purpose and Scope

Use Recording Player Types is an adapter between the imperative recording engine and React UI code. The hook owns one player instance for the lifetime of the mounted recording page, while exposing only the values and actions required by playback controls and rendering surfaces.

Its responsibilities are to:

- Create and dispose an `McrecPlayer` instance.
- Mirror player state, playback time, and duration into React state.
- Load multiple recording files oldest-first into one logical timeline.
- Ignore stale asynchronous loads after a newer load begins.
- Select a desktop canvas renderer or a read-only terminal renderer from the recording protocol.
- Lazily initialize xterm resources only when a terminal recording is displayed.
- Expose play, pause, seek, time-based seek, frame stepping, and speed controls.
- Publish timeline, protocol, and desktop-resolution metadata to consumers.

The module does not define recording parsing, segment decoding, playback timing, or the renderer implementations. Those behaviors are supplied by the recording engine imported from `@/lib/meshcentral/recording`.

## Architecture Overview

The hook coordinates four layers: a React-facing contract, an imperative playback engine, a segment-loading pipeline, and protocol-specific renderers.

```mermaid
flowchart TD
    Consumer["Remote sessions UI"] --> Hook["useRecordingPlayer hook"]
    Hook --> Contract["UseRecordingPlayerResult"]
    Hook --> Player["McrecPlayer"]
    Hook --> Loader["loadSessionSegments"]
    Player --> Desktop["DesktopRecordingRenderer"]
    Player --> Terminal["TerminalRecordingRenderer"]
    Desktop --> Canvas["HTML canvas"]
    Terminal --> Xterm["Read-only xterm terminal"]
    Loader --> Parsed["Parsed recording segments"]
    Parsed --> Player
```

### Runtime Ownership

The hook keeps imperative resources in refs rather than recreating them on every render:

- `playerRef` holds the single `McrecPlayer`.
- `terminalRef` holds the lazily created xterm instance.
- `canvasRef` identifies the desktop drawing target.
- `terminalHostRef` identifies the terminal mount point.
- `loadGenerationRef` identifies the newest segment-loading request.

React state mirrors only information needed by the consuming UI: player state, current position, duration, speed, protocol, timeline, and desktop resolution.

## Public Contract

`UseRecordingPlayerResult` contains playback state, rendering references, metadata, and commands.

| Member | Type | Description |
|---|---|---|
| `state` | `RecordingPlayerState` | Current player state. A short seek remains represented by its pre-seek state before delayed `seeking` becomes visible. |
| `currentMs` | `number` | Current playback position in milliseconds. |
| `durationMs` | `number` | Total duration currently known to the player. |
| `speed` | `RecordingPlaybackSpeed` | Current playback speed. |
| `protocol` | `1 \| 2 \| null` | Protocol of the loaded recording, or `null` before a recording is loaded. |
| `timeline` | `RecordingTimeline \| null` | Wall-clock mapping for loaded files, or `null` before loading. |
| `resolution` | `{ width: number; height: number } \| null` | Rendered desktop-frame dimensions. It is `null` before a desktop frame is drawn and for terminal recordings. |
| `canvasRef` | `React.RefObject<HTMLCanvasElement \| null>` | Ref to the desktop recording canvas. |
| `terminalHostRef` | `React.RefObject<HTMLDivElement \| null>` | Ref to the host element for the terminal renderer. |
| `loadSegments` | `(sources) => Promise<{ failed: number }>` | Loads source functions oldest-first and reports the number of failed files. |
| `togglePlay` | `() => void` | Plays when paused or otherwise not playing; pauses when currently playing. |
| `seek` | `(ms: number) => void` | Seeks to a relative playback position. |
| `seekToTime` | `(atMs: number) => void` | Seeks to a wall-clock timestamp, including timestamps in segments that are still downloading. |
| `stepBack` | `() => void` | Moves to the previous recording frame or playback step. |
| `stepForward` | `() => void` | Moves to the next recording frame or playback step. |
| `setSpeed` | `(speed: RecordingPlaybackSpeed) => void` | Sets the playback rate and updates the exposed speed. |
| `cycleSpeed` | `() => void` | Advances through `0.5`, `1`, `2`, and `4`, then wraps to `0.5`. |

The `sources` argument accepted by `loadSegments` is a read-only array of functions. Each function returns a promise for an `ArrayBuffer`, allowing the loader to defer and sequence network or storage reads without coupling the hook to a particular transport.

## Component Relationships

The following relationships describe the single public type and the implementation resources it coordinates.

```mermaid
classDiagram
    class UseRecordingPlayerResult {
        +RecordingPlayerState state
        +number currentMs
        +number durationMs
        +RecordingPlaybackSpeed speed
        +protocol protocol
        +RecordingTimeline timeline
        +resolution resolution
        +loadSegments(sources)
        +togglePlay()
        +seek(ms)
        +seekToTime(atMs)
        +stepBack()
        +stepForward()
        +setSpeed(speed)
        +cycleSpeed()
    }
    class McrecPlayer {
        +play()
        +pause()
        +seek(ms)
        +seekToTime(atMs)
        +stepBack()
        +stepForward()
        +setSpeed(speed)
        +loadParsed(recording)
        +extend(recording)
        +dispose()
    }
    class RecordingRenderer {
        +attach(player)
    }
    class DesktopRecordingRenderer
    class TerminalRecordingRenderer
    UseRecordingPlayerResult --> McrecPlayer : commands delegate
    McrecPlayer --> RecordingRenderer : draws frames
    DesktopRecordingRenderer --|> RecordingRenderer
    TerminalRecordingRenderer --|> RecordingRenderer
```

## Loading and Timeline Assembly

`loadSegments` starts a new load generation every time it is called. Before accepting results, callbacks compare their generation with `loadGenerationRef.current`. This prevents a slower, older request from appending data to a newer recording selection.

The loader invokes two callbacks:

1. `start` receives the first parsed recording. The hook selects and attaches its renderer, loads the parsed recording into `McrecPlayer`, and publishes the initial timeline.
2. `extend` receives later parsed recordings. The hook appends them through `player.extend` and republishes the combined timeline.

The first source that cannot be fetched is not immediately fatal when other sources can still load. Failures are counted and returned as `{ failed }`. If no source loads, the loader's first error is allowed to reject the operation.

```mermaid
sequenceDiagram
    participant UI as Remote sessions UI
    participant Hook as UseRecordingPlayer
    participant Loader as loadSessionSegments
    participant Player as McrecPlayer
    participant Renderer as Protocol renderer

    UI->>Hook: loadSegments(source functions)
    Hook->>Hook: Increment load generation
    Hook->>Player: cancelWait()
    Hook->>Loader: Start oldest-first loading
    Loader-->>Hook: First ParsedRecording
    Hook->>Renderer: Attach canvas or terminal renderer
    Hook->>Player: loadParsed(recording, complete)
    Hook-->>UI: Publish protocol and initial timeline
    Loader-->>Hook: Later ParsedRecording
    Hook->>Player: extend(recording, complete)
    Hook-->>UI: Publish extended timeline
    Loader-->>Hook: Completion and failure count
    Hook-->>UI: Resolve with failed count
```

### Timeline Metadata

Each parsed recording contributes:

- `baseTimeMs` — the wall-clock origin of the recording data.
- `durationMs` — the parsed segment duration.
- `spans` — the file or time ranges represented by the segment.

The hook publishes these values as `RecordingTimeline`. Consumers can use the timeline to place server-side session events on the playback track and to request a wall-clock seek through `seekToTime`.

## Protocol-Specific Rendering

Renderer selection occurs when the first parsed recording is available:

- Protocol `2` uses `DesktopRecordingRenderer` and draws into `canvasRef`. The renderer reports frame dimensions through `showResolution`.
- Other supported protocol values use `TerminalRecordingRenderer`. The hook clears any desktop resolution and attaches a read-only xterm terminal hosted at `terminalHostRef`.

The terminal is initialized only once. The hook dynamically imports `@xterm/xterm` and `@xterm/addon-fit`, creates a terminal with `disableStdin: true`, fits it when layout is available, and reuses it for subsequent terminal recordings.

```mermaid
flowchart TD
    ParsedRecording["First parsed recording"] --> ProtocolCheck{{"Protocol is 2?"}}
    ProtocolCheck -->|"Yes"| CanvasRenderer["Create desktop renderer"]
    CanvasRenderer --> CanvasTarget["Draw into canvasRef"]
    CanvasRenderer --> Resolution["Publish frame resolution"]
    ProtocolCheck -->|"No"| TerminalCheck{{"Terminal already exists?"}}
    TerminalCheck -->|"No"| LoadXterm["Load xterm and fit addon"]
    LoadXterm --> OpenTerminal["Open read-only terminal host"]
    TerminalCheck -->|"Yes"| ReuseTerminal["Reuse terminal"]
    OpenTerminal --> TerminalRenderer["Create terminal renderer"]
    ReuseTerminal --> TerminalRenderer
    TerminalRenderer --> TerminalTarget["Render into terminalHostRef"]
```

## Playback State and Controls

The hook forwards control operations to the player held in `playerRef`:

- `togglePlay` inspects the imperative player state and calls `pause` only when it is `playing`; otherwise it calls `play`.
- `seek` and `seekToTime` intentionally discard the returned promise because the hook exposes synchronous command functions while the engine performs asynchronous work.
- `stepBack` and `stepForward` similarly delegate asynchronously.
- `setSpeed` updates both the player and React state.
- `cycleSpeed` uses the fixed `SPEEDS` array and wraps after the final entry.

Player callbacks keep the React surface synchronized:

- `onState` updates the exposed state.
- `onTime` updates `currentMs`.
- `onDuration` updates `durationMs`.

### Delayed Seeking Indicator

A seek that completes quickly should not flash a dimmed frame or disable controls. `SEEK_BUSY_DELAY_MS` is set to `150` milliseconds. When the player reports `seeking`, the hook schedules the visible state transition instead of applying it immediately. A later non-seeking state cancels the timer. This preserves the state that preceded the seek for the short initial interval.

```mermaid
stateDiagram-v2
    [*] --> empty
    empty --> playing: play
    empty --> paused: load and pause
    playing --> paused: pause
    paused --> playing: play
    playing --> seeking: seek exceeds delay
    paused --> seeking: seek exceeds delay
    seeking --> playing: seek completes and was playing
    seeking --> paused: seek completes and was paused
    seeking --> empty: newer load replaces player
```

## Lifecycle and Cleanup

The player is created in a mount-only effect and disposed when the hook unmounts. Cleanup performs the following actions:

1. Disposes `McrecPlayer`.
2. Clears a pending delayed-seeking timer.
3. Removes the player reference.
4. Disposes the xterm instance, if one was created.
5. Clears the terminal reference.

Starting a new load also calls `cancelWait` on the current player before the new generation begins. The generation guard protects the player from callbacks that arrive after the user has selected another recording.

```mermaid
flowchart TD
    Mount["Hook mounts"] --> CreatePlayer["Create McrecPlayer"]
    CreatePlayer --> Ready["Expose controls and refs"]
    Ready --> Load["Load or extend segments"]
    Load --> Replace{{"New load starts?"}}
    Replace -->|"Yes"| Cancel["Cancel pending wait and invalidate older generation"]
    Cancel --> Load
    Replace -->|"No"| Playback["Continue playback"]
    Playback --> Unmount["Hook unmounts"]
    Unmount --> DisposePlayer["Dispose player"]
    DisposePlayer --> DisposeTerminal["Dispose terminal if initialized"]
    DisposeTerminal --> End["Resources released"]
```

## Integration Guidance

A consuming recording page should:

1. Mount elements associated with `canvasRef` and `terminalHostRef`.
2. Obtain source functions in chronological order.
3. Call `loadSegments` when the selected session changes.
4. Display `state`, `currentMs`, `durationMs`, and `speed` in playback controls.
5. Use `timeline` to align session events with the track.
6. Use `protocol` and `resolution` to adapt layout and metadata.
7. Report or display the returned `failed` count when some recording files are unavailable.

The caller should not instantiate `McrecPlayer`, renderers, or xterm directly for this flow. Doing so would bypass the hook's generation guard, lifecycle cleanup, delayed seeking behavior, and protocol selection.

## Error and Edge-Case Behavior

- Calling playback controls before initialization is safe: operations that require a player are ignored when `playerRef.current` is `null`.
- A missing canvas for a desktop recording throws `Player canvas is not mounted`.
- A missing terminal host for a terminal recording throws `Terminal host is not mounted`.
- A source failure is counted while loading continues where possible.
- If all sources fail, the segment loader rejects with the first error.
- A stale load may finish at the transport level, but its callbacks do not feed the current player.
- Desktop resolution is reset when a terminal recording is selected.
- The terminal is read-only because xterm is created with `disableStdin: true`.

## Dependencies

The module depends on the following runtime and type contracts:

| Dependency | Role |
|---|---|
| React `useEffect`, `useRef`, and `useState` | Resource lifecycle, imperative handles, and UI state synchronization. |
| `@xterm/xterm` | Lazily loaded terminal implementation for terminal recordings. |
| `@xterm/addon-fit` | Fits the terminal to its host after initialization. |
| `@/lib/meshcentral/recording` | Supplies parsing, segment loading, player control, timeline data, and protocol-specific renderers. |

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library, `openframe_common`, and `async_nats` according to the repository ecosystem metadata. This module itself is focused on the web application's recording-player boundary and does not directly expose those package contracts.

## Maintenance Notes

When changing this module, preserve these invariants:

- Keep `McrecPlayer` and terminal ownership in refs so renders do not recreate imperative resources.
- Increment the load generation for every new load request.
- Check the generation before the first recording is attached and before it is loaded.
- Keep renderer choice tied to the first parsed recording's protocol.
- Keep terminal input disabled unless the product explicitly adds interactive playback behavior.
- Update the public result type whenever a new control or piece of metadata is exposed.
- Dispose both player and terminal resources during unmount.

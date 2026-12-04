# Playback

The Playback module provides the time-based playback controller for MeshCentral `.mcrec` recordings. It is implemented by `McrecPlayer` and its `McrecPlayerCallbacks` interface in `apps/web/src/lib/meshcentral/recording/mcrec-player.ts`.

The player is deliberately protocol-agnostic. It parses or accepts an already parsed recording, maintains a virtual playhead, feeds timestamped agent records to a renderer, and coordinates seeking, incremental loading, playback speed, lifecycle, and state notifications. Desktop and terminal rendering remain the responsibility of renderer implementations elsewhere in the recording subsystem.

## Responsibilities

The module is responsible for:

- Loading a complete or incrementally available `ParsedRecording`.
- Maintaining the current playback position and duration.
- Feeding records when their recording-relative timestamps become due.
- Driving playback with a timer that continues to operate in hidden or occluded browser tabs.
- Seeking through a fast frame reconstruction path or a renderer replay fallback.
- Restarting the renderer at file boundaries in stitched sessions.
- Waiting for later recording files when a requested time is not loaded yet.
- Exposing player state, speed, and position through getters and callbacks.
- Cancelling stale asynchronous seeks safely.
- Disposing the renderer and releasing playback resources.

It does not decode KVM tiles, render terminal output, fetch recording segments, or define the `.mcrec` wire format. Those concerns are represented by the parser, seek utilities, segment loading and stitching code, and renderer adapters in the surrounding recording subsystem.

## Architecture Overview

`McrecPlayer` sits between recording data and a renderer. The parser supplies normalized records, the timeline utilities translate wall-clock positions when stitched spans are present, and the seek utility can build a desktop frame without replaying every record.

```mermaid
flowchart LR
    Source["Mcrec Buffer or Parsed Recording"] --> Parser["mcrec-parser"]
    Parser --> Timeline["ParsedRecording"]
    Timeline --> Player["McrecPlayer"]
    Seek["mcrec-seek"] --> Player
    Timeline --> Player
    Player --> Desktop["Desktop Recording Renderer"]
    Player --> Terminal["Terminal Recording Renderer"]
    Player --> Callbacks["Time, Duration, and State Callbacks"]
```

### Main Components

| Component | Role |
| --- | --- |
| `McrecPlayer` | Owns playback state, timing, cursor management, loading, seeking, and lifecycle. |
| `McrecPlayerCallbacks` | Optional notification surface for time, duration, and state changes. |
| `ParsedRecording` | Supplies metadata, agent records, timeline origin, duration, protocol, restart indices, and optional stitched spans. |
| `RecordingRenderer` | Resets, consumes record payloads, waits for decoder idle, optionally paints a reconstructed frame, and disposes resources. |
| `parseMcrec` | Validates the recording header and metadata, filters renderer-relevant records, sorts them by timestamp, and computes duration. |
| `seekFrame` | Reconstructs the visible desktop tiles between a restart point and a target record. |
| `lastFrameAtMs` and `toPlaybackMs` | Determine the loaded wall-clock boundary and map wall-clock seek requests to playback-relative milliseconds. |

## Data Model

### Recording Timeline

Playback time is measured in milliseconds from the first agent record, not necessarily from the recording's absolute wall-clock timestamp.

- `baseTimeMs` is the timestamp used as timeline zero.
- Each agent record retains its source `timeMs` and payload bytes.
- `durationMs` is the difference between the last agent timestamp and `baseTimeMs`, clamped to zero.
- `protocol` is `1` for terminal recordings and `2` for desktop recordings.
- `restartIndices` identifies the first agent record of each later stitched file. A renderer must start over at those positions.
- `spans` optionally describes wall-clock ranges and stitching shifts. When absent, the timeline is treated as one uninterrupted span.

The parser only places renderer-relevant records in `agentRecords`. It excludes browser-originated network records, empty payloads, and desktop text control records. It sorts the resulting records by timestamp so the player's monotonic cursor cannot skip an out-of-order record.

### Renderer Contract

A `RecordingRenderer` must provide the following operations:

| Operation | Playback Use |
| --- | --- |
| `reset()` | Clears decoder state before a replay, load, or later stitched file. It may be asynchronous. |
| `feed(data)` | Consumes one agent-record payload. The player calls it in timestamp order. |
| `waitForIdle()` | Ensures queued decoder work has drained after a replay batch or before a seek completes. |
| `paint(frame)` | Optional fast path for drawing a reconstructed desktop frame. Rejection causes replay fallback. |
| `dispose()` | Releases decoder and rendering resources during player disposal. |

The player does not wait for every normal `feed` call. Normal playback is paced by the feed schedule, while the renderer's own drawing pipeline can coalesce or synchronize visual updates. It does wait during seek replay because a seek must not complete before the rebuilt picture is ready.

## Player State Machine

The public state is one of `empty`, `ready`, `playing`, `paused`, `seeking`, `waiting`, or `ended`.

```mermaid
stateDiagram-v2
    [*] --> empty
    empty --> ready: load or loadParsed
    ready --> playing: play
    ready --> seeking: seek
    playing --> paused: pause
    playing --> seeking: seek
    playing --> ended: complete recording reaches end
    playing --> waiting: loaded segment reaches end
    paused --> playing: play
    paused --> seeking: seek
    waiting --> playing: next file extends recording
    waiting --> paused: cancelWait
    seeking --> playing: seek completes and was playing
    seeking --> paused: seek completes while paused
    seeking --> waiting: seek target is not loaded
    ended --> seeking: play or seek
    ended --> empty: dispose
    ready --> empty: dispose
    paused --> empty: dispose
    playing --> empty: dispose
    waiting --> empty: dispose
    seeking --> empty: dispose
```

State transitions are emitted only when the state actually changes. A callback consumer should therefore treat state notifications as transitions, not as a repeated status poll.

## Loading And Incremental Sessions

### Loading A Recording

`load(buffer)` parses an `ArrayBuffer`, then delegates to `loadParsed`. Loading requires a renderer only for later visual operations; the parser itself can produce a `ParsedRecording` before a renderer is attached.

`loadParsed(recording, { complete })` performs a full rewind:

1. Stops the playback clock.
2. Clears any pending wall-clock seek.
3. Invalidates in-flight seeks by incrementing the seek generation.
4. Stores the recording and completion flag.
5. Derives later-file restart positions.
6. Resets the cursor and virtual time to zero.
7. Resets the attached renderer.
8. Emits the new duration.
9. Enters `ready`.

The default `complete` value is `true`. Set it to `false` when more files from the same session will be appended.

### Extending A Recording

`extend(recording, complete)` replaces the currently loaded recording with a longer version. The shared prefix must remain unchanged. The method preserves the current playhead and the picture already on screen, updates duration and restart positions, and then checks a deferred `seekToTime` request.

A pending wall-clock seek is resumed when either:

- The extended recording is complete; or
- The requested wall-clock time is now within the loaded recording's last frame boundary.

When playback reaches the end of a partial recording, the clock pauses its time anchor and enters `waiting` rather than `ended`. This prevents time spent downloading the next file from causing a jump when playback resumes.

## Normal Playback Flow

The player uses a virtual clock and a monotonic index into `agentRecords`.

```mermaid
flowchart TD
    Start["Playback Starts"] --> Anchor["Anchor Virtual Time and Real Time"]
    Anchor --> Tick["Timer Tick Every 33 Milliseconds"]
    Tick --> Advance["Advance Virtual Time at Current Speed"]
    Advance --> Due["Find Records at or Before Virtual Time"]
    Due --> Feed["Feed Records in Timestamp Order"]
    Feed --> Boundary{{"At Loaded End?"}}
    Boundary -->|"No"| Tick
    Boundary -->|"Complete"| Ended["Enter Ended"]
    Boundary -->|"Incomplete"| Waiting["Enter Waiting and Re-anchor"]
```

At each tick, the player computes:

```text
virtualMs = min(anchorVirtualMs + (performance.now() - anchorRealMs) * speed, durationMs)
```

It then feeds every record whose timestamp relative to `baseTimeMs` is less than or equal to `virtualMs`. The cursor advances only after a record is fed, so each record is consumed once during forward playback.

The timer uses `setTimeout` rather than `requestAnimationFrame`. Hidden or occluded tabs may stop animation frames, but playback should still advance and feed records. The renderer remains free to synchronize drawing with its own rendering strategy.

### Playback Speed

Supported speeds are `0.5`, `1`, `2`, and `4`. `setSpeed` re-anchors the virtual clock at the current position before changing speed. Consequently, the elapsed interval before the change is preserved at the old speed and the new speed applies only afterward.

### End Behavior

When a complete recording reaches its duration and all agent records have been fed, the player enters `ended`. Calling `play()` from `ended` seeks to zero and starts again after the seek completes. Seeking clamps targets to the range from zero through `durationMs`.

## Seeking

`seek(targetMs)` seeks to a position relative to the recording start. `stepBack()` and `stepForward()` are convenience operations that seek by 10 seconds. A seek remembers whether playback was active, so it returns to `playing` when it completes if playback was active before the seek; otherwise it returns to `paused`.

### Seek Selection

The player chooses the latest restart index at or before the target. For a single file, this is zero. For a stitched recording, it is the beginning of the file containing the target.

For desktop protocol `2`, when the renderer exposes `paint` and the seek utility can reconstruct the target frame, the player uses the fast path:

1. Determine the target record range from the restart point through the target.
2. Build a `SeekFrame` from the visible tiles.
3. Ask the renderer to paint the frame in one pass.
4. Mark the cursor immediately after the target range.

The reconstructed frame walks tiles backward, keeps only tiles that contribute visible screen regions, and restores their display order before painting. It refuses to produce a fast frame when command analysis indicates a mid-command condition or no usable screen-size command.

### Replay Fallback

The player falls back to replay when the recording is terminal protocol `1`, the renderer lacks `paint`, frame reconstruction returns no frame, or `paint` rejects the frame.

The fallback:

1. Verifies that the seek is still current.
2. Resets the renderer.
3. Replays records from the selected restart point through the target.
4. Waits for decoder idle every 100 fed records.
5. Checks for cancellation after every feed and every drain.
6. Waits for final decoder idle before completing.

The batch size of 100 keeps the desktop decoder's queued tile count well below its documented 300-entry drop threshold and yields to the event loop during long seeks.

```mermaid
flowchart TD
    Request["Seek Request"] --> Clamp["Clamp Target to Recording Duration"]
    Clamp --> Restart["Find Restart Index"]
    Restart --> Desktop{{"Desktop and Paint Available?"}}
    Desktop -->|"Yes"| Build["Build Visible Seek Frame"]
    Build --> Paint["Renderer Paint"]
    Paint --> PaintOk{{"Paint Succeeds?"}}
    PaintOk -->|"Yes"| Commit["Commit Cursor and State"]
    PaintOk -->|"No"| Replay["Reset and Replay Records"]
    Desktop -->|"No"| Replay
    Replay --> Drain["Wait for Idle Every 100 Records"]
    Drain --> Commit
    Commit --> Resume["Resume Playing or Pause"]
```

### Stale Seek Cancellation

Every seek increments `seekGeneration`. The replay loop checks the generation on every record and after each drain. If a newer seek starts, the older operation returns without changing state owned by the newer operation. This is essential for incremental desktop decoding: a stale tile must never be fed into a renderer that has already been reset for a newer target.

If the current seek fails, the player resets its logical position to zero, clears pending work, and enters `paused`. This matches the renderer, which was reset before replay, and avoids claiming that the old screen is still displayed.

## Wall-Clock Seeking

`seekToTime(atMs)` accepts an absolute wall-clock timestamp in milliseconds. For complete recordings, or for a timestamp already within the loaded portion, it converts the timestamp with `toPlaybackMs` and performs a normal seek.

For an incomplete recording whose target is beyond the loaded boundary, the player:

1. Stores the target and whether playback should resume.
2. Seeks to the end of the currently loaded recording without resuming playback.
3. Enters `waiting` after the current visual state is reconstructed.
4. Lets `extend` retry the stored request when the required file arrives.

`cancelWait()` drops that deferred request and changes `waiting` to `paused`. A new `loadParsed` also clears the request.

```mermaid
sequenceDiagram
    participant Client
    participant Player
    participant Renderer
    participant Loader

    Client->>Player: seekToTime(wallClockMs)
    Player->>Player: Compare with loaded last frame
    alt Target is loaded
        Player->>Player: Convert wall time to playback time
        Player->>Renderer: Seek and rebuild target
        Renderer-->>Player: Idle
        Player-->>Client: Paused or playing
    else Target is not loaded
        Player->>Renderer: Seek to loaded boundary
        Renderer-->>Player: Idle
        Player-->>Client: Waiting
        Loader->>Player: extend(longerRecording, complete)
        Player->>Player: Retry pending wall-clock seek
        Player->>Renderer: Rebuild target
        Renderer-->>Player: Idle
        Player-->>Client: Paused or playing
    end
```

For stitched sessions, `toPlaybackMs` uses `spans` to account for gaps and stitching shifts. Without spans, the mapping is a direct subtraction of `baseTimeMs` followed by clamping.

## File Boundaries And Stitched Recordings

A later recording file cannot safely be decoded on top of the previous file's final decoder state. A tunnel may end in the middle of a frame, leaving a torn picture. Therefore, when `feedRecord` reaches an index in `restartIndices` after the first record, it asynchronously resets the renderer before feeding the record.

This behavior applies during normal playback and replay. The recording's restart metadata is therefore part of the renderer correctness contract, not merely an optimization hint.

## Public API

| Member | Behavior |
| --- | --- |
| `constructor(callbacks?)` | Creates a player with optional event callbacks. |
| `state` | Returns the current `RecordingPlayerState`. |
| `currentMs` | Returns the virtual playhead in playback-relative milliseconds. |
| `durationMs` | Returns the loaded duration, or zero without a recording. |
| `currentSpeed` | Returns the active playback speed. |
| `attachRenderer(renderer)` | Associates the decoder and display adapter used for playback. |
| `load(buffer)` | Parses and loads an `.mcrec` buffer, returning the parsed recording. |
| `loadParsed(recording, options?)` | Loads and rewinds a parsed recording, optionally marked incomplete. |
| `extend(recording, complete)` | Replaces the loaded recording with a longer shared-prefix version. |
| `play()` | Starts or resumes playback; restarts from zero after `ended`. |
| `pause()` | Stops the clock while retaining the current position. |
| `cancelWait()` | Cancels a deferred incomplete-session wall-clock seek. |
| `setSpeed(speed)` | Changes playback speed while preserving the current position. |
| `stepBack()` | Seeks backward by 10 seconds. |
| `stepForward()` | Seeks forward by 10 seconds. |
| `seek(targetMs)` | Seeks to playback-relative milliseconds. |
| `seekToTime(atMs)` | Seeks to an absolute wall-clock timestamp, waiting if necessary. |
| `dispose()` | Cancels work, stops the clock, disposes the renderer, and returns to `empty`. |

### Callback Interface

`McrecPlayerCallbacks` contains three optional callbacks:

- `onTime(currentMs)` runs whenever the virtual time changes.
- `onDuration(durationMs)` runs after a recording is loaded or extended.
- `onState(state)` runs when the public state changes.

Callbacks are notifications only. They do not control playback and should not be used to mutate the player recursively without accounting for asynchronous seek behavior.

## Lifecycle And Resource Safety

`dispose()` is terminal for the player instance. It marks the player disposed, clears pending work, invalidates seeks, stops the timer, disposes the renderer, detaches the renderer, clears the recording, and enters `empty`.

Public operations that could start work check the disposed flag. Asynchronous seek paths also check it after renderer operations. This prevents a late replay or decoder completion from restarting playback after teardown.

## Operational Considerations

- Attach a renderer before starting a seek or playback that must display output.
- Treat `waiting` as a normal state for incomplete sessions, not as playback failure.
- Preserve the shared prefix when calling `extend`; the player intentionally keeps its cursor and screen.
- Ensure stitched recordings provide correct `restartIndices`, beginning with zero.
- Implement `waitForIdle` so a completed seek means the target image is ready to present.
- Implement `paint` only when the renderer can reconstruct a complete frame; rejecting unsupported frames is safe because the player replays them.
- Keep record timestamps monotonic after parsing or stitching.
- Do not assume `ended` means the renderer is disposed; `ended` is a replayable terminal playback state, while `empty` indicates no loaded player resources.

## Summary

Playback is a stateful orchestration layer for offline MeshCentral recording playback. Its central design choices are a virtual timeline, timestamp-driven feeding, renderer-owned decoding, restart-aware stitching, fast desktop frame seeking with a replay fallback, and generation-based cancellation for asynchronous seeks. Together these choices let the same player support terminal and desktop recordings, complete and progressively loaded sessions, visible and hidden browser tabs, and responsive repeated seeking without coupling playback control to a particular rendering technology.

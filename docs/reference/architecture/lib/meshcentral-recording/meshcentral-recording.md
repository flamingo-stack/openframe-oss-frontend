# Meshcentral Recording

The Meshcentral Recording module provides an offline playback pipeline for MeshCentral `.mcrec` session recordings. It turns recorded agent-to-browser traffic into either a desktop/KVM canvas presentation or a terminal emulator presentation, while supporting incremental segment loading, reconnect-aware timeline stitching, accurate seeking, playback controls, and safe renderer lifecycle management.

The implementation is centered in `apps/web/src/lib/meshcentral/recording/` and is consumed by the surrounding web application. The module is protocol-aware at its boundaries, but playback orchestration is protocol-agnostic: desktop and terminal renderers implement the same `RecordingRenderer` contract.

## Module Scope

Meshcentral Recording includes five cooperating concerns:

- **Recording Types:** Defines the `.mcrec` record model, parsed-session model, seek-frame model, player states, playback speeds, and renderer contract. See [Recording Types](recording_types.md).
- **Playback:** Maintains the virtual playhead, feeds records on a timer, coordinates seeking and incremental loading, and exposes state callbacks. See [Playback](playback.md).
- **Seeking:** Indexes protocol-2 desktop commands and reconstructs visible JPEG tiles without decoding every preceding frame. See [Seeking](seeking.md).
- **Loading And Stitching:** Loads session files sequentially, tolerates failed segments, publishes progressive snapshots, and compresses reconnect gaps. See [Loading And Stitching](loading_and_stitching.md).
- **Renderers:** Adapts protocol payloads to `MeshDesktop` or xterm while keeping rendering and resource ownership explicit. See [Renderers](renderers.md).

The parser and timeline helpers are imported by the playback and loading code but are not included among the supplied core components. Their public behavior is described only where the supplied components depend on it.

## Architecture Overview

```mermaid
flowchart LR
    Sources["Recording Segment Sources"] --> Loader["Session Segment Loader"]
    Loader --> Parser["MCREC Parser"]
    Parser --> Stitcher["Recording Stitcher"]
    Stitcher --> Model["Parsed Recording"]
    Model --> Player["McrecPlayer"]
    Player --> Seek["Desktop Seek Reconstruction"]
    Seek --> Frame["SeekFrame"]
    Frame --> Desktop["Desktop Recording Renderer"]
    Model --> Player
    Player --> Desktop
    Player --> Terminal["Terminal Recording Renderer"]
    Desktop --> MeshDesktop["MeshDesktop Render-only Decoder"]
    Desktop --> Canvas["Canvas"]
    Terminal --> Xterm["Caller-owned xterm Terminal"]
```

### Runtime Responsibilities

| Layer | Primary responsibility | Main supplied components |
| --- | --- | --- |
| Input and normalization | Parse binary records and produce a timeline-ready session | `ParsedRecording`, `McrecRecord`, parser integration |
| Progressive loading | Fetch, parse, join, and publish segments | `SegmentSink`, `loadSessionSegments` |
| Timeline composition | Trim excessive reconnect gaps and mark restart points | `StitchOptions`, `stitchRecordings` |
| Playback coordination | Schedule records, manage state, seek, pause, and resume | `McrecPlayer`, `McrecPlayerCallbacks` |
| Desktop seeking | Reconstruct the visible screen from protocol-2 tiles | `FileIndex`, `ScreenSizeCommand`, `TileCommand`, `seekFrame` |
| Presentation | Decode and draw desktop data or write terminal bytes | `DesktopRecordingRenderer`, `TerminalRecordingRenderer` |

The player owns timing and sequencing. Renderers own decoding and presentation. The loader owns progressive publication, while the stitcher owns timestamp correction and restart metadata. These ownership boundaries prevent protocol-specific rendering details from leaking into playback controls.

## End-to-End Data Flow

A complete or partial session follows this sequence:

1. The caller supplies ordered functions that fetch recording segment buffers.
2. The segment loader parses each buffer and stitches successful segments with those already loaded.
3. The loader calls `start` for the first usable snapshot and `extend` for later snapshots.
4. The player loads the parsed snapshot, resets its cursor and renderer, and enters `ready`.
5. During playback, a timer advances virtual time and feeds due `agentRecords` to the renderer.
6. A desktop seek attempts to construct a `SeekFrame`; terminal seeks or unsupported desktop seeks replay from a restart point.
7. The renderer waits for decoder idle at seek boundaries and is disposed when the player is unmounted.

```mermaid
sequenceDiagram
    participant Caller
    participant Loader
    participant Player
    participant Seek
    participant Renderer
    Caller->>Loader: Provide ordered segment sources
    Loader->>Loader: Parse and stitch successful segments
    Loader->>Player: start or extend parsed session
    Player->>Renderer: reset renderer
    Caller->>Player: play or seek
    Player->>Player: Advance virtual timeline
    Player->>Renderer: feed agent payloads
    alt Desktop fast seek is available
        Player->>Seek: Reconstruct target frame
        Seek-->>Player: SeekFrame
        Player->>Renderer: paint frame
    else Replay seek
        Player->>Renderer: reset and replay records
        Player->>Renderer: waitForIdle
    end
    Renderer-->>Player: Presentation caught up
```

## `.mcrec` Model

A recording is represented as a sequence of records with a fixed 16-byte big-endian header followed by a payload. The supplied type model identifies:

- Metadata records, network-data records, end records, and index records.
- Binary and browser-origin flags.
- Absolute record timestamps in milliseconds since the epoch.
- Zero-copy `Uint8Array` payload views.
- Protocol `1` for terminal streams and protocol `2` for desktop/KVM streams.

`ParsedRecording` retains both `records` and the renderer-oriented `agentRecords`. Playback uses `agentRecords`, while metadata and other records remain available for inspection and timeline construction. `baseTimeMs` defines playback time zero, and `durationMs` bounds the virtual playhead.

Stitched sessions additionally carry `restartIndices` and optional `spans`. A restart index identifies the first agent record of a segment that can safely initialize a fresh renderer. A span records the original server-time range and the timestamp shift applied when reconnect gaps are compressed.

For the detailed field-level contract, see [Recording Types](recording_types.md).

## Playback And State Management

`McrecPlayer` is the central runtime coordinator. It supports:

- Complete loads through `load` or `loadParsed`.
- Progressive replacement through `extend`.
- `play`, `pause`, playback speeds from `0.5` through `4`, and ten-second step operations.
- Relative seeks and wall-clock seeks.
- A `waiting` state when a requested wall-clock target lies beyond the loaded portion.
- Safe cancellation of stale asynchronous seeks using a generation counter.
- Reinitialization at later stitched-file boundaries so a torn decoder state cannot leak across files.

The normal playback clock uses a 33 millisecond `setTimeout` cadence rather than `requestAnimationFrame`. This keeps records advancing when a browser tab is hidden or occluded. The renderer may still synchronize actual drawing through its own decoder pipeline.

The public state model is:

```mermaid
stateDiagram-v2
    [*] --> empty
    empty --> ready: load recording
    ready --> playing: play
    ready --> seeking: seek
    playing --> paused: pause
    playing --> seeking: seek
    playing --> waiting: partial recording boundary
    playing --> ended: complete recording boundary
    paused --> playing: play
    paused --> seeking: seek
    waiting --> playing: later segment arrives
    waiting --> paused: cancel wait
    seeking --> playing: seek completes while playing
    seeking --> paused: seek completes while paused
    seeking --> waiting: target is not loaded
    ended --> seeking: replay from end
    ready --> empty: dispose
    playing --> empty: dispose
    paused --> empty: dispose
    waiting --> empty: dispose
    seeking --> empty: dispose
    ended --> empty: dispose
```

For detailed state transitions, timing rules, seek fallback behavior, and public methods, see [Playback](playback.md).

## Desktop Seeking

Desktop/KVM streams are incremental: a target image is the result of screen-size commands and overlapping JPEG tile updates. The Seeking implementation mirrors the desktop command framing, including fragmented commands and jumbo envelopes. It reads JPEG headers to learn tile dimensions, then walks tile commands backward from the target and keeps only content still needed to cover the screen.

The result is a `SeekFrame` containing screen dimensions and tiles in chronological draw order. Seeking returns `null` when reconstruction is unsafe, such as when the target falls inside a fragmented command or no usable screen-size command exists. The player then falls back to reset-and-replay.

```mermaid
flowchart TD
    Target["Seek Target"] --> Index["Get Cached File Index"]
    Index --> Boundary{{"Target Is At A Safe Command Boundary?"}}
    Boundary -->|"No"| Replay["Reset And Replay"]
    Boundary -->|"Yes"| Size["Find Latest Screen Size"]
    Size --> Available{{"Screen Size Available?"}}
    Available -->|"No"| Replay
    Available -->|"Yes"| Grid["Build 16 Pixel Coverage Grid"]
    Grid --> Tiles["Scan Tiles Backward"]
    Tiles --> Frame["Return SeekFrame In Stream Order"]
    Frame --> Paint["Renderer Paints Frame"]
```

See [Seeking](seeking.md) for command framing, pending-buffer limits, JPEG header inspection, visibility coverage, caching, and failure semantics.

## Progressive Loading And Stitching

The loader processes sources sequentially and continues after an individual fetch, parse, or join failure. It reports the number of failed sources. If no segment succeeds, it throws the first error. If the final source fails after earlier success, it marks the successful subset complete so the player does not remain in `waiting` indefinitely.

The stitcher:

- Rejects empty input and mixed protocols.
- Ignores empty segments when playable segments are available.
- Orders playable segments by `baseTimeMs`.
- Compresses reconnect gaps longer than the default three seconds, configurable through `StitchOptions.maxGapMs`.
- Corrects overlapping segments.
- Creates restart indexes at every playable segment boundary.
- Preserves server-time mapping in `RecordingSpan` values.

`SegmentSink.isCurrent()` is checked before publication and after the asynchronous first `start` call. This prevents an unmounted or superseded request from updating the active player.

See [Loading And Stitching](loading_and_stitching.md) for the loader lifecycle, stitching algorithm, cancellation behavior, and integration contract.

## Rendering Backends

Both renderers implement `RecordingRenderer`:

- `DesktopRecordingRenderer` creates a fresh render-only `MeshDesktop` decoder on reset, forwards binary payloads to `onBinaryFrame`, and supports fast `SeekFrame` painting with up to eight concurrent image decoders. It never binds input listeners or sends remote commands.
- `TerminalRecordingRenderer` resets and writes raw protocol-1 bytes to a caller-owned xterm `Terminal`. It uses an empty write callback as its idle barrier and intentionally does not dispose the terminal.

Desktop fast painting decodes all tiles before resizing or clearing the canvas. A generation counter prevents an obsolete asynchronous paint from drawing after a newer reset, and every created `ImageBitmap` is closed.

See [Renderers](renderers.md) for ownership rules, concurrency, cancellation, error behavior, and integration guidance.

## Correctness And Performance Invariants

When modifying Meshcentral Recording, preserve these invariants:

- Agent timestamps remain absolute in records and relative only after subtracting `baseTimeMs`.
- `restartIndices` index `agentRecords`, not the full `records` array.
- Later stitched files start with a fresh renderer before their first payload is fed.
- A stale seek must not feed bytes into a renderer reset for a newer seek.
- Seek replay drains decoder work every 100 records and after the final record.
- Indexed desktop seeking returns tiles in stream order, even though visibility analysis runs backward.
- Incomplete commands and unavailable screen dimensions use replay fallback rather than guessing.
- Desktop fast painting never replaces a complete canvas with a partial frame.
- Zero-copy payload views must remain valid for the lifetime of their source recording buffer.
- Renderer disposal releases internal decoder resources without taking ownership of caller-owned presentation objects.

## Error Handling And Degraded Operation

The design favors safe fallback over speculative output:

- Failed individual segments are counted and skipped when another segment is playable.
- Mixed-protocol sessions are rejected during stitching.
- A failed fast desktop paint falls back to replay.
- Unreadable JPEG dimensions are retained conservatively rather than used to hide older content.
- A current seek failure resets logical playback to zero and pauses, matching the renderer's reset state.
- A stale load or seek exits without overwriting newer ownership.

## Source Files

The supplied implementation files are:

- [mcrec-player.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/mcrec-player.ts)
- [mcrec-seek.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/mcrec-seek.ts)
- [mcrec-segment-loader.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/mcrec-segment-loader.ts)
- [mcrec-stitch.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/mcrec-stitch.ts)
- [mcrec-types.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/mcrec-types.ts)
- [renderers.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/renderers.ts)

These links use the repository's verified source paths. The detailed generated documents linked above are the module's local documentation files.

# Recording Types

## Overview

The Recording Types module defines the shared data model and renderer contract for MeshCentral `.mcrec` session recordings. It is implemented in `apps/web/src/lib/meshcentral/recording/mcrec-types.ts` and provides the protocol vocabulary used by recording parsers, playback controls, seeking, stitching, and desktop or terminal renderers.

The module is intentionally data-oriented. It does not parse files, decode desktop frames, render terminal output, or control playback itself. Instead, it specifies the records and state passed between those responsibilities so that a recording can be loaded, replayed, paused, sought, stitched across reconnects, and disposed consistently.

## Responsibilities

The module provides:

- Record-type and record-flag constants for the `.mcrec` binary format.
- `McrecRecord`, the zero-copy representation of one file record.
- `McrecMetadata`, the extensible metadata payload from the first record.
- `ParsedRecording`, the normalized result consumed by playback and seeking.
- `RecordingSpan`, which describes timestamp adjustments made while stitching files.
- `SeekTile` and `SeekFrame`, which represent a desktop frame reconstructed for seeking.
- `RecordingRenderer`, the protocol-independent contract implemented by desktop and terminal rendering backends.
- Playback state and speed unions used to constrain player state transitions and supported rates.

## Architecture Overview

Recording Types sits between binary recording ingestion and protocol-specific presentation. The parser produces `McrecRecord` values, the normalized `ParsedRecording` separates replayable agent data from other records, and a renderer consumes payloads or reconstructed seek frames.

```mermaid
flowchart LR
    Source[".mcrec Source"] --> Parser["Recording Parser"]
    Parser --> Record["McrecRecord"]
    Record --> Parsed["ParsedRecording"]
    Parsed --> Playback["Playback Coordinator"]
    Playback --> Desktop["Desktop Renderer"]
    Playback --> Terminal["Terminal Renderer"]
    Parsed --> Seeking["Seeking Data"]
    Seeking --> Frame["SeekFrame"]
    Frame --> Desktop
```

The module does not prescribe concrete parser or player classes. Those consumers use the types as boundaries:

- A parser is responsible for interpreting the 16-byte header and constructing records.
- A playback coordinator chooses which `agentRecords` to feed and tracks timing and state.
- A desktop renderer can consume `SeekFrame` data for fast seeking.
- A terminal renderer consumes raw terminal payloads through the same `RecordingRenderer` interface.

## `.mcrec` Record Format

Each recording is a sequence of records. Every record has a 16-byte big-endian header followed by the payload declared by the header's size field.

| Header Offset | Field | Encoding | Meaning |
| --- | --- | --- | --- |
| `0` | `type` | `uint16` | Record category. |
| `2` | `flags` | `uint16` | Binary-payload and source-origin flags. |
| `4` | `size` | `uint32` | Number of payload bytes. |
| `10` | `time` | `int48` | Absolute milliseconds since the Unix epoch. |

The source comments identify the remaining header bytes as part of the fixed 16-byte header. Payload bytes follow the header immediately.

### Record Types

`MCREC_RECORD_TYPE` is an immutable constant object with these values:

| Constant | Value | Meaning |
| --- | ---: | --- |
| `METADATA` | `1` | JSON metadata, normally the first record. |
| `NETWORK_DATA` | `2` | Network or terminal stream data. |
| `END` | `3` | End-of-recording marker. |
| `INDEX` | `4` | Index information. |

The constants use `as const`, so TypeScript preserves their numeric literal values for consumers that need stable protocol identifiers.

### Record Flags

Two bit flags are defined:

| Constant | Value | Meaning |
| --- | ---: | --- |
| `MCREC_FLAG_BINARY` | `0x1` | The payload is binary. |
| `MCREC_FLAG_FROM_BROWSER` | `0x2` | The record originated from the browser. If absent, it originated from the agent. |

A record may combine flags with bitwise operations. Playback uses the origin flag when selecting agent-to-browser records for replay.

## Core Data Model

### McrecRecord

`McrecRecord` is the in-memory form of one parsed record:

| Property | Type | Description |
| --- | --- | --- |
| `type` | `number` | Record type, normally one of the `MCREC_RECORD_TYPE` values. |
| `flags` | `number` | Bit field containing record flags. |
| `timeMs` | `number` | Absolute timestamp from the record header, in milliseconds since the epoch. |
| `data` | `Uint8Array` | Payload view into the source buffer. |

The `data` property is explicitly a subarray view and is never a copy. Consumers should therefore treat the underlying source buffer as part of the record's lifetime and avoid mutating payload bytes unless the ownership contract of the parser permits it.

### McrecMetadata

`McrecMetadata` describes the JSON payload of the first record. Known fields are optional because recordings may vary by producer:

- `magic?: string` identifies the recording format when present.
- `ver?: number` identifies the format version when present.
- `protocol?: number` identifies the stream protocol: `1` for terminal and `2` for desktop or KVM.
- `time?: number` contains producer metadata when present.
- `[key: string]: unknown` permits additional tool-internal fields without weakening the type of known fields.

The metadata type is deliberately open-ended. A consumer should use the known fields when available and tolerate additional or missing fields.

### ParsedRecording

`ParsedRecording` is the normalized recording assembled for playback:

| Property | Type | Description |
| --- | --- | --- |
| `metadata` | `McrecMetadata` | Parsed metadata from the first record. |
| `records` | `McrecRecord[]` | Every parsed record, in file order. |
| `agentRecords` | `McrecRecord[]` | Agent-to-browser network-data records that renderers replay. |
| `baseTimeMs` | `number` | Timestamp of the first agent record; this is timeline zero. |
| `durationMs` | `number` | Recording duration in milliseconds. |
| `protocol` | `1 \| 2` | `1` for terminal or `2` for desktop. |
| `restartIndices?` | `number[]` | Optional indexes into `agentRecords` where replay can restart after a renderer reset. |
| `spans?` | `RecordingSpan[]` | Optional timestamp mapping information for stitched recordings. |

`records` preserves the complete source order, while `agentRecords` is the replay subset. This distinction allows metadata, browser-originated traffic, end markers, and indexes to remain available for inspection without feeding them to a renderer.

For a single recording, `restartIndices` may be absent and should be treated as `[0]`. For a stitched recording, the list starts at `0` and includes the first agent record of each segment. Each segment is expected to begin with enough state, including screen size and a full redraw, for a renderer to restart at that point.

`baseTimeMs` establishes the player timeline. A relative playback position can be derived from an agent record timestamp by subtracting `baseTimeMs`, while `durationMs` bounds the resulting timeline.

### RecordingSpan

`RecordingSpan` describes one source file within a stitched session:

| Property | Type | Description |
| --- | --- | --- |
| `startMs` | `number` | Absolute timestamp of the file's first agent record. |
| `endMs` | `number` | Absolute timestamp of the file's last agent record. |
| `shiftMs` | `number` | Amount subtracted from file timestamps to remove reconnect gaps before the file. |

Spans are ordered in playback order. They preserve the relationship between server timestamps and the stitched player timeline, even though the stitcher has moved later files backward to close reconnect gaps.

## Seeking Model

Seeking is represented separately from sequential replay because a desktop renderer may be able to draw a complete frame directly.

### SeekTile

`SeekTile` represents one JPEG tile from a desktop stream:

- `x` and `y` identify the tile's destination position on the screen.
- `jpeg` contains the JPEG bytes as a `Uint8Array` view and is never copied by this type.

Tiles remain in stream order. The renderer is responsible for decoding and placing them.

### SeekFrame

`SeekFrame` represents the desktop surface at a seek target:

| Property | Type | Description |
| --- | --- | --- |
| `width` | `number` | Screen width. |
| `height` | `number` | Screen height. |
| `tiles` | `SeekTile[]` | Tiles still visible at the target, in stream order. |

A `SeekFrame` is protocol-specific to desktop/KVM playback. Terminal playback does not require a tiled screen snapshot and normally seeks by resetting and replaying terminal bytes from a restart point.

## Renderer Contract

`RecordingRenderer` is the common rendering backend interface for both supported protocols.

| Method | Signature | Contract |
| --- | --- | --- |
| `reset` | `(): void \| Promise<void>` | Returns the surface to the state before the first record. Used before replay and seeking. |
| `feed` | `(data: Uint8Array): void` | Consumes one agent-record payload. |
| `waitForIdle` | `(): Promise<void>` | Resolves after all data fed so far is decoded and presented. |
| `paint` | `(frame: SeekFrame): Promise<void>` | Optional fast path that draws a complete desktop frame; rejects if the frame cannot be fully drawn. |
| `dispose` | `(): void` | Releases renderer resources. |

The interface supports synchronous and asynchronous reset operations because a renderer may need to clear a surface immediately or wait for asynchronous protocol state to settle. `feed` is synchronous at the interface boundary, while `waitForIdle` provides the synchronization point needed before screenshots, state assertions, or subsequent seek operations.

`paint` is optional. A desktop renderer may implement it to avoid replaying every record between the beginning of a segment and the target. A terminal renderer can omit it and use reset plus sequential `feed` calls instead.

## Playback State and Speed Types

### RecordingPlayerState

`RecordingPlayerState` restricts player state to these values:

| State | Intended Meaning |
| --- | --- |
| `empty` | No recording data is loaded. |
| `ready` | Recording data is loaded but playback has not started. |
| `playing` | Records are actively being scheduled or fed. |
| `paused` | Playback is loaded but temporarily stopped. |
| `seeking` | The player is rebuilding or painting state for a target position. |
| `waiting` | Playback has reached the loaded boundary and is waiting for the file containing a seek target. |
| `ended` | Playback has reached the end of the available recording. |

The `waiting` state is distinct from `paused`: it indicates an availability boundary, not a user pause. The player can use it while additional stitched-session data is being loaded.

### RecordingPlaybackSpeed

`RecordingPlaybackSpeed` permits only `0.5`, `1`, `2`, and `4`. Keeping the union closed prevents unsupported playback-rate values from reaching scheduling or UI code.

## Data Flow

```mermaid
flowchart TD
    Header["16-byte Big-endian Header"] --> Decode["Decode Type, Flags, Size, and Time"]
    Decode --> Payload["Create Uint8Array Payload View"]
    Payload --> Record["McrecRecord"]
    Record --> All["Append to records"]
    Record --> Filter["Select Agent Network Data"]
    Filter --> Agents["Append to agentRecords"]
    Agents --> Timeline["Calculate baseTimeMs and durationMs"]
    Timeline --> Parsed["ParsedRecording"]
    Parsed --> Replay["Reset and Feed Records"]
    Parsed --> Seek["Use Restart Index or SeekFrame"]
    Replay --> Idle["Wait for Idle"]
    Seek --> Idle
```

The type definitions describe this flow but do not perform any of the transformations. In particular, consumers must enforce record-header bounds, interpret endianness, decode metadata JSON, calculate duration, and determine which records are agent-to-browser network data.

## Component Interaction

```mermaid
sequenceDiagram
    participant Loader as Recording Loader
    participant Model as Parsed Recording
    participant Player as Playback Coordinator
    participant Renderer as Recording Renderer
    Loader->>Model: Provide metadata, records, and timeline data
    Player->>Renderer: reset()
    Player->>Renderer: feed(agent record payload)
    Player->>Renderer: waitForIdle()
    Renderer-->>Player: Rendering is presented
    Player->>Renderer: paint(seek frame) when supported
    Renderer-->>Player: Seek frame presented or rejected
    Player->>Renderer: dispose()
```

The player owns sequencing and timing. The renderer owns protocol decoding and presentation. This separation lets the same player-facing model support desktop KVM records and terminal byte streams without exposing renderer internals in the recording metadata.

## Typical Processing Flows

### Sequential Replay

1. Load a `ParsedRecording`.
2. Select the `agentRecords` in timeline order.
3. Call `reset()` on the renderer.
4. Feed each payload with `feed(record.data)` at the appropriate relative time.
5. Call `waitForIdle()` when the caller needs confirmation that the rendered surface is current.
6. Transition to `ended` after the final replayable record has been presented.

### Seek With Restart Points

1. Enter `seeking`.
2. Find the nearest preceding `restartIndices` entry for the target position.
3. Call `reset()`.
4. Replay records from that restart index through the target.
5. Call `waitForIdle()`.
6. Resume `playing` or `paused` according to the prior user intent.

### Fast Desktop Seek

1. Build a `SeekFrame` containing screen dimensions and visible JPEG tiles.
2. Call the renderer's optional `paint()` method.
3. If `paint()` resolves, the target surface is available without replaying all preceding records.
4. If `paint()` rejects, fall back to reset and replay from a restart point.

```mermaid
flowchart TD
    Target["Seek Target"] --> Restart["Find Nearest Restart Point"]
    Restart --> DesktopCheck{{"Desktop Fast Path Available?"}}
    DesktopCheck -->|"Yes"| Paint["paint(SeekFrame)"]
    DesktopCheck -->|"No"| Reset["reset()"]
    Paint --> PaintResult{{"Frame Painted?"}}
    PaintResult -->|"Yes"| Ready["Target Ready"]
    PaintResult -->|"No"| Reset
    Reset --> Replay["Replay Agent Records"]
    Replay --> Idle["waitForIdle()"]
    Idle --> Ready
```

## Invariants and Ownership Rules

- Record header timestamps are absolute epoch milliseconds; playback-relative time starts at `baseTimeMs`.
- `agentRecords` contains the records intended for renderer replay, not necessarily every record in `records`.
- `Uint8Array` payloads and JPEG tiles are views into source data. They are zero-copy representations and may share the source buffer.
- `restartIndices` refer to indexes in `agentRecords`, not indexes in `records`.
- Restart indexes are ascending and begin at `0` when present.
- Protocol `1` denotes terminal playback; protocol `2` denotes desktop/KVM playback.
- `paint` is an optimization and is not required for a renderer to support seeking.
- `waitForIdle()` is the synchronization boundary for decoded and presented output.
- `dispose()` must be called when a renderer is no longer needed so protocol and surface resources can be released.

## Error and Compatibility Considerations

The types are permissive in several places because recordings can be produced by different tools or versions:

- `McrecRecord.type` and `flags` are numbers rather than narrow unions, so consumers should handle unknown values defensively.
- Metadata fields are optional and additional metadata is allowed.
- A single recording may omit `restartIndices` and `spans`.
- A renderer may omit `paint`.
- `reset()` may be synchronous or asynchronous.

Consumers should validate untrusted recording input before constructing these objects. In particular, they should ensure that declared payload sizes remain within the source buffer, that the metadata payload is valid JSON before assigning it to `McrecMetadata`, and that protocol-specific payloads are only sent to a compatible renderer.

## Source Location

The complete implementation is in `apps/web/src/lib/meshcentral/recording/mcrec-types.ts`. The file contains the format constants, recording structures, seeking structures, playback unions, and renderer interface documented here.

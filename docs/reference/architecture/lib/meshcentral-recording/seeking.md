# Seeking

The Seeking module reconstructs a desktop-recording frame at a requested agent-record position without decoding every earlier JPEG. It indexes the binary recording stream into screen-size and tile-drawing commands, then walks those commands backward to retain only the tiles that are still visible at the target position.

The module is implemented in `apps/web/src/lib/meshcentral/recording/mcrec-seek.ts`. It works with recording and frame types from the neighboring recording-types module and produces `SeekFrame` values for the playback and rendering pipeline.

## Purpose And Scope

Seeking addresses the random-access problem in MeshCentral recordings:

- Recording data is stored as a sequence of binary agent records.
- A single protocol command may span multiple records.
- Desktop updates are represented by JPEG tiles rather than complete frames.
- A seek target may fall after many overlapping tile updates.
- Replaying every update from the beginning is expensive.

The module provides a fast reconstruction path when the target is at a command boundary. If the decoder is known to be halfway through a command at the target record, the module returns `null`, allowing the caller to use a normal replay path instead.

## Architecture Overview

The module has three logical stages: stream indexing, command interpretation, and visibility reconstruction.

```mermaid
flowchart LR
    Records["Agent Records"] --> Indexer["File Index"]
    Indexer --> Commands["Size And Tile Commands"]
    Commands --> Reconstructor["Backward Visibility Reconstruction"]
    Reconstructor --> Frame["Seek Frame"]
    Types["Recording Types"] --> Indexer
    Types --> Frame
    Frame --> Playback["Recording Playback"]
    Frame --> Renderer["Desktop Renderer"]
```

The implementation is deliberately independent of JPEG pixel decoding. It reads JPEG frame headers only to determine tile dimensions, which is sufficient for deciding whether a later tile fully covers an earlier tile.

## Core Components

### FileIndex

`FileIndex` is the internal index for one restart-point range in a recording. It contains:

- `commands`: drawing and screen-clearing commands in stream order.
- `midCommand`: record numbers after which the parser still has an incomplete command buffered.

The index is cached by the recording's `agentRecords` array and the `from` restart position. A `WeakMap` prevents the cache from retaining recordings after their owning objects are no longer reachable.

Although the index is built lazily, it covers the range from the requested restart point up to the next restart index or the end of the recording. Later seeks that use the same recording and restart point reuse the parsed commands.

### ScreenSizeCommand

A `ScreenSizeCommand` records a valid screen-size update:

- `kind`: `size`.
- `record`: the agent-record number containing the command.
- `width` and `height`: the positive screen dimensions in pixels.

A screen-size command is a reconstruction boundary. For a target position, the most recent size command at or before that position determines the dimensions and coverage grid used by `seekFrame`.

### TileCommand

A `TileCommand` records a tile update:

- `kind`: `tile`.
- `record`: the agent-record number containing the command.
- `x` and `y`: the tile's top-left position, supplied by `SeekTile`.
- `jpeg`: the JPEG payload, supplied by `SeekTile`.
- `width` and `height`: dimensions read from the JPEG frame header.

If the JPEG header cannot be read, both dimensions are stored as zero. Such a tile is retained conservatively because its coverage cannot be proven; it does not hide any earlier content during the visibility pass.

## Protocol Parsing

`indexFile` mirrors the command framing behavior used by `MeshDesktop.onBinaryFrame`. Each record is appended to any incomplete bytes left by the previous record, then parsed as a sequence of framed commands.

The regular command layout begins with a four-byte header:

| Field | Size | Meaning |
| --- | ---: | --- |
| Command identifier | 2 bytes | Identifies the protocol operation. |
| Command size | 2 bytes | Size of the command frame. |
| Command payload | Variable | Coordinates, dimensions, and image data. |

The parser recognizes three protocol identifiers:

- `CMD_TILE` (`3`): creates a tile command.
- `CMD_SCREEN_SIZE` (`7`): creates a screen-size command when both dimensions are positive.
- `CMD_JUMBO` (`27`): unwraps the extended-size envelope and parses its nested command.

For tile and screen-size commands, the first eight payload bytes after the command framing contain two big-endian 16-bit values for `x` and `y`. For screen-size commands those values represent width and height. For tile commands they represent the tile position, and the remaining bytes are treated as JPEG data.

```mermaid
flowchart TD
    Record["Next Agent Record"] --> Join["Append Pending Bytes"]
    Join --> Header["Read Four-Byte Header"]
    Header --> Jumbo{"Jumbo Command?"}
    Jumbo -->|"Yes"| Extended["Read Extended Size And Nested Command"]
    Jumbo -->|"No"| Regular["Use Regular Size"]
    Extended --> Complete{"Complete Frame?"}
    Regular --> Complete
    Complete -->|"No"| Pending["Keep Remaining Bytes Pending"]
    Complete -->|"Yes"| Valid{"Valid Command Size?"}
    Valid -->|"No"| Drop["Drop Remainder Of Record"]
    Valid -->|"Yes"| Interpret["Interpret Tile Or Screen Size"]
    Interpret --> More{"More Bytes?"}
    More -->|"Yes"| Header
    More -->|"No"| Next["Process Next Record"]
    Pending --> Next
    Drop --> Next
```

### Pending Command Handling

When a record ends in the middle of a command, the remaining bytes are copied into `pending` and the record number is added to `midCommand`. On the next iteration, the pending bytes are concatenated with the next record before parsing continues.

A target record in `midCommand` cannot be reconstructed safely by the indexed path. `seekFrame` therefore returns `null` for that target, signaling that replay is required.

The pending buffer is capped at 16 MiB, matching the buffer policy used by the desktop decoder. If the accumulated buffer exceeds that limit, it is discarded rather than allowed to grow without bound.

Malformed command sizes also stop parsing the remainder of the current record. This prevents invalid framing from causing the parser to interpret arbitrary bytes as additional commands.

## JPEG Header Inspection

`readJpegSize` reads only enough of a JPEG byte sequence to locate a Start Of Frame marker and extract its dimensions. It does not decode image pixels.

The function performs these checks:

1. The byte sequence must begin with the JPEG start marker `FF D8`.
2. Marker prefixes and standalone markers are skipped correctly.
3. End-of-image and start-of-scan markers terminate the search because the frame header was not found before compressed data.
4. Segment lengths must be at least two bytes.
5. A recognized frame header must contain positive width and height values.

The recognized frame-header range is `SOF0` through `SOF15`, excluding markers that occupy the same numeric range but are not frame headers: `DHT`, `JPG`, and `DAC`.

A failure returns `null` rather than throwing. The caller converts that result into zero dimensions and applies conservative visibility behavior.

## Frame Reconstruction

`seekFrame(recording, from, to)` reconstructs the screen after agent records `from` through `to`.

### Reconstruction Steps

1. Obtain or build the cached file index for `from`.
2. Return `null` if `to` is marked as being inside an incomplete command.
3. Select the last indexed command whose record is not after `to`.
4. Find the most recent screen-size command at or before that command.
5. Return `null` if no screen size is available.
6. Create a 16-pixel coverage grid for the selected screen dimensions.
7. Walk tile commands backward from the target toward the screen-size command.
8. Keep tiles that contribute to at least one uncovered cell.
9. Mark only completely painted cells as covered.
10. Reverse the retained tiles back to stream order and return the frame.

```mermaid
flowchart TD
    Start["Seek From Restart Point To Target"] --> Indexed["Get Cached File Index"]
    Indexed --> Mid{"Target Inside Command?"}
    Mid -->|"Yes"| Replay["Return Null For Replay"]
    Mid -->|"No"| Latest["Select Commands At Or Before Target"]
    Latest --> Size{"Screen Size Found?"}
    Size -->|"No"| Replay
    Size -->|"Yes"| Grid["Create 16 Pixel Coverage Grid"]
    Grid --> Backward["Walk Tile Commands Backward"]
    Backward --> Useful{"Tile Shows Uncovered Cells?"}
    Useful -->|"No"| Earlier["Inspect Earlier Command"]
    Useful -->|"Yes"| Keep["Retain Tile"]
    Keep --> Cover["Mark Fully Painted Cells"]
    Cover --> Earlier
    Earlier --> More{"Commands Remaining?"}
    More -->|"Yes"| Backward
    More -->|"No"| Order["Reverse Retained Tiles"]
    Order --> Result["Return Seek Frame"]
```

### Why The Walk Is Backward

The newest tile at a location is the tile that should appear in the reconstructed frame. Walking backward makes it possible to discard older tiles after a newer tile has completely covered their area. The retained tiles are reversed before returning so a renderer can apply them in their original stream order.

A tile is retained when it intersects any uncovered coverage cell. A cell is marked covered only if the tile paints the entire cell, after accounting for screen clipping. Partial coverage does not hide the underlying tile because the algorithm cannot safely assume that the older content is irrelevant in the uncovered portion.

### Coverage Grid

The grid uses 16-pixel cells. Agent tiles begin on a 32-pixel grid, but tile dimensions can be multiples of 16, so 16 pixels is the smallest useful coverage unit for this approximation.

For a screen of width `W` and height `H`, the grid has:

- `ceil(W / 16)` columns.
- `ceil(H / 16)` rows.
- One byte per cell in a `Uint8Array`.

The implementation clips the tile's final row and column to the screen bounds. A cell is covered only when the tile contains the complete visible extent of that cell. This avoids incorrectly removing an older tile when a new tile reaches only part of a boundary cell.

## Data Flow And Neighboring Modules

The Seeking module sits between recording parsing and presentation. The neighboring recording modules have distinct responsibilities:

- Recording types define `McrecRecord`, `ParsedRecording`, `SeekFrame`, and `SeekTile`.
- Playback consumes the reconstructed frame and coordinates seeking with playback state.
- Loading and stitching supplies recording segments and combines them into a parsed recording.
- Renderers apply the returned frame to desktop or terminal presentation.

These relationships describe the runtime flow without duplicating the implementation owned by those modules.

```mermaid
sequenceDiagram
    participant User as User
    participant Playback as Playback
    participant Seek as Seeking
    participant Records as Parsed Recording
    participant Renderer as Renderer
    User->>Playback: Request target position
    Playback->>Seek: seekFrame(recording, from, to)
    Seek->>Records: Read agent records and restart indices
    Records-->>Seek: Binary record stream
    Seek-->>Playback: Seek frame or null
    Playback->>Renderer: Apply frame tiles
    Renderer-->>User: Display reconstructed screen
    Playback->>Playback: Replay when result is null
```

## Caching And Performance

The main performance optimizations are:

- **Lazy indexing:** Binary records are parsed only when a restart range is first used.
- **Weak ownership:** The cache is keyed by the recording's record-array identity and does not keep that array alive indefinitely.
- **Command filtering:** The index retains only screen-size and tile commands needed for drawing or clearing.
- **Header-only JPEG inspection:** Dimension lookup avoids image decompression.
- **Visibility elimination:** Fully covered older tiles are omitted from the returned frame.
- **Typed arrays:** `Uint8Array` stores coverage compactly and supports fast cell checks.

The backward scan is proportional to the number of indexed commands in the selected range. Its coverage work is proportional to the number of grid cells touched by candidate tiles. The returned frame can therefore be substantially smaller than the complete command history.

## Failure And Fallback Behavior

The function returns `null` rather than producing a potentially incorrect frame in these situations:

- The target record falls inside an incomplete command.
- No screen-size command is available before the target.
- The target is outside the indexed command range.
- The stream contains insufficient data to establish a reconstruction boundary.

Unreadable JPEG dimensions do not cause a `null` result. Those tiles are retained and treated as non-covering because preserving potentially visible content is safer than removing it based on unknown dimensions.

## Invariants And Maintenance Notes

When changing this module, preserve the following invariants:

- Command framing must stay compatible with `MeshDesktop.onBinaryFrame`.
- Jumbo commands must be unwrapped before interpreting their nested command.
- `midCommand` must identify the record after which parsing still has incomplete bytes.
- A target in `midCommand` must remain on the replay path.
- Screen-size commands must be positive before they become reconstruction boundaries.
- Tile order returned by `seekFrame` must be chronological, even though visibility analysis runs backward.
- Coverage must not mark partially painted cells as fully hidden.
- Pending data must remain bounded by the 16 MiB limit.

Changes to command framing, restart-index semantics, tile coordinates, or JPEG handling should be validated against recordings containing split commands, jumbo commands, malformed frames, screen-size changes, overlapping tiles, clipped tiles, and unreadable JPEG headers.

## Summary

Seeking provides a bounded, cached random-access reconstruction strategy for desktop recordings. It parses the binary stream once per restart range, identifies the latest usable screen state, removes tiles hidden by newer updates, and returns the remaining JPEG tiles in render order. When stream boundaries make indexed reconstruction unsafe, it explicitly defers to replay instead of guessing.

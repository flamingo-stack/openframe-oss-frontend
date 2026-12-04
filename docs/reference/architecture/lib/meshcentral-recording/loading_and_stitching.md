# Loading And Stitching

## Overview

The Loading And Stitching module incrementally loads MeshCentral recording segments and combines them into one playable timeline. It sits between segment retrieval and the recording player: callers provide deferred fetch operations, while a `SegmentSink` receives the session as soon as the first usable segment is available and receives an updated session as later segments arrive.

The module has two responsibilities:

- **Loading:** fetch and parse session files oldest first, tolerate individual file failures, and publish progressive playback updates.
- **Stitching:** join recordings produced by tunnel reconnects, preserve restart points and segment spans, and shorten long periods of disconnect time in the playback timeline.

The implementation is located in:

- `apps/web/src/lib/meshcentral/recording/mcrec-segment-loader.ts`
- `apps/web/src/lib/meshcentral/recording/mcrec-stitch.ts`

The module exposes one public loading contract, `SegmentSink`, and one public stitching-options contract, `StitchOptions`. The loader and stitcher work with `ParsedRecording` values supplied by the recording parser and return data consumed by the recording playback and seeking layers.

## Position In the Recording Pipeline

The module is part of the MeshCentral recording subsystem. Fetching is deliberately injected as an array of asynchronous source functions, so this module does not choose a transport, URL format, authentication mechanism, or player implementation.

```mermaid
flowchart LR
    Sources["Deferred Segment Sources"] --> Loader["Session Segment Loader"]
    Loader --> Parser["MCREC Parser"]
    Parser --> Stitcher["Recording Stitcher"]
    Stitcher --> Sink["Segment Sink"]
    Sink --> Player["Recording Player"]
    Stitcher --> Seek["Seek and Timeline Consumers"]
```

The loader imports the parser and stitcher from the same recording subsystem. The stitcher uses recording types such as `McrecRecord`, `ParsedRecording`, and `RecordingSpan`; those types define the records, timestamps, protocol, metadata, restart indices, and optional timeline spans that are carried through the operation.

## Architecture Overview

### Segment Loader

`loadSessionSegments` coordinates the progressive session lifecycle. It accepts:

- `sources`: an ordered, read-only list of functions returning `Promise<ArrayBuffer>`.
- `sink`: an implementation of `SegmentSink` that owns the current playback session.
- the result: `{ failed: number }` when at least one segment was usable.

For every source, the loader fetches the bytes, parses them with `parseMcrec`, stitches the newly parsed segment together with all previously successful segments, and then publishes the result. The first successful result is sent through `sink.start`; subsequent results are sent through `sink.extend`.

### Recording Stitcher

`stitchRecordings` converts multiple `ParsedRecording` values into one `ParsedRecording`. It validates protocol compatibility, removes non-playable segments from the playback sequence when playable segments exist, orders playable segments by `baseTimeMs`, and rebases timestamps when reconnect gaps or overlaps need correction.

The stitcher does not mutate the input recordings when a timestamp shift is needed. Instead, it creates adjusted record objects and constructs new aggregate arrays for `records` and `agentRecords`.

### Sink Ownership

`SegmentSink` keeps loading independent from the player. The loader only asks whether its work is still current and sends session snapshots to the sink. This prevents an old load from continuing to update playback after a newer request or an unmount has taken ownership.

```mermaid
flowchart TD
    Request["Recording Load Request"] --> Current["Sink Is Current?"]
    Current -->|"No"| Stop["Stop Publishing"]
    Current -->|"Yes"| Fetch["Fetch Next Segment"]
    Fetch --> Parse["Parse MCREC Bytes"]
    Parse --> Join["Stitch Successful Segments"]
    Join --> First["First Successful Segment?"]
    First -->|"Yes"| Start["Sink Start"]
    First -->|"No"| Extend["Sink Extend"]
    Start --> CurrentAfter["Check Sink Currency"]
    CurrentAfter -->|"No"| Stop
    CurrentAfter -->|"Yes"| More["More Sources?"]
    Extend --> More
    More -->|"Yes"| Fetch
    More -->|"No"| Finish["Return Failure Count"]
```

## Loading Lifecycle

### 1. Accept Ordered Sources

The caller supplies sources in oldest-first order. Each source is a function rather than an already-started promise, which lets the loader control sequencing and ensures that only the current segment is requested at each iteration.

The loader does not reorder sources. The ordering contract belongs to the caller; stitching subsequently sorts successful playable segments by their recorded base time.

### 2. Fetch And Parse One Segment

Each source is invoked and its `ArrayBuffer` is passed to `parseMcrec`. Fetch errors and parse errors are handled identically by the loader: the segment is counted as failed, the first error is retained, and loading continues with the next source.

### 3. Stitch Successful Data

A successfully parsed segment is combined with the previously successful segments by calling `stitchRecordings([...parsed, next])`. The segment is added to `parsed` only after stitching succeeds. Consequently, a segment that parses but cannot be joined is also treated as failed and is not included in later attempts.

### 4. Publish A Progressive Snapshot

After a successful stitch, the loader checks `sink.isCurrent()` before publishing:

- On the first successful segment, it awaits `sink.start(recording, complete)`.
- On later successful segments, it calls `sink.extend(recording, complete)`.
- `complete` is true only when the successfully processed source is the final source by array position.

The loader checks `isCurrent()` again after the awaited first `start` call. This second check matters because the sink can become stale while the first segment is being handed to the player.

### 5. Complete A Session With A Failed Tail

If the final source fails, no successful iteration sends `complete: true`. After the loop, the loader sends one final `sink.extend(stitchRecordings(parsed), true)` when the sink is still current. This marks the successfully loaded subset as complete even though one or more requested files could not be loaded.

### 6. Handle The No-Data Case

If every source fails, the loader throws the first observed error. If the source list is empty, it throws `Error('No recording to load')`. In either case, no sink callback is made because there is no playable recording to publish.

## Loading Sequence

```mermaid
sequenceDiagram
    participant Caller
    participant Loader
    participant Source
    participant Parser
    participant Stitcher
    participant Sink
    Caller->>Loader: loadSessionSegments(sources, sink)
    Loader->>Source: Invoke next source
    Source-->>Loader: ArrayBuffer or error
    Loader->>Parser: parseMcrec(bytes)
    Parser-->>Loader: ParsedRecording
    Loader->>Stitcher: stitchRecordings(previous, next)
    Stitcher-->>Loader: Combined ParsedRecording
    Loader->>Sink: isCurrent()
    Sink-->>Loader: true or false
    alt first successful segment
        Loader->>Sink: start(recording, complete)
        Sink-->>Loader: completion
        Loader->>Sink: isCurrent()
    else later successful segment
        Loader->>Sink: extend(recording, complete)
    end
    alt more sources remain
        Loader->>Source: Invoke next source
    else loading is finished
        Loader-->>Caller: { failed }
    end
```

## Stitching Algorithm

### Protocol Validation

The first segment establishes the recording protocol. If any segment uses a different protocol, `stitchRecordings` throws `McrecParseError('Recording segments mix protocols')`. This prevents a combined timeline from mixing incompatible record formats.

An empty segment list is invalid and throws `McrecParseError('No recording segments to stitch')`.

### Playable Segment Selection

A segment contributes playback content only when it has at least one `agentRecord`. Segments without agent records represent pairings that never relayed a frame and add nothing visible to playback.

When at least one playable segment exists, non-playable segments are excluded from the ordered playback set. When none of the segments is playable, the first segment is retained as a fallback so the aggregate still carries metadata and protocol information.

### Ordering

Playable segments are copied and sorted by `baseTimeMs`. The input array is not sorted in place. The earliest ordered segment supplies the combined recording's `baseTimeMs` and metadata.

### Gap Shortening

The default maximum reconnect gap is `DEFAULT_MAX_SEGMENT_GAP_MS`, equal to `3000` milliseconds. `StitchOptions.maxGapMs` can override this value.

For each segment after the first, the stitcher compares the first agent record in the current segment with the last agent record in the previous segment:

- If the gap is greater than `maxGapMs`, the excess duration is removed from the timeline.
- If the gap is negative, the overlap is also corrected so the current segment begins immediately after the previous segment in the stitched timeline.
- If the gap is within the limit, no shift is added.

The cumulative correction is held in `shift`. Every record in the current and subsequent segments has `shift` subtracted from its timestamp once a correction is required.

```mermaid
flowchart TD
    Ordered["Ordered Playable Segments"] --> FirstSegment["Select First Segment"]
    FirstSegment --> NextSegment["Inspect Next Segment"]
    NextSegment --> Gap["Calculate Gap"]
    Gap --> LongGap{{"Gap Greater Than Maximum?"}}
    LongGap -->|"Yes"| Trim["Increase Cumulative Shift"]
    LongGap -->|"No"| Overlap{{"Gap Is Negative?"}}
    Overlap -->|"Yes"| Align["Correct Overlap With Shift"]
    Overlap -->|"No"| Keep["Keep Existing Timeline Gap"]
    Trim --> Rebase["Rebase Segment Records"]
    Align --> Rebase
    Keep --> Rebase
    Rebase --> Index["Record Restart Index And Span"]
    Index --> MoreSegments{{"More Segments?"}}
    MoreSegments -->|"Yes"| NextSegment
    MoreSegments -->|"No"| Aggregate["Return Combined Recording"]
```

### Restart Indices And Spans

For every playable segment, the stitcher records:

- `restartIndices`: the index in the combined `agentRecords` array where that segment begins.
- `spans`: the segment's original start and end agent-record times plus the cumulative `shiftMs` applied to it.

A restart index lets seeking restart from the beginning of a segment, where MeshCentral supplies the screen size and a full redraw. A span preserves the relationship between a server-time segment and its position after timeline compression.

If no playable segment exists, `restartIndices` is `[0]` and `spans` is omitted.

### Duration And Aggregate Fields

The combined result uses:

- metadata from the earliest ordered segment,
- all segment records in stitched order,
- all agent records in stitched order,
- the earliest ordered segment's `baseTimeMs`,
- the protocol shared by every input segment,
- duration from the combined base time to the last rebased agent-record timestamp, clamped to zero,
- restart indices and, when available, segment spans.

## Component Contracts

### `SegmentSink`

`SegmentSink` is the integration boundary for progressive playback.

| Method | Purpose | Timing And Semantics |
| --- | --- | --- |
| `start(recording, complete)` | Publishes the first usable session snapshot | Called once, for the first successful segment; may be asynchronous. |
| `extend(recording, complete)` | Publishes a longer stitched session | Called for later successful segments and for a failed-tail completion. |
| `isCurrent()` | Prevents stale work from updating playback | Checked before publication and after the awaited first `start`. |

`complete` describes whether the loader knows that no further source remains to be processed. It does not mean that every requested source succeeded. A failed final source therefore causes a final `extend` with `complete: true` for the successfully loaded subset.

### `StitchOptions`

`StitchOptions` currently contains one optional property:

| Property | Default | Meaning |
| --- | ---: | --- |
| `maxGapMs` | `3000` | Longest reconnect gap retained without compression. |

A smaller value makes playback move more quickly across disconnects. A larger value preserves more of the real-world idle period. Negative values are not normalized by the stitcher, so callers should provide a non-negative duration appropriate for their timeline policy.

## Failure And Cancellation Semantics

### Per-Segment Failure

A fetch, parse, or stitch failure affects only the current source:

1. Increment `failed`.
2. Preserve the first error if none has been preserved.
3. Skip the current segment.
4. Continue with the next source.

The loader returns the total number of failed sources after at least one usable segment has loaded. It does not expose individual errors in the return value.

### Complete Failure

When `parsed.length` remains zero, the first error is thrown. This preserves the earliest useful failure for the caller instead of returning an empty session.

### Stale Sink Or Unmount

When `isCurrent()` returns false after a successful stitch, the loader returns immediately with the failures counted so far. It does not throw a cancellation error and does not publish the stale recording. The same behavior occurs if the sink becomes stale during the awaited first `start` callback.

### Partial Success

A session can be usable even when some segments fail. The returned failure count lets the caller observe degraded loading while playback uses the successful subset. The final failed-tail extension ensures that the sink is not left waiting for a completion signal that cannot arrive from the failed source.

## Invariants And Maintenance Notes

- The loader processes sources sequentially; it does not fetch segments concurrently.
- Only successfully parsed and successfully stitched segments enter the accumulated `parsed` list.
- The first successful segment is always published through `start`, even when it is also the final source.
- A later successful segment is published through `extend`, never through `start`.
- A stale sink is never intentionally fed another recording snapshot.
- Stitching rejects mixed protocols before producing a combined recording.
- Stitching creates a new aggregate rather than mutating the segment array or sorting it in place.
- Segment restart points are based on `agentRecords`, not the broader `records` array.
- Timeline compression changes playback timestamps while `spans` retains each segment's original server-time boundaries and applied shift.
- A segment with no agent records can still supply fallback metadata when every segment is non-playable, but it contributes no playback records.

## Example Integration Shape

The following example shows the expected adapter shape without prescribing a player implementation:

```typescript
const sink: SegmentSink = {
  start(recording, complete) {
    player.replaceRecording(recording, complete)
  },
  extend(recording, complete) {
    player.replaceRecording(recording, complete)
  },
  isCurrent() {
    return requestToken === activeRequestToken && !unmounted
  },
}

const result = await loadSessionSegments(segmentSources, sink)
```

The source functions should already represent the session's intended oldest-first order. The sink should treat each recording argument as the current complete snapshot of the successfully loaded portion, rather than as only the newly arrived segment.

## Observability Considerations

The module returns only a failed-source count, so callers that need detailed diagnostics should record context around each source before invoking the loader or wrap the source functions with logging. The loader intentionally continues after recoverable per-segment failures; a nonzero `failed` result is therefore an expected degraded-success signal, not necessarily a playback failure.

For debugging timeline behavior, inspect:

- the ordered segments' `baseTimeMs` values,
- the first and last `agentRecord` timestamps for each segment,
- `restartIndices` for segment boundaries,
- `spans` for original time ranges and cumulative shifts,
- `durationMs` after gap compression.

## Summary

Loading And Stitching provides a resilient bridge from a sequence of MeshCentral recording files to progressive playback. `loadSessionSegments` controls ordered retrieval, parser integration, stale-load protection, progressive sink publication, and failure accounting. `stitchRecordings` enforces protocol consistency and turns reconnect-separated recordings into one seekable timeline while limiting dead time between segments. Together, they allow playback to begin from the first usable file without waiting for the entire session and allow later files to extend the same logical recording safely.
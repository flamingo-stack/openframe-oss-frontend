# Chat Types Processing

## Purpose

The Chat Types Processing module defines the contracts used when chat data moves from a live or historical stream into application state and presentation. Its primary source is the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository at version `0.0.1124`.

The module has two related layers:

- **Chat stream contracts** describe assistant identity, approval and escalation state, chunk buffering, and stream lifecycle.
- **Binary and remote-session processing contracts** are the local frontend implementations grouped under the same processing area. They support MeshCentral file transfers, remote-session recordings, binary framing, WebSocket delivery, and native file handoff.

The chat contracts are library-owned. The MeshCentral and native-session implementations are application-owned and run in `apps/web`.

## Architecture Overview

```mermaid
flowchart LR
    ChatTypes["Chat Processing Types"] --> ChatStream["Chat Stream Consumers"]
    ChatStream --> ChunkInput["Chunk Data"]
    ChunkInput --> Buffer["Buffer Manager"]
    Buffer --> Processor["Stream Processor"]
    Processor --> Messages["Processed Messages"]
    Processor --> ApprovalState["Approval and Escalation State"]

    RemoteInput["MeshCentral WebSocket"] --> Control["Control Client"]
    Control --> Tunnel["Remote File Tunnel"]
    Tunnel --> Binary["Binary Protocol"]
    Binary --> Transfer["Upload and Download State"]
    Transfer --> FileUI["File Manager UI"]

    RecordingInput["Mcrec Segments"] --> Stitch["Segment Stitching"]
    Stitch --> Player["Recording Player"]
    Player --> Renderer["Desktop or Terminal Renderer"]
```

The library types establish boundaries rather than implementing the stream algorithm. A consuming chat engine, reducer, or transport owns the concrete buffering and transformation behavior. In the local remote-session path, the classes shown in this module tree provide the concrete state machines and protocol handlers.

## Chat Stream Contracts

### Message Processing Options

`MessageProcessingOptions` configures the interpretation of chat messages:

- `assistantName` supplies the display name and defaults to `Fae`.
- `assistantType` selects assistant-specific styling and defaults to `fae`.
- `assistantAvatar` supplies an optional avatar URL.
- `chatTypeFilter` limits processing to a chat type such as `CLIENT_CHAT`.
- `approvalStatuses` overlays approval state already observed by the client, keyed by approval ID. This takes precedence over incomplete fetched pages.
- `escalationOfferStates` overlays terminal escalation-offer state keyed by offer ID. The offer row and its resolution can be persisted separately, so the resolution may be live even when the original row is absent from fetched history.

These options are intentionally presentation- and consistency-oriented. They allow a processor to combine paginated history with live updates without assuming that every related row appears in one response.

### Stream Processor Lifecycle

`StreamProcessor` exposes a small imperative lifecycle:

- `start()` begins processing.
- `stop()` ends processing.
- `pause()` temporarily suspends processing.
- `resume()` continues a paused processor.
- `reset()` clears processor-specific progress.
- `getState()` returns a `StreamState` snapshot.

`StreamState` records `isActive`, `isPaused`, `messagesProcessed`, `chunksBuffered`, an optional `lastProcessedAt` timestamp, and timestamped error strings. The state is suitable for connection indicators, diagnostics, and recovery UI, but it does not prescribe how a consumer stores messages.

### Buffer Manager

`BufferManager` is the chunk-level abstraction used by a stream processor. It accepts `ChunkData` values and provides:

- `add(chunk)` to append a chunk,
- `flush()` to return and remove buffered chunks,
- `clear()` to discard buffered chunks,
- `size()` and `isEmpty()` for inspection,
- `isFull()` for capacity checks.

`BufferOptions` makes capacity and scheduling policy configurable:

- `maxSize` limits the number of buffered chunks.
- `flushInterval` allows time-based flushing.
- `onFlush` receives the chunks emitted by a flush.
- `onOverflow` receives chunks dropped because the buffer exceeded capacity.

The overflow callback is important for observability: a consumer can distinguish an intentional flush from data loss caused by back-pressure or an undersized buffer.

## Chat Processing Data Flow

```mermaid
sequenceDiagram
    participant Transport as "Chat Transport"
    participant Buffer as "Buffer Manager"
    participant Processor as "Stream Processor"
    participant State as "Chat State"
    participant View as "Chat View"

    Transport->>Buffer: Receive ChunkData
    Buffer->>Buffer: Accumulate until full or interval expires
    Buffer->>Processor: Flush chunks
    Processor->>Processor: Apply chat filter and message options
    Processor->>State: Update messages and live status
    Processor->>State: Overlay approval and escalation states
    State->>View: Render processed conversation
```

A useful implementation invariant is that chunk accumulation and message semantics remain separate. The buffer decides *when* chunks are delivered; the processor decides *what* those chunks mean. This separation permits transport-specific buffering without duplicating assistant, approval, or escalation rules.

## Local Remote-Session Processing

The module tree also groups application code for MeshCentral remote sessions. This is not part of the library's `processing.types.ts` file, but it follows the same processing pattern: raw transport data is accumulated, framed, validated, transformed into task state, and delivered to a UI consumer.

### MeshCentral Control and WebSocket Transport

`WebSocketManager` owns the generic WebSocket lifecycle. It supports connecting, reconnecting with jittered backoff, optional message queuing, heartbeat messages, visibility and online/offline reactions, token refresh before reconnect, and explicit disposal. Its state is one of `disconnected`, `connecting`, `connected`, `reconnecting`, or `failed`.

`MeshControlClient` builds on that manager for MeshCentral control messages. It:

1. Opens the control socket.
2. Requests authentication cookies.
3. Tracks active relay tunnels.
4. Announces file tunnels with protocol `5`.
5. Re-announces tunnels after the control socket reconnects.
6. Correlates power and clipboard requests with response IDs.

`MeshCentralFileManager` then creates the remote file tunnel, negotiates end-to-end connectivity, sends relay options, and routes text and binary payloads to the relevant operation handler.

```mermaid
stateDiagram-v2
    [*] --> disconnected
    disconnected --> connecting: connect
    connecting --> connected_to_server: relay connected
    connected_to_server --> connected_end_to_end: agent paired
    connected_end_to_end --> disconnected: tunnel stopped
    connected_end_to_end --> connecting: reconnect
    connecting --> failed: reconnect timeout
    failed --> connecting: retry
```

The manager exposes `FileConnectionState` values that distinguish a server-side relay connection from an end-to-end agent connection. File operations should only be sent in `connected_end_to_end`; `sendData` rejects earlier tunnel states.

### Binary Framing

`FileBinaryProtocol` accumulates arbitrary `ArrayBuffer` fragments and extracts complete frames. Each frame begins with a four-byte little-endian header:

- bit `0` is the final-frame flag,
- bits `1` through `31` encode the payload length.

The handler keeps incomplete headers and payloads in its internal buffer, invokes the callback once a complete payload is available, and supports `reset()` when a tunnel is discarded. Its `isBinaryData` helper also recognizes cross-realm `ArrayBuffer` values by constructor name, which matters for workers and embedded frames.

`MeshCentralFileManager` first attempts to interpret inbound bytes as JSON. If that fails, active download state receives the bytes as a binary chunk. This allows control messages and file data to share the tunnel without treating every binary-looking string as a file payload.

### File Operations and Path Safety

`FileOperations` creates protocol requests for listing, creating, renaming, deleting, copying, moving, searching, reading, and writing files. It also provides path helpers for both slash-separated and Windows drive paths.

Important safeguards include:

- `sanitizeName` removes Windows-invalid characters and control characters.
- `validatePath` rejects `.` and `..` path segments.
- `normalizeRequestedPath` converts common drive-path forms into the form expected by the agent.
- Delete requests are followed by a fresh directory listing because the agent may not return a reliable delete error. `describeDeleteFailure` reports surviving entries as a `FileDeleteError`.
- Timed-out operations use `FileOperationTimeoutError`; a directory timeout triggers a tunnel rebuild before retrying.

### Upload Processing

`FileUploader` permits only one active upload because the MeshCentral agent keeps one open file per tunnel and data chunks do not carry an upload ID. An `UploadTask` moves through `pending`, `hashing`, `uploading`, `completed`, `failed`, or `cancelled`.

The normal flow is:

1. Reject a second upload while another task is hashing or sending.
2. For files up to 100 MB, calculate SHA-384 and send an `uploadhash` request.
3. If the remote hash matches, mark the task complete without sending bytes.
4. Otherwise begin or resume an upload at the returned offset.
5. Read 64 KiB chunks and send each chunk after `uploadstart`.
6. Wait for `uploadack` before sending the next chunk.
7. Send `uploaddone` after the final acknowledged offset.

The uploader reports `preparing` while hashing and `done` only when the device owns the whole file. A progress value of 100% alone does not imply that the remote completion event has arrived. Failed active uploads are explicitly marked when a tunnel closes so a stale task cannot corrupt a later transfer.

### Download Processing

`FileDownloader` tracks a single active binary download. A `DownloadTask` records the path, name, chunks, expected size, received bytes, status, and an optional error.

The control flow is:

1. Send `download/start` and enter negotiation.
2. On the server's `start`, update the name and size, then send `startack`.
3. Accept binary frames, parse the frame's big-endian final flag, and append payload bytes.
4. Acknowledge non-final chunks.
5. Emit `FileTransferProgress` after each chunk.
6. On the final chunk, build a `Blob`, emit 100% progress, and trigger a browser download.

Server cancellation and local cancellation are distinct. Server cancellation invokes `onServerCancel`; local cancellation sends a cancel request and removes the task. A stuck active download is marked failed by `resetActiveDownload()`.

## Recording Processing

The recording types and helpers process MeshCentral `.mcrec` sessions for desktop/KVM and terminal playback.

`ParsedRecording` separates all parsed records from `agentRecords`, which are the only records replayed by a renderer. Each `McrecRecord` contains a type, flags, absolute millisecond timestamp, and a view into the original payload buffer. `RecordingRenderer` abstracts reset, feed, idle waiting, optional fast paint, and disposal.

`loadSessionSegments` parses files oldest-first and calls a `SegmentSink` after each successful file. `stitchRecordings` joins playable segments, trims long reconnect gaps to 3 seconds by default, and records restart indices and time spans. A later segment is a fresh renderer restart point because a dropped tunnel may leave a partial frame.

`McrecPlayer` owns the virtual timeline and playback state:

- `ready`, `playing`, `paused`, `seeking`, `waiting`, and `ended` describe playback.
- A timer advances virtual time even in hidden tabs where `requestAnimationFrame` may stop.
- Seeking uses a generation counter so a newer seek cancels stale replay work.
- Desktop recordings can use `seekFrame` to reconstruct a visible tile frame without replaying every JPEG.
- Terminal recordings fall back to replay from the nearest restart point.
- Incomplete progressive sessions wait at the loaded boundary instead of falsely ending.

`DesktopRecordingRenderer` uses the same `MeshDesktop` decoder as live viewing, while `TerminalRecordingRenderer` writes raw terminal bytes to an xterm instance. The desktop renderer resets to a fresh decoder for every seek, preventing jumbo-frame accumulators and tile queues from leaking across playback positions.

## Additional Processing Utilities

The module tree includes several supporting processors and state contracts:

- `TileDrawQueue` coalesces decoded desktop tiles and drains them on an animation frame or a timer fallback for hidden pages. It releases `ImageBitmap` instances and object URLs whether a tile is drawn, dropped, or fails.
- `FileBinaryProtocol` and the recording indexer both preserve partial frames between inputs rather than assuming WebSocket message boundaries equal protocol-frame boundaries.
- `NativePickedFile`, `UploadSource`, and the native file helpers bridge browser `File` objects and mobile-shell file paths. Browser uploads use `fetch`; native-picked files stream through the shell plugin to avoid WebView CORS limitations.
- `MissingRecordError` and `isMissingRecord` normalize GraphQL not-found and scope-hidden responses so consumers can treat an absent record consistently without exposing authorization details.
- `ComboKeyEvent` and MeshCentral key encoders transform browser keyboard events into the remote KVM wire format, including a dedicated secure-attention command decision for Ctrl+Alt+Delete.

## Error and Back-Pressure Model

Processing code in this module consistently treats transport completion, protocol completion, and UI completion as separate events:

- A buffer can overflow before a message is processed.
- An upload can reach 100% acknowledged bytes before the agent confirms completion.
- A download can receive a binary frame that is not the final frame.
- A recording can reach the end of loaded data while more segments are still being fetched.
- A WebSocket can appear open while an operation has timed out.

Consumers should therefore use explicit callbacks and state values rather than infer completion from a single counter. In particular, `onOverflow`, `onTransferError`, `onServerCancelDownload`, `FileOperationTimeoutError`, and the recording player's `waiting` state carry semantic information that would be lost if callers only inspected raw byte totals.

## Integration Notes

- The chat type definitions originate from the OpenFrame OSS Library source file [`processing.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/processing.types.ts).
- The frontend consumes `@flamingo-stack/openframe-frontend-core` from the pinned package URL recorded in the repository ecosystem metadata.
- MeshCentral processing is application-local under `apps/web/src/lib/meshcentral`; it is not supplied by the chat library artifact.
- The published Rust application artifact is `openframe_console` version `0.1.0`; this module itself does not define a separate frontend package.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between buffering, protocol framing, semantic processing, and rendering.
2. Add or update an explicit state value when a caller needs to distinguish a new terminal or waiting condition.
3. Keep binary parsers tolerant of fragmented transport messages.
4. Do not infer remote completion from local progress alone.
5. Reset accumulators, pending requests, and renderer state when a tunnel or recording generation is replaced.
6. Keep library-owned chat contracts documented separately from application-owned MeshCentral protocol behavior, even when both appear in the generated processing tree.

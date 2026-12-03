# File Transfers

The File Transfers module implements browser-side upload and download orchestration for MeshCentral remote file management. It translates high-level file operations into MeshCentral control messages and binary frames, tracks transfer state, reports progress, and hands completed downloads to the browser for saving.

The module contains two independent coordinators:

- `FileUploader` reads a browser `File`, optionally performs SHA-384 hash negotiation, sends the file in 64 KiB binary chunks, and advances only after acknowledgements.
- `FileDownloader` requests one remote file at a time, receives protocol-framed binary chunks, acknowledges intermediate chunks, and creates a browser download when the final chunk arrives.

The implementation is transport-agnostic. A caller supplies a `sendMessage` function that accepts either a serialized control message or an `ArrayBuffer`; the surrounding MeshCentral connection is responsible for delivering that payload and routing incoming messages back to the appropriate handlers.

## Module Location and Boundaries

The File Transfers module is a child of the MeshCentral file-management area. It depends directly on the shared transfer contracts in `file-manager-types.ts`, particularly `DownloadRequest`, `UploadRequest`, and `FileTransferProgress`. Directory listing and higher-level file operations are outside this module’s responsibility.

The module does not open a socket, authenticate a session, discover remote paths, or render progress UI. Those responsibilities belong to the caller and the surrounding MeshCentral integration. The module only owns transfer state and the protocol steps needed after a transport has been provided.

## Architecture Overview

```mermaid
flowchart LR
    Caller["File-management caller"] -->|"configure callbacks"| Upload["FileUploader"]
    Caller -->|"configure callbacks"| Download["FileDownloader"]
    Upload -->|"JSON control messages and binary chunks"| Transport["MeshCentral transport"]
    Transport -->|"upload start, ack, hash, and done events"| Upload
    Transport -->|"download control messages and binary frames"| Download
    Download -->|"JSON start, acknowledgement, and cancel messages"| Transport
    Upload -->|"FileTransferProgress"| Progress["Progress consumer"]
    Download -->|"FileTransferProgress"| Progress
    Download -->|"Blob and browser save"| Browser["Browser download APIs"]
```

### Responsibilities by Component

| Component | Responsibility | Persistent State |
| --- | --- | --- |
| `FileUploader` | Hashes, starts, chunks, acknowledges, resumes, completes, and cancels local-to-remote transfers | A map of `UploadTask` values keyed by generated upload ID |
| `FileDownloader` | Starts, receives, acknowledges, completes, cancels, and saves remote-to-local transfers | A map of `DownloadTask` values keyed by generated download ID and one active download ID |
| `DownloadControlMessage` | Describes the optional fields in MeshCentral download control envelopes | None; it is a TypeScript interface |
| `DownloadTask` | Describes download metadata, buffered chunks, byte counts, status, and failure information | One value per tracked download |
| `UploadTask` | Describes the source `File`, destination, offsets, hash, status, and failure information | One value per tracked upload |

## Shared Transport Contract

Both coordinators accept a callback with the following effective contract:

```typescript
(data: string | ArrayBuffer) => boolean
```

A string is a JSON control message. An `ArrayBuffer` is a binary payload. A return value of `true` indicates that the caller accepted the payload. The uploader treats `false` as socket back-pressure and retries the same chunk after a short delay. The downloader does not retry control messages when the callback reports failure.

Progress is emitted through a callback shaped by the shared `FileTransferProgress` type. Each progress event identifies the file, transfer direction, transferred bytes, total bytes, and an integer percentage.

## Upload Processing

### Upload Lifecycle

An upload is identified with a value shaped like `upload-<timestamp>-<counter>`. The task begins in `pending` state and follows one of two negotiation paths:

1. For files no larger than 100 MiB, hash checking is enabled by default. The uploader computes a SHA-384 digest, sends an `uploadhash` request, and waits for the server’s hash response.
2. For larger files, or when hash checking is disabled, the uploader starts the upload immediately with an `upload` request.

If the server already has the matching file, the uploader marks the task complete without sending file data. If the server reports a resumable offset, the uploader starts with `append: true` and continues from that offset.

```mermaid
flowchart TD
    Start["uploadFile called"] --> Create["Create pending UploadTask"]
    Create --> Decision{{"Hash enabled and file at most 100 MiB?"}}
    Decision -->|"Yes"| Hash["Compute SHA-384 hash"]
    Decision -->|"No"| Begin["Send upload request"]
    Hash --> HashRequest["Send uploadhash request"]
    HashRequest --> HashResponse["Handle hash response"]
    HashResponse --> Exists{{"Remote file exists?"}}
    Exists -->|"Yes"| Complete["Mark completed and report 100 percent"]
    Exists -->|"No, optional offset"| Begin
    Begin --> StartEvent["Handle upload start"]
    StartEvent --> Chunk["Read next 64 KiB slice"]
    Chunk --> Send{{"Transport accepts chunk?"}}
    Send -->|"No"| Retry["Wait 25 ms and retry same chunk"]
    Retry --> Send
    Send -->|"Yes"| Ack["Wait for upload acknowledgement"]
    Ack --> More{{"All bytes acknowledged?"}}
    More -->|"No"| Chunk
    More -->|"Yes"| Done["Send uploaddone request"]
    Done --> Complete
```

### Upload Control Messages

The uploader emits these control envelopes:

| Message | Important fields | Purpose |
| --- | --- | --- |
| `uploadhash` | `reqid`, `path`, `name`, and a `tag` containing hash, size, and `skip` | Ask the server whether an identical file already exists or can be resumed |
| `upload` | `reqid`, `path`, `name`, `size`, and `append` | Start a new upload or resume at a server-provided offset |
| `uploaddone` | `reqid` | Tell the server that all chunks have been sent |

Incoming events are supplied by the caller rather than parsed by `FileUploader`. The caller must invoke `handleUploadStart`, `handleUploadAck`, `handleHashResponse`, `handleUploadDone`, or `handleUploadError` with the corresponding request ID.

### Chunking and Framing

The default chunk size is 64 KiB. `sendNextChunk` calculates the current slice from `nextOffset`, converts it to a `Uint8Array`, and sends its underlying buffer. The task records the chunk as `pendingBytes` and does not advance acknowledged progress until `handleUploadAck` runs.

`prepareChunkPayload` adds a leading zero byte when the first byte of the raw chunk is `0x00` or `{` (`0x7b`). This protects binary payloads from being interpreted as control data by the MeshCentral channel. The prefix is part of the wire payload and is not reflected in the task’s byte counters.

A rejected send does not advance `nextOffset` or `pendingBytes`. Instead, the uploader waits 25 milliseconds and retries the same chunk. There is no retry limit or cancellation check inside this retry loop, so callers should ensure that the transport eventually accepts the message or that the task is cleared through lifecycle management.

### Upload State Model

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> hashing: hash negotiation selected
    pending --> uploading: direct upload selected
    hashing --> uploading: file absent or resumable
    hashing --> completed: matching file exists
    uploading --> uploading: acknowledgement with more bytes
    uploading --> completed: upload done or all bytes sent
    pending --> failed: setup failure
    hashing --> failed: hashing or send failure
    uploading --> failed: server error
    pending --> cancelled: caller cancellation
    hashing --> cancelled: caller cancellation
    uploading --> cancelled: caller cancellation
```

`handleUploadDone` marks the task complete and reports progress, but it does not remove the task from the map. Use `clearCompleted` to release completed and cancelled task records. `clearAll` removes every upload record.

## Download Processing

### Download Lifecycle

A download is identified with a value shaped like `download-<timestamp>-<counter>`. The downloader permits only one active receiving download. Starting another requested, negotiating, or downloading task first marks the previous active task as failed with a timeout-or-stuck error and replaces it as the active task.

The initial request is a JSON `download` envelope with `sub: start`. The server responds with a start envelope containing the negotiated file name and size. The downloader acknowledges that response with `sub: startack`, then accepts binary frames until the frame header marks the final chunk.

```mermaid
sequenceDiagram
    participant Caller
    participant Downloader as FileDownloader
    participant Transport as MeshCentral transport
    participant Browser
    Caller->>Downloader: downloadFile(remote path, optional name and size)
    Downloader->>Transport: download start request
    Transport-->>Downloader: start envelope with id, name, and size
    Downloader->>Transport: download startack
    loop Each binary frame
        Transport-->>Downloader: four-byte flags header plus data
        Downloader->>Caller: progress event
        alt Not final frame
            Downloader->>Transport: download ack
        else Final frame
            Downloader->>Browser: create Blob and save file
        end
    end
```

### Binary Download Framing

Each binary frame must contain at least four bytes. The first four bytes are interpreted as a big-endian unsigned integer. Bit zero is the final-chunk flag; the remaining bytes are file data. The header is removed before the data is copied into the task’s chunk list.

The downloader copies each payload before storing it. This prevents later mutation of a caller-owned or transport-owned buffer from corrupting the accumulated file. It increments `receivedSize`, emits progress, and sends an `ack` for every non-final frame.

The `_isFinal` argument accepted by `handleBinaryChunk` is intentionally not used. The implementation treats the frame header as the authoritative source of the final flag, avoiding two competing sources of truth.

### Download Control Messages

The downloader consumes control envelopes with optional fields because MeshCentral uses one envelope shape for several `sub` values:

| `sub` value | Required practical information | Behavior |
| --- | --- | --- |
| `start` | `id`, optionally `size` and `name` | Mark the task as downloading, update metadata, and send `startack` |
| `cancel` | `id`, optionally `reason` | Mark the task cancelled, notify `onServerCancel`, clear active state, and remove the task |
| `error` | `id`, optionally `error` | Mark the task failed and store an `Error` |

The downloader emits `ack` for intermediate binary frames and `cancel` when `cancelDownload` is called. It does not emit a separate completion control message; receipt of a final frame completes the transfer locally.

### Download State Model

```mermaid
stateDiagram-v2
    [*] --> requested
    requested --> negotiating: start request accepted
    negotiating --> downloading: server start received
    downloading --> downloading: non-final binary frame
    downloading --> completed: final binary frame
    requested --> failed: no transport or replacement transfer
    negotiating --> failed: timeout or server error
    downloading --> failed: timeout or server error
    requested --> cancelled: caller cancellation
    negotiating --> cancelled: caller cancellation
    downloading --> cancelled: caller or server cancellation
    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

## Browser File Handling

On completion, `FileDownloader` builds a `Blob` from the buffered chunks. `saveFile` creates an object URL, creates a temporary hidden anchor, triggers a click using the negotiated file name, removes the anchor, and revokes the object URL after a short delay.

`getFileBlob` only returns a value while the task is still present and marked `completed`. Because `completeDownload` calls `saveFile` and then immediately deletes the task, the normal automatic-save path removes the task before a later caller can retrieve it through `getFileBlob`. Consumers that need to retain the Blob should adapt the completion flow or capture it before task cleanup.

An empty completed download has no Blob because `getFileBlob` returns `null` when the chunk list is empty. The method also performs a small `FileReader` read of the first ten bytes as a basic browser-readability check; the resulting reader is not otherwise consumed.

## Public API Summary

### `FileUploader`

| Method | Description |
| --- | --- |
| `setSendMessage` | Replace the transport callback |
| `setOnProgress` | Replace the upload progress callback |
| `calculateFileHash` | Compute a SHA-384 hex digest for a browser `File` |
| `uploadFile` | Create an upload task and begin hash negotiation or direct upload |
| `handleUploadStart` | Begin chunk transmission at a supplied offset |
| `handleUploadAck` | Commit the pending chunk or a confirmed server offset and continue |
| `handleHashResponse` | Complete an existing-file upload or begin a new or resumed upload |
| `handleUploadDone` | Mark the task completed after the server confirms completion |
| `handleUploadError` | Mark a task failed with a server-provided message |
| `hasActiveUpload` | Report whether any task is hashing or uploading |
| `getActiveUploadId` | Return the first hashing or uploading task ID |
| `getUpload` | Retrieve one upload task without removing it |
| `getAllUploads` | Return all tracked upload tasks |
| `cancelUpload` | Mark a task cancelled and remove it locally |
| `clearCompleted` | Remove completed and cancelled tasks |
| `clearAll` | Remove every upload task |

### `FileDownloader`

| Method | Description |
| --- | --- |
| `setSendMessage` | Replace the transport callback |
| `setOnProgress` | Replace the download progress callback |
| `setOnServerCancel` | Register a callback for server-initiated cancellation |
| `hasActiveDownload` | Report whether a download is currently receiving data |
| `getActiveDownloadId` | Return the active download ID, if any |
| `downloadFile` | Create a task and send a download start request |
| `resetActiveDownload` | Mark an in-flight active task failed and clear active state |
| `handleControlMessage` | Dispatch a server control envelope to the relevant handler |
| `handleBinaryChunk` | Parse a binary frame, buffer data, acknowledge, and complete when final |
| `getFileBlob` | Build a Blob for a completed task still retained in the map |
| `saveFile` | Trigger a browser download for a completed task |
| `cancelDownload` | Send a cancellation request and remove the task |
| `handleDownloadError` | Mark a task failed with an error message |
| `clearAll` | Remove all download tasks and clear active state |

## Progress and Error Semantics

Progress is advisory and callback-driven. Upload progress is reported after an acknowledgement, not merely after a successful socket write. Download progress is reported after each frame is buffered, followed by an explicit 100 percent event during completion.

The main failure paths are:

- An upload hash or chunk operation throws: the upload becomes `failed`, stores an `Error`, and `uploadFile` rethrows the error for the caller.
- An upload control send is absent: hash requests and start requests use optional chaining, so the task can remain waiting if no transport is configured. A caller should configure transport before starting an upload.
- A download starts without a transport: the task becomes `failed`, active state is cleared, and `downloadFile` throws.
- A download receives a frame shorter than four bytes: the frame is ignored, with no progress or acknowledgement.
- A server sends an unknown download `sub`: the message is ignored.
- A server reports an upload or download error: the corresponding task is marked `failed`; no automatic retry is performed.
- A caller cancels an upload: the task is removed locally, but no cancellation control message is sent by `FileUploader`.

## Integration Guidance

The surrounding MeshCentral connection should route messages by request ID and direction:

1. Construct each coordinator with the connection’s send callback and a progress handler.
2. Route upload protocol events to the matching `FileUploader` handler.
3. Route download JSON control envelopes to `FileDownloader.handleControlMessage`.
4. Route download binary frames to `FileDownloader.handleBinaryChunk`.
5. Surface progress and failures in the file-management UI.
6. Call cleanup methods when a session, device context, or page is disposed.

Because the downloader is single-active-transfer by design, callers should serialize download actions or explicitly handle the previous task being failed when a new transfer begins. Uploads are stored in a map and can coexist, but `getActiveUploadId` returns only the first task currently hashing or uploading.

## Operational Considerations

- Download data is accumulated entirely in memory as `Uint8Array` chunks before the browser save is triggered. Large downloads therefore increase browser memory pressure.
- Upload hashing reads the complete file into memory for files up to 100 MiB. Larger files skip hashing by default.
- Upload chunking limits each binary payload to 64 KiB before any protocol prefix is added.
- IDs use the current timestamp plus an instance-local counter. They are intended for correlating messages within the active client session, not as durable identifiers.
- `clearAll` is local cleanup only. It does not notify MeshCentral that an in-flight upload or download should stop.
- The caller owns transport lifecycle, authentication, message parsing, and any retry or timeout policy beyond the uploader’s short back-pressure retry.

## Testing Focus

Tests for this module should validate protocol behavior rather than only state assignments. Important cases include:

- Hash negotiation for files below, at, and above the 100 MiB threshold.
- Existing-file and resumable-upload responses.
- Acknowledgement-driven offsets and progress values.
- Back-pressure retry preserving the same chunk and offset.
- Prefixing chunks that begin with zero or an opening brace.
- Download big-endian header parsing and final-bit handling.
- Ignoring undersized binary frames and unknown control messages.
- Single-active-download replacement and reset behavior.
- Server-initiated cancellation callbacks.
- Automatic Blob saving, object URL cleanup, and task-map cleanup.
- Cleanup behavior for completed, cancelled, failed, and active tasks.

# Meshcentral File Management

The Meshcentral File Management module provides the browser-side file-management runtime for remote MeshCentral devices. It establishes an authenticated relay tunnel, exchanges MeshCentral file-protocol messages, maintains directory state, and coordinates directory operations, searches, uploads, and downloads.

The module is implemented under [`apps/web/src/lib/meshcentral`](https://github.com/flamingo-stack/openframe-oss-frontend/tree/main/apps/web/src/lib/meshcentral). Its public entry point is `MeshCentralFileManager`, while protocol types and lower-level transfer helpers are also exported from `file-manager.ts`.

## Purpose and Scope

The module is responsible for:

- Opening a remote file session through `MeshControlClient` and `MeshTunnel`.
- Pairing the file tunnel with a MeshCentral node using protocol `5`.
- Sending and receiving JSON control messages and binary transfer frames.
- Listing directories and navigating Unix-like and Windows-style paths.
- Creating folders, renaming, deleting, copying, and moving files.
- Searching for files with debounce and cancellation of stale searches.
- Uploading files in acknowledged 64 KiB chunks, with optional SHA-384 deduplication and resume support.
- Downloading one active file at a time, acknowledging chunks, and saving the result as a browser download.
- Translating protocol errors into typed, user-facing error categories.
- Reporting connection state, directory changes, transfer progress, search events, cancellation, and errors through callbacks.

Detailed component references are available in [Protocol and Types](protocol-and-types.md), [File Transfers](file-transfers.md), and [Manager and Operations](manager-and-operations.md).

The module does not implement server-side authorization or the MeshCentral agent. Those responsibilities remain with the control session, relay, MeshCentral server, and remote agent.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["File manager UI"] --> Manager["MeshCentralFileManager"]
    Manager --> Ops["FileOperations"]
    Manager --> Upload["FileUploader"]
    Manager --> Download["FileDownloader"]
    Manager --> Binary["FileBinaryProtocol"]
    Manager --> Errors["FileErrorHandler"]
    Manager --> Control["MeshControlClient"]
    Control --> Tunnel["MeshTunnel"]
    Tunnel --> Relay["MeshCentral relay"]
    Relay --> Agent["MeshCentral agent"]
    Ops --> Tunnel
    Upload --> Tunnel
    Download --> Tunnel
```

`MeshCentralFileManager` owns lifecycle and protocol dispatch. `FileOperations` constructs request payloads and performs path and name validation. `FileUploader` and `FileDownloader` implement transfer state machines. `FileBinaryProtocol` handles framed binary payloads, and `FileErrorHandler` normalizes server errors. The manager uses the control channel to obtain cookies and announce the file relay, then uses the file tunnel for file traffic.

## Component Responsibilities

### MeshCentralFileManager

Source: [`file-manager.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-manager.ts)

`MeshCentralFileManager` is the façade used by callers. It stores the current path and listing, owns pending request promises, routes incoming messages by action, and exposes the public file-management API.

Important responsibilities include:

- `connect()` requires remote access mode and prepares a control session before starting the tunnel.
- `ensureRemoteSession()` obtains the MeshCentral authentication and relay cookies from `MeshControlClient`.
- `startRemoteTunnel()` constructs a protocol-5 `MeshTunnel`, installs data and control callbacks, and pairs the tunnel through the control client.
- `handleTunnelStateChange()` maps tunnel states to `FileConnectionState` values and loads the initial directory after end-to-end pairing.
- `handleJsonMessage()` dispatches directory listings, search results, upload events, download events, errors, and generic operation responses.
- `handleBinaryMessage()` distinguishes JSON-like binary payloads from download data.
- `sendOperation()` correlates request IDs with responses and rejects timed-out requests.
- `loadDirectoryWithReconnect()` rebuilds the tunnel after a directory request times out, because a relay can appear open while no longer making progress.
- `disconnect()` rejects pending work, stops the tunnel, clears transfer state, resets framing, and returns the manager to a clean disconnected state.

A server-only connection is intentionally rejected: the current implementation supports remote file access through the relay tunnel only.

### FileOperations

Source: [`file-operations.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-operations.ts)

`FileOperations` is a request factory and path utility. It generates request IDs such as `req-<timestamp>-<counter>` and creates payloads for `ls`, `mkdir`, `rename`, `rm`, `copy`, `move`, `findfile`, `cancelfindfile`, `get`, and `set`.

It preserves the path separator style of the base path where possible and supports drive-qualified Windows paths. `sanitizeName()` removes path-breaking and control characters from new names. `validatePath()` rejects `.` and `..` path segments to prevent traversal through the client request layer.

Deletion has a protocol-specific verification step. Because the agent may not return a reliable `rm` failure response, the manager requests a fresh listing and `describeDeleteFailure()` checks whether requested names survived. This distinguishes a confirmed deletion from a transport failure and reports partial folder deletion separately.

### FileUploader

Source: [`file-uploader.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-uploader.ts)

`FileUploader` tracks `UploadTask` objects by request ID. Its normal flow is:

1. Create a pending task.
2. For files up to 100 MiB, calculate a SHA-384 digest when hash checking is enabled.
3. Send an `uploadhash` request with the hash, size, and skip-if-present hint.
4. If the server already has the file, complete the task without sending file data.
5. Otherwise send an `upload` request, optionally resuming from the server-provided offset.
6. Read and send 64 KiB chunks.
7. Wait for `uploadack` before sending the next chunk.
8. Send `uploaddone` after all bytes are acknowledged.

The uploader records `pendingBytes` so an acknowledgement without an explicit offset can still advance progress. When the socket refuses a chunk because of back-pressure, it waits briefly and retries the same chunk rather than advancing the offset prematurely.

### FileDownloader

Source: [`file-downloader.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-downloader.ts)

`FileDownloader` maintains download tasks and permits only one active receiving task. `downloadFile()` creates a task and sends a `download/start` request. A server `start` response updates the name and size, then receives a `startack`.

Each binary message contains a four-byte big-endian header whose least significant bit marks the final chunk. The remaining bits describe the frame flags or length according to the MeshCentral transfer framing used by the caller. The downloader copies the file bytes into task-owned `Uint8Array` chunks, reports progress, sends an `ack` for non-final chunks, and completes the task on the final flag.

Completion builds a `Blob`, creates a temporary object URL, and triggers a browser download using the negotiated file name. Local cancellation sends `download/cancel`; server cancellation invokes `onServerCancel` and removes the task. A stuck active transfer can be marked failed by `resetActiveDownload()` during reconnect or disconnect.

### FileBinaryProtocol

Source: [`file-binary-protocol.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-binary-protocol.ts)

`FileBinaryProtocol` is an incremental frame accumulator. `push()` appends incoming bytes to an internal buffer, then repeatedly:

1. Waits until at least four header bytes are available.
2. Reads the little-endian header value.
3. Extracts the final flag from bit zero.
4. Computes the payload length from the remaining bits.
5. Waits for the complete payload if the frame is fragmented.
6. Calls the supplied callback once per complete payload.

`reset()` discards incomplete data. `isBinaryData()` recognizes `ArrayBuffer` and `Uint8Array`, including cross-realm `ArrayBuffer` objects received from workers or iframes.

The current manager primarily routes complete binary tunnel messages to the downloader; the protocol helper remains available for consumers that receive a stream requiring incremental framing.

### File Manager Types

Source: [`file-manager-types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-manager-types.ts)

The shared types describe the wire protocol and callback contract:

- `FileEntry` models names, types, sizes, dates, drive hints, and optional paths.
- `DirectoryListing` represents an `ls` response and its request correlation ID.
- `FileOperationRequest` and `FileOperationResponse` allow action-specific fields while keeping unknown fields typed as `unknown`.
- `UploadRequest` models hash, upload, resume, and append requests.
- `DownloadRequest` models start, acknowledgement, and cancellation messages.
- `FileTransferProgress` standardizes upload and download progress callbacks.
- `FileManagerOptions` configures node identity, cookies, consent, control client, and event callbacks.
- `RelayControlMessage` models keep-alive, close, and relay-console messages.
- `MeshRights.SERVERFILES`, `MeshRights.NOFILES`, and `SiteRights.FILEACCESS` expose the relevant MeshCentral permission bits.

## Connection Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> Connecting: connect
    Connecting --> ConnectedToServer: relay socket open
    ConnectedToServer --> ConnectedEndToEnd: handshake and pairing
    ConnectedEndToEnd --> ConnectedEndToEnd: file requests and responses
    ConnectedEndToEnd --> Connecting: reconnect
    Connecting --> Failed: reconnect timeout
    ConnectedToServer --> Disconnected: tunnel stopped
    ConnectedEndToEnd --> Disconnected: disconnect
    Failed --> Disconnected: cleanup
```

The control and relay channels have distinct roles:

1. `MeshControlClient.openSession()` opens the control WebSocket and obtains authentication cookies.
2. `MeshTunnel` opens `meshrelay.ashx` with the node ID, protocol `5`, and an auth cookie.
3. The manager pairs the relay through `sendFileTunnel()` on the control client.
4. The relay handshake reaches state `connected_end_to_end`.
5. The manager sends relay options, including the configured consent value, and requests the initial directory.
6. File JSON and binary messages flow over the paired tunnel.

The relay control channel uses channel `102938`. Ping messages receive pong responses; close and console messages are logged. `MeshTunnel` also emits periodic RTT messages and can redial with a new relay ID while retaining its stable tunnel key.

## Directory and File Operations

The public manager API includes:

| Method | Behavior |
| --- | --- |
| `loadDirectory(path)` | Validates and lists a path, correlating the response by request ID. |
| `navigateToPath(path)` | Loads a path and retries once through a rebuilt tunnel after a timeout. |
| `navigateUp()` | Computes the platform-aware parent path and loads it. |
| `navigateInto(name)` | Joins a directory name to the current path and loads it. |
| `createFolder(name)` | Sanitizes the name, sends `mkdir`, and refreshes the listing. |
| `rename(oldName, newName)` | Sanitizes the new name, sends `rename`, and refreshes the listing. |
| `deleteItems(items, recursive)` | Sends `rm`, reloads the folder, and verifies survivors. |
| `copyFiles(items, destination)` | Sends `copy` from the current path. |
| `copyFromSource(source, items)` | Sends `copy` into the current path. |
| `moveFiles(items, destination)` | Sends `move` from the current path. |
| `moveFromSource(source, items)` | Sends `move` into the current path. |
| `getFileContent(name)` | Requests base64 content with `get` and decodes it in the browser. |
| `setFileContent(name, content)` | Base64-encodes content and sends it with `set`. |

After mutations, the manager refreshes the current directory so the UI receives an authoritative listing rather than relying only on optimistic state.

## Search Behavior

`searchFiles(filter, debounceDelay)` wraps MeshCentral's `findfile` stream. The filter is converted to a wildcard expression, and calls are debounced by 500 milliseconds by default.

When a new search supersedes an active one, the manager:

- Marks the previous request as cancelled.
- Sends `cancelfindfile`.
- Rejects the previous pending promise.
- Ignores stale streamed results.
- Resolves only when the current request receives its terminal `r: null` message.

`cancelSearch()` cancels either a not-yet-sent debounced search or an active server search. Search callbacks distinguish start, individual result, completion, and cancellation states.

## Binary and JSON Data Flow

```mermaid
sequenceDiagram
    participant UI as File manager UI
    participant M as MeshCentralFileManager
    participant T as MeshTunnel
    participant A as MeshCentral agent
    UI->>M: Request directory or transfer
    M->>T: Send JSON operation
    T->>A: Relay operation
    A-->>T: JSON response or binary frame
    T-->>M: Route text or bytes
    M->>M: Correlate request or decode transfer
    M-->>UI: Listing, progress, result, or error
```

Text messages are parsed as JSON and dispatched by `action`. Binary messages are first checked for JSON-like content because some relay paths can deliver encoded protocol responses as bytes. If the payload is not JSON and a download is active, it is passed to `FileDownloader.handleBinaryChunk()`.

## Error and Timeout Handling

Source: [`file-error-handler.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-error-handler.ts)

`FileErrorHandler` maps server text to categories including authentication, session, connection, permission, missing-file, disk-full, quota, upload, download, invalid-path, invalid-name, and operation errors. Each error receives a normalized message, original details, timestamp, and retryability flag. The handler keeps the latest 100 errors and exposes history, counts, and the last error.

Operation requests default to an eight-second timeout. A timeout rejects the caller and removes the pending request. Directory navigation treats a timeout specially: it stops the existing tunnel, reconnects, waits up to 15 seconds for an end-to-end connection, and retries the requested directory once.

Disconnect is more forceful than timeout. It rejects every pending request with `Disconnected`, clears search state, stops the relay, clears transfers, resets the binary accumulator, and removes the cached path and listing.

## Callback Contract

Consumers can subscribe through `FileManagerOptions`:

- `onStateChange` receives `disconnected`, `connecting`, `connected_to_server`, `connected_end_to_end`, or `failed`.
- `onDirectoryChange` receives the latest `FileEntry[]` listing.
- `onTransferProgress` receives normalized upload or download byte counts and percentage.
- `onServerCancelDownload` reports a server-cancelled download and optional reason.
- `onError` receives normalized errors.
- `onSearchStart`, `onSearchResult`, and `onSearchComplete` expose streamed search lifecycle events.

The manager also exposes read-only accessors for the current path, current files, connection state, operation helper, uploader, downloader, and error handler.

## Security and Validation Considerations

- Remote access requires a `MeshControlClient`, a node ID, and an authenticated session.
- File operations are sent only when the tunnel is in end-to-end state `3`.
- Paths containing `.` or `..` segments are rejected by the client request layer.
- New names are stripped of separators, wildcard characters, control characters, and other invalid filename characters.
- Consent is explicitly sent on the relay control channel and defaults to zero when not configured.
- Authentication cookies are obtained through the control session and refreshed through tunnel pairing callbacks rather than being hard-coded in file-operation code.
- Upload hashes are calculated with the browser Web Crypto API and are limited to files of 100 MiB or less by default to avoid unnecessarily hashing very large files.

These checks improve client behavior but do not replace server-side authorization. MeshCentral permissions and the remote agent remain authoritative.

## Operational Notes

- Only one download is considered active at a time. Starting another download marks a stuck active transfer failed before replacing it.
- Multiple upload tasks can be tracked, although each task advances only after its own acknowledgement.
- `FileOperations.createZipRequest()` and `createUnzipRequest()` construct protocol requests, but the manager does not currently expose wrapper methods for them.
- Directory listings without a request ID are matched to the first pending listing request to accommodate servers that omit correlation IDs.
- A completed download is immediately saved and then removed from the downloader task map; callers should use progress callbacks for completion notification.
- A server-side delete does not provide a sufficiently reliable result, so the post-delete listing is part of the correctness path.

## Source Files

- [`file-manager.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-manager.ts)
- [`file-manager-types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-manager-types.ts)
- [`file-operations.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-operations.ts)
- [`file-uploader.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-uploader.ts)
- [`file-downloader.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-downloader.ts)
- [`file-binary-protocol.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-binary-protocol.ts)
- [`file-error-handler.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-error-handler.ts)

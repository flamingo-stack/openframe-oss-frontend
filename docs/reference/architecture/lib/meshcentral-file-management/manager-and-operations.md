# Manager And Operations

The Manager And Operations module provides the orchestration layer for remote MeshCentral file management. It combines tunnel lifecycle management, request correlation, directory navigation, file search, uploads, downloads, content access, and filesystem mutations behind the `MeshCentralFileManager` API. `FileOperations` supplies protocol request construction and path/name validation.

The module is located under `apps/web/src/lib/meshcentral` and is designed for remote file access through a MeshCentral control session and relay tunnel. Local server file access is intentionally unsupported.

## Purpose And Responsibilities

The module has two complementary responsibilities:

- **Session and operation orchestration:** `MeshCentralFileManager` establishes the authenticated remote session, starts the file tunnel, routes text and binary messages, tracks connection state, and coordinates transfer helpers.
- **Protocol and path utilities:** `FileOperations` generates request identifiers, builds MeshCentral operation payloads, normalizes path relationships, sanitizes names, validates paths, and interprets post-delete listings.

The manager delegates specialized work to imported collaborators rather than implementing every wire-level detail itself:

- `MeshTunnel` handles the relay transport and tunnel state.
- `FileUploader` and `FileDownloader` handle transfer state and progress.
- `FileBinaryProtocol` handles binary protocol state.
- `FileErrorHandler` parses and surfaces protocol errors.
- `MeshControlClient` opens the control session and provides authentication cookies.

## Architecture Overview

```mermaid
flowchart LR
    Client["File Manager Consumer"] --> Manager["MeshCentralFileManager"]
    Manager --> Operations["FileOperations"]
    Manager --> Control["MeshControlClient"]
    Manager --> Tunnel["MeshTunnel"]
    Manager --> Uploader["FileUploader"]
    Manager --> Downloader["FileDownloader"]
    Manager --> Binary["FileBinaryProtocol"]
    Manager --> Errors["FileErrorHandler"]
    Tunnel --> Relay["MeshCentral Relay"]
    Relay --> Agent["Remote MeshCentral Agent"]
    Operations --> Protocol["MeshCentral File Requests"]
```

`MeshCentralFileManager` is the public façade. It owns the current path and listing, connection state, pending request registry, and search lifecycle. `FileOperations` is stateless apart from its request counter and can be exposed through `getFileOps()` when callers need to reuse its path helpers or construct additional supported requests.

## Component Responsibilities

### MeshCentralFileManager

`MeshCentralFileManager` manages the complete remote file session.

- Stores connection state: `disconnected`, `connecting`, `connected_to_server`, `connected_end_to_end`, or `failed`.
- Obtains or refreshes MeshCentral authentication cookies through `MeshControlClient`.
- Creates a `MeshTunnel` with protocol version `5`, node identity, reconnect pairing, relay control, and message callbacks.
- Sends JSON text or binary payloads only when the tunnel is end-to-end connected.
- Correlates request IDs with promises and enforces an eight-second timeout for ordinary request/response operations.
- Maintains the current path and current directory listing.
- Delegates uploads and downloads while forwarding progress and cancellation events through configured callbacks.
- Coordinates debounced, cancellable searches and suppresses stale search results.
- Reconnects once after a directory operation timeout, then retries the requested listing.
- Clears all pending state, transfers, protocol state, and cached listing data on disconnect.

### FileOperations

`FileOperations` creates the request objects consumed by the MeshCentral file protocol.

Supported request builders include:

- `ls` for directory listings.
- `mkdir` for folder creation.
- `rename` for renaming an entry.
- `rm` for deleting one or more entries.
- `copy` and `move` for transfers within or between directories.
- `zip` and `unzip` for archive operations.
- `findfile` and `cancelfindfile` for search and search cancellation.
- `get` and `set` for reading and writing file contents.

It also provides cross-platform path handling for slash-separated and Windows drive paths. `sanitizeName()` removes filesystem-dangerous characters from new names, while `validatePath()` rejects path segments equal to `.` or `..`.

## Connection Lifecycle

The manager only supports remote access. Calling `connect()` performs the following sequence:

1. Open the MeshCentral control session.
2. Retrieve the authentication and relay cookies.
3. Create and start a `MeshTunnel` for the selected node.
4. Move through tunnel states as the transport connects to the server and then to the remote agent.
5. Send relay options after reaching the server.
6. Request the initial directory after end-to-end connectivity is established.

```mermaid
stateDiagram-v2
    [*] --> disconnected
    disconnected --> connecting: start tunnel
    connecting --> connected_to_server: server connection
    connected_to_server --> connected_end_to_end: agent and relay paired
    connected_end_to_end --> disconnected: disconnect
    connected_end_to_end --> connecting: tunnel reconnect
    connecting --> failed: reconnect timeout
    failed --> disconnected: cleanup
```

When the tunnel reports state `connected_end_to_end`, the manager invokes the optional end-to-end callback and loads the current path. A reconnect can also refresh the cached authentication cookie through the control client and pair the relay using the node ID and tunnel key.

## Message Routing

The tunnel delivers either text or binary data. Text is first interpreted as JSON. The manager recognizes protocol actions for listings, searches, transfers, dialogs, errors, and generic operation responses. Binary data is inspected for an encoded JSON listing or response; otherwise, active binary download handling receives the byte chunk.

```mermaid
sequenceDiagram
    participant Consumer as File Manager Consumer
    participant Manager as MeshCentralFileManager
    participant Tunnel as MeshTunnel
    participant Agent as Remote Agent

    Consumer->>Manager: loadDirectory(path)
    Manager->>Operations: createListDirectoryRequest(path)
    Operations-->>Manager: request with reqid
    Manager->>Tunnel: send JSON request
    Tunnel->>Agent: relay request
    Agent-->>Tunnel: directory response
    Tunnel-->>Manager: text or binary message
    Manager->>Manager: parse and correlate reqid
    Manager-->>Consumer: listing promise and callback
```

### Text Message Handling

The JSON router handles these paths:

- `ls`: updates `currentFiles` and `currentPath`, then resolves the pending listing.
- `findfile`: accumulates streamed matches until a terminal `null` result arrives.
- `download`: forwards control messages to `FileDownloader`.
- `uploadstart`, `uploadack`, `uploadhash`, `uploaddone`, and `uploaderror`: forwards upload protocol events to `FileUploader`.
- `dialogmessage`: logs an agent dialog message.
- `error`: parses the error and rejects the matching request when a request ID is present.
- `connected` and `state`: recognizes end-to-end connectivity and requests a listing.
- Other messages: resolve or reject through the generic pending-operation registry.

The manager also recognizes relay control messages on control channel `102938`. It answers `ping` with `pong`, records close notices, and logs relay console messages.

## Directory Navigation And State

The manager maintains a single active directory context:

- `getCurrentPath()` returns `/` when no path is active.
- `getCurrentFiles()` returns the most recent listing.
- `loadDirectory()` normalizes the requested path, validates it, prevents duplicate loads for the same path, and waits for the matching listing.
- `navigateInto()` joins the current path with a directory name.
- `navigateUp()` computes the platform-appropriate parent path.
- `navigateToPath()` loads an explicit path.

Path normalization handles Unix-like representations of Windows drives, such as `/C:/Users` and `C:/Users`, converting them to the drive-oriented form expected by the remote agent. `FileOperations` preserves the separator style of the base path when joining paths and treats drive roots specially.

### Timeout Recovery

A directory request timeout does not necessarily mean that the tunnel has closed. `loadDirectoryWithReconnect()` therefore:

1. Retries normally only for non-timeout errors.
2. Saves the visible path.
3. Disconnects and creates a fresh tunnel.
4. Waits up to 15 seconds for end-to-end connectivity.
5. Requests the original target path again.
6. Marks the manager as `failed` if reconnection cannot complete.

The visible listing is deliberately retained while reconnecting, so relative navigation remains based on the folder the user was viewing.

## File Operations

### Creation And Renaming

`createFolder()` sanitizes the requested folder name, creates a `mkdir` request relative to the current path, and refreshes the listing. `rename()` sanitizes the new name, sends a `rename` request with the existing name, and refreshes the listing.

### Deletion

Deletion uses a two-step outcome check because the remote agent does not reliably provide a useful response for `rm` failures:

1. Send the delete request.
2. Issue a fresh directory listing rather than relying on the cached-load shortcut.
3. Compare requested names with surviving entries.
4. Throw `FileDeleteError` when any requested entry remains.

The resulting message distinguishes a single survivor from partial failure and notes when a surviving folder may have had some contents removed. This separates a known filesystem outcome from a transport failure.

### Copy And Move

The manager supports both directions of copy and move:

- `copyFiles()` and `moveFiles()` operate from the current directory to a destination path.
- `copyFromSource()` and `moveFromSource()` operate from a source path into the current directory.

Destination and source paths are validated before requests are sent. Successful operations refresh the current directory.

### File Content

`getFileContent()` sends a `get` request and Base64-decodes the returned `data` field. `setFileContent()` Base64-encodes the supplied text and sends a `set` request. These methods are intended for text-like content; binary file transfer should use the downloader and uploader APIs.

## Uploads And Downloads

### Upload Flow

`uploadFile()` delegates to `FileUploader`, passing the current path and the caller's hash-check preference. Upload control messages are routed by request ID. The manager forwards transfer progress through `onTransferProgress` and reloads the current directory after `uploaddone`.

### Download Flow

`downloadFile()` joins the current path with the requested file name, obtains the cached entry size when available, and delegates to `FileDownloader`. Binary chunks received while a download is active are passed to the downloader. Server-side cancellation is reported through `onServerCancelDownload`.

The manager exposes the uploader and downloader through getters for integrations that need transfer-level inspection, while keeping tunnel transport and request routing centralized.

## Search Behavior

`searchFiles()` performs a debounced `findfile` request scoped to the current path. Each search has a request ID and a result accumulator. Results are streamed to `onSearchResult`, and completion is reported through `onSearchComplete`.

Starting a newer search cancels the older search in three stages:

1. Reject the pending debounce promise.
2. Send `cancelfindfile` for the active request.
3. Mark the old request as cancelled and ignore late result messages.

A search request uses no ordinary timeout because completion is indicated by the protocol's terminal `r: null` message. `cancelSearch()` handles both a still-debounced search and an active streamed search.

```mermaid
flowchart TD
    Start["Search requested"] --> Debounce["Wait for debounce interval"]
    Debounce --> Existing{{"Existing search?"}}
    Existing -->|"Yes"| Cancel["Send cancellation and reject old request"]
    Existing -->|"No"| Build["Build findfile request"]
    Cancel --> Build
    Build --> Stream["Receive streamed matches"]
    Stream --> Terminal{{"Terminal result received?"}}
    Terminal -->|"No"| Stream
    Terminal -->|"Yes"| Complete["Resolve results and notify consumer"]
```

## Error And Cleanup Semantics

The module distinguishes several failure classes:

- **Validation errors:** invalid paths and empty or sanitized-away names fail before a request is sent.
- **Send errors:** a missing tunnel or non-end-to-end tunnel causes the send operation to fail immediately.
- **Operation timeouts:** pending operations are rejected with `FileOperationTimeoutError`; directory loads may trigger reconnection.
- **Delete outcome errors:** surviving entries after a delete produce `FileDeleteError`.
- **Protocol errors:** `FileErrorHandler` parses remote error payloads, invokes the configured error callback, and rejects the matching request.
- **Disconnect errors:** all pending promises are rejected with a disconnect error and transfer state is cleared.

`disconnect()` cancels search timers, rejects pending requests, stops the tunnel, resets path and listing state, clears upload and download state, and resets the binary protocol. `reconnect()` composes that cleanup with a new `connect()` call.

## Public API Summary

| Area | Methods |
| --- | --- |
| Lifecycle | `connect`, `disconnect`, `reconnect`, `isConnected`, `getState` |
| Navigation | `loadDirectory`, `navigateToPath`, `navigateUp`, `navigateInto`, `getCurrentPath`, `getCurrentFiles` |
| Filesystem changes | `createFolder`, `rename`, `deleteItems`, `copyFiles`, `copyFromSource`, `moveFiles`, `moveFromSource` |
| Content | `getFileContent`, `setFileContent` |
| Transfers | `uploadFile`, `downloadFile`, `getUploader`, `getDownloader` |
| Search | `searchFiles`, `cancelSearch`, `isSearchActive` |
| Integration and diagnostics | `getFileOps`, `getErrorHandler` |

`FileOperations` additionally exposes request builders and path helpers for supported MeshCentral actions. Its request IDs combine the current timestamp with an incrementing counter, allowing the manager to correlate concurrent operations within a session.

## Configuration And Callbacks

`MeshCentralFileManager` accepts `FileManagerOptions`. Remote access normally requires:

- `isRemote` set to true.
- A `nodeId` identifying the target agent.
- A `controlClient` capable of opening a session and returning authentication cookies.

Useful callbacks include:

- `onStateChange` for connection state transitions.
- `onDirectoryChange` for refreshed listings.
- `onError` for parsed protocol errors.
- `onTransferProgress` for upload and download progress.
- `onServerCancelDownload` for server-cancelled downloads.
- `onSearchStart`, `onSearchResult`, and `onSearchComplete` for search UI state.

## Operational Considerations

- Keep all file requests behind an end-to-end-connected tunnel; `sendData()` refuses to write to an intermediate tunnel state.
- Treat directory listings as the authoritative post-operation state, especially after deletion.
- Avoid presenting stale search results: the manager deliberately suppresses results from cancelled or superseded searches.
- Use `setFileContent()` only for content that can safely be represented as a JavaScript string and Base64 payload.
- Preserve the manager's cleanup behavior when a view unmounts or a node changes, because pending requests and transfer handlers otherwise retain session state.

## Source References

- [`MeshCentralFileManager`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-manager.ts)
- [`FileOperations`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-operations.ts)

# Protocol And Types

The Protocol And Types module defines the contracts used by the MeshCentral file manager in the web application. It has two responsibilities:

1. **Binary framing** — buffering arbitrary `ArrayBuffer` chunks and emitting complete file-transfer payloads.
2. **Typed control and operation data** — describing directory listings, file requests and responses, transfer progress, connection configuration, permissions, and relay messages.

The module is a boundary between transport code and higher-level file-management operations. It does not open connections, perform file operations, or render a user interface. Instead, it makes transport data incrementally parseable and gives the surrounding file-manager modules stable TypeScript contracts.

## Location And Scope

The implementation is split across two files:

- [`file-binary-protocol.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-binary-protocol.ts) contains `FileBinaryProtocol`.
- [`file-manager-types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/file-manager-types.ts) contains the file-manager interfaces, the connection-state union, and permission constants.

The module sits below the file-transfer and file-operation layers. Those layers can use the contracts here without needing to know how binary frames are split across WebSocket or relay events.

## Architectural Role

```mermaid
flowchart LR
    Transport["Binary transport events"] --> Protocol["FileBinaryProtocol"]
    Protocol --> Payloads["Complete binary payloads"]
    Control["MeshCentral control messages"] --> Types["Protocol And Types"]
    Types --> Operations["File operations and transfer managers"]
    Payloads --> Operations
    Options["FileManagerOptions callbacks"] --> Operations
```

`FileBinaryProtocol` handles byte-oriented framing. The interfaces in `file-manager-types.ts` handle message-oriented data and configuration. Together they provide the data boundary consumed by the broader MeshCentral file-management feature.

## Components At A Glance

| Component | Kind | Responsibility |
| --- | --- | --- |
| `FileBinaryProtocol` | Class | Buffers binary input and emits complete payload chunks. |
| `FileEntry` | Interface | Describes a file, directory, or link returned by MeshCentral. |
| `DirectoryListing` | Interface | Represents an `ls` response and its entries. |
| `FileOperationRequest` | Interface | Base shape for action-specific file requests. |
| `FileOperationResponse` | Interface | Base shape for action-specific responses and errors. |
| `UploadRequest` | Interface | Describes an upload or upload-hash request. |
| `DownloadRequest` | Interface | Describes download lifecycle messages. |
| `FileTransferProgress` | Interface | Reports byte and percentage progress. |
| `BinaryHeader` | Interface | Describes command, size, and header-size metadata. |
| `BinaryAccumulator` | Interface | Describes state for command-specific binary accumulation. |
| `FileManagerOptions` | Interface | Configures a file manager and its lifecycle callbacks. |
| `RelayControlMessage` | Interface | Describes relay-originated control-channel messages. |
| `FileConnectionState` | Union | Enumerates file-connection lifecycle states. |
| `MeshRights` | Constant | Defines server-level file-access permission bits. |
| `SiteRights` | Constant | Defines site-level file-access permission bits. |

## Binary Framing

### Frame Format

`FileBinaryProtocol` reads a four-byte little-endian header. The header is interpreted as an unsigned 32-bit value:

- Bit 0 indicates whether the payload is final.
- Bits 1 through 31 contain the payload length.
- The frame size is therefore `4 + payload length` bytes.

```mermaid
flowchart TD
    Input["Incoming ArrayBuffer"] --> Merge["Append to internal buffer"]
    Merge --> HeaderCheck{"At least four bytes?"}
    HeaderCheck -->|"No"| Wait["Wait for more input"]
    HeaderCheck -->|"Yes"| Decode["Decode little-endian header"]
    Decode --> LengthCheck{"Complete payload available?"}
    LengthCheck -->|"No"| Wait
    LengthCheck -->|"Yes"| Emit["Invoke onChunk(payload, isFinal)"]
    Emit --> Remaining["Remove consumed frame"]
    Remaining --> HeaderCheck
```

The parser is incremental. A caller may provide half of a header, a complete header without its payload, several frames at once, or any combination of those cases. The class preserves incomplete bytes until the next call to `push`.

### `FileBinaryProtocol`

`FileBinaryProtocol` exposes three public operations:

- `push(data, onChunk)` appends non-empty binary data and attempts to consume every complete frame.
- `reset()` discards all buffered bytes.
- `isBinaryData(data)` identifies `ArrayBuffer` and `Uint8Array` values, including cross-realm `ArrayBuffer` objects by checking the constructor name.

For every complete frame, `push` passes a new `Uint8Array` payload and the decoded final flag to the callback. It continues parsing until fewer than four bytes remain or the next frame is incomplete.

```typescript
const protocol = new FileBinaryProtocol()

protocol.push(binaryChunk, (payload, isFinal) => {
  consumeFilePayload(payload)
  if (isFinal) finishTransfer()
})
```

The callback is invoked synchronously during `push`. Consumers should therefore avoid mutating or reusing state in a way that assumes asynchronous delivery.

### Buffering And Memory Behavior

The implementation uses a new `Uint8Array` when it merges incoming bytes and when it removes consumed bytes. This keeps frame boundaries straightforward and prevents a caller's source buffer from becoming the parser's mutable internal buffer. The trade-off is copying proportional to the buffered data, which is appropriate for a small protocol adapter but should be considered for very large transfers.

An empty or missing data value is ignored. A malformed or incomplete header is not emitted as a payload; it remains buffered until enough bytes arrive. `readHeader` itself rejects a header shorter than four bytes, although normal `consume` flow calls it only after checking that four bytes are available.

## File-System Data Contracts

### `FileEntry`

`FileEntry` models an entry returned by MeshCentral:

- `n` is the entry name.
- `t` is the numeric type: `1` for a link, `2` for a directory, and `3` for a file.
- `s` is the optional size in bytes.
- `d` is the optional Unix modification timestamp.
- `nx` is an optional server-supplied normalized key.
- `dt` is an optional drive type such as `FIXED` or `REMOVABLE`.
- `path` is an optional absolute path.
- `icon` is an optional icon hint.

The abbreviated property names reflect the MeshCentral wire representation. Code that presents entries should use the documented meanings rather than infer type from the presence of `s` or `path`.

### `DirectoryListing`

A directory listing is an `ls` message containing:

- `action: 'ls'`
- a request correlation identifier in `reqid`
- the listed directory `path`
- an array of `FileEntry` values in `dir`

The request identifier lets the consumer associate an asynchronous listing with the operation that initiated it.

### Generic Operations

`FileOperationRequest` and `FileOperationResponse` intentionally leave action-specific fields open through an index signature:

- Requests require an `action` and `reqid`, and may include a `path`.
- Responses require an `action` and may include `reqid`, `result`, or `error`.
- Additional fields are `unknown`, not `any`, requiring consumers to validate or narrow their values before use.

This design accommodates MeshCentral actions that are not fully enumerated by the client and avoids claiming a stable schema for server-version-specific fields.

## Upload And Download Contracts

### `UploadRequest`

`UploadRequest` supports `upload` and `uploadhash` actions. It identifies the destination using `reqid`, `path`, and `name`, and can optionally carry:

- `size` for the file size.
- `append` for continuation behavior.
- `tag` metadata containing a hash, size, and `skip` instruction.

The `uploadhash` form allows a client and server to coordinate around an existing or partially transferred file without requiring the complete content to be sent again.

### `DownloadRequest`

`DownloadRequest` describes the download control sequence. The `sub` field is one of:

- `start`
- `startack`
- `ack`
- `cancel`

Each message carries an `id` and source `path`. The identifier is distinct from the request shape used by directory and generic operation messages, reflecting the separate download handshake.

### `FileTransferProgress`

`FileTransferProgress` reports both presentation and accounting values:

- `file` identifies the transfer.
- `progress` is the numeric progress value used by the consumer.
- `bytesTransferred` records completed bytes.
- `totalBytes` records the expected total.
- `type` optionally identifies an `upload` or `download` transfer.

Consumers should prefer the byte fields for precise accounting and use `progress` for display or compatibility with existing progress components.

## Binary Operation State

`BinaryHeader` and `BinaryAccumulator` describe a second, command-oriented view of binary processing:

- `BinaryHeader` contains a numeric `command`, payload `size`, and `headerSize`.
- `BinaryAccumulator` stores the current `buffer`, expected payload size, and command.

These interfaces are data contracts only. The supplied module code does not define the command-header decoder or the consumer that populates these structures. They should not be conflated with `FileBinaryProtocol`'s four-byte length-and-final framing header: the latter is implemented here, while the command-oriented structures support a higher-level or adjacent binary-processing path.

## Connection Configuration And Lifecycle

### `FileConnectionState`

The connection state union contains five states:

```text
disconnected -> connecting -> connected_to_server -> connected_end_to_end
       \              \                         \
        \              -> failed                -> failed
         -> failed
```

- `disconnected` means no active file connection exists.
- `connecting` means connection setup is in progress.
- `connected_to_server` means the client has reached the MeshCentral server.
- `connected_end_to_end` means the relay or agent path is established end to end.
- `failed` means setup or communication failed.

The state model distinguishes server reachability from end-to-end agent reachability, which is important for diagnosing relay and remote-device failures.

### `FileManagerOptions`

`FileManagerOptions` configures the surrounding file manager. Connection-related options include:

- `nodeId` for the target MeshCentral node.
- `isRemote` for remote-device operation.
- `authCookie` and `consent` for authorization and consent context.
- `controlClient` for an injected `MeshControlClient`.
- `domainPrefix` for domain-specific addressing.

The interface also defines optional callbacks for state, directory updates, transfer progress, server-side download cancellation, errors, and search:

- `onStateChange` receives a `FileConnectionState`.
- `onDirectoryChange` receives the current `FileEntry` list.
- `onTransferProgress` receives `FileTransferProgress`.
- `onServerCancelDownload` receives a file name and optional reason.
- `onError` receives an `Error`.
- `onSearchStart`, `onSearchResult`, and `onSearchComplete` expose search lifecycle events. Completion can indicate cancellation.

This callback-oriented contract keeps transport and operation code independent from UI state management.

## Permissions

The module exports two immutable permission maps:

```typescript
const MeshRights = {
  SERVERFILES: 0x00000020,
  NOFILES: 0x00000400,
} as const

const SiteRights = {
  FILEACCESS: 0x00000008,
} as const
```

`MeshRights.SERVERFILES` grants server-file access, while `MeshRights.NOFILES` is a negative restriction that blocks file access. `SiteRights.FILEACCESS` represents site-level file permission. These constants should be used instead of duplicating numeric literals so permission checks remain readable and consistent with the MeshCentral protocol.

Because `NOFILES` is a blocking bit, callers should evaluate both positive and negative rights according to the authorization policy used by the surrounding file manager. Presence of `SERVERFILES` alone does not document how a conflict with `NOFILES` is resolved.

## Relay Control Messages

`RelayControlMessage` represents messages arriving on the MeshCentral relay control channel identified in the source comments as `ctrlChannel 102938`. These messages are relay metadata rather than agent file-protocol operations. Known optional fields are:

- `type` for the relay event type.
- `reason` for a close or status explanation.
- `msg` for relay-provided text.

The open index signature permits additional relay fields while preserving `unknown` typing. Consumers should treat these messages separately from `FileOperationResponse` values; a relay close notice is not a file-operation error response.

## Typical End-To-End Flow

```mermaid
sequenceDiagram
    participant Source as "Binary transport"
    participant Parser as "FileBinaryProtocol"
    participant Manager as "File manager"
    participant Callback as "Consumer callbacks"
    Source->>Parser: Push partial or complete ArrayBuffer
    Parser->>Parser: Buffer and decode four-byte header
    Parser-->>Manager: Complete payload and final flag
    Manager->>Manager: Decode operation or transfer data
    Manager-->>Callback: Directory, progress, state, or error event
    Source-->>Manager: Relay control message
    Manager-->>Callback: Handle relay status separately
```

The important boundary is that `FileBinaryProtocol` emits only complete framed payloads. The file manager then interprets those payloads alongside typed control messages and reports domain events through `FileManagerOptions` callbacks.

## Error Handling And Edge Cases

- Empty binary input is ignored without invoking the callback.
- A partial header or partial payload remains buffered.
- Multiple complete frames in one input are emitted in order.
- `reset()` is needed when a connection is abandoned or its protocol stream is replaced, preventing stale bytes from being interpreted as part of a new session.
- Unknown operation fields and relay fields are typed as `unknown`; consumers should narrow them before reading or serializing them.
- `isBinaryData` accounts for cross-realm `ArrayBuffer` values, which can occur when data originates in an iframe or worker.
- The source does not define a maximum frame length, timeout, checksum, or malformed-frame recovery policy. Those concerns belong to the transport or higher-level transfer manager.

## Extension Guidelines

When extending this module:

1. Preserve the exact four-byte framing interpretation used by `FileBinaryProtocol`.
2. Add a discriminated union when a new message family has a stable action or subtype set; retain `unknown` fields only where the server contract is genuinely open.
3. Keep abbreviated wire fields documented with their protocol meaning.
4. Use the existing callback types for new file-manager events where possible.
5. Do not treat relay control messages as file-operation responses.
6. Add a reset or lifecycle path whenever a new consumer can replace the underlying binary stream.

## Summary

Protocol And Types is the MeshCentral file-manager boundary for binary framing and typed message contracts. `FileBinaryProtocol` turns fragmented transport input into complete payloads, while the accompanying interfaces describe filesystem entries, operation messages, transfers, connection configuration, permissions, and relay status. Its intentionally lightweight design lets file-transfer and manager layers evolve independently from the transport details and UI event handling.

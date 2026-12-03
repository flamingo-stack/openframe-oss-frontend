# Chat Attachment Hooks

## Overview

The Chat Attachment Hooks module provides the client-side upload state machine for files added to chat conversations. It is implemented by `useChatAttachments` in the OpenFrame Frontend Core library and consumed at runtime by applications in the OpenFrame OSS Frontend repository.

The hook stages multiple files, rejects files whose detected content type is not allowed, requests a signed upload URL, uploads bytes with progress reporting, and exposes only server-confirmed attachments to the chat send flow. It also supports cancellation when an attachment is removed and reset when the composer changes conversations.

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact. The source file is maintained in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-attachments.ts).

## Responsibilities

The module is responsible for:

- Maintaining staged attachment records across React renders.
- Deduplicating files by name, size, and last-modified timestamp.
- Enforcing the client-side maximum file size before an upload starts.
- Inspecting file magic bytes instead of trusting the filename or browser-provided MIME type.
- Requesting an upload URL from the runtime-configured endpoint.
- Uploading bytes to the signed URL with an authenticated bearer token and progress callbacks.
- Tracking sniffing, uploading, ready, and error states independently for each file.
- Cancelling an in-flight upload when its attachment is removed or the staged set is cleared.
- Projecting ready uploads into the `ChatAttachment` wire shape used by `sendMessage`.

The server remains authoritative for storage policy and upload authorization. The client-side checks provide early feedback and avoid unnecessary requests, but they do not replace server validation.

## Architecture Overview

`useChatAttachments` sits between the chat composer and the attachment storage API. It uses the chat runtime for endpoint configuration, the embedding authentication adapter for URL minting, and the shared progress-aware PUT utility for the signed upload.

```mermaid
flowchart LR
    Composer["Chat Composer"] --> Hook["useChatAttachments"]
    Hook --> Protocol["Chat Attachment Protocol"]
    Hook --> Runtime["Chat Runtime Context"]
    Hook --> Auth["embedAuthedFetch"]
    Hook --> Put["putFileWithProgress"]
    Auth --> Mint["Attachment Upload URL Endpoint"]
    Put --> Storage["Signed Object Storage URL"]
    Hook --> Message["sendMessage attachments"]
```

### Runtime Boundary

The hook reads `runtime.endpoints.attachmentUploadUrl` from the required chat runtime context. The default hub route is `/api/storage/generate-upload-url`, while embedded applications can provide a different endpoint through runtime configuration.

The upload URL request includes the configured attachment bucket and folder. The endpoint returns the signed upload URL, storage path, upload token, and view token needed to reference the uploaded file in chat.

### Authentication Boundary

URL minting uses `embedAuthedFetch`, which carries the embedding authentication headers and Supabase session cookies. The subsequent byte upload uses the token returned by the minting endpoint as a bearer credential on the signed PUT request.

This creates two distinct request stages:

1. An authenticated application request asks the server to mint an upload URL.
2. A progress-aware PUT sends the file bytes to the returned signed URL.

## Core Types

### `StagedAttachment`

`StagedAttachment` is the internal state representation exposed by the hook. It contains more information than the message wire format so the UI can render progress and failures.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable client-generated identifier for React state and cancellation. |
| `file` | `File` | Original browser file object. |
| `status` | `sniffing \| uploading \| ready \| error` | Current stage of the attachment state machine. |
| `storagePath` | `string \| undefined` | Server-issued storage path after a successful upload. |
| `viewToken` | `string \| undefined` | Server-issued HMAC view token after a successful upload. |
| `progress` | `number` | Display progress from 0 through 100. |
| `errorMessage` | `string \| undefined` | Human-readable failure message when `status` is `error`. |

The `id` is generated with `randomId` and is independent of the file's deduplication key. This allows duplicate selections to be ignored while still giving every accepted staged file a stable identity.

### `ChatAttachment`

The hook does not expose a ready file directly as a message attachment. Instead, it projects each ready record into a `ChatAttachment` containing:

- `storagePath`
- `viewToken`
- `contentType`
- `fileName`
- `size`

Only records with `status === 'ready'`, a storage path, and a view token are included in `readyAttachments`.

## Hook API

`useChatAttachments` returns the following values and operations:

| Member | Description |
| --- | --- |
| `attachments` | All staged records, including files still being inspected, uploads in progress, and errors. |
| `readyAttachments` | Memoized wire-format attachments safe to pass to the chat send operation. |
| `hasInflightUploads` | `true` while at least one record is `sniffing` or `uploading`. |
| `addFiles(files)` | Adds files from a `FileList` or array, applies deduplication and size checks, and starts eligible uploads. |
| `removeAttachment(id)` | Aborts the matching upload when present and removes the staged record. |
| `clear()` | Aborts all tracked uploads and removes every staged record. |

A composer should use `hasInflightUploads` to prevent sending while a file is not yet ready. It should pass `readyAttachments` to the message operation rather than deriving attachment data from the original `File` objects.

## Attachment State Machine

```mermaid
stateDiagram-v2
    [*] --> sniffing
    sniffing --> uploading: "Magic bytes accepted"
    sniffing --> error: "Unreadable or disallowed format"
    uploading --> ready: "Signed PUT succeeds"
    uploading --> error: "Mint or PUT fails"
    sniffing --> [*]: "Removed or cleared"
    uploading --> [*]: "Removed or cleared"
    ready --> [*]: "Removed or cleared"
    error --> [*]: "Removed or cleared"
```

### State Semantics

- **`sniffing`**: The file has been staged and its content is being inspected with `fileTypeFromBlob`.
- **`uploading`**: The content type passed validation, the URL-mint request has started or completed, and the signed upload is in progress.
- **`ready`**: The signed PUT completed and both the server storage path and view token are available.
- **`error`**: Inspection, URL minting, or byte upload failed. Error records remain visible for diagnostics but do not count toward the active attachment cap.

A removed or cleared record is deleted from React state rather than transitioned to a separate terminal status.

## Add and Deduplicate Flow

```mermaid
flowchart TD
    Start["Files selected"] --> Array["Convert FileList to array"]
    Array --> Existing["Read staged attachment ref"]
    Existing --> Duplicate["Check name, size, lastModified"]
    Duplicate --> Size["Check maximum size"]
    Size --> Oversize{{"Too large?"}}
    Oversize -->|"Yes"| Error["Stage error record"]
    Oversize -->|"No"| Stage["Stage as sniffing"]
    Error --> More["Continue through selection"]
    Stage --> More
    More --> Commit["Synchronously mirror additions"]
    Commit --> StartUploads["Register controllers and start uploads"]
    StartUploads --> React["Commit pure React state update"]
```

Files are deduplicated with the key `(name, size, lastModified)`. A second selection of the same key is silently ignored. The hook also mirrors additions into `attachmentsRef` before calling `setAttachments`; this makes two `addFiles` calls in the same event loop observe one another's additions.

The state updater itself is intentionally pure. UUID creation, controller registration, and upload startup occur before the updater, avoiding duplicate side effects if React invokes an updater more than once in development or during concurrent rendering.

The configured attachment limit is applied to existing records whose status is not `error`. Oversized files are still staged as error chips, but they do not consume an active slot. This keeps a validation failure from preventing the user from selecting another file.

## Upload Process

```mermaid
sequenceDiagram
    participant User as "Chat Composer"
    participant Hook as "Attachment Hook"
    participant Detect as "Magic-Byte Detector"
    participant API as "Upload URL Endpoint"
    participant Store as "Signed Object Storage"
    User->>Hook: Select files
    Hook->>Detect: Inspect File blob
    Detect-->>Hook: Detected MIME type
    Hook->>API: POST file name, MIME, bucket, folder
    API-->>Hook: Signed URL, token, path, view token
    Hook->>Store: PUT bytes with bearer token
    Store-->>Hook: Upload result and progress
    Hook-->>User: Ready attachment or error
```

### 1. Magic-Byte Validation

The hook calls `fileTypeFromBlob` before requesting an upload URL. If the detector cannot identify the format, the upload fails with `Unrecognized file format`. If the detected MIME type is not in `CHAT_ATTACHMENT_MIME_TYPES`, the hook reports the detected type and the allowed list.

The detected MIME type, rather than `file.type`, is sent to the URL-mint endpoint. This prevents a user-supplied browser MIME value from being used as the server pre-validation input.

### 2. URL Minting

The hook POSTs JSON containing:

- The original file name.
- The detected MIME type.
- `CHAT_ATTACHMENTS_BUCKET`.
- `CHAT_ATTACHMENTS_FOLDER`.

For a non-successful response, it attempts to read an error string from the response body. Structured or empty error bodies are ignored in favor of a status-based message, preventing an object from being rendered as the literal text `[object Object]`.

A successful response must contain `viewToken`. If it does not, the upload fails because the chat attachment cannot be safely referenced for viewing.

### 3. Signed PUT

The bytes are sent through `putFileWithProgress`. The request includes:

- `Authorization: Bearer <token>` from the mint response.
- `x-upsert: true`, allowing a retry to target the same path.
- The browser file's `Content-Type`.
- `cache-control: public, max-age=31536000, immutable`.

The storage path includes a timestamp, random component, and filename, so the upload is treated as immutable for caching purposes.

### 4. Completion

After the PUT completes and the controller has not been aborted, the hook marks the record as `ready`, sets progress to `100`, and stores the server-issued path and view token. The record then appears in `readyAttachments`.

## Progress Reporting

The hook reserves progress ranges for the different phases of the operation:

| Range | Phase |
| --- | --- |
| `0` | Initial staged state and error state. |
| `5` | URL minting has begun after MIME validation. |
| `10` through `95` | Signed PUT byte progress. |
| `100` | Upload completed and the record is ready. |

The PUT utility reports a fraction from zero to one. `uploadWithProgress` maps that fraction to the `10` through `95` range, leaving room for URL minting and final state transition.

## Cancellation and Reset

Each upload receives its own `AbortController`, stored in a map keyed by attachment ID.

- `removeAttachment` aborts the controller for the selected ID, removes the controller from the map, and removes the record from state.
- `clear` aborts every controller, clears the map, and empties the staged set.
- Upload completion and failure paths check the abort signal before publishing state, so a cancelled upload does not become ready or overwrite the removal.
- The controller map is cleaned in the upload's `finally` block as well.

The hook is designed for composer-level reset behavior: callers can invoke `clear` when the active conversation changes so attachments do not leak between conversations.

## Error Handling

Errors can occur during file inspection, URL minting, or signed upload. Non-aborted failures are converted into `Error` messages and applied to the individual record with `status: 'error'` and `progress: 0`.

An aborted operation returns without publishing an error. This distinction prevents an intentional remove or reset from presenting cancellation as a failed upload.

The client performs a size pre-check and MIME sniff, but the server remains the source of truth. Server responses can still reject a file because of authorization, bucket policy, size limits, content rules, or endpoint configuration.

## Integration Guidance

A chat composer integrating the hook should follow this sequence:

1. Call `useChatAttachments` inside the chat runtime provider.
2. Send the `attachments` collection to the attachment tray for status and progress rendering.
3. Disable the send action while `hasInflightUploads` is true.
4. Pass `readyAttachments` to the chat send operation.
5. Call `removeAttachment` from an attachment chip's remove action.
6. Call `clear` when the composer is reset or the conversation changes.

The UI can display `errorMessage` for failed records and allow the user to remove them. Because error records do not consume active capacity, the user can continue selecting valid files without first dismissing every error.

## Performance and React Invariants

The implementation uses several deliberate React patterns:

- `useCallback` stabilizes update, removal, reset, and upload operations.
- `useMemo` keeps the `readyAttachments` array stable when the staged array has not changed.
- `attachmentsRef` provides synchronous reads for same-tick additions without publishing state during render.
- The `setAttachments` updater only appends data and has no side effects, making it safe under Strict Mode updater replay.
- `controllersRef` survives renders without causing rerenders when controllers are registered or removed.

The memoized ready projection is especially important to chat send handlers that depend on `readyAttachments`; unrelated rerenders do not recreate the derived array when the underlying staged attachments are unchanged.

## Dependency and Ownership Summary

| Dependency | Role | Ownership |
| --- | --- | --- |
| `file-type` | Reads file content and detects the actual MIME type. | External package. |
| Chat attachment protocol constants and `ChatAttachment` | Defines allowed MIME types, size and active-upload limits, storage bucket/folder, and wire shape. | OpenFrame Frontend Core. |
| Chat runtime context | Supplies the configured URL-mint endpoint. | OpenFrame Frontend Core. |
| `embedAuthedFetch` | Propagates embedding and session authentication for URL minting. | OpenFrame Frontend Core. |
| `putFileWithProgress` | Performs the signed PUT and reports upload progress. | OpenFrame Frontend Core. |
| `randomId` | Creates stable client-side attachment IDs. | OpenFrame Frontend Core. |
| React hooks | Manage state, refs, effects, callbacks, and memoized projections. | React. |

## Operational Constraints

- The client must be rendered within the required chat runtime context.
- The runtime must provide a valid `attachmentUploadUrl` endpoint.
- The minting endpoint must return an upload URL, upload token, storage path, and view token; the view token is mandatory for readiness.
- The signed storage service must accept the bearer token, content type, cache-control header, and `x-upsert` behavior used by the hook.
- The server must enforce the authoritative attachment policy even though the client performs early validation.

## Source Reference

The complete implementation and inline design rationale are available in [use-chat-attachments.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-attachments.ts).
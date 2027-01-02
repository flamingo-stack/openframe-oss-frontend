# Chat Attachment Hooks

## Purpose

The Chat Attachment Hooks module coordinates the attachment lifecycle used by OpenFrame chat. It covers two related paths:

- **Hub-style chat attachments**: `useChatAttachments` stages files in the browser, validates their actual bytes, requests a signed upload target, uploads with progress, and exposes ready attachments to the chat message sender.
- **Mingo chat attachments**: `createMingoAttachmentUploader` adapts Mingo's REST resource to the shared `OpenFrameAttachmentUploader` contract, including creation, completion, status polling, deletion, downloads, and inline previews.
- **Image expansion**: `useChatAttachmentImageGallery` delegates clicks from a chat panel and opens all attachment images from the clicked message in an image gallery.

The implementation is split between the reusable `@flamingo-stack/openframe-frontend-core` library and the OpenFrame Frontend application. The reusable hook and its upload utilities come from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-attachments.ts). The gallery hook comes from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-attachment-image-gallery.tsx). The Mingo adapter runs in this repository at `apps/web/src/app/(app)/mingo/attachments/mingo-attachment-uploader.ts`.

## Module Boundaries

The module is an integration layer rather than a storage service. It owns client-side state, transport adaptation, and presentation behavior, while the configured runtime and backend own authorization, storage policy, malware scanning, and final acceptance.

```mermaid
flowchart LR
    User["User selects or drops files"] --> Stage["useChatAttachments"]
    Stage --> Validate["Magic-byte and size validation"]
    Validate --> Mint["Authenticated upload URL request"]
    Mint --> Put["Signed storage PUT with progress"]
    Put --> Ready["Ready ChatAttachment"]
    Ready --> Send["Chat message sender"]

    Mingo["Mingo chat"] --> Adapter["createMingoAttachmentUploader"]
    Adapter --> Resource["Chat attachments REST resource"]
    Resource --> Signed["Presigned upload target"]
    Signed --> MingoUpload["Shared uploader PUT"]
    Resource --> Poll["Complete and status polling"]
    Poll --> MingoReady["Ready or failed attachment"]
    MingoReady --> Send

    Message["Rendered chat message"] --> Gallery["useChatAttachmentImageGallery"]
    Gallery --> Preview["ImageGalleryModal"]
```

## Core Components

### `useChatAttachments`

`useChatAttachments` is the browser-side upload state machine for the shared chat attachment flow. It returns a `UseChatAttachmentsApi` object with:

- `attachments`: all staged files, including files still being inspected, uploaded, or failed.
- `readyAttachments`: ready files projected to the wire-level `ChatAttachment` shape.
- `hasInflightUploads`: whether any file is sniffing or uploading.
- `addFiles(files)`: adds files, performs local size checks, deduplicates, and starts uploads.
- `removeAttachment(id)`: aborts an active upload and removes the staged item.
- `clear()`: aborts all active uploads and removes every staged item.

The hook reads upload configuration from the required chat runtime. In particular, `runtime.endpoints.attachmentUploadUrl` identifies the endpoint that mints a signed upload URL. This allows the same hook to run in the hub and in embedded applications with different endpoint prefixes.

### `StagedAttachment`

`StagedAttachment` is the richer client-side representation of a file. It has a stable client id, the original `File`, a status, progress, and optional server-issued values:

| Field | Meaning |
| --- | --- |
| `id` | Stable client-side identity used by the UI and abort-controller map. |
| `file` | Original browser file. |
| `status` | `sniffing`, `uploading`, `ready`, or `error`. |
| `storagePath` | Server-issued storage path after a successful upload. |
| `viewToken` | Server-issued token required to view the attachment. |
| `progress` | Integer progress from 0 to 100. |
| `errorMessage` | User-facing failure detail when the item is in the error state. |

Only ready items with both `storagePath` and `viewToken` become `ChatAttachment` values. The projection also carries the original content type, file name, and byte size for the chat protocol.

### `useChatAttachmentImageGallery`

`useChatAttachmentImageGallery` returns `{ panelRef, modal }`:

- `panelRef` is attached to the chat content wrapper.
- `modal` is rendered beside the chat panel, outside overflow-hidden message bubbles.

The hook installs one delegated click listener on the wrapper. It accepts only images whose declared or rendered address begins with the runtime's `attachmentViewUrlPrefix`. It then walks to the nearest `[data-message-role]` boundary and gathers matching attachment images in DOM order. The clicked image determines `initialIndex`, allowing the gallery to navigate through every attachment in that message.

The hook also supports authenticated image components that render a `blob:` URL. Such components preserve the original address in `data-asset-src`; `assetSrcOf` uses that value so the gallery can still recognize the image as a chat attachment.

### `WireAttachment`, `WireUploadTarget`, and `WireStatus`

These application-local interfaces describe the ai-agent REST responses consumed by the Mingo adapter:

- `WireAttachment` contains an attachment id, file metadata, and an optional token estimate.
- `WireUploadTarget` contains the attachment reference, presigned upload URL, and optional upload headers.
- `WireStatus` contains an attachment id, backend status, attachment metadata, and an optional error code.

They are deliberately tolerant of absent or null fields because the adapter validates the minimum data needed before returning a shared uploader result.

### `createMingoAttachmentUploader`

`createMingoAttachmentUploader(dialogId)` returns an `OpenFrameAttachmentUploader` for the current dialog. A null dialog id is supported for a chat that has not been created yet; the backend binds the created file to the dialog that eventually sends the message.

The adapter uses the `/chat/api/v1/chat-attachments` gateway resource and delegates every API call to `apiClient`, preserving the application's cookies, bearer credentials, and client identity.

Its operations are:

1. **Create**: posts file name, media type, size, admin chat type, and optional dialog id. It requires both an attachment id and an upload URL.
2. **Complete**: calls `/{attachmentId}/complete` and maps the response to the shared server-status shape.
3. **Status**: posts all attachment ids to `/status` and returns only rows with recognized ids and states.
4. **Delete**: deletes an unsent draft. A server failure is surfaced to the caller, while the shared library can decide how to treat cleanup failures.

The adapter also exposes `fetchMingoAttachmentDownloadUrl` and `fetchMingoAttachmentPreviewUrl`. Both return short-lived URLs for a sent attachment and reject responses without the expected URL.

## Upload State Machine

```mermaid
stateDiagram-v2
    [*] --> Sniffing: addFiles accepts file
    Sniffing --> Error: unreadable or unsupported bytes
    Sniffing --> Uploading: MIME accepted
    Uploading --> Error: mint or PUT fails
    Uploading --> Ready: signed PUT succeeds
    Uploading --> [*]: removed or cleared
    Error --> [*]: removed or conversation cleared
    Ready --> [*]: conversation cleared
```

The state machine is intentionally per attachment. One bad file does not cancel other files, and removing one file aborts only its own `AbortController`.

## Detailed Processing Flows

### Shared Chat Upload Flow

`addFiles` first converts the input into an array and ignores an empty selection. Files are deduplicated by the tuple `(name, size, lastModified)`. The configured concurrent-upload limit applies to active files; error chips do not consume a slot so a rejected file cannot prevent a later valid selection.

Oversized files are added directly as error items. The current client message says the maximum is 25 MB, while the server-side bucket policy remains authoritative.

Accepted files follow four stages:

1. `fileTypeFromBlob` inspects magic bytes before any network request. The sniffed MIME must be in `CHAT_ATTACHMENT_MIME_TYPES`; the browser-provided `File.type` is not trusted for this decision.
2. `embedAuthedFetch` posts the file name, sniffed MIME, attachment bucket, and folder to the configured mint endpoint. The authenticated fetch carries the embed act-as headers and session cookies.
3. `putFileWithProgress` performs the signed PUT. The request uses the server token, `x-upsert: true`, the file content type, immutable cache control, and an abort signal. Byte progress is mapped into the 10-to-95 range, leaving room for minting and the final ready transition.
4. The staged item becomes ready only when the PUT completes and the response supplied a `viewToken`.

The hook updates its synchronous `attachmentsRef` before scheduling React state. This prevents two `addFiles` calls in the same browser tick from bypassing deduplication. Upload side effects are also kept outside the `setAttachments` updater, making the updater safe under React Strict Mode and concurrent rendering.

```mermaid
sequenceDiagram
    participant User
    participant Hook as "useChatAttachments"
    participant API as "Upload URL API"
    participant Storage as "Signed Storage URL"
    participant Sender as "Chat Sender"

    User->>Hook: addFiles(file)
    Hook->>Hook: Deduplicate and inspect magic bytes
    Hook->>API: POST authenticated mint request
    API-->>Hook: uploadUrl, filePath, viewToken, token
    Hook->>Storage: PUT bytes with progress and abort signal
    Storage-->>Hook: Upload succeeds
    Hook->>Hook: Mark staged item ready
    Hook-->>Sender: readyAttachments
```

### Mingo Resource Flow

Mingo uses a server-side attachment resource rather than the shared storage-url endpoint. The adapter creates a resource first, then the shared uploader writes bytes to the returned presigned URL. Completion allows the ai-agent to inspect the file. While the file is uploading or scanning, the shared library can call `getStatuses` until the resource reaches `READY` or `FAILED`.

Backend states are mapped as follows:

| REST state | Shared state |
| --- | --- |
| `UPLOADING` | `uploading` |
| `SCANNING` | `scanning` |
| `READY` | `ready` |
| `FAILED` | `failed` |

Known backend error codes are preserved through `isOpenFrameAttachmentErrorCode`. `MALWARE_DETECTED` maps to `BLOCKED`; an unknown code maps to `UPLOAD_FAILED`. A failed content check maps `INVALID_ATTACHMENT` to `UNREADABLE`.

```mermaid
flowchart TD
    Create["POST chat attachments"] --> Target{{"Valid upload target?"}}
    Target -->|"No"| Failed["UPLOAD_FAILED"]
    Target -->|"Yes"| Upload["Shared uploader PUTs presigned URL"]
    Upload --> Complete["POST attachment complete"]
    Complete --> Status["Read server status"]
    Status --> Scanning{{"Still scanning?"}}
    Scanning -->|"Yes"| Poll["Poll status"]
    Poll --> Status
    Scanning -->|"No"| Result["READY or FAILED"]
```

## Validation and Security Properties

- **Magic-byte validation** rejects extension spoofing before a signed upload URL is requested.
- **Server-side validation remains authoritative** for bucket policy, authorization, storage failures, and content scanning.
- **Authenticated minting** uses `embedAuthedFetch` for the shared flow and `apiClient` for Mingo.
- **Signed byte uploads** avoid sending file bytes through the application API after the upload target is issued.
- **Abortable work** prevents removed or cleared files from continuing to upload.
- **View tokens and short-lived URLs** are carried only when the backend provides them; the adapter does not invent public access URLs.
- **Prefix filtering** prevents the image gallery from intercepting unrelated images in a message.
- **Upsert-enabled PUTs** make a retry against the same signed path replace the previous attempt instead of failing with a conflict.

## Integration Contract

A chat composer using the shared hook should:

1. Mount `useChatAttachments` inside the required chat runtime.
2. Send only `readyAttachments` as the message's attachment collection.
3. Disable sending while `hasInflightUploads` is true.
4. Render every item in `attachments`, including progress and error states.
5. Call `removeAttachment` from an item's remove action and `clear` when switching conversations or resetting the composer.

A Mingo host should:

1. Construct `createMingoAttachmentUploader` with the active dialog id, or null before the dialog exists.
2. Pass the resulting uploader to the shared attachment orchestration layer.
3. Use the download URL for saving a sent file and the preview URL for inline image, PDF, or text rendering.
4. Treat `FAILED` as a terminal state and present the mapped error code rather than exposing raw backend codes.

For image galleries, attach `panelRef` to the wrapper containing message bubbles and render `modal` outside overflow-hidden message content. The message renderer must preserve the original attachment address in `data-asset-src` when authenticated image fetching replaces the displayed source with a blob URL.

## Runtime and Dependency Context

The module consumes the following pinned artifacts recorded for OpenFrame OSS Frontend:

- `@flamingo-stack/openframe-frontend-core` from OpenFrame OSS Library, version `0.0.1124` through the configured package preview URL.
- `openframe_common` from OpenFrame OSS Library, version `v0.0.77`.
- `async_nats` from NATS Rust Client, version `0.53.1`.

The attachment hooks described here are primarily supplied by `@flamingo-stack/openframe-frontend-core`; the Mingo REST adapter is application code in OpenFrame Frontend. No downstream consumers are recorded for the published `openframe_console` artifact.

## Operational Considerations

- A failed local sniff, mint request, or signed PUT remains visible as an error chip and can be removed independently.
- A missing `viewToken` is treated as a failed mint response even if the upload target otherwise looks valid, because the chat cannot safely render the attachment without it.
- The Mingo status endpoint may return rows in any order; the adapter filters and maps rows by id rather than relying on request order.
- The gallery's image collection is scoped to one `[data-message-role]` ancestor, so images from neighboring messages are never included in the same gallery.
- The attachment upload endpoint and view URL prefix are runtime configuration, not hard-coded assumptions in the reusable hook.

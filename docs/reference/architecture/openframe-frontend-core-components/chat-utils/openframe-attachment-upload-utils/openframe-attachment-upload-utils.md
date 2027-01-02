# Openframe Attachment Upload Utils

## Purpose

The Openframe Attachment Upload Utils module provides the non-React upload workflow used by OpenFrame chat attachments. It coordinates server-side draft creation, direct file transfer with progress reporting, server-side completion checks, cancellation, error reporting, and bounded concurrency.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). The upload implementation is defined in [`openframe-attachment-upload.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/openframe-attachment-upload.ts). The module also includes the shared [Download Button](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/download-button.tsx) and [Dropdown Button](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/dropdown-button.tsx) UI primitives exposed in the supplied component set.

## Architecture Overview

The upload path is intentionally split into three stages:

1. `createUpload` asks the host uploader to create a server-side draft and return an attachment identifier and upload target.
2. `putFileWithProgress` transfers the file to the returned target while translating fractional progress into whole-percent callbacks.
3. `completeUpload` tells the host uploader that the bytes are present so server-side checks can run or finish.

`OpenFrameUploadQueue` controls how many such workflows run at the same time. Each workflow owns its `AbortSignal`; aborting it suppresses later callbacks and lets the host cancel an active transfer through the underlying upload operation.

```mermaid
flowchart TD
    Pick["Selected file"] --> Queue["OpenFrameUploadQueue"]
    Queue --> Create["uploader.createUpload"]
    Create --> Draft["Server draft and upload target"]
    Draft --> Put["putFileWithProgress"]
    Put --> Progress["Whole-percent progress callbacks"]
    Put --> Complete["uploader.completeUpload"]
    Complete --> Checked["Uploaded status or undefined"]
    Create --> Failed["Error-code callback"]
    Put --> Failed
    Complete --> Failed
    Cancel["AbortSignal aborted"] --> Stop["Suppress callbacks and stop workflow"]
```

## Core Components

### OpenFrame Upload Handlers

`OpenFrameUploadHandlers` is the callback contract for one upload. It reports four meaningful lifecycle events:

- `onCreated(attachmentId)` runs after the server creates the draft. The identifier gives the host a draft to remove if the user deletes the attachment after creation.
- `onProgress(percent)` reports whole percentages. The implementation emits a value only when it differs from the previous value, avoiding redundant UI renders.
- `onUploaded(status)` runs after the transfer and completion call succeed. The status is the server response when present, otherwise `undefined`.
- `onFailed(error)` reports an `OpenFrameAttachmentErrorCode` instead of rejecting the upload promise.

The callback contract is cancellation-aware: once the supplied signal is aborted, the upload reports no further lifecycle callbacks.

### Upload One Attachment

`uploadOpenFrameAttachment` has the following signature conceptually:

```typescript
uploadOpenFrameAttachment(
  file,
  mediaType,
  uploader,
  signal,
  handlers,
): Promise<void>
```

Its behavior is:

1. Pass the file name, media type, and byte size to `uploader.createUpload`.
2. Stop immediately if cancellation happened while creating the draft.
3. Report the server attachment identifier through `onCreated`.
4. Upload the bytes to the returned `uploadUrl`, forwarding `uploadHeaders` and the abort signal to `putFileWithProgress`.
5. Convert transfer fractions to whole percentages with the tray utility and deduplicate repeated percentages.
6. Stop immediately if cancellation happened during the transfer.
7. Call `uploader.completeUpload` with the server attachment identifier.
8. Stop immediately if cancellation happened during completion.
9. Report the resulting server status through `onUploaded`.
10. Convert non-cancellation failures with `openFrameUploadErrorCode` and report them through `onFailed`.

The function deliberately never rejects for an ordinary upload failure. Consumers receive failures through the handler contract, which keeps queue bookkeeping and chat attachment state updates in one callback-driven path.

### OpenFrame Upload Queue

`OpenFrameUploadQueue` is a small FIFO scheduler. Its constructor receives a concurrency `limit`, and each queued entry contains an application identifier and a function returning `Promise<void>`.

| Operation | Behavior |
| --- | --- |
| `add(id, run)` | Appends an upload and immediately fills any available slot. |
| `remove(id)` | Removes matching entries that have not started. An active upload is not forcibly stopped; its own abort signal must do that. |
| `clear()` | Removes all waiting entries without affecting active uploads. |
| Internal `pump()` | Starts waiting entries while `running < limit`, then starts the next entry whenever an active promise settles. |

The queue increments its active count before invoking a run function and decrements it in `finally`. This guarantees that both successful and failed runs release their slots. The queue does not interpret upload results, retry failures, or own cancellation signals.

## Upload State Flow

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Creating: queue slot available
    Creating --> DraftCreated: createUpload succeeds
    Creating --> Failed: createUpload fails
    Creating --> Cancelled: signal aborted
    DraftCreated --> Transferring: onCreated
    Transferring --> Transferring: progress changes
    Transferring --> Completing: PUT succeeds
    Transferring --> Failed: PUT fails
    Transferring --> Cancelled: signal aborted
    Completing --> Uploaded: completeUpload succeeds
    Completing --> Failed: completeUpload fails
    Completing --> Cancelled: signal aborted
    Uploaded --> [*]
    Failed --> [*]
    Cancelled --> [*]
```

## Cancellation and Failure Semantics

Cancellation is checked after every asynchronous boundary: draft creation, byte transfer, and completion. If the signal is aborted, the function returns without invoking `onCreated`, `onProgress`, `onUploaded`, or `onFailed` after that point. The transfer helper also receives the same signal, so an active PUT can be interrupted by the host.

Non-abort errors are normalized by `openFrameUploadErrorCode`. The normalization keeps transport, server, and validation failures within the attachment error-code vocabulary instead of exposing arbitrary thrown values to UI consumers.

Because the queue uses `finally`, cancellation or failure of one upload does not stall later queued uploads. Removing a queued item affects only work that has not begun; callers should abort the corresponding signal when they need to stop an active item.

## Integration With Chat Attachment State

This module is a workflow primitive rather than a state store. A host integration normally combines it with attachment tray state and uploader contracts:

- The host creates an `AbortController` per staged file.
- The host schedules `uploadOpenFrameAttachment` with `OpenFrameUploadQueue.add`.
- `onCreated` stores the server attachment identifier.
- `onProgress` updates the attachment's visible upload percentage.
- `onUploaded` transitions the item to the server-reported state.
- `onFailed` records a normalized failure and releases the item from the active upload state.
- User removal aborts the item signal and removes it from the queue when it is still waiting.

The upload utility imports `OpenFrameAttachmentUploader` and `OpenFrameAttachmentServerStatus` from the OpenFrame chat attachment protocol, and it uses the attachment tray's percent and error-code helpers. Those contracts define the protocol vocabulary; this module supplies the orchestration and concurrency behavior.

```mermaid
sequenceDiagram
    participant Host as "Chat host"
    participant Queue as "Upload queue"
    participant Upload as "Upload workflow"
    participant Uploader as "Attachment uploader"
    participant Storage as "Upload target"

    Host->>Queue: add attachment and run function
    Queue->>Upload: start when slot is free
    Upload->>Uploader: createUpload metadata
    Uploader-->>Upload: attachment id and target
    Upload-->>Host: onCreated attachment id
    Upload->>Storage: PUT file with progress
    Storage-->>Upload: progress events and result
    Upload-->>Host: onProgress whole percent
    Upload->>Uploader: completeUpload attachment id
    Uploader-->>Upload: server status
    Upload-->>Host: onUploaded status
    Host->>Upload: abort signal when removed
    Upload-->>Host: no later callbacks
```

## UI Primitives Included in the Component Set

The supplied component set also contains two reusable controls from the same frontend library. They are presentation primitives rather than part of the upload state machine.

### Download Button

`DownloadButton` standardizes a file-download action with the shared `Button` component and a download icon. Its required `label` is the visible action text. By default it uses the quiet `link` variant and `small` size.

When `href` is provided, the component opens the destination in a new tab and disables prefetching. When no `href` is provided, the host can supply an `onClick` handler to fetch the file itself and control loading through the forwarded button props.

### Dropdown Button

`DropdownButton` provides a labeled trigger and an `ActionsMenuDropdown` for alternative actions. It supports either a single `items` list or grouped `groups`, plus optional leading icons, variants, alignment, placement, loading, disabled state, full-width layout, and an accessible label.

With `action`, the label is an independent primary action and the chevron opens alternatives. Without `action`, the complete trigger opens the menu. If the button becomes disabled or enters loading while open, the menu closes immediately; new open transitions are blocked while dismissal transitions remain available. `onCloseAutoFocus` allows modal-opening menu actions to prevent focus from returning to the trigger after the modal takes focus.

## Operational Considerations

- Choose a queue limit based on the host's bandwidth, server policy, and expected attachment sizes. The queue trusts the supplied limit and does not validate or adjust it.
- Use stable attachment identifiers when calling `add` and `remove`; `remove` compares identifiers exactly.
- Keep one abort controller associated with each active or waiting attachment so removal can cancel both queued and active work.
- Treat `onCreated` as a persistence boundary. After it fires, the server has a draft that may require cleanup even if the later PUT or completion step fails.
- Treat `onUploaded` as completion of the client workflow, not necessarily proof that all server-side processing has finished. The returned status represents the uploader's completion response.
- Do not rely on promise rejection for ordinary failures. Observe `onFailed` and update host state there.

## Source Components

- [OpenFrame attachment upload source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/openframe-attachment-upload.ts)
- [Download Button source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/download-button.tsx)
- [Dropdown Button source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/dropdown-button.tsx)

# Openframe Attachment Uploads Hooks

The Openframe Attachment Uploads Hooks module is the React orchestration layer for files attached to the OpenFrame composer. It takes files from selection, drag-and-drop, or paste through local validation, staged tray state, bounded uploads, server-side status checks, and final send or recovery behavior.

The module is implemented by `useOpenFrameAttachmentUploads` in the shared OpenFrame frontend library and is consumed by this repository's web application. The hook does not add credentials or implement a backend endpoint. Instead, the host supplies an `OpenFrameAttachmentUploader` that creates upload targets, completes uploads, reads server status, and optionally deletes abandoned drafts.

## Module Responsibilities

The Openframe Attachment Uploads Hooks module is responsible for:

- Maintaining the composer's attachment tray in pick order.
- Validating file size, media type, archive policy, per-message limits, and per-chat limits.
- Creating local image previews and revoking their object URLs when no longer needed.
- Running at most three uploads concurrently.
- Reporting upload progress while bytes are transferred.
- Waiting for server-side processing after the byte upload completes.
- Polling server status until an attachment is ready, blocked, failed, or timed out.
- Refilling files that were held by a client-side limit after a slot becomes available.
- Returning ready attachments to the message-send pipeline.
- Restoring attachments after a failed send, including server-provided refusal codes.
- Cancelling work and dropping drafts when the composer is cleared or unmounted.

The hook deliberately separates orchestration from domain logic. Tray transitions, validation, upload mechanics, status polling, and limit refill behavior are implemented by utility modules and sibling hooks in the shared library.

## Architecture Overview

```mermaid
flowchart LR
    HostComposer["OpenFrame Composer"] --> UploadHook["useOpenFrameAttachmentUploads"]
    UploadHook --> Validation["Attachment Validation"]
    UploadHook --> Tray["Attachment Tray State"]
    UploadHook --> Queue["Upload Queue"]
    UploadHook --> StatusPoll["Attachment Status Poll"]
    UploadHook --> LimitRefill["Limit Refill"]
    Queue --> UploadFlow["Create, PUT, Complete"]
    UploadFlow --> Uploader["Host Uploader Adapter"]
    StatusPoll --> Uploader
    UploadHook --> ComposerTray["Composer Attachment Tray"]
    UploadHook --> MessageSend["Message Send Lifecycle"]
```

### Library Ownership

The hook and its supporting implementation come from the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The application provides the runtime uploader adapter and the composer integration. This arrangement keeps browser interaction in the hook while leaving authorization, storage, and server protocol details with the host backend.

Source implementation: [use-openframe-attachment-uploads.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-openframe-attachment-uploads.ts)

## Public Hook Contract

The hook accepts `UseOpenFrameAttachmentUploadsOptions` and returns `OpenFrameAttachmentUploads`.

### Input Options

| Option | Purpose |
| --- | --- |
| `profile` | Attachment policy, including maximum file size, allowed media types, archive support, and message/chat limits. |
| `uploader` | Host callbacks for creating an upload target, completing an upload, reading status, and optionally deleting a draft. |
| `chatAttachmentIds` | Server attachment IDs already represented by the loaded thread. |
| `dialogAttachmentCount` | Optional authoritative attachment count for the complete chat, including items not loaded in the current thread. |
| `statusPollMs` | Delay between status reads. Defaults to `1500` milliseconds. |
| `statusMaxWaitMs` | Maximum time to wait for a final server status. Defaults to two minutes. |

The hook combines `chatAttachmentIds`, `dialogAttachmentCount`, staged files, and attachment IDs from recent sends to avoid admitting more files than the configured chat limit. A missing dialog count means the loaded thread is used as the available count source.

### Returned State And Actions

| Member | Behavior |
| --- | --- |
| `items` | Read-only tray entries in pick order. Entries can be uploading, waiting for server processing, ready, or refused. |
| `addFiles(files)` | Serializes intake, validates files, stages accepted and refused entries, and queues accepted uploads. |
| `remove(id)` | Cancels or removes an entry, clears its preview, and attempts to delete its server draft. |
| `ready` | Ready attachments in tray order, suitable for message submission. |
| `pending` | Indicates that sending must wait because an item is still uploading or being checked. |
| `takeForSend()` | Takes ready files out of the tray and retains enough history to restore them if the send fails. |
| `restore(sent, refused, notice)` | Returns files from a failed send to the tray and applies server refusal codes or a send-level notice. |
| `clear()` | Cancels all active work, drops drafts, clears the tray, and invalidates queued intake from the previous conversation. |
| `chatFileCount` | Counts files held by the chat outside the current tray, while accounting for files that are not yet represented by the server count. |
| `notice` | The most recent send-level refusal notice when no individual tile carries the explanation. |

## Attachment Lifecycle

An attachment has two related representations:

1. A renderable `OpenFrameAttachmentItem` in the tray.
2. An internal `OpenFrameTrayEntry` containing the browser `File`, media type, server attachment ID, abort controller, and lifecycle flags.

The tray is updated through pure transition helpers such as `stageOpenFrameChecks`, `patchOpenFrameItem`, `applyOpenFrameServerStatus`, and `failOpenFrameItem`. The hook keeps a synchronous `itemsRef` and an `entries` map so asynchronous upload and polling callbacks always operate on the latest logical tray, even when React state has not committed its most recent update.

```mermaid
stateDiagram-v2
    [*] --> Validating
    Validating --> Refused: "size, type, or limit check fails"
    Validating --> Uploading: "local checks pass"
    Uploading --> Uploading: "PUT progress update"
    Uploading --> ServerChecking: "upload complete"
    ServerChecking --> Ready: "server reports ready"
    ServerChecking --> Scanning: "server reports scanning"
    Scanning --> Ready: "server reports ready"
    ServerChecking --> Refused: "server blocks or fails"
    Scanning --> Refused: "server blocks or fails"
    ServerChecking --> Refused: "poll timeout or repeated read failure"
    Ready --> Sent: "takeForSend"
    Sent --> Ready: "restore after failed send"
    Uploading --> Removed: "remove or clear"
    ServerChecking --> Removed: "remove or clear"
    Ready --> Removed: "remove"
    Refused --> Removed: "remove"
```

The UI distinction between `uploading` and `scanning` is intentional. After the bytes are uploaded, the item remains `uploading` without a percentage until the server returns a status whose state is `scanning`. The hook does not infer malware scanning from the end of the browser PUT.

## File Intake And Validation

`addFiles` does not process picks concurrently. Each pick is appended to an intake promise chain so the next pick observes the previous pick's staged files and updated counts. Errors in one intake run are contained so a later pick can still proceed.

The validation sequence is:

1. Read the latest profile, server counts, and current tray state.
2. Calculate message and chat counts, including files that are staged or held by recent sends.
3. Validate each file against size and allowed media type rules.
4. Apply archive policy and message/chat limits in input order.
5. Create a tray ID for each result.
6. Represent rejected files as error entries.
7. Represent accepted files as uploading entries, optionally with a local image thumbnail.
8. Enqueue accepted IDs for upload.

A file refused solely because a message or chat limit is full remains eligible for later refill. A file refused for an intrinsic reason such as an unsupported type or excessive size does not re-enter the upload path.

```mermaid
flowchart TD
    Pick["Files picked, dropped, or pasted"] --> Intake["Serialized intake line"]
    Intake --> Counts["Compute message and chat counts"]
    Counts --> Checks["Validate size, type, archive policy, and limits"]
    Checks --> Decision{{"Accepted?"}}
    Decision -->|"No"| ErrorTile["Add refused tray entry"]
    Decision -->|"Yes"| Stage["Stage uploading entry"]
    Stage --> Preview["Create image preview when applicable"]
    Preview --> Enqueue["Enqueue upload"]
    ErrorTile --> RefillWait["Wait for removal or freed limit"]
```

## Upload Execution

The upload path is delegated to `uploadOpenFrameAttachment`. For each accepted entry, it:

1. Calls `uploader.createUpload` with the file name, media type, and byte size.
2. Stores the returned server attachment ID.
3. Performs a `PUT` to the returned upload URL with host-provided headers.
4. Emits percentage changes to the hook.
5. Calls `uploader.completeUpload` after the PUT succeeds.
6. Passes an immediate server status to the hook when one is returned.
7. Schedules status polling if the returned status is absent or non-final.

The hook uses `OpenFrameUploadQueue` with a concurrency limit of three. Files waiting in the queue are still visible as uploading at zero percent. Removing a queued item removes it from the queue; removing a running item aborts its request through an `AbortController`.

```mermaid
sequenceDiagram
    participant User as "Composer"
    participant Hook as "Uploads Hook"
    participant Queue as "Upload Queue"
    participant Host as "Uploader Adapter"
    participant Store as "Upload Storage"
    User->>Hook: "addFiles(files)"
    Hook->>Queue: "enqueue accepted IDs"
    Queue->>Host: "createUpload metadata"
    Host-->>Queue: "attachment ID and upload target"
    Queue->>Store: "PUT bytes with progress"
    Store-->>Queue: "PUT complete"
    Queue->>Host: "completeUpload attachment ID"
    Host-->>Hook: "initial server status"
    Hook-->>User: "update tray state"
```

The hook never adds a credential. The host controls credentials and authorization through the uploader implementation and the upload target it returns.

## Server Status Polling

The sibling `useOpenFrameAttachmentStatusPoll` hook polls only entries that have completed the byte upload but do not yet have a final status. It groups waiting attachment IDs into a status request, maps returned server IDs back to tray IDs, and applies each result through the hook's `applyStatus` callback.

Polling behavior includes:

- A default interval of 1.5 seconds.
- A default maximum wait of two minutes per file.
- Cancellation when the tray is emptied or the hook unmounts.
- Handling of transient read failures through bounded failure counting.
- Conversion of overdue or repeatedly unreadable files to `UPLOAD_FAILED`.
- Scheduling only while at least one file remains in a waiting state.

A final status clears the entry's upload timestamp. Blocked and non-limit failures signal that a capacity slot may have become available, which can trigger the limit-refill path.

## Limit Refill

Client-side validation can refuse an otherwise valid file because the message or chat limit is temporarily full. Those entries are marked as limit-refused and retained in the tray. The `freed` counter is incremented when a removal, server refusal, or abandoned failed-send attachment may free a slot.

`useOpenFrameLimitRefill` responds to that counter by:

1. Finding held entries marked as limit-refused.
2. Recomputing current message and chat capacity.
3. Admitting only entries that fit both limits.
4. Creating previews for admitted images.
5. Updating their tray state.
6. Enqueuing their uploads.

The refill counter is not advanced merely because an external server count temporarily dips. This prevents a file admitted during a transient count mismatch from bypassing the intended client-side limit.

```mermaid
flowchart TD
    Full["File held by message or chat limit"] --> Capacity["A slot may become available"]
    Capacity --> Bump["Increment freed counter"]
    Bump --> Recheck["Recompute current counts"]
    Recheck --> Fits{{"Fits message and chat limits?"}}
    Fits -->|"No"| Hold["Keep refused entry in tray"]
    Fits -->|"Yes"| Admit["Clear limit refusal"]
    Admit --> Upload["Create preview and enqueue upload"]
```

## Sending And Failed-Send Recovery

`takeForSend` obtains ready attachments in tray order. It updates the chat tally, records the sent files in a bounded 50-entry history, empties the visible tray, and returns the server attachment records to the caller. The history preserves the original item and internal entry, including an image preview, so a failed message can restore the files without requiring the user to pick them again.

`restore` accepts the server IDs associated with a failed send. For matching recent entries, it:

- Moves the files back ahead of newer tray entries.
- Marks them as restored.
- Applies per-file refusal codes supplied by the server.
- Preserves a send-level notice when no returned file explains the refusal.
- Updates the chat tally so restored files are counted correctly.

Files that were never taken, have already returned, or have aged out of the bounded history are ignored. This makes restoration safe when sends settle out of order.

```mermaid
sequenceDiagram
    participant Composer as "Composer"
    participant Hook as "Uploads Hook"
    participant Chat as "Message Service"
    Composer->>Hook: "takeForSend()"
    Hook-->>Composer: "ready attachments"
    Composer->>Chat: "send message with attachment IDs"
    alt "send succeeds"
        Chat-->>Composer: "message accepted"
    else "send fails"
        Chat-->>Composer: "sent IDs, refusals, and notice"
        Composer->>Hook: "restore(sent, refused, notice)"
        Hook-->>Composer: "files restored to tray"
    end
```

## Removal, Clear, And Unmount Semantics

The hook distinguishes removing an unsent draft from abandoning an attachment that appeared on a failed-send row:

- `remove` cancels work, removes the tray entry, revokes its image preview, and asks the host to delete the server draft when possible.
- If a restored attachment has no `deleteUpload` callback, it is treated as abandoned for counting purposes rather than incorrectly assumed to be deleted remotely.
- `clear` increments a generation token before emptying the tray. Intake work started for the previous conversation therefore cannot add files after a composer reset or conversation switch.
- `clear` cancels status reads and drops non-sent drafts. Files retained for failed-send recovery remain available until restored or evicted from the 50-entry history.
- Unmount aborts active uploads, clears internal entries, cancels polling through the sibling polling hook, and releases all local image object URLs.

This lifecycle prevents stale asynchronous work from repopulating a new conversation and avoids leaking browser object URLs.

## State And Counting Model

Attachment limits depend on more than the currently rendered tray. The hook tracks three sources of information:

1. **Loaded thread IDs** from `chatAttachmentIds`.
2. **Authoritative dialog count** from `dialogAttachmentCount`, when available.
3. **Local adjustments** for staged attachments, sent attachments not yet reflected in the server count, and abandoned failed-send attachments.

`openFrameChatFileCount` combines these sources. The hook keeps a tally that records sent and restored attachment IDs so a later server count increase is matched against sends already initiated before that count was observed.

The `uncounted` set contains staged IDs and abandoned IDs. These files are excluded from the loaded-thread count when the server count or thread representation would otherwise count them twice.

## Error Handling

The hook exposes errors through tray item state and, for send-level failures, through `notice`.

Typical error categories include:

- File too large.
- Unsupported media type.
- Message limit reached.
- Chat limit reached.
- Upload failure.
- Server-side block or processing failure.
- Status polling timeout.

Limit errors are handled differently from other failures. They remain eligible for refill when capacity changes. Other terminal failures release capacity immediately and remain visible as refused until the user removes them or a failed send restores a file with a new server response.

## Integration Guidance

A composer integration should:

1. Construct the hook with the active attachment profile and host uploader adapter.
2. Pass the thread's attachment IDs and, when available, the complete dialog attachment count.
3. Render `items` in the attachment tray.
4. Disable or defer send while `pending` is true.
5. Call `takeForSend` only when submitting the message.
6. Pass the returned attachment records to the message protocol.
7. Call `restore` from the failed-send callback with the server IDs and refusal details.
8. Call `clear` when switching conversations or resetting the composer.
9. Provide a deletion callback when the backend supports early draft cleanup.

The host uploader should treat the upload URL, upload headers, completion response, and status response as backend-owned protocol details. The hook should not be coupled to a specific HTTP route, credential format, storage provider, or malware-scanning implementation.

## Operational Considerations

- Three concurrent uploads balance responsiveness with browser and backend pressure; changing this value changes queue behavior and should be evaluated with the host upload service.
- The two-minute default status wait is a user-facing failure boundary, not necessarily a server processing deadline. A host with slower scanning can provide a larger `statusMaxWaitMs`.
- Polling begins after upload completion and is cancelled when no files are waiting, avoiding a permanent timer for an idle composer.
- Local image previews exist only in the browser and are revoked as soon as the corresponding file is permanently discarded or aged out of recovery history.
- The host uploader must make cancellation safe. The hook aborts requests, but the backend remains responsible for handling partially completed or expired drafts.

## Dependency Summary

| Dependency | Role |
| --- | --- |
| `attachment-profiles` | Defines attachment items, profiles, error codes, image classification, and message attachment records. |
| `attachment-uploader` | Defines the host uploader adapter and server status contracts. |
| `openframe-attachment-tray` | Supplies pure state transitions, tally calculations, waiting-file selection, and ready/restored projections. |
| `openframe-attachment-upload` | Provides the bounded upload queue and create, PUT, complete workflow. |
| `openframe-attachment-validation` | Validates file size, media type, archive policy, and capacity limits. |
| `openframe-attachment-view` | Determines whether the composer must block sending. |
| `useOpenFrameAttachmentStatusPoll` | Reads server status until attachment processing reaches a final state. |
| `useOpenFrameLimitRefill` | Rechecks files held by capacity limits after a slot becomes available. |
| `randomId` | Generates stable client-side tray IDs. |

## Summary

The Openframe Attachment Uploads Hooks module is a stateful boundary between browser files, the OpenFrame composer, and host-provided attachment services. Its central design choices are serialized intake, bounded upload concurrency, explicit server-side processing states, conservative count reconciliation, cancellable asynchronous work, and recoverable sends. Together these choices let the composer present immediate feedback without treating a completed browser upload as proof that an attachment is ready to include in a message.

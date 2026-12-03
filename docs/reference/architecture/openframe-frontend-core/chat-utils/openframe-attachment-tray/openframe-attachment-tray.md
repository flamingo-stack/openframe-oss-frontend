# Openframe Attachment Tray

The Openframe Attachment Tray module is the pure state-transition layer for attachments in the OpenFrame chat composer. It converts validated file picks into tray entries, tracks upload and server-processing states, preserves local previews, reconciles failed sends, and computes the attachment counts presented to the chat UI.

The module is implemented by the `openframe-attachment-tray` utility in the OpenFrame Frontend Core library. The consuming application receives the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded for this repository. The source file is available in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/openframe-attachment-tray.ts).

## Purpose and Scope

Openframe Attachment Tray deliberately contains pure functions and data contracts rather than React state, timers, network requests, or rendering. The upload hook owns those side effects and calls this module whenever a file is picked, uploaded, polled, sent, or restored.

The module is responsible for:

- Translating attachment validation checks into tray items and upload work.
- Representing accepted, refused, uploading, scanning, and ready files.
- Applying server status without losing a local image preview.
- Converting ready tray items into message attachment metadata.
- Handling files returned to the tray after a failed send.
- Reconciling server attachment counts with local sends that are not visible in the count yet.
- Detecting stale status polling and overdue server processing.

The module is not responsible for:

- Selecting files or performing validation itself.
- Uploading bytes or issuing status requests.
- Rendering tiles, captions, progress bars, or error messages.
- Persisting the tray outside the state supplied by its caller.

## Architecture Overview

The module sits between attachment validation and the chat composer upload and presentation layers. It depends on attachment protocol types from the OpenFrame Frontend Core library and on the validation check contract from the neighboring attachment-validation utility.

```mermaid
flowchart LR
    Pick["File Pick"] --> Validate["Attachment Validation"]
    Validate --> Stage["stageOpenFrameChecks"]
    Stage --> Tray["Tray Items and Upload Entries"]
    Tray --> Upload["Upload and Status Hook"]
    Upload --> Apply["applyOpenFrameServerStatus"]
    Apply --> Ready["Ready Attachments"]
    Ready --> Send["Chat Message Send"]
    Send --> Count["Chat Attachment Count Reconciliation"]
    Count --> View["Tray and Chat Presentation"]
```

The attachment upload hook is the side-effect boundary. The utility functions remain deterministic, which allows transitions and reconciliation rules to be tested without mounting the composer.

## Core Data Contracts

### Openframe Tray Entry

`OpenFrameTrayEntry` stores the local file and operational metadata for one staged item:

- `file` is the browser `File` object.
- `mediaType` is the detected or accepted media type.
- `attachmentId` is the server identifier after upload.
- `controller` can cancel the associated upload request.
- `uploadedAt` marks when upload bytes completed and server readiness began.
- `restored` identifies an item returned after a failed send.

The entry is keyed by the local tray item ID. Keeping the browser file in this map allows the uploader to continue operating while the display model remains serializable and focused on presentation state.

### Openframe Waiting File

`OpenFrameWaitingFile` is the reduced polling representation of a file whose bytes are uploaded but whose server status is not yet final. It contains the local item ID, server attachment ID, and upload completion timestamp.

### Openframe Ready Attachment

`OpenFrameReadyAttachment` pairs a server attachment ID with the current `OpenFrameAttachmentItem`. It is the bridge from tray state to message-send state.

### Openframe Staged Pick

`OpenFrameStagedPick` is the result of staging one selection operation:

| Field | Meaning |
| --- | --- |
| `additions` | Tray items to append, in pick order. |
| `entries` | Local IDs and uploader entries to retain. |
| `queued` | IDs for accepted files that should begin uploading. |

### Openframe Chat Tally

`OpenFrameChatTally` tracks the last usable server attachment count and server IDs taken by sends that may not be reflected in that count yet:

| Field | Meaning |
| --- | --- |
| `base` | The latest known server count, or `null` before a count has been read. |
| `inFlight` | Server IDs from recent sends, ordered oldest first. |

`OPENFRAME_EMPTY_CHAT_TALLY` is the initial value with no known count and no in-flight IDs.

## Attachment State Machine

A picked file is first checked locally. Accepted files enter upload progress, then wait for a server decision after their bytes finish uploading. A file reaches `scanning` only when the server explicitly reports that state.

```mermaid
stateDiagram-v2
    [*] --> Picked
    Picked --> Checks
    Checks --> Uploading: accepted
    Checks --> Error: refused
    Uploading --> Uploading: progress below 100 percent
    Uploading --> Waiting: bytes uploaded
    Waiting --> Scanning: server reports scanning
    Waiting --> Ready: server reports ready
    Waiting --> Error: server reports blocked or failed
    Scanning --> Ready: server reports ready
    Scanning --> Error: server reports blocked or failed
    Error --> [*]
    Ready --> [*]
```

The implementation intentionally reports upload progress as a maximum of 99 percent. The value 100 is reserved for the server-confirmed transition to `ready`, preventing the UI from showing a completed upload while server checks are still pending.

## Staging And Local Validation Results

`stageOpenFrameChecks` accepts validated checks, a local ID factory, and a preview factory. It processes checks in their original order:

1. Generate a local ID for each file.
2. For a failed check, keep the file in the entry map and add an `error` item containing the validation error.
3. For an accepted check, keep its media type, add an `uploading` item with zero progress, and request an image preview when applicable.
4. Add accepted IDs to `queued` so the caller can start uploads.

This preserves refused files in the tray so the user can see why they were not accepted, while excluding them from the upload queue.

`openFrameStagedCount` counts every item whose state is not `error`. Therefore, refused files do not consume attachment limits, but accepted files continue to count while uploading, scanning, or ready.

`patchOpenFrameItem` performs an immutable shallow update by local item ID. `failOpenFrameItem` uses it to set `state` to `error`, record an error code, and remove progress.

## Upload And Server Status Handling

### Progress And Upload Errors

`openFrameUploadPercent` converts a fractional upload value to a whole-number percentage and caps it at 99. This prevents premature completion as described above.

`openFrameUploadErrorCode` preserves a typed `OpenFrameAttachmentUploadError` code. Unknown errors are normalized to `UPLOAD_FAILED`, giving callers a stable error contract.

### Final Status Detection

`isFinalOpenFrameStatus` returns true for `ready`, `blocked`, and `failed`. `uploading` and `scanning` remain non-final and require continued status handling.

### Applying Server Status

`applyOpenFrameServerStatus` updates one local item according to the server response:

| Server state | Tray behavior |
| --- | --- |
| `ready` | Sets the item to ready, removes progress, records the server token estimate, and retains the local thumbnail when one exists. |
| `blocked` | Refuses the item with `BLOCKED`. |
| `failed` | Refuses the item with the server error or `UPLOAD_FAILED`. |
| `scanning` | Sets scanning and applies a token estimate when supplied. |
| Other non-final state | Applies only a supplied token estimate. |
| No relevant change | Returns the original item array. |

The local thumbnail takes precedence over a server thumbnail after readiness. This avoids replacing a fast local preview with a later representation unless no local preview exists.

## Message Conversion And Send Recovery

`openFrameReadyAttachments` walks tray items in tray order and returns only ready items with a corresponding server attachment ID. This means a ready display item cannot be sent until its server identity is available.

`openFrameSentAttachmentOf` converts a ready attachment into the durable message representation. It sends the server ID, file name, media type, and size. If the tray item has no media type, the function uses `OPENFRAME_UNKNOWN_MEDIA_TYPE`. Local thumbnail URLs are intentionally omitted because they are temporary UI resources and do not belong in the persisted message payload.

When a send fails, `restoredOpenFrameItems` puts the affected items back into the tray. Items named by the server's refusal map become errors with the corresponding error code. Other items retain their prior state, normally ready, so the user can retry or remove them.

```mermaid
sequenceDiagram
    participant User
    participant Composer
    participant Tray
    participant Server
    participant Message
    User->>Composer: Select files
    Composer->>Tray: stageOpenFrameChecks
    Tray-->>Composer: additions and queued IDs
    Composer->>Server: Upload accepted files
    Server-->>Tray: Upload and processing statuses
    Tray->>Tray: applyOpenFrameServerStatus
    Tray-->>Composer: Ready attachments
    Composer->>Message: Send attachment metadata
    Message->>Server: Create chat message
    alt Send succeeds
        Server-->>Message: Message accepted
    else Send fails
        Message-->>Tray: Restore sent files and refusals
        Tray->>Tray: restoredOpenFrameItems
    end
```

## Server Count Reconciliation

A loaded chat may not contain every historical message or may receive an attachment count update asynchronously. The tally functions prevent the composer from undercounting files that a local send has already handed to the server.

### Reading A Server Count

`openFrameChatTallyAt` applies a newly read count:

- A null or undefined count leaves an empty tally unchanged. If a tally already has a base, the tally resets to empty because the count is no longer usable.
- The same count returns the existing tally unchanged.
- The first count establishes the base and clears in-flight IDs.
- A lower count indicates another dialog or a reset, so the base is replaced and in-flight IDs are cleared.
- A higher count removes the corresponding number of oldest in-flight IDs because those sends are now represented by the server count.

### Recording And Reversing Sends

`openFrameChatTallySent` adds new server IDs to `inFlight` only when a base count exists, and never duplicates an ID.

`openFrameChatTallyRestored` removes IDs returned to the tray after a failed send. If the user later resends them, the IDs can be added again.

### Computing The Effective File Count

`openFrameChatFileCount` combines three sources:

1. Attachment IDs visible in the loaded thread.
2. The server count and in-flight IDs.
3. An `uncounted` set for files that returned to the tray or were discarded after a failed send.

When no server base count exists, the function counts visible thread IDs after excluding `uncounted`. When a base exists, it returns the greater of the visible thread count and the server base plus eligible in-flight sends. This protects against partial history loading without double-counting restored files.

```mermaid
flowchart TD
    Read["Read Server Count"] --> Tally["openFrameChatTallyAt"]
    Send["Send Takes Attachment IDs"] --> Sent["openFrameChatTallySent"]
    Restore["Failed Send Restores IDs"] --> Restored["openFrameChatTallyRestored"]
    Tally --> Effective["openFrameChatFileCount"]
    Sent --> Effective
    Restored --> Effective
    Thread["Loaded Thread Attachment IDs"] --> Effective
    Excluded["Uncounted IDs"] --> Effective
    Effective --> Display["Effective Chat File Count"]
```

## Polling Safety And Timeouts

`openFrameWaitingFiles` derives pollable files from the entry map. A file is waiting only when it has both a server attachment ID and an `uploadedAt` timestamp.

`overdueOpenFrameFiles` returns local IDs whose wait duration is strictly greater than `maxWaitMs`. The caller can use these IDs to stop polling and present a failure or recovery path.

`countOpenFrameStatusFailure` tolerates two failed status reads. On the third consecutive failure, it resets the failure counter and returns `failWaiting: true`, allowing the caller to fail all currently waiting files and restart the failure window.

```mermaid
flowchart TD
    Uploaded["Uploaded Entry"] --> Waiting["openFrameWaitingFiles"]
    Waiting --> Age["overdueOpenFrameFiles"]
    Age --> Timeout["Fail Overdue Items"]
    StatusError["Status Read Failure"] --> Failure["countOpenFrameStatusFailure"]
    Failure --> Retry["Retry While Below Threshold"]
    Failure --> Fail["Fail Waiting Files On Third Failure"]
```

## Function Reference

| Function | Role |
| --- | --- |
| `openFrameSentAttachmentOf` | Converts a ready tray attachment into message metadata. |
| `openFrameUploadErrorCode` | Normalizes upload exceptions to an attachment error code. |
| `openFrameUploadPercent` | Converts upload fraction to a 0–99 whole-number percentage. |
| `openFrameStagedCount` | Counts non-refused staged items. |
| `stageOpenFrameChecks` | Creates tray additions, entry records, and an upload queue from checks. |
| `patchOpenFrameItem` | Immutably patches one item by local ID. |
| `failOpenFrameItem` | Marks one item refused with a stable error code. |
| `isFinalOpenFrameStatus` | Identifies terminal server statuses. |
| `applyOpenFrameServerStatus` | Applies server processing state to a tray item. |
| `restoredOpenFrameItems` | Rebuilds tray items after a failed send. |
| `openFrameStagedAttachmentIds` | Extracts server IDs currently owned by the tray. |
| `openFrameChatTallyAt` | Reconciles a tally with a newly read server count. |
| `openFrameChatTallySent` | Records IDs taken by a successful or pending send. |
| `openFrameChatTallyRestored` | Removes IDs returned after a failed send. |
| `openFrameChatFileCount` | Computes the effective attachment count. |
| `openFrameWaitingFiles` | Selects uploaded entries awaiting readiness. |
| `overdueOpenFrameFiles` | Finds waiting files beyond a timeout. |
| `countOpenFrameStatusFailure` | Applies the three-read status failure policy. |
| `openFrameReadyAttachments` | Selects ready items that have server IDs. |

## Invariants And Maintenance Guidance

- Do not treat upload progress of 100 as readiness. Readiness is server-confirmed.
- Do not show `scanning` unless the server returned the scanning state.
- Preserve the local thumbnail when applying a ready status.
- Keep local tray IDs separate from server attachment IDs. The former identify UI entries, while the latter identify uploaded content.
- Exclude refused and restored-or-discarded IDs from effective chat counts.
- Do not add sent IDs to the tally before a server base count exists.
- Keep tally in-flight IDs ordered and unique because count increases consume the oldest IDs.
- Treat three consecutive status-read failures as sufficient to fail waiting files, then restart the failure counter.
- Keep transition logic pure. Upload requests, abort controllers, timers, React state, and rendering belong to the consuming hook or components.

## Integration Boundaries

The module is part of the chat attachment pipeline in OpenFrame Frontend Core. Related responsibilities are separated into neighboring utilities identified in the module tree:

- Attachment validation supplies `OpenFrameAttachmentCheck` values consumed by `stageOpenFrameChecks`.
- Attachment upload orchestration owns requests, timers, abort controllers, and calls the transition functions.
- Attachment view helpers consume ready items and tray state to produce display summaries.
- Attachment protocol types define server status, message attachment, item, and error-code contracts.

Those boundaries let the tray state machine evolve independently from UI rendering and network transport while maintaining a stable contract for the OpenFrame chat composer.

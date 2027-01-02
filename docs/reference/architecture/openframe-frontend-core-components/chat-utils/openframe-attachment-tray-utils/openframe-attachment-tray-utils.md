# Openframe Attachment Tray Utils

## Overview

The Openframe Attachment Tray Utils module is the pure-function state and accounting layer for the OpenFrame chat composer attachment tray. It converts attachment validation results into staged tray entries, applies upload and server-status transitions, tracks files waiting for capacity or server readiness, and calculates the attachment set that can be sent with a message.

The module is implemented in the OpenFrame OSS Library package and consumed by applications through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The source file is [openframe-attachment-tray.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/openframe-attachment-tray.ts).

The module deliberately does not render UI, start timers, perform network requests, or own React state. The attachment upload hook coordinates those concerns and invokes these functions for each state change. This separation makes the attachment state machine deterministic and independently testable.

## Responsibilities

The module has five primary responsibilities:

1. **Stage validated picks** into tray items and upload entries while preserving pick order.
2. **Represent upload and server-processing state**, including progress, scanning, readiness, refusals, and restored files.
3. **Manage capacity limits** for both the current message and the chat as a whole.
4. **Reconcile server counts and asynchronous send results** so attachment totals remain accurate while data is in flight.
5. **Select operational subsets**, such as waiting files, overdue files, ready attachments, and server attachment identifiers.

## Architecture Overview

```mermaid
flowchart LR
    Pick["User file pick"] --> Validation["Attachment validation"]
    Validation --> Stage["stageOpenFrameChecks"]
    Stage --> Tray["Tray items"]
    Stage --> Queue["Upload entries and queue"]
    Queue --> Upload["Upload coordinator"]
    Upload --> Server["OpenFrame attachment service"]
    Server --> Status["Server status reads"]
    Status --> Apply["applyOpenFrameServerStatus"]
    Apply --> Tray
    Limits["Message and chat limits"] --> Refill["openFrameLimitRefills"]
    Refill --> ApplyRefill["applyOpenFrameLimitRefill"]
    ApplyRefill --> Tray
    Tray --> Ready["openFrameReadyAttachments"]
    Ready --> Send["Chat message send"]
    Send --> Tally["Chat attachment tally"]
    Tally --> Limits
```

The validation, upload, and view utilities are adjacent responsibilities in the broader frontend library. This module supplies their shared tray state transitions; it does not replace validation policy, upload transport, or tile rendering.

## Attachment State Machine

A normal file progresses from a local pick through upload and server processing. A file can instead be refused locally, refused by the server, or wait for a capacity slot.

```mermaid
stateDiagram-v2
    [*] --> Uploading: accepted local check
    [*] --> Error: local refusal
    Error --> Uploading: capacity refill
    Uploading --> Scanning: server reports scan
    Uploading --> Ready: server reports ready
    Uploading --> Error: server reports failure
    Uploading --> Error: server reports blocked
    Scanning --> Ready: server reports ready
    Scanning --> Error: server reports failure
    Scanning --> Error: server reports blocked
    Ready --> [*]: sent or removed
    Error --> [*]: removed
```

Local progress is capped below 100 percent. The final 100 percent transition belongs to the server response, which prevents the tray from presenting an upload as complete before server-side checks have finished.

## Data Model

### OpenFrameTrayEntry

`OpenFrameTrayEntry` is the upload coordinator's per-file record. It contains the browser `File`, the checked media type, the server attachment identifier once available, an optional abort controller, and the timestamp marking completion of byte upload.

The optional flags have specific meanings:

- `restored` identifies a file returned to the tray after a failed send.
- `limitRefused` identifies a file refused by the client's own message or chat capacity check and therefore eligible for a later refill.
- `uploadedAt` starts the server-readiness wait. It is not the original pick time.

A server-side limit refusal is not marked as a client waiting file. It remains refused because the server has already made the authoritative decision.

### OpenFrameAttachmentItem

The tray item is the user-facing projection of a staged file. The utility functions update its state, error code, progress, media type, thumbnail, and token estimate without mutating the input array.

The main states used by this module are:

| State | Meaning |
| --- | --- |
| `uploading` | The file is admitted and is being uploaded or awaiting the server's final response. |
| `scanning` | The server explicitly reports that a scan is running. |
| `ready` | The server accepted the file and it can be included in a message. |
| `error` | The file was refused locally or by the server. |

### OpenFrameWaitingFile

`OpenFrameWaitingFile` is a compact readiness-polling record containing the tray id, server attachment id, and `uploadedAt` timestamp. It is derived from entries whose bytes have uploaded but whose server status has not reached a final state.

### OpenFrameReadyAttachment

`OpenFrameReadyAttachment` combines the server attachment id with the current tray item. It is the bridge between tray state and message construction.

`openFrameSentAttachmentOf` converts this bridge into the durable message attachment shape. It preserves the server id, name, media type, and size, and uses the unknown media-type fallback when the item has no media type. It intentionally does not copy a local thumbnail because a local preview belongs to the composer lifetime, not the sent message.

### OpenFrameChatTally

`OpenFrameChatTally` reconciles an asynchronously refreshed server attachment count with sends initiated by the current composer:

- `base` is the most recent known server count, or `null` when no usable count exists.
- `inFlight` contains server ids from sends that may not yet be included in that count.

The tally prevents a recently sent attachment from disappearing from capacity calculations between the send and the next server refresh.

## Staging Validated Picks

`stageOpenFrameChecks` processes validation results in input order and returns an `OpenFrameStagedPick` with three coordinated outputs:

- `additions`: tray items to append to the visible tray.
- `entries`: `[id, OpenFrameTrayEntry]` pairs to merge into the upload-entry map.
- `queued`: ids that should begin uploading.

For every check, the function creates an id using the supplied `makeId` callback. Accepted files are created as `uploading` items with zero progress and an optional image preview. Rejected files are created as `error` items with their validation error.

A rejected `CHAT_LIMIT` or `MESSAGE_LIMIT` result is special when a media type is available. Its entry retains enough information to retry after capacity is freed, and its item can later be moved back to `uploading`. Other local refusals are terminal until the user removes or replaces the item.

```mermaid
flowchart TD
    Check["Validated pick result"] --> Accepted{{"Accepted?"}}
    Accepted -->|"Yes"| Uploading["Create uploading item"]
    Uploading --> Preview["Create optional image preview"]
    Preview --> Queue["Add id to upload queue"]
    Accepted -->|"No"| Limit{{"Message or chat limit?"}}
    Limit -->|"Yes and media type exists"| Waiting["Create waiting limit entry"]
    Waiting --> Refused["Add error item eligible for refill"]
    Limit -->|"No"| Terminal["Create terminal error item"]
```

## Upload Progress and Error Handling

`openFrameUploadPercent` converts a fractional upload value to a whole-number percentage using floor rounding and clamps it to 99. A server status must provide the final readiness transition.

`openFrameUploadErrorCode` preserves the error code from `OpenFrameAttachmentUploadError`. Unknown exceptions become `UPLOAD_FAILED`, giving the tray a stable error category even when the transport throws an unrelated value.

`patchOpenFrameItem` is the general immutable update primitive. `failOpenFrameItem` uses it to set `state: 'error'`, assign an error code, and clear progress. Because updates map over the complete item list, item order is preserved.

## Applying Server Status

`applyOpenFrameServerStatus` interprets server status as follows:

| Server status | Tray result |
| --- | --- |
| `ready` | Marks the item ready, clears progress, retains an existing token estimate when the new status omits one, and prefers the local thumbnail over a server thumbnail. |
| `blocked` | Refuses the item with `BLOCKED`. |
| `failed` | Refuses the item using the server error or `UPLOAD_FAILED` when no error is provided. |
| `scanning` | Marks the item scanning and applies a token estimate when present. |
| Non-final uploading status | Leaves the upload state unchanged and only applies a supplied token estimate. |
| Status without a relevant change | Returns the original array. |

The local-thumbnail preference is important: the tray can display an image immediately after picking it, while the server thumbnail may arrive later or be absent. Conversely, a server status is the authority for readiness and refusal.

`isFinalOpenFrameStatus` identifies the three terminal server states: `ready`, `blocked`, and `failed`. The polling coordinator can use it to stop polling an individual file.

## Capacity Management

### Capacity Representation

`OpenFrameFreeSlots` contains two independently derived values:

- `message`: remaining attachment capacity for the current message.
- `chat`: remaining attachment capacity for the entire chat after accounting for sent and staged files.

`isOpenFrameLimitCode` narrows an attachment error to the two capacity errors, `CHAT_LIMIT` and `MESSAGE_LIMIT`.

### Refill Selection

`openFrameLimitRefills` revisits only the ids in the waiting set and only items currently in the error state. It walks the tray in order. Each file that fits consumes one message slot and one chat slot and is returned in `fit`.

Files that still do not fit are returned in `relabel`. The assigned error follows the same priority as the initial check: if chat capacity remains but message capacity does not, the item is labelled `MESSAGE_LIMIT`; otherwise it is labelled `CHAT_LIMIT`.

`applyOpenFrameLimitRefill` applies that decision immutably:

- Fitting items return to `uploading` at zero progress.
- Their checked media type and admitted preview are restored from the `admitted` map.
- Still-blocked items receive their current capacity error.
- Unaffected items retain their existing object values.

The function returns the original array when neither `fit` nor `relabel` contains changes, which avoids unnecessary downstream updates.

## Chat Attachment Count Reconciliation

The chat count can be stale in either direction. A loaded thread may not include older pages, while a newly sent file may not yet be reflected by the server's count. The tally helpers make these cases explicit.

### Updating the Tally

`openFrameChatTallyAt` handles a new server count:

- A missing count preserves an empty tally or resets a populated tally.
- The first usable count establishes `base`.
- A lower count is treated as a different or reset dialog and clears `inFlight`.
- A higher count consumes the oldest corresponding entries from `inFlight`.
- An unchanged count returns the same tally.

`openFrameChatTallySent` adds newly sent ids once a base count exists and de-duplicates ids already in flight. If no base count exists, the send cannot safely be associated with a future count and is ignored.

`openFrameChatTallyRestored` removes ids from `inFlight` when a failed send returns them to the tray. A later resend can then add them again.

### Calculating the Chat File Count

`openFrameChatFileCount` counts thread attachment ids after excluding `uncounted` ids. When a server tally exists, it uses the larger of:

1. The visible thread count.
2. The server base count plus still-unaccounted sends.

This avoids under-counting when the visible thread is incomplete, while excluding files that the server never accepted or that have returned to the tray.

## Polling and Timeout Support

`openFrameWaitingFiles` derives files that have both a server attachment id and an upload completion timestamp. `overdueOpenFrameFiles` returns tray ids whose wait exceeds the supplied `maxWaitMs` value. It uses a strict greater-than comparison, so a file exactly at the threshold is not overdue yet.

`countOpenFrameStatusFailure` allows two failed status reads without failing waiting files. The third consecutive failure returns `failWaiting: true` and resets the failure counter to zero, allowing the next polling cycle to start a fresh streak.

This policy prevents a transient status endpoint failure from immediately destroying otherwise valid uploads while still ensuring that polling does not wait forever.

## Selecting Files for Sending and Counting

`openFrameStagedCount` counts every non-error staged item. Error items do not consume the staged capacity used by this calculation.

`openFrameStagedAttachmentIds` extracts server attachment ids from upload entries, regardless of whether the associated visible item is ready. This is useful when reconciling server-side capacity and restored sends.

`openFrameReadyAttachments` walks visible items in tray order and selects only `ready` items whose upload entries contain a server attachment id. It therefore excludes a visually ready item whose transport metadata is incomplete and preserves the order users see in the tray.

## End-to-End Processing Flow

```mermaid
sequenceDiagram
    participant User
    participant Validator
    participant TrayUtils
    participant Uploads
    participant Server
    participant Composer

    User->>Validator: Pick files
    Validator->>TrayUtils: Validation checks
    TrayUtils-->>Uploads: Staged entries and queued ids
    Uploads->>Server: Upload bytes
    Server-->>Uploads: Progress and attachment id
    Uploads->>TrayUtils: Apply server status
    TrayUtils-->>Uploads: Updated tray items
    Server-->>Uploads: Ready, scanning, blocked, or failed
    Uploads->>TrayUtils: Select ready attachments
    TrayUtils-->>Composer: Message attachment records
    Composer->>Server: Send chat message
    Composer->>TrayUtils: Record sent ids in tally
    Server-->>Composer: Refreshed chat attachment count
    Composer->>TrayUtils: Reconcile tally
```

## Immutability and Integration Contract

All collection-transforming functions treat their inputs as read-only and return new arrays or maps when changes are needed. Several functions intentionally return the original array or tally when no change is required. Consumers should therefore replace state with the returned value rather than mutate the previous value in place.

The upload hook owns orchestration concerns that are outside this module:

- request creation and cancellation
- upload progress callbacks
- readiness polling timers
- React state storage
- removal actions and user interaction
- invoking message-send callbacks

The hook should call staging once per validated pick, apply each progress or status update through the relevant pure function, and use `openFrameReadyAttachments` only when constructing a send payload.

## Edge Cases and Invariants

- A local capacity refusal can be retried; a server capacity refusal is not placed in the refill waiting set.
- A file never reports 100 percent from `openFrameUploadPercent`; readiness supplies completion.
- `scanning` is shown only when the server explicitly reports scanning.
- A ready item without an upload entry id is not sendable through `openFrameReadyAttachments`.
- Local thumbnails survive server status updates, including the transition to ready.
- Restored files are excluded from the server tally until they are successfully sent again.
- Duplicate in-flight attachment ids are ignored by `openFrameChatTallySent`.
- A falling server count resets the tally rather than attempting to infer which other dialog changed.
- Status-read failures are tolerated up to the configured threshold of three consecutive failures.
- Tray order is preserved for staging, refill selection, and ready-message attachment selection.

## Public API Inventory

### Types

- `OpenFrameTrayEntry`
- `OpenFrameWaitingFile`
- `OpenFrameReadyAttachment`
- `OpenFrameStagedPick`
- `OpenFrameLimitCode`
- `OpenFrameFreeSlots`
- `OpenFrameLimitRefill`
- `OpenFrameChatTally`

### Constants

- `OPENFRAME_STATUS_FAILURES_ALLOWED`
- `OPENFRAME_EMPTY_CHAT_TALLY`

### Staging and Error Functions

- `stageOpenFrameChecks`
- `openFrameSentAttachmentOf`
- `openFrameUploadErrorCode`
- `openFrameUploadPercent`
- `openFrameStagedCount`
- `isOpenFrameLimitCode`
- `patchOpenFrameItem`
- `failOpenFrameItem`

### Capacity Functions

- `openFrameLimitRefills`
- `applyOpenFrameLimitRefill`

### Server Status Functions

- `isFinalOpenFrameStatus`
- `applyOpenFrameServerStatus`
- `restoredOpenFrameItems`

### Counting, Polling, and Selection Functions

- `openFrameStagedAttachmentIds`
- `openFrameChatTallyAt`
- `openFrameChatTallySent`
- `openFrameChatTallyRestored`
- `openFrameChatFileCount`
- `openFrameWaitingFiles`
- `overdueOpenFrameFiles`
- `countOpenFrameStatusFailure`
- `openFrameReadyAttachments`

## Testing Guidance

Because the module contains pure transformations, tests should assert complete input-to-output behavior rather than rendering details. Important scenarios include:

1. Accepted and rejected files remain in pick order.
2. Each local refusal maps to the correct error and only capacity errors become refill candidates.
3. Refill consumes both message and chat slots and relabels files that remain blocked.
4. Upload percentages floor fractional values and never reach 100.
5. Ready, scanning, blocked, and failed server statuses preserve or update fields as specified.
6. Local thumbnails survive server status updates.
7. Waiting files become overdue only after the timeout boundary.
8. Two status failures are tolerated and the third fails waiting files.
9. Tally updates handle first count, count rises, count falls, duplicate sends, and restored files.
10. Ready-message selection excludes items without server ids and retains tray order.

## Operational Summary

Openframe Attachment Tray Utils is the consistency boundary between local attachment intent, asynchronous upload activity, server-side attachment processing, and chat-level capacity accounting. Its core design choices are immutable transformations, explicit terminal states, conservative readiness reporting, and separate tracking for files that are staged, uploaded, ready, restored, or still uncounted by the server.

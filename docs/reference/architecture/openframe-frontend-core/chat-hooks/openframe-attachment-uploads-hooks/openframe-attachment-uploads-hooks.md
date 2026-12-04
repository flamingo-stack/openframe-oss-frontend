# Openframe Attachment Uploads Hooks

The Openframe Attachment Uploads Hooks module is the React orchestration layer for attachments selected in the OpenFrame chat composer. It takes files from selection, drop, or paste through client validation, queued upload, server-side status checks, and the ready-to-send state. It also preserves enough state to restore attachments when a message send fails.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. The source implementation is available in the [OpenFrame frontend core repository](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-openframe-attachment-uploads.ts).

## Purpose And Scope

The module exposes one hook, `useOpenFrameAttachmentUploads`, and two public TypeScript contracts:

- `UseOpenFrameAttachmentUploadsOptions` configures attachment policy, host upload operations, chat counts, and polling timing.
- `OpenFrameAttachmentUploads` exposes the current tray and imperative operations used by the composer.

The hook deliberately does not own credentials or implement a backend. The host-provided uploader supplies the upload URL and server operations. The hook coordinates that adapter with pure attachment utilities and React state.

## Architecture Overview

The hook is a boundary between composer UI state and the attachment protocol. Pure utilities calculate tray transitions, validation decisions, upload mechanics, and send-blocking state. The hook owns asynchronous sequencing, cancellation, local previews, server-count reconciliation, and the public view.

```mermaid
flowchart LR
    Intake["File Selection, Drop, Or Paste"] --> Hook["useOpenFrameAttachmentUploads"]
    Hook --> Validation["Attachment Validation"]
    Hook --> Queue["Upload Queue"]
    Queue --> Uploader["Host Uploader"]
    Uploader --> Server["Attachment Backend"]
    Server --> Poll["Status Polling"]
    Poll --> Hook
    Hook --> Tray["Attachment Tray State"]
    Tray --> Composer["OpenFrame Composer Attachments"]
    Hook --> Send["Ready Attachments For Send"]
```

### Responsibility Boundaries

| Area | Responsibility |
| --- | --- |
| `useOpenFrameAttachmentUploads` | React state, lifecycle, sequencing, cancellation, previews, counts, and public actions |
| Attachment tray utilities | Pure item transitions, staged and ready projections, restoration, and chat tally calculations |
| Attachment validation | Client-side file and capacity checks using the configured profile and current counts |
| Upload utility | Upload URL creation, byte transfer, progress reporting, completion notification, and failure mapping |
| Status polling hook | Repeated server status reads, final-status detection, and maximum-wait enforcement |
| Host uploader | Backend-specific URL creation, status reads, and optional draft deletion; credentials remain outside this module |
| Composer UI | File intake controls, tray rendering, send invocation, and send-failure restoration |

## Public API

### `UseOpenFrameAttachmentUploadsOptions`

| Option | Type | Meaning |
| --- | --- | --- |
| `profile` | `OpenFrameAttachmentProfile` | Attachment policy used during validation, such as accepted media types and limits |
| `uploader` | `OpenFrameAttachmentUploader` | Host backend adapter used to create, upload, complete, inspect, and optionally delete drafts |
| `chatAttachmentIds` | `readonly string[]` | Attachment IDs already represented by the loaded chat thread |
| `dialogAttachmentCount` | `number \| null \| undefined` | Server-side total for the chat when the loaded thread is incomplete; `null` means no count is available |
| `statusPollMs` | `number` | Poll interval; defaults to `1500` milliseconds |
| `statusMaxWaitMs` | `number` | Maximum time to wait for a ready server status; defaults to two minutes |

The hook accepts the server count separately from loaded thread IDs because a conversation may have more attachments than the client currently has in memory.

### `OpenFrameAttachmentUploads`

| Member | Behavior |
| --- | --- |
| `items` | Read-only tray entries in pick order, including uploading, scanning, ready, refused, and failed states as applicable |
| `addFiles(files)` | Serializes intake, validates the files against current counts, stages accepted files, and queues their uploads |
| `remove(id)` | Cancels and removes an item, deletes its server draft when possible, and releases its local preview |
| `ready` | Read-only ready attachments in tray order, suitable for message composition |
| `pending` | True while any file is uploading or awaiting server checks; send should remain blocked |
| `takeForSend()` | Returns ready attachments, updates the chat tally, retains recent send state, and empties the visible tray |
| `restore(sent, refused?, notice?)` | Returns attachments from a failed send to the tray and applies server refusal codes and an optional message notice |
| `clear()` | Invalidates pending intake work, cancels operations, removes tray files, and resets the notice |
| `chatFileCount` | Count of files held by the chat, combining server count, thread IDs, staged files, and failed-send files no longer counted by the server |
| `notice` | Optional server-level refusal message when no individual tile carries the reason |

## Attachment Lifecycle

An attachment passes through several layers of state. The hook does not mark a file as scanning merely because its bytes have finished uploading. It remains uploading without a percentage until the server reports a scanning status.

```mermaid
stateDiagram-v2
    [*] --> Validating
    Validating --> Refused: client check fails
    Validating --> Queued: accepted
    Queued --> Uploading: queue starts
    Uploading --> Uploading: byte progress
    Uploading --> WaitingForServer: bytes uploaded
    WaitingForServer --> Scanning: server reports scan
    WaitingForServer --> Ready: server reports ready
    Scanning --> Ready: scan passes
    Scanning --> Refused: scan blocks
    WaitingForServer --> Failed: polling timeout or error
    Uploading --> Failed: upload error
    Queued --> Removed: user removes file
    Uploading --> Removed: user removes file
    WaitingForServer --> Removed: user removes file
    Ready --> Sent: takeForSend
    Sent --> Ready: restore after failed send
    Refused --> Removed: user removes file
```

The exact server status vocabulary is supplied by the attachment protocol. The hook treats statuses classified as final as no longer requiring polling. A missing completion status also causes polling to continue until a final answer or timeout.

## File Intake And Validation

`addFiles` is intentionally serialized through an intake promise chain:

1. An empty input returns immediately.
2. The current conversation generation is captured.
3. The pick waits behind earlier picks, so a later pick counts files staged by an earlier pick.
4. The hook reads the latest profile, uploader, thread IDs, and server tally.
5. `openFrameChatFileCount` calculates files already held by the chat, while staged items are added to the message and chat counts.
6. `validateOpenFrameAttachments` checks the files against the profile and those counts.
7. Accepted files are staged with generated local IDs and image previews.
8. Each queued ID is handed to the bounded upload queue.

A validation failure in one intake operation is caught at the chain boundary, so it does not prevent later picks from being processed. If `clear` runs while validation is awaiting, the generation changes and the old result is discarded rather than added to the new conversation.

```mermaid
flowchart TD
    Pick["addFiles"] --> Serial["Wait For Earlier Intake"]
    Serial --> Generation{{"Same Conversation?"}}
    Generation -->|"No"| Drop["Discard Result"]
    Generation -->|"Yes"| Counts["Calculate Chat And Message Counts"]
    Counts --> Check["Validate Against Profile"]
    Check --> Accepted{{"Accepted?"}}
    Accepted -->|"No"| Refused["Stage Refused Items"]
    Accepted -->|"Yes"| Stage["Stage Accepted Items And Previews"]
    Stage --> Queue["Add To Bounded Queue"]
    Queue --> Upload["Start Upload"]
```

## Upload Coordination

The internal upload queue allows at most three active uploads. Additional files remain visible as uploading at zero percent until their turn begins. Each upload receives an `AbortController`; removing, clearing, unmounting, or replacing a conversation aborts work where the operation supports cancellation.

For each file, the upload callback sequence is:

1. The uploader creates or identifies a server attachment draft.
2. The entry records the server attachment ID.
3. Byte progress patches the corresponding tray item.
4. Completion clears the percentage and records the upload time.
5. An immediate server status, when returned, is applied.
6. If the status is absent or non-final, status polling is scheduled.
7. Upload errors become attachment error codes through the tray transition helpers.

The uploader is passed directly to the upload utility and is the only layer that knows how the host backend creates upload URLs or completes an upload. No credential is created or injected by this hook.

## Server Status Polling

The polling layer operates on entries that have uploaded bytes but do not yet have a final status. It uses the configured interval and maximum wait time. The hook supplies three callbacks:

- `onStatus` applies a server status to the matching tray item.
- `onFail` converts a polling failure or timeout into a refused or failed item.
- `waiting` returns the entries that still need a server answer.

When an item reaches a final status, its upload timestamp is cleared and it no longer participates in polling. Removing or clearing the tray cancels outstanding status reads because their results can no longer affect visible composer state.

## Send And Failed-Send Recovery

### Taking Files For Send

`takeForSend` only takes ready files. It then:

1. Clears any previous notice.
2. Marks the selected server IDs as sent in the chat tally.
3. Stores recent item and entry pairs in `sentFiles`.
4. Retains up to 50 sent files so a delayed send failure can restore them.
5. Empties the visible tray while preserving the retained local image URLs.
6. Returns ready attachments in tray order.

This separation lets the composer submit a message immediately without losing the local file state needed for recovery.

### Restoring A Failed Send

`restore` receives the server IDs associated with the failed message. It looks up only IDs still retained by `sentFiles`; unknown IDs and files already restored are ignored. Returned files are inserted ahead of newer tray items, preserving the original item and entry data.

A refusal map can attach an `OpenFrameAttachmentErrorCode` to individual returned files. The optional server notice is retained independently, allowing the UI to show a message-level failure even when no returned tile explains it.

If the server no longer counts a failed-send file but its row remains in the thread, the hook tracks that ID as abandoned. This prevents the file from being double-counted while still allowing it to be restored when appropriate.

## Chat Count Reconciliation

The hook combines three sources of count information:

- `chatAttachmentIds`, representing loaded thread rows;
- `dialogAttachmentCount`, representing the server's broader chat total; and
- local staged or abandoned IDs that are not yet represented consistently by the server count.

`openFrameChatTallyAt` adjusts the held tally when a newer server count arrives. `openFrameChatTallySent` and `openFrameChatTallyRestored` then account for message sends and failed sends. This protects attachment limits when multiple sends settle out of order or when only part of a conversation has been loaded.

The count used for validation is computed at intake time, not from a stale rendered snapshot. The hook keeps `itemsRef` and its entry map as synchronous references because asynchronous upload callbacks may run before React has committed the latest state.

## Cancellation And Resource Management

The module has several cleanup paths:

- `remove` aborts the item controller, removes it from the queue and polling set, deletes its draft when the uploader supports deletion, and revokes its image preview.
- `clear` increments the conversation generation, cancels active work, drops drafts, cancels status reads, and empties the tray.
- Unmount aborts active controllers and clears the entry map; the upload queue is also cleared.
- Image previews use `URL.createObjectURL` only for accepted image media types. URLs are revoked when their files leave permanently and all remaining URLs are revoked on unmount.
- Recent sent files are capped at 50; evicted entries have their previews revoked.

Draft deletion is best effort. If deletion is unavailable or fails for a restored item, the hook marks the server ID as abandoned so local chat-limit calculations do not count it as a currently held draft.

## State And Invariants

The following invariants are important when integrating or modifying the hook:

- A file cannot be returned by `ready` until the server has reported a ready final status.
- `pending` remains true while any item is still uploading or awaiting a server check.
- Upload completion does not imply readiness.
- Intake operations run in order, and each later pick sees files staged by earlier picks.
- A result created before `clear` cannot enter the new conversation.
- Removing a file stops local work and removes it from the visible tray, even if backend cleanup is asynchronous.
- Only ready files are returned by `takeForSend`.
- A failed send can restore only files retained in the recent-send window.
- A server refusal can be represented both on an individual item and as a tray-level notice.
- React rendering is never the source of truth for asynchronous callbacks; refs hold the current entries and tray snapshot.

## Integration Sequence

A composer integration normally follows this sequence:

```mermaid
sequenceDiagram
    participant User
    participant Composer
    participant Uploads as Uploads Hook
    participant Host as Host Uploader
    participant Backend

    User->>Composer: Pick or drop files
    Composer->>Uploads: addFiles(files)
    Uploads->>Uploads: Validate and stage
    Uploads->>Host: Create draft and upload bytes
    Host->>Backend: PUT bytes with progress
    Backend-->>Host: Upload completion and optional status
    Host-->>Uploads: Progress and completion callbacks
    loop Until Final Status
        Uploads->>Host: Read attachment status
        Host->>Backend: Status request
        Backend-->>Host: Uploading, scanning, ready, or refusal
        Host-->>Uploads: Status callback
    end
    Uploads-->>Composer: items, ready, pending
    Composer->>Uploads: takeForSend()
    Uploads-->>Composer: Ready attachments
    Composer->>Backend: Send message
    Backend-->>Composer: Success or refusal
    Composer->>Uploads: restore(sent, refused, notice)
```

The composer should clear the hook when switching conversations or starting a new composer context. On a failed message send, it should pass the message's attachment IDs to `restore` rather than attempting to reconstruct local entries.

## Operational Considerations

- The default three-upload concurrency limits browser and backend pressure while keeping all selected files visible.
- The default 1.5-second status interval provides responsive scan feedback without treating a completed byte transfer as immediately safe to send.
- The default two-minute maximum wait prevents an indefinitely pending composer when a backend scan or status service is unavailable.
- The hook assumes the host uploader's status and deletion operations are safe to call with the server attachment IDs it returns.
- Consumers should display item-level refusal errors and the optional `notice` separately because the server may provide one without the other.
- Because this module comes from the shared frontend-core artifact, application-specific backend behavior belongs in the host uploader adapter rather than in this hook.

## Related Implementation Areas

The hook is designed to work with the shared attachment tray, upload, validation, and status-polling utilities in the same frontend-core chat subsystem. The adjacent OpenFrame attachment preview and file-intake hooks provide complementary presentation and input behavior; they are not reimplemented here. The composer attachment tray consumes the hook's `items`, `ready`, `pending`, `chatFileCount`, and `notice` values.

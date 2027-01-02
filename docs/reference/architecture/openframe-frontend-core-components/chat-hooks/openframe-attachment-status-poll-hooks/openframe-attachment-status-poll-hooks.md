# Openframe Attachment Status Poll Hooks

The Openframe Attachment Status Poll Hooks module provides the client-side scheduler used to observe attachments after their bytes have been uploaded. It coordinates immediate and recurring server-status reads, maps server attachment identifiers back to local waiting files, reports successful status updates, and fails attachments that remain unresolved or encounter repeated read failures.

The module is implemented in the OpenFrame OSS Library and consumed at runtime by this repository's `apps/web` application through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [use-openframe-attachment-status-poll.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-openframe-attachment-status-poll.ts).

## Purpose And Scope

The Openframe Attachment Status Poll Hooks module is an internal coordination layer for attachment uploads. It does not upload file bytes and does not render UI. Instead, it manages the interval between upload completion and the point at which the server reports a usable attachment status.

Its responsibilities are to:

- Accept the current set of waiting files through a callback so removed or failed files disappear before each read.
- Schedule one asynchronous status read immediately, while coalescing same-turn scheduling requests.
- Poll all remaining waiting files together at the configured interval.
- Abort an active request and clear a pending timer when polling is cancelled.
- Report server statuses only for local files that are still waiting.
- Fail files that exceed the maximum wait duration.
- Fail all currently waiting files after the status service produces enough consecutive read failures.
- Stop scheduling work after the hook is unmounted.

The hook is deliberately focused on status observation. Upload initiation, attachment validation, upload target selection, and presentation belong to neighboring attachment functionality in the frontend library.

## Architectural Position

The hook sits behind the attachment-upload orchestration layer. The upload flow supplies a waiting-file reader and an uploader implementation, while the hook supplies two imperative controls: `schedule` and `cancelRead`.

```mermaid
flowchart LR
    UploadFlow["Attachment Upload Flow"] -->|"waiting files and callbacks"| StatusHook["useOpenFrameAttachmentStatusPoll"]
    StatusHook -->|"getStatuses"| Uploader["OpenFrameAttachmentUploader"]
    Uploader -->|"server statuses"| StatusHook
    StatusHook -->|"onStatus"| UploadFlow
    StatusHook -->|"onFail"| UploadFlow
    StatusHook -->|"server attachment identifiers"| StatusService["Attachment Status Service"]
```

The hook is provided by the OpenFrame OSS Library rather than defined in this repository's application code. The application supplies the host-specific `uploader` object and decides how status and failure callbacks update upload state.

## Public Contracts

### Openframe Attachment Status Poll Options

`OpenFrameAttachmentStatusPollOptions` configures the hook for one polling coordinator.

| Option | Type | Purpose |
| --- | --- | --- |
| `waiting` | `() => OpenFrameWaitingFile[]` | Returns the files that currently require server-status observation. It is read before every polling step. |
| `uploader` | `OpenFrameAttachmentUploader` | Host backend adapter. The hook uses its `getStatuses` method. |
| `onStatus` | `(id: string, status: OpenFrameAttachmentServerStatus) => void` | Receives a local file identifier and its corresponding server status. |
| `onFail` | `(id: string, error: OpenFrameAttachmentErrorCode) => void` | Receives a local file identifier and a failure code. This hook emits `UPLOAD_FAILED`. |
| `pollMs` | `number` | Delay before the next read while at least one file remains waiting. |
| `maxWaitMs` | `number` | Maximum permitted waiting age for each file. |

The `waiting` callback is intentionally not a static array. This allows the owning upload flow to remove a completed, cancelled, or failed file without waiting for a React render or a stale closure to be replaced.

### Openframe Attachment Status Poll Result

`OpenFrameAttachmentStatusPoll` exposes two imperative operations:

| Operation | Behavior |
| --- | --- |
| `schedule()` | Books a status read if no timer or request is already active. The read starts in a zero-delay macrotask. |
| `cancelRead()` | Aborts the active request, clears a pending timer, and resets consecutive-read failure state. |

Both operations are stable callbacks returned by the hook. `schedule` depends on the internal read callback, while `cancelRead` directly controls the timer, abort controller, and failure counter.

## Core Components

### `useOpenFrameAttachmentStatusPoll`

The hook owns four pieces of mutable coordination state:

- `timer`: the pending zero-delay or polling timer.
- `controller`: the `AbortController` for the current `getStatuses` request.
- `failures`: the number of consecutive non-aborted status-read failures.
- `mounted`: whether the hook is still mounted and allowed to schedule follow-up work.

The hook also stores the latest options in a ref. The asynchronous read therefore uses current callbacks, timing values, uploader instances, and waiting-file data without recreating the read operation on every render.

### `OpenFrameAttachmentStatusPollOptions`

This interface is the boundary between the generic polling mechanism and the host upload state machine. The polling hook does not own waiting-file storage. It asks the host for the current waiting set at each decision point and reports outcomes back through callbacks.

### `OpenFrameAttachmentStatusPoll`

This interface keeps lifecycle control with the host upload flow. The host can request polling after upload bytes are available and can stop polling when an upload is cancelled, reset, or otherwise no longer needs status observation.

## Polling Lifecycle

A polling cycle starts only when `schedule()` sees an idle coordinator. The zero-delay timer serves two purposes: it avoids invoking the asynchronous read directly from the caller and batches files that finish uploading during the same turn into one status request.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Scheduled: "schedule()"
    Scheduled --> Reading: "zero-delay timer fires"
    Reading --> Idle: "no waiting files"
    Reading --> Reading: "status read succeeds and files remain"
    Reading --> Scheduled: "poll interval expires"
    Reading --> Idle: "all files resolved or failed"
    Reading --> Idle: "cancelRead() or unmount"
    Scheduled --> Idle: "cancelRead()"
```

### Immediate Read

When the zero-delay timer fires, the hook calls the read operation. It first checks for overdue files, then obtains the current waiting set. If files remain, it sends their server attachment identifiers in one call to `uploader.getStatuses`.

This first read is intentionally immediate from the polling policy's perspective: a server may already have processed an uploaded file by the time the upload flow asks for status.

### Recurring Reads

After a successful or failed non-aborted read, the hook schedules another read only when all of the following are true:

1. The hook is still mounted.
2. No timer is already present.
3. The latest waiting-file callback returns at least one file.

The next read is scheduled after `pollMs`. All files still waiting are requested together rather than being polled independently.

### Cancellation And Unmount

`cancelRead()` performs a complete reset of polling coordination:

- Aborts the active request, if one exists.
- Clears the pending timer, if one exists.
- Removes references to the active controller and timer.
- Resets the consecutive failure count.

The unmount cleanup marks the hook as unmounted before calling `cancelRead()`. An aborted or late request can therefore return without scheduling another read.

## Status Request Data Flow

The hook maintains two identifier domains:

- The local identifier, `file.id`, used by the upload flow and callbacks.
- The server attachment identifier, `file.attachmentId`, used by `getStatuses` and returned in server status records.

A `Map` translates server identifiers back to local identifiers after the request completes.

```mermaid
flowchart TD
    Begin["Polling step begins"] --> Expiry["Find overdue waiting files"]
    Expiry --> ExpiryFail["Report UPLOAD_FAILED for overdue files"]
    ExpiryFail --> Snapshot["Read current waiting set"]
    Snapshot --> HasFiles{{"Files still waiting?"}}
    HasFiles -->|"No"| Stop["Do not issue a request"]
    HasFiles -->|"Yes"| MapIds["Map attachmentId to local id"]
    MapIds --> Request["Call uploader.getStatuses"]
    Request --> Response["Receive server statuses"]
    Response --> Match["Match each status by attachmentId"]
    Match --> Notify["Call onStatus with local id"]
    Notify --> Continue["Schedule another step if needed"]
```

Only returned statuses with a matching `attachmentId` are delivered. A status for an unknown or already removed file is ignored, preventing stale server responses from updating unrelated local state.

## Failure And Timeout Semantics

### Overdue Files

At the beginning of every read, `overdueOpenFrameFiles` is called with the current waiting set, the current time, and `maxWaitMs`. Every overdue file is reported through `onFail` with the `UPLOAD_FAILED` error code before the next waiting snapshot is taken.

Because the waiting set is re-read immediately afterward, an `onFail` callback can remove a file from the next request. The hook does not intentionally request status for a file that has just become overdue.

### Consecutive Read Failures

A non-aborted exception from `getStatuses` is treated as a read failure. The hook delegates the threshold decision to `countOpenFrameStatusFailure`:

- The returned failure count replaces the previous count.
- The count is reset to zero after a successful, non-aborted status response.
- When the helper indicates that waiting should fail, every file in the latest waiting set receives `onFail(file.id, 'UPLOAD_FAILED')`.

The count is associated with the files involved in the current polling run. It is reset when the coordinator returns to an idle state and when `cancelRead()` is called, so a later group of files does not inherit failures from an earlier group.

### Aborted Reads

Abort is not treated as a server failure. After `getStatuses` resolves or rejects, the hook checks the request signal. An aborted request returns without delivering statuses, incrementing failures, or scheduling work from that request.

## Detailed Request Sequence

```mermaid
sequenceDiagram
    participant Flow as "Attachment Upload Flow"
    participant Hook as "Status Poll Hook"
    participant API as "Uploader Adapter"
    participant Server as "Attachment Status Service"
    Flow->>Hook: "schedule()"
    Hook-->>Hook: "Book zero-delay timer"
    Hook->>Hook: "Check overdue files"
    Hook->>Hook: "Read current waiting files"
    Hook->>API: "getStatuses(server attachment IDs, signal)"
    API->>Server: "Request statuses"
    Server-->>API: "Status records or error"
    API-->>Hook: "Resolve or reject request"
    alt "Request succeeds"
        Hook->>Hook: "Reset failure count"
        Hook->>Flow: "onStatus(local ID, server status)"
        Hook-->>Hook: "Schedule next poll when needed"
    else "Request fails"
        Hook->>Hook: "Count consecutive failure"
        Hook->>Flow: "onFail(local ID, UPLOAD_FAILED) when threshold is reached"
    else "Request is aborted"
        Hook-->>Hook: "Stop without callbacks or rescheduling"
    end
```

## Timing And Concurrency Rules

The implementation prevents overlapping reads through two guards:

- `timer.current !== null` means a read is already booked.
- `controller.current !== null` means a read is currently running.

Consequently, repeated calls to `schedule()` while a timer or request exists are no-ops. This protects the status service from duplicate requests and keeps the failure counter aligned with one logical polling sequence.

The read function stores a fresh `AbortController` for each request. In its `finally` block, it clears the controller only if it is still the current controller. This identity check prevents an older request from clearing state that belongs to a newer request.

## Integration Expectations

The owning upload flow should:

1. Add a file to its waiting state after the server can be queried for attachment status.
2. Call `schedule()` after one or more files become eligible for status reads.
3. Return only currently unresolved files from `waiting()`.
4. Remove files from the waiting set when `onStatus` or `onFail` is handled.
5. Call `cancelRead()` when the upload flow is reset, cancelled, or disposed.
6. Provide a `getStatuses` implementation that accepts the server attachment identifiers and an abort signal.

The hook does not prescribe the UI representation of pending, ready, or failed attachments. Consumers should derive those states from the callbacks and their own upload state model.

## Dependency Relationships

The module directly relies on the following contracts and helpers from the OpenFrame OSS Library:

- `OpenFrameAttachmentErrorCode` from the attachment-profile protocol definitions.
- `OpenFrameAttachmentServerStatus` and `OpenFrameAttachmentUploader` from the attachment-uploader protocol definitions.
- `OpenFrameWaitingFile` from the attachment-tray utilities.
- `countOpenFrameStatusFailure` for consecutive read-failure accounting.
- `overdueOpenFrameFiles` for maximum-wait enforcement.
- React `useCallback`, `useEffect`, and `useRef` for stable callbacks, lifecycle cleanup, and mutable asynchronous state.

The repository consumes these definitions through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The module itself does not publish a separate endpoint or standalone package.

## Operational Invariants

The following invariants describe the intended behavior and are useful when changing the hook:

- At most one status request is active at a time.
- At most one timer is pending at a time.
- Every request is made from a fresh waiting-file snapshot.
- Every requested server identifier maps to one local file identifier for that request.
- Unknown server status identifiers never trigger `onStatus`.
- Aborted requests never count as failures.
- Successful, non-aborted reads clear the consecutive failure count.
- Polling cannot restart after unmount.
- Cancellation clears both scheduled and in-flight work.
- Overdue and repeated-read failures use the same public failure code: `UPLOAD_FAILED`.

## Troubleshooting Guide

### Status Reads Never Start

Check that `schedule()` is called after files enter the waiting set and that no earlier request or timer remains active. Also verify that `waiting()` returns the files expected by the upload flow.

### A File Is Not Updated

Confirm that the server status contains the same `attachmentId` that was supplied to `getStatuses`. The hook intentionally ignores records that cannot be mapped back to the request's local identifier map.

### Polling Continues After A File Finishes

The hook depends on `waiting()` to reflect current state. Remove completed or failed files from that callback's result when handling `onStatus` or `onFail`.

### Files Fail Together After Temporary Errors

The failure helper intentionally tracks consecutive non-aborted read failures. Inspect the uploader's error behavior and the configured polling interval before changing the threshold helper or failure policy.

### Cancellation Does Not Stop Server Work Immediately

`cancelRead()` aborts the client request through `AbortController`; whether the backend has already begun processing is outside this hook. The important client-side guarantees are that callbacks from an aborted read are suppressed and no follow-up poll is booked.

## Source And Ownership

The implementation is owned by the OpenFrame OSS Library and is consumed by OpenFrame OSS Frontend applications. For source-level changes, review the pinned library source linked at the beginning of this document together with the attachment upload flow that provides the hook options.

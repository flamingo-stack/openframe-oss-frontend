# Openframe Attachment Status Poll Hooks

The Openframe Attachment Status Poll Hooks module coordinates server-side status reads for files whose bytes have already been uploaded but whose final attachment state is not yet known. It is a client-side React hook from the OpenFrame frontend library and is consumed by the attachment-upload flow in applications built from this repository.

The module exposes a small scheduler rather than rendering UI. It batches files that become ready at nearly the same time, prevents overlapping status requests, converts terminal waiting failures into `UPLOAD_FAILED`, and stops all pending work when the owning attachment flow is cancelled or unmounted.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [use-openframe-attachment-status-poll.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-openframe-attachment-status-poll.ts).

The module is part of the chat attachment lifecycle. It does not upload bytes, render attachment tiles, or decide how a server status is displayed. Its responsibility begins after an attachment has entered a waiting state and ends when the attachment receives a status, fails, or is removed from the waiting set.

## Responsibilities

- Schedule an immediate status read without issuing duplicate reads.
- Read the current waiting set immediately before each request.
- Batch all currently waiting attachment server IDs into one `getStatuses` call.
- Deliver returned statuses to the host through `onStatus`.
- Detect files that have exceeded `maxWaitMs` and fail them immediately.
- Count consecutive request failures and fail all files after the shared failure policy is reached.
- Ignore aborted requests and avoid scheduling follow-up work after cancellation or unmount.
- Reset request-failure state when an idle scheduler is reused for a new group of waiting files.

## Architecture Overview

The hook is an orchestration boundary between the attachment upload flow and the host-provided uploader. The host owns the waiting-file collection and the state transitions; the hook owns timing, batching, cancellation, and failure accounting.

```mermaid
flowchart LR
    Uploads["Attachment Upload Flow"] -->|"schedule()"| Poll["Openframe Status Poll Hook"]
    Poll -->|"waiting()"| Waiting["Current Waiting Files"]
    Poll -->|"getStatuses(ids, signal)"| Uploader["OpenFrame Attachment Uploader"]
    Uploader -->|"server statuses"| Poll
    Poll -->|"onStatus(id, status)"| Uploads
    Poll -->|"onFail(id, UPLOAD_FAILED)"| Uploads
    Poll -->|"setTimeout(pollMs)"| Poll
```

The hook relies on the following supporting contracts:

- `OpenFrameWaitingFile` supplies the local attachment identifier, server attachment identifier, and upload timestamp used for batching and timeout checks.
- `OpenFrameAttachmentUploader` supplies `getStatuses`, the only uploader operation used by this hook.
- `OpenFrameAttachmentServerStatus` represents a status returned by the server.
- `OpenFrameAttachmentErrorCode` provides the failure code passed to the host. Waiting failures are always reported as `UPLOAD_FAILED`.
- `overdueOpenFrameFiles` identifies files whose waiting duration exceeds the configured maximum.
- `countOpenFrameStatusFailure` applies the shared consecutive-failure policy.

## Public API

### `useOpenFrameAttachmentStatusPoll`

```typescript
function useOpenFrameAttachmentStatusPoll(
  options: OpenFrameAttachmentStatusPollOptions,
): OpenFrameAttachmentStatusPoll
```

The hook returns two imperative controls:

| Member | Behavior |
| --- | --- |
| `schedule()` | Queues one status read unless a timer or request is already active. The read is deferred to a macrotask so multiple attachments finishing in the same turn can be combined. |
| `cancelRead()` | Aborts an in-flight request, clears a queued timer, and resets consecutive-failure accounting. |

### `OpenFrameAttachmentStatusPollOptions`

| Option | Type | Purpose |
| --- | --- | --- |
| `waiting` | `() => OpenFrameWaitingFile[]` | Returns the current waiting files. It is called before each step, so files removed or failed by another part of the flow are not retained by the poller. |
| `uploader` | `OpenFrameAttachmentUploader` | Host backend adapter. Only `getStatuses` is called. |
| `onStatus` | `(id: string, status: OpenFrameAttachmentServerStatus) => void` | Receives each returned status whose server attachment ID is still mapped to a waiting local ID. |
| `onFail` | `(id: string, error: OpenFrameAttachmentErrorCode) => void` | Receives timeout and repeated-read failures. This hook supplies `UPLOAD_FAILED`. |
| `pollMs` | `number` | Delay before the next read while at least one file remains waiting. |
| `maxWaitMs` | `number` | Maximum permitted waiting duration for an individual file. |

## Internal State And Invariants

The hook stores mutable coordination state in refs so scheduling callbacks remain stable and do not capture stale option values.

| Ref | Role | Invariant |
| --- | --- | --- |
| `latest` | Holds the newest options object. | Every asynchronous step reads current callbacks, uploader, timing, and waiting data. |
| `timer` | Tracks a queued immediate read or a delayed poll. | A non-null value means another timer is already booked. |
| `controller` | Tracks the active request's `AbortController`. | A non-null value means a status read is running and another one cannot be scheduled. |
| `failures` | Counts consecutive non-abort request failures. | A successful read resets it; cancellation resets it; reaching the shared threshold fails the current waiting set and resets the counter. |
| `mounted` | Prevents post-unmount scheduling. | Cleanup marks it false before cancelling outstanding work. |

The central scheduling invariant is that at most one timer or one request is active at a time. This prevents duplicate reads while still allowing the request completion path to book the next poll.

## Status Read Flow

Each read follows the same sequence:

1. Read the current waiting list.
2. Fail files whose `uploadedAt` is more than `maxWaitMs` in the past.
3. Read the waiting list again so newly failed files are excluded.
4. Build a map from server attachment ID to local attachment ID.
5. Call `uploader.getStatuses` with the server IDs and an abort signal.
6. Ignore the result if the request was aborted.
7. Reset consecutive failures after a successful response.
8. Dispatch each returned status only when its server ID maps to a current local ID.
9. On a non-abort error, increment the shared failure policy and potentially fail every file still waiting.
10. Clear the controller reference if it still refers to this request.
11. If mounted and files still wait, book the next read after `pollMs`.

```mermaid
flowchart TD
    Start["Read Begins"] --> Expiry["Check Overdue Files"]
    Expiry --> Refresh["Read Current Waiting Set"]
    Refresh --> HasFiles{"Files Waiting?"}
    HasFiles -->|"No"| Stop["Stop"]
    HasFiles -->|"Yes"| Request["Request Server Statuses"]
    Request --> Aborted{"Request Aborted?"}
    Aborted -->|"Yes"| Cleanup["Clear Request Reference"]
    Aborted -->|"No"| Success{"Read Succeeds?"}
    Success -->|"Yes"| Dispatch["Dispatch Matching Statuses"]
    Success -->|"No"| Count["Count Consecutive Failure"]
    Count --> Threshold{"Failure Policy Reached?"}
    Threshold -->|"Yes"| FailAll["Fail Current Waiting Files"]
    Threshold -->|"No"| Cleanup
    Dispatch --> Cleanup
    FailAll --> Cleanup
    Cleanup --> Continue{"Still Waiting And Mounted?"}
    Continue -->|"Yes"| Delay["Schedule Next Poll"]
    Continue -->|"No"| Stop
```

## Scheduling And Batching

`schedule()` is intentionally asynchronous. It places a zero-delay timer instead of calling the read function directly. This gives attachment uploads that complete in the same event-loop turn an opportunity to join one request.

The method returns without doing anything when:

- a read timer is already queued;
- a status request is already running; or
- the hook has been unmounted.

When the scheduler has been idle, `schedule()` resets `failures` before queuing the read. This is important because a previous failure count belongs to the files involved in that previous read, not to a later group of attachments.

After a successful or unsuccessful non-abort read, the hook schedules another read only when all of the following are true:

- the hook is still mounted;
- no timer has been booked by another path; and
- `waiting()` still returns at least one file.

## Identifier Mapping

The uploader works with server attachment IDs, while the host callbacks use local IDs. Before calling the uploader, the hook creates a map:

```typescript
const byServerId = new Map(
  asking.map(file => [file.attachmentId, file.id]),
);
```

Returned statuses are dispatched only when their `attachmentId` exists in this map. This protects the host from applying a late or unrelated server response to an attachment that is no longer part of the current waiting set.

The mapping also means that the hook does not assume the server returns statuses in request order. Each response is matched by identifier rather than array position.

## Failure Handling

### Per-File Timeout

Timeout evaluation happens at the beginning of every read. `overdueOpenFrameFiles` compares the current time with each file's `uploadedAt` value. Files whose elapsed wait is greater than `maxWaitMs` receive `onFail(file.id, 'UPLOAD_FAILED')` before the next server request is assembled.

The waiting list is then obtained again. Consequently, a file removed by the timeout callback is not included in the request that follows.

### Repeated Status-Read Failures

A rejected `getStatuses` call is treated as a transient read failure unless its request was aborted. The hook delegates the counter transition to `countOpenFrameStatusFailure`. That helper increments the consecutive count until the configured shared threshold is reached; at the threshold it returns `failWaiting: true` and resets the count.

When the threshold is reached, every file returned by the latest `waiting()` call receives `UPLOAD_FAILED`. The policy is group-oriented: one request failure affects the current waiting group, rather than only the file that might have caused the request to fail.

The exact threshold is owned by the attachment-tray utility and is intentionally not duplicated in this hook. This keeps timeout and retry policy centralized.

### Aborted Reads

Abort is not treated as an upload failure. Both the resolved-response path and the rejected-error path check `current.signal.aborted` and return without dispatching statuses or incrementing the failure count.

## Cancellation And Unmounting

`cancelRead()` performs three independent cleanup actions:

1. Aborts the active request, if one exists.
2. Clears an immediate or delayed timer, if one exists.
3. Resets the consecutive failure counter.

The effect cleanup invokes `cancelRead()` after setting `mounted` to false. The mounted guard prevents the asynchronous read continuation from creating another polling timer after the component or owning hook has gone away.

The controller is cleared conditionally in `finally`: it is set to `null` only when it still refers to the request that just completed. This avoids clearing a controller that might have been installed by a newer operation.

## Data Flow And State Transitions

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> ReadQueued: schedule()
    ReadQueued --> Reading: timer fires
    Reading --> Idle: no waiting files
    Reading --> Waiting: statuses still pending
    Reading --> Idle: all statuses handled
    Reading --> Reading: successful read with pending files
    Reading --> Failed: timeout or failure threshold
    Waiting --> ReadQueued: poll delay expires
    Failed --> Idle: host removes or resolves failed files
    Reading --> Idle: cancelRead()
    ReadQueued --> Idle: cancelRead()
    Idle --> [*]: unmount
```

The `Waiting` state is represented by the host's `waiting()` result rather than by a private collection inside the hook. This design lets uploads, removals, retries, and UI state changes remain authoritative outside the poller.

## Integration Pattern

The owning attachment-upload flow should:

1. Provide a stable uploader adapter with `getStatuses`.
2. Return the authoritative waiting files from `waiting()`.
3. Update local attachment state from `onStatus`.
4. Mark an attachment failed from `onFail`.
5. Call `schedule()` after bytes are uploaded and whenever a new file enters the waiting state.
6. Call `cancelRead()` when the upload flow is reset, abandoned, or replaced.

A conceptual integration looks like this:

```typescript
const poll = useOpenFrameAttachmentStatusPoll({
  waiting: () => waitingFiles,
  uploader,
  onStatus: (id, status) => applyServerStatus(id, status),
  onFail: (id, error) => markAttachmentFailed(id, error),
  pollMs,
  maxWaitMs,
});

// Call after an upload completes or a new file begins waiting.
poll.schedule();

// Call when the owning flow is cancelled.
poll.cancelRead();
```

The example illustrates the contract only. The host remains responsible for maintaining `waitingFiles`, implementing `applyServerStatus`, and choosing the application-specific timing values.

## Operational Considerations

- **Request volume:** batching and the `pollMs` delay bound status reads to one active request per poll cycle.
- **Stale responses:** identifier mapping and abort checks prevent most late responses from affecting current state.
- **Removed files:** `waiting()` is called repeatedly instead of being snapshotted once, so removals take effect at the next decision point.
- **Slow backends:** `maxWaitMs` provides a per-file upper bound independent of the number of polling attempts.
- **Backend outages:** consecutive read failures are shared across the current waiting group and eventually become explicit upload failures.
- **Unmount safety:** timer cleanup, abort signals, and the mounted guard prevent continued polling after ownership ends.

## Testing Focus

Tests for this module should verify behavior rather than implementation details:

- `schedule()` coalesces multiple calls into one read.
- A read sends all current server attachment IDs in one `getStatuses` call.
- Returned statuses are mapped from server IDs to local IDs.
- Unknown or stale server IDs are ignored.
- Overdue files fail before the request, and are omitted from that request.
- Successful reads reset the consecutive-failure count.
- Non-abort failures eventually fail the current waiting set at the utility-defined threshold.
- Aborted requests do not dispatch statuses or count as failures.
- `cancelRead()` clears timers, aborts requests, and allows a later group to start with a clean failure count.
- Unmount prevents a completed request from scheduling another poll.
- A completed request with no remaining waiting files does not schedule another timer.

## Summary

The Openframe Attachment Status Poll Hooks module is a lifecycle-safe polling coordinator for asynchronously processed attachments. It keeps the server-status read path centralized, batches concurrent attachment work, preserves local-to-server identity boundaries, and applies consistent timeout and repeated-failure behavior. By exposing only `schedule()` and `cancelRead()`, it leaves attachment state management to the owning upload flow while making asynchronous polling predictable and cancellable.

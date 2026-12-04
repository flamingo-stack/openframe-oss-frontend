# Openframe Attachment Upload

The Openframe Attachment Upload module provides the non-React upload pipeline used by the Openframe composer. It coordinates the lifecycle of one attachment—creating a server-side draft, uploading file bytes with progress, and completing the upload so the server can check it—and supplies a small FIFO queue for limiting concurrent uploads.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. The source file is [`openframe-attachment-upload.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/openframe-attachment-upload.ts).

## Purpose And Scope

The module deliberately contains no React state or rendering logic. It translates the host uploader's asynchronous operations into a small set of lifecycle callbacks and controls how many upload jobs may run at once.

Its responsibilities are:

- Request an upload target from the host uploader.
- Notify the caller when the server has created an attachment draft.
- Send the file to the returned upload URL with the returned headers.
- Convert transfer progress into changed whole-percent updates.
- Ask the host uploader to complete the upload and begin or obtain server checks.
- Report a normalized attachment error code without rejecting the single-file operation.
- Suppress callbacks after cancellation.
- Schedule multiple uploads in insertion order while respecting a concurrency limit.

The module does not validate attachment policy itself. Validation, presentation, server-status tracking, and UI behavior belong to neighboring chat attachment modules in the shared frontend core.

## Architecture Overview

The module has two cooperating parts: `uploadOpenFrameAttachment` implements the lifecycle for one file, while `OpenFrameUploadQueue` schedules lifecycle functions supplied by a caller.

```mermaid
flowchart LR
    Caller["Composer Orchestrator"] --> Queue["OpenFrameUploadQueue"]
    Queue --> Upload["uploadOpenFrameAttachment"]
    Upload --> Uploader["OpenFrameAttachmentUploader"]
    Upload --> Progress["putFileWithProgress"]
    Uploader --> Create["createUpload"]
    Create --> Target["Upload Target"]
    Target --> Progress
    Progress --> Complete["completeUpload"]
    Complete --> Status["Server Status"]
    Upload --> Handlers["OpenFrameUploadHandlers"]
    Handlers --> Tray["Attachment Tray State"]
```

The uploader abstraction owns host-specific server communication. The upload function owns sequencing and callback semantics. The queue is transport-agnostic: it only knows an identifier and a promise-returning `run` function.

## Core Components

### OpenFrameUploadHandlers

`OpenFrameUploadHandlers` defines the callbacks emitted for one upload:

| Callback | Payload | Meaning |
| --- | --- | --- |
| `onCreated` | `attachmentId: string` | The server created a draft attachment. The identifier can be used by the caller to associate subsequent state with the server record. |
| `onProgress` | `percent: number` | A changed whole-number upload percentage. |
| `onUploaded` | `OpenFrameAttachmentServerStatus \| undefined` | The byte transfer completed and `completeUpload` returned either a server status or no status. |
| `onFailed` | `OpenFrameAttachmentErrorCode` | The operation failed and the error was normalized into an attachment error code. |

The interface documents an important cancellation guarantee: once the supplied `AbortSignal` is aborted, no upload callback is reported by `uploadOpenFrameAttachment`.

### uploadOpenFrameAttachment

`uploadOpenFrameAttachment` has the following inputs:

- `file`: The browser `File` to transfer.
- `mediaType`: The media type supplied to the host when creating the upload.
- `uploader`: An `OpenFrameAttachmentUploader` that provides `createUpload` and `completeUpload`.
- `signal`: The cancellation signal shared by the operation.
- `handlers`: The callback set described above.

It returns `Promise<void>` and is designed not to reject for normal upload failures. Instead, failures are sent to `onFailed`. Aborted operations return quietly.

### OpenFrameUploadQueue

`OpenFrameUploadQueue` limits the number of jobs executing concurrently. Its constructor accepts `limit`, and each queued item consists of an application-defined string `id` and a promise-returning `run` function.

The queue exposes three operations:

- `add(id, run)`: Appends a job and immediately fills any available slot.
- `remove(id)`: Removes matching jobs that are still waiting. It does not cancel a job that has already started; running-job cancellation remains the responsibility of that job's `AbortSignal`.
- `clear()`: Removes all jobs that have not started.

When a running job settles, the queue decrements its running count and starts the next waiting job. Jobs are therefore started in the order they were added, subject to available capacity.

## Single-File Upload Flow

The upload lifecycle is intentionally staged. A server attachment identifier is available before bytes are sent, which allows the surrounding composer to represent a draft while the transfer is in progress.

```mermaid
sequenceDiagram
    participant Caller as Composer Orchestrator
    participant Upload as Upload Function
    participant Host as Host Uploader
    participant Storage as Upload Target
    participant Handler as Lifecycle Handlers
    Caller->>Upload: file, media type, uploader, signal
    Upload->>Host: createUpload(metadata, signal)
    Host-->>Upload: attachment id, URL, headers
    Upload->>Handler: onCreated(attachment id)
    Upload->>Storage: PUT file with headers and progress callback
    Storage-->>Upload: transfer complete
    Upload->>Host: completeUpload(attachment id, signal)
    Host-->>Upload: optional server status
    Upload->>Handler: onUploaded(status or undefined)
```

### Step 1: Create The Upload Draft

The function calls `uploader.createUpload` with an object containing:

- `name`: `file.name`
- `mediaType`: The function's `mediaType` argument
- `size`: `file.size`

The call receives the same abort signal. Its result supplies the server attachment identifier, upload URL, and upload headers. If cancellation is observed after the call completes, the function exits before invoking `onCreated`.

### Step 2: Notify The Caller

After the draft is created and cancellation has not been observed, `onCreated` receives `target.attachmentId`. This is the first lifecycle callback emitted for a successful attempt.

### Step 3: Transfer The Bytes

The function calls `putFileWithProgress` with the target URL, the original `File`, and the target headers. The transfer receives the abort signal and an internal progress callback.

The callback converts the transfer fraction with `openFrameUploadPercent`. A callback is emitted only when the resulting whole percentage differs from the last reported value. This prevents repeated renders for progress events that map to the same visible percentage.

### Step 4: Complete And Start Server Checks

After the PUT finishes, the function checks cancellation again and calls `uploader.completeUpload` with the server attachment identifier. The uploader's response is passed to `onUploaded`; a falsy response is deliberately converted to `undefined`.

The completion call represents the transition from client-side byte transfer to server-side attachment processing. The module does not poll for a final status here; status polling is handled by the surrounding attachment state machinery.

## Queue Scheduling

The queue maintains two private pieces of state:

- `waiting`: An array of `{ id, run }` entries that have not started.
- `running`: The number of jobs currently executing.

The private `pump` method starts jobs while both conditions hold:

```text
running < limit and waiting is not empty
```

Each started job increments `running`, and its `finally` handler decrements the count before pumping the next waiting job. Because `add` appends to the array and `pump` removes from its front, waiting jobs are FIFO.

```mermaid
flowchart TD
    Add["add(id, run)"] --> Waiting["Append to waiting"]
    Waiting --> Capacity{{"Slot available?"}}
    Capacity -->|"No"| Held["Remain queued"]
    Capacity -->|"Yes"| Start["Shift next job"]
    Start --> Count["Increment running"]
    Count --> Execute["Run job"]
    Execute --> Settled["Job settles"]
    Settled --> Release["Decrement running"]
    Release --> Capacity
    Remove["remove or clear"] --> Waiting
```

`remove` and `clear` affect only the waiting array. A caller that wants to stop an active transfer must abort the signal used by `uploadOpenFrameAttachment`; the queue does not own or create those signals.

## Error And Cancellation Semantics

### Failure Reporting

The single-file function wraps the create, PUT, and complete stages in one `try`/`catch`. If an exception occurs and the signal is not aborted, it is converted by `openFrameUploadErrorCode` and delivered to `onFailed`.

Consequently, callers should observe `onFailed` rather than rely on promise rejection for upload failures. The function's promise resolves after a reported failure, as well as after a successful completion or cancellation.

### Cancellation

Cancellation is checked at each externally visible boundary:

1. After `createUpload` returns, before `onCreated`.
2. After the PUT completes, before `completeUpload`.
3. After `completeUpload` returns, before `onUploaded`.
4. In the error handler, before `onFailed`.

The same signal is also passed into the uploader and byte-transfer helper. If an operation throws because it was aborted, the catch path returns without reporting a failure.

A draft may already exist when cancellation occurs. The `onCreated` contract explicitly gives the caller the server identifier so surrounding code can decide how to drop or reconcile that draft.

## Integration With Attachment State

The module is one stage in a larger attachment workflow. The surrounding attachment tray utilities provide the data shapes and status transformations used to represent waiting, uploading, ready, and failed items. The upload module itself remains focused on transport and scheduling:

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Uploading: queue starts run
    Uploading --> DraftCreated: createUpload succeeds
    DraftCreated --> Uploading: PUT begins
    Uploading --> Checking: PUT succeeds
    Checking --> Ready: completeUpload returns usable status
    Checking --> Processing: completeUpload starts server checks
    Processing --> Ready: surrounding status handling
    Uploading --> Failed: non-abort error
    Checking --> Failed: non-abort error
    Waiting --> Removed: queue removal
    Uploading --> Cancelled: signal aborted
    Checking --> Cancelled: signal aborted
    DraftCreated --> Cancelled: signal aborted
```

The `Ready`, `Processing`, and `Failed` state labels describe how the surrounding attachment model can interpret callbacks and server statuses; the upload function directly emits only `onCreated`, progress, `onUploaded`, and `onFailed`.

## Dependencies And Boundaries

| Dependency | Role |
| --- | --- |
| `OpenFrameAttachmentErrorCode` | Type used to normalize failures reported to `onFailed`. |
| `OpenFrameAttachmentServerStatus` | Type of the optional completion status passed to `onUploaded`. |
| `OpenFrameAttachmentUploader` | Host-provided create and complete operations. |
| `putFileWithProgress` | Shared byte-transfer helper that performs the PUT and reports transfer fractions. |
| `openFrameUploadPercent` | Converts a transfer fraction to a whole upload percentage. |
| `openFrameUploadErrorCode` | Converts an unknown thrown value into an attachment error code. |

All listed dependencies are imported by the shared `openframe-attachment-upload.ts` source file. Their implementation details are outside the provided component boundary, so this document describes only the contracts visible to this module.

## Operational Considerations

- Use a stable attachment identifier when calling `add`, because `remove` matches queued entries by exact string equality.
- Remove queued work before it starts when the user deletes a staged file.
- Abort the per-upload signal for work that is already running; calling `remove` cannot stop an active job.
- Treat `onCreated` as the point at which a server-side draft exists, even if the subsequent transfer later fails or is cancelled.
- Use `onProgress` as a render-friendly signal rather than expecting every underlying transfer event.
- Handle an `undefined` argument to `onUploaded`; completion can succeed without returning a server status.
- Keep the queue limit aligned with the host's desired concurrency. The queue assumes the supplied limit permits jobs to start; a non-positive limit leaves queued jobs waiting.

## Testing And Maintenance Guidance

Tests and changes should preserve the observable contracts rather than implementation details:

- Verify that create, PUT, and complete execute in order.
- Verify that the PUT receives the upload URL and headers returned by `createUpload`.
- Verify that repeated progress fractions do not produce duplicate whole-percent callbacks.
- Verify that errors are normalized through `onFailed` and do not reject the single-file promise.
- Verify that aborting before each callback boundary suppresses callbacks.
- Verify that queued jobs start FIFO and never exceed the configured limit.
- Verify that `remove` and `clear` do not claim to cancel active work.
- Verify that a settled job releases its queue slot even when its `run` promise rejects.

For implementation details and the authoritative source, see [`openframe-attachment-upload.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/openframe-attachment-upload.ts).

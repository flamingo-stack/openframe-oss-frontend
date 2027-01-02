# Put File With Progress

The Put File With Progress module provides a browser-side helper for uploading a `Blob` or `File` to a signed storage URL. It uses `XMLHttpRequest` rather than `fetch` because browser upload progress is available through the XHR upload events. The helper also standardizes request headers, cancellation, timeout handling, progress reporting, and failure messages.

The implementation is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is consumed by applications in this repository through the shared frontend utilities layer.

## Purpose and Scope

Put File With Progress is deliberately a transport-level utility. It does not create signed URLs, choose storage providers, persist attachment metadata, or render upload controls. Callers provide the destination URL, file bytes, and any storage-specific headers.

Its responsibilities are:

- Send the file bytes with an HTTP `PUT` request.
- Forward caller-provided headers without changing their values.
- Report computable upload progress as a fraction between `0` and `1`.
- Cancel immediately when the supplied `AbortSignal` is already aborted.
- Cancel an in-flight request when the signal aborts.
- Reject requests that fail through an HTTP, network, timeout, or cancellation path.
- Remove event listeners and stop the XHR after completion or failure.

## Location and Ownership

| Item | Value |
|---|---|
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source file | [`put-file-with-progress.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/put-file-with-progress.ts) |
| Exported interface | `PutFileOptions` |
| Exported function | `putFileWithProgress` |
| Runtime | Browser |
| HTTP method | `PUT` |
| Default timeout | 30 minutes |
| Return value | `Promise<void>` |

## Architecture Overview

The module sits between application-level attachment flows and a storage service represented by a signed URL. The application owns acquisition of the URL and the file. The utility owns the upload request lifecycle.

```mermaid
flowchart LR
    App["Application Attachment Flow"] -->|"URL, Blob, options"| Utility["Put File With Progress"]
    Utility -->|"XMLHttpRequest PUT"| Storage["Signed Storage URL"]
    Storage -->|"HTTP status"| Utility
    Utility -->|"Promise result or error"| App
    Utility -->|"fraction 0 to 1"| Progress["Upload Progress Consumer"]
    App -->|"AbortSignal"| Utility
```

The utility is shared by two documented application upload paths described in the source comments:

- The hub Guide uploader, which uploads to Supabase signed URLs.
- The OpenFrame attachment uploader, which uploads to tenant-specific presigned URLs.

The storage systems may require different headers, so the callers pass those headers through `PutFileOptions.headers`.

## Public API

### `PutFileOptions`

`PutFileOptions` configures the upload request.

| Property | Type | Default | Description |
|---|---|---:|---|
| `headers` | `Readonly<Record<string, string>>` | `{}` | Headers required by the signed URL or storage service. Values are sent as provided. |
| `onProgress` | `(fraction: number) => void` | Not set | Receives the browser-reported upload fraction when the event has a computable, positive total. |
| `signal` | `AbortSignal` | Not set | Cancels the upload. An already-aborted signal rejects without creating an XHR. |
| `timeoutMs` | `number` | `1,800,000` | Timeout in milliseconds. The default is 30 minutes. |

### `putFileWithProgress`

```typescript
putFileWithProgress(
  url: string,
  file: Blob,
  options?: PutFileOptions,
): Promise<void>
```

The function resolves with `undefined` when the server returns any 2xx status. It rejects for all other completion paths.

The `file` parameter accepts any `Blob`, including a browser `File`. The helper does not inspect or transform the bytes before sending them.

## Upload Lifecycle

The request is created only after the function checks whether the caller's signal is already aborted. Once the XHR exists, the function registers progress and terminal event handlers, opens a `PUT` request, applies configured headers, assigns the timeout, and sends the blob.

```mermaid
flowchart TD
    Start["Call putFileWithProgress"] --> CheckAbort{{"Signal already aborted?"}}
    CheckAbort -->|"Yes"| CancelledBeforeStart["Reject Upload cancelled"]
    CheckAbort -->|"No"| CreateXhr["Create XMLHttpRequest"]
    CreateXhr --> Register["Register progress and terminal listeners"]
    Register --> Open["Open PUT request"]
    Open --> Headers["Apply caller headers"]
    Headers --> Timeout["Set timeout"]
    Timeout --> Send["Send Blob"]
    Send --> Outcome{{"Request outcome"}}
    Outcome -->|"2xx load"| Success["Cleanup and resolve"]
    Outcome -->|"Other HTTP status"| HttpFailure["Cleanup and reject status error"]
    Outcome -->|"Network error"| NetworkFailure["Cleanup and reject network error"]
    Outcome -->|"Timeout"| TimeoutFailure["Cleanup and reject timeout error"]
    Outcome -->|"Abort"| AbortFailure["Cleanup and reject cancellation error"]
    Signal["AbortSignal abort"] -->|"xhr.abort()"| Outcome
```

### 1. Preflight Cancellation Check

If `signal.aborted` is true before the XHR is constructed, the promise rejects with:

```text
Upload cancelled
```

This avoids starting an upload that the caller has already cancelled.

### 2. XHR Setup

The function creates a new `XMLHttpRequest`, opens it with the `PUT` method, and copies each entry in `headers` to `setRequestHeader`. Header names and values are not normalized by the helper.

The upload timeout is assigned to `xhr.timeout`. The default is `30 * 60 * 1000` milliseconds, or 30 minutes.

### 3. Sending the Blob

The original `Blob` is passed directly to `xhr.send(file)`. There is no chunking, retry, encoding, compression, or client-side transformation in this module.

### 4. Successful Completion

The `load` handler treats every status from 200 through 299 as success. It performs cleanup before resolving the promise.

### 5. Failure Completion

The module rejects with a new `Error` for the following conditions:

| Condition | Error message |
|---|---|
| Non-2xx HTTP response | `Upload failed with status <status>: <response text or status text>` |
| Network failure | `Network error during upload` |
| Caller or XHR cancellation | `Upload cancelled` |
| Timeout | `Upload timed out` |

Consumers should use the error message for user-facing classification only when that is appropriate. The utility does not expose a typed error class or an error code.

## Progress Reporting

Progress is read from `xhr.upload` rather than the response stream. The handler invokes `onProgress` only when both of these conditions hold:

1. `event.lengthComputable` is true.
2. `event.total` is greater than zero.

The reported value is calculated as:

```text
fraction = event.loaded / event.total
```

The browser determines the event frequency and byte counts. The utility does not throttle, round, clamp, or force a final `1` callback. A caller that needs a stable visual representation should apply its own presentation policy.

```mermaid
sequenceDiagram
    participant App as Application
    participant Utility as Put File With Progress
    participant Browser as Browser XHR
    participant Store as Signed Storage

    App->>Utility: Provide URL, Blob, headers, progress callback
    Utility->>Browser: Create and configure PUT XHR
    Browser->>Store: Send file bytes
    Store-->>Browser: Upload progress available
    Browser-->>Utility: ProgressEvent loaded and total
    Utility-->>App: Callback fraction
    Store-->>Browser: HTTP response
    Browser-->>Utility: load, error, abort, or timeout
    Utility-->>App: Resolve or reject Promise
```

## Cancellation and Cleanup

Cancellation is implemented in two layers:

- The caller's `AbortSignal` is observed. When it aborts, the utility calls `xhr.abort()`.
- XHR's `abort` event rejects the promise with `Upload cancelled`.

The utility creates an internal `AbortController` solely to manage event listener lifetimes. The shared `cleanup` function:

1. Returns immediately if cleanup has already run.
2. Marks the request completed.
3. Aborts the internal listener controller, detaching all registered listeners.
4. Aborts the XHR if it has not reached `XMLHttpRequest.DONE`.

This makes cleanup idempotent and prevents finished uploads from retaining event listeners. The `isCompleted` guard also prevents competing terminal events from resolving or rejecting the same promise more than once.

## Dependency and Integration Boundaries

The module has no application-state dependency and no storage-provider dependency. Its runtime dependency is the browser's XHR implementation and abort-event support.

```mermaid
flowchart TD
    Caller["Attachment or Guide Uploader"] --> Inputs["URL, Blob, headers, signal"]
    Inputs --> PutModule["Put File With Progress"]
    PutModule --> Xhr["Browser XMLHttpRequest"]
    Xhr --> SignedUrl["Supabase or Tenant Presigned Storage"]
    PutModule --> ProgressCallback["Caller Progress State"]
    PutModule --> Promise["Caller Completion Handling"]
```

The boundary is important: a signed URL is treated as opaque. The utility does not know whether the destination is Supabase, tenant storage, or another compatible service. Correct headers and URL validity remain the responsibility of the caller that obtained the signed URL.

## Usage Pattern

A typical caller supplies a `File`, the signed destination, storage-specific headers, an abort signal, and a progress callback.

```typescript
const controller = new AbortController();

await putFileWithProgress(signedUploadUrl, selectedFile, {
  headers: {
    'Content-Type': selectedFile.type,
  },
  onProgress: (fraction) => {
    setUploadProgress(fraction);
  },
  signal: controller.signal,
});
```

To cancel an in-flight upload, the caller aborts its controller:

```typescript
controller.abort();
```

The resulting promise rejects with `Upload cancelled`.

## Operational Considerations

### Signed URL Headers

Storage providers can require headers to match the values used when the signed URL was created. Callers should pass those headers exactly as required by the provider. The module does not infer a content type or add authorization headers automatically.

### Timeout Selection

The default 30-minute timeout is intended to accommodate large uploads and slow connections. A caller can provide a shorter or longer `timeoutMs` value when its workflow has a different service-level expectation.

### Network and HTTP Errors

A reachable server can still return a non-2xx status, which is handled separately from a browser-level network error. Callers should treat both as unsuccessful uploads and should avoid assuming that a resolved promise means metadata has also been persisted elsewhere.

### Retries

There is no retry behavior. Retrying requires the caller to decide whether the signed URL remains valid and whether a new URL must be requested.

### Browser Support

The helper requires browser APIs for `XMLHttpRequest`, upload progress events, and abortable event listeners. It is not designed as a server-side upload primitive.

## Process Summary

```mermaid
stateDiagram-v2
    [*] --> Preflight
    Preflight --> Cancelled: signal already aborted
    Preflight --> Configuring: signal active
    Configuring --> Uploading: xhr.send Blob
    Uploading --> Uploading: progress event
    Uploading --> Succeeded: 2xx load
    Uploading --> Failed: non-2xx load
    Uploading --> Failed: network error
    Uploading --> Cancelled: abort event
    Uploading --> TimedOut: timeout event
    Succeeded --> [*]
    Failed --> [*]
    Cancelled --> [*]
    TimedOut --> [*]
```

## Testing and Maintenance Notes

Changes to this module should preserve the following behavioral contract:

- An already-aborted signal must not send a request.
- Only 2xx statuses resolve the promise.
- Progress must not be reported when the browser cannot compute a positive total.
- Abort, timeout, network, and HTTP failures must reject.
- Cleanup must be safe if multiple terminal events occur close together.
- Configured headers must be forwarded without provider-specific assumptions.
- The default timeout must remain explicit and documented.

For implementation details and the authoritative source, see the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/put-file-with-progress.ts).

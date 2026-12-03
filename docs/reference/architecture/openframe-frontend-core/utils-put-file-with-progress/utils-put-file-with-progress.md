# Utils Put File With Progress

The Utils Put File With Progress module provides a browser-side helper for uploading a `Blob` to a signed URL with byte-level progress reporting, cancellation, and a bounded request lifetime. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is run by this repository's `apps/web` application.

The implementation uses `XMLHttpRequest` rather than `fetch` because browser upload progress is available through the XHR upload events. The helper is deliberately storage-agnostic: callers provide the signed URL and any headers required by the storage provider.

## Module Scope

The module contains two public symbols:

- `PutFileOptions`, the options contract for request headers, progress, cancellation, and timeout behavior.
- `putFileWithProgress`, the promise-based upload operation.

The implementation is defined in [`put-file-with-progress.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/put-file-with-progress.ts) in the OpenFrame frontend core library.

## Responsibilities

Utils Put File With Progress is responsible for:

- Sending the bytes of a `Blob` with an HTTP `PUT` request.
- Applying caller-provided headers without modifying them.
- Reporting computable upload progress as a fraction from `0` to `1`.
- Rejecting promptly when a caller-provided `AbortSignal` is already aborted or becomes aborted during transfer.
- Timing out requests after a configurable number of milliseconds.
- Resolving only for HTTP 2xx responses.
- Converting HTTP failures, network errors, timeouts, and cancellation into rejected promises.
- Detaching event listeners and stopping an unfinished XHR when the operation reaches a terminal state.

It does not create signed URLs, retry failed requests, serialize application metadata, or persist upload state.

## Architecture Overview

The module is a small adapter between an application upload workflow and the browser's XHR transport. The application owns the signed URL, file selection, headers, cancellation signal, and presentation of progress. The helper owns transport events and promise settlement.

```mermaid
flowchart LR
    Caller["Application upload workflow"] -->|"URL, Blob, options"| Helper["putFileWithProgress"]
    Helper -->|"PUT bytes"| Xhr["XMLHttpRequest"]
    Xhr -->|"Signed upload request"| Storage["Signed URL storage service"]
    Xhr -->|"Progress events"| Helper
    Helper -->|"Fraction 0 to 1"| Caller
    Caller -->|"AbortSignal"| Helper
    Helper -->|"Promise result or error"| Caller
```

## Public API

### `PutFileOptions`

`PutFileOptions` is an optional configuration object. All fields are optional.

| Field | Type | Default | Behavior |
| --- | --- | --- | --- |
| `headers` | `Readonly<Record<string, string>>` | No additional headers | Sends each entry as an XHR request header. This is where storage-specific requirements, such as a token or pinned content type, are supplied. |
| `onProgress` | `(fraction: number) => void` | No callback | Receives `loaded / total` when the browser marks the event as computable and reports a positive total. |
| `signal` | `AbortSignal` | No external cancellation | Cancels the XHR when the signal aborts. The returned promise rejects with `Upload cancelled`. |
| `timeoutMs` | `number` | `1,800,000` milliseconds, or 30 minutes | Sets the XHR timeout. A timeout rejects with `Upload timed out`. |

The `file` argument to `putFileWithProgress` is a `Blob`, so the same operation can accept a browser `File` or another blob-compatible payload.

### `putFileWithProgress`

```typescript
putFileWithProgress(
  url: string,
  file: Blob,
  options?: PutFileOptions,
): Promise<void>
```

The function returns a promise with no response body. A fulfilled promise means that the storage service returned an HTTP status in the inclusive range 200 through 299. The helper does not expose response headers or response content after a successful upload.

## Request Lifecycle

The operation follows a fixed sequence:

1. Read the options and apply the 30-minute default timeout when no timeout is supplied.
2. Reject immediately if the supplied signal is already aborted.
3. Create an `XMLHttpRequest` and an internal listener controller.
4. Register progress, load, network-error, abort, and timeout handlers.
5. Subscribe to the caller's abort signal.
6. Open a `PUT` request to the supplied URL.
7. Apply every supplied header exactly as provided.
8. Set the XHR timeout and send the `Blob`.
9. Settle the promise from the first terminal event and clean up listeners and transport state.

```mermaid
flowchart TD
    Start["Start upload"] --> Check["Signal already aborted?"]
    Check -->|"Yes"| Cancelled["Reject Upload cancelled"]
    Check -->|"No"| Create["Create XHR and listeners"]
    Create --> Configure["Open PUT, set headers, set timeout"]
    Configure --> Send["Send Blob"]
    Send --> Progress["Report computable progress"]
    Progress --> Send
    Send --> Terminal{"Terminal event"}
    Terminal -->|"2xx load"| Success["Resolve"]
    Terminal -->|"Other load"| HttpFailure["Reject HTTP failure"]
    Terminal -->|"error"| NetworkFailure["Reject network error"]
    Terminal -->|"abort"| AbortFailure["Reject Upload cancelled"]
    Terminal -->|"timeout"| TimeoutFailure["Reject Upload timed out"]
    Success --> Cleanup["Detach listeners and stop unfinished XHR"]
    HttpFailure --> Cleanup
    NetworkFailure --> Cleanup
    AbortFailure --> Cleanup
    TimeoutFailure --> Cleanup
```

## Progress Reporting

Progress is reported from the XHR upload target's `progress` event, not from download or response events. The callback is invoked only when both conditions are true:

- `event.lengthComputable` is true.
- `event.total` is greater than zero.

When those conditions hold, the callback receives `event.loaded / event.total`. The browser therefore determines the granularity and timing of updates. Callers should treat the value as a display signal rather than a guarantee that a corresponding storage-side commit has completed.

No synthetic final progress callback is added by the helper. Successful completion is represented by promise resolution.

## Cancellation and Cleanup

Cancellation has two entry points:

- If `signal.aborted` is already true before the XHR is created, the function rejects immediately.
- If the signal aborts during transfer, the signal handler calls `xhr.abort()`. The XHR abort handler then rejects the promise with `Upload cancelled`.

The helper uses an internal `AbortController` to manage all event-listener lifetimes. Its cleanup routine is guarded by an `isCompleted` flag, making cleanup idempotent across competing terminal events. Cleanup also aborts the XHR when it has not reached `XMLHttpRequest.DONE`.

This arrangement prevents a completed upload from retaining event listeners and prevents later events from attempting to settle the promise a second time.

## Error Semantics

The promise rejects with an `Error` for every unsuccessful outcome:

| Condition | Error message pattern |
| --- | --- |
| Signal was already aborted or the XHR was aborted | `Upload cancelled` |
| Response status is outside the 2xx range | `Upload failed with status <status>: <response text or status text>` |
| Browser-level network failure | `Network error during upload` |
| XHR timeout | `Upload timed out` |

HTTP status is evaluated only by the load handler. A signed URL may therefore be syntactically valid while the upload still fails because the storage service rejects the method, headers, authorization, content type, or object state.

## Dependency And Integration Boundaries

The module has no application-specific dependency graph inside the provided implementation. Its runtime boundary is the browser XHR API, while its integration boundary is the signed-upload workflow that supplies request inputs.

The source comment identifies two consumers in the broader frontend ecosystem:

- The hub Guide uploader, through `use-chat-attachments.ts`, uploads to Supabase signed URLs.
- The OpenFrame attachment uploader, through `use-openframe-attachment-uploads.ts`, uploads to tenant presigned URLs.

Both workflows provide the headers required by their respective storage systems. Utils Put File With Progress intentionally keeps those headers caller-controlled so the same transport helper can serve both workflows.

```mermaid
flowchart TD
    Hub["Hub Guide uploader"] -->|"Supabase signed URL and headers"| Upload["Utils Put File With Progress"]
    OpenFrame["OpenFrame attachment uploader"] -->|"Tenant presigned URL and headers"| Upload
    Upload -->|"PUT Blob with progress"| Provider["Storage provider"]
    Upload -->|"Progress, completion, or error"| Hub
    Upload -->|"Progress, completion, or error"| OpenFrame
```

## Configuration Guidance

### Headers

Pass only the headers required by the signed URL's storage provider. Signed URLs commonly bind request properties such as content type or authorization, so changing a required value can cause the storage service to reject the request.

### Timeout

The default 30-minute timeout accommodates large uploads and slower connections. A caller may choose a shorter timeout when the surrounding workflow has a stricter deadline. The timeout is applied to the browser XHR and is not a server-side cancellation guarantee after the request has already reached the storage service.

### Abort Signals

Use an `AbortController` owned by the surrounding workflow when a user can remove an upload, close an upload surface, navigate away, or otherwise invalidate the operation. The signal should not be reused for unrelated uploads because aborting it cancels every operation listening to it.

### Progress UI

Store the latest fraction supplied to `onProgress` and render it as a percentage or progress bar. Do not assume that every upload emits an initial zero event or a final one event; the promise lifecycle is the authoritative completion signal.

## Operational Characteristics

- **Transport:** Browser `XMLHttpRequest` with the `PUT` method.
- **Payload:** A `Blob` sent directly as the request body.
- **Authentication:** Delegated to the signed URL and caller-provided headers.
- **Success:** Any HTTP 2xx status.
- **Retries:** Not implemented; retry policy belongs to the calling workflow.
- **Response value:** None; successful completion resolves `Promise<void>`.
- **Progress unit:** A normalized fraction between zero and one when computable.
- **Default timeout:** 30 minutes.
- **Cancellation:** External `AbortSignal` plus XHR abort handling.

## Testing Considerations

Tests for integrations around Utils Put File With Progress should cover the observable promise and callback contract:

- An already-aborted signal rejects without sending a request.
- A 2xx load event resolves the promise.
- A non-2xx load event rejects and includes the status and available response detail.
- Computable progress events produce the expected normalized fraction.
- Non-computable progress events do not invoke the callback.
- Network errors, timeouts, and aborts produce their documented messages.
- Caller headers are applied before the blob is sent.
- Cleanup prevents duplicate settlement when terminal events occur close together.

Because the helper depends on browser XHR behavior, unit tests should use a controllable XHR test double rather than relying on a real storage service. Integration tests should use a valid signed-upload environment when verifying provider-specific headers and URL behavior.

## Limitations And Non-Goals

Utils Put File With Progress is intentionally narrow. It does not:

- Generate or refresh signed URLs.
- Validate file type, size, or filename.
- Chunk, resume, or deduplicate uploads.
- Retry transient failures.
- Interpret provider-specific response bodies.
- Report server-side processing after the bytes are accepted.
- Guarantee that a cancelled request has no effect after the storage service has received part of the body.

Those concerns remain with the upload workflow and its storage integration.

## Maintenance Notes

Changes to the helper should preserve the distinction between transport completion and application-level processing. In particular, maintain the 2xx success rule, the documented error messages, the computable-progress guard, and idempotent listener cleanup. Any change to headers or timeout behavior can affect signed URL validation and should be evaluated against every known uploader integration.

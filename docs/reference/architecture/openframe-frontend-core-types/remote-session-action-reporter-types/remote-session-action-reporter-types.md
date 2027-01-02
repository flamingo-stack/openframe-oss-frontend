# Remote Session Action Reporter Types

The Remote Session Action Reporter Types module defines the client-side contract and delivery mechanism for recording actions performed during a remote session. It converts session actions into API inputs, assigns a stable client event identifier to each report, serializes requests, and provides bounded retry behavior when the recording API is temporarily unavailable.

The implementation is located in [`remote-session-action-reporter.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-session-action-reporter.ts). Although this module is cataloged under the types area, its principal exported symbol is the stateful `RemoteSessionActionReporter` service; `RemoteSessionActionReporterDeps` is the injectable dependency contract used by the service and by tests.

## Purpose and Scope

Remote session action reporting is deliberately asynchronous from the console's perspective. Calling `report` does not wait for the recording API, does not expose a promise, and does not throw API errors to the caller. Instead, the reporter maintains a per-session in-memory queue and drains it in order.

The module is responsible for:

- Associating every report with the reporter's session identifier.
- Translating a `RemoteSessionAction` into a `RecordRemoteSessionActionInput` through `toActionInput`.
- Generating one `clientEventId` per accepted action.
- Sending only one request at a time for a reporter instance.
- Retrying requests that fail without receiving an answer.
- Treating non-retryable failures as final refusals.
- Bounding queued work to 100 reports during a prolonged outage.

It is not responsible for rendering remote-session controls, deciding which user action occurred, persisting reports across page reloads, or implementing the recording API itself.

## Architecture Overview

```mermaid
flowchart LR
    Console["Remote session console"] --> Reporter["RemoteSessionActionReporter"]
    Reporter --> Mapper["toActionInput"]
    Mapper --> Queue["Per-session FIFO queue"]
    Queue --> Drain["One-request-at-a-time drain"]
    Drain --> Classifier["isRetryableReportError"]
    Drain --> Api["recordRemoteSessionAction"]
    Api --> Backend["Remote session action API"]
    Drain --> Outcome["Accepted, retried, or dropped"]
```

The reporter sits between UI or session-control code and the remote session action API. The action mapping and error classification helpers come from the sibling service implementation imported by the source file. The reporter supplies ordering, queueing, retry timing, and lifecycle coordination around those helpers.

## Core Components

### `RemoteSessionActionReporterDeps`

`RemoteSessionActionReporterDeps` is the dependency-injection interface for the reporter:

| Member | Type | Role |
| --- | --- | --- |
| `send` | `(input: RecordRemoteSessionActionInput) => Promise<unknown>` | Sends one mapped action to the recording API. The default is `recordRemoteSessionAction`. |
| `newEventId` | `() => string` | Creates the client event identifier used for deduplication. The default creates a v4 UUID. |
| `now` | `() => Instant` | Supplies the event timestamp. The default converts the current `Date` using `toInstant`. |
| `sleep` | `(ms: number) => Promise<void>` | Suspends a retry attempt. The default uses a timer. |

Injecting these operations keeps transport, time, randomness, and retry waiting replaceable. Tests can therefore use deterministic identifiers and timestamps, capture inputs without making network calls, and resolve retry waits immediately.

### `QueuedReport`

`QueuedReport` is an internal queue entry. It contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `input` | `RecordRemoteSessionActionInput` | The fully mapped request that will be sent. |
| `resends` | `number` | The number of retry delays already consumed for the request. |

The original action is not stored after mapping. Keeping the mapped input unchanged is important because a resend must use the same client event identifier and event timestamp.

### `RemoteSessionActionReporter`

`RemoteSessionActionReporter` owns the queue and its drain state. It is constructed with a `sessionId` and optional dependencies. When dependencies are omitted, the implementation uses the module's default production dependencies.

Its public operation is:

| Method | Return value | Behavior |
| --- | --- | --- |
| `report(action)` | `void` | Maps and enqueues an action, starts draining asynchronously, and returns immediately. Invalid or unmappable actions are ignored. |

The class also contains the private `drain` operation. The drain loop is guarded by `draining`, so repeated calls caused by rapid reports cannot create concurrent send loops for the same reporter.

## Request Lifecycle

```mermaid
flowchart TD
    Start["report(action)"] --> Map["Map action with session ID, event ID, and timestamp"]
    Map --> Valid{{"Input exists?"}}
    Valid -->|"No"| Ignore["Return without queueing"]
    Valid -->|"Yes"| Capacity{{"Queue has 100 reports?"}}
    Capacity -->|"Yes"| Evict["Drop oldest queued report"]
    Capacity -->|"No"| Enqueue["Append report with zero resends"]
    Evict --> Enqueue
    Enqueue --> Trigger["Start drain without awaiting it"]
    Trigger --> Send["Send queue head"]
    Send --> Success{{"Request answered successfully?"}}
    Success -->|"Yes"| Remove["Remove queue head"]
    Success -->|"No"| Retryable{{"Retryable and retries remain?"}}
    Retryable -->|"Yes"| Wait["Wait 1, 3, or 10 seconds"]
    Wait --> Increment["Increment resend count"]
    Increment --> Send
    Retryable -->|"No"| Drop["Drop queue head"]
    Remove --> More{{"More queued reports?"}}
    Drop --> More
    More -->|"Yes"| Send
    More -->|"No"| Finish["Clear draining flag"]
```

### Mapping and Event Identity

`report` calls `toActionInput` with four values:

1. The reporter's `sessionId`.
2. The supplied `RemoteSessionAction`.
3. A newly generated event identifier from `newEventId`.
4. The current `Instant` from `now`.

If `toActionInput` returns no input, the action is not queueable and the method returns. Once an input is accepted, the generated identifier remains attached to the queued request for every resend. This gives the server a stable identity with which to deduplicate repeated delivery attempts.

### Queue Capacity

The queue is capped at `MAX_QUEUED = 100`. When the queue is full, `report` removes the oldest entry before appending the new one. This is a deliberate availability trade-off: a long API outage cannot cause unbounded browser memory growth, but the oldest not-yet-sent reports may be lost when capacity is exceeded.

The capacity applies to the reporter instance. There is no persistence or shared queue shown in this module, so constructing separate reporters creates separate ordering and capacity domains.

## Ordering and Concurrency

Each reporter drains its queue in FIFO order. The loop always sends `queue[0]` and removes it only after success or a final drop decision. A later action cannot overtake an earlier one while the earlier request is being retried or waiting for its retry delay.

The `draining` flag provides single-flight behavior:

1. The first `report` call starts `drain`.
2. Additional `report` calls append to the queue and invoke `drain` again.
3. The second invocation returns immediately when `draining` is already true.
4. The first loop observes the newly appended entries after it finishes the current item.
5. The `finally` block clears the flag even if an unexpected exception escapes the normal send handling.

This ordering is local to one `RemoteSessionActionReporter`. It does not coordinate reporters for different sessions.

## Retry Policy

The module retries only errors recognized by `isRetryableReportError`. It uses three resend windows:

| Resend | Delay before resend | Queue behavior |
| ---: | ---: | --- |
| 1 | 1 second | Keep the queue head and try again. |
| 2 | 3 seconds | Keep the queue head and try again. |
| 3 | 10 seconds | Keep the queue head and try again. |
| After the third resend | No further delay | Drop the report. |

A successful request removes the queue head. A non-retryable error also removes it immediately because the response is treated as a final refusal rather than a transient transport failure. The reporter does not surface either result to the caller of `report`.

```mermaid
stateDiagram-v2
    [*] --> Queued
    Queued --> Sending: drain selects queue head
    Sending --> Sent: API answers successfully
    Sending --> Refused: non-retryable error
    Sending --> Waiting: retryable error with attempts left
    Waiting --> Sending: delay expires
    Sending --> Dropped: retry limit reached
    Sent --> [*]
    Refused --> [*]
    Dropped --> [*]
```

## Default Runtime Dependencies

The default dependency object wires the reporter to the production path:

- `send` uses `recordRemoteSessionAction`.
- `newEventId` uses `uuid`.
- `now` returns an `Instant` created from the current date.
- `sleep` uses `setTimeout`.

The UUID fallback supports environments where `crypto.randomUUID` is unavailable outside a secure context. It obtains cryptographically random bytes, applies RFC 4122 version and variant bits, and formats the result as a v4 UUID. The fallback still requires `crypto.getRandomValues`.

## Data Flow and Boundaries

```mermaid
sequenceDiagram
    participant UI as Remote session console
    participant R as Action reporter
    participant M as Action mapper
    participant API as Recording API
    UI->>R: report(action)
    R->>M: toActionInput(session ID, action, event ID, timestamp)
    M-->>R: mapped input or no input
    alt input is absent
        R-->>UI: return immediately
    else input is accepted
        R->>R: enqueue and start drain
        R->>API: send(mapped input)
        alt request succeeds
            API-->>R: success
            R-->>UI: no awaited result
        else request is retryable
            API-->>R: transport failure
            R->>R: wait, then resend same input
        else request is final
            API-->>R: refusal or exhausted retries
            R->>R: drop queue head
        end
    end
```

The boundary between the console and the reporter is intentionally fire-and-forget. The boundary between the reporter and the API is promise-based and handled internally. This prevents network latency and temporary outages from blocking interactive remote-session controls.

## Integration Guidance

### Creating a Reporter

Create one reporter for the lifetime of a remote session or for the scope that must preserve that session's action ordering. Pass the session identifier at construction time. Use the default dependencies in production unless the host needs a different transport or scheduling policy.

### Reporting an Action

Call `report` at the point where a remote-session action has been accepted by the console. The caller should not await the call or rely on it to throw. The reporter handles mapping failures, transport failures, retry delays, and queue eviction internally.

### Supplying Test Dependencies

Tests should inject all four dependency functions when asserting behavior. In particular:

- Make `newEventId` return predictable values so resend identity can be asserted.
- Make `now` return a fixed `Instant` so request payloads are stable.
- Make `send` record inputs and reject with controlled errors.
- Make `sleep` resolve immediately while recording requested delays.

This allows tests to verify FIFO ordering, bounded queue behavior, retry classification, exact delay selection, and preservation of `clientEventId` without waiting for real timers.

## Failure and Data-Loss Characteristics

The reporter favors responsiveness and bounded memory over guaranteed delivery:

- An unmappable action is ignored.
- A non-retryable failure is dropped immediately.
- A retryable failure is attempted at most three additional times.
- During an outage, the queue can hold at most 100 entries.
- When capacity is exceeded, the oldest queued entry is evicted.
- The queue is in memory and is not shown to survive a page reload or process termination.

Consumers that require durable audit delivery must provide persistence or a stronger delivery mechanism outside this module. The reporter itself should be treated as a best-effort, ordered client-side buffer.

## Maintenance Considerations

Changes to the retry delays, queue capacity, event identifier generation, or error classification alter the delivery contract. When modifying these areas, preserve the following invariants:

1. A resend uses the same mapped input and `clientEventId`.
2. Reports from one reporter are sent in enqueue order.
3. Only retryable no-answer failures are retried.
4. The queue remains bounded during prolonged outages.
5. `report` remains non-blocking and non-throwing for normal reporting failures.
6. The `draining` flag is cleared when the drain loop finishes.

The authoritative implementation and import relationships are maintained in [`remote-session-action-reporter.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-session-action-reporter.ts).

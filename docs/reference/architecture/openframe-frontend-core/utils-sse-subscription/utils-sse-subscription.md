# Utils Sse Subscription

The Utils Sse Subscription module provides the shared fetch-based Server-Sent Events (SSE) transport used by OpenFrame frontend applications. It authenticates requests with headers, parses standard SSE frames, exposes transport and server-confirmed connection state, and continuously recovers from transient failures without relying on polling.

The implementation is defined in the [SSE subscription source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/sse-subscription.ts) in the `@flamingo-stack/openframe-frontend-core` library. This repository consumes that library at the pinned package URL recorded in the repository ecosystem metadata.

## Purpose And Scope

Utils Sse Subscription is a transport primitive rather than a domain-specific stream processor. It is responsible for:

- Opening an authenticated `GET` request with `Accept: text/event-stream`.
- Reading the response body as a byte stream.
- Parsing `event:` and `data:` fields from standard SSE frames.
- JSON-parsing data when possible while preserving non-JSON payloads as strings.
- Distinguishing HTTP transport state from server-confirmed Realtime subscription state.
- Handling keepalive silence, reconnect backoff, server health frames, visibility, and network changes.
- Delivering lifecycle and domain events to the caller.

It deliberately does not interpret domain payloads beyond server `status` frames. Workflow, invocation, ticket, or chat handlers remain responsible for interpreting their own events and for closing finite streams after their terminal event.

## Architectural Role

The module sits between an authenticated fetch implementation and application-level event consumers. The default fetch implementation is `embedAuthedFetch`, which can attach the bearer and embed credentials that a browser `EventSource` request cannot carry.

```mermaid
flowchart LR
    Consumer["Stream Consumer"] --> Factory["createSseSubscription"]
    Factory --> Fetch["embedAuthedFetch"]
    Fetch --> Endpoint["SSE Endpoint"]
    Endpoint --> Reader["Readable Stream Reader"]
    Reader --> Parser["SSE Frame Parser"]
    Parser --> EventCallback["onEvent Callback"]
    Parser --> Lifecycle["Lifecycle Policy"]
    Lifecycle --> StatusCallback["onStatusChange Callback"]
    Lifecycle --> ConnectedCallback["onConnectedChange Callback"]
    Lifecycle --> Fetch
```

The module is part of the shared frontend-core library and is consumed by long-lived and finite stream features, including the library's ticket live provider and host workflow or invocation stream hooks. The module tree also identifies related NATS and chat subscription utilities, but those are separate transports and are not required to use this SSE primitive.

## Core Components

### SseTransportStatus

`SseTransportStatus` is the transport-level state union:

- `connecting`: a connection attempt is in progress.
- `open`: HTTP streaming opened and a response body is available.
- `reconnecting`: a retry has been scheduled.
- `no-stream`: the server returned `204`, indicating that there is currently nothing to stream for the identity.
- `terminal`: a non-retryable response ended the attempt.
- `suspended`: the subscription was paused after the hidden-tab grace period.
- `closed`: the caller permanently stopped the subscription.

`open` does not mean the backend Realtime subscription is ready. The server must send a `status: subscribed` frame before `onConnectedChange(true)` is emitted.

### SseSubscriptionOptions

`SseSubscriptionOptions` configures the subscription:

| Option | Required | Description |
| --- | --- | --- |
| `url` | Yes | SSE endpoint URL. |
| `fetchImpl` | No | Fetch-compatible function. Defaults to `embedAuthedFetch`. |
| `onEvent` | Yes | Receives each parsed event name and payload. |
| `onStatusChange` | No | Receives transport state transitions. |
| `onConnectedChange` | No | Receives transitions for server-confirmed connectivity. |
| `pauseWhenHidden` | No | Enables hidden-tab suspension and presence-based recovery. Defaults to `false`. |
| `silenceTimeoutMs` | No | Maximum byte silence before aborting the stream. Defaults to 45 seconds. |
| `maxBackoffMs` | No | Maximum transport retry delay. Defaults to 30 seconds. |
| `initialBackoffMs` | No | Initial transport retry delay. Defaults to 1 second. |

The silence threshold should remain at least 2.5 times the server keepalive cadence. The default of 45 seconds is designed for a server keepalive of approximately 15 seconds.

### SseSubscription

`SseSubscription` returns two control methods:

- `close()`: permanently stops the subscription, aborts active work, clears timers, removes browser listeners, unsubscribes from credential changes, and suppresses later callbacks.
- `reconnectNow()`: invalidates the current connection and starts a new attempt immediately. It is a no-op after `close()`.

## Connection Lifecycle

The lifecycle has two related state machines. The transport state describes HTTP and stream mechanics; the connected state describes whether the server confirmed its own Realtime channel.

```mermaid
stateDiagram-v2
    [*] --> connecting
    connecting --> open: HTTP response with body
    connecting --> reconnecting: network error or retryable response
    connecting --> no_stream: HTTP 204
    connecting --> terminal: non-retryable response
    open --> reconnecting: stream closes, aborts, or is silent
    open --> open: keepalive bytes or parsed event
    open --> suspended: hidden grace expires
    reconnecting --> connecting: retry timer expires
    terminal --> connecting: presence retry for long-lived stream
    no_stream --> connecting: caller starts a new subscription
    suspended --> connecting: page becomes visible
    connecting --> closed: close()
    open --> closed: close()
    reconnecting --> closed: close()
    terminal --> closed: close()
    no_stream --> closed: close()
    suspended --> closed: close()
```

### Opening A Stream

`createSseSubscription` starts `connect()` immediately. Each connection attempt:

1. Stops if the subscription is closed or suspended.
2. Increments a connection generation and records the attempt time.
3. Emits `connecting` and creates an `AbortController`.
4. Calls the configured fetch function with `GET`, an explicit `Accept: text/event-stream` header, and the abort signal.
5. Ignores results from stale generations so an explicit reconnect cannot race an unwinding stream loop.

A successful response with a body emits `open`, resets transport and authentication backoff, starts the silence timer, and arms a 15-second server-subscription confirmation timer.

### Confirming Server Connectivity

The connected signal is controlled exclusively by server status events:

| Server status frame | Client behavior |
| --- | --- |
| `subscribed` | Clears confirmation and server-grace timers, then emits `connected = true`. |
| `retrying` | Emits `connected = false`, disarms the 15-second confirmation timer, and allows up to 90 seconds for server recovery. |
| `reconnect_failed` | Emits `connected = false` and schedules a deliberate 30-second client reconnect to avoid a reconnect stampede. |

Any transport transition first resets the connected signal to `false`. This prevents an old server-confirmed state from surviving a drop or a new connection attempt.

```mermaid
sequenceDiagram
    participant Consumer as Stream Consumer
    participant Client as SSE Client
    participant Server as SSE Server

    Consumer->>Client: createSseSubscription(options)
    Client->>Server: GET with Accept text/event-stream
    Server-->>Client: HTTP stream opened
    Client-->>Consumer: status open
    Client->>Client: Start 15 second confirmation timer
    Server-->>Client: event status, data subscribed
    Client-->>Consumer: connected true
    Server-->>Client: event message, data payload
    Client-->>Consumer: onEvent(message, payload)
    Server-->>Client: event status, data retrying
    Client-->>Consumer: connected false
    Client->>Client: Wait up to 90 seconds for server recovery
```

## SSE Parsing And Event Delivery

The reader accumulates decoded chunks in a buffer. Before parsing, it normalizes CRLF, LF, and bare CR line endings to LF. A trailing CR is retained between reads so a CRLF split across two chunks is handled correctly.

Frames are separated by a blank line. For each frame:

1. Comment lines beginning with `:` are ignored by the parser.
2. The event name comes from `event:` and defaults to `message`.
3. All `data:` lines are collected and joined with newline characters.
4. The joined payload is parsed with `JSON.parse` when possible.
5. If JSON parsing fails, the raw string is retained.
6. `status` frames are processed by the lifecycle policy first.
7. The frame is then forwarded to `onEvent`, including status frames.

Any bytes received from the server reset the silence timer, including comment-only keepalive frames. This is important because keepalives establish liveness even though they produce no application event.

```mermaid
flowchart TD
    Chunk["Decoded Response Chunk"] --> Normalize["Normalize Line Endings"]
    Normalize --> Buffer["Append To Buffer"]
    Buffer --> Boundary{{"Blank-Line Boundary?"}}
    Boundary -->|"No"| Buffer
    Boundary -->|"Yes"| Fields["Read event And data Fields"]
    Fields --> Comment{{"Comment Only?"}}
    Comment -->|"Yes"| Next["Discard Frame"]
    Comment -->|"No"| Json["Try JSON Parse"]
    Json --> Status{{"Event Is status?"}}
    Status -->|"Yes"| Policy["Apply Lifecycle Policy"]
    Status -->|"No"| Deliver["Call onEvent"]
    Policy --> Deliver
    Deliver --> Boundary
```

Exceptions thrown by `onEvent` and `onConnectedChange` are caught and logged, so a consumer callback cannot terminate the transport loop.

## Retry And Failure Policy

The client intentionally distinguishes retryable transport failures from terminal identity or authorization failures.

### Retryable Conditions

The following conditions use transport backoff:

- Network errors and aborted or failed stream reads.
- HTTP 408 and 429.
- HTTP 5xx responses.
- A successful stream that closes before the subscription is closed.
- A response with no readable body.
- Silence beyond `silenceTimeoutMs`.

The default delay is exponential, beginning at 1 second and capped at 30 seconds. A random jitter of up to 25% of the selected delay is added to reduce synchronized reconnects. A successful open resets the transport attempt counter.

### Non-Retryable Responses

HTTP `204` emits `no-stream` and does not start a retry loop. The caller decides when a new subscription should be attempted.

Other non-retryable 4xx responses emit `terminal`. The `x-block-layer` response header is logged when available for attribution, but it never controls the retry decision because an intermediary may remove it.

For finite streams, terminal behavior is preserved. For long-lived streams configured with `pauseWhenHidden`, selected terminal cases become self-healing as described below.

### Long-Lived Authentication Recovery

When `pauseWhenHidden` is enabled, a `401` response uses a deliberately slow retry schedule from 30 seconds up to 5 minutes with jitter. The default authenticated fetch has already attempted its own refresh, so the subscription does not immediately reconnect on every credential rotation.

A pending authentication retry can be accelerated by:

- A new credential reported by the host adapter, when the default `embedAuthedFetch` is in use.
- `online` events.
- Resuming after a hidden-tab suspension.
- An explicit `reconnectNow()` call.

Visibility and focus do not shortcut a pending 401 timer by themselves. Other terminal 4xx responses can be retried after visibility or focus returns, subject to a 30-second minimum interval since the last connection attempt.

## Visibility And Network Behavior

`pauseWhenHidden` is opt-in because finite workflow and invocation monitors must continue running in background tabs. Long-lived per-user streams should generally enable it so a hidden browser tab does not hold a server invocation indefinitely.

When enabled:

- A hidden page receives a 45-second grace period before suspension.
- Suspension aborts the active connection, clears connection timers, emits `suspended`, and keeps visibility tracking active.
- Returning to visibility cancels the grace timer or resumes a suspended subscription with a fresh connection.
- `online` forces an immediate reconnect unless the subscription is suspended.
- `focus` and visibility can retry a stalled long-lived stream, but not more frequently than every 30 seconds.
- Browser listeners and credential subscriptions are removed by `close()`.

The hidden grace period prevents rapid Cmd-Tab or window switching from repeatedly tearing down and rebuilding a connection.

## Timer And Generation Safety

The implementation uses separate timers for transport retry, silence detection, server confirmation, server recovery grace, failed-reconnect pacing, and hidden-page grace. Clearing the connection timers does not clear the hidden grace timer because visibility policy must remain active across reconnects.

A monotonically increasing generation protects against stale asynchronous loops:

1. Every `connect()` captures the current generation.
2. `reconnectNow()`, suspension, and close invalidate the previous generation before aborting it.
3. A stale reader loop cannot schedule another reconnect after its generation is invalidated.
4. This prevents duplicate concurrent connections and delayed retry timers from reopening a finished stream.

## Integration Guidance

### Long-Lived Streams

Use `pauseWhenHidden: true` for streams intended to remain available for the duration of a user session. Provide `onConnectedChange` when the UI needs to distinguish an open HTTP connection from confirmed backend availability.

### Finite Streams

Finite workflow and invocation streams should keep `pauseWhenHidden` disabled so they continue in background tabs. Their terminal event handlers must call `close()`; otherwise, the transport's intentional reconnect behavior will reopen a stream after the server closes it.

### Domain Event Handling

Consumers should treat `onEvent` as the domain boundary:

- Handle `status` events for health detail if the UI needs them, even though the transport has already applied lifecycle behavior.
- Validate or narrow event payloads in the consumer.
- Avoid assuming that `open` means the server subscription is active; use `onConnectedChange` for that distinction.
- Call `close()` when the domain lifecycle is complete.
- Use `reconnectNow()` only when an external signal requires immediate recovery.

## Operational Characteristics

| Characteristic | Behavior |
| --- | --- |
| Authentication | Fetch headers and credentials, rather than browser `EventSource` credentials. |
| Liveness | Any received byte resets the silence timer. |
| Server readiness | Confirmed only by `status: subscribed`. |
| Transport retry | Infinite, capped exponential backoff with jitter. |
| Maximum default transport delay | Approximately 30 seconds before jitter. |
| Silence timeout | 45 seconds by default. |
| Hidden-page grace | 45 seconds before suspension. |
| Server retry grace | 90 seconds after `status: retrying`. |
| Failed server reconnect delay | 30 seconds. |
| Permanent stop | `close()` prevents all future reconnects and callbacks. |

## Troubleshooting

### The Status Is `open` But Connected Is False

This is expected until the server emits `status: subscribed`. If no confirmation arrives within 15 seconds, the client hard-reconnects. Inspect the server status frames and the endpoint's Realtime subscription health.

### The Stream Reconnects During A Quiet Period

Check the server keepalive cadence and `silenceTimeoutMs`. The timeout must allow sufficient margin for network jitter. Comment keepalives count as bytes and should reset the timer even though they are not delivered to `onEvent`.

### A Finished Workflow Starts Again

The finite stream consumer likely did not call `close()` after its terminal event. The transport reconnects when the server closes a stream by design.

### A Hidden Tab Continues Holding A Connection

Confirm that `pauseWhenHidden: true` is configured. The option is intentionally disabled by default for short-lived monitors.

### A 401 Reconnects Too Aggressively

Long-lived authentication recovery is intentionally paced between 30 seconds and 5 minutes. Immediate recovery is limited to a new host credential notification, network return, visibility resume, or explicit `reconnectNow()`.

## Summary

Utils Sse Subscription is the shared, authenticated SSE lifecycle engine for OpenFrame frontend applications. Its central design decisions are authenticated fetch instead of `EventSource`, byte-based liveness, explicit server subscription confirmation, infinite self-healing transport retries, deliberate pacing around server recovery, and opt-in hidden-tab suspension. Domain consumers receive parsed events and lifecycle signals while retaining responsibility for interpreting payloads and ending finite streams.
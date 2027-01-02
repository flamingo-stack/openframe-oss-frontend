# Sse Subscription

The Sse Subscription module provides the shared, fetch-based Server-Sent Events (SSE) lifecycle primitive used by OpenFrame frontend applications. It authenticates streams through `embedAuthedFetch`, parses standard SSE frames, exposes transport and server-subscription health, and keeps long-lived connections resilient across network failures, backend outages, credential renewal, and browser visibility changes.

The implementation is defined in the [OpenFrame OSS Library `sse-subscription.ts` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/sse-subscription.ts). This repository consumes it from the pinned `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Sse Subscription exists to provide one consistent streaming policy for library and host consumers. It deliberately uses an authenticated `fetch` rather than the browser `EventSource` API because embedded applications need to attach OpenFrame bearer credentials and other adapter-provided headers.

The module is responsible for:

- Opening a `GET` request with `Accept: text/event-stream`.
- Reading `Response.body` incrementally with a stream reader.
- Parsing `event:` and `data:` fields, including multiline data fields.
- JSON-parsing data when possible while preserving non-JSON payloads as strings.
- Treating every received byte, including SSE comment keepalives, as liveness.
- Reconnecting after transport errors, stream closure, silence, HTTP 408, HTTP 429, and 5xx responses.
- Distinguishing a valid HTTP stream from a server-confirmed Realtime subscription.
- Suspending long-lived streams in hidden tabs when `pauseWhenHidden` is enabled.
- Retrying authentication and other terminal responses under the long-lived-stream policy.
- Providing permanent shutdown through `close()` and an explicit reconnect through `reconnectNow()`.

The module is not a finite retry manager. A transport connection can reconnect indefinitely until the caller closes it. Finite workflow and invocation monitors must call `close()` after their terminal event; otherwise this primitive will correctly interpret the server closing the finished stream as a reason to reconnect.

## Architecture Overview

Sse Subscription is a small orchestration layer around an authenticated fetch, the browser stream reader, and browser lifecycle signals. Domain consumers receive parsed events but do not own transport timers or reconnect races.

```mermaid
flowchart LR
    Consumer["Domain Consumer"] --> Factory["createSseSubscription"]
    Factory --> Fetch["embedAuthedFetch or Custom Fetch"]
    Fetch --> Server["SSE Endpoint"]
    Server --> Reader["Response Body Reader"]
    Reader --> Parser["Frame Parser"]
    Parser --> Consumer
    Parser --> Policy["Lifecycle Policy"]
    Policy --> Timers["Backoff and Liveness Timers"]
    Policy --> Fetch
    Browser["Visibility, Focus, and Online Signals"] --> Policy
    Credentials["Embed Credential Changes"] --> Policy
```

The source file belongs to the OpenFrame OSS Library's frontend-core utility layer. The frontend application consumes the library utility; the SSE endpoint and server-side Realtime implementation remain outside this module.

## Public API

### `createSseSubscription`

`createSseSubscription(options)` starts the connection immediately and returns an `SseSubscription` controller.

```typescript
const subscription = createSseSubscription({
  url: streamUrl,
  onEvent: (eventName, data) => {
    // Route the event to domain state or a feature handler.
  },
  onStatusChange: (status) => {
    // Render transport state when needed.
  },
  onConnectedChange: (connected) => {
    // Track confirmed server-side subscription health.
  },
  pauseWhenHidden: true,
});
```

The returned controller has two operations:

| Operation | Behavior |
| --- | --- |
| `close()` | Permanently stops the subscription, aborts the active request, clears timers, removes browser listeners, unregisters credential listeners, and emits `closed`. It is idempotent. |
| `reconnectNow()` | Invalidates the current connection and starts a fresh connection immediately. It is a no-op after `close()`. |

### `SseSubscriptionOptions`

| Option | Required | Description |
| --- | --- | --- |
| `url` | Yes | SSE endpoint URL. |
| `fetchImpl` | No | Fetch-compatible implementation. Defaults to `embedAuthedFetch`, which supplies adapter credentials and headers. |
| `onEvent` | Yes | Called for every parsed frame. The event name defaults to `message`; data is JSON-parsed when possible. Server `status` frames are also forwarded after lifecycle handling. |
| `onStatusChange` | No | Receives transport-level status transitions. Exceptions are not swallowed by this callback wrapper, so consumers should keep it defensive. |
| `onConnectedChange` | No | Receives transitions for confirmed server subscription health. It is not fired merely because HTTP transport opened. |
| `pauseWhenHidden` | No | Enables hidden-tab suspension, presence-triggered retries, online reconnects, and long-lived authentication recovery. Defaults to `false`. |
| `silenceTimeoutMs` | No | Maximum period without received bytes before abort and reconnect. Defaults to 45 seconds. |
| `maxBackoffMs` | No | Maximum transport backoff before jitter. Defaults to 30 seconds. |
| `initialBackoffMs` | No | Initial transport backoff before jitter. Defaults to 1 second. |

### `SseTransportStatus`

The transport status union is:

| Status | Meaning |
| --- | --- |
| `connecting` | A connection attempt is being opened. |
| `open` | HTTP streaming opened and a response body is available. This does not yet mean the server confirmed its Realtime subscription. |
| `reconnecting` | A retry is scheduled after a transport or retryable HTTP failure. |
| `no-stream` | The server returned HTTP 204. The caller decides when to try again. |
| `terminal` | A non-retryable response was received. With `pauseWhenHidden: false`, this is final. With it enabled, the stream may be retried by presence or credential signals. |
| `suspended` | A hidden-tab stream was paused after its grace period. It resumes when the page becomes visible. |
| `closed` | The caller permanently stopped the subscription. |

## Connection And Reconnection Lifecycle

The connection lifecycle has two independent concepts: transport availability and confirmed server subscription health.

```mermaid
stateDiagram-v2
    [*] --> connecting
    connecting --> open: HTTP response with body
    connecting --> reconnecting: Network error or retryable response
    open --> reconnecting: Silence, stream error, or server close
    open --> terminal: Non-retryable response
    connecting --> no_stream: HTTP 204
    terminal --> connecting: Presence or credential recovery
    reconnecting --> connecting: Backoff expires
    open --> suspended: Hidden grace expires
    suspended --> connecting: Page becomes visible
    connecting --> closed: close()
    open --> closed: close()
    reconnecting --> closed: close()
    terminal --> closed: close()
    no_stream --> closed: close()
    suspended --> closed: close()
```

### Connection Generation

Each connection attempt captures a generation number. Explicit reconnects increment the generation before aborting the current request. When an aborted or stale read loop unwinds, it compares its captured generation with the current value before scheduling another retry. This prevents a stale loop from racing an explicit reconnect and creating concurrent streams.

### Transport Backoff

Transport retries use capped exponential backoff with random jitter:

- Default initial delay: 1 second.
- Default maximum delay: 30 seconds.
- Each scheduled delay adds up to 25% random jitter.
- A successful HTTP stream resets the transport attempt counter.
- `reconnectNow()` resets transport backoff and starts immediately.

The jitter reduces synchronized reconnects when many browser clients lose the same upstream connection.

### Retryable Responses

The module delegates retryable-status classification to `isRetryableStatus` from the OpenFrame frontend-core fetch utilities. The documented policy retries transport failures, HTTP 408, HTTP 429, and 5xx responses.

Other 4xx responses are terminal by default. The `x-block-layer` response header is logged when available for attribution, but it never controls whether the client retries because intermediaries may remove it.

HTTP 204 has a separate meaning: the identity has no stream. The module emits `no-stream` and does not start a retry loop. The caller owns the decision about when a new attempt is appropriate.

## Server Subscription Health

An HTTP connection is considered only transport-open until the server sends a `status` frame with `status: subscribed`. The `onConnectedChange` callback reports this confirmed state and only fires when the boolean changes.

```mermaid
sequenceDiagram
    participant Consumer
    participant Client as Sse Subscription
    participant Server
    Consumer->>Client: createSseSubscription(options)
    Client->>Server: GET with Accept text/event-stream
    Server-->>Client: HTTP stream opens
    Client-->>Consumer: status open
    Server-->>Client: status retrying or subscribed
    alt subscribed
        Client-->>Consumer: connected true
        Client-->>Consumer: onEvent(status, data)
    else retrying
        Client-->>Consumer: connected false
        Client->>Client: Wait up to 90 seconds for server recovery
    else no confirmation
        Client->>Client: Reconnect after 15 seconds
    end
```

The client handles these server status values before forwarding the same frame to `onEvent`:

- `subscribed`: cancels the confirmation timer, cancels server recovery grace, and sets connected to `true`.
- `retrying`: sets connected to `false`, cancels the initial confirmation timer, and gives the server up to 90 seconds to recover its own Realtime channel.
- `reconnect_failed`: sets connected to `false` and schedules a client reconnect after a capped 30-second delay to avoid a reconnect stampede.

Any transport transition also clears the confirmed state. Consumers should therefore use `onConnectedChange` for server-confirmed health and `onStatusChange` for transport presentation.

## SSE Frame Parsing

The parser consumes complete frames separated by a blank line. It supports CRLF, LF, and bare CR line endings and holds a trailing CR when it may be the first half of a split CRLF sequence.

For each frame:

1. Comment lines beginning with `:` are ignored by the parser.
2. The last or supplied `event:` value selects the event name.
3. All `data:` lines are collected and joined with newline characters.
4. The joined payload is passed through `JSON.parse`.
5. If parsing fails, the raw string is delivered instead.
6. Server `status` frames update lifecycle state first.
7. The frame is then forwarded to `onEvent`.

A frame without any `data:` lines is ignored. Comment-only keepalives still reset the silence timer because liveness is recorded when bytes arrive, before frame parsing.

```mermaid
flowchart TD
    Bytes["Received Bytes"] --> Liveness["Reset Silence Timer"]
    Liveness --> Normalize["Normalize Line Endings"]
    Normalize --> Boundary{"Blank Frame Boundary?"}
    Boundary -->|"No"| Buffer["Keep Partial Frame"]
    Boundary -->|"Yes"| Fields["Read event and data Fields"]
    Fields --> Json{"JSON Parses?"}
    Json -->|"Yes"| Object["Deliver Parsed Value"]
    Json -->|"No"| String["Deliver Raw String"]
    Object --> Status{"Event Is status?"}
    String --> Status
    Status -->|"Yes"| Health["Update Lifecycle Health"]
    Status -->|"No"| Callback["Call onEvent"]
    Health --> Callback
```

## Liveness And Silence Detection

The default silence threshold is 45 seconds, while the server keepalive cadence is approximately 15 seconds. Every received byte resets the silence timer, including comment keepalives that are discarded during parsing. If no bytes arrive before the threshold, the active `AbortController` is aborted and the read loop schedules a normal reconnect.

Consumers should keep `silenceTimeoutMs` at least 2.5 times the server keepalive cadence. A smaller value can create false disconnects during normal network jitter and can impose the cost of another server invocation.

## Hidden-Tab And Presence Behavior

`pauseWhenHidden` is intended for long-lived per-user streams. It is opt-in because short-lived workflow and invocation monitors should continue running in background tabs.

When enabled:

- Hiding the document starts a 45-second grace timer.
- Returning to visible state during the grace period cancels suspension.
- Remaining hidden suspends the stream, aborts its request, clears connection timers, and emits `suspended`.
- Becoming visible resumes with a new connection, allowing server-pushed state to be replayed.
- The `online` event forces an immediate reconnect unless the stream is suspended.
- Focus and visibility can retry a stalled terminal stream, but not more often than once every 30 seconds after the last connect attempt.

This reduces server-side work held by dormant browser tabs while retaining automatic recovery when the user returns.

## Authentication Recovery

For the default `embedAuthedFetch` implementation, long-lived streams treat HTTP 401 specially when `pauseWhenHidden` is enabled:

- The first retry is delayed by 30 seconds.
- The delay doubles on subsequent authentication failures.
- The delay is capped at 5 minutes and includes normal scheduling behavior.
- A credential change reported by the embed authentication adapter triggers an immediate reconnect only while an authentication retry is pending.
- A routine credential rotation does not tear down a live stream.

The default authenticated fetch already refreshes and retries once. The slower follow-up timer handles sessions whose credentials cannot yet be renewed. Visibility and focus do not shortcut this timer; a new credential, `online`, resume, or explicit `reconnectNow()` can.

Custom `fetchImpl` implementations do not receive the embed credential-change subscription because the module cannot assume that they use the embed adapter.

## Error And Callback Boundaries

The module protects the event callback and connected-state callback with logging so an application handler exception does not terminate the stream's transport loop. The callback is still responsible for maintaining its own domain-level error policy.

`close()` is the ownership boundary for cleanup. It aborts any active read, clears reconnect, silence, confirmation, server-grace, failed-delay, and hidden-tab timers, removes browser listeners, and unregisters the credential listener. After closure, no further reconnect or event callbacks are produced by the subscription.

## Integration Guidance

### Long-Lived User Streams

Use `pauseWhenHidden: true` for streams that represent ongoing user or application state. Provide `onConnectedChange` when the UI needs to distinguish a live server subscription from an open HTTP response.

### Finite Workflow Or Invocation Streams

Leave `pauseWhenHidden` disabled when the stream must continue in background tabs. When the protocol emits its terminal event and the server closes the stream, call `close()` from the event handler. This is required because the transport primitive otherwise treats the close as a reconnectable transport condition.

### Status Presentation

Use `onStatusChange` for transport indicators such as connecting, reconnecting, suspended, and no-stream. Use `onConnectedChange` for the stronger meaning that the server has confirmed its Realtime subscription. Server status frames remain available through `onEvent` for feature-specific health detail.

## Operational Invariants

The following invariants are central to safe use and maintenance:

1. A transport-open state is not a confirmed subscription.
2. Any received byte is liveness, even when the byte belongs to a comment keepalive.
3. A 204 response does not create a retry loop.
4. Non-retryable 4xx responses are not retried unless the long-lived presence policy is enabled.
5. A server `retrying` status gets a bounded grace period before the client reconnects.
6. A server `reconnect_failed` status uses a deliberate 30-second delay to avoid stampedes.
7. Explicit reconnects invalidate stale read loops before aborting them.
8. `close()` is permanent and must be used for completed finite streams.
9. Silence thresholds must leave sufficient margin above the server keepalive cadence.
10. Authentication credential changes only rescue a pending long-lived 401 retry when the default authenticated fetch is in use.

## Dependency And Ownership Boundaries

The module imports two behaviors from the OpenFrame frontend-core utility layer:

- `embedAuthedFetch`: the default fetch implementation that carries embed authentication.
- `isRetryableStatus`: classification for retryable HTTP responses.
- `subscribeEmbedCredentialChange`: notification used for long-lived credential recovery.

The source is published by the OpenFrame OSS Library and consumed by this frontend application through `@flamingo-stack/openframe-frontend-core`. The module owns client-side stream lifecycle policy; the SSE endpoint owns server-side event production and Realtime recovery. Domain consumers own event interpretation and decide when a finite stream is complete.

## Source Reference

- [Sse Subscription implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/sse-subscription.ts)

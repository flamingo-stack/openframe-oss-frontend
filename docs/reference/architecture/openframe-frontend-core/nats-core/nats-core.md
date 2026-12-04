# Nats Core

The Nats Core module provides the browser- and Tauri-facing NATS client used by OpenFrame applications. It wraps the lazily loaded `nats.ws` WebSocket client with a small, typed API for connection lifecycle management, publish and request/reply messaging, ordinary subscriptions, and ordered JetStream consumption.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` artifact. The implementation source is [`src/nats/nats.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/nats/nats.ts).

## Purpose And Scope

Nats Core establishes the transport boundary between application code and NATS. Its responsibilities are to:

- Keep NATS WebSocket code out of server bundles and load it only when needed.
- Normalize connection configuration and status events.
- Offer byte, string, and JSON codecs for publishing, request/reply, and subscriptions.
- Provide cancellation and cleanup for ordinary subscriptions and JetStream consumers.
- Expose ordered JetStream replay and recovery signals so callers can reconcile live tails with persisted history.
- Prevent callback and listener failures from terminating internal asynchronous loops.

It is a transport module rather than a domain-specific protocol. Subjects, payload schemas, authorization policy, and application-level retry decisions remain with callers.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Client["NatsClient"]
    Client --> Guard["Browser Runtime Guard"]
    Client --> Loader["Lazy nats.ws Loader"]
    Loader --> Connection["NATS WebSocket Connection"]
    Connection --> Core["Core NATS Subjects"]
    Connection --> JetStream["JetStream Ordered Consumer"]
    Client --> Status["Normalized Status Events"]
    JetStream --> Replay["Replay And Catch-up Callbacks"]
```

### Runtime Boundary

`createNatsClient` can be imported safely by code that is also bundled for a Next.js server environment. The module does not import `nats.ws` at module initialization. Instead, `importNats` dynamically loads the WebSocket client when a connection or operation is used.

The first connection attempt calls `assertClientSide`. If `window` is unavailable, it throws an explicit error explaining that the client requires a browser or another runtime with WebSocket support. This makes an invalid server-side use fail at operation time without making the module itself impossible to import.

## Public API Model

### Client Factory

`createNatsClient(options)` creates an independent client instance. The factory owns:

- The current `NatsConnection`.
- A single in-flight connection promise.
- The status-event listener set.
- The status-loop abort controller.
- Optional exponential-backoff state.

The returned `NatsClient` exposes `connect`, `close`, `isConnected`, messaging methods, subscription methods, and `onStatus`.

### Connection Options

`NatsClientOptions` supports:

| Option | Purpose |
| --- | --- |
| `servers` | One NATS WebSocket URL or an array of URLs. |
| `name` | Connection name shown in NATS monitoring. |
| `token`, `user`, `pass` | Token or username/password authentication values. |
| `reconnect` | Enables or disables reconnect behavior, defaulting to enabled. |
| `maxReconnectAttempts` | Limits reconnect attempts when configured. |
| `reconnectTimeWaitMs` | Fixed reconnect delay when exponential backoff is not selected. |
| `exponentialBackoff` | Configures initial delay, cap, multiplier, and optional jitter. |
| `pingIntervalMs`, `maxPingOut` | Controls keep-alive and stale-connection detection. |
| `inboxPrefix` | Isolates request/reply inbox subjects. |
| `connectTimeoutMs` | Connection timeout, defaulting to 15 seconds. |

`mapOptionsToConnectionOptions` translates these names into `nats.ws` connection options. When exponential backoff is configured, its handler takes precedence over the fixed reconnect wait.

## Connection Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> Connecting: connect()
    Connecting --> Connected: connection succeeds
    Connecting --> Disconnected: connection fails
    Connected --> Reconnecting: reconnect signal
    Reconnecting --> Connected: reconnect succeeds
    Connected --> Disconnected: disconnect or stale connection
    Connected --> Error: status or operation error
    Reconnecting --> Error: status loop failure
    Connected --> Closing: close()
    Reconnecting --> Closing: close()
    Closing --> Closed: drain and close complete
    Error --> Closed: underlying connection closes
    Closed --> Connecting: connect()
```

### Connection Deduplication

`connect` is idempotent for an open connection. If another call is already connecting, later callers await the same `connectInFlight` promise rather than creating competing connections. Once the connection resolves, the in-flight reference is cleared.

A successful connection emits `connecting` followed by `connected`. The client then starts a status loop over `conn.status()` and maps only reachability-relevant events to the module's status vocabulary.

### Closing

`close` first detaches the current connection from the client and aborts the status loop. It then drains and closes the connection, emitting `closed` after cleanup. Draining allows buffered work to complete before the underlying transport is closed.

### Status Mapping

`NatsStatusEvent` uses the following values:

- `connecting`: a connection attempt has started.
- `connected`: the initial connection or a reconnect succeeded.
- `disconnected`: the transport disconnected or `nats.ws` reported a stale connection.
- `reconnecting`: reconnect work is being attempted.
- `closed`: the client has finished closing or the status loop observed a closed connection.
- `error`: an operation, callback, or status-loop failure was reported.

The implementation uses exact `nats.ws` enum values instead of substring matching. This avoids treating values such as stale or client-initiated reconnect events as a successful connection. A successful reconnect also resets exponential-backoff attempt state.

## Messaging Operations

```mermaid
flowchart TD
    Caller["Caller"] --> Kind{{"Operation kind?"}}
    Kind --> Publish["Publish"]
    Kind --> Request["Request and Reply"]
    Kind --> Subscribe["Subscribe"]
    Publish --> Codec["Bytes, String, or JSON Codec"]
    Request --> Codec
    Subscribe --> Codec
    Codec --> Subject["NATS Subject"]
    Subject --> Server["NATS Server"]
```

### Publishing

The client provides three fire-and-continue methods:

- `publishBytes(subject, payload, options?)`
- `publishString(subject, payload, options?)`
- `publishJson(subject, payload, options?)`

The byte method is the primitive. String and JSON methods dynamically load the appropriate `StringCodec` or `JSONCodec` and then delegate to byte publishing. Optional headers may be supplied either as a `nats.ws` header object or as a string map, which `toNatsHeaders` converts into a NATS header collection.

Publishing requires an established connection. Failures from the asynchronous codec or publish path are converted into an `error` status event because the publish methods do not return a promise.

### Request And Reply

The request methods are promise-based:

- `requestBytes` returns the raw `Msg`.
- `requestString` decodes the reply as a string.
- `requestJson` decodes the reply as the requested response type.

The default request timeout is 2 seconds and can be overridden with `timeoutMs`. JSON requests support separate request and response type parameters, allowing a caller to describe both sides of a protocol without introducing a domain-specific wrapper.

### Ordinary Subscriptions

The subscription methods are:

- `subscribeBytes(subject, onMessage, options?)`
- `subscribeString(subject, onMessage, options?)`
- `subscribeJson(subject, onMessage, options?)`

`subscribeBytes` creates the underlying subscription, applies an optional queue group, and can configure an automatic maximum message count. It consumes messages asynchronously in order and awaits each callback before reading the next message.

The returned `NatsSubscriptionHandle` contains the underlying subscription and an idempotent-style `unsubscribe` operation. Unsubscription aborts the local controller and unsubscribes the NATS subscription. The iterator's `finally` block also attempts cleanup, so callback errors and normal completion both release the subscription.

An optional `AbortSignal` stops message processing. The implementation checks the signal before invoking the next callback, then ensures the underlying subscription is unsubscribed.

## Ordered JetStream Subscriptions

`subscribeJetStreamOrdered` provides a specialized live-tail and replay mechanism backed by an ephemeral ordered consumer. It deliberately does not expose acknowledgements because ordered consumption is managed by `nats.ws`.

### Delivery Policies

`JetStreamOrderedSubscribeOptions` supports two policies:

- `new`: consume messages published after the server creates the consumer.
- `byStartSequence`: replay retained messages beginning at `optStartSeq`; an absent or zero sequence starts at the first retained message.

A caller that must not miss messages published immediately after subscription should use `byStartSequence` with a known sequence or another persisted offset. The `new` policy is intended for live-tail behavior and begins after consumer creation, which occurs before the returned subscription promise resolves.

The optional `inactiveThresholdMs` is passed to `nats.ws` in milliseconds. The wrapper intentionally does not pre-convert it to nanoseconds because `nats.ws` performs that conversion itself.

### Ordered Consumer Flow

```mermaid
sequenceDiagram
    participant App as Application
    participant Client as NatsClient
    participant JS as JetStream
    participant Store as Persisted History
    App->>Client: subscribeJetStreamOrdered(options)
    Client->>JS: Create ephemeral ordered consumer
    JS-->>Client: Consumer and pending count
    Client->>Client: Start consumer iterator
    loop Replay or live delivery
        JS-->>Client: JsMsg
        Client->>App: onMessage(msg)
    end
    Client->>App: onReplayComplete()
    Client->>App: onCaughtUp()
    JS-->>Client: Consumer recreated
    Client->>App: onRecovered()
    App->>Store: Refetch history after gap
    Store-->>App: Reconciled persisted messages
```

### Replay And Catch-up Callbacks

The callbacks have distinct meanings:

- `onReplayComplete` fires once after the initial consumer backlog is delivered or determined to be empty. It is concerned with the initial replay only.
- `onCaughtUp` fires when the consumer has drained all messages that were pending at consumer creation, and again after a recovered consumer catches up. This is the appropriate point to refetch persisted history after a detected consumer recreation.
- `onRecovered` fires when `nats.ws` rebuilds the ordered consumer after inactivity expiry, missed heartbeats, or a sequence gap. It is a recovery signal, not necessarily an error signal.

The module watches the iterator's status channel for the library's `OrderedConsumerRecreated` event. This event is not necessarily accompanied by a WebSocket disconnect, so relying only on connection status would leave a live tail unaware that messages expired while the consumer was absent.

When a consumer is recreated, `nats.ws` resumes from the last delivered sequence. Messages that aged out of the stream during the gap cannot be recovered from the tail. Callers that maintain persisted history should refetch after `onCaughtUp`, not immediately from `onRecovered`, because replay from the recreated consumer may still be arriving.

### Abort And Cleanup

The subscription accepts an `AbortSignal`. Aborting closes the active iterator and prevents further delivery. The implementation also handles an already-aborted signal both before and after the dynamic import, avoiding unnecessary consumer creation.

The returned `JetStreamSubscriptionHandle` exposes `unsubscribe()`, which triggers the same teardown path. Teardown is guarded by a `closed` flag and removes the abort listener, making repeated cleanup safe.

## Error Isolation And Cleanup Guarantees

The module treats asynchronous boundaries defensively:

- Status listeners are invoked independently; one listener failure does not prevent other listeners from receiving events.
- Message callbacks are awaited, and failures are reported as `error` status events rather than escaping the subscription loop.
- JetStream callbacks are wrapped so a failing application callback cannot stop recovery reporting.
- Recovery callbacks are invoked through `invokeCallback`, which logs callback failures and preserves the reporting loop.
- Subscription iterators and JetStream iterators are closed in cleanup paths.
- Status-loop failures are reported unless the loop was intentionally aborted.

The client does not silently reconnect a stale connection solely because it reported stale status. The status event accurately tells consumers that the tail is no longer trustworthy, while the underlying reconnect behavior remains controlled by `nats.ws` and the configured connection options.

## Integration Guidance

### Choosing An Operation

| Requirement | Recommended API |
| --- | --- |
| Fire-and-continue binary message | `publishBytes` |
| Fire-and-continue text message | `publishString` |
| Fire-and-continue structured message | `publishJson` |
| Raw request/reply response | `requestBytes` |
| Text request/reply protocol | `requestString` |
| Typed structured request/reply protocol | `requestJson` |
| Core NATS event stream | `subscribeBytes`, `subscribeString`, or `subscribeJson` |
| Replayable ordered stream or live tail | `subscribeJetStreamOrdered` |

### Recommended Lifecycle

1. Create one client for the application scope that owns the connection.
2. Register status listeners before calling `connect` when connection state must be observed from the beginning.
3. Call `connect` before publishing, requesting, or subscribing.
4. Retain subscription handles and call `unsubscribe` when a view, dialog, or feature is disposed.
5. Pass an `AbortSignal` to subscriptions that follow component or route lifetime.
6. Call `close` during application shutdown or when the owning runtime is destroyed.
7. For JetStream history, persist or otherwise track the stream sequence needed for replay and refetch persisted history after `onCaughtUp` following `onRecovered`.

### Browser And Tauri Constraints

This module is explicitly designed for WebSocket-capable browser and Tauri runtimes. NATS URLs should use WebSocket-compatible schemes such as `wss`. It is not a Node-native NATS client, and importing it does not make server-side code capable of connecting.

Authentication values and subjects should be supplied by the application configuration layer. This module does not fetch credentials, derive subjects, or enforce tenant-specific authorization.

## Maintenance Notes

The most important implementation invariants are:

- Keep the `nats.ws` import lazy so server bundles remain safe to import.
- Preserve exact event-enum mapping, especially for stale connections and reconnect signals.
- Keep `inactiveThresholdMs` in milliseconds when passing it to `nats.ws`.
- Continue observing ordered-consumer status events independently of WebSocket status.
- Treat `onRecovered` as an indication that persisted history may contain a gap, and use `onCaughtUp` as the reconciliation point.
- Preserve serialized callback handling so messages are processed in iterator order.
- Keep cleanup tolerant of already closed connections, iterators, and subscriptions.

## Dependency And Ownership

Nats Core is defined in the `openframe-oss-lib` repository and is delivered to this application through the `@flamingo-stack/openframe-frontend-core` package. Its runtime NATS implementation comes from the third-party `nats.ws` WebSocket client, loaded dynamically by the module. The module itself publishes no domain artifact from this repository and does not define a NATS server or JetStream stream.

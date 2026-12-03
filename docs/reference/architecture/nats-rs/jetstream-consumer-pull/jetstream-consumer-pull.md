# Jetstream Consumer Pull

The Jetstream Consumer Pull module provides the pull-based message consumption API for the `async_nats` JetStream client. It turns a JetStream consumer into asynchronous Rust streams that request messages on demand, enforce server-side batch limits, track pending work, monitor idle heartbeats, and expose messages for acknowledgment by the caller.

The module is implemented by the `async_nats` artifact from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/consumer/pull.rs). In this repository, it runs as part of the desktop application through the Rust application layer.

## Purpose And Scope

JetStream supports consumers that receive messages through a server-delivery subject and consumers that explicitly ask for messages. Jetstream Consumer Pull implements the second model. A client creates or obtains a pull consumer, subscribes to a private inbox, publishes a pull request to the consumer's `CONSUMER.MSG.NEXT` subject, and reads the resulting messages from the inbox.

The module supports four consumption styles:

- **Continuous streaming** through `Consumer<Config>::stream()` and `StreamBuilder`.
- **Single fetch operations** through `Consumer<Config>::fetch()` and `FetchBuilder`.
- **Explicit batches** through `Consumer<Config>::batch()` and `BatchBuilder`.
- **Ordered consumption** through `Consumer<OrderedConfig>::messages()` and `Ordered`.

All styles return `futures_util::Stream` implementations. Callers can therefore use normal asynchronous stream combinators, stop after a limit, and acknowledge each returned JetStream message when processing succeeds.

## Architectural Position

Jetstream Consumer Pull sits between the generic JetStream consumer and the NATS client transport. The generic consumer supplies stream identity, consumer identity, delivery policy, acknowledgment policy, and server limits. This module adds pull request construction, inbox subscriptions, asynchronous buffering, timeout handling, and ordered-consumer recovery.

```mermaid
flowchart LR
    App["Desktop Application"] --> Consumer["JetStream Consumer"]
    Consumer --> Pull["Jetstream Consumer Pull"]
    Pull --> Context["JetStream Context"]
    Context --> Client["NATS Client"]
    Client --> Server["NATS JetStream Server"]
    Server --> Client
    Client --> Pull
    Pull --> App
```

The module is a library component rather than an application-facing route or UI feature. Its public surface is consumed through the `async_nats::jetstream::consumer::pull` namespace and is backed by NATS subjects and inbox subscriptions.

## Core Components

### Consumer Pull Configuration

`Config` is the pull-consumer configuration that is converted to and from the generic JetStream consumer configuration. Important fields include:

- `durable_name` and `name`, which determine whether the server remembers consumer state and how the consumer is identified.
- `deliver_policy`, which determines the starting point in the stream.
- `ack_policy`, `ack_wait`, `max_deliver`, and `backoff`, which control acknowledgment and redelivery behavior.
- `filter_subject` and, when enabled, `filter_subjects`, which restrict delivered subjects.
- `max_batch`, `max_bytes`, and `max_expires`, which constrain pull request size and duration.
- `max_ack_pending`, which limits in-flight unacknowledged messages.
- `headers_only`, replay, rate, replica, memory-storage, metadata, and priority settings.

`Config::into_consumer_config` maps pull-specific configuration into the generic consumer model while ensuring that no delivery subject is configured. `Config::try_from_consumer_config` rejects a consumer with a delivery subject, because that would describe a push consumer rather than a pull consumer.

### Ordered Consumer Configuration

`OrderedConfig` is a specialized configuration for ordered pull consumption. It deliberately converts to a consumer with:

- No durable name.
- `AckPolicy::None`.
- One replica.
- Memory storage enabled.
- A single ephemeral consumer that can be recreated when sequence continuity is lost.

The conversion preserves filtering, delivery, replay, rate, metadata, headers-only, and request-limit settings. When the ordered consumer is recreated, its generated name receives an incrementing suffix and its delivery policy resumes after the last known stream sequence.

### Request Configuration

`BatchConfig` is serialized into the JSON payload sent with a pull request. It contains:

- `batch`: maximum messages requested.
- `expires`: how long the server should retain the pending request.
- `no_wait`: whether the server should immediately report that no messages are available.
- `max_bytes`: an alternative batch boundary based on payload size.
- `idle_heartbeat`: the interval for server heartbeat status messages.
- `min_pending` and `min_ack_pending`: priority-overflow thresholds.
- `group` and, on supported server features, `priority`: priority routing controls.

The server completes a request when the message count or byte limit is reached, when it expires, or when a no-wait request finds no messages.

### Stream And Batch Types

- `Stream` maintains a long-lived pull loop. It tracks pending messages and bytes, receives status messages and data, and schedules another request when the local buffer falls below half of its configured capacity.
- `Batch` represents one bounded pull request. It ends after receiving the requested messages, a timeout, a no-messages response, or a terminal error.
- `Sequence` yields a series of `Batch` values, requesting the next batch only when the previous batch has been polled.
- `Ordered` wraps a `Stream` and validates consumer and stream sequence numbers while recovering from interruptions.

### Builder Types

`StreamBuilder`, `FetchBuilder`, and `BatchBuilder` use a consuming-builder style. Each setter returns the builder, allowing request parameters to be expressed as a chain before `messages()` creates the underlying stream.

| Builder | Result | Typical Use |
| --- | --- | --- |
| `StreamBuilder` | `Stream` | Ongoing consumption with automatic replenishment |
| `FetchBuilder` | `Batch` | One no-wait fetch that ends when available messages are exhausted |
| `BatchBuilder` | `Batch` | One bounded request with a caller-selected expiry |

The builders expose message and byte limits, heartbeat intervals, expiry, and priority-group controls. `StreamBuilder` additionally provides `min_pending`, `min_ack_pending`, and optional priority controls for supported server versions.

## Request And Response Flow

Every pull operation creates or uses a NATS inbox. The request is published with the inbox as its reply subject to the consumer-specific `CONSUMER.MSG.NEXT` subject.

```mermaid
sequenceDiagram
    participant App as Application
    participant Builder as Pull Builder
    participant Client as NATS Client
    participant Server as JetStream Server
    participant Inbox as Client Inbox

    App->>Builder: Configure batch, bytes, expiry, and heartbeat
    Builder->>Client: Subscribe to private inbox
    Client-->>Inbox: Register subscription
    Builder->>Client: Publish pull request with reply inbox
    Client->>Server: CONSUMER.MSG.NEXT request
    Server-->>Inbox: Data message or status message
    Inbox-->>Builder: Poll asynchronous response
    Builder-->>App: Return JetStream message or stream error
    App->>Server: Acknowledge message when processing succeeds
```

The subject is assembled from the JetStream API prefix, stream name, and consumer name. The request body is serialized from `BatchConfig`. `Consumer::request_batch` exposes the lower-level request operation for callers that already manage an inbox.

## Continuous Stream Processing

`Consumer<Config>::messages()` is the convenience API for continuous pull consumption. It uses a 200-message request, a 30-second expiry, and a 15-second idle heartbeat by default, subject to the consumer's lower configured limits.

`Consumer::stream()` provides explicit control. When `StreamBuilder::messages()` is called, the module:

1. Clamps default batch and expiry values to `max_batch` and `max_expires`.
2. Clamps an implicit heartbeat to no more than half the expiry, satisfying the server's heartbeat rule.
3. Subscribes to a private inbox.
4. Starts a background Tokio task that schedules pull requests.
5. Returns a `Stream` that combines request results with inbox messages.

The background task wakes when the consumer needs more messages, when a pull expires, or when the client reconnects. After reconnection it refreshes consumer information before resuming requests. Dropping `Stream` aborts this task, and explicit termination also aborts it.

```mermaid
flowchart TD
    Start["Poll Stream"] --> Check["Check Buffered Messages"]
    Check --> Threshold{"Below Refill Threshold?"}
    Threshold -->|"Yes"| Request["Schedule Pull Request"]
    Threshold -->|"No"| Receive["Poll Inbox"]
    Request --> Receive
    Receive --> Data{"Response Type"}
    Data -->|"Message"| Deliver["Return Message and Decrement Counters"]
    Data -->|"Heartbeat"| Receive
    Data -->|"Timeout"| Account["Account for Remaining Messages"]
    Data -->|"Error"| Fail["Return Messages Error"]
    Account --> Receive
    Deliver --> Check
```

The stream maintains two local counters: pending message capacity and pending byte capacity. Each successful pull adds capacity, each delivered message subtracts one message and its payload length, and timeout headers allow the client to correct its estimate using `Nats-Pending-Messages` and `Nats-Pending-Bytes`.

## Fetch And Explicit Batch Processing

`FetchBuilder::messages()` creates a `BatchConfig` with `no_wait` enabled. The server does not retain the request when messages are unavailable; instead, it returns a no-messages status. This makes fetch useful for draining currently available messages without waiting for future publications.

`BatchBuilder::messages()` creates a bounded batch with an explicit expiry. Unlike fetch, a normal batch request can remain pending until it expires or reaches its requested message or byte limit.

`Batch::poll_next` interprets server responses as follows:

- `200 OK`: return a JetStream message and decrement the remaining message count.
- `100 Idle Heartbeat`: continue waiting without returning an application message.
- `408 Timeout`: end the batch.
- `404 No Messages`: end a fetch-style batch.
- Any other status: terminate the batch and return an error.

A local timer adds a five-second safety margin to the requested expiry. It prevents a batch from waiting indefinitely if the expected terminal server response is missed.

## Sequence Processing

`Consumer::sequence(batch)` creates a `Sequence` that yields multiple `Batch` instances. Each batch requests the configured number of messages with a 60-second expiry. The next request is not started until the sequence is polled for another batch, which provides natural sequential backpressure.

Sequence creation is rejected for consumers using the pinned-client priority policy because that policy requires the long-lived pull-stream behavior implemented by `Stream`.

## Ordered Consumption And Recovery

Ordered consumption is designed for consumers that need continuity of stream and consumer sequence numbers without application-managed acknowledgments. The server-side consumer is ephemeral, single-replica, memory-backed, and configured with `AckPolicy::None`.

`Ordered` records the last accepted consumer and stream sequence. For each message, it verifies that the consumer sequence advances by exactly one. A mismatch triggers recreation:

1. The current stream is detached.
2. A new generated consumer name is selected.
3. The old consumer is deleted if possible.
4. A new consumer is created with `DeliverPolicy::All` for an initial read, or `ByStartSequence` after the last accepted stream sequence.
5. The new stream is created with retry and backoff.
6. Polling resumes from the recreated stream.

Ordered consumption also recreates the consumer after two missed heartbeats, consumer deletion, no responders, or a request-limit rejection that may be resolved by reading current server limits. A repeated request-limit rejection is surfaced instead of causing an endless recreation loop.

```mermaid
stateDiagram-v2
    [*] --> Active
    Active --> Active: Message sequence is contiguous
    Active --> Suspect: First heartbeat missed
    Suspect --> Active: Heartbeat received
    Suspect --> Recreate: Second heartbeat missed
    Active --> Recreate: Sequence mismatch
    Active --> Recreate: Consumer deleted or no responders
    Active --> Recreate: Request limit rejected once
    Recreate --> Active: New consumer created
    Recreate --> Failed: Recreation error
    Active --> Failed: Repeated request limit rejection
    Failed --> [*]
```

## Heartbeats, Expiry, And Limits

The server uses status messages to report liveness and request completion. The module treats heartbeats as evidence that the consumer remains healthy and tracks a local heartbeat deadline. If the deadline expires without a heartbeat or message, it reports `MissingHeartbeat` for ordered or continuous stream consumption.

Default values are intentionally bounded:

| Setting | Default | Applied By |
| --- | --- | --- |
| Continuous batch | 200 messages | `StreamBuilder` and `Consumer::messages()` |
| Continuous expiry | 30 seconds | `StreamBuilder` and `Consumer::messages()` |
| Convenience heartbeat | 15 seconds | `Consumer::messages()` and ordered consumption |
| Ordered batch | 500 messages | `ordered_batch_config` |
| Ordered expiry | 30 seconds | `ordered_batch_config` |

The default batch and expiry are clamped when the consumer advertises lower limits. Explicit builder values are sent as requested, so callers should keep them within `max_batch`, `max_bytes`, and `max_expires`. A server rejection is represented as `RequestLimitExceeded` for continuous streams and ordered streams; fetch and explicit batch APIs surface the corresponding batch error.

## Error Model

The module uses typed error kinds wrapped by the library's generic error type.

### Batch Request Errors

`BatchRequestErrorKind` distinguishes serialization, publishing, and flushing failures while sending a request.

### Batch Errors

`BatchErrorKind` covers subscription, pull, flush, and serialization failures. With the relevant server feature enabled, it also reports that pinned-client consumers require a pull stream.

### Message Stream Errors

`MessagesErrorKind` covers:

- Missed heartbeat.
- Deleted consumer.
- Pull failure.
- Push-based consumer used with a pull API.
- No responders.
- Request limits exceeded.
- Other protocol or parsing failures.

### Ordered Errors

`OrderedErrorKind` adds recreation failure to the message-stream conditions. It represents both the original stream failure and the outcome of attempting to restore ordered consumption.

## Backpressure And Resource Management

The pull model provides application-controlled backpressure: the server sends only in response to a request, while `Stream` requests more when its local capacity falls below half of the configured batch or byte budget. Larger buffers can improve throughput but increase memory usage when message processing or acknowledgment is slow.

The module uses Tokio tasks and channels for coordination:

- A background task sends pull requests.
- A watch channel signals that another request is needed.
- An MPSC channel reports request success or failure.
- A subscriber receiver delivers data and status messages.
- A oneshot signal starts the background task only after the returned stream is first polled.

Dropping a `Stream` aborts its background task. A terminated stream refuses further polling and releases its active request loop.

## Priority And Overflow Controls

When supported by the server and feature flags, pull requests can participate in priority groups. The `group` field identifies a priority group, `min_pending` delays a request until enough stream messages are pending, and `min_ack_pending` delays a request until enough acknowledgments are pending. The consumer must be configured with compatible priority-group and priority-policy settings.

Pinned-client priority additionally propagates a `Nats-Pin-Id` value. The stream stores the latest pin identifier and includes it in subsequent pull requests. A pin mismatch clears the stored identifier so the server can establish a new pin.

## Typical Consumption Pattern

The application normally obtains a pull consumer from a JetStream stream, configures a builder, and consumes the returned asynchronous stream. Acknowledgment remains an application responsibility for consumers whose acknowledgment policy requires it.

```rust
use futures_util::StreamExt;

let consumer = stream.get_consumer("events-consumer").await?;
let mut messages = consumer
    .stream()
    .max_messages_per_batch(100)
    .max_bytes_per_batch(1024 * 1024)
    .heartbeat(std::time::Duration::from_secs(10))
    .messages()
    .await?;

while let Some(message) = messages.next().await {
    let message = message?;
    process_message(&message).await?;
    message.ack().await?;
}
```

For a one-shot drain, use `fetch()` and select a maximum message count. For a bounded request that may wait for arrivals, use `batch()`. For sequence continuity without acknowledgments, configure an ordered consumer and call its `messages()` method.

## Operational Considerations

- Use durable consumers when server-side progress must survive client restarts.
- Keep explicit request sizes within the consumer's advertised limits.
- Choose heartbeat and expiry values together; an implicit heartbeat is capped to half the expiry.
- Acknowledge messages promptly when using an acknowledgment policy that tracks pending work.
- Treat `MissingHeartbeat`, consumer deletion, and no responders as signals that the connection or consumer lifecycle needs attention.
- Prefer `Stream` for pinned-client priority behavior; sequence and one-shot batch APIs are not compatible with that mode.
- Stop consuming by dropping or terminating the stream so its background request task is aborted.

## Component Reference

The implementation source contains the following primary public types and operations:

- **Consumer operations:** `messages`, `stream`, `fetch`, `batch`, `sequence`, and `request_batch`.
- **Stream implementations:** `Stream`, `Batch`, `Sequence`, and `Ordered`.
- **Builders:** `StreamBuilder`, `FetchBuilder`, and `BatchBuilder`.
- **Configuration:** `Config`, `OrderedConfig`, and `BatchConfig`.
- **Configuration setters:** `max_messages_per_batch`, `max_messages`, `max_bytes_per_batch`, `max_bytes`, `heartbeat`, `expires`, `group`, `min_pending`, `min_ack_pending`, and optional `priority`.
- **Error types:** `BatchRequestError`, `BatchError`, `MessagesError`, `OrderedError`, and `ConsumerRecreateError`.
- **Internal helpers:** default and limit-clamping functions, ordered batch configuration, and ordered-consumer recreation.

For exact signatures, feature gates, serialization attributes, and protocol details, consult the verified implementation source: [Jetstream Consumer Pull in NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/consumer/pull.rs).

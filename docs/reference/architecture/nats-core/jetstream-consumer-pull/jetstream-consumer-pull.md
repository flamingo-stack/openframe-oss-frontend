# Jetstream Consumer Pull

The Jetstream Consumer Pull module provides asynchronous pull-based consumption for NATS JetStream. It turns a configured JetStream consumer into Rust `Stream` implementations that request messages on demand, enforce batch and byte limits, observe server timeouts and heartbeats, and expose errors through typed error kinds.

The module is supplied by the `async_nats` artifact from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/consumer/pull.rs). In OpenFrame OSS Frontend, the implementation runs in the desktop application’s Rust layer. The module is a transport and delivery primitive rather than a user-interface component.

## Module Role

Jetstream Consumer Pull sits between the JetStream context and application message-processing code:

- A JetStream context and stream provide the connection, subject prefix, and stream identity.
- The pull consumer configuration defines delivery, acknowledgement, filtering, and request limits.
- Pull builders translate application choices into server pull requests.
- Pull streams subscribe to an inbox and yield `jetstream::Message` values.
- Applications process messages and acknowledge them through the JetStream message API.

```mermaid
flowchart LR
    App["Application Consumer"] --> Consumer["Pull Consumer"]
    Consumer --> Builder["Stream, Fetch, or Batch Builder"]
    Builder --> Pull["Pull Request"]
    Pull --> Context["JetStream Context"]
    Context --> Server["NATS JetStream Server"]
    Server --> Inbox["Client Inbox Subscription"]
    Inbox --> Message["JetStream Message"]
    Message --> App
```

## Architecture Overview

The implementation is concentrated in `async-nats/src/jetstream/consumer/pull.rs` and is organized around three consumption modes:

| Mode | Entry Point | Result | Intended Behavior |
| --- | --- | --- | --- |
| Continuous stream | `Consumer<Config>::messages` or `stream` | `Stream` | Maintains pull requests as the application consumes messages. |
| Fetch | `Consumer<Config>::fetch` | `Batch` | Requests up to a configured amount and ends when the server reports no more messages or the request expires. |
| Batch | `Consumer<Config>::batch` | `Batch` | Requests a bounded batch with no-wait semantics. |
| Ordered consumption | `Consumer<OrderedConfig>::messages` | `Ordered` | Tracks consumer and stream sequence numbers and recreates the ephemeral consumer after gaps or connection failures. |
| Batch sequence | `Consumer<Config>::sequence` | `Sequence` | Produces a stream of `Batch` values, allowing batch-level iteration. |

The public configuration types are `Config`, `BatchConfig`, and `OrderedConfig`. The builder types provide fluent, mode-specific configuration without mutating the consumer itself.

```mermaid
flowchart TD
    ConsumerConfig["Pull Consumer Config"] --> Consumer["Consumer<Config>"]
    Consumer --> StreamBuilder["StreamBuilder"]
    Consumer --> FetchBuilder["FetchBuilder"]
    Consumer --> BatchBuilder["BatchBuilder"]
    Consumer --> Sequence["Sequence"]
    StreamBuilder --> Stream["Stream"]
    FetchBuilder --> Batch["Batch"]
    BatchBuilder --> Batch
    Sequence --> Batch
    OrderedConfig["OrderedConfig"] --> Ordered["Ordered"]
    Ordered --> Stream
```

## Consumer Configuration

`Config` adapts pull-specific settings to the common JetStream consumer configuration. It explicitly prevents push delivery by setting `deliver_subject` to `None` when converting into the shared consumer configuration. Converting a shared configuration back into this module returns an error if a delivery subject is present.

Important configuration groups include:

- **Identity and recovery:** `durable_name`, `name`, and `description` determine whether server-side progress is retained and how consumers are identified.
- **Delivery position:** `deliver_policy` controls where consumption starts.
- **Acknowledgements:** `ack_policy`, `ack_wait`, `max_deliver`, `max_ack_pending`, and `backoff` control acknowledgement and redelivery behavior.
- **Filtering:** `filter_subject`, and, when supported by the server feature set, `filter_subjects`, restrict the subjects delivered from a stream.
- **Request limits:** `max_batch`, `max_bytes`, and `max_expires` constrain pull requests. Requests above these limits are rejected by the server.
- **Storage and availability:** `num_replicas`, `memory_storage`, and `inactive_threshold` affect consumer persistence and lifecycle.
- **Optional server capabilities:** metadata, priority policies, priority groups, pinning timeout, and pause deadlines are compiled according to the selected NATS server feature support.

`OrderedConfig` is converted to an acknowledgement-free, single-replica, memory-backed consumer. Ordered consumers use sequence tracking instead of acknowledgements and are recreated when continuity cannot be proven.

## Pull Request Model

A pull request is published with a reply inbox to the JetStream consumer subject:

```text
<api-prefix>.CONSUMER.MSG.NEXT.<stream-name>.<consumer-name>
```

The serialized `BatchConfig` contains:

| Field | Meaning |
| --- | --- |
| `batch` | Maximum number of messages requested. |
| `max_bytes` | Maximum aggregate payload size; whichever limit is reached first completes the request. |
| `expires` | How long the server retains the pending request. |
| `no_wait` | Whether the server immediately reports that no messages are available. |
| `idle_heartbeat` | Interval for server idle-heartbeat status messages. |
| `min_pending` | Optional threshold for priority overflow behavior based on pending messages. |
| `min_ack_pending` | Optional threshold for priority overflow behavior based on pending acknowledgements. |
| `group` | Optional priority group. |
| `priority` | Optional request priority when supported by the server. |

`request_batch` performs the lower-level operation: it serializes the configuration and publishes it with a reply subject. `Batch::batch` creates the inbox subscription before sending the request, ensuring that replies can be received immediately.

## Continuous Stream Processing

`Stream` maintains a background task that sends pull requests while the foreground `Stream` implementation yields messages. The task is coordinated with a watch channel, a result channel, the client connection state, and request expiry timers.

The foreground iterator tracks buffered message and byte capacity. When either counter reaches approximately half of its configured batch or byte budget, it asks the background task to send another request. When a pull response reports remaining server-side messages or bytes, the counters are adjusted to avoid over-requesting.

Dropping `Stream` aborts the background task. Explicit termination also aborts the task and prevents additional requests.

```mermaid
sequenceDiagram
    participant App as Application
    participant Stream as Pull Stream
    participant Task as Request Task
    participant Nats as NATS Server
    participant Inbox as Reply Inbox

    App->>Stream: poll_next()
    Stream->>Task: request more when buffer threshold is reached
    Task->>Nats: publish pull request with reply inbox
    Nats-->>Inbox: messages, timeout, or heartbeat
    Inbox-->>Stream: status and message frames
    Stream-->>App: yield JetStream message
    App->>Stream: continue processing and acknowledge message
```

## Batch And Fetch Semantics

`Batch` is a finite stream. It decrements `pending_messages` for each successful message and terminates when the requested amount is reached, the server sends a timeout, or the server indicates that no messages are available.

The builders differ in how they request data:

- `FetchBuilder` defaults to no-wait behavior. A `404` or `NO_MESSAGES` response ends the batch, which makes fetch useful for draining currently available data.
- `BatchBuilder` sends a bounded request with an explicit expiry. It is useful when the caller wants a finite server-managed batch.
- `StreamBuilder` uses repeated requests and is the normal choice for long-lived consumption.

All three builders support message limits, byte limits, expiry, heartbeat settings, and priority-related group thresholds where applicable. Defaults are deliberately bounded and are capped by the consumer’s server-side limits:

- Continuous streams request up to 200 messages and expire after 30 seconds.
- The convenience `messages` method uses a 15-second idle heartbeat.
- Ordered consumers request up to 500 messages, subject to consumer limits.
- A heartbeat selected without an explicit expiry is capped at half of the effective expiry because the server requires that relationship.

## Ordered Consumption

`Ordered` wraps a pull `Stream` and validates the sequence metadata on each message. It compares the message’s consumer sequence with the next expected sequence and records the stream sequence for recovery.

When the sequence is discontinuous, two heartbeats are missed, the consumer is deleted, no responders are available, or a request limit changes, `Ordered` recreates the consumer. Recreation:

1. Stops the current stream.
2. Increments the generated consumer suffix.
3. Deletes the previous consumer when possible.
4. Creates a new ephemeral pull consumer.
5. Starts at the beginning when no stream sequence is known, or at the next stream sequence after the last confirmed message.
6. Retries creation with backoff and a five-second creation timeout.

Ordered consumption does not acknowledge messages. Its guarantee is based on detecting sequence gaps and rebuilding the consumer, not on acknowledgement-based redelivery.

```mermaid
flowchart TD
    Receive["Receive Message"] --> Validate["Validate Consumer Sequence"]
    Validate -->|"Expected Sequence"| Yield["Yield Message"]
    Validate -->|"Gap Detected"| Recreate["Recreate Consumer"]
    Heartbeat["Heartbeat Monitor"] -->|"Two Missed Heartbeats"| Recreate
    ServerError["Consumer Deleted or Limit Error"] --> Recreate
    Recreate --> Resume["Resume at Next Stream Sequence"]
    Resume --> Receive
```

## Heartbeats, Timeouts, And Status Handling

The module distinguishes data frames from control frames using NATS status codes:

- `200 OK` is a delivered message.
- `100 IDLE_HEARTBEAT` confirms that the consumer is alive while no message is available.
- `408 TIMEOUT` ends a finite batch or updates continuous-stream accounting.
- `409 REQUEST_TERMINATED` ends or accounts for a terminated request.
- `404 NOT_FOUND` signals no messages for fetch-style requests.
- `409` descriptions beginning with `Exceeded MaxRequest` become `RequestLimitExceeded`.
- `409 Consumer Deleted` becomes `ConsumerDeleted`.
- `409 Consumer is push based` becomes `PushBasedConsumer`.
- `503 NO_RESPONDERS` becomes `NoResponders`.

Continuous streams maintain a heartbeat deadline. A missed heartbeat produces `MessagesErrorKind::MissingHeartbeat`; ordered consumers use that error to decide whether recreation is necessary. A timeout fallback timer also protects against a server response being lost after the expected expiry.

## Error Model

The module exposes typed error aliases over the shared NATS error wrapper:

- `BatchRequestError` reports serialization and publish failures while issuing a request.
- `BatchError` reports subscription, pull, serialization, flush, and pinned-client incompatibility during batch creation.
- `MessagesError` reports pull failures, missing heartbeats, deleted or push-based consumers, no responders, request-limit rejection, and other response errors.
- `OrderedError` maps message-stream failures into ordered-consumer outcomes and adds recreation failures.
- `ConsumerRecreateError` distinguishes failure to obtain stream state, consumer creation failure, and recreation timeout.

Applications should treat `MissingHeartbeat`, `ConsumerDeleted`, `NoResponders`, and `RequestLimitExceeded` as operational signals rather than ordinary empty-stream completion. A clean `None` from a finite `Batch` means the batch ended according to its timeout, no-wait, or requested-message semantics.

## Configuration Guidance

Choose the simplest API that matches the workload:

1. Use `consumer.messages().await?` for a long-lived pull consumer with the module defaults.
2. Use `consumer.stream()` when buffering, expiry, heartbeat, group, priority, or byte limits need explicit control.
3. Use `consumer.fetch()` to drain available messages without waiting for a complete batch.
4. Use `consumer.batch()` when a bounded request should wait for its expiry.
5. Use `consumer.sequence(n)` when callers need an outer stream of batches.
6. Use an `OrderedConfig` consumer when message order and sequence continuity are more important than acknowledgement-based delivery.

Set `max_messages_per_batch` and `max_bytes_per_batch` according to processing capacity. Larger values improve throughput but increase client-side buffering and the number of unacknowledged messages that may be in flight. Keep expiry and heartbeat values compatible with the consumer’s server-side `max_expires` limit.

## Integration Boundaries

The module depends on these neighboring responsibilities from the NATS client library:

- The JetStream context supplies the client, API prefix, stream operations, consumer creation, and recovery context.
- The common consumer model supplies delivery and acknowledgement policies, consumer information, and conversion traits.
- The NATS client supplies subscriptions, inbox subjects, publish-with-reply, connection-state notifications, and status codes.
- The JetStream message model supplies message metadata, payloads, sequence information, and acknowledgement operations.
- Tokio supplies background tasks, channels, timers, and asynchronous polling.

The frontend application consumes the resulting Rust behavior through its desktop integration layer. No UI state, frontend component, or application-specific message schema is defined in this module.

## Operational Considerations

- Subscribe to the reply inbox before publishing the pull request; the module does this internally for all supported modes.
- A pull consumer must not have a delivery subject. Such a configuration is rejected during conversion.
- A request above `max_batch`, `max_bytes`, or `max_expires` can be rejected by the server. Prefer builder defaults or explicitly clamp values to known consumer limits.
- A stream’s background request task is tied to the lifetime of `Stream`; dropping the stream stops further pulls.
- Ordered consumer recreation is asynchronous and retried. Callers should surface persistent `OrderedErrorKind::Recreate` failures as connectivity or configuration problems.
- Applications still own acknowledgement policy for ordinary pull consumers. Receiving a message is not the same as successfully processing or acknowledging it.

## Source Reference

The documented implementation is the `pull.rs` module in the pinned NATS Rust Client source:

- [Jetstream Consumer Pull source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/consumer/pull.rs)

The OpenFrame OSS Frontend dependency graph records `async_nats` version `0.53.1` as an upstream dependency supplied by NATS Rust Client.

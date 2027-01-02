# Jetstream Consumer Push

The Jetstream Consumer Push module provides the push-delivery consumer implementation used by the `async_nats` JetStream client. It turns server-delivered NATS messages into asynchronous Rust streams, supports standard and ordered consumption, and contains the configuration needed to create, recover, and monitor push consumers.

The implementation is supplied by the NATS Rust Client library and is used at runtime by this repository's desktop application through the `async_nats` artifact. The source file documented here is [push.rs in the NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/consumer/push.rs).

## Purpose and Scope

JetStream supports two broad delivery models:

- **Push delivery**, where the server publishes messages to a configured delivery subject and the client subscribes to that subject.
- **Pull delivery**, where the client explicitly requests batches or individual messages.

The Jetstream Consumer Push module implements the first model. Its responsibilities are to:

1. Convert a JetStream consumer into a subscriber-backed `Stream`.
2. Translate NATS messages into JetStream `Message` values.
3. Handle idle-heartbeat and flow-control protocol messages without exposing them as application messages.
4. Expose durable, ephemeral, filtered, rate-limited, and acknowledgement-aware consumer configuration.
5. Detect gaps and connection failures for ordered consumers.
6. Recreate ordered ephemeral consumers after connection loss or consumer desynchronization.

It does not implement stream storage, message acknowledgement semantics, or the base JetStream consumer model itself. Those responsibilities belong to the JetStream context, stream, message, and consumer-core modules supplied by the same library.

## Module Position in the JetStream Stack

The Jetstream Consumer Push module sits between the generic JetStream consumer model and the low-level NATS subscription machinery.

```mermaid
flowchart TD
    App["Desktop Application"] --> Context["JetStream Context"]
    Context --> ConsumerCore["JetStream Consumer Core"]
    ConsumerCore --> Push["Jetstream Consumer Push"]
    Push --> Client["NATS Client Subscription"]
    Client --> Server["NATS and JetStream Server"]
    Push --> Message["JetStream Message"]
    Message --> App
    ConsumerCore --> Stream["JetStream Stream"]
    Stream --> Server
```

The module depends on the following neighboring capabilities from `async_nats`:

- **Consumer core**: common consumer configuration, delivery policies, acknowledgement policies, consumer metadata, and consumer information.
- **JetStream context**: stream and consumer creation, deletion, recovery context, and request handling.
- **NATS client**: ordinary subscriptions, queue subscriptions, inbox generation, publishing, and connection state observation.
- **JetStream message**: wrapping an inbound NATS message and reading stream and consumer sequence metadata.
- **Connection management**: connection state notifications used by ordered consumers during recovery.

The sibling Jetstream Consumer Pull module is a separate delivery strategy. Push consumers receive messages through a configured delivery subject, whereas pull consumers request messages through pull-specific APIs.

## Core Components

### `Config`

`Config` is the complete configuration model for a regular push consumer. It is serializable, cloneable, and convertible to and from the generic JetStream consumer configuration.

Its most important fields are:

| Field | Role |
| --- | --- |
| `deliver_subject` | Subject on which JetStream delivers messages. A push consumer must have one. |
| `durable_name` | Makes the consumer durable when present, allowing the server to retain acknowledged progress across restarts. |
| `name` | Optional consumer name for either durable or ephemeral consumers. |
| `deliver_group` | Optional queue group. When present, the client creates a queue subscription. |
| `deliver_policy` | Selects the initial position in the stream. |
| `ack_policy` | Controls whether and how delivered messages must be acknowledged. |
| `ack_wait` | Maximum time an unacknowledged message remains outstanding before redelivery is attempted. |
| `max_deliver` | Limits redelivery attempts for a message, which helps contain poison messages. |
| `filter_subject` | Restricts delivery to a subject or wildcard. |
| `replay_policy` | Controls whether historical messages are replayed as quickly as possible or at their original rate. |
| `rate_limit` | Limits delivery bandwidth in bits per second. |
| `max_ack_pending` | Limits the number of unacknowledged messages in flight. |
| `headers_only` | Requests message headers without payloads. |
| `flow_control` | Enables server flow-control messages. |
| `idle_heartbeat` | Requests heartbeat messages while no data is being delivered. |
| `backoff` | Supplies custom delays for missed acknowledgements. |
| `num_replicas` and `memory_storage` | Control consumer placement and storage behavior. |

The configuration conversion deliberately rejects a generic consumer configuration without a delivery subject. This prevents a pull consumer configuration from being silently used as a push consumer.

### `messages`

The `messages` method on `Consumer<Config>` creates a `Messages` stream. It chooses the subscription type from the configuration:

- With no delivery group, it calls the NATS client's ordinary `subscribe` operation.
- With a delivery group, it calls `queue_subscribe`, allowing members of the same queue group to share deliveries.

The method returns a stream error if the underlying subscription cannot be created.

### `Messages`

`Messages` owns the JetStream context, the push configuration, the NATS subscriber, and an optional heartbeat timer. Its `Stream` implementation performs protocol-level processing before yielding application messages.

For each inbound NATS message, it:

1. Clears the heartbeat timer because traffic confirms that the consumer is active.
2. Responds asynchronously to an idle heartbeat when the server supplies a reply subject.
3. Ignores other status messages.
4. Wraps ordinary NATS messages as JetStream messages and yields them.
5. Returns `None` when the subscriber closes.
6. Emits `MessagesErrorKind::MissingHeartbeat` when the configured heartbeat deadline is missed.

The stream therefore hides control traffic from callers while preserving ordinary JetStream message delivery.

### `OrderedConfig`

`OrderedConfig` describes an ordered push consumer. It intentionally exposes a smaller configuration surface than `Config` because ordered consumers are managed for continuity rather than acknowledgement-based work distribution.

The conversion to the generic consumer configuration establishes the ordered-consumer invariants:

- No durable name.
- No delivery group.
- `AckPolicy::None`.
- A maximum delivery count of one.
- Flow control enabled.
- A five-second idle heartbeat.
- One replica.
- Memory storage enabled.
- A thirty-second inactivity threshold.

The caller can still select a delivery policy, subject filters, replay behavior, rate limiting, headers-only delivery, metadata where supported, and an optional display name.

### `Ordered`

`Ordered` is the stream implementation for ordered consumers. In addition to a NATS subscriber, it tracks:

- The current consumer sequence.
- The last stream sequence received.
- The consumer name and recreation serial.
- Connection state.
- Heartbeat state.
- An in-progress subscription or consumer recreation future.

Every ordinary message is inspected through JetStream message metadata. The consumer sequence must be exactly one greater than the previously received sequence. A mismatch invalidates the subscriber and triggers recreation from the last known stream sequence.

## Standard Push Delivery Flow

```mermaid
sequenceDiagram
    participant App as Application
    participant Consumer as Push Consumer
    participant Client as NATS Client
    participant Server as JetStream Server

    App->>Consumer: messages()
    Consumer->>Client: subscribe(deliver_subject)
    Client-->>Consumer: Subscriber
    Consumer-->>App: Messages stream
    Server->>Client: Push delivery
    Client-->>Consumer: NATS message
    Consumer->>Consumer: Inspect status and heartbeat fields
    Consumer-->>App: JetStream Message
    App->>Server: Message acknowledgement when required
```

A queue group changes only the subscription operation. The consumer still receives messages from the same delivery subject, but the NATS server distributes deliveries among subscribers in the group.

## Control-Message Handling

Push delivery includes protocol messages that should not be treated as business data.

| Message kind | Handling in `Messages` | Handling in `Ordered` |
| --- | --- | --- |
| Ordinary message | Wrap and yield as a JetStream message. | Validate sequence metadata, then wrap and yield. |
| Idle heartbeat | Reset the timer and continue. | Validate the last consumer sequence, count idle heartbeats, and continue. |
| Flow-control message | Publish an empty response to the reply subject. | Publish an empty response to the reply subject. |
| Other status message | Ignore and continue. | Log and continue. |
| Closed subscriber | End the stream. | End the stream if no recovery is in progress. |

Flow-control responses are published in spawned asynchronous tasks. The regular `Messages` implementation currently unwraps a publication failure in that task, while the ordered implementation ignores the publication result. Applications should therefore treat the underlying connection and server health as operational concerns and monitor stream errors where available.

## Ordered Consumer Recovery

Ordered consumers are designed for uninterrupted sequence processing without application-managed acknowledgements. They detect failure using connection transitions, heartbeat timeouts, and message sequence metadata.

```mermaid
flowchart TD
    Start["Ordered Stream Poll"] --> State["Check Connection State"]
    State --> Lost{{"Connection Lost?"}}
    Lost -->|"Yes"| Invalidate["Invalidate Subscriber and Reset Timer"]
    Lost -->|"No"| Poll["Poll Subscriber Channel"]
    Invalidate --> Restore{{"Connection Restored?"}}
    Restore -->|"Yes"| Recreate["Schedule Consumer Recreation"]
    Restore -->|"No"| Poll
    Poll --> Heartbeat{{"Heartbeat or Status?"}}
    Heartbeat -->|"Heartbeat"| ValidateHeartbeat["Validate Sequence and Reply to Flow Control"]
    Heartbeat -->|"Status"| Poll
    ValidateHeartbeat --> Poll
    Poll --> Data{{"Ordinary Message?"}}
    Data -->|"Yes"| ValidateMessage["Validate Consumer Sequence"]
    Data -->|"No"| Timeout["Check Heartbeat Timeout"]
    ValidateMessage --> Match{{"Sequence Matches?"}}
    Match -->|"Yes"| Yield["Yield JetStream Message"]
    Match -->|"No"| Reset["Reset and Recreate"]
    Timeout --> Missed{{"Heartbeat Missed?"}}
    Missed -->|"Yes"| Reset
    Missed -->|"No"| Poll
    Recreate --> Retry["Retry with Backoff"]
    Retry --> Subscribe["Create Inbox and Subscribe"]
    Subscribe --> ConsumerCreate["Create Ephemeral Consumer"]
    ConsumerCreate --> Poll
    Reset --> Recreate
    Yield --> Poll
```

### Connection-State Recovery

The ordered stream watches the client's connection state:

- On transition from connected to disconnected or pending, it drops the current subscriber and clears the heartbeat timer.
- On transition back to connected, it resets the consumer sequence and schedules recreation.
- If the state watcher itself is dropped, it emits an `OrderedErrorKind::Other` error.

### Heartbeat Recovery

The ordered implementation uses a fixed five-second idle-heartbeat interval. If the subscriber channel is drained and the timer expires, the stream reports `MissingHeartbeat`, invalidates the subscriber, resets its sequence, and starts recovery. Draining buffered messages before checking the timer prevents a paused application from discarding already-delivered messages.

### Sequence Validation

For each ordinary message, the implementation reads JetStream message information and compares the embedded consumer sequence to the locally tracked sequence. A mismatch indicates loss, duplication, or a stale subscription. The current subscriber is discarded and the consumer is recreated from the last delivered stream sequence.

Heartbeat messages can also carry the server's last consumer sequence. If it differs from the locally tracked sequence, the subscriber is reset so the ordered consumer can resynchronize.

## Consumer Recreation Algorithm

Recovery creates a new ephemeral consumer and subscription rather than trying to mutate the failed subscription in place.

1. Build a recovery context.
2. Attempt to delete the previous consumer. Deletion errors are ignored because the old consumer may already be gone.
3. Generate a fresh inbox delivery subject.
4. Subscribe to the new delivery subject.
5. Select `DeliverPolicy::All` when no message has been received yet.
6. Otherwise select `DeliverPolicy::ByStartSequence` with the last stream sequence plus one.
7. Create the replacement consumer on the stream.
8. Retry the operation indefinitely with the library's backoff policy when recovery is pending.

The optional name is suffixed with an incrementing serial during recreation. This avoids reusing a potentially stale consumer identity while retaining a traceable relationship to the original ordered consumer.

## Error Model

The module exposes typed error categories through aliases over the library's generic error type.

### `MessagesErrorKind`

- `MissingHeartbeat`: the regular push stream did not receive expected heartbeat activity.
- `ConsumerDeleted`: the consumer was deleted.
- `PullBasedConsumer`: the operation was attempted with a pull consumer.
- `Other`: an underlying subscription or protocol error.

### `OrderedErrorKind`

- `MissingHeartbeat`: ordered delivery timed out while idle.
- `ConsumerDeleted`: the consumer no longer exists.
- `PullBasedConsumer`: an ordered push operation was attempted against a pull consumer.
- `Recreate`: replacement consumer creation failed.
- `Other`: connection-state, parsing, or other underlying failure.

### `ConsumerRecreateErrorKind`

- `GetStream`: the stream could not be obtained during recovery.
- `Subscription`: the replacement delivery subscription failed.
- `Recreate`: creation of the replacement consumer failed.
- `TimedOut`: a recovery operation exceeded its allowed time.

The current recreation path retries subscription and consumer creation with an unbounded retry count and exponential or library-defined backoff behavior. Operators should make connection failures visible through application logging and health monitoring because a stream can remain pending while recovery retries continue.

## Example: Regular Push Consumer

The following example follows the module's intended usage pattern: create or obtain a stream, configure a delivery subject, create a push consumer, read the stream, and acknowledge each message when the acknowledgement policy requires it.

```rust
use async_nats::jetstream::consumer::PushConsumer;
use futures_util::{StreamExt, TryStreamExt};

let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::new(client);

let stream = jetstream
    .get_or_create_stream(async_nats::jetstream::stream::Config {
        name: "events".to_string(),
        max_messages: 10_000,
        ..Default::default()
    })
    .await?;

let consumer: PushConsumer = stream
    .get_or_create_consumer(
        "consumer",
        async_nats::jetstream::consumer::push::Config {
            durable_name: Some("consumer".to_string()),
            deliver_subject: "deliver".to_string(),
            ..Default::default()
        },
    )
    .await?;

let mut messages = consumer.messages().await?.take(100);
while let Some(Ok(message)) = messages.next().await {
    println!("got message {:?}", message);
    message.ack().await?;
}
```

## Configuration Guidance

### Choosing Durable Versus Ephemeral

Use a durable name when the consumer should resume from server-recorded progress after a process or connection restart. Use an ephemeral consumer for short-lived or high-churn workloads where recovery from the previous acknowledgement position is not required.

Ordered consumers are intentionally ephemeral and acknowledgement-free. Their continuity comes from sequence validation and recreation rather than from durable acknowledgement state.

### Choosing a Delivery Group

Set `deliver_group` when multiple application instances should share work. Omit it when every subscriber should receive the delivery stream independently. Queue-group behavior is implemented by the underlying NATS client subscription, not by a separate dispatch loop in this module.

### Using Heartbeats and Flow Control

Enable idle heartbeats when the application must detect a silent or disconnected consumer path. Enable flow control when the server needs explicit confirmation that the subscriber is keeping up. Ordered consumers enable both according to their fixed invariants.

### Limiting Redelivery

Use `ack_wait`, `max_deliver`, and `backoff` together for acknowledgement-based workloads. `max_deliver` is particularly important for poison messages that repeatedly fail processing. `max_ack_pending` provides a server-side bound on outstanding work and helps prevent unbounded application pressure.

## Operational Considerations

- The delivery subject must be reachable by the subscriber created by `messages`.
- A missing delivery subject is rejected during conversion from the generic consumer configuration.
- Heartbeat errors indicate a liveness problem, but they do not necessarily identify whether the server, network, subscription, or consumer was responsible.
- Ordered recovery resumes from the last delivered stream sequence, not from an acknowledgement position.
- A capped or discarding stream may no longer contain messages that were lost before recovery. Sequence validation and recovery cannot restore data that the stream has already discarded.
- Feature-gated fields such as multi-subject filters, metadata, and pause deadlines depend on the server feature level enabled when the library is compiled.
- The module uses the `async_nats` client supplied by the NATS Rust Client dependency pinned by this repository's ecosystem configuration.

## Relationship to the Rest of the Repository

The OpenFrame OSS Frontend repository consumes the NATS Rust Client as the `async_nats` Cargo dependency. The Jetstream Consumer Push module is not a browser-facing UI module; it is a runtime messaging component used by the desktop application's Rust integration layer. Frontend features that consume NATS-backed events depend on the higher-level adapters and hooks that assemble this client behavior.

The module tree also contains related JetStream components, including the generic consumer core, pull consumer, JetStream context, stream, and message modules. Those components provide the shared models and server operations that this module composes, while the Jetstream Consumer Push module focuses specifically on server-initiated delivery and ordered push-stream recovery.

## Source Reference

- [NATS Rust Client `push.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/consumer/push.rs)

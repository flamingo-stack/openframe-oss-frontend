# Jetstream Consumer Push

The Jetstream Consumer Push module provides the asynchronous Rust implementation of NATS JetStream push consumers. It turns a JetStream consumer delivery subject into a `futures_util::Stream`, handles status and heartbeat messages, acknowledges application messages through the JetStream message API, and offers an ordered mode that detects gaps and recreates ephemeral consumers after connection or heartbeat failures.

The implementation is supplied by the `async_nats` library in the NATS Rust Client repository and is used by the desktop application in this repository. The verified source is [`async-nats/src/jetstream/consumer/push.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/consumer/push.rs).

## Module Responsibilities

Jetstream Consumer Push has five documented core components:

- `Config` defines the server-side and client-side behavior of a normal push consumer.
- `messages` creates a subscription on the configured delivery subject and returns a `Messages` stream.
- `Messages` filters protocol status messages, responds to flow-control requests, monitors idle heartbeats, and yields JetStream messages.
- `OrderedConfig` defines the constrained configuration used by ordered push consumers.
- `Ordered` validates sequence continuity and transparently recreates an ephemeral consumer when the connection or delivery state is no longer trustworthy.

The module depends on the surrounding `async_nats` JetStream consumer, context, message, connection-state, and core subscription abstractions. It does not publish an application-specific endpoint; its interface is an in-process asynchronous stream over NATS subscriptions.

## Architectural Position

A JetStream stream stores messages. A consumer selects and delivers those messages. This module implements the push-consumer side of that relationship: the server pushes deliveries to a subject, and the client subscribes to that subject.

```mermaid
flowchart LR
    App["Desktop Application"] --> Consumer["JetStream Consumer"]
    Consumer --> Push["Jetstream Consumer Push"]
    Push --> Subscription["NATS Subscription"]
    Subscription --> Server["NATS JetStream Server"]
    Server --> Stream["JetStream Stream"]
    Push --> Message["JetStream Message API"]
    Message --> App
```

The module is a library component rather than a standalone process. The application creates a consumer through a JetStream context, then calls either `Consumer<Config>::messages` or `Consumer<OrderedConfig>::messages` to begin receiving data.

## Core Types And Relationships

```mermaid
classDiagram
    class Config {
        +String deliver_subject
        +Option~String~ durable_name
        +Option~String~ deliver_group
        +DeliverPolicy deliver_policy
        +AckPolicy ack_policy
        +Duration ack_wait
        +i64 max_deliver
        +String filter_subject
        +ReplayPolicy replay_policy
        +u64 rate_limit
        +i64 max_ack_pending
        +bool headers_only
        +bool flow_control
        +Duration idle_heartbeat
    }
    class Messages {
        +Stream~Result~Message MessagesError~~~
        +poll_next()
    }
    class OrderedConfig {
        +String deliver_subject
        +Option~String~ name
        +DeliverPolicy deliver_policy
        +String filter_subject
        +ReplayPolicy replay_policy
        +bool headers_only
    }
    class Ordered {
        +Stream~Result~Message OrderedError~~~
        +poll_next()
    }
    class Consumer
    class JetStreamMessage
    class Subscriber
    class Context

    Consumer --> Config : configured with
    Consumer --> OrderedConfig : configured with
    Consumer --> Messages : creates
    Consumer --> Ordered : creates
    Messages --> Subscriber : polls
    Ordered --> Subscriber : polls and recreates
    Messages --> Context : publishes flow-control replies
    Ordered --> Context : recreates consumers
    Messages --> JetStreamMessage : yields
    Ordered --> JetStreamMessage : yields
```

`Config` and `OrderedConfig` implement the shared conversion traits that translate specialized push settings to and from the general JetStream consumer configuration. A delivery subject is mandatory in both configurations; conversion fails when the general configuration has no delivery subject.

## Normal Push Consumption

`Consumer<Config>::messages` chooses the subscription strategy from the configuration:

- Without `deliver_group`, it creates a normal NATS subscription for `deliver_subject`.
- With `deliver_group`, it creates a queue subscription for the delivery subject and group.
- Subscription failures are returned as `StreamError` values.

The resulting `Messages` stream polls the subscriber receiver. A normal NATS message becomes a JetStream `Message` carrying the shared JetStream context, allowing the caller to inspect metadata and acknowledge it.

```mermaid
flowchart TD
    Start["Consumer with Config"] --> Subject["Read delivery subject"]
    Subject --> Group{{"Delivery group configured?"}}
    Group -->|"Yes"| Queue["Create queue subscription"]
    Group -->|"No"| Direct["Create direct subscription"]
    Queue --> Messages["Return Messages stream"]
    Direct --> Messages
    Messages --> Poll["Poll subscriber receiver"]
    Poll --> Status{{"Protocol status message?"}}
    Status -->|"No"| Yield["Yield JetStream Message"]
    Status -->|"Yes"| Handle["Handle heartbeat or flow control"]
    Handle --> Poll
```

A typical consumer loop is:

```rust
use futures_util::{StreamExt, TryStreamExt};

let mut messages = consumer.messages().await?.take(100);
while let Some(message) = messages.try_next().await? {
    process(message.payload.clone()).await?;
    message.ack().await?;
}
```

The exact consumer and stream construction depends on the surrounding JetStream context. The important contract is that application code must consume the returned stream and apply the appropriate acknowledgement behavior for the configured `AckPolicy`.

## Configuration Model

`Config` exposes delivery, durability, reliability, filtering, and operational controls. The most consequential fields are:

| Area | Fields | Behavior |
| --- | --- | --- |
| Routing | `deliver_subject`, `deliver_group` | Selects the subject and optional queue group used for pushed deliveries. |
| Identity | `durable_name`, `name`, `description` | Controls durable recovery identity and human-readable metadata. |
| Start position | `deliver_policy` | Determines which stream messages are eligible for delivery. |
| Acknowledgement | `ack_policy`, `ack_wait`, `max_deliver`, `backoff` | Controls acknowledgement requirements, redelivery timing, and poison-message limits. |
| Filtering | `filter_subject`, and optionally `filter_subjects` | Restricts delivery to selected stream subjects. |
| Rate and flow | `replay_policy`, `rate_limit`, `max_waiting`, `max_ack_pending` | Controls replay speed, delivery rate, waiting consumers, and in-flight pressure. |
| Protocol health | `flow_control`, `idle_heartbeat` | Enables server control messages and detects an inactive or unreachable consumer. |
| Payload shape | `headers_only` | Requests headers without message payloads. |
| Placement and storage | `num_replicas`, `memory_storage`, `inactive_threshold` | Controls server-side consumer persistence and inactivity behavior. |
| Observability | `sample_frequency`, optional `metadata` | Configures acknowledgement sampling and consumer metadata where supported. |
| Scheduling | optional `pause_until` | Creates a consumer paused until a server-supported deadline. |

Fields gated by `server_2_10` or `server_2_11` are compiled only when the corresponding server compatibility feature is enabled. `IntoConsumerConfig` also explicitly clears pull-only fields such as batch size, byte limits, and expiration because this module represents push delivery.

## Heartbeats And Flow Control

`Messages::poll_next` treats NATS protocol status messages separately from application messages:

1. An idle-heartbeat status resets the local heartbeat timer. If the heartbeat includes a reply subject, the client publishes an empty response to acknowledge it.
2. Other status messages are ignored and polling continues.
3. A message without a status is wrapped as a JetStream message and yielded.
4. If the configured heartbeat deadline expires without a delivery or heartbeat, the stream yields `MessagesErrorKind::MissingHeartbeat`.

Flow-control replies are sent in spawned asynchronous tasks. The implementation deliberately does not turn a flow-control publish failure into the current stream item; callers should use connection and application-level monitoring if they need to observe those publish failures.

```mermaid
sequenceDiagram
    participant Server as JetStream Server
    participant Subscriber as NATS Subscription
    participant Stream as Messages Stream
    participant App as Application

    Server->>Subscriber: Push delivery or status message
    Subscriber->>Stream: Poll receiver
    alt Application message
        Stream->>App: Yield JetStream Message
        App->>Server: Acknowledge according to AckPolicy
    else Idle heartbeat with reply subject
        Stream->>Server: Publish empty flow-control response
        Stream->>Stream: Reset heartbeat timer
    else Heartbeat deadline missed
        Stream->>App: Yield MissingHeartbeat error
    end
```

## Ordered Push Consumption

Ordered consumption is intended for use cases where the application must observe a contiguous sequence. `OrderedConfig` is converted into a deliberately constrained consumer configuration:

- No durable name is used.
- Acknowledgements are disabled with `AckPolicy::None`.
- A message is delivered at most once by setting `max_deliver` to one.
- Flow control is enabled.
- Idle heartbeats use a five-second interval.
- The consumer uses memory storage and one replica.
- A thirty-second inactivity threshold is applied.
- Queue-group delivery is not used.

`Consumer<OrderedConfig>::messages` creates the initial subscription and tracks both stream sequence and consumer sequence counters. For each application message, `Ordered` verifies that the consumer sequence is exactly one greater than the previously observed sequence. A mismatch invalidates the subscription and starts recovery rather than yielding an out-of-order message.

## Ordered Recovery Process

Ordered recovery is driven by connection transitions, heartbeat mismatches, sequence gaps, and drained subscriptions that miss the five-second ordered heartbeat:

```mermaid
flowchart TD
    Connected["Connected ordered subscription"] --> Poll["Poll buffered messages"]
    Poll --> Protocol{{"Status or application message?"}}
    Protocol -->|"Application"| Sequence{{"Next consumer sequence?"}}
    Sequence -->|"Expected"| Yield["Yield message and update sequences"]
    Sequence -->|"Gap or mismatch"| Reset["Invalidate subscription and reset consumer sequence"]
    Protocol -->|"Heartbeat"| Heartbeat["Check sequence and respond to flow control"]
    Heartbeat --> Poll
    Poll --> Timeout{{"Heartbeat missed after drain?"}}
    Timeout -->|"No"| Poll
    Timeout -->|"Yes"| Reset
    Reset --> Recreate["Retry consumer and subscription recreation"]
    Recreate --> Resume["Resume after last stream sequence"]
    Resume --> Poll
```

When recovery is needed, the implementation:

1. Observes the connection state and invalidates the subscriber on disconnection or pending connection state.
2. Resets the consumer sequence when the connection returns.
3. Creates a new delivery inbox and subscription.
4. Deletes the old consumer on a recovery context when possible.
5. Recreates an ephemeral ordered consumer with a new name.
6. Uses `DeliverPolicy::All` for an initial recovery with no prior sequence, or `DeliverPolicy::ByStartSequence` beginning at the last delivered stream sequence plus one.
7. Retries creation and subscription indefinitely using the module's backoff function.
8. Resumes polling with a fresh subscriber.

The stream drains already-buffered messages before consulting the idle-heartbeat timeout. This prevents a paused application from discarding buffered data merely because it was not polling quickly enough. A recreation error is reported as `OrderedErrorKind::Recreate`; the stream can continue polling while the retry future works.

## Error Model

The normal stream uses `MessagesError`, whose principal conditions are:

- `MissingHeartbeat` when the configured heartbeat is not received in time.
- `ConsumerDeleted` when the consumer is no longer available.
- `PullBasedConsumer` when the push API is used with an incompatible pull consumer.
- `Other` for subscription or underlying errors.

The ordered stream uses `OrderedError`, which adds:

- `Recreate` when consumer or subscription recovery fails.
- `ConsumerDeleted` and `PullBasedConsumer` for incompatible consumer state.
- `MissingHeartbeat` for an ordered liveness failure.
- `Other` for connection, parsing, or protocol errors.

Recovery-specific failures are classified as `ConsumerRecreateErrorKind::GetStream`, `Subscription`, `Recreate`, or `TimedOut`. The current implementation uses retry around the recreation operation, so callers should treat a `Recreate` error as a signal to inspect connection health and server availability rather than assuming that a single failed attempt is final.

## Data And Control Flow Summary

```mermaid
flowchart LR
    Publish["Publisher"] --> Stored["JetStream Stream"]
    Stored --> ServerConsumer["Configured Push Consumer"]
    ServerConsumer --> Delivery["Delivery Subject or Inbox"]
    Delivery --> Receiver["NATS Subscriber Receiver"]
    Receiver --> Normal["Messages Stream"]
    Receiver --> OrderedStream["Ordered Stream"]
    Normal --> App["Application Processing"]
    OrderedStream --> App
    App --> Ack["Message Acknowledgement"]
    Ack --> ServerConsumer
    OrderedStream --> Health["Heartbeat and Sequence Checks"]
    Health --> Recovery["Consumer Recreation"]
    Recovery --> Delivery
```

The normal path preserves server-controlled delivery and lets application code decide when to acknowledge. The ordered path prioritizes sequence continuity over preserving a single consumer identity, which is why it recreates ephemeral consumers and resumes from the last known stream sequence.

## Operational Guidance

- Provide a delivery subject when constructing either configuration. Conversion rejects configurations without one.
- Use a durable name for normal consumers when server-side acknowledgement progress must survive process failure.
- Configure `ack_wait`, `max_deliver`, and `backoff` together for workloads that may encounter poison messages.
- Enable idle heartbeats when liveness detection matters, and handle `MissingHeartbeat` explicitly.
- Use queue-group delivery when multiple workers should share pushed messages rather than each receiving every delivery.
- Treat ordered consumers as a strict sequencing abstraction, not as a durable acknowledgement abstraction. Ordered consumers intentionally disable acknowledgements and use ephemeral recreation.
- Ensure the application continues polling the stream. Buffered-message draining protects against short pauses, but it does not replace normal stream consumption.
- Monitor connection transitions and server availability because ordered recovery retries indefinitely while the underlying failure remains unresolved.

## Source And Ownership

Jetstream Consumer Push is implemented in the NATS Rust Client repository as part of the `async_nats` artifact. This repository consumes that library through its desktop application. The implementation source, including the exact revision documented here, is available at [`push.rs` in flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/consumer/push.rs).

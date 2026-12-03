# Jetstream Consumer

The Jetstream Consumer module is the core consumer-management API in the `async_nats` JetStream client. It models a server-side JetStream consumer, describes how messages are selected and acknowledged, exposes consumer runtime statistics, and provides the shared foundation for push, pull, and ordered consumer variants.

The implementation is provided by the NATS Rust Client dependency and is used by the desktop application through the `async_nats` artifact. The source documented here is [the Jetstream Consumer implementation in `nats.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/consumer/mod.rs).

## Purpose and Scope

JetStream stores messages in streams, while a consumer tracks how an application receives and acknowledges those messages. The Jetstream Consumer module sits between stream management and message-processing code. It provides:

- A generic `Consumer<T>` wrapper containing the JetStream context, consumer configuration, and cached server information.
- Type aliases for pull, push, ordered pull, and ordered push consumers.
- Configuration for delivery mode, starting position, acknowledgment behavior, filtering, replay, flow control, and server-side limits.
- Runtime information such as delivery progress, acknowledgment floors, pending messages, redeliveries, and waiting pull requests.
- Server operations for retrieving information and, when supported by the server feature set, resetting delivery state.
- Serialization and deserialization compatible with the JetStream management API.

The module does not implement the complete message-fetching loop itself. Pull-specific behavior belongs to the Jetstream Consumer Pull module, and push-specific behavior belongs to the Jetstream Consumer Push module. This module supplies the common types and lifecycle operations used by both.

## Position in the JetStream Stack

The application creates a JetStream context from an `async_nats` client. A stream supplies retained messages and a consumer defines the position, filtering, delivery mode, and acknowledgment rules for reading those messages.

```mermaid
flowchart TD
    App["Desktop Application"] --> Client["async_nats Client"]
    Client --> Context["JetStream Context"]
    Context --> Stream["JetStream Stream"]
    Stream --> Consumer["Jetstream Consumer"]
    Consumer --> Pull["Pull Consumer API"]
    Consumer --> Push["Push Consumer API"]
    Pull --> Messages["JetStream Messages"]
    Push --> Messages
    Consumer --> Server["NATS JetStream Server"]
    Stream --> Server
```

The `Consumer<T>` type is parameterized by a configuration type. The aliases make the supported combinations explicit:

| Alias | Delivery style | Ordering behavior |
| --- | --- | --- |
| `PullConsumer` | Application requests messages | Standard pull |
| `PushConsumer` | Server delivers to a subject | Standard push |
| `OrderedPullConsumer` | Application requests messages | Ordered pull |
| `OrderedPushConsumer` | Server delivers to a subject | Ordered push |

## Core Type Model

### Consumer Wrapper

`Consumer<T>` owns three pieces of state:

- `context`: the JetStream context used to issue management requests.
- `config`: the typed consumer configuration supplied when the consumer was created or retrieved.
- `info`: the latest cached `Info` value returned by the server.

The generic bound `T: IntoConsumerConfig` allows the wrapper to accept either the common `Config` or a delivery-specific configuration from the pull and push modules. `PullConsumer`, `PushConsumer`, `OrderedPullConsumer`, and `OrderedPushConsumer` are type aliases over this generic wrapper.

```mermaid
classDiagram
    class Consumer~T~ {
        +Context context
        +T config
        +Info info
        +new(config, info, context)
        +info()
        +get_info()
        +cached_info()
        +reset(seq)
    }
    class Config {
        +Option~String~ deliver_subject
        +Option~String~ durable_name
        +DeliverPolicy deliver_policy
        +AckPolicy ack_policy
        +Duration ack_wait
        +String filter_subject
    }
    class Info {
        +String stream_name
        +String name
        +Config config
        +SequenceInfo delivered
        +SequenceInfo ack_floor
        +usize num_ack_pending
        +usize num_redelivered
        +u64 num_pending
    }
    class SequenceInfo {
        +u64 consumer_sequence
        +u64 stream_sequence
        +Option~DateTime~ last_active
    }
    Consumer --> Config
    Consumer --> Info
    Info --> SequenceInfo
```

### Configuration Conversion Traits

`IntoConsumerConfig` converts a delivery-specific configuration into the shared `Config` representation. `FromConsumer` performs the reverse direction when a generic stream configuration must be validated and converted into a concrete consumer configuration.

The common `Config` implements both traits directly. It can also be created from a durable name string, which produces a configuration with `durable_name` set and all other values at their defaults.

## Consumer Lifecycle

A typical lifecycle is:

1. Connect an `async_nats` client.
2. Create a JetStream context.
3. Obtain a stream.
4. Create or retrieve a consumer using the stream and a delivery-specific configuration.
5. Process messages through the pull or push API.
6. Inspect cached or server-fresh consumer information.
7. Optionally reset delivery state when the connected server supports the reset API.

```mermaid
flowchart LR
    Connect["Connect to NATS"] --> Context["Create JetStream Context"]
    Context --> Stream["Get or Create Stream"]
    Stream --> Build["Build Consumer Config"]
    Build --> Create["Create or Retrieve Consumer"]
    Create --> Consume["Consume Messages"]
    Consume --> Ack["Acknowledge Messages"]
    Ack --> Observe["Read Consumer Info"]
    Observe --> Continue["Continue Processing"]
    Observe --> Reset["Reset Delivery State"]
    Reset --> Consume
```

The module itself provides the common creation result and lifecycle methods. Message consumption and acknowledgment calls are implemented by the message and pull/push APIs that operate on the resulting consumer.

## Consumer Information and Cache Behavior

`Info` represents the server's view of a consumer. It includes:

- `stream_name` and `name`, identifying the stream and consumer.
- `created`, the consumer creation timestamp.
- `config`, the effective consumer configuration.
- `delivered`, the consumer and stream sequence numbers for delivered messages.
- `ack_floor`, the corresponding acknowledged progress.
- `num_ack_pending`, the number of delivered but unacknowledged messages.
- `num_redelivered`, the number of messages delivered again after an acknowledgment timeout or failure.
- `num_waiting`, the number of pull requests waiting for messages.
- `num_pending`, the number of messages still eligible for delivery.
- Optional cluster, push-binding, pause, and priority-group state depending on enabled server features.

There are three ways to access this state:

| Method | Server request | Cache behavior | Use when |
| --- | --- | --- | --- |
| `cached_info()` | No | Returns the existing cache | A recent snapshot is sufficient |
| `get_info()` | Yes | Leaves the cache unchanged | A fresh snapshot is needed without mutation |
| `info()` | Yes | Replaces the cache with the response | The consumer should retain the fresh snapshot |

`get_info()` requests the `CONSUMER.INFO.<stream>.<consumer>` subject through the JetStream context. A server error is converted into `ConsumerInfoError`; a successful response is returned as `consumer::Info`.

```mermaid
sequenceDiagram
    participant App as Application
    participant C as Consumer
    participant J as JetStream Context
    participant S as NATS Server
    App->>C: info()
    C->>J: Request CONSUMER.INFO
    J->>S: Request consumer information
    S-->>J: Response with Info
    J-->>C: Info
    C->>C: Replace cached Info
    C-->>App: Fresh cached Info
```

When message metadata already contains the required sequence information, callers can avoid a management request and use that metadata instead. The consumer methods are intended for cases where the server's current state is specifically required.

## Delivery Mode Selection

The most important high-level configuration choice is whether `deliver_subject` is set:

- `Some(subject)` creates a push consumer. The server sends matching messages to the subject.
- `None` creates a pull consumer. The application explicitly requests messages.

Push consumers can use `AckPolicy::None` or `AckPolicy::All` when the workload does not need individual acknowledgments. Pull consumers use explicit acknowledgment semantics by default and are suited to work-queue-style processing.

```mermaid
flowchart TD
    Config["Consumer Config"] --> Decision{{"deliver_subject set?"}}
    Decision -->|"Yes"| Push["Push Consumer"]
    Decision -->|"No"| Pull["Pull Consumer"]
    Push --> PushSubject["Server publishes to delivery subject"]
    Pull --> PullRequest["Application requests a batch or stream"]
    PushSubject --> Processing["Application processes messages"]
    PullRequest --> Processing
    Processing --> Acknowledge["Apply acknowledgment policy"]
```

Pull delivery is at-least-once by nature: if a process fails or does not acknowledge a message before the configured deadline, the server may redeliver it. Applications that update external state should therefore use idempotent processing when duplicate delivery would be harmful.

## Delivery Policies

`DeliverPolicy` determines which message is delivered first when the consumer starts:

| Policy | Starting point |
| --- | --- |
| `All` | The oldest message still retained in the stream. This is the default. |
| `Last` | The most recently received message. |
| `New` | Messages received after consumer creation. |
| `ByStartSequence` | A configured stream sequence. |
| `ByStartTime` | The first message at or after a configured timestamp. |
| `LastPerSubject` | The latest retained message for each subject. |

The selected policy affects initial positioning, not the acknowledgment process after delivery begins.

## Acknowledgment Policies

`AckPolicy` controls how delivery progress is confirmed:

- `Explicit`: acknowledge each message independently. This is the default and is the normal pull-consumer policy.
- `All`: acknowledging a later message also acknowledges earlier messages. This can reduce acknowledgment traffic for ordered or batched processing.
- `None`: do not acknowledge messages. This is useful for selected push workloads where redelivery tracking is not required.
- `FlowControl`: a server-managed mode available with the appropriate server feature. It behaves like grouped acknowledgment driven by flow-control responses.

`ack_wait` sets the period a message may remain unacknowledged before redelivery is attempted. `max_deliver` limits how many times an individual message may be delivered, which helps prevent a poison message from retrying forever. `backoff` can provide custom delays for missed acknowledgments.

## Filtering, Replay, and Throughput Controls

`Config` contains controls for selecting and pacing delivery:

- `filter_subject` selects one subject or subject pattern from a stream.
- `filter_subjects`, when supported, selects multiple subjects.
- `replay_policy` chooses immediate replay or replay at the original receipt rate.
- `rate_limit` caps delivery throughput in bits per second.
- `max_ack_pending` limits unacknowledged in-flight messages.
- `max_waiting` limits waiting pull requests.
- `max_batch`, `max_bytes`, and `max_expires` constrain pull requests.
- `headers_only` requests message headers without payloads.
- `flow_control` enables push flow-control messages.
- `idle_heartbeat` requests periodic idle-heartbeat messages.
- `sample_frequency` controls the percentage of acknowledgments sampled for observability.

These settings allow the consumer to balance latency, memory use, server load, and downstream processing capacity.

## Durable and Ephemeral Consumers

A consumer with `durable_name` set is durable. JetStream retains its progress so a recovered process can continue from acknowledged state. A consumer without `durable_name` is ephemeral and is appropriate for short-lived or high-churn workloads where recovery of consumer state is not required.

`name` can identify either a durable or ephemeral consumer. `description` provides operator-facing context, while `metadata` adds key-value information when the connected server supports it.

## Ordered and Priority Consumption

Ordered consumer configuration is represented by the delivery-specific types supplied by the pull and push modules, while the shared module provides the common aliases and server state.

On servers that support priority features, `PriorityPolicy` can be configured as:

- `None`: no priority behavior.
- `Overflow`: use overflow behavior across priority groups.
- `PinnedClient`: pin one pull client per priority group and move the pin when the client stops pulling or is explicitly unpinned.
- `Prioritized`: use the server's prioritized delivery behavior when available.

`priority_groups` identifies groups and `priority_timeout` controls how long a pinned client may remain inactive. `Info.priority_groups` reports each group's pinned client and pin timestamp. These fields are compiled only when the corresponding server feature is enabled.

## Resetting Delivery State

With the `server_2_14` feature enabled, `Consumer::reset` sends a `CONSUMER.RESET.<stream>.<consumer>` request. The optional sequence has the following meaning:

- `None` or `Some(0)`: resume from the consumer's acknowledgment floor.
- `Some(n)` where `n > 0`: the next delivered message has a stream sequence of at least `n`.

A successful reset returns `ConsumerResetResponse` and updates the consumer's cached `Info` from the response. A server or request failure is returned as `ConsumerResetError`.

```mermaid
sequenceDiagram
    participant App as Application
    participant C as Consumer
    participant J as JetStream Context
    participant S as NATS Server
    App->>C: reset(Some(sequence))
    C->>J: Request CONSUMER.RESET
    J->>S: Reset delivery state
    S-->>J: ConsumerResetResponse
    J-->>C: Response with updated Info
    C->>C: Replace cached Info
    C-->>App: Reset result
```

## Serialization and Compatibility

The configuration and information types derive Serde serialization and deserialization. Several fields use wire-format names that differ from Rust names, including:

- `rate_limit_bps` for `rate_limit`.
- `sample_freq` for `sample_frequency`.
- `mem_storage` for `memory_storage`.
- `opt_start_seq` and `opt_start_time` inside start-position policies.
- `consumer_seq` and `stream_seq` inside `SequenceInfo`.

Durations are serialized as nanoseconds where required by the JetStream API, and timestamps use RFC 3339 formatting. Default-valued fields are generally omitted from serialized configuration to keep requests compact and preserve server defaults.

The module also accepts sample-frequency values written either as a number or with a trailing percent sign. Malformed values containing an unexpected percent sign are rejected during deserialization.

## Feature-Gated Server Capabilities

The implementation uses Cargo features to expose fields and operations that require newer JetStream server versions:

| Feature | Examples of enabled behavior |
| --- | --- |
| `server_2_10` | Multiple filter subjects, metadata, and related server fields |
| `server_2_11` | Pause state, priority groups, priority policies, and pause deadlines |
| `server_2_12` | The prioritized priority policy |
| `server_2_14` | Consumer reset support and flow-control acknowledgment policy |

Consumers should be configured with awareness of both the compiled client feature set and the connected server version. A field or method gated out of the build is not available to that client, while a feature-enabled client still requires a compatible server to accept the corresponding request.

## Operational Considerations

### Stale Information

`cached_info()` is intentionally local and can become stale after messages are delivered or acknowledged. Use `info()` when the cache must be refreshed, or `get_info()` when the caller needs fresh information without changing the stored snapshot.

### Redelivery and Idempotency

Acknowledgment timeout, process failure, and connection loss can cause redelivery. Use `ack_wait`, `max_deliver`, and `backoff` to define retry behavior, and make side effects idempotent where possible.

### Backpressure

Use `max_ack_pending`, request limits, rate limiting, and flow control to prevent a consumer from overwhelming its processing pipeline. Push consumers should pay particular attention to idle heartbeats and flow-control messages; pull consumers should bound batch size, byte size, and request expiration.

### Durable Recovery

Prefer a durable consumer for workloads that must resume after a process or connection restart. Ephemeral consumers are appropriate only when losing consumer progress is acceptable.

## Component Inventory

The module's core public components are:

| Component | Responsibility |
| --- | --- |
| `Consumer<T>` | Generic consumer wrapper and shared lifecycle operations |
| `PullConsumer` | Standard pull consumer alias |
| `PushConsumer` | Standard push consumer alias |
| `OrderedPullConsumer` | Ordered pull consumer alias |
| `OrderedPushConsumer` | Ordered push consumer alias |
| `Config` | Common consumer configuration |
| `Info` | Runtime consumer state and statistics |
| `SequenceInfo` | Consumer and stream sequence progress |
| `DeliverPolicy` | Initial message-selection policy |
| `AckPolicy` | Message acknowledgment policy |
| `ReplayPolicy` | Replay pacing policy |
| `PriorityPolicy` | Optional priority delivery policy |
| `PriorityGroupState` | Optional priority-group runtime state |
| `IntoConsumerConfig` | Converts delivery-specific configuration to common configuration |
| `FromConsumer` | Validates and converts common configuration to a target type |
| `new` | Constructs a consumer wrapper from configuration, information, and context |
| `info` | Refreshes and stores server information |
| `get_info` | Retrieves fresh server information without updating the cache |
| `cached_info` | Reads the cached information snapshot |
| `reset` | Resets delivery state when supported by the server feature set |

## Summary

The Jetstream Consumer module is the shared control plane for JetStream message consumption in `async_nats`. It defines the consumer state model, configuration contract, delivery and acknowledgment policies, cache behavior, compatibility gates, and reset lifecycle. Pull and push modules build on these primitives to implement message transport, while applications use the resulting consumer state to tune reliability, throughput, replay, and recovery behavior.

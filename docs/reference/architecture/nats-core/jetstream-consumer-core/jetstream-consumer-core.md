# Jetstream Consumer Core

Jetstream Consumer Core is the shared Rust API layer for representing, configuring, inspecting, and resetting NATS JetStream consumers. It is supplied by the `async_nats` artifact from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/consumer/mod.rs) and is used by the OpenFrame desktop application through the repository's NATS integration.

The module is the common foundation for both push and pull consumers. It defines the consumer configuration model, delivery and acknowledgment policies, server-reported state, cached metadata, and the request operations shared by all consumer modes. Concrete message acquisition APIs are implemented by the adjacent pull and push consumer modules.

## Role in the System

OpenFrame OSS Frontend consumes `async_nats` version `0.53.1` through the NATS Rust Client dependency. Jetstream Consumer Core sits between the JetStream context and the mode-specific consumer APIs:

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Context["JetStream Context"]
    Context --> Core["Jetstream Consumer Core"]
    Core --> Pull["Pull Consumer APIs"]
    Core --> Push["Push Consumer APIs"]
    Core --> Server["NATS JetStream Server"]
    Pull --> Message["JetStream Messages"]
    Push --> Message
```

The core module does not establish the underlying NATS connection itself. Connection creation, request transport, server discovery, and reconnection belong to lower-level NATS client and context layers. The core module uses the supplied `Context` to issue JetStream management requests.

## Responsibilities

Jetstream Consumer Core provides five closely related responsibilities:

1. **Consumer representation**: `Consumer<T>` combines a JetStream `Context`, a mode-specific configuration value, and the latest `Info` returned by the server.
2. **Configuration**: `Config` describes how a consumer selects messages, receives them, acknowledges them, throttles delivery, and handles pending work.
3. **Policy modeling**: `DeliverPolicy`, `AckPolicy`, `ReplayPolicy`, and, when enabled, `PriorityPolicy` express server-side delivery behavior as typed Rust enums.
4. **Operational state**: `Info` and `SequenceInfo` expose progress, acknowledgments, redeliveries, pending messages, push binding, pause state, and cluster information.
5. **Lifecycle operations**: `new`, `info`, `get_info`, `cached_info`, and the server-version-gated `reset` support creation, inspection, cache management, and delivery-state recovery.

## Core Type Model

The generic `Consumer<T>` type keeps the shared implementation independent of delivery mode. The `IntoConsumerConfig` trait allows a mode-specific configuration to be normalized to the common `Config` representation.

```mermaid
classDiagram
    class Context
    class Consumer~T~ {
        Context context
        T config
        Info info
        +new(config, info, context) Consumer
        +info() Result
        +get_info() Result
        +cached_info() Info
        +reset(seq) Result
    }
    class Config {
        Option~String~ deliver_subject
        Option~String~ durable_name
        Option~String~ name
        DeliverPolicy deliver_policy
        AckPolicy ack_policy
        Duration ack_wait
        i64 max_deliver
        String filter_subject
        ReplayPolicy replay_policy
        i64 max_ack_pending
        bool headers_only
        Duration idle_heartbeat
    }
    class Info {
        String stream_name
        String name
        Config config
        SequenceInfo delivered
        SequenceInfo ack_floor
        usize num_ack_pending
        usize num_redelivered
        usize num_waiting
        u64 num_pending
    }
    class SequenceInfo {
        u64 consumer_sequence
        u64 stream_sequence
        Option~DateTime~ last_active
    }
    class IntoConsumerConfig {
        +into_consumer_config() Config
    }
    Consumer --> Context
    Consumer --> Config
    Consumer --> Info
    Info --> Config
    Info --> SequenceInfo
    Consumer ..|> IntoConsumerConfig
```

### Consumer Type Aliases

The module exposes aliases that make the intended consumer mode explicit while reusing the same generic implementation:

- `PullConsumer = Consumer<pull::Config>`
- `PushConsumer = Consumer<push::Config>`
- `OrderedPullConsumer = Consumer<pull::OrderedConfig>`
- `OrderedPushConsumer = Consumer<push::OrderedConfig>`

`FromConsumer` provides the reverse direction for converting the generic consumer `Config` into a validated concrete configuration. The mode-specific implementation decides whether a generic configuration is valid for that consumer type.

## Consumer Configuration

`Config` is serializable and deserializable with Serde and defaults to the JetStream client defaults. Its fields are sent to and received from the JetStream API, including server-compatible wire names such as `rate_limit_bps`, `sample_freq`, and `mem_storage`.

### Push and Pull Selection

The presence of `deliver_subject` is the primary mode switch:

- `Some(subject)` creates a push-oriented consumer. JetStream delivers messages to the subject, and the consumer can use acknowledgment policies such as `None` or `All`.
- `None` creates a pull-oriented consumer. Applications explicitly request messages, and the intended acknowledgment policy is `Explicit`.

`durable_name` independently controls persistence of consumer progress:

- A durable consumer has server-remembered progress and can resume after a process or connection failure.
- An ephemeral consumer is suitable for short-lived or high-churn work where recovery of prior progress is not required.

A durable name is also accepted through `From<&str> for Config`, which creates a configuration with that string as `durable_name`.

### Delivery Start Position

`DeliverPolicy` determines which message is selected first:

| Policy | Behavior |
|---|---|
| `All` | Start with the oldest messages still retained in the stream. This is the default. |
| `Last` | Start with the most recently received sequence. |
| `New` | Deliver only messages published after consumer creation. |
| `ByStartSequence` | Start at a specified stream sequence. |
| `ByStartTime` | Start at the first message whose timestamp is at or after a specified time. |
| `LastPerSubject` | Start with the latest message for each subject. |

### Acknowledgment and Redelivery

`AckPolicy` controls how delivery is acknowledged:

- `Explicit` acknowledges each message independently and is the default.
- `None` disables acknowledgments.
- `All` acknowledges the acknowledged message and earlier messages, which supports batched acknowledgment.
- `FlowControl` is available with the `server_2_14` feature for server-managed durable sourcing or mirroring consumers.

`ack_wait` defines the acknowledgment deadline. If the deadline expires, JetStream can redeliver the message. `max_deliver` limits redelivery attempts and can prevent a poison message from being retried indefinitely. `backoff` optionally supplies a custom sequence of acknowledgment-miss delays.

At-least-once processing means a message can be delivered again if the consumer fails or acknowledges too slowly. Applications that update external state should therefore use idempotent processing when duplicate delivery would be harmful.

### Replay, Filtering, and Throughput

The following configuration controls shape the delivery stream:

- `filter_subject` selects matching subjects, including wildcard patterns.
- `filter_subjects`, available with `server_2_10`, supports multiple subject filters.
- `replay_policy` is either `Instant`, which delivers as quickly as possible, or `Original`, which approximates the original receipt rate.
- `rate_limit` limits delivery in bits per second.
- `max_ack_pending` limits unacknowledged messages in flight.
- `max_waiting` limits waiting pull requests.
- `max_batch`, `max_bytes`, and `max_expires` constrain pull request size, response size, and request lifetime.
- `headers_only` requests message headers without payloads.

`sample_frequency` controls the percentage of acknowledgments sampled for observability. Its custom deserializer accepts either a numeric string or the same value with a trailing percent sign, such as `25` or `25%`.

### Liveness and Storage

`flow_control` enables flow-control messages, while `idle_heartbeat` requests heartbeat messages during idle periods. `inactive_threshold` controls when an ephemeral consumer is considered inactive. `num_replicas` requests consumer replicas, and `memory_storage` requests memory-backed consumer state.

### Priority and Pause Features

When the `server_2_11` feature is enabled, configuration can include metadata, priority groups, a priority policy, a pin timeout, and a pause deadline:

- `Overflow` permits priority overflow behavior.
- `PinnedClient` pins one pull client per group and moves the pin after the configured timeout or an explicit server-side unpin.
- `Prioritized` is available with `server_2_12`.
- `None` disables priority behavior.

`pause_until` lets a consumer remain suspended until a specified deadline. These fields are feature-gated because they depend on newer JetStream server capabilities.

## Server State and Progress

`Info` is the server representation of a consumer and includes both configuration and live delivery state:

| Field group | Meaning |
|---|---|
| Identity | `stream_name`, `name`, and `created` identify the consumer. |
| Configuration | `config` is the effective consumer configuration returned by the server. |
| Progress | `delivered` and `ack_floor` contain consumer and stream sequence positions. |
| Backlog | `num_ack_pending`, `num_redelivered`, and `num_pending` describe work in flight, retries, and remaining messages. |
| Pull activity | `num_waiting` reports pull requests waiting for messages. |
| Push activity | `push_bound` indicates whether a client is connected to a push consumer. |
| Deployment | `cluster` describes cluster placement when the server provides it. |
| Newer server state | `paused`, `pause_remaining`, and `priority_groups` are available under the corresponding feature gates. |

`SequenceInfo` keeps both the consumer sequence and aggregate stream sequence, plus an optional `last_active` timestamp. Comparing `delivered` with `ack_floor` helps operators identify unacknowledged work and delivery progress.

`PriorityGroupState` records the group name, the pinned client's `Nats-Pin-Id`, and the time at which the pin was established. The Go zero timestamp is translated to `None` rather than exposed as a real activity time.

## Lifecycle and Request Flow

A consumer is normally obtained through a JetStream stream operation, then inspected or used through the mode-specific API. The shared lifecycle is:

```mermaid
flowchart TD
    Start["Obtain Consumer From Stream"] --> Create["Construct Consumer With Config, Info, And Context"]
    Create --> Cached["Use Cached Info"]
    Cached --> Fetch["Call get_info() For Fresh Server State"]
    Fetch --> Refresh["Call info() To Replace Cached State"]
    Refresh --> Consume["Consume Through Push Or Pull API"]
    Consume --> ResetCheck{{"Reset Delivery State?"}}
    ResetCheck -->|"No"| Consume
    ResetCheck -->|"Yes"| Reset["Call reset(seq)"]
    Reset --> Updated["Replace Cached Info With Reset Response"]
    Updated --> Consume
```

### Construction

`Consumer::new` stores the mode-specific configuration, the initial `Info`, and the JetStream `Context`. It does not make a server request. The initial information normally comes from a stream or context operation that has already created or retrieved the consumer.

### Fresh and Cached Information

The module intentionally exposes three levels of state access:

- `cached_info()` returns the current in-memory `Info` by reference and performs no I/O.
- `get_info()` sends a `CONSUMER.INFO.<stream>.<consumer>` request and returns fresh information without changing the cache.
- `info()` calls `get_info()`, replaces the cached `Info`, and returns a reference to the updated value.

Message metadata can often provide delivery information without an additional server request. When that metadata is sufficient, callers should prefer message-level information over repeatedly polling consumer state.

### Resetting Delivery State

With the `server_2_14` feature, `reset(seq)` sends a `CONSUMER.RESET.<stream>.<consumer>` request:

- `None` and `Some(0)` reset to the consumer's acknowledgment floor.
- `Some(n)` for `n > 0` causes the next delivered message to have a stream sequence of at least `n`.
- A successful response replaces the cached `Info` with the response's information.

Reset is a recovery and administrative operation, not a substitute for normal acknowledgment. It should be coordinated with the processing application because changing the delivery position can cause messages to be skipped or delivered again.

## Request and State Interaction

```mermaid
sequenceDiagram
    participant App as OpenFrame Application
    participant Consumer as Consumer Core
    participant Context as JetStream Context
    participant Server as NATS JetStream Server
    App->>Consumer: get_info()
    Consumer->>Context: Request CONSUMER.INFO stream and consumer
    Context->>Server: JetStream API request
    Server-->>Context: Response with Info or error
    Context-->>Consumer: Decoded Response
    Consumer-->>App: Fresh Info, cache unchanged
    App->>Consumer: info()
    Consumer->>Context: Request CONSUMER.INFO stream and consumer
    Context->>Server: JetStream API request
    Server-->>Context: Response with Info
    Context-->>Consumer: Decoded Info
    Consumer-->>App: Updated cached Info
```

The request path distinguishes protocol-level error responses from successful decoded values. `Response::Err` is converted into `ConsumerInfoError`; successful responses are returned as `Info`. Transport and request failures are propagated from the context layer.

## Feature Compatibility

Several fields and methods are conditionally compiled so the crate can target different JetStream server generations:

| Feature | Exposed behavior |
|---|---|
| `server_2_10` | Multiple subject filters and consumer metadata. |
| `server_2_11` | Pause state, priority groups, priority policies, and priority timeout. |
| `server_2_12` | The `Prioritized` priority policy. |
| `server_2_14` | Consumer reset operations and `FlowControl` acknowledgment policy. |

Applications should enable a feature only when the deployed NATS JetStream server supports the corresponding API. The base configuration and inspection types remain usable without these optional fields.

## Error and Consistency Considerations

- `cached_info()` is fast but can become stale after another client changes the consumer.
- `get_info()` is fresh at request completion but does not alter local state.
- `info()` provides fresh state and updates local state atomically from the method's perspective, but callers must retain a mutable consumer reference.
- Acknowledgment deadlines and redelivery limits affect whether processing is repeated. They do not provide exactly-once side effects.
- A reset response updates the cache only after the server accepts the request and returns a successful response.
- Push and pull mode validation is delegated to `FromConsumer` implementations in the mode-specific modules.

## Component Inventory

The current module's primary components are:

- **Traits**: `IntoConsumerConfig`, `FromConsumer`.
- **Consumer types**: `Consumer`, `PullConsumer`, `PushConsumer`, `OrderedPullConsumer`, and `OrderedPushConsumer`.
- **State types**: `Info`, `SequenceInfo`, and feature-gated `PriorityGroupState`.
- **Configuration types**: `Config`, `DeliverPolicy`, `AckPolicy`, `ReplayPolicy`, and feature-gated `PriorityPolicy`.
- **Operations**: `new`, `get_info`, `info`, `cached_info`, and feature-gated `reset`.
- **Supporting behavior**: sample-frequency parsing, feature-gated timestamp normalization, timeout/error integration, and idle-heartbeat polling support used by consumer delivery behavior.

## Source and Dependency Boundary

The implementation documented here is owned by the NATS Rust Client repository rather than by the OpenFrame OSS Frontend repository. The source file is [async-nats/src/jetstream/consumer/mod.rs](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/consumer/mod.rs). OpenFrame consumes the published `async_nats` dependency and assembles this library code into its desktop application at runtime.

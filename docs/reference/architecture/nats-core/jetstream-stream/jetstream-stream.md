# Jetstream Stream

The Jetstream Stream module is the stream-management layer of the `async_nats` JetStream client used by OpenFrame applications. It represents a JetStream stream, describes its storage and retention policy, retrieves stream state, reads messages, manages consumers, and performs message deletion or purging.

The implementation is provided by the NATS Rust client dependency at [`async-nats/src/jetstream/stream.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/stream.rs). The frontend consumes this functionality through the repository's desktop application integration; the module itself is Rust code from the `async_nats` artifact.

## Purpose And Scope

Jetstream Stream provides the resource-oriented API between an application and the NATS JetStream management subjects. A `Stream` retains a JetStream context, stream name, and cached or minimal stream information. Its methods translate typed Rust operations into request subjects such as `STREAM.INFO`, `STREAM.PURGE`, `STREAM.MSG.GET`, `CONSUMER.INFO`, and `CONSUMER.LIST`.

The module is responsible for:

- Describing stream configuration, state, clustering, mirroring, and sourcing.
- Fetching current or cached stream information.
- Enumerating subject statistics through a paged asynchronous stream.
- Reading messages through replica-aware direct-get operations or leader-bound raw-message operations.
- Deleting individual messages and purging messages by sequence, subject, or retention count.
- Creating, retrieving, updating, resetting, pausing, resuming, unpinning, listing, and deleting consumers.
- Translating protocol responses, status codes, JetStream errors, and invalid input into typed error categories.

It does not implement the NATS connection itself, publish acknowledgements, consumer delivery algorithms, or message acknowledgement behavior. Those concerns belong to the surrounding JetStream context, publish, message, and consumer modules.

## Architectural Position

A JetStream context constructs or retrieves a `Stream`. The stream then uses the context's request and client facilities to communicate with the JetStream server. Consumer handles returned by this module use the consumer subsystem for pull or push delivery, while returned `StreamMessage` values use the JetStream message representation.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Context["JetStream Context"]
    Context --> Stream["Jetstream Stream"]
    Stream --> Config["Stream Configuration"]
    Stream --> Info["Stream Information And State"]
    Stream --> Messages["Direct Or Raw Message Reads"]
    Stream --> Consumers["Consumer Management"]
    Stream --> Maintenance["Delete And Purge Operations"]
    Context --> Client["NATS Client Request Transport"]
    Client --> Server["NATS JetStream Server"]
    Messages --> MessageModel["JetStream Message Model"]
    Consumers --> ConsumerModel["Consumer Model"]
    Server --> Client
```

### Dependency Boundaries

The module depends on the following neighboring abstractions from `async_nats`:

- **JetStream Context**: supplies the API prefix, request transport, timeouts, and stream-level creation or lookup entry points.
- **Consumer Core**: supplies consumer configuration conversion, consumer handles, consumer information, and delivery-specific types.
- **JetStream Message**: supplies `StreamMessage`, acknowledgement-related message types, and conversion from NATS messages.
- **Response And Error Handling**: unwraps JetStream success and error envelopes and maps request failures into operation-specific errors.
- **NATS Subjects And Headers**: validates subjects and parses raw NATS headers returned by low-level message retrieval.

The repository's ecosystem metadata records `async_nats` version `0.53.1` as the NATS Rust client dependency.

## Core Resource Model

### Stream Handle

`Stream<T>` is a cloneable handle containing a stream name, JetStream context, and an information value. The default `Stream<Info>` stores the latest known `Info`; a stream obtained without initial information can use another type and call `get_info` when needed. This generic design supports both efficient cached access and lightweight handles.

A stream handle is not a local message store. Each mutating or current-state operation sends a request to the JetStream server. The cached information is updated only by `Stream<Info>::info`; `get_info` deliberately returns fresh information without changing the cache.

### Configuration

`Config` serializes the desired stream definition. Its primary controls are:

| Area | Representative fields | Behavior |
| --- | --- | --- |
| Identity | `name`, `subjects`, `description` | Names the stream and selects the NATS subjects it captures. |
| Limits | `max_bytes`, `max_messages`, `max_messages_per_subject`, `max_age`, `max_message_size`, `max_consumers` | Bounds retained data and consumer count. |
| Retention | `retention` | Selects `Limits`, `Interest`, or `WorkQueue` retention semantics. |
| Discarding | `discard`, `discard_new_per_subject` | Chooses whether old data is removed or new data is rejected at capacity. |
| Storage | `storage`, `num_replicas`, `persist_mode` | Selects file or memory storage, replication, and synchronous or asynchronous persistence. |
| Delivery | `no_ack`, `allow_direct`, `mirror_direct` | Controls acknowledgements and direct reads. |
| Topology | `placement`, `mirror`, `sources`, `republish` | Controls cluster placement, mirroring, sourcing, and republishing. |
| Governance | `sealed`, `deny_delete`, `deny_purge`, `allow_rollup` | Restricts later mutation and destructive operations. |
| Newer server capabilities | compression, metadata, subject transforms, TTL, atomic publish, schedules, counters, and batch publish | Enabled when the corresponding server feature is compiled and supported. |

A stream name must not contain spaces, tabs, or periods. If no subjects are configured, the server-side default is the stream name itself. Defaults are represented by Rust's `Default` implementation and are commonly omitted during serialization.

### Policies And Supporting Types

The module exposes strongly typed policy and topology values:

- `DiscardPolicy::Old` removes older messages when limits are reached; `DiscardPolicy::New` rejects new messages.
- `RetentionPolicy::Limits` retains messages until configured limits apply; `Interest` removes messages after known consumers acknowledge them; `WorkQueue` removes messages after the first worker acknowledges them.
- `StorageType::File` persists data to files; `StorageType::Memory` keeps it in memory.
- `PersistenceMode::Default` waits for storage before acknowledging; `PersistenceMode::Async` allows acknowledgement before the write is fully flushed.
- `Compression` selects S2 compression or no compression where supported.
- `Source`, `External`, `SubjectTransform`, and `StreamConsumerSource` describe mirrors, cross-account sources, subject rewrites, and pre-created durable sourcing consumers.
- `Placement` identifies a target cluster and matching server tags.

## Information And State Retrieval

### Cached And Current Information

The information APIs have distinct cache behavior:

1. `info` sends `STREAM.INFO.<stream>`, replaces the cached `Info`, and returns a reference to it.
2. `cached_info` returns the current local snapshot without network activity.
3. `get_info` sends the same logical query but returns a fresh `Info` without changing the cache.
4. `info_with_subjects` and `info_builder` request subject-level statistics, including deleted-message details when requested.

`Info` combines `Config`, creation time, `State`, optional `ClusterInfo`, mirror information, source information, and pagination metadata. `State` reports message and byte totals, first and last sequence and timestamps, consumer count, subject count, and optionally deleted sequences.

### Paged Subject Statistics

`InfoWithSubjects` implements `futures_util::Stream`. It yields `(subject, count)` pairs and transparently requests subsequent pages using an offset. `StreamInfoBuilder` can include deleted details and apply a subject filter before `fetch` begins iteration.

```mermaid
sequenceDiagram
    participant App as Application
    participant Stream as Jetstream Stream
    participant JS as JetStream Server
    App->>Stream: info_builder().subjects(filter).fetch()
    Stream->>JS: STREAM.INFO.stream with offset 0
    JS-->>Stream: Info and first subject page
    Stream-->>App: subject and count items
    Stream->>JS: STREAM.INFO.stream with next offset
    JS-->>Stream: Next subject page
    Stream-->>App: Remaining subject and count items
    Stream-->>App: End of stream
```

## Message Retrieval

The module provides two retrieval paths with different consistency and load characteristics.

### Direct Get

Direct reads use `DirectGetBuilder` and require the stream configuration to enable `allow_direct`. Requests are sent to the direct-get API and may be served by a replica rather than the stream leader. This supports lower leader load and can provide read-after-write behavior when a suitable replica has the message.

Supported selectors include:

- `sequence` for a stream sequence.
- `next_by_subject` for the next matching message, optionally from a sequence.
- `last_by_subject` for the latest matching message.

Convenience methods include `direct_get`, `direct_get_first_for_subject`, `direct_get_next_for_subject`, and `direct_get_last_for_subject`. The default builder returns `StreamMessage`, including headers. The `WithoutHeaders` type-level variant returns `StreamValue` containing only payload bytes.

Direct-get errors distinguish invalid subjects, missing messages, timeout, request failure, and server status responses. Subject convenience methods validate subjects before sending requests.

### Raw Message Retrieval

Raw reads use `RawMessageBuilder` and the `STREAM.MSG.GET.<stream>` request. They always reach the stream leader and should be reserved for cases that require leader access or the lower-level API. The methods are `get_raw_message`, `get_first_raw_message_by_subject`, `get_next_raw_message_by_subject`, and `get_last_raw_message_by_subject`.

The server returns `RawMessage` with a base64 payload and optional base64 headers. Conversion decodes both values, parses the `NATS/1.0` header block, folds continuation lines, and produces a `StreamMessage`. `RawMessageBuilder<WithoutHeaders>` decodes only the payload into `StreamValue`.

```mermaid
flowchart TD
    Request["Message Read Request"] --> Choice{{"Direct Or Raw?"}}
    Choice -->|"Direct"| Replica["Direct API And Eligible Replica"]
    Choice -->|"Raw"| Leader["STREAM.MSG.GET And Stream Leader"]
    Replica --> Decode["Convert NATS Message"]
    Leader --> Base64["Decode Raw Payload And Headers"]
    Base64 --> Parse["Parse NATS Headers"]
    Parse --> Message["StreamMessage Or StreamValue"]
    Decode --> Message
```

## Consumer Management

A stream is the ownership boundary for its consumers. The module exposes operations for both consumer lifecycle and administrative inspection:

- `create_consumer` creates or updates a durable consumer, or creates an ephemeral consumer when no durable name is supplied.
- `create_consumer_strict` creates only when absent or exactly compatible; an existing incompatible consumer produces `AlreadyExists`.
- `update_consumer` requires an existing consumer and reports `DoesNotExist` when appropriate.
- `get_consumer` fetches server information and converts it into the requested pull or push consumer type.
- `get_or_create_consumer` fetches first and creates only on a not-found response.
- `consumer_info` retrieves a consumer's configuration and state.
- `delete_consumer` removes a consumer.
- `consumer_names` pages through names using `CONSUMER.NAMES.<stream>`.
- `consumers` pages through complete consumer information using `CONSUMER.LIST.<stream>`.

Server-gated operations include pausing and resuming consumers, releasing a pinned priority consumer with `unpin_consumer`, and resetting delivery state with `reset_consumer`. These operations are compiled only for their corresponding server feature levels.

`reset_consumer` accepts an optional sequence. No sequence, or zero, clears pending and redelivered state while preserving the acknowledgement floor. A positive sequence moves the floor to one less than that sequence. The server restricts resets according to the consumer delivery policy and configured starting point.

```mermaid
flowchart LR
    Stream["Jetstream Stream"] --> Create["Create Or Get Consumer"]
    Create --> Handle["Typed Consumer Handle"]
    Stream --> Inspect["Consumer Info And Paged Lists"]
    Stream --> Admin["Update Delete Pause Resume Reset"]
    Handle --> Delivery["Pull Or Push Message Delivery"]
    Delivery --> Ack["Consumer Acknowledgements"]
```

## Deletion And Purging

`delete_message` removes one message by stream sequence and returns the server's success flag. It maps request timeouts, request failures, and JetStream errors to `DeleteMessageError`.

`purge` returns a typed builder. A purge can:

- Remove all messages.
- Filter messages by subject.
- Remove messages before a sequence.
- Keep a specified number of messages.

The builder uses type-state markers (`Yes` and `No`) to make `sequence` and `keep` mutually exclusive at compile time. Once awaited, the request is sent to `STREAM.PURGE.<stream>` and returns `PurgeResponse` with success and the number of purged messages. The older `purge_subject` convenience method is deprecated in favor of `purge().filter(...)`.

Destructive operations can also be restricted by `Config::deny_delete`, `Config::deny_purge`, and `Config::sealed`. These policy flags are enforced by the JetStream server; clients should surface the resulting JetStream error rather than assuming local success.

## Request And Error Flow

Most management calls use the context request abstraction and decode a `Response<T>` envelope. The response path is:

```mermaid
flowchart TD
    Method["Typed Stream Method"] --> Validate["Validate Name Or Subject"]
    Validate --> Build["Build API Subject And JSON Payload"]
    Build --> Request["Context Request With Timeout"]
    Request --> Response{{"Server Response?"}}
    Response -->|"Ok"| Decode["Deserialize Typed Result"]
    Response -->|"JetStream Error"| JSError["Map To Operation Error"]
    Response -->|"Timeout Or Transport Failure"| RequestError["Map To Request Error"]
    Decode --> Return["Return Value Or Async Stream"]
    JSError --> ReturnError["Return Typed Error"]
    RequestError --> ReturnError
```

Important error categories include:

- `DirectGetError`: invalid subject, not found, timeout, request failure, status response, or other conversion failure.
- `RawMessageError` and `LastRawMessageError`: no message, invalid subject, JetStream failure, or conversion failure.
- `ConsumerError`: timeout, request failure, invalid name or consumer type, JetStream failure, or other failure.
- `ConsumerCreateStrictError`: the consumer already exists, in addition to common creation failures.
- `ConsumerUpdateError`: the consumer does not exist, in addition to common update failures.
- `ConsumerResetError`: not found, invalid reset, timeout, request failure, or JetStream failure.
- `PurgeError` and `DeleteMessageError`: timeout, request failure, and JetStream failure.

Input validation is intentionally performed before requests where practical. Consumer names use the JetStream name validator, while subject-based retrieval validates NATS subjects. Server-side policy and capability errors remain server responses and are preserved as JetStream errors or specialized mapped categories.

## Feature And Server Compatibility

The source uses compile-time feature gates for functionality introduced by newer JetStream servers:

- `server_2_10`: stream metadata, subject transforms, compression overrides, consumer limits, and first sequence.
- `server_2_11`: consumer pause and resume, message TTL, delete markers, and related stream settings.
- `server_2_12`: atomic publishing, message scheduling, and message counters.
- `server_2_14`: batch publishing, durable sourcing consumers, and consumer reset.

Applications should enable features only when their deployed NATS server supports them. A successful Rust compilation does not by itself guarantee that a connected server accepts every operation; server capability and account permissions still apply.

## Operational Guidance

- Prefer direct reads for ordinary replica-capable retrieval when `allow_direct` is enabled.
- Use raw reads deliberately because they always load the stream leader.
- Refresh with `info` when a cached stream snapshot may be stale; use `get_info` when freshness is needed without mutating a shared cached handle.
- Treat `InfoWithSubjects`, `ConsumerNames`, and `Consumers` as asynchronous paged iterators and continue polling until they return `None`.
- Choose retention and discard policies together. `WorkQueue` and `Interest` depend on consumer acknowledgement behavior, while `Limits` depends on byte, message, and age limits.
- Use replication and placement settings with awareness of cluster lag. `ClusterInfo` and `PeerInfo` expose leader, synchronization, offline state, activity, and lag for diagnosis.
- Avoid destructive operations unless the stream's governance settings and operational intent are explicit.
- Handle `NotFound`, `NoMessageFound`, timeout, and invalid-input categories separately so callers can distinguish absence from transport or server failures.

## Component Reference

The principal public components from the source file are:

- **Resource And Information**: `Stream`, `Config`, `Info`, `State`, `ClusterInfo`, `PeerInfo`, `PagedInfo`, `StreamInfoBuilder`, and `InfoWithSubjects`.
- **Policy And Topology**: `DiscardPolicy`, `RetentionPolicy`, `StorageType`, `PersistenceMode`, `Compression`, `Placement`, `Republish`, `Source`, `External`, `SubjectTransform`, and `StreamConsumerSource`.
- **Message Access**: `DirectGetBuilder`, `DirectGetRequest`, `StreamValue`, `RawMessage`, `RawMessageBuilder`, and `RawMessageRequest`.
- **Maintenance**: `Purge`, `PurgeRequest`, `PurgeResponse`, and `DeleteStatus`.
- **Consumer Administration**: `ConsumerNames`, `Consumers`, `ConsumerLimits`, `ConsumerResetResponse`, and stream-level consumer lifecycle methods.
- **Error Types**: direct-get, raw-message, delete, purge, consumer, strict-create, update, and reset error aliases and kinds.

For exact signatures, serialization names, feature attributes, and protocol details, consult the [Jetstream Stream source implementation](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/stream.rs).

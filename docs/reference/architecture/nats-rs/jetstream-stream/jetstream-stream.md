# Jetstream Stream

The Jetstream Stream module is the stream-management layer of the `async_nats` Rust client. It provides typed models, request builders, asynchronous iterators, and operational methods for managing NATS JetStream streams and their consumers. The module is consumed at runtime by the desktop application through the `nats.rs` dependency.

Source implementation: [nats.rs `async-nats/src/jetstream/stream.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/stream.rs).

## Purpose And Scope

Jetstream Stream represents a server-side durable message collection and the operations associated with it. The module covers:

- Stream configuration, retention, storage, replication, placement, sourcing, mirroring, and limits.
- Stream metadata and runtime state retrieval.
- Direct reads from replicas and leader-oriented raw reads.
- Message deletion and configurable purge operations.
- Consumer creation, lookup, update, deletion, enumeration, pausing, resuming, unpinning, and delivery-state reset.
- Conversion of protocol responses into typed messages, stream values, paged iterators, and domain-specific errors.

It does not implement the underlying NATS connection. A `Context` supplies the client, API prefix, request handling, and timeout behavior. Consumer delivery mechanics are implemented by the JetStream consumer module; this module creates and locates consumers associated with a stream.

## Architectural Overview

```mermaid
flowchart TD
    App["Desktop Application"] --> Client["async_nats Client"]
    Client --> Context["JetStream Context"]
    Context --> Stream["Stream Handle"]
    Stream --> Config["Stream Configuration"]
    Stream --> Info["Stream Information"]
    Stream --> Reads["Message Reads"]
    Stream --> Lifecycle["Stream Lifecycle Operations"]
    Stream --> Consumers["Consumer Operations"]
    Context --> Server["NATS JetStream API"]
    Reads --> Server
    Lifecycle --> Server
    Consumers --> Server
```

A `Stream<T>` owns a cloned JetStream `Context`, the stream name, and an information value of type `T`. The normal `Stream<Info>` handle caches the latest retrieved stream information. A stream obtained without initial information can still issue server requests through the generic `Stream<I>` implementation.

## Core Data Model

### Stream Handle

`Stream<T>` is the primary operational handle. Its important behavior is:

- `Stream<Info>::info` requests fresh information and replaces the cached `Info` value.
- `Stream<Info>::cached_info` returns the currently cached information without a network request.
- `Stream<I>::get_info` requests information without updating the handle's cache.
- `Stream<I>::info_with_subjects` and `info_builder` expose paginated subject statistics.

The handle is cloneable because it contains a cloneable context and stream identity. Operations are asynchronous and return typed `Result` values.

### Stream Configuration

`Config` is the serializable definition submitted to JetStream. Its principal groups of settings are:

| Area | Configuration |
| --- | --- |
| Identity | `name`, optional `description`, and `template_owner` |
| Subjects | `subjects`, including wildcard subjects |
| Capacity | `max_bytes`, `max_messages`, `max_messages_per_subject`, `max_age`, and `max_message_size` |
| Overflow | `discard`, plus `discard_new_per_subject` |
| Retention | `Limits`, `Interest`, or `WorkQueue` |
| Storage | File or memory storage, replication count, and persistence mode |
| Delivery | `no_ack`, duplicate suppression window, and consumer limits |
| Topology | Placement, cluster tags, mirrors, and source streams |
| Message processing | Republish rules, subject transforms, compression, rollups, and message TTL support |
| Protection | Sealed streams and `deny_delete` or `deny_purge` controls |
| Newer server capabilities | Atomic publishing, message scheduling, counters, and batched publishing, behind server feature flags |

The default configuration is intentionally conservative: file storage, limits-based retention, old-message discard when capacity is reached, and a stream name that can be used as the default subject when no subjects are supplied by the surrounding context.

### Policies And Supporting Types

The module uses compact enums and structs to make protocol choices explicit:

- `DiscardPolicy::Old` removes older messages to make room; `DiscardPolicy::New` rejects new messages at capacity.
- `RetentionPolicy::Limits` retains messages until a configured limit; `Interest` removes messages after all known consumers acknowledge them; `WorkQueue` removes a message after the first worker acknowledges it.
- `StorageType` selects file or memory storage.
- `PersistenceMode::Default` waits for a durable flush before acknowledging, while `Async` permits acknowledgement before the write is flushed.
- `Placement` selects a cluster and matching server tags.
- `Republish` forwards committed messages to another subject, optionally publishing headers only.
- `Source` describes another stream used as a source or mirror, including start position, filtering, external account routing, subject transforms, and, on newer servers, a pre-created durable sourcing consumer.
- `External` carries the API and delivery prefixes needed for cross-account sources.
- `SubjectTransform` maps a source subject to a destination subject.
- `Compression` selects S2 compression or no compression where supported.

### Information And State

`Info` combines configuration and runtime observations:

- `config` is the effective `Config`.
- `created` records stream creation time.
- `state` contains message count, byte count, first and last sequence and timestamp, consumer count, subject count, and deletion details when requested.
- `cluster` describes the RAFT leader and replicas.
- `mirror` and `sources` describe source health and lag.
- Internal paging information supports subject-statistic pagination.

`ClusterInfo` and `PeerInfo` expose synchronization, activity, offline, and lag information for replicated streams. `SourceInfo` exposes source lag, activity, filtering, and transforms.

## Request And Response Flow

Most stream operations serialize a typed request and send it through `Context::request`. The server response is represented by the JetStream `Response` type and is converted into either a successful value or a module-specific error.

```mermaid
sequenceDiagram
    participant Caller
    participant Stream
    participant Context
    participant JetStream

    Caller->>Stream: Invoke asynchronous operation
    Stream->>Stream: Validate names, subjects, or builder state
    Stream->>Context: Send API request
    Context->>JetStream: Publish request subject and payload
    JetStream-->>Context: Response or protocol error
    Context-->>Stream: Typed response
    Stream-->>Caller: Result value or mapped error
```

The request subjects used by this module include:

| Operation | Request subject pattern |
| --- | --- |
| Stream information | `STREAM.INFO.<stream>` |
| Raw message retrieval | `STREAM.MSG.GET.<stream>` |
| Direct message retrieval | `<api-prefix>.DIRECT.GET.<stream>` or a subject-specific variant |
| Delete message | `STREAM.MSG.DELETE.<stream>` |
| Purge | `STREAM.PURGE.<stream>` |
| Consumer information | `CONSUMER.INFO.<stream>.<consumer>` |
| Consumer creation and updates | Delegated to the JetStream context's consumer APIs |
| Consumer deletion | `CONSUMER.DELETE.<stream>.<consumer>` |
| Consumer listing | `CONSUMER.NAMES.<stream>` and `CONSUMER.LIST.<stream>` |
| Consumer pause or resume | `CONSUMER.PAUSE.<stream>.<consumer>` |
| Consumer unpinning | `CONSUMER.UNPIN.<stream>.<consumer>` |
| Consumer reset | `CONSUMER.RESET.<stream>.<consumer>` |

## Stream Information And Pagination

`info` is the cache-refreshing path for a normal `Stream<Info>` handle. `get_info` is useful when the handle was obtained without information or when the caller wants a one-off snapshot.

Subject statistics can be large, so the server response is exposed through `InfoWithSubjects`, which implements `futures_util::Stream`. The first response supplies an initial map of subject counts. Once exhausted, the iterator requests additional pages using an offset until the reported total is reached or the server returns no more subjects.

```mermaid
flowchart TD
    Start["Create information request"] --> First["Fetch first subject page"]
    First --> Yield["Yield subject and count"]
    Yield --> More{{"More subjects available?"}}
    More -->|"Yes"| Page["Fetch next page with offset"]
    Page --> Yield
    More -->|"No"| Done["Complete iterator"]
```

`StreamInfoBuilder` controls whether deleted-message details are requested and optionally applies a subject filter before fetching the paged result.

## Message Retrieval

The module deliberately exposes two read paths with different consistency and load characteristics.

### Direct Reads

`DirectGetBuilder` sends a direct-get request and can retrieve:

- A message by stream sequence with `sequence`.
- The first or next matching message using `next_by_subject`.
- The last matching message using `last_by_subject`.

Convenience methods include `direct_get`, `direct_get_first_for_subject`, `direct_get_next_for_subject`, and `direct_get_last_for_subject`. Direct reads require the stream to allow direct access. They may be served by a replica rather than the stream leader, which can provide read-after-write behavior across a replica that has received the write.

The builder uses marker types, `WithHeaders` and `WithoutHeaders`, to select whether `send` returns a complete `StreamMessage` or a payload-only `StreamValue`. The supplied core implementation exposes the header-preserving constructor and the conversion machinery for both response forms.

### Raw Leader Reads

`RawMessageBuilder` retrieves a stored representation through `STREAM.MSG.GET`. The convenience methods are `get_raw_message`, `get_first_raw_message_by_subject`, `get_next_raw_message_by_subject`, and `get_last_raw_message_by_subject`.

Raw reads always reach the stream leader and therefore can add leader load. They are retained for low-level access and are generally less desirable than direct reads when direct access is enabled.

Raw responses contain base64-encoded payload and optional header data. Conversion to `StreamMessage` decodes both and parses NATS header lines, including continuation lines. Invalid subjects, malformed headers, missing messages, and decoding failures are surfaced as typed errors rather than silently ignored.

## Message Maintenance

### Delete A Message

`delete_message` sends a sequence-based delete request and returns the server's success flag. Request timeouts, transport failures, and JetStream response errors are distinguished by `DeleteMessageErrorKind`.

### Purge A Stream

`purge` returns a typed `Purge` builder. It supports:

- Purging all messages.
- Filtering by subject.
- Purging up to a sequence.
- Keeping a specified number of messages.

The type-state parameters prevent selecting both `sequence` and `keep` on the same request. The deprecated `purge_subject` convenience method delegates to the builder's subject filter. A successful purge returns `PurgeResponse`, including whether the operation succeeded and how many messages were removed.

```mermaid
flowchart LR
    Builder["Purge builder"] --> Filter["Optional subject filter"]
    Builder --> Sequence["Sequence limit"]
    Builder --> Keep["Messages to keep"]
    Filter --> Request["Purge request"]
    Sequence --> Request
    Keep --> Request
    Request --> Server["JetStream server"]
    Server --> Result["Purge response"]
```

## Consumer Management

A stream is the scope in which JetStream consumers are created and discovered. The module supports both typed consumer configurations and generic conversion traits so callers can work with pull or push consumers without duplicating stream-level request logic.

### Create And Update

- `create_consumer` creates a durable consumer or an ephemeral consumer when no durable name is supplied. It can also return the existing compatible consumer according to the context behavior.
- `create_consumer_strict` creates only when absent or exactly compatible; it reports an already-existing conflict. This is enabled for compatible server versions.
- `update_consumer` requires the consumer to exist and reports a missing-consumer condition separately. This is also feature-gated by server version.
- `get_or_create_consumer` first requests consumer information and creates the consumer only when the server reports that it does not exist. It validates that the existing server configuration can be represented by the requested consumer type.

### Lookup And Enumeration

`consumer_info` validates the consumer name and retrieves its server-side configuration. `get_consumer` converts that configuration into a typed `Consumer<T>` handle.

`consumer_names` and `consumers` return asynchronous paged iterators. The first yields names, while the second yields complete consumer information. Both track an offset and fetch subsequent pages only as iteration advances.

### Lifecycle Controls

On server versions that support them:

- `pause_consumer` prevents delivery until a specified timestamp.
- `resume_consumer` removes the pause.
- `unpin_consumer` releases a priority consumer's pinned client for a named priority group.
- `reset_consumer` resets delivery state to the acknowledgement floor or to a requested stream sequence, subject to the consumer's delivery policy.

`delete_consumer` removes a consumer and returns `DeleteStatus`.

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Active: create_consumer
    Active --> Active: update_consumer
    Active --> Paused: pause_consumer
    Paused --> Active: resume_consumer
    Active --> Active: reset_consumer
    Active --> Deleted: delete_consumer
    Paused --> Deleted: delete_consumer
    Deleted --> [*]
```

## Error Handling

Errors are intentionally operation-specific so callers can distinguish validation, transport, timeout, protocol, and server-state failures.

| Error family | Representative conditions |
| --- | --- |
| `DirectGetError` | Invalid subject, no message, timeout, no responders, status response, or decoding failure |
| `RawMessageError` and `LastRawMessageError` | Invalid subject, no message found, JetStream response error, or conversion failure |
| `DeleteMessageError` | Request failure, timeout, or JetStream error |
| `PurgeError` | Request failure, timeout, or JetStream error |
| `ConsumerError` | Invalid name or consumer type, timeout, request failure, or JetStream error |
| `ConsumerCreateStrictError` | The consumer already exists, in addition to common request and validation failures |
| `ConsumerUpdateError` | The consumer does not exist, in addition to common request and validation failures |
| `ConsumerResetError` | Stream or consumer not found, invalid reset policy or sequence, timeout, request failure, or JetStream error |

Subject and consumer-name validation occurs before requests where the API requires it. Server response codes are converted to semantic variants such as `NotFound`, `AlreadyExists`, `DoesNotExist`, and `InvalidReset` when the module can identify them.

## Feature And Server Compatibility

Several fields and operations are guarded by Cargo features that correspond to JetStream server capabilities:

- `server_2_10`: metadata, subject transforms, compression, consumer limits, first sequence, strict creation, and consumer updates.
- `server_2_11`: consumer pause and resume, message TTL, delete markers, and related configuration.
- `server_2_12`: atomic publish, message scheduling, and message counters.
- `server_2_14`: durable sourcing consumers, batched publishing, and consumer reset.

Applications should enable only the features supported by their deployment targets. The data model uses serde defaults and conditional fields so older server configurations remain representable.

## Typical Usage Flow

A normal application flow is:

1. Establish a NATS client and create a JetStream context.
2. Create or retrieve a stream using `Config`.
3. Inspect `Info` and `State` when operational visibility is needed.
4. Create or retrieve a typed consumer for application processing.
5. Use direct reads for replica-friendly point lookups, or consumer APIs for delivery-oriented processing.
6. Delete individual messages or use the typed purge builder for maintenance.
7. Enumerate consumers and inspect cluster or source lag for diagnostics.

```mermaid
flowchart TD
    Connect["Connect to NATS"] --> Context["Create JetStream context"]
    Context --> Stream["Create or retrieve stream"]
    Stream --> Inspect["Inspect stream info and state"]
    Inspect --> Consumer["Create or retrieve consumer"]
    Consumer --> Process["Process delivered messages"]
    Stream --> Direct["Direct or raw point lookup"]
    Process --> Maintain["Delete or purge when required"]
    Direct --> Maintain
```

## Operational Considerations

- Prefer direct reads over raw leader reads when the stream is configured for direct access and replica-level reads are acceptable.
- Treat `Info` as a snapshot. Use `info` or `get_info` when current server state matters; `cached_info` intentionally avoids a request.
- Use paged iterators for subject and consumer listings rather than assuming the first response contains all records.
- Choose retention and discard policies together. Retention controls when messages become eligible for removal, while discard controls behavior at configured capacity limits.
- Monitor `ClusterInfo` replica status and `SourceInfo` lag when using replication, mirrors, or sourced streams.
- Handle feature-gated operations according to the deployed JetStream server version.
- Treat purge, delete, reset, and sealing operations as potentially destructive administrative actions; stream configuration can explicitly deny some of them.

## Testing And Serialization Guarantees

The source module includes focused tests for configuration round-tripping, omission of default consumer limits, and parsing raw headers containing carriage returns. These tests protect the boundary between Rust types and the JSON or encoded protocol representations exchanged with JetStream.

The module's serialization design uses serde renames for protocol field names such as `max_msgs`, `first_seq`, `allow_direct`, and `allow_batched`, while exposing idiomatic Rust field names to callers. Durations and timestamps are serialized using the protocol-specific nanosecond and RFC 3339 adapters.

## Dependency Boundary

Jetstream Stream is supplied by the `async_nats` artifact from the [NATS Rust Client repository](https://github.com/flamingo-stack/nats.rs). In the OpenFrame OSS Frontend ecosystem, the Rust desktop application consumes this library; the frontend repository itself publishes the `openframe_console` application artifact rather than this module as a standalone package.

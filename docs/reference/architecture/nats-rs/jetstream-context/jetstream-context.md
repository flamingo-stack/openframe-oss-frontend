# Jetstream Context

The Jetstream Context module is the high-level coordination layer for the Rust `async_nats` JetStream client. It binds a NATS client to a JetStream API prefix, applies request and acknowledgment policies, and exposes asynchronous operations for publishing, streams, consumers, account inspection, key-value buckets, and object-store buckets.

The module is implemented in [`context.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/context.rs) in the NATS Rust Client dependency. In this repository it is consumed by the desktop application through the `async_nats` artifact.

## Responsibilities

Jetstream Context provides five closely related responsibilities:

- **Context construction:** Creates a reusable `Context` from a NATS `Client`, optionally selecting a custom API prefix or JetStream domain.
- **Request routing:** Serializes request payloads, prefixes JetStream subjects, sends request/reply messages, applies timeouts, and deserializes `Response` values.
- **Publish acknowledgment management:** Publishes messages without blocking on the server acknowledgment, then exposes `PublishAckFuture` for deferred acknowledgment handling.
- **Resource lifecycle management:** Creates, retrieves, updates, lists, and deletes streams; creates and manages consumers; and optionally manages key-value and object-store resources.
- **Streaming enumeration:** Implements paginated `futures_util::Stream` adapters for stream names and stream information.

## Architectural Position

The module sits between the shared NATS client transport and the resource-specific JetStream modules. `Context` owns the transport client and supplies the API prefix and policies used by stream, consumer, key-value, object-store, and message operations.

```mermaid
flowchart TD
    App["Desktop Application"] --> Context["Jetstream Context"]
    Context --> Client["NATS Client"]
    Client --> Server["NATS Server and JetStream API"]
    Context --> Streams["Stream Operations"]
    Context --> Consumers["Consumer Operations"]
    Context --> KeyValue["Key-Value Operations"]
    Context --> Objects["Object-Store Operations"]
    Context --> Publish["Publish and Ack Operations"]
    Streams --> Server
    Consumers --> Server
    KeyValue --> Streams
    Objects --> Streams
    Publish --> Server
```

## Core Types

### Context

`Context` is a clonable handle containing:

- The underlying NATS `Client`.
- The JetStream API prefix, normally `$JS.API`.
- An optional context timeout.
- A semaphore limiting pending publish acknowledgments.
- An asynchronous channel used by the background acknowledgment task.
- Backpressure and acknowledgment-capacity settings.

Cloning a context is inexpensive because the NATS client and semaphore are shared. Resource handles returned by the context also retain a clone, allowing subsequent stream or consumer operations to use the same routing and timeout behavior.

### ContextBuilder

`ContextBuilder` uses a type-state marker (`Yes` or `No`) for its prefix configuration. `new` starts with the standard prefix. `api_prefix` or `domain` replaces it, while the remaining builder methods configure operational behavior.

Default settings in the implementation are:

| Setting | Default |
|---|---|
| API prefix | `$JS.API` |
| Context timeout | Unset; API requests follow the NATS connection timeout |
| Maximum pending acknowledgments | 5,000 |
| Dropped-ack background wait | 30 seconds |
| In-flight backpressure | Enabled in the implementation default |
| Acknowledgment-handler concurrency | Unbounded |

The builder's configuration is captured by `build`, which creates the semaphore, acknowledgment channel, and background acker task before returning the context.

### PublishAckFuture

`PublishAckFuture` represents the server acknowledgment for a publish. `publish`, `publish_with_headers`, and `send_publish` return it after the message has been submitted to the NATS client transport.

Awaiting the future:

1. Waits for the configured context acknowledgment timeout.
2. Converts a missing response into `TimedOut`.
3. Converts a closed reply channel into `BrokenPipe`.
4. Detects `NO_RESPONDERS` and reports `StreamNotFound`.
5. Decodes the JetStream response and maps optimistic-concurrency failures such as wrong last message ID or sequence.

If the future is dropped instead of awaited, its reply receiver and semaphore permit are handed to the background acker. This allows the permit to be released after the acknowledgment arrives or the configured dropped-ack wait expires.

### StreamNames and Streams

`StreamNames` and `Streams` implement `futures_util::Stream`:

- `StreamNames` pages through `STREAM.NAMES` and yields stream names.
- `Streams` pages through `STREAM.LIST` and yields `stream::Info` values.
- `stream_by_subject` uses the name iterator with a subject filter and returns the first match.

Both iterators retain an offset, pending page request, buffered page values, and completion state. They request the next page only when the current buffer is exhausted.

## Context Construction And Configuration

```mermaid
flowchart LR
    Client["NATS Client"] --> Builder["ContextBuilder::new"]
    Builder --> Prefix["Set API Prefix or Domain"]
    Prefix --> Policies["Set Timeout and Ack Policies"]
    Policies --> Build["build"]
    Build --> Semaphore["Create Ack Semaphore"]
    Build --> Acker["Spawn Background Acker"]
    Semaphore --> Context["Context"]
    Acker --> Context
```

### API Prefix And Domain

`api_prefix` accepts an arbitrary prefix. `domain` produces the standard domain form `$JS.{domain}.API`. The resulting prefix is prepended to every high-level JetStream request and to requests sent through `Context::send_request`.

Custom prefixes are important when JetStream is exposed through a domain, leaf node, or another server-side routing arrangement. The context does not discover the prefix; callers must configure it correctly.

### Timeout Policy

`ContextBuilder::timeout` and `Context::set_timeout` establish a context-level timeout for JetStream API requests, publish acknowledgments, and double acknowledgments.

When no context timeout is configured:

- API requests use the NATS connection request timeout.
- The default connection request timeout is 10 seconds unless changed by connection options.
- Publish acknowledgment waits use a five-second module default.
- Pull consumer requests remain governed by their own expiration setting.
- Background recovery requests use a ten-second fallback when neither context nor connection timeout is configured.

A request-level timeout takes precedence over the context timeout for raw requests that provide one.

### Acknowledgment Backpressure

Every publish reserves one permit from the context semaphore. The permit remains held until the acknowledgment is awaited or the dropped future is processed by the background acker.

With backpressure enabled, a publish waits for capacity. With backpressure disabled, it fails immediately with `PublishErrorKind::MaxAckPending` when the configured capacity is exhausted. Payload-size validation occurs before acquiring a permit, preventing an oversized message from consuming acknowledgment capacity.

`concurrency_limit` bounds the number of dropped acknowledgment receivers processed concurrently by the background task. It does not change the maximum number of pending publishes; `max_ack_inflight` controls that capacity.

## Request And Publish Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Context
    participant Client
    participant JetStream
    Caller->>Context: request or publish
    Context->>Context: Validate subject and apply timeout
    Context->>Client: Send prefixed request or publish
    Client->>JetStream: NATS request/reply message
    JetStream-->>Client: Response or publish acknowledgment
    Client-->>Context: Reply message
    Context->>Context: Deserialize and map errors
    Context-->>Caller: Result or PublishAckFuture
```

### High-Level Requests

`Context::request` accepts a subject, serializable payload, and expected response type. It serializes the payload as JSON, prefixes the subject, sends a request/reply message, and deserializes the returned JSON into the caller's type.

`Context::send_request` performs the lower-level equivalent without waiting for a response. It automatically prefixes the subject, creates an inbox when needed, and publishes with or without headers. This is intended for extension code and operations where the caller owns reply-subscription handling.

The `Requester`, `RequestSender`, `Publisher`, `ClientProvider`, and `TimeoutProvider` traits expose these capabilities through reusable abstractions.

### Publishing

The publishing API has three levels:

| Method | Purpose |
|---|---|
| `publish` | Publishes a payload to a subject and returns an acknowledgment future. |
| `publish_with_headers` | Publishes a payload with a `HeaderMap`. |
| `send_publish` | Publishes a fully built `PublishMessage`, including message IDs and optimistic-concurrency headers. |

The subject is validated by the underlying client. The message size is checked before acknowledgment capacity is reserved. A NATS inbox is then created, the request is submitted, and a `PublishAckFuture` is returned.

## Stream Lifecycle

The context provides both direct lifecycle methods and convenience methods:

| Operation | Method | Behavior |
|---|---|---|
| Create | `create_stream` | Validates and creates a stream, returning a stream handle. |
| Retrieve | `get_stream` | Validates the name and fetches stream information. |
| Lightweight retrieve | `get_stream_no_info` | Creates a local handle without checking the server. |
| Get or create | `get_or_create_stream` | Fetches information and creates the stream only on a not-found response. |
| Update | `update_stream` | Updates an existing stream configuration. |
| Create or update | `create_or_update_stream` | Attempts update first, then creates on not-found. |
| Delete | `delete_stream` | Deletes a stream and returns `DeleteStatus`. |
| Search | `stream_by_subject` | Finds the first stream matching a subject. |
| Enumerate names | `stream_names` | Returns a paginated stream of names. |
| Enumerate details | `streams` | Returns a paginated stream of `stream::Info` values. |

Stream names are validated before requests are sent. Creation also converts mirror and source domain settings into external API prefixes and rejects configurations that specify both a domain and an explicit external configuration.

`get_stream_no_info` is an optimization for callers that already know a valid stream name and will perform only one operation. It does not verify that the stream exists.

## Consumer Lifecycle

Consumer operations can be performed directly from the context when the caller does not need to retrieve a stream handle first:

- `get_consumer_from_stream` retrieves a consumer and converts its server configuration to the requested consumer type.
- `create_consumer_on_stream` creates or updates a consumer.
- `update_consumer_on_stream` updates an existing consumer when the `server_2_10` feature is enabled.
- `create_consumer_strict_on_stream` creates a consumer only when it is absent or exactly compatible when the `server_2_10` feature is enabled.
- `delete_consumer_from_stream` removes a consumer from a stream.

Consumer subjects are built from the stream name, consumer name, and optional filter subject. The context validates stream and consumer names before issuing requests and maps server responses into consumer-specific errors.

```mermaid
flowchart TD
    ConsumerConfig["Consumer Configuration"] --> Action["Create, Update, or Create-Or-Update"]
    Action --> Subject["Build Consumer API Subject"]
    Subject --> Request["Context Request"]
    Request --> Response["JetStream Consumer Response"]
    Response --> Handle["Typed Consumer Handle"]
    Response --> Error["Consumer Error"]
```

## Key-Value And Object-Store Operations

These APIs are conditional on crate features.

### Key-Value Storage

When the `kv` feature is enabled, the context maps key-value buckets onto JetStream streams:

- Bucket `name` maps to stream `KV_{name}`.
- Normal bucket subjects use `$KV.{bucket}.>`.
- History maps to `max_messages_per_subject`.
- Replicas, limits, retention, storage, mirrors, sources, and optional compression are translated into stream configuration.
- Bucket retrieval validates the bucket and verifies that the backing stream has a valid per-subject message limit.

The available methods are `get_key_value`, `create_key_value`, `update_key_value`, `create_or_update_key_value`, and `delete_key_value`.

The account query performed during creation and update allows the implementation to validate account-dependent features such as limit markers. Invalid bucket names, excessive history, unsupported account capabilities, missing buckets, and JetStream failures are represented by key-value-specific error kinds.

### Object Storage

When the `object-store` feature is enabled, object-store buckets are also represented by streams:

- Bucket `name` maps to stream `OBJ_{name}`.
- Chunk data uses `$O.{bucket}.C.>`.
- Metadata uses `$O.{bucket}.M.>`.
- The generated stream enables rollups and direct access and uses new-message discard behavior.

The methods `create_object_store`, `get_object_store`, and `delete_object_store` manage this mapping and return an `ObjectStore` handle or an object-store-specific error.

```mermaid
flowchart LR
    Bucket["Logical Bucket"] --> Mapping["Context Mapping"]
    Mapping --> KVStream["KV_name Stream"]
    Mapping --> ObjStream["OBJ_name Stream"]
    KVStream --> KVStore["Key-Value Store Handle"]
    ObjStream --> ObjStore["Object Store Handle"]
    KVStore --> Server["JetStream Server"]
    ObjStore --> Server
```

## Account Queries

`query_account` sends the `INFO` JetStream API request and returns an `Account` value. A JetStream error response becomes `AccountErrorKind::JetStream`; missing responders become `JetStreamUnavailable`, and transport timeouts become `TimedOut`.

Account information is especially important to key-value configuration because some features depend on account request-level capabilities.

## Error Model

The module uses typed `Error<Kind>` aliases so callers can distinguish validation, transport, timeout, server, and resource-state failures. The principal categories include:

- **Request errors:** Invalid subjects, missing responders, timeouts, serialization failures, and response parsing failures.
- **Publish errors:** Missing streams, optimistic-concurrency conflicts, timeouts, broken pipes, exhausted acknowledgment capacity, oversized payloads, and other transport failures.
- **Stream errors:** Empty or invalid names, missing streams, unavailable JetStream, invalid responses, and server errors.
- **Consumer errors:** Invalid names, missing streams or consumers, offline consumers, and server responses.
- **Storage errors:** Invalid bucket names, missing buckets, unsupported configuration, and creation or update failures.

Conversions from low-level NATS and JetStream errors preserve the original error as a source where appropriate. This lets callers branch on the stable error kind while retaining diagnostic detail.

## Operational Guidance

### Choose A Publish Strategy

Await each `PublishAckFuture` when delivery confirmation is part of the operation's correctness. For batching, retain multiple futures and await them later. Do not use `wait_for_acks` as a general replacement for awaiting individual futures: it waits for all permits currently outstanding and may also include publishes issued after the call begins.

### Configure Capacity Deliberately

Set `max_ack_inflight` according to the application's publish concurrency and memory budget. Enable backpressure when slowing producers is preferable to failing publishes. Disable it when the caller needs immediate overload signals and can retry or shed work.

### Set Explicit Timeouts For Recovery

Use `ContextBuilder::timeout` for predictable API and acknowledgment behavior. The implementation protects background recovery operations with a ten-second fallback when both the context and connection have no timeout, but explicit configuration is preferable for production workloads.

### Use Lightweight Stream Handles Carefully

`get_stream_no_info` avoids an API request but does not check existence. Use it only when a later operation will perform the required server validation or when the existence assumption is intentional.

### Respect Feature Availability

Key-value and object-store methods are compiled only when their corresponding crate features are enabled. Consumer update and strict-create methods additionally depend on `server_2_10`, while some stream and storage configuration fields depend on later server feature flags.

## Component Reference

| Component | Role |
|---|---|
| `Context` | Shared JetStream operation handle and policy container. |
| `ContextBuilder` | Type-state builder for prefixes, domains, timeouts, and acknowledgment policies. |
| `PublishAckFuture` | Deferred publish acknowledgment and error conversion. |
| `StreamNames` | Paginated asynchronous stream-name iterator. |
| `Streams` | Paginated asynchronous stream-information iterator. |
| `traits` | Request, publish, client, timeout, and raw-send capability abstractions. |
| `PublishErrorKind` | Publish failure classification. |
| `RequestErrorKind` | Low-level JetStream request failure classification. |
| `CreateStreamErrorKind` | Stream creation and update failure classification. |
| `GetStreamErrorKind` | Stream lookup and deletion failure classification. |
| `ConsumerInfoErrorKind` | Consumer lookup failure classification. |
| `AccountErrorKind` | Account-query failure classification. |
| `KeyValueErrorKind` | Key-value lookup failure classification when enabled. |
| `ObjectStoreErrorKind` | Object-store lookup failure classification when enabled. |

## Summary

Jetstream Context centralizes the policies and transport mechanics required to use JetStream safely from asynchronous Rust code. It turns a NATS client into a domain-aware JetStream handle, provides bounded request and acknowledgment behavior, and unifies lifecycle management for streams, consumers, key-value stores, and object stores. Its paginated iterators and typed errors support both high-throughput application paths and precise operational handling.

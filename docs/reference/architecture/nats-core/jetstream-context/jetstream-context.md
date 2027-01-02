# Jetstream Context

The Jetstream Context module is the operational facade for JetStream in the `async_nats` Rust client. It binds a NATS client to a JetStream API prefix, applies request and acknowledgment policies, and exposes asynchronous operations for streams, consumers, account metadata, publishing, key-value buckets, and object-store buckets.

The implementation is provided by the NATS Rust Client library and is consumed at runtime by this repository's desktop application through `apps/desktop/src-tauri`. The source of truth is [`async-nats/src/jetstream/context.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/context.rs).

## Purpose And Scope

Jetstream Context centralizes the protocol details required to use JetStream:

- Builds API subjects from a standard prefix, custom prefix, or JetStream domain.
- Serializes JSON API requests and deserializes `Response` envelopes.
- Applies context, connection, or operation-specific timeouts.
- Publishes messages and manages publish acknowledgment futures.
- Creates, retrieves, updates, lists, and deletes streams.
- Creates and manages consumers without requiring a stream handle first.
- Adapts JetStream streams into key-value and object-store abstractions when the corresponding crate features are enabled.
- Provides paginated asynchronous streams for stream names and stream metadata.
- Converts transport, protocol, validation, and JetStream server failures into typed error kinds.

Jetstream Context is not a separate network service. It is an in-process, cloneable handle over an underlying NATS `Client`.

## Architecture Overview

```mermaid
flowchart TD
    App["Desktop Application"] --> Context["Jetstream Context"]
    Context --> Builder["Context Builder"]
    Context --> Client["NATS Client"]
    Context --> Api["JetStream JSON API"]
    Context --> Ack["Publish Acknowledgment Handler"]
    Api --> Stream["Streams"]
    Api --> Consumer["Consumers"]
    Api --> Account["Account Information"]
    Api --> Kv["Key-Value Buckets"]
    Api --> ObjectStore["Object-Store Buckets"]
    Stream --> Server["NATS Server with JetStream"]
    Consumer --> Server
    Account --> Server
    Kv --> Server
    ObjectStore --> Server
```

The `Context` owns a cloned NATS client, the resolved API prefix, timeout configuration, and a semaphore used to bound outstanding publish acknowledgments. Stream, consumer, key-value, and object-store handles retain a context clone so subsequent operations use the same connection and policy.

## Context Construction

### Default Construction

`Context::new` is crate-internal and creates a context through `ContextBuilder::default`. The public JetStream constructors in the surrounding JetStream module use the equivalent default configuration.

`ContextBuilder::new` starts with these defaults:

| Setting | Default | Effect |
| --- | --- | --- |
| API prefix | `$JS.API` | Targets the standard JetStream API subjects |
| Context timeout | Unset | API requests use the connection timeout; publish acknowledgments use five seconds |
| Maximum in-flight acknowledgments | `5,000` | Bounds retained publish acknowledgment permits |
| Acknowledgment cleanup timeout | 30 seconds | Bounds background waits for dropped acknowledgment futures |
| In-flight backpressure | Enabled in the implementation default | Waits for an acknowledgment permit when capacity is exhausted |
| Acker concurrency | Unset | Allows Tokio to process all queued dropped-future acknowledgments concurrently |

The builder uses a type-state marker, `Yes` or `No`, to track whether a prefix assignment has occurred. `api_prefix` and `domain` return a builder with the selected prefix, while the remaining settings preserve the prior builder values.

### Prefix And Domain Selection

- `api_prefix` accepts a complete API prefix such as `MY.JS.API`.
- `domain` constructs the standard domain form `$JS.<domain>.API`.
- The context prepends its configured prefix to subjects passed to `request` and `send_request`.

Stream mirror and source configurations that specify a domain are converted to an external API prefix. The implementation rejects configurations that specify both a domain and an explicit external configuration.

### Builder Example

```rust
use std::time::Duration;
use async_nats::jetstream::context::ContextBuilder;

let context = ContextBuilder::new()
    .domain("production")
    .timeout(Duration::from_secs(20))
    .ack_timeout(Duration::from_secs(45))
    .max_ack_inflight(1_000)
    .backpressure_on_inflight(true)
    .concurrency_limit(Some(64))
    .build(client);
```

## Request And Timeout Model

### Request Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Context
    participant Client
    participant JetStream
    Caller->>Context: request(subject, payload)
    Context->>Context: Serialize payload as JSON
    Context->>Context: Prefix subject and apply timeout
    Context->>Client: Send request with reply inbox
    Client->>JetStream: Publish request
    JetStream-->>Client: JSON response envelope
    Client-->>Context: Reply message
    Context->>Context: Deserialize Response
    Context-->>Caller: Typed result or RequestError
```

`request` is the typed JSON API operation. It serializes the payload, prefixes the subject, sends a request through the NATS client, and deserializes the reply into the caller's requested type. `send_request` is the lower-level, no-response-waiting variant. It preserves a caller-supplied inbox when present and supports request headers.

Timeout precedence is:

1. A timeout explicitly attached to the raw request.
2. The context timeout configured by `ContextBuilder::timeout` or `set_timeout`.
3. The underlying connection request timeout for API requests.

When no context timeout is configured, publish acknowledgment futures use the five-second `DEFAULT_TIMEOUT`. Background recovery requests use a ten-second fallback when neither the context nor the connection has a timeout, preventing silent indefinite waits.

The `Requester`, `RequestSender`, `Publisher`, `ClientProvider`, and `TimeoutProvider` traits expose these behaviors to generic code and extension crates. The `Context` implementation also bridges the client-level requester and publisher traits.

## Publishing And Acknowledgments

### Publish Lifecycle

```mermaid
flowchart TD
    Start["Publish Request"] --> Validate["Validate Subject And Payload"]
    Validate --> Permit["Acquire Acknowledgment Permit"]
    Permit --> Inbox["Create Reply Inbox"]
    Inbox --> Send["Send JetStream Publish Command"]
    Send --> Future["Return Publish Acknowledgment Future"]
    Future --> Await["Caller Awaits Future"]
    Await --> Parse["Parse Server Response"]
    Parse --> Release["Release Permit"]
    Future --> Drop["Future Dropped"]
    Drop --> Background["Background Acker Waits"]
    Background --> Release
```

The primary publishing operations are:

- `publish` accepts a subject and payload.
- `publish_with_headers` adds a NATS `HeaderMap`.
- `send_publish` accepts a `PublishMessage`, including payload, headers, and publish expectations.

Publishing validates the subject and checks the payload plus headers against the server's maximum payload size before acquiring a permit. It then sends a request command with a generated inbox and returns `PublishAckFuture` without waiting for the server acknowledgment.

`PublishAckFuture` implements `IntoFuture`, so it can be awaited directly. Awaiting applies the context-derived acknowledgment timeout, recognizes a no-responders response as `StreamNotFound`, parses the JetStream response envelope, and maps optimistic-concurrency failures to `WrongLastMessageId` or `WrongLastSequence`.

If the future is dropped without being awaited, its reply receiver and semaphore permit are passed to the background acker. The acker waits for the reply up to `ack_timeout`, then releases the permit. This prevents abandoned futures from permanently exhausting the in-flight acknowledgment capacity.

### Backpressure Behavior

When backpressure is enabled, `send_publish` waits asynchronously for an available semaphore permit. When it is disabled, it returns `PublishErrorKind::MaxAckPending` immediately if the configured capacity is exhausted. `wait_for_acks` acquires all permits and is intended mainly for tests or explicit batching barriers; it can also include acknowledgments created after the call begins.

## Stream Management

The context provides direct stream lifecycle operations:

| Operation | Behavior |
| --- | --- |
| `create_stream` | Validates the name, submits `STREAM.CREATE`, and returns a stream handle with server info |
| `get_stream` | Validates the name, requests `STREAM.INFO`, and returns a populated handle |
| `get_stream_no_info` | Validates the name and creates a handle without contacting the server |
| `get_or_create_stream` | Reads stream info and creates the stream only on a not-found response |
| `update_stream` | Submits `STREAM.UPDATE` and returns updated stream information |
| `create_or_update_stream` | Attempts update first, then creates when the stream is not found |
| `delete_stream` | Submits `STREAM.DELETE` and returns `DeleteStatus` |
| `stream_by_subject` | Validates a subject and returns the first matching stream name |
| `stream_names` | Returns a paginated asynchronous stream of names |
| `streams` | Returns a paginated asynchronous stream of full stream information |

Stream names are validated before requests. Empty names and names rejected by the library's JetStream naming rules produce typed errors rather than network calls. `get_stream_no_info` is useful when many streams will receive one operation each; `get_stream` is more appropriate when several operations will use the same stream and its metadata is needed.

The listing types, `StreamNames` and `Streams`, implement `futures_util::Stream`. They request pages using `STREAM.NAMES` and `STREAM.LIST`, track offsets, buffer page results, and terminate when the server-reported total has been consumed.

## Consumer Management

Consumer operations can be performed directly from the context, avoiding an intermediate stream lookup:

- `get_consumer_from_stream` requests consumer information and constructs the requested typed consumer.
- `create_consumer_on_stream` creates or updates a consumer according to the server's normal behavior.
- `create_consumer_strict_on_stream` is available with `server_2_10` and fails when an existing consumer differs from the requested configuration.
- `update_consumer_on_stream` is available with `server_2_10` and fails when the consumer does not already exist.
- `delete_consumer_from_stream` removes a consumer and returns its deletion status.

Consumer subjects are built from the stream name, consumer name or durable name, and an optional filter subject. Consumer configuration is converted through `IntoConsumerConfig`; the returned server configuration is converted back through `FromConsumer` so callers receive the requested consumer type, such as a pull consumer.

The context delegates ongoing consumer behavior to the consumer module. Pull, push, ordered, acknowledgment, and delivery semantics therefore remain owned by the consumer components rather than being duplicated here.

## Account Information

`query_account` sends the `INFO` JetStream API request and returns the account's limits and tier information. Key-value configuration uses this account data when translating bucket settings into stream settings, including feature and limit checks for supported history and message marker behavior.

An unavailable JetStream endpoint becomes `AccountErrorKind::JetStreamUnavailable`. Timeouts, JetStream response errors, and other request failures are retained as distinct `AccountErrorKind` variants where possible.

## Key-Value Integration

When the `kv` feature is enabled, the context maps key-value buckets onto streams:

- `get_key_value` locates the `KV_<bucket>` stream and validates that it is suitable for key-value use.
- `create_key_value` converts key-value configuration into a stream configuration and creates the backing stream.
- `update_key_value` updates the backing stream and returns a `Store` handle.
- `create_or_update_key_value` uses the stream create-or-update path.
- `delete_key_value` deletes the backing stream.

The conversion applies the `$KV.<bucket>.>` subject convention, history limits, replica defaults, storage settings, value-size limits, retention-related fields, mirroring or sourcing, and supported compression or marker settings. Bucket names are validated before any server request. A history beyond the library's supported maximum becomes `TooLongHistory`; unsupported account-level marker capabilities become `LimitMarkersNotSupported`.

Mirrored buckets may use the source or external API prefix recorded in stream metadata. The resulting `Store` retains the appropriate local and remote publish prefixes so bucket operations continue to address the correct JetStream domain.

## Object-Store Integration

When the `object-store` feature is enabled, object-store buckets are also represented by streams:

- `create_object_store` creates an `OBJ_<bucket>` stream with chunk and metadata subjects.
- `get_object_store` retrieves the backing stream and returns an `ObjectStore` handle.
- `delete_object_store` deletes the backing stream.

The created stream uses object-store-oriented settings such as new-message discard behavior, rollup, direct access, configured storage, replication, placement, maximum age, and maximum bytes. Server 2.10 compression is enabled when requested and compiled into the client.

## Error Model

The module uses the library's generic typed `Error<K>` wrapper. Error kinds preserve the layer at which a failure occurred:

| Error family | Representative causes |
| --- | --- |
| `RequestError` | Invalid subject, timeout, no responders, serialization, transport, or response parsing |
| `PublishError` | Stream missing, publish timeout, broken pipe, acknowledgment conflict, payload too large, or acknowledgment capacity exhausted |
| `CreateStreamError` | Invalid name, unavailable JetStream, timeout, invalid domain/external combination, or server rejection |
| `GetStreamError` | Empty or invalid name, request failure, or JetStream rejection |
| `GetStreamByNameError` | Invalid subject, no matching stream, request failure, or JetStream rejection |
| `ConsumerInfoError` | Invalid name, missing stream or consumer, offline consumer, timeout, or request failure |
| `AccountError` | Timeout, unavailable JetStream, JetStream response error, or other request failure |
| `KeyValueError` and related errors | Invalid bucket, missing backing stream, invalid history, unsupported markers, timeout, or JetStream failure |
| `ObjectStoreError` and related errors | Invalid bucket, missing backing stream, or bucket creation/deletion failure |

The conversion implementations normalize lower-level NATS request errors into JetStream-specific meanings. For example, no responders generally indicates that JetStream is unavailable for management requests, while a no-responders publish acknowledgment indicates that no stream accepted the publish subject.

## Operational Flow

```mermaid
flowchart LR
    Configure["Configure Context"] --> Connect["Use NATS Client"]
    Connect --> Manage["Manage Streams And Consumers"]
    Manage --> Publish["Publish Messages"]
    Publish --> AwaitAck["Await Or Defer Acknowledgments"]
    Manage --> Storage["Use Key-Value Or Object Store"]
    AwaitAck --> Errors["Handle Typed Errors"]
    Storage --> Errors
```

A typical application flow is to establish a NATS connection, create a default or domain-scoped context, ensure the required stream exists, create or retrieve a consumer, and publish or consume data through the returned handles. The context should be cloned rather than reconstructed when related operations need identical prefix and timeout behavior.

## Feature And Server Compatibility

Key-value and object-store methods are conditionally compiled behind their respective crate features. Strict consumer creation, consumer updates, compression fields, and message marker settings are additionally guarded by server-version features. Consumers of the library should enable only the features supported by their deployment and should treat feature-gated methods as unavailable when the corresponding feature is not compiled.

The context does not negotiate every feature at runtime. Server responses remain authoritative, and server-side incompatibilities are returned through the typed JetStream error variants.

## Core Component Reference

| Component | Responsibility |
| --- | --- |
| `Context` | Cloneable JetStream operation and policy handle |
| `ContextBuilder` | Configures prefix, domain, timeouts, acknowledgment capacity, backpressure, and acker concurrency |
| `PublishAckFuture` | Deferred publish acknowledgment with timeout and permit cleanup |
| `StreamNames` | Paginated asynchronous stream-name iterator |
| `Streams` | Paginated asynchronous stream-information iterator |
| `traits::Requester` | Typed JSON request abstraction |
| `traits::RequestSender` | Fire-and-return request abstraction |
| `traits::Publisher` | Publish abstraction for payloads and outbound messages |
| `traits::ClientProvider` | Access to the underlying NATS client |
| `traits::TimeoutProvider` | Access to the effective context timeout |
| `PublishErrorKind` | Publish and acknowledgment failure classification |
| `RequestErrorKind` | Request failure classification |
| `ConsumerAction` | Internal create, update, or create-or-update selection |

## Usage Guidance

- Prefer the higher-level stream and consumer methods over `request` for normal JetStream management.
- Use `request` only when the typed API does not expose the required JetStream operation; it expects a subject relative to the configured API prefix.
- Set a context timeout for production workloads with known latency bounds, especially when the connection timeout is disabled.
- Size `max_ack_inflight` for the application's publish concurrency and acknowledgment latency.
- Choose backpressure deliberately: enabled mode smooths bursts by waiting, while disabled mode fails fast with `MaxAckPending`.
- Await publish acknowledgment futures when delivery confirmation matters. Dropping them is supported, but confirmation is delegated to the background acker.
- Use `get_stream_no_info` only when avoiding an existence lookup is intentional; it does not prove that the stream exists.
- Treat `create_or_update_stream` as an update-or-create operation, not a configuration compatibility check. The implementation documents that it does not validate whether an existing stream matches every requested field.
- Keep bucket naming and stream naming rules in mind because key-value and object-store operations depend on backing stream names.

## Source And Ownership

Jetstream Context belongs to the `async_nats` artifact in the NATS Rust Client library. This repository consumes that library rather than defining the context implementation locally. Changes to request subjects, timeout behavior, acknowledgment handling, feature gates, or error conversion should therefore be reviewed against the pinned library source and the NATS server API behavior.

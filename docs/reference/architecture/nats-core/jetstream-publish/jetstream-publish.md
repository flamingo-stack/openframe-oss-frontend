# Jetstream Publish

The Jetstream Publish module defines the acknowledgment returned by NATS JetStream after a message is successfully published. Its core component is the Rust `PublishAck` structure from the `async_nats` artifact, consumed at runtime by the OpenFrame desktop application through the NATS Rust client.

`PublishAck` is a small, deserializable result object. It records where JetStream stored a message, the stream sequence assigned to it, whether the server treated it as a duplicate, and optional metadata for counters and atomic batch publishing.

## Module Scope

Jetstream Publish is a data-contract module rather than a publisher implementation. The actual network operation is coordinated by the JetStream context and the lower-level NATS client. Once the server accepts a message, its acknowledgment payload is decoded into `PublishAck`.

The implementation is supplied by the [NATS Rust Client `publish.rs` source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/publish.rs). In this repository, that functionality arrives through the pinned `async_nats` dependency.

## Architecture Overview

The module sits at the boundary between a JetStream server response and application code. The JetStream context initiates publishing, the NATS client transports the request and response, and `serde` converts the acknowledgment payload into a strongly typed Rust value.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Context["JetStream Context"]
    Context --> Client["NATS Rust Client"]
    Client --> Server["JetStream Server"]
    Server --> AckPayload["Publish Acknowledgment"]
    AckPayload --> Serde["Serde Deserialization"]
    Serde --> PublishAck["PublishAck"]
    PublishAck --> App
```

## Core Component

### PublishAck

`PublishAck` is a public Rust structure with `Debug`, `Default`, `Deserialize`, `Clone`, `PartialEq`, and `Eq` implementations. These traits support routine acknowledgment handling, including deserialization, logging, default construction in tests, cloning, and value comparisons.

Its fields are:

| Field | Wire name | Type | Meaning |
| --- | --- | --- | --- |
| `stream` | `stream` | `String` | Name of the stream that stored the message. |
| `sequence` | `seq` | `u64` | Stream sequence assigned to the published message. |
| `domain` | `domain` | `String` | JetStream domain associated with the publish operation. Defaults to an empty string when omitted. |
| `duplicate` | `duplicate` | `bool` | Indicates that the server identified the publish as a duplicate. Defaults to `false`. |
| `value` | `val` | `Option<String>` | Optional counter value, used when the target stream has counters enabled. |
| `batch_id` | `batch` | `Option<String>` | Identifier of the committed atomic batch. Available with the `server_2_14` feature. |
| `batch_size` | `count` | `Option<u64>` | Number of messages persisted in the committed atomic batch, excluding an end-of-batch-only commit message. Available with the `server_2_14` feature. |

The `seq`, `val`, `batch`, and `count` names are wire-format names. Rust callers use the clearer `sequence`, `value`, `batch_id`, and `batch_size` names.

## Acknowledgment Data Model

A normal acknowledgment identifies the stream and assigned sequence. Optional fields preserve compatibility with servers or stream configurations that do not return additional metadata.

```rust
use async_nats::jetstream::publish::PublishAck;

fn summarize_ack(ack: &PublishAck) -> String {
    let duplicate_state = if ack.duplicate {
        "duplicate"
    } else {
        "new"
    };

    format!(
        "{} message in stream {} at sequence {}",
        duplicate_state, ack.stream, ack.sequence
    )
}
```

The example consumes an already decoded acknowledgment. Publishing itself remains the responsibility of the JetStream context and NATS client layers.

## Publish Flow

The acknowledgment lifecycle is a response flow: application code requests a publish, JetStream persists or deduplicates the message, and the returned response is deserialized into `PublishAck`.

```mermaid
sequenceDiagram
    participant App as OpenFrame Desktop Application
    participant Context as JetStream Context
    participant Client as NATS Rust Client
    participant Server as JetStream Server

    App->>Context: Request message publish
    Context->>Client: Send JetStream publish request
    Client->>Server: Publish subject and payload
    Server-->>Client: Acknowledgment payload
    Client-->>Context: Deserialize response
    Context-->>App: Return PublishAck
```

## Field Semantics

### Stream And Sequence

`stream` and `sequence` together identify the message's position in JetStream. A caller can use them for logging, correlation, or subsequent stream-aware processing. The sequence is represented as `u64`, matching the expected range of JetStream stream sequences.

### Domain

`domain` identifies the JetStream domain that handled the publish. It is optional in the wire response and therefore uses a default empty string when absent. Consumers should treat an empty value as “not supplied” rather than as a meaningful domain name.

### Duplicate Detection

`duplicate` reports server-side duplicate detection. A `true` value means the publish was accepted as a duplicate according to JetStream's message identity rules. It does not mean that deserialization failed or that the request was rejected. Callers should use this flag when distinguishing a newly persisted message from an idempotent retry.

### Counter Values

`value` is populated only for streams with counters enabled. Because the server may omit it for ordinary streams, the field is an `Option<String>`. The string representation is preserved by the contract instead of being converted to a numeric type in this module.

### Atomic Batch Metadata

When the `server_2_14` feature is enabled, `batch_id` and `batch_size` represent the final acknowledgment for an atomic batch publish:

- `batch_id` identifies the committed batch.
- `batch_size` reports how many messages were persisted.
- The reported count excludes an end-of-batch-only commit message.

Both fields remain optional because they are specific to the final batch acknowledgment and are not present on ordinary publishes.

## Serialization And Compatibility

`PublishAck` derives `serde::Deserialize`, so the module accepts the JSON-like acknowledgment representation emitted by JetStream. The implementation uses field renames for protocol abbreviations and defaults for fields introduced as optional server capabilities.

This design provides compatibility across response variants:

```mermaid
flowchart TD
    Response["JetStream Response"] --> Required["stream and seq"]
    Response --> Optional["domain, duplicate, and val"]
    Response --> Batch["batch and count when supported"]
    Required --> Decode["Serde Decode"]
    Optional --> Decode
    Batch --> Decode
    Decode --> Result["PublishAck"]
```

The compatibility behavior is intentional:

- Required stream identity and sequence data are represented directly.
- Missing `domain` becomes an empty string.
- Missing `duplicate` becomes `false`.
- Missing counter and batch metadata remain `None`.
- Batch fields are compiled only when the corresponding server feature is enabled.

## Relationship To Neighboring Modules

Jetstream Publish works with several neighboring areas in the `async_nats` artifact:

- The JetStream context coordinates stream operations and exposes the publish operation to callers.
- The JetStream message model supplies publish-message data and publish-related headers.
- The stream model describes stream configuration and state, including counter or batch-related capabilities.
- The base NATS client manages transport, requests, replies, and connection state.
- The JetStream response model represents protocol responses surrounding the acknowledgment.

These modules are dependencies in the runtime flow, but `PublishAck` itself remains deliberately focused on the successful publish result. It does not manage connections, retry policy, stream creation, message payload construction, or consumer delivery.

## Error And Retry Considerations

`PublishAck` represents a successful acknowledgment payload. Transport failures, request timeouts, server errors, and malformed responses are handled by surrounding NATS and JetStream layers rather than by this structure.

For retry-aware callers:

1. Treat receipt of `PublishAck` as evidence that the server returned a valid publish acknowledgment.
2. Inspect `duplicate` before deciding whether the operation was a first write or an idempotent retry.
3. Use `stream` and `sequence` for durable correlation in logs or follow-up operations.
4. Do not assume `domain`, `value`, `batch_id`, or `batch_size` is present.
5. Keep retry and error handling outside the acknowledgment data model.

## Testing And Observability

Because `PublishAck` derives `Default`, `Clone`, `PartialEq`, and `Eq`, tests can construct expected values and compare decoded acknowledgments directly. The `Debug` implementation supports structured diagnostic output without requiring custom formatting.

Useful assertions should cover:

- Mapping of `seq` to `sequence`.
- Defaulting of an omitted `domain` to an empty string.
- Defaulting of an omitted `duplicate` flag to `false`.
- Mapping of `val` to `value`.
- Presence and absence of batch metadata under the `server_2_14` feature.
- Correct interpretation of duplicate acknowledgments.

## Runtime Dependencies

The module is delivered through the following dependency chain recorded for OpenFrame OSS Frontend:

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> AsyncNats["async_nats 0.53.1"]
    AsyncNats --> NatsRepo["NATS Rust Client"]
    PublishModule["Jetstream Publish"] --> AsyncNats
    PublishModule --> Serde["Serde Deserialization"]
```

The source implementation belongs to the NATS Rust Client repository, not to the OpenFrame OSS Frontend repository. The frontend consumes the published Rust client artifact through its desktop application runtime.

## Operational Guidance

When integrating a publish acknowledgment into application behavior:

- Prefer the stream and sequence as the primary persistence identity.
- Preserve the duplicate flag when reporting publish outcomes.
- Handle optional metadata defensively because fields vary by server capability and stream configuration.
- Gate batch-specific behavior on the availability of the `server_2_14` feature and the presence of the optional fields.
- Keep protocol-specific field names at the deserialization boundary and use Rust field names elsewhere.

## Summary

Jetstream Publish provides the typed acknowledgment contract for successful JetStream message publishing. Its single core component, `PublishAck`, translates the server response into a stable Rust value while preserving stream placement, sequence identity, duplicate status, counter metadata, and optional atomic batch information. Publishing, transport, retries, and stream management remain in the surrounding JetStream and NATS client modules.

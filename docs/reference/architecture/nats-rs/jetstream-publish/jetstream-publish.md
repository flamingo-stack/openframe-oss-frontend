# Jetstream Publish

The Jetstream Publish module defines the acknowledgment value returned by the Rust `async_nats` JetStream client after a message has been published. Its single public component, `PublishAck`, converts the server's JSON acknowledgment into a typed Rust value that callers can inspect for stream placement, sequencing, deduplication, counter results, and, when enabled, atomic batch metadata.

The implementation belongs to the `async_nats` artifact supplied by the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). In this application, the library code is run by the desktop application under `apps/desktop/src-tauri`.

## Module Scope

Jetstream Publish is a response-model module rather than a publishing transport. It does not open connections, send protocol commands, select streams, or retry messages. Those responsibilities belong to the surrounding `async_nats` JetStream client. This module provides the data structure used after the server has accepted a publish operation.

```mermaid
flowchart LR
    Caller["Desktop Application"] --> Client["async_nats JetStream Client"]
    Client --> Server["NATS JetStream Server"]
    Server --> Client
    Client --> Ack["PublishAck"]
    Ack --> Caller
```

## Component Overview

| Component | Type | Responsibility |
| --- | --- | --- |
| `PublishAck` | Public Rust struct | Represents the server acknowledgment for a successfully published JetStream message. |

`PublishAck` derives `Debug`, `Default`, `Deserialize`, `Clone`, `PartialEq`, and `Eq`. These derives make the acknowledgment easy to deserialize, inspect during diagnostics, construct in tests, copy when needed, and compare with expected values.

The structure is defined in the upstream library source at [`async-nats/src/jetstream/publish.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/publish.rs).

## Architecture

The module sits at the boundary between a JetStream server response and application code. The publish client receives an acknowledgment payload, Serde maps the wire field names to Rust fields, and application code consumes the resulting `PublishAck` value.

```mermaid
flowchart TD
    PublishRequest["Publish Request"] --> JetStreamClient["JetStream Client"]
    JetStreamClient --> NatsServer["NATS JetStream Server"]
    NatsServer --> AckPayload["Publish Acknowledgment Payload"]
    AckPayload --> Serde["Serde Deserialization"]
    Serde --> PublishAck["PublishAck"]
    PublishAck --> Application["Application Logic"]
```

### Dependency Boundaries

The module has a deliberately small direct dependency surface:

- **Serde** supplies `Deserialize`, allowing a server acknowledgment to be decoded from its serialized representation.
- **Rust standard library types** supply `String`, `u64`, and `Option<String>`.
- **Feature configuration** controls the availability of atomic batch fields for servers supporting the `server_2_14` capability.

The module is consumed through the `async_nats` artifact. The repository's ecosystem metadata records that the frontend repository consumes the NATS Rust Client through its Rust application code; the current component header identifies the runtime location as `apps/desktop/src-tauri`.

## Publish Acknowledgment Data Model

`PublishAck` contains the following fields:

| Rust field | Wire name | Type | Meaning | Default behavior |
| --- | --- | --- | --- | --- |
| `stream` | `stream` | `String` | Name of the stream that accepted the message. | Required by the struct definition. |
| `sequence` | `seq` | `u64` | Sequence number assigned to the published message within the stream. | Required wire field; mapped from `seq`. |
| `domain` | `domain` | `String` | JetStream domain in which the message was published. | Defaults to an empty string when omitted. |
| `duplicate` | `duplicate` | `bool` | Indicates whether the server identified the publish as a duplicate. | Defaults to `false` when omitted. |
| `value` | `val` | `Option<String>` | Counter value returned when publishing to a stream with counters enabled. | Defaults to `None` when omitted. |
| `batch_id` | `batch` | `Option<String>` | Identifier of the committed atomic batch. Available with the `server_2_14` feature. | Defaults to `None` when omitted. |
| `batch_size` | `count` | `Option<u64>` | Number of messages persisted in the committed atomic batch, excluding an end-of-batch-only commit message. Available with the `server_2_14` feature. | Defaults to `None` when omitted. |

The `seq`, `val`, `batch`, and `count` mappings are expressed with Serde rename attributes. Optional server response fields use Serde defaults so older or ordinary publish acknowledgments can be decoded without requiring fields that are not applicable to the operation.

## Acknowledgment Flow

A normal publish acknowledgment contains stream and sequence information. Optional fields enrich the result when the server or publish mode provides additional information.

```mermaid
flowchart TD
    Response["Server Response"] --> Decode["Deserialize Response"]
    Decode --> Required["Read Stream and Sequence"]
    Required --> Optional["Read Optional Metadata"]
    Optional --> Duplicate["Duplicate Result"]
    Optional --> Counter["Counter Value"]
    Optional --> Batch["Atomic Batch Metadata"]
    Required --> Result["PublishAck Result"]
    Duplicate --> Result
    Counter --> Result
    Batch --> Result
```

### Normal Publish

For a regular successful publish, callers use `stream` to identify the destination and `sequence` to identify the persisted message position. `domain` may identify the JetStream domain when the server includes it.

### Duplicate Publish

When the server determines that a publish is a duplicate, `duplicate` is `true`. The acknowledgment still carries the stream and sequence associated with the accepted or previously recorded message, allowing callers to distinguish idempotent replay from a newly persisted message.

### Counter-Enabled Stream

For streams with counters enabled, the server may return a counter result through `value`. Because the field is optional, callers must handle `None` for ordinary streams or acknowledgments that do not include a counter value.

### Atomic Batch Publish

When compiled with the `server_2_14` feature, the structure can represent the final acknowledgment for an atomic batch. `batch_id` identifies the committed batch and `batch_size` reports how many messages were persisted. The documented count excludes an end-of-batch-only commit message.

## Serialization and Compatibility

`PublishAck` is deserialization-oriented. The `Deserialize` derive and field attributes define how server response fields become Rust values:

1. The server returns a serialized acknowledgment.
2. Serde maps `seq` to `sequence`, `val` to `value`, `batch` to `batch_id`, and `count` to `batch_size`.
3. Missing optional fields are populated with their declared defaults.
4. The resulting value is exposed as a strongly typed `PublishAck`.

The batch fields are conditionally compiled. Builds without `server_2_14` do not expose `batch_id` or `batch_size`; builds with that feature expose them and annotate their generated API documentation with the same feature requirement. This keeps the public model aligned with the server capability selected by the library build.

```mermaid
flowchart LR
    Wire["Wire Field Names"] --> Mapping["Serde Field Mapping"]
    Mapping --> Typed["Typed PublishAck Fields"]
    Typed --> Consumer["Publish Result Consumer"]
    Feature["server_2_14 Feature"] -.-> BatchFields["Batch Fields"]
    Mapping --> BatchFields
    BatchFields --> Typed
```

## Consumer Responsibilities

Callers of `PublishAck` should:

- Treat `stream` and `sequence` as the primary location of the published message.
- Check `duplicate` when publish idempotency or replay behavior matters.
- Treat an empty `domain` as the absence of a domain value rather than assuming a domain was returned.
- Check `value` before using counter-specific results.
- Use `batch_id` and `batch_size` only in builds where `server_2_14` is enabled, and only when handling atomic batch acknowledgments.
- Avoid assuming that every acknowledgment contains every optional field.

## Error and Boundary Considerations

`PublishAck` represents a successful acknowledgment; it is not an error type and does not describe connection failures, rejected publishes, timeouts, or deserialization failures. Those conditions are handled by the surrounding client and result types before application code receives a usable acknowledgment.

The struct also does not validate business-level relationships between fields. For example, it stores the server-provided sequence and optional batch metadata but does not itself verify that a batch count is nonzero or that a duplicate flag is consistent with another field. Such interpretation belongs to the caller or to higher-level JetStream logic.

## Operational Sequence

The following sequence shows the module's role in a publish operation. Transport and server behavior are outside this module; the module begins when an acknowledgment payload is available for decoding.

```mermaid
sequenceDiagram
    participant App as Application
    participant Client as JetStream Client
    participant Server as NATS Server
    App->>Client: Publish message
    Client->>Server: Send JetStream publish request
    Server-->>Client: Return publish acknowledgment
    Client->>Client: Deserialize acknowledgment
    Client-->>App: Return PublishAck
    App->>App: Inspect stream, sequence, and metadata
```

## Testing and Maintenance Notes

Because `PublishAck` derives `Default`, `PartialEq`, and `Eq`, tests can construct expected acknowledgments and compare them directly with decoded results. `Clone` supports retaining a copy when an acknowledgment must be passed through more than one layer, while `Debug` supports diagnostic output.

Changes to this module should preserve the server wire mappings and the optional-field defaults unless the corresponding NATS JetStream acknowledgment contract changes. Any new server capability should follow the existing conditional-compilation pattern when it is not available across all supported server versions.

## Summary

Jetstream Publish is the typed acknowledgment boundary for JetStream message publication in the `async_nats` library. Its `PublishAck` structure captures the destination stream, assigned sequence, domain, duplicate status, counter result, and optional atomic batch metadata. The module is intentionally narrow: it models a successful server response, while the surrounding JetStream client owns transport, publishing, and failure handling.

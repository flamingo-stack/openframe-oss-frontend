# Jetstream Response

The Jetstream Response module defines the low-level result envelope used when the NATS Rust client receives a response from JetStream. It converts either a serialized JetStream error or a successful payload into a strongly typed Rust value while preserving the distinction between failure and success.

The module contains one public generic enum, `Response<T>`, and is implemented in the upstream `async_nats` library consumed by OpenFrame OSS Frontend through the NATS Rust client dependency.

## Module At a Glance

| Aspect | Description |
| --- | --- |
| Library | `async_nats` from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) |
| Source file | `async-nats/src/jetstream/response.rs` |
| Public component | `nats.rs.async-nats.src.jetstream.response::Response` |
| Primary role | Represent a successful or failed JetStream response |
| Generic payload | `T`, the caller-selected success type |
| Deserialization | Serde `Deserialize` with untagged variant matching |
| Runtime consumer | OpenFrame OSS Frontend applications, including the desktop application |

## Architectural Role

JetStream APIs return response bodies that can represent two different shapes: an error object or the requested result. `Response<T>` is the boundary type that normalizes those shapes for Rust callers. The transport and request code supplies serialized data; Serde selects the matching enum variant; downstream code handles the result according to the variant.

```mermaid
flowchart LR
    Caller["JetStream Caller"] --> Request["JetStream Request"]
    Request --> Transport["NATS Transport"]
    Transport --> Wire["Serialized Response"]
    Wire --> Decoder["Serde Decoder"]
    Decoder --> Response["Response<T>"]
    Response --> Success["Ok(T)"]
    Response --> Failure["Err(Error)"]
```

The response module is intentionally small. It does not establish a connection, issue requests, validate business rules, or transform the successful payload. Those responsibilities remain with the surrounding `async_nats` JetStream request and domain modules.

## Core Component

### `Response<T>`

`Response<T>` is a public, generic, untagged enum with two variants:

```rust
enum Response<T> {
    Err { error: super::errors::Error },
    Ok(T),
}
```

The enum derives `Debug` and `Deserialize`. The `T` parameter lets each request choose the type expected for a successful response, while the error branch consistently uses the JetStream error type from the sibling `errors` module.

#### Variants

| Variant | Shape | Meaning |
| --- | --- | --- |
| `Response::Ok(T)` | Direct payload | JetStream returned the expected successful result. |
| `Response::Err { error }` | Object containing `error` | JetStream returned a structured error response. |

The success variant is tuple-like because its complete content is the caller-provided payload. The error variant is struct-like because the serialized response identifies the error through an `error` field.

## Deserialization Model

The `#[serde(untagged)]` attribute tells Serde to determine the variant from the shape of the input rather than from an explicit discriminator such as `type: "ok"`. This matches JetStream's low-level response format, where success and error responses are represented by different JSON structures.

```mermaid
flowchart TD
    Input["JetStream Response Bytes"] --> Parse["Serde Parses Input"]
    Parse --> Shape{"Response Shape?"}
    Shape -->|"Object with error field"| Error["Response::Err { error }"]
    Shape -->|"Payload matching T"| Ok["Response::Ok(T)"]
    Error --> Consumer["Caller Handles Result"]
    Ok --> Consumer
```

The enum itself does not document or enforce which payload type a particular endpoint returns. That contract is supplied by the caller through `T`. Consequently, deserialization can fail when the response is neither a valid JetStream error object nor compatible with the requested success type.

## Request and Handling Flow

A typical interaction follows the sequence below. The exact request operation and payload type depend on the JetStream API being used; the response module only represents the decoded outcome.

```mermaid
sequenceDiagram
    participant App as Application
    participant JS as JetStream Request Layer
    participant NATS as NATS Server
    participant Serde as Serde Decoder
    App->>JS: Issue JetStream request
    JS->>NATS: Send request
    NATS-->>JS: Return serialized success or error
    JS->>Serde: Deserialize as Response<T>
    alt successful payload
        Serde-->>JS: Response::Ok(T)
        JS-->>App: Deliver typed payload
    else structured JetStream error
        Serde-->>JS: Response::Err { error }
        JS-->>App: Deliver typed error response
    end
```

## Data Model

The module has a single data boundary with two possible outcomes:

```mermaid
classDiagram
    class Response~T~ {
        +Ok(T)
        +Err(Error error)
    }
    class Error {
        JetStream error details
    }
    Response~T~ --> Error : contains on failure
```

### Successful Responses

`Response::Ok(T)` carries the entire successful value. For example, a caller may choose a stream information type, consumer information type, or another JetStream response structure as `T`. The module does not copy, wrap, or otherwise alter that value after Serde constructs it.

### Error Responses

`Response::Err` carries `super::errors::Error`, the error model defined by the surrounding JetStream implementation. Keeping the error as a structured value allows callers to inspect JetStream-provided error information instead of receiving only a generic transport failure.

The source component does not expose the fields or constructors of `super::errors::Error`; consult the corresponding `async_nats` JetStream error definitions when implementing endpoint-specific error handling.

## Caller Responsibilities

Consumers of `Response<T>` should:

1. Select a `T` that matches the successful payload for the request.
2. Match both `Ok` and `Err` variants explicitly, or convert the response into the caller's preferred result abstraction.
3. Preserve the structured error when diagnostics, retry decisions, or user-facing reporting depend on JetStream error details.
4. Treat deserialization failure separately from `Response::Err`; a malformed or incompatible response may fail before an enum variant is produced.
5. Avoid assuming that every successful payload is JSON-object shaped, because `T` determines the accepted success representation.

## Error and Outcome Boundaries

There are three distinct outcomes around this module:

```mermaid
flowchart TD
    Request["JetStream Request"] --> Decode["Deserialize Response<T>"]
    Decode -->|"Valid success shape"| Success["Response::Ok(T)"]
    Decode -->|"Valid JetStream error shape"| JetStreamError["Response::Err(Error)"]
    Decode -->|"Invalid or incompatible data"| DecodeError["Deserialization Failure"]
    Success --> Policy["Caller Policy"]
    JetStreamError --> Policy
    DecodeError --> Policy
```

`Response::Err` is an application-level representation of a JetStream response error. It is different from a transport error, timeout, connection failure, or deserialization failure raised by the surrounding request pipeline. This distinction is important when deciding whether to retry, reconnect, report a protocol problem, or surface a JetStream service error.

## Integration With OpenFrame OSS Frontend

OpenFrame OSS Frontend consumes the NATS Rust client as an upstream runtime dependency. The ecosystem metadata identifies the frontend as an application and records its NATS dependency through the `async_nats` crate. The Jetstream Response module therefore belongs to the library layer assembled into the frontend's runtime rather than to the frontend's presentation layer.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> AsyncNats["async_nats"]
    AsyncNats --> Jetstream["JetStream API Layer"]
    Jetstream --> Response["Jetstream Response"]
    Response --> Runtime["Typed Application Outcome"]
```

This layering keeps the frontend application code focused on handling typed outcomes while the NATS library owns wire-format decoding and JetStream response representation.

## Design Characteristics

### Generic Success Payload

The generic parameter avoids coupling the response envelope to one JetStream endpoint. The same response abstraction can carry different successful types without duplicating an envelope for each API.

### Untagged Protocol Compatibility

Untagged deserialization follows the response shapes emitted by JetStream and avoids requiring an extra discriminator field. This makes the enum a direct representation of the wire contract.

### Structured Failure

The error branch retains the JetStream error object. Callers can therefore make decisions based on service-level error information rather than treating all non-success responses as indistinguishable failures.

### Minimal Scope

The module contains no request orchestration or policy logic. Its narrow scope makes it suitable as a reusable boundary type for the broader JetStream implementation.

## Maintenance Guidance

Changes to `Response<T>` can affect every JetStream operation that deserializes a response. Before modifying it:

- Verify that the proposed representation still matches both success and error wire shapes.
- Preserve compatibility with Serde's untagged matching behavior unless the upstream protocol changes.
- Consider how a change affects callers that pattern-match on `Ok` and `Err`.
- Keep transport failures and decode failures distinct from `Response::Err`.
- Update endpoint-level tests in the surrounding JetStream implementation when adding or changing response shapes.

## Source Reference

The implementation documented here is maintained in the upstream NATS Rust Client repository:

- [Jetstream Response source](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/response.rs)

The OpenFrame OSS Frontend dependency metadata records the NATS Rust client as a runtime dependency and the frontend-core package as an npm dependency. This document focuses on the NATS-provided Jetstream Response component and does not duplicate unrelated frontend or JetStream modules.

# Jetstream Response

The Jetstream Response module defines the low-level result envelope returned by a JetStream request in the `async_nats` Rust client. It converts a serialized server response into either a typed success value or a structured JetStream error.

The module contains one public component: `Response<T>`. It is a generic, deserialization-focused enum rather than a transport client, retry mechanism, or application-level error policy. In OpenFrame OSS Frontend, this functionality is supplied by the pinned `async_nats` dependency and runs in the desktop application's Rust integration layer.

## Purpose and Scope

Jetstream Response provides a common representation for the two protocol-level outcomes of a JetStream request:

- A successful response containing a caller-selected payload of type `T`.
- An error response containing the JetStream error type defined by the surrounding `async_nats` JetStream module.

The module deliberately stays small. Connection management, request publication, subject routing, consumer behavior, stream operations, and application-specific handling remain outside this module.

## Module Position

Jetstream Response sits between serialized JetStream protocol data and higher-level JetStream APIs. A request-producing component receives bytes from NATS, Serde deserializes those bytes into `Response<T>`, and then the caller handles the selected variant.

```mermaid
flowchart LR
    Requester["JetStream Requester"] --> Transport["NATS Transport"]
    Transport --> Wire["Serialized Response"]
    Wire --> Decoder["Serde Deserializer"]
    Decoder --> Envelope["Response<T>"]
    Envelope --> Success["Ok(T)"]
    Envelope --> Failure["Err { error }"]
    Success --> Consumer["Higher-Level Consumer"]
    Failure --> Consumer
```

The surrounding `async_nats` library supplies the transport and JetStream request APIs. Jetstream Response supplies only the response envelope used after transport delivery.

## Core Component

### `Response<T>`

`Response<T>` is a public, generic Rust enum with two variants:

```rust
pub enum Response<T> {
    Err { error: super::errors::Error },
    Ok(T),
}
```

It derives `Debug` and `Deserialize`:

```rust
#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum Response<T> {
    Err { error: super::errors::Error },
    Ok(T),
}
```

#### Generic Success Payload

The `T` parameter represents the successful response body. The caller chooses `T` according to the JetStream operation being performed. This allows the same envelope to represent acknowledgements, metadata, consumer results, stream results, or another operation-specific response without duplicating the success/error wrapper.

The module does not constrain `T` beyond the requirements imposed by Serde when deserializing a response. In practical use, `T` must be deserializable from the successful response representation.

#### Structured Error Variant

The error variant is an object with an `error` field:

```rust
Response::<Payload>::Err { error }
```

The field uses `super::errors::Error`, so error structure and error semantics are owned by the adjacent JetStream error implementation rather than duplicated here. Consumers should preserve or map that error according to their own boundary requirements.

#### Success Variant

The success variant contains the decoded payload directly:

```rust
Response::<Payload>::Ok(payload)
```

There is no additional success wrapper or status field in this type. The presence of `Ok` communicates that the response was decoded as a successful JetStream result.

## Serialization Model

The `#[serde(untagged)]` attribute tells Serde to select a variant by matching the shape of the response data rather than by requiring an explicit discriminator such as `type: "ok"` or `type: "error"`.

Conceptually, the wire-to-value mapping is:

```mermaid
flowchart TD
    Input["JetStream Response Data"] --> Shape{{"Contains Error Object?"}}
    Shape -->|"Yes"| ErrorShape["Deserialize error Field"]
    ErrorShape --> ErrorValue["Response::Err"]
    Shape -->|"No"| SuccessShape["Deserialize Operation Payload"]
    SuccessShape --> SuccessValue["Response::Ok"]
    ErrorValue --> Caller["Caller Handles Outcome"]
    SuccessValue --> Caller
```

This design matches JetStream response envelopes while keeping operation-specific success types flexible. It also means that the shape of the successful payload and the shape of the error object must be sufficiently distinguishable for Serde to select the intended variant.

## Deserialization Flow

A typical response lifecycle is:

1. A JetStream API issues a request through the NATS client.
2. NATS delivers the serialized response to the client.
3. Serde attempts to deserialize the response as the untagged `Response<T>` enum.
4. If the response matches the error-object shape, the result is `Response::Err`.
5. Otherwise, the operation payload is deserialized as `T` and returned as `Response::Ok`.
6. The calling JetStream API or application converts the enum into its public result behavior.

```mermaid
sequenceDiagram
    participant Caller as "JetStream Caller"
    participant Client as "NATS Client"
    participant Server as "JetStream Server"
    participant Serde as "Serde Decoder"
    Caller->>Client: Send request
    Client->>Server: Publish request
    Server-->>Client: Return serialized response
    Client->>Serde: Deserialize as Response<T>
    alt Error-shaped response
        Serde-->>Client: Response::Err
        Client-->>Caller: Propagate JetStream error
    else Successful response
        Serde-->>Client: Response::Ok(payload)
        Client-->>Caller: Return typed payload
    end
```

## Component Interaction

Jetstream Response has one direct implementation dependency and several conceptual collaborators:

| Collaborator | Relationship | Responsibility |
| --- | --- | --- |
| Serde | Derive and deserialization framework | Constructs `Response<T>` from serialized data. |
| JetStream error type | Direct field type | Represents the structured error carried by `Err`. |
| NATS client transport | Upstream runtime collaborator | Delivers the response bytes to the deserialization boundary. |
| JetStream request APIs | Consumer | Selects the success payload type and interprets the outcome. |
| Application code | Downstream consumer | Maps success and failure into user-visible or domain-specific behavior. |

The enum does not call the transport, inspect connection state, retry requests, acknowledge messages, or mutate server state.

## Outcome Handling

Callers generally branch on the enum before using the payload:

```rust
match response {
    Response::Ok(payload) => {
        // Continue with the operation-specific payload.
    }
    Response::Err { error } => {
        // Record, return, or translate the JetStream error.
    }
}
```

This explicit branching keeps protocol success separate from transport success. Receiving bytes from the server does not imply that the requested JetStream operation succeeded; the decoded variant is the authoritative operation outcome.

## Error Boundaries

Jetstream Response participates in several distinct failure boundaries:

- **Transport failure:** The NATS client cannot send or receive the request. This occurs before a `Response<T>` value exists.
- **Deserialization failure:** The response cannot be interpreted as either the error shape or the requested success type. This is also outside the enum's variants and is reported by the deserialization operation.
- **JetStream operation error:** The server returns a valid error envelope. This becomes `Response::Err { error }`.
- **Application failure:** The caller successfully receives `Response::Ok(T)` but cannot use the payload. This is handled by the caller and is not represented by this enum.

```mermaid
flowchart TD
    Request["Issue JetStream Request"] --> TransportCheck{{"Transport Succeeds?"}}
    TransportCheck -->|"No"| TransportError["Transport Error"]
    TransportCheck -->|"Yes"| Decode["Deserialize Response<T>"]
    Decode --> DecodeCheck{{"Response Shape Valid?"}}
    DecodeCheck -->|"No"| DecodeError["Deserialization Error"]
    DecodeCheck -->|"Yes"| Outcome{{"Server Outcome"}}
    Outcome -->|"Error"| JetStreamError["Response::Err"]
    Outcome -->|"Success"| Payload["Response::Ok(T)"]
    Payload --> ApplicationCheck{{"Payload Usable?"}}
    ApplicationCheck -->|"No"| ApplicationError["Application Error"]
    ApplicationCheck -->|"Yes"| Complete["Operation Complete"]
```

## Usage Considerations

### Choose a Specific Success Type

The generic parameter should describe the operation's successful response. Avoid using an overly broad type when the caller can model the response precisely; a concrete `T` provides stronger compile-time and deserialization guarantees.

### Preserve Structured Errors

The `Err` variant contains a structured error rather than an arbitrary string. Callers should retain its fields when logging or translating errors so that server diagnostics are not lost.

### Do Not Treat Deserialization as Retries

`Response<T>` only classifies a decoded response. Retry decisions belong to the request or application layer, where connection state, idempotency, deadlines, and operation semantics are available.

### Account for Untagged Matching

Because variant selection is shape-based, changes to the error schema or to a success payload that resembles the error object can affect deserialization. Any change to the surrounding JetStream response contract should be tested against both success and error fixtures.

## Testing Guidance

Tests for integrations using Jetstream Response should cover at least:

1. A representative successful response decoded into the intended `T`.
2. A structured JetStream error decoded into `Response::Err`.
3. Invalid or incomplete response data, verifying that deserialization failure is not mistaken for a server error variant.
4. Operation-specific payloads with optional and nested fields.
5. Caller behavior for both variants, including preservation of error details.

A focused test shape is:

```rust
let response: Response<Payload> = serde_json::from_str(input)?;

match response {
    Response::Ok(payload) => assert_expected_payload(payload),
    Response::Err { error } => assert_expected_error(error),
}
```

The exact serialized fixture format should come from the JetStream API contract used by the operation under test rather than being invented by the response module.

## Relationship to OpenFrame OSS Frontend

OpenFrame OSS Frontend consumes the `async_nats` Rust client as an upstream dependency. The repository's desktop application can therefore rely on Jetstream Response indirectly when its Rust-side NATS and JetStream integrations decode server responses.

The response module is not a UI component and does not define frontend state, rendering, chat behavior, or application routing. Its boundary is the Rust protocol layer: it turns a JetStream response into a typed success-or-error value that higher layers may then expose to the application.

## Source and Version Context

The implementation is supplied by the Flamingo Stack fork of `nats.rs` and is consumed from the `async_nats` artifact. The repository ecosystem records `async_nats` version `0.53.1` as the pinned NATS Rust Client dependency.

- [Jetstream Response source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/response.rs)

## Summary

Jetstream Response is a compact protocol boundary centered on `Response<T>`:

- `Response::Ok(T)` carries an operation-specific successful payload.
- `Response::Err { error }` carries a structured JetStream error.
- Serde's untagged representation selects the variant from the response shape.
- Transport, retry, logging, and application policy remain outside the module.
- The type lets higher-level JetStream APIs handle success and server errors consistently without coupling the envelope to a particular operation payload.

# Core Status

## Overview

The Core Status module provides the typed status-code abstraction used by the `async_nats` client. It represents numeric NATS status values from 100 through 999, validates values at construction boundaries, supports conversion to and from common wire representations, and classifies codes by their leading digit.

The module is implemented in the NATS Rust Client dependency consumed by OpenFrame OSS Frontend's desktop application. Its source of truth is [`async-nats/src/status.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/status.rs).

At runtime, Core Status is a small value-object layer rather than an independent service. NATS request, response, JetStream, and service APIs can use `StatusCode` to communicate protocol outcomes without passing unvalidated integers through the application.

## Responsibilities

Core Status is responsible for:

- Representing a valid status code as a non-zero `u16`.
- Accepting numeric values only in the inclusive range 100 through 999.
- Parsing exactly three ASCII digit bytes from protocol-oriented input.
- Converting a status back to its numeric representation or decimal text.
- Classifying codes as informational, successful, redirection, client-error, or server-error results.
- Providing well-known NATS constants such as `OK`, `TIMEOUT`, and `NO_RESPONDERS`.
- Supporting Rust conversion, comparison, serialization, and formatting traits.

It does not perform network I/O, retry requests, interpret reason phrases, or decide how an application should recover from a status.

## Position in the Runtime

The module is part of the `async_nats` artifact supplied by the NATS Rust Client repository. The application uses the artifact through its desktop runtime, where status values can accompany request handling and messaging operations.

```mermaid
graph LR
    Frontend["OpenFrame OSS Frontend"] --> Desktop["Desktop Runtime"]
    Desktop --> NatsClient["async_nats Client"]
    NatsClient --> Status["Core Status"]
    NatsClient --> Transport["NATS Transport"]
    Status --> RequestFlow["Request and Response Outcomes"]
```

The status module is deliberately below feature-level code. Higher-level modules do not need to know how the value is stored or parsed; they can use the typed API and its classification predicates.

## Architecture

Core Status has four logical layers:

1. **Storage** — `StatusCode` wraps `NonZeroU16`, preserving a compact, copyable value.
2. **Validation** — `from_u16` and `from_bytes` reject values outside the supported range or with malformed input.
3. **Representation** — `as_u16`, `Display`, `FromStr`, `TryFrom`, and serialization expose the value to callers and protocol boundaries.
4. **Classification** — predicate methods identify the status family from the numeric range.

```mermaid
flowchart TD
    Input["Numeric or Byte Input"] --> Validation["Validate Status Code"]
    Validation --> Value["StatusCode Value"]
    Value --> Numeric["Numeric Representation"]
    Value --> Text["Decimal Text"]
    Value --> Serialization["Serde Serialization"]
    Value --> Classification["Status Classification"]
    Classification --> Informational["100 to 199 Informational"]
    Classification --> Success["200 to 299 Success"]
    Classification --> Redirection["300 to 399 Redirection"]
    Classification --> ClientError["400 to 499 Client Error"]
    Classification --> ServerError["500 to 599 Server Error"]
```

## StatusCode Value Object

`StatusCode` is declared as a public, copyable value type with ordering and hashing support. Internally, it stores a `NonZeroU16`. The constructor validation guarantees that a successfully constructed value is always within the module's supported range.

The type derives or implements behavior for:

- `Clone`, `Copy`, `PartialEq`, `Eq`, `PartialOrd`, `Ord`, and `Hash`.
- `Serialize` and `Deserialize` through Serde.
- `Debug`, which displays the numeric value through the wrapped non-zero integer.
- `Display`, which emits the decimal number without a reason phrase.
- `Default`, which returns `StatusCode::OK`.
- Equality with `u16` in either operand order.
- Conversion from `StatusCode` to `u16`.
- Parsing and fallible conversion from `u16`, `&str`, and `&[u8]`.

The associated `InvalidStatusCode` error is intentionally small. It implements `Debug`, `Display`, and `Error`, and reports the stable message `invalid status code`.

## Construction and Parsing

### Numeric Construction

`from_u16` accepts values from 100 through 999 inclusive. Values below 100 and values at or above 1000 return `InvalidStatusCode`.

The implementation then wraps the value in `NonZeroU16`. The non-zero check is redundant after range validation but preserves the storage invariant explicitly.

```rust
use async_nats::StatusCode;

let ok = StatusCode::from_u16(200).expect("200 is valid");
assert_eq!(ok, StatusCode::OK);

assert!(StatusCode::from_u16(99).is_err());
assert!(StatusCode::from_u16(1000).is_err());
```

### Byte Construction

`from_bytes` is designed for a three-byte protocol representation. It requires exactly three bytes and validates each byte as an ASCII digit. The first digit must be between 1 and 9, while the second and third digits may be 0 through 9.

This means that inputs such as `b"200"` and `b"503"` are valid, while empty input, four-byte input, non-digit input, and values beginning with `0` are rejected.

```mermaid
flowchart TD
    Bytes["Input Bytes"] --> Length{"Exactly Three Bytes?"}
    Length -->|"No"| Invalid["InvalidStatusCode"]
    Length -->|"Yes"| Digits["Validate Three ASCII Digits"]
    Digits -->|"Invalid"| Invalid
    Digits -->|"Valid"| Assemble["Assemble Hundreds, Tens, and Units"]
    Assemble --> Result["StatusCode"]
```

`FromStr` delegates to this byte parser, so string parsing has the same exact three-character behavior. `TryFrom<&[u8]>` and `TryFrom<&str>` provide equivalent fallible conversion entry points.

### Error Boundary

The parser does not silently clamp, normalize, or reinterpret invalid values. A caller must handle the `Result` and decide whether to reject a message, report a protocol error, or apply another policy.

## Numeric and Text Representations

`as_u16` returns the underlying numeric status. The `From<StatusCode> for u16` implementation provides an equivalent consuming conversion.

`Display` emits only the decimal status number. It does not attach a human-readable reason phrase, and the source contains a note that canonical reason descriptions are intentionally not currently provided.

```rust
let status = async_nats::StatusCode::OK;
assert_eq!(status.as_u16(), 200);
assert_eq!(status.to_string(), "200");
assert_eq!(status, 200u16);
```

Because `StatusCode` implements equality with `u16`, callers can compare a typed value with a numeric constant without first converting it. This is a convenience for checks, not a substitute for using the named constants where one exists.

## Classification Semantics

Classification predicates use half-open numeric ranges:

| Predicate | Range | Meaning |
| --- | ---: | --- |
| `is_informational` | 100–199 | Informational status |
| `is_success` | 200–299 | Successful status |
| `is_redirection` | 300–399 | Redirection status |
| `is_client_error` | 400–499 | Client-side error status |
| `is_server_error` | 500–599 | Server-side error status |

The provided Core Status component set includes `is_informational`, `is_success`, and `is_redirection`. The same implementation also exposes `is_client_error` and `is_server_error`, completing the five leading-digit classifications shown above.

Codes from 600 through 999 are valid `StatusCode` values but are not classified by any of these five predicates. This allows the type to carry extended or application-specific status values while keeping the standard classification ranges explicit.

```mermaid
flowchart LR
    Code["StatusCode"] --> Hundred["Hundreds Digit"]
    Hundred -->|"1"| Info["Informational"]
    Hundred -->|"2"| Ok["Success"]
    Hundred -->|"3"| Redirect["Redirection"]
    Hundred -->|"4"| Client["Client Error"]
    Hundred -->|"5"| Server["Server Error"]
    Hundred -->|"6 to 9"| Extended["Valid but Unclassified"]
```

## Well-Known Constants

The implementation defines named constants for commonly used NATS outcomes:

| Constant | Numeric value | Typical meaning |
| --- | ---: | --- |
| `IDLE_HEARTBEAT` | 100 | Idle heartbeat or informational signal |
| `OK` | 200 | Successful operation |
| `NOT_FOUND` | 404 | Requested resource was not found |
| `TIMEOUT` | 408 | Request or operation timed out |
| `REQUEST_TERMINATED` | 409 | Request was terminated |
| `PIN_ID_MISMATCH` | 423 | Pull request does not hold the current pinned consumer identity |
| `NO_RESPONDERS` | 503 | No responder is available |

`OK` is also the default value returned by `Default::default()`. Constants are preferable to repeating numeric literals because they communicate NATS semantics directly and remain coupled to the library's vocabulary.

## Request and Response Flow

The module participates in request processing as a status interpretation boundary. A transport or higher-level NATS operation obtains a status representation, converts it into `StatusCode`, and then uses either the exact value or a classification predicate.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Nats as async_nats Client
    participant Parser as Core Status
    participant Handler as Outcome Handler
    Caller->>Nats: Send request or consume response
    Nats->>Parser: Parse numeric or three-byte status
    Parser-->>Nats: StatusCode or InvalidStatusCode
    alt Valid status
        Nats->>Handler: Pass typed status
        Handler->>Parser: Check classification or exact constant
        Parser-->>Handler: Boolean or numeric value
        Handler-->>Caller: Apply outcome policy
    else Invalid status
        Parser-->>Nats: Return conversion error
        Nats-->>Caller: Reject malformed status
    end
```

Core Status does not choose the outcome policy. For example, a caller may treat `TIMEOUT` as retryable, `NO_RESPONDERS` as a service-availability condition, or an unclassified 700-series code as an extension. Those decisions remain outside this module.

## Component Reference

### `from_u16`

Constructs a `StatusCode` from a numeric value. It accepts 100 through 999 and returns `InvalidStatusCode` for all other values.

### `from_bytes`

Constructs a `StatusCode` from exactly three ASCII digit bytes. It is the lowest-level parser used by string parsing and byte-slice conversion.

### `as_u16`

Returns the numeric value represented by the status code without performing validation, because the value was validated at construction time.

### `is_informational`

Returns `true` for values in the 100–199 range.

### `is_success`

Returns `true` for values in the 200–299 range.

### `is_redirection`

Returns `true` for values in the 300–399 range.

### Additional Classification Methods

The implementation also provides `is_client_error` for 400–499 and `is_server_error` for 500–599. These methods follow the same range-based design as the three named Core Status components.

## Serialization and Interoperability

Serde support allows `StatusCode` to participate in structures that are serialized or deserialized by the NATS client ecosystem. Rust-native callers can use the standard conversion traits, while protocol-facing code can use `from_bytes` or `FromStr`.

The interoperability surface can be summarized as follows:

```mermaid
flowchart TD
    Number["u16"] -->|"TryFrom"| Status["StatusCode"]
    Bytes["&[u8]"] -->|"TryFrom"| Status
    String["&str"] -->|"FromStr or TryFrom"| Status
    Status -->|"as_u16 or From"| NumberOut["u16"]
    Status -->|"Display"| Text["Decimal String"]
    Status -->|"Serde"| Structured["Serialized Data"]
```

All fallible input paths converge on the same validation rules. This prevents a caller from receiving different validity behavior depending on whether the source was numeric, textual, or byte-oriented.

## Invariants and Edge Cases

- `StatusCode` cannot represent 0 because its storage is `NonZeroU16`.
- The public constructors restrict values to 100–999.
- `from_bytes` requires exactly three bytes rather than accepting surrounding whitespace or longer text.
- Parsing is byte-oriented and therefore expects ASCII digits, not a general Unicode numeric representation.
- A valid 600–999 value is preserved but is not considered informational, successful, a redirection, a client error, or a server error by the supplied predicates.
- `Display` produces a number only; consumers needing a reason phrase must provide that mapping separately.
- `InvalidStatusCode` does not preserve the rejected input, so diagnostics must be supplied by the caller if the original value is needed.

## Maintenance Guidance

When extending Core Status:

1. Preserve the 100–999 constructor invariant unless the NATS protocol contract changes.
2. Keep all parsing paths consistent by routing them through the existing validation logic.
3. Add a named constant when a status becomes a stable, broadly used NATS outcome.
4. Keep classification predicates range-based and explicit.
5. Add or update tests for boundary values such as 99, 100, 199, 200, 599, 600, and 999.
6. Document whether a new status is standard, NATS-specific, or an application extension.
7. Avoid embedding retry, recovery, or user-facing messaging policy in this value type.

## Summary

Core Status is the typed status-code foundation of the `async_nats` client. It validates numeric and wire-format inputs, represents protocol outcomes compactly, exposes stable NATS constants, and gives callers predictable classification helpers. Its narrow responsibility makes it reusable across request, service, and JetStream code while leaving operational decisions to the layers that understand the surrounding workflow.

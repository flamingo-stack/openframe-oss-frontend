# Status Utils

The Status Utils module provides the NATS status-code value object used by the `async_nats` client. It validates numeric and byte-oriented status values, exposes the value as a `u16`, classifies standard status ranges, and defines the status constants used by NATS request and JetStream flows.

The implementation is supplied by the `async_nats` artifact from the NATS Rust Client repository. The OpenFrame OSS Frontend consumes `async_nats` version `0.53.1` through its Rust application code. The source documented here is [status.rs in the NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/status.rs).

## Module Scope

Status Utils is a small, dependency-facing Rust module rather than a UI utility. Its central type is `StatusCode`, which represents any three-digit NATS status code from `100` through `999`.

The module is responsible for:

- Constructing validated status codes from `u16`, byte slices, strings, and standard conversion traits.
- Preserving the status value as a non-zero integer.
- Classifying status codes by their hundred-range.
- Providing well-known NATS constants such as `OK`, `TIMEOUT`, and `NO_RESPONDERS`.
- Formatting and comparing statuses without requiring callers to unwrap the internal representation.

It does not perform network I/O, interpret status text, or attach human-readable reason phrases to codes.

## Architecture Overview

```mermaid
flowchart LR
    InputSources["Numeric, byte, or string input"] --> Validation["StatusCode validation"]
    Validation --> ValueObject["StatusCode with NonZeroU16"]
    Constants["NATS status constants"] --> ValueObject
    ValueObject --> Conversion["u16 conversion and display"]
    ValueObject --> Classification["Informational, success, redirection, client error, or server error"]
    Conversion --> NatsFlows["async_nats request and JetStream flows"]
    Classification --> NatsFlows
```

### Library Boundary

The source file belongs to `flamingo-stack/nats.rs`, while OpenFrame OSS Frontend consumes the compiled library through the `async_nats` package. Consequently, Status Utils defines a shared protocol value at the library boundary. Callers in the application can compare a response status with a known constant or classify it without duplicating numeric range logic.

```mermaid
flowchart TD
    FrontendApp["OpenFrame OSS Frontend Rust application"] --> AsyncNats["async_nats 0.53.1"]
    AsyncNats --> StatusUtils["Status Utils"]
    StatusUtils --> NatsProtocol["NATS protocol status values"]
```

## Core Type: `StatusCode`

`StatusCode` is a copyable, comparable wrapper around `NonZeroU16`.

Its derived traits are:

- `Clone` and `Copy` for inexpensive value passing.
- `PartialEq`, `Eq`, `PartialOrd`, and `Ord` for equality and ordering.
- `Hash` for use in hashed collections.
- `Serialize` and `Deserialize` for Serde-based data exchange.

The internal non-zero representation preserves the invariant that every constructed value is a valid, non-zero integer. Public constructors impose the stronger NATS status-code range of `100..1000`.

### Supported Values

| Range | Meaning in Status Utils | Classification method |
| --- | --- | --- |
| `100..=199` | Informational | `is_informational` |
| `200..=299` | Successful | `is_success` |
| `300..=399` | Redirection | `is_redirection` |
| `400..=499` | Client error | `is_client_error` |
| `500..=599` | Server error | `is_server_error` |
| `600..=999` | Valid custom or extension value without a built-in semantic class | No range predicate returns `true` |

The constructor accepts `600..=999`, but the semantic helpers intentionally cover the conventional `100..=599` classes only.

## Construction And Validation

```mermaid
flowchart TD
    Input["Candidate status"] --> InputKind{{"Input kind?"}}
    InputKind -->|"u16"| NumericRange["Require 100 through 999"]
    InputKind -->|"three bytes"| ByteDigits["Require three ASCII digits and a nonzero first digit"]
    InputKind -->|"str"| StringBytes["Parse as bytes"]
    NumericRange --> Valid{{"Valid?"}}
    ByteDigits --> Valid
    StringBytes --> ByteDigits
    Valid -->|"yes"| Construct["Create StatusCode"]
    Valid -->|"no"| Invalid["Return InvalidStatusCode"]
```

### `from_u16`

`StatusCode::from_u16` accepts a `u16` only when it is greater than or equal to `100` and less than `1000`. Values such as `99`, `0`, and `1000` return `InvalidStatusCode`.

```rust
use async_nats::StatusCode;

let ok = StatusCode::from_u16(200).expect("200 is valid");
assert_eq!(ok, StatusCode::OK);
assert!(StatusCode::from_u16(99).is_err());
assert!(StatusCode::from_u16(1000).is_err());
```

### `from_bytes`

`StatusCode::from_bytes` accepts exactly three bytes. Each byte must represent an ASCII decimal digit, and the first digit must be from `1` through `9`. This makes the accepted byte representation equivalent to a three-digit value in the `100..999` range.

The function is useful when a status arrives in a protocol-oriented byte buffer and avoids an intermediate UTF-8 string allocation. Invalid lengths, non-digit bytes, and values beginning with `0` return `InvalidStatusCode`.

```rust
use async_nats::StatusCode;

let not_found = StatusCode::from_bytes(b"404").expect("404 is valid");
assert_eq!(not_found, StatusCode::NOT_FOUND);
assert!(StatusCode::from_bytes(b"40").is_err());
assert!(StatusCode::from_bytes(b"099").is_err());
```

### String And Trait Conversions

`StatusCode` implements the standard conversion traits listed below:

| Conversion | Behavior |
| --- | --- |
| `FromStr` | Parses the string as exactly three status bytes. |
| `TryFrom<&[u8]>` | Delegates to `from_bytes`. |
| `TryFrom<&str>` | Parses through `FromStr`. |
| `TryFrom<u16>` | Delegates to `from_u16`. |
| `From<&StatusCode>` | Copies the status value. |
| `From<StatusCode> for u16` | Extracts the numeric status. |

All fallible conversions use `InvalidStatusCode` as their error type.

```rust
use std::convert::TryFrom;

use async_nats::StatusCode;

let from_text: StatusCode = "408".parse().expect("408 is valid");
let from_number = StatusCode::try_from(503_u16).expect("503 is valid");
let from_bytes = StatusCode::try_from(&b"404"[..]).expect("404 is valid");

assert_eq!(from_text, StatusCode::TIMEOUT);
assert_eq!(u16::from(from_number), 503);
assert_eq!(from_bytes, StatusCode::NOT_FOUND);
```

## Well-Known Constants

Status Utils defines the following protocol constants:

| Constant | Numeric value | Intended meaning |
| --- | ---: | --- |
| `IDLE_HEARTBEAT` | `100` | Informational idle-heartbeat response. |
| `OK` | `200` | Successful response. |
| `NOT_FOUND` | `404` | Requested resource was not found. |
| `TIMEOUT` | `408` | Request or operation timed out. |
| `REQUEST_TERMINATED` | `409` | Request was terminated. |
| `PIN_ID_MISMATCH` | `423` | A pull request on a pinned consumer does not hold the current pin. |
| `NO_RESPONDERS` | `503` | No service responders were available. |

`StatusCode::default()` returns `StatusCode::OK`. This makes the default value a successful status rather than an invalid or empty sentinel.

## Classification API

The classification methods inspect only the numeric hundred-range:

- `is_informational` returns `true` for `100..=199`.
- `is_success` returns `true` for `200..=299`.
- `is_redirection` returns `true` for `300..=399`.
- `is_client_error` returns `true` for `400..=499`.
- `is_server_error` returns `true` for `500..=599`.

These methods are mutually exclusive for a valid status. A value from `600..=999` is valid but is not classified by any of the five helpers.

```rust
use async_nats::StatusCode;

let informational = StatusCode::from_u16(100).expect("100 is valid");
let success = StatusCode::from_u16(204).expect("204 is valid");
let server_error = StatusCode::NO_RESPONDERS;

assert!(informational.is_informational());
assert!(success.is_success());
assert!(server_error.is_server_error());
assert!(!server_error.is_success());
```

## Representation, Formatting, And Comparison

`StatusCode` keeps the numeric value in a `NonZeroU16` and exposes it through `as_u16`. It also supports direct comparisons with `u16` in either operand order.

```rust
use async_nats::StatusCode;

let status = StatusCode::OK;
assert_eq!(status.as_u16(), 200);
assert_eq!(status, 200_u16);
assert_eq!(200_u16, status);
assert_eq!(status.to_string(), "200");
```

The `Display` implementation emits only the decimal number. It does not emit a reason phrase. The `Debug` implementation follows the underlying non-zero integer representation.

## Request And Response Processing Flow

Status Utils is typically used after a lower-level NATS operation has received or produced a status value. The utility validates the value once, after which callers can branch on constants or range predicates.

```mermaid
sequenceDiagram
    participant Client as "NATS client"
    participant Decoder as "Status decoder"
    participant Status as "StatusCode"
    participant Handler as "Application handler"
    Client->>Decoder: "Receive numeric or byte status"
    Decoder->>Status: "from_u16 or from_bytes"
    alt valid status
        Status-->>Handler: "Validated StatusCode"
        Handler->>Status: "Compare or classify"
        Status-->>Handler: "Boolean or numeric result"
    else invalid status
        Status-->>Handler: "InvalidStatusCode"
        Handler->>Handler: "Reject or report malformed status"
    end
```

## Error Behavior

`InvalidStatusCode` is a unit-like error type used for all failed conversions. It implements `Debug`, `Display`, and `std::error::Error`.

Its display text is always `invalid status code`. The error does not preserve the original input, so callers that need diagnostic context should retain the source value separately.

A conversion fails when:

- A numeric value is below `100` or above `999`.
- A byte slice is not exactly three bytes long.
- A byte slice contains a non-decimal byte.
- A byte slice begins with `0`.
- A string does not satisfy the same three-byte representation rules.

## Integration Guidance

Use the narrowest constructor that matches the source representation:

1. Use `from_u16` or `TryFrom<u16>` for an already decoded numeric value.
2. Use `from_bytes` or `TryFrom<&[u8]>` for protocol buffers.
3. Use `FromStr` or `TryFrom<&str>` for configuration and text-based inputs.
4. Prefer the named constants when matching NATS-defined statuses.
5. Use the classification predicates when behavior should apply to a whole class of statuses.
6. Use `as_u16` or `u16::from` when crossing an API boundary that requires a primitive integer.

Do not treat a valid `600..=999` value as a server error automatically. Status Utils accepts that extension range but intentionally leaves its semantic interpretation to the caller.

## Design Characteristics

### Invariants At The Boundary

All public constructors enforce the supported range before creating the value. Internal storage uses `NonZeroU16`, so an instance cannot represent zero.

### Allocation-Free Classification

The range predicates and numeric extraction operate directly on the stored integer. They do not allocate or parse text.

### Protocol-Oriented Parsing

The byte parser requires a fixed three-byte representation, which matches the status-code wire shape and avoids accepting padded, signed, or otherwise ambiguous input.

### Explicit Semantics

Named constants make NATS-specific statuses readable, while generic range predicates support statuses that do not have named constants.

## Component Reference

| Component | Role |
| --- | --- |
| `nats.rs.async-nats.src.status::from_u16` | Validates and constructs a status from a `u16`. |
| `nats.rs.async-nats.src.status::from_bytes` | Validates and constructs a status from three bytes. |
| `nats.rs.async-nats.src.status::as_u16` | Returns the numeric representation. |
| `nats.rs.async-nats.src.status::is_informational` | Checks the `100..=199` range. |
| `nats.rs.async-nats.src.status::is_success` | Checks the `200..=299` range. |
| `nats.rs.async-nats.src.status::is_redirection` | Checks the `300..=399` range. |
| `StatusCode::is_client_error` | Checks the `400..=499` range. |
| `StatusCode::is_server_error` | Checks the `500..=599` range. |
| `InvalidStatusCode` | Reports failed conversion or parsing. |
| `StatusCode` constants | Provides well-known NATS status values. |

## Source And Maintenance Notes

Status Utils is maintained as part of the upstream NATS Rust Client source rather than as frontend-owned application logic. Changes to its validation rules, constants, or classifications should therefore be evaluated as an `async_nats` compatibility change. The authoritative implementation for this documentation is [the pinned status.rs source file](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/status.rs).

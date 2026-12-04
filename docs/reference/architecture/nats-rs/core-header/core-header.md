# Core Header

The Core Header module provides the header model used by the `async_nats` client for NATS messages. It defines validated header names and values, a multi-value header map, standard NATS header constants, wire serialization, and JSON-compatible persistence. In OpenFrame OSS Frontend, the module is supplied by the `async_nats` artifact from [flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/header.rs) and runs in the desktop application’s Rust layer.

## Purpose and Scope

Core Header sits at the boundary between application-level message metadata and the NATS wire protocol. It is responsible for:

- Representing one or more values under a header name.
- Preserving multiple values for the same name through `append` and `get_all`.
- Replacing values with `insert` when a single current value is required.
- Validating header names and rejecting names containing non-ASCII characters, control characters, or `:`.
- Preventing header-value line injection when callers use fallible parsing, while providing an explicit lossy conversion for APIs that accept string-like values.
- Encoding headers as a NATS/1.0 header block for message publication.
- Serializing and deserializing header maps with compatibility for the former `inner`-wrapped JSON representation.

The module does not own NATS connections, subscriptions, request handling, or JetStream behavior. Those concerns consume the header types through the surrounding `async_nats` client and message APIs.

## Architectural Position

The module is a small, reusable value layer. `HeaderMap` owns the collection, `HeaderName` identifies a field, and `HeaderValue` owns the field content. The conversion traits provide ergonomic insertion without weakening the validation rules used by explicit parsing APIs.

```mermaid
flowchart LR
    App["Desktop application"] --> Client["async_nats client"]
    Client --> HeaderMap["HeaderMap"]
    HeaderMap --> HeaderName["HeaderName"]
    HeaderMap --> HeaderValue["HeaderValue"]
    HeaderMap --> Wire["NATS header block"]
    Wire --> Message["NATS message"]
    HeaderMap --> Json["Serde JSON"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `HeaderMap` | Stores `HeaderName` keys and ordered vectors of `HeaderValue` values. Provides construction, mutation, lookup, iteration, serialization, and size checks. |
| `HeaderName` | Represents standard or custom NATS field names. Standard names use an enum-backed representation; custom names own their bytes. |
| `HeaderValue` | Owns a string value and exposes string and byte-oriented views. It supports strict parsing and explicit lossy conversion. |
| `GetAll` | Adapts a value vector iterator so callers can traverse all values associated with one name. |
| `IntoHeaderName` | Converts `&str`, `String`, or an existing `HeaderName` into a name for infallible map mutation APIs. |
| `IntoHeaderValue` | Converts strings and existing values for map mutation. String line breaks are normalized to spaces. |
| Standard constants | Provide typed names for NATS metadata such as stream, subject, sequence, message ID, scheduling, batching, and TTL fields. |

## Data Model

`HeaderMap` is backed by a hash map from `HeaderName` to `Vec<HeaderValue>`. A key can therefore have zero or more values, although normal insertion creates one value and appending adds subsequent values.

```mermaid
classDiagram
    class HeaderMap {
        +new() HeaderMap
        +insert(name, value)
        +append(name, value)
        +get(name) Option~HeaderValue~
        +get_last(name) Option~HeaderValue~
        +get_all(name) GetAll
        +iter() Iterator
        +len() usize
        +is_empty() bool
    }
    class HeaderName {
        +from_static(value) HeaderName
        +as_str() str
    }
    class HeaderValue {
        +new() HeaderValue
        +from_lossy(value) HeaderValue
        +as_str() str
    }
    class GetAll {
        +next() Option~HeaderValue~
    }
    HeaderMap "1" *-- "0..*" HeaderName
    HeaderMap "1" *-- "0..*" HeaderValue
    HeaderMap --> GetAll
```

### Header Names

Header names are represented in one of two ways:

1. Known NATS names use the internal `StandardHeader` enum. This avoids allocating storage for the built-in constants.
2. Custom names use an owned byte container and retain the caller’s spelling.

The public `HeaderName` API supports `from_static`, `FromStr`, `TryFrom<&str>`, and `TryFrom<String>`. The parsing and `TryFrom` paths return `ParseHeaderNameError` for invalid input. The `IntoHeaderName` implementations used by `insert` and `append` assert instead, so invalid names passed to those convenience methods panic.

A valid name must consist of visible ASCII characters other than `:`. Spaces, line breaks, other control characters, and non-ASCII characters are rejected. A name such as `X-Custom-Header` is valid, while `X Custom Header` and `X-Header:` are not.

### Header Values

`HeaderValue` stores a UTF-8 string. It implements display and string or byte references, and it can be built from integer primitives by converting the number to decimal text.

There are two intentional handling modes for line breaks:

- Strict mode uses `HeaderValue::try_from` or string parsing. Any carriage return or line feed produces `ParseHeaderValueError`.
- Lossy mode uses `HeaderValue::from_lossy`, `IntoHeaderValue`, `HeaderMap::insert`, or `HeaderMap::append` with a string. Each carriage return and line feed is replaced with a space.

This distinction prevents accidental protocol injection when callers explicitly request validation, while preserving the ergonomic behavior of the map mutation methods.

## Header Map Operations

### Construction and Inspection

`HeaderMap::new` creates an empty map. `is_empty` tests whether it contains names, and `len` returns the number of distinct header names rather than the total number of values. `iter` exposes each name and its complete value vector.

```rust
use async_nats::HeaderMap;

let mut headers = HeaderMap::new();
headers.insert("Content-Type", "application/json");
headers.append("X-Trace", "first");
headers.append("X-Trace", "second");

assert_eq!(headers.len(), 2);
assert_eq!(headers.get("X-Trace").unwrap().as_str(), "first");
assert_eq!(headers.get_last("X-Trace").unwrap().as_str(), "second");
```

### Replacing and Appending

`insert` replaces the complete value vector for a name with one value. It is appropriate for fields where the latest assignment should be the only value.

`append` preserves existing values and adds another value. If the name is absent, it creates the name with the supplied value. `get` returns the first value, `get_last` returns the final value, and `get_all` returns an iterator over every value in insertion order.

```mermaid
sequenceDiagram
    participant Caller
    participant Map as HeaderMap
    participant Values as Value vector
    Caller->>Map: append("X-Trace", "first")
    Map->>Values: create [first]
    Caller->>Map: append("X-Trace", "second")
    Map->>Values: push second
    Caller->>Map: get_all("X-Trace")
    Map-->>Caller: first, then second
    Caller->>Map: insert("X-Trace", "replacement")
    Map->>Values: replace with [replacement]
```

### Missing Names

Lookup methods return `None` when a name is absent. `get_all` is deliberately safe for absent names: it returns an empty iterator, so callers can use it without a separate existence check.

## Wire Serialization

The private `to_bytes` operation creates a NATS header block with this shape:

```text
NATS/1.0\r\n
Header-Name: header value\r\n
Another-Name: another value\r\n
\r\n
```

Each stored value is emitted as its own `name: value` line. Repeated values therefore become repeated field lines. The map also provides the private `wire_len` calculation, which computes the exact serialized byte length without allocating a buffer; its tests verify that it matches `to_bytes().len()` for both populated and empty maps.

```mermaid
flowchart TD
    Start["HeaderMap"] --> Frame["Add NATS/1.0 framing"]
    Frame --> Entries["Visit each name and value"]
    Entries --> Line["Write name, colon, space, value, CRLF"]
    Line --> More{{"More values?"}}
    More -->|"yes"| Entries
    More -->|"no"| EndFrame["Add final CRLF"]
    EndFrame --> Bytes["Wire bytes"]
```

The map is modeled after HTTP-style headers, but its framing and serialization are NATS-specific. The surrounding NATS message publication code is responsible for placing these bytes into an outbound message; Core Header only models and encodes the header block.

## Serialization and Compatibility

`HeaderMap` implements Serde serialization as a direct object mapping each header name to an array of values. For example, the current representation is conceptually:

```json
{
  "Content-Type": ["application/json"],
  "X-Trace": ["first", "second"]
}
```

Deserialization accepts both the current direct mapping and the legacy representation that wraps the mapping under `inner`. Serialization always emits the current direct representation. This allows persisted or exchanged data from older clients to remain readable while preventing new data from preserving the obsolete wrapper.

`HeaderName` serializes as its string spelling and deserializes through the same name validation path used by `FromStr`. `HeaderValue` uses transparent string serialization.

```mermaid
flowchart LR
    JsonCurrent["Direct JSON mapping"] --> Decoder["HeaderMap deserializer"]
    JsonLegacy["Legacy inner-wrapped JSON"] --> Decoder
    Decoder --> Map["HeaderMap"]
    Map --> Encoder["HeaderMap serializer"]
    Encoder --> JsonOutput["Direct JSON mapping"]
```

A field named `inner` remains valid in the current format because the untagged deserializer distinguishes an actual header value array from the legacy object shape. Invalid object shapes fail deserialization rather than silently producing an empty map.

## Standard NATS Headers

The module defines typed constants for standard metadata fields. They cover several groups:

- **Message and routing metadata:** `NATS_SUBJECT`, `NATS_MESSAGE_ID`, `NATS_STREAM`, and `NATS_TIME_STAMP`.
- **Stream and consumer state:** `NATS_SEQUENCE`, `NATS_LAST_STREAM`, `NATS_LAST_CONSUMER`, and `NATS_LAST_SEQUENCE`.
- **Publish expectations:** `NATS_EXPECTED_LAST_SUBJECT_SEQUENCE`, `NATS_EXPECTED_LAST_MESSAGE_ID`, `NATS_EXPECTED_LAST_SEQUENCE`, and `NATS_EXPECTED_STREAM`.
- **Retention and scheduling:** `NATS_MESSAGE_TTL`, `NATS_ROLLUP`, `NATS_SCHEDULE`, `NATS_SCHEDULE_TARGET`, `NATS_SCHEDULE_TTL`, `NATS_SCHEDULE_SOURCE`, `NATS_SCHEDULE_TIME_ZONE`, `NATS_SCHEDULE_ROLLUP`, `NATS_SCHEDULER`, and `NATS_SCHEDULE_NEXT`.
- **Atomic batches and compatibility:** `NATS_BATCH_ID`, `NATS_BATCH_SEQUENCE`, `NATS_BATCH_COMMIT`, `NATS_REQUIRED_API_LEVEL`, and `NATS_PIN_ID`.

Related value constants define legal or convenient values for batch commit, schedule rollup, and common yearly, monthly, weekly, daily, and hourly schedule expressions.

## Safety and Error Behavior

Core Header has different failure behavior depending on the API selected:

| Operation | Invalid name behavior | Line-break value behavior |
| --- | --- | --- |
| `HeaderName::from_str` | Returns `ParseHeaderNameError` | Not applicable |
| `HeaderName::try_from` | Returns `ParseHeaderNameError` | Not applicable |
| `HeaderMap::insert` or `append` with string name | Panics through `IntoHeaderName` assertion | Not applicable |
| `HeaderValue::try_from` or parsing | Not applicable | Returns `ParseHeaderValueError` |
| `HeaderMap::insert` or `append` with string value | Not applicable | Replaces line breaks with spaces |
| `HeaderValue::from_lossy` | Not applicable | Replaces line breaks with spaces |

Callers handling untrusted names should use `HeaderName::try_from` before mutating a map. Callers requiring rejection rather than normalization should construct values with `HeaderValue::try_from` or parsing and handle the returned error.

## Usage in the Frontend Runtime

OpenFrame OSS Frontend consumes `async_nats` through its desktop Rust application. Core Header supports that runtime by providing the metadata container used when NATS messages are published or processed. The module is not a frontend UI component and does not define browser routes, React or Vue components, or application state stores.

The runtime relationship is:

```mermaid
flowchart TD
    AppLogic["Desktop application logic"] --> Metadata["Build message metadata"]
    Metadata --> HeaderMap["Create HeaderMap"]
    HeaderMap --> Publish["async_nats message publication"]
    Publish --> Nats["NATS server"]
    Nats --> Receive["Inbound message headers"]
    Receive --> Read["get, get_last, or get_all"]
    Read --> AppLogic
```

The exact NATS subjects, connection configuration, and message workflows belong to the client and application modules that call Core Header. They should be documented alongside those modules rather than duplicated here.

## Testing Strategy

The source file contains focused unit tests covering:

- Empty maps and basic insertion.
- Replacement versus multi-value append behavior.
- First, last, and all-value lookup.
- Standard and custom header names.
- Invalid names containing spaces, colons, control characters, or line breaks.
- Strict rejection and lossy normalization of value line breaks.
- Serde round trips for names, values, current maps, and legacy maps.
- The special case where `inner` is a legitimate header name.
- Empty maps, large maps, and invalid serialized shapes.
- Equality between computed wire length and serialized byte length.

These tests protect both protocol safety and backward compatibility. Changes to the representation should preserve the direct JSON format, legacy deserialization, repeated-value semantics, and the NATS framing contract.

## Maintenance Guidance

When extending Core Header:

1. Add a standard name constant only when the field is part of the NATS header vocabulary; otherwise use a custom `HeaderName`.
2. Preserve the distinction between strict parsing and lossy string insertion.
3. Keep repeated values ordered because `get`, `get_last`, and `get_all` expose different positions in that sequence.
4. Update both wire serialization and `wire_len` if the framing format changes.
5. Add compatibility tests before changing Serde representation.
6. Validate names through the fallible APIs when input is external or untrusted.

## Source Reference

The documented implementation is [`async-nats/src/header.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/header.rs) in the `flamingo-stack/nats.rs` repository. The artifact is consumed by the OpenFrame OSS Frontend desktop application as part of its NATS integration.

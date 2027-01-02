# Header Utils

Header Utils provides the NATS header model used by the `async_nats` client bundled into the OpenFrame desktop application. It defines validated header names, safe header values, a multi-value header map, standard NATS header constants, and the conversion and serialization behavior required to place headers on the NATS wire.

The implementation is supplied by the [NATS Rust Client `header.rs` source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/header.rs). OpenFrame consumes it through the `async_nats` dependency pinned at version `0.53.1`.

## Purpose and Scope

Header Utils sits at the boundary between application metadata and the NATS protocol. Its responsibilities are to:

- Represent one or more values for each NATS header name.
- Recognize standard NATS header names without allocating their names.
- Store custom header names when they pass validation.
- Prevent line breaks in header values from becoming protocol delimiters.
- Support both convenient infallible insertion and explicit fallible parsing.
- Encode headers using the NATS header block format.
- Serialize headers to the current direct-map representation and read the older wrapped representation for compatibility.

It does not publish messages or manage connections. Those operations belong to the client layer that consumes `HeaderMap`, such as the client publishing APIs listed in the module tree.

## Architecture Overview

```mermaid
flowchart LR
    Application["OpenFrame Application"] --> Client["async_nats Client"]
    Client --> HeaderMap["HeaderMap"]
    HeaderMap --> HeaderName["HeaderName"]
    HeaderMap --> HeaderValue["HeaderValue"]
    HeaderName --> Standard["Standard NATS Names"]
    HeaderName --> Custom["Validated Custom Names"]
    HeaderValue --> Conversion["Validated or Lossy Conversion"]
    HeaderMap --> Wire["NATS Header Block"]
    HeaderMap --> Serde["Serde Representation"]
```

`HeaderMap` is the aggregate. Its internal map associates each `HeaderName` with a vector of `HeaderValue` instances, allowing repeated fields while retaining insertion order within a single field's values. `HeaderName` and `HeaderValue` isolate validation and representation concerns from map operations.

## Component Relationships

```mermaid
flowchart TD
    NameInput["String or HeaderName"] --> NameTrait["IntoHeaderName"]
    NameTrait --> NameValidation["Header Name Validation"]
    NameValidation --> NameRepresentation["Standard or Custom Representation"]
    ValueInput["String, Number, or HeaderValue"] --> ValueTrait["IntoHeaderValue"]
    ValueTrait --> ValueSanitization["Line Break Replacement"]
    ValueInput --> FallibleValue["TryFrom or FromStr"]
    FallibleValue --> ValueValidation["Reject CR or LF"]
    NameRepresentation --> MapOperations["HeaderMap Insert and Append"]
    ValueSanitization --> MapOperations
    ValueValidation --> MapOperations
    MapOperations --> ReadOperations["Get, Get Last, Get All, and Iter"]
    MapOperations --> Encoders["Wire and Serde Encoders"]
```

### `HeaderMap`

`HeaderMap` owns a `HashMap<HeaderName, Vec<HeaderValue>>`. It is cloneable, comparable, debuggable, default-constructible, serializable, and deserializable. The public operations are:

| Operation | Behavior |
| --- | --- |
| `new` | Creates an empty map. |
| `is_empty` | Reports whether there are no header names. |
| `len` | Returns the number of distinct header names, not the total number of values. |
| `insert` | Replaces all existing values for a name with one value. |
| `append` | Adds a value to the existing list or creates the name when absent. |
| `get` | Returns the first value for a name. |
| `get_last` | Returns the last value for a name. |
| `get_all` | Returns an iterator over every value for a name. |
| `iter` | Iterates over header names and their value vectors. |

The `FromIterator<(HeaderName, HeaderValue)>` implementation builds a map by repeatedly calling `insert`, so later entries for the same name replace earlier entries.

### `HeaderName`

`HeaderName` identifies a field. Standard names are represented by an internal enum and custom names by a byte-backed representation. This gives standard names allocation-free storage while preserving arbitrary valid custom names.

Names are accepted when every character is visible ASCII and the name contains no colon. This permits characters such as hyphens, dollar signs, and underscores, while rejecting whitespace, control characters, non-ASCII characters, and `:`.

The main construction paths are:

- `HeaderName::from_static` for a static string. This is a constant constructor and does not perform a fallible runtime result.
- `FromStr` and `TryFrom<&str>` for validation with `ParseHeaderNameError` on failure.
- `TryFrom<String>` for validation while reusing the owned allocation for a custom name.
- `IntoHeaderName` for `&str`, `String`, or an existing `HeaderName` when using map operations.

`IntoHeaderName` is intentionally convenient but panics for an invalid name. Use `TryFrom` or `FromStr` when input is external or otherwise not trusted.

### `HeaderValue`

`HeaderValue` stores a UTF-8 string and exposes it through `as_str`, `Display`, `AsRef<str>`, and `AsRef<[u8]>`. Numeric implementations exist for signed and unsigned integer types from 16-bit through pointer-sized values.

A header value cannot contain carriage return or line feed because either character could alter the NATS header block. The module offers two policies:

- **Lossy conversion:** `from_lossy`, `IntoHeaderValue` for strings, `HeaderMap::insert`, and `HeaderMap::append` replace each carriage return or line feed with a space.
- **Strict conversion:** `FromStr`, `TryFrom<&str>`, `TryFrom<&String>`, and `TryFrom<String>` return `ParseHeaderValueError` instead of changing the input.

`HeaderValue::new` creates an empty value. Empty values are valid because validation only rejects carriage return and line feed.

### `GetAll`

`GetAll` is a small iterator wrapper around a slice iterator. `HeaderMap::get_all` always returns an iterator: it traverses the stored values when the name exists and an empty iterator otherwise. This avoids a separate missing-key branch for callers that need to process repeated values.

### Conversion Traits

`IntoHeaderName` and `IntoHeaderValue` provide the ergonomic generic inputs accepted by `insert` and `append`. The traits distinguish convenience-oriented map insertion from strict parsing:

```rust
use async_nats::{HeaderMap, HeaderValue};

let mut headers = HeaderMap::new();
headers.insert("X-Request-Id", "request-123");
headers.append("Accept", "application/json");
headers.append("Accept", "text/plain");

let strict = "trusted-value".parse::<HeaderValue>()?;
headers.insert("X-Validated", strict);
```

The string insertion paths sanitize line breaks. The explicitly parsed `HeaderValue` path requires the caller to handle a parsing error before insertion.

## Standard NATS Headers

The module generates constants for the standard NATS and JetStream field names. Standard constants include:

- `NATS_STREAM`, `NATS_SEQUENCE`, `NATS_TIME_STAMP`, and `NATS_SUBJECT` for message and stream metadata.
- `NATS_MESSAGE_ID`, `NATS_LAST_STREAM`, `NATS_LAST_CONSUMER`, and `NATS_LAST_SEQUENCE` for message identity and prior delivery state.
- `NATS_EXPECTED_LAST_SUBJECT_SEQUENCE`, `NATS_EXPECTED_LAST_MESSAGE_ID`, `NATS_EXPECTED_LAST_SEQUENCE`, and `NATS_EXPECTED_STREAM` for publish expectations.
- `NATS_MESSAGE_TTL` and `NATS_MARKER_REASON` for message lifetime and stream marker metadata.
- `NATS_ROLLUP` for subject or stream rollups.
- `NATS_SCHEDULE`, `NATS_SCHEDULE_TARGET`, `NATS_SCHEDULE_TTL`, `NATS_SCHEDULE_SOURCE`, `NATS_SCHEDULE_TIME_ZONE`, `NATS_SCHEDULE_ROLLUP`, `NATS_SCHEDULER`, and `NATS_SCHEDULE_NEXT` for scheduled publishing.
- `NATS_BATCH_ID`, `NATS_BATCH_SEQUENCE`, and `NATS_BATCH_COMMIT` for atomic batch publishing.
- `NATS_REQUIRED_API_LEVEL` for server API compatibility requirements.
- `NATS_PIN_ID` for pinned priority consumer delivery.

Related value constants make protocol-specific values explicit:

| Constant | Value | Meaning |
| --- | --- | --- |
| `NATS_BATCH_COMMIT_FINAL` | `1` | Commit and store the final message. |
| `NATS_BATCH_COMMIT_EOB` | `eob` | Commit without storing the final message. |
| `NATS_SCHEDULE_ROLLUP_SUB` | `sub` | Roll up the schedule target subject. |
| `NATS_SCHEDULE_YEARLY` | `@yearly` | Run yearly at midnight on January 1. |
| `NATS_SCHEDULE_MONTHLY` | `@monthly` | Run monthly at midnight on the first day. |
| `NATS_SCHEDULE_WEEKLY` | `@weekly` | Run weekly at midnight on the Saturday-to-Sunday boundary. |
| `NATS_SCHEDULE_DAILY` | `@daily` | Run daily at midnight. |
| `NATS_SCHEDULE_HOURLY` | `@hourly` | Run hourly at the top of the hour. |

## Header Map Operations

### Replace Versus Append

`insert` stores exactly one value for a name and removes previous values. `append` preserves existing values and adds one more value. The distinction is important for fields such as `Accept` that may legitimately occur more than once.

```rust
let mut headers = async_nats::HeaderMap::new();
headers.append("X-Trace", "first");
headers.append("X-Trace", "second");

assert_eq!(headers.get("X-Trace").unwrap().as_str(), "first");
assert_eq!(headers.get_last("X-Trace").unwrap().as_str(), "second");
assert_eq!(headers.get_all("X-Trace").count(), 2);

headers.insert("X-Trace", "replacement");
assert_eq!(headers.get_all("X-Trace").count(), 1);
```

### Lookup Semantics

Lookups convert their input through `IntoHeaderName`, so equivalent valid names can be passed as `&str`, `String`, or `HeaderName`. A missing name returns `None` for `get` and `get_last`, while `get_all` returns an empty iterator.

`HeaderMap::iter` exposes each map entry as a header name paired with its complete value vector. Because the underlying storage is a `HashMap`, callers should not depend on the iteration order of distinct header names.

## Wire Serialization

The private wire encoder produces a NATS header block with this structure:

```text
NATS/1.0\r\n
Name: value\r\n
Name: another-value\r\n
\r\n
```

Each stored value becomes its own `Name: value` line. The encoder writes the protocol preamble, all values, and the terminating blank line. `wire_len` computes the same byte length without allocating, which supports sizing or accounting before `to_bytes` creates the final buffer.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Map as "HeaderMap"
    participant Encoder as "Wire Encoder"
    participant Nats as "NATS Server"

    Caller->>Map: "Insert or append headers"
    Map->>Map: "Validate names and sanitize values"
    Caller->>Encoder: "Publish message with headers"
    Encoder->>Encoder: "Write NATS preamble"
    Encoder->>Encoder: "Write one line per value"
    Encoder->>Nats: "Send header block and payload"
```

The wire encoder is used internally by the client publishing path. Applications normally provide a `HeaderMap` to the client's header-aware publish or request operation rather than calling the private encoder directly.

## Serde Serialization and Compatibility

`HeaderMap` serializes as a direct map from header names to arrays of values. For example, the shape is equivalent to:

```json
{
  "Content-Type": ["application/json"],
  "Accept": ["application/json", "text/plain"]
}
```

Deserialization accepts both this current representation and the legacy representation with an `inner` object wrapper. Serialization always emits the current direct-map form. `HeaderName` serializes as its string form and validates the string again when deserializing. `HeaderValue` uses a transparent string representation.

```mermaid
flowchart TD
    JsonInput["Serialized Header JSON"] --> TryLegacy["Try Legacy Wrapped Shape"]
    JsonInput --> TryCurrent["Try Current Direct Shape"]
    TryLegacy --> MapResult["HeaderMap"]
    TryCurrent --> MapResult
    MapResult --> CurrentJson["Current Direct Shape on Serialize"]
```

The untagged deserializer also handles a legitimate header named `inner` as a normal direct-map field when its value has the current array shape. Invalid shapes fail deserialization rather than silently producing an empty map.

## Validation and Security Boundaries

Header Utils protects the NATS framing boundary in two distinct ways:

1. Header names cannot contain control characters, non-ASCII characters, or `:`. This prevents a name from introducing malformed field syntax.
2. Strict header values reject carriage return and line feed. Convenience string insertion replaces those characters with spaces, preventing protocol-line injection while keeping insertion infallible.

For user-controlled or network-derived input, prefer `HeaderName::try_from` and `HeaderValue::try_from` so invalid data is reported to the caller. Avoid `IntoHeaderName` when a panic would be inappropriate, because its validation failure is an assertion failure rather than a returned error.

## Error Types

| Error | Trigger | Handling |
| --- | --- | --- |
| `ParseHeaderNameError` | A name contains a non-visible-ASCII character or `:`. | Return from strict parsing and conversion APIs. |
| `ParseHeaderValueError` | A value contains carriage return or line feed. | Return from strict value parsing and conversion APIs. |
| Serde error | Serialized data does not match either supported `HeaderMap` shape or contains an invalid name. | Propagate from deserialization. |
| Assertion panic | An invalid name reaches `IntoHeaderName` through `insert`, `append`, or a lookup. | Validate external names before using convenience APIs. |

## Typical Usage Flow

```mermaid
flowchart TD
    Start["Need Message Metadata"] --> ChooseName["Choose Standard or Custom Name"]
    ChooseName --> ChooseValue["Choose Strict or Lossy Value Conversion"]
    ChooseValue --> Build["Build HeaderMap"]
    Build --> Multiple["Append Repeated Values When Needed"]
    Multiple --> Publish["Pass Map to Header-Aware Client Operation"]
    Publish --> Encode["Encode NATS Header Block"]
    Encode --> Send["Send Message"]
```

A typical caller should:

1. Use a standard constant when the field has NATS-defined semantics.
2. Use `HeaderName::try_from` for external custom names.
3. Use strict `HeaderValue` parsing for data that must not be modified.
4. Use `insert` for replacement semantics and `append` for repeated fields.
5. Read with `get`, `get_last`, or `get_all` according to the expected cardinality.
6. Pass the completed map to the client operation that publishes or requests with headers.

## Testing Coverage

The source tests cover the module's principal contracts:

- Empty-map construction and `is_empty` behavior.
- Replacement and repeated-value behavior for `insert` and `append`.
- First, last, and all-value lookup semantics.
- String and numeric value conversions.
- Strict rejection and lossy replacement of line breaks.
- Valid and invalid header names, including custom names and standard names.
- Static standard-name equality and string conversion.
- JSON serialization of names, values, and maps.
- Current and legacy `HeaderMap` deserialization.
- Empty, invalid, mixed, and large serialized maps.
- Wire length matching the generated wire bytes.
- Panic behavior for invalid names passed through `IntoHeaderName`.

These tests make the wire-safety and compatibility behavior part of the module's maintained contract.

## Operational Considerations

- Header names are distinct by their stored string representation. Use the same spelling when retrieving a field that was inserted with a custom name.
- Header values preserve insertion order within one name, but distinct-name iteration follows hash-map behavior.
- `len` counts names, so a map with one name and five values has length one.
- `HeaderMap` cloning duplicates the logical map and its values; use it deliberately on high-throughput paths.
- The direct serde representation is the forward format, while legacy wrapper support is retained for backward compatibility.
- Header values are UTF-8 strings. Binary payload data belongs in the message payload or another encoding, not directly in a `HeaderValue`.

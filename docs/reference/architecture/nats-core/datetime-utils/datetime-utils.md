# Datetime Utils

The Datetime Utils module provides the date-and-time abstraction used by the `async_nats` JetStream and Service APIs. It gives callers one `DateTime` type and a small set of conversion helpers while allowing the crate to select either the `time` or `chrono` implementation at compile time.

The module is supplied by the NATS Rust Client dependency and is used at runtime by the OpenFrame frontend's desktop application through `async_nats`. Its source is available in the [NATS Rust Client datetime implementation](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/datetime.rs).

## Purpose and Scope

Datetime Utils centralizes four concerns:

- Selecting the public `DateTime` representation.
- Parsing RFC 3339 timestamps and normalizing them to UTC.
- Converting Unix nanoseconds into a `DateTime`.
- Adding a standard-library duration with checked overflow handling.

It also provides crate-private Serde adapters for RFC 3339 fields, including optional timestamp fields. The adapter keeps wire-format handling consistent across the two supported backends.

## Position in the System

OpenFrame OSS Frontend consumes `async_nats` from the NATS Rust Client dependency. Datetime Utils is a low-level NATS client utility rather than a frontend presentation module. JetStream and Service data models use its timestamp type when exchanging metadata with a NATS server.

```mermaid
flowchart LR
    Frontend["OpenFrame Desktop Application"] --> AsyncNats["async_nats"]
    AsyncNats --> Datetime["Datetime Utils"]
    Datetime --> JetStream["JetStream APIs"]
    Datetime --> Service["Service APIs"]
    Datetime --> Backend["time or chrono backend"]
    JetStream --> NatsServer["NATS Server"]
    Service --> NatsServer
```

## Architecture Overview

The module has a feature-selected public type and backend-specific implementations of the same helper functions. Rust conditional compilation ensures that only the selected backend is compiled into a build.

```mermaid
flowchart TD
    Feature["Cargo feature selection"] --> Decision{{"chrono enabled?"}}
    Decision -->|"No"| TimeType["DateTime = time::OffsetDateTime"]
    Decision -->|"Yes"| ChronoType["DateTime = chrono::DateTime<chrono::Utc>"]
    TimeType --> SharedApi["Shared Datetime Utils API"]
    ChronoType --> SharedApi
    SharedApi --> Parse["parse_rfc3339"]
    SharedApi --> Nanos["from_nanos"]
    SharedApi --> Current["now"]
    SharedApi --> Add["add_std_duration"]
    SharedApi --> Serde["RFC 3339 Serde adapter"]
```

## Feature Selection and Type Contract

### Default `time` Backend

Without the `chrono` feature, the public alias is `time::OffsetDateTime`. The implementation:

- Uses `time::OffsetDateTime::now_utc()` for the current instant.
- Parses RFC 3339 through `time::OffsetDateTime::parse` and the well-known RFC 3339 format description.
- Converts nanoseconds with `time::OffsetDateTime::from_unix_timestamp_nanos`.
- Converts `std::time::Duration` to `time::Duration` before performing a checked addition.

The `time` backend accepts the full `i128` nanosecond input range supported by its timestamp constructor, subject to the backend's representable date range.

### Optional `chrono` Backend

With the `chrono` feature enabled, the public alias becomes `chrono::DateTime<chrono::Utc>`. The implementation:

- Uses `chrono::Utc::now()` for the current instant.
- Parses through `chrono::DateTime::parse_from_rfc3339` and converts the result to UTC.
- Converts the `i128` input to `i64` before constructing a timestamp.
- Converts a standard duration through `chrono::Duration::from_std` before checked addition.

The `chrono` representation stores nanosecond timestamps in an `i64`, so values outside approximately 1678 through 2262 are rejected. This is narrower than the `time` backend.

### Cargo Feature Unification

The `chrono` feature selects the backend for the entire `async_nats` build. Cargo unifies features across the dependency graph, so a transitive dependency enabling `async_nats/chrono` changes `DateTime` for every consumer in that build. Code that exposes or stores the alias should therefore avoid assuming that the default `time` type is always selected.

## Public API

### `DateTime`

`DateTime` is the module's public type alias for an absolute timestamp. It is UTC-normalized by the helper functions in this module and is used by higher-level JetStream and Service APIs.

The concrete type is feature-dependent:

| Build configuration | Concrete type |
| --- | --- |
| Default | `time::OffsetDateTime` |
| `chrono` feature enabled | `chrono::DateTime<chrono::Utc>` |

### `parse_rfc3339`

```rust
pub fn parse_rfc3339(s: &str) -> Result<DateTime, crate::Error>
```

Parses an RFC 3339 string and returns a UTC `DateTime`.

Behavior:

- Accepts timestamps with no fractional seconds.
- Accepts millisecond, microsecond, and nanosecond fractions.
- Accepts explicit offsets such as `+02:00`.
- Normalizes non-UTC offsets to UTC while preserving the represented instant.
- Returns `crate::Error` when the input is not a valid RFC 3339 timestamp.

For example, `2023-01-02T03:04:05+02:00` represents the same instant as `2023-01-02T01:04:05Z` after normalization.

### `from_nanos`

```rust
pub fn from_nanos(nanos: i128) -> Result<DateTime, crate::Error>
```

Converts a Unix timestamp expressed in nanoseconds into a `DateTime`. Unix time is measured from 1970-01-01 00:00:00 UTC. Negative values represent instants before the Unix epoch.

The `chrono` implementation first performs a checked conversion from `i128` to `i64`. It then uses Euclidean division and remainder to split the value into seconds and a non-negative nanosecond component. This is important for pre-1970 fractional timestamps: `-1` nanosecond becomes 1969-12-31 23:59:59.999999999 UTC rather than an invalid negative sub-second component.

Errors indicate that the input cannot be represented by the active backend.

### `now`

```rust
pub fn now() -> DateTime
```

Returns the current UTC time from the active backend. It has no fallible result because the backend obtains the instant directly from the system clock.

Callers should treat the value as an observation of wall-clock time. It is not a monotonic timer and should not be used to measure elapsed durations where clock adjustments matter.

### `add_std_duration`

```rust
pub fn add_std_duration(
    dt: DateTime,
    duration: std::time::Duration,
) -> Result<DateTime, crate::Error>
```

Adds a standard-library duration to a `DateTime` using checked arithmetic.

The function can fail in two ways:

1. The duration cannot be represented by the active backend's duration type.
2. Adding the duration would overflow the representable datetime range.

An overflow is reported as an invalid-input error with the message `datetime overflow`. The original `DateTime` is passed by value and is not modified when an error is returned.

## RFC 3339 Serialization

Datetime Utils keeps timestamp serialization compatible with the NATS server's RFC3339Nano-style output. The crate-private `rfc3339` module is used through Serde field attributes by higher-level data structures.

The adapter supports:

- Required datetime fields through `rfc3339`.
- Optional datetime fields through `rfc3339::option`.
- Explicit `null` values for optional fields.
- Missing optional fields when the containing field uses `#[serde(default)]`.

The two backends can emit different textual representations for trailing zero fractions. For example, one backend may emit `.12Z` while another emits `.120Z`. These forms are different byte sequences but represent the same instant and are accepted by both parsers.

```mermaid
sequenceDiagram
    participant Server as NATS Server
    participant Model as JetStream or Service Model
    participant Adapter as RFC 3339 Adapter
    participant DateTime as DateTime Backend
    Server->>Model: RFC 3339 timestamp
    Model->>Adapter: Deserialize field
    Adapter->>DateTime: Parse timestamp
    DateTime-->>Adapter: UTC instant
    Adapter-->>Model: DateTime value
    Model->>Adapter: Serialize DateTime field
    Adapter-->>Server: RFC 3339 timestamp
```

## Processing Flows

### Parsing a Timestamp

```mermaid
flowchart TD
    Input["RFC 3339 string"] --> ParseBackend["Parse with selected backend"]
    ParseBackend --> Valid{{"Input valid?"}}
    Valid -->|"No"| ParseError["Return crate::Error"]
    Valid -->|"Yes"| Normalize["Convert instant to UTC"]
    Normalize --> Result["Return DateTime"]
```

### Converting Unix Nanoseconds

```mermaid
flowchart TD
    NanosInput["i128 nanosecond timestamp"] --> BackendCheck{{"Backend selected"}}
    BackendCheck -->|"time"| TimeConvert["Construct from i128 nanoseconds"]
    BackendCheck -->|"chrono"| I64Check["Checked conversion to i64"]
    I64Check --> RangeCheck{{"Within chrono range?"}}
    RangeCheck -->|"No"| RangeError["Return range error"]
    RangeCheck -->|"Yes"| Split["Euclidean seconds and nanoseconds"]
    Split --> ChronoConvert["Construct UTC DateTime"]
    TimeConvert --> Output["Return DateTime or error"]
    ChronoConvert --> Output
    RangeError --> Output
```

### Adding a Duration

```mermaid
flowchart TD
    Start["DateTime and std::time::Duration"] --> Convert["Convert duration for active backend"]
    Convert --> Convertible{{"Duration representable?"}}
    Convertible -->|"No"| DurationError["Return conversion error"]
    Convertible -->|"Yes"| CheckedAdd["Perform checked datetime addition"]
    CheckedAdd --> Fits{{"Result in range?"}}
    Fits -->|"No"| Overflow["Return datetime overflow"]
    Fits -->|"Yes"| Added["Return new DateTime"]
```

## Invariants and Edge Cases

### UTC Normalization

`parse_rfc3339` always returns a UTC datetime regardless of the offset in the input. This gives JetStream and Service models a consistent representation and makes equality comparisons independent of the original offset spelling.

### Fractional Precision

The module preserves nanosecond precision when the backend supports it. Inputs may omit fractional seconds or provide fewer than nine fractional digits. Parsing converts each form to the same instant when the represented nanoseconds are equivalent.

### Negative Timestamps

Pre-1970 values are supported. In particular, the chrono implementation uses Euclidean division so negative fractional timestamps have a non-negative nanosecond remainder and match the `time` implementation.

### Range and Overflow Errors

All conversion and addition paths are checked. Applications should propagate or handle `crate::Error` rather than assuming that every external timestamp or duration can be represented.

### Current-Time Semantics

`now` uses UTC wall-clock time. It is suitable for timestamps placed into protocol messages, metadata, and service responses, but not for reliable duration measurement.

## Testing Strategy

The source module includes tests that validate behavior independent of the selected backend:

- Full nine-digit RFC 3339 precision serializes and deserializes correctly.
- RFC 3339 round trips preserve the instant.
- Parsing and nanosecond conversion agree for the same timestamp.
- Server-format variants with zero, three, six, or nine fractional digits are accepted.
- Trailing-zero fraction differences remain instant-equivalent.
- Negative sub-second nanosecond values decode correctly.
- Optional Serde fields support `Some`, `null`, and absent values.
- Non-UTC offsets normalize to the corresponding UTC instant.
- Compile-time tests verify the selected concrete `DateTime` type.

These tests protect the compatibility boundary between NATS wire timestamps and both supported Rust date-time libraries.

## Usage Guidance

- Treat `DateTime` as an opaque public alias rather than hard-coding `time::OffsetDateTime` or `chrono::DateTime` in cross-feature code.
- Use `parse_rfc3339` for timestamps received from NATS or other RFC 3339 sources.
- Use `from_nanos` when an API supplies Unix nanoseconds.
- Use `add_std_duration` instead of unchecked backend-specific arithmetic.
- Handle errors from parsing, range conversion, duration conversion, and overflow.
- Remember that enabling `chrono` anywhere in the dependency graph changes the public type for the entire `async_nats` build.

## Source Reference

The documented implementation is the `async-nats/src/datetime.rs` file from the [flamingo-stack/nats.rs repository](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/datetime.rs). OpenFrame OSS Frontend consumes the NATS Rust Client as the source of these runtime datetime utilities.

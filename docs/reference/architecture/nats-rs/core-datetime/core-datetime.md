# Core Datetime

The Core Datetime module is the backend-neutral time abstraction used by the Rust NATS client. It gives JetStream and Service APIs one `DateTime` type while allowing the crate build to select either the `time` or `chrono` implementation. The module also centralizes RFC 3339 parsing, Unix-nanosecond conversion, UTC clock access, duration arithmetic, and Serde support.

The implementation is provided by [`async-nats/src/datetime.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/datetime.rs) in the NATS Rust Client repository. In this application, the artifact is consumed by the desktop application through the `async_nats` dependency.

## Responsibilities

Core Datetime has four primary responsibilities:

- Select the public `DateTime` representation at compile time.
- Normalize RFC 3339 values to UTC when they enter the client.
- Convert Unix timestamps expressed in nanoseconds into the selected datetime type.
- Provide safe current-time and duration-addition operations with explicit error handling.

It also supplies crate-private RFC 3339 Serde adapters used by higher-level NATS data structures. These adapters keep wire-format behavior consistent without exposing backend-specific implementation details as part of the public API.

## Architecture Overview

The module is a small compatibility layer. Public callers use the shared functions and alias, while conditional compilation selects the backend-specific implementation. Both branches produce equivalent instants and accept the timestamp shapes emitted by NATS servers.

```mermaid
flowchart TD
    Caller["JetStream or Service caller"] --> Api["Core Datetime API"]
    Api --> Feature{"chrono feature enabled?"}
    Feature -->|"No"| Time["time::OffsetDateTime"]
    Feature -->|"Yes"| Chrono["chrono::DateTime<chrono::Utc>"]
    Time --> Normalize["UTC normalization and validation"]
    Chrono --> Normalize
    Normalize --> Wire["RFC 3339 and Unix nanosecond values"]
```

## Backend Selection

`DateTime` is a type alias, not a wrapper type. The selected alias is controlled by Cargo feature resolution:

| Build configuration | `DateTime` type | Nanosecond input range | Current-time source |
| --- | --- | --- | --- |
| Default, without `chrono` | `time::OffsetDateTime` | The `time` backend accepts the full `i128` input range supported by its conversion | `time::OffsetDateTime::now_utc()` |
| With `chrono` | `chrono::DateTime<chrono::Utc>` | The implementation first narrows the value to `i64`, roughly covering years 1678 through 2262 | `chrono::Utc::now()` |

Cargo unifies features across the dependency graph. Consequently, enabling `async-nats/chrono` in any dependency can select the `chrono` representation for every `async-nats` consumer in that build. Code that stores or exposes `DateTime` should therefore avoid assuming that the concrete backend is always `time`.

## Public API

### `DateTime`

`DateTime` is the datetime type used across JetStream and Service APIs. It represents an instant with UTC normalization at the module boundaries described below. The alias is public, while the backend-specific type remains a build-time concern.

### `parse_rfc3339`

```rust
pub fn parse_rfc3339(s: &str) -> Result<DateTime, crate::Error>
```

This function parses an RFC 3339 timestamp and converts it to UTC:

1. The `time` implementation parses with the well-known RFC 3339 format and applies the UTC offset.
2. The `chrono` implementation parses an offset-aware value and converts it with `with_timezone(&chrono::Utc)`.
3. Parsing failures are converted into the client’s crate-level error type.

Inputs may contain no fractional seconds, millisecond or microsecond precision, full nanosecond precision, and a non-UTC offset. For example, `2023-01-02T03:04:05+02:00` represents the same instant as `2023-01-02T01:04:05Z` after normalization.

### `from_nanos`

```rust
pub fn from_nanos(nanos: i128) -> Result<DateTime, crate::Error>
```

This function interprets `nanos` as nanoseconds since the Unix epoch.

- The `time` branch delegates to `OffsetDateTime::from_unix_timestamp_nanos`.
- The `chrono` branch converts the `i128` input to `i64`, splits it into seconds and nanoseconds, and constructs a UTC datetime.
- The `chrono` branch uses Euclidean division and remainder. This is important for timestamps before 1970 because the nanosecond remainder remains non-negative and describes the correct sub-second portion.
- Values that cannot be represented, including values outside the `chrono` range, return an error instead of silently truncating or wrapping.

### `now`

```rust
pub fn now() -> DateTime
```

`now` returns the current instant in UTC using the active backend. It has no fallible result because the underlying system clock APIs return a datetime directly.

### `add_std_duration`

```rust
pub fn add_std_duration(
    dt: DateTime,
    duration: std::time::Duration,
) -> Result<DateTime, crate::Error>
```

This function adds a standard-library duration to a datetime without allowing overflow:

- The `time` branch converts the duration to `time::Duration`, then uses checked addition.
- The `chrono` branch converts it to `chrono::Duration`, then uses `checked_add_signed`.
- Conversion failures and datetime overflow are returned through `crate::Error`.

The function takes the datetime by value, matching the value-oriented APIs of both supported backends.

## Timestamp Processing Flow

```mermaid
flowchart LR
    Input["RFC 3339 string or Unix nanoseconds"] --> Select["Select feature-specific parser"]
    Select --> Validate["Parse or range-check"]
    Validate --> Convert["Construct DateTime"]
    Convert --> Utc["Normalize to UTC"]
    Utc --> Result["Return DateTime"]
    Validate --> Error["Return crate::Error"]
```

The UTC step is explicit for RFC 3339 input. Nanosecond values already identify an absolute Unix instant, and both implementations construct a UTC-compatible result.

## Serde Integration

The module defines a crate-private `rfc3339` adapter for fields annotated with `#[serde(with = "rfc3339")]` and an `rfc3339::option` adapter for optional fields.

The adapter has two implementations:

- With the default backend, it re-exports the RFC 3339 adapter supplied by `time`.
- With `chrono`, it provides small Serialize and Deserialize functions that delegate to the `chrono::DateTime<chrono::Utc>` implementations. The optional variant handles `Some`, `null`, and absent fields when combined with `#[serde(default)]`.

This design keeps serialized data backend-independent at the protocol boundary. A timestamp with full nanosecond precision is emitted in RFC 3339 form, and server-compatible forms with trimmed trailing fractional zeros are accepted during deserialization.

```mermaid
sequenceDiagram
    participant Model as "NATS model"
    participant Adapter as "RFC 3339 Serde adapter"
    participant Backend as "Selected datetime backend"
    participant Server as "NATS server wire format"
    Model->>Adapter: Serialize DateTime field
    Adapter->>Backend: Delegate backend serialization
    Backend-->>Server: RFC 3339 timestamp
    Server-->>Adapter: RFC 3339 timestamp
    Adapter->>Backend: Parse and construct UTC value
    Backend-->>Model: DateTime field
```

## Error Behavior

Core Datetime reports invalid operations through `crate::Error` rather than panicking:

| Operation | Failure condition | Result |
| --- | --- | --- |
| `parse_rfc3339` | Input is not valid RFC 3339 | Parse error converted to `crate::Error` |
| `from_nanos` with `time` | Backend rejects the timestamp | Conversion error converted to `crate::Error` |
| `from_nanos` with `chrono` | `i128` cannot fit in `i64`, or the resulting timestamp is invalid | Input-invalid error |
| `add_std_duration` | Duration cannot be represented by the backend or addition overflows | Conversion or input-invalid error |

The `chrono` range check is intentionally explicit. Without it, narrowing an `i128` nanosecond value could lose information and produce an incorrect instant.

## Precision And Negative Timestamps

The module preserves nanosecond precision where the active backend supports it. It treats different textual precisions as equivalent instants: a whole-second timestamp, a millisecond timestamp, and a full-nanosecond timestamp can all represent the same point in time when their values agree.

Pre-epoch timestamps require special care. For example, `-1` nanosecond corresponds to `1969-12-31T23:59:59.999999999Z`, not a zero-second timestamp with a negative nanosecond field. The `chrono` implementation’s `div_euclid` and `rem_euclid` operations preserve this representation and keep it aligned with the `time` implementation.

## Feature And Compatibility Considerations

When integrating this module:

1. Treat `DateTime` as an abstraction and avoid exposing a concrete backend type in shared APIs.
2. Check the resolved Cargo feature set before relying on backend-specific methods.
3. Use `parse_rfc3339` for server timestamps so offsets are normalized consistently.
4. Use `from_nanos` for Unix nanosecond values and handle its error result.
5. Use `add_std_duration` instead of unchecked backend arithmetic when the duration may be externally supplied.
6. Account for the narrower `chrono` range if timestamps can be outside approximately 1678 through 2262.

## Verification And Tests

The module tests both backend configurations and cover the protocol boundaries that are most likely to diverge:

- Full-precision RFC 3339 serialization.
- Serialization and deserialization round trips.
- Equivalence between RFC 3339 parsing and Unix-nanosecond conversion.
- NATS server timestamp variants with zero, millisecond, microsecond, and nanosecond fractions.
- Trailing-zero fractional values.
- Negative, pre-epoch sub-second timestamps.
- Optional Serde fields containing a value, `null`, or no field.
- Normalization of non-UTC offsets.
- Compile-time confirmation that the default build uses `time` and the feature build uses `chrono`.

Together, these tests verify both semantic equivalence between backends and the wire compatibility required by NATS APIs.

## Component Reference

| Component | Role |
| --- | --- |
| `nats.rs.async-nats.src.datetime::add_std_duration` | Safely adds a standard duration to a datetime. |
| `nats.rs.async-nats.src.datetime::from_nanos` | Converts Unix nanoseconds to the selected datetime type. |
| `nats.rs.async-nats.src.datetime::now` | Returns the current UTC instant. |
| `nats.rs.async-nats.src.datetime::parse_rfc3339` | Parses RFC 3339 input and normalizes it to UTC. |

The source file also contains the public `DateTime` alias and private RFC 3339 Serde adapters. These supporting definitions are part of the module’s contract even though the component inventory focuses on the four operational functions.

## Operational Summary

Core Datetime isolates time-library differences behind a stable `async-nats` API. Its most important invariants are UTC-normalized parsed values, checked arithmetic, preserved nanosecond precision, correct handling of negative Unix timestamps, and explicit rejection of values that the selected backend cannot represent.

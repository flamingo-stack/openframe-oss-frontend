# Jetstream Kv Bucket

The Jetstream Kv Bucket module provides the status-facing representation of a NATS JetStream key-value bucket. It wraps stream information with the bucket name and exposes the operational values most callers need when inspecting a bucket: its identity, retained value count, per-key history setting, and value retention period.

The implementation is part of the `async_nats` artifact supplied by the NATS Rust Client repository. In OpenFrame OSS Frontend, this library is consumed by the desktop application through the Rust/Tauri runtime. The module is an inspection and projection layer; it does not itself publish, retrieve, update, delete, or watch key-value entries.

Source implementation: [NATS Rust Client `bucket.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/kv/bucket.rs)

## Purpose and Scope

A JetStream key-value bucket is backed by JetStream stream state. The `Status` type presents selected stream configuration and state together with the logical bucket name:

- `bucket` identifies the key-value bucket.
- `values` reports the number of messages currently represented by the backing stream, including historical values.
- `history` reports the configured number of retained values per key.
- `max_age` reports how long values are retained.

This module deliberately keeps the public surface small. Entry operations belong to the Jetstream Kv Core module, while stream management and server interaction belong to the broader JetStream context, stream, message, and client layers.

## Architecture Overview

The module sits between JetStream stream metadata and application-level bucket inspection. `Status` owns an `Info` value from the JetStream stream module and a bucket name. Its accessors derive the reported metrics directly from those fields.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> AsyncNats["async_nats Artifact"]
    AsyncNats --> BucketModule["Jetstream Kv Bucket"]
    BucketModule --> Status["Status"]
    Status --> StreamInfo["jetstream::stream::Info"]
    StreamInfo --> StreamConfig["Stream Configuration"]
    StreamInfo --> StreamState["Stream State"]
    Status --> BucketName["Bucket Name"]
```

The artifact is pinned in this repository through the NATS Rust Client dependency at version `0.53.1`. The module therefore executes in the library/runtime layer rather than in the TypeScript component layer.

## Core Components

### Status

`Status` is the central data structure:

```rust
pub struct Status {
    pub info: Info,
    pub bucket: String,
}
```

It contains:

- `info: Info`, the JetStream stream information used for state and configuration-derived values.
- `bucket: String`, the logical name of the key-value bucket.

Both fields are public, so callers that need additional stream metadata can inspect `info` directly. The module also provides focused accessors for the bucket-specific values documented below.

### bucket

The `bucket` accessor returns the bucket name as a borrowed string slice:

```rust
pub fn bucket(&self) -> &str
```

Returning `&str` avoids allocating a new string for ordinary status reads. The returned reference is tied to the lifetime of the `Status` instance and should be copied into an owned value only when it must outlive that instance.

### values

The `values` accessor returns the number of messages represented by the backing stream:

```rust
pub fn values(&self) -> u64
```

The implementation reads `self.info.state.messages`. The value includes historical values, not only the latest value for each key. Consequently, it should be interpreted together with the configured history depth when presenting storage or retention information.

### history

The `history` accessor returns the configured history retained per key:

```rust
pub fn history(&self) -> i64
```

The implementation reads `self.info.config.max_messages_per_subject`. This is a stream configuration value expressed per subject, which corresponds to the key-value bucket's per-key retention setting. It is returned as `i64` because that is the type used by the underlying stream configuration.

### max_age

The `max_age` accessor returns the configured value-retention duration:

```rust
pub fn max_age(&self) -> Duration
```

The implementation reads `self.info.config.max_age`. The result is a `std::time::Duration`, allowing callers to format or compare the retention period without converting from a protocol-specific unit.

## Data Relationships

The following diagram shows how each accessor maps to the `Status` fields and nested `Info` properties.

```mermaid
flowchart TD
    StatusNode["Status"] --> NameField["bucket: String"]
    StatusNode --> InfoField["info: Info"]
    InfoField --> StateField["state.messages"]
    InfoField --> ConfigField["config.max_messages_per_subject"]
    InfoField --> AgeField["config.max_age"]
    NameField --> BucketAccessor["bucket() -> &str"]
    StateField --> ValuesAccessor["values() -> u64"]
    ConfigField --> HistoryAccessor["history() -> i64"]
    AgeField --> AgeAccessor["max_age() -> Duration"]
```

This is a projection rather than a second source of truth. The accessors do not calculate or cache values; each call reads the current fields held by the `Status` instance.

## Status Construction and Consumption Flow

Construction of `Status` is performed by the surrounding JetStream key-value implementation. Once a status value is available, callers can inspect it synchronously. The module does not open a connection or issue a request during an accessor call.

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant KV as JetStream Key Value Layer
    participant Status as Status
    participant Info as Stream Info
    Caller->>KV: Request bucket status
    KV->>Info: Obtain stream metadata
    KV->>Status: Assemble bucket name and Info
    Caller->>Status: bucket()
    Status-->>Caller: Borrowed bucket name
    Caller->>Status: values()
    Status-->>Caller: Stream message count
    Caller->>Status: history()
    Status-->>Caller: Per-key history limit
    Caller->>Status: max_age()
    Status-->>Caller: Retention Duration
```

The sequence illustrates an important boundary: network or server communication occurs before the `Status` object is consumed. The four accessors are local reads over the assembled status.

## Relationship to Neighboring Modules

The module tree places Jetstream Kv Bucket beside several related JetStream modules:

- **Jetstream Kv Core** owns key-value operations and domain types such as configuration, entries, revisions, stores, and watches. It is the likely source of status acquisition and the consumer of the status representation.
- **Jetstream Stream** supplies `Info`, including the stream `config` and `state` fields used by this module.
- **Jetstream Context** coordinates bucket creation, lookup, update, and deletion through JetStream requests.
- **Jetstream Message** represents published and delivered JetStream messages, while the bucket status count is derived from aggregate stream state rather than an individual message.
- **Client Core** and connection-management modules provide the NATS transport used by higher-level JetStream operations.

These relationships separate concerns: transport and requests populate metadata, stream types model that metadata, and Jetstream Kv Bucket exposes the small bucket-oriented status view.

## Metric Semantics

| Accessor | Source field | Return type | Meaning |
| --- | --- | --- | --- |
| `bucket()` | `Status.bucket` | `&str` | Logical bucket name |
| `values()` | `Status.info.state.messages` | `u64` | Messages in the bucket, including historical values |
| `history()` | `Status.info.config.max_messages_per_subject` | `i64` | Configured values retained per key |
| `max_age()` | `Status.info.config.max_age` | `Duration` | Configured value-retention period |

The distinction between `values()` and `history()` is significant. `history()` describes a configured limit per key, whereas `values()` describes the aggregate message count reported by stream state. They are not interchangeable and should not be used to infer the number of unique keys without additional data.

## Typical Usage

A caller can use the accessors to build a summary without cloning the bucket name or extracting nested stream fields manually:

```rust
use std::time::Duration;

fn summarize(status: &Status) -> String {
    let bucket = status.bucket();
    let values = status.values();
    let history = status.history();
    let max_age: Duration = status.max_age();

    format!(
        "bucket={bucket}, values={values}, history={history}, max_age={max_age:?}"
    )
}
```

The example treats `Status` as an already-available value. It does not imply that the status is refreshed automatically. Applications that need current server state should obtain a new status through the surrounding JetStream key-value API according to that API's request and caching behavior.

## Lifecycle and Process Flow

```mermaid
flowchart TD
    Request["Request Bucket Metadata"] --> Server["JetStream Server"]
    Server --> Metadata["Stream Info Response"]
    Metadata --> Construct["Construct Status"]
    Construct --> Inspect["Inspect Accessors"]
    Inspect --> Present["Present Metrics"]
    Inspect --> Refresh{{"Need New Server State?"}}
    Refresh -->|"Yes"| Request
    Refresh -->|"No"| Complete["Complete Local Read"]
```

The refresh decision belongs to the caller or the higher-level key-value implementation. `Status` itself has no refresh method and performs no asynchronous work.

## Invariants and Edge Cases

- `bucket()` returns the exact stored name; it does not normalize, validate, or transform it.
- `values()` can include historical messages, so a count greater than the number of currently active keys is expected when history is enabled.
- `history()` reflects configuration from the associated stream information. It is not a count of historical entries currently present.
- `max_age()` returns the configured duration, including a zero duration if that is what the underlying stream configuration reports.
- Accessors borrow or copy existing data without mutating `Status`.
- The module does not define error handling. Errors from connecting to NATS, requesting metadata, or parsing server responses are handled by the caller and the surrounding JetStream layers before a `Status` value is consumed.

## Operational Guidance

Use this module when a caller needs a compact bucket summary or needs to expose JetStream bucket metadata to another layer. Prefer the accessors for stable, intention-revealing reads. Use the public `info` field only when stream-specific metadata outside this module's four metrics is required.

When displaying storage metrics, label `values()` as a message or retained-value count and document that historical values are included. When displaying retention policy, show `history()` and `max_age()` as configuration values rather than as observed usage. This avoids presenting a configured per-key limit as an aggregate count.

## Summary

Jetstream Kv Bucket is a small adapter over JetStream stream information. `Status` joins a bucket name with its backing `Info`, and four accessors provide the bucket identity, aggregate message count, per-key history setting, and retention duration. The implementation is synchronous and side-effect free after construction, leaving server communication, status acquisition, and key-value mutations to the surrounding `async_nats` JetStream modules.

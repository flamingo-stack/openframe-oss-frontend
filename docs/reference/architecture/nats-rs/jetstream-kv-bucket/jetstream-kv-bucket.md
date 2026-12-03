# Jetstream Kv Bucket

The Jetstream Kv Bucket module provides the status view for a NATS JetStream key-value bucket. It is part of the upstream `async_nats` Rust library and is consumed by this repository through the desktop application's native integration. The module does not implement key-value mutations or watches; instead, it exposes bucket identity and selected stream configuration and state through `Status`.

The documented source is [`async-nats/src/jetstream/kv/bucket.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/kv/bucket.rs).

## Module Role

A JetStream key-value bucket is represented internally by a JetStream stream. The Jetstream Kv Bucket module translates the relevant stream metadata into a small, read-only status object:

- `bucket`: the bucket's name.
- `info`: the underlying JetStream stream information.
- `values()`: the number of stored messages, including historical values.
- `history()`: the configured number of historical messages retained per key.
- `max_age()`: the configured retention duration for values.

The module therefore sits at the boundary between the broader JetStream stream model and key-value-specific consumers. Operations such as creating a bucket, reading a key, updating a key, deleting a key, or watching changes belong to the surrounding JetStream key-value APIs rather than to this file.

## Architecture Overview

```mermaid
flowchart LR
    Client["Desktop Application"] --> Native["Native Integration"]
    Native --> AsyncNats["async_nats JetStream Client"]
    AsyncNats --> StreamInfo["JetStream Stream Info"]
    StreamInfo --> Status["Jetstream Kv Bucket Status"]
    Status --> Consumer["Status Consumer"]
```

The `Status` object is a projection over `crate::jetstream::stream::Info`. Its accessors read values directly from the embedded stream information, so the module has no separate counter, cache, persistence layer, or background task.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `Status` | Rust struct | Holds bucket identity and the underlying JetStream stream information. |
| `Status::bucket` | Method | Returns the bucket name as a string slice. |
| `Status::values` | Method | Returns the total number of messages represented by the stream state, including historical values. |
| `Status::history` | Method | Returns the configured per-subject history limit. |
| `Status::max_age` | Method | Returns the configured value-retention duration. |
| `bucket` | Module namespace | Groups the bucket status type and its accessors under the JetStream key-value API. |

## Data Model

### Status

`Status` is a public, debuggable structure with two public fields:

```rust
pub struct Status {
    pub info: Info,
    pub bucket: String,
}
```

`info` is the complete JetStream stream information object imported from `crate::jetstream::stream::Info`. `bucket` is the logical key-value bucket name. The struct keeps both pieces together so callers can inspect the bucket identity and obtain the stream-derived status values without reconstructing the relationship themselves.

### Derived Values

The accessors deliberately derive their results from `info`:

| Accessor | Source field | Meaning | Return type |
| --- | --- | --- | --- |
| `bucket()` | `self.bucket` | Logical bucket name. | `&str` |
| `values()` | `self.info.state.messages` | Number of messages in the bucket, including historical values. | `u64` |
| `history()` | `self.info.config.max_messages_per_subject` | Maximum configured history retained for each key or subject. | `i64` |
| `max_age()` | `self.info.config.max_age` | Maximum configured age of retained values. | `Duration` |

Because these methods read the current fields each time they are called, they are inexpensive projections rather than independently maintained state. A newly fetched `Status` reflects the stream information available when it was created; the object itself does not refresh from NATS.

## Component Interaction

```mermaid
flowchart TD
    Info["JetStream Stream Info"] --> StatusInfo["Status.info"]
    Name["Bucket Name"] --> StatusName["Status.bucket"]
    StatusInfo --> Values["values()"]
    StatusInfo --> History["history()"]
    StatusInfo --> MaxAge["max_age()"]
    StatusName --> Bucket["bucket()"]
```

The interaction is intentionally one-directional. `Status` depends on the stream `Info` shape, while the accessor methods expose selected fields without changing the underlying information.

## Status Construction and Read Flow

The file defines the status representation and its read methods. Construction and retrieval are performed by the surrounding JetStream key-value implementation, which supplies a bucket name and stream information. Once a `Status` value is available, the read flow is synchronous:

```mermaid
sequenceDiagram
    participant Caller
    participant Status
    participant Info
    Caller->>Status: bucket()
    Status-->>Caller: bucket name
    Caller->>Status: values()
    Status->>Info: read state.messages
    Info-->>Status: message count
    Status-->>Caller: u64 count
    Caller->>Status: history()
    Status->>Info: read config.max_messages_per_subject
    Info-->>Status: history limit
    Status-->>Caller: i64 limit
    Caller->>Status: max_age()
    Status->>Info: read config.max_age
    Info-->>Status: Duration
    Status-->>Caller: retention duration
```

## API Behavior

### `bucket()`

`bucket()` returns `&str`, borrowing the name stored in `Status`. It does not allocate, normalize, validate, or contact the server. The returned reference is valid for the lifetime of the `Status` borrow.

### `values()`

`values()` returns `self.info.state.messages` as `u64`. The source field counts messages in the bucket, including historical values, so the result should not be interpreted as the number of distinct keys. A bucket configured to retain history can contain multiple messages for one key.

### `history()`

`history()` returns `self.info.config.max_messages_per_subject` as `i64`. This reports the configured per-key history value from the JetStream stream configuration. It is configuration metadata, not a count of currently available historical entries for a particular key.

### `max_age()`

`max_age()` returns `self.info.config.max_age` as `std::time::Duration`. It reports the configured retention window for bucket values. The method does not calculate remaining lifetime for any individual value.

## Data Flow

```mermaid
flowchart TD
    Server["NATS JetStream Server"] --> Stream["Key-Value Backing Stream"]
    Stream --> Info["Stream Info"]
    Info --> Status["Status"]
    Status --> Name["Bucket Name"]
    Status --> Count["Message Count"]
    Status --> Retention["History And Max Age"]
```

The module's data flow is metadata-oriented. The backing stream remains the source of truth; `Status` exposes a convenient key-value interpretation of selected stream fields.

## Integration Boundaries

### Upstream Library

The implementation belongs to the `async_nats` artifact supplied by the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). The file imports only `std::time::Duration` and the local JetStream stream `Info` type. This keeps the status object independent of UI concerns and of the application's transport wrappers.

### Application Runtime

The repository's desktop application runs the native Rust integration that consumes this library. At that boundary, callers can use `Status` to present or evaluate bucket metadata, while NATS connection management and JetStream requests remain responsibilities of the surrounding client code.

### Neighboring Responsibilities

The broader JetStream key-value layer owns key-value operations and entry history, including reads, writes, deletes, purges, and watches. The stream layer owns the `Info`, configuration, and state types from which this module derives its values. This separation prevents `Status` from duplicating operational logic.

## Operational Considerations

- **Snapshot semantics:** `Status` is a snapshot of the supplied `Info` and bucket name. Calling an accessor does not refresh the server-side bucket.
- **Historical values:** `values()` includes historical messages. It is not equivalent to the number of unique keys.
- **Per-key history:** `history()` describes the configured maximum history per subject, not the history returned for one key.
- **Retention:** `max_age()` reports the configured duration, not the age or expiration time of a particular value.
- **Ownership:** `bucket()` borrows the stored `String`; callers that need an owned name must clone or otherwise copy it explicitly.
- **No mutation:** None of the documented methods changes `Status`, the embedded stream information, or the bucket on the server.

## Example Inspection Pattern

The following example shows the intended read-only use of an already obtained `Status` value. It does not imply a particular API for obtaining that value.

```rust
use std::time::Duration;

fn inspect_bucket(status: &async_nats::jetstream::kv::bucket::Status) {
    let name: &str = status.bucket();
    let message_count: u64 = status.values();
    let history_limit: i64 = status.history();
    let retention: Duration = status.max_age();

    println!(
        "bucket={name}, values={message_count}, history={history_limit}, max_age={retention:?}"
    );
}
```

The example intentionally treats the status values as observations. It does not use the message count as a unique-key count or the retention duration as a per-entry expiration timestamp.

## Testing And Maintenance Guidance

Changes to this module should preserve the following contract:

1. `bucket()` returns the stored bucket name without altering it.
2. `values()` continues to read the JetStream state message count.
3. `history()` continues to report the per-subject history configuration.
4. `max_age()` continues to return the configured `Duration`.
5. Accessors remain read-only and do not introduce network activity.

When the underlying JetStream stream model changes, verify the mapping from `Info` to each accessor. In particular, changes to message-state semantics, per-subject limits, or retention configuration can affect the meaning of the status values even if the method signatures remain unchanged.

## Summary

Jetstream Kv Bucket is a small metadata adapter in the `async_nats` JetStream key-value stack. Its `Status` type combines a bucket name with the backing stream's `Info` and exposes four focused observations: bucket identity, total stored messages including history, configured per-key history, and configured maximum age. It contains no independent storage or synchronization behavior; callers receive a consistent view of the information supplied by the surrounding JetStream client.

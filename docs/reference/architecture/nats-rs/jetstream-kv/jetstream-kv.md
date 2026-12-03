# Jetstream Kv

The Jetstream Kv module provides the Rust key-value abstraction used by the `async_nats` client. It stores values in a JetStream stream, exposes revision-aware reads and writes, and turns stream consumers into asynchronous watches over key changes. In this repository, the module is supplied by the NATS Rust Client artifact and runs as part of the desktop application's Tauri backend.

The implementation is defined in [`async-nats/src/jetstream/kv/mod.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/kv/mod.rs).

## Purpose And Scope

Jetstream Kv presents a bucket-oriented API over JetStream. A bucket is represented by a [`Store`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/kv/mod.rs), while each key maps to a subject within the bucket's stream. The module supports:

- Creating values only when a key does not already exist.
- Unconditional writes that create a new revision.
- Compare-and-update operations using the expected last revision.
- Point reads of the latest entry or a specific revision.
- Non-destructive deletes and destructive purges.
- Per-entry and bucket-level time-to-live behavior where supported.
- Reading a key's history and enumerating currently active keys.
- Watching one key, multiple keys, or all keys as asynchronous streams.
- Reporting bucket status and JetStream metadata.

The module does not implement the underlying network connection or JetStream stream protocol itself. Those responsibilities belong to the surrounding `async_nats` client, context, stream, consumer, message, and subject components supplied by the NATS Rust Client artifact.

## Architecture Overview

A `Store` is a lightweight handle containing the bucket name, subject prefixes, and the underlying JetStream `Stream`. Operations translate key-value actions into JetStream publishes, direct reads, raw-message reads, or ordered push consumers.

```mermaid
flowchart TD
    App["Desktop Tauri Backend"] --> Client["async_nats Client"]
    Client --> Context["JetStream Context"]
    Context --> Store["Jetstream Kv Store"]
    Store --> Stream["JetStream Stream"]
    Stream --> Messages["Stream Messages"]
    Stream --> Consumers["Ordered Consumers"]
    Store --> Reads["Point Reads"]
    Store --> Writes["Revision-Aware Writes"]
    Store --> Watches["Watch, History, And Keys"]
    Reads --> Entries["Entry Values"]
    Writes --> Messages
    Watches --> Consumers
```

### Runtime Dependencies

The module relies on these adjacent `async_nats` abstractions:

| Dependency | Responsibility in Jetstream Kv |
| --- | --- |
| JetStream context | Publishes values and creates or locates the backing stream. |
| JetStream stream | Provides persistence, revisions, direct reads, raw reads, and stream metadata. |
| Ordered push consumer | Delivers watch and history events in stream order. |
| Stream message and message metadata | Provide payloads, subjects, timestamps, and stream sequences. |
| Headers | Carry operation markers, expected revisions, rollup instructions, and TTL values. |
| Date-time and byte types | Represent entry creation times and opaque value payloads. |

## Core Data Model

### Config

`Config` describes how a key-value bucket is created or configured. Important fields include:

- `bucket`: The bucket name.
- `description`: Human-readable bucket description.
- `max_value_size`: Maximum size of one value.
- `history`: Maximum number of historical entries retained per key.
- `max_age`: Maximum age of entries.
- `max_bytes`: Total bucket size limit.
- `storage`: File-backed or memory-backed storage.
- `num_replicas`: Number of replicas in a cluster.
- `republish`: Optional republish configuration.
- `mirror` and `sources`: Optional mirroring and source configuration.
- `mirror_direct`: Whether direct API access is allowed for mirrors.
- `placement`: Cluster and tag placement settings.
- `compression` and `limit_markers`: Feature-gated server capabilities.

The module declares a maximum history constant of 64 entries. The effective server configuration must therefore be chosen with both application retention requirements and JetStream limits in mind.

### Store

`Store` is the primary operational handle. It contains:

- `name`: The bucket name.
- `stream_name`: The associated JetStream stream name.
- `prefix`: The subject prefix used for reads and consumers.
- `put_prefix`: An optional subject prefix used for writes.
- `use_jetstream_prefix`: Whether the JetStream API prefix is included in write subjects.
- `stream`: The underlying JetStream stream handle.

The separation between read and write prefixes is significant: reads and consumers use `prefix`, while writes use the optional `put_prefix` or fall back to `prefix`.

### Entry

`Entry` is the common result type for reads, watches, and history streams. It contains:

| Field | Meaning |
| --- | --- |
| `bucket` | Bucket containing the entry. |
| `key` | Key extracted from the message subject. |
| `value` | Raw `Bytes` payload. Delete and purge markers have an empty payload. |
| `revision` | Unique stream sequence for the value or marker. |
| `delta` | Distance from the latest value when delivered by a consumer. |
| `created` | Publication time. |
| `operation` | `Put`, `Delete`, or `Purge`. |
| `seen_current` | Whether a watch has finished replaying its initial historical set. |

### Operation

`Operation` identifies the event represented by a stream message:

- `Put`: A value was written.
- `Delete`: A delete marker was written.
- `Purge`: A purge marker replaced the prior revisions.

Wire messages encode these operations with the `KV-Operation` header and the values `PUT`, `DEL`, and `PURGE`. Stream marker reasons such as `MaxAge`, `Purge`, and `Remove` are also interpreted when present.

## Key And Bucket Validation

Bucket names must match the alphanumeric, underscore, and hyphen pattern used by `VALID_BUCKET_RE`. Keys must contain only the characters accepted by `VALID_KEY_RE`, must not be empty, and must not start or end with a period.

Validation is performed before publishing or retrieving entries. Invalid keys are surfaced through the operation-specific error type, usually with an `InvalidKey` kind. Applications should validate or normalize external key input before calling the store to avoid treating malformed input as a transport failure.

## Read And Write Operations

### Create

`create` and `create_with_ttl` implement create-if-absent behavior. The implementation first attempts an update against revision zero. If the key has a delete or purge marker, it can be recreated using that marker's revision. If a live entry exists, the operation returns `CreateErrorKind::AlreadyExists`.

`create_with_ttl` additionally sends a per-entry TTL for the initial value. TTL support depends on the server features enabled by the client and bucket configuration.

### Put

`put` unconditionally publishes a value to the key subject and returns the acknowledged stream sequence. It validates the key, constructs the write subject, waits for the publish acknowledgment, and returns the resulting revision.

A successful `put` always creates a new revision, even when the key already exists. The value is opaque to this module and is transported as `Bytes`.

### Update

`update` writes only when the supplied revision is the current last revision for the key. It sends the `NATS_EXPECTED_LAST_SUBJECT_SEQUENCE` header, allowing JetStream to reject stale writers.

This is the module's optimistic-concurrency mechanism. A rejected comparison is mapped to `UpdateErrorKind::WrongLastRevision`; callers can re-read the key and decide whether to retry, merge, or abandon the update.

### Get And Entry Reads

`get` returns the latest value only when the latest operation is `Put`. Deleted, purged, and missing keys return `None`.

`entry` returns the latest `Entry`, including delete and purge markers. `entry_for_revision` retrieves a particular stream revision and verifies that it belongs to the requested key subject. Reads use direct stream APIs when the stream permits direct access and otherwise fall back to raw-message retrieval.

```mermaid
flowchart TD
    Request["Read Key"] --> Validate["Validate Key"]
    Validate --> Direct{"Direct Read Enabled?"}
    Direct -->|"Yes"| DirectRead["Read Latest Or Revision"]
    Direct -->|"No"| RawRead["Read Raw Message"]
    DirectRead --> Decode["Decode Operation And Metadata"]
    RawRead --> Decode
    Decode --> Present["Return Entry Or None"]
    Present --> Value["get Filters To Put Values"]
```

## Delete And Purge Semantics

### Delete

`delete` writes a `DEL` operation marker and preserves the prior stream history. `delete_expect_revision` adds an optional expected revision, making deletion conditional on the key not having changed since it was read.

Because deletion is represented as a message, watchers and history consumers can observe it. A subsequent `create` can recognize the marker and reuse it as the expected revision when recreating the key.

### Purge

`purge` writes a `PURGE` marker with the `NATS_ROLLUP` subject setting. This removes prior revisions for the key while leaving a single marker in place. The revision-aware and TTL variants provide conditional purging and optional marker expiration.

Use delete when consumers need a durable record of the removal while retaining history semantics. Use purge when old revisions must be removed and the key should be reset to a compact marker state.

## Watches, History, And Key Enumeration

### Watch

`watch` creates an ordered push consumer filtered to one key and returns a `Watch` stream. Each item contains an `Entry`. The stream tracks whether its initial pending messages have been delivered through `seen_current`.

The watch variants select the consumer delivery policy:

| Method | Behavior |
| --- | --- |
| `watch` | Delivers new changes for one key. |
| `watch_from_revision` | Starts at a specified stream revision. |
| `watch_with_history` | Delivers the latest retained value for the key, then follows changes. |
| `watch_many` | Watches multiple keys, where supported by the server feature set. |
| `watch_many_with_history` | Watches multiple keys with latest-value replay, where supported. |
| `watch_all` | Watches all keys using the `>` subject wildcard. |
| `watch_all_from_revision` | Watches all keys beginning at a stream revision. |

The watch implementation parses message metadata, derives the key by removing the store prefix, converts operation headers into `Operation`, and yields ordered entries. Consumer creation and message-stream failures are mapped to `WatchError` or `WatcherError`.

### History

`history` creates an ordered consumer for one key and yields all available operations, including puts, deletes, and purges. History completion is not based solely on the initial pending count. When the subscription receives idle heartbeats, the implementation checks consumer information again because messages can expire or be purged before delivery.

This additional completion check prevents a history stream from waiting indefinitely for a final message whose pending count can no longer reach zero.

### Keys

`keys` creates a headers-only consumer over the bucket's key subjects with `LastPerSubject` delivery. It wraps that history stream in `Keys`, filtering out delete and purge operations so callers receive only currently active keys.

```mermaid
sequenceDiagram
    participant Caller
    participant Store
    participant Stream
    participant Consumer
    participant AppStream
    Caller->>Store: watch, history, or keys
    Store->>Stream: Create ordered push consumer
    Stream->>Consumer: Apply subject and delivery policy
    Consumer-->>Store: Consumer subscription
    Store-->>Caller: Async stream handle
    Stream-->>Consumer: Publish entries and markers
    Consumer-->>AppStream: Ordered messages
    AppStream-->>Caller: Entry or key result
```

## End-To-End Write Flow

```mermaid
flowchart LR
    Caller["Caller"] --> Validate["Validate Key"]
    Validate --> Subject["Build Bucket Subject"]
    Subject --> Headers["Add Operation Or Expected Revision"]
    Headers --> Publish["Publish Through JetStream Context"]
    Publish --> Ack["Await Publish Acknowledgment"]
    Ack --> Revision["Return Stream Revision"]
    Publish --> Failure["Map Publish Or Ack Error"]
```

The exact headers depend on the operation:

- `put`: No operation marker is required for a normal value write.
- `update`: Expected last subject sequence is required.
- `delete`: `KV-Operation: DEL`, plus an optional expected revision.
- `purge`: `KV-Operation: PURGE`, `NATS_ROLLUP: sub`, plus optional expected revision and TTL.
- TTL-enabled writes: A message TTL header is added where supported.

## Error Handling

The module uses typed error aliases so callers can distinguish validation, concurrency, timeout, publishing, acknowledgment, and consumer failures.

| Error type | Typical conditions |
| --- | --- |
| `StatusError` | Status retrieval failure or timeout. |
| `CreateError` | Existing key, invalid key, publish, acknowledgment, or underlying entry failure. |
| `PutError` | Invalid key, publish failure, or acknowledgment failure. |
| `EntryError` | Invalid key, timeout, direct-read failure, or message decoding failure. |
| `UpdateError` | Invalid key, timeout, wrong last revision, or other publish failure. |
| `DeleteError` | Alias of `UpdateError` for delete operations. |
| `PurgeError` | Alias of `UpdateError` for purge operations. |
| `WatchError` | Invalid key, consumer creation failure, timeout, or stream failure. |
| `HistoryError` | Alias of `WatchError` for history and key enumeration setup. |
| `WatcherError` | Ordered consumer or message metadata failure while consuming a stream. |

Timeout conversions are provided for direct-read, consumer, stream, and publish errors. Applications should treat `WrongLastRevision` differently from transport errors: it indicates a valid request that lost a concurrency race, not necessarily an unavailable server.

## Configuration And Operational Considerations

- Choose `history` according to the number of revisions required for recovery and auditing; the module caps the supported history at 64.
- Configure `max_age` and `max_bytes` with the expected event rate and value sizes.
- Use file storage for durable buckets and memory storage only when the server-side durability trade-off is acceptable.
- Use `num_replicas`, placement, mirrors, and sources according to the JetStream cluster topology.
- Treat revision numbers as bucket-stream ordering tokens. They are suitable for optimistic concurrency but should not be interpreted as timestamps.
- Preserve `Operation` markers when processing watches and history. A delete or purge is a state transition, not an ordinary empty value.
- Use `watch_from_revision` or `watch_all_from_revision` to resume processing after a consumer restart when the required history is still retained.
- Confirm server feature compatibility before using multi-key watches, per-message TTLs, compression, or marker limits.

## Component Inventory

The module's core public components are:

| Component | Role |
| --- | --- |
| `Config` | Bucket creation and retention configuration. |
| `Store` | Bucket handle and primary operation API. |
| `Entry` | Value, marker, revision, and metadata representation. |
| `Operation` | Put, delete, and purge classification. |
| `Watch` | Asynchronous stream of changes. |
| `History` | Asynchronous stream of retained operations. |
| `Keys` | Asynchronous stream of active key names. |
| `create`, `create_with_ttl` | Create-if-absent writes. |
| `put` | Unconditional versioned write. |
| `get`, `entry`, `entry_for_revision` | Latest and revision-specific reads. |
| `update` | Expected-revision write. |
| `delete`, `delete_expect_revision` | Marker-based deletion. |
| `purge`, `purge_with_ttl`, `purge_expect_revision`, `purge_expect_revision_with_ttl` | Revision removal and marker management. |
| `watch` variants | Change subscriptions with different replay scopes. |
| `history` | Complete operation history for a key. |
| `keys` | Active-key enumeration. |
| `status` | Bucket and stream status retrieval. |

## Integration Boundary

Jetstream Kv is library code consumed by the repository's desktop runtime through the `async_nats` dependency from the NATS Rust Client repository. The module provides storage and subscription primitives; application code remains responsible for selecting bucket names, serializing values, handling retries, managing credentials, and deciding how to react to deletes, purges, expired entries, and revision conflicts.

For the implementation details and authoritative signatures, refer to the [NATS Rust Client source file](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/kv/mod.rs).

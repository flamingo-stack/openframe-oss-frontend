# Jetstream Kv Core

Jetstream Kv Core provides the Rust key-value abstraction used by the OpenFrame desktop application through the `async_nats` client. It builds a versioned key-value store on top of a NATS JetStream stream, exposing conditional writes, reads, deletion and purge markers, historical inspection, key enumeration, and asynchronous watches.

The implementation is provided by the NATS Rust Client dependency and is consumed by this repository's `apps/desktop/src-tauri` application. The documented source is [`async-nats/src/jetstream/kv/mod.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/kv/mod.rs).

## Purpose And Responsibilities

Jetstream Kv Core translates convenient key-value operations into JetStream stream and consumer operations:

- Stores each key as a subject within a JetStream stream.
- Assigns a monotonically increasing stream revision to published values and markers.
- Represents writes, deletes, and purges as `Operation` values.
- Enforces bucket and key naming rules before requests reach the server.
- Supports optimistic concurrency through expected-last-subject revision headers.
- Uses ordered push consumers for watches, history, and key enumeration.
- Preserves enough metadata for callers to distinguish current values from historical entries.

It is not an independent storage engine. Durability, replication, retention, direct reads, consumer delivery, and acknowledgements are supplied by the surrounding JetStream context and stream implementation.

## Module Position

The module is part of the `nats-core` area of the supplied module tree. The most relevant neighboring responsibilities are:

- **Jetstream Context** creates or retrieves key-value buckets and supplies the client, API prefix, publish operations, and stream lifecycle methods.
- **Jetstream Kv Bucket** exposes bucket status and bucket-level configuration such as history, maximum age, and values.
- **Jetstream Stream** supplies stream configuration, direct reads, raw-message reads, publishing, and consumer creation.
- **Jetstream Consumer Core** and **Jetstream Consumer Push** provide ordered consumers and message delivery used by watches and history.
- **Jetstream Message** and **Jetstream Response** provide message metadata and publish acknowledgement behavior.
- **Header Utilities** provide the expected-revision, TTL, operation, and rollup headers used by this module.

The module therefore sits between the high-level JetStream context and the lower-level stream and consumer primitives.

## Architecture Overview

```mermaid
flowchart TD
    Application["OpenFrame Desktop Application"] --> Context["Jetstream Context"]
    Context --> Store["Jetstream Kv Core Store"]
    Store --> Stream["JetStream Stream"]
    Store --> Publisher["Publish And Acknowledge"]
    Store --> Consumer["Ordered Push Consumer"]
    Stream --> Server["NATS JetStream Server"]
    Publisher --> Server
    Consumer --> Server
    Store --> Models["Config, Entry, Operation, Watch, History, Keys"]
```

A `Store` is the operational handle for one bucket. It retains the bucket name, stream name, subject prefixes, prefix behavior, and the underlying JetStream `Stream`. Mutating methods publish to the key subject; read and streaming methods either use stream reads or create ordered consumers.

## Core Data Model

### Config

`Config` describes how a key-value bucket is provisioned or updated. Important fields include:

- `bucket`: bucket name.
- `description`: human-readable description.
- `max_value_size`: maximum value size.
- `history`: maximum retained historical entries per key.
- `max_age`: maximum age of entries.
- `max_bytes`: total bucket size limit.
- `storage`: file or memory storage.
- `num_replicas`: cluster replication factor.
- `republish`: optional republish configuration.
- `mirror` and `sources`: stream mirroring and source configuration.
- `mirror_direct`: whether direct mirror access is allowed.
- `placement`: cluster and tag placement settings.
- Feature-gated fields for compression and per-message marker TTLs when supported by the selected server feature set.

The context-level bucket creation methods consume this configuration. The `Store` then operates against the resulting stream.

### Store

`Store` is the main API surface. Its fields describe the mapping between a logical key and a JetStream subject:

- `name` identifies the logical bucket.
- `stream_name` identifies the backing stream.
- `prefix` is used for reads and consumer filters.
- `put_prefix` optionally changes the subject used for writes.
- `use_jetstream_prefix` controls whether the JetStream API prefix is included when publishing.
- `stream` provides the lower-level JetStream operations.

### Entry

`Entry` is the normalized result delivered by reads and asynchronous streams. It contains:

| Field | Meaning |
| --- | --- |
| `bucket` | Logical bucket name. |
| `key` | Key relative to the bucket prefix. |
| `value` | Raw value bytes, including an empty payload for marker operations. |
| `revision` | Stream sequence associated with the entry. |
| `delta` | Distance from the latest value or pending-delivery information. |
| `created` | Publication timestamp. |
| `operation` | `Put`, `Delete`, or `Purge`. |
| `seen_current` | Whether a watch or history stream has caught up with its initial backlog. |

### Operation

`Operation` classifies a stream message:

- `Put` means a value was written.
- `Delete` means a non-destructive delete marker was written.
- `Purge` means prior revisions were rolled up and removed, leaving a purge marker.

The module reads the `KV-Operation` header. It also maps JetStream marker reasons such as `MaxAge`, `Purge`, and `Remove` when an explicit operation header is absent.

## Key And Bucket Validation

Bucket names must match the alphanumeric, underscore, and hyphen pattern represented by `VALID_BUCKET_RE`. Keys must be non-empty, must not begin or end with `.`, and may contain letters, digits, hyphens, slashes, underscores, equals signs, and periods.

Validation occurs before publishing or creating a read consumer. Invalid keys produce the relevant `InvalidKey` error kind rather than a server-side request. This protects subject construction and prevents malformed subjects from entering the JetStream API.

## Write Operations

### Create

`create` inserts a value only when the key does not already have a live value. It first attempts an update using revision `0`, which acts as an expected absence condition. If the key is represented by a delete or purge marker, the method can reuse that key by updating against the marker revision. A live existing entry is reported as `AlreadyExists`.

`create_with_ttl` follows the same flow while attaching a per-key TTL to the write when supported by the server and client feature configuration.

### Put

`put` always publishes a new value. It validates the key, constructs the write subject, publishes the bytes, waits for the publish acknowledgement, and returns the acknowledgement sequence as the new revision.

A successful put therefore creates a new version even when the key already exists.

### Update

`update` performs an optimistic-concurrency write. It adds the expected-last-subject-sequence header with the caller-provided revision. The server accepts the write only if that revision is still the latest revision for the subject.

This prevents a stale client from silently overwriting a newer value. A mismatch becomes `UpdateErrorKind::WrongLastRevision`; a timeout becomes `TimedOut`.

### Delete

`delete` publishes an empty message with the `KV-Operation: DEL` header. It is non-destructive: the delete marker remains in the stream and can be observed through history or watches. `delete_expect_revision` optionally adds an expected revision, allowing callers to delete only the version they read.

### Purge

`purge` publishes a `KV-Operation: PURGE` marker together with a subject rollup header. It removes earlier revisions for the key while retaining one purge entry in place. The revision-checked and TTL variants are:

- `purge_expect_revision`
- `purge_with_ttl`
- `purge_expect_revision_with_ttl`

Purge is stronger than delete: consumers can observe the purge operation, but earlier value revisions are not retained for normal history traversal after the rollup.

## Read Operations

### Get And Entry

`get` returns the latest value only when the latest entry is a `Put`. Missing keys, deleted keys, and purged keys return `None`.

`entry` returns the latest `Entry`, including its operation and revision. This is useful when the caller needs to distinguish a missing key from a key whose latest state is a delete or purge marker.

`entry_for_revision` reads a specific stream revision and verifies that the message belongs to the requested key subject. When direct access is enabled on the stream, it uses a direct read; otherwise, it uses a raw stream read.

### Status

`status` returns bucket status containing the bucket name and the associated stream information. The current implementation clones the stream's cached information rather than polling the server for fresh stream metadata.

### History

`history` creates an ordered consumer filtered to one key and replays all available operations. The returned `History` stream yields `Entry` values until all messages are delivered. It uses idle heartbeats and consumer-info checks to handle entries that disappear because of age limits or purge operations before delivery.

### Keys

`keys` creates an ordered consumer across the bucket's key subjects with headers-only delivery and `LastPerSubject` delivery. This avoids replaying every historical value. `Keys` wraps `History`, filters out delete and purge markers, and yields only currently represented keys.

## Watch Operations

A `Watch` is a `futures_util::Stream` of `Result<Entry, WatcherError>`. Watches use ordered push consumers and an inbox delivery subject. The initial delivery policy determines what the caller sees first:

| Method | Scope | Initial delivery |
| --- | --- | --- |
| `watch` | One key or a subject pattern | New messages |
| `watch_from_revision` | One key or a subject pattern | Messages from a stream revision |
| `watch_with_history` | One key or a subject pattern | Last value per subject, then new messages |
| `watch_all` | All keys | New messages |
| `watch_all_from_revision` | All keys | Messages from a stream revision |
| `watch_many` | Multiple keys | New messages; feature-gated for newer servers |
| `watch_many_with_history` | Multiple keys with initial values | Last value per subject, then new messages; feature-gated |

The `seen_current` field transitions after the consumer's initial pending messages are consumed. Consumers can use it to separate initial replay from changes arriving after the watch has reached the current point.

### Watch Flow

```mermaid
sequenceDiagram
    participant App as Application
    participant Store as Store
    participant Consumer as Ordered Consumer
    participant Server as JetStream Server
    App->>Store: watch or watch_with_history
    Store->>Server: Create filtered push consumer
    Server-->>Store: Consumer and inbox subscription
    Store-->>App: Watch stream
    App->>Consumer: Poll next entry
    Consumer->>Server: Receive stream message
    Server-->>Consumer: Value or operation marker
    Consumer-->>App: Entry with revision and operation
```

For multiple keys, the module builds multiple subject filters and relies on the server's support for multiple consumer filters. The feature-gated methods are intended for compatible server versions only.

## Data Flow For A Versioned Write

```mermaid
flowchart LR
    Caller["Caller"] --> Validate["Validate Key"]
    Validate --> Subject["Build Key Subject"]
    Subject --> Headers["Add Operation Or Expected Revision"]
    Headers --> Publish["Publish To JetStream"]
    Publish --> Ack["Await Publish Acknowledgement"]
    Ack --> Revision["Return Stream Sequence"]
    Publish --> Stream["Persist In Backing Stream"]
    Stream --> Watchers["Deliver To Watches And History Consumers"]
```

`put` uses a normal publish and receives a sequence from the publish acknowledgement. `update`, delete, and purge add headers that change server-side semantics. All write paths wait for acknowledgement, so a returned revision represents an acknowledged JetStream sequence rather than only a locally queued message.

## Operation Semantics

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Present: "create or put"
    Present --> Present: "put or update"
    Present --> Deleted: "delete"
    Present --> Purged: "purge"
    Deleted --> Present: "create or put"
    Purged --> Present: "create or put"
    Deleted --> Deleted: "delete"
    Purged --> Purged: "purge"
```

The logical value returned by `get` exists only in the `Present` state. The stream may still contain a marker in `Deleted` or `Purged`, which is why `entry` and `history` expose an operation even when `get` returns no value.

## Error Model

The module uses typed error aliases around a shared error wrapper. The principal categories are:

- `StatusError`: JetStream failure or timeout while obtaining status.
- `CreateError`: invalid key, existing key, publish failure, acknowledgement failure, or another underlying failure.
- `PutError`: invalid key, publish failure, or acknowledgement failure.
- `EntryError`: invalid key, timeout, direct-read failure, or another read failure.
- `WatchError`: invalid key, consumer creation failure, timeout, or stream failure.
- `UpdateError`: invalid key, timeout, wrong last revision, or another publish failure.
- `WatcherError`: ordered-consumer delivery or metadata-processing failure.

Delete and purge reuse the update error model, while history reuses the watch error model. This keeps conditional mutation and consumer setup behavior consistent across related APIs.

## Revision And Concurrency Guidance

Use the revision returned by `put` or `create` as the compare-and-update token. A safe read-modify-write sequence is:

```rust
let entry = store.entry("device/status").await?;
if let Some(entry) = entry {
    let next_value = transform(entry.value.clone());
    store.update("device/status", next_value, entry.revision).await?;
}
```

If another writer updates the key first, `update` fails with `WrongLastRevision`. Callers should reload the entry and decide whether to retry, merge, or reject the change. Do not treat a successful local publish enqueue as sufficient; the API is designed around the awaited JetStream acknowledgement.

## Retention, TTL, And Storage Considerations

Bucket-level `history` controls how many revisions are retained per key. `max_age` can remove entries over time, and `max_bytes` limits total bucket size according to the configured stream discard policy. `storage` selects file-backed or memory-backed JetStream storage, while `num_replicas` controls clustered replication.

Per-key TTL methods attach a message TTL header to values or purge markers. Their effective behavior depends on the connected server's supported feature set. The `limit_markers` configuration provides additional marker-lifetime control when the corresponding server feature is enabled.

Because retention and purge can remove messages before a history consumer receives them, the `History` implementation does not rely only on the initial pending count. It checks consumer state after idle heartbeats before deciding that delivery is complete.

## Process Flow For Reading A Key

```mermaid
flowchart TD
    Start["Read Key"] --> Validate["Validate Key"]
    Validate --> DirectCheck{{"Direct Access Enabled?"}}
    DirectCheck -->|"Yes"| Direct["Direct Read Latest Or Revision"]
    DirectCheck -->|"No"| Raw["Read Raw Stream Message"]
    Direct --> Found{{"Message Found?"}}
    Raw --> Found
    Found -->|"No"| Missing["Return None"]
    Found -->|"Yes"| Decode["Decode Operation And Metadata"]
    Decode --> Result["Return Entry"]
```

`get` then maps an `Entry` with `Put` to its bytes and maps delete or purge entries to `None`. This preserves a simple value-oriented API without discarding operation information from the lower-level `entry` method.

## Operational Guidance

- Configure the bucket through the JetStream context before using a `Store`.
- Choose a history depth that supports the required audit or rollback behavior; purge removes earlier revisions.
- Use `update` and revision-checked delete or purge methods when multiple writers may race.
- Use `entry` when deletion state matters, and `get` when only a current value matters.
- Treat `seen_current` as the boundary between initial replay and subsequent changes.
- Handle stream termination and `WatcherError` results in long-running watch loops.
- Use `watch_from_revision` or `watch_all_from_revision` to resume from a known stream position rather than replaying all retained history.
- Avoid assuming that `status` is a fresh server poll; it is based on the stream information held by the `Store`.

## Source And Ownership

The implementation documented here belongs to the `async_nats` artifact from the NATS Rust Client repository. In this application repository, the module is an upstream runtime library assembled by the desktop application rather than a frontend-owned storage implementation.

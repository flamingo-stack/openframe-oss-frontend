# Jetstream Object Store

The Jetstream Object Store module provides an asynchronous blob-storage abstraction on top of NATS JetStream. It stores object data as chunk messages, stores the current object description as rolled-up metadata, and exposes asynchronous APIs for uploading, downloading, listing, watching, linking, renaming, deleting, and sealing objects.

The implementation is supplied by the `async_nats` artifact from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/object_store/mod.rs). In OpenFrame OSS Frontend, it is part of the Rust desktop-side integration and runs over the JetStream context created by the NATS client.

## Purpose and Scope

Jetstream Object Store turns a JetStream stream into a bucket-oriented object store:

- Each bucket is represented by a JetStream stream managed by the surrounding JetStream context.
- Object payloads are split into chunks and published to object-specific subjects.
- Object metadata is published separately and retained as the latest value for the object.
- Reads are asynchronous and implement `tokio::io::AsyncRead`.
- Watches and listings are asynchronous streams backed by ordered push consumers.
- Links provide lightweight aliases to objects in the same bucket or another bucket.
- A bucket can be sealed to prevent subsequent changes.

The module does not implement a filesystem, a local cache, or an independent persistence engine. Durability, replication, storage type, compression, placement, acknowledgements, and consumer behavior are delegated to JetStream configuration and the NATS client.

## Architecture Overview

The module is a thin object-oriented layer over JetStream streams, metadata subjects, chunk subjects, and ordered consumers.

```mermaid
flowchart LR
    App["OpenFrame Rust Application"] --> Context["JetStream Context"]
    Context --> Store["ObjectStore"]
    Store --> Metadata["Object Metadata Subject"]
    Store --> Chunks["Object Chunk Subjects"]
    Store --> Consumers["Ordered Push Consumers"]
    Metadata --> Stream["JetStream Stream"]
    Chunks --> Stream
    Consumers --> Stream
    Stream --> Backend["File or Memory Storage"]
```

### Runtime Dependencies

| Dependency | Role in Jetstream Object Store |
| --- | --- |
| `async_nats::jetstream::context::Context` | Creates, locates, updates, and deletes object-store buckets and supplies publishing operations. |
| `async_nats::jetstream::stream::Stream` | Persists metadata and chunks, retrieves the latest metadata, purges old chunks, and exposes stream information. |
| Ordered push consumers | Deliver object chunks, listing entries, and watch events in sequence. |
| NATS subjects and headers | Route metadata and data chunks. The `NATS_ROLLUP` header keeps the latest metadata value for each object subject. |
| `tokio::io::AsyncRead` | Supplies upload input and consumes downloaded object data. |
| SHA-256 support | Computes upload digests and verifies downloaded content. |

## Subject Layout

For a bucket named `BUCKET`, the implementation uses the following subject patterns:

| Purpose | Subject pattern | Description |
| --- | --- | --- |
| Object metadata | `$O.BUCKET.M.ENCODED_NAME` | JSON metadata for the current object version. |
| Object chunks | `$O.BUCKET.C.NUID` | Binary chunks for one uploaded object version. |
| Metadata watch and list filter | `$O.BUCKET.M.>` | Matches metadata for every object in the bucket. |
| Metadata rollup | `NATS_ROLLUP: sub` | Retains the latest metadata message for a metadata subject. |

Object names are URL-safe base64 encoded before being placed in metadata subjects. The generated object identifier, or NUID, separates chunk subjects for different versions of the same object. This permits a new upload to be published before the previous version's chunks are purged.

## Core Data Model

### `Config`

`Config` describes a bucket when it is created or updated:

- `bucket`: bucket name.
- `description`: optional human-readable purpose.
- `max_age`: maximum age of stored values.
- `max_bytes`: total byte limit.
- `storage`: JetStream storage backend, such as file or memory storage.
- `num_replicas`: replication count, with the implementation documentation identifying five as the maximum.
- `compression`: whether the underlying stream uses compression.
- `placement`: optional cluster and tag placement policy.

Bucket-name validation accepts alphanumeric characters, underscores, and hyphens. The object-store methods also validate object names after encoding; invalid, empty, leading-dot, and trailing-dot names are rejected by the relevant operation.

### `ObjectInfo`

`ObjectInfo` is the durable metadata record for an object. It contains:

- `name`, `description`, and arbitrary string `metadata`.
- Optional NATS `headers` associated with the object.
- Optional `ObjectOptions`, including a link or the maximum chunk size.
- The owning `bucket` and version-specific `nuid`.
- Byte `size` and number of `chunks`.
- Optional modification time and SHA-256 `digest`.
- A `deleted` marker used by metadata history and list filtering.

`ObjectInfo` is returned by uploads, metadata lookups, metadata updates, link creation, and listing or watch streams.

### `ObjectMetadata` and `UpdateMetadata`

`ObjectMetadata` is the input model for `put`. It includes the object name, optional description, optional chunk size, metadata, and headers. A string can be converted directly into metadata containing only the object name. The default chunk size is 128 KiB when `chunk_size` is not supplied.

`UpdateMetadata` changes an existing object's name, description, metadata, and headers without rewriting its payload. The current implementation uses the existing `ObjectInfo` as the base record and publishes the changed metadata record.

### `Object`, `List`, and `Watch`

- `Object` represents a downloaded object and implements `tokio::io::AsyncRead`.
- `List` implements `futures_util::Stream` and yields non-deleted `ObjectInfo` values.
- `Watch` implements `futures_util::Stream` and yields metadata changes as `ObjectInfo` values.
- `AsObjectInfo` allows link creation from either an `Object` reference or an `ObjectInfo` reference.

## Object Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Uploading: put
    Uploading --> Available: metadata publish acknowledged
    Available --> Available: update_metadata
    Available --> Available: add_link or add_bucket_link
    Available --> Reading: get
    Reading --> Available: all chunks read and digest verified
    Available --> Deleted: delete
    Deleted --> Uploading: put same name
    Available --> Sealed: seal bucket
    Deleted --> Sealed: seal bucket
    Sealed --> [*]
```

A sealed bucket cannot accept further bucket or object changes through JetStream stream updates. The state diagram describes the logical lifecycle; actual availability also depends on NATS connectivity, stream limits, consumer creation, and acknowledgement results.

## Upload Flow

`ObjectStore::put` accepts any `AsyncRead + Unpin` input. The method performs the following operations:

1. Converts the supplied value into `ObjectMetadata`.
2. Looks up existing metadata for the same object name, if present.
3. Generates a new object NUID and chunk subject.
4. Reads the input incrementally into a buffer.
5. Publishes each buffer as a chunk and waits for its publish acknowledgement.
6. Updates the byte count, chunk count, and SHA-256 digest.
7. Builds `ObjectInfo` with the new version, size, digest, metadata, and headers.
8. Publishes metadata to the object metadata subject with a `sub` rollup header.
9. Purges chunks belonging to the previous version, if one existed.
10. Returns the new `ObjectInfo`.

```mermaid
flowchart TD
    Start["Start put"] --> Existing["Look up existing metadata"]
    Existing --> Read["Read input buffer"]
    Read --> More{{"Data available?"}}
    More -->|"Yes"| Digest["Update SHA-256 and counters"]
    Digest --> PublishChunk["Publish chunk and await acknowledgement"]
    PublishChunk --> Read
    More -->|"No"| Build["Build ObjectInfo"]
    Build --> PublishMetadata["Publish rolled-up metadata"]
    PublishMetadata --> Old{{"Previous version exists?"}}
    Old -->|"Yes"| Purge["Purge previous chunk subject"]
    Old -->|"No"| Return["Return ObjectInfo"]
    Purge --> Return
```

A failed input read produces `PutErrorKind::ReadChunks`. A chunk publish or acknowledgement failure produces `PutErrorKind::PublishChunks`. Metadata publication and old-version cleanup have separate error categories, allowing callers to distinguish partial-progress failures.

## Download Flow and Integrity Verification

`ObjectStore::get` first retrieves metadata with `info`. Deleted objects are reported as not found. If the metadata describes a link, `get` follows the link automatically:

- A link to an object in the same bucket is resolved recursively through the same store.
- A link to another bucket asks the JetStream context for that bucket and reads the target object there.
- A bucket link has no object name and returns `GetErrorKind::BucketLink` when used as an object read.

For a regular object, `get` returns an `Object` without immediately fetching all payload data. The first asynchronous read creates an ordered consumer filtered to the object's chunk subject. Subsequent reads consume chunks as needed, buffering any bytes that do not fit in the caller's read buffer.

The reader computes SHA-256 as chunks are consumed. When the ordered consumer reports no pending messages, the reader compares the computed digest with the digest in `ObjectInfo`. A mismatch returns an I/O error with `InvalidData`, preventing silently accepting corrupted content.

```mermaid
sequenceDiagram
    participant Caller
    participant Store as ObjectStore
    participant Stream as JetStream Stream
    participant Consumer as Ordered Consumer

    Caller->>Store: get object name
    Store->>Stream: read latest metadata
    Stream-->>Store: ObjectInfo
    Store-->>Caller: Object reader
    Caller->>Store: AsyncRead poll
    Store->>Stream: create consumer for chunk NUID
    Stream-->>Consumer: ordered chunk subscription
    Consumer-->>Store: chunk messages
    Store-->>Caller: bytes and digest progress
    Store->>Store: verify SHA-256 at end of stream
```

## Metadata Operations

### `info`

`info` encodes and validates the object name, then retrieves the last metadata message for the corresponding metadata subject. When direct stream access is enabled, it uses the stream's direct-last-message operation. Otherwise, it uses the regular last-raw-message lookup. Missing metadata maps to `InfoErrorKind::NotFound`.

### `update_metadata`

Metadata updates do not republish object chunks. When the name changes, the implementation:

1. Validates the new name.
2. Checks that the target name is not already in use.
3. Purges the old metadata subject.
4. Publishes the updated record under the new metadata subject.

A name collision produces `UpdateMetadataErrorKind::NameAlreadyInUse`. Failures while removing the old metadata or publishing the new record are reported separately.

### `delete`

Deletion is implemented as a metadata rollup followed by chunk cleanup:

1. Read the current `ObjectInfo`.
2. Set `chunks` and `size` to zero and mark `deleted` as true.
3. Publish the deleted metadata record with the rollup header.
4. Purge the chunk subject associated with the object's NUID.

The deleted metadata record remains observable to metadata consumers, while `list` skips it. A subsequent `put` can create a new version under the same object name.

## Listing and Watching

### Listing Objects

`list` creates an ordered push consumer over `$O.BUCKET.M.>` with an `All` delivery policy. It consumes the existing metadata history, stops after the consumer reports no pending messages, and filters out records marked `deleted`. The result is a `List` stream of current non-deleted metadata records as represented by the metadata history.

### Watching Changes

`watch` creates an ordered push consumer with a `New` delivery policy, so it yields metadata changes occurring after the watcher is established.

`watch_with_history` uses `LastPerSubject`, so it begins with the latest value for each metadata subject and then continues with later changes. Both APIs deserialize each message payload as `ObjectInfo` and surface consumer or deserialization failures through the stream item.

```mermaid
flowchart LR
    MetadataSubject["Bucket Metadata Subjects"] --> ListConsumer["All Consumer"]
    MetadataSubject --> NewConsumer["New Consumer"]
    MetadataSubject --> HistoryConsumer["Last Per Subject Consumer"]
    ListConsumer --> ListStream["List Stream"]
    NewConsumer --> WatchStream["Watch Stream"]
    HistoryConsumer --> HistoryWatchStream["Watch With History Stream"]
    ListStream --> FilterDeleted["Skip deleted records"]
    WatchStream --> Decode["Decode ObjectInfo"]
    HistoryWatchStream --> Decode
    FilterDeleted --> Caller["Caller"]
    Decode --> Caller
```

## Links

`add_link` creates a metadata-only object that points to an existing object. It rejects empty link names, deleted targets, missing targets, links to links, and collisions with an existing non-link object. The link target retains the target object's bucket and name.

`add_bucket_link` creates a metadata-only object whose link contains a bucket but no object name. This represents a link to another object store rather than to a specific object. It is useful as a bucket-level reference, but attempting to read it as a regular object returns a bucket-link error.

Links have no payload chunks. Normal object reads follow object links automatically, but link chaining is intentionally rejected when creating a link, avoiding multi-level link resolution.

## Sealing a Bucket

`seal` retrieves the underlying stream configuration, sets its `sealed` flag, and submits the updated stream configuration through the JetStream context. It requires a mutable `ObjectStore` reference because the operation changes the store's stream configuration.

Sealing is a one-way operational boundary for the bucket. Callers should complete uploads, metadata changes, deletions, link creation, and other required mutations before sealing. Failures are represented by `SealErrorKind::Info`, `SealErrorKind::Update`, `SealErrorKind::TimedOut`, or `SealErrorKind::Other`.

## Error Handling

The module uses typed error aliases over operation-specific error kinds:

| Operation | Error type | Important categories |
| --- | --- | --- |
| Metadata lookup | `InfoError` | Invalid name, not found, timeout, other failure |
| Read object | `GetError` | Not found, consumer creation, bucket link, timeout, other failure |
| Upload object | `PutError` | Input read, chunk publish, metadata publish, old-chunk purge, invalid name, timeout |
| Delete object | `DeleteError` | Metadata rollup, chunk purge, not found, invalid name, timeout |
| Update metadata | `UpdateMetadataError` | Invalid name, name collision, metadata publish, purge, timeout |
| Add link | `AddLinkError` | Empty name, missing or deleted target, link-to-link, collision, metadata publish |
| Watch or list setup | `WatchError` or `ListError` | Consumer creation, timeout, other failure |
| Bucket sealing | `SealError` | Stream info, stream update, timeout, other failure |
| Stream item decoding | `WatcherError` or `ListerError` | Consumer error or metadata decoding failure |

Publish and consumer operations can also be converted into timeout-aware module errors. Callers should preserve the underlying source error where available because it contains details from the NATS client or JetStream server.

## Operational Considerations

### Durability and Capacity

Bucket durability and capacity are controlled by `Config` and the underlying stream. Select file or memory storage according to the lifecycle requirements of the application. Configure `max_bytes`, `max_age`, replication, compression, and placement with awareness of the total chunked payload and metadata retained by the stream.

### Chunk Size

The default chunk size is 128 KiB. A larger chunk size can reduce the number of messages for large objects, while a smaller value can make individual messages easier to handle under payload limits. The chosen size is recorded in `ObjectOptions::max_chunk_size` for the uploaded object.

### Update Ordering

An upload publishes new chunks before publishing the new metadata record. Readers that discover the new metadata therefore have a complete chunk subject available, subject to acknowledgement and stream consistency. Old chunks are purged only after the new metadata has been acknowledged.

### Consumer and Network Behavior

Reads, listings, and watches depend on ordered consumer creation and message delivery. A timeout, disconnected client, ended subscription, or failed acknowledgement should be treated as an operation failure rather than as an empty object or an empty bucket. In particular, `Object` reports an error if its subscription ends before all expected chunks are read.

### Integrity

Uploads record a URL-safe base64-encoded SHA-256 digest in the form `SHA-256=...`. Downloads verify this digest after all chunks have been consumed. Applications should surface invalid-data failures to callers and avoid treating a partially read object as valid.

## Typical Usage Pattern

The following example shows the intended asynchronous lifecycle without assuming any application-specific configuration or route:

```rust
use futures_util::StreamExt;
use tokio::io::AsyncReadExt;

async fn object_store_flow(
    bucket: async_nats::jetstream::object_store::ObjectStore,
    mut input: tokio::fs::File,
) -> Result<(), Box<dyn std::error::Error>> {
    let uploaded = bucket.put("report.txt", &mut input).await?;

    let mut object = bucket.get(&uploaded.name).await?;
    let mut bytes = Vec::new();
    object.read_to_end(&mut bytes).await?;

    let mut changes = bucket.watch_with_history().await?;
    if let Some(change) = changes.next().await {
        let _latest = change?;
    }

    Ok(())
}
```

This pattern relies on a bucket that has already been obtained or created through the surrounding JetStream context. Bucket lifecycle APIs such as `create_object_store`, `get_object_store`, and `delete_object_store` belong to the JetStream context rather than to the object payload implementation described here.

## Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `ObjectStore` | Coordinates metadata, chunk subjects, consumers, links, deletion, updates, and sealing. |
| `Object` | Lazily consumes chunks through `AsyncRead` and verifies the digest. |
| `ObjectInfo` | Represents the durable metadata and current state of an object. |
| `ObjectMetadata` | Describes upload input and optional chunking and metadata settings. |
| `UpdateMetadata` | Describes metadata-only changes. |
| `ObjectOptions` | Stores chunk-size information and optional link information. |
| `ObjectLink` | Identifies a target object or bucket. |
| `List` | Streams existing non-deleted object metadata. |
| `Watch` | Streams new or historical metadata changes. |
| `AsObjectInfo` | Normalizes object references for link creation. |
| Error kinds and aliases | Preserve operation-specific failure semantics and sources. |

## Source Reference

The implementation documented here is the `async_nats` object-store module at the pinned NATS Rust Client source revision:

- [JetStream Object Store source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/object_store/mod.rs)

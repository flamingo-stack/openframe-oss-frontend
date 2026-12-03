# Jetstream Object Store

The Jetstream Object Store module provides an asynchronous blob store on top of NATS JetStream. It is implemented by the `async_nats` artifact from [flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/object_store/mod.rs) and is consumed at runtime by the desktop application in this repository.

The module stores object data as chunk messages and stores the corresponding object description as rolled-up metadata. It exposes object upload, streaming download, metadata lookup and update, deletion, listing, change watching, sealing, and same-bucket or cross-bucket links.

## Module Scope

Jetstream Object Store is a library-facing module rather than a user-interface feature. Its responsibilities are to:

- Represent a JetStream-backed object bucket through `ObjectStore`.
- Convert asynchronous readers into chunked object uploads.
- Reconstruct objects as `tokio::io::AsyncRead` streams.
- Persist and retrieve `ObjectInfo` metadata.
- Provide finite listings and live change streams.
- Maintain object links and bucket links.
- Translate transport, consumer, stream, serialization, and validation failures into typed errors.

The module does not define the NATS connection itself. A caller creates a JetStream context and obtains an object store from that context before using this API.

## Architectural Overview

An object store is backed by a JetStream stream. Each object has a metadata subject and a separate chunk subject. Metadata uses the NATS roll-up header so the latest metadata value represents the current object state.

```mermaid
flowchart LR
    Caller["Desktop Application Caller"] --> Context["JetStream Context"]
    Context --> Store["ObjectStore"]
    Store --> Metadata["Metadata Subjects"]
    Store --> Chunks["Chunk Subjects"]
    Metadata --> Stream["JetStream Stream"]
    Chunks --> Stream
    Stream --> Consumer["Ordered Consumers"]
    Consumer --> Reader["AsyncRead Object"]
```

The source module is part of the `async_nats` artifact supplied by the NATS Rust Client repository. The frontend repository records `async_nats` as a Cargo dependency and uses the Rust implementation through its desktop application integration.

## Core Types

### ObjectStore

`ObjectStore` is the bucket handle. Internally it contains the bucket name and the JetStream `Stream` that owns the bucket data. Its methods coordinate metadata publishing, chunk publishing, stream consumers, purging, and stream configuration updates.

### Config

`Config` describes a bucket when it is created or configured:

| Field | Purpose |
| --- | --- |
| `bucket` | Bucket name. |
| `description` | Optional human-readable purpose. |
| `max_age` | Maximum age of a stored value. |
| `max_bytes` | Total byte limit. |
| `storage` | File-backed or memory-backed storage. |
| `num_replicas` | Number of replicas, up to the JetStream limit of five. |
| `compression` | Enables compression of the underlying stream. |
| `placement` | Optional cluster and tag placement settings. |

Bucket creation and lookup are performed through the surrounding JetStream context. The object-store module supplies the bucket behavior after a handle has been obtained.

### ObjectInfo

`ObjectInfo` is the persisted description of an object. It includes:

- `name`, `bucket`, and the version identifier `nuid`.
- Optional `description`, `metadata`, and message `headers`.
- `size` in bytes and `chunks` count.
- Modification time in RFC 3339 form.
- A URL-safe SHA-256 `digest` used to validate downloaded content.
- A `deleted` marker used by metadata history and listing logic.
- Optional `ObjectOptions`, including chunk size and link information.

### Object

`Object` represents a readable object returned by `get`. It implements `tokio::io::AsyncRead`. The object lazily creates an ordered consumer for its chunk subject and reads chunks as the caller polls the reader. It buffers unused bytes when the caller's read buffer is smaller than a received chunk.

At the end of the chunk stream, `Object` computes SHA-256 and compares it with `ObjectInfo.digest`. A mismatch produces an invalid-data I/O error rather than silently returning corrupted content.

### ObjectMetadata

`ObjectMetadata` is the upload input. It contains the object name, optional description, optional chunk size, metadata map, and headers. A string can be converted directly into metadata and is interpreted as the object name. The default chunk size is 128 KiB.

### ObjectOptions And ObjectLink

`ObjectOptions` records the maximum chunk size and optional link. `ObjectLink` identifies either:

- A named object in a bucket, for an object link.
- A bucket without an object name, for a bucket link.

Links contain no object payload. `get` follows links, including links to another bucket, while rejecting a link that points to another link or a missing object name where one is required.

### List And Watch

`List` and `Watch` are asynchronous streams of `ObjectInfo` values:

- `List` replays all metadata records, suppresses deleted objects, and ends when the ordered consumer has no pending messages.
- `Watch` observes future changes by default.
- `watch_with_history` starts with the last value for each subject and then observes subsequent changes.

Both streams deserialize metadata messages and expose errors through their stream item types.

## Subject And Storage Model

The implementation uses two subject families per bucket. The bucket name is inserted into each subject and object names are URL-safe Base64 encoded before being used in metadata subjects.

```mermaid
flowchart TD
    Upload["Put Object"] --> Digest["Compute SHA-256"]
    Digest --> ChunkPublish["Publish Data Chunks"]
    ChunkPublish --> ChunkSubject["$O.bucket.C.nuid"]
    Digest --> MetadataPublish["Publish Rolled-Up Metadata"]
    MetadataPublish --> MetadataSubject["$O.bucket.M.encoded_name"]
    ChunkSubject --> JetStream["JetStream Stream"]
    MetadataSubject --> JetStream
```

The implementation uses these subjects internally:

| Subject | Meaning |
| --- | --- |
| `$O.<bucket>.C.<nuid>` | Chunk messages for one object version. |
| `$O.<bucket>.M.<encoded-name>` | Current metadata for an object name. |
| `$O.<bucket>.M.>` | Metadata wildcard used by listing and watching. |

Metadata writes include the `NATS_ROLLUP` header with the `sub` roll-up subject. This keeps the latest metadata record authoritative while allowing the stream to retain the message history required by watchers and listings.

Object names are validated against the module's allowed character set and must not be empty or start or end with a period. Bucket names are restricted to alphanumeric characters, underscores, and hyphens. The public operations validate names before publishing or retrieving data.

## Upload Flow

`ObjectStore::put` accepts object metadata and an asynchronous reader. It first attempts to read existing metadata so old chunks can be removed after a replacement succeeds.

```mermaid
sequenceDiagram
    participant App as "Caller"
    participant Store as "ObjectStore"
    participant Reader as "AsyncRead"
    participant JS as "JetStream"
    App->>Store: put(metadata, reader)
    Store->>Store: Allocate object nuid and chunk subject
    loop Read until EOF
        Store->>Reader: read_buf
        Reader-->>Store: Chunk bytes
        Store->>Store: Update size, count, and SHA-256
        Store->>JS: Publish chunk and await acknowledgement
    end
    Store->>JS: Publish rolled-up ObjectInfo metadata
    Store->>JS: Purge chunks from previous version
    Store-->>App: ObjectInfo
```

Important upload behavior:

1. The reader is consumed incrementally, so the complete object does not need to be held in memory.
2. Each chunk is acknowledged by JetStream before the next stage proceeds.
3. Metadata is published only after all chunks have been sent.
4. The digest is encoded as `SHA-256=<URL-safe-base64>`.
5. If the object already existed, the previous version's chunk subject is purged after the new metadata is acknowledged.
6. Errors distinguish reader failures, chunk publication failures, metadata publication failures, old-chunk purge failures, invalid names, and timeouts.

## Download Flow

`ObjectStore::get` first calls `info`. Deleted objects are treated as not found. For a normal object, the method returns an `Object` without immediately consuming all data.

```mermaid
sequenceDiagram
    participant App as "Caller"
    participant Store as "ObjectStore"
    participant JS as "JetStream"
    participant Object as "AsyncRead Object"
    App->>Store: get(object_name)
    Store->>JS: Read latest metadata
    JS-->>Store: ObjectInfo
    Store-->>App: Object handle
    App->>Object: read_to_end or read
    Object->>JS: Create ordered chunk consumer
    loop Until all chunks arrive
        JS-->>Object: Chunk message
        Object-->>App: Readable bytes
    end
    Object->>Object: Verify SHA-256 digest
    Object-->>App: EOF or invalid-data error
```

The chunk consumer is created lazily on the first read. This allows metadata lookup and object construction to remain lightweight. If a read buffer is smaller than a chunk, the unread remainder is retained internally for the next read. A consumer ending before all expected chunks arrive is reported as an I/O error.

## Metadata And Lifecycle Operations

### Inspecting Metadata

`info` reads the latest metadata message for an encoded object name. When direct stream access is enabled, it uses the stream's direct-last-message operation. Otherwise, it uses the regular last-message lookup. Missing objects, invalid names, timeouts, and decoding failures are represented by `InfoError` values.

### Updating Metadata

`update_metadata` changes the name and description of an object and publishes a new rolled-up metadata record. The supplied update type also carries metadata and headers. Renaming has additional safeguards:

- The new name must be valid.
- An existing object with the new name causes `NameAlreadyInUse`.
- The old metadata subject is purged only after the new name is confirmed unused.
- Object chunks are not rewritten because the object's content and `nuid` remain unchanged.

### Deleting Objects

`delete` loads the current metadata, marks it deleted, sets its size and chunk count to zero, and publishes the tombstone as rolled-up metadata. It then purges the chunk subject associated with the object's `nuid`. Listing skips the tombstone, while watchers can observe it as a change.

### Sealing A Bucket

`seal` retrieves the underlying stream configuration and sets its sealed flag. A sealed bucket prevents additional changes to the bucket and its objects. Because sealing changes stream configuration, failures are separated into stream-info, stream-update, timeout, and general error categories.

## Links

`add_link` creates a metadata-only object pointing to an existing object. It rejects empty names, deleted objects, missing source objects, links to links, and name collisions. `add_bucket_link` creates a metadata-only object whose link identifies another bucket rather than a specific object.

When `get` resolves a link:

- A same-bucket object link is followed recursively through the store implementation.
- A cross-bucket object link causes the JetStream context to obtain the target bucket and read the target object.
- A bucket link with no object name returns a `BucketLink` error because it does not identify readable content.

```mermaid
flowchart TD
    Request["Get Link Name"] --> Metadata["Read ObjectInfo"]
    Metadata --> Decision{{"Link present?"}}
    Decision -->|"No"| Direct["Create Object Reader"]
    Decision -->|"Same bucket"| Same["Resolve Target Object"]
    Decision -->|"Other bucket"| Other["Resolve Target Bucket"]
    Decision -->|"Bucket link"| Reject["Return BucketLink Error"]
    Same --> Direct
    Other --> Direct
```

## Listing And Change Watching

`list` creates an ordered push consumer over the bucket metadata wildcard with an `All` delivery policy. It emits current non-deleted metadata records and stops when the consumer reports no pending messages.

`watch` uses the same wildcard with a `New` delivery policy, so it reports changes that occur after the watcher is created. `watch_with_history` uses `LastPerSubject`, which first reports the latest value for each metadata subject and then continues with new changes.

```mermaid
flowchart LR
    MetadataStream["Bucket Metadata Stream"] --> ListConsumer["All Consumer"]
    MetadataStream --> WatchConsumer["New Consumer"]
    MetadataStream --> HistoryConsumer["Last Per Subject Consumer"]
    ListConsumer --> ListStream["List Stream"]
    WatchConsumer --> WatchStream["Watch Stream"]
    HistoryConsumer --> WatchStream
    ListStream --> Filter["Skip Deleted Records"]
    WatchStream --> Deserialize["Deserialize ObjectInfo"]
```

## Error Model

The module uses typed error aliases around the shared NATS error type. The main error categories are:

| Operation | Error categories |
| --- | --- |
| `info` | Invalid name, not found, timeout, and other lookup or decoding failures. |
| `get` | Invalid name, not found, consumer creation, bucket link, timeout, and other read failures. |
| `put` | Invalid name, reader failure, chunk publication, metadata publication, old-chunk purge, timeout, and other failures. |
| `delete` | Invalid name, not found, metadata roll-up, chunk purge, timeout, and other failures. |
| `update_metadata` | Invalid name, not found, name collision, metadata publication, purge, timeout, and other failures. |
| `add_link` and `add_bucket_link` | Empty name, missing or deleted source, link-to-link, collision, metadata publication, and other failures. |
| `watch` and `list` | Consumer creation, stream, timeout, deserialization, and other failures. |
| `seal` | Stream-info, stream-update, timeout, and other failures. |

Consumer and stream timeout errors are mapped into the module's timeout variants. During object reads, timeout information is preserved through `std::io::ErrorKind::TimedOut` where possible.

## Operational Considerations

- Use a stable bucket name because it is part of the internal subject namespace.
- Choose `ObjectMetadata.chunk_size` based on object size and expected read patterns; the default is 128 KiB.
- Treat `ObjectInfo.digest` as an integrity check, not as an application-level authorization mechanism.
- Keep object names within the module's validation rules before attempting an operation.
- Consume `List` and `Watch` streams until completion or handle their item errors explicitly.
- Do not assume deletion immediately removes all historical metadata; deletion is represented as a rolled-up tombstone and chunk data is purged separately.
- Sealing is irreversible at the object-store API level for further changes, so it should be reserved for immutable buckets.
- Link resolution requires the target bucket to be available through the same JetStream context.

## Dependency Relationships

The module composes several lower-level `async_nats` JetStream capabilities:

```mermaid
flowchart TD
    ObjectStore["ObjectStore API"] --> Context["JetStream Context"]
    ObjectStore --> Stream["JetStream Stream"]
    ObjectStore --> Consumer["Ordered Consumer"]
    ObjectStore --> Message["JetStream Messages"]
    ObjectStore --> Subject["NATS Subjects"]
    ObjectStore --> Crypto["SHA-256 Digest"]
    Context --> Stream
    Stream --> Consumer
    Consumer --> Message
    Message --> Subject
```

The object-store implementation is sourced from the NATS Rust Client repository, not duplicated in this repository. Refer to the [upstream object-store implementation](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/object_store/mod.rs) for the exact Rust definitions and implementation details.

## API Summary

| API | Result | Behavior |
| --- | --- | --- |
| `get(name)` | `Object` | Resolves metadata or links and returns a lazy asynchronous reader. |
| `put(metadata, reader)` | `ObjectInfo` | Streams chunks, publishes metadata, and removes the previous version's chunks. |
| `info(name)` | `ObjectInfo` | Reads the latest object metadata. |
| `delete(name)` | `()` | Publishes a deletion tombstone and purges object chunks. |
| `list()` | `List` | Streams all non-deleted objects currently represented in metadata. |
| `watch()` | `Watch` | Streams new metadata changes. |
| `watch_with_history()` | `Watch` | Streams the latest value per object followed by new changes. |
| `update_metadata(name, update)` | `ObjectInfo` | Updates object metadata and optionally renames the object. |
| `add_link(name, object)` | `ObjectInfo` | Creates a link to an existing object. |
| `add_bucket_link(name, bucket)` | `ObjectInfo` | Creates a link to another bucket. |
| `seal()` | `()` | Marks the backing JetStream stream as sealed. |

## Source And Ownership

- **Implementation:** `async-nats/src/jetstream/object_store/mod.rs`
- **Artifact:** `async_nats`
- **Upstream repository:** [flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs)
- **Source revision documented here:** `6945aea2c52311ab0049bb83a5b07e79924ec94e`
- **Runtime consumer identified by the component header:** this repository's desktop application under `apps/desktop/src-tauri`

# Connection Management

The Connection Management module is the transport and protocol boundary used by the Rust NATS client embedded in the OpenFrame desktop application. It wraps an asynchronous byte stream, translates NATS wire operations into typed server operations, serializes client operations, and coordinates buffered writes and flushes.

The implementation is supplied by the `async_nats` artifact from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/connection.rs). In this repository, the artifact is consumed at version `0.53.1` and runs through `apps/desktop/src-tauri`.

## Module Scope

Connection Management contains two public protocol-state types and an internal framed connection implementation:

| Component | Role | Visibility |
| --- | --- | --- |
| `State` | Describes whether a client connection is pending, connected, or disconnected. | Public enum |
| `ShouldFlush` | Describes whether the pending write stream should be flushed. | Public enum |
| `Connection` | Owns the asynchronous stream, read buffer, write queues, protocol parser, and protocol serializer. | Crate-private struct |
| `AsyncReadWrite` | Provides a trait-object boundary shared by compatible asynchronous streams. | Crate-private trait |
| `WebSocketAdapter` | Adapts WebSocket messages to asynchronous byte-stream reads and writes when the WebSocket feature is enabled. | Crate-private struct |

`State` and `ShouldFlush` are the module's core components. `Connection` is the operational center that gives those states meaning during I/O.

## Architectural Position

Connection Management sits below the NATS client layer and above the selected network transport. The client produces `ClientOp` values and consumes `ServerOp` values, while the connection translates those values to and from NATS wire frames.

```mermaid
flowchart TD
    ClientLayer["NATS Client Layer"] -->|"ClientOp values"| ConnectionLayer["Connection Management"]
    ConnectionLayer -->|"AsyncRead and AsyncWrite"| Transport["TCP or TLS Stream"]
    ConnectionLayer -->|"Optional adapter"| WebSocket["WebSocket Stream"]
    Transport -->|"NATS server frames"| ConnectionLayer
    WebSocket -->|"NATS server frames"| ConnectionLayer
    ConnectionLayer -->|"ServerOp values"| ClientLayer
    ConnectionLayer -->|"byte counters"| Statistics["Shared Statistics"]
```

The implementation is a dependency of higher-level client behavior such as publishing, subscribing, requests, reconnects, and draining. Those behaviors are represented by neighboring NATS client and connector modules in the supplied module tree; this document focuses only on the transport and framing boundary.

## Connection State

`State` is a cloneable, comparable enum with three values:

| State | Meaning |
| --- | --- |
| `Pending` | Connection setup or transition is in progress. The connection is not yet usable as an established session. |
| `Connected` | The client has an active connection suitable for protocol traffic. |
| `Disconnected` | The connection is no longer usable and must be closed or replaced by higher-level lifecycle code. |

The enum implements `Display`, producing the lowercase strings `pending`, `connected`, and `disconnected`. This makes it suitable for diagnostic output without changing the typed state used by the client.

The enum itself does not perform transitions. Connection establishment, reconnection, and draining remain responsibilities of the client and connector layers. Connection Management provides the I/O behavior those lifecycle operations rely on.

## Flush Decision State

`ShouldFlush` summarizes the relationship between the stream's flush capability and its buffered output:

| Value | Condition | Meaning |
| --- | --- | --- |
| `Yes` | The stream can be flushed and both write buffers are empty. | A previous write has not yet been flushed, so polling flush is required. |
| `May` | The stream can be flushed and buffered data remains. | Writing and then flushing may make progress. |
| `No` | The stream cannot currently be flushed. | Polling flush would be a no-op or is not yet required. |

`Connection::should_flush` computes this value from two internal facts: `can_flush` and whether both the queued chunks and flattened buffer are empty. A successful `poll_flush` resets `can_flush` to `false`.

## Internal Connection Model

A `Connection` is initialized with an asynchronous stream, a requested read-buffer capacity, and an `Arc<Statistics>` instance. Its internal fields have distinct responsibilities:

- `stream` stores a boxed object implementing asynchronous read and write operations.
- `read_buf` retains bytes received from the server until a complete protocol operation is available.
- `write_buf` stores larger output chunks in FIFO order.
- `flattened_writes` combines small output fragments to reduce write calls.
- `write_buf_len` tracks the total pending output size.
- `can_flush` records whether a successful write has made flushing meaningful.
- `statistics` records bytes received and sent using relaxed atomic updates.

Two constants control output buffering:

- The soft write limit is `65,535` bytes. `is_write_buf_full` advises callers to stop enqueueing more operations once the tracked size reaches that limit.
- Writes smaller than `4,096` bytes are flattened into the small-write buffer. Larger writes become queue entries, after first preserving any accumulated small writes.

The write path can use up to `64` vectored chunks per system call when the underlying stream reports vectored-write support. Otherwise, it falls back to sequential writes.

## Reading Server Operations

The read path is incremental and non-destructive when a complete frame is not yet available:

1. `poll_read_op` asks `try_read_op` to parse bytes already present in `read_buf`.
2. If parsing needs more data, the connection reads from `stream` into `read_buf`.
3. Received byte counts are added to `Statistics::in_bytes`.
4. The parser retries until it returns an operation, pending I/O, end-of-stream, or an error.
5. `read_op` exposes the polling loop as an async future.

The parser recognizes these NATS server operations:

| Wire prefix or line | Result |
| --- | --- |
| `+OK` | `ServerOp::Ok` |
| `PING` | `ServerOp::Ping` |
| `PONG` | `ServerOp::Pong` |
| `-ERR` followed by a description | `ServerOp::Error` |
| `INFO` followed by JSON | `ServerOp::Info` |
| `MSG` | A payload message without headers |
| `HMSG` | A payload message with headers and optional status metadata |

A `MSG` frame parses the subject, subscription identifier, optional reply subject, and payload length. It waits until the payload and trailing carriage-return/newline are present before advancing the read buffer.

An `HMSG` frame additionally parses header length and total length, validates the `NATS/1.0` header line, extracts an optional status code and description, and converts header lines into a `HeaderMap`. Folded header values are joined, and carriage returns inside values are normalized through the line-processing logic.

Unknown protocol lines produce an `InvalidInput` I/O error. Invalid UTF-8 subjects, malformed argument counts, missing error descriptions, invalid header versions, and arithmetic overflow while calculating message lengths are also rejected rather than being treated as incomplete input.

```mermaid
flowchart TD
    ReadStart["Read operation requested"] --> ParseBuffered["Parse buffered bytes"]
    ParseBuffered --> Complete{{"Complete frame?"}}
    Complete -->|"Yes"| ReturnOperation["Return ServerOp"]
    Complete -->|"No"| ReadStream["Read more bytes from stream"]
    ReadStream --> BytesReceived["Update inbound statistics"]
    BytesReceived --> ReadResult{{"Read result"}}
    ReadResult -->|"Bytes"| ParseBuffered
    ReadResult -->|"Pending"| Wait["Yield to runtime"]
    ReadResult -->|"End of stream"| EndOfStream["Return end-of-stream or reset error"]
    ReadResult -->|"I/O error"| ReadError["Return I/O error"]
    ParseBuffered --> Invalid["Invalid frame"]
    Invalid --> ParseError["Return InvalidInput error"]
```

### Partial Frames and Connection Closure

A line without a complete `\r\n` terminator remains buffered. A `MSG` or `HMSG` operation whose declared payload has not arrived also remains buffered, allowing the next read to complete it. A clean zero-byte read with an empty buffer returns `None`; a zero-byte read after partial data is treated as a connection reset.

This distinction prevents incomplete messages from being reported as valid operations while still allowing the client lifecycle code to identify a closed or reset connection.

## Writing Client Operations

`enqueue_write_op` converts client operations to NATS protocol text and binary payloads:

| Client operation | Wire representation |
| --- | --- |
| `Connect` | `CONNECT` followed by serialized connection JSON |
| `Publish` without headers | `PUB` with subject, optional reply subject, byte length, and payload |
| `Publish` with headers | `HPUB` with header length, total length, headers, and payload |
| `Subscribe` | `SUB` with subject, optional queue group, and subscription identifier |
| `Unsubscribe` | `UNSUB` with subscription identifier and optional maximum delivery count |
| `Ping` | `PING` |
| `Pong` | `PONG` |

Each command is terminated with `\r\n`, and payload-bearing commands include the protocol-required trailing `\r\n`. Header publishing uses the serialized header block generated by the header module and calculates both header and total byte lengths before writing the payload.

`easy_write_and_flush` is the convenience path for a group of operations. It enqueues every operation, polls the write path until the buffers are drained, and then polls the stream flush to completion.

```mermaid
sequenceDiagram
    participant Client as Client Layer
    participant Conn as Connection Management
    participant Stream as Async Stream
    Client->>Conn: enqueue ClientOp values
    Conn->>Conn: serialize commands into buffers
    Conn->>Stream: poll write or vectored write
    Stream-->>Conn: bytes accepted
    Conn->>Conn: update outbound statistics
    Conn->>Stream: poll flush
    Stream-->>Conn: flush completed
    Conn-->>Client: operation batch complete
```

## Buffering and Backpressure

The connection separates protocol serialization from stream I/O. Small fragments such as command verbs, subjects, lengths, and delimiters are accumulated in `flattened_writes`. Larger payloads are retained as `Bytes` entries in `write_buf`. This avoids repeatedly allocating small buffers while preserving efficient handling for larger payloads.

During sequential writes, a partial write advances the front buffer and retains the remainder. During vectored writes, the connection supplies up to `64` queued chunks and then advances or removes each chunk according to the number of bytes accepted. Both paths:

- increment `Statistics::out_bytes`;
- decrement `write_buf_len`;
- set `can_flush` after bytes are accepted; and
- continue until all pending output is consumed or the runtime reports `Pending`.

A stream write error is returned immediately. The caller is responsible for interpreting that error as a connection failure and invoking the appropriate reconnect or shutdown policy.

## WebSocket Transport Adaptation

When the `websockets` feature is enabled, `WebSocketAdapter` implements the same asynchronous read and write traits as a byte stream:

- WebSocket messages are received and copied into an adapter read buffer.
- Reads consume buffered message payload bytes through `AsyncRead`.
- Writes wait until the WebSocket is ready, then send the supplied bytes as a binary message.
- Flush and shutdown delegate to the underlying WebSocket stream.
- A closed WebSocket is surfaced as an unexpected-end-of-file error.

This keeps the protocol parser and serializer independent of whether the transport is a regular stream or a WebSocket connection.

## Error Handling and Safety Properties

The module treats malformed or unsafe protocol input as a recoverable parsing error rather than panicking. Important safeguards include:

- checked arithmetic for declared `MSG` and `HMSG` sizes;
- explicit UTF-8 validation for protocol lines and subjects;
- argument-count validation for message frames;
- header-version and header-status validation;
- detection of a missing `-ERR` description; and
- preservation of partial input until enough bytes arrive.

These checks are especially important for the client connection task: malformed input must not silently terminate the task or leave higher-level reconnect logic unaware of the failure.

## Observability

The implementation emits trace events for parsed and serialized operations, including subjects, subscription identifiers, reply subjects, payload lengths, status values, and errors. It does not log payload contents as part of the normal operation traces shown in this module.

Inbound and outbound byte counts are updated through the shared `Statistics` object. Because the counters use relaxed atomic ordering, accounting is inexpensive and suitable for concurrent observation without imposing synchronization on the I/O loop.

## Testing Strategy

The source file tests the connection with Tokio duplex streams, allowing protocol behavior to be verified without a live NATS server. The tests cover:

- parsing `OK`, `PING`, `PONG`, `INFO`, and `ERR` operations;
- parsing messages with and without reply subjects;
- parsing header messages, folded values, and status responses;
- rejecting unknown operations and malformed input;
- rejecting non-UTF-8 subjects and oversized declared lengths;
- serializing publish, header publish, subscribe, unsubscribe, connect, ping, and pong operations; and
- ensuring queued operations are written in the expected protocol format.

The tests therefore validate both sides of the framing boundary: wire bytes become typed server operations, and typed client operations become valid wire bytes.

## Integration Boundaries

Connection Management relies on adjacent NATS modules rather than duplicating their responsibilities:

- The client layer owns subscriptions, requests, inboxes, server compatibility, and client-facing statistics.
- The connector layer owns server selection and reconnect-to-server behavior.
- The options and authentication layers provide connection parameters and credentials used to construct `CONNECT` operations.
- Header and subject utilities provide typed header and subject representations.
- The shared statistics type receives byte counters from the connection.

These adjacent modules are listed in the supplied module tree, but no generated documentation files for them were provided in this run, so this document intentionally does not link to unverified local documentation paths.

## Source Reference

The documented implementation is the `connection.rs` file in the NATS Rust Client repository:

- [Connection Management source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/connection.rs)

The OpenFrame OSS Frontend consumes the resulting `async_nats` library as an upstream runtime dependency. This file documents the library behavior assembled into the application, not a separately implemented frontend connection class.

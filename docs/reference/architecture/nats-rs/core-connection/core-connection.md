# Core Connection

The Core Connection module is the framed, asynchronous transport layer used by the `async_nats` client. It is implemented in the `nats.rs` repository and consumed by the OpenFrame desktop application through the `async_nats` artifact. The module converts NATS wire-protocol bytes into typed server operations, serializes client operations back to the wire, buffers writes, tracks transport state, and adapts WebSocket streams to Tokio's asynchronous I/O traits when the WebSocket feature is enabled.

The implementation source is [`async-nats/src/connection.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/connection.rs).

## Module Scope

Core Connection contains two public protocol-state enums and the internal connection implementation that coordinates a bidirectional byte stream:

- `State` describes the lifecycle of a NATS connection as pending, connected, or disconnected.
- `ShouldFlush` describes whether the transport should be flushed after buffered writes.
- `Connection` owns the asynchronous stream, read buffer, write buffers, flush state, and shared byte statistics.
- `WebSocketAdapter` is an optional adapter that presents WebSocket messages as `AsyncRead` and `AsyncWrite` operations.

`Connection` is crate-private. Higher-level client code drives it through the surrounding `async_nats` client machinery rather than constructing it as a public application API.

## Architectural Position

The module sits between client protocol operations and a concrete asynchronous transport. It does not decide when to reconnect, which subscriptions exist, or how requests are represented at the application level. Instead, it provides reliable framing and protocol translation for those higher layers.

```mermaid
flowchart LR
    ClientOps["Client operations"] --> Connection["Connection"]
    Connection --> WriteBuffers["Buffered NATS writes"]
    WriteBuffers --> Transport["Async read and write stream"]
    Transport --> ReadBuffer["Buffered incoming bytes"]
    ReadBuffer --> ServerOps["Server operations"]
    Connection --> Statistics["Shared byte statistics"]
    WebSocket["WebSocket stream"] --> Adapter["WebSocket adapter"]
    Adapter --> Transport
```

The OpenFrame desktop application receives this capability through the `async_nats` dependency supplied by the `nats.rs` repository. The frontend repository does not publish the connection implementation itself; it consumes the library at runtime through its desktop integration.

## Core Types

### `State`

`State` is a cloneable, comparable enum with three values:

| Value | Meaning |
| --- | --- |
| `Pending` | The connection has not completed its connection lifecycle. |
| `Connected` | The transport is established and usable. |
| `Disconnected` | The connection is no longer available. |

Its `Display` implementation emits lowercase values: `pending`, `connected`, and `disconnected`. This makes the state suitable for logs, diagnostics, and status messages without exposing implementation-specific formatting.

The enum itself does not perform transitions. Connection lifecycle coordination belongs to the caller, while Core Connection supplies the state vocabulary used by that coordination.

### `ShouldFlush`

`ShouldFlush` reports the relationship between buffered output and the underlying stream's flush state:

| Value | Condition | Interpretation |
| --- | --- | --- |
| `Yes` | The stream can be flushed and both write buffers are empty. | A flush is still required to complete the pending stream flush. |
| `May` | The stream can be flushed and buffered data remains. | Writing and then flushing may be useful. |
| `No` | The stream is not currently marked flushable. | Polling flush would be unnecessary. |

The result is derived from two internal facts: `can_flush` and whether `write_buf` plus `flattened_writes` are empty. A successful stream flush resets `can_flush` to `false`; a successful write sets it to `true`.

## Connection State and Buffers

A `Connection` contains the following working state:

- `stream`: a boxed object implementing asynchronous read and write operations.
- `read_buf`: a growable byte buffer containing complete or partial server protocol data.
- `write_buf`: a queue of larger immutable byte chunks waiting to be written.
- `write_buf_len`: the total number of queued output bytes, used for backpressure decisions.
- `flattened_writes`: a mutable buffer for small writes that can be combined efficiently.
- `can_flush`: whether a write has occurred since the last successful flush.
- `statistics`: shared counters updated for bytes read and written.

The constructor accepts the stream, read-buffer capacity, and shared statistics object. It starts with empty output buffers and a non-flushable state.

```mermaid
flowchart TD
    New["Create connection"] --> ReadState["Read buffer"]
    New --> SmallState["Flattened small writes"]
    New --> LargeState["Queued large writes"]
    New --> FlushState["Flush not required"]
    SmallState --> Write["Poll write"]
    LargeState --> Write
    Write --> Bytes["Update output byte count"]
    Write --> FlushState2["Flush becomes available"]
    FlushState2 --> Flush["Poll flush"]
    Flush --> FlushState
```

## Reading Server Operations

### Incremental Framing

`poll_read_op` first asks `try_read_op` whether the existing read buffer contains a complete operation. If it does not, it reads more bytes from the stream into `read_buf` and tries again. This allows protocol lines and payloads to arrive in arbitrary chunks without requiring one network read per NATS operation.

The asynchronous behavior is exposed in two forms:

- `poll_read_op` integrates directly with a Tokio task through `Poll`.
- `read_op` wraps the poll method in a future for callers that prefer `async` and `await`.

The read path records the number of bytes received in the shared input statistics counter. End-of-stream is handled distinctly:

- An empty buffer at end-of-stream returns `Ok(None)`.
- End-of-stream after a partial operation returns a connection-reset error.
- Underlying read failures are returned unchanged.

### Supported Server Frames

`try_read_op` searches for a carriage-return and line-feed delimiter before interpreting a frame. It recognizes the following server operations:

| Wire prefix | Parsed result | Notes |
| --- | --- | --- |
| `+OK` | `ServerOp::Ok` | Consumes the complete line. |
| `PING` | `ServerOp::Ping` | Used for server heartbeat processing. |
| `PONG` | `ServerOp::Pong` | Completes a heartbeat exchange. |
| `-ERR` | `ServerOp::Error` | Requires a non-empty error description. |
| `INFO` | `ServerOp::Info` | Deserializes the JSON body into server information. |
| `MSG` | `ServerOp::Message` | Parses a subject, subscription ID, optional reply subject, and payload. |
| `HMSG` | `ServerOp::Message` | Parses headers, status metadata, and payload. |

Unknown operations are consumed as a line and returned as an invalid-input error. This prevents unsupported protocol data from being silently accepted.

### Plain Messages

A `MSG` frame contains a subject, subscription ID, an optional reply subject, and a payload length. The parser validates numeric fields, checks for integer overflow when calculating the complete message size, and returns `None` until all payload bytes plus the trailing delimiter are available.

Once complete, it advances the read buffer past the command line, splits the payload without copying, consumes the trailing delimiter, and returns a typed message. The message also includes a calculated length used by higher-level accounting.

### Header Messages

An `HMSG` frame includes header and total byte lengths. The parser validates that the total length is larger than the header length, waits for the entire frame, then separates the header block from the payload.

Header parsing requires a `NATS/1.0` version line. It supports:

- Optional numeric status codes and descriptions on the version line.
- Repeated header names through `HeaderMap::append`.
- Continuation lines beginning with whitespace.
- Header values whose carriage returns are normalized by line parsing.
- Empty header sections for status-only responses such as `404 No Messages`.

Invalid UTF-8, malformed arguments, invalid status values, missing version lines, and impossible lengths produce `InvalidInput` errors. In particular, non-UTF-8 subjects are reported as errors rather than causing a task panic, which allows surrounding client logic to handle the failure and reconnect if appropriate.

```mermaid
flowchart TD
    Input["Incoming bytes"] --> Delimiter{"Complete line?"}
    Delimiter -->|"No"| Wait["Read more bytes"]
    Wait --> Input
    Delimiter -->|"Yes"| Kind{"Recognized operation?"}
    Kind -->|"MSG"| MessageHeader["Parse message arguments"]
    Kind -->|"HMSG"| HeaderMessage["Parse header and payload lengths"]
    Kind -->|"INFO"| Info["Deserialize JSON"]
    Kind -->|"PING, PONG, OK, ERR"| Control["Create control operation"]
    Kind -->|"No"| Invalid["Return invalid-input error"]
    MessageHeader --> Payload{"Entire payload available?"}
    HeaderMessage --> Payload
    Payload -->|"No"| Wait
    Payload -->|"Yes"| Operation["Return server operation"]
    Info --> Operation
    Control --> Operation
```

## Writing Client Operations

`enqueue_write_op` serializes a `ClientOp` into the NATS wire protocol. It appends data to internal buffers rather than writing to the stream immediately. Supported operations are:

| Client operation | Wire representation |
| --- | --- |
| `Connect` | `CONNECT` followed by serialized JSON and a line delimiter. |
| `Publish` | `PUB` with subject, optional reply subject, payload length, and payload. |
| Header publish | `HPUB` with header length, total length, headers, and payload. |
| `Subscribe` | `SUB` with subject, optional queue group, and subscription ID. |
| `Unsubscribe` | `UNSUB` with subscription ID and optional maximum delivery count. |
| `Ping` | `PING` and a line delimiter. |
| `Pong` | `PONG` and a line delimiter. |

`easy_write_and_flush` is the convenience path for a batch: it enqueues every operation, polls until buffered bytes are written, then polls until the stream flushes successfully.

### Write Buffer Strategy

The implementation uses two output representations:

- Small chunks below the flatten threshold are appended to `flattened_writes` to reduce allocation and syscall overhead.
- Larger chunks are kept as `Bytes` entries in `write_buf`, preserving efficient ownership and enabling vectored writes.

When a large chunk is added while small data is pending, the small data is first moved into the queue. The soft write-buffer limit is 65,535 bytes. `is_write_buf_full` exposes whether callers should stop enqueueing additional operations; it does not discard existing data.

### Sequential and Vectored Writes

`poll_write` chooses the write strategy based on the stream's `is_write_vectored` capability:

- Sequential streams write one queued chunk at a time.
- Vectored streams write up to 64 queued chunks in one `poll_write_vectored` call.

Both paths correctly handle partial writes, decrement `write_buf_len`, advance or remove consumed buffers, update output statistics, and mark the connection flushable. Underlying write errors are returned without being hidden.

```mermaid
sequenceDiagram
    participant Caller
    participant Connection
    participant Stream
    Caller->>Connection: Enqueue client operations
    Connection->>Connection: Serialize and buffer frames
    Caller->>Connection: Poll write
    Connection->>Stream: Write sequentially or with vectors
    Stream-->>Connection: Bytes accepted or pending
    Connection->>Connection: Advance buffers and update statistics
    Caller->>Connection: Poll flush
    Connection->>Stream: Flush transport
    Stream-->>Connection: Flush result
```

## Flush Semantics

`poll_flush` delegates to the underlying stream. A pending flush remains pending. A successful flush clears `can_flush`, while an error is returned to the caller and leaves error recovery to the surrounding client logic.

The separation between writing and flushing is important for batching. Several protocol operations can be serialized into the buffers and written together before one flush, while `ShouldFlush` allows the client loop to avoid polling a flush when no write has made the stream flushable.

## WebSocket Transport Support

When the `websockets` feature is enabled, `WebSocketAdapter` wraps a `WebSocketStream` and implements Tokio's `AsyncRead` and `AsyncWrite` traits.

### WebSocket Reads

WebSocket messages are message-oriented, while NATS parsing expects a byte stream. The adapter bridges that difference by storing message payload bytes in `read_buf`. Reads copy as many buffered payload bytes as fit in the caller's `ReadBuf`; when empty, the adapter polls the next WebSocket message.

A WebSocket close becomes an unexpected-end-of-file error. WebSocket receive errors are converted into standard I/O errors so the rest of the connection implementation can use the same error path as TCP and TLS streams.

### WebSocket Writes

For each write, the adapter waits for the WebSocket sink to become ready, copies the supplied bytes into a binary WebSocket message, and reports the full input length as written. Flush and shutdown delegate to the WebSocket sink's flush and close operations.

Because the adapter implements the same asynchronous traits as other transports, the protocol parser and serializer do not need separate WebSocket-specific logic.

## Error Handling and Safety Properties

Core Connection is deliberately strict about malformed protocol input. It rejects:

- Unknown operation lines.
- Missing error descriptions after `-ERR`.
- Invalid UTF-8 in fields that must become Rust strings.
- Invalid subscription IDs or payload lengths.
- Header totals smaller than header lengths.
- Missing or malformed `NATS/1.0` header version lines.
- Integer overflow while calculating a complete frame size.
- Incomplete payloads that have not yet arrived.

The parser returns `Option<ServerOp>` when more bytes are needed, rather than treating partial network data as a protocol failure. It only advances the read buffer after enough bytes have been validated to parse a complete operation. This preserves framing across fragmented reads.

## Observability

Read and write byte counts are updated through the shared `Statistics` object using relaxed atomic ordering. Trace-level events identify protocol operations, subjects, subscription IDs, payload sizes, buffer activity, and transport errors. These events support diagnosis of protocol and connectivity problems without changing the framing behavior.

Sensitive connection metadata can be included in higher-level operations, so trace output should be handled according to the application's logging and deployment policies.

## Testing Strategy

The source file contains focused asynchronous tests using Tokio duplex streams. The tests cover:

- Control operations: `+OK`, `PING`, and `PONG`.
- JSON server information frames.
- Server errors and missing error descriptions.
- Plain and header messages with and without reply subjects.
- Header status responses such as `404 No Messages`.
- Header continuation and carriage-return handling.
- Unknown operations.
- Non-UTF-8 subjects.
- Oversized length values and overflow protection.
- Client serialization for connect, publish, header publish, subscribe, unsubscribe, ping, and pong.
- Partial framing behavior through writes to a duplex stream.

The tests validate both semantic parsing and exact wire output. This is especially important because a syntactically valid but incorrectly sized NATS frame can desynchronize every subsequent operation on the connection.

## Operational Flow Summary

```mermaid
flowchart TD
    Start["Client starts connection"] --> Connect["Serialize CONNECT"]
    Connect --> Server["NATS server responds"]
    Server --> Read["Read and frame server operations"]
    Read --> Dispatch["Higher layer dispatches operation"]
    Dispatch --> Enqueue["Enqueue publish, subscribe, or control operation"]
    Enqueue --> Full{"Write buffer full?"}
    Full -->|"Yes"| Drain["Poll writes until space is available"]
    Full -->|"No"| Write["Poll buffered write"]
    Drain --> Write
    Write --> FlushCheck{"Flush required?"}
    FlushCheck -->|"Yes or may"| Flush["Poll stream flush"]
    FlushCheck -->|"No"| Read
    Flush --> Read
    Read --> Failure{"Read or write error?"}
    Failure -->|"No"| Read
    Failure -->|"Yes"| Lifecycle["Higher layer updates State and applies recovery"]
```

## Maintenance Guidance

Changes to this module should preserve three invariants:

1. A parser must not consume bytes belonging to a later operation.
2. A successful partial write must advance exactly the number of bytes accepted by the stream.
3. A frame length must be validated before arithmetic and buffer slicing use it.

When adding a protocol operation, update both the read and write paths as applicable, add fragmented-input tests, add malformed-input tests, and verify that statistics and flush behavior remain correct. Transport-specific behavior should be isolated in an adapter so the NATS framing logic remains shared across TCP, TLS, and WebSocket streams.

## Reference

- [Core Connection source in `nats.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/connection.rs)

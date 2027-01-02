# Chat Types Network

The Chat Types Network module defines the TypeScript contracts shared by chat transports and network-facing state management. It provides the configuration constants, message envelopes, streaming chunk shapes, WebSocket options, fetch-function signatures, response wrappers, and error metadata used by NATS, JetStream, WebSocket, polling, and API integrations.

The module is supplied by the OpenFrame frontend core library and consumed at runtime by applications in this repository. Its source is [`network.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/network.types.ts).

## Purpose and Scope

Chat Types Network is a contract layer rather than a transport implementation. It does not open sockets, subscribe to NATS subjects, decode payloads, retry requests, or render messages. Instead, it gives those implementations a common vocabulary and stable boundaries:

- NATS delivery can distinguish ordinary messages from administrative messages.
- Streaming consumers can represent partial chunks, sequence positions, tool activity, approvals, model metadata, and backend-specific payloads.
- WebSocket adapters can accept URL, protocol, reconnection, and lifecycle callback settings.
- Catch-up logic can request chunks for a dialog from an optional sequence position.
- HTTP-style callers can handle success data and failures through a generic response envelope.
- Paginated callers can use page metadata without defining a second response protocol.
- Error handling can preserve a machine-readable code, a user-facing message, optional details, and a timestamp.

## Architectural Position

The module sits between chat transport implementations and higher-level chat state, rendering, and orchestration code. The transport layer produces or consumes network values, while the chat engine and message-processing layers interpret those values.

```mermaid
flowchart LR
    Transport["NATS, JetStream, WebSocket, or HTTP"] --> Contracts["Chat Types Network"]
    Contracts --> Stream["Chat Stream and Processing"]
    Contracts --> Engine["Chat Engine and Dialog State"]
    Engine --> Components["Chat Components and Message Views"]
    Contracts --> Catchup["Chunk Catch-up and Polling"]
    Catchup --> Transport
```

The contract layer is intentionally permissive at the chunk boundary. `ChunkData` has a required `type` discriminator, common optional fields, and an index signature for chunk kinds that are not yet modeled explicitly by the library. This allows newer backends to add fields without forcing every consumer to fail type-checking before a decoder is updated.

## Exported Contract Groups

| Contract group | Main exports | Responsibility |
| --- | --- | --- |
| NATS vocabulary | `NatsMessageType`, `NatsConnectionStatus`, `NatsConnectionSource` | Classify message envelopes and connection lifecycle state. |
| Network configuration | `NETWORK_CONFIG`, `NetworkConfig` | Centralize connection, keepalive, retry, polling, and default-limit values. |
| Chunk data | `ChunkData`, `BufferedChunk` | Represent streamed chat activity and preserve its delivery context. |
| WebSocket transport | `WebSocketMessage`, `WebSocketConfig` | Describe WebSocket messages and lifecycle configuration. |
| Chunk retrieval | `FetchChunksFunction` | Standardize dialog catch-up requests. |
| Response envelopes | `NetworkResponse`, `PaginatedResponse` | Wrap generic results, errors, and pagination metadata. |
| Error metadata | `NetworkError` | Carry structured failure information. |

## NATS Message Vocabulary

### Message Type

`NatsMessageType` is a two-value union:

- `message` identifies a normal chat message.
- `admin-message` identifies an administrative or control-plane message.

`BufferedChunk` pairs a decoded `ChunkData` value with this message type. Keeping the type beside the chunk prevents a buffering or replay layer from losing the distinction while it waits to process delivery order.

### Connection Status

`NatsConnectionStatus` models the complete lifecycle vocabulary used by a NATS adapter:

- `connecting` — initial connection work is in progress.
- `connected` — the client is ready for normal operation.
- `disconnected` — the connection is currently unavailable.
- `reconnecting` — recovery is being attempted.
- `closed` — the connection has been intentionally or permanently closed.
- `error` — the adapter has encountered an error state.

`NatsConnectionSource` identifies the logical producer or consumer context as `client`, `agent`, or `dashboard`. These unions help connection indicators and routing logic avoid arbitrary strings.

## Network Configuration

`NETWORK_CONFIG` is an immutable object. `NetworkConfig` is derived directly from it with `typeof`, so the type and runtime values cannot drift apart.

| Setting | Value | Meaning |
| --- | ---: | --- |
| `SHARED_CLOSE_DELAY_MS` | `3000` | Delay before closing a shared connection after it becomes unused. |
| `CONNECT_TIMEOUT_MS` | `10000` | Maximum time allowed for connection establishment. |
| `RECONNECT_TIME_WAIT_MS` | `2000` | Wait between reconnect attempts. |
| `PING_INTERVAL_MS` | `30000` | Interval between keepalive pings. |
| `MAX_PING_OUT` | `3` | Maximum number of unanswered pings tolerated. |
| `DEFAULT_MESSAGE_LIMIT` | `50` | Default message retrieval limit. |
| `POLL_MESSAGE_LIMIT` | `10` | Limit for polling-based message retrieval. |
| `RETRY_INITIAL_DELAY_MS` | `1000` | First retry backoff delay. |
| `RETRY_MAX_DELAY_MS` | `30000` | Upper bound for retry backoff. |
| `RETRY_BACKOFF_MULTIPLIER` | `2` | Multiplier used to increase retry delays. |

The retry values describe exponential backoff bounded by the maximum delay. A typical sequence is 1 second, 2 seconds, 4 seconds, and so on until the 30-second ceiling is reached.

```mermaid
flowchart TD
    Start["Operation fails"] --> Initial["Use initial retry delay"]
    Initial --> Retry["Retry operation"]
    Retry --> Success{{"Operation succeeds?"}}
    Success -->|"Yes"| Done["Return result"]
    Success -->|"No"| Backoff["Multiply delay by backoff multiplier"]
    Backoff --> Limit{{"Delay exceeds maximum?"}}
    Limit -->|"Yes"| Cap["Use maximum retry delay"]
    Limit -->|"No"| Wait["Wait for calculated delay"]
    Cap --> Wait
    Wait --> Retry
```

The constants are policy inputs, not an implementation of retry behavior. A transport or hook must explicitly apply them.

## Streaming Chunk Model

### `ChunkData`

`ChunkData` is the central wire-level representation for incremental chat activity. Every chunk has a required string `type`. All other fields are optional because different chunk kinds and backends carry different payloads.

The fields fall into several functional groups:

- **Ordering and delivery:** `sequenceId` is an application-level sequence, while `streamSeq` can preserve the JetStream stream sequence. `streamState` is retained for compatibility but is deprecated because stream state should be read from the dialog's GraphQL state.
- **Text and content:** `text` carries textual output. `details`, `explanation`, and `payload` preserve supplementary content.
- **Tool identity and execution:** `integratedToolType`, `toolFunction`, `title`, `toolExplanation`, `parameters`, `result`, `success`, `toolExecutionRequestId`, and `error` describe tool execution progress and outcomes.
- **Approval workflow:** `approvalRequestId`, `approvalType`, `command`, `approved`, and `resolvedByName` represent approval requests and resolutions.
- **Batch approvals:** `toolCalls` carries opaque per-backend rows. The decoder owns the interpretation of these entries.
- **Model and provider metadata:** `modelName`, `providerName`, `provider`, and `contextWindow` identify the model context associated with the stream.
- **Ownership and presentation:** `ownerType` and `displayName` provide identity information used by consumers.
- **Forward compatibility:** `[key: string]: unknown` permits additional backend fields. Consumers should use explicit `typeof` checks or discriminators before reading unknown values.

The `type` property is intentionally a string rather than a closed union. The network layer can carry new chunk kinds, while specialized decoders decide which kinds they understand.

### Sequence Semantics

A consumer should treat `sequenceId` and `streamSeq` as different coordinates:

- `sequenceId` supports application-level catch-up requests through `FetchChunksFunction`.
- `streamSeq` records JetStream delivery position and can assist with replay or deduplication.
- `streamState` must not be treated as the authoritative current state because it is deprecated and is not populated by the AI agent.

```mermaid
sequenceDiagram
    participant Producer as "Chat Producer"
    participant Broker as "NATS or JetStream"
    participant Buffer as "Chunk Buffer"
    participant Consumer as "Chat Consumer"
    Producer->>Broker: "Publish chunk with sequence information"
    Broker-->>Buffer: "Deliver chunk and message type"
    Buffer->>Buffer: "Store BufferedChunk"
    Buffer-->>Consumer: "Release ordered ChunkData"
    Consumer->>Consumer: "Decode type and apply state transition"
    Consumer-->>Broker: "Request catch-up when a gap is detected"
```

### `BufferedChunk`

`BufferedChunk` is a small delivery envelope:

```typescript
interface BufferedChunk {
  chunk: ChunkData;
  messageType: NatsMessageType;
}
```

It is useful where the system must hold chunks temporarily, merge normal and administrative streams, or delay processing until ordering and connection state are safe.

## WebSocket Contracts

### `WebSocketMessage`

`WebSocketMessage` defines a generic application message with:

- `type` — required message discriminator.
- `payload` — arbitrary message body.
- `timestamp` — optional serialized timestamp.
- `id` — optional message identifier.

The payload remains `unknown` because the network contract does not assume that every WebSocket message is a chat chunk. A consumer should validate or narrow the payload according to `type` before using it.

### `WebSocketConfig`

`WebSocketConfig` contains connection details and optional lifecycle controls:

- `url` is required.
- `protocols` accepts one protocol or multiple protocols.
- `reconnect` enables or disables reconnect behavior when supported by the adapter.
- `reconnectInterval` and `maxReconnectAttempts` customize reconnect policy.
- `onOpen`, `onClose`, `onError`, and `onMessage` expose browser event callbacks.

The callbacks are pass-through hooks. The type does not prescribe whether callbacks are invoked before or after internal state updates, so that ordering remains an implementation concern of the WebSocket adapter.

## Chunk Retrieval Contract

`FetchChunksFunction` standardizes historical or missed-chunk retrieval:

```typescript
type FetchChunksFunction = (
  dialogId: string,
  chatType: ChatType,
  fromSequenceId?: number | null,
) => Promise<ChunkData[]>;
```

The function takes a dialog identifier and a `ChatType`, plus an optional starting sequence. `undefined` and `null` both represent the absence of a starting sequence, allowing callers to distinguish neither value from a meaningful numeric cursor. The result is always a promise of chunk data rather than a response envelope, so transport-specific errors are expected to surface as rejected promises.

A normal catch-up flow is:

```mermaid
flowchart TD
    Detect["Consumer detects missing or stale chunks"] --> Cursor["Read last known sequence ID"]
    Cursor --> Fetch["Call FetchChunksFunction"]
    Fetch --> Result["Receive ChunkData array"]
    Result --> Order["Order or deduplicate chunks"]
    Order --> Apply["Apply chunks to chat state"]
    Apply --> Resume["Resume live subscription"]
```

## Response Envelopes

### `NetworkResponse`

`NetworkResponse<T>` is a generic result envelope:

```typescript
interface NetworkResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
```

The generic parameter describes successful data, while `error` and `message` provide optional failure or explanatory text. Because `data` is optional even when `success` is true, callers should validate the presence of data rather than assuming it exists solely from the success flag.

### `PaginatedResponse`

`PaginatedResponse<T>` extends `NetworkResponse<T>` and adds:

- `page` — current page number.
- `pageSize` — requested or returned page size.
- `totalCount` — total matching records.
- `totalPages` — total pages calculated by the service.

This keeps result and failure handling consistent with non-paginated calls while adding the metadata needed by dialog lists, history views, or other network-backed collections.

## Structured Errors

`NetworkError` is a standalone error record with required `code`, `message`, and `timestamp` fields, plus optional `details` of type `unknown`.

- `code` is suitable for programmatic branching and telemetry.
- `message` is the human-readable summary.
- `details` can preserve structured server information, validation errors, or diagnostic context.
- `timestamp` records when the error was created or reported and should be treated as a serialized value.

Unlike `NetworkResponse.error`, which is a string attached to an operation result, `NetworkError` is a reusable structured failure object. Adapters may map one into the other at a boundary.

## Data Flow Across the Chat Stack

```mermaid
flowchart LR
    Source["NATS, JetStream, WebSocket, or API"] --> Envelope["Network envelope"]
    Envelope --> Chunk["ChunkData or WebSocketMessage"]
    Chunk --> Buffering["Buffer, ordering, and catch-up"]
    Buffering --> Processing["Chunk processing and decoding"]
    Processing --> State["Dialog and thread state"]
    State --> View["Message and chat components"]
    State --> History["History and pagination"]
    History --> Source
```

This separation is important for recovery. Live delivery can be interrupted without changing the chunk schema: the consumer can use the last known sequence with `FetchChunksFunction`, process returned chunks, and then resume the live path.

## Usage Guidance

### For Producers

1. Set `type` to a stable chunk discriminator.
2. Include `sequenceId` when the consumer needs application-level replay or gap detection.
3. Preserve `streamSeq` when the source is JetStream.
4. Put backend-specific data in `payload` or additional fields, but document the discriminator and value shape.
5. Use approval and tool identifiers consistently so UI and orchestration layers can correlate events.
6. Do not rely on `streamState` as authoritative state.

### For Consumers

1. Narrow `ChunkData` by `type` before reading optional fields.
2. Treat `payload`, `toolCalls`, and WebSocket `payload` as untrusted `unknown` values.
3. Keep application sequence and JetStream sequence separate.
4. Use `NETWORK_CONFIG` instead of duplicating retry and keepalive literals.
5. Handle `disconnected`, `reconnecting`, `closed`, and `error` distinctly where user-facing behavior differs.
6. Validate response `data` even when `success` is true.
7. Preserve structured error details when converting `NetworkError` into a UI or logging representation.

## Relationship to Neighboring Chat Modules

The module tree places Chat Types Network beside the chat type, message, processing, stream, engine, and hook modules. Its contracts are intended to be consumed by those layers rather than duplicate their behavior:

- Chat type definitions provide the `ChatType` input used by chunk retrieval.
- Chat processing interprets stream state and chunk content.
- Chat stream and engine modules coordinate transport, buffering, and dialog state.
- Message-part and chat components render decoded text, tools, approvals, attachments, and citations.
- Chat hooks connect application lifecycle events to subscriptions, catch-up, and reconnect behavior.

These neighboring modules are documented separately in the module tree. This document focuses on the network contracts and the boundaries they establish.

## Implementation Boundaries and Limitations

- The module defines types and constants only; it does not implement NATS, WebSocket, HTTP, retry, or pagination behavior.
- `ChunkData.type` is open-ended, so compile-time exhaustiveness is not available at this boundary.
- Optional chunk fields reflect heterogeneous backend messages and require runtime checks.
- `NetworkResponse` does not enforce a relationship between `success` and the presence of `data` or error text.
- `WebSocketConfig` describes callbacks but does not define callback ordering, cancellation, authentication, or message decoding.
- `NetworkError.timestamp` is a string and therefore does not guarantee a particular date format.

## Summary

Chat Types Network is the shared vocabulary for chat communication. It centralizes network policy values, represents NATS and WebSocket boundaries, models incremental chat chunks, standardizes catch-up retrieval, and provides generic result and error records. Keeping these contracts transport-neutral lets the rest of the chat stack evolve independently while retaining consistent handling of ordering, reconnection, streaming activity, pagination, and failures.

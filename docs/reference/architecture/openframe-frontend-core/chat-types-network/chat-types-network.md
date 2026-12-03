# Chat Types Network

The Chat Types Network module defines the shared contracts and configuration used when chat features communicate across HTTP-style APIs, NATS or JetStream message delivery, and WebSocket transports. It does not implement a transport. Instead, it gives chat engines, stream processors, dialog subscriptions, and UI adapters a consistent vocabulary for connection state, streamed chunks, callbacks, response envelopes, and retry behavior.

The module is published by the OpenFrame Frontend Core library and consumed by the web application through the `@flamingo-stack/openframe-frontend-core` artifact. Its source of truth is [`network.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/network.types.ts).

## Purpose And Scope

Chat Types Network provides five related capabilities:

- **Transport vocabulary** for NATS message categories, connection states, and connection origins.
- **Shared timing policy** through the immutable `NETWORK_CONFIG` object.
- **Stream payload contracts** through `ChunkData` and `BufferedChunk`.
- **WebSocket contracts** through `WebSocketMessage` and `WebSocketConfig`.
- **Request and response contracts** through `FetchChunksFunction`, `NetworkResponse`, `PaginatedResponse`, and `NetworkError`.

The module is deliberately type-oriented. Consumers remain responsible for opening connections, decoding wire data, applying chunks to chat state, displaying errors, and deciding when to retry.

## Module Location And Ownership

The module is located at `openframe-frontend-core/src/components/chat/types/network.types.ts` in the OpenFrame Frontend Core library. The application imports these contracts as part of the library dependency rather than maintaining a second local definition.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Network["Chat Types Network"]
    Network --> Nats["NATS And JetStream Adapters"]
    Network --> WebSocket["WebSocket Adapters"]
    Network --> Api["Chat API And History Adapters"]
    Network --> Processor["Chunk Processing And Chat State"]
```

## Architecture Overview

Chat Types Network sits below the runtime transport and processing layers. Transport adapters produce or consume the declared shapes, while higher-level chat components interpret the payloads.

```mermaid
flowchart TD
    Config["Network Configuration"] --> Transport["Transport Adapters"]
    NatsTypes["NATS Type Contracts"] --> Transport
    WebSocketTypes["WebSocket Type Contracts"] --> Transport
    ChunkTypes["Chunk Data Contracts"] --> Transport
    ResponseTypes["Response Envelopes"] --> ApiLayer["API And History Layer"]
    Transport --> Buffer["Buffered Chunk Boundary"]
    Buffer --> Processor["Stream Processor"]
    Processor --> ChatState["Chat Thread Or Dialog State"]
    ApiLayer --> ChatState
```

### Design Boundary

The module defines **what data looks like** and **which timing values are shared**. It does not define:

- A NATS subject naming scheme.
- A WebSocket server implementation.
- A JSON decoder or schema validator.
- A stream reducer or UI rendering policy.
- Authentication, authorization, or tenant selection.
- A concrete API endpoint.

This boundary allows the same contracts to support NATS, WebSockets, polling, and historical catch-up without coupling those mechanisms together.

## NATS Communication Contracts

The module declares three NATS-related string unions.

### Message Categories

`NatsMessageType` distinguishes the two message categories currently recognized by the chat layer:

- `message` represents a normal chat message flow.
- `admin-message` represents an administrative or control-oriented message flow.

`BufferedChunk` preserves this category alongside a decoded `ChunkData` value so that buffering does not discard the origin category.

### Connection Status

`NatsConnectionStatus` models the lifecycle visible to consumers:

- `connecting` — an initial connection attempt is in progress.
- `connected` — the client is connected and able to exchange messages.
- `disconnected` — the connection is not currently available.
- `reconnecting` — recovery is being attempted after a connection loss.
- `closed` — the connection has been intentionally or permanently closed.
- `error` — the connection encountered an error state.

These values are descriptive state contracts. The module does not prescribe how a client transitions between them.

### Connection Source

`NatsConnectionSource` identifies the logical producer or consumer context:

- `client`
- `agent`
- `dashboard`

A consumer can use this distinction when presenting diagnostics, applying source-specific handling, or correlating a message with the originating part of the system.

## Network Configuration

`NETWORK_CONFIG` is an `as const` object, which makes every value a literal and exposes `NetworkConfig` as the corresponding derived type. Centralizing these values prevents individual adapters from silently adopting incompatible timing or page-size defaults.

| Setting | Value | Intended Use |
|---|---:|---|
| `SHARED_CLOSE_DELAY_MS` | 3,000 ms | Delay before closing a shared connection after its last consumer releases it. |
| `CONNECT_TIMEOUT_MS` | 10,000 ms | Maximum time allowed for a connection attempt. |
| `RECONNECT_TIME_WAIT_MS` | 2,000 ms | Wait between a disconnect and a reconnect attempt. |
| `PING_INTERVAL_MS` | 30,000 ms | Keepalive interval for liveness checks. |
| `MAX_PING_OUT` | 3 | Maximum number of unanswered pings tolerated. |
| `DEFAULT_MESSAGE_LIMIT` | 50 | Default number of messages requested for a history operation. |
| `POLL_MESSAGE_LIMIT` | 10 | Smaller batch size for polling-oriented retrieval. |
| `RETRY_INITIAL_DELAY_MS` | 1,000 ms | Initial delay for retry backoff. |
| `RETRY_MAX_DELAY_MS` | 30,000 ms | Upper bound for retry delay. |
| `RETRY_BACKOFF_MULTIPLIER` | 2 | Multiplier applied as retry delays grow. |

A typical exponential retry progression is represented by the configuration as follows:

```mermaid
flowchart LR
    Attempt["Failed Attempt"] --> Initial["Initial Delay: 1 Second"]
    Initial --> Double["Multiply Delay By 2"]
    Double --> Cap["Cap At 30 Seconds"]
    Cap --> Retry["Retry Connection Or Request"]
    Retry --> Attempt
```

The constants describe policy; the implementation that applies the policy must still decide whether an operation is safe to retry and when to stop.

## Chunk Data Model

`ChunkData` is the central streamed-chat payload. It is intentionally broad because different backends and chunk kinds populate different subsets of its fields.

### Identity And Ordering

- `sequenceId?: number` identifies a logical chunk sequence for dialog catch-up and ordering.
- `streamSeq?: number` carries the JetStream stream sequence when delivery occurs through JetStream.
- `streamState?: 'IDLE' | 'STREAMING'` is deprecated. The source comments state that the AI agent does not set it and that stream state should instead be read from the GraphQL `Dialog.streamState` field resolved from the dialog lock.

Consumers should prefer the sequence fields for ordering and use the authoritative dialog stream state rather than relying on the deprecated field.

### Content And Tool Fields

`type: string` identifies the chunk kind. The remaining optional fields support text, tool execution, approvals, and model metadata:

- `text` contains text emitted by the assistant or another producer.
- `integratedToolType`, `toolFunction`, `parameters`, `result`, and `success` describe tool execution.
- `title` and `toolExplanation` provide human-readable execution context.
- `toolExecutionRequestId` correlates execution output with a request.
- `error` and `details` carry failure information.
- `approvalRequestId`, `approvalType`, `command`, `explanation`, and `approved` represent approval workflows.
- `resolvedByName` identifies the user who resolved an approval result.
- `toolCalls` carries opaque batch-approval rows because the wire shape varies by backend.
- `payload` carries an additional opaque per-chunk object.

### Model And Ownership Metadata

The following fields allow a consumer to display or attribute generation details:

- `modelName`
- `providerName`
- `provider`
- `contextWindow`
- `ownerType`
- `displayName`

### Extensibility

The string index signature, `[key: string]: unknown`, allows decoders to inspect chunk kinds that the shared library does not model yet. This is an explicit compatibility mechanism, not a guarantee that arbitrary fields are safe to consume. Decoders should apply runtime `typeof` checks and only use fields supported by the chunk kind they recognize.

## Buffered Chunks

`BufferedChunk` combines a decoded `ChunkData` value with its `NatsMessageType`:

```typescript
interface BufferedChunk {
  chunk: ChunkData;
  messageType: NatsMessageType;
}
```

This is the handoff shape between message ingestion and processing. Keeping the message category beside the chunk makes it possible to defer processing while retaining whether the message came from the normal or administrative channel.

```mermaid
sequenceDiagram
    Producer->>Transport: Publish encoded chunk
    Transport->>Decoder: Deliver message
    Decoder->>Buffer: Create BufferedChunk
    Buffer->>Processor: Forward chunk and message type
    Processor->>DialogState: Apply recognized fields
```

## WebSocket Contracts

### WebSocketMessage

`WebSocketMessage` is the generic application-level envelope:

- `type: string` identifies the message operation or event.
- `payload: unknown` contains the operation-specific body.
- `timestamp?: string` optionally records message time.
- `id?: string` optionally supplies a correlation or event identifier.

Because `payload` is `unknown`, callers must narrow it before use. This avoids claiming that all WebSocket message types share one payload structure.

### WebSocketConfig

`WebSocketConfig` describes how a WebSocket adapter should be configured:

- `url` is required.
- `protocols` may be a single protocol or an array of protocols.
- `reconnect` enables or disables reconnection behavior.
- `reconnectInterval` and `maxReconnectAttempts` tune reconnection.
- `onOpen`, `onClose`, `onError`, and `onMessage` provide lifecycle callbacks.

The callbacks receive the browser event objects directly. The type does not impose a state store or callback ordering, so an adapter should document those semantics if it exposes a higher-level API.

## Chunk Retrieval And Response Envelopes

### FetchChunksFunction

`FetchChunksFunction` defines the catch-up operation used to retrieve missing chunks:

```typescript
type FetchChunksFunction = (
  dialogId: string,
  chatType: ChatType,
  fromSequenceId?: number | null,
) => Promise<ChunkData[]>;
```

The function accepts a dialog identifier, a `ChatType`, and an optional starting sequence. Passing a sequence allows a consumer to request only chunks after a known point. The `null` form explicitly represents an absent starting position and supports callers whose inputs originate from nullable API fields.

### NetworkResponse

`NetworkResponse<T>` is the generic success envelope:

- `success: boolean` is always present.
- `data?: T` contains the result when available.
- `error?: string` contains an error description.
- `message?: string` contains a human-readable status or explanation.

The optional fields permit both successful responses with data and failure responses with diagnostics, but consumers should still validate that the combination is meaningful for the endpoint being called.

### PaginatedResponse

`PaginatedResponse<T>` extends `NetworkResponse<T>` with pagination metadata:

- `page`
- `pageSize`
- `totalCount`
- `totalPages`

This keeps transport-level success and error handling consistent with list-oriented history APIs while adding enough information to render or continue pagination.

### NetworkError

`NetworkError` is the structured error shape for errors that need more detail than a response envelope provides:

- `code: string` is a stable machine-readable category.
- `message: string` is the human-readable description.
- `details?: unknown` carries structured diagnostic data.
- `timestamp: string` records when the error was created.

`details` remains opaque by design. Consumers should avoid assuming a universal error payload across transports.

## End-To-End Data Flow

The following flow shows how the module's contracts fit together during a streaming turn and a possible catch-up request.

```mermaid
flowchart TD
    Start["Chat Turn Starts"] --> Live["Live Transport Delivers Chunk"]
    Live --> Decode["Decode Into ChunkData"]
    Decode --> Classify["Associate NATS Message Type When Applicable"]
    Classify --> Buffer["Buffer As BufferedChunk"]
    Buffer --> Apply["Apply To Chat State"]
    Apply --> Render["Render Text, Tool, Or Approval State"]
    Live --> Missing{{"Sequence Gap?"}}
    Missing -->|"Yes"| Fetch["Call FetchChunksFunction"]
    Fetch --> History["Receive ChunkData Array"]
    History --> Apply
    Missing -->|"No"| Render
```

The sequence gap branch is important for reconnects and delayed delivery: live transport and historical retrieval converge on the same `ChunkData` representation before processing.

## Connection Lifecycle

The shared status values and timing constants support a lifecycle like the following:

```mermaid
stateDiagram-v2
    [*] --> connecting
    connecting --> connected: connection succeeds
    connecting --> error: connection fails
    error --> reconnecting: retry enabled
    connected --> reconnecting: connection lost
    connected --> closed: client closes
    reconnecting --> connected: connection restored
    reconnecting --> error: retry fails
    error --> closed: retry policy stops
    closed --> [*]
```

This is a conceptual lifecycle rather than an implementation requirement. A transport may expose fewer states or map several internal states to the public union.

## Consumer Guidance

### When Producing Chunks

1. Set `type` to a stable chunk kind.
2. Populate only fields meaningful for that kind.
3. Include `sequenceId` when the consumer must order or catch up data.
4. Preserve backend-specific data under `payload` or other opaque fields when no shared field exists.
5. Avoid setting deprecated `streamState` as a source of truth.

### When Consuming Chunks

1. Narrow fields based on `type` and runtime checks.
2. Use `sequenceId` and, where applicable, `streamSeq` to detect ordering and gaps.
3. Treat `toolCalls` and `payload` as opaque until the relevant decoder validates them.
4. Handle `error`, `success`, and approval fields independently; a chunk can contain both status and diagnostic information.
5. Keep transport failures separate from application-level chunk failures.

### When Implementing Retries

Use `NETWORK_CONFIG` as the shared baseline, then apply operation-specific rules:

- Do not retry a deliberately closed connection.
- Bound attempts using `maxReconnectAttempts` or an equivalent policy.
- Apply backoff between attempts rather than retrying in a tight loop.
- Reconcile missed chunks through `FetchChunksFunction` after reconnecting.
- Reset retry state after a successful connection or completed request.

## Relationships To Adjacent Chat Layers

Chat Types Network is most useful when read alongside the surrounding chat architecture:

- **Chat Types Chat** supplies shared chat identities such as message roles, owners, connection status, and chat appearance.
- **Chat Types API** describes chat and dialog request and response models that can carry or retrieve network data.
- **Chat Types Processing** owns buffering and stream-processing abstractions that consume `ChunkData` and `BufferedChunk`.
- **Chat Engine** coordinates dialog state, transport selection, hydration, and live tails.
- **NATS and WebSocket adapters** implement the actual delivery mechanisms represented by these contracts.

Those modules are listed here as architectural neighbors; no unverified local documentation links are introduced.

## Testing Considerations

Tests around this module should focus on contract behavior in consumers rather than testing the type declarations themselves:

- Verify chunk ordering and gap recovery using `sequenceId`.
- Verify JetStream metadata handling through `streamSeq`.
- Verify administrative and normal messages retain their `NatsMessageType` while buffered.
- Verify retry delays respect the configured initial delay, multiplier, and maximum.
- Verify WebSocket callbacks receive the expected browser event objects.
- Verify response consumers distinguish successful data from error envelopes.
- Verify unknown chunk fields do not cause decoders to crash.

## Summary

Chat Types Network is the interoperability layer for OpenFrame chat communication. Its contracts connect NATS and JetStream delivery, WebSocket events, historical chunk retrieval, pagination, and stream processing without embedding transport-specific implementation. The most important invariant is that live and recovered chat data converge on `ChunkData`, allowing higher-level processors to handle both paths consistently while preserving ordering, source category, and diagnostic context.
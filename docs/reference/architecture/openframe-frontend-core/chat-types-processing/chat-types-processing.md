# Chat Types Processing

The Chat Types Processing module defines the contracts used to process chat messages and streaming data in OpenFrame. It is a type-only boundary in the `@flamingo-stack/openframe-frontend-core` library: it describes processing configuration, stream lifecycle state, and chunk buffering without implementing transport, decoding, persistence, or presentation behavior.

The module is consumed by chat stream processors, message transformation pipelines, and UI-facing chat engines. Its types allow those layers to exchange consistent state while remaining independent of a particular streaming transport.

## Module Location

The module is supplied by the OpenFrame OSS Library and is consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/chat/types/processing.types.ts`
- **Verified source:** [processing.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/processing.types.ts)
- **Scope:** TypeScript interfaces only

## Purpose and Responsibilities

Chat Types Processing standardizes three related concerns:

1. **Message processing configuration** through `MessageProcessingOptions`.
2. **Stream lifecycle observation** through `StreamProcessor` and `StreamState`.
3. **Chunk accumulation and delivery** through `BufferManager` and `BufferOptions`.

It does not define how chunks are received, how messages are rendered, or how approval and escalation records are persisted. Instead, it provides the contracts that let those concerns collaborate.

```mermaid
flowchart LR
    Transport["Chat transport"] --> Chunk["ChunkData"]
    Chunk --> Buffer["BufferManager"]
    Buffer --> Processor["StreamProcessor"]
    Processor --> Transform["Message transformation"]
    Transform --> Messages["Chat messages"]
    Options["MessageProcessingOptions"] --> Transform
    Processor --> State["StreamState"]
```

## Architecture Overview

The module sits between transport-specific chunk delivery and higher-level chat processing. `ChunkData` is defined by the network types layer and is the unit accepted by the buffer. Processing options carry host-specific context into message transformation, while stream state exposes operational status to a caller or UI layer.

```mermaid
flowchart TD
    Network["Network types"] -->|"ChunkData"| BufferTypes["Buffer management types"]
    BufferTypes -->|"Buffered chunks"| StreamTypes["Stream lifecycle types"]
    ChatTypes["Chat domain types"] -->|"Approval and assistant values"| ProcessingOptions["Message processing options"]
    ProcessingOptions --> StreamTypes
    StreamTypes --> Consumer["Chat engine or processor"]
    Consumer --> Presentation["Chat components"]
```

The module therefore has two important dependency directions:

- `BufferManager` depends on the shape of `ChunkData` from the network types layer.
- `MessageProcessingOptions` depends on chat-domain values such as `ChatApprovalStatus` and `AssistantType`.

The processing contracts themselves do not depend on React, NATS, GraphQL, browser APIs, or a specific server-sent event implementation.

## Core Components

### MessageProcessingOptions

`MessageProcessingOptions` configures message transformation and display metadata. All properties are optional, allowing callers to provide only the behavior that differs from the defaults.

| Property | Type | Role |
| --- | --- | --- |
| `assistantName` | `string` | Assistant name used for generated messages. The documented default is `Fae`. |
| `assistantType` | `AssistantType` | Assistant classification used for styling. The documented default is `fae`. |
| `assistantAvatar` | `string` | Avatar URL associated with assistant messages. |
| `chatTypeFilter` | `string` | Restricts processing to a chat type, such as `CLIENT_CHAT`. |
| `approvalStatuses` | `Record<string, ChatApprovalStatus>` | Client-known approval status keyed by approval ID. These values take precedence when fetched pages do not contain the row that records the current status. |
| `escalationOfferStates` | `Record<string, ChatApprovalStatus>` | Terminal escalation-offer state keyed by offer ID, including states learned from live chunks when the corresponding persisted resolution row is not in the fetched pages. |

The two status maps are reconciliation inputs. They address a common streaming and pagination condition: the client may observe a live resolution before the historical page containing the resolution is fetched. A processor can use the maps to avoid displaying stale approval or escalation state.

### StreamProcessor

`StreamProcessor` is the lifecycle contract for an active processing pipeline. It exposes commands but deliberately does not prescribe an implementation strategy.

| Method | Return type | Meaning |
| --- | --- | --- |
| `start()` | `void` | Begin processing. |
| `stop()` | `void` | Stop processing and release or suspend active work according to the implementation. |
| `pause()` | `void` | Temporarily stop advancing processing while retaining state. |
| `resume()` | `void` | Continue processing after a pause. |
| `reset()` | `void` | Return the processor to its initial state. |
| `getState()` | `StreamState` | Read the current lifecycle and metrics snapshot. |

The interface is intentionally command-oriented. Consumers can control a processor without knowing whether it is driven by NATS, WebSocket messages, server-sent events, or a test fixture.

### StreamState

`StreamState` is an operational snapshot for a stream processor.

| Property | Type | Meaning |
| --- | --- | --- |
| `isActive` | `boolean` | Whether processing is currently active. |
| `isPaused` | `boolean` | Whether processing is paused. |
| `messagesProcessed` | `number` | Number of messages processed by the processor. |
| `chunksBuffered` | `number` | Number of chunks currently buffered or otherwise counted by the processor. |
| `lastProcessedAt` | `Date \| undefined` | Time of the most recent processing activity, when available. |
| `errors` | `Array<{ timestamp: Date; error: string }>` | Recorded processing errors with timestamps and human-readable messages. |

`StreamState` supports status indicators, diagnostics, and tests. It does not expose internal queue objects or transport handles, which keeps the observable state stable even if the implementation changes.

### BufferManager

`BufferManager` abstracts chunk collection and batch delivery.

| Method | Return type | Meaning |
| --- | --- | --- |
| `add(chunk)` | `void` | Add one `ChunkData` item to the buffer. |
| `flush()` | `ChunkData[]` | Remove and return the currently buffered chunks as a batch. |
| `clear()` | `void` | Discard buffered chunks without delivering them. |
| `size()` | `number` | Return the current number of buffered chunks. |
| `isEmpty()` | `boolean` | Report whether no chunks are buffered. |
| `isFull()` | `boolean` | Report whether the configured capacity has been reached. |

The contract separates ingestion from processing. A transport callback can call `add`, while a timer, threshold check, or processor loop can call `flush`. This makes batching and backpressure behavior replaceable.

### BufferOptions

`BufferOptions` configures capacity and flush notifications.

| Property | Type | Role |
| --- | --- | --- |
| `maxSize` | `number \| undefined` | Maximum number of chunks retained before the buffer is considered full. |
| `flushInterval` | `number \| undefined` | Interval used by an implementation to trigger automatic flushing. The unit is implementation-defined by the consuming buffer. |
| `onFlush` | `(chunks: ChunkData[]) => void \| undefined` | Callback invoked when a batch is flushed. |
| `onOverflow` | `(droppedChunks: ChunkData[]) => void \| undefined` | Callback invoked when chunks are dropped because of overflow or capacity policy. |

`BufferOptions` makes loss behavior observable. A consumer can record dropped chunks, surface a diagnostic, or choose a recovery strategy instead of silently losing data.

## Data Flow

A typical stream-processing path follows this sequence:

```mermaid
sequenceDiagram
    participant Source as "Chat source"
    participant Buffer as "BufferManager"
    participant Processor as "StreamProcessor"
    participant Transform as "Message transformer"
    participant Consumer as "Chat consumer"
    Source->>Buffer: Add ChunkData
    Buffer-->>Source: Report size or fullness
    Buffer->>Processor: Flush batch when threshold or interval is reached
    Processor->>Transform: Process buffered chunks with options
    Transform->>Consumer: Emit transformed message state
    Processor-->>Consumer: Expose StreamState
```

The type contracts support both push and pull implementations:

- **Push-oriented:** `onFlush` delivers batches as soon as a timer or threshold fires.
- **Pull-oriented:** a processor calls `flush()` when it is ready to process the next batch.
- **Hybrid:** the buffer uses an interval for regular delivery and `isFull()` for immediate pressure relief.

## Buffering and Overflow Semantics

The interfaces define the observable operations but do not prescribe the exact overflow policy. An implementation may reject new chunks, drop the oldest chunks, drop the newest chunks, or apply another documented policy. Regardless of the choice, dropped data should be passed to `onOverflow` when that callback is configured.

A safe processing loop should account for these states:

```mermaid
flowchart TD
    Receive["Receive ChunkData"] --> Add["BufferManager.add"]
    Add --> Full{"Buffer is full?"}
    Full -->|"No"| Wait["Wait for threshold or interval"]
    Full -->|"Yes"| Flush["Flush buffered batch"]
    Flush --> Overflow{"Chunks dropped?"}
    Overflow -->|"Yes"| Report["Invoke onOverflow"]
    Overflow -->|"No"| Process["Process batch"]
    Report --> Process
    Wait --> Timeout{"Flush interval reached?"}
    Timeout -->|"Yes"| Flush
    Timeout -->|"No"| Receive
    Process --> Receive
```

Because `ChunkData` includes a required `type` and optional fields for text, tools, approvals, results, and model usage, consumers should preserve unknown fields rather than narrowing chunks prematurely. The network type explicitly permits additional keys for backend chunk kinds that are not yet modeled by the library.

## Lifecycle Model

`StreamProcessor` exposes a small state machine. The implementation owns the transition rules, but the public methods imply the following operational model:

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> Active: start
    Active --> Paused: pause
    Paused --> Active: resume
    Active --> Inactive: stop
    Paused --> Inactive: stop
    Active --> Inactive: reset
    Paused --> Inactive: reset
```

`StreamState` should remain coherent during transitions. In particular:

- `isPaused` should not be reported as true when processing has been stopped.
- `messagesProcessed` and `chunksBuffered` should be updated consistently with the processor's batching policy.
- `lastProcessedAt` should be omitted until processing has occurred.
- Errors should retain both the time and a useful message so callers can diagnose failures without accessing private implementation details.

## Integration Boundaries

### Network Chunk Types

`BufferManager` accepts `ChunkData` from the network types layer. A chunk can contain text, tool execution information, approval identifiers and outcomes, model metadata, or an opaque payload. The processing module does not decode those fields; it provides the transport-neutral container contract.

### Chat Domain Types

`MessageProcessingOptions` imports `AssistantType` and `ChatApprovalStatus` from the chat domain types. This keeps display identity and approval reconciliation aligned with the rest of the chat system rather than duplicating string unions in the processing layer.

### Stream and Chat Engine Layers

The stream and chat engine layers can implement `StreamProcessor` and `BufferManager`, then expose their state to components and hooks. The processing types do not require a particular engine, subscription hook, or UI component, so the same contracts can be used for live chat, historical replay, catch-up processing, and tests.

## Error Handling and Recovery

The module provides two complementary recovery signals:

1. `StreamState.errors` records processing failures after they occur.
2. `BufferOptions.onOverflow` reports data loss at the buffering boundary.

Consumers should distinguish these conditions. An overflow is a capacity or delivery problem and may require catch-up or replay. A processing error may indicate malformed data, a transformation failure, or a downstream exception. Treating both as generic stream errors can obscure whether data was lost or merely failed to transform.

A recovery-oriented consumer can:

- stop or pause the processor after repeated processing errors;
- preserve error timestamps for diagnostics;
- use `clear()` only when discarded chunks are intentionally unrecoverable;
- use `flush()` before shutdown when pending chunks must be handled;
- reconcile approval and escalation status from the option maps after historical data is loaded.

## Testing Guidance

Tests built around this module should validate observable contracts rather than a specific implementation:

- `start`, `pause`, `resume`, `stop`, and `reset` produce coherent `StreamState` values;
- `add` increases the reported size and `flush` returns the expected batch;
- `clear` empties the buffer without invoking normal flush delivery;
- capacity behavior calls `onOverflow` with the exact dropped chunks;
- `onFlush` receives the same chunk ordering promised by the implementation;
- processing options prefer client-known approval and escalation states when historical rows are incomplete;
- unknown `ChunkData` fields survive any adapter that forwards chunks to later stages.

## Design Considerations

### Defaults Are Consumer Behavior

The interfaces document default assistant values, but they do not assign defaults at runtime. The consuming processor or adapter must apply `Fae` and `fae` when callers omit `assistantName` and `assistantType`.

### Dates Are Runtime Objects

`lastProcessedAt` and error timestamps are typed as `Date`, not serialized strings. Boundaries that persist or transmit `StreamState` must explicitly serialize and revive these values if they cross a JSON boundary.

### Status Maps Are Keyed Reconciliation State

Approval and escalation maps are keyed by identifiers rather than represented as arrays. Consumers should use the relevant approval or offer ID consistently and avoid assuming that the corresponding persisted row is present in the current page.

### No Transport Assumptions

The module does not encode NATS subjects, WebSocket events, SSE event names, or retry behavior. Those belong to transport and engine layers. This separation lets the application reuse the same processing contracts across delivery mechanisms.

## Summary

Chat Types Processing is the shared type boundary for OpenFrame chat stream processing. `MessageProcessingOptions` supplies assistant and reconciliation context, `BufferManager` and `BufferOptions` define chunk batching and overflow observation, and `StreamProcessor` with `StreamState` defines lifecycle control and operational visibility. Together, these contracts support reliable, transport-independent processing while leaving decoding, persistence, and rendering to the layers that own them.

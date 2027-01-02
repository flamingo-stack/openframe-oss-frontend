# Chat Engine

## Purpose

The Chat Engine is the framework-independent coordination layer for OpenFrame chat sessions. It keeps a dialog's message thread coherent while a response is streamed, reconnects that thread to persisted history, exposes transport-independent send and approval operations, and allows several UI surfaces to share one live session.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository's web application. Detailed component documentation is available in [Chat Dialog Sides](chat_dialog_sides.md), [Chat Engine Context](chat_engine_context.md), [Chat Thread Store](chat_thread_store.md), and [Chat Transport](chat_transport.md).

The source files are:

- [Chat dialog sides](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-dialog-sides.ts)
- [Chat engine context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-engine-context.tsx)
- [Chat thread reducer options](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-thread-reducer-options.ts)
- [Chat thread store](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-thread-store.ts)
- [Chat transport](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)

## Architectural Role

The Chat Engine separates chat policy and state management from the way a particular backend delivers data. A host supplies transport and history capabilities, while the engine owns decoding, reducer interaction, optimistic sends, hydration, streaming phases, replay handling, eviction, and snapshot publication.

```mermaid
flowchart LR
    Host["Web application host"] --> Provider["ChatEngineProvider"]
    Provider --> Surfaces["Chat panels and chat surfaces"]
    Host --> Engine["Chat Engine"]
    Engine --> ThreadStore["Chat Thread Store"]
    ThreadStore --> Reducer["Chat Stream Reducer"]
    Engine --> Transport["Live Tail or Stream Transport"]
    Engine --> History["Chat History Backend"]
    Transport --> Backend["Chat backend"]
    History --> Backend
    Reducer --> Snapshots["Thread snapshots"]
    Snapshots --> Surfaces
```

The engine is designed to be created once for the lifetime of a chat session. A dock, history list, phone view, approval surface, or embedded panel can then observe the same dialog list and open thread instead of creating competing subscriptions or stores.

## Core Responsibilities

### Thread State and Message Accumulation

`ChatThreadStore` is the framework-free state boundary around one or more `ChatDialogStore` reducers. It maintains, per key:

- A stateful message decoder for raw protocol payloads.
- The reducer's messages, streaming phase, pending approvals, usage, model information, sequence cursor, and pending echoes.
- Reference-stable snapshots so unchanged messages and inline cards do not remount on every streamed delta.
- Delta batching, with consecutive deltas applied approximately once per frame.
- History hydration and older-page prepending with optional boundary merging.
- Optimistic user messages, hidden sends, attachments, playbook commands, and outbound email state.
- Approval-status updates and direct message mutations.
- Active-key retention and least-recently-used eviction.

A reducer is the owner of message accumulation. The thread store adds lifecycle and host-facing behavior around it rather than maintaining a second copy of the conversation.

### Dialog Sides

`createChatDialogSidesStore` supports one logical dialog with multiple conversation sides. A typical ticket has a client side and an admin side. Each side has its own thread key, while approvals and tool runs can be projected to sibling sides.

Keys use the form `dialogId`, a control-character separator, and `side`. `chatDialogSideOf` reverses that encoding and falls back to the default side for an unqualified dialog key. Side-specific reducer options are applied even when a reducer is first created indirectly by a sibling projection.

```mermaid
flowchart TD
    Dialog["One dialog"] --> Client["Client thread"]
    Dialog --> Admin["Admin thread"]
    Client --> Approval["Approval resolution"]
    Admin --> Approval
    Client --> Tool["Tool run projection"]
    Admin --> Tool
```

### Shared Engine Context

`ChatEngineProvider` places a `UnifiedChatState` value in React context. `useChatEngineContext` returns the host-provided engine or `null` when no provider exists. This permits a panel to use a shared engine when embedded in a host, while retaining a fallback path in which the panel creates its own engine.

The provider deliberately does not transform the engine. It passes through the value returned by the engine hook, preserving the host's configured transport, history backend, and callbacks.

### Transport Independence

The transport contract has two modes:

1. **Live tail**: the host publishes a send and receives answer chunks through a subscription. NATS WebSocket, JetStream, and bridge-backed transports use this mode.
2. **Stream**: the host opens a request and consumes an `AsyncIterable` of UI chunks returned by that request. SSE-style chat uses this mode.

The mode is fixed for the lifetime of an engine. Both modes feed the same reducer and thread-store behavior, so rendering and conversation rules do not depend on the backend protocol.

## Data Flow

### Live-Tail Flow

```mermaid
sequenceDiagram
    participant Surface as "Chat surface"
    participant Engine as "Chat Engine"
    participant Tail as "Live tail"
    participant Backend as "Chat backend"
    participant Store as "Thread store"

    Surface->>Engine: Send text and options
    Engine->>Store: Push optimistic send
    Engine->>Tail: Publish after subscription when required
    Tail->>Backend: Subscribe or publish
    Backend-->>Tail: UI chunks
    Tail-->>Engine: Raw payload and message type
    Engine->>Store: Decode, batch, and apply
    Store-->>Surface: Changed snapshot
```

For a non-replaying NATS WebSocket tail, reconnect handling can back-fill missing chunks through `fetchChunks`. For replaying tails, the engine starts from the history sequence and refetches history after a replay or gap resynchronization.

### Request-Stream Flow

```mermaid
sequenceDiagram
    participant Surface as "Chat surface"
    participant Engine as "Chat Engine"
    participant Stream as "Stream transport"
    participant Backend as "Chat backend"
    participant Store as "Thread store"

    Surface->>Engine: Send message or approval
    Engine->>Store: Push optimistic send
    Engine->>Stream: Open turn
    Stream->>Backend: Request turn
    Backend-->>Stream: UI chunk iterable
    Stream-->>Engine: Chunks
    Engine->>Store: Apply ordered entries
    Store-->>Surface: Streaming and final snapshots
```

A stream may mint a dialog during the first send. `dialogIdOf` extracts that identifier from a chunk so the engine can associate the response with the newly created dialog.

## Thread Lifecycle

### Creation and Binding

A host obtains a key-bound handle with `bind`. The handle memoizes `decode`, `apply`, `hydrate`, `mutate`, and approval-status operations. Its `evictionEpoch` changes when the backing reducer is evicted and recreated, allowing React consumers to repeat one-shot initialization work.

### Hydration

`hydrate` is the only supported path for inserting fetched history into a reducer. It restores more than message rows:

- An unfinished assistant tail restores a busy phase.
- Replay settings determine whether a following stream can repeat history.
- An adopt-once flag lets a replayed `start` continue an unfinished assistant bubble instead of creating a duplicate bubble.
- A currently streaming reducer retains ownership of its open bubble and is not overwritten by a second hydration.

History pages can be added with `prependWithBoundaryMerge`. The optional boundary patch handles a message that was split between two pages.

### Applying Chunks

Raw payloads pass through one decoder per key. Delta entries are batched, while non-delta entries flush the batch first to preserve ordering. Non-delta entries can also be projected to sibling keys. The store creates sibling reducers before applying the entry and synchronizes every affected snapshot afterward.

### Eviction and Re-seeding

Only active keys are pinned. Other reducers are eligible for LRU eviction, except live streams protected by the underlying dialog store. Eviction parks the complete reducer state, including approval statuses, sequence position, and pending echoes. When the key is needed again, the parked state is restored before the snapshot is read. This prevents duplicate replay, stale approval controls, and lost optimistic-send matching.

`drop` is stronger than eviction: it removes the reducer, decoder, snapshot, parked state, and key membership so the next use begins a new sequence.

## Transport Contracts

### Live-Tail Transport

`ChatLiveTailTransport` provides:

- `useLiveTail`, a hook that subscribes to a dialog and reports events, connection, replay, and resynchronization events.
- `publish` for sending text and composer options.
- Optional `fetchChunks` for non-replaying reconnect back-fill.
- Optional `stop`, `approve`, `reject`, and escalation handlers.
- `replays` and `awaitsSubscription` flags that control sequencing.

`natsWsLiveTail` adapts the NATS WebSocket subscription. It treats the tail as non-replaying, so the engine can back-fill after reconnect. JetStream support uses a replay-aware subscription and starts after `fromSeq`.

### Replay Deduplication

`redeliveryGate` is the at-least-once delivery guard. It tracks the last stream sequence for the current dialog and drops payloads with an equal or lower sequence. Payloads without a numeric sequence pass through. Changing dialogs resets the sequence cursor.

`useRedeliveryGate` keeps the gate stable across renders while forwarding events to the latest callback, which avoids duplicate delivery without imposing stale callback behavior on a React host.

### Stream Transport

`ChatStreamTransport` exposes `openTurn`, which returns an asynchronous UI-chunk stream. A turn is either a message or an approval response. The transport can also map attachments to file parts and derive a dialog identifier from response chunks.

`ChatTurnRefused` distinguishes a server refusal from an unknown transport failure. Its optional `serverMessage` can be shown to the user, while other failures indicate that the caller may not know whether the turn ran.

### History Backend

`ChatHistoryBackend` is capability-based. A host can provide dialog listing, message pages, creation, dialog lookup, compaction, rename, archive, deletion, and unarchive operations. Missing capabilities hide the corresponding affordance rather than forcing an implementation of every operation.

`ChatRememberedDialog` provides a small persistence port for loading the remembered dialog once and saving changes as the active dialog changes.

## Reducer Configuration

`chatThreadReducerOptions` turns host configuration into per-key reducer options. Important options include:

- `ownEchoIncludesAdmin`, needed when the current operator's own message returns with the admin owner type.
- `selfUserId`, supplied as a thunk so authentication changes do not leave a stale identifier in a long-lived reducer.
- `onMetadata`, which receives normalized model display name, model name, provider, and context-window metadata.

`ChatModelMetadata` is intentionally kept outside the message thread so a model badge can update without changing message identity.

## Host Integration Guidance

A host integrating the Chat Engine should:

1. Create one engine at session scope, above panels that need shared state.
2. Select one transport mode for that engine and implement its sequencing callbacks consistently.
3. Hydrate history before enabling a replaying tail, so `fromSeq` is meaningful.
4. Mark displayed keys with `setActiveKeys`; do not retain every visited dialog.
5. Route raw events through the bound decoder and `apply` method rather than mutating reducer state directly.
6. Use `pushOptimisticSend` for local sends so backend echoes are consumed exactly once.
7. Handle `evictionEpoch` when a view performs reducer-specific initialization.
8. Keep `selfUserId` dynamic when authentication can finish after engine creation or change during the session.

## Failure and Consistency Rules

The most important consistency rules are ordering rules:

- Flush pending deltas before switching keys or performing a mutation.
- Apply non-delta entries after the pending delta batch.
- Create sibling reducers before projecting a cross-side entry.
- Restore parked reducer state before reading an evicted key.
- Do not hydrate over a reducer that owns an active streaming bubble.
- Deduplicate replaying tails by stream sequence before decoding or applying chunks.
- Treat a send refusal differently from an unknown request outcome.

Violating these rules can produce duplicated text, repeated tool calls, actionable approval cards after resolution, or a completed response split across multiple assistant bubbles.

## Package and Runtime Boundaries

The Chat Engine is part of the upstream OpenFrame frontend core package consumed by OpenFrame OSS Frontend at the pinned prerelease package URL recorded for this application. NATS delivery uses the repository's frontend NATS integration and the upstream NATS Rust client at the application level; the engine itself consumes transport hooks rather than coupling its thread store to a single NATS implementation.

The engine does not define UI rendering. Chat surfaces consume `UnifiedChatState` and `ChatThreadSnapshot` values and decide how to display messages, approvals, attachments, model metadata, and streaming status.

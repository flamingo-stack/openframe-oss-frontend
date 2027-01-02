# Chat Stream

The Chat Stream module is the framework-free runtime that turns live chat events, history hydration, optimistic sends, and approval updates into a consistent conversation state. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by this repository's web application.

The module has four tightly related responsibilities:

- **Accumulation:** apply ordered `ChatStreamEntry` values and UI chunks to message state.
- **Dialog lifetime management:** retain, share, evict, and restore reducers for `(dialogId, side)` keys.
- **Transport efficiency:** batch adjacent text and reasoning deltas without changing routing or ordering.
- **Mutation utilities:** provide IDs, replay deduplication, and approval-resolution projections.

## Architecture Overview

```mermaid
flowchart LR
    Transport["SSE, NATS, or history transport"] --> Entry["ChatStreamEntry"]
    Entry --> Batcher["Delta Batcher"]
    Batcher --> Store["Chat Dialog Store"]
    Store --> Reducer["Chat Stream Reducer"]
    Reducer --> Protocol["Chat protocol chunk accumulator"]
    Protocol --> Messages["Chat messages and metadata"]
    Store --> UI["useSyncExternalStore consumers"]
    Reducer --> UI
    Store --> Projection["Cross-side approval and tool projections"]
    Projection --> Reducer
```

The module is implemented in the upstream `openframe-oss-lib` repository. The source files are linked below using their verified upstream locations:

- [`chat-dialog-store.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/chat-dialog-store.ts)
- [`chat-stream-reducer.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/chat-stream-reducer.ts)
- [`delta-batcher.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/delta-batcher.ts)
- [`message-mutations.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/message-mutations.ts)

## Data Flow

```mermaid
sequenceDiagram
    participant Source as "Stream source"
    participant Batch as "Delta batcher"
    participant Store as "Dialog store"
    participant Reducer as "Stream reducer"
    participant View as "Chat view"

    Source->>Batch: Receive ChatStreamEntry
    Batch->>Store: Flush ordered delta batch
    Store->>Reducer: Apply entry to dialog and side
    Reducer->>Reducer: Gate sequence and classify chunks
    Reducer->>Reducer: Accumulate messages and metadata
    Reducer->>View: Notify subscribers
    View->>Store: Read stable snapshot
```

## Core Concepts

### Reducer State

Each reducer exposes a stable state snapshot containing:

- `messages`, the accumulated chat, system, and participant rows.
- `streamingPhase`, which distinguishes idle, thinking, and active streaming behavior.
- `writingMessageId`, identifying the assistant row currently receiving content.
- `dialogTokenUsage` and `liveModel`, when the transport reports usage or model metadata.
- `approvalStatuses`, a monotonic client-side map preventing already-resolved approvals from becoming actionable after replay or hydration.

The reducer is deliberately framework-free. React integration is supplied by the dialog store and higher-level chat engine code, while the same reducer can be driven by non-React adapters.

### Ordering and Idempotency

Sequence-bearing entries are accepted only when their sequence is greater than the reducer's last applied sequence. This supports at-least-once, in-order transports such as JetStream redelivery and catch-up replay. The reducer intentionally does not buffer out-of-order entries: adding such a transport requires changing the sequence gate rather than compensating in the UI.

Sequence-less transports use narrower content-based safeguards. Optimistic sends arm one-shot echo records, author-aware matching protects shared admin conversations, and bounded recent-message windows suppress duplicate participant or system rows.

### Dialog and Side Isolation

A dialog store keys reducers by `(dialogId, side)`. Text, reasoning, participant rows, and most stream state remain isolated to their side. Only two cross-side projections are fanned out:

1. An approval resolution, identified by approval ID.
2. Tool input or output activity, identified by tool call and projected only when the receiving side already owns the corresponding message content.

Projections are recomputed from reducer state and do not re-enter the other side's sequence stream.

### Optimistic Sends and Replay

A local send can create a user row and an empty assistant placeholder before the server echo arrives. The reducer later consumes the matching echo rather than rendering a duplicate. It also supports incomplete-tail adoption, replaying-history flags, parked placeholders, and trailing-prompt replay detection so reconnects do not create duplicate prompts or overwrite completed responses.

### Approval Safety

Approval status is treated as state-monotonic: a resolved status wins over `pending`, regardless of whether it came from the live stream, persisted state, another browser side, or an evicted reducer. Resolution chunks can update both escalation offers and tool approval responses. Known answers are replayed into cards after an entry has been processed.

## Sub-Modules

The implementation is split into the following focused parts. Each link points to a sub-module file generated for this documentation run:

- [Chat Dialog Store](chat-stream/chat_dialog_store/chat_dialog_store.md) manages reducer registries, subscriptions, LRU eviction, retention, and cross-side fan-out.
- [Chat Stream Reducer](chat-stream/chat_stream_reducer/chat_stream_reducer.md) is the authoritative chunk-to-message state machine, including phases, replay handling, approvals, and optimistic sends.
- [Delta Batcher](chat-stream/delta_batcher/delta_batcher.md) coalesces adjacent text and reasoning deltas while preserving sequence and routing boundaries.
- [Message Mutations](chat-stream/message_mutations/message_mutations.md) contains shared ID generation, bounded recent-message checks, approval interpretation, and resolution chunk construction.

## Lifecycle and Recovery

```mermaid
flowchart TD
    Create["Create or retrieve reducer"] --> Retain["Retain while a consumer is live"]
    Retain --> Hydrate["Hydrate history and parked state"]
    Hydrate --> Apply["Apply live entries"]
    Apply --> Active{{"Streaming?"}}
    Active -->|"Yes"| Apply
    Active -->|"No"| Park["Remain available or become LRU candidate"]
    Park --> Evict{{"Retained or active?"}}
    Evict -->|"Yes"| Park
    Evict -->|"No"| Snapshot["Park messages, approvals, sequence, and echoes"]
    Snapshot --> Recreate["Recreate and initialize with parked state"]
    Recreate --> Apply
```

The dialog store protects retained reducers, active streams, and reducers awaiting their first retain. LRU eviction is bounded, skips protected entries, and reports a parked snapshot through `onEvict`. Notifications caused by render-time eviction are deferred so React consumers are not updated synchronously during render. `getSnapshot` is a pure read and returns one shared empty snapshot for unknown keys, which keeps server rendering bounded and referentially stable.

## Integration Guidance

- Configure `defaultCreateOptions` on the dialog store when `apply()` or `mutate()` may create a reducer before a component calls `getReducer()`; creation options are read only once.
- Call `retain()` for every live non-React consumer as well as React consumers, and release the returned function exactly once.
- Restore `approvalStatuses`, `lastAppliedSeq`, `pendingEchoes`, and trailing-replay state after eviction; restoring messages alone is not lossless.
- Flush and dispose a delta batcher during adapter teardown so the final queued deltas are not lost.
- Treat `onEvict` as a signal to schedule rehydration, not as a place to synchronously update component state.
- Keep transport sequencing guarantees explicit. The reducer assumes entries are delivered in order when sequence numbers are present.

## Dependency and Ownership Notes

Chat Stream is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. It relies on that library's chat protocol types and chunk accumulation functions, while the application supplies transport adapters, authentication context, dialog selection, and rendering. The repository ecosystem records the frontend-core package as pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The source-of-truth implementation is therefore the upstream library file linked above; this repository's responsibility is to configure and drive it correctly from the web application.

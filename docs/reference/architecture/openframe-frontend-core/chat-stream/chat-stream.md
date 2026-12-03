# Chat Stream

The Chat Stream module is the framework-independent runtime for turning live chat transport entries into a durable, renderable conversation. It is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The package version recorded for this repository is `0.0.977`.

The module coordinates four responsibilities:

- **State ownership:** keeps one reducer per dialog and side, even when a component unmounts.
- **Stream reduction:** applies ordered UI chunks to messages, phases, approvals, metadata, and usage state.
- **Scheduling:** batches text and reasoning deltas without changing event order.
- **Message mutation helpers:** provides identifiers, bounded replay deduplication, and approval-resolution projections.

Source files are maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream).

## Architecture Overview

```mermaid
flowchart LR
    Transport["Hub, NATS, or history"] --> Entry["ChatStreamEntry"]
    Entry --> Batcher["DeltaBatcher"]
    Batcher --> Store["ChatDialogStore"]
    Store --> Reducer["ChatStreamReducer"]
    Reducer --> Accumulator["applyChunkToMessages"]
    Reducer --> Snapshot["Immutable thread snapshot"]
    Store --> Projection["Cross-side approval and tool projection"]
    Snapshot --> UI["Chat thread and message UI"]
```

The stream module is deliberately below React. The dialog store exposes the reducer state through the external-store contract used by the chat thread layer, but the reducer, batcher, and mutation helpers can also be used by non-React adapters.

## Module Components

| Component | Responsibility | Source |
| --- | --- | --- |
| [Chat Dialog Store](chat-dialog-store.md) | Registry, lifecycle, snapshots, retention, LRU eviction, and cross-side projection | `chat-dialog-store.ts` |
| [Chat Stream Reducer](chat-stream-reducer.md) | Ordered chunk application, message accumulation, phases, optimistic sends, approvals, and replay recovery | `chat-stream-reducer.ts` |
| [Delta Batcher](delta-batcher.md) | Frame-or-timer batching of consecutive text and reasoning deltas | `delta-batcher.ts` |
| [Message Mutations](message-mutations.md) | IDs, bounded content deduplication, known approval answers, and synthetic resolution chunks | `message-mutations.ts` |

## Data Flow

```mermaid
sequenceDiagram
    participant Source as "Stream source"
    participant Batch as "Delta batcher"
    participant Store as "Dialog store"
    participant Reduce as "Stream reducer"
    participant View as "Chat view"

    Source->>Batch: Emit stream entry
    Batch->>Batch: Coalesce consecutive deltas
    Batch->>Store: Apply ordered entry
    Store->>Reduce: Apply to dialog and side
    Reduce->>Reduce: Gate sequence and reduce chunks
    Reduce->>View: Notify snapshot subscribers
    View->>View: Render messages and activity state
```

Non-delta entries bypass batching after pending deltas are flushed. This ordering ensures a completion, approval, participant row, or error cannot render before the preceding text has been applied.

## State and Lifecycle

A reducer state contains the render-facing conversation and operational indicators:

- `messages` contains user, assistant, system, tool, approval, attachment, and other protocol-derived rows.
- `streamingPhase` distinguishes idle, thinking, streaming, and other activity states.
- `writingMessageId` identifies the assistant row receiving subsequent chunks.
- `dialogTokenUsage` and `liveModel` expose usage and model metadata when supplied by the stream.
- `approvalStatuses` remembers approval outcomes independently of the currently visible message history.

The store keys reducers by `(dialogId, side)`. A dialog can therefore have separate client and technician or other side-specific streams while still sharing the two projections that must cross sides: approval resolutions and tool execution state.

```mermaid
flowchart TD
    Key["Dialog and side key"] --> Retain["Retained consumer"]
    Key --> Lru["LRU registry"]
    Lru --> Idle["Idle reducer may be evicted"]
    Lru --> Busy["Streaming reducer is protected"]
    Retain --> Pinned["Pinned reducer is protected"]
    Idle --> Park["Park messages, approvals, sequence, and echoes"]
    Park --> Restore["Recreate and initialize"]
```

Eviction is bounded by a configurable reducer cap, defaults to ten entries, and skips retained or active reducers. Eviction notifications are deferred so a render-phase lookup never synchronously notifies subscribers. The parked state preserves information that history cannot reliably reconstruct, including the sequence cursor and pending optimistic echoes.

## Stream Processing Guarantees

### Ordered and Idempotent Application

Each sequence-bearing entry is accepted only when its sequence is greater than the reducer's last applied sequence. This handles at-least-once, in-order transports such as redelivered JetStream messages. The design intentionally does not buffer genuinely out-of-order entries; introducing a reordering transport would require changing this gate rather than compensating in the UI.

### Optimistic Sends and Echo Deduplication

A local send creates a user row when it contains text or attachments, an assistant placeholder, and a bounded pending-echo record. When the server returns the participant row, the reducer consumes the matching echo instead of rendering a duplicate. Author-aware matching, short text windows, turn-boundary cleanup, and expiry limits reduce the risk of swallowing a real message when a transport echo is lost.

### Approval State

Approval state is monotonic: a resolved state wins over `pending`, regardless of whether it came from the live stream, persisted state, a parked reducer, or another side. When a replayed approval request is encountered, the reducer synthesizes the known response so the UI does not re-open an already resolved action.

### Direct Mode

Once direct technician or participant messaging takes over, the reducer uses an allowlist. Participant messages and dialog-closed events remain valid; assistant chunks are dropped and the active assistant turn is closed once. This prevents stale AI activity from continuing after a human takeover.

### History and Reconnection

History hydration uses `initializeWithState`. Hosts can restore messages, approval statuses, the sequence cursor, pending echoes, trailing-prompt replay state, and whether an incomplete tail was agent-busy. This lets a reconnect or LRU recreation resume without duplicate rows, reactivated approvals, or a reset sequence gate.

## Delta Batching

The [Delta Batcher](chat-stream/delta-batcher/delta-batcher.md) accepts only entries containing one `text-delta` or `reasoning-delta` chunk. Consecutive deltas for the same wire message are concatenated when their sequence advances correctly. A `requestAnimationFrame` flush is paired with an always-armed timer fallback so hidden tabs still progress. Changing the opaque routing key flushes the old key first, preventing a delta from reaching another dialog or side.

The default fallback interval is 50 milliseconds. Consumers should call `dispose()` during teardown so queued deltas are applied before timers are released.

## Integration Boundaries

The module relies on adjacent package capabilities rather than duplicating them:

- The chat protocol supplies `ChatStreamEntry`, UI chunk types, message types, attachment profiles, and `applyChunkToMessages`.
- The chat engine and thread layer consume the store snapshots and drive history hydration and transport subscriptions.
- NATS and SSE adapters deliver entries; the stream module does not open connections or perform network requests.
- Chat components render the reducer's immutable messages and interpret message actions, approvals, tools, citations, and attachments.

The repository consumes the package through the pinned preview artifact `@flamingo-stack/openframe-frontend-core@0.0.977`. The stream implementation itself is therefore library code executed by this application's chat hosts, not an application-local route or API endpoint.

## Operational Considerations

- Configure `defaultCreateOptions` on the dialog store when reducer semantics such as local author identity or admin echo handling must apply to reducers first created by `apply()` or `mutate()`.
- Pair every `retain()` call with its release function. Retention is a key-level claim and does not create a reducer.
- Use `onEvict` as a rehydrate signal and restore the complete parked payload, not only messages.
- Flush or dispose delta batchers when changing dialog, side, or transport subscription.
- Treat stream entries as at-least-once and ordered within their source. Do not add downstream deduplication that bypasses the reducer sequence gate.
- Keep author identity in the same identifier space as incoming participant rows when enabling author-aware optimistic echo protection.

## Testing Focus

Tests around this module should cover:

1. Redelivery and sequence monotonicity.
2. Delta coalescing, key changes, timer fallback, and teardown.
3. Optimistic sends with text-only, attachment-only, refused, and missing-echo cases.
4. Approval resolution from live chunks, history, parked state, and the opposite side.
5. Direct-mode teardown and suppression of later assistant chunks.
6. LRU eviction, retention, pending-retain protection, deferred notification, and lossless restoration.
7. History replay around an incomplete tail, reconnect catch-up, and trailing prompt matching.

## Source Attribution

All four implementation files documented here come from the OpenFrame OSS Library at commit `7a569d782b661df3a80986fb78063b66ec1c244b`:

- [Chat Dialog Store source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/chat-dialog-store.ts)
- [Chat Stream Reducer source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/chat-stream-reducer.ts)
- [Delta Batcher source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/delta-batcher.ts)
- [Message Mutations source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/message-mutations.ts)

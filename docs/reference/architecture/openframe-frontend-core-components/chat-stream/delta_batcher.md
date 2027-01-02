# Delta Batcher

The Delta Batcher is a framework-free streaming utility from the OpenFrame Frontend Core library. It collects text and reasoning deltas, coalesces safe consecutive updates, and applies them on a frame or timer boundary. The module is used by chat-stream hosts that reduce raw transport events into chat state, including React and non-React consumers.

The implementation is provided by [`delta-batcher.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/delta-batcher.ts) in the OpenFrame OSS Library. OpenFrame OSS Frontend consumes it through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

A streaming chat transport can emit many small `text-delta` and `reasoning-delta` entries per second. Applying every entry immediately increases reducer work and can cause unnecessary rendering. The Delta Batcher provides a small coordination layer that:

- Accepts only entries containing exactly one text or reasoning delta.
- Coalesces consecutive deltas for the same wire message and chunk type.
- Preserves sequence ordering and avoids merging potentially duplicated or out-of-order entries.
- Routes pending entries to the key that was active when they were queued.
- Schedules asynchronous flushing with `requestAnimationFrame` when available and an always-armed timer fallback.
- Supports synchronous flushing for non-delta events, teardown, and tests.

The batcher does not parse transport messages, deduplicate arbitrary events, update chat state, or own a reducer. Its caller remains responsible for applying entries that `push` rejects.

## Position in the Chat Streaming Stack

The Delta Batcher sits between a raw chat-stream transport and the reducer or thread store that applies stream events. It is a shared library implementation so every host can use the same batching and routing semantics.

```mermaid
flowchart LR
    Transport["Raw Chat Transport"] --> Classifier["Chat Stream Event Classifier"]
    Classifier --> Batcher["Delta Batcher"]
    Batcher --> Reducer["Chat Stream Reducer"]
    Reducer --> ThreadStore["Chat Thread Store"]
    Reducer --> View["Chat UI"]
    Classifier -->|"Non-delta event"| Reducer
```

The module belongs to the `chat-stream` area of OpenFrame Frontend Core. Related stream responsibilities include reducer state management, dialog storage, and message mutations, but those responsibilities remain outside this module.

## Architecture Overview

The implementation has three logical parts:

1. **Entry classification** — `isDeltaEntry` checks whether an event is exactly one supported delta.
2. **Pending batch state** — `createDeltaBatcher` stores queued entries and the routing key associated with them.
3. **Flush scheduling and application** — the batcher schedules a frame and timer, then invokes `applyOne` for each coalesced entry during a flush.

```mermaid
flowchart TD
    Factory["createDeltaBatcher"] --> State["Pending Entries and Pending Key"]
    Push["push(entry, key)"] --> Classifier["isDeltaEntry"]
    Classifier -->|"Accepted"| Coalescer["Sequence and Identity Coalescer"]
    Classifier -->|"Rejected"| Caller["Caller Applies Event Synchronously"]
    Coalescer --> State
    State --> Scheduler["Frame and Timer Scheduler"]
    Scheduler --> Flush["flush()"]
    Flush --> Apply["applyOne(entry, key)"]
    Flush --> Callback["onFlushed(appliedCount)"]
    Dispose["dispose()"] --> Flush
```

## Core Types and API

### `DeltaChunk`

`DeltaChunk` is the union of `UiChunk` variants whose `type` is either `text-delta` or `reasoning-delta`. It is the only chunk type the batcher queues.

### `DeltaEntry`

A `DeltaEntry` is a `ChatStreamEntry` narrowed to one chunk:

- `chunks` is a tuple containing exactly one `DeltaChunk`.
- `seq` is optional and is preserved when present.
- The chunk contains the wire message identity, chunk type, and text to append.

The one-chunk constraint is important because a multi-chunk event can carry ordering or completion semantics that must not be delayed behind the delta queue.

### `CreateDeltaBatcherOptions<K>`

| Option | Required | Description |
| --- | --- | --- |
| `applyOne` | Yes | Applies one queued or coalesced delta against the reducer associated with the routing key. |
| `onFlushed` | No | Receives the number of entries applied after a non-empty flush. |
| `fallbackMs` | No | Timer fallback interval in milliseconds. Defaults to `DELTA_FLUSH_FALLBACK_MS`, which is `50`. |

The generic `K` represents an opaque routing token. It can identify a dialog, side, reducer instance, or another host-specific destination. The batcher compares keys with `Object.is` and does not inspect or transform them.

### `DeltaBatcher<K>`

| Member | Behavior |
| --- | --- |
| `push(entry, key?)` | Queues a supported delta and returns `true`. Returns `false` for any other event. |
| `flush()` | Cancels scheduled work, applies all pending entries synchronously, and invokes `onFlushed` if entries were applied. |
| `dispose()` | Flushes pending entries and releases scheduled timers. Call it during host teardown. |
| `pendingCount` | Read-only count of post-coalescing pending entries, useful for diagnostics and tests. |

## Acceptance and Rejection Rules

`isDeltaEntry` returns `true` only when both conditions hold:

1. The entry contains exactly one chunk.
2. That chunk has type `text-delta` or `reasoning-delta`.

An event with multiple chunks, a completion event, a tool event, an approval event, or any other stream event returns `false` from `push`. The caller must flush and apply rejected events itself when ordering requires the event to follow all preceding deltas.

```mermaid
flowchart TD
    Event["Incoming Chat Stream Entry"] --> Single["Exactly One Chunk?"]
    Single -->|"No"| Reject["Return False"]
    Single -->|"Yes"| Type["Text or Reasoning Delta?"]
    Type -->|"No"| Reject
    Type -->|"Yes"| Queue["Queue and Return True"]
    Reject --> Sync["Caller Flushes and Applies Synchronously"]
```

This contract ensures that completion state and other non-delta events do not overtake deltas that have already arrived.

## Coalescing Algorithm

When a supported entry is pushed, the batcher examines the tail of the pending list. It merges the incoming entry into the tail only when all of the following are true:

- A tail entry exists.
- The incoming sequence advances beyond the tail sequence, or both entries are sequence-less.
- The incoming chunk has the same type as the tail chunk.
- The incoming chunk has the same wire `id` as the tail chunk.

The merged delta text is the concatenation of the tail text followed by the incoming text. When the incoming entry has a sequence number, the merged entry receives that latest sequence number.

```mermaid
flowchart TD
    Incoming["Incoming Delta"] --> Tail["Read Pending Tail"]
    Tail --> Match["Same Type and Same Wire ID?"]
    Match -->|"No"| Append["Append New Pending Entry"]
    Match -->|"Yes"| Seq["Does Sequence Advance Safely?"]
    Seq -->|"No"| Append
    Seq -->|"Yes"| Merge["Concatenate Delta Text"]
    Merge --> Stamp["Stamp Latest Sequence When Present"]
    Stamp --> Schedule["Schedule Flush"]
    Append --> Schedule
```

### Why Sequence Safety Matters

The coalescer deliberately refuses to merge a delta when its sequence does not advance. Merging a redelivered or out-of-order delta could concatenate text that should be dropped and could move the merged sequence backward. Keeping that entry separate allows the downstream reducer's sequence gate to discard it without making the batcher responsible for host-level deduplication.

A sequence-less stream is treated consistently: sequence-less entries may coalesce with a sequence-less tail, while a sequence-bearing entry is not considered safely advancing relative to a sequence-less tail.

## Routing-Key Isolation

The optional `key` associates a pending batch with its destination reducer. Whenever a new key differs from the pending key, the batcher first flushes the old batch using the previous key, then starts accepting entries for the new key.

```mermaid
sequenceDiagram
    participant Host as Host
    participant Batcher as Delta Batcher
    participant ReducerA as Reducer A
    participant ReducerB as Reducer B
    Host->>Batcher: push(delta one, key A)
    Host->>Batcher: push(delta two, key A)
    Host->>Batcher: push(delta three, key B)
    Batcher->>ReducerA: applyOne(coalesced delta, key A)
    Batcher->>ReducerB: queue delta three for key B
    Host->>Batcher: flush()
    Batcher->>ReducerB: applyOne(delta three, key B)
```

This ordering prevents a pending delta from being applied to the wrong dialog, side, or reducer when a host switches destinations between transport events.

## Flush Scheduling

The first queued delta arms scheduling. Subsequent pushes reuse the existing schedule rather than creating additional frame or timer callbacks.

- If `requestAnimationFrame` exists, a frame callback is scheduled.
- A timer is always scheduled as well, using `fallbackMs` or `50` milliseconds by default.
- Whichever callback runs first calls `flush`.
- `flush` cancels the other scheduled callback before applying entries.

The timer is intentionally armed even when `requestAnimationFrame` is available. Browsers can pause animation frames in background tabs, while a hidden chat panel still needs its thread state to remain current.

```mermaid
flowchart TD
    Push["First Queued Delta"] --> RafAvailable{{"requestAnimationFrame Available?"}}
    RafAvailable -->|"Yes"| Raf["Arm Animation Frame"]
    RafAvailable -->|"No"| Timer["Arm Fallback Timer"]
    Raf --> AlwaysTimer["Arm Fallback Timer Too"]
    AlwaysTimer --> FirstCallback{{"Which Callback Runs First?"}}
    Timer --> FirstCallback
    FirstCallback --> Flush["Cancel Other Schedule and Flush"]
    Flush --> Apply["Apply Pending Entries"]
```

## Flush and Teardown Semantics

`flush` is synchronous and has no effect when the pending list is empty. For a non-empty list it:

1. Cancels the frame and timer callbacks.
2. Swaps the pending list with a new empty list.
3. Captures the key associated with the old list.
4. Calls `applyOne` once for every queued, post-coalescing entry.
5. Calls `onFlushed` with the number of applied entries.

`dispose` calls `flush` and then performs cancellation again. This makes teardown safe and ensures tail deltas are not silently lost. Hosts should call it when a stream subscription, chat thread store, or component instance is destroyed.

## End-to-End Processing Flow

```mermaid
flowchart LR
    Wire["Wire Event"] --> Push["push(event, key)"]
    Push --> Accepted{{"Accepted Delta?"}}
    Accepted -->|"No"| FlushBeforeOther["Flush Pending Deltas"]
    FlushBeforeOther --> ApplyOther["Apply Non-Delta Event"]
    Accepted -->|"Yes"| KeyCheck["Compare Routing Key"]
    KeyCheck -->|"Changed"| FlushPrevious["Flush Previous Key"]
    FlushPrevious --> Queue["Queue for New Key"]
    KeyCheck -->|"Unchanged"| Queue
    Queue --> Coalesce["Coalesce Safe Tail"]
    Coalesce --> Schedule["Schedule Frame and Timer"]
    Schedule --> Boundary["Frame or Timer Boundary"]
    Boundary --> ApplyDeltas["Apply Coalesced Deltas"]
```

## Usage Pattern

The following example shows the expected host behavior. A rejected entry is flushed and then applied synchronously by the host so that stream ordering is preserved.

```typescript
const batcher = createDeltaBatcher({
  applyOne: (entry, key) => reducer.applyDelta(entry, key),
  onFlushed: (appliedCount) => metrics.recordDeltaBatch(appliedCount),
});

function handleStreamEntry(entry: ChatStreamEntry, dialogKey: string) {
  if (!batcher.push(entry, dialogKey)) {
    batcher.flush();
    reducer.applyEntry(entry, dialogKey);
  }
}

function teardown() {
  batcher.dispose();
}
```

The exact reducer and key types belong to the host. The important requirement is that `applyOne` applies the entry against the key supplied by the batcher and that rejected events are not left behind the queued delta batch.

## Operational Characteristics

### Throughput

For a stream producing many consecutive deltas for one message, the batcher reduces reducer calls to approximately one call per flush boundary instead of one call per wire event. Coalescing is limited to adjacent entries with matching identity and safe sequence progression, so unrelated messages remain separate.

### Latency

With the default configuration, a delta is normally applied on the next animation frame. In environments where animation frames are unavailable or paused, the fallback timer applies it after approximately `50` milliseconds. Calling `flush` bypasses the scheduling delay.

### Memory

The batcher retains only the current pending, post-coalescing entries, the pending routing key, and at most one frame and one timer handle. A flush releases the pending entries before invoking callbacks, so newly queued work during an `applyOne` callback belongs to a subsequent batch.

## Testing and Diagnostics

The public surface supports focused tests without exposing implementation details:

- Use `pendingCount` to verify whether entries were queued and coalesced.
- Set `fallbackMs` to a short interval in timer-based tests.
- Call `flush` to make application deterministic.
- Use `dispose` to verify pending tail entries are applied during teardown.
- Capture the `key` received by `applyOne` to verify routing isolation.
- Push duplicate or out-of-order sequence values and confirm they are not coalesced together.

Tests should also cover environments with no `requestAnimationFrame`, background-style timer fallback behavior, non-delta rejection, mixed text and reasoning deltas, and a key change between consecutive pushes.

## Failure Modes and Caller Responsibilities

| Situation | Delta Batcher behavior | Caller responsibility |
| --- | --- | --- |
| Entry has multiple chunks | Returns `false` and does not queue it | Flush pending deltas and apply the event according to stream ordering |
| Entry is not text or reasoning delta | Returns `false` and does not queue it | Apply the event outside the batcher |
| Routing key changes | Flushes the previous key before accepting the new key | Provide stable keys for the intended reducer destinations |
| Sequence does not advance | Keeps the entry separate instead of coalescing it | Let the reducer perform its normal duplicate or stale-sequence handling |
| Animation frames pause | Timer fallback still flushes | Configure `fallbackMs` only when a different latency tradeoff is intentional |
| Host tears down with pending work | `dispose` flushes pending entries | Call `dispose` during teardown |

## Design Invariants

The module relies on these invariants:

1. **No cross-key application** — a batch is always applied with the key captured when it was queued.
2. **No unsafe coalescing** — only adjacent deltas with matching identity and safe sequence progression merge.
3. **No delayed non-delta events** — `push` rejects events that could contain completion or other ordering-sensitive state.
4. **At-most-one scheduled pair** — repeated pushes do not create an unbounded callback queue.
5. **Flush-before-switch** — changing keys applies the previous batch before the new key is stored.
6. **Teardown drains the tail** — `dispose` applies pending work before releasing scheduling resources.

## Source and Package Context

Delta Batcher is not implemented directly in the OpenFrame OSS Frontend application. It is supplied by the OpenFrame OSS Library and consumed through the pinned `@flamingo-stack/openframe-frontend-core` package reference documented for this repository. The authoritative implementation and source history are available in [`delta-batcher.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/delta-batcher.ts).

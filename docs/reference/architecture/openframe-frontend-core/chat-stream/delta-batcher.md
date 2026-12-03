# Delta Batcher

The Delta Batcher is a framework-free utility in the OpenFrame Frontend Core chat-streaming layer. It queues individual `text-delta` and `reasoning-delta` entries, coalesces safe consecutive updates, and applies them on an animation-frame boundary or timer fallback. The result is fewer reducer updates during high-frequency streaming while preserving dialog routing and sequence-order safety.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

A streamed chat response can produce many small delta entries per second. Applying each entry immediately increases reducer work and can cause unnecessary rendering. The Delta Batcher provides a small scheduling boundary between a raw chat transport and a chat-stream reducer:

- It accepts only entries containing exactly one text or reasoning delta.
- It groups compatible consecutive deltas for the same wire message identifier.
- It applies queued entries in order when flushed.
- It flushes before switching to a different routing key.
- It uses `requestAnimationFrame` when available and always arms a timer fallback.
- It exposes synchronous flushing and teardown behavior for lifecycle management.

It does not parse transports, own reducer state, deduplicate arbitrary entries, or decide how a non-delta entry should be applied. The caller remains responsible for synchronously applying entries for which `push` returns `false`.

## Location and Ownership

| Item | Value |
| --- | --- |
| Source module | `openframe-frontend-core/src/components/chat/stream/delta-batcher.ts` |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/delta-batcher.ts) |
| Integration boundary | Raw chat-stream transport and reducer or thread-store host |
| Runtime style | Framework-free TypeScript utility |

## Architecture Overview

The Delta Batcher sits between a stream producer and a host-owned reducer. The producer supplies a `ChatStreamEntry` and an opaque routing key. The batcher validates and queues delta-only entries, then invokes `applyOne` with each queued or coalesced entry during a flush.

```mermaid
flowchart LR
    Transport["Raw Chat Transport"] --> Host["Chat Stream Host"]
    Host --> Batcher["Delta Batcher"]
    Batcher --> Reducer["Chat Stream Reducer"]
    Reducer --> Store["Thread Store or UI Mirror"]
    Host -->|"Non-delta entry"| Reducer
```

The batcher is deliberately shared rather than hook-private. This allows React and non-React hosts to use the same ordering, coalescing, scheduling, and teardown semantics.

## Component Model

The module exposes two interfaces, one type guard, and one factory:

| Component | Responsibility |
| --- | --- |
| `DeltaChunk` | Narrows `UiChunk` to `text-delta` or `reasoning-delta` chunks. |
| `DeltaEntry` | Represents exactly one delta chunk, with an optional sequence number. |
| `CreateDeltaBatcherOptions` | Configures `applyOne`, optional flush reporting, and timer fallback duration. |
| `DeltaBatcher` | Defines queueing, flushing, disposal, and diagnostic access. |
| `isDeltaEntry` | Checks whether a `ChatStreamEntry` contains exactly one supported delta chunk. |
| `createDeltaBatcher` | Creates a stateful batcher instance for a host and routing-key type. |

```mermaid
classDiagram
    class DeltaEntry {
        +number seq
        +DeltaChunk[] chunks
    }
    class CreateDeltaBatcherOptions {
        +applyOne(entry, key)
        +onFlushed(appliedCount)
        +number fallbackMs
    }
    class DeltaBatcher {
        +push(entry, key) boolean
        +flush() void
        +dispose() void
        +number pendingCount
    }
    class DeltaBatcherFactory {
        +createDeltaBatcher(options) DeltaBatcher
        +isDeltaEntry(entry) boolean
    }
    CreateDeltaBatcherOptions --> DeltaBatcher : configures
    DeltaBatcher --> DeltaEntry : queues
    DeltaBatcherFactory --> DeltaBatcher : creates
```

## Public API

### `createDeltaBatcher`

`createDeltaBatcher` accepts a generic routing-key type and returns an isolated `DeltaBatcher` instance. The required `applyOne` callback receives one delta entry at a time and the key associated with that batch. An optional `onFlushed` callback receives the number of queued entries applied by a flush.

The timer fallback defaults to `DELTA_FLUSH_FALLBACK_MS`, which is `50` milliseconds. A host can provide a different value through `fallbackMs` when its latency or test requirements differ.

### `push`

`push(entry, key)` returns `true` when the entry is accepted into the delta queue. It returns `false` for any entry that is not a single supported delta. A false result means the caller must flush and apply that entry itself to preserve stream ordering.

Before validation and queueing, `push` compares the new key with the key associated with pending work. If the key changes, the existing batch is flushed against the previous key first. The key is compared with `Object.is`, so the batcher treats the key as opaque and does not impose a structure on it.

### `flush`

`flush()` cancels both scheduling mechanisms, takes ownership of the current pending array, clears the queue, and applies every entry in order. If at least one entry was applied, it invokes `onFlushed` with the batch length.

### `dispose`

`dispose()` flushes pending work and cancels any remaining scheduled callbacks. Hosts should call it during teardown so that tail deltas are not lost and no timer or animation-frame callback remains associated with a discarded host.

### `pendingCount`

`pendingCount` reports the number of queued entries after coalescing. It is intended as a test and diagnostic surface, not as a replacement for flush lifecycle management.

## Delta Acceptance and Coalescing

An entry is accepted only when it has one chunk and that chunk has type `text-delta` or `reasoning-delta`. Entries with multiple chunks, no chunks, or another chunk type are not queued.

After an accepted entry is received, the batcher examines the queue tail. Two entries are coalesced only when all of the following conditions hold:

1. A pending tail exists.
2. The incoming sequence advances beyond the tail sequence, or both entries are sequence-less.
3. Both chunks have the same delta type.
4. Both chunks have the same wire message identifier.

When coalescing occurs, the text in the incoming chunk is appended to the tail chunk, and the merged entry receives the incoming sequence number when one is present. Otherwise, the incoming entry is copied into the queue as a separate item.

```mermaid
flowchart TD
    Entry["Incoming Chat Stream Entry"] --> Valid{"Single Supported Delta?"}
    Valid -->|"No"| Caller["Caller Applies Entry Synchronously"]
    Valid -->|"Yes"| KeyCheck{"Routing Key Changed?"}
    KeyCheck -->|"Yes"| Previous["Flush Previous Key"]
    KeyCheck -->|"No"| TailCheck["Inspect Queue Tail"]
    Previous --> TailCheck
    TailCheck --> MergeCheck{"Same Type, Same ID, Sequence Advances?"}
    MergeCheck -->|"Yes"| Merge["Append Delta to Tail"]
    MergeCheck -->|"No"| Append["Append New Queue Entry"]
    Merge --> Schedule["Schedule Flush"]
    Append --> Schedule
```

This conservative sequence rule prevents a redelivered or out-of-order delta from being hidden inside a coalesced entry. Such an entry remains separate and can be rejected later by the reducer's sequence gate. The batcher therefore does not rely on the host to perform sequence gating before dispatch.

## Scheduling and Flush Behavior

The batcher schedules at most one animation-frame callback and one timer for the current pending batch. When `requestAnimationFrame` exists, it schedules an animation-frame flush. It also always arms the timer fallback because animation frames can pause in background tabs or when a chat panel is hidden.

Either callback invokes `flush`, and `flush` cancels the other scheduled mechanism. This provides a bounded fallback without allowing both callbacks to apply the same batch.

```mermaid
sequenceDiagram
    participant Producer as Stream Producer
    participant Batcher as Delta Batcher
    participant Scheduler as Browser Scheduler
    participant Reducer as Host Reducer
    Producer->>Batcher: push(delta, key)
    Batcher->>Scheduler: Arm animation frame and timer
    Scheduler-->>Batcher: First scheduled callback fires
    Batcher->>Batcher: Cancel other callback
    Batcher->>Reducer: applyOne(delta or coalesced delta, key)
    Batcher-->>Producer: onFlushed(appliedCount)
```

The exact callback that wins is an implementation detail. The externally important guarantee is that pending entries are applied in queue order and that background execution still receives a timer-based flush opportunity.

## Routing-Key Isolation

The generic key associates pending work with the reducer, dialog, side, or other destination selected by the host. The batcher does not inspect the key. It only guarantees that pending work is flushed before a new key begins receiving queued deltas.

```mermaid
flowchart LR
    First["Delta for Key A"] --> QueueA["Pending Batch for Key A"]
    QueueA --> Switch["Key Changes to B"]
    Switch --> FlushA["Flush Against Key A"]
    FlushA --> QueueB["Begin Queue for Key B"]
    QueueB --> ApplyB["Apply Against Key B"]
```

This ordering prevents a pending delta from being applied to the wrong dialog or side when interleaved stream activity changes the host's routing context.

## End-to-End Processing Flow

The following flow summarizes the normal path for accepted and rejected entries:

```mermaid
flowchart TD
    Start["Receive Stream Entry"] --> Push["Call push(entry, key)"]
    Push --> Accepted{\"Queued?\"}
    Accepted -->|"No"| FlushRejected["Flush Pending Deltas"]
    FlushRejected --> ApplyRejected["Apply Rejected Entry Synchronously"]
    Accepted -->|"Yes"| Coalesce["Coalesce When Safe"]
    Coalesce --> Wait["Wait for Frame or Fallback Timer"]
    Wait --> Flush["Flush in Queue Order"]
    Flush --> Apply["Call applyOne for Each Entry"]
    Apply --> Report["Call onFlushed When Configured"]
    ApplyRejected --> Continue["Continue Stream Processing"]
    Report --> Continue
```

The rejected-entry path is important for completion, metadata, and other non-delta events. The caller can flush pending deltas first, then apply the event synchronously so completion state never precedes deltas that arrived earlier.

## State and Invariants

The implementation maintains four pieces of mutable state:

- `pending`: the current post-coalescing queue of `DeltaEntry` values.
- `pendingKey`: the routing key associated with that queue.
- `hasKey`: whether a key has been established, allowing `undefined` to be a deliberate key value.
- `raf` and `timer`: handles for the two possible scheduled flush mechanisms.

Important invariants are:

1. A pending queue contains only entries accepted by `isDeltaEntry`.
2. A queue belongs to one routing key at a time.
3. A key transition flushes the old queue before queueing under the new key.
4. Coalescing never combines different delta types or different wire identifiers.
5. Coalescing never combines a sequence that does not advance.
6. A flush applies entries in queue order.
7. A flush cancels scheduled callbacks before applying entries.
8. Disposal flushes pending work before releasing scheduling state.

## Integration Guidance

A host integrating the batcher should:

1. Create one batcher for the reducer or stream-processing lifetime.
2. Pass an `applyOne` callback that applies a delta to the reducer selected by the supplied key.
3. Pass the host's dialog, side, or stream identity as the opaque key.
4. Call `push` for each incoming `ChatStreamEntry`.
5. When `push` returns `false`, flush pending deltas and apply the non-delta entry synchronously.
6. Call `dispose` when the host or stream is torn down.
7. Use `pendingCount` only for diagnostics or tests.

A conceptual integration looks like this:

```typescript
const batcher = createDeltaBatcher({
  applyOne: (entry, key) => reducer.applyDelta(entry, key),
  onFlushed: (count) => metrics.recordDeltaBatch(count),
});

function handleEntry(entry: ChatStreamEntry, key: string) {
  if (!batcher.push(entry, key)) {
    batcher.flush();
    reducer.applyEntry(entry, key);
  }
}

function teardown() {
  batcher.dispose();
}
```

The example illustrates the ordering contract. Concrete reducer and metric APIs belong to the consuming host and are not part of the Delta Batcher module.

## Performance Characteristics

The batching strategy changes the update granularity from one reducer application per incoming delta to one or more applications per scheduled flush. For a compatible stream, consecutive deltas for one wire identifier become a single entry, reducing both callback count and downstream rendering pressure.

The implementation does not impose an unbounded queue policy. If deltas cannot be coalesced because their identifiers, types, or sequence relationships differ, each accepted entry remains in the queue until the next flush. Hosts should therefore retain the normal stream lifecycle and teardown discipline.

## Error and Lifecycle Considerations

The batcher does not catch exceptions thrown by `applyOne` or `onFlushed`; those callbacks execute in the host's context. A host that requires error isolation should provide it in the callback boundary.

Calling `flush` when no entries are pending is safe. Calling `dispose` after a prior flush is also safe. The teardown call is still required because it expresses ownership and ensures any scheduled handles are released.

## Testing Considerations

Tests for a host using the Delta Batcher should cover:

- Acceptance of single text and reasoning deltas.
- Rejection of non-delta and multi-chunk entries.
- Coalescing of compatible sequence-bearing deltas.
- Coalescing of uniformly sequence-less deltas.
- Non-coalescing when the sequence does not advance.
- Non-coalescing across message identifiers or delta types.
- Flushing when the routing key changes.
- Timer fallback behavior when animation frames are unavailable or paused.
- Synchronous flush behavior for non-delta entries.
- Disposal of pending tail deltas.
- Correct `pendingCount` values before and after coalescing and flushing.

## Summary

Delta Batcher is the shared scheduling and coalescing primitive for streamed chat deltas in OpenFrame Frontend Core. It improves update efficiency without weakening ordering: safe deltas are merged, sequence anomalies remain visible to reducer gating, key changes flush the previous destination, and timer fallback keeps hidden or background chat state current.
# Chat Dialog Store

The Chat Dialog Store is a framework-free registry for chat-stream reducers. It keeps one `ChatStreamReducer` instance for each `(dialogId, side)` pair, preserves reducer state across component unmounts, and exposes stable snapshots for `useSyncExternalStore`-style consumers.

The implementation is supplied by the OpenFrame Frontend Core library and executed by this repository's web applications. The source of truth is [`chat-dialog-store.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/chat-dialog-store.ts).

## Purpose and Scope

The store coordinates three concerns that are easy to conflate in a chat UI:

1. **Reducer lifetime:** A thread can outlive a mounted component without losing messages, streaming state, approval knowledge, or deduplication bookkeeping.
2. **External-store reads:** Consumers can read a pure, referentially stable snapshot without creating reducers as a side effect of rendering or server rendering.
3. **Multi-side dialogs:** A dialog may have multiple views or sides. Most stream content remains side-specific, while approval resolutions and tool progress are projected to the other sides when appropriate.

The store is not the message reducer itself. `createChatDialogStore` owns reducer instances and lifecycle policy; `createChatStreamReducer` owns chunk interpretation, message construction, streaming phases, approval state, optimistic echoes, and sequence idempotency.

## Position in the Chat Stream

Chat Dialog Store is a child module of the Chat Stream area in OpenFrame Frontend Core. It consumes the `@flamingo-stack/openframe-frontend-core` artifact at the version recorded for this application and is therefore library code assembled into the frontend rather than an application-local implementation.

The main runtime path is:

```mermaid
flowchart LR
    Transport["Chat transport"] --> Adapter["Chat stream adapter"]
    Adapter --> Store["Chat Dialog Store"]
    Store --> Reducer["Chat Stream Reducer"]
    Reducer --> Snapshot["Immutable thread snapshot"]
    Snapshot --> Consumer["Chat thread consumer"]
    Consumer --> View["Chat UI"]
```

A stream adapter normally calls `apply` for wire entries. A thread consumer obtains a reducer with `getReducer`, reads state with `getSnapshot`, subscribes to changes, and retains the key while its panel is live. Adapter-driven commands such as optimistic sends and history hydration use `mutate`.

## Architecture Overview

A store contains a map, listener set, retain counts, pending-retain protection, and policy retains. The map key is the dialog identifier, a NUL separator, and the side identifier. The default side is `main`.

```mermaid
flowchart TD
    Factory["createChatDialogStore"] --> Registry["Reducer registry"]
    Factory --> Listeners["Subscriber set"]
    Factory --> Retains["Consumer retain counts"]
    Factory --> Pending["Pending retain protection"]
    Factory --> Policy["Store-level policy retains"]
    Registry --> ReducerA["Reducer for dialog and side"]
    Registry --> ReducerB["Reducer for another side"]
    ReducerA --> StateA["ChatReducerState"]
    ReducerB --> StateB["ChatReducerState"]
    Listeners --> SnapshotReads["useSyncExternalStore reads"]
```

Each reducer has its own message list, streaming phase, writing-message identifier, token usage, live model metadata, and approval-status map. Reducer internals that are not render state, such as the last applied sequence and pending optimistic echoes, are also managed so they can be parked and restored during eviction.

## Public API

### `createChatDialogStore`

`createChatDialogStore(options)` creates an independent registry. The default configuration uses a maximum of ten reducer keys and no eviction callback.

| Option | Purpose |
| --- | --- |
| `maxReducers` | LRU capacity for reducer keys. Values below one are clamped to one. Retained or active-stream keys may temporarily take the map above this value. |
| `defaultCreateOptions` | Factory used when `apply` or `mutate` creates a reducer before a consumer calls `getReducer` with explicit options. |
| `onEvict` | Callback receiving the dropped key and its parked state after LRU eviction. The callback should schedule rehydration rather than synchronously update UI state. |

Reducer creation options are consulted only once, when a key is first materialized. This makes `defaultCreateOptions` important for hosts that configure `ownEchoIncludesAdmin`, `selfUserId`, approval seeds, direct mode, or reducer effects.

### `getReducer`

`getReducer(dialogId, side?, createOptions?)` creates or returns the reducer for a key. Existing reducers are touched as most-recently-used. A newly created reducer is protected in the pending-retain set until the consumer's first `retain` call, which bridges the gap between render-time reducer lookup and effect-time retention.

The optional `createOptions` factory receives the dialog and side identifiers. It is ignored after the reducer exists, so changing options requires an explicit lifecycle decision such as `remove` followed by recreation or reducer-level mutation.

### `apply`

`apply(dialogId, side, entry)` applies a `ChatStreamEntry` to the selected side, then handles the store's only cross-side projections:

- A `tool-approval-response` updates approval resolution on other sides unless it is the grant of the tool's own row.
- Tool input and output chunks are projected to other sides through merge-only tool projections.

The selected side receives the complete entry through its reducer. Other sides do not receive a synthetic sequence-stream entry; their projections leave their own sequence gates untouched.

### `mutate`

`mutate(dialogId, side, fn)` creates or obtains a reducer and runs an adapter command against it. The reducer's change callback notifies subscribers. This is the intended path for commands such as history initialization, optimistic sends, phase changes, and dialog resets.

### `subscribe`

`subscribe(listener)` registers a listener and returns an idempotent-style unsubscribe operation based on set deletion. Reducer changes notify synchronously through the reducer's `onChange` wrapper. Notifications caused by LRU eviction are deferred to a microtask because `getReducer` can be called during a React render.

### `getSnapshot` and `getServerSnapshot`

`getSnapshot(dialogId, side?)` is a pure map read. For an absent key it returns one shared frozen `EMPTY_STATE`, so repeated reads have stable identity and do not allocate reducers.

`getServerSnapshot()` always returns the same empty snapshot. The module-level store has no per-request server registry, so live thread state is hydrated on the client rather than rendered from a server-side reducer.

### `remove`

`remove(dialogId, side?)` removes one side or every side of a dialog. It notifies only when at least one reducer was actually removed. Removal deliberately does not clear retain claims: a mounted consumer can recreate the key and remain protected across a remove-and-recreate cycle.

### `retain` and `setRetained`

`retain(dialogId, side?)` pins a key against LRU eviction and returns a release function. Retains are reference-counted, so nested consumers can safely hold the same key. The release function is idempotent.

`setRetained(keys)` provides store-level policy retention for a complete set of keys. It retains additions before releasing removals, preventing a key shared by both sets from becoming evictable during the swap. Policy retains are tracked separately from component retain handles.

## State and Stream Processing

The store delegates wire semantics to `ChatStreamReducer`. The reducer applies sequence-gated entries, writes text and tool parts, handles turn boundaries, and updates the render snapshot only when state changes.

```mermaid
flowchart TD
    Entry["ChatStreamEntry"] --> Apply["store.apply"]
    Apply --> Selected["Selected side reducer.apply"]
    Selected --> Sequence["Sequence idempotency gate"]
    Sequence --> Chunks["Chunk handlers"]
    Chunks --> Messages["Messages and streaming phase"]
    Chunks --> Approvals["Approval status map"]
    Chunks --> Echoes["Optimistic echo bookkeeping"]
    Messages --> Change["Reducer onChange"]
    Approvals --> Change
    Echoes --> Park["Eviction parking data"]
    Change --> Notify["Store subscribers"]
```

The reducer's render state includes:

- `messages`, the ordered chat message collection;
- `streamingPhase`, including idle, thinking, and streaming behavior;
- `writingMessageId`, identifying the message receiving stream content;
- optional token usage and live-model metadata; and
- `approvalStatuses`, keyed by approval request identifier.

The reducer also maintains non-render bookkeeping. The store preserves that bookkeeping when eviction occurs because restoring messages alone is insufficient to preserve stream correctness.

### Optimistic Sends and Echoes

A reducer can create an optimistic user row and assistant placeholder before the server echo arrives. Pending echo entries prevent the server's own `MESSAGE_REQUEST` from rendering a duplicate row. Their lifetime is bounded and they are selectively purged at turn boundaries.

When an instance is evicted between the local send and its server echo, the store includes pending echoes in `EvictedReducerState`. A host restoring the reducer should pass them to `initializeWithState` along with the other parked fields.

### Approval State

Approval status is tracked by request identifier and is intentionally state-monotonic when persisted state is merged: a resolved status wins over `pending`, regardless of which source observed the resolution first. This prevents a history refresh or cross-tab state from reactivating an already-resolved approval.

## Cross-Side Projection

The side supplied to `apply` determines where the wire entry is consumed. The store then scans reducers with the same dialog identifier and a different side. Projection is deliberately narrow:

```mermaid
flowchart LR
    Source["Entry on source side"] --> Decision{"Cross-side chunk?"}
    Decision -->|"Approval response"| Approval["Project approval resolution"]
    Decision -->|"Tool input or output"| Tool["Project tool chunk"]
    Decision -->|"Other chunk"| Local["Remain side-specific"]
    Approval --> Other["Other side reducers"]
    Tool --> Other
    Other --> Merge["Merge into an existing matching row"]
```

Approval resolution calls `projectApprovalResolution`, which renders the resolution and mirrors its status. Tool projections call `projectToolChunk`. Tool projection is merge-only: it updates a tool row already present on the receiving side and does not create a card that does not belong there.

Projection is not reinjected into the receiving side's sequence stream. This preserves per-side sequence gates and prevents a projected event from being counted as a separately consumed wire entry.

## LRU Eviction and Rehydration

The registry uses `Map` insertion order as its LRU order. A lookup of an existing key removes and reinserts it at the tail. When the map exceeds `maxReducers`, the store scans from the oldest key and drops only keys that are safe to evict.

A key is protected when any of these conditions applies:

1. It has a positive retain count.
2. Its reducer is not idle, because dropping an active turn would lose the visible stream and its sequence cursor.
3. It is awaiting its first retain after being created during a public `getReducer` call.
4. It is the key currently being created or written by an event-phase operation.

The pending-retain set is capped at `MAX_PENDING_RETAIN_KEYS`, which is 256. This is a safety bound for abandoned reads or discarded concurrent renders, not a panel-count limit. Once `retain` runs, the pending marker is replaced by the reference count.

### Parked Eviction State

When `onEvict` is configured, an eviction callback receives `EvictedReducerState`:

| Field | Why it matters |
| --- | --- |
| `messages` | Preserves the current visible thread without requiring an immediate history fetch. |
| `approvalStatuses` | A history page may omit the response that resolved an approval. |
| `lastAppliedSeq` | Prevents a recreated reducer from replaying entries already consumed by the dropped instance. |
| `pendingEchoes` | Prevents an in-flight server echo from creating a duplicate user row. |
| `trailingReplayMatched` | Prevents a replayed trailing prompt from being delivered again after recreation. |

The host can recreate the key and call `initializeWithState(messages, extras)` with the parked values. The callback runs after the key is removed and may be invoked from a render-phase `getReducer` call, so it should schedule recovery rather than synchronously set component state.

```mermaid
flowchart TD
    Lookup["Reducer lookup"] --> Capacity{"Above LRU cap?"}
    Capacity -->|"No"| Ready["Return reducer"]
    Capacity -->|"Yes"| Scan["Scan oldest keys"]
    Scan --> Protected{"Retained, active, or pending?"}
    Protected -->|"Yes"| Next["Inspect next key"]
    Protected -->|"No"| Park["Capture parked state"]
    Park --> Drop["Drop reducer"]
    Drop --> Callback["Call onEvict"]
    Callback --> Deferred["Defer subscriber notification"]
    Next --> Scan
```

If every older key is protected, the map can remain above the nominal cap. This is intentional: liveness and correctness take precedence over strict cardinality.

## Lifecycle Guidance

A host integrating the store should follow this sequence:

1. Create one store with host-wide `defaultCreateOptions` when reducer behavior depends on application identity or mode.
2. During rendering, call `getReducer` or read the corresponding snapshot through the thread-store adapter.
3. After mount, call `retain` for every visible `(dialogId, side)` key and release it during cleanup.
4. Subscribe the thread consumer to the store and use `getSnapshot` for reads.
5. Route stream entries through `apply` and reducer commands through `mutate`.
6. If `onEvict` fires, preserve or refetch the key and restore the parked state when the reducer is recreated.
7. Flush or dispose any upstream delta batching mechanism during stream teardown; the store itself receives already-formed `ChatStreamEntry` values.

Do not use `getSnapshot` as a way to materialize a missing reducer. Its purity is required for stable external-store semantics and to prevent module-scoped server registries from growing on read misses.

## Operational Invariants

- One key maps to one reducer instance until that key is removed or evicted.
- Reducer creation options are immutable for the lifetime of an instance.
- Only approval resolutions and matching tool chunks cross sides.
- Cross-side projections do not advance the receiving side's sequence cursor.
- Retained keys are never LRU-evicted.
- Non-idle reducers are never LRU-evicted.
- Eviction notifications are deferred; ordinary reducer mutation notifications are immediate.
- An absent snapshot is shared, frozen, and does not create state.
- `remove` does not erase live retain claims.
- Parked sequence, approval, echo, and replay bookkeeping must be restored together with messages for a lossless round trip.

## Troubleshooting

### A visible thread becomes empty after dialog switching

Check that the host retains every mounted key, including non-React hosts. Also verify that an `onEvict` recovery path restores parked state rather than only fetching messages.

### A reducer has the wrong echo behavior

Check whether the key was first created by `apply` or `mutate`. Those paths use `defaultCreateOptions`; a later `getReducer` options factory cannot retroactively change the instance.

### Subscribers update during render

Eviction notifications are intentionally deferred. A host callback should also treat `onEvict` as a scheduling signal and avoid synchronous state updates from that callback.

### An approval becomes actionable after rehydration

Restore `approvalStatuses` from `EvictedReducerState` or merge the host's persisted status map through the reducer. Restoring only the message list can lose a resolution whose response is absent from the fetched history page.

## Source and Ownership

Chat Dialog Store is owned by OpenFrame Frontend Core and consumed by this repository's frontend application. For implementation details, consult the verified library source: [`chat-dialog-store.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/chat-dialog-store.ts). The adjacent Chat Stream reducer supplies the reducer contract described here; this document intentionally focuses on the registry, lifecycle, projection, snapshot, and eviction responsibilities of Chat Dialog Store.

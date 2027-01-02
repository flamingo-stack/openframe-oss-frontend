# Chat Thread Store

The Chat Thread Store is the framework-free coordination layer for OpenFrame chat threads. It gives each logical chat key a stateful decoder, a stream reducer, a cached snapshot, history hydration, optimistic-send support, approval updates, and bounded retention. It is supplied by the OpenFrame OSS Library and runs inside applications that consume the OpenFrame frontend core package.

The store is intentionally longer-lived than a chat panel. A panel can unmount and remount while a turn is streaming without losing the reducer, decoder sequence, pending echoes, or approval state.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library rather than this frontend application:

- [Chat Thread Store source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-thread-store.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Application role: shared chat state used by OpenFrame Mingo, ticket conversations, Fae client chat, and the library's NATS-backed chat engine

The module sits under the Chat Engine portion of the frontend component library. Its surrounding engine supplies the dialog store, stream reducer, delta batcher, transport adapters, React bindings, and chat protocol types.

## Responsibilities

The Chat Thread Store owns state that must survive view lifecycles and remain coherent across streaming and history operations:

1. **Per-key decoding** — creates one stateful Mingo decoder for each thread key.
2. **Stream application** — routes decoded `ChatStreamEntry` values through the delta batcher and dialog store.
3. **Snapshot publication** — exposes a stable `ChatThreadSnapshot` and notifies `onSnapshot` and subscribers only after state changes.
4. **History hydration** — seeds messages, restores incomplete-tail activity, and controls replay adoption.
5. **Message mutation** — supports upsert, patch, removal, prepending, and general reducer mutations.
6. **Optimistic sends** — draws the local user message or hidden send before the backend echo arrives.
7. **Approval synchronization** — projects user decisions and merges persisted statuses with stream-learned statuses.
8. **Retention and eviction** — pins visible keys, permits least-recently-used eviction for others, and parks reducer state before replacement.
9. **Lifecycle control** — restarts a dialog sequence or drops a key completely.

It does not own the complete message-reduction algorithm. The `ChatStreamReducer` owns message accumulation, streaming phases, sequence handling, approvals, pending echoes, and reducer-specific state. The Chat Thread Store coordinates access to that reducer and makes its state safe for hosts and views to consume.

## Architecture Overview

```mermaid
flowchart LR
    Host["Chat Host or React Binding"] --> Thread["Chat Thread Store"]
    Thread --> Decoder["Per-Key Mingo Decoder"]
    Thread --> Batcher["Delta Batcher"]
    Thread --> Dialog["Chat Dialog Store"]
    Dialog --> Reducer["Chat Stream Reducer"]
    Thread --> Snapshot["Cached Thread Snapshot"]
    Transport["NATS, SSE, or Other Stream Transport"] --> Decoder
    History["History Backend"] --> Thread
    Snapshot --> Host
    Dialog --> Eviction["Eviction Callback"]
    Eviction --> Thread
```

The store is a coordinator around one `ChatDialogStore`. A logical key is translated into a `(dialogId, side)` identity by `identityFor`. The dialog store supplies the reducer and performs retention-aware eviction. The thread store injects an eviction callback when it creates the dialog store so that no reducer is replaced without preserving its important state.

## Thread Identity And State

### Keys And Dialog Identities

`ChatThreadStore<K>` is generic over a string key. By default, the key itself is the dialog ID and the side is `DEFAULT_DIALOG_SIDE`. Hosts can provide `identityFor` when a key represents a compound identity, such as a ticket conversation with separate sides.

The identity mapping is an invariant for the lifetime of the store:

- A key must resolve to the same dialog ID and side while it is known.
- Any changing identity component must be encoded into the key.
- Retain handles, snapshot caches, and parked eviction state are all indexed by the key.
- `identityOf` exposes the configured mapping for integrations that need the dialog-store identity.

### Snapshot Shape

`ChatThreadSnapshot` contains four values:

| Property | Meaning |
| --- | --- |
| `messages` | The reducer-owned `ChatMessage[]` reference. |
| `phase` | The current `StreamingPhase`, such as `idle`, `thinking`, or `streaming`. |
| `streamingId` | The ID of the trailing assistant message receiving an open stream, or `null`. |
| `state` | The complete `ChatReducerState`, including state such as usage, approvals, and model information. |

Snapshots are cached by reducer-state identity. When the reducer returns the same state object, `snapshotOf` returns the same snapshot object. The reducer's message objects are also preserved by reference when unchanged. This is important for rendering performance: inline cards and message rows do not remount for every stream chunk merely because a host read the snapshot again.

## Core Types

### `ChatThreadStoreConfig<K>`

The configuration object controls integration without coupling the store to a UI framework:

- `createStore` creates the underlying `ChatDialogStore`. The default is `createChatDialogStore`. The factory is required because the thread store must inject its own `onEvict` callback.
- `identityFor` maps a key to a dialog ID and side.
- `options` supplies `ChatStreamReducerOptions` when a key's reducer is first created. Later calls do not reconfigure that reducer.
- `onSnapshot` receives every changed snapshot for hosts that maintain their own state store.
- `siblingKeys` names other keys that can be affected by a non-delta entry, such as an approval resolution or a cross-side ticket projection.

### `BoundChatThread`

`bind(key)` returns a memoized, key-specific handle. It contains:

- `decode(raw)` — decodes a raw transport value through the key's one persistent decoder.
- `apply(entry)` — applies a decoded stream entry.
- `hydrate(messages, options)` — hydrates history for the key.
- `mutate(fn)` — runs a reducer mutation and synchronizes the snapshot.
- `mergeApprovalStatuses(statuses)` — merges persisted approval values.
- `evictionEpoch` — increments when this key's reducer is evicted and replaced.

A new handle is created after eviction. Consumers can use `evictionEpoch` to repeat one-shot setup that was applied to the previous reducer, such as restoring persisted approvals or re-establishing an unfinished-turn indicator.

### `ChatThreadHydrateOptions`

Hydration has three replay controls:

- `expectingReplay` defaults to `true`. When an incomplete assistant tail is hydrated, the reducer may adopt the next genuine replayed `start` event into that existing bubble. Set it to `false` for an idle refetch, page merge, or re-seed that is not followed by a fresh replay.
- `tailReplaysHistory` defaults to `true`. Set it to `false` when the live tail will not replay the history just supplied.
- `replayingBacklog` defaults to `false`. Set it to `true` when a newly subscribed tail is about to deliver the backlog after the history sequence. The host should close that reducer backlog mode when replay completes.

### `ChatOptimisticSend`

The optimistic-send descriptor can provide:

- `message` — a host-owned user bubble with its own identity, avatar, name, and context chips.
- `hidden` — suppresses the visible user bubble while still allowing the reducer to record a send.
- `openframeAttachments` — files drawn under the reducer-created user bubble.
- `playbookCommand` — the playbook command associated with the send.
- `email` — an email envelope. The reducer adds a `SENDING` email part to its generated user row.

## Stream Application Flow

A caller normally decodes a raw transport payload and applies the resulting entry through a bound thread. The decoder remains associated with the key for the entire sequence, so sequence-aware decoding is not reset when a component remounts.

```mermaid
sequenceDiagram
    participant Transport as Stream Transport
    participant Binding as Bound Chat Thread
    participant Store as Chat Thread Store
    participant Batch as Delta Batcher
    participant Dialog as Chat Dialog Store
    participant Reducer as Chat Stream Reducer
    Transport->>Binding: Raw chunk
    Binding->>Store: decode and apply
    Store->>Batch: Push delta entry
    Batch->>Dialog: Apply consecutive deltas about once per frame
    Dialog->>Reducer: Accumulate message state
    Reducer-->>Store: Changed reducer state
    Store-->>Binding: Cached snapshot and notifications
```

### Delta Ordering

Delta entries are passed to `createDeltaBatcher`. Consecutive compatible deltas are coalesced and applied approximately once per frame. The store preserves ordering in two important ways:

1. When the key changes, the pending batch is flushed before another key can be resolved. This prevents a pending entry from being applied to a newly created or replacement reducer.
2. If `push` rejects an entry because it is not a delta, the store flushes pending deltas and applies the non-delta entry directly. This keeps control events in the correct order relative to accumulated text.

After a batch is flushed, the store synchronizes the key that was actually flushed. This applies equally to explicit `flush()` calls and scheduled batcher flushes.

### Cross-Key Projections

Non-delta entries can affect sibling keys. For example, an approval resolution identified by request ID or a tool run identified by call ID can project into another dialog side. When `siblingKeys` is configured, the store:

1. Resolves the target key and all sibling reducers before applying the entry.
2. Applies the entry to the target dialog.
3. Synchronizes the target and each sibling.

This keeps ticket sides or other related dialogs coherent without requiring each host to manually coordinate reducer updates.

## History Hydration And Replay Adoption

`hydrate` is the only supported door for fetched history to enter a reducer. It combines three operations that must remain coordinated:

1. Replace or seed the message thread.
2. Restore the busy phase for an incomplete trailing assistant run.
3. Arm a one-time adoption flag so a replayed `start` event writes into the existing partial assistant bubble instead of creating a second bubble.

The store calls `extractIncompleteTailState` to identify an unfinished tail, such as pending approval, a running tool, or open compaction work. If the reducer is already actively `streaming`, the current turn owns its bubble. In that case, hydration updates the thread but disarms adoption so a second hydration cannot overwrite the live turn.

The adoption flag has a deliberately short lifetime. If the first applied entry after hydration is not a `start`, the store disarms the flag. This avoids allowing a later, unrelated turn to adopt a completed historical bubble.

```mermaid
flowchart TD
    Fetch["Fetch Chat History"] --> Tail["Inspect Incomplete Tail"]
    Tail --> Open{{"Reducer Already Streaming?"}}
    Open -->|"Yes"| SeedLive["Seed Messages and Disarm Adoption"]
    Open -->|"No"| Seed["Seed Messages"]
    Seed --> Busy{{"Incomplete Tail Found?"}}
    Busy -->|"Yes"| Restore["Restore Busy State"]
    Busy -->|"No"| Ready["Keep Normal State"]
    Restore --> Replay{{"Replay Expected?"}}
    Replay -->|"Yes"| Arm["Arm One-Time Start Adoption"]
    Replay -->|"No"| Ready
    Arm --> Start["Replayed Start Reuses Partial Bubble"]
    Ready --> Live["Apply Live Entries"]
    SeedLive --> Live
```

## Mutation And User Interaction APIs

### General Reducer Mutations

`mutate(key, fn)` first flushes pending deltas, resolves the reducer, invokes the callback through the dialog store, and synchronizes the key. Use it for reducer-specific commands that are not represented by a wire entry.

`mutateThread` is a read-modify-write helper over the message array. Returning the original array is a no-op and preserves snapshot identity.

### Message Operations

The store provides focused message operations:

- `upsertMessage` replaces the row with the same ID or appends a new row.
- `patchMessage` shallow-merges updates into an existing row and does nothing if the ID is absent.
- `removeMessage` removes a row and does nothing if the ID is absent.
- `prependWithBoundaryMerge` prepends an older page and can patch the message that straddles the page boundary before prepending.

These methods all go through `mutate`, so pending stream deltas are landed before a host reads or modifies the thread.

### Typing State

`setTyping(key, true)` changes only an idle reducer to `thinking`. It does not replace an already streaming phase. `setTyping(key, false)` sets the phase to `idle`.

This makes the host indicator additive: a host can show that work is beginning without interrupting an active stream.

### Approval State

`updateApprovalStatus` projects a user's decision into the reducer and cancels any pending adopt-once state. The cancellation is necessary because the backend will answer the decision by starting a new turn, not by replaying the previously hydrated assistant tail.

`mergeApprovalStatuses` incorporates persisted statuses while retaining the reducer's precedence. Stream-learned status wins over a stale host-provided value.

### Optimistic Sends

`pushOptimisticSend` routes the local send through the reducer so the reducer records the echo it expects and can consume the backend's matching `MESSAGE_REQUEST` echo once. It returns the drawn bubble ID, or `undefined` when there is no visible bubble. The returned ID can be used by a host to retract the optimistic send if necessary.

When no host-owned `message` is supplied, the reducer creates its generic user row, placeholder, and thinking phase. When a host-owned message is supplied, the store replaces the generated rows with the host message and restores the phase that existed before the send. A hidden send records the operation without drawing a visible row.

## Retention, Eviction, And Reseeding

Retention follows what is displayed. `setActiveKeys` replaces the current retained-key set and forwards the corresponding dialog identities to the dialog store. Visible keys are pinned; other reducers remain eligible for LRU eviction unless the dialog store's live-stream guard protects them.

Pinning every key ever seen would cause memory usage to grow with navigation history. The intended policy is to retain the keys currently on screen and allow non-displayed keys to leave memory safely.

### Why Eviction Parks More Than Messages

A reducer replacement cannot be initialized with messages alone. The old reducer can also contain:

- Approval statuses already resolved by the backend.
- The last applied sequence cursor.
- Pending message-request echoes.
- Trailing replay-match state.

The dialog store calls the injected `onEvict` callback with an `EvictedReducerState`. The thread store parks that state in `reseedByKey`, increments the key's `evictionEpoch`, and invalidates the old bound handle and last-synced reducer state. On the next `getReducer`, the parked state is restored before anything reads or applies to the replacement reducer.

```mermaid
flowchart TD
    Visible["Displayed Keys"] --> Retain["setActiveKeys"]
    Retain --> Dialog["Dialog Store Retention"]
    Hidden["Non-Displayed Key"] --> Lru["LRU Candidate"]
    Lru --> Live{{"Live Stream Guard?"}}
    Live -->|"Yes"| Keep["Keep Reducer"]
    Live -->|"No"| Evict["Evict Reducer"]
    Evict --> Park["Park Messages, Cursor, Approvals, and Echoes"]
    Park --> Epoch["Increment Eviction Epoch"]
    Epoch --> Replace["Create Replacement Reducer"]
    Replace --> Restore["Restore Parked State Before Read"]
```

Eviction is therefore transparent to the logical thread: the next binding gets a new handle and epoch, but the replacement reducer resumes with the state needed to avoid duplicate replay, reappearing approval actions, or lost pending echoes.

## Lifecycle Operations

### `restart`

`restart(key)` starts a key over for a dialog re-entry. It deletes the key's decoder, clears pending adoption, and calls `resetForDialogSwitch` on the reducer. Approval statuses learned by the reducer are kept, because an approval ID belongs to the backend even when the displayed dialog changes.

### `drop`

`drop(key)` completely removes a key. It:

1. Deletes the bound handle.
2. Flushes pending batches.
3. Releases the key from active retention.
4. Removes the dialog reducer.
5. Clears snapshot and synchronization caches.
6. Deletes the decoder and any parked eviction state.
7. Clears adoption and epoch state.
8. Removes the key from `knownKeys`.

A dropped key is intentionally forgotten. If it is used again, it starts as a fresh sequence that the host must seed or hydrate.

### `knownKeys`

`knownKeys()` returns keys that have been seen and not dropped. It is useful for diagnostics and host-level coordination, but it does not imply that every returned key still has an in-memory reducer: a non-displayed key may have been evicted and will be reseeded when accessed.

## Subscription And Host Integration

The store supports two integration patterns:

- A React binding can use `snapshotOf` and `subscribe` to implement an external-store subscription. `subscribe` is global and receives a notification for any changed key.
- A non-React host can provide `onSnapshot` and keep snapshots in its own state container, such as Zustand.

`sync` suppresses notifications when the reducer state identity has not changed. This works with the reducer's reference-preserving behavior and prevents redundant host updates during high-frequency streaming.

A typical integration sequence is:

```typescript
const threads = createChatThreadStore({
  identityFor: key => ({ dialogId: key, side: "primary" }),
  onSnapshot: (key, snapshot) => renderThread(key, snapshot),
});

const thread = threads.bind("dialog-123");
const entry = thread.decode(rawChunk);
thread.apply(entry);

threads.setActiveKeys(["dialog-123"]);
```

The exact `ChatDialogSide` value and reducer options are host-specific. The important integration rules are to keep one store for the desired lifetime, keep one bound key per logical sequence, and hydrate a fetched history before replaying the corresponding live tail.

## Consistency Invariants

The implementation relies on several invariants that maintain correctness under streaming and remounts:

- One key has one decoder for its current sequence.
- One key maps to one stable dialog ID and side.
- A batch is flushed before a key-changing mutation or direct non-delta application.
- A snapshot is published only after the reducer state changes.
- A visible key is retained; a hidden key is eligible for LRU eviction.
- Eviction parks the complete reducer state, not just the message array.
- Hydration disarms adoption when an active stream already owns the turn.
- Adopt-once is disarmed by the first non-`start` entry.
- Mutations preserve the original message array when there is no change.
- Dropping a key clears all sequence-related state so the next use starts cleanly.

## Operational Guidance

### Use The Store As The Thread Boundary

Use `bind(key)` for transport decoding and stream application, and use the store methods for history and user-driven mutations. Avoid reaching into the underlying dialog store from a host unless the integration specifically requires the lower-level API.

### Flush Before Read-Modify-Write Work

The public mutation methods already flush the delta batcher. If an integration needs to inspect state after manually queuing transport work, call `flush()` first so the read reflects all pending deltas.

### Retain Only Displayed Threads

Call `setActiveKeys` whenever the visible chat selection changes. Retaining every key defeats the store's memory bound and prevents the dialog store from evicting inactive reducers.

### Treat Eviction Epoch As A Reinitialization Signal

When a bound handle changes after eviction, repeat one-shot setup associated with the reducer instance. Do not assume that a previously held `BoundChatThread` remains current after its key is evicted.

### Distinguish Restart From Drop

Use `restart` when the dialog changes but backend approval knowledge should survive. Use `drop` when the key and its sequence are no longer part of the host's state and all reducer, decoder, snapshot, and parked state should be discarded.

## Summary

The Chat Thread Store provides the durable boundary between chat transports, reducers, and views. Its central design choices are per-key stateful decoding, ordered delta batching, reference-stable snapshots, replay-aware hydration, optimistic reducer-mediated sends, and complete eviction reseeding. Together, these choices let a chat panel disappear and return without losing a live turn while still bounding memory for inactive conversations.

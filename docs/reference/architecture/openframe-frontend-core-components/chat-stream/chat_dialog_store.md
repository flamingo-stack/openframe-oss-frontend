# Chat Dialog Store

The Chat Dialog Store is a framework-free registry for chat stream reducers. It maintains one `ChatStreamReducer` for each `(dialogId, side)` pair, keeps reducer state alive beyond component unmounts, and exposes the external-store contract used by chat thread consumers.

The module is implemented in the OpenFrame Frontend Core library and is consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The authoritative implementation is [`chat-dialog-store.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/chat-dialog-store.ts).

## Purpose and Scope

The Chat Dialog Store solves four related problems:

- It gives each dialog side a stable, independently mutable stream reducer.
- It exposes immutable snapshots and subscriptions suitable for `useSyncExternalStore`.
- It projects only approval resolutions and tool execution updates across sides of the same dialog.
- It bounds memory with LRU eviction while preserving live, streaming, and not-yet-retained threads.

Text, thinking, participant rows, and other ordinary stream content remain side-local. Cross-side behavior is deliberately narrow so that one side cannot accidentally render another side's complete conversation.

## Position in the Chat Stream

The store is the lifecycle and coordination layer around `ChatStreamReducer`. The reducer owns message assembly, sequence deduplication, optimistic echoes, streaming phases, approval status, and thread commands. The store owns reducer lookup, retention, eviction, notifications, snapshots, and cross-side projections.

```mermaid
flowchart TD
    Host["Chat Thread Host"] -->|"getReducer, retain, subscribe"| Store["Chat Dialog Store"]
    Host -->|"getSnapshot"| Store
    Store -->|"apply and mutate"| Reducer["Chat Stream Reducer"]
    Reducer -->|"immutable state"| Store
    Store -->|"subscriber notification"| Host
    Stream["Chat Stream Entries"] -->|"apply"| Store
    Store -->|"approval and tool projections"| Other["Other Sides of Same Dialog"]
```

## Core Concepts

### Dialog And Side Keys

Every reducer is indexed by a composite key containing a dialog identifier and a side identifier. The default side is `main`. A side is an arbitrary string, allowing hosts to model multiple views or participants without changing the store implementation.

The key is formed with a null-character separator. This keeps dialog and side boundaries unambiguous for the internal `Map` while leaving both public values as strings.

### Reducer State

A reducer snapshot contains:

- `messages`: the current assembled chat messages.
- `streamingPhase`: whether a turn is idle or active.
- `writingMessageId`: the message currently receiving stream content, if any.
- `dialogTokenUsage`: token usage information when available.
- `liveModel`: provider, model label, and context-window metadata when available.
- `approvalStatuses`: the store's known status for approval request identifiers.

Some reducer bookkeeping is intentionally outside the render snapshot. The store parks and restores the last applied sequence, pending optimistic echoes, and trailing-replay state because those values are required for lossless recreation after eviction.

### Creation Options

`CreateReducerOptionsFn` receives `dialogId` and `side` and returns reducer options. The function is consulted only when a reducer is first created. Options may be supplied per `getReducer` call or through `defaultCreateOptions` on the store.

The default is important for keys first touched by `apply` or `mutate`. If those operations create a reducer without host-specific settings, a later `getReducer` call cannot retroactively change the instance's creation semantics.

## Public API

### `createChatDialogStore(options?)`

Creates an isolated store. The optional `CreateChatDialogStoreOptions` supports:

- `maxReducers`: LRU capacity, clamped to at least one and defaulting to `DEFAULT_MAX_REDUCERS`, which is `10`.
- `defaultCreateOptions`: creation options for reducers materialized by `apply` or `mutate`.
- `onEvict`: callback invoked after an LRU key is dropped, with the dropped key and its parked state.

A store is independent from other store instances, although a module-scoped store can outlive individual React renders or requests.

### `getReducer(dialogId, side?, createOptions?)`

Creates or returns the reducer for a key. Existing reducers are marked most-recently used. A newly created reducer is temporarily placed in the pending-retain protection set because a React host may obtain it during render and call `retain` only from an effect.

This method may synchronously evict older eligible reducers. Eviction notifications are deferred to a microtask so a render-time lookup does not synchronously notify other components.

### `apply(dialogId, side, entry)`

Applies one `ChatStreamEntry` to the selected side, then performs the permitted cross-side projections. If the key does not exist, `apply` creates it using `defaultCreateOptions`.

Only these chunks cross to other sides:

- `tool-approval-response`, unless the chunk is the tool's own-row grant.
- `tool-input-available`.
- `tool-input-error`.
- `tool-output-available`.
- `tool-output-error`.

An approval response normally becomes an approval-status projection. An own-row grant and tool input or output chunks become merge-only tool projections. The projection is recomputed from the receiving reducer's state and does not re-enter that reducer's sequence stream.

### `mutate(dialogId, side, fn)`

Runs an adapter or host command against a reducer and returns the callback's result. The callback receives the reducer instance, so it can perform commands such as history initialization, optimistic sends, phase changes, approval updates, or dialog resets.

The reducer's wrapped `onChange` callback notifies store subscribers after reducer changes.

### `subscribe(listener)`

Registers a listener and returns an idempotent unsubscribe-by-set-removal function. Notifications are broad: subscribers should read the snapshot for the key they own and rely on snapshot identity to avoid unnecessary work.

### `getSnapshot(dialogId, side?)`

Performs a pure lookup. It never creates a reducer. Unknown keys return one shared frozen `EMPTY_STATE`, which provides referential stability for external-store consumers.

Keeping reads pure prevents server rendering from accumulating reducers and prevents a React snapshot read from mutating the store.

### `getServerSnapshot()`

Always returns the shared frozen empty state. The store has no per-request server reducer map, so live thread state is hydrated on the client rather than rendered as a live server snapshot.

### `retain(dialogId, side?)`

Pins a key against LRU eviction and returns an idempotent release function. Retention is refcounted, so nested consumers can independently retain and release the same key.

Retention does not create a reducer. This lets a host declare liveness before or after the reducer exists. The first retain also removes the key from pending-retain protection.

### `setRetained(keys)`

Maintains a store-level policy set of retained keys. New keys are retained before old keys are released, so a key present in both sets never briefly becomes evictable. Policy retains are independent from component-level `retain` handles.

### `remove(dialogId, side?)`

Drops one side or all sides of a dialog. It notifies only when at least one reducer was actually removed. It intentionally does not clear retention counts: a still-mounted consumer must continue protecting its key if a later render recreates the reducer.

## Cross-Side Projection Rules

The store first applies the incoming entry to its originating reducer. It then scans reducers whose keys share the same dialog identifier and excludes the originating side.

```mermaid
flowchart TD
    Entry["Incoming Chat Stream Entry"] --> Origin["Apply to Origin Side"]
    Origin --> Chunks["Inspect Entry Chunks"]
    Chunks --> Approval{{"Approval Response?"}}
    Approval -->|"Yes"| OwnGrant{{"Own-Row Grant?"}}
    OwnGrant -->|"Yes"| ToolGrant["Project Tool Chunk"]
    OwnGrant -->|"No"| ApprovalProjection["Project Approval Resolution"]
    Approval -->|"No"| ToolChunk{{"Tool Input or Output?"}}
    ToolChunk -->|"Yes"| ToolProjection["Project Tool Chunk"]
    ToolChunk -->|"No"| LocalOnly["Keep Side-Local"]
    ToolGrant --> OtherSides["Other Sides of Same Dialog"]
    ApprovalProjection --> OtherSides
    ToolProjection --> OtherSides
```

### Approval Resolution

For a normal `tool-approval-response`, the store derives the resulting approval status and calls `projectApprovalResolution` on every other side. The optional resolver name is preserved for display metadata.

The response does not get re-injected as a sequence-bearing event. Each receiving reducer updates its local approval map directly, preserving its own sequence gate and avoiding duplicate stream processing.

### Tool Run Projection

Tool input and output chunks are projected with `projectToolChunk`. The receiving reducer performs a merge-only update keyed by the tool call. It does not create a tool card that belongs exclusively to another side.

The own-row grant is treated as a tool projection rather than an approval-status update because the report that grants the tool's own row belongs with the tool run's cross-side state.

## Memory Management And Eviction

### LRU Ordering

The reducer map's insertion order is the recency order. Touching an existing key removes and reinserts it at the tail. The first eligible key is therefore the least recently used.

The store evicts until the map is at or below `maxReducers`, except when eligible keys are unavailable. The effective map size can exceed the configured cap while keys are retained, streaming, or awaiting their first retain.

### Eligibility

A key is not evictable when:

1. Its retain count is greater than zero.
2. Its reducer is in a non-idle streaming phase.
3. It is in the pending-retain protection set.
4. It is the key currently being created or written by the active operation.

A mid-stream reducer is protected because dropping it would lose the visible turn while the host's sequence cursor still considers the stream caught up.

### Pending Retain Protection

React commonly obtains a reducer during render and calls `retain` from an effect. The store therefore protects all newly created public `getReducer` keys until their first retain, rather than protecting only the newest key.

`MAX_PENDING_RETAIN_KEYS` is `256`. It bounds abandoned render-created keys and concurrent renders that never commit. Once the bound is exceeded, the oldest pending key falls through to ordinary LRU eligibility.

Event-phase creation by `apply` and `mutate` does not enter this group protection. Those methods use the reducer only during the operation and must allow event bursts to converge back toward the configured cap.

## Eviction And Rehydration

When an eligible key is evicted, the store captures an `EvictedReducerState` before deleting the reducer. The payload contains:

- `messages`, for the current rendered thread.
- `approvalStatuses`, which may contain resolutions absent from the next history page.
- `lastAppliedSeq`, needed to prevent replaying already consumed events.
- `pendingEchoes`, needed to prevent an in-flight own message from rendering as a duplicate bubble.
- `trailingReplayMatched`, needed to avoid delivering a matched trailing prompt twice.

The `onEvict` callback is invoked only for LRU eviction, after the key has been removed. Hosts should treat it as a signal to schedule rehydration rather than synchronously updating state during render.

A recreated reducer should be restored with its `initializeWithState` operation. Re-seeding messages alone is insufficient: it would reset the sequence gate, discard approval resolutions, and lose optimistic-echo deduplication.

```mermaid
sequenceDiagram
    participant Host as Host
    participant Store as Chat Dialog Store
    participant Reducer as Stream Reducer
    participant Callback as Eviction Callback
    Host->>Store: getReducer(dialog, side)
    Store->>Store: Find least-recently-used eligible key
    Store->>Reducer: Capture state and bookkeeping
    Store->>Store: Delete evicted key
    Store-->>Callback: onEvict(dialog, side, parked)
    Host->>Store: getReducer(dialog, side)
    Store->>Reducer: Create pristine reducer
    Host->>Store: mutate and initializeWithState(messages, extras)
    Reducer-->>Store: Notify subscribers
```

## Notification And Snapshot Semantics

Reducer creation and eviction can occur during render, so the store separates mutation from notification:

- Reducer changes invoke the wrapped reducer `onChange`, which first calls the caller's callback and then notifies subscribers.
- LRU eviction schedules notification with `queueMicrotask` when available.
- The promise fallback reports listener errors explicitly.
- `remove` notifies synchronously only when a key was actually removed.
- Pure snapshot reads never notify and never create entries.

The shared frozen empty state is used for both absent client keys and server snapshots. This guarantees stable identity for repeated reads of an absent key.

## Lifecycle Flows

### Mounting A Chat Thread

1. The host calls `getReducer` during render.
2. The store returns or creates the reducer and marks a new public key as pending retain.
3. The host reads the reducer state through `getSnapshot`.
4. After commit, the host calls `retain` and receives a release function.
5. Stream events arrive through `apply`, while host commands use `mutate`.
6. Unmounting releases the retain; it does not necessarily remove the reducer immediately.

### Switching Dialogs

A host can retain the new key before releasing the old one, using either explicit retain handles or `setRetained`. This preserves continuity during a panel transition and avoids a temporary unpinned interval.

The reducer's own dialog-switch reset preserves approval status semantics as defined by the reducer. If the store has evicted the reducer, the host should use the parked state supplied through `onEvict` when recreating it.

### Streaming A Turn

```mermaid
flowchart LR
    Transport["Chat Transport"] --> Entry["Chat Stream Entry"]
    Entry --> Apply["Store.apply"]
    Apply --> Reducer["Origin Reducer"]
    Reducer --> Phase["Streaming Phase and Messages"]
    Apply --> Projection["Allowed Cross-Side Projection"]
    Projection --> Peer["Peer Reducer"]
    Peer --> PeerState["Peer Approval or Tool State"]
    Phase --> Snapshot["getSnapshot"]
    PeerState --> Snapshot
    Snapshot --> View["Chat Thread View"]
```

When the turn ends, the reducer becomes idle and can become an LRU eviction candidate unless it is retained. During the turn, it remains protected even if it is old.

## Integration Guidance

- Supply `defaultCreateOptions` whenever reducer behavior depends on host identity or echo policy.
- Call `retain` for every live non-React consumer; React effects are not the only valid host lifecycle.
- Always release retain handles, and rely on their idempotence when cleanup can run more than once.
- Treat `onEvict` as asynchronous recovery work. Do not synchronously set component state from the callback.
- Restore all parked fields, not only messages, after an eviction.
- Use `apply` for wire entries and `mutate` for adapter commands. Do not directly replace the reducer object while a consumer is mounted.
- Expect cross-side projections to be limited to approvals and tool runs. Ordinary message content is intentionally not mirrored.
- Keep `getSnapshot` reads pure and call `getReducer` explicitly when materialization is required.

## Failure Modes And Safeguards

| Risk | Store safeguard |
| --- | --- |
| A visible but quiet panel is evicted | Refcounted `retain` protection |
| A turn disappears during streaming | Non-idle reducers are not evictable |
| A reducer created during concurrent render is dropped before its effect | Bounded pending-retain protection |
| Resolved approval becomes actionable after recreation | Park and restore `approvalStatuses` |
| Replayed events are applied twice | Park and restore `lastAppliedSeq` |
| An optimistic user bubble is duplicated | Park and restore `pendingEchoes` |
| React is notified during render | Defer eviction notification to a microtask |
| SSR grows a process-global reducer map | Keep `getSnapshot` and `getServerSnapshot` pure |
| A no-op removal wakes every subscriber | Notify only after an actual deletion |

## Constants And Defaults

| Constant | Value | Meaning |
| --- | ---: | --- |
| `DEFAULT_DIALOG_SIDE` | `main` | Side used when callers omit `side` |
| `DEFAULT_MAX_REDUCERS` | `10` | Default LRU reducer capacity |
| `MAX_PENDING_RETAIN_KEYS` | `256` | Maximum render-created keys awaiting first retain |

## Ownership And Dependency Context

The module belongs to the `chat-stream` area of the `openframe-frontend-core` library rather than defining application-specific UI. It depends directly on:

- The chat protocol UI chunks for approval-status extraction and own-row grant detection.
- The sibling chat stream reducer for state transitions, sequence handling, optimistic echoes, and projection methods.
- The consuming chat thread host for subscription, retention, history hydration, and rehydration policy.

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package preview version recorded for this application. The module itself does not publish a separate artifact or endpoint; it is a reusable client-side state-management primitive.

## Summary

The Chat Dialog Store is a bounded, externally subscribable registry that keeps chat stream reducers stable across UI lifecycles. Its design separates side-local conversation state from the two kinds of state that must be shared across dialog sides, protects live work from eviction, and makes eviction recoverable by preserving non-refetchable reducer bookkeeping. The result is a store that supports concurrent rendering, streaming chat, SSR-safe snapshots, multi-panel retention, and lossless dialog rehydration.

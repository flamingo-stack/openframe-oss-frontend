# Chat Dialog Store

The Chat Dialog Store is a framework-free registry of `ChatStreamReducer` instances keyed by `(dialogId, side)`. It keeps reducer state available beyond component mounts, supplies stable snapshots for external-store consumers, and coordinates the narrowly defined cross-side projections.

## Responsibilities

- Create or retrieve reducers with `getReducer`.
- Apply wire entries with `apply` and adapter commands with `mutate`.
- Notify subscribers after state changes.
- Provide pure `getSnapshot` and an empty server snapshot.
- Protect live reducers with refcounted `retain` handles and policy retention.
- Bound inactive state with LRU eviction.
- Park messages, approvals, sequence cursors, pending echoes, and replay flags during eviction.

## Cross-Side Rules

The originating side receives the entry first. Only approval responses and tool input/output chunks are projected to other sides of the same dialog. Projections update peer state directly and do not re-enter its sequence stream. Tool projections are merge-only, so a side cannot acquire a tool card that it does not already own.

## Eviction Safety

`maxReducers` defaults to `10` and is clamped to at least one. Retained keys, non-idle reducers, and newly created public keys waiting for their first retain are skipped. The pending-retain set is capped at `256` to protect concurrent renders without allowing abandoned keys to grow forever.

`onEvict` receives an `EvictedReducerState` after removal. Hosts should restore the payload through `initializeWithState`; messages alone do not preserve approval monotonicity, replay sequence gates, or optimistic echo suppression. Eviction notifications are deferred when eviction occurs during render.

## Snapshot Semantics

`getSnapshot` never materializes a reducer. Unknown keys return one shared frozen empty state, making repeated absent-key reads referentially stable and preventing server-side reads from accumulating module-scoped reducers. `getServerSnapshot` always returns that same empty state.

## Lifecycle Guidance

Call `getReducer` to materialize a key, retain it while a panel or non-React host is live, and release the returned handle exactly once. Use `setRetained` when a host owns a changing set of panels, because additions are retained before removals are released. Use `remove` only for an intentional host-driven drop.

## Source

The implementation is supplied by the OpenFrame OSS Library: [chat-dialog-store.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/chat-dialog-store.ts).

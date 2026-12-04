# Chat Thread Hooks

The Chat Thread Hooks module provides the React-facing view of one keyed chat thread. It contains one public hook, `useChatThread`, implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by applications in this repository.

The hook deliberately keeps orchestration in `ChatThreadStore`. It subscribes a component to the store, reads a stable snapshot for one key, and retains the corresponding dialog while that component is mounted. The store therefore remains the owner of reducer state, streaming state, hydration, mutation, and eviction policy.

## Module Scope

| Item | Details |
| --- | --- |
| Public hook | `useChatThread` |
| Source library | `@flamingo-stack/openframe-frontend-core` |
| Consumed version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Source file | [`use-chat-thread.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/use-chat-thread.ts) |
| Runtime role | React client hook over an external chat-thread store |

## Architecture Overview

`useChatThread` is an adapter rather than a second state container. A component supplies a `ChatThreadStore` and a key. The hook derives a key-specific snapshot, subscribes to all store changes, and pins the key's `(dialogId, side)` identity for the lifetime of the component.

```mermaid
flowchart LR
    Component["Chat UI Component"] --> Hook["useChatThread"]
    Hook -->|"snapshotOf(key)"| ThreadStore["ChatThreadStore"]
    Hook -->|"subscribe(listener)"| ThreadStore
    Hook -->|"identityOf(key)"| Identity["Dialog Identity"]
    Hook -->|"retain(dialogId, side)"| DialogStore["ChatDialogStore"]
    ThreadStore --> Reducer["Chat Stream Reducer"]
    ThreadStore --> DialogStore
    Reducer --> Snapshot["ChatThreadSnapshot"]
    Snapshot --> Hook
```

The surrounding chat engine supplies the store and performs operations such as hydration, streaming entry application, optimistic sends, approval updates, and eviction. The hook exposes only the resulting snapshot to the rendering component.

## Public API

### `useChatThread`

```typescript
function useChatThread<K extends string>(
  store: ChatThreadStore<K>,
  key: K,
): ChatThreadSnapshot
```

The generic key type ensures that the key accepted by the hook matches the key type used by the supplied store. The return value is the latest `ChatThreadSnapshot` for that key.

### Snapshot Shape

The snapshot contains the renderable thread and the reducer state needed by hosts that render additional chat status:

| Field | Purpose |
| --- | --- |
| `messages` | The current ordered chat messages. The reference remains stable while the reducer thread is unchanged. |
| `phase` | The current streaming phase, including idle or active processing states. |
| `streamingId` | The assistant message receiving output from an open stream, or `null` when no stream is open. |
| `state` | The complete reducer state, including values such as token usage, approvals, and model information. |

The hook does not clone or transform this snapshot. Consumers should treat it as the store's read model and use store operations for writes.

## How the Hook Works

### Snapshot Selection

The hook creates a memoized snapshot reader:

1. It calls `store.snapshotOf(key)` to select the requested thread.
2. It passes that reader to `useSyncExternalStore` as the client snapshot function.
3. It also passes the same reader as the server snapshot function.
4. React re-renders the component when the store publishes a change through its subscription.

Using `useSyncExternalStore` gives React a consistent external-store integration, including protection against observing a partially updated store during concurrent rendering.

### Subscription Management

The subscription callback calls `store.subscribe(listener)`. The store subscription is store-wide rather than key-specific, so any published snapshot change can notify the listener. React then re-reads the memoized key-specific snapshot and updates the component only when the selected snapshot has changed according to React's external-store rules.

The subscription callback is memoized by `store`. The snapshot callback is memoized by both `store` and `key`. This prevents avoidable unsubscribe and resubscribe cycles when the hook receives the same store and key across renders.

### Retention While Visible

After obtaining the key's identity with `store.identityOf(key)`, the hook retains the associated dialog and side in an effect:

```typescript
const { dialogId, side } = store.identityOf(key)
useEffect(() => store.store.retain(dialogId, side), [store, dialogId, side])
```

The retention effect runs whenever the store or resolved identity changes. The return value from `retain` is used as the effect cleanup, so unmounting the component or changing identity releases the retention handle.

Retention prevents the visible thread from being evicted. Without it, the underlying dialog store could replace a reducer while a component is still displaying the thread. The store documents this replacement as publishing an empty snapshot, so retention is part of the hook's correctness contract, not merely a cache optimization.

## Render And Retention Lifecycle

```mermaid
sequenceDiagram
    participant View as Chat UI Component
    participant Hook as useChatThread
    participant React as React External Store
    participant Threads as ChatThreadStore
    participant Dialog as ChatDialogStore

    View->>Hook: Render with store and key
    Hook->>Threads: snapshotOf(key)
    Hook->>React: Register subscribe and snapshot reader
    React-->>View: Return ChatThreadSnapshot
    Hook->>Threads: identityOf(key)
    Hook->>Dialog: retain(dialogId, side)
    Threads->>React: Notify subscribed listener
    React->>Threads: Read snapshotOf(key)
    Threads-->>View: Render updated snapshot
    View-->>Hook: Unmount or identity changes
    Hook->>Dialog: Release retention handle
```

## Data Flow Through the Chat Engine

The hook sits at the read boundary of a larger state pipeline. Incoming history and stream entries are processed by the store and reducer before the hook reads them.

```mermaid
flowchart TD
    History["Fetched Chat History"] --> Hydrate["ChatThreadStore hydrate"]
    Wire["Live Stream Entry"] --> Decode["Key Bound Decoder"]
    Decode --> Apply["Reducer Apply"]
    Hydrate --> Apply
    Apply --> Delta["Delta Batcher"]
    Delta --> Flush["Store Synchronization"]
    Flush --> Cached["Cached ChatThreadSnapshot"]
    Cached --> Read["useChatThread Read"]
    Read --> Render["Chat Thread Rendering"]
    Render --> Action["User or Host Action"]
    Action --> Mutate["Store Mutation"]
    Mutate --> Apply
```

This separation has several consequences:

- Hydration and stream replay must use the store's hydration and reducer paths rather than modifying the returned `messages` array directly.
- Streaming output, approvals, optimistic sends, and history merges remain consistent because the store controls reducer ordering and synchronization.
- A component can render `messages`, `phase`, and `streamingId` from one coherent snapshot.
- Retention is established against the dialog store identity resolved for the key, not against an independently maintained component cache.

## Component Interaction

```mermaid
flowchart TD
    Host["Chat Host"] --> Store["ChatThreadStore"]
    Host --> Hook["useChatThread"]
    Hook --> Snapshot["ChatThreadSnapshot"]
    Store --> StoreOps["Hydrate, Mutate, Apply, Restart"]
    StoreOps --> Reducer["ChatStreamReducer"]
    Reducer --> SnapshotCache["Snapshot Cache"]
    SnapshotCache --> Snapshot
    Store --> IdentityLookup["identityOf(key)"]
    IdentityLookup --> Retain["Dialog Retention"]
    Retain --> Eviction["Eviction Protection"]
```

The host normally owns the store lifetime, while the hook owns only the component's subscription and retention lifecycle. This allows several views to observe different keys in the same store without duplicating reducer state.

## Usage Pattern

A component uses the hook to read a thread and delegates all writes to the store or a bound thread handle:

```tsx
'use client'

import { useChatThread } from '@flamingo-stack/openframe-frontend-core'

export function ChatThreadView({ store, threadKey }) {
  const snapshot = useChatThread(store, threadKey)

  return (
    <section aria-live="polite">
      {snapshot.messages.map((message) => (
        <article key={message.id}>{message.text}</article>
      ))}
      {snapshot.phase !== 'idle' && <p>Assistant is working</p>}
    </section>
  )
}
```

The exact message fields and streaming-phase values are defined by the library's chat types. A host should use the typed `ChatMessage` and `StreamingPhase` definitions available from the library rather than assuming that every message has displayable plain text.

## State And Eviction Semantics

The store can evict and replace a key's reducer when it is no longer retained. `useChatThread` prevents that for the dialog currently represented on screen. This is important when a stream is active, when an unfinished turn is being replayed, or when the view is the only consumer keeping a dialog live.

The retention behavior is keyed by the identity returned from `identityOf(key)`:

1. The hook resolves the key to a dialog identifier and side.
2. The effect retains that pair in the underlying `ChatDialogStore`.
3. The dialog store excludes the retained pair from eviction.
4. React cleanup releases the pair when the view leaves the screen.
5. If the key resolves to a different identity, React cleans up the old effect and retains the new identity.

The store configuration requires a stable mapping from a key to its `(dialogId, side)` pair for the store's lifetime. If a varying identity is needed, encode that variation in the key or provide a store designed for that mapping.

## Integration Contracts

### Store Contract

The supplied store must implement the `ChatThreadStore` interface, including:

- `snapshotOf(key)` for the latest key-specific snapshot.
- `subscribe(listener)` for publication notifications.
- `identityOf(key)` for dialog retention.
- `store.retain(dialogId, side)` returning a cleanup function.

The hook does not validate these methods at runtime. Passing an incompatible object will fail when React renders or when the retention effect executes.

### React Contract

The hook is a client-side React hook and must run in a React component or another custom hook. It relies on `useCallback`, `useEffect`, and `useSyncExternalStore`; it must not be called conditionally or from ordinary non-React code.

The server snapshot reader is the same key-specific reader used on the client. The store should therefore make `snapshotOf(key)` safe to call during the render phase and should provide a deterministic initial snapshot for the rendering environment.

### Mutation Contract

`useChatThread` is read-only. To change a thread, use the store's supported operations, such as `hydrate`, `mutate`, `mutateThread`, `upsertMessage`, `patchMessage`, `removeMessage`, `setTyping`, or `pushOptimisticSend`. Direct mutation of `snapshot.messages` bypasses publication and reducer invariants.

## Operational Considerations

- **Keep the store stable:** Recreating the store on every render changes the subscription and retention dependencies and can discard the intended store lifetime.
- **Keep keys stable:** A changing key intentionally switches the selected thread and causes a new snapshot reader and retention identity to be used.
- **Do not retain manually in the component:** The hook already pins the visible dialog. Additional retention can complicate ownership and cleanup.
- **Use store synchronization paths:** Stream deltas and history merges may depend on batching, replay state, and reducer adoption flags that are not visible in the hook.
- **Expect store-wide notifications:** A notification does not necessarily mean that every key changed. The hook reselects the requested key through `snapshotOf(key)`.
- **Render from one snapshot:** Read related fields such as `messages`, `phase`, and `streamingId` from the same returned object to preserve a coherent render.

## Testing Focus

Tests around consumers of Chat Thread Hooks should verify behavior rather than implementation details:

1. A component renders the snapshot returned for its supplied key.
2. A store notification causes the component to read the latest snapshot.
3. The hook retains the dialog identity on mount.
4. Cleanup releases retention on unmount.
5. Changing the key releases the old identity and retains the new one.
6. Store mutations flow through the store and become visible after publication.
7. An evicted or restarted key produces the store's new snapshot rather than stale component-local state.

The hook itself has no child modules and no local persistence, network request, or UI markup. Those concerns belong to the chat engine and its store, reducer, transport, and host components.

## Source Reference

The implementation is maintained in the upstream library source file [`use-chat-thread.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/use-chat-thread.ts). The frontend application consumes the published `@flamingo-stack/openframe-frontend-core` artifact rather than reimplementing the hook locally.

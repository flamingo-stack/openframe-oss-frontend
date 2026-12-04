# Chat Engine

## Purpose

The Chat Engine module is the framework-independent orchestration layer for OpenFrame chat sessions. It combines transport ports, history backends, reducer-backed thread state, streaming lifecycle management, optimistic sends, approval state, and optional multi-side dialog projection.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The documented source is the pinned library revision [chat engine source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/chat-thread-store.ts). The package is consumed at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The module deliberately separates policy from presentation:

- The engine owns decoding, reducer state, streaming phases, history hydration, replay handling, optimistic echoes, approvals, and dialog lifecycle.
- A transport owns how a turn reaches the backend and how live chunks arrive.
- A history backend owns dialog lists, persisted messages, and dialog mutations.
- Chat surfaces consume the resulting unified state rather than creating competing subscriptions or thread stores.

## Architecture Overview

```mermaid
flowchart LR
    Surface["Chat Surface"] --> Context["Chat Engine Context"]
    Context --> Engine["Chat Engine State"]
    Engine --> Threads["Chat Thread Store"]
    Threads --> Reducers["Dialog Reducers"]
    Threads --> Decoder["Per-Key Decoder"]
    Engine --> Transport["Chat Transport"]
    Engine --> History["Chat History Backend"]
    Transport --> Live["Live Tail or Stream"]
    History --> GraphQL["GraphQL or Host API"]
    Live --> Threads
    GraphQL --> Threads
```

A host normally creates one engine for the lifetime of a session and provides it through `ChatEngineProvider`. Panels, drawers, history rails, and embedded chat surfaces can then share the same active dialog list, live tail, and thread state.

## Module Components

The Chat Engine components come from the following library files:

| Area | Responsibility | Source |
| --- | --- | --- |
| Dialog sides | Encodes `(dialog, side)` identities and projects cross-side updates | [`chat-dialog-sides.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/chat-dialog-sides.ts) |
| Provider context | Shares one `UnifiedChatState` with descendant surfaces | [`chat-engine-context.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/chat-engine-context.tsx) |
| Reducer options | Configures identity, echo ownership, and model metadata callbacks | [`chat-thread-reducer-options.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/chat-thread-reducer-options.ts) |
| Thread store | Owns decoders, batching, snapshots, hydration, retention, eviction, and mutations | [`chat-thread-store.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/chat-thread-store.ts) |
| Transport ports | Defines live-tail and request-response stream contracts | [`chat-transport.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/chat-transport.ts) |
| Mingo history | Adapts OpenFrame GraphQL dialog and message operations | [`mingo-graphql-history.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/mingo-graphql-history.ts) |

## Core Data Flow

A normal live-tail turn follows this sequence:

```mermaid
sequenceDiagram
    participant Surface as "Chat Surface"
    participant Engine as "Chat Engine"
    participant Thread as "Thread Store"
    participant Tail as "Live Tail"
    participant Backend as "Chat Backend"

    Surface->>Engine: Send text and context
    Engine->>Thread: Push optimistic send
    Engine->>Backend: Publish message
    Backend-->>Tail: Ordered UI chunks
    Tail->>Engine: Deliver chunk
    Engine->>Thread: Decode and apply chunk
    Thread-->>Surface: Publish stable snapshot
    Tail-->>Engine: Reconnect or replay signal
    Engine->>Backend: Refetch history when required
    Engine->>Thread: Hydrate and reconcile
```

For a stream transport, the response itself is the answer:

```mermaid
flowchart TD
    Start["User Send"] --> Open["Open Stream Turn"]
    Open --> Chunks["Async UI Chunks"]
    Chunks --> Decode["Decode Per Dialog Key"]
    Decode --> Apply["Apply to Thread Reducer"]
    Apply --> Snapshot["Publish Snapshot"]
    Open --> Refused["Turn Refused"]
    Refused --> Error["Expose Server Message"]
```

## Thread Store

`ChatThreadStore` is the central state boundary. It is framework-free and can outlive the panel that currently renders a conversation. Its public operations include:

- `bind` creates a memoized per-key handle containing `decode`, `apply`, `hydrate`, `mutate`, and approval-status merging.
- `snapshotOf` returns the latest `ChatThreadSnapshot` containing messages, streaming phase, streaming assistant id, and the complete reducer state.
- `subscribe` notifies consumers after changed snapshots.
- `hydrate` restores persisted messages and optionally prepares the reducer for an incoming replay.
- `apply` preserves event ordering, batches compatible deltas, and projects non-delta events to sibling keys.
- `pushOptimisticSend` records the expected backend echo and optionally draws a host-provided user message.
- `setTyping`, `updateApprovalStatus`, `mergeApprovalStatuses`, and message mutation methods support host-driven UI state.
- `setActiveKeys` pins visible keys while allowing inactive reducers to be reclaimed.
- `restart` resets a dialog sequence while retaining learned approval status; `drop` removes it completely.

### Snapshot Stability

Snapshots and message arrays are reference-stable when the reducer state has not changed. This prevents every streaming chunk from remounting inline cards and other message descendants. Consumers should treat `ChatMessage` objects as reducer-owned values and use the store mutation methods rather than replacing state outside the reducer.

### Delta Batching

Consecutive compatible delta entries are coalesced by the shared delta batcher and applied approximately once per animation frame. A non-delta entry flushes pending deltas before it is applied. This preserves ordering while reducing render frequency during token streaming.

### History Hydration And Replay

Hydration coordinates three pieces of state:

1. The persisted message thread.
2. The busy or streaming phase inferred from an incomplete assistant tail.
3. The one-shot adopt flag that lets a replayed `start` continue an existing partial assistant bubble.

`ChatThreadHydrateOptions` controls whether a replay is expected, whether the tail can repeat history, and whether the reducer is currently replaying a backlog. A hydration that is not followed by a fresh replay must disable the replay expectation.

### Retention And Eviction

The store retains exactly the active keys supplied to `setActiveKeys`. Other reducers are subject to least-recently-used eviction, except that a live stream is guarded from eviction. Eviction parks the full reducer state, including sequence cursors, approval statuses, pending echoes, and replay flags. The next access reseeds the replacement reducer before a caller can observe it.

This is important because restoring only messages would lose stream sequence state and approval resolution state. `BoundChatThread.evictionEpoch` lets React consumers repeat one-shot initialization after a reducer has been replaced.

## Dialog Sides

`createChatDialogSidesStore` builds a thread store for dialogs containing multiple sides, such as a ticket with a client conversation and an admin conversation. `chatDialogSideKey` uses a control-character separator so dialog ids and side names remain unambiguous. `chatDialogSideOf` reverses that encoding and treats an unqualified key as the default side.

```mermaid
flowchart LR
    Dialog["One Dialog"] --> Client["Client Side Thread"]
    Dialog --> Admin["Admin Side Thread"]
    Client --> Projection["Approval or Tool Projection"]
    Admin --> Projection
    Projection --> Client
    Projection --> Admin
```

A non-delta event is applied to the originating side and then synchronized to all configured sibling sides. Each side can receive its own reducer options through the `options` callback. This allows an engine to render one side while another engine or surface renders the other side from the same underlying dialog store.

## Transport Contracts

### Live Tail Transport

`ChatLiveTailTransport` represents a publish-plus-subscribe backend. A host provides `useLiveTail`, `publish`, and optionally `fetchChunks`, `stop`, approval handlers, and escalation handlers.

Important capabilities:

- `replays` indicates whether reconnects replay missed events.
- `awaitsSubscription` delays publishing until the tail confirms that it is subscribed.
- `fromSeq` tells a replaying tail where persisted history ends.
- `onConnect` requests back-fill for a non-replaying tail.
- `onResync` requests history refetch after a replaying tail catches up.
- `onReplayComplete`, `onSubscribed`, and `onCatchUpStart` expose lifecycle boundaries needed for safe send and hydration ordering.

`natsWsLiveTail` adapts the plain NATS WebSocket subscription. It does not replay, so reconnect gaps are filled through `fetchChunks`. `jetStreamLiveTail` adapts an ordered JetStream subscription and starts after the history sequence. It uses `useRedeliveryGate` before chunks reach the engine.

### Stream Transport

`ChatStreamTransport` represents a request whose response is an `AsyncIterable<UiChunk>`. A turn is either a user message or an approval response. The backend can mint a dialog on the first request through `dialogIdOf`.

`ChatTurnRefused` distinguishes a deliberate backend refusal from an unknown execution outcome. A refusal may include a user-facing `serverMessage`; transport or server failures that do not establish whether the request ran must not be treated as a clean refusal.

## At-Least-Once Delivery

`redeliveryGate` keeps the highest `streamSeq` delivered for the current dialog. A numbered payload is delivered only when its sequence is greater than the previous sequence. Unnumbered payloads pass through. Switching dialogs resets the sequence cursor.

```mermaid
flowchart TD
    Event["Incoming Payload"] --> Numbered{{"Has Stream Sequence?"}}
    Numbered -->|"No"| Deliver["Deliver"]
    Numbered -->|"Yes"| Newer{{"Sequence Is Newer?"}}
    Newer -->|"Yes"| Remember["Remember Sequence"]
    Remember --> Deliver
    Newer -->|"No"| Drop["Drop Redelivery"]
```

The gate is intentionally per dialog. It prevents duplicate text and duplicate rows after reconnects without suppressing unsequenced control events.

## Reducer Options And Model Metadata

`chatThreadReducerOptions` creates options lazily per key. The configuration supports:

- `ownEchoIncludesAdmin`, needed when the viewer is an operator and their own message is echoed with admin ownership.
- `selfUserId`, supplied as a thunk so a reducer created before sign-in does not permanently capture an old identity.
- `onMetadata`, which receives normalized model display name, model name, provider, and context window when a reducer emits model metadata.

Options are read when a reducer is first created. Hosts that need changed identity or configuration should restart or drop the relevant key rather than assuming an existing reducer will be rebuilt automatically.

## Provider Context

`ChatEngineProvider` stores a `UnifiedChatState` returned by the host's engine hook. `useChatEngineContext` returns that state or `null` when no provider is present.

This nullable behavior supports two modes:

- A session-level host provides one engine so every descendant shares state.
- A self-contained panel can detect the absence of a provider and create its own engine.

The provider does not alter engine behavior or merge multiple engines. It is a dependency-injection boundary intended to prevent duplicate dialog lists, tails, and thread stores.

## OpenFrame GraphQL History Adapter

`createMingoGraphqlHistory` adapts the standard history contract to OpenFrame GraphQL documents. It supports optional chat type filtering, email message fields, attachment fields, cursors, and page limits. A missing GraphQL message connection is represented as an empty page with no cursor.

`createMingoGraphqlDialogs` supplies the dialog-list and dialog-mutation capabilities expected by `ChatHistoryBackend`:

- Dialog pages are sorted by descending last activity and use cursor pagination.
- Active and archived dialogs use separate status filters.
- Dialog rows can include pending approvals, unread counts, attachment counts, owner identity, and generated-title state.
- Dialog records include token usage, stream state, and optional cache-token and compaction-threshold data.
- Rename, archive, unarchive, and compact operations route through the corresponding GraphQL mutations and surface user errors.

Token-usage split reads are bounded by a four-second wait. A timeout pauses split requests for one minute; a schema refusal pauses them for thirty minutes. Other transient failures do not create a pause, allowing the next read to retry.

## Backend Capability Model

`ChatHistoryBackend` is capability-based. Absent methods hide the corresponding affordance instead of forcing every backend to implement dialog management. The available capabilities cover:

- Dialog listing and archived-dialog listing.
- Persisted message pages.
- Dialog creation and direct dialog lookup.
- Compact, delete, rename, archive, and unarchive operations.

`ChatRememberedDialog` provides a small persistence port for restoring the last open dialog. The engine reads it when mounting and writes when the active dialog changes; the storage mechanism remains a host concern.

## Integration Guidance

A host integrating the module should follow this order:

1. Select one transport type for the engine lifetime: live tail or stream.
2. Provide a history backend for the dialog and message operations the UI should expose.
3. Create one thread store for the session and keep it above transient panels.
4. Hydrate history before enabling a replaying tail, passing the correct last sequence and replay options.
5. Mark rendered keys active with `setActiveKeys` and release them when surfaces stop displaying them.
6. Route all incoming chunks through the bound key decoder and `apply` method.
7. Use the store's optimistic-send and approval methods instead of writing directly to message arrays.
8. Mount `ChatEngineProvider` around every surface that should share the engine.

## Operational Invariants

- One session should have one authoritative engine per chat domain.
- A decoder must remain paired with the reducer sequence for its key.
- Pending deltas must flush before switching keys or applying a non-delta event.
- A replaying tail must be deduplicated by stream sequence before reducer application.
- Hydration replay flags must be disarmed when no genuine replay follows.
- Active display keys should be pinned, but historical keys should not be pinned indefinitely.
- Evicted state must be reseeded before the replacement reducer is read.
- A self-user identity should be supplied lazily when authentication can complete after engine creation.

## Testing Considerations

Tests should exercise the state transitions rather than only rendered output:

- Optimistic sends consume only the matching backend echo and do not consume another user's identical message.
- Delta batching preserves order around non-delta entries.
- Hydration of an unfinished tail restores the correct busy state and adopts exactly one replayed start.
- Eviction and reseeding preserve sequence cursors, approval statuses, and pending echoes.
- Cross-side projections update sibling threads without duplicating the originating entry.
- Redelivery gates reject old numbered chunks, pass new chunks, pass unnumbered chunks, and reset on dialog changes.
- GraphQL history handles empty connections, missing dialogs, user errors, token split timeouts, and schema refusals.

## Source Boundaries

The Chat Engine documentation covers the provided engine components from the shared library. Presentation components, chat protocol definitions, stream reducers, NATS subscription hooks, and unified state types are dependencies of this module and remain owned by their respective library areas. Their behavior is referenced here only where it is necessary to explain an engine contract.

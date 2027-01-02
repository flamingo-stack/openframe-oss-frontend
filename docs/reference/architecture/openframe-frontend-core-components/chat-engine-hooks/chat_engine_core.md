# Chat Engine Core

The Chat Engine Core module is the host-independent orchestration layer for OpenFrame chat experiences. It presents one `UnifiedChatState` to a React host while hiding the differences between streaming transports and live-tail transports, server-backed dialog history, optimistic sends, approval actions, reconnects, and thread persistence.

The module is implemented in the OpenFrame OSS Library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact. The primary implementation files are:

- [`use-chat-engine.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-chat-engine.ts)
- [`use-chat-thread.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-chat-thread.ts)

## Purpose and Scope

Chat Engine Core coordinates the complete lifecycle of a chat dialog:

- Selects or creates the active dialog.
- Connects a host-provided transport to live chunks or streamed turns.
- Hydrates a thread from historical messages.
- Merges history with live events without losing optimistic rows or duplicating replayed events.
- Publishes user messages, including attachments, playbook metadata, context items, and email envelopes.
- Handles approvals, escalation offers, stopping, failed sends, and refused sends.
- Maintains connection, loading, usage, model, pagination, and dialog capability state.
- Exposes stable actions and derived messages for chat UI components.

The engine does not own a concrete network protocol. Instead, the host supplies a `ChatTransport` and, optionally, a `ChatHistoryBackend`. This keeps the same chat behavior usable by different products and transport implementations.

## Architectural Overview

```mermaid
flowchart LR
    Host["Chat Host"] --> Engine["useChatEngine"]
    Engine --> State["UnifiedChatState"]
    State --> UI["Chat UI"]
    Engine --> Transport["ChatTransport"]
    Engine --> History["ChatHistoryBackend"]
    Engine --> Store["ChatThreadStore"]
    Transport --> Processor["Chunk Processing"]
    History --> Hydration["History Processing"]
    Processor --> Store
    Hydration --> Store
    Store --> Thread["Active Thread Snapshot"]
    Thread --> State
```

The host configures the engine, but the engine owns coordination. The resulting state is intentionally presentation-oriented: the UI receives messages, actions, dialog information, loading flags, connection state, usage information, and capability-gated commands rather than needing to understand transport details.

## Core Components

### `UseChatEngineConfig`

`UseChatEngineConfig` is the integration contract. Its required `transport` identifies how messages and turns move. Optional `history` methods enable managed dialog lists and server-backed history. Other options customize the assistant identity, authors, approvals, refresh behavior, model labels, direct mode, dialog sides, and host callbacks.

Important configuration groups include:

| Configuration area | Representative options | Responsibility |
| --- | --- | --- |
| Transport | `transport` | Publishes messages, opens turns, receives live events, and performs stop or approval operations. |
| History | `history` | Fetches dialogs, dialog records, message pages, and optional rename, archive, delete, restore, and compaction operations. |
| Selection | `dialogId`, `rememberDialog` | Makes selection controlled by the host, managed by the engine, or remembered across reloads. |
| Thread storage | `store`, `side` | Provides a persistent thread store and optionally separates dialog sides. |
| Presentation | `assistantName`, `assistantAvatar`, `authors`, `avatarUrlOf` | Supplies names and faces for rendered rows. |
| Commands | `slashCommands`, `tableIdForDocumentType` | Enables Display and Discuss actions for referenced records. |
| Reliability | `refresh`, `sendFailureText`, `sendRefused`, `debug` | Controls recovery polling, failure rows, refusal handling, and diagnostics. |
| Chat semantics | `directMode`, `directMessages`, `observers`, `sendSupersedesPending` | Adapts the engine to human takeover, direct messages, chunk observers, and pending-card behavior. |

### `UseChatEngineOptions`

`UseChatEngineOptions.active` gates network work. When it is `false`, the engine stops tail subscriptions, back-fill, history reads, and dialog-list loading while retaining the thread state. This allows a host to keep the engine mounted while a chat mode is hidden.

### `useChatThread`

`useChatThread` is the small React adapter around `ChatThreadStore`. It uses `useSyncExternalStore` to subscribe to one keyed snapshot and calls `retain` while that key is visible. Retention prevents an on-screen thread from being evicted or replaced with an empty reducer while the component is mounted.

### Thread Stores

The engine uses an internal store when a host does not provide one. A host can instead provide a module-level store to preserve threads across engine unmounts. When `side` is configured, the store key combines the dialog and side; the engine rejects an incompatible store so that a dialog side cannot accidentally be treated as a separate dialog.

Approval statuses are also maintained globally for the engine instance. When the user switches dialogs, those statuses are merged into the newly active reducer so that a resolved approval cannot become actionable again merely because the dialog was re-entered.

## Transport Modes

Chat Engine Core supports two transport families. The transport kind is fixed for the lifetime of the engine.

```mermaid
flowchart TD
    Start["Engine Starts"] --> Kind{{"Transport Kind?"}}
    Kind -->|"stream"| Stream["useStreamTurns"]
    Kind -->|"live tail"| Tail["useLiveTail"]
    Stream --> StreamChunks["UiChunk Turn Events"]
    Tail --> TailChunks["Raw Live Chunks"]
    StreamChunks --> Reducer["ChatThreadStore Reducer"]
    TailChunks --> Catchup["Catch-up Buffer When Needed"]
    Catchup --> Processor["useChatChunkProcessor"]
    Processor --> Reducer
    Reducer --> Unified["UnifiedChatState"]
```

### Stream Transport

A stream transport delegates turn execution to `useStreamTurns`. Sending, answering, and stopping are turn operations. A newly created dialog can be minted by the server during the first turn; the engine aliases the new dialog to the in-progress thread, updates selection, inserts a temporary list row, and avoids re-reading the same turn as duplicate history.

Stream chats may have no dialog list and therefore behave as a single-thread chat. In that case, the engine does not expose dialog selection to the UI.

### Live-Tail Transport

A live-tail transport exposes a subscription hook and may also support publishing, stopping, approval, escalation, and replay. The engine processes live events through `useChatChunkProcessor`. If the tail cannot replay, `useChunkCatchup` buffers and back-fills missed chunks around the history read. If it replays from a sequence, the engine passes the highest safe historical stream sequence as `fromSeq`.

A tail can declare that it awaits subscription. The engine delays a publish until the dialog is subscribed, preventing an answer from being lost between the publish and the subscription. The wait is bounded and turns into a connection failure if the dialog never becomes subscribable.

## Dialog Selection and Lifecycle

Selection has three modes:

1. **Managed mode**: available when `history.fetchDialogs` exists. The engine owns the list, search, scope, and selection.
2. **Controlled mode**: available when the host provides `dialogId` without managed history. The host owns selection, including an explicit `null` selection.
3. **Internal mode**: used when neither managed nor controlled selection is supplied. The engine uses `selectDialog` and can remember the selected dialog.

The lifecycle of a managed dialog is shown below.

```mermaid
sequenceDiagram
    participant User
    participant Engine as Chat Engine
    participant History as History Backend
    participant Store as Thread Store
    participant Transport

    User->>Engine: Select or create dialog
    Engine->>Store: Select keyed thread
    Engine->>History: Fetch dialog record and first history page
    History-->>Engine: Record and messages
    Engine->>Store: Hydrate historical thread
    Engine->>Transport: Subscribe or open live turn
    User->>Engine: Send message
    Engine->>Store: Add optimistic row and placeholder
    Engine->>Transport: Publish or send turn
    Transport-->>Engine: Chunks or streamed output
    Engine->>Store: Reduce events into thread
    Engine-->>User: Updated UnifiedChatState
```

Dialog creation distinguishes between an intent-only dialog and a dialog created with an initial send. Intent-only creation may require a short re-read because the server may not expose the dialog immediately. A dialog created with a send keeps the optimistic thread and skips a first history hydration that would otherwise clear or duplicate the in-flight turn.

## History Hydration and Pagination

History is loaded per dialog and guarded against stale asynchronous responses. Each page read is tagged with its dialog and load sequence. If the user changes dialogs while a request is pending, the old response cannot write into the new thread.

The first page is the hydration boundary. Its behavior depends on transport state:

- A clean thread is hydrated from processed historical messages.
- A thread with an in-flight send prepends history before the optimistic rows.
- A re-read preserves older loaded pages and rows drawn by the live tail during the read.
- A replaying tail resumes after the maximum safe `streamSeq` in history.
- A missing or failed page records a dialog error and can cause an unread, empty dialog to be left.

Older pages are loaded through `loadMoreMessages` using the returned cursor. A failed older page stops repeated attempts until another successful read clears the failure marker.

```mermaid
flowchart TD
    Open["Open Dialog"] --> First["Read First History Page"]
    First --> Result{{"Page Result?"}}
    Result -->|"messages"| Process["processHistoricalMessages"]
    Result -->|"missing"| Missing["Set Dialog Error or Leave Empty Dialog"]
    Result -->|"failed"| Failed["Set History Failure"]
    Process --> Merge{{"Live Thread Already Has Rows?"}}
    Merge -->|"yes"| Prepend["Prepend History Around Optimistic or Live Rows"]
    Merge -->|"no"| Hydrate["Hydrate Thread"]
    Prepend --> Sequence["Record Highest Stream Sequence"]
    Hydrate --> Sequence
    Sequence --> Tail["Start or Resume Tail"]
    Tail --> More{{"Older Cursor?"}}
    More -->|"yes"| Older["Load Older Page on Demand"]
    More -->|"no"| Ready["History Ready"]
    Older --> ProcessOlder["Process and Prepend Older Messages"]
    ProcessOlder --> Ready
```

## Live Event Processing and Reconciliation

Live events pass through a common reducer pipeline. The engine may transform raw chunks first, then sends them through catch-up processing when a non-replaying tail is buffering. Replay and catch-up flags prevent historical rows, live rows, and replayed rows from producing duplicates.

The engine tracks several boundaries:

- The highest historical stream sequence.
- Whether a replay has completed for the active dialog.
- Whether a catch-up backlog window is open.
- Whether a first history page is still pending.
- Whether a live tail is subscribed.
- Whether the server has indicated an active turn.

When a replay or resynchronization starts, a bounded backlog window protects optimistic echo handling. On resynchronization, the engine closes that window and reloads history. A ten-second cap prevents a broken resync signal from keeping replay protection enabled forever.

## Sending Messages

`sendMessage` provides one send path for normal text, attachments, playbooks, context items, email replies, hidden messages, and card actions.

The normal live-tail path is:

```mermaid
flowchart TD
    Compose["Composer or Card Action"] --> Optimistic["Push Optimistic Send"]
    Optimistic --> Target{{"Dialog Available?"}}
    Target -->|"no"| Create["Create and Open Dialog"]
    Target -->|"yes"| Prepare["Prepare Publish"]
    Create --> Prepare
    Prepare --> FirstPage{{"First History Page Ready?"}}
    FirstPage -->|"no"| WaitPage["Wait for First Page"]
    FirstPage -->|"yes"| Subscription{{"Tail Subscription Required?"}}
    WaitPage --> Subscription
    Subscription -->|"yes"| WaitTail["Wait for Subscription"]
    Subscription -->|"no"| Publish["Publish Message"]
    WaitTail --> Publish
    Publish --> Result{{"Publish Result?"}}
    Result -->|"success"| Echo["Process Echo and Turn Chunks"]
    Result -->|"refused"| Retract["Retract Optimistic Send"]
    Result -->|"failed"| Failure["Keep Failure Row or Reset Phase"]
    Echo --> Done["Update UnifiedChatState"]
    Retract --> Done
    Failure --> Done
```

Before publishing, playbook metadata is converted into command records and attached to context items. The engine can supersede the latest pending approval or escalation offer when configured to do so. A send waits behind earlier unsent sends for the same dialog.

A stopped unsent send is consumed locally and never reaches the server. A transport refusal retracts the optimistic bubble and placeholder. Other failures use `sendFailureText`; by default the error text becomes a failed turn row.

## Approvals and Escalation Offers

For live-tail transports, approval and escalation methods are capability-gated by the functions exposed on the transport. Approving an approval request optimistically marks it approved and locks the composer. Rejecting it marks it rejected but leaves the composer available for correction. If the backend operation fails, the engine rolls the optimistic state back and invokes `onActionError`.

Escalation offers use the same optimistic pattern. The selected resolution is projected immediately, then restored to pending if the backend answer fails.

Stream transports use `answerTurn` instead. While a stream answer is open, the engine exposes the stream-specific action set and does not expose live-tail approval methods.

## Direct Mode and Human Messages

`directMode` acts as a barrier on the thread reducer. When enabled, assistant chunks are dropped from the point of takeover, before a direct message arrives on the wire. An echoed direct message closes the turn opened by the viewer so that later content is not written into its placeholder.

The engine also supports email sends through `emailOfSend`. The optimistic row is drawn as an email envelope and remains in a sending state until history returns the stored message.

## Refresh and Recovery

The optional `refresh` configuration provides bounded polling for state that may change without a corresponding event:

- The dialog list and open dialog record use `intervalMs`.
- `awaitingTitleMs` shortens polling while a generated title is pending.
- `expectingMs` shortens polling when the host expects a list change.
- `busyMs` checks a locked composer and releases it when the record says the server is idle and no newer event arrived.
- `allowed` prevents reads while a session is signed out or the view is not eligible to refresh.

`soonestRefreshMs` selects the smallest positive sooner interval and otherwise returns the normal interval. Undefined or non-positive sooner values are ignored.

## Usage and Model State

The engine derives model and token information from several sources, in priority order:

1. The currently live model metadata.
2. The newest historical assistant answer, when `historyModelLabel` is supplied.
3. The host's baseline `modelProvider` and `modelLabel`.

Context budget selection similarly prefers the open dialog record, then dialog usage, then the live model context window. During a turn, the engine keeps the budget captured when the turn started so a model setting change does not change the meaning of an in-progress turn.

For stream transports, the newest assistant message with usage supplies input, output, context, cache-hit, and breakdown data. The breakdown parser safely handles incomplete wire objects and normalizes missing output or thinking-budget values to zero.

## Display and Discuss Commands

`displayCommandFor` resolves a record reference to a slash command with a `display` action. It first tries the reference's `sourceRepo`, then the table mapped from the document type. The command argument prefers a metadata slug, then a sanitized title, then the record id. If no matching command exists, the Display action is omitted rather than emitting an unusable command.

`discussRef` builds a discussion prompt. For a live-tail transport it includes the reference in the prompt. For a stream transport it also supplies an `entityIdFilter` containing the resolved table id and record id, allowing retrieval to be narrowed without relying solely on prompt text.

## Returned `UnifiedChatState`

The returned state groups data and commands for the UI:

| State group | Examples |
| --- | --- |
| Messages and actions | `messages`, `actions`, `displayRef`, `discussRef` |
| Turn control | `sendMessage`, `stopMessage`, `clearMessages`, `streamingPhase`, `writingMessageId` |
| Dialog navigation | `dialogs`, `activeDialogId`, `selectDialog`, `startNewDialog` |
| Dialog mutations | `renameDialog`, `archiveDialog`, `deleteDialog`, `reloadDialogs` |
| History | `reloadHistory`, `loadMoreMessages`, `hasMoreMessages`, `dialogError` |
| Loading and connection | `isLoading`, `isMessagesLoading`, `isDialogsLoading`, `connectionState` |
| Usage and model | `currentProvider`, `currentModelLabel`, context and token fields, `currentUsageBreakdown` |
| Capabilities | `dialogCapabilities`, `displayApprovalTypes`, `isCompacting` |

Capabilities are omitted or disabled when the corresponding backend operation is absent. Consumers can therefore render controls from state rather than duplicating transport checks.

## Invariants and Failure Boundaries

The implementation protects several important invariants:

- A stale history request cannot mutate a newly selected dialog.
- A side-aware engine must use a side-aware thread store.
- The active transport kind cannot change during the engine lifetime.
- A send cannot be published before the required history or subscription boundary is ready.
- A failed optimistic approval or escalation answer is reversible.
- A refused send removes its optimistic rows, while a later send failure can remain visible.
- A retained visible thread is not evicted by the external store.
- Replay and catch-up processing must not duplicate messages already held by history.
- A lost turn-ending event can be recovered by an idle record refresh.

## Integration Guidance

A host integrating Chat Engine Core should:

1. Supply a stable transport kind and implement the operations appropriate for that transport.
2. Provide a history backend when the host needs dialog lists, server-side search, or historical pagination.
3. Choose controlled selection only when the host genuinely owns the active dialog.
4. Use a shared `ChatThreadStore` when reopening a chat should preserve an in-progress turn.
5. Set `active` to `false` for hidden modes to stop network work without discarding state.
6. Wire `onActionError`, `observers`, and `debug` to the host's diagnostics and telemetry strategy.
7. Render controls from `dialogCapabilities` and the presence of returned actions instead of assuming every backend supports every operation.
8. Treat `dialogError`, `connectionState`, and loading fields as independent signals: a readable dialog can be connecting, and a connected dialog can still be hydrating history.

## Summary

Chat Engine Core is the convergence point for OpenFrame's chat behavior. `useChatEngine` turns transport and history capabilities into a single state machine for dialogs, threads, turns, approvals, replay, recovery, and UI actions. `useChatThread` supplies the React subscription boundary while the external thread store preserves reducer state beyond the lifetime of an individual render tree. Together they allow different chat hosts to share consistent behavior while retaining control over their transport, history backend, identity, and presentation.
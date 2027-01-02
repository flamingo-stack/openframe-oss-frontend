# Chat Engine Hooks

## Purpose

The Chat Engine Hooks module is the orchestration layer for OpenFrame's unified chat experience. It combines a transport, optional dialog-history backend, and a thread store into one `UnifiedChatState` consumed by chat panels, composers, message lists, approval cards, and dialog navigation.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). This repository consumes that artifact through the pinned prerelease package URL recorded in the repository ecosystem metadata. The source files documented here are maintained in the library rather than directly in this application's checkout:

- [use-chat-engine.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-chat-engine.ts)
- [use-chat-thread.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-chat-thread.ts)
- [use-dialog-create.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-dialog-create.ts)
- [use-new-dialog.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-new-dialog.ts)
- [use-stream-turns.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-stream-turns.ts)

## Responsibilities

The Chat Engine Hooks module centralizes behavior that would otherwise be duplicated by each chat host:

- Selects and retains the active dialog and its thread.
- Supports controlled, engine-managed, and one-thread dialog selection.
- Hydrates history, merges refreshes, loads older pages, and protects against stale asynchronous responses.
- Connects live-tail transports through catch-up, replay, resynchronization, and chunk processing.
- Executes request-response stream turns, including optimistic sends, stop, abort, and approval responses.
- Creates dialogs lazily or explicitly and coordinates sends that occur while creation is pending.
- Applies approval and escalation outcomes with rollback when the backend operation fails.
- Exposes dialog actions, message actions, model and token usage, connection state, and loading state.
- Translates record actions such as Discuss and Display into chat commands.

## Architecture Overview

A host supplies the transport and, when needed, the history backend. The engine adapts both into the same state contract. A live-tail transport receives events independently from sends, while a stream transport returns chunks from each request. Both paths write through the same thread-store reducers.

```mermaid
flowchart LR
    Host["Chat Host"] --> Engine["useChatEngine"]
    Engine --> Selection["Dialog Selection"]
    Engine --> History["History Backend"]
    Engine --> Transport["Chat Transport"]
    Engine --> Thread["Chat Thread Store"]
    History --> Hydration["History Hydration"]
    Transport --> LiveTail["Live Tail or Stream"]
    LiveTail --> Processor["Chunk Processing"]
    Hydration --> Thread
    Processor --> Thread
    Thread --> State["Unified Chat State"]
    State --> Composer["Composer and Dialog UI"]
    State --> Messages["Message and Approval UI"]
```

## Transport Modes

### Live-Tail Mode

A live-tail transport subscribes to a dialog and delivers events as they occur. The engine can back-fill missed chunks, resume from a stored stream sequence, buffer live events during hydration, and replay after a reconnect or gap. Sends use transport commands such as publish, stop, approve, reject, and escalation resolution.

This mode is appropriate when the backend owns the ongoing agent execution and the browser observes a dialog stream.

### Stream Mode

A stream transport opens a request for each user message or approval response. The engine reads `UiChunk` values until the request finishes, applies them to the current thread, and tracks the stream's open state. A stream can also receive a dialog identifier minted by the server on the first send.

This mode is appropriate when the request itself owns the answer lifecycle.

```mermaid
flowchart TD
    Start["User Send"] --> Mode{{"Transport Mode?"}}
    Mode -->|"Live tail"| Publish["Publish to Dialog"]
    Publish --> Subscribe["Tail Subscription"]
    Subscribe --> Catchup["Catch Up and Process Chunks"]
    Mode -->|"Stream"| OpenTurn["Open Stream Turn"]
    OpenTurn --> UiChunks["Read UiChunk Values"]
    UiChunks --> Reducer["Apply Thread Reducer"]
    Catchup --> Reducer
    Reducer --> Unified["Unified Chat State"]
```

## Core State Model

`useChatEngine` returns a `UnifiedChatState` containing four broad groups of state:

1. **Thread presentation**: messages, writing message id, streaming phase, loading flags, compaction state, and connection state.
2. **Dialog management**: dialog rows, active dialog, selection, creation state, pagination, search, archive, rename, delete, and refresh errors.
3. **Commands**: send, stop, clear, start a new dialog, reload history, load more messages, Discuss, Display, and approval actions.
4. **Usage and model metadata**: provider, model label, context window, input and output tokens, context tokens, cache hit rate, and usage breakdown.

The engine keeps thread data in a `ChatThreadStore`. If a host does not provide a store, the engine creates one for the component lifetime. A module-level store can preserve threads across unmounts, allowing a reopened chat to show a turn that is still in progress. The active thread is retained by `useChatThread` while it is displayed so store eviction cannot replace it with an empty reducer.

## Dialog Selection and Thread Identity

The engine supports three selection strategies:

- **Managed selection**: enabled when `history.fetchDialogs` exists. The engine owns the dialog list and selected dialog.
- **Controlled selection**: enabled when no dialog-list backend exists but the host supplies `dialogId`. The host owns selection, including an explicit `null` selection.
- **Internal selection**: used when neither managed nor controlled selection is supplied. The engine owns the selected dialog.

A dialog without an id uses the draft key. When a dialog has sides, such as separate end-user and technician views, the key combines the dialog id and side. The engine validates that a side-aware store is supplied for this configuration.

```mermaid
flowchart TD
    Input["Host Configuration"] --> Managed{{"History Lists Dialogs?"}}
    Managed -->|"Yes"| ManagedSelection["Engine-Managed Selection"]
    Managed -->|"No"| Controlled{{"Host Supplies Dialog Id?"}}
    Controlled -->|"Yes"| ControlledSelection["Controlled Selection"]
    Controlled -->|"No"| InternalSelection["Engine-Owned Selection"]
    ManagedSelection --> Key["Dialog or Dialog-Side Key"]
    ControlledSelection --> Key
    InternalSelection --> Key
    Key --> Retained["Retained Chat Thread"]
```

## History Hydration and Refresh

The first history page is a synchronization boundary. The engine records the highest stream sequence in the page, hydrates the reducer, and starts or resumes the tail from that sequence where supported. It preserves rows drawn during a reload and prevents an older page from landing after a newer first page has replaced it.

History reads are associated with their dialog id and guarded by monotonically increasing request counters. A slow request for a dialog that the user has left cannot write into the newly selected thread. Missing first pages can cause an unread dialog to be left, while a newly created intent dialog receives a short reread opportunity because the server may not expose it immediately.

The refresh configuration supports:

- Normal list and record refresh intervals.
- Faster polling while a generated title is pending.
- Faster polling while the host expects an external state change.
- Busy polling to release a lock when the server reports idle after a lost turn end.
- An `allowed` callback to suppress reads while signed out or hidden.

## Sending and Optimistic Updates

A send first creates an optimistic user row and assistant placeholder in the relevant thread. The engine then waits for prerequisites when necessary:

1. The dialog's first history page must finish if it is still loading.
2. A live tail must be subscribed when publishing before subscription could lose the answer.
3. Earlier sends waiting for the same dialog must be ordered first.
4. Pending approval or escalation cards may be superseded when the host enables that behavior.
5. The transport publishes the message, including playbook and context-record metadata.

A send refusal retracts its optimistic rows. Other failures retain a failure row when `sendFailureText` returns text. A stop cancels sends that have not reached the backend and asks the backend to stop an active server turn when appropriate.

## Approval and Escalation Handling

Live-tail approvals are resolved optimistically in the reducer and sent through the transport. Approval locks the composer while the agent continues; rejection leaves the composer available for correction. If the backend call fails, the engine restores the pending status and invokes `onActionError`.

Stream approvals are handled as a new request. The relevant tool parts are marked as answered, the answer continues the card's message when possible, and the resulting chunks are applied to the same thread. A refused approval receives a definitive refusal message. A cut or ambiguous failure receives an unknown-outcome message so the user does not blindly retry an action that may have run.

## Record Actions

`displayCommandFor` finds a slash command that exposes the `display` action for either the record's source repository or its document type. It selects a slug when available, then a sanitized title, then the record id, and encodes that value as a command argument. If no suitable command exists, the Display action is omitted.

`discussRef` uses the record reference to build a Discuss prompt. Stream transports additionally receive an entity-id filter containing the resolved table and record id, while live-tail transports receive a prompt that includes the reference directly.

## Usage and Model Reporting

The engine reports the newest available model and usage information. A live model metadata chunk takes precedence, followed by the newest answer's history model, then the host's baseline model. Context budget selection prefers the open dialog record, then dialog usage, then the live model's context window.

A turn captures the budget it started with so a model change during an answer does not change the displayed budget halfway through the turn. Stream usage can include token pairs for rewriters, classifiers, summarizers, and routed answers; malformed or absent wire values are normalized to safe defaults.

## Component Documentation

The implementation is split into the following focused documents:

- [Chat Engine Core](chat_engine_core.md) — engine configuration, selection, thread subscription, refresh, history, transport integration, and the unified state returned to hosts.
- [Dialog Lifecycle](dialog_lifecycle.md) — dialog creation tracking, draft behavior, clearing, new-dialog commands, and optimistic first sends.
- [Stream Turns](stream_turns.md) — request-response turns, streamed chunks, approval answers, naming races, stop, abort, and outcome handling.

## Operational Flow

```mermaid
sequenceDiagram
    participant Host as "Chat Host"
    participant Engine as "Chat Engine"
    participant History as "History Backend"
    participant Transport as "Chat Transport"
    participant Store as "Thread Store"

    Host->>Engine: Mount with transport and optional history
    Engine->>History: Fetch dialog record and first page
    History-->>Engine: Dialog record and messages
    Engine->>Store: Hydrate selected thread
    Engine->>Transport: Subscribe or prepare stream
    Host->>Engine: Send message
    Engine->>Store: Add optimistic user row and placeholder
    Engine->>Transport: Publish or open turn
    Transport-->>Engine: Chunks and lifecycle events
    Engine->>Store: Apply reducer updates
    Store-->>Engine: Updated snapshot
    Engine-->>Host: Unified chat state
```

## Invariants and Failure Boundaries

- A stale history or record request must not mutate the currently selected dialog.
- A side-aware dialog must use a side-aware store.
- A stream turn writes only while its request owns the stream; aborting a turn prevents late chunks from changing the active thread.
- A live-tail replay and history hydration must deduplicate rows rather than create duplicate user or assistant messages.
- Optimistic approval state is rolled back when its transport command fails.
- A failed or refused send must leave the composer and thread in a coherent state.
- The engine must remain usable when optional history capabilities are absent; each dialog capability is exposed only when its backend callback exists.

## Integration Guidance

Hosts should provide stable transport semantics and treat the engine as the single owner of chat orchestration. Configure `active` to pause network work without discarding the thread, provide `store` when threads must survive component remounts, and use `refresh.allowed` to avoid background reads when the chat is not visible. For a controlled host, keep `dialogId` authoritative and use the returned commands only for operations that do not change host-owned selection.

For contribution or runtime changes, consult the source links above and keep transport, history, reducer, and message-protocol contracts aligned. The Chat Engine Hooks module depends on those contracts rather than defining the wire protocol itself.

# Chat Stream Reducer

The Chat Stream Reducer is the framework-free state coordinator for OpenFrame chat streams. It converts ordered stream entries into an immutable chat-thread snapshot while coordinating live assistant output, participant messages, approvals, direct-mode takeover, optimistic sends, history hydration, and reconnect replay.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source file is [`chat-stream-reducer.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/chat-stream-reducer.ts).

## Purpose And Scope

Chat Stream Reducer provides one accumulation path for three input sources:

- Hub or SSE streams decoded into UI chunks.
- NATS or JetStream entries decoded into sequenced chunks.
- Historical messages restored into the reducer through `initializeWithState`.

It owns thread-level behavior around the lower-level chunk accumulator, including:

- Streaming phase and current writing-message ownership.
- Sequence-based idempotency for at-least-once delivery.
- Optimistic user sends and one-shot echo suppression.
- Participant, direct, and system message projection.
- Approval status memory and replay resolution.
- Direct-mode barriers after a technician takes over.
- History coverage stamps used during live/history merging.
- Parking and restoring reducer bookkeeping across dialog-store eviction.

The reducer does not render UI, perform network requests, schedule timers, or depend on React. Hosts provide stream entries and adapter commands, then consume the reducer's state snapshot.

## Architectural Position

Chat Stream Reducer sits inside the `chat-stream` area of the OpenFrame frontend core. It uses the chat protocol's chunk application and message models, while dialog stores and chat-engine adapters drive its command surface.

```mermaid
flowchart LR
    HubStream["Hub Stream"] --> Decoder["Stream Decoder"]
    NatsStream["NATS Stream"] --> Decoder
    History["History Hydration"] --> Reducer["Chat Stream Reducer"]
    Decoder --> Entries["Sequenced Chat Stream Entries"]
    Entries --> Reducer
    Protocol["Chat Protocol Chunk Utilities"] --> Reducer
    DialogStore["Dialog Store"] --> Reducer
    Reducer --> Snapshot["Chat Reducer State"]
    Snapshot --> Renderers["Chat Renderers"]
    Reducer --> Effects["Metadata Effects"]
    Effects --> Host["Host Integration"]
```

The reducer is part of the library artifact rather than application-specific page code. The application supplies host policy, identity, persistence, and transport integration through `ChatStreamReducerOptions` and the public methods.

## Core Types

### `ChatReducerState`

The state snapshot exposed through `reducer.state` contains:

| Field | Description |
| --- | --- |
| `messages` | The ordered `ChatMessage` thread. |
| `streamingPhase` | Current phase such as `idle`, `thinking`, or `streaming`. |
| `writingMessageId` | Message currently receiving wire output, or `null`. |
| `dialogTokenUsage` | Latest token usage reported by the stream, when available. |
| `liveModel` | Provider, model label, and context-window metadata. |
| `approvalStatuses` | Known approval or offer state by request ID. |

State snapshots are cached. A read returns the same object identity until a relevant mutation occurs, which helps consumers avoid unnecessary rendering work.

### `ChatStreamEntry`

An entry contains a chunk batch and may carry:

- `seq`, the stream sequence used by the idempotency gate and message coverage stamps.
- `at`, the server-side event timestamp used for replay-aware message metadata and trailing-prompt detection.
- `chunks`, the protocol events applied in order.

### `ChatReducerEffect`

The reducer emits the `onMetadata` effect when a `message-metadata` chunk identifies a model, provider, or context window. A host may use this effect for model information displayed beside the thread.

### `InitializeExtras`

`InitializeExtras` restores non-render bookkeeping when a dialog-store entry is evicted and later recreated:

- `approvalStatuses` restores monotonic approval knowledge.
- `lastAppliedSeq` restores the sequence cursor.
- `trailingReplayMatched` prevents a replay from being consumed twice.
- `pendingEchoes` restores in-flight optimistic-send deduplication.
- `agentBusy` restores activity state for an incomplete working tail.

## Processing Model

The main `apply` operation follows a deliberately ordered pipeline.

```mermaid
flowchart TD
    Entry["Incoming Chat Stream Entry"] --> SeqGate{{"Sequence Already Applied?"}}
    SeqGate -->|"Yes"| Drop["Discard Entry"]
    SeqGate -->|"No"| Record["Advance Sequence Cursor"]
    Record --> Chunks["Apply Chunks In Order"]
    Chunks --> Barrier{{"Direct Mode Allows Chunk?"}}
    Barrier -->|"No"| Teardown["Close Assistant Activity And Drop Chunk"]
    Barrier -->|"Yes"| Dispatch["Dispatch By Chunk Type"]
    Dispatch --> Messages["Apply Message Mutation"]
    Dispatch --> Metadata["Update Model Metadata And Emit Effect"]
    Dispatch --> Participant["Deduplicate Or Add Participant Row"]
    Messages --> Replay["Resolve Known Approval Answers"]
    Metadata --> Replay
    Participant --> Replay
    Replay --> Busy["Update Agent-Busy Phase"]
    Busy --> Snapshot["Invalidate Cached Snapshot When Needed"]
```

### Sequence Idempotency

For a numeric `seq`, `apply` drops the entry when `seq <= lastAppliedSeq`. This is designed for transports that are at-least-once and in order, such as JetStream redelivery and monotonic catch-up ranges.

The reducer intentionally does not buffer out-of-order entries. If a future transport can reorder events, the sequence gate must be redesigned at this boundary rather than patched downstream. The current behavior treats an older out-of-order event as already handled and discards it permanently.

### Event-Time Metadata

When an entry provides `at`, the reducer uses that server-side time for generated wire timestamps. This prevents a replay from appearing to have happened at reconnect time and supports accurate replay comparison against persisted `createdAt` values.

## Chunk Dispatch And Message Accumulation

Most assistant chunks flow through `applyChunkToMessages`, the protocol accumulator shared by the stream writer. Chat Stream Reducer adds thread-level policy before and after that write.

| Chunk category | Reducer behavior |
| --- | --- |
| `start` | Opens a stream, sets `streaming`, chooses or creates the writing assistant message, and handles trailing-tail adoption. |
| `finish`, `abort`, `error` | Ends the stream, purges stale echo records when appropriate, restores parked placeholders, and returns to `idle`. |
| `message-metadata` | Updates `liveModel`, emits `onMetadata`, and writes metadata through the protocol accumulator. |
| `text-delta` | Moves `thinking` to `streaming` and appends text with coverage stamping. |
| `data-chat-participant` | Adds or deduplicates user, direct, or system rows. |
| `tool-approval-response` | Mirrors approval knowledge when the response is not for the current side, then writes the chunk. |
| `data-escalation-offer` | Rehydrates a known approval status before rendering a pending offer. |
| `data-token-usage` | Replaces `dialogTokenUsage`. |
| `data-error` | Writes an inline error and unlocks the composer when no active stream owns the phase. |
| `data-dialog-closed` | Is allowed through direct mode but has no direct message mutation here. |
| Other protocol chunks | Pass through to the shared message accumulator. |

A write also stamps assistant messages with `createdAt` and, for persisted-content chunks, the highest consumed `streamSeq`. The stream sequence is essential to history merging: without it, an in-progress assistant response could be mistaken for an already persisted message and disappear during a refetch.

## Turn And Phase Management

### Turn Opening

`applyStart` sets `isInStream`, records the turn boundary, and changes the phase to `streaming`. It can also:

- Reuse an empty optimistic assistant placeholder.
- Adopt the last incomplete historical assistant message.
- Step around a send placeholder while a replaying backlog turn is inserted above it.
- Associate a playbook command from the start event with the preceding user send.

### Turn Completion

`endStream` closes the stream, writes the terminal chunk, and normally changes the phase to `idle`. If a backlog turn stepped around an optimistic placeholder, the placeholder becomes the active writing target again and the phase remains `thinking`.

The reducer selectively purges optimistic echo records at a turn boundary. Entries armed before the turn are considered stale, but entries armed during the turn remain eligible for their normal expiration window. This favors avoiding message loss over eliminating every possible duplicate.

### Agent-Busy Signals

The phase can become `thinking` even without an open assistant turn. Approved tool responses and standalone tool input indicate work in progress. Approval requests and tool outputs instead indicate a blocked or completed state and do not independently mark the agent busy.

During catch-up replay, `adjustAgentBusySuppression` prevents old work signals from locking the composer. Suppression is reference-counted and deliberately survives a dialog switch until the owning catch-up operation releases it.

## Optimistic Sends And Echo Deduplication

`pushOptimisticSend` immediately appends a user row when there is visible text or an attachment, appends an empty assistant placeholder, records the text in `pendingEchoTexts`, and moves the phase to `thinking`. File-only sends create a visible user row; empty metadata-only sends do not.

When the backend publishes the corresponding `message-request`, `applyUserMessage` attempts deduplication in this order:

1. Sequence identity drops an already-applied entry.
2. A one-shot pending echo consumes the host's optimistic send.
3. When an author identity is available, a mismatched `userId` cannot consume another user's echo.
4. A short same-author content window protects seq-less transports.
5. If no match applies, a new participant row is appended.

The `ownEchoIncludesAdmin` option controls whether ADMIN-authored rows are eligible to consume optimistic echoes. This is false for a client-side chat where ADMIN means another participant and true for an operator-side product app where the local operator is the admin.

`selfUserId` may be a value or a getter. A getter is preferred for hosts where authentication can rehydrate or switch users while the reducer remains alive. If an author is configured but an inbound row has no author ID, the reducer warns once and fails open to text-and-TTL matching.

The exported timing constants describe the safety bounds:

- `OWN_ECHO_TTL_MS`: 30 seconds for unattributed echo matching.
- `OWN_ECHO_AUTHOR_TTL_MS`: 10 minutes for an author-matched path.
- `REPLAY_PUBLISH_TOLERANCE_MS`: 3 seconds for comparing stream publication and persisted creation times.

Pending entries are capped at five. `retractOptimisticSend` removes the placeholder and user bubble when a send is rejected before persistence, and disarms its echo record.

## Participant Message Handling

### Message Requests

Message requests become `user` rows with text, attachments, display name, author type, context items, playbook metadata, and an optional `streamSeq`. The reducer distinguishes a replay of the trailing persisted prompt from a genuinely new repeated send using:

- Matching content and author type.
- Absence of a persisted stream sequence on the trailing row.
- No later message carrying an equal or higher sequence.
- Publication-time proximity when timestamps are available.
- A one-time replay marker.

### Direct Messages

Direct messages are represented as user-role rows with an author type derived from ownership. ADMIN messages are attributed to `admin`; other owner types are attributed to `user`. Seq-less deduplication is scoped to that author type so identical technician and customer text cannot suppress one another.

### System Messages And Ticket Files

System messages receive their own row and can carry ticket-file receipts. Ticket-file rows are deduplicated by sequence when available, or by ticket ID and attachment count when the persisted row lacks a sequence. When a ticket-file notice arrives after an assistant reply has started, the reducer inserts the notice above the active reply to match the historical ordering.

## Direct-Mode Barrier

Direct mode is a hard allowlist. Once `isDirectMode` is enabled or a direct participant message is observed, only these chunk types continue:

- `data-chat-participant`
- `data-dialog-closed`
- `data-ticket-event`

All other assistant chunks are discarded. The first blocked chunk tears down assistant activity exactly once, closes the partially rendered assistant message with a finish mutation, clears the wire target, and returns the phase to `idle`. This prevents an AI continuation from appearing after a technician has taken over, including post-message-end tool activity.

```mermaid
stateDiagram-v2
    [*] --> AssistantMode
    AssistantMode --> DirectMode: Direct mode enabled or direct message observed
    AssistantMode --> AssistantMode: Assistant chunk accepted
    DirectMode --> DirectMode: Participant, ticket event, or dialog close
    DirectMode --> [*]: Other assistant chunk dropped and activity closed
```

## Approval State And Cross-Side Projection

Approval state is stored separately from message parts because a replayed card must retain a resolution already known by the client. `setApprovalStatus` changes one request, while `mergeApprovalStatuses` performs a monotonic merge:

- Unknown request IDs are adopted.
- `pending` may advance to `approved`, `rejected`, or `cancelled`.
- A resolved status never downgrades to `pending`.
- A resolved status is not replaced by another resolved status through the persisted merge.

This precedence works whether the stream or persisted store is newer. `projectApprovalResolution` writes resolution chunks into the thread and mirrors the status map. `resolveKnownAnswers` applies known answers to approval requests that reappear during replay.

`projectToolChunk` is merge-only. It applies a projected tool chunk only when the current thread already contains the message that holds the chunk, so cross-side fan-out cannot create a card on a side that does not own it.

## History Hydration And Replay

`initializeWithState` seeds messages and restores parked bookkeeping. When a new history array is supplied, the reducer normalizes one playbook plan per run and resets the trailing-prompt replay marker. Parked sequence state only moves forward, and parked approval state merges monotonically.

The host can coordinate incomplete-tail replay with:

- `armAdoptTrailingAssistant(true)`, causing the next replayed start to reuse the incomplete assistant tail.
- `setTailReplaysHistory`, indicating whether the live tail can repeat persisted requests.
- `setReplayingBacklog`, preventing replayed boundaries from purging live echo records and allowing backlog turns to step around a pending send.
- `getLastAppliedSeq`, `getPendingEchoes`, and `getTrailingReplayMatched`, which expose state that should be parked during LRU eviction.

The reducer intentionally keeps render state and transport bookkeeping separate. `lastAppliedSeq`, pending echoes, and replay flags are not part of `ChatReducerState`, but they are necessary to preserve correctness when a dialog store recreates a reducer instance.

## Public Command Surface

### Thread Commands

- `setMessages` replaces the current thread and normalizes playbook runs.
- `prependMessages` adds an earlier history page while preserving wire ownership.
- `pushOptimisticSend` creates a local send and returns its user-row ID when one exists.
- `retractOptimisticSend` removes a refused optimistic send.
- `clearThread` removes messages while retaining approval knowledge.
- `reset` clears all state, maps, cursors, wire offsets, and deduplication data.
- `resetForDialogSwitch` clears dialog-scoped state but retains global approval knowledge and busy-suppression ownership.

### Hub Turn Commands

- `beginSseSend` creates a user row and assistant placeholder for a host-managed send.
- `continueMessage` directs a continuation into a selected message.
- `endSseTurn` removes a blank placeholder unless the interruption notice itself must remain.
- `failTurn` writes an error and returns the phase to `idle`.

### Phase And Metadata Commands

- `setPhase` explicitly sets the streaming phase.
- `setDialogTokenUsage` replaces token usage.
- `setDirectMode` enables or disables the direct-mode flag.
- `adjustAgentBusySuppression` increments or decrements catch-up suppression.
- `mergeApprovalStatuses` and `setApprovalStatus` manage approval knowledge.

## State Transition Summary

```mermaid
flowchart LR
    Idle["Idle"] --> Thinking["Thinking"]
    Thinking --> Streaming["Streaming"]
    Streaming --> Idle
    Thinking --> Idle
    Thinking --> DirectStop["Direct Mode Stop"]
    Streaming --> DirectStop
    DirectStop --> Idle
    Idle -->|"Tool work or restored busy tail"| Thinking
    Streaming -->|"Delta or tool chunk"| Streaming
```

The reducer does not infer every phase transition from stream boundaries alone. A tool can execute between an approval card and a continuation stream, so agent-busy signals can raise `idle` to `thinking` outside an open turn. Conversely, a pending approval is not evidence that the agent is working.

## Host Integration Guidance

A host integrating Chat Stream Reducer should:

1. Instantiate one reducer per dialog key.
2. Feed decoded `ChatStreamEntry` values to `apply` in transport order.
3. Wire `onChange` to the dialog store or subscription mechanism.
4. Persist `getLastAppliedSeq`, `getPendingEchoes`, and `getTrailingReplayMatched` when evicting a reducer.
5. Restore those values through `initializeWithState` when recreating the dialog.
6. Pass `selfUserId` as a getter when authentication can change during the reducer lifetime.
7. Open and close `setReplayingBacklog` around a known replay backlog.
8. Pair every `adjustAgentBusySuppression(+1)` with a matching decrement in a `finally`-style cleanup path.
9. Treat `state` as the render input and keep transport bookkeeping out of UI components.
10. Use `onEffect` only for host-level metadata presentation; message content remains in `state.messages`.

## Invariants And Failure Modes

The implementation protects several invariants:

- A sequence entry is applied at most once per reducer instance.
- A pending optimistic echo is one-shot and bounded.
- Approval state cannot regress from resolved to pending through persistence merges.
- Direct mode cannot be bypassed by a newly introduced assistant chunk type because the allowlist rejects unknown assistant chunks by default.
- Assistant coverage never advances beyond content actually written into the message.
- A replayed incomplete assistant tail replaces its old body only when the first body-writing chunk arrives; source parts are retained.
- Empty assistant placeholders are removed at the end of a send unless they carry an interruption notice.
- A projected tool chunk cannot create a new card on an unrelated side.
- `resetForDialogSwitch` does not leak dialog messages or stream cursors, while preserving globally meaningful approvals and in-flight suppression ownership.

The most important operational assumption is ordered delivery. If a new transport can reorder sequence-bearing entries, changing the sequence gate and its persistence contract is required. Downstream deduplication cannot reconstruct a discarded out-of-order event safely.

## Component Inventory

The current module exports these core components:

- `BeginSseSendOptions`
- `ChatReducerEffect`
- `ChatReducerState`
- `ChatStreamReducer`
- `ChatStreamReducerOptions`
- `InitializeExtras`
- `PendingEcho`

The factory implementation is `createChatStreamReducer`. Its collaborators include the chat protocol's `createWireState`, `applyChunkToMessages`, message and attachment content-key helpers, playbook-run normalization, UI chunk types, unified-chat phase types, history merge prefixes, and the local message-mutation utilities.

## Summary

Chat Stream Reducer is the boundary between transport events and a coherent chat thread. It centralizes stream ordering, replay behavior, optimistic-send reconciliation, participant attribution, approval monotonicity, direct-mode safety, and render-ready state snapshots. Keeping these concerns in one pure reducer prevents each transport and host surface from inventing a different interpretation of the same conversation.

# Chat Stream Reducer

The Chat Stream Reducer is the framework-free state coordinator for OpenFrame chat streams. It combines ordered stream entries, historical messages, optimistic sends, participant messages, tool activity, approvals, model metadata, and reconnect state into one immutable render snapshot.

The implementation is published by the OpenFrame Frontend Core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` dependency. The source of truth is [`chat-stream-reducer.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/chat-stream-reducer.ts).

## Purpose And Scope

The Chat Stream Reducer provides one accumulation path for every way a dialog can receive chat data:

- Live hub or SSE chunks.
- NATS or JetStream entries decoded into UI chunks.
- Historical messages loaded during hydration.
- Optimistic local sends and their server echoes.
- Cross-side projections of approval resolutions and tool chunks.
- Reconnect, catch-up, replay, and dialog-switch restoration.

It is deliberately pure with respect to application frameworks. It does not use React, timers, network clients, or a persistence layer. Adapters own transport subscriptions and call the reducer's commands; renderers read the reducer's state.

## Architectural Position

The reducer sits between transport adapters and chat presentation. The protocol accumulator applies content to messages, while the reducer adds thread-level concerns such as phase, deduplication, approval memory, direct-mode ownership, and history coverage.

```mermaid
flowchart LR
    History["Historical Messages"] --> Reducer["Chat Stream Reducer"]
    SSE["SSE or Hub Stream"] --> Decode["Decoder"]
    NATS["NATS or JetStream"] --> Decode
    Decode --> Entries["Sequenced Stream Entries"]
    Entries --> Reducer
    Composer["Composer Adapter"] --> Reducer
    Store["Dialog Store"] --> Reducer
    Reducer --> Snapshot["Immutable Chat State"]
    Snapshot --> UI["Chat Presentation"]
    Reducer --> Effects["Metadata Effects"]
```

## Core Components

### ChatReducerState

`ChatReducerState` is the render-facing snapshot. It contains:

- `messages`: ordered `ChatMessage` rows.
- `streamingPhase`: the current activity state, such as `idle`, `thinking`, or `streaming`.
- `writingMessageId`: the message currently selected by the wire accumulator.
- `dialogTokenUsage`: token accounting supplied by the stream.
- `liveModel`: provider, display label, and context-window information.
- `approvalStatuses`: the reducer's monotonic knowledge of approval and escalation outcomes, keyed by request ID.

The snapshot is cached. When no mutation occurs, repeated reads retain stable object identity. A mutation invalidates the cache and invokes the optional `onChange` callback.

### ChatStreamReducer

`ChatStreamReducer` is the command-oriented interface returned by `createChatStreamReducer`. Its methods fall into five groups:

1. **Stream ingestion**: `apply` accepts a sequenced `ChatStreamEntry`.
2. **History and thread management**: `initializeWithState`, `setMessages`, `prependMessages`, `clearThread`, and reset methods.
3. **Sending and turn control**: optimistic sends, SSE sends, message continuation, turn completion, and failure handling.
4. **Phase and control state**: approvals, direct mode, token usage, replay flags, and agent-busy suppression.
5. **Store fan-out and parking**: cross-side projections and getters for state that must survive reducer eviction.

### ChatStreamReducerOptions

Options configure host-specific behavior:

- `approvalStatuses` seeds known approval outcomes.
- `isDirectMode` enables the direct-mode barrier from construction.
- `onChange` notifies a store after state mutation.
- `onEffect` receives model metadata effects.
- `ownEchoIncludesAdmin` determines whether ADMIN-authored request rows may be treated as local echoes.
- `selfUserId` supplies a local user ID or an event-time getter used to prevent one technician's message from consuming another technician's optimistic echo.

The ADMIN echo option is intentionally host-specific. A client-side chat normally treats ADMIN rows as another party's messages; an admin-side product application must deduplicate its own ADMIN echo.

### InitializeExtras And PendingEcho

`InitializeExtras` contains non-render state parked by a dialog store when a reducer instance is evicted or replaced:

- Approval statuses.
- The highest applied sequence number.
- Whether the trailing replay was already matched.
- Pending optimistic echo records.
- Whether the restored tail indicates an agent is still busy.

`PendingEcho` stores the sent text and the time at which it was armed. The reducer exposes snapshots of these records through `getPendingEchoes`; callers cannot mutate the live internal list.

## Data Flow

```mermaid
flowchart TD
    Input["Stream Entry"] --> Gate{"Sequence Already Applied?"}
    Gate -->|"Yes"| Drop["Drop Entry"]
    Gate -->|"No"| Chunks["Process Entry Chunks"]
    Chunks --> Barrier{"Direct Mode Barrier"}
    Barrier -->|"Blocked Assistant Chunk"| Close["Close AI Activity"]
    Barrier -->|"Allowed Chunk"| Dispatch["Dispatch By Chunk Type"]
    Dispatch --> Turn["Start, Finish, Abort, or Error"]
    Dispatch --> Content["Text, Reasoning, Tool, or Metadata"]
    Dispatch --> Participant["Participant or System Row"]
    Dispatch --> Usage["Token Usage"]
    Turn --> Wire["Wire State and Phase"]
    Content --> Wire
    Participant --> Dedup["Echo and Replay Deduplication"]
    Dedup --> Messages["Message List"]
    Usage --> Snapshot["State Snapshot"]
    Wire --> Messages
    Messages --> Snapshot
```

## Stream Entry Processing

### Sequence Gate

`apply` uses the entry sequence number as an idempotency cursor. An entry whose sequence is less than or equal to `lastAppliedSeq` is discarded before any chunk handler runs. This supports at-least-once, in-order transports such as JetStream redelivery and monotonically increasing catch-up ranges.

The gate deliberately does not buffer out-of-order entries. If a future transport can reorder events, the sequence gate is the place that must change; downstream handlers cannot recover an entry discarded as already stale.

### Chunk Dispatch

Each chunk in an accepted entry is dispatched independently:

- `start` opens a stream, selects or creates the assistant row, and moves the phase to `streaming`.
- `finish`, `abort`, and `error` close the stream and normally return the phase to `idle`.
- `message-metadata` updates the live model and emits an optional `onMetadata` effect.
- `text-delta` changes the phase from `thinking` to `streaming` when necessary and writes content.
- Tool chunks are written through the shared protocol accumulator.
- Participant chunks create user, direct-message, or system rows.
- Token usage updates `dialogTokenUsage`.
- Dialog-closed chunks do not directly add content.

After the entry is processed, known approval answers are replayed onto approval cards when necessary. Agent-busy signals can also raise an idle reducer to `thinking`, including work that occurs outside an open assistant turn.

## Message Accumulation

The reducer delegates message-body changes to `applyChunkToMessages` and maintains a wire state created by `createWireState`. This keeps chunk-to-message behavior consistent with the rest of the chat protocol.

Before writing, the reducer handles stream-specific cases:

- An adopted historical assistant tail is replaced by the first new body-writing chunk while source parts are retained.
- Assistant messages receive `createdAt` and monotonic `streamSeq` coverage stamps.
- Empty optimistic assistant placeholders can be selected by a stream with a matching message ID.
- System ticket-file receipts can be inserted above the assistant response, matching the history ordering.
- A direct-mode teardown closes an incomplete assistant response rather than allowing later AI chunks through.

Coverage stamps are important during history merging. They tell a history loader which live assistant rows are already represented by stream data, preventing a mid-stream history refresh from removing an assistant bubble that has not yet been persisted.

## Participant Rows And Deduplication

Participant chunks are handled according to their data kind:

- A `message-request` becomes a user-authored row unless it is recognized as a replay or local echo.
- A `direct-message` becomes a technician or end-user row, with author type preserved.
- Other participant data becomes a system row, including ticket-file receipts when present.

Deduplication is layered so that reliable identity takes priority over text heuristics:

1. **Sequence identity**: accepted stream sequence numbers prevent the same entry from being processed twice.
2. **Optimistic echo consumption**: a matching local send consumes one pending echo entry.
3. **Trailing-prompt replay matching**: a dated replay can match the last persisted user row when that row lacks a stream sequence and no later coverage exists.
4. **Short content windows**: seq-less transports suppress recent identical rows of the same author kind.

The local echo list is bounded to five entries. An unattributed match expires after `OWN_ECHO_TTL_MS` (30 seconds). An author-matched entry expires after `OWN_ECHO_AUTHOR_TTL_MS` (10 minutes), which protects slow replay paths while still preventing a permanently armed entry from swallowing a later message.

When `selfUserId` is configured, a declared different author cannot consume the local echo. If the inbound row has no author ID, the reducer fails open and falls back to text-and-time matching, while emitting a one-time warning so a decoder configuration problem remains observable.

## Turn And Phase Management

The reducer distinguishes the following situations:

- **Thinking**: a send has created a placeholder or the agent is working before an open assistant turn.
- **Streaming**: an open turn is writing content.
- **Idle**: the turn has ended, failed, or been closed by direct-mode ownership.

`pushOptimisticSend` adds a user row when text or attachments exist, arms an echo record, adds an empty assistant placeholder, and enters `thinking`. File-only sends therefore remain visible, while empty metadata-only sends do not create an empty user bubble.

`retractOptimisticSend` removes a refused send's user row, empty placeholder, and echo record without removing rows that arrived afterward. `endSseTurn` removes an untouched placeholder unless it represents an interrupted turn. `failTurn` preserves content already received and adds an error chunk to the active assistant response.

### Echo Purging At Turn Boundaries

At a normal turn end, echo entries armed before the most recent observed start are purged. Entries armed during that turn remain available because their server echo may still be in flight. Replay backlog windows suppress this purge because the replayed boundary may predate the local send.

This policy prefers a possible duplicate over silently dropping a real message. Hosts that know they are processing a catch-up backlog should call `setReplayingBacklog` around that window.

## Replay, History, And Eviction

History hydration uses `initializeWithState`. It can replace the current message list or retain it when `messages` is `null`, then restores parked bookkeeping:

- `lastAppliedSeq` only moves forward.
- Approval maps merge with state-monotonic precedence; resolved statuses cannot be downgraded to `pending`.
- Expired pending echoes are discarded on restore.
- A restored `agentBusy` signal raises an idle phase to `thinking`.
- A restored trailing-replay flag prevents the same replay from being matched twice.

`armAdoptTrailingAssistant` tells the next stream start to take over an incomplete historical assistant message. `setTailReplaysHistory` controls whether the live tail may repeat messages already held by history. `setReplayingBacklog` identifies a replay window in which turn boundaries must not be interpreted as new local-turn boundaries.

`getLastAppliedSeq`, `getPendingEchoes`, and `getTrailingReplayMatched` are intended for dialog-store parking. Without restoring them, an LRU eviction can reapply events or render a server echo as a duplicate user bubble.

## Approval State

Approval state is maintained separately from message parts because a replay may show an approval card after the current client already resolved it. The reducer can:

- Set or remove a status with `setApprovalStatus`.
- Merge persisted statuses with `mergeApprovalStatuses`.
- Project a resolution from another side of the dialog with `projectApprovalResolution`.
- Reapply a known answer when a replayed approval request returns.

The merge rule is state-monotonic: unknown entries are adopted, and a non-pending persisted value upgrades a local pending value. Resolved values are never replaced by pending values. This prevents approval controls from becoming actionable again after a history refresh or cross-tab update.

## Direct-Mode Barrier

Direct mode represents technician or participant ownership of the conversation. Once enabled, only participant rows and dialog-closed events are allowed through. Assistant chunks are discarded, any active assistant write is finished, the wire target is cleared, and the phase returns to `idle`.

The barrier is also activated after the reducer observes a direct participant message. Teardown is guarded so activity cleanup occurs exactly once, including when the assistant was busy outside an open stream.

```mermaid
flowchart TD
    Start["Assistant Stream"] --> Direct{"Direct Mode Active?"}
    Direct -->|"No"| Write["Write Assistant Chunk"]
    Direct -->|"Yes"| Allowed{"Participant or Dialog Closed?"}
    Allowed -->|"Yes"| Participant["Apply Allowed Chunk"]
    Allowed -->|"No"| Teardown["Finish Assistant State and Drop Chunk"]
    Teardown --> Idle["Set Phase to Idle"]
```

## Cross-Side Projections

`projectApprovalResolution` applies resolution chunks locally and mirrors the resulting status. `projectToolChunk` is intentionally merge-only: it applies a tool chunk only when the current message already holds the relevant chunk. It does not create a tool card on a side of the dialog that does not own that tool call, and it does not re-enter the sequence stream.

These operations allow a dialog store to fan out information between related reducer instances without weakening stream ordering or ownership rules.

## Reset Semantics

`reset` clears the thread, phase, model, token usage, approval map, sequence cursor, pending echoes, replay state, wire target, and all stream bookkeeping.

`resetForDialogSwitch` clears dialog-scoped content and stream state but deliberately preserves approval statuses and the agent-busy suppression reference count. Approval request IDs are global, and suppression belongs to an in-flight catch-up operation rather than to a dialog. `clearThread` removes message content while retaining the reducer's broader approval knowledge.

## Integration Guidance

A host integrating the reducer should:

1. Create one reducer per dialog key or store entry.
2. Feed decoded entries through `apply` in transport order.
3. Hydrate history with `initializeWithState` before or alongside tail replay setup.
4. Register `onChange` with the dialog store and read `state` for rendering.
5. Call `pushOptimisticSend` before publishing a user message, then allow the matching participant echo to be consumed.
6. Use `getLastAppliedSeq`, `getPendingEchoes`, and `getTrailingReplayMatched` when parking an evicted reducer.
7. Mark catch-up windows with `setReplayingBacklog` and agent-busy suppression when the transport adapter provides those boundaries.
8. Configure `ownEchoIncludesAdmin` and `selfUserId` according to the local operator's author identity.
9. Keep transport decoding and network concerns outside the reducer.

## Invariants And Failure Modes

- Accepted sequence numbers are monotonic for the lifetime of a reducer instance.
- State references remain stable when a chunk changes nothing.
- Approval resolution cannot be downgraded by stale persistence.
- Echo entries are one-shot, bounded, and time-limited.
- Direct mode blocks assistant output by allowlist rather than by enumerating known assistant chunk types.
- History coverage never moves backward for an assistant message.
- A projection cannot create an unrelated tool card.
- Empty sends do not leave blank user rows or completed assistant placeholders.

The most important transport invariant is at-least-once, in-order delivery. A reordered transport would violate the assumptions behind the sequence gate and must be supported by changing the reducer's ordering strategy rather than by adding downstream deduplication.

## Related Source Modules

The implementation composes protocol and chat-stream utilities from the OpenFrame Frontend Core library, including the chunk accumulator, chat message types, UI chunk types, history merge utilities, and message mutation helpers. Their concrete source locations and contracts are imported directly by [`chat-stream-reducer.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/chat-stream-reducer.ts).

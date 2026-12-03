# Chat Engine Hooks

The Chat Engine Hooks module provides the unified React chat orchestration layer used by OpenFrame hosts. Its primary entry point, `useChatEngine`, combines a transport, an optional history backend, and a thread store into one `UnifiedChatState`. The hook presents a consistent interface for live-tail chats and request/response stream chats while preserving dialog history, optimistic messages, approvals, usage information, and connection state.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package, consumed by this repository at the pinned package URL recorded in the repository ecosystem metadata. The source file is [use-chat-engine.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/use-chat-engine.ts).

## Purpose and Responsibilities

Chat Engine Hooks centralizes behavior that would otherwise be duplicated by each chat host:

- Selects and preserves the active dialog in managed, controlled, or single-thread modes.
- Connects either a live-tail transport or a stream transport to a `ChatThreadStore`.
- Loads, paginates, normalizes, and hydrates historical messages.
- Buffers and catches up live chunks after inactivity or reconnects.
- Coordinates optimistic sends, pending approvals, escalation offers, and failed sends.
- Creates dialogs on first send and handles dialogs minted by a streaming backend.
- Exposes list operations such as search, rename, archive, deletion, refresh, and pagination.
- Tracks model identity, context-window capacity, token usage, and usage breakdowns.
- Provides card actions such as Discuss and Display through the same send pipeline.
- Reports loading, connection, compaction, and dialog-read errors to the host UI.

The hook is deliberately host-neutral. A host supplies backend-specific ports and presentation details; the engine owns the lifecycle and ordering rules needed to make those ports behave like one chat experience.

## Architecture Overview

```mermaid
flowchart TD
    Host["Chat host"] --> Engine["useChatEngine"]
    Engine --> Transport["ChatTransport"]
    Engine --> History["ChatHistoryBackend"]
    Engine --> Store["ChatThreadStore"]
    Transport --> LiveTail["Live tail or stream"]
    LiveTail --> Processor["Chunk processor"]
    Processor --> Store
    History --> HistoryProcessor["Historical message processor"]
    HistoryProcessor --> Store
    Store --> State["UnifiedChatState"]
    State --> UI["Chat UI"]
```

The engine is implemented in the library rather than in the application repository. This application consumes the library artifact and supplies the runtime adapters appropriate to its host.

## Transport Modes

The transport kind is fixed for the lifetime of an engine instance. The implementation distinguishes two modes.

### Live-Tail Mode

A live-tail transport receives chunks for an existing dialog and normally supplies operations such as publish, stop, approval, rejection, and optional escalation handling. The engine uses `useChatChunkProcessor` to reduce chunks into the bound thread.

When the tail does not replay missed events, `useChunkCatchup` first buffers or fetches missed chunks. The engine hydrates history before releasing the buffered stream so an event is not rendered twice or lost between the history read and subscription.

When the tail replays from a sequence, the engine passes the highest persisted stream sequence as `fromSeq`. Replay windows suppress premature turn cleanup and allow the reducer to reconcile replayed cards, tool calls, and message boundaries.

### Stream Mode

A stream transport has no live tail. `useStreamTurns` owns the request/response turn, including sending, answering approval questions, stopping, and aborting an open stream. A stream can mint a dialog on the first turn; the engine aliases that server-created dialog to the thread that already contains the optimistic send, avoiding duplicate hydration.

```mermaid
flowchart LR
    User["User action"] --> Send["sendMessage"]
    Send --> Mode{{"Transport mode?"}}
    Mode -->|"Live tail"| Publish["Publish to dialog"]
    Mode -->|"Stream"| Turn["Open stream turn"]
    Publish --> Tail["Tail events"]
    Turn --> StreamChunks["Stream chunks"]
    Tail --> Reduce["Reduce into thread"]
    StreamChunks --> Reduce
    Reduce --> Render["Render UnifiedChatState"]
```

## Dialog Selection and Thread Lifetime

The engine supports three selection arrangements:

1. **Managed mode**: when `history.fetchDialogs` exists, the engine owns the dialog list and selection. Search and owner scope reload the first page.
2. **Controlled mode**: when no dialog-list reader exists but `dialogId` is supplied, the host owns selection. Calls that would change selection are ignored by the engine.
3. **Internal selection**: when neither managed nor controlled selection is present, the engine maintains selection internally. A remembered dialog can initialize and persist that selection.

A stream transport without a dialog list is treated as a single hidden thread. The engine does not expose a visible dialog selection in this mode, even though the server may mint a dialog identifier.

A thread store can be supplied by the host. If omitted, the hook creates an instance-local store that lasts as long as the component. A module-level store allows a chat to be unmounted and reopened without losing an in-progress turn. Dialog sides are stored under a composite dialog-and-side key; passing `side` therefore requires a store created for dialog sides.

Approval statuses are also retained in an instance-lifetime map across dialog switches. This prevents an approval that was already resolved from becoming actionable again when the user returns to that dialog.

## History Hydration and Pagination

For a dialog with `fetchDialogMessages`, the engine reads the first page and sends it through `processHistoricalMessages` unless the backend already supplies a processed thread. The first page establishes:

- The initial message set.
- The highest stream sequence from which a replaying tail should resume.
- Whether the history contains an unfinished agent turn.
- Token usage reported by the dialog record or history page.
- The cursor for older-message pagination.

Every asynchronous history operation is tagged with its dialog. A monotonic load guard prevents a slow response for a previously selected dialog from being applied to the newly selected thread. The same dialog tagging is used for cursor state, loading state, failures, and replay state.

A first page can be temporarily missing for a dialog just created by an intent flow. The engine rereads that page after a short delay before deciding that it is unreadable. Sends typed while the first page is loading are displayed optimistically but held until the page is ready, so the page is prepended rather than replacing the send.

Older pages are loaded through `loadMoreMessages`. If an older-page request fails, pagination is paused for that dialog until a later successful read clears the failure state.

```mermaid
flowchart TD
    Select["Dialog selected"] --> Read["Read first history page"]
    Read --> Guard["Verify dialog and load sequence"]
    Guard --> Process["Process historical messages"]
    Process --> Hydrate["Hydrate thread store"]
    Hydrate --> Resume["Resume tail from sequence"]
    Hydrate --> Older["Expose older-message cursor"]
    Older --> Page["Load older page"]
    Page --> Prepend["Prepend processed messages"]
```

## Sending and Turn Coordination

`sendMessage` delegates to `useStreamTurns` in stream mode. In live-tail mode it follows a guarded publish pipeline:

1. Create a dialog when no dialog is selected and the history backend supports creation.
2. Add the user message and attachment references optimistically to the thread.
3. Wait for a pending first history page when hydration could otherwise overwrite the send.
4. Wait for tail subscription when publishing before subscription could lose the answer, or when an earlier send is queued.
5. Optionally supersede the latest pending approval or escalation offer.
6. Call the transport's `publish` method.
7. On refusal, retract the optimistic row. On other errors, return the composer to idle and optionally append a failure row.

The engine uses bounded waits for first-page and subscription readiness. If a dialog never becomes readable or subscribed, the send fails with a connection message rather than remaining indefinitely queued. `stopMessage` cancels unsent waits and only calls the backend stop operation when a server-side turn may already exist.

The viewer's own direct-message echo closes the local turn. This prevents a direct message from being mistaken for the assistant response that the previous send was waiting for.

## Approvals and Escalation Offers

Approval actions are optimistic:

- Approving an approval request marks it approved and locks the composer while the agent resumes.
- Rejecting marks it rejected without taking the composer lock, allowing a correction to be sent.
- Escalation offers are projected as approved or rejected immediately.
- Transport failures restore the pending state and invoke `onActionError`.

Approval controls are exposed only when the transport supplies the corresponding capability. `displayApprovalTypes` determines which approval tiers appear as actionable cards; the default tier is `CLIENT`.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Approved: Approve
    Pending --> Rejected: Reject
    Pending --> Cancelled: Superseded by send
    Approved --> Pending: Transport failure
    Rejected --> Pending: Transport failure
```

## Refresh, Reconnect, and Recovery

The optional `refresh` configuration provides bounded polling for backend facts that may not have an event:

- The first dialog-list page and open dialog record can be reread at `intervalMs`.
- `awaitingTitleMs` can shorten polling while a generated title is pending.
- `expectingMs` can shorten polling while the host expects a list change.
- `busyMs` can reread a locked dialog record and release the local turn when the server is idle but the final chunk never arrived.
- `allowed` can suppress reads while the session is signed out or the surface is hidden.

`soonestRefreshMs` selects the shortest positive interval among the normal interval and active sooner intervals. If no sooner interval is valid, it returns the normal interval unchanged; if no normal interval exists, it returns `undefined`.

On reconnect, a non-replaying tail reloads the active history and then catches up chunks while buffering live deliveries. A replaying tail marks a backlog window so replayed boundaries cannot incorrectly purge optimistic echoes. The backlog window closes on resynchronization or after a fixed safety cap.

## Card Actions and Slash Commands

`discussRef` converts a card reference into a discussion prompt. In live-tail mode the prompt includes the reference because retrieval is not narrowed to a single record. In stream mode the engine supplies an `entityIdFilter` containing the resolved table identifier and record id.

`displayRef` is available only when the slash-command catalog contains an action with id `display`. `displayCommandFor` resolves the command by trying the reference's source table first and the document-type table second. It chooses the reference metadata slug when available, then a sanitized title, and finally the record id. If no suitable command exists, the action is not exposed and no message is sent.

## Usage and Model State

The hook derives model and usage information from several sources with explicit precedence:

- A live model reported by the current turn.
- The newest assistant answer in history, formatted through `historyModelLabel`.
- The host's baseline `modelProvider` and `modelLabel`.

The context budget prefers the open dialog record, then dialog or live-turn usage, then the live model's context window. A turn captures the budget at its start so a model change during an answer does not change the meaning of already-rendered usage.

The hook also exposes input, output, and context token counts, cache-hit rate, and a normalized usage breakdown. The breakdown safely reads optional token pairs and routed-answer metadata from the transport's opaque wire object; absent or malformed values become `null`, `undefined`, empty strings, or zero values according to the returned `UnifiedUsageBreakdown` shape.

## Configuration Surface

### `UseChatEngineConfig`

| Option | Purpose |
| --- | --- |
| `transport` | Required live-tail or stream transport. Its kind remains fixed for the engine lifetime. |
| `history` | Optional dialog list, record, message history, and dialog-command backend. |
| `store` | Optional externally owned thread store. |
| `side` | Dialog side used for split conversations such as technician and end-user views. |
| `dialogId` | Controlled active dialog id when dialog-list management is not supplied. |
| `active` | Supplied through `UseChatEngineOptions`; disables network work while retaining the thread. |
| `directMode` | Tells the reducer that a person has taken over the dialog. |
| `observers` and `directMessages` | Configure chunk observation and direct-message handling. |
| `transformChunk` | Transforms raw tail data before processing. |
| `sendFailureText` and `sendRefused` | Control failed-send presentation and optimistic-row retraction. |
| `displayApprovalTypes` | Controls actionable approval tiers. |
| `dialogScopes` and `currentUserId` | Control owner-scoped dialog list behavior. |
| `refresh` | Configures list, record, title, expectation, and busy-state rereads. |
| `slashCommands` and `tableIdForDocumentType` | Enable Display and Discuss card actions. |
| `authors`, `assistantName`, `assistantType`, and avatar options | Configure message identity and presentation. |
| `rememberDialog` | Persists the internally selected dialog across reloads. |
| `copyDialogLink` | Lets the host implement Copy Chat Link. |
| `newDialogGreeting` | Adds a local greeting when a send creates a dialog. |

### `UseChatEngineOptions`

The options object currently contains `active`, which defaults to `true`. Setting it to `false` stops the tail, back-fill, history reads, dialog-list loading, and refresh work. The thread remains available in the store and resumes when the engine becomes active again.

## Returned `UnifiedChatState`

The returned state is designed to be consumed directly by chat containers and message lists. Its principal groups are:

- **Messages and actions**: `messages`, `actions`, `sendMessage`, `stopMessage`, `clearMessages`, `discussRef`, and optional `displayRef`.
- **Turn state**: `isLoading`, `streamingPhase`, `writingMessageId`, `isCompacting`, and `connectionState`.
- **Usage state**: current provider and model label, context-window size, input/output/context tokens, cache rate, usage breakdown, and dialog token usage.
- **Dialog state**: `dialogs`, `activeDialogId`, `activeDialog`, `selectDialog`, `startNewDialog`, and dialog CRUD commands.
- **History state**: `reloadHistory`, message loading flags, `hasMoreMessages`, and `loadMoreMessages`.
- **List state**: dialog loading and error values, `hasMoreDialogs`, `loadMoreDialogs`, scope controls, and `dialogCapabilities`.
- **Failure state**: `dialogError` for an unreadable or unavailable active dialog.

Capabilities are reported rather than assumed. For example, a host without dialog-list history receives no managed dialog list, and a host without rename or archive callbacks does not receive those capabilities as enabled.

## Dependency Relationships

The module coordinates several adjacent library areas. Their responsibilities are intentionally separated:

- The **Chat Engine** area supplies transport types, dialog-side storage, thread storage, and the engine context.
- **Chat Processor Hooks** decodes chunks, observes direct messages, and maps wire entries into thread entries.
- **Chat Thread Hooks** binds a selected store key to reducer state.
- **Chat Stream Turns** owns stream request turns and stream-specific approval answers.
- **Chat Protocol Core** supplies message, chunk, approval, attachment, and wire-contract types.
- **Chat Stream** supplies reducers, delta batching, dialog stores, and message mutations.
- **Chat Types** defines API, message, network, processing, and unified-chat state contracts.
- **Chat Utilities** supplies historical-message processing, navigation prompts, slash dispatch, source-table mapping, and thread presentation helpers.
- **NATS and subscription hooks** support live-tail transports when a host uses NATS or JetStream.

These areas are library dependencies of the engine, not separate application routes. The host should configure adapters through the engine's typed ports rather than bypassing the store or processor.

## Operational Invariants

Maintainers changing this module should preserve the following invariants:

1. A result for a dialog that is no longer active must never mutate the active dialog's thread.
2. A first history page must not overwrite an optimistic send that was created before the page arrived.
3. A publish must not race subscription when the selected transport cannot replay the resulting answer.
4. Replay and catch-up windows must not remove optimistic echoes or duplicate persisted cards.
5. Approval resolution must be optimistic but reversible when the backend action fails.
6. A controlled `dialogId` must not be changed by engine-owned selection commands.
7. A side-specific engine must use a side-aware store key.
8. Network work must be gated by `active` and, where configured, by `refresh.allowed`.
9. Capability fields must reflect supplied callbacks instead of exposing unsupported UI actions.
10. Transport kind must not change during the engine instance's lifetime.

## Testing and Troubleshooting Guidance

When diagnosing a chat integration, inspect the problem in this order:

1. Confirm the transport kind and whether it replays history or opens only on new messages.
2. Confirm that the active dialog mode is intended: managed, controlled, or internal.
3. Confirm that the history backend returns stable dialog ids, cursors, stream sequences, and token usage fields.
4. Check whether the first history page is being held, failed, or marked missing.
5. Check `connectionState`, `streamingPhase`, `isMessagesLoading`, `dialogError`, and `isCompacting` together rather than treating one flag as authoritative.
6. For duplicated or missing messages, inspect sequence resume behavior, catch-up buffering, and whether a supplied store is shared by the correct dialog identity.
7. For approvals, verify that the transport exposes the matching callback and that `onActionError` records rollback failures.
8. For card actions, verify the source table mapping and the presence of a slash command with a `display` action.

The hook emits errors through `console.error` for failed backend operations and supports the `debug` callback for per-chunk diagnostics. Hosts should keep backend errors visible to operators while using the returned state to provide actionable UI feedback.

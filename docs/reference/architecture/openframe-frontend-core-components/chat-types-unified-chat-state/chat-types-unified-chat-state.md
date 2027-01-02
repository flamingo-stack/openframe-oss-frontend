# Chat Types Unified Chat State

The Chat Types Unified Chat State module defines the transport-neutral contract used by OpenFrame chat consumers. It lets a chat panel operate against either the hub's Server-Sent Events transport or an OpenFrame agent's NATS transport without branching on the active implementation.

The module is implemented in the OpenFrame OSS Library and consumed at runtime by this repository's web application. The canonical source is [`unified-chat-state.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/unified-chat-state.types.ts).

## Purpose and Scope

Chat Types Unified Chat State is a TypeScript type boundary, not a transport implementation. It standardizes:

- The active message thread and message actions.
- Loading, thinking, streaming, hydration, and compaction status.
- Message sending, cancellation, clearing, entity discussion, and display actions.
- Per-turn model and token telemetry where the transport supports it.
- Dialog creation, selection, pagination, search, archive, rename, deletion, and ownership scope.
- Capability discovery through optional callbacks and the `dialogCapabilities` object.
- Connection state and agent-dialog token usage.

The contract intentionally represents transport-specific data as nullable or optional. This allows consumers such as an embeddable chat panel to render a consistent UI while correctly hiding unsupported features.

## Architectural Role

The module sits between transport adapters and chat presentation components. The adapters populate the contract; consumers read the contract and decide which controls to render. The consumer does not need to know whether the state came from SSE or NATS.

```mermaid
flowchart LR
    HubTransport["Hub SSE Transport"] --> Adapter["Unified Chat Adapter"]
    NatsTransport["OpenFrame NATS Transport"] --> Adapter
    Adapter --> State["Chat Types Unified Chat State"]
    State --> Embeddable["Embeddable Chat"]
    State --> Custom["Advanced Custom Embedders"]
    State --> Composer["Chat Composer"]
    State --> Thread["Message Thread"]
    State --> Dialogs["Dialog History Surface"]
```

The upstream package is `@flamingo-stack/openframe-frontend-core`. In this repository, it is consumed from the OpenFrame OSS Library's pinned preview package version recorded by the repository ecosystem metadata.

## Core Type Groups

### Dialog List Types

`FetchDialogsParams` describes a host callback request for a page of dialogs:

- `cursor` identifies the page position.
- `limit` bounds the requested page size.
- `search` is included only for server-side list search.
- `scope` selects either the viewer's dialogs (`my`) or all dialogs (`all`) when the host supports ownership filtering.

`FetchDialogsResult` returns the page's `DialogItem` records and a `nextCursor`. A `null` cursor terminates infinite scrolling. The adapter owns cursor progression; the host only resolves the request against its backend.

### Dialog Capabilities

`ChatDialogCapabilities` describes optional history and dialog affordances. Presence is the capability signal:

| Capability | Consumer behavior |
| --- | --- |
| `canRename` | Shows rename controls in dialog rows and the conversation header. |
| `canArchive` | Shows archive controls in dialog rows and the conversation header. |
| `fetchArchivedDialogs` | Enables archived-dialog pagination and the archive surface. |
| `unarchiveDialog` | Enables restoring an archived dialog. |
| `searchQuery` and `onSearchChange` | Connects list search state to the header and rail search fields. |
| `onCopyLink` | Enables copying a dialog URL owned by the host. |
| `compactDialog` | Requests context compaction for a dialog. |
| `emptyListSkipsToCompose` | Selects composer-first behavior when an unsearched list is empty. |

`EMPTY_DIALOG_CAPABILITIES` is a frozen, referentially stable empty object. Consumers can safely use it in memoization dependencies without causing rerenders from a newly allocated object.

### Dialog Creation Options

`ChatNewDialogOptions` supports launchers, tours, and other entry points that need to create a conversation with context:

- `title` supplies an application-defined name.
- `intent` identifies the backend operation or entity-creation intent.
- `prompt` supplies an initial user-visible message.
- `playbook` associates the initial turn with a playbook request.

All fields are optional because each adapter may support a different subset.

### Usage Types

`UnifiedUsageBreakdown` models SSE-only cross-call telemetry. It can contain token counts for the Haiku rewriter, classifier, and summarizer, plus routed-answer metadata such as model, complexity, and thinking budget.

The source file also defines the per-dialog `DialogTokenUsage` shape. It extends `TokenUsageCacheSplit` and records cumulative backend usage, including input, output, total, optional context size, and an optional chat-type discriminator. This is distinct from per-turn SSE telemetry: cumulative dialog usage is hydrated from agent backend data and live usage events, while per-turn fields describe the current request.

## Unified State Shape

`UnifiedChatState` is organized into the following functional areas.

### Message Thread State

- `messages` contains the current `ChatMessage` sequence.
- `actions` supplies stable callbacks for message controls such as approvals, questions, and suggestions.
- `displayApprovalTypes` optionally limits which approval tiers are rendered while a pending approval is resolved.
- `writingMessageId` identifies the message receiving streamed or continued output when the transport provides that information.
- `isHydratingHistory` indicates reconstruction of the transcript from server-side history.

The message renderer should use `actions` rather than expecting callbacks to be embedded in message parts. The contract keeps message data and interaction behavior separate.

### Streaming And Loading State

`isLoading` is the flat submit-lock signal. `streamingPhase` gives the finer-grained state machine:

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> thinking: sendMessage
    thinking --> streaming: stream output begins
    thinking --> idle: request completes without stream
    streaming --> idle: stream completes
    streaming --> idle: stopMessage
```

The phase is shared by both transports even though chunk boundaries differ. The hub's SSE implementation reports a connected state when a turn is not streaming because SSE is request-response rather than a permanent socket.

### Message Actions

The public action surface is deliberately narrow:

- `sendMessage` accepts text and optional `UnifiedSendMessageOptions`, returning a promise that can resolve to `void` or a boolean success value.
- `stopMessage` aborts an in-flight stream and is a no-op when idle.
- `clearMessages` clears only the local message buffer.
- `discussRef` starts a focused discussion for a `ChatRef`; it is transport-specific in behavior but stable in shape.
- `displayRef` is optional because only a transport with a display-command path can provide it.

A missing optional action means the affordance should be hidden or replaced with a supported fallback. It should not be represented by a misleading no-op callback.

### Send Message Options

`UnifiedSendMessageOptions` contains only options that can be represented on the shared public surface:

- `hidden` adds a user turn to model history without rendering the user message.
- `attachments` carries image attachments for transports that support them.
- `contextItems` carries entities selected through the composer context picker.
- `openframeAttachments` carries server-known OpenFrame chat files by attachment ID.
- `playbook` associates the message with a playbook request.
- `onSendFailed` reports a transport failure before the send settles unsuccessfully.
- `inOpenDialog` keeps a response tied to the dialog visible on screen during dialog creation.

Transport-specific extras remain inside the adapter. For example, image attachments are forwarded by the hub's SSE path but may be ignored by an agent's NATS path.

## Per-Turn Model Telemetry

The following fields describe the current hub/SSE turn and are `null` for an agent's NATS chat when equivalent metadata is unavailable:

- `currentProvider` identifies a supported model provider.
- `currentModelLabel` is the display label for the active model.
- `currentContextWindowMaxTokens` is the model context limit.
- `currentInputTokens` and `currentOutputTokens` describe turn usage.
- `currentContextTokens` describes current context occupancy when supplied.
- `currentCacheHitRatePct` reports cache utilization after the stream completes.
- `currentUsageBreakdown` contains cross-call usage details after the finish chunk.
- `usagePanel` optionally supplies the panel opened by the composer's token counter.

Consumers should treat these fields as telemetry, not as a prerequisite for rendering a conversation. A null value indicates unsupported, unavailable, or not-yet-arrived data rather than an invalid chat state.

## Dialog Management

The dialog-management fields support both a multi-dialog panel and a single-thread panel. The conversation-list signal is `dialogCapabilities` itself: when it is absent, the panel should not render the history surface. This avoids maintaining a separate boolean that could disagree with the capabilities object.

### Selection And Creation

- `dialogs` contains the dialogs currently loaded for the active scope.
- `activeDialogId` identifies the selected dialog, or is `null` for draft state.
- `activeDialog` supplies the authoritative record for the open dialog when it is not present in the loaded list.
- `selectDialog` switches dialogs or returns to draft state with `null`.
- `startNewDialog` creates and selects a dialog, returning its ID or `null` when unsupported.
- `isCreatingDialog` and `isFirstTurnPending` prevent sends from being routed to the wrong dialog during creation.
- `dialogError` reports an unresolved dialog or failed history read.

The distinction between `activeDialog` and `dialogs` matters for deep links, notifications, archived dialogs, and dialogs beyond the currently loaded pages.

### Mutations And Error Semantics

The contract intentionally gives dialog mutations different promise semantics:

- `deleteDialog` rejects on backend failure. Callers must await or catch it so a confirmation surface can remain open for retry.
- `archiveDialog` also rejects on failure and keeps the row when the operation does not succeed.
- `renameDialog` always resolves. It optimistically updates the title and rolls back on failure because existing dialog-manager callers may intentionally invoke it without awaiting.

These semantics are part of the public contract and should be preserved by adapters.

### Pagination And Reloading

- `isDialogsLoading` covers the initial dialog-list request.
- `dialogsError` distinguishes a failed initial load from a legitimate empty list.
- `reloadDialogs` retries the initial list request.
- `hasMoreDialogs` and `loadMoreDialogs` implement dialog pagination.
- `isMessagesLoading` covers active-dialog history loading.
- `hasMoreMessages` and `loadMoreMessages` implement historical message pagination.
- `reloadHistory` refreshes the active dialog through the same history path while retaining older pages already loaded above the first page.

### Ownership Scope

`dialogScope` and `setDialogScope` are optional. When present, they expose whether the list represents the current user's dialogs or all administrators' dialogs. Filtering belongs to the host; consumers must not re-filter `dialogs` locally.

## Data Flow

```mermaid
flowchart TD
    Compose["Composer Input"] --> Send["sendMessage"]
    Send --> Transport["SSE or NATS Adapter"]
    Transport --> Chunks["Response Chunks or Events"]
    Chunks --> Reducer["Message and Status Reduction"]
    Reducer --> ThreadState["messages and streamingPhase"]
    Reducer --> Telemetry["Nullable Usage Telemetry"]
    ThreadState --> Renderer["Chat Thread Renderer"]
    Telemetry --> Usage["Usage and Model Display"]
    DialogRequest["Dialog List or History Request"] --> Host["Host Backend Callback"]
    Host --> DialogState["dialogs and Pagination State"]
    DialogState --> History["History Surface"]
```

A typical turn follows this sequence:

1. The composer invokes `sendMessage` with shared options.
2. The active adapter translates those options into its transport request.
3. The adapter updates `isLoading` and moves `streamingPhase` from `idle` to `thinking`.
4. The first output chunk or equivalent event moves the phase to `streaming`.
5. Message data, actions, and optional telemetry are updated as events arrive.
6. Completion or cancellation returns the phase to `idle` and releases the composer.
7. The consumer renders only the capabilities and telemetry that are present.

## Consumer Integration Rules

When implementing a consumer of Chat Types Unified Chat State:

1. Use `streamingPhase` for detailed status text and `isLoading` for submit locking.
2. Gate dialog history on `dialogCapabilities`, not on the transport name.
3. Gate individual dialog controls on the presence of their capability callback or flag.
4. Treat nullable telemetry as optional display data.
5. Await rejecting mutations, especially deletion and archive operations.
6. Do not locally filter `dialogs`; use `dialogScope` and `setDialogScope` when supplied.
7. Preserve `activeDialog` as the source of truth for a directly opened dialog.
8. Pass shared send options through unchanged unless the adapter explicitly documents that a transport ignores one.
9. Use `displayRef` only when it is present; do not manufacture a no-op implementation.

## Dependency Relationships

The type contract composes types from the OpenFrame chat protocol and adjacent chat type modules:

```mermaid
flowchart LR
    Unified["Chat Types Unified Chat State"] --> ProtocolAttachment["Chat Protocol Attachments"]
    Unified --> ProtocolMessage["Chat Protocol Messages"]
    Unified --> ProtocolPlaybook["Chat Protocol Playbooks"]
    Unified --> ChatRefType["Chat Reference Types"]
    Unified --> ComponentTypes["Chat Component Types"]
    Unified --> ContextTypes["Chat Context Item Types"]
    Unified --> MessageTypes["Chat Message Types"]
    Unified --> UsageTypes["Chat Usage Types"]
```

The source file imports these dependencies as type-only imports, so the module defines compile-time contracts without introducing runtime initialization dependencies. The public state is then used by chat engine, stream, hook, panel, and embeddable-chat implementations elsewhere in the upstream frontend core package.

## Operational Considerations

### Transport Differences

The contract does not imply that the transports have identical capabilities. SSE can expose per-turn model telemetry and entity display commands; NATS agent chat can expose persistent connection state and cumulative dialog usage. Unsupported fields must remain null or absent according to the contract rather than being filled with fabricated values.

### Connection State

`connectionState` is one of `connected`, `connecting`, or `disconnected`. It is primarily meaningful for a persistent agent connection. The hub's request-response SSE implementation normally reports `connected` outside an active turn.

### Compaction

`isCompacting` locks the composer while context compaction is running. The compaction result is expected to appear in the thread as the normal context-compaction message rather than through a separate rendering protocol.

### Stability And Memoization

Several values are intended to be stable across renders, particularly `actions` and `EMPTY_DIALOG_CAPABILITIES`. Adapter implementations should avoid creating replacement objects or callbacks unnecessarily because consumers may compare them by reference in memoized message and panel components.

## Source Reference

The complete interface definitions, comments, and transport compatibility rules are maintained in [`unified-chat-state.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/unified-chat-state.types.ts).

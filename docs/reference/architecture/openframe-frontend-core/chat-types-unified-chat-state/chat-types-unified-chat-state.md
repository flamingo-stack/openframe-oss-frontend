# Chat Types Unified Chat State

## Overview

The Chat Types Unified Chat State module defines the transport-neutral contract used by OpenFrame chat surfaces. It lets one public chat hook expose the same state and operations whether the active conversation is served by:

- **Guide mode**, which uses the hub backend over server-sent events (SSE).
- **Mingo mode**, which uses the OpenFrame backend over NATS.

Consumers such as the Mingo chat shell, embeddable chat panels, and custom integrations can render messages, input controls, conversation history, usage indicators, and capability-driven actions without branching on the active transport. Transport-specific behavior remains inside the adapters; the public state uses nullable fields, optional callbacks, and presence-based capabilities where behavior differs.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source file is [unified-chat-state.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/unified-chat-state.types.ts).

## Architectural Role

This module is a type-and-contract boundary rather than a stateful implementation. It describes the values that transport adapters produce and the operations that chat UI components can call.

```mermaid
flowchart LR
    GuideAdapter["Guide SSE Adapter"] --> UnifiedState["Unified Chat State"]
    MingoAdapter["Mingo NATS Adapter"] --> UnifiedState
    UnifiedState --> ChatShell["Chat Shell"]
    UnifiedState --> Composer["Composer and Input"]
    UnifiedState --> History["Conversation History"]
    UnifiedState --> MessageView["Message and Card Renderers"]
    Host["Host Application"] --> UnifiedState
```

The contract has four broad responsibilities:

1. **Thread presentation**: expose messages, message actions, loading state, streaming phase, and the message currently being written.
2. **Transport operations**: send, stop, clear, discuss, and optionally display content from a referenced entity.
3. **Dialog management**: expose conversation lists, selection, creation, pagination, rename, archive, deletion, and reload behavior when an adapter supports them.
4. **Telemetry and health**: expose per-turn model data, usage data, cumulative dialog usage, and connection state.

## Core Design Principles

### Transport Independence

The state shape is shared by SSE and NATS. Consumers should use the returned values and capability presence rather than inspect a mode or adapter name. For example, `displayRef` is omitted when the active transport cannot display a referenced row; it is not supplied as a no-op callback.

### Capability By Presence

Optional callbacks and the optional `dialogCapabilities` object are feature signals. A UI should show an affordance only when its corresponding callback or capability exists. This avoids a separate boolean becoming inconsistent with an action object.

### Nullable Transport-Specific Data

Guide-only metadata, such as the current model label and cross-call usage breakdown, is represented as `null` when Mingo is active. Mingo-only cumulative dialog usage is also `null` in Guide mode. This preserves one stable contract while making unsupported data explicit.

### Host-Owned Backend Concerns

The host or adapter owns backend-specific details such as cursor resolution, URL construction, clipboard writes, ownership filtering, and request payload mapping. The public contract carries only the information required by the shared UI.

## Type Inventory

| Type | Purpose |
| --- | --- |
| `FetchDialogsParams` | Parameters passed to a host dialog-list fetch callback. |
| `FetchDialogsResult` | A page of dialogs and its continuation cursor. |
| `ChatDialogCapabilities` | Optional conversation-list and dialog-management affordances. |
| `DialogTokenUsage` | Cumulative token usage for an active Mingo dialog. |
| `ChatConnectionState` | High-level transport health: `connected`, `connecting`, or `disconnected`. |
| `StreamingPhase` | Turn phase: `idle`, `thinking`, or `streaming`. |
| `UnifiedUsageBreakdown` | Guide/SSE sub-call token telemetry and routing information. |
| `ChatNewDialogOptions` | Optional title, intent, and first prompt for a new dialog. |
| `UnifiedSendMessageOptions` | Transport-neutral options for sending a message. |
| `UnifiedChatState` | The complete shared state and operation contract. |
| `EMPTY_DIALOG_CAPABILITIES` | Frozen empty capability object for stable references. |

## Dialog List Contracts

### Fetch Dialog Parameters

`FetchDialogsParams` is the narrow host callback input for loading a dialog page:

- `cursor` identifies the page position.
- `limit` requests a page size.
- `search` is included only for server-side list search and should not be emitted as an `undefined` property.
- `scope` selects either the current user's dialogs (`my`) or all dialogs (`all`) when the host supports ownership filtering.

The adapter owns pagination semantics. The host resolves the cursor against its backend rather than implementing list-state policy in the shared UI.

### Fetch Dialog Results

`FetchDialogsResult` contains `dialogs`, an array of `DialogItem` values, and `nextCursor`. A `null` `nextCursor` explicitly terminates infinite scrolling. This is preferable to inferring completion from page length because the backend remains authoritative.

### Dialog Capabilities

`ChatDialogCapabilities` groups optional behavior for a conversation list:

- `canRename` and `canArchive` control row and header affordances.
- `fetchArchivedDialogs` enables archived-dialog pages.
- `unarchiveDialog` enables restoration.
- `searchQuery` and `onSearchChange` connect host-owned list search to the header and rail.
- `onCopyLink` delegates link shape and clipboard handling to the host.
- `compactDialog` requests on-demand context summarization; the resulting compaction is expected to appear in the thread as a normal context-compaction message.
- `emptyListSkipsToCompose` changes the empty-list landing policy for public or first-time experiences.

`EMPTY_DIALOG_CAPABILITIES` is a frozen singleton. Consumers can safely place it in memo dependency lists without causing rerenders that a newly allocated empty object would create.

## Message And Turn State

`UnifiedChatState.messages` is the current `ChatMessage[]` thread. `actions` is a stable `ChatMessageActions` object that supplies behavior for message controls such as approvals, ask-card choices, and suggestion chips. Message parts remain data-only; renderers resolve behavior through this action object.

The turn lifecycle is represented by three related fields:

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> thinking: "sendMessage called"
    thinking --> streaming: "first stream output"
    thinking --> idle: "request finishes without output"
    streaming --> idle: "turn completes or stops"
    idle --> idle: "no in-flight turn"
```

- `isLoading` is the flat input-locking signal. It is true while the turn is thinking, streaming, or otherwise in progress.
- `streamingPhase` provides the granular status used for "Thinking..." and "Streaming..." indicators.
- `writingMessageId` identifies the message receiving output when a response continues a non-final message. If it is absent or null, consumers generally treat the last message as the write target.
- `isHydratingHistory` optionally identifies server-transcript reconstruction during Guide mount-time hydration.
- `isCompacting` optionally locks the composer while context compaction is running.

`displayApprovalTypes` optionally limits which approval tiers are drawn while an earlier tier is pending. When it is undefined, every tier may be displayed. The approval part carries its own tier, and the shared inline-display rule determines presentation.

## Message Operations

### Sending Messages

`sendMessage(text, options)` returns a promise resolving to `void` or a boolean. A false result can indicate a failed request and is useful to batch approval flows; callers that only await completion can ignore the value.

`UnifiedSendMessageOptions` contains only options that are meaningful at the shared boundary:

- `hidden` adds user context to model history without rendering the user bubble. The assistant response remains visible. This supports post-approval continuation turns.
- `attachments` carries image attachments. Guide/SSE forwards them to the hub chat endpoint; Mingo/NATS currently drops them because its agent backend does not accept image attachments.
- `contextItems` carries entity selections from the composer context picker or mention trigger. The host maps these to its outgoing request format.
- `openframeAttachments` carries ready OpenFrame chat files by server attachment id. The optimistic bubble can render them, while the host publishes the ids.
- `onSendFailed` lets the chat engine report a transport error before a failed send resolves, so a host can restore file state or provide feedback.

### Stopping And Clearing

`stopMessage()` aborts an in-flight stream and is a no-op while idle. `clearMessages()` wipes only the local message buffer; it does not delete server-side history.

### Reference Actions

`discussRef(ref)` starts a focused discussion for a RAG entity in Guide mode. It is a no-op in Mingo mode because the agent does not provide entity-id-filtered retrieval.

`displayRef(ref)` is optional and is present only when the transport has a display path. Guide mode can dispatch a display slash command. Consumers should fall back to another working action when this callback is absent rather than render a dead display control.

## Model And Usage Telemetry

### Guide Per-Turn Metadata

The following fields describe the current Guide/SSE turn and are null in Mingo mode:

- `currentProvider` identifies the provider used for icon selection.
- `currentModelLabel` is the display name of the active model.
- `currentContextWindowMaxTokens` is the model context limit.
- `currentInputTokens` is populated from the first usage chunk.
- `currentOutputTokens` becomes known after stream completion.
- `currentContextTokens` optionally reports the current context occupancy.
- `currentCacheHitRatePct` reports the cache-hit percentage after the stream ends.
- `currentUsageBreakdown` reports sub-call usage after the SSE `finish` chunk.

`UnifiedUsageBreakdown` may include input/output pairs for the Haiku rewriter, classifier, and summarizer, plus `routedAnswer` metadata containing the selected model, complexity, and thinking budget. Until the finish chunk arrives, the breakdown is null.

### Mingo Dialog Usage

`dialogTokenUsage` is cumulative usage hydrated from the active Mingo dialog and updated by live token-usage events. `DialogTokenUsage` includes:

- `inputTokensSize`, `outputTokensSize`, and backend-reported `totalTokensSize`.
- Optional `chatType` and `contextSize`.
- The inherited `TokenUsageCacheSplit` fields, which preserve cache-related usage buckets.

The backend total should be trusted even if it is greater than input plus output, because cache reads can be counted separately. Cumulative dialog usage is distinct from per-turn SSE metadata.

`usagePanel` optionally supplies the interactive Mingo usage panel behind the composer's token counter. When absent or null, the counter remains plain text.

## Dialog Management State

Dialog-management fields are present with neutral defaults even when an adapter does not manage multi-dialog history. The shared UI should gate features on data and capability presence rather than on transport identity.

### Active Dialog And List

- `dialogs` is the available conversation list.
- `activeDialogId` identifies the selected dialog, or is null for draft state.
- `activeDialog` is the resolved record for the open conversation and may exist even when that dialog is outside the currently loaded list pages.
- `dialogError` describes why the active dialog could not be resolved or its history could not be read.
- `selectDialog(id)` selects an existing dialog or returns to draft state with null.
- `startNewDialog(options)` creates a dialog in the backend or local storage and returns its id, or null when creation is unsupported.

An archived `activeDialog` should make the conversation read-only. The host must update the record after a successful unarchive so the `archived` state no longer remains stale.

### Mutations And Reloads

- `deleteDialog(id)` rejects on backend failure. Callers must await or catch it so a confirmation surface can remain open for retry.
- `renameDialog(id, title)` always resolves. Implementations roll back optimistic changes and log failures rather than reject, because rename callers may intentionally use fire-and-forget behavior.
- `archiveDialog(id)` rejects on failure and keeps the row when the operation does not land.
- `reloadHistory()` optionally rereads the active dialog through the same mechanism used for its initial load.
- `reloadDialogs()` retries the initial dialog-list load after `dialogsError`.

### Pagination And Ownership

`isDialogsLoading`, `dialogsError`, and `isMessagesLoading` distinguish initial list loading, list failure, and active-message loading. `hasMoreDialogs` and `loadMoreDialogs()` implement cursor-based dialog pagination. `hasMoreMessages` and `loadMoreMessages()` implement historical-message pagination.

`dialogScope` identifies whether the list is scoped to `my` or `all`, and `setDialogScope` changes it when supported. Filtering is host-owned: the `dialogs` array must already reflect the selected scope.

## Connection And Transport Behavior

`connectionState` is one of `connected`, `connecting`, or `disconnected`. It drives health and reconnect affordances. Guide/SSE normally reports `connected` outside an active request because SSE is request-response rather than a long-lived socket. Mingo/NATS can use all three states to represent live-tail health.

```mermaid
flowchart TD
    Request["User Turn"] --> Phase["Streaming Phase"]
    Phase --> Health["Connection State"]
    Health --> Connected["Connected"]
    Health --> Connecting["Connecting"]
    Health --> Disconnected["Disconnected"]
    Connected --> Render["Render Shared Chat UI"]
    Connecting --> Retry["Show Reconnect or Waiting UI"]
    Disconnected --> Retry
```

Connection state and streaming phase are deliberately separate. A transport can be connected while idle, connecting while preparing a turn, or disconnected while retaining locally rendered messages.

## New Dialog Options

`ChatNewDialogOptions` supports launcher-driven conversations without leaking backend-specific request shapes:

- `title` names the dialog so it does not appear as an unnamed new chat.
- `intent` describes the backend intent, such as creating one entity; the backend may write the first message.
- `prompt` supplies a first message after the new dialog opens.

Adapters may ignore options they do not support. This makes the same launcher usable across Guide and Mingo without requiring consumers to know which transport is active.

## Typical Interaction Flows

### Send And Stream A Turn

```mermaid
sequenceDiagram
    participant User as "User"
    participant Composer as "Composer"
    participant State as "Unified Chat State"
    participant Adapter as "SSE or NATS Adapter"
    participant View as "Message View"
    User->>Composer: "Submit text and attachments"
    Composer->>State: "sendMessage(text, options)"
    State->>Adapter: "Start transport request"
    Adapter-->>State: "Thinking and stream events"
    State-->>View: "Update messages and streamingPhase"
    Adapter-->>State: "Completion or failure"
    State-->>Composer: "Resolve result and unlock input"
```

### Load A Dialog Page

```mermaid
flowchart TD
    Open["Open History Surface"] --> Initial["isDialogsLoading = true"]
    Initial --> Fetch["Host fetchDialogs(params)"]
    Fetch --> Page["dialogs plus nextCursor"]
    Page --> More{{"More pages?"}}
    More -->|"yes"| Scroll["loadMoreDialogs()"]
    Scroll --> Fetch
    More -->|"no"| Settled["isDialogsLoading = false"]
    Settled --> Empty{{"Empty and unsearched?"}}
    Empty -->|"skip policy"| Compose["Land on Composer"]
    Empty -->|"keep list"| List["Render Current Chats"]
```

### Resolve An Archived Or Linked Dialog

A dialog opened from a link, notification, or reload may not be included in the loaded list pages. The host resolves `activeDialog` independently, including its title, owner, and archived status. If the record is archived, the thread is read-only until `unarchiveDialog` succeeds and the host updates the record.

## Consumer Guidance

1. Treat `UnifiedChatState` as the only public integration surface for shared chat UI.
2. Use `streamingPhase` for status text and `isLoading` for submit locking.
3. Check optional callbacks before rendering actions such as display, search, archive, rename, copy-link, compaction, and restore.
4. Await rejecting mutations, especially `deleteDialog` and `archiveDialog`; handle errors without closing retry-capable confirmation UI.
5. Do not infer an empty list from a failed request. Check `dialogsError` first.
6. Use `nextCursor` and `hasMoreDialogs` as pagination authority rather than page length.
7. Keep per-turn metadata and cumulative dialog usage conceptually separate.
8. Do not assume image attachments work in both transports; Mingo currently drops them.
9. Do not replace `EMPTY_DIALOG_CAPABILITIES` with a new empty object in memoized integrations.
10. Avoid branching on SSE versus NATS in consumers; branch on values and capabilities exposed by this contract.

## Boundary And Maintenance Notes

The module intentionally keeps transport-specific extras out of `UnifiedSendMessageOptions` unless both transports can honor them. Adding a field to the public state is therefore a compatibility decision: adapters must provide a sensible value or a documented null/default, and consumers must remain correct when the feature is absent.

When changing dialog behavior, preserve the distinction between optional capability presence and neutral operational defaults. When changing telemetry, preserve the distinction between Guide per-turn fields and Mingo cumulative dialog fields. When changing failure semantics, document whether callers must catch a rejection or observe an optimistic rollback.

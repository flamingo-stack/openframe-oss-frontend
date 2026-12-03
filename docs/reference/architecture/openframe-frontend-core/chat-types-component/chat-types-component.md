# Chat Types Component

The Chat Types Component module is the TypeScript contract layer for OpenFrame chat presentation and interaction components. It defines the props, refs, callback signatures, and supporting data shapes used by chat containers, headers, message threads, composers, sidebars, status indicators, approval displays, model usage displays, and entity-aware rendering.

The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this frontend through its pinned preview package. Its source of truth is [`component.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/component.types.ts).

## Purpose And Scope

The Chat Types Component module keeps chat UI implementations data-agnostic while allowing the host application to supply application-specific behavior. It standardizes:

- Layout and identity props for chat containers and headers.
- Message rendering, streaming, approval, attachment, citation, and entity-card behavior.
- Composer input behavior, imperative controls, slash commands, mentions, and file attachments.
- Conversation history, dialog selection, pagination, loading, and archive metadata.
- Model identity, token usage, context compaction, thinking, typing, and connection states.
- Host-provided navigation and entity renderers, so the shared library does not need to know application routes or record-fetching rules.

The module contains contracts rather than business logic. Components that implement these contracts decide how values are rendered; hosts decide how callbacks connect to transport, routing, storage, and domain APIs.

## Architecture Overview

The module sits between shared chat protocol types and concrete chat components. It also accepts host-owned adapters for navigation, entity cards, attachment previews, slash-command actions, and message actions.

```mermaid
flowchart LR
    Protocol["Chat Protocol Types"] --> Contracts["Chat Types Component"]
    Contracts --> Surface["Chat UI Components"]
    Host["Host Application"] --> Contracts
    Contracts --> Transport["Chat Transport And State"]
    Contracts --> Navigation["Host Navigation Adapter"]
    Contracts --> Entities["Host Entity Renderers"]
    Contracts --> Attachments["Attachment Management"]
```

### Contract Boundaries

| Boundary | Types Involved | Responsibility |
| --- | --- | --- |
| Protocol to UI | `ChatMessage`, `ChatPart`, `ChatMessageMetadata` | Supplies ordered message content and metadata for rendering. |
| Host to UI | Component props and callbacks | Supplies identity, layout preferences, actions, and application-specific renderers. |
| UI to Host | Ref methods and event callbacks | Requests focus, submission, scrolling, attachment handling, and command actions. |
| Transport to UI | Connection, typing, progress, and usage fields | Describes live response state without embedding a transport implementation. |
| UI to Navigation | `NavLinkAnchorComponent` | Lets the host apply its routing and cross-origin navigation policy. |

## Component Contract Families

### Container And Header Contracts

`ChatContainerProps` extends `HTMLAttributes<HTMLDivElement>` and adds optional children, allowing a host to wrap a complete chat surface while retaining normal DOM attributes.

`ChatHeaderProps` describes the assistant identity and the header's actions. It supports:

- User name, avatar, icon, and connection status.
- Settings, new-chat, close, and back callbacks.
- Optional server URL and arbitrary header actions.
- Ticket information through `ChatHeaderTicketInfo`, including custom lifecycle status names, kinds, and colors.
- MSP organization branding through `MspOrganizationCardProps`.
- Loading skeleton states for assistant identity and MSP organization data.
- `fullWidth` and `bare` layout modes for embedded drawers and side panels.

The `userTitle` field remains part of the compatibility surface but is intentionally not rendered by the current header implementation. Consumers should not assume it creates a second identity line.

`ConnectionIndicatorProps` is intentionally small: it carries only a `ConnectionStatus`, leaving visual treatment to the indicator component.

### Message And Thread Contracts

`ChatMessageEnhancedProps` is the per-message rendering contract. It combines standard div attributes with message content and presentation controls:

- `role` and ordered `parts` identify the message.
- `assistantType`, `authorType`, `selfAuthorType`, and `nameEveryTurn` distinguish speakers in two-party and multi-party conversations.
- `appearance` and `approvalVariant` select visual generation and audience-specific approval presentation.
- `actions`, progress, interruption state, timestamps, typing state, avatars, and assistant identity control the message row.
- `contextItems` and `resolveContextIcon` render attached entity context.
- `renderContextItem`, `renderRecordChip`, and `renderEntityCard` delegate domain-specific entity rendering to the host.
- `NavLinkAnchor` delegates markdown link routing to the host.
- OpenFrame attachment fields render sent files, previews, and ticket-file receipts.

The renderer callbacks are deliberately separate. Context items represent the user's manually attached entities, record chips represent protocol record links in message content, and entity cards represent richer inline references. Keeping these paths distinct prevents application-specific entity knowledge from leaking into the shared library.

`ChatMessageListProps` applies the same message contract across a complete thread. In addition to `messages`, it manages loading, typing, scroll behavior, message pagination, approvals, appearance, author ownership, and host renderers. Important controls include:

- `writingMessageId` for associating a live answer with the message being written.
- `hasNextPage`, `isFetchingNextPage`, and `onLoadMore` for older-message loading.
- `autoScroll`, `smoothScroll`, `pinBottom`, `overscrollContain`, and `fadeEnd` for interactive and passive replay surfaces.
- `fill` and `pageSize` for deterministic loading skeletons.
- `renderAfterMessage` for content owned by a particular message, such as answer-specific source chips.
- `fullWidth` for panel layouts and deprecated `contentClassName` for non-binary width overrides.

`ChatMessageListRef` provides imperative scrolling and position restoration:

- `scrollToBottom(smooth?)`
- `getScrollPosition()`
- `setScrollPosition(position)`

### Composer And Input Contracts

`ChatInputProps` extends textarea attributes while replacing the native submit model with chat-specific behavior. The central callback is `onSend`, which may return `void`, a boolean, or a promise. Returning `false` keeps the draft, which allows a host to preserve user input after a failed send.

The input contract supports:

- Sending and stopping streamed responses.
- Disabled and awaiting-technician states.
- Classic and version-two hand-off presentation through `appearance`.
- Responsive width, row limits, custom send labels, and optional send buttons.
- Empty-text sends for attachment-only replies.
- Draft change notifications and `@`-mention query notifications.
- Start and end adornments, border suppression, and ephemeral preview text.
- Character limits that refuse over-limit sends without truncating the draft.
- Slash-command autocomplete through `SlashCommandsProp`.
- OpenFrame attachment staging, drag-and-drop, paste, preview, and send gating.

`ChatInputRef` exposes the imperative surface needed by quick actions and context pickers:

- Focus, blur, clear, set, read, and submit the current value.
- `setValueAndCursor` for find-style commands.
- `removeMentionTrigger` for removing an active trailing query.
- `commitMention` for replacing a query with a typed entity token and optional `MentionMeta`.

The mention model supports multiple committed tokens. `MentionMeta` supplies the display label and optional icon for an inline chip.

### Slash Command Contracts

`SlashCommandsProp` lets the host provide server-resolved command metadata without hard-coding route knowledge into the shared library. The host supplies:

- `fetchCommands(prefix, signal)` to load commands for a typed prefix.
- `resolveSourceIcon` to map a source identifier to an icon and human-readable label.
- `onAction` to map a declared action to an input mutation or submission.

`SlashCommandSummary` describes a command, its description, optional argument hint, source identity, display label, icon, category, display order, and action affordances. `SlashCommandSummaryAction` uses the stable literal action IDs `browse`, `search`, `find`, and `display`. `SlashCommandSourceMeta` is the icon-and-label result returned by the host resolver.

This design keeps the wire shape stable while allowing the host to own command semantics. The shared component renders the affordances; it does not decide how a command changes the draft or how the backend resolves it.

### Attachment Contracts

`OpenFrameComposerAttachments` is the opt-in composer contract for Mingo and Fae attachment flows. It contains the selected attachment profile, staged items, existing chat-file count, optional context-token budget, refusal notice, and add/remove callbacks.

`OpenFrameChatAttachments` extends that contract for a complete chat surface. It adds:

- Opening sent files.
- Resolving authenticated previews for sent images.
- Moving ready items into a message before send.
- Restoring items after a failed send.
- Clearing staged files when the conversation or mode changes.

When attachment props are absent, consumers can preserve the existing text-only composer behavior. When present, the host remains the owner of validation, upload state, attachment IDs, and recovery.

### Sidebar And Dialog Contracts

`DialogItem` is the normalized conversation-row model. It includes identity, title, last-message preview, timestamp, active state, unread count, owner identity, archive state, pending-title state, and conversation-wide attachment count.

`ChatSidebarProps` adds new-chat and dialog-selection callbacks, loading and creation states, active dialog identity, child content, and infinite-scroll controls. `DialogListItemProps` renders one dialog row and supports a row-level loading state.

The distinction between list-row metadata and active-dialog metadata is significant. Archive and attachment information may be known for the active dialog even when only a partial history is loaded, while ordinary list rows need not carry the same detail.

### Status And Feedback Contracts

The module defines focused contracts for transient and explanatory UI:

- `ChatTypingIndicatorProps` controls size, text visibility, label text, speaker name, and dot styling.
- `ToolExecutionDisplayProps` carries a `ToolExecutionData` message and separates assistant identity from viewer audience. The `variant` determines whether client-facing or admin-facing tool copy is shown.
- `ErrorMessageDisplayProps` carries a title, optional details, and `error`, `warning`, or `info` severity.
- `ContextCompactionDisplayProps` represents `started` or `completed` context compaction.
- `ThinkingDisplayProps` carries thinking text and whether it is still streaming.
- `AskDisplayProps` groups clarification cards and optionally accepts an exact-label selection callback.

`AskDisplayProps.onSelect` receives an option label verbatim. Hosts must not reword the label because the next-message classifier resolves the response against the labels originally offered.

### Model And Usage Contracts

`ModelDisplayProps` describes the selected provider and model, context budget, token usage, loading state, icon visibility, model selection behavior, and usage presentation. It supports two complementary usage modes:

1. `breakdown` and `hitRatePct` provide a hover explanation for answer and helper-model token usage.
2. `usagePanel` replaces the token tail with a button that opens a richer usage panel.

`ModelUsageBreakdown` currently represents optional Haiku rewriter, classifier, and summarizer input/output pairs. Optional fields allow routes to omit helpers that were not used.

`ModelMenu` groups model-selection actions, can be disabled while a response streams, and can enable mobile drill-down behavior. `onModelClick` and `modelTooltip` support hosts that route model changes to a settings surface instead of opening a menu.

## Data Flow And Interaction

The following flow shows how a user message moves through the contracts without requiring the shared component to own transport or application routing.

```mermaid
sequenceDiagram
    participant User as User
    participant Input as Chat Input
    participant Host as Host Application
    participant Transport as Chat Transport
    participant List as Message List
    participant Message as Message Renderer
    User->>Input: Type text, mention, or command
    Input->>Host: onValueChange and trigger callbacks
    User->>Input: Submit message
    Input->>Host: onSend(message)
    Host->>Transport: Publish turn
    Transport-->>Host: Stream message parts and metadata
    Host->>List: Update messages and writing state
    List->>Message: Pass message props and host renderers
    Message-->>User: Render text, tools, approvals, and entities
```

### Streaming And Scroll Behavior

A host normally controls the message array and marks the active writing message with `writingMessageId`. The list can then combine:

- A pending typing indicator or custom `typingMessage`.
- Incremental message parts.
- Progress rows and interruption notices.
- Smart follow behavior through `autoScroll`.
- Deterministic replay behavior through `pinBottom`.
- Imperative restoration through `ChatMessageListRef`.

`pinBottom` is intended for passive scripted streams and should generally be paired with `autoScroll={false}`. Interactive chat surfaces should prefer the library's smart-follow behavior so a reader who scrolls upward is not repeatedly forced back to the newest content.

### Navigation And Entity Rendering

Markdown links, record links, manually attached context, and inline entity cards use separate extension points:

```mermaid
flowchart TD
    Part["Chat Message Part"] --> Markdown["Markdown Link"]
    Part --> Record["Record Link"]
    Part --> Entity["Entity Reference"]
    Markdown --> Anchor["NavLinkAnchor"]
    Record --> RecordChip["renderRecordChip"]
    Entity --> EntityCard["renderEntityCard"]
    Context["Attached Context Item"] --> ContextChip["renderContextItem"]
    Anchor --> Host["Host Routing Rules"]
    RecordChip --> HostData["Host Entity Data"]
    EntityCard --> HostData
    ContextChip --> HostData
```

If a host does not provide a renderer, the shared library can fall back to label-oriented rendering where supported. Hosts should keep renderer function identities stable, especially during streaming, so memoized message rows do not rerender unnecessarily.

## Integration Guidance

### Choosing Author And Appearance Values

Use `selfAuthorType` when a thread contains more than one kind of user. For a simple two-party conversation, omission can preserve the default where every `user` turn belongs to the viewer. Use `nameEveryTurn` for multi-party ticket-style threads where faces alone do not identify the speaker.

Treat `assistantType` and `approvalVariant` as different dimensions:

- `assistantType` identifies the assistant associated with the conversation.
- `approvalVariant` identifies the audience viewing the approval block.

For example, an administrative view of a Fae conversation should retain the admin approval variant even though the assistant type is Fae.

### Preserving Drafts And Failed Sends

Hosts should return `false` from `onSend` when a send fails synchronously or asynchronously and the draft should remain available. Attachment-aware hosts should also use `onMessageSendFailed` to restore files that were moved out of the tray for the failed send.

### Maintaining Stable Callback Identity

The message and list contracts explicitly support memoized rendering. Keep `renderContextItem`, `renderRecordChip`, `renderEntityCard`, `resolveContextIcon`, and attachment-preview callbacks stable with module-level functions or `useCallback` where practical. Creating new callback objects on every streamed chunk can defeat message memoization.

### Handling Loading States

Use component-level loading props when the component owns the skeleton layout:

- `ChatHeaderProps.isLoading` for assistant identity.
- `ChatHeaderProps.isMspLoading` for organization branding.
- `ChatMessageListProps.isLoading` for thread rows.
- `ChatSidebarProps.isLoading` and `DialogListItemProps.loading` for history.
- `ModelDisplayProps.loading` for provider and token context.

`fill` and `pageSize` should be selected to match the host's fixed panel dimensions and query limits so loading states do not introduce unexpected scrollbars or layout shifts.

## Dependency Relationships

The component contracts depend on adjacent shared-library domains rather than concrete application modules:

- Chat protocol attachment profiles provide attachment identity, profiles, and message attachment shapes.
- Chat protocol message types provide `ChatMessage`, `ChatPart`, metadata, tool data, and ticket-file receipts.
- Chat domain types provide assistant, author, appearance, connection, and approval variants.
- Context and message types provide attached context items, ask options, message actions, and tool execution data.
- UI types provide action-menu groups and avatar-stack people.
- Chat reference and organization-card types support entity navigation and MSP branding.
- Chat usage types provide the data required by model usage panels.

At runtime, the frontend consumes these contracts from the `@flamingo-stack/openframe-frontend-core` package. The package is an upstream dependency of the OpenFrame OSS Frontend application; the frontend itself publishes the `openframe_console` Cargo artifact and also uses NATS-related runtime infrastructure. Those ecosystem relationships are outside this type-only module.

## Testing And Maintenance Considerations

When changing this module:

1. Preserve backward-compatible optional props unless a coordinated migration is planned.
2. Keep callback argument shapes serializable or straightforward to adapt at the host boundary.
3. Treat literal unions such as slash-command action IDs and connection or appearance variants as wire and rendering contracts.
4. Update both the component implementation and its host adapters when adding a new renderer callback.
5. Verify loading, streaming, failed-send, attachment-only, multi-party, and embedded-panel scenarios.
6. Check memoization-sensitive callbacks when changing message or list props.
7. Keep comments that describe deliberate compatibility behavior, such as ignored legacy props, because they document constraints that are not obvious from the type shape.

## Summary

The Chat Types Component module is the shared vocabulary for OpenFrame chat surfaces. It does not fetch dialogs, publish messages, resolve records, or choose routes. Instead, it defines the stable boundary through which those responsibilities are composed: protocol data enters the UI, host callbacks provide product-specific behavior, and refs expose the small set of imperative operations required for chat interactions.
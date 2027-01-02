# Chat Types Component

## Overview

The Chat Types Component module defines the TypeScript contracts that connect OpenFrame chat UI components to their host applications. It is a type-only boundary: the module does not render chat screens or manage transport state directly. Instead, it standardizes component props, imperative refs, message presentation callbacks, attachment workflows, slash-command behavior, model and usage display data, and dialog-list records.

The primary definitions come from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository through the pinned prerelease package version `0.0.1124`. The module also includes the web application's `RelayProviderProps` contract, which describes the children accepted by the Relay environment provider.

Source definitions:

- [OpenFrame component type definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/component.types.ts)
- [Web Relay provider](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/relay/provider.tsx)

## Purpose And Scope

The module provides stable contracts for several collaborating layers:

- **Composition:** container, header, input, message-list, sidebar, and dialog-row props.
- **Presentation:** typing, connection, thinking, error, tool-execution, ask, and context-compaction display props.
- **Message integration:** message parts, actions, entity renderers, markdown navigation, context chips, attachments, and interruption state.
- **Composer interaction:** imperative input operations, mentions, slash commands, empty sends, previews, length limits, and attachment staging.
- **Conversation navigation:** dialog records, active state, ownership, archives, unread counts, title generation, and infinite scrolling.
- **Model and usage visibility:** provider/model identity, context budgets, token counts, helper-call breakdowns, model menus, and usage panels.
- **Application integration:** the Relay provider's `children` contract for mounting the shared Relay environment.

The module deliberately keeps application-specific behavior in host callbacks. For example, the library can request that a host render an entity card, but it does not need to know how that entity is fetched or routed.

## Architecture Overview

```mermaid
flowchart LR
    Host["Host Application"] --> Contracts["Chat Types Component Contracts"]
    Contracts --> Shell["Chat Shell Props"]
    Contracts --> Conversation["Conversation And Message Props"]
    Contracts --> Composer["Composer And Input Contracts"]
    Contracts --> Display["Status And Usage Display Props"]
    Contracts --> Relay["Relay Provider Props"]
    Protocol["Chat Protocol Types"] --> Contracts
    ChatTypes["Chat Domain Types"] --> Contracts
    Conversation --> Renderers["Host Renderers And Callbacks"]
    Composer --> Host
    Relay --> GraphQL["Relay Environment"]
```

The component contracts consume adjacent protocol and domain types, including messages, message parts, attachments, chat references, context items, slash-command sections, assistant identities, connection status, and approval variants. Those dependencies describe the wire and domain shapes; this module adapts them to reusable UI boundaries.

## Contract Families

### Chat Shell Contracts

`ChatContainerProps` extends standard `HTMLDivElement` attributes and allows arbitrary React children. It is the base contract for a host-owned chat frame.

`ChatHeaderProps` models the identity and action area at the top of a conversation. It supports:

- Assistant identity through `userName`, `userAvatar`, and `userIcon`.
- Header actions such as settings, new-chat, close, and back callbacks.
- Connection context through `connectionStatus` and an optional `serverUrl`.
- Optional ticket information through `ChatHeaderTicketInfo`, including lifecycle status names, kinds, and colors.
- Tenant branding through `mspOrganization` and a loading state through `isMspLoading`.
- Layout modes through `fullWidth` and `bare`.
- Identity loading through `isLoading`, which lets the header reserve the resolved identity layout.

`ChatHeaderTicketInfo` is intentionally presentation-oriented. Its `title` and `meta` are React nodes, while status fields let a host preserve canonical status styling or supply custom lifecycle color information.

`ConnectionIndicatorProps` is the focused contract for rendering a connection state and accepts a `ConnectionStatus` value.

### Message Rendering Contracts

`ChatMessageEnhancedProps` is the principal message-rendering boundary. It requires the message `role` and ordered `parts`, then adds optional metadata and host-owned behavior:

- Speaker identity: `name`, `assistantType`, `authorType`, `selfAuthorType`, avatars, and timestamps.
- Rendering state: `showAvatar`, `isTyping`, `interrupted`, approval display tiers, and `playbookCommand`.
- Actions: a stable `ChatMessageActions` object controls message affordances without embedding callbacks in individual parts.
- Context: `contextItems` and `resolveContextIcon` display attached entity context.
- Entity rendering: `renderContextItem`, `renderRecordChip`, and `renderEntityCard` delegate application-specific cards and chips to the host.
- Navigation: `NavLinkAnchor` lets the host provide its routing-aware markdown anchor component.
- OpenFrame files: sent attachments, click handling, and preview resolution are passed through explicit callbacks.
- Ticket receipts: `openframeTicketFiles` identifies a ticket-file receipt row.

The separation between data and renderers is important. The library owns message layout and protocol-aware interpretation, while the host owns entity-specific fetching, routing, and application policy.

`ChatMessageListProps` lifts these concerns to a complete thread. It adds loading, pagination, scrolling, layout, assistant identity, viewer identity, approval rendering, and callbacks that are forwarded to each enhanced message. Its scrolling controls distinguish interactive chat from passive scripted demos:

- `autoScroll` provides smart follow behavior while the viewer remains at the bottom.
- `pinBottom` hard-snaps a passive replay to the newest content when height grows.
- `smoothScroll`, `overscrollContain`, `fadeEnd`, `fill`, and `fullWidth` control the host's visual environment.
- `hasNextPage`, `isFetchingNextPage`, and `onLoadMore` support older-message pagination.
- `renderAfterMessage` attaches content to the message that owns it, such as answer-specific sources.

`ChatMessageListRef` exposes controlled scrolling and position restoration through `scrollToBottom`, `getScrollPosition`, and `setScrollPosition`. A host can therefore preserve a user's position across hydration or explicitly follow a stream without reaching into the list implementation.

### Composer And Input Contracts

`ChatInputProps` extends textarea attributes while replacing the native submit shape with chat-specific behavior. It supports:

- Sending and stopping through `onSend` and `onStop`.
- Draft retention when a send callback returns `false` or resolves to `false`.
- Disabled and awaiting-technician states, including team avatars and counts.
- Slash-command autocomplete through `SlashCommandsProp`.
- Empty sends for attachment-only replies through `allowEmptySend`.
- Mention-trigger notifications through `onMentionQueryChange` and draft synchronization through `onValueChange`.
- Escape handling through `onEscape`.
- Input adornments, previews, border suppression, row limits, and send-button labels.
- Message length enforcement without truncating the user's draft.
- OpenFrame attachment staging and optional drop-zone ownership.

`ChatInputRef` is the imperative API used by quick actions and the composer orchestration layer. It supports focus and blur, draft reads and writes, immediate submission, caret placement, mention-trigger removal, and mention commitment. `commitMention` writes a stable `@<type>:<id>` token while optionally retaining display metadata for the inline chip.

`MentionMeta` provides the resolved display label and optional leading icon for a committed mention.

### Slash Command Contracts

Slash commands are modeled as server-defined summaries rather than hard-coded UI actions. `SlashCommandSummary` contains the command identifier, description, optional argument hint, source metadata, section, pinning, display order, record metadata, and an ordered list of `SlashCommandSummaryAction` values.

`SlashCommandActionId` defines the stable wire actions:

- `browse` submits the command without an argument.
- `search` places the cursor after the command and a trailing space.
- `find` creates a quoted lookup argument and positions the cursor inside it.
- `display` requests direct record-body display behavior.

`SlashCommandsProp` keeps command retrieval and command effects in the host. `fetchCommands` receives a prefix and optional abort signal, `onAction` maps an action to input mutations, and `onPickRecord` lets a host attach a selected record to the outgoing message.

### Attachment Contracts

`OpenFrameComposerAttachments` describes the opt-in attachment tray used by Mingo and Fae composers. The host owns staged items and receives file additions and removals. The contract also carries the attachment profile, existing chat-file count, optional context-token budget, and refusal notice.

`OpenFrameChatAttachments` extends that contract for an embeddable chat. It adds:

- Opening sent files.
- Resolving signed image previews.
- Moving ready files into a message before send.
- Restoring files after a failed send.
- Clearing staged files when the conversation changes.

This design makes attachment state explicit and prevents files staged for one dialog from accidentally being sent in another dialog.

## Display And Status Contracts

The module includes small, composable contracts for specialized message and chat states:

- `ChatTypingIndicatorProps` controls size, text visibility, label text, speaker name, and dot styling.
- `ToolExecutionDisplayProps` renders a tool execution with assistant identity and an explicit admin/client audience variant.
- `ErrorMessageDisplayProps` carries a required title, optional details, and error, warning, or info severity.
- `ContextCompactionDisplayProps` distinguishes compaction `started` from `completed`.
- `ThinkingDisplayProps` carries thinking text and whether it is still streaming.
- `AskDisplayProps` groups clarification questions into cards and optionally reports the selected label verbatim.

The explicit `variant` fields are preferable to deriving audience from assistant identity. A Fae conversation can appear in an administrative surface, so rendering policy belongs to the consumer's declared audience.

## Model And Usage Contracts

`ModelDisplayProps` describes the model identity row and its context-budget tail. It supports loading skeletons, provider and model labels, context-window usage, optional provider icons, click behavior, tooltips, a model-selection menu, and a usage panel.

`ModelUsageBreakdown` records optional helper-call input and output token counts for rewriters, classifiers, and summarizers. `hitRatePct`, `inputTokens`, and `outputTokens` complement the aggregate `usedTokens` value. Optional fields allow the display to omit helper rows when a particular chat path did not invoke those helpers.

`ModelMenu` groups model actions and can disable selection while a response streams. `mobileDrillDown` allows a host to opt into a full-width provider/model selection experience on smaller screens.

## Dialog And Sidebar Contracts

`DialogItem` is the shared record for chat history rows. It captures identity and title data, last-message preview, timestamps, active and unread state, ownership, archived state, pending title generation, and the total attachment count for the active conversation.

`ChatSidebarProps` adds dialog selection, new-chat creation, loading states, children, and infinite-scroll callbacks. `DialogListItemProps` wraps one `DialogItem` and supports active selection and row-level loading skeletons.

The sidebar contract keeps creation and selection callbacks separate. A host can therefore show a creating state without confusing it with selecting an existing conversation.

## Relay Integration

The web application exports `RelayProviderProps` with a single `children` field. The provider memoizes the singleton Relay environment and passes it to React Relay's environment provider. The type belongs in this module's integration picture because it marks the application boundary where GraphQL-backed chat or surrounding application data becomes available.

```mermaid
sequenceDiagram
    participant Host as "Host Application"
    participant Relay as "Relay Provider"
    participant Chat as "Chat Components"
    participant Env as "Relay Environment"

    Host->>Relay: Provide children
    Relay->>Env: Resolve singleton environment
    Relay->>Chat: Render children with Relay context
    Chat->>Host: Request callbacks and renderers through typed props
    Host->>Chat: Supply messages, actions, identity, and navigation
```

## Typical Data Flow

```mermaid
flowchart TD
    State["Host Chat State"] --> List["ChatMessageListProps"]
    List --> Message["ChatMessageEnhancedProps"]
    Message --> Parts["Message Parts And Attachments"]
    Message --> Entity["Host Entity Renderers"]
    Input["ChatInputProps"] --> Draft["Draft And Mention State"]
    Draft --> Commands["Slash Commands And Attachments"]
    Commands --> Send["Host Send Callback"]
    Send --> State
    State --> Sidebar["ChatSidebarProps"]
    Sidebar --> Dialogs["DialogItem Records"]
```

A host typically owns the state loop: it loads dialogs and messages, passes them into the sidebar and message list, supplies renderers and actions, and receives composer events. The library contracts ensure that each stage has a predictable shape without forcing a specific state-management or transport implementation.

## Design Invariants

### Host-Owned Application Knowledge

Entity chips, entity cards, routing, signed attachment URLs, and command effects are supplied by callbacks. This keeps the reusable library independent from the consuming application's record models and navigation system.

### Stable Callback Identity

Several renderer callbacks are consumed by memoized message components. Hosts should use module-level functions or `useCallback` where practical, especially for `renderContextItem`, `renderRecordChip`, `renderEntityCard`, and navigation anchors, so streaming updates do not invalidate message memoization unnecessarily.

### Explicit Viewer And Assistant Identity

`assistantType` identifies the assistant associated with a conversation, while `approvalVariant` and related audience fields identify how the current surface should render it. These concepts remain separate so an administrative view of a client conversation does not accidentally receive end-client presentation.

### Type-Only Composition Boundary

The module describes contracts but does not own transport, persistence, authentication, or GraphQL environment construction. Those concerns remain in chat engine, stream, protocol, hook, and application layers that consume these contracts.

## Dependency Summary

The definitions rely on the following adjacent domain concepts:

- Chat protocol messages and parts.
- OpenFrame attachment profiles, items, and sent-message attachments.
- Slash-command sections.
- Chat identity, approval, and connection unions.
- Context items, picked records, and chat references.
- Tool execution and ask-option message data.
- UI action groups and avatar-stack people.
- MSP organization card and usage-panel data.

The module is consumed by reusable chat components in the OpenFrame OSS Library and by OpenFrame web application integration points. The repository's pinned ecosystem facts identify `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` as the npm dependency that supplies the library definitions.

## Maintenance Guidance

When extending this module:

1. Prefer a focused interface or type in the family that owns the behavior.
2. Keep application-specific data behind callbacks instead of importing host entities into shared contracts.
3. Preserve optionality for backward-compatible behavior and document defaults in the type comments.
4. Distinguish data ownership from rendering ownership, especially for attachments, records, and markdown links.
5. Keep imperative ref methods narrowly scoped to user-visible editor or scroll operations.
6. Update both the reusable library source and the consuming host contract when a wire shape changes.
7. Validate that new callbacks are safe for memoized message and list rendering.

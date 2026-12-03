# Chat Components

## Purpose

The Chat Components module is the reusable chat experience supplied by the `@flamingo-stack/openframe-frontend-core` artifact. It provides the presentation, interaction, accessibility, loading, navigation, attachment, context-selection, approval, history, and hosting primitives needed to embed OpenFrame chat surfaces in an application.

The module is consumed by this repository through the pinned package version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation documented here is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), rather than in this repository.

The central orchestration component is `EmbeddableChat`. It connects a host-provided chat runtime to either a drawer, an application-owned panel, or an inline layout. Lower-level components remain independently usable for ticket conversations, transcript viewers, Slack-like feeds, guided experiences, and custom chat shells.

## Architectural Overview

Chat Components is organized as a layered system:

1. **Hosting and runtime integration** — `EmbeddableChat`, `EmbeddableChat` lazy loading, `ChatPanelContext`, and runtime contexts connect the reusable UI to host identity, endpoints, navigation, and transports.
2. **Conversation orchestration** — mode selection, dialog management, history, archive, header actions, and composer lifecycle are coordinated by `EmbeddableChat` and its chat hooks.
3. **Conversation presentation** — message rows, message skeletons, turns, assistant status cards, citations, sources, email cards, tool calls, approvals, and lifecycle events render the thread.
4. **Input and context** — `ChatComposer`, attachment controls, context memory, entity picking, mentions, slash commands, quick actions, and length validation manage outbound messages.
5. **Navigation and responsive layout** — headers, rails, archive pages, composer sheets, split thread layouts, panel contexts, and runtime-aware links adapt the same chat primitives to drawers, mobile views, and embedded pages.
6. **Domain-neutral contracts** — chat protocol data, API types, message types, network types, component props, entity types, and unified chat state define the boundaries between the library and its host.

```mermaid
flowchart TD
    Host["Host Application"] --> Runtime["Chat Runtime"]
    Runtime --> Shell["Embeddable Chat Shell"]
    Shell --> History["Dialog History and Archive"]
    Shell --> Thread["Message Thread"]
    Shell --> Composer["Chat Composer"]
    Thread --> Parts["Message Parts and Entity Cards"]
    Thread --> Sources["Citations and Sources"]
    Composer --> Attachments["Attachments"]
    Composer --> Context["Entity Context and Memory"]
    Composer --> Prompts["Quick Actions and Ask Prompts"]
    Runtime --> Transports["SSE and NATS Transports"]
    Transports --> Thread
    Contracts["Chat Protocol and Type Contracts"] --> Thread
    Contracts --> Composer
```

## Runtime And Hosting

### `EmbeddableChat`

`EmbeddableChat` is the complete OpenFrame chat surface. It is designed to be mounted once by a host after a `ChatRuntimeContext` provider is available. The runtime supplies the source identifier, user identity, endpoint configuration, navigation behavior, and transport-specific capabilities.

The component supports:

- Controlled or uncontrolled open state through `open`, `onOpenChange`, and `defaultOpen`.
- A floating internal Ask AI trigger, or host-owned opening when `shell` is `none` or `inline`.
- Drawer, shell-less dialog, and inline hosting modes.
- Classic and Mingo v2 appearances.
- Guide and Mingo modes, including controlled or uncontrolled active-mode selection.
- Host-supplied agent configuration and empty-state content.
- Host-owned or library-owned dialog lists.
- Split layouts where the header and thread are portalled into a host container while the composer stays docked.
- Preview mode for non-interactive demonstrations.
- Composer locking when the service cannot accept input.
- Imperative operations such as starting a new chat, prefilling a draft, showing the What To Ask flow, opening the context picker, and focusing the composer.

The component also centralizes important behavioral rules. A send from a new-chat surface can create a dialog and notify the host through `onDialogCreated`; a message send reports through `onMessageSent`; same-tab navigation can close the panel through `ChatPanelContext`; and staged context or attachments are reset when the active dialog or mode changes.

### Lazy Loading

The `embeddable-chat-loader` entry keeps the full chat implementation out of the initial bundle. It loads the implementation when the visitor opens the chat, requests an open event, or interacts with an Ask AI trigger. Open requests that occur before loading are held and delivered after the implementation is ready. Host stylesheet loading can be synchronized through `loadStyles`.

```mermaid
sequenceDiagram
    participant Page as "Host Page"
    participant Loader as "Chat Loader"
    participant Runtime as "Chat Runtime"
    participant Panel as "Chat Panel"

    Page->>Loader: Mount EmbeddableChat
    Loader-->>Page: Render nothing while closed
    Page->>Loader: Ask AI intent or open event
    Loader->>Loader: Hold pending open request
    Loader->>Runtime: Load chat implementation and styles
    Runtime->>Panel: Resolve identity and transport
    Panel-->>Page: Render drawer or embedded chat
    Loader->>Panel: Deliver pending open request
```

### `ChatPanelContext`

`ChatPanelContext` exposes panel-level operations without threading callbacks through entity-card renderers. Descendants may close the panel after same-tab navigation and may send a prompt into the current chat. The context is nullable so cards and transcript components can also render outside a panel.

### Appearance Context

`ChatAppearanceContext` and `useChatAppearance` provide a thread-wide appearance setting. Message blocks such as `AiAssistantInfo` read the context rather than receiving appearance props individually. This keeps classic and v2 spacing and surface decisions consistent across a message's parts.

## Conversation Shell And Navigation

### Headers And Top Navigation

`ChatPanelHeader` provides the compact desktop-style header and delegates to `ChatPanelHeaderMobile` below the responsive breakpoint. It can display a back action, title, subtitle, owner avatar, close action, archive access, restore action, search toggle, and conversation actions.

`chatDialogMenuItems` is the shared action vocabulary for rename, copy link, compact memory, and archive. Reusing this builder prevents desktop, mobile, split, and history-row menus from diverging.

`ChatHeaderRenameField` handles inline renaming. It selects the current title on mount, saves on Enter or blur, cancels on Escape, and guards against duplicate submission caused by unmount-time blur. `ChatHeaderSearchField` provides a debounced in-header dialog search field with an animated collapse path and immediate reset on Escape or empty blur.

`ChatTopNavigation` is the v2 top bar for an assistant identity. It supports a sidebar toggle, assistant avatar, identity and subtitle, host actions, settings, and loading skeletons.

### Rails, Lists, And Archive

`ChatNavSidebar` is a layout-only left rail with a logo, navigation actions, a captioned independently scrolling list, scroll fades, and a footer. `ChatListItem` provides the selected, loading, compact, title, subtitle, leading-mark, and trailing-status variants used by chat lists.

`ChatArchivePage` renders archived dialogs grouped by day through `MingoChatHistory`. It supports standalone and embedded forms, first-page loading, paged metadata, load errors, retry, empty state, and incremental loading. In wide layouts, embedded mode allows the archive to occupy the history rail while the active chat column remains mounted.

`ChatListEmptyState` is shared by current-chat and archive surfaces. It centers a muted icon, title, and optional description while preserving separate default and compact densities.

### Composer Sheets And Split Layouts

`ComposerSheet` overlays a page with a resizable chat sheet. It owns the scrim and geometry, clamps the sheet between the configured minimum and available layer height, supports pointer and keyboard resizing, and leaves the portalled chat content untransformed so menus and tooltips remain correctly positioned.

`EmbeddableChat` can split the thread from the composer with `threadContainer`. The thread header and message area are portalled to the host-provided container, while the composer and its draft remain mounted at the original location. This is useful for a page-wide chat thread with a persistent docked composer.

## Message Thread Presentation

### Layout Contracts

`chat-message-layout` exports the shared class contracts for message row padding, message columns, face lines, user bubbles, text blocks, scrollers, and scrollbar behavior. `ChatMessageSkeleton` consumes the same layout constants as the loaded message list so loading rows preserve the final geometry.

The `ChatMessageListSkeleton` supports normal bottom-anchored loading and a `fill` mode that top-anchors and clips enough skeleton rows to cover a fixed preview surface. It also supports full-width and narrow content columns, configurable message counts, avatar visibility, named participants, and appearance-aware spacing.

### Reusable Message Rows

`ChatMessageRow` is a Slack-style row shared by community feeds and ticket conversations. It renders an avatar or initials fallback, display name, relative time, body, and a surface-specific footer. Its loading form preserves the avatar, header, and body geometry.

`ChatTurn` is a compact speaker-turn primitive for scripted conversations and cards. It supports custom avatars, metadata, quiet names, time labels, arbitrary message content, and a matching skeleton.

`AiAssistantInfo` is the common status-card shell for lifecycle receipts such as handoffs, technician joins, ticket resolution, and reopening. Event-specific renderers own copy and icon choices; this component owns the framed leading mark, title, timestamp, body wrapping, and appearance-aware surface.

`CyclingPhrase` renders a fixed-width terminal-style phrase animation. It reserves the width of the longest phrase, morphs one character at a time, and keeps the animated cursor out of the final held state.

### Approvals, Tools, And Policy Review

`ApprovalBatchMessage` is the shared approval card for chat, boards, and notifications. It supports:

- Admin and client variants.
- Loading, pending, approving, approved, rejected, cancelled, failed, and unknown outcomes.
- Per-tool expansion of command arguments and results.
- Optional execution status icons.
- Policy review rows and escalation alerts.
- Pinned approval footers with accessible live status.
- Answer-pending button inertness.
- Scroll-capped command bodies.

The client variant deliberately exposes only generated titles and approval controls; command previews, scripts, arguments, and execution details remain in the admin variant.

`chat-tool-call-blocks` supplies argument and result presentation. `PolicyEscalationAlert` and `PolicyReviewRows` expose policy decisions without mixing policy logic into the approval card.

### Citations, Sources, Links, And Cards

`CitationChip` renders numbered citation references inside assistant markdown. It resolves a source through the chat runtime and the shared record destination resolver, so citations and entity cards use the same route and same-tab or new-tab decision.

`ChatMessageSources` renders an assistant answer's source strip. Cited sources appear first; uncited retrieved sources remain behind an expander. Each source can open a record or invoke the record's Ask action. The component can also be used by transcript viewers so stored answers preserve the same source presentation as live answers.

`ChatMarkdownLink` routes links through the host's navigation anchor. Internal runtime-aware links become inline chips, while external, mail, cross-origin, or runtime-less links remain ordinary anchors.

`ChatRef` is intentionally opaque. The library carries the type, ID, title, URL, optional platform and ClickUp data, date, preview, and metadata, but the host owns the entity vocabulary and can provide a renderer for entity cards and record chips.

### Email And Ticket Content

`EmailMessageCard` renders email messages as directional cards with sender, recipients, CC disclosure, automatic-reply labeling, plain-text body, expandable quoted text, and delivery-state feedback.

`ChatTicketList` renders ticket cards in a scroll-faded list with loading rows and host callbacks for ticket selection. It returns no permanent footprint for an empty, non-loading list, allowing the host to choose the surrounding empty-state behavior.

## Composer And Outbound Interaction

### `ChatComposer`

`ChatComposer` is the composition shell around `ChatInput`. It combines the editor, send and stop behavior, archived and locked states, model and usage display, context memory, selected context chips, the entity picker, slash commands, attachment entry points, a composer action menu, footer actions, safe-area handling, and optional Mingo edge light.

Important state ownership boundaries are explicit:

- The host owns the input ref, send callbacks, model data, context data, and entity search configuration.
- The composer owns layout and presentation, while `EmbeddableChat` owns conversation-scoped reset behavior.
- A locked composer remains in place but disables input, attachment controls, context controls, and send.
- An archived composer replaces the editor with an unarchive prompt.
- The context picker is enabled only when configured and, in `EmbeddableChat`, only for the Mingo transport where context items are supported.
- Safe-area padding can be disabled when the surrounding native shell already owns the inset.

`ChatFooterProps` provides the shared full-width versus centered-narrow layout contract used beneath the chat header and around the composer.

### Attachments

`ChatAttachmentAddButton` is the inline plus control for file selection. It reserves its footprint even when attachments are disabled, preventing layout shift while identity capability resolves. It enforces the concurrent upload limit and resets the file input so selecting the same file again emits a change event.

`ChatAttachmentChipStrip` renders staged files above the input. Each chip supports image previews via a managed object URL, file-extension fallback, upload progress, file-size display, error messaging, and removal. Compact density is intended for narrow surfaces such as ticket drawers.

OpenFrame attachment flows additionally support tray management, drop overlays, paste, image galleries, upload status, message-send handoff, failure restoration, and attachment previews through the OpenFrame attachment hooks and types.

### Entity Context And Memory

`ChatContextMemoryBar` shows ambient context collected by the host from navigation history. It displays a count, opens a removable remembered-item list, supports a leading host control, and draws a stable loading form while a record is being read.

`ChatContextPicker` is a host-fed, multi-level picker:

1. The root offers file upload when configured and entity assignment.
2. The type view lists host-declared entity types and supports mention filtering.
3. The item view debounces search, delegates data rendering to the host, displays selection state, and supports retry through an error boundary.

`ChatComposerPlusMenu` anchors the picker to the input's plus button. `ChatContextChipStrip` renders selected entities above the editor and supports removal, optional selection callbacks, icons, and host-owned replacement renderers.

`ContextItemsList` supplies shared row styling, selection checkmarks, selection limits, empty states, load-more behavior, loading skeletons, and error recovery. The library never assumes that an entity is a device, script, ticket, or document; the host supplies `search` or `renderItems` behavior.

```mermaid
flowchart LR
    Memory["Ambient Context Memory"] --> ComposerCard["Composer Card"]
    Picker["Context Picker"] --> Selected["Selected Context Items"]
    Selected --> ComposerCard
    Mention["At Mention"] --> Picker
    Files["File Attachments"] --> ComposerCard
    ComposerCard --> Input["Chat Input"]
    Input --> Send["Unified Send"]
    Selected --> Send
    Memory --> Send
    Send --> Transport["SSE or NATS Transport"]
```

### Prompts And Quick Actions

`AskPrompts` renders an assistant launcher and fixed-slot question chips. On narrow surfaces the chips scroll horizontally; from the content medium step they stack. Loading keeps the same number of slots so the loaded questions do not move surrounding content.

`AskCard` wraps the same prompt behavior in a titled card with an assistant mark, description, fixed question slots, and optional keyboard-shortcut hint.

`AssistantAskPrompts` connects those presentational components to `AssistantRuntimeContext`, page topics, `useAskSurface`, exclusion coordination, assistant identity, and runtime opening behavior. It renders nothing when no assistant is available and prevents multiple ask surfaces on a page from offering duplicate questions.

`ChatInputLengthNote` displays a draft count after 90 percent of the configured limit and announces an over-limit message through a status region. `showsLengthNote` centralizes the threshold decision.

## Data Contracts And Transport Boundaries

The module's chat type families define clear boundaries:

- **API types** — chat requests and responses, settings, dialog creation and listing, approvals, and subscription return values.
- **Chat types** — appearance, assistant, author, owner, message role, connection status, and quick-action values.
- **Component types** — container, header, input, message-list, sidebar, typing indicator, usage, slash command, and context props.
- **Entity types** — records represented by cards, sources, and context items.
- **Message types** — text, direct, email, attachments, approvals, policy review, tool execution, thinking, system, escalation, ticket events, and context compaction data.
- **Network types** — buffered chunks, paginated responses, WebSocket configuration and messages, and network responses.
- **Processing types** — stream state, buffer managers, and stream processors.
- **Unified state types** — dialog capabilities, fetch parameters, new-dialog options, and usage breakdowns.

The chat engine and stream modules provide the stateful transport layer behind the visual components. `ChatEngineProvider` and `useChatEngineContext` support agent-oriented chat state. Stream reducers and delta batchers support SSE-style incremental content. Transport adapters support NATS live tails, stream turns, dialog hydration, redelivery gates, and GraphQL-backed history.

```mermaid
flowchart TD
    Composer["Composer"] --> Unified["Unified Chat State"]
    Unified --> Guide["Guide SSE Adapter"]
    Unified --> Mingo["Mingo NATS Adapter"]
    Guide --> Chunks["Buffered Chunks"]
    Mingo --> Chunks
    Chunks --> Processor["Chunk Processor"]
    Processor --> Reducer["Chat Stream Reducer"]
    Reducer --> Messages["Chat Messages"]
    Messages --> List["Chat Message List"]
```

## Loading, Error, And Accessibility Patterns

Chat Components consistently preserve layout while asynchronous data resolves:

- Loading scopes switch a loaded component to its own skeleton without changing its outer box.
- Lists use fixed page-size skeleton rows and stable slot counts.
- Loading rows are marked with `data-loading-item` for list-level tooling.
- Error states distinguish an empty result from a failed request and expose retry where the host can retry.
- Approval status is rendered as an atomic live region so assistive technology hears a complete outcome.
- Buttons have explicit accessible labels for close, back, archive, search, attachment, context, approval, and removal actions.
- Internal and external navigation preserve the runtime's target decision rather than duplicating route logic.
- Mobile and touch layouts use larger controls and touch-friendly disclosure behavior.

## Integration Guidance

### Provide A Runtime

A host should mount the chat beneath a required chat runtime provider. The runtime should expose the source identifier, user identity, endpoint functions, navigation anchor behavior, and the transport or adapter configuration used by the selected mode.

### Choose A Shell

Use the drawer shell for a self-contained floating Ask AI experience. Use `shell="none"` when a host already owns a dialog or drawer. Use `shell="inline"` for a docked panel that is part of the page layout rather than an overlay.

### Configure Transport Modes

Prefer the `modes` prop for new integrations. Configure `modes.guide` for SSE or Guide behavior and `modes.mingo` for the agent-oriented transport. The component retains a legacy Guide fallback when only `tableIdForDocumentType` is supplied.

### Configure Context And Attachments Deliberately

Pass a stable `contextPicker` configuration when entity assignment is supported. Keep host search and renderer functions stable so streaming message memoization and picker state do not churn. Attachments should be enabled only when the host can accept the resulting payload and restore files on a failed send.

### Preserve Host-Owned Navigation

Use the runtime-aware anchor and renderer callbacks for records, cards, and markdown links. Do not reconstruct record routes in a host wrapper; the shared destination resolver is responsible for same-tab, new-tab, external, and panel-close behavior.

### Use Source Links For Library Changes

The source implementation for the components described in this document is in the OpenFrame OSS Library. For example, the primary files are:

- [Embeddable chat loader](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/embeddable-chat-loader.ts)
- [Embeddable chat](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/embeddable-chat.tsx)
- [Chat composer](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/chat-composer.tsx)
- [Chat context picker](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/chat-context-picker.tsx)
- [Chat message sources](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/chat-message-sources.tsx)
- [Chat panel header](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/chat-panel-header.tsx)

These links point to the verified source repository and commit supplied with the component inventory.

## Operational Summary

At runtime, a host opens the lazy chat entry, the runtime resolves identity and transport capabilities, and `EmbeddableChat` chooses the appropriate shell and layout. The conversation engine supplies dialog and message state. The message list renders protocol parts through shared layout and entity-card dispatch. The composer gathers text, context, and attachments, then sends a unified request through the active adapter. Loading, approval, citation, navigation, and error behavior remain consistent because they are implemented once in the shared Chat Components module.

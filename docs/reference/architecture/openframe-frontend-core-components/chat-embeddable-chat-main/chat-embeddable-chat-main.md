# Chat Embeddable Chat Main

## Overview

The Chat Embeddable Chat Main module provides the portable OpenFrame chat surface used by host applications and embedded experiences. Its primary export, `EmbeddableChat`, combines the Ask AI launcher, conversation history, message thread, composer, attachments, context selection, quick actions, archive operations, and host-controlled layout integration in one orchestrating component.

The implementation is defined in the OpenFrame OSS Library and consumed at runtime by this frontend application:

- [Source: `embeddable-chat.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/embeddable-chat.tsx)
- Library artifact: `@flamingo-stack/openframe-frontend-core`
- Frontend dependency version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The module is intentionally host-neutral. It does not directly depend on a hub authentication provider, pathname hook, platform singleton, or hub-only record configuration. Instead, it obtains identity, source, endpoints, navigation, and chat-engine behavior from `useRequiredChatRuntime()` and the surrounding host providers.

## Purpose and Responsibilities

Chat Embeddable Chat Main acts as an integration boundary between a host application and the reusable OpenFrame chat UI. It is responsible for:

- Providing controlled and uncontrolled panel visibility.
- Rendering either a complete drawer or a shell-less chat body.
- Resolving the active chat runtime, identity, assistant configuration, and chat engine.
- Delegating dialog and message state to `useUnifiedChat` and `useChatDialogManager`.
- Coordinating message sends, first-turn dialog creation, failed-send restoration, and host callbacks.
- Rendering new-chat welcome content, conversation history, archived dialogs, message sources, entity cards, and tool-related message actions.
- Supporting OpenFrame file attachments and host-defined entity context.
- Supporting a narrow stacked layout, a wide history-rail layout, and a split layout in which the thread is portalled elsewhere.
- Exposing imperative commands for starting a new chat, prefilling a draft, opening context selection, and focusing the composer.
- Closing the panel after same-tab navigation without restoring an obsolete iOS scroll position.

It is an orchestrator rather than a transport implementation. The active transport and persistence behavior come from the unified chat state and its host engine or adapter.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["Host Application"] --> Runtime["Required Chat Runtime"]
    HostApp --> Props["EmbeddableChat Props"]
    Props --> Embeddable["EmbeddableChat"]
    Runtime --> Embeddable
    Embeddable --> Unified["useUnifiedChat"]
    Embeddable --> Identity["useChatIdentity"]
    Embeddable --> Config["useEmptyStateConfig"]
    Embeddable --> Dialogs["useChatDialogManager"]
    Embeddable --> Composer["ChatComposer"]
    Embeddable --> Thread["ChatMessageList"]
    Embeddable --> Rail["MingoChatRail"]
    Embeddable --> Header["MingoChatHeader"]
    Unified --> Engine["Host Chat Engine or SSE Adapter"]
    Engine --> Backend["Chat Backend"]
```

The component consumes the host runtime at the top and composes reusable library modules below. The host remains responsible for application-specific navigation, entity search, optional attachment handling, and any engine it supplies through `ChatEngineProvider`.

## Runtime Boundary

`useRequiredChatRuntime()` is the central portability seam. The component reads the following runtime values:

- `runtime.user`: fallback identity information used for greeting and header display.
- `runtime.source`: the source identifier used to filter Ask AI events.
- `runtime.endpoints.commandsUrl`: the slash-command endpoint.
- `runtime.endpoints.emptyStateUrl`: the default assistant or page empty-state endpoint.
- `runtime.endpoints.aiAgentConfigUrl`: the optional agent display-configuration endpoint.

The component also uses runtime-aware navigation through `NavLinkAnchorViaRuntime`. Same-tab navigation invokes the `ChatPanelContext` close handler; new-tab navigation does not close the panel.

### Agent Configuration Resolution

When `activeAgentSlug` is supplied, the assistant display configuration is resolved using this precedence order:

1. `aiAgentConfigUrl` supplied on the component.
2. `runtime.endpoints.aiAgentConfigUrl` supplied by the host.
3. The built-in same-origin route `/api/ai-agents/<slug>`, where the slug is URL encoded.

Without an active agent slug, the component uses `runtime.endpoints.emptyStateUrl`. The resulting configuration supplies the assistant name, icon, greeting, quick actions, and cards used by the welcome surface.

## Component Composition

```mermaid
flowchart LR
    Shell["Drawer or Host Shell"] --> Body["Chat Panel Body"]
    Body --> History["History Rail or Stacked List"]
    Body --> ConversationHeader["Chat Header"]
    Body --> Content["Thread or Welcome"]
    Content --> MessageList["Message List"]
    Content --> Welcome["Mingo Welcome"]
    Body --> ComposerArea["Composer Area"]
    ComposerArea --> ContextMemory["Context Memory"]
    ComposerArea --> Attachments["Attachment Strip"]
    ComposerArea --> Composer["Chat Composer"]
    Body --> Modals["Dialog Modals"]
    Body --> Portals["Local Overlay Portals"]
```

The body is created once and placed inside the selected shell. This keeps the same chat behavior across drawer, shell-less, inline, and split configurations.

## Main Export

### `EmbeddableChat`

`EmbeddableChat` is a `React.forwardRef` component that renders `EmbeddableChatInner` and exposes an `EmbeddableChatHandle`.

The component supports three shell modes:

| Shell | Behavior |
| --- | --- |
| `drawer` | Default. Renders a right-side Radix Drawer with backdrop, resizing, focus handling, and body scroll protection. |
| `none` | Renders only the chat body. The host supplies the surrounding dialog shell and controls visibility. |
| `inline` | Renders an in-layout panel without expecting a Radix Dialog. The host owns placement and surrounding region semantics. |

`showInternalTrigger` controls the built-in floating Ask AI button. The trigger is suppressed automatically for `none` and `inline`, because shell-less hosts own the opening control.

## Visibility and Lifecycle

Visibility can be managed in either mode:

- **Uncontrolled:** omit `open` and `onOpenChange`, and optionally provide `defaultOpen`.
- **Controlled:** provide both `open` and `onOpenChange`.

In development, the component warns when only one controlled-mode prop is supplied. The internal state uses Radix's controllable-state pattern, so a host can migrate from an internal drawer to a host-owned panel without changing the chat body.

The component also applies environment-specific lifecycle behavior:

- Touch devices do not receive automatic composer focus.
- Inline panels do not automatically focus the composer when mounted.
- Drawer mode uses `usePreventScroll` while open.
- iOS drawer mode temporarily fixes the body and restores the previous scroll position unless the panel closed because navigation occurred.
- `useCloseOnNavigation` is invoked with a null pathname because pathname ownership belongs to the embedding host.

## Layout Modes

### Narrow Stacked Mode

When the panel cannot fit both a history rail and the conversation, the component switches between:

1. The Current Chats list.
2. The New Chat welcome and composer.
3. An open conversation.

`composeOpen` controls the list-to-new-chat transition. Opening a conversation clears the compose view so that returning to the list does not reveal stale compose state.

### Wide History-Rail Mode

When dialog history is available and the measured panel width reaches `MINGO_V2_SPLIT_WIDTH`, the panel renders the history rail beside the chat. The rail width is `MINGO_V2_RAIL_WIDTH`. A `ResizeObserver` updates only the split threshold, avoiding a full component rerender for every resize pixel.

The rail can be collapsed. Its state is persisted under the local-storage key `mingo-chat-history-collapsed`. The rail uses a width and opacity transition and remains mounted during its exit animation so the neighboring chat column does not hard-jump.

### Host-Owned List Mode

`rail="none"` tells the component that the host owns conversation navigation. In this mode, the panel does not render its own rail, stacked list, list toggle, or back-to-list control. The panel still supports dialog rename, archive, restore, and chat menu actions when the active engine exposes them.

### Split Thread Mode

Providing `threadContainer` separates the thread from the composer:

- The header, message thread, archive content, and related modals render through a portal into `threadContainer`.
- The composer remains mounted where `EmbeddableChat` is rendered.
- The composer key and draft state survive thread-container changes.
- `threadContainer={null}` intentionally renders the composer without a thread or header.
- Split mode implies `rail="none"` because the host owns the surrounding page layout.

This mode is designed for a docked composer or a workspace layout where the conversation occupies a separate page region.

## Chat State and Dialog Management

The component calls `useUnifiedChat({ tableIdForDocumentType })` and consumes a broad state surface:

- Current messages and assistant actions.
- Loading and writing state.
- Send, stop, clear, discuss, and display operations.
- Provider, model, token, cache, and usage information.
- Dialog rows, active dialog identity, dialog capabilities, and pagination.
- Dialog selection, creation, rename, archive, restore, and loading errors.
- Older-message and additional-dialog pagination.

`dialogCapabilities` is also the conversation-list gate. If it is absent, the component treats the active state as a single-thread experience rather than guessing which transport is in use.

`useChatDialogManager` centralizes archive-page behavior and dialog transitions. This keeps the main component focused on coordinating the rendered surfaces while preserving consistent behavior for:

- Selecting a dialog.
- Returning to the list.
- Starting a new chat.
- Opening and loading the archive.
- Selecting an archived dialog.
- Renaming, archiving, and restoring dialogs.

## Send Flow

```mermaid
sequenceDiagram
    participant User
    participant Composer
    participant Embeddable
    participant Unified
    participant Backend
    User->>Composer: Enter prompt or select action
    Composer->>Embeddable: onSend(text)
    Embeddable->>Embeddable: Check lock and first-turn state
    Embeddable->>Embeddable: Collect attachments and context items
    Embeddable->>Unified: sendMessage(text, options)
    Unified->>Backend: Publish or stream request
    Backend-->>Unified: Response chunks and status
    Unified-->>Embeddable: Messages and loading updates
    Embeddable-->>Composer: Clear or restore draft
```

The send boundary deliberately handles both normal and failure paths:

1. Refuse sends when `composerLock` is active or a first turn is already pending.
2. Ask the host attachment integration for ready OpenFrame files.
3. Include library-managed attachments and selected context items in the unified send options.
4. Include an optional playbook request.
5. Notify `onMessageSent` before dispatching the request.
6. Clear staged attachments and context after handing them to the send path.
7. Restore the draft, context chips, and host-owned files if the send fails and the same composer is still mounted.
8. Notify `onDialogCreated` when a send from a new-chat surface commits a new dialog.

Quick actions intentionally use a separate send path. They send their own prompt without consuming staged composer attachments or context items. Clarification-card selections also bypass the composer send path and send the selected label into the open dialog.

## Message Rendering

`ChatMessageList` receives the normalized messages and a set of host-aware rendering functions:

- `withEmbeddedChatAuthor` supplies assistant and viewer identity defaults.
- `renderChatInlineEntityCard` dispatches record-backed inline cards.
- `RecordActionsProvider` supplies Ask and Display actions for record chips.
- `NavLinkAnchorViaRuntime` handles runtime-aware links.
- `renderRecordChip` allows the host to replace record links with self-fetching chips.
- `renderContextItem` allows the host to replace attached context labels with richer entity chips.
- `ChatMessageSources` renders citations below each assistant response.

The assistant icon is memoized by reference so streaming chunks do not remount completed assistant messages or their inline cards unnecessarily.

During a turn, the citation strip for the actively written message is based on the last settled version of that message. This prevents citations from reordering underneath the reader while the answer is still streaming, while citations for completed messages remain visible.

## Composer Features

The composer is configured from the component props and unified chat state. Supported capabilities include:

- Slash-command autocomplete from `commandsUrl` and the current page topic.
- Browse, search, find, and display slash-command actions.
- Character limits and upload-in-progress messaging.
- Stop controls for active turns.
- Model, provider, token, usage, cache, and context-window display.
- Optional model menu and model click callback.
- Composer-level menu and footer actions.
- Safe-area handling for mobile devices.
- Optional animated edge light.
- Locked or read-only composer behavior.
- Host-provided preview text for hover-driven prompt previews.

`previewMode` makes the panel non-interactive, suppresses focus, disables normal panel scrolling, and pins the message list to its bottom. The message-list scroller itself remains available for the intended passive preview behavior.

## Entity Context Selection

The context picker is entirely opt-in through `contextPicker`. When supplied, the component coordinates:

- The plus-menu picker.
- The `@` mention trigger.
- Entity-type selection and search.
- Multi-selection up to `maxItems`, defaulting to ten.
- Context chips in the composer.
- Context memory supplied by the host.
- Context items in the outgoing `sendMessage` options.

The host owns the entity data source through `contextPicker.search`. The library owns selection and picker UI state.

An `@` selection is represented in two synchronized forms:

1. A record link in the draft, generated from the host entity marker or a lowercased entity type.
2. A structured `ChatContextItem` in the send payload.

Deleting the draft token removes the matching structured item. Removing the chip removes the corresponding record link. This keeps the visible draft and outgoing context payload consistent.

## Attachment Handling

There are two attachment paths:

- The library-managed chat attachment path, exposed through `useChatAttachments` and `ChatAttachmentChipStrip`.
- The optional OpenFrame attachment path, supplied by `openframeAttachments`.

OpenFrame attachments can support the composer tray, plus-menu upload, paste, drag and drop, send gating, attachment previews, and sent-file interactions. The component computes remaining context capacity from model usage when the host has not already supplied `contextTokensLeft`.

Thread-level drop handling is enabled only when OpenFrame attachments are present and the composer is not locked. Failed sends call `onMessageSendFailed` so the host can return files to its tray.

## Imperative Handle

Hosts can obtain an `EmbeddableChatHandle` through `forwardRef`:

| Method | Purpose |
| --- | --- |
| `startNewChat()` | Clears the current dialog and moves the narrow layout to the new-chat composer. |
| `prefillDraft({ text, mentions })` | Starts a new chat and stages text plus optional context mentions without sending. |
| `openContextPicker()` | Opens the context picker when a context configuration is active. |
| `focusComposer()` | Focuses the composer on fine-pointer devices and keeps focus owed until the next user interaction. |

The imperative API is intentionally small. Dialog selection, open state, layout, and engine state remain declarative host concerns.

## Host Integration Props

The most important prop groups are:

| Group | Representative props | Responsibility |
| --- | --- | --- |
| Visibility | `open`, `onOpenChange`, `defaultOpen` | Control panel visibility. |
| Shell and layout | `shell`, `closable`, `rail`, `threadContainer`, `threadHeaderActions` | Select the host integration model and layout. |
| Identity and assistant | `activeAgentSlug`, `aiAgentConfigUrl`, `userDisplayName`, `userAvatarUrl` | Configure assistant display and viewer fallback identity. |
| Welcome and actions | `mingoWelcome`, `pageQuickActions`, `quickActionAccent` | Customize greeting and prompt actions. |
| Context | `contextPicker`, `contextMemory`, `renderContextItem`, `renderRecordChip` | Add entity context and host-specific chips. |
| Attachments | `openframeAttachments`, `composerMaxLength`, `composerLock` | Integrate files, limits, and unavailable-chat states. |
| Composer | `composerPlaceholder`, `composerMenuItems`, `composerFooterActions`, `composerModelMenu` | Customize input behavior and controls. |
| Chat menus | `chatMenuItems`, `chatMenuExtraItems`, `renameMode` | Add host actions around the dialog menu. |
| Lifecycle callbacks | `onDialogCreated`, `onMessageSent`, `onQuickActionSend` | Observe or coordinate host-level behavior around sends. |
| Rendering | `aboveComposer`, `threadContentClassName`, `threadFadeEnd`, `previewMode` | Place host content and control presentation. |

The component does not validate host-specific entity records, attachment policy, or backend limits. Those remain host responsibilities and should be expressed through the relevant props and callbacks.

## Accessibility and Overlay Behavior

The module provides an accessible dialog title through `VisuallyHidden` in drawer and shell-less dialog modes. In `inline` mode, it avoids assuming a dialog because the host owns the surrounding page region.

Radix menus and related overlays use a panel-local portal target. The panel and split thread each publish a collision boundary, preventing menus from escaping into unrelated application regions when they are opened near a panel edge.

The drawer shell uses a resizeable right-side surface with a minimum size of 480 pixels and a maximum size of 1600 pixels. Its default width is half the viewport, with an allowance that preserves enough width for the history rail when dialog history is present.

## Error and Loading States

The component distinguishes several states rather than treating all empty content as the same:

- Initial dialog-page loading renders history loading rows.
- Dialog loading with no cached rows exposes a retry state when the request fails.
- Opening a selected dialog renders a message skeleton before history arrives.
- A preview host can use `isMessagesLoading` to show a conversation skeleton even without a dialog-manager click.
- Assistant configuration loading keeps the welcome surface reserved and stable.
- Uploads in flight disable sending and change the placeholder.
- Composer locks refuse stale or imperative sends at the send boundary.
- Failed sends restore staged draft state when the original composer still exists.

## Dependency Relationships

The current module is a component from `openframe-frontend-core-components`, backed by adjacent library modules for chat protocol, runtime context, hooks, types, utilities, and styles. Its immediate behavioral dependencies are:

- Chat runtime context for identity, source, endpoints, and navigation decisions.
- Unified chat state and chat engine hooks for message and dialog behavior.
- Chat composer, message list, message source, attachment, context-picker, welcome, header, rail, archive, and modal components for presentation.
- Chat protocol types and helpers for messages, playbooks, record links, and send semantics.
- Runtime-aware navigation and portal-container contexts for host integration and overlay placement.

The NATS Rust client and `openframe_common` are repository-level dependencies of the frontend application, but this React component does not call them directly. Transport-specific behavior is hidden behind the frontend chat adapters and engine abstractions.

## Operational Flow

```mermaid
flowchart TD
    Mount["Mount EmbeddableChat"] --> RuntimeRead["Read Runtime and Identity"]
    RuntimeRead --> ConfigRead["Load Assistant Configuration"]
    ConfigRead --> StateRead["Resolve Unified Chat State"]
    StateRead --> Layout["Choose Drawer, Stacked, Rail, or Split Layout"]
    Layout --> Render["Render Header, Thread, Welcome, and Composer"]
    Render --> UserAction{{"User Action?"}}
    UserAction -->|"Send"| Send["Dispatch Unified Send"]
    UserAction -->|"Select Dialog"| Select["Load Dialog"]
    UserAction -->|"Ask or Display"| Discuss["Dispatch Record Action"]
    UserAction -->|"Navigate"| Close["Close Panel for Same-Tab Navigation"]
    Send --> Stream["Apply Streaming Updates"]
    Select --> Stream
    Discuss --> Stream
    Stream --> Render
    Close --> EndState["Host Owns Destination"]
```

## Design Constraints

- Keep host-specific authentication and pathname logic outside this component.
- Use stable callback and object identities for host renderers such as `renderRecordChip`, `renderContextItem`, and `contextMemory` to preserve streaming memoization and avoid unnecessary remounts.
- Treat `contextPicker` as the source of truth for entity types and search, while allowing the component to own transient selection state.
- Do not route quick actions through the normal composer send path when doing so would consume staged files or context.
- Supply both `open` and `onOpenChange` when using controlled mode.
- In split mode, ensure the host container is not clipped in a way that prevents picker, slash-menu, or memory-popover overlays from opening above the composer.
- Provide an absolute `aiAgentConfigUrl` when an embed is cross-origin and cannot use the built-in same-origin route.

## Summary

Chat Embeddable Chat Main is the portable composition layer for OpenFrame's AI chat experience. It unifies the chat engine, dialog history, streaming message presentation, composer, attachments, entity context, assistant configuration, navigation, and host-owned layout decisions while preserving a small and explicit runtime boundary. The result can behave as a complete Ask AI drawer, a shell-less application panel, a passive preview, or a split page-level chat without duplicating the core chat orchestration.
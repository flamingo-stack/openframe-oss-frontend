# Chat Hooks

## Purpose

The **Chat Hooks** module provides reusable React hooks for coordinating OpenFrame chat behavior across composers, chat engines, transports, attachments, dialogs, navigation, suggestions, and thread presentation.

The module is primarily implemented in the `@flamingo-stack/openframe-frontend-core` package and consumed by the OpenFrame OSS Frontend web application. It contains **129 components** under:

`openframe-oss-lib/openframe-frontend-core/src/components/chat/hooks`

Chat Hooks coordinates client-side state and lifecycle behavior but does not replace the underlying chat engine, transport services, or backend APIs. Host applications provide runtime configuration, authentication adapters, endpoint resolvers, and transport-specific callbacks.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["OpenFrame Web Application"] --> Runtime["Chat Runtime Context"]
    Runtime --> ChatHooks["Chat Hooks"]
    ChatHooks --> ChatEngine["Chat Engine Hooks"]
    ChatHooks --> Composer["Composer Hooks"]
    ChatHooks --> Transport["Transport Adapter Hooks"]
    ChatHooks --> Attachments["Attachment Hooks"]
    ChatHooks --> Dialogs["Dialog and Navigation Hooks"]
    ChatHooks --> Presentation["Chat Presentation Hooks"]
    ChatEngine --> ChatProtocol["Chat Protocol"]
    Transport --> Backend["SSE or NATS Backend"]
    Attachments --> AttachmentServices["Attachment Services"]
    Composer --> ChatSurface["Chat Composer and Chat UI"]
    Dialogs --> ChatSurface
    Presentation --> ChatSurface
```

## Core Responsibilities

### Chat Engine Coordination

The engine-related hooks connect chat surfaces to shared conversation state and streaming behavior.

- `useChatEngine` and related engine hooks coordinate chat state, dialogs, streaming turns, and lifecycle events.
- `useUnifiedChat` selects between a host-provided chat engine and the hub-owned SSE adapter.
- `useChunkCatchup` reconciles realtime chunks with historical chunk retrieval after initial loads or reconnects.
- `useThreadPlaybooks` derives playbook run state and pinned plans from chat messages.

### Transport Integration

Transport hooks adapt backend protocols to the shared chat engine.

- `useSseChatAdapter` integrates server-sent event chat APIs, history loading, dialog persistence, slash commands, and document mappings.
- `useNatsChatAdapter` supplies a NATS WebSocket event tail while leaving message publishing and control operations to the host.
- `useNatsDialogSubscription` and `useJetStreamDialogSubscription` manage dialog-scoped subscriptions, reconnects, event decoding, and catch-up behavior.
- `useManagedDialogList` provides shared cursor pagination, filtering, optimistic updates, archive operations, and deletion behavior for dialog lists.

### Composer Interaction

Composer hooks manage draft scope, caret behavior, command discovery, record selection, and popup state.

- `useComposerScope` prevents draft and staged-context leakage between conversations.
- `useComposerPopups` coordinates slash-command suggestions and record-picker visibility.
- `useEditorCaret` preserves and restores selections in the `contenteditable` composer.
- `useSlashCommands` and `useSlashSuggestions` load and arrange slash-command options.
- `useRecordCommand` determines whether the current command requires a record picker.
- `usePlaybookRecords` searches hub-owned records for playbook inputs.

### Attachment Lifecycle

Attachment hooks coordinate browser intake, uploads, processing status, previews, and recovery.

- `useOpenFrameFileIntake` normalizes file-picker and drag-and-drop input.
- `useOpenFrameAttachmentUploads` manages validation, staged files, concurrent uploads, progress, server-side processing, and recovery.
- `useOpenFrameAttachmentStatusPoll` observes server processing states after upload completion.
- `useOpenFrameAttachmentPreviews` resolves reusable, short-lived image preview URLs.
- `useOpenFrameLimitRefill` retries files that were previously refused because of message or chat limits.
- `useChatAttachments` and related utilities support signed uploads and attachment image galleries.

### Dialog, Identity, and Navigation Behavior

The module also provides hooks for chat identity, dialog history, and persistent layout behavior.

- `useChatIdentity` resolves authentication tier, display identity, and attachment permissions.
- `useChatDialogManager` centralizes dialog selection, archive pagination, renaming, restoring, and reset behavior.
- `useCloseOnNavigation` closes layout-mounted chat overlays when the pathname changes.
- `useEmptyStateConfig` retrieves assistant identity, greetings, quick actions, and command cards for an empty chat surface.
- `useAskPrompts` and `useAskSurface` coordinate contextual question suggestions and assistant-chat activation.

## Module Data Flow

```mermaid
sequenceDiagram
    participant Surface as Chat Surface
    participant Hook as Chat Hook
    participant Runtime as Chat Runtime
    participant Transport as Chat Transport
    participant Service as Backend Service
    participant State as Chat State

    Surface->>Hook: Provide runtime inputs and callbacks
    Hook->>Runtime: Resolve endpoints and authentication
    Hook->>Transport: Start or select adapter
    Transport->>Service: Fetch history or open stream
    Service-->>Transport: Messages, chunks, or events
    Transport-->>Hook: Normalized chat data
    Hook->>State: Update shared chat state
    State-->>Surface: Render conversation state
```

## Repository Structure

| Area | Path | Role |
| --- | --- | --- |
| Chat Hooks | `openframe-oss-lib/openframe-frontend-core/src/components/chat/hooks` | Hook implementations and chat lifecycle orchestration |
| Chat Engine | `openframe-oss-lib/openframe-frontend-core/src/components/chat/hooks/chat-engine` | Engine context, dialog sides, thread storage, and transport coordination |
| Chat Engine Hooks | `openframe-oss-lib/openframe-frontend-core/src/components/chat/hooks/chat-engine-hooks` | Engine lifecycle, dialog lifecycle, and streamed-turn hooks |
| Chat Protocol | `openframe-oss-lib/openframe-frontend-core/src/chat-protocol` | Shared message, event, turn, approval, and streaming contracts |
| Chat Types | `openframe-oss-lib/openframe-frontend-core/src/components/chat/types` | API, message, processing, network, entity, and unified-state types |
| Chat Utilities | `openframe-oss-lib/openframe-frontend-core/src/components/chat/utils` | History merging, attachment handling, command dispatch, thread display, and tool-call helpers |
| NATS Integration | `openframe-oss-lib/openframe-frontend-core/src/nats` | Shared NATS clients, connection lifecycle, and subscription support |
| Frontend Application | `apps/web` | Runtime consumer of the shared Chat Hooks and chat components |

## Core Components Documentation References

The following source references document representative core components of Chat Hooks:

- [Chat Engine Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-engine.ts)
- [Unified Chat Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-unified-chat.ts)
- [SSE Chat Adapter Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-sse-chat-adapter.ts)
- [NATS Chat Adapter Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-nats-chat-adapter.ts)
- [NATS Dialog Subscription Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-nats-dialog-subscription.ts)
- [Chat Chunk Catchup Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chunk-catchup.ts)
- [Chat Attachment Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-attachments.ts)
- [Composer Scope Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-composer-scope.ts)
- [Composer Popups Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-composer-popups.ts)
- [Slash Commands Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-slash-commands.ts)
- [Editor Caret Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-editor-caret.ts)
- [Thread Playbooks Hooks](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-thread-playbooks.ts)

## Ownership and Boundaries

Chat Hooks is a frontend integration layer. It owns React state coordination, lifecycle management, normalization, and user-interaction behavior. The surrounding platform remains responsible for:

- Authentication and authorization.
- Chat history and stream endpoints.
- NATS or SSE service availability.
- Attachment storage, scanning, and final acceptance.
- Backend dialog and message persistence.
- Host-specific navigation and record resolution.

The OpenFrame OSS Frontend consumes the shared package version recorded in the repository dependency graph:

`@flamingo-stack/openframe-frontend-core@0.0.1124`
# Chat Panel Context

## Overview

The Chat Panel Context module coordinates the shared Mingo chat session and exposes panel-level actions to descendants of the chat shell. It combines a small, optional React context from the OpenFrame frontend library with the web application's single-session chat provider, unified chat state, runner boundary, and external store.

The module solves two related problems:

- Inline cards can close the panel, or send a prompt, without threading callbacks through the card-dispatch tree.
- Multiple chat surfaces can share one dialog list, one open-dialog history, and one NATS live tail without duplicating subscriptions or applying streamed chunks twice.

The library context is supplied by `@flamingo-stack/openframe-frontend-core`. The session orchestration is implemented by this repository's web application. The library artifact is consumed from the pinned prerelease package recorded in the repository ecosystem metadata.

## Scope and Ownership

| Area | Owner | Responsibility |
| --- | --- | --- |
| Panel affordances | OpenFrame frontend library | Defines `ChatPanelHandle`, stores the optional `ChatPanelContext`, and exposes `useChatPanel`. |
| Mingo session lifecycle | Web application | Starts the chat state only when enabled and at least one surface is registered. |
| Unified chat state | Web application plus frontend library engine | Configures transport, history, sending, approvals, refresh, usage, model selection, and dialog status. |
| Cross-surface publication | Web application | Publishes the one running state through `MingoChatStore` and `useSyncExternalStore`. |
| Failure isolation | Web application | Catches runner failures, preserves an error snapshot, and lets each surface render its own recovery UI. |

## Architecture Overview

```mermaid
flowchart TD
    AppShell["App Shell"] --> Provider["Mingo Chat Provider"]
    Provider --> Registration["Surface Registration"]
    Registration --> Runner["Mingo Chat Runner"]
    Runner --> Unified["Unified Mingo Chat State"]
    Unified --> Engine["Chat Engine"]
    Engine --> Transport["NATS JetStream Live Tail"]
    Engine --> History["GraphQL Dialog History"]
    Engine --> Commands["Slash Command Registry"]
    Runner --> Store["Mingo Chat Store"]
    Store --> Surfaces["Chat Surfaces"]
    Surfaces --> Composer["Composer and Dock"]
    Surfaces --> Thread["Chat Thread"]
    Panel["Chat Panel Context"] --> InlineCards["Inline Cards"]
    InlineCards --> PanelActions["Close or Send Prompt"]
    PanelActions --> Surfaces
```

The provider is mounted once around the application layout. It does not itself render the chat UI. Instead, visible surfaces register with it, causing the runner to mount beside the layout. The runner computes state and publishes it to the store; surfaces subscribe to that store independently.

## Main Components

### Panel Context

The library file `chat-panel-context.tsx` defines the optional `ChatPanelContext` and the `useChatPanel` hook. `ChatPanelHandle` currently supports:

- `closeChat()`, used by inline-card navigation only when navigation resolves to the same tab.
- Optional `sendPrompt(text, playbook)`, used by suggestion chips to send into the open panel without replacing the composer's draft.

The context defaults to `null`. Cards rendered outside a provider, including isolated tests, must therefore treat the handle as absent. This makes the integration opt-in and avoids requiring every card wrapper to accept an `onClose` prop.

Source: [`chat-panel-context.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-panel-context.tsx)

### Mingo Chat Provider

`MingoChatProvider` owns the session boundary. Its `enabled` prop gates all chat activity for a signed-in, unlocked workspace. Its `identityEnabled` value is passed to surfaces so each surface can decide whether to resolve chat identity.

The provider tracks two reference counts:

1. Surface count: the chat state runs while one or more chat surfaces are mounted.
2. Thread-view count: the open dialog is considered on screen while the chat page displays it.

This distinction is important. A dock can keep the live tail active across navigation while notifications remain visible on pages where the thread is not currently shown. When the final surface unmounts, the runner and local chat state are removed. Compaction watchers deliberately outlive surfaces while the session remains enabled so a started compaction can report its result after the panel closes.

### Unified Mingo Chat State

`useMingoUnifiedChatState` configures the frontend-core chat engine for the `ADMIN_AI_CHAT` experience. It returns the engine state plus application-specific information:

- `dialogStatusOf` for list-row status indicators.
- `dialogNotFound` for distinguishing an inaccessible or deleted dialog from a transient failure.
- `dialogCreatedAt` for the active dialog.
- `modelSelection` for the current dialog model and model picker.

The state configuration combines a JetStream live tail on the admin-message topic with GraphQL dialog and message history. Sends include bounded page context, recent views, selected context items, attachments, and playbook inputs. Approval commands, stop requests, dialog creation, archiving, renaming, copying links, usage data, compaction, and feature flags are also adapted here.

Context is captured at send time rather than render time. The snapshot filters unavailable context kinds and enforces the backend limits of ten context items and five recent views. The current view is removed from recent views to avoid sending the same record twice.

### Runner and Error Boundary

`MingoChatRunner` is the only component that calls `useMingoUnifiedChatState` for the session. It publishes the result in a layout effect, registers the active dialog view while the thread is on screen, and emits a user-facing dialog error toast once per dialog-error pair.

`MingoChatRunnerBoundary` prevents a state crash from blanking the surrounding application shell. It records the error in the external store and renders no runner after failure. A surface can then rethrow or display the failure within its own boundary, and `retry` remounts the runner with a fresh key.

### External Store

`MingoChatStore` is the bridge between the runner, which is rendered beside the application layout, and surfaces elsewhere in the tree. Its snapshot contains either the current `MingoUnifiedChat` value or an error.

The store uses field-by-field identity comparison before publishing. This prevents a newly allocated result object from causing unnecessary updates when all observable fields are unchanged. `useSyncExternalStore` gives subscribers consistent snapshots for both browser and server rendering, with the immutable idle snapshot used before the state starts.

## Lifecycle and Data Flow

```mermaid
sequenceDiagram
    participant Surface as "Chat Surface"
    participant Provider as "Mingo Chat Provider"
    participant Runner as "Mingo Chat Runner"
    participant State as "Unified Chat State"
    participant Store as "Mingo Chat Store"
    participant Backend as "GraphQL and NATS"

    Surface->>Provider: Register surface
    Provider->>Runner: Mount when first surface appears
    Runner->>State: Configure engine once
    State->>Backend: Read dialogs and history
    State->>Backend: Subscribe to live dialog chunks
    Runner->>Store: Publish chat snapshot
    Store-->>Surface: Notify subscribers
    Surface->>State: Send text or resolve approval
    State->>Backend: Publish command or message
    Backend-->>State: Stream response chunks
    State->>Runner: Update unified state
    Runner->>Store: Publish changed snapshot
    Store-->>Surface: Render updated thread
    Surface->>Provider: Unregister on unmount
    Provider->>Runner: Unmount after final surface
```

### Surface Registration

A component that displays chat calls `useMingoChatSurface`. Registration occurs in a layout effect so the runner can publish state before the browser paints. A reader that sits beside a surface can call `useMingoChat` without independently starting the state.

`useMingoChatThreadOnScreen` separately registers that the thread is visible. This drives active-dialog view tracking and changes unread and popup behavior without stopping the subscription.

### Sending a Prompt

A prompt follows this path:

1. A composer, suggestion chip, or panel action calls the engine's send operation.
2. `snapshotSendContext` reads the current navigation and context stores imperatively.
3. `playbookInputOf` converts supported playbook inputs into the server shape when the feature is enabled.
4. The transport calls `publishMingoMessage`, which delegates to the ticket service.
5. The live tail receives the resulting stream, and the engine reduces chunks into thread state.
6. The store publishes the updated state to every registered surface.

The panel context's `sendPrompt` action is intentionally narrower than the full engine API: it sends into the open chat and leaves the draft unchanged.

### Failure and Recovery

There are three important failure layers:

- A refused message is converted into user-facing text and does not expose the raw validation path.
- A missing or inaccessible dialog produces a distinct error state and clears the selection after the error is settled.
- A runner crash is stored as `MingoChatSnapshot.error`; a surface can present a local unavailable state and invoke `retry` to remount the runner.

Transient dialog errors retain the selection so a reload can recover. A settled missing dialog is deselected so a dead URL is not repeatedly reopened.

## Dependencies and Integration Boundaries

The module consumes the following repository artifacts:

- `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library for the panel context, chat engine, transport abstractions, chat protocol, and shared types.
- `openframe_common` from the OpenFrame OSS Library for the Rust-side application dependency surface.
- `async_nats` from the NATS Rust Client for the application's Rust package.

The frontend behavior described here is primarily implemented in the web application and uses the library's chat engine rather than publishing a new frontend library artifact. The repository's published package is the Rust crate `openframe_console` version `0.1.0`; this module is an application integration surface, not that crate's public API.

## Operational Invariants

- There is one `useMingoUnifiedChatState` invocation per enabled session with at least one registered surface.
- A second surface reads the existing store and does not create another dialog list or live tail.
- The provider is mounted once around the layout and remains structurally present when disabled.
- `useChatPanel` may return `null`; consumers must not assume a provider exists.
- Same-tab inline-card navigation may close the panel; new-tab navigation must leave it open.
- Context and recent-view payloads are filtered and capped before a message is sent.
- On-screen status is independent from subscription status.
- Runner failures are isolated from the application shell and recover through a fresh runner mount.

## Child Documentation

The detailed implementation areas are documented here:

- [Panel Context API](chat-panel-context/panel-context-api.md)
- [Mingo Session Orchestration](chat-panel-context/mingo-session-orchestration.md)

These child pages cover the library context contract and the application-side provider, engine, runner, and store without duplicating the module overview. The files are generated at `chat-panel-context/panel-context-api.md` and `chat-panel-context/mingo-session-orchestration.md`.

## Source Files

- [`chat-panel-context.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-panel-context.tsx)
- [`use-mingo-unified-chat-state.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/hooks/use-mingo-unified-chat-state.ts)
- [`mingo-chat-provider.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/providers/mingo-chat-provider.tsx)
- [`mingo-chat-runner.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/providers/mingo-chat-runner.tsx)
- [`mingo-chat-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/providers/mingo-chat-store.ts)

# Unified Chat Hooks

The Unified Chat Hooks module exposes one chat-facing state contract for a panel, regardless of whether the panel is hosted by an existing `ChatEngineProvider` or must create its own server-sent events chat adapter. It selects the active engine, forwards chat and dialog-management commands, and preserves stable command identities while streaming state changes.

The implementation is provided by the OpenFrame OSS Library and consumed by this repository's `apps/web` application. The source file is [`use-unified-chat.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-unified-chat.ts).

## Purpose and Scope

`useUnifiedChat` is the integration boundary between chat-panel consumers and two possible runtime engines:

- A host-provided engine obtained from `useChatEngineContext`.
- A hub-owned SSE chat adapter created by `useSseChatAdapter` when no host engine exists.

Consumers do not need to branch on the engine implementation. They read the unified state, including `dialogCapabilities`, to determine which conversation-list behaviors are available.

## Architecture Overview

```mermaid
flowchart TD
    Panel["Chat Panel Consumer"] --> Unified["useUnifiedChat"]
    Unified --> Context["useChatEngineContext"]
    Unified --> Adapter["useSseChatAdapter"]
    Context --> Host["Host Chat Engine"]
    Adapter --> Hub["Hub SSE Chat Adapter"]
    Host --> Active["Active Chat State"]
    Hub --> Active
    Active --> State["UnifiedChatState"]
    State --> Panel
```

The hook always invokes `useSseChatAdapter`, satisfying React's hook-order requirements. The adapter receives `active: true` only when `useChatEngineContext` returns `null`; otherwise, it remains idle. The selected state is the host engine when present, or the hub adapter as a fallback.

## Runtime Selection

The selection rule is deliberately small and deterministic:

```typescript
const hostEngine = useChatEngineContext();
const hubChat = useSseChatAdapter(hubOptions, { active: hostEngine === null });
const activeState = hostEngine ?? hubChat;
```

This gives the panel a single state source:

| Host engine | Hub adapter | Selected state | Runtime role |
| --- | --- | --- | --- |
| Present | Idle | Host engine | The panel is embedded in a host-managed chat session. |
| Absent | Active | Hub adapter | The panel owns its SSE-backed chat session. |

The inactive adapter's state is not exposed to consumers. This prevents a panel from accidentally rendering or invoking commands from the non-selected engine.

## State and Command Flow

```mermaid
sequenceDiagram
    participant Consumer as Chat Panel Consumer
    participant Hook as useUnifiedChat
    participant Host as Host Chat Engine
    participant Hub as Hub SSE Adapter
    Consumer->>Hook: Render with optional hub options
    Hook->>Host: Read context
    Hook->>Hub: Initialize adapter with active flag
    Hook->>Hook: Select active state
    Hook-->>Consumer: Return unified state and commands
    Consumer->>Hook: Invoke sendMessage or dialog action
    Hook->>Hook: Read latest active state from ref
    Hook->>Host: Forward command when host engine is active
    Hook->>Hub: Forward command when hub adapter is active
    Host-->>Hook: Publish updated state
    Hub-->>Hook: Publish updated state
    Hook-->>Consumer: Re-render with latest state
```

Commands are forwarded through stable callbacks. At invocation time, each callback reads `activeStateRef.current`, so it targets the most recently committed active state rather than the state captured during an earlier render.

## Referential Stability During Streaming

Streaming changes commonly replace the state object because messages, streaming phase, or token usage change. Binding every command directly to `activeState` would therefore recreate command functions on every chunk and could cause downstream memoized components to re-render or remount unnecessarily.

The hook uses a committed live reference:

1. `activeStateRef` is initialized with the selected state.
2. An unconditional effect updates the ref after each commit.
3. Command wrappers are created with empty dependency lists.
4. A command wrapper reads the current state from the ref only when called.
5. The returned object is memoized with the selected state and command identities as dependencies.

```mermaid
flowchart LR
    Stream["Streaming State Changes"] --> NewState["New Active State Object"]
    NewState --> Commit["React Commit"]
    Commit --> Ref["Update activeStateRef"]
    Gesture["User Gesture"] --> Wrapper["Stable Command Wrapper"]
    Wrapper --> Ref
    Ref --> Command["Latest Active Command"]
```

Updating the ref in an effect, rather than during render, is important: a render that React discards cannot redirect a command wrapper to an adapter state that was never committed.

## Unified State Contract

The returned value conforms to `UnifiedChatState`. The hook forwards the following groups of state and behavior.

### Message And Streaming State

- `messages`: Current chat messages.
- `actions`: Available message or chat actions.
- `displayApprovalTypes`: Approval types that the UI may display.
- `isLoading`: General chat loading state.
- `streamingPhase`: Current streaming phase.
- `writingMessageId`: Message currently being written, when present.
- `sendMessage(text, options)`: Sends a message through the active engine.
- `stopMessage()`: Stops the active message operation.
- `clearMessages()`: Clears the active message history.
- `discussRef(ref)`: Starts or updates discussion around a referenced item.

### Display And Model Information

- `displayRef(ref)`: Optional forwarding function for displaying a reference.
- `currentProvider`: Active model provider.
- `currentModelLabel`: Human-readable active model label.
- `currentContextWindowMaxTokens`: Maximum context-window size.
- `currentInputTokens`: Input-token usage.
- `currentOutputTokens`: Output-token usage.
- `currentContextTokens`: Context-token usage.
- `currentCacheHitRatePct`: Cache hit-rate percentage.
- `currentUsageBreakdown`: Detailed usage information.

### Dialog Management

- `dialogs`: Available conversations.
- `activeDialogId`: Identifier of the selected conversation.
- `activeDialog`: Selected conversation object, when available.
- `selectDialog(id)`: Selects a conversation or clears the selection with `null`.
- `startNewDialog(start)`: Creates or begins a new conversation.
- `deleteDialog(id)`: Deletes a conversation.
- `renameDialog(id, title)`: Changes a conversation title.
- `archiveDialog(id)`: Archives a conversation.
- `reloadDialogs()`: Reloads conversation metadata.
- `loadMoreDialogs()`: Requests the next dialog page.
- `dialogScope`: Current dialog scope, when supported.
- `setDialogScope(scope)`: Changes the scope to `my` or `all` when supported.
- `hasMoreDialogs`: Indicates whether more conversations can be loaded.
- `isDialogsLoading`: Indicates dialog-list loading.
- `isCreatingDialog`: Indicates dialog creation in progress.
- `isFirstTurnPending`: Indicates that the first turn is pending.
- `dialogsError`: Dialog-list or dialog-management error state.

### Message Pagination And Capabilities

- `isMessagesLoading`: Indicates message-history loading.
- `hasMoreMessages`: Indicates whether older messages are available.
- `loadMoreMessages()`: Requests more messages for the active dialog.
- `dialogCapabilities`: The capability signal used by conversation-list consumers to determine supported operations.

### Usage And Connection State

- `dialogTokenUsage`: Token usage associated with the active dialog.
- `usagePanel`: Optional usage-panel data supplied by a host, such as Mingo.
- `connectionState`: Current connection status for the selected chat engine.

## Optional `displayRef` Behavior

`displayRef` is the only command whose presence is conditional. The hook always creates a stable internal forwarder, but exposes it only when the active state supplies `displayRef`:

```typescript
const displayRef = activeState.displayRef ? displayRefForward : undefined;
```

This preserves the contract expected by consumers that use the presence of `displayRef` to decide whether to show a Display affordance. An always-present wrapper would incorrectly advertise an unsupported action and could fail when invoked.

The function's identity remains stable while the capability remains available. Its exposed identity changes only when the active state's support for `displayRef` changes.

## Active-State Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Selecting
    Selecting --> HostActive: Host engine exists
    Selecting --> HubActive: Host engine is absent
    HostActive --> HostActive: Host state streams
    HubActive --> HubActive: Hub state streams
    HostActive --> Selecting: Host availability changes
    HubActive --> Selecting: Host availability changes
    HostActive --> [*]
    HubActive --> [*]
```

The effect that updates `activeStateRef` runs after the selected state commits. As a result, user-initiated commands observe the latest committed engine state. The `useMemo` return value publishes the latest data fields while retaining the stable command wrappers.

## Data-Flow Responsibilities

The hook is intentionally an orchestration layer rather than a transport implementation.

| Responsibility | Owner |
| --- | --- |
| Choose between host and hub chat | `useUnifiedChat` |
| Establish or manage the SSE transport | `useSseChatAdapter` |
| Provide a host-managed chat engine | `useChatEngineContext` and its provider |
| Render messages, dialogs, controls, and usage | Chat-panel consumers |
| Interpret available conversation operations | Consumers using `dialogCapabilities` |
| Maintain streaming and dialog state | The selected active engine |

This separation lets the same panel work in an embedded host session and in a standalone hub session without duplicating consumer logic.

## Usage Pattern

A consumer supplies hub adapter options when it may run without a host engine, then reads the returned contract without checking which engine is active:

```typescript
function ChatPanel() {
  const chat = useUnifiedChat({
    // Provide the SSE adapter options required by the host application.
  });

  function handleSubmit(text: string) {
    chat.sendMessage(text);
  }

  return {
    messages: chat.messages,
    isLoading: chat.isLoading,
    onSubmit: handleSubmit,
    canDisplayReferences: chat.displayRef !== undefined,
    dialogCapabilities: chat.dialogCapabilities,
  };
}
```

The exact `UseSseChatAdapterOptions` fields are defined by the SSE adapter. The unified hook passes `hubOptions` through only for the hub-owned path; a host engine remains the selected source when one is available.

## Design Invariants

The implementation maintains these invariants:

1. Both hooks are called on every render, preserving React hook ordering.
2. Only one engine is active for the returned state.
3. Consumers never receive the inactive adapter's data or commands.
4. Forwarded commands call the latest committed active state.
5. Command identities remain stable across streaming chunks.
6. The optional `displayRef` capability remains optional at the public boundary.
7. Dialog capabilities are resolved from the selected state and exposed as the conversation-list signal.
8. State fields are refreshed when the active state changes.

## Extension And Maintenance Guidance

When changing this hook:

- Preserve unconditional invocation of `useChatEngineContext` and `useSseChatAdapter`.
- Add new command forwards as stable wrappers that read `activeStateRef.current`.
- Add state fields to the `useMemo` object and include only the dependencies needed to refresh them.
- Keep capability-dependent commands optional when the underlying `UnifiedChatState` member is optional.
- Avoid binding a command directly to a frequently changing `activeState` object.
- Treat the effect/ref arrangement as a commit-safety mechanism, not merely a performance optimization.
- Keep engine-specific behavior in the host engine or SSE adapter rather than duplicating transport logic here.

## Related Runtime Components

The provided module tree identifies two direct implementation dependencies for Unified Chat Hooks:

- `useChatEngineContext`: supplies the host-managed engine state.
- `useSseChatAdapter`: supplies the hub-owned SSE-backed state when no host engine is active.

Their detailed source contracts should be documented from their respective component definitions. This document intentionally links only to the verified external source file supplied for Unified Chat Hooks.

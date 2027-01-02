# Panel Context Api

The Panel Context Api is a small, optional React context used by the chat panel to expose panel-level actions to deeply nested descendants. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module solves a focused composition problem: inline chat cards can close the containing panel or send a prompt without receiving callbacks through the several card-dispatch and presentation layers between the panel shell and the card.

## Purpose and Scope

The Panel Context Api provides two capabilities through one context value:

- `closeChat()`, which closes the active chat panel.
- `sendPrompt(text, playbook?)`, which optionally sends text into the open chat and can identify the playbook that initiated the prompt.

The context is intentionally optional. When a provider is not mounted, the hook returns `null`. This supports cards rendered outside the chat panel, isolated component tests, and other environments where panel controls are unavailable.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact, pinned by this repository to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Module Location

The source file is maintained in the OpenFrame OSS Library rather than this repository:

[Chat Panel Context source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-panel-context.tsx)

The two documented public components are:

- `ChatPanelHandle`: the context value interface.
- `useChatPanel`: the optional consumer hook.

## Architecture Overview

The chat shell owns panel behavior and places a `ChatPanelHandle` in `ChatPanelContext`. Descendant cards opt into the behavior by calling `useChatPanel`. No intermediate card or dispatcher needs to accept or forward panel callbacks.

```mermaid
flowchart TD
    ChatShell["Chat Shell"] -->|"provides panel actions"| PanelContext["ChatPanelContext"]
    PanelContext -->|"consumed by hook"| UseChatPanel["useChatPanel()"]
    UseChatPanel --> InlineCards["Inline Cards"]
    InlineCards -->|"same-tab navigation"| CloseChat["closeChat()"]
    InlineCards -->|"suggestion action"| SendPrompt["sendPrompt()"]
    CloseChat --> ChatShell
    SendPrompt --> ChatShell
```

## Core Components

### Chat Panel Handle

`ChatPanelHandle` is an interface describing the value made available by the context.

```typescript
export interface ChatPanelHandle {
  closeChat: () => void;
  sendPrompt?: (text: string, playbook?: PlaybookRequest) => void;
}
```

#### `closeChat`

`closeChat` is required. It closes the chat panel and is intended for navigation flows where the current panel should no longer remain visible. The source documentation specifically calls out inline-card navigation: cards invoke it only for same-tab navigation. A new-tab navigation leaves the existing chat panel open while the destination loads in the new tab.

#### `sendPrompt`

`sendPrompt` is optional. When available, it sends text to the panel's open chat. The operation can create a new chat, leaves the composer's draft unchanged, and accepts an optional `PlaybookRequest` describing the playbook associated with the prompt.

Consumers must treat this member as optional because a provider may expose only the close behavior or may be configured without prompt sending.

### Chat Panel Context

`ChatPanelContext` is created with a default value of `null`:

```typescript
export const ChatPanelContext = createContext<ChatPanelHandle | null>(null);
```

The nullable default is important. It means that consuming a card outside a provider is a valid state rather than an exception. It also prevents the context from inventing no-op behavior that could conceal a missing provider.

### Use Chat Panel

`useChatPanel` is the module's public consumer hook:

```typescript
export function useChatPanel(): ChatPanelHandle | null {
  return useContext(ChatPanelContext);
}
```

The hook performs no transformation, state management, or fallback initialization. It returns the nearest provider value or `null` when no provider is mounted.

## Data Flow

The module carries control functions rather than chat data. The provider supplies closures owned by the chat shell, and consumers invoke those closures in response to UI actions.

```mermaid
flowchart LR
    PanelOwner["Chat Panel Owner"] -->|"creates callbacks"| Handle["ChatPanelHandle"]
    Handle -->|"provider value"| Context["ChatPanelContext"]
    Context -->|"nearest value"| Hook["useChatPanel()"]
    Hook --> Consumer["Card or Descendant"]
    Consumer -->|"invokes closeChat"| CloseAction["Panel Close Action"]
    Consumer -->|"invokes sendPrompt"| PromptAction["Prompt Send Action"]
    CloseAction --> PanelOwner
    PromptAction --> PanelOwner
```

The context does not own the panel's open state, message history, composer draft, or navigation resolution. Those concerns remain with the chat shell and its surrounding chat infrastructure.

## Interaction Flows

### Same-Tab Card Navigation

Same-tab navigation is the primary `closeChat` flow described by the source comments.

```mermaid
sequenceDiagram
    participant Card as Inline Card
    participant Hook as useChatPanel
    participant Panel as Chat Panel
    participant Browser as Browser Navigation
    Card->>Hook: Read optional panel handle
    Hook-->>Card: Return handle or null
    Card->>Card: Resolve navigation target
    alt Same-tab navigation
        Card->>Panel: Invoke closeChat()
        Panel-->>Card: Close panel
        Card->>Browser: Navigate in current tab
    else New-tab navigation
        Card->>Browser: Open destination in new tab
        Note over Card,Panel: Existing chat panel remains open
    end
```

A consumer should guard the handle before invoking `closeChat`, because `useChatPanel()` can return `null`.

### Suggestion Prompt

Suggestion chips can use `sendPrompt` to submit text without forcing the user to replace or lose the current composer draft.

```mermaid
sequenceDiagram
    participant Suggestion as Suggestion Chip
    participant Hook as useChatPanel
    participant Panel as Chat Panel
    participant Chat as Open Chat
    Suggestion->>Hook: Read optional panel handle
    Hook-->>Suggestion: Return handle or null
    Suggestion->>Suggestion: Prepare text and optional playbook
    Suggestion->>Panel: Invoke sendPrompt(text, playbook)
    Panel->>Chat: Send prompt
    Chat-->>Panel: Create or update chat session
    Note over Suggestion,Panel: The existing composer draft remains unchanged
```

Because `sendPrompt` is optional, a consumer must check both the handle and the member before calling it.

## Provider and Consumer Contract

The module defines a one-way contract:

1. The chat shell mounts a provider with callbacks bound to its panel operations.
2. Descendants call `useChatPanel()` when they need panel-level behavior.
3. Consumers branch on `null` and on the optional `sendPrompt` member.
4. Consumers invoke actions in response to their own UI events.
5. The chat shell remains responsible for performing the actual close or send operation.

A typical consumer pattern is:

```typescript
const panel = useChatPanel();

function handleSameTabNavigation() {
  panel?.closeChat();
}

function handleSuggestion(text: string, playbook?: PlaybookRequest) {
  panel?.sendPrompt?.(text, playbook);
}
```

This pattern preserves the module's optional behavior. A card can continue to function when it is rendered in a non-panel context, while gaining panel integration automatically when a provider is present.

## Dependency Relationships

The implementation has a deliberately small dependency surface:

- React `createContext` creates the context.
- React `useContext` reads the nearest provider value.
- `PlaybookRequest` supplies the type for the optional playbook argument.
- The chat panel shell supplies the runtime callbacks.
- Inline cards and other descendants consume the hook.

```mermaid
flowchart TD
    React["React Context APIs"] --> PanelContext["ChatPanelContext"]
    PlaybookType["PlaybookRequest Type"] --> Handle["ChatPanelHandle"]
    Handle --> PanelContext
    PanelContext --> Hook["useChatPanel"]
    ChatShell["Embeddable Chat Shell"] -->|"provider value"| PanelContext
    Hook --> Cards["Inline Card Descendants"]
```

The `PlaybookRequest` import is type-only. It contributes compile-time typing for `sendPrompt` and does not add a runtime module dependency for the context implementation.

## Navigation Semantics

The context does not decide whether a navigation opens in the current tab. That decision belongs to the inline card or navigation layer. The documented responsibility of a consumer is:

- Resolve the navigation behavior first.
- Call `closeChat()` only for same-tab navigation.
- Do not close the current panel when opening a destination in a new tab.

This separation keeps the context generic and prevents panel behavior from being coupled to a particular card type or URL strategy.

## Nullability and Optionality

There are two independent absence cases:

| Value | Meaning | Consumer action |
| --- | --- | --- |
| `useChatPanel()` returns `null` | No panel provider is mounted | Continue without panel-specific behavior |
| `panel.sendPrompt` is `undefined` | The provider does not offer prompt sending | Skip prompt dispatch or use the consumer's fallback |

`closeChat` is not optional inside a non-null handle. A provider that supplies a handle is expected to provide a working close operation.

## Testing Considerations

The nullable default supports tests without requiring a complete chat shell. Tests can render a card without a provider and verify that it remains usable when panel integration is absent.

Provider-aware tests should verify:

- `useChatPanel()` returns `null` without a provider.
- A mounted provider exposes the expected `closeChat` callback.
- A consumer invokes `closeChat` only for same-tab navigation.
- New-tab navigation does not invoke `closeChat`.
- A consumer checks `sendPrompt` before calling it.
- `sendPrompt` receives the prompt text and optional `PlaybookRequest` unchanged.
- Sending a prompt does not require replacing the composer's draft.

Because the module is a thin context wrapper, behavior tests should focus on provider wiring and consumer decisions rather than duplicating the chat shell's close or send implementation.

## Design Rationale

The source describes the alternative as prop drilling through seven or more wrappers, including card and dispatcher layers such as blog, program, and data-room document cards. Passing `onClose` through every wrapper would expand unrelated component signatures for one panel-level behavior.

Context is preferred here because it is:

- Opt-in at the provider boundary.
- Available to deeply nested descendants.
- Inert when no descendant consumes it.
- Compatible with cards rendered both inside and outside the panel.
- Small enough to keep the public contract limited to two actions.

The module deliberately avoids storing state or implementing business rules. It is a dependency-injection boundary for panel affordances, not a chat session store.

## Operational Boundaries

The Panel Context Api does not provide:

- Panel rendering or layout.
- Chat history management.
- Composer state management.
- Navigation target resolution.
- New-tab or same-tab detection.
- Playbook execution logic.
- A fallback provider or no-op action implementation.

Those responsibilities remain with the chat shell, chat session orchestration, navigation utilities, and playbook infrastructure that bind the callbacks before exposing them through the context.

## Summary

Panel Context Api provides a minimal bridge from the chat shell to deeply nested descendants. `ChatPanelHandle` defines the available actions, `ChatPanelContext` stores the nullable provider value, and `useChatPanel` exposes that value to consumers. The design avoids prop drilling while preserving safe behavior for cards rendered without a panel provider.

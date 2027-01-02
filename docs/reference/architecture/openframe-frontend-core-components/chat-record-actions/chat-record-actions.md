# Chat Record Actions

The Chat Record Actions module defines the shared action context used by chat record cards and record chips. It gives records a consistent way to expose actions such as asking Mingo about a record or displaying the record's document, while allowing the UI to disable those actions while a chat turn is running.

The module is implemented in the OpenFrame frontend core library and is consumed at runtime by this repository's web application. Its source is [`record-actions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/record-actions.tsx).

## Purpose And Scope

Chat Record Actions separates action availability from record presentation. A record can appear in several forms, including a card or an inline chip in a message. Rather than giving each presentation its own action wiring, the module provides two React contexts:

- **Record Actions Context** supplies the chat-level handlers for discussing and displaying records, plus the current held state.
- **Message Record Link Context** identifies a chip that represents a record link inside an answer message.

This design lets downstream record renderers reuse the same action behavior while preserving a distinction between an inline record link and an attached context item.

## Architecture Overview

```mermaid
flowchart TD
    ChatShell["Chat Shell"] --> ActionsProvider["Record Actions Provider"]
    ActionsProvider --> RecordCard["Record Card"]
    ActionsProvider --> MessageRenderer["Message Renderer"]
    MessageRenderer --> LinkProvider["Message Record Link Provider"]
    LinkProvider --> RecordChip["Record Chip"]
    ActionsProvider --> ActionsContext["Record Actions Context"]
    LinkProvider --> LinkContext["Message Record Link Context"]
    ActionsContext --> RecordCard
    ActionsContext --> RecordChip
    LinkContext --> RecordChip
    RecordCard --> Menu["Shared Record Menu"]
    RecordChip --> Menu
```

The provider is normally mounted by a chat surface. Record cards and message renderers then consume the action context. A message renderer places `MessageRecordLinkProvider` around an inline record chip when that chip should display the record's menu.

## Core Components

### RecordActionHandlers

`RecordActionHandlers` is the contract for chat-owned record behavior. It contains three optional fields:

- `onDiscuss(ref: ChatRef)`: asks Mingo about the referenced record in the open conversation.
- `onDisplay(ref: ChatRef)`: displays a record whose card supports document display.
- `held: boolean`: indicates that a chat turn is running and record actions should be shown as disabled.

The `ChatRef` argument identifies the record. The module does not define the record shape or perform navigation itself; it transports the reference to the handlers supplied by the surrounding chat application.

### RecordActionsProvider

`RecordActionsProvider` stores a `RecordActionHandlers` value in `RecordActionsContext` and makes it available to descendants.

Its inputs are:

| Input | Type | Purpose |
|---|---|---|
| `value` | `RecordActionHandlers` | Chat-specific discuss, display, and held-state behavior |
| `children` | `React.ReactNode` | Record cards, message renderers, and other descendants |

The provider has no internal state and does not modify the supplied handlers. It is a dependency-injection boundary between the chat host and record UI.

### `useRecordActions`

`useRecordActions()` reads the nearest `RecordActionsContext` and returns the current `RecordActionHandlers` value.

When no provider is present, the hook returns the context default, an empty object. This makes record actions naturally unavailable outside a chat without requiring every caller to check for a provider before rendering.

### MessageRecordLinkProvider

`MessageRecordLinkProvider` sets `MessageRecordLinkContext` to `true` for its descendants. It is intended to wrap the chip representing a record link in an answer message.

The provider accepts only `children`. It does not carry a record reference or action handlers; those remain responsibilities of the record action context and the record component.

### `useInMessageRecordLink`

`useInMessageRecordLink()` returns whether the current component is inside a `MessageRecordLinkProvider`.

A record chip can use this signal to distinguish two presentation contexts:

- **Inline record link in an answer:** show the record's action menu.
- **Attached context item:** preserve the attached item's new-tab behavior rather than treating it as an inline answer link.

## Context Relationships

```mermaid
classDiagram
    class RecordActionHandlers {
        +onDiscuss(ref: ChatRef)
        +onDisplay(ref: ChatRef)
        +held: boolean
    }
    class RecordActionsProvider {
        +value: RecordActionHandlers
        +children: ReactNode
    }
    class MessageRecordLinkProvider {
        +children: ReactNode
    }
    class RecordChip {
        +useRecordActions()
        +useInMessageRecordLink()
    }
    class ChatRef

    RecordActionsProvider --> RecordActionHandlers : provides
    RecordChip --> RecordActionsProvider : reads actions
    RecordChip --> MessageRecordLinkProvider : reads location
    RecordActionHandlers --> ChatRef : receives
```

The two contexts intentionally solve different problems. `RecordActionsContext` answers what the record can do in the current chat, while `MessageRecordLinkContext` answers where the record is being rendered.

## Action Flow

The normal action flow begins when a chat host supplies handlers and ends when a record renderer invokes a handler with a `ChatRef`.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Provider as Record Actions Provider
    participant Renderer as Record Renderer
    participant Chip as Record Chip
    participant Handler as Chat Handler

    Host->>Provider: Supply onDiscuss, onDisplay, and held
    Provider->>Renderer: Expose RecordActionHandlers
    Renderer->>Chip: Render record reference
    Chip->>Provider: Read useRecordActions
    Chip->>Chip: Read useInMessageRecordLink
    Chip->>Handler: Invoke selected action with ChatRef
    Handler-->>Host: Update conversation or display record
```

For an inline answer link, the message renderer adds the message-link provider before the chip reads its context. For a record card, the action context can be consumed directly without the message-link provider.

## Held-State Behavior

The `held` flag represents a temporary interaction state rather than a permission decision. When it is set, the record's menu rows are disabled while the current chat turn is running.

This behavior preserves two UI properties described by the source implementation:

1. A record with no available action does not expose an empty menu.
2. A chip does not repeatedly change width as actions appear and disappear, which avoids sentence re-wrapping during a turn.

The module does not enforce the disabled state itself. It exposes `held`; the record menu or chip renderer is responsible for applying the disabled presentation.

## Record Presentation Rules

The module is designed around a shared action set for a record's card menu and the corresponding chip menu. The source describes the shared rows as including:

- Asking Mingo about the record.
- Displaying the record document.
- Opening record details, including a new-tab action.
- Opening a task in ClickUp when the record is a task.

Only the first two handlers are defined by `RecordActionHandlers`. Navigation and destination-specific behavior remain with the record card, record chip, or the host's broader record-menu implementation.

## Integration Model

```mermaid
flowchart LR
    ChatHost["Chat Host"] -->|"handlers"| RecordProvider["Record Actions Provider"]
    RecordProvider -->|"context"| Card["Record Card"]
    RecordProvider -->|"context"| Message["Message Renderer"]
    Message -->|"inline link scope"| LinkProvider["Message Record Link Provider"]
    LinkProvider --> Chip["Record Chip"]
    Card -->|"ChatRef"| Discuss["onDiscuss"]
    Chip -->|"ChatRef"| Discuss
    Card -->|"ChatRef"| Display["onDisplay"]
    Chip -->|"ChatRef"| Display
```

A host integrating the module should:

1. Create or obtain the chat-specific `onDiscuss` and `onDisplay` callbacks.
2. Set `held` while a turn is running if record actions must be disabled.
3. Wrap the relevant chat subtree with `RecordActionsProvider`.
4. Wrap inline record-link chips in message output with `MessageRecordLinkProvider`.
5. Let record presentation components read the contexts and render the appropriate menu state.

## Defaults And Boundaries

The module has deliberately small defaults and boundaries:

- Outside `RecordActionsProvider`, `useRecordActions()` returns no handlers.
- Outside `MessageRecordLinkProvider`, `useInMessageRecordLink()` returns `false`.
- The module does not fetch records, mutate chat state, open routes, or communicate with NATS directly.
- The module does not decide whether a user is authorized to perform an action; the host-supplied handlers and surrounding UI own that policy.
- The module does not create or normalize `ChatRef` values; it passes them through to callbacks.

These boundaries make the module reusable by both library-provided and host-provided message renderers.

## Runtime Dependencies

Chat Record Actions is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its direct code-level dependencies are limited to:

- React's `createContext` and `useContext` APIs.
- React's `ReactNode` type.
- The local `ChatRef` type from the chat reference types module.

The module is therefore a presentation-context adapter, not a transport or persistence layer. Chat transport, turn state, record resolution, and navigation are supplied by surrounding chat modules and the application host.

## Operational Considerations

### Handler Lifetime

Because the provider passes the supplied value directly through React context, the host should keep handler identity stable where practical. Avoiding unnecessary value changes can reduce re-rendering across record-heavy message lists.

### Provider Placement

Place `RecordActionsProvider` high enough to cover every record card and message renderer that should offer chat actions. Place `MessageRecordLinkProvider` narrowly around the inline record link that needs message-link semantics; it should not be used as a substitute for the action provider.

### Turn Transitions

Update `held` consistently with the chat turn lifecycle. A stale `held` value can leave actions disabled after a turn completes, while a value that changes too late can allow an action during an active turn.

### Host Compatibility

The provider accepts optional handlers, so a host can expose only the actions supported by its record experience. Consumers should treat missing callbacks as unavailable actions rather than assuming every record supports both discussion and display.

## Summary

Chat Record Actions provides the context layer that keeps record menus consistent across cards and inline message chips. `RecordActionsProvider` supplies chat-owned callbacks and the held state, `useRecordActions` reads them, `MessageRecordLinkProvider` marks inline answer links, and `useInMessageRecordLink` lets record chips adapt their behavior to that location. The module intentionally leaves navigation, authorization, record loading, and chat transport to surrounding components.

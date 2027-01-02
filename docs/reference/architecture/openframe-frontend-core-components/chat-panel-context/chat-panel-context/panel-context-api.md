# Panel Context API

## Purpose

The Panel Context API is the optional React bridge defined by the OpenFrame frontend core library for panel-level actions used by deeply nested chat descendants. It avoids prop drilling through card dispatch and presentation layers.

Source: [Chat Panel Context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-panel-context.tsx)

## Public Contract

`ChatPanelHandle` exposes two actions:

- `closeChat()`: closes the panel. Inline cards should call it only after resolving same-tab navigation.
- Optional `sendPrompt(text, playbook?)`: sends into the open chat, can create a chat, preserves the composer draft, and carries an optional `PlaybookRequest`.

`useChatPanel()` returns `ChatPanelHandle | null`. The `null` default is intentional for tests and cards rendered outside a panel. Consumers must guard both the handle and optional `sendPrompt` member.

```typescript
const panel = useChatPanel()
panel?.closeChat()
panel?.sendPrompt?.(text, playbook)
```

## Interaction Model

```mermaid
flowchart TD
    Shell["Chat Shell"] --> Context["ChatPanelContext"]
    Context --> Hook["useChatPanel"]
    Hook --> Cards["Inline Cards"]
    Cards --> Close["Same Tab: closeChat"]
    Cards --> Prompt["Suggestion: sendPrompt"]
    Close --> Shell
    Prompt --> Shell
```

The context does not own panel state, navigation resolution, message history, or composer state. Those responsibilities remain with the shell and Mingo session orchestration. New-tab navigation must leave the existing panel open.

## Testing Guidance

Verify the nullable no-provider behavior, same-tab close behavior, new-tab preservation, optional prompt dispatch, and unchanged prompt/playbook arguments. Tests should validate provider wiring rather than reimplementing chat transport behavior.

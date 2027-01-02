# Ask Ai Events Utils

## Overview

The Ask Ai Events Utils module provides the browser-side coordination primitives used to open the chat experience from otherwise independent UI surfaces. It solves two timing problems:

- An ask action can happen before the chat bundle has mounted and started listening.
- The application should begin loading chat code when a visitor demonstrates intent, rather than eagerly on every page view.

The module also includes the canonical `AIGeneratedBadge` component, which standardizes the visual marker used for content produced by AI. The event utilities and badge are published by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application.

## Source Files

| Area | Source | Responsibility |
| --- | --- | --- |
| Ask-AI event coordination | [ask-ai-events.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/ask-ai-events.ts) | Defines open-event names, buffers an early open, tracks listeners, and detects trigger intent. |
| AI-generated presentation | [ai-generated-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ai-generated-badge.tsx) | Renders the shared Sparkles-plus-label badge. |

## Architectural Role

Ask Ai Events Utils sits at the boundary between page-level launchers and the asynchronously loaded chat surface. Launchers communicate through browser `CustomEvent` instances instead of importing the chat implementation. The chat surface registers itself when ready, and the utility replays one open request if that request arrived too early.

```mermaid
flowchart LR
    Trigger["Mingo Button or Ask Prompt"] -->|"pointer, focus, or touch"| Intent["onAskAiIntent"]
    Intent -->|"start chat loading"| Loader["Chat Loader"]
    Trigger -->|"ask-ai:open event"| Window["Browser Window"]
    Window -->|"no listener yet"| Buffer["Held Open"]
    Window -->|"listener exists"| Chat["Chat Surface"]
    Buffer -->|"chatListensForAskAiOpens"| Chat
    Badge["AIGeneratedBadge"] -->|"shared visual marker"| Content["AI-Generated Content"]
```

The module does not own chat state, network transport, prompt execution, or navigation. It only coordinates the handoff into chat and supplies a reusable presentation component.

## Event Contract

The event contract is defined by constants in `ask-ai-events.ts` so that senders and receivers use the same names:

| Event | Meaning | Detail |
| --- | --- | --- |
| `ask-ai:open` | Open chat, optionally with a prompt to ask. | An opaque value read by the receiving chat surface. |
| `ask-ai:open-with-ref` | Open chat with a record reference when the record has no dedicated page. | An opaque value containing the reference and its addressing information. |

Both event types are included in the internal `ASK_AI_OPEN_EVENTS` tuple. The tuple is used when installing and removing buffering listeners, so the two paths stay symmetric.

Every opening event is expected to carry a chat `source` in its detail. The utility intentionally keeps the detail typed as `unknown`: it transports the payload but does not interpret or mutate the contract owned by the chat feature.

## Component Responsibilities

### Event Constants And Buffering

The event module defines the open-event names and maintains three pieces of module-level state:

- `heldOpen`: the most recent open event captured before a chat listener exists, including its type and detail.
- `holding`: whether temporary window listeners are currently installed to capture early opens.
- `listening`: the number of active chat listeners.

The buffer is deliberately single-slot. A later early open replaces an earlier one, which matches the user-facing requirement that the latest attempted ask action is the one to deliver when chat becomes available.

### `holdAskAiOpens`

`holdAskAiOpens()` begins buffering only when all of the following are true:

- Buffering is not already active.
- No chat instance is currently listening.
- Code is running in a browser environment with a `window`.

It installs `holdOpen` for both supported event names. Repeated calls are idempotent while holding is active, and calls made after a listener exists do nothing.

### `askAiOpenIsHeld`

`askAiOpenIsHeld()` returns whether a pending event is present. This allows a loader or shell to determine whether a chat surface should be initialized because a user action has already occurred.

The result is based on the presence of a buffered event, not on whether buffering is currently enabled. Once a listener consumes the event, the result becomes false.

### `chatListensForAskAiOpens`

`chatListensForAskAiOpens()` marks a chat instance as ready and returns a cleanup function. Registration performs these actions in order:

1. Increment the active-listener count.
2. Stop temporary buffering listeners.
3. Copy and clear the held event.
4. Redispatch the held event as a new `CustomEvent` if one exists.

Redispatching preserves the original event type and detail while allowing the normal chat event handler to process it. The returned cleanup function decrements the listener count when the chat surface unmounts or stops listening.

Because the count is numeric rather than boolean, multiple chat surfaces can register without the first cleanup incorrectly declaring that no chat is listening.

### `onAskAiIntent`

`onAskAiIntent(run)` installs delegated document listeners for `pointerover`, `focusin`, and `touchstart`. The listeners use capture mode and inspect the event target with `closest()` to find an ancestor carrying `data-ask-ai-trigger`.

This supports mouse, keyboard, and touch intent while allowing nested elements inside a trigger to work. The callback is invoked when an interaction reaches a matching element; the utility does not enforce once-only execution, leaving load deduplication to the caller.

The function returns an unsubscribe callback that removes the same event types and capture settings. On the server, it returns a no-op cleanup function without touching `document`.

### `AIGeneratedBadge`

`AIGeneratedBadge` is a small React component that composes the shared `Badge` component with the `Sparkles` icon and the text `AI Generated`. It accepts an optional `className` and appends it to its standard flex and spacing classes.

Its purpose is consistency: callers do not need to recreate the icon, label, badge variant, or spacing for each AI-generated surface. The component does not perform event coordination and has no dependency on the open-event state machine.

## Open Lifecycle

The normal fast path occurs when chat is already mounted:

```mermaid
sequenceDiagram
    participant User
    participant Launcher
    participant Window
    participant Chat
    User->>Launcher: Interacts with an ask trigger
    Launcher->>Window: Dispatches ask-ai:open
    Window->>Chat: Delivers the event
    Chat->>User: Opens chat and handles the ask payload
```

The asynchronous path protects an early click or keyboard action:

```mermaid
sequenceDiagram
    participant User
    participant Launcher
    participant Utility
    participant Loader
    participant Chat
    User->>Launcher: Interacts before chat is ready
    Launcher->>Utility: Dispatches an open event
    Utility->>Utility: Stores the latest type and detail
    Utility->>Loader: askAiOpenIsHeld returns true
    Loader->>Chat: Loads and mounts chat
    Chat->>Utility: Registers with chatListensForAskAiOpens
    Utility->>Chat: Redispatches the held event
    Chat->>User: Opens with the original ask intent
```

## State And Invariants

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Holding: holdAskAiOpens
    Holding --> Holding: early open replaces held event
    Holding --> Listening: chatListensForAskAiOpens
    Listening --> Listening: another chat listener registers
    Listening --> Idle: final listener cleanup
    Holding --> Idle: listener consumes held event
```

Important invariants are:

1. Buffering is never installed when a chat listener is already active.
2. Starting a listener always stops temporary buffering listeners.
3. A held event is cleared before it is redispatched, preventing the same buffered event from being replayed repeatedly.
4. The event detail remains opaque to this module.
5. Browser globals are guarded for server-side rendering and non-browser execution.
6. Intent listeners are removable and must be cleaned up by callers when their owning lifecycle ends.

## Integration Guidance

A launcher should mark its actionable element with `data-ask-ai-trigger`, use `onAskAiIntent` to initiate chat loading, and dispatch one of the two documented events when the action is activated. The chat surface should call `chatListensForAskAiOpens()` after its event handling is ready and invoke the returned cleanup function during teardown.

A typical integration shape is:

```typescript
import {
  chatListensForAskAiOpens,
  holdAskAiOpens,
  onAskAiIntent,
} from './ask-ai-events';

const stopIntentTracking = onAskAiIntent(() => {
  holdAskAiOpens();
  // Begin loading the chat surface.
});

const stopListening = chatListensForAskAiOpens();

// Call stopIntentTracking and stopListening when their owning surfaces unmount.
```

The snippet illustrates lifecycle ordering only. The concrete event dispatch payload and chat loader belong to the consuming feature and should follow its established contract.

## Runtime And SSR Considerations

The event utilities are safe to import in server-rendered code because access to `window` and `document` is guarded. `holdAskAiOpens()` exits without installing listeners outside a browser, and `onAskAiIntent()` returns a no-op cleanup function outside a browser.

The browser-side state is module-local. It is not persisted across page loads, tabs, or workers. A held event therefore protects a race within one JavaScript runtime only; it is not a durable queue.

## Testing Priorities

Tests for consumers or for this library utility should cover:

- Both event names are buffered and replayed.
- A held event preserves both its original type and detail.
- A later early open replaces the earlier held event.
- Registering a listener stops buffering and consumes the held event once.
- Multiple listeners keep the listening state active until the final cleanup.
- Calling `holdAskAiOpens()` while a listener exists does not install buffering.
- Intent detection works for pointer, focus, and touch events on nested trigger elements.
- Intent cleanup removes the delegated listeners.
- Server-side execution does not access browser globals.
- `AIGeneratedBadge` preserves its base classes and appends a caller-provided class name.

## Dependency And Ownership Notes

Ask Ai Events Utils is implemented in the upstream OpenFrame OSS Library rather than in this repository. The consuming application receives it through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The source links above point to the upstream implementation and should be used when reviewing or changing the behavior.

No additional local module documentation is linked here because no sibling or child documentation file was generated for this focused utility module.

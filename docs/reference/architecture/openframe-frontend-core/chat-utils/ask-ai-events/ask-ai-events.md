# Ask Ai Events

The Ask Ai Events module provides the browser-side coordination contract for opening chat from outside the chat implementation. It defines the event names and trigger attribute used by launchers, preserves an early open request while chat code is still loading, replays that request when chat begins listening, and starts chat loading only when a visitor shows intent to use an Ask Ai trigger.

The module is implemented in the OpenFrame Frontend Core library and is used at runtime by this repository's `apps/web` application. Its source is [ask-ai-events.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/ask-ai-events.ts).

## Purpose And Scope

Ask Ai Events separates the public opening surface from the chat runtime:

- A launcher dispatches either `ask-ai:open` or `ask-ai:open-with-ref` on `window`.
- A chat runtime registers itself with `chatListensForAskAiOpens()`.
- If a launcher fires before the runtime is ready, `holdAskAiOpens()` temporarily captures the latest open event and the listener registration replays it.
- `onAskAiIntent()` observes pointer, focus, and touch activity on elements marked with `data-ask-ai-trigger`, allowing the application to begin loading chat shortly before an expected click.

This module does not render a launcher or chat UI, route a request, fetch chat data, or interpret the event detail. It only supplies the cross-boundary event protocol and lifecycle coordination.

## Architecture Overview

```mermaid
flowchart LR
    Launcher["Mingo Button Or Ask Prompt"] -->|"dispatches window event"| Events["Ask Ai Events"]
    Intent["Pointer, Focus, Or Touch"] -->|"data-ask-ai-trigger"| Preload["onAskAiIntent"]
    Preload -->|"starts chat loading"| Runtime["Chat Runtime"]
    Events --> Holding["Early Open Holding"]
    Holding --> Runtime
    Runtime -->|"registers and receives replay"| Events
    Runtime --> Chat["Chat Experience"]
```

The event module is a small shared boundary between independently loaded UI pieces. The launcher can exist before chat has loaded, while the chat runtime can register after the page has already processed the user's action.

## Public Contract

### Open Event Names

The module exports two event names:

| Export | Event name | Intended use |
| --- | --- | --- |
| `ASK_AI_OPEN_EVENT` | `ask-ai:open` | Open chat, optionally with a prompt in the event detail. |
| `ASK_AI_OPEN_WITH_REF_EVENT` | `ask-ai:open-with-ref` | Open chat with a record reference, such as a search result that has no dedicated page. |
| `ASK_AI_OPEN_EVENTS` | Both event names as a readonly tuple | Enumerate every event that can open chat. |

Both events are dispatched on `window` and use `CustomEvent` details. The module deliberately treats the detail as `unknown`; the receiving chat implementation owns the payload interpretation. Each event is described as carrying the chat `source` it targets in its detail, and the regular open event may also carry a prompt.

### Trigger Attribute

`ASK_AI_TRIGGER_ATTRIBUTE` is exported as `data-ask-ai-trigger`. Any element that opens chat, including an Mingo button or an ask prompt, should carry this attribute. The attribute is a marker rather than a payload channel: its presence tells the module that the visitor has shown intent to use chat.

## Open Request Lifecycle

The opening protocol has three states that are coordinated through module-level state:

- **Holding:** `holdAskAiOpens()` has installed capture listeners and can remember an early event.
- **Listening:** one or more chat instances have registered through `chatListensForAskAiOpens()`.
- **Idle:** no event is being held and no listener registration is active.

The held value contains the event type and its original `detail`, allowing replay to reconstruct the same event type and payload. Only one held event is retained, so a later early open replaces the earlier held value.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Holding: holdAskAiOpens
    Holding --> Holding: open event captured
    Holding --> Listening: chatListensForAskAiOpens
    Idle --> Listening: chatListensForAskAiOpens
    Listening --> Listening: additional listener registers
    Listening --> Idle: final listener cleanup
    Holding --> Idle: no replay and holding stopped
```

### Holding An Early Open

`holdAskAiOpens()` is safe to call repeatedly. It returns immediately when any of the following is true:

- Holding is already enabled.
- At least one chat listener is already registered.
- The code is executing without a browser `window`.

When holding begins, listeners for every event in `ASK_AI_OPEN_EVENTS` are attached to `window`. The internal handler stores the event type and its `CustomEvent.detail` in `heldOpen`. It does not immediately open chat because the chat runtime is not listening yet.

`askAiOpenIsHeld()` returns `true` when an event is waiting for delivery and `false` otherwise. This is a readiness signal for callers that need to know whether an early open is pending; it does not itself dispatch or clear the event.

### Registering A Chat Listener

`chatListensForAskAiOpens()` performs the handoff from the launcher boundary to chat:

1. Increments the listener count.
2. Stops the temporary holding listeners.
3. Copies and clears the held event.
4. If an event was held, dispatches a new `CustomEvent` on `window` with the original type and detail.
5. Returns a cleanup function for the registering chat instance.

The replay occurs synchronously during registration. The returned cleanup function decrements the listener count, allowing multiple chat instances to register without causing holding to restart while any listener remains active.

```mermaid
sequenceDiagram
    participant User as User
    participant Launcher as Launcher
    participant Window as Window
    participant Hold as Event Holder
    participant Chat as Chat Runtime
    User->>Launcher: Pointer, focus, or touch trigger
    Launcher->>Window: Dispatch ask-ai:open event
    Window->>Hold: Capture early event
    Chat->>Window: Register chat listener
    Chat->>Hold: Stop holding and take held event
    Hold->>Window: Redispatch original type and detail
    Window->>Chat: Deliver open event
    Chat->>User: Show or focus chat
```

## Intent-Driven Loading

`onAskAiIntent(run)` attaches document-level capture listeners for:

- `pointerover`
- `focusin`
- `touchstart`

For each event, the handler checks whether the event target is an `Element` and whether that target, or one of its ancestors, matches `[data-ask-ai-trigger]`. When it does, `run` is called. Capture mode allows intent to be detected while the event travels toward the target and also supports descendants inside a marked trigger.

The function returns an unsubscribe callback. Calling it removes the three listeners using the same capture configuration. In a non-browser environment, it returns a no-op cleanup function and does not access `document`.

```mermaid
flowchart TD
    Start["Browser Event Reaches Document"] --> Kind{"Pointer, Focus, Or Touch?"}
    Kind -->|"No"| Ignore["Ignore Event"]
    Kind -->|"Yes"| Target["Inspect Event Target"]
    Target --> Element{"Target Is An Element?"}
    Element -->|"No"| Ignore
    Element -->|"Yes"| Match["Find Closest Ask Ai Trigger"]
    Match --> Trigger{"Trigger Found?"}
    Trigger -->|"No"| Ignore
    Trigger -->|"Yes"| Run["Run Intent Callback"]
```

The intent listener is designed for preloading rather than opening chat directly. The callback is supplied by the caller, so this module does not prescribe how chat code is loaded or initialized.

## Component Reference

### `holdAskAiOpens`

Installs temporary `window` listeners for all known opening events when chat is not yet listening. The function has no return value and is idempotent while holding is active.

### `askAiOpenIsHeld`

Reports whether an early open request is queued. It is a read-only check and does not alter the queue.

### `chatListensForAskAiOpens`

Registers a chat listener, synchronously replays one queued event if present, and returns a cleanup function. The implementation supports a listener count greater than one.

### `onAskAiIntent`

Registers delegated document listeners for trigger intent and returns an unsubscribe function. It is safe to call during server-side rendering because it avoids document access when `document` is unavailable.

### Internal Event State

The module keeps three private values:

| State | Meaning |
| --- | --- |
| `heldOpen` | The most recent open event captured before a listener was available, or `null`. |
| `holding` | Whether temporary capture listeners are installed. |
| `listening` | Number of currently registered chat listeners. |

The internal `holdOpen` and `stopHolding` functions provide the storage and listener management used by the public lifecycle functions.

## Integration Guidance

A typical integration follows this order:

1. Install intent detection around the page or application shell.
2. When the chat code may load after launchers, call `holdAskAiOpens()` before the launcher can dispatch an event.
3. Let a launcher dispatch a `CustomEvent` using one of the exported event names and its application-defined detail.
4. When chat mounts, call `chatListensForAskAiOpens()` and retain the returned cleanup function.
5. On chat unmount, invoke the cleanup function.
6. Mark every supported launcher and ask prompt with `data-ask-ai-trigger` so intent detection can preload the runtime.

```typescript
import {
  ASK_AI_OPEN_EVENT,
  ASK_AI_TRIGGER_ATTRIBUTE,
  chatListensForAskAiOpens,
  holdAskAiOpens,
  onAskAiIntent,
} from './ask-ai-events';

holdAskAiOpens();

const stopIntentTracking = onAskAiIntent(() => {
  // Start loading the chat runtime here.
});

const openChat = () => {
  window.dispatchEvent(
    new CustomEvent(ASK_AI_OPEN_EVENT, {
      detail: { source: 'mingo', prompt: 'Help with this device' },
    }),
  );
};

const stopListening = chatListensForAskAiOpens();

// The trigger element should expose ASK_AI_TRIGGER_ATTRIBUTE in the UI layer.
void ASK_AI_TRIGGER_ATTRIBUTE;

// Call stopListening() and stopIntentTracking() during teardown.
```

The example illustrates the contract, not a complete launcher or chat implementation. In production, registration and cleanup should follow the owning component's mount and unmount lifecycle.

## Behavioral Guarantees And Constraints

- **No lost early click:** An open dispatched while holding is active is retained until chat registers.
- **Latest event wins:** The single-slot buffer stores the latest captured event rather than a queue of all events.
- **Original event identity is preserved semantically:** Replay uses the original event type and detail, but creates a new `CustomEvent` instance.
- **Known event set is centralized:** Holding and stopping iterate over `ASK_AI_OPEN_EVENTS`, reducing the risk that one supported event is omitted.
- **Multiple listeners are supported:** The count prevents one chat instance from making the system appear idle while another is still listening.
- **Browser guards are included:** Holding avoids `window` access outside the browser, and intent tracking avoids `document` access outside the browser.
- **Cleanup is caller-owned:** The returned cleanup functions must be invoked by the lifecycle owner to prevent stale listeners and listener-count drift.
- **Payload validation is outside this module:** Event details are intentionally `unknown`, so the receiving chat boundary must validate and interpret them.

## Failure Modes And Troubleshooting

### Chat Does Not Receive A Launch Event

Check that holding was enabled before the launcher dispatched the event, that the launcher used one of the exported event names, and that the chat called `chatListensForAskAiOpens()` after loading. If no listener was registered and holding was not active, the browser event is not retained.

### Chat Loads On Every Page View

Use `onAskAiIntent()` to defer loading until pointer, focus, or touch reaches an element marked with `data-ask-ai-trigger`. Do not use the event holder as a substitute for intent detection; holding protects an early open but does not decide when the runtime should load.

### Intent Callback Runs Unexpectedly

Inspect the trigger attribute placement. Matching uses `closest`, so descendants of a marked element also count as intent. The callback also runs for each matching pointer, focus, or touch event; callers that require once-only behavior should make the supplied callback idempotent or unsubscribe after the first invocation.

### A Held Event Never Replays

Verify that the chat registration path is reached and that cleanup is not called prematurely. `chatListensForAskAiOpens()` clears the held event during registration, so diagnostics should check `askAiOpenIsHeld()` before registration rather than expecting the value to remain true afterward.

## Ownership And Dependency Context

Ask Ai Events is a utility under `components/chat/utils` of the `@flamingo-stack/openframe-frontend-core` artifact. The frontend application consumes that artifact at the pinned package URL recorded for this repository's dependency graph. The utility is therefore library-owned, while the application supplies the launcher, chat runtime, and event-detail semantics.

The module has no direct dependency on NATS, API clients, routing, storage, or UI components. Its only browser integration points are `window`, `document`, `CustomEvent`, `Event`, and `Element`.

## Summary

Ask Ai Events makes asynchronous chat startup behave like a synchronous user action. Launchers publish a small, stable event protocol; the holder protects an event that arrives before chat is ready; the listener registration replays it; and intent detection enables just-in-time loading. Keeping these responsibilities in one utility prevents launchers and chat runtimes from needing to know each other's loading order while preserving explicit ownership of payload interpretation and lifecycle cleanup.

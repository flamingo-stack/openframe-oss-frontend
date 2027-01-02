# Ui Reset On Page Hidden Hooks

The Ui Reset On Page Hidden Hooks module provides a single React hook for recovering transient pointer and hover state when a browser page becomes hidden or its window loses focus. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module contains one public component:

- `useResetOnPageHidden` — registers lifecycle listeners and invokes a caller-provided reset function when the page can no longer reliably deliver pointer cleanup events.

## Module Role

The Ui Reset On Page Hidden Hooks module is a small UI reliability boundary. Components such as marquee surfaces can enter a paused or "inside" state after `pointerenter`. Normally, `pointerleave` or `pointercancel` clears that state. Browser focus changes, tab switches, overlays, and interrupted pointer interactions can swallow those events, leaving the state stuck.

The hook centralizes the recovery signals:

- `window` `blur` invokes the reset immediately.
- `document` `visibilitychange` invokes the reset only when `document.visibilityState` is `hidden`.
- React effect cleanup removes both listeners.

The hook does not own the state being reset, schedule work, or return a value. The caller supplies all recovery behavior through the `reset` callback.

## Source And Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend repository consumes the package from the pinned prerelease reference recorded in the repository ecosystem metadata.

- [Source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-reset-on-page-hidden.ts)

## Architecture Overview

The hook sits between browser lifecycle events and component-owned transient UI state. It deliberately keeps the event wiring in one place so each marquee or hover-sensitive surface does not need to implement its own focus and visibility handling.

```mermaid
flowchart LR
    Browser["Browser lifecycle"] --> Blur["Window blur"]
    Browser --> Visibility["Document visibilitychange"]
    Blur --> Hook["useResetOnPageHidden"]
    Visibility --> Hook
    Hook --> Reset["Caller reset callback"]
    Reset --> Surface["Marquee or hover-sensitive surface"]
    Surface --> State["Transient hover or pause state"]
```

### Component Boundaries

| Boundary | Responsibility |
| --- | --- |
| Browser window | Emits `blur` when the page's window loses focus. |
| Browser document | Emits `visibilitychange` when page visibility changes. |
| `useResetOnPageHidden` | Filters visibility events, registers listeners, and owns cleanup. |
| Caller-provided `reset` | Clears the component's potentially stale transient state. |
| UI surface | Re-establishes its normal interaction state on the next real pointer event. |

## Public API

### `useResetOnPageHidden`

```typescript
function useResetOnPageHidden(reset: () => void): void
```

The hook accepts one argument:

- `reset` — a zero-argument callback that clears state which must not remain active after focus or visibility changes.

It returns `void`. Its effect is registration of browser event listeners for the lifetime of the mounted component.

## Event Processing

The two browser signals are intentionally handled differently. A window blur always calls `reset`, while a visibility transition calls it only for the hidden state. This avoids treating every visibility notification as a reset while still covering tab switches and page deactivation.

```mermaid
flowchart TD
    Start["Browser event arrives"] --> EventType{{"Event type?"}}
    EventType -->|"blur"| ResetBlur["Call reset"]
    EventType -->|"visibilitychange"| ReadState["Read document visibilityState"]
    ReadState --> Hidden{{"State is hidden?"}}
    Hidden -->|"yes"| ResetHidden["Call reset"]
    Hidden -->|"no"| Ignore["Do nothing"]
    ResetBlur --> Ready["Wait for the next browser event"]
    ResetHidden --> Ready
    Ignore --> Ready
```

### Window Blur

The `blur` listener covers focus loss even when the document does not report a visibility transition. This is important when another window is focused beside the current window. In that case, clearing a hover pause can allow a marquee to resume briefly beneath a stationary pointer, but the next `pointermove` or `pointerenter` can restore the expected interaction state.

### Document Visibility

The `visibilitychange` listener checks `document.visibilityState`. Only a transition to `hidden` calls `reset`; visible-state notifications are ignored. This makes the hook a recovery mechanism for leaving the page, rather than a general visibility-state observer.

## React Effect Lifecycle

The hook uses `useEffect` with `reset` as its only dependency.

```mermaid
sequenceDiagram
    participant Component as "Mounted component"
    participant React as "React effect"
    participant Window as "Window"
    participant Document as "Document"
    participant Reset as "Reset callback"

    Component->>React: "Run effect with reset"
    React->>Window: "Add blur listener"
    React->>Document: "Add visibilitychange listener"
    Window-->>Reset: "Invoke on blur"
    Document-->>Reset: "Invoke when visibilityState is hidden"
    Component->>React: "Unmount or reset identity changes"
    React->>Window: "Remove blur listener"
    React->>Document: "Remove visibilitychange listener"
```

When the callback identity changes, React cleans up the previous effect and attaches listeners for the new callback. Callers should provide a stable callback, normally by memoizing it with `useCallback`, to avoid unnecessary listener replacement and to make the intended reset behavior explicit.

## Integration Pattern

A component should own the state that needs recovery and pass a reset callback to the hook. The callback should be narrowly scoped and idempotent: resetting an already-cleared flag should be safe.

```tsx
import { useCallback, useState } from 'react';
import { useResetOnPageHidden } from '@flamingo-stack/openframe-frontend-core';

export function HoverSensitiveSurface() {
  const [isInside, setIsInside] = useState(false);

  const resetPointerState = useCallback(() => {
    setIsInside(false);
  }, []);

  useResetOnPageHidden(resetPointerState);

  return null;
}
```

The example illustrates the contract rather than a complete visual component. The hook does not replace pointer handlers; it repairs the state when browser lifecycle events prevent those handlers from completing normally.

## State Recovery Model

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Inside: "pointerenter"
    Inside --> Ready: "pointerleave or pointercancel"
    Inside --> Recovery: "blur or hidden visibility"
    Recovery --> Ready: "reset callback"
    Ready --> Inside: "next pointerenter"
```

The recovery path is intentionally one-way from the hook's perspective: it calls `reset`, but it does not synthesize a pointer event or decide how the surface should behave afterward. The surface remains responsible for re-arming hover behavior when a real pointer interaction occurs.

## Behavioral Guarantees

The implementation provides these guarantees:

1. A mounted hook listens for window focus loss.
2. A mounted hook listens for document visibility changes.
3. A `blur` event invokes the supplied callback once for that event.
4. A visibility event invokes the callback only while the document is hidden.
5. Cleanup removes both listeners when the effect is disposed.
6. Listener registration follows the current `reset` callback supplied to the effect.

The hook does not guarantee that every pointer event will be observed. Its purpose is to self-heal specifically when pointer cleanup is missed.

## Usage Guidance

### Keep The Reset Callback Stable

Use `useCallback` when the callback is created inside a component. An unstable callback causes the effect to remove and re-add both listeners whenever the component renders with a new function identity.

### Reset Only Transient State

The reset callback should clear interaction state such as hover, pause, drag, or an "inside" flag. It should not discard durable application data or trigger unrelated network operations unless that behavior is explicitly required by the caller.

### Make Reset Idempotent

Blur and visibility events can occur close together. The callback should tolerate repeated calls and produce the same safe state without throwing.

### Avoid Browser-Only Work Outside The Effect

The browser globals used by this hook are accessed inside the effect's event handlers and registration logic. Components should still call the hook from normal React component execution and should not add separate module-level access to `window` or `document` for the same behavior.

## Failure Modes And Tradeoffs

- **Missed pointer cleanup:** The primary failure mode is a stuck hover or pause flag. The hook clears that state on blur or page hiding.
- **Blur without hidden visibility:** A surface may resume briefly while the window is unfocused. This is accepted because `blur` catches cases where pointer leave is swallowed without a visibility transition.
- **Callback identity churn:** Recreating `reset` on every render causes listener churn. Stable callbacks avoid this.
- **Overly broad reset logic:** A reset callback that changes durable state can make focus changes destructive. Keep the callback limited to transient interaction state.
- **No automatic re-entry:** The hook does not call `pointerenter`, `pointermove`, or any component-specific handler. The next genuine pointer event must restore normal interaction behavior.

## Testing Considerations

Tests for a component using this hook should verify the observable contract rather than implementation details:

1. Mount the component with a reset callback.
2. Dispatch a window `blur` event and verify that transient state is cleared.
3. Dispatch `visibilitychange` while the document is hidden and verify that state is cleared.
4. Dispatch `visibilitychange` while the document is visible and verify that no reset occurs.
5. Unmount the component and verify that later events do not invoke the old callback.
6. Render with a new callback identity and verify that the active callback is the one invoked by subsequent events.

When testing visibility behavior, the test environment must provide a controllable `document.visibilityState` or an equivalent browser-document mock. The visibility handler reads the value at event time; it does not infer hidden state from the event object.

## Summary

The Ui Reset On Page Hidden Hooks module is a focused recovery primitive for browser lifecycle edge cases. `useResetOnPageHidden` centralizes `blur` and hidden-page handling, delegates state ownership to the caller, and removes its listeners through the React effect lifecycle. Its main consumers are hover-sensitive and marquee-style surfaces that must not remain permanently paused when pointer cleanup events are swallowed.

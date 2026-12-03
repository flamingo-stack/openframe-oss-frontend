# Hooks Ui Use Reset On Page Hidden

The Hooks Ui Use Reset On Page Hidden module provides a small React lifecycle hook for recovering transient pointer and hover state when a browser page becomes inactive. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this application through the pinned preview package version recorded in the repository ecosystem metadata.

The hook centralizes `blur` and `visibilitychange` handling so marquee and other hover-driven surfaces can clear state that would otherwise remain stuck after the browser swallows a pointer event.

## Purpose and Scope

Hooks Ui Use Reset On Page Hidden solves a specific browser interaction failure:

- A surface sets an `inside` or hover-paused flag when the pointer enters it.
- The tab loses focus, an overlay appears below the pointer, or a pointer interaction is interrupted.
- The browser does not deliver the expected `pointerleave` or `pointercancel` event.
- The flag remains `true`, leaving a marquee or similar interaction permanently paused.

The hook accepts a reset callback and invokes it when the window loses focus or when the document transitions to the hidden visibility state. The callback belongs to the consuming surface and is responsible for clearing its own state.

This module does not render UI, own hover state, manage animation timing, or persist data. It is an event-to-reset adapter.

## Library Ownership and Integration

The implementation is defined in the OpenFrame OSS Library rather than in this repository:

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Implementation:** `useResetOnPageHidden`
- **Source:** [OpenFrame OSS Library implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-reset-on-page-hidden.ts)
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The application uses the hook as part of the shared frontend-core behavior. The module tree identifies related consumers conceptually, including marquee and card-strip surfaces, but the supplied component does not include application call sites. Therefore, those surfaces should be treated as the intended integration context rather than as an exhaustive caller list.

## Architecture Overview

The hook sits between browser lifecycle events and a consumer-owned reset function. Its only stateful behavior is the effect registration and cleanup performed by React.

```mermaid
flowchart LR
    Browser["Browser lifecycle"] --> WindowBlur["Window blur"]
    Browser --> Visibility["Document visibilitychange"]
    WindowBlur --> Hook["useResetOnPageHidden"]
    Visibility --> Hook
    Hook --> Reset["Consumer reset callback"]
    Reset --> Surface["Hover or marquee surface"]
```

### Responsibilities

| Part | Responsibility |
| --- | --- |
| Browser window | Emits `blur` when the window loses focus. |
| Browser document | Emits `visibilitychange` when document visibility changes. |
| `useResetOnPageHidden` | Registers listeners, filters visibility events, invokes `reset`, and removes listeners. |
| Consumer reset callback | Clears the consumer's stuck transient state. |
| Surface | Re-arms normal hover or pointer behavior on the next real pointer event. |

## Public API

### `useResetOnPageHidden`

```typescript
useResetOnPageHidden(reset: () => void): void
```

| Parameter | Type | Description |
| --- | --- | --- |
| `reset` | `() => void` | Callback invoked when the window blurs or the document becomes hidden. It should clear only the transient state that must be self-healed. |

The hook returns `void`. It is intended to be called at the top level of a React function component or another custom hook.

### Callback Contract

The callback should be:

- **Safe to call repeatedly:** both events may occur during one focus transition.
- **Synchronous or locally bounded:** the hook does not await a promise or handle asynchronous work.
- **Focused on recovery:** it should clear hover, inside, pause, or similar transient state rather than perform unrelated navigation or data mutations.
- **Stable:** callers should memoize it with `useCallback` when its identity would otherwise change on every render.

A changing callback identity causes the effect to remove and reattach both listeners. That behavior is correct, but unnecessary listener churn can be avoided with a stable callback.

## Event Handling Flow

The implementation uses two browser signals because neither signal fully covers every failure mode.

```mermaid
flowchart TD
    Start["Component mounts"] --> Register["Register blur and visibilitychange listeners"]
    Register --> Active["Page is active"]
    Active --> Blur["Window blur event"]
    Blur --> ResetBlur["Invoke reset"]
    Active --> VisibilityEvent["Document visibilitychange event"]
    VisibilityEvent --> HiddenCheck{"Document is hidden?"}
    HiddenCheck -->|"Yes"| ResetHidden["Invoke reset"]
    HiddenCheck -->|"No"| Active
    ResetBlur --> Recover["Consumer clears transient state"]
    ResetHidden --> Recover
    Recover --> Reentry["Next pointer event re-arms interaction"]
    Active --> Unmount["Component unmounts"]
    Unmount --> Cleanup["Remove both listeners"]
```

### Window Blur

The hook attaches `reset` directly to the window's `blur` event. This catches focus loss even when the document does not report a visibility transition, such as when another window is focused beside the current window.

A blur can clear a hover pause while the pointer remains stationary over the unfocused window. This is an intentional trade-off: the next `pointermove` or `pointerenter` can establish the correct interaction state again.

### Document Visibility Change

The hook listens for `visibilitychange` on the document, then checks `document.visibilityState`. It calls `reset` only when the state is exactly `hidden`; visible-state transitions do not reset the consumer.

This filtering prevents an unrelated visibility event from clearing state while the page is visible.

## Component Interaction

Hooks Ui Use Reset On Page Hidden is deliberately surface-agnostic. A marquee, card strip, tooltip surface, or another interaction can supply its own reset operation.

```mermaid
sequenceDiagram
    participant Surface as Hover surface
    participant Hook as Reset hook
    participant Window as Browser window
    participant Document as Browser document

    Surface->>Hook: Mount with stable reset callback
    Hook->>Window: Add blur listener
    Hook->>Document: Add visibilitychange listener
    Window-->>Hook: blur
    Hook->>Surface: reset()
    Document-->>Hook: visibilitychange
    Hook->>Hook: Check visibilityState
    Hook->>Surface: reset when state is hidden
    Surface-->>Surface: Re-arm on next pointer event
    Surface->>Hook: Unmount
    Hook->>Window: Remove blur listener
    Hook->>Document: Remove visibilitychange listener
```

## Lifecycle and Cleanup

The hook uses one React effect with `reset` as its dependency:

1. On mount, the effect creates the visibility handler.
2. It registers `reset` for `window.blur`.
3. It registers the visibility handler for `document.visibilitychange`.
4. When either qualifying event occurs, the callback runs.
5. On unmount, the cleanup function removes both listeners.
6. If `reset` changes identity, React runs cleanup and registers listeners for the new callback.

The cleanup uses the same callback reference supplied during registration. This prevents listeners from surviving component unmounts and avoids duplicate handlers after callback changes.

## State Recovery Model

The hook does not maintain a separate state machine. Recovery is delegated to the consumer.

```mermaid
stateDiagram-v2
    [*] --> Normal
    Normal --> Hovered: pointer enters
    Hovered --> Paused: hover pauses animation
    Paused --> Normal: pointerleave or pointercancel
    Paused --> Normal: window blur or hidden page reset
    Normal --> Hovered: next pointerenter
```

The reset path is a self-healing path, not a replacement for ordinary pointer handling. Normal pointer events remain responsible for entering and leaving the interactive region.

## Usage Pattern

A consumer should define a stable reset callback and invoke the hook from the component that owns the transient interaction state.

```tsx
import { useCallback, useState } from 'react';
import { useResetOnPageHidden } from '@flamingo-stack/openframe-frontend-core';

function MarqueeSurface() {
  const [isInside, setIsInside] = useState(false);

  const resetInteraction = useCallback(() => {
    setIsInside(false);
  }, []);

  useResetOnPageHidden(resetInteraction);

  return (
    <div
      onPointerEnter={() => setIsInside(true)}
      onPointerLeave={() => setIsInside(false)}
    >
      {/* Surface content */}
    </div>
  );
}
```

The example shows the integration contract: the surface owns `isInside`, while the hook supplies lifecycle-based recovery. The reset callback should not be recreated unnecessarily because callback identity controls effect re-subscription.

## Failure Modes and Trade-Offs

### Swallowed Pointer Events

The primary failure mode is a missing `pointerleave` or `pointercancel` event. The hook addresses this by treating focus loss and page hiding as authoritative opportunities to clear transient state.

### Duplicate Reset Calls

A single browser transition can produce both `blur` and a hidden `visibilitychange`. The callback may therefore run more than once. Consumers should make reset idempotent; setting a boolean to `false` repeatedly is safe.

### Stationary Pointer After Blur

When the window blurs without becoming hidden, the reset may resume a marquee beneath a pointer that has not moved. The implementation accepts this edge case because `blur` is needed to catch focus-loss scenarios without a visibility transition. A later pointer movement or entry event restores the correct paused state.

### Unstable Callback Identity

An inline callback or a callback that captures changing values can cause listener teardown and re-registration on every render. This is not a correctness error, but it can add avoidable work and make event behavior harder to inspect. Prefer `useCallback` with the smallest correct dependency set.

### Server Rendering

The browser globals are accessed inside `useEffect`, so listener registration occurs after the component mounts in a browser. The hook itself does not perform event registration during render. Consumers should still use it only in client-capable React components because it is a browser interaction hook.

## Testing Guidance

Tests for a consumer of Hooks Ui Use Reset On Page Hidden should verify both event sources and lifecycle cleanup:

1. Render a component with a spy reset callback.
2. Dispatch `blur` on `window` and verify the callback runs.
3. Set the document visibility state to `hidden` in the test environment and dispatch `visibilitychange`; verify the callback runs.
4. Dispatch `visibilitychange` while the state is visible and verify that it does not reset.
5. Unmount the component, dispatch both events, and verify that no callback runs.
6. Rerender with a new callback and verify that the old callback is no longer invoked.
7. Verify repeated events are harmless when the reset operation is idempotent.

The exact browser visibility-state mocking approach depends on the test runner. Tests should focus on the observable contract rather than implementation details such as the internal handler name.

## Performance and Safety Considerations

- The hook installs two lightweight listeners per mounted consumer.
- It performs no polling, timers, network requests, or animation work.
- Visibility events are filtered before calling the consumer callback.
- Cleanup prevents listener leaks when surfaces unmount.
- Stable callbacks reduce re-registration overhead.
- Reset operations should remain local and inexpensive because they execute on browser lifecycle events.

## Maintenance Notes

When changing this module, preserve the following invariants:

- `blur` must continue to invoke the supplied reset callback.
- `visibilitychange` must invoke reset only for the hidden state.
- Both listeners must be removed during effect cleanup.
- Callback identity must remain the effect dependency so a new callback is not captured accidentally.
- The hook should remain independent of any particular marquee, card, or animation implementation.

For broader UI behavior, consult the owning surface's documentation and source. This document covers the shared lifecycle reset mechanism supplied by the OpenFrame OSS Library, not the rendering or animation implementation of each consumer.

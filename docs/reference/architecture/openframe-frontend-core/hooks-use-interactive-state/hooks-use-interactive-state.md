# Hooks Use Interactive State

The Hooks Use Interactive State module provides a small React hook for tracking the transient interaction state of an element. It combines pointer hover, keyboard or programmatic focus, pointer press, and explicit active state into one object that can be spread into a component's event props or read for conditional rendering.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The implementation is in the OpenFrame OSS Library source file [`use-interactive-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-interactive-state.ts).

## Purpose and Scope

Hooks Use Interactive State separates interaction tracking from presentation. Consumers can attach the returned `handlers` object to an interactive element, inspect the individual flags, or use the returned `state` snapshot for custom styling and behavior.

The hook currently tracks four state dimensions:

- `isHovered`: whether the element is inside the mouse-hover region.
- `isFocused`: whether the element has focus according to the attached focus events.
- `isPressed`: whether a mouse press is currently active according to mouse-down and mouse-up events.
- `isActive`: a caller-controlled state that is changed through `setActive`.

The returned styling helpers and loading or disabled setters preserve a broader interaction API shape, but they are intentionally inert in the current implementation.

## Module Architecture

The module contains one public state contract and one public hook. The hook owns React state, event callbacks, and an element ref. It does not perform network requests, access browser storage, or depend on application context.

```mermaid
flowchart TD
    Consumer["Interactive React Consumer"] --> Hook["useInteractiveState"]
    Hook --> State["InteractiveState"]
    Hook --> Handlers["Event Handlers"]
    Hook --> Active["setActive(active)"]
    Hook --> Ref["HTMLElement Ref"]
    Hook --> Helpers["Styling and Compatibility Helpers"]
```

### Public Components

| Component | Kind | Responsibility |
| --- | --- | --- |
| `InteractiveState` | TypeScript interface | Describes the four boolean interaction flags. |
| `useInteractiveState` | React hook | Creates state, exposes interaction handlers, and returns the compatibility API. |

## State Model

The initial state is deterministic: all four flags are `false`. Each event updates only its corresponding flag by applying a functional state update. This preserves the other flags when multiple interaction conditions overlap, such as an element that is both hovered and focused.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Hovered: mouse enter
    Hovered --> Idle: mouse leave
    Idle --> Focused: focus
    Focused --> Idle: blur
    Idle --> Pressed: mouse down
    Pressed --> Idle: mouse up
    Idle --> Active: setActive(true)
    Active --> Idle: setActive(false)
    Hovered --> HoveredFocused: focus
    HoveredFocused --> Hovered: blur
    Hovered --> HoveredPressed: mouse down
    HoveredPressed --> Hovered: mouse up
```

The diagram shows representative combinations rather than an exhaustive state machine. Because the implementation stores independent booleans, hover, focus, pressed, and active states can coexist in any valid combination.

## Event Flow

The hook creates memoized callbacks with `useCallback`. Each callback uses the previous state value, so an event changes one property without replacing the rest of the interaction snapshot.

```mermaid
sequenceDiagram
    participant Element as Interactive Element
    participant Hook as useInteractiveState
    participant React as React State
    participant Consumer as Consumer Render
    Element->>Hook: onMouseEnter, onFocus, or onMouseDown
    Hook->>React: Set one interaction flag to true
    React-->>Consumer: Re-render with updated state
    Element->>Hook: onMouseLeave, onBlur, or onMouseUp
    Hook->>React: Set one interaction flag to false
    React-->>Consumer: Re-render with updated state
    Consumer->>Hook: setActive(active)
    Hook->>React: Set isActive to requested value
    React-->>Consumer: Re-render with updated state
```

### Event-to-State Mapping

| Returned handler | State change |
| --- | --- |
| `onMouseEnter` | Sets `isHovered` to `true`. |
| `onMouseLeave` | Sets `isHovered` to `false`. |
| `onFocus` | Sets `isFocused` to `true`. |
| `onBlur` | Sets `isFocused` to `false`. |
| `onMouseDown` | Sets `isPressed` to `true`. |
| `onMouseUp` | Sets `isPressed` to `false`. |
| `onClick` | Performs no action. |
| `setActive(active)` | Sets `isActive` to the supplied boolean. |

The implementation does not add global listeners. In particular, pressed state is changed only by the returned mouse handlers, so consumers should attach those handlers to the element whose press state they want to represent.

## Returned API

`useInteractiveState()` returns the following object:

```typescript
interface UseInteractiveStateResult {
  isHovered: boolean;
  isFocused: boolean;
  isPressed: boolean;
  isActive: boolean;
  handlers: {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    onFocus: () => void;
    onBlur: () => void;
    onMouseDown: () => void;
    onMouseUp: () => void;
    onClick: () => void;
  };
  setActive: (active: boolean) => void;
  state: InteractiveState;
  getStateStyles: () => Record<string, never>;
  getStateClasses: () => string;
  ripplePosition: { x: number; y: number };
  setLoading: (loading: boolean) => void;
  setDisabled: (disabled: boolean) => void;
  ref: React.MutableRefObject<HTMLElement | null>;
}
```

The interface above documents the shape returned by the implementation. The source does not export a named `UseInteractiveStateResult` interface; the hook's return type is inferred by TypeScript.

### State Fields and Snapshot

The four top-level booleans mirror the fields in `state`. The `state` property is the complete `InteractiveState` object, which is useful when passing the interaction snapshot to another helper or component.

### Event Handlers

The `handlers` property contains the callbacks intended for event-prop composition. `onClick` is present for API compatibility but is an empty function and does not change state.

### Explicit Active State

`setActive` is the only state mutator exposed for a state dimension that is not derived from a mouse or focus event. It accepts a boolean and updates `isActive` without changing hover, focus, or pressed state.

### Ref

`ref` is initialized with `useRef<HTMLElement>(null)`. The current hook does not read from or assign the ref internally. It is returned so callers can retain a stable element reference as the interaction API evolves.

### Styling and Compatibility Members

The following members are placeholders in the current implementation:

- `getStateStyles()` always returns an empty object.
- `getStateClasses()` always returns an empty string.
- `ripplePosition` is always `{ x: 0, y: 0 }`.
- `setLoading()` ignores its argument.
- `setDisabled()` ignores its argument.

These members should not be interpreted as implemented loading, disabled, ripple, or automatic styling behavior.

## Typical Integration Pattern

A consumer can read the state and spread the handlers onto an interactive element. The following example reflects the hook's current API without assuming any additional styling implementation.

```tsx
import { useInteractiveState } from '@flamingo-stack/openframe-frontend-core';

export function InteractiveSurface() {
  const interaction = useInteractiveState();

  return (
    <button
      ref={interaction.ref}
      {...interaction.handlers}
      data-hovered={interaction.isHovered}
      data-focused={interaction.isFocused}
      data-pressed={interaction.isPressed}
      data-active={interaction.isActive}
      onClick={() => interaction.setActive(!interaction.isActive)}
    >
      Interactive surface
    </button>
  );
}
```

When composing handlers with an existing `onClick`, the consumer should account for the fact that assigning another `onClick` replaces the no-op callback. This is harmless because the hook's `onClick` currently has no behavior.

## Dependency and Runtime Boundaries

Hooks Use Interactive State has a narrow runtime boundary:

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend App"] --> Package["openframe-frontend-core Package"]
    Package --> Hook["Hooks Use Interactive State"]
    Hook --> React["React useState, useCallback, useRef"]
    Hook -.-> Browser["Element Events"]
```

- **Package ownership:** The hook comes from the OpenFrame OSS Library's `openframe-frontend-core` artifact.
- **Frontend consumption:** OpenFrame OSS Frontend consumes that artifact through its frontend application dependency graph.
- **Direct code dependency:** The implementation imports only `useState`, `useCallback`, and `useRef` from React.
- **Browser boundary:** Interaction changes occur when consumers attach the returned callbacks to DOM-compatible interactive elements.
- **No service boundary:** The hook has no API, GraphQL, NATS, storage, timer, or subscription behavior.

## Lifecycle and Update Semantics

1. The hook initializes one state object with all flags set to `false`.
2. React creates a stable element ref initialized to `null`.
3. React memoizes the event callbacks and `setActive`; these callbacks have no dependencies.
4. An attached event invokes a callback.
5. The callback applies a functional state update that changes one flag.
6. React re-renders the consumer with both the top-level flags and the `state` snapshot updated.

Because each update is functional, closely spaced events use the latest previous state rather than a stale render-local object. The hook does not synchronize state from the ref, infer active state from focus or press, or clean up external resources on unmount.

## Accessibility and Interaction Considerations

- Attach `onFocus` and `onBlur` to the focusable element whose focus state should be represented.
- The hook exposes focus state but does not itself add ARIA attributes, keyboard handlers, or focus management.
- `isPressed` represents the component's mouse-down to mouse-up event sequence; it is not a complete pointer or keyboard activation model.
- Disabled behavior is not enforced by `setDisabled`; consumers must prevent interaction separately when required.
- The hook does not automatically merge event handlers with handlers supplied elsewhere. Consumers should compose callbacks deliberately when needed.

## Testing Considerations

Tests for consumers of this module should verify the observable contract rather than implementation details:

- All state flags begin as `false`.
- Mouse enter and leave toggle only `isHovered`.
- Focus and blur toggle only `isFocused`.
- Mouse down and mouse up toggle only `isPressed`.
- `setActive(true)` and `setActive(false)` update only `isActive`.
- Overlapping states remain independent.
- `onClick`, `setLoading`, and `setDisabled` do not change the state in the current implementation.
- The compatibility helpers return their documented no-op values.

## Maintenance Notes

The module is deliberately small and API-oriented. Changes to the placeholder members should be treated as behavior changes because consumers may already depend on the returned object shape. If loading, disabled, ripple, or computed styling behavior is implemented later, update both the API documentation and the interaction tests to describe the new state transitions and side effects.

## Source Reference

- [OpenFrame OSS Library `use-interactive-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-interactive-state.ts)

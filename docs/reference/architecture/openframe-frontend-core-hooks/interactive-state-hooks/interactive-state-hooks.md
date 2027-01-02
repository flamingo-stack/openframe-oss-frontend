# Interactive State Hooks

The Interactive State Hooks module provides a small React hook for tracking common pointer and keyboard-focus states on an interactive element. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

The hook currently tracks hover, focus, mouse press, and application-controlled active state. It also returns a stable API shape containing event handlers, styling extension points, loading and disabled setters, a DOM ref, and ripple-position data. Several of those extension points are intentionally inert until their corresponding behavior is implemented.

## Module Scope

The module consists of two exported symbols from the library source file:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `InteractiveState` | TypeScript interface | Describes the four tracked interaction flags. |
| `useInteractiveState` | React hook | Owns interaction state and returns event handlers plus compatibility APIs. |

Source: [`use-interactive-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-interactive-state.ts)

## Architectural Position

Interactive State Hooks is a leaf-level UI behavior module. It does not perform network requests, access application context, or depend on domain data. Its only runtime dependency is React state and hook primitives. Components supply the returned handlers to an interactive element and use the resulting flags to choose presentation.

```mermaid
flowchart LR
    ReactRuntime["React Runtime"] --> Hook["useInteractiveState"]
    Hook --> InteractionState["Interactive State"]
    Hook --> EventHandlers["Event Handler Set"]
    Hook --> ExtensionApi["Styling and Compatibility API"]
    EventHandlers --> InteractiveElement["Interactive Element"]
    InteractionState --> ConsumerComponent["Consumer Component"]
    ExtensionApi --> ConsumerComponent
```

The module belongs to the `openframe-frontend-core` library rather than the application layer. This keeps interaction bookkeeping reusable across buttons, cards, links, menus, and other components without coupling those components to a specific domain feature.

## State Model

The `InteractiveState` interface contains four independent boolean flags:

| Property | Initial value | Updated by | Meaning |
| --- | ---: | --- | --- |
| `isHovered` | `false` | `onMouseEnter`, `onMouseLeave` | The pointer is currently over the bound element. |
| `isFocused` | `false` | `onFocus`, `onBlur` | The bound element currently has focus. |
| `isPressed` | `false` | `onMouseDown`, `onMouseUp` | The pointer is in a mouse-button press interval for the element. |
| `isActive` | `false` | `setActive(boolean)` | An externally controlled active or selected presentation state. |

The flags are updated independently using functional state updates. Consequently, changing one flag preserves the current values of the other three flags.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Hovered: mouse enter
    Hovered --> Idle: mouse leave
    Idle --> Focused: focus
    Focused --> Idle: blur
    Idle --> Pressed: mouse down
    Hovered --> Pressed: mouse down
    Pressed --> Hovered: mouse up while hovered
    Pressed --> Idle: mouse up after leaving
    Idle --> Active: setActive(true)
    Hovered --> Active: setActive(true)
    Focused --> Active: setActive(true)
    Pressed --> Active: setActive(true)
    Active --> Idle: setActive(false)
```

The state flags are not mutually exclusive. For example, an element can be hovered and focused at the same time, or focused and pressed during a pointer interaction.

## Hook Return Contract

`useInteractiveState` returns a composite object with direct state flags, a nested state object, event handlers, explicit state controls, and reserved presentation values.

| Return member | Shape | Behavior |
| --- | --- | --- |
| `isHovered` | `boolean` | Current hover flag. |
| `isFocused` | `boolean` | Current focus flag. |
| `isPressed` | `boolean` | Current mouse-press flag. |
| `isActive` | `boolean` | Current externally controlled active flag. |
| `state` | `InteractiveState` | The same four flags grouped as one object. |
| `handlers` | Object | React-compatible mouse and focus callbacks, plus a no-op click callback. |
| `setActive` | `(active: boolean) => void` | Updates `isActive`. |
| `getStateStyles` | `() => {}` | Reserved styling API; currently returns an empty object. |
| `getStateClasses` | `() => string` | Reserved class-name API; currently returns an empty string. |
| `ripplePosition` | `{ x: number; y: number }` | Reserved ripple API; currently always `{ x: 0, y: 0 }`. |
| `setLoading` | `(loading: boolean) => void` | Compatibility no-op. The argument is deliberately unused. |
| `setDisabled` | `(disabled: boolean) => void` | Compatibility no-op. The argument is deliberately unused. |
| `ref` | `RefObject<HTMLElement>` | Ref initialized with `null`; it is returned for consumers that need a compatible element-ref slot. |

The direct flags and `state` are redundant by design: consumers can use whichever access pattern best fits their component API. The nested handlers object allows the complete event set to be spread onto a compatible element.

## Event Handling

The hook creates memoized callbacks with `useCallback`. Each callback updates only its associated flag through `setState`:

- `onMouseEnter` sets `isHovered` to `true`.
- `onMouseLeave` sets `isHovered` to `false`.
- `onFocus` sets `isFocused` to `true`.
- `onBlur` sets `isFocused` to `false`.
- `onMouseDown` sets `isPressed` to `true`.
- `onMouseUp` sets `isPressed` to `false`.
- `setActive` sets `isActive` to the supplied boolean.
- `onClick` is present but intentionally does nothing.

```mermaid
sequenceDiagram
    participant User as User
    participant Element as Interactive Element
    participant Handlers as Hook Handlers
    participant HookState as Hook State
    participant Component as Consumer Component

    User->>Element: Pointer or focus interaction
    Element->>Handlers: Invoke matching callback
    Handlers->>HookState: Functional state update
    HookState-->>Component: Render with updated flags
    Component-->>Element: Apply component presentation
```

Because `onClick` is a no-op, click semantics remain the responsibility of the consuming component. The hook observes the interaction states that are currently implemented but does not execute application actions.

## Interaction Data Flow

The normal flow is unidirectional: the element emits browser events, the hook stores derived interaction flags, and the component reads those flags during render.

```mermaid
flowchart TD
    BrowserEvent["Browser Pointer or Focus Event"] --> HandlerLookup["handlers Event Callback"]
    HandlerLookup --> FunctionalUpdate["Functional State Update"]
    FunctionalUpdate --> StateFlags["InteractiveState Flags"]
    StateFlags --> ComponentRender["Consumer Component Render"]
    ComponentRender --> VisualTreatment["Component Visual Treatment"]
    ActiveInput["Application Active Input"] --> SetActive["setActive(active)"]
    SetActive --> FunctionalUpdate
```

The hook does not directly mutate the DOM or calculate CSS. It exposes enough information for a consumer to implement those decisions while keeping rendering and styling outside the hook.

## Implementation Details

### State Initialization

The hook initializes all four flags to `false`. There is no option object, initial-state argument, or external store. Every hook instance therefore starts from the same neutral interaction state.

### Stable Callback Identity

The event callbacks and `setActive` are created with empty dependency arrays. They do not close over mutable values, so their identities remain stable between renders. This is useful when the returned handlers are passed to memoized child components or used in dependency arrays.

### Functional Updates

Each state transition uses the previous state:

```typescript
setState(previous => ({
  ...previous,
  isHovered: true,
}));
```

This pattern prevents one event update from overwriting unrelated flags when multiple interaction transitions occur close together.

### Ref Behavior

The hook creates a ref with `useRef<HTMLElement>(null)` and returns it as `ref`. The current implementation does not read the referenced element. It is therefore a forward-compatible API slot rather than an active measurement or event-registration mechanism.

### Reserved APIs

`getStateStyles`, `getStateClasses`, and `ripplePosition` establish an anticipated presentation contract but do not currently derive values from state. Likewise, `setLoading` and `setDisabled` intentionally ignore their arguments. Consumers must not assume that calling these methods changes the returned state or presentation values in the current implementation.

## Component Integration Pattern

A component can combine the hook's handlers and state flags with its own rendering logic. The following example demonstrates the intended integration shape without assuming a particular component library:

```tsx
import { useInteractiveState } from '@flamingo-stack/openframe-frontend-core';

export function InteractiveCard() {
  const interaction = useInteractiveState();

  return (
    <article
      ref={interaction.ref}
      {...interaction.handlers}
      data-hovered={interaction.isHovered}
      data-focused={interaction.isFocused}
      data-pressed={interaction.isPressed}
      data-active={interaction.isActive}
    >
      Card content
    </article>
  );
}
```

In production code, a consumer should also preserve the element's own event behavior when composing handlers. For example, if a component already has an `onMouseDown` callback, it should invoke both the hook handler and the component callback rather than silently replacing one with the other.

## Lifecycle and Process Flow

Each hook instance follows this lifecycle:

```mermaid
flowchart TD
    Mount["Component Mounts"] --> Initialize["Initialize Four Flags"]
    Initialize --> ReturnApi["Return State and Handlers"]
    ReturnApi --> AwaitEvent["Await Browser Event or Active Input"]
    AwaitEvent --> UpdateState["Update One Flag"]
    UpdateState --> Rerender["React Re-renders Consumer"]
    Rerender --> AwaitEvent
    Unmount["Component Unmounts"] --> Dispose["Hook Instance Is Discarded"]
```

There are no effects, subscriptions, timers, asynchronous operations, or cleanup callbacks in the current implementation. Unmounting simply discards the hook instance and its local state.

## Dependencies and Boundaries

The module has a narrow dependency boundary:

| Dependency or boundary | Role |
| --- | --- |
| React `useState` | Stores the four interaction flags. |
| React `useCallback` | Provides stable event and active-state callbacks. |
| React `useRef` | Provides the returned element ref slot. |
| Consumer component | Binds handlers and interprets flags for presentation. |
| Browser event system | Supplies mouse and focus events through React event props. |

The hook does not depend on NATS, GraphQL, platform configuration, authentication, routing, local storage, or application-specific entities. It is therefore appropriate for low-level reusable UI behavior and can be used independently of the broader OpenFrame data and messaging layers.

## Current Limitations

- Press tracking is based on `onMouseDown` and `onMouseUp`; it does not expose keyboard press state or pointer-capture handling.
- `onClick` is supplied only to preserve the returned handler shape and does not perform an action.
- Loading and disabled state setters are no-ops and do not add flags to `InteractiveState`.
- State-style helpers return placeholders rather than computed styles or class names.
- Ripple coordinates are fixed at zero and are not calculated from pointer coordinates.
- The returned ref is not read by the hook, so it does not currently support measurement, focus management, or DOM event registration.
- The hook has no options for custom event behavior, initial state, or controlled state synchronization.

These limitations are part of the current contract. A future implementation that adds behavior should preserve existing return members where possible because consumers may rely on the stable API shape.

## Testing Considerations

Tests for this module should focus on observable contract behavior:

1. A new hook instance exposes four `false` flags.
2. Mouse-enter and mouse-leave transitions update only `isHovered`.
3. Focus and blur transitions update only `isFocused`.
4. Mouse-down and mouse-up transitions update only `isPressed`.
5. `setActive(true)` and `setActive(false)` update only `isActive`.
6. The grouped `state` object reflects the direct flags after each transition.
7. `getStateStyles`, `getStateClasses`, and `ripplePosition` retain their current placeholder values.
8. `setLoading` and `setDisabled` do not change the current state.
9. The returned handlers and `setActive` remain stable across rerenders.
10. The returned ref is initialized with a null current value.

Tests should avoid asserting behavior that is not implemented, such as ripple calculations, disabled-state enforcement, keyboard press tracking, or automatic class generation.

## Summary

Interactive State Hooks is a focused interaction-state primitive from OpenFrame Frontend Core. It centralizes hover, focus, mouse-press, and externally controlled active-state tracking, returning stable handlers and a forward-compatible presentation API. The hook deliberately leaves rendering, click actions, loading behavior, disabled behavior, and ripple effects to consumers or future implementations.

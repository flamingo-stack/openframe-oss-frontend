# Hooks Ui Use Window Size

The Hooks Ui Use Window Size module provides a React hook for observing the browser viewport dimensions. It reads the current `window.innerWidth` and `window.innerHeight`, updates the returned value when the browser emits a `resize` event, and avoids state updates when the dimensions have not actually changed.

The module is implemented in the OpenFrame Frontend Core library and is consumed at runtime by applications in the OpenFrame OSS Frontend repository. Its source is [`use-window-size.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-window-size.ts).

## Module Scope

The module contains one public component:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `useWindowSize` | React hook | Returns the browser window width and height and keeps them synchronized with resize events. |

The module has no child modules in the supplied module tree. It is part of the user-interface hook group in OpenFrame Frontend Core.

## Architecture Overview

`useWindowSize` is a small adapter between the browser's external window object and React state. React owns the observable state returned to consumers, while the browser owns the source dimensions and resize event.

```mermaid
flowchart LR
    Browser["Browser Window"] -->|"innerWidth and innerHeight"| Hook["useWindowSize Hook"]
    Browser -->|"resize event"| Handler["Resize Handler"]
    Handler -->|"Compare dimensions"| State["React State"]
    State -->|"Updated width and height"| Consumer["React Consumer"]
    Hook -->|"Register and remove listener"| Browser
```

The implementation uses React's `useState` for the dimensions and `useLayoutEffect` for the initial read, event subscription, and cleanup. The effect has an empty dependency array, so each hook instance establishes one subscription for its mounted lifetime.

## Component Relationships

The module has four logical responsibilities, all contained in the `useWindowSize` implementation:

1. **State initialization** — starts with a width and height of `0`.
2. **External-system synchronization** — reads dimensions from `window` after the component mounts.
3. **Event handling** — responds to browser `resize` events.
4. **Lifecycle cleanup** — removes the exact listener when the component unmounts.

```mermaid
flowchart TD
    Init["Initialize state to width 0 and height 0"] --> Effect["Run layout effect after mount"]
    Effect --> Read["Read window dimensions"]
    Read --> Compare["Compare with previous state"]
    Compare -->|"Changed"| Update["Store new dimensions"]
    Compare -->|"Unchanged"| Keep["Keep previous state object"]
    Update --> Render["Notify hook consumers"]
    Keep --> Wait["Wait for the next resize event"]
    Render --> Wait
    Wait --> Event["Browser emits resize"]
    Event --> Read
    Effect --> Subscribe["Add resize listener"]
    Subscribe --> Cleanup["Remove listener on unmount"]
```

## `useWindowSize` API

### Signature

The hook takes no arguments and returns an object with numeric `width` and `height` properties.

```typescript
const { width, height } = useWindowSize()
```

| Property | Type | Initial value | Meaning |
| --- | --- | --- | --- |
| `width` | `number` | `0` | Current value of `window.innerWidth` after synchronization. |
| `height` | `number` | `0` | Current value of `window.innerHeight` after synchronization. |

The supplied implementation does not expose a configuration object, breakpoint labels, throttling option, callback, or manual refresh function. Consumers that need those behaviors must compose this hook with their own presentation or scheduling logic.

## Initialization And Synchronization

The state is initialized to `{ width: 0, height: 0 }`. Inside `useLayoutEffect`, the implementation defines `handleResize`, invokes it immediately, and then registers it with the browser window.

This ordering gives the hook two useful properties:

- The first browser-side synchronization happens immediately during the layout-effect phase.
- Subsequent changes are driven by the browser's `resize` event rather than by polling.

```mermaid
sequenceDiagram
    participant Consumer as React Consumer
    participant Hook as useWindowSize
    participant Window as Browser Window
    Consumer->>Hook: Mount hook
    Hook->>Window: Read innerWidth and innerHeight
    Window-->>Hook: Current dimensions
    Hook->>Hook: Compare with current state
    Hook->>Window: Add resize listener
    Window-->>Hook: Emit resize event
    Hook->>Window: Read dimensions again
    Window-->>Hook: New dimensions
    Hook-->>Consumer: Return updated dimensions
    Consumer->>Hook: Unmount hook
    Hook->>Window: Remove resize listener
```

## Resize Handling And Identity Bailout

The resize handler uses a functional state update. It compares the previous `width` and `height` with the current browser values:

- If both values match, it returns the existing state object.
- If either value differs, it creates a new object containing the current dimensions.

Returning the existing object is an intentional identity bailout. Browsers can emit resize events for changes that do not produce a different width and height, including some mobile browser chrome or orientation-lock scenarios. Avoiding a new object prevents unnecessary React re-renders for every consumer of the hook.

```typescript
setWindowSize(previous =>
  previous.width === window.innerWidth &&
  previous.height === window.innerHeight
    ? previous
    : { width: window.innerWidth, height: window.innerHeight },
)
```

The hook therefore has the following state transition behavior:

| Event | Previous state | Browser dimensions | Result |
| --- | --- | --- | --- |
| Initial render | No browser read yet | Not read yet | `{ width: 0, height: 0 }` |
| Initial effect read | Zero or prior values | Different dimensions | New dimensions object |
| Resize with changed dimensions | Existing dimensions | Different dimensions | New dimensions object and consumer update |
| Resize with identical dimensions | Existing dimensions | Same dimensions | Existing state object and no state change |

## Lifecycle And Cleanup

Each mounted hook instance registers one `resize` listener on `window`. The cleanup function removes that listener when the component unmounts.

This prevents an unmounted component from retaining a browser event subscription and ensures that repeated mounting and unmounting does not accumulate listeners. The cleanup uses the same `handleResize` function reference that was passed to `addEventListener`.

```mermaid
stateDiagram-v2
    [*] --> Unmounted
    Unmounted --> Mounted: Hook mounts
    Mounted --> Synchronized: Initial dimension read
    Synchronized --> Listening: Resize listener registered
    Listening --> Listening: Resize event handled
    Listening --> Unmounted: Cleanup removes listener
    Unmounted --> [*]
```

## Rendering And Runtime Considerations

### Initial Zero Values

Before the layout effect synchronizes with the browser, the returned dimensions are zero. Consumers should treat zero as the hook's initial state rather than assuming it represents the actual viewport.

This is especially relevant when a consumer uses the dimensions to calculate layout, choose a rendering mode, or measure a panel. A consumer can guard calculations until a positive dimension is available when that distinction matters.

### Browser Requirement

The effect reads from `window`, so the browser-specific work occurs in the effect rather than during the initial state initializer. This keeps the initial state free of a direct `window` read and gives server-rendered or non-browser execution a deterministic initial value.

The hook is intended for client-side React usage. Consumers should still ensure that any logic depending on actual dimensions can tolerate the initial zero values during hydration or the first render.

### Layout Effect Timing

`useLayoutEffect` is used instead of `useEffect`, allowing the initial browser read to occur in the layout-effect phase. This is appropriate when a consumer needs dimensions available as early as possible for layout-dependent rendering. The hook itself does not measure a DOM element; it measures only the browser window's viewport dimensions.

## Data Flow

The module's data flow is one-way from the browser to React consumers:

```mermaid
flowchart TD
    Source["window.innerWidth and window.innerHeight"] --> Read["handleResize reads viewport"]
    Event["window resize event"] --> Read
    Read --> Compare["Functional state comparison"]
    Compare -->|"Values differ"| NewState["Create dimensions object"]
    Compare -->|"Values match"| ExistingState["Return previous state object"]
    NewState --> React["React schedules consumer update"]
    ExistingState --> NoUpdate["No dimension state change"]
```

There is no network request, persistence layer, timer, or application-store integration in the supplied implementation. The only external dependency at runtime is the browser window event API, and the only library dependency visible in the file is React's `useLayoutEffect` and `useState`.

## Usage Guidance

Use the hook when a component needs the current viewport width and height, such as:

- Selecting a mobile or desktop presentation mode.
- Adjusting a viewport-dependent layout.
- Calculating available space for a full-window surface.
- Recomputing a visual arrangement after browser resizing.

A typical consumer reads the returned object during render:

```tsx
import { useWindowSize } from '@flamingo-stack/openframe-frontend-core'

export function ResponsiveSurface() {
  const { width, height } = useWindowSize()
  const isCompact = width > 0 && width < 768

  return isCompact
    ? <CompactLayout width={width} height={height} />
    : <WideLayout width={width} height={height} />
}
```

The component names in this example, `CompactLayout` and `WideLayout`, are illustrative consumer components; they are not part of the Hooks Ui Use Window Size module.

## Performance Characteristics

The implementation is intentionally minimal:

- One state object is maintained per mounted hook instance.
- One resize listener is registered per mounted hook instance.
- No polling loop or timer is used.
- Unchanged dimensions reuse the existing state object.
- Changed dimensions cause one state update for the event that observes the change.

If many independent components need the same viewport state, application-level composition may be preferable to mounting a separate listener in every component. The supplied module does not provide a shared provider or subscription registry, so that optimization belongs to the consuming application.

## Testing Considerations

Tests for consumers or for the library implementation should cover:

1. The initial return value is `{ width: 0, height: 0 }` before synchronization.
2. The first effect read reflects mocked `window.innerWidth` and `window.innerHeight`.
3. A resize event updates width when only width changes.
4. A resize event updates height when only height changes.
5. A resize event with identical dimensions does not produce a new state value.
6. The listener is removed when the component unmounts.
7. Repeated mount and unmount cycles do not leave stale listeners.

When testing in a non-browser environment, provide a window mock with `innerWidth`, `innerHeight`, `addEventListener`, and `removeEventListener`. The tests should also verify that cleanup uses the same handler registered during setup.

## Dependencies And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The OpenFrame OSS Frontend application consumes that artifact at the pinned package reference recorded for the repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The source ownership boundary is therefore:

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"Publishes useWindowSize"| Artifact["openframe-frontend-core artifact"]
    Artifact -->|"Consumed by application"| Frontend["OpenFrame OSS Frontend"]
    HookSource["use-window-size.ts"] -->|"Defines"| Library
```

The source file is maintained in the OpenFrame OSS Library repository, while the hook's runtime behavior is available to applications that consume the frontend-core artifact.

## Limitations And Non-Goals

The hook does not:

- Return CSS breakpoint names or semantic viewport categories.
- Observe an individual element's size.
- Debounce, throttle, or batch resize events.
- Read device-pixel ratio, orientation, visual viewport offsets, or safe-area insets.
- Persist dimensions between sessions.
- Provide a setter for overriding the measured dimensions.

For those requirements, consumers need a different browser API or an additional composition layer. The hook's contract is limited to the numeric layout viewport dimensions exposed by `window.innerWidth` and `window.innerHeight`.

## Summary

Hooks Ui Use Window Size is a focused browser-to-React synchronization hook. It initializes predictable dimensions, reads the actual window size during layout-effect setup, subscribes to resize events, reuses state when dimensions are unchanged, and removes its listener during cleanup. Its small contract makes it suitable as a low-level primitive for responsive layout behavior throughout applications that consume OpenFrame Frontend Core.

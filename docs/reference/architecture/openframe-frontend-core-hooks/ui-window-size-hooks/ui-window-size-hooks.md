# Ui Window Size Hooks

The Ui Window Size Hooks module provides a single React hook, `useWindowSize`, for reading the browser window's current viewport dimensions and keeping them synchronized with browser resize events. It belongs to the OpenFrame frontend core library and is consumed at runtime by applications in this repository.

The implementation is intentionally small: it performs an initial measurement, subscribes to the browser's `resize` event, suppresses updates when dimensions have not changed, and removes the subscription when the component using the hook unmounts.

## Module Overview

### Purpose

`useWindowSize` exposes the current `window.innerWidth` and `window.innerHeight` as React state. It is useful for components whose behavior or layout depends on the viewport, including responsive panels, dialogs, navigation surfaces, and other browser-bound UI.

The hook is defined in the OpenFrame OSS Library rather than in this repository:

- [use-window-size.ts source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-window-size.ts)
- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed by: applications under this repository's `apps/web`

### Public API

| API | Kind | Result |
| --- | --- | --- |
| `useWindowSize` | React hook | An object containing `width` and `height`, both numeric viewport dimensions in CSS pixels |

The hook accepts no arguments. Its returned object has this shape:

```typescript
type WindowSize = {
  width: number;
  height: number;
};
```

The initial render returns zero dimensions. The browser dimensions are read after the layout effect runs, at which point the hook updates its state with the current viewport size.

## Architecture

The module has one public component and relies on three browser and React mechanisms:

1. React state stores the last observed dimensions.
2. A layout effect performs the first read and installs the browser subscription.
3. The browser `resize` event triggers a guarded state update.

```mermaid
flowchart TD
    Consumer["React Consumer"] --> Hook["useWindowSize Hook"]
    Hook --> State["React State: width and height"]
    Hook --> Effect["Layout Effect"]
    Effect --> InitialRead["Initial window measurement"]
    Effect --> Listener["Browser resize listener"]
    Listener --> Guard["Compare previous and current dimensions"]
    Guard --> State
    Effect --> Cleanup["Unmount cleanup"]
    Cleanup --> Remove["Remove resize listener"]
```

### Runtime Ownership

The hook is part of the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. This repository's web applications assemble and run the library code; the hook itself does not communicate with a server, NATS, GraphQL, or persistent storage.

Its only external runtime dependency is the browser's `window` object. React supplies `useState` and `useLayoutEffect`.

## Lifecycle and Data Flow

The hook's lifecycle begins with a render and ends when the consuming component unmounts.

```mermaid
sequenceDiagram
    participant Consumer as React Consumer
    participant Hook as useWindowSize
    participant Browser as Browser Window
    participant React as React State

    Consumer->>Hook: Call hook during render
    Hook->>React: Initialize width and height to zero
    Hook-->>Consumer: Return current state
    Hook->>Browser: Read innerWidth and innerHeight
    Browser-->>Hook: Return current dimensions
    Hook->>React: Store initial dimensions
    Hook->>Browser: Add resize listener
    Browser->>Hook: Emit resize event
    Hook->>Browser: Read innerWidth and innerHeight
    Browser-->>Hook: Return current dimensions
    Hook->>React: Update only when dimensions differ
    React-->>Consumer: Re-render with current dimensions
    Consumer->>Hook: Unmount
    Hook->>Browser: Remove resize listener
```

### Initial Measurement

The state initializer uses `{ width: 0, height: 0 }`. The implementation does not access `window` during state initialization or during the render phase. Instead, the layout effect calls its resize handler immediately after the component is committed, allowing the handler to read the browser dimensions and replace the zero-value state.

This gives consumers a deterministic initial state while keeping the browser-specific read inside the effect lifecycle.

### Resize Subscription

The effect registers one `resize` event listener on `window`. The listener reads:

- `window.innerWidth` for `width`
- `window.innerHeight` for `height`

The listener remains active for the lifetime of the mounted consumer. The effect has an empty dependency array, so the subscription is established once per mount and cleaned up once on unmount.

### Update Guard

The state update uses the previous state to compare both dimensions with the latest browser values. If both values are unchanged, React state retains the existing object. If either value differs, the hook stores a new object with the latest dimensions.

```mermaid
flowchart TD
    Resize["Browser resize event"] --> Read["Read innerWidth and innerHeight"]
    Read --> Compare{{"Both dimensions unchanged?"}}
    Compare -->|"Yes"| Retain["Retain previous state object"]
    Compare -->|"No"| Replace["Store new width and height object"]
    Retain --> NoRender["Avoid an unnecessary consumer update"]
    Replace --> Render["Consumer can render with new dimensions"]
```

The guard is important because browsers can emit resize events for changes that do not produce a new pair of dimensions. Retaining the previous state object avoids notifying every consumer for those events.

## Component Interaction

The interaction model is intentionally local to the browser and the React component tree.

```mermaid
flowchart LR
    Browser["Browser Window"] -->|"resize event"| Handler["Resize Handler"]
    Handler -->|"read viewport dimensions"| WindowState["Window Size State"]
    WindowState -->|"width and height"| Consumer["Consuming Component"]
    Consumer -->|"unmount"| Cleanup["Effect Cleanup"]
    Cleanup -->|"remove listener"| Browser
```

There is no shared global store. Each mounted consumer owns its hook state and its event listener. If several components call `useWindowSize`, each hook instance maintains its own state and subscription lifecycle.

## Process Flows

### Mount Flow

1. A component calls `useWindowSize` during render.
2. The hook initializes its local state to zero width and height.
3. The component receives the initial state.
4. The layout effect runs after the component is committed.
5. The effect invokes the resize handler immediately.
6. The handler reads the current browser dimensions.
7. The hook updates state if the dimensions differ from the initial zero values.
8. The effect registers the `resize` listener.

### Resize Flow

1. The browser emits a `resize` event.
2. The handler reads `window.innerWidth` and `window.innerHeight`.
3. The handler compares the readings with the previous state.
4. The hook retains the previous object when both dimensions are equal.
5. The hook stores a new object when either dimension changes.
6. React re-renders the consumer only for the state change.

### Unmount Flow

1. React invokes the effect cleanup when the consumer unmounts.
2. Cleanup removes the exact `resize` handler registered by the effect.
3. Future browser resize events no longer update that hook instance.

## Usage Pattern

A component can read the returned dimensions and use them in normal render logic. The hook requires no configuration.

```tsx
import { useWindowSize } from '@flamingo-stack/openframe-frontend-core';

export function ResponsivePanel() {
  const { width, height } = useWindowSize();
  const isCompact = width < 768;

  return (
    <section>
      <p>Viewport: {width} x {height}</p>
      {isCompact ? <p>Compact layout</p> : <p>Expanded layout</p>}
    </section>
  );
}
```

When using the hook in layout decisions, consumers should account for the initial zero dimensions and render transitions caused by the first browser measurement. The hook reports viewport dimensions, not the dimensions of a particular element or application panel.

## Correctness and Performance Considerations

### Listener Cleanup

The cleanup function passes the same `handleResize` function reference to `removeEventListener` that was passed to `addEventListener`. This prevents the listener from remaining attached after unmount and avoids updates targeting an unmounted consumer.

### Referential Stability of Unchanged State

For same-dimension resize events, the updater returns the previous state object. This preserves object identity and avoids an unnecessary state transition. Consumers that destructure `width` and `height` still observe the same values, while React avoids work caused solely by an event with no dimensional change.

### Browser Dependency

The browser `window` object is accessed by the effect's handler, not by the initial state initializer. The hook is therefore designed for browser runtime usage. Consumers should avoid treating the initial `{ width: 0, height: 0 }` result as the measured viewport and should allow the effect-driven measurement to complete before making assumptions about the viewport.

### Viewport Versus Element Size

`useWindowSize` measures the browser viewport through `window.innerWidth` and `window.innerHeight`. It does not observe a component's rendered box. Element-specific responsive behavior should use an element measurement strategy instead of this hook.

## Testing and Maintenance Guidance

Tests or consumers that exercise this module should verify the following behavior:

- The initial state is `{ width: 0, height: 0 }` before the effect measurement is applied.
- The first effect measurement reflects the current `window.innerWidth` and `window.innerHeight`.
- A resize with a changed width updates the returned width.
- A resize with a changed height updates the returned height.
- A resize with unchanged dimensions does not replace the state object.
- The listener is removed when the consuming component unmounts.
- Multiple mounted consumers do not share mutable state accidentally.

When modifying the hook, preserve the event-listener cleanup and the equality guard unless the intended behavior explicitly changes. Changes to the initial state or measurement timing can affect responsive rendering and any component that uses zero dimensions as a sentinel.

## Boundaries and Dependencies

```mermaid
flowchart TD
    React["React useState and useLayoutEffect"] --> Hook["useWindowSize"]
    Browser["Browser window API"] --> Hook
    Hook --> Frontend["OpenFrame frontend consumers"]
    Hook -.-> Network["No network dependency"]
    Hook -.-> Storage["No persistence dependency"]
```

The module has these operational boundaries:

- **Input:** browser resize notifications and the current window dimensions.
- **State:** local React state per hook instance.
- **Output:** a `{ width, height }` object for the consuming component.
- **Side effects:** one browser event-listener subscription per mounted hook instance.
- **Excluded concerns:** server requests, authentication, data caching, URL state, and persistent storage.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library:

- [OpenFrame OSS Library implementation of useWindowSize](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-window-size.ts)

# Drag Effect

The Drag Effect module provides a small browser utility for making native HTML drag operations begin with a `move` effect instead of briefly appearing as a copy operation. It installs a `dragstart` listener on a supplied `HTMLElement`, sets the event's `DataTransfer.effectAllowed` value to `move`, and returns a cleanup function that removes the listener.

The utility belongs to the OpenFrame frontend core library and is consumed by applications in this repository through that library. Its implementation is maintained in [`drag-effect.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/drag-effect.ts).

## Purpose

Browsers choose the initial drag cursor from the drag data transfer state. When `effectAllowed` has not been initialized, the browser can treat the drag as allowing all effects and start with a copy-style `dropEffect`. That can produce a one-frame green plus cursor before a later `dragover` event updates the effect.

`holdMoveDragEffect` establishes the intended operation during the only event in which `effectAllowed` can be written reliably: the native `dragstart` event. This keeps the initial visual state aligned with a move interaction from the first frame.

The module addresses the initial drag effect only. It does not determine whether a destination accepts a drop, move items in application state, or replace drop-target behavior such as `preventUnhandled`.

## Architecture Overview

The module is intentionally a thin adapter around the browser's native drag-and-drop API. The application provides an element, the utility manages one listener, and the browser owns the resulting drag cursor and transfer state.

```mermaid
flowchart LR
    App["OpenFrame Application"] -->|"HTMLElement"| Helper["holdMoveDragEffect"]
    Helper -->|"register dragstart listener"| Element["Draggable Element"]
    Element -->|"native DragEvent"| Handler["onDragStart Handler"]
    Handler -->|"set effectAllowed to move"| Transfer["DataTransfer"]
    Transfer -->|"initial drag effect"| Browser["Browser Drag Cursor"]
```

## Core API

### `holdMoveDragEffect`

**Signature**

```typescript
function holdMoveDragEffect(element: HTMLElement): () => void
```

**Input**

- `element`: The DOM element whose native `dragstart` events should begin with a move effect.

**Return value**

- A zero-argument cleanup function. Calling it removes the exact listener installed by the utility.

**Behavior**

1. Creates a `dragstart` handler.
2. Reads `event.dataTransfer` from the native `DragEvent`.
3. Sets `effectAllowed` to `move` when a `DataTransfer` object is available.
4. Registers the handler on `element`.
5. Returns a function that unregisters the handler.

## Drag Lifecycle

The helper affects the beginning of the browser-managed drag lifecycle. It does not prevent the event, inspect the dragged payload, or handle subsequent `dragover` and `drop` events.

```mermaid
sequenceDiagram
    participant App as "Application"
    participant Element as "Draggable Element"
    participant Helper as "Drag Effect Helper"
    participant Browser as "Browser"
    participant Transfer as "DataTransfer"

    App->>Helper: "holdMoveDragEffect(element)"
    Helper->>Element: "addEventListener(dragstart, handler)"
    Helper-->>App: "cleanup function"
    Browser->>Element: "dispatch dragstart"
    Element->>Helper: "invoke handler"
    Helper->>Transfer: "effectAllowed = move"
    Transfer-->>Browser: "initial allowed effect is move"
    Browser-->>Element: "render move drag feedback"
    App->>Helper: "cleanup() when no longer needed"
    Helper->>Element: "removeEventListener(dragstart, handler)"
```

## Implementation Details

### Listener Registration

The listener is attached directly with `element.addEventListener('dragstart', onDragStart)`. This makes the utility independent of a particular drag-and-drop framework and ensures it receives the raw native event.

The returned cleanup closure references the same `onDragStart` function object used during registration. Consequently, `removeEventListener` can remove the listener without affecting other `dragstart` listeners on the element.

### Data Transfer Guard

The handler checks whether `event.dataTransfer` exists before writing to it. Although native drag events generally provide a transfer object, the guard makes the function safe for environments or test doubles that dispatch a `DragEvent` without one.

When the value is absent, the handler performs no action and does not throw.

### Why the Raw Event Is Required

The drag effect must be assigned during `dragstart`. The module therefore uses a native event listener rather than a higher-level drag callback. The higher-level callbacks used by the surrounding drag behavior do not expose the native event needed to write `effectAllowed` at the required point in the lifecycle.

### Effect Scope

The helper sets `effectAllowed`, which describes the operations permitted by the source drag. It does not set `dropEffect` on individual targets. Target-side behavior can still influence the final operation during later drag events, but the initial source-side state is explicitly `move`.

## Usage Pattern

Attach the helper to the element that starts the native drag and retain the cleanup function for the element's lifecycle. In a component, setup and teardown should occur together so listeners do not accumulate across mounts.

```typescript
const cleanupDragEffect = holdMoveDragEffect(draggableElement);

// Keep the cleanup function until the draggable element is disposed.
cleanupDragEffect();
```

A component framework should call the setup logic after the element exists and invoke the returned cleanup function when the element is removed or the relevant behavior is disabled.

## State And Data Flow

```mermaid
flowchart TD
    Start["Drag begins"] --> Event["Browser dispatches dragstart"]
    Event --> Read["Read event.dataTransfer"]
    Read --> Present{{"DataTransfer available?"}}
    Present -->|"Yes"| Set["Set effectAllowed to move"]
    Present -->|"No"| Skip["Skip without throwing"]
    Set --> Cursor["Browser starts move-compatible feedback"]
    Skip --> Continue["Browser continues native handling"]
    Cursor --> Continue
```

The utility has no application state, asynchronous work, network activity, or persistence. Its only side effect is the temporary listener registration and the `effectAllowed` assignment during a drag start.

## Integration Boundaries

### Browser Boundary

The implementation depends on browser DOM types and native drag-and-drop behavior:

- `HTMLElement` supplies `addEventListener` and `removeEventListener`.
- `DragEvent` supplies the native `dragstart` event shape.
- `DataTransfer.effectAllowed` receives the `move` value.

Code that invokes the utility must therefore provide a real element or a compatible test double with the required event-listener methods.

### Drag Framework Boundary

The helper complements, rather than replaces, the surrounding drag framework. It establishes the source's initial allowed effect. Drop-target acceptance, target feedback, movement persistence, and ordering updates remain responsibilities of the application's drag-and-drop integration.

### Package Boundary

The implementation is supplied by the OpenFrame frontend core library dependency used by this repository. The source file is external to the application repository, so changes to this behavior should be reviewed in the library and then consumed through the pinned frontend-core package version.

## Testing And Verification Guidance

Tests for consumers or the library should verify the observable contract:

1. Register the helper against an element double.
2. Capture the `dragstart` listener.
3. Invoke it with a transfer object.
4. Confirm that `effectAllowed` becomes `move`.
5. Invoke the cleanup function.
6. Confirm that the listener is removed.
7. Invoke the handler with no transfer object and confirm that it does not throw.

The important visual regression is the absence of the initial copy-style cursor frame. Tests that run in a DOM environment can verify the transfer assignment directly; browser-level testing can additionally verify the rendered drag feedback.

## Operational Characteristics

- **Complexity:** Listener registration, cleanup, and event handling are constant-time operations.
- **Memory:** The element retains one handler while the utility is active. Calling the returned cleanup function releases that listener reference.
- **Concurrency:** The function is synchronous and does not coordinate multiple drags or elements.
- **Failure behavior:** A missing `dataTransfer` is ignored. Errors from the host element's event APIs are not intercepted.
- **Idempotency:** Calling the cleanup function repeatedly is safe under standard DOM event-listener semantics, but setup should still be performed once per intended element lifecycle.

## Design Constraints

- `effectAllowed` must be assigned during `dragstart`; setting it later is too late to control the first drag frame.
- The utility does not call `preventDefault`, so it does not alter whether the browser permits the drag.
- The utility does not mutate the dragged data payload.
- The utility does not guarantee that every destination accepts a move. Destination logic still governs later drag behavior.

## Summary

Drag Effect is a focused browser utility for eliminating the transient copy cursor at the start of native drags. By setting `DataTransfer.effectAllowed` to `move` inside a raw `dragstart` listener, it aligns the initial browser feedback with move-oriented interactions while leaving drop-target policy and application state management to the surrounding drag-and-drop system. Its cleanup return value makes the listener lifecycle explicit and suitable for component-based applications.

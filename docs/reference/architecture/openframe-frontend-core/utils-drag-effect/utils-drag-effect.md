# Utils Drag Effect

The Utils Drag Effect module provides a small browser utility for controlling the initial native drag operation. Its `holdMoveDragEffect` helper attaches a `dragstart` listener to an HTML element and sets the drag data transfer object's `effectAllowed` value to `move`.

The utility belongs to the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by applications in OpenFrame OSS Frontend. It addresses the first frame of a drag operation, before a drag-and-drop framework has an opportunity to process a `dragover` event.

## Purpose And Scope

A browser may initially present a copy-style drag cursor when `effectAllowed` has not been initialized. For draggable elements that represent movable items, that transient cursor is misleading: it suggests copying even though the intended operation is moving.

Utils Drag Effect establishes the intended operation during the native `dragstart` event itself. It does not determine whether a later drop is valid, select a destination, or implement list reordering. Those concerns remain with the surrounding drag-and-drop implementation.

The module contains one exported function:

| Component | Responsibility |
| --- | --- |
| `holdMoveDragEffect` | Set the initial native drag operation to `move` and return a cleanup function. |

## Architecture Overview

The utility sits between an application-owned draggable element and the browser's native drag-and-drop event system. It is framework-agnostic at the point of use and does not require a callback from the drag-and-drop library that manages the rest of the interaction.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame frontend core library"]
    Core --> Utility["Utils Drag Effect"]
    Utility --> Element["Draggable HTML element"]
    Element --> Browser["Browser drag event system"]
    Browser --> Transfer["DataTransfer effectAllowed"]
```

### Runtime Dependencies

- **Application layer:** Supplies the `HTMLElement` whose drag behavior should be adjusted.
- **OpenFrame frontend core:** Publishes `holdMoveDragEffect` as part of the shared utility library.
- **Browser platform:** Provides `DragEvent`, `DataTransfer`, and native event listener registration.
- **Drag-and-drop framework:** May manage later drag phases, but the utility is intentionally independent of framework callbacks because the required property must be changed during `dragstart`.

The utility has no network, storage, React, or application-state dependency. Its only side effect is adding and later removing one event listener on the supplied element.

## Component Details

### `holdMoveDragEffect`

**Signature:**

```typescript
function holdMoveDragEffect(element: HTMLElement): () => void
```

**Behavior:**

1. Creates an internal `dragstart` event handler.
2. Reads `event.dataTransfer` from the native `DragEvent`.
3. If a `DataTransfer` object is present, assigns `move` to `effectAllowed`.
4. Registers the handler on `element`.
5. Returns a zero-argument cleanup function that removes the same handler.

The null check around `dataTransfer` makes the helper safe when a browser or test environment dispatches a `DragEvent` without an associated transfer object. In that case, the event is not modified and no exception is raised.

## Drag Lifecycle

The important timing constraint is that `effectAllowed` must be written during the `dragstart` event. The helper therefore uses a raw native listener rather than waiting for a higher-level drag callback.

```mermaid
sequenceDiagram
    participant Caller as "Application code"
    participant Element as "Draggable element"
    participant Browser as "Browser"
    participant Transfer as "DataTransfer"
    Caller->>Element: "Register holdMoveDragEffect"
    Caller-->>Caller: "Keep returned cleanup function"
    Browser->>Element: "Dispatch dragstart"
    Element->>Transfer: "Set effectAllowed to move"
    Transfer-->>Browser: "Initial operation is move"
    Browser-->>Browser: "Render move-compatible drag feedback"
    Caller->>Element: "Invoke cleanup when no longer needed"
    Element-->>Element: "Remove dragstart listener"
```

## Native Drag Effects

Two related concepts control the visual and behavioral interpretation of a native drag:

- **`effectAllowed`:** Declares which operation the source permits. Utils Drag Effect sets this to `move` at drag start.
- **`dropEffect`:** Represents the operation selected for the current drag-over location. A drop target or browser interaction can influence this later in the drag lifecycle.

Utils Drag Effect handles only the source-side initial declaration. It does not replace drop-target handling. A separate drop-target mechanism must still decide whether the current location accepts the item and whether the eventual move should be committed.

This separation is important because a source can start as a move while a destination still rejects the drop. The utility does not bypass validation or force a successful drop.

## Process Flow

```mermaid
flowchart TD
    Start["Drag begins"] --> Event["Browser dispatches dragstart"]
    Event --> Listener["Utils Drag Effect listener runs"]
    Listener --> TransferCheck{"DataTransfer available?"}
    TransferCheck -->|"Yes"| SetMove["Set effectAllowed to move"]
    TransferCheck -->|"No"| Continue["Leave event unchanged"]
    SetMove --> Continue
    Continue --> DragOver["Browser continues drag lifecycle"]
    DragOver --> Target["Drop-target logic handles later dragover and drop"]
```

## Integration Pattern

Call the helper with the element that starts the native drag, and retain the returned cleanup function for the element's teardown lifecycle.

```typescript
const cleanupMoveEffect = holdMoveDragEffect(draggableElement);

// When the element is removed or drag behavior is disabled:
cleanupMoveEffect();
```

The helper does not make an element draggable by itself. The caller must still configure the element and its surrounding drag-and-drop behavior through the applicable browser or framework APIs.

### Integration Considerations

- Register the helper on the actual drag source, not only on a drop container.
- Invoke the cleanup function when the source is disposed or no longer participates in dragging.
- Do not assume that setting `effectAllowed` validates a destination.
- Continue to implement drop-target behavior separately, including acceptance and persistence of the move.
- Avoid repeatedly registering listeners during updates without cleaning up the previous registration.

## Error And Edge-Case Behavior

| Situation | Result |
| --- | --- |
| A normal native drag starts | `effectAllowed` becomes `move` before later drag phases. |
| `dataTransfer` is absent | The handler does nothing and the drag event continues. |
| Cleanup is called | The registered `dragstart` handler is removed from the element. |
| The drop target rejects the item | The utility does not override the target's decision. |
| The source is reused | The same helper can be registered again, provided prior registrations are cleaned up. |

## Testing Guidance

Tests for Utils Drag Effect should focus on the native event contract and listener lifecycle:

1. Create an element and register `holdMoveDragEffect`.
2. Dispatch a `dragstart` event with a `DataTransfer` double or browser-supported transfer object.
3. Verify that `effectAllowed` is set to `move`.
4. Dispatch a `dragstart` event without `dataTransfer` and verify that no exception is thrown.
5. Invoke the returned cleanup function.
6. Dispatch another event and verify that the removed listener no longer changes the transfer object.

A test double should model only the browser behavior needed by the helper. It should not assert that a drop succeeds, because destination acceptance is outside this module's responsibility.

## Performance And Resource Management

The helper performs constant-time setup and cleanup and does constant-time work for each `dragstart` event. It does not allocate application data, perform DOM queries, or schedule asynchronous work.

The returned cleanup function is part of the resource-management contract. Using it prevents stale listeners and avoids changing drag behavior after the source element has been repurposed or removed.

## Source And Ownership

The implementation is defined in the shared OpenFrame frontend core library:

- [Source: `drag-effect.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/drag-effect.ts)

The OpenFrame OSS Frontend application consumes the published frontend-core artifact rather than defining this utility locally. The dependency is pinned through the repository's package configuration to the OpenFrame OSS Library preview package recorded for the application.

## Design Summary

Utils Drag Effect is intentionally narrow:

- It removes the one-frame copy-cursor ambiguity at drag start.
- It writes the source operation at the only lifecycle point where the required browser property can be set reliably.
- It leaves destination validation and later drag behavior to the surrounding drag-and-drop implementation.
- It exposes explicit cleanup so callers can align listener lifetime with element lifetime.

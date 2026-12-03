# Item Interaction And Accessibility

## Overview

The Item Interaction And Accessibility module provides the interaction layer for sortable-list rows in the OpenFrame frontend core library. It combines pointer-based dragging, keyboard reordering, touch-friendly move controls, focus management, and accessible announcements supplied by the surrounding sortable-list implementation.

The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in the OpenFrame frontend repository. Its implementation is in the OpenFrame OSS Library, rather than in this application repository.

Source files:

- [`use-sortable-item.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/use-sortable-item.ts)
- [`sortable-drag-handle.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-drag-handle.tsx)
- [`sortable-move-buttons.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-move-buttons.tsx)

## Responsibilities

The module has three closely related responsibilities:

1. **Register a sortable row** through `useSortableItem`, including its draggable root element and drag handle.
2. **Provide a consistent desktop and keyboard grip** through `SortableDragHandle`.
3. **Provide an explicit touch and narrow-viewport alternative** through `SortableMoveButtons` when drag and drop is disabled.

The row itself remains responsible for rendering its content, knowing its index, and choosing between the drag handle and move buttons. The surrounding sortable-list context owns ordering, disabled state, drag type, item discovery, and the final reorder callback.

## Architecture Overview

```mermaid
flowchart LR
    Context["Sortable List Context"] --> Hook["useSortableItem"]
    Hook --> Root["Sortable Row Root"]
    Hook --> HandleProps["Drag Handle Props"]
    HandleProps --> Grip["SortableDragHandle"]
    Hook --> Gate["dragAndDropEnabled"]
    Gate -->|"true"| Grip
    Gate -->|"false"| Buttons["SortableMoveButtons"]
    Grip --> Reorder["List reorder"]
    Buttons --> Reorder
    Hook -->|"drop or arrow move"| Reorder
    Reorder --> Live["List live region"]
```

`useSortableItem` is the behavioral boundary. It receives list state from context and returns bindings for the row and its interaction control. The two visual controls share the same reorder path, so keyboard, pointer, and touch operations produce the same list-level result.

## Component Relationships

### `useSortableItem`

`useSortableItem` returns the `SortableItem` contract:

| Property | Purpose |
| --- | --- |
| `itemRef` | Callback ref for the row element that moves during sorting. |
| `dragHandleProps` | Callback ref and keyboard handler that must be spread onto the grip. |
| `isDragging` | Indicates whether the row is currently being dragged. |
| `dragAndDropEnabled` | Indicates whether the drag handle should be rendered instead of move buttons. |

The hook reads the following values from the sortable-list context:

- `dragType`, used as the draggable item's initial data type.
- `disabled`, which makes both drag and keyboard interactions inert and disables move buttons.
- `dragAndDropEnabled`, which gates registration and selects the interaction mode.
- `reorder`, the shared operation for changing item positions.
- `readItems`, which returns the current row elements for keyboard movement.

The hook deliberately uses callback refs and state for the row and handle. Registration waits until both elements have been rendered, preventing a draggable from being registered without its grip.

### `SortableDragHandle`

`SortableDragHandle` is the standard grip for pointer and keyboard sorting. It renders the shared library `Button` with:

- A transparent, small icon-button presentation.
- A drag icon supplied by the library icon set.
- `touch-none` to prevent a touch gesture from becoming page scrolling while the drag interaction is active.
- An accessible label in the form `Drag <label> to reorder`, or `Drag to reorder` when no label is supplied.
- The complete `dragHandleProps` object, including the callback ref and arrow-key handler.

The entire binding object must be spread onto the button. Separating the properties or omitting either binding breaks registration or keyboard movement.

### `SortableMoveButtons`

`SortableMoveButtons` is the explicit alternative for touch and narrow viewports. It renders a joined up/down button pair and receives the row's current `index` and the list `count` from its caller.

The buttons:

- Call the sortable-list context's `reorder` function directly.
- Disable the up button for the first row.
- Disable the down button for the last row.
- Also disable both controls when the list context is disabled.
- Use labels such as `Move On Hold up` and `Move On Hold down` when a row label is supplied.
- Move focus to the still-useful button when the pressed button becomes disabled at an end of the list.

## Interaction Modes

```mermaid
flowchart TD
    Start["Render sortable row"] --> Enabled{{"Drag and drop enabled?"}}
    Enabled -->|"yes"| Register["Register row and grip"]
    Enabled -->|"no"| Touch["Render move buttons"]
    Register --> Pointer["Pointer drag from grip"]
    Register --> Keyboard["Arrow Up or Arrow Down on grip"]
    Touch --> ButtonMove["Activate up or down button"]
    Pointer --> Reorder["Call list reorder"]
    Keyboard --> Reorder
    ButtonMove --> Reorder
    Reorder --> Announce["List updates position and announces result"]
```

### Pointer Dragging

When the row and grip exist and the interaction is not inert, `useSortableItem` combines two drag behaviors:

1. `holdMoveDragEffect(item)` marks the interaction as a move operation, avoiding a copy-style cursor on the first frame.
2. `draggable` registers the row as the draggable element while limiting drag initiation to the grip.

The draggable data contains the context-provided `dragType`. Native drag preview rendering is disabled so the sortable-list implementation can control the moving item presentation. `isDragging` becomes `true` on drag start and returns to `false` after drop.

Because only the grip starts a drag, users can select text and click ordinary controls inside the row without accidentally initiating a sort.

### Keyboard Reordering

Pragmatic drag and drop does not provide keyboard dragging by itself, so the hook attaches keyboard behavior to the grip:

- `ArrowUp` requests a move one position toward the start of the list.
- `ArrowDown` requests a move one position toward the end of the list.
- Other keys do nothing.
- Movement is ignored when the item is inert or already at the relevant list boundary.
- A handled arrow key is prevented from performing its normal browser action.

The hook locates the current row by finding the nearest element marked with the private sortable-item attribute. It then obtains the row's current position from `readItems`, calculates the destination, and calls `reorder(from, to)`.

After the list rerenders, the hook schedules focus back onto the grip. This allows a user to press an arrow key repeatedly without losing the interaction target.

### Touch and Narrow Viewports

When `dragAndDropEnabled` is `false`, the hook does not register a draggable and its keyboard path is also inert. The caller should render `SortableMoveButtons` instead. This avoids relying on long-press gestures or HTML drag events on touch devices, where dragging can conflict with scrolling and browser context menus.

The move buttons use the same `reorder` callback as pointer drops and keyboard moves. This keeps the ordering behavior and list-level accessibility announcements consistent across input types.

## Accessibility Behavior

The module treats accessibility as part of the interaction model rather than as a separate presentation concern.

### Naming

Consumers can pass a row label to both interaction controls. The resulting labels identify the row and the intended action, allowing assistive-technology users to distinguish controls in a list of similar rows.

### Keyboard Access

The drag grip is a button and carries an explicit `onKeyDown` handler. Arrow-key movement is discrete: one key press moves one position. There is no lift-and-place mode that could leave a user in an ambiguous drag state.

The move-button fallback provides ordinary button activation, which is suitable for touch, keyboard, and assistive-technology input.

### Focus Continuity

Focus is preserved after keyboard reorder operations. For move buttons, focus changes to the opposite button when the activated button reaches an end boundary and becomes disabled. These transitions prevent focus from landing on a disabled control or disappearing from the row.

### State And Feedback

`isDragging` allows a row to expose its active drag state visually. The shared `reorder` path delegates position feedback to the sortable-list implementation, including its live region. Consequently, pointer drops, grip arrow keys, and move-button activation use the same announcement mechanism.

## Data And Event Flow

```mermaid
sequenceDiagram
    participant User
    participant Control
    participant Hook as useSortableItem
    participant List as Sortable List
    participant Live as Live Region

    User->>Control: Drag, press arrow, or activate move button
    Control->>Hook: Provide row and interaction event
    Hook->>List: Calculate or receive from/to positions
    List->>List: Update ordering
    List->>Live: Announce the new position
    List-->>Control: Rerender row controls
    Control-->>User: Preserve or restore useful focus
```

For pointer operations, the drag adapter invokes the list's drop handling after the drag lifecycle. For keyboard and button operations, the control calls `reorder` directly. The module does not own persistence; the list consumer decides how its `onReorder` behavior stores or submits the new order.

## Inertness And Boundaries

The hook computes an `inert` state from `disabled || !dragAndDropEnabled`.

| Condition | Drag registration | Grip arrow keys | Move buttons |
| --- | --- | --- | --- |
| Enabled and not disabled | Registered | Active | Usually not rendered |
| Drag and drop disabled | Not registered | Inert | Rendered as fallback |
| List disabled | Not registered | Inert | Rendered but disabled |
| First row | Registered if enabled | Up movement ignored | Up button disabled |
| Last row | Registered if enabled | Down movement ignored | Down button disabled |

The distinction between `dragAndDropEnabled` and `disabled` is important. The former selects the interaction mechanism, while the latter is the consumer's authoritative lock that also prevents explicit move buttons from changing order.

## Integration Contract

A sortable row should follow this integration pattern:

1. Call `useSortableItem` inside the row.
2. Attach `itemRef` to the root element that represents the moving row.
3. When `dragAndDropEnabled` is `true`, render `SortableDragHandle` with the returned `dragHandleProps`.
4. Otherwise, render `SortableMoveButtons` with the row's `index`, list `count`, and optional accessible `label`.
5. Use the returned `isDragging` value to style the row during an active pointer drag.

The hook's item marker is applied by `itemRef`; consumers should not recreate or manually synchronize a row identifier in the DOM. The list discovers the real row elements through this marker, which avoids identity mismatches during hydration.

## Design Constraints And Maintenance Notes

- Keep the grip binding intact. The callback ref and keyboard handler are a single contract between the hook and the grip.
- Preserve the shared `reorder` path. Adding a separate mutation path for touch or keyboard input would risk inconsistent callbacks and announcements.
- Keep boundary checks in both the hook and move buttons. The hook protects keyboard movement, while the buttons expose the disabled state before activation.
- Do not register drag behavior before both the row and grip have mounted.
- Preserve focus restoration after reorder. It is essential for repeated keyboard movement.
- Keep the touch fallback explicit. Long-press drag behavior is intentionally avoided because it competes with scrolling and browser gestures.
- Treat `dragType` as list-context data. The item does not invent or persist its own drag type.

## Dependency Summary

The module depends on the sortable-list context and shared frontend-core utilities:

| Dependency | Role |
| --- | --- |
| `@atlaskit/pragmatic-drag-and-drop` | Registers the draggable row and composes drag behaviors. |
| `holdMoveDragEffect` | Ensures the operation is represented as a move interaction. |
| Sortable-list context | Supplies disabled state, input mode, item discovery, drag type, and reorder behavior. |
| Shared `Button` | Provides consistent button semantics, sizing, focus styling, and disabled behavior. |
| Shared icons | Supplies the drag, up-arrow, and down-arrow visuals. |
| Sortable-list live region | Announces reorder results through the list-level implementation. |

## Runtime Placement

The module belongs to the `features-sortable-list` area of the OpenFrame frontend core library. It is a leaf interaction module under the sortable-list slot and list-orchestration hierarchy. The application repository consumes the published frontend-core package rather than defining these components locally.

The dependency is pinned in the application ecosystem to `@flamingo-stack/openframe-frontend-core` preview version `0.0.977`. The module itself does not expose an application route, network endpoint, or persistence API.

## Summary

Item Interaction And Accessibility gives every sortable row a predictable, inclusive interaction surface. Pointer users drag from a dedicated grip, keyboard users move one position at a time with arrow keys, and touch users receive explicit up/down controls. All paths converge on the sortable-list reorder operation, preserve focus where needed, and participate in the list's shared accessibility feedback.

# List Orchestration

The List Orchestration module provides an accessible, vertical sortable-list primitive for React applications. It coordinates pointer dragging, keyboard or button-triggered moves exposed by child sortable-item consumers, responsive input-mode behavior, live announcements, auto-scrolling, and animated reordering.

The module is implemented in the OpenFrame frontend core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. Its primary source is [`sortable-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-list.tsx).

## Purpose And Scope

List Orchestration owns the behavior shared by a reorderable, single-column list:

- Provides a `SortableList` container and a context for sortable child items.
- Accepts a consumer-owned `onReorder` callback rather than mutating application data itself.
- Distinguishes drags belonging to this list from unrelated drags on the page.
- Uses geometry to select a destination slot without making each row a drop target.
- Keeps the list layout stable while dragging by moving elements with transforms.
- Animates the committed DOM reorder using a First-Last-Invert-Play sequence.
- Disables drag registration on touch or narrow viewports through `useDragAndDropEnabled`.
- Exposes a polite, screen-reader-only announcement after a move.

The module is intentionally focused on one vertical list. It does not implement board-style movement between columns, persistence, server synchronization, or the application state that owns the ordered records.

## Architecture Overview

The container coordinates the drag-and-drop adapter, slot geometry, child-item context, and the consumer callback. The application remains responsible for applying the `from` and `to` indexes to its data.

```mermaid
flowchart TD
    Consumer["Application State And onReorder"] --> List["SortableList"]
    List --> Context["SortableList Context"]
    Context --> Items["Sortable Child Items"]
    List --> Adapter["Pragmatic Drag And Drop Adapter"]
    List --> Geometry["Slot Geometry"]
    List --> Scroll["Ancestor Auto Scroll"]
    List --> Announce["Polite Live Announcement"]
    Adapter --> Geometry
    Geometry --> Adapter
    Adapter --> List
    List --> Consumer
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `SortableList` | Owns list registration, drag lifecycle, reorder dispatch, animation state, and the provider element. |
| `SortableListProps` | Defines the public configuration: `onReorder`, optional item labels, `disabled`, `className`, and children. |
| `useSortableListContext` | Gives sortable child consumers access to the list identity, disabled state, input-mode capability, reorder function, and registered-item lookup. |
| Slot geometry helpers | Measure item positions, resolve the closest destination slot, and calculate the displacement of neighboring rows. |
| Drag-and-drop adapter | Registers the list as a drop target and monitors matching element drags. |
| Auto-scroll helpers | Scroll the page, a layout region, or an overflowing list while the pointer approaches an edge. |

## Public API

### `SortableList`

`SortableList` accepts these properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `onReorder` | `(from: number, to: number) => void` | Required | Called once after a successful drop or a keyboard move. It is not called continuously during dragging. |
| `getItemLabel` | `(index: number) => string \| undefined` | Not set | Supplies the item name used in the live-region announcement. |
| `disabled` | `boolean` | `false` | Disables the list, including drag registration and move-button behavior exposed through the context. |
| `className` | `string` | Not set | Class name applied to the list container. |
| `children` | `ReactNode` | Required | Sortable item content. |

The callback receives indexes, not item identifiers. Consumers should use those indexes to update their own ordered collection and should preserve stable item identity when rendering the resulting list.

### `useSortableListContext`

The hook returns a context value containing:

| Value | Type | Description |
| --- | --- | --- |
| `dragType` | `string` | Stable, list-specific drag identity generated with React `useId`. |
| `disabled` | `boolean` | Mirrors the container's `disabled` property. |
| `dragAndDropEnabled` | `boolean` | Indicates whether drag input is available for the current device or viewport. |
| `reorder` | `(from: number, to: number) => void` | Announces and dispatches a move. No callback is dispatched when the indexes are equal. |
| `readItems` | `() => HTMLElement[]` | Returns registered sortable elements in DOM order. |

The hook must run beneath a `SortableList` provider. Otherwise it throws an error explaining that the sortable item must be inside a list.

## Drag Lifecycle

A drag is registered only when the list is enabled and `dragAndDropEnabled` is true. The list uses one drop target for the whole container; slot selection is calculated from measured geometry rather than from row-level drop targets.

```mermaid
sequenceDiagram
    participant Pointer as "Pointer"
    participant Adapter as "Drag Adapter"
    participant List as "SortableList"
    participant Geometry as "Slot Geometry"
    participant App as "Application State"

    Pointer->>Adapter: "Start drag on sortable item"
    Adapter->>List: "onDragStart"
    List->>Geometry: "Measure tops, bottoms, height, and step"
    Geometry-->>List: "DragSlots"
    Pointer->>Adapter: "Move vertically"
    Adapter->>List: "onDrag"
    List->>Geometry: "Resolve closest destination slot"
    Geometry-->>List: "Destination index"
    List->>List: "Transform dragged and displaced items"
    Pointer->>Adapter: "Drop or cancel"
    Adapter->>List: "onDrop"
    List->>App: "onReorder(from, to) on successful drop"
    App-->>List: "Render ordered collection"
    List->>List: "Play FLIP animation"
```

### Drag Start

When the drag starts, the list:

1. Starts `preventUnhandled` so a drag carried outside the list continues to use a move-style drop effect instead of falling back to the browser's default unhandled-drop behavior.
2. Reads sortable elements in DOM order.
3. Finds the source element and its starting index.
4. Reads the list's row gap from computed styles.
5. Captures the list's top edge as the coordinate origin.
6. Measures slot geometry with `measureSlots`.
7. Stores the starting pointer position relative to the list origin.

The measured `step` is the dragged item's height plus the list row gap. This assumes the displaced rows travel by the dragged row's dimensions, which preserves the list's occupied layout during the gesture.

### Drag Updates

On each drag update, the list re-reads its top edge. This is important when auto-scrolling moves the list beneath a pointer that has not moved. The dragged element follows the pointer through a vertical `translateY` transform with transitions disabled.

`resolveSlot` compares the dragged item's center with the resting center of each candidate slot. A stickiness threshold prevents the destination from oscillating when the pointer is near a boundary. When the destination changes, `shiftFor` applies one `step` of displacement to the rows crossed by the dragged item:

- Rows after the original position and at or before the destination shift upward.
- Rows before the original position and at or after the destination shift downward.
- Unaffected rows receive no transform.

An unchanged destination does not reapply the transforms, avoiding repeated transition restarts and visual creeping.

### Drop And Cancellation

On drop, the list first stops `preventUnhandled` and clears the active drag record. It captures each dragged-session element's current screen position before clearing the temporary transforms. That capture becomes the `First` position for the post-drop FLIP animation.

If the drop has no target, the gesture is treated as cancelled. The list does not call `onReorder`, but it still schedules the animation needed to return the item to its original position. A successful drop calls `reorder`, which announces the move and invokes the latest consumer callback.

## Geometry And Animation Model

The implementation separates interaction geometry from committed application state.

```mermaid
flowchart LR
    Measure["Measure Initial DOM Geometry"] --> Track["Track Pointer Offset"]
    Track --> Resolve["Resolve Destination Slot"]
    Resolve --> Shift["Transform Displaced Rows"]
    Shift --> Capture["Capture Positions Before Drop"]
    Capture --> Commit["Commit Consumer Reorder"]
    Commit --> Last["Measure Current DOM Order"]
    Last --> Invert["Apply Inverse Transform"]
    Invert --> Play["Animate To Natural Position"]
```

### Why Transforms Are Used

The dragged item keeps its original layout slot while its visual position changes. Neighboring items are translated into the space it appears to vacate. Because the list's layout height does not open and close during the gesture, the surrounding page remains stable and the transition can be interrupted safely.

The native drag image is disabled so the visible item remains the real element at full opacity. Consumers can style the item based on their own dragging state rather than accepting the browser's washed-out preview.

### Timing

The source defines two animation durations:

| Animation | Duration | Easing |
| --- | ---: | --- |
| Displaced rows sliding during the drag | 200 ms | `cubic-bezier(0.2, 0, 0, 1)` |
| Dropped item settling after commit | 150 ms | `cubic-bezier(0.2, 0, 0, 1)` |

After the reorder callback has committed the new DOM order, an isomorphic layout effect measures the `Last` positions. It computes each element's delta, applies the inverse transform, forces one reflow, and then clears the transform with a transition. Elements removed by the reorder are skipped because the final DOM is queried again rather than replayed from the pre-drop element list.

## Responsive And Accessible Behavior

### Input-Mode Gating

`useDragAndDropEnabled` determines whether drag-and-drop is initialized. On touch or narrow viewports, the list does not register drag handlers. Sortable child consumers can instead render explicit move buttons using the context's `reorder` function. The container's `disabled` property takes precedence and turns off both drag behavior and move-button behavior.

### Live Announcements

After a move, `reorder` creates a message in a polite live region:

- With `getItemLabel`, the announcement names the item.
- Without a label, it uses `Item`.
- Positions are announced as one-based values, such as `Item moved to position 2 of 5.`

The announcement is based on the source index and the current DOM item count. The list does not announce intermediate pointer movement because `onReorder` is intentionally called only once per completed move.

### Context Safety

The context is memoized and exposes stable operations for child consumers. The consumer callback and item-label callback are kept in refs and refreshed in an effect. This lets event handlers use the latest callbacks without registering a new drag monitor for every render. It also avoids leaving a callback from a render attempt that React later discards.

## State And Ownership

List Orchestration owns transient interaction state:

- The generated `dragType`.
- The active drag's measured slots, source index, destination index, and pointer origin.
- The current live-region announcement.
- The captured pre-commit positions used by FLIP.
- The timer that clears completed transition styles.

The consuming application owns durable state:

- The ordered item collection.
- Item identifiers and React keys.
- Persistence or server synchronization.
- Validation or authorization for a requested reorder.
- Rendering and styling of sortable rows and handles.

This boundary means a drop is not considered the source of truth until the consumer applies `onReorder` and renders the new order.

## Failure And Edge-Case Handling

- A drag source that is not found in the current DOM item list is ignored.
- A drop outside the list does not dispatch a reorder.
- A drop or cancellation without an active drag is ignored after cleanup.
- A move from an index to the same index returns without announcing or dispatching.
- A list with no positional delta after commit needs no FLIP animation.
- A removed item is not animated because only elements still in the committed DOM are measured.
- A pending FLIP timer is cleared when the list unmounts or when a later drop replaces it.
- The list-specific drag identity prevents unrelated draggable elements from being monitored or accepted.

## Integration Guidance

A consumer integrating the module should:

1. Render sortable items beneath `SortableList` so they can use `useSortableListContext`.
2. Mark sortable item elements through the child-item implementation rather than setting the sortable marker manually. The source defines `data-sortable-item` as an implementation marker.
3. Implement `onReorder` as an index-to-index update against the consumer's ordered data.
4. Provide `getItemLabel` when item names are meaningful to assistive technology.
5. Preserve stable item keys so the post-commit geometry corresponds to the intended records.
6. Render a non-drag fallback, such as move buttons, when `dragAndDropEnabled` is false.
7. Treat the callback as the commit boundary and perform persistence or validation there.

The module's source comments explicitly distinguish it from a ticket board: a board supports movement across columns and makes cards drop targets, while List Orchestration solves geometry for one vertical column.

## Source Components

The documented components are defined in the OpenFrame frontend core library:

- [`SortableList`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-list.tsx)
- [`SortableListProps`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-list.tsx)
- [`useSortableListContext`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-list.tsx)

The slot-geometry helpers used by the container are in the adjacent `slot-geometry` module in the same library. The source shown for this module also relies on the library's drag-input, auto-scroll, and isomorphic-layout-effect utilities.

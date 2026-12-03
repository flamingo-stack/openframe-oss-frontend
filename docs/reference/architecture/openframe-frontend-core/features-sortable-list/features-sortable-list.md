# Features Sortable List

The Features Sortable List module provides a reusable, accessible vertical list for reordering items. It is published by the OpenFrame Frontend Core library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` package. The module supports pointer dragging, keyboard movement, touch-friendly move buttons, live announcements, auto-scrolling, and animated layout transitions.

## Purpose and Scope

The module separates ordering policy from presentation. A consumer supplies the list content and an `onReorder(from, to)` callback; the module manages drag registration, slot geometry, item displacement, keyboard behavior, and accessibility feedback. It is intended for one-dimensional lists, not multi-column boards.

The implementation is composed of three responsibilities:

- [Slot Geometry](features-sortable-list/slot_geometry/slot_geometry.md) calculates stable landing slots and the displacement applied to neighboring rows.
- [List Orchestration](features-sortable-list/list_orchestration/list_orchestration.md) owns drag monitoring, list context, reorder commits, auto-scroll, and FLIP-style drop animation.
- [Item Interaction and Accessibility](features-sortable-list/item_interaction_and_accessibility/item_interaction_and_accessibility.md) registers draggable rows and provides drag handles, keyboard movement, and touch fallback controls.

These three child documents form the implementation map: begin with List Orchestration for lifecycle behavior, consult Slot Geometry for movement calculations, and use Item Interaction and Accessibility for row integration and inclusive controls.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Consumer renders rows"] --> List["SortableList"]
    List --> Context["Sortable list context"]
    Context --> Item["useSortableItem"]
    Item --> Handle["SortableDragHandle"]
    Context --> Buttons["SortableMoveButtons"]
    List --> Geometry["Slot geometry"]
    Geometry --> Drop["Resolved destination"]
    Drop --> Callback["onReorder callback"]
    List --> Live["Polite live region"]
```

## Component Relationships

```mermaid
flowchart LR
    Start["Drag starts"] --> Measure["measureSlots reads DOM once"]
    Measure --> Track["Pointer updates offset"]
    Track --> Resolve["resolveSlot selects nearest slot"]
    Resolve --> Shift["shiftFor moves neighboring rows"]
    Shift --> Drop["Drop or cancel"]
    Drop --> Commit["Consumer receives from and to"]
    Commit --> Animate["FLIP drop animation"]
```

`SortableList` is the coordination boundary. It creates a stable drag type, exposes `reorder` through context, and finds registered rows through the `data-sortable-item` marker installed by `useSortableItem`. The list itself is the only drop target; individual rows do not independently decide the destination.

## Input Modes

The module selects interaction controls using `useDragAndDropEnabled`:

- On supported pointer-capable, sufficiently wide layouts, `useSortableItem` registers a draggable row and the consumer renders `SortableDragHandle`.
- On touch or narrow layouts, drag registration is disabled and the consumer renders `SortableMoveButtons` instead.
- Keyboard users can press Arrow Up or Arrow Down on a drag handle. Each key press performs exactly one move.
- The consumer-level `disabled` prop disables drag registration, keyboard movement, and move buttons.

This avoids relying on long-press or HTML5 drag behavior on touch devices, where those interactions conflict with scrolling and browser gestures.

## Drag Lifecycle

1. The row's root element is marked with `data-sortable-item`; its handle supplies the drag reference and keyboard handler.
2. On drag start, `measureSlots` captures row tops, bottoms, the dragged height, and the effective step of item height plus row gap.
3. During movement, the dragged row follows the pointer through a vertical transform. Other rows translate by one step to open the currently nearest slot.
4. The list re-reads its own top edge each frame, keeping coordinates valid while an ancestor auto-scrolls.
5. On drop, transforms are cleared, the consumer callback is invoked once, and a FLIP-style layout animation moves the committed DOM order into place. Cancellation animates the item back without invoking `onReorder`.

## State and Data Contracts

The central public contracts are:

- `SortableListProps`: requires `onReorder`, optionally accepts `getItemLabel`, `disabled`, `className`, and child content.
- `SortableItem`: returns `itemRef`, `dragHandleProps`, `isDragging`, and `dragAndDropEnabled`.
- `SortableDragHandleProps`: contains a callback `ref` and `onKeyDown`; both should be spread onto the grip.
- `SortableMoveButtonsProps`: receives the row `index`, list `count`, optional accessible `label`, and styling class.
- `DragSlots`: stores the immutable measurements used by the pure geometry functions.

The consumer owns the actual array and persistence. The module reports indices; it does not mutate application data or perform network requests.

## Animation and Layout Invariants

The dragged row and displaced rows use transforms rather than changing layout properties. Consequently, the list's intrinsic height remains stable throughout a drag. This prevents surrounding content from jumping and lets the drop animation use a single captured before-position map and a post-commit measurement.

The list uses short transform transitions for displaced rows and a separate drop transition for the committed order. The geometry snapshot is measured relative to the list rather than the document, so scrolling changes the origin but does not invalidate row measurements.

## Accessibility Behavior

Each drag handle is a button with an accessible label such as `Drag Billing to reorder`. Move buttons expose `Move ... up` and `Move ... down`, and disable naturally at the list boundaries. The list includes a polite screen-reader announcement such as `Billing moved to position 2 of 5`. Focus is retained on the moved handle, including when a move reaches the first or last position.

Consumers should provide `getItemLabel` whenever a meaningful item name is available. They should also keep the handle's callback ref and keyboard handler intact rather than extracting only selected properties.

## Dependency and Delivery Context

The module's source is maintained in the OpenFrame OSS Library repository and is consumed here from `@flamingo-stack/openframe-frontend-core` at the repository graph's pinned preview version. The implementation relies on React client components, Atlassian Pragmatic Drag and Drop, the shared OpenFrame `Button`, generated dragger and arrow icons, shared auto-scroll helpers, and the drag-effect utility.

Source files:

- [Slot geometry source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/slot-geometry.ts)
- [List orchestration source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-list.tsx)
- [Item interaction source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/use-sortable-item.ts)
- [Drag handle source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-drag-handle.tsx)
- [Move buttons source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-move-buttons.tsx)

## Operational Considerations

- Keep list rows in stable DOM order until the consumer commits the callback result; the drop animation assumes the post-drop DOM reflects the new order.
- Use a consistent vertical gap. The measured row gap is incorporated into `DragSlots.step`.
- Avoid registering nested sortable lists with the same drag type or bypassing the provided context.
- Treat `onReorder` as the persistence boundary. If a server update can fail, the consumer should manage optimistic state and recovery.
- Preserve the drag handle's `touch-none` behavior so pointer gestures do not become page scrolling.

# List Orchestration

The List Orchestration sub-module is the React container and coordination boundary for a single vertical sortable list. It is implemented by `SortableList`, `SortableListProps`, and `useSortableListContext` in the OpenFrame OSS Library.

## Responsibilities

`SortableList` owns the list-specific drag type, registered-item lookup, drag monitoring, auto-scroll composition, reorder dispatch, live announcements, and post-commit animation. The consumer owns the ordered data and applies `onReorder(from, to)`.

```mermaid
flowchart TD
    Consumer["Consumer state"] --> List["SortableList"]
    List --> Context["SortableList context"]
    List --> Adapter["Pragmatic drag adapter"]
    List --> Geometry["Slot geometry"]
    Adapter --> Geometry
    Geometry --> Callback["onReorder"]
    Callback --> Consumer
```

## Drag Lifecycle

1. On drag start, the list identifies the source row, reads the row gap and list origin, and captures `DragSlots`.
2. On movement, it recalculates the list origin to remain correct during ancestor auto-scroll, translates the dragged row, and resolves a destination slot.
3. When the destination changes, `shiftFor` translates only the crossed rows.
4. On drop, current visual positions are captured before transforms are cleared. A successful drop invokes `onReorder` once; an outside drop is treated as cancellation.
5. After the consumer commits the new order, a layout effect measures final positions and plays a FLIP-style settling animation.

The list uses transforms rather than changing layout dimensions, so surrounding page content remains stable. The native drag preview is disabled so the real item follows the pointer at full opacity.

## Public Context

`useSortableListContext` exposes the stable `dragType`, `disabled`, `dragAndDropEnabled`, `reorder`, and `readItems` operations to row hooks and controls. It throws when used outside a `SortableList` provider. `reorder` announces the move and skips no-op moves.

The `disabled` prop disables all reorder paths. `useDragAndDropEnabled` selects drag input on capable layouts; touch and narrow layouts use explicit move buttons instead.

## Accessibility and Animation

The container renders a polite screen-reader live region. `getItemLabel` can provide names for announcements such as `Billing moved to position 2 of 5`. Displaced rows use a 200 ms transform transition and committed drops use a 150 ms transition with cubic-bezier easing. Pending timers are cleared during replacement and unmount.

Source: [sortable-list.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-list.tsx)

# Item Interaction and Accessibility

The Item Interaction and Accessibility sub-module supplies row bindings and controls for the Features Sortable List module. It combines `useSortableItem`, `SortableDragHandle`, and `SortableMoveButtons`, all published in the OpenFrame OSS Library.

## Interaction Architecture

```mermaid
flowchart LR
    Context["Sortable list context"] --> Hook["useSortableItem"]
    Hook --> Root["Sortable row root"]
    Hook --> Grip["SortableDragHandle"]
    Hook --> Gate["dragAndDropEnabled"]
    Gate --> Buttons["SortableMoveButtons"]
    Grip --> Reorder["Shared reorder"]
    Buttons --> Reorder
    Hook --> Reorder
```

## Row Registration

`useSortableItem` returns an `itemRef`, `dragHandleProps`, `isDragging`, and `dragAndDropEnabled`. The item ref marks the row with `data-sortable-item`; the list discovers these elements in DOM order. Registration waits until both the row and handle exist and is skipped when the item is inert.

The hook registers the row with Pragmatic Drag and Drop while restricting drag initiation to the handle. It applies the shared move drag effect and disables the browser's native drag preview. Only the handle starts a drag, so text selection and ordinary row controls remain usable.

## Controls and Keyboard Behavior

`SortableDragHandle` renders the shared transparent icon button, spreads the complete callback ref and key handler, uses `touch-none`, and exposes a label such as `Drag Billing to reorder`.

Arrow Up and Arrow Down move the current row by one position through the same `reorder` operation used by pointer drops. Focus is restored to the handle after the list rerenders, allowing repeated key presses.

When drag and drop is unavailable, `SortableMoveButtons` renders joined up and down buttons. The first row disables up, the last row disables down, and a disabled list disables both. When a boundary is reached, focus moves to the still-usable button.

## Input-Mode Contract

```mermaid
flowchart TD
    Render["Render row"] --> Enabled{{"Drag and drop enabled?"}}
    Enabled -->|"yes"| Handle["Render drag handle"]
    Enabled -->|"no"| Buttons["Render move buttons"]
    Handle --> Reorder["List reorder"]
    Buttons --> Reorder
    Reorder --> Live["Live announcement"]
```

`dragAndDropEnabled` chooses the interaction mechanism; `disabled` is the authoritative lock and also disables explicit move buttons. Consumers should pass row labels to both controls and use `isDragging` for visual state.

## Integration Checklist

1. Call `useSortableItem` inside a row beneath `SortableList`.
2. Attach `itemRef` to the moving root element.
3. Spread all `dragHandleProps` onto `SortableDragHandle` when drag input is enabled.
4. Otherwise render `SortableMoveButtons` with the current index and count.
5. Keep stable React keys and let the list-level `onReorder` callback own persistence.

Sources: [use-sortable-item.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/use-sortable-item.ts), [sortable-drag-handle.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-drag-handle.tsx), and [sortable-move-buttons.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/sortable-move-buttons.tsx)

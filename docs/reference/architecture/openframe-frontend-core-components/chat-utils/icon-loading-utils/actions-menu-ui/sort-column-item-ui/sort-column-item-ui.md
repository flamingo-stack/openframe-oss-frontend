# Sort Column Item Ui

The Sort Column Item Ui module provides a reusable client-side row for selecting the sort direction of one table or list column. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by OpenFrame frontend applications.

The module keeps sorting policy deliberately small: each item receives the current direction and reports the next direction through callbacks. It renders the column label, a direction-sensitive icon, and the interaction states needed for a compact sort-control list.

## Source And Ownership

- **Library:** OpenFrame OSS Library
- **Source file:** [`sort-column-item.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/sort-column-item.tsx)
- **Package consumed by this repository:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Runtime boundary:** The component is assembled into applications in this repository through the published frontend-core package. The supplied component source does not show a repository-local caller.

## Responsibilities

Sort Column Item Ui has four responsibilities:

1. Represent one sortable column through `SortableColumn`.
2. Display the column label and the icon for its current state.
3. Cycle a click through ascending, descending, and cleared sorting states.
4. Delegate state changes to the parent through `onSort` and, when supplied, `onClear`.

It does not own a list of columns, persist sorting, fetch data, update a URL, or sort records itself. Those responsibilities remain with the consuming table, list, or query controller.

## Architecture Overview

The component is a presentational boundary between a parent sort controller and the user interface. The parent owns the active sort state and provides a single column item with callbacks. Sort Column Item Ui translates a click into a direction event and chooses an icon from the same state.

```mermaid
flowchart LR
    ParentController["Parent Sort Controller"] -->|"column and currentDirection"| SortColumnItem["SortColumnItem"]
    ParentController -->|"onSort and optional onClear"| SortColumnItem
    SortColumnItem -->|"direction event"| ParentController
    SortColumnItem -->|"label and state icon"| UserInterface["Sort Menu Interface"]
    SortColumnItem --> CnUtility["cn Utility"]
    SortColumnItem --> IconSet["Generated Arrow and Switch Icons"]
```

The source imports two implementation dependencies:

- `cn` from the library utility layer, used to combine the base classes with the active or inactive label color.
- `Arrow01UpIcon`, `Arrow01DownIcon`, and `SwitchVrIcon` from the generated icon set, used for ascending, descending, and neutral states respectively.

## Public Type Model

### `SortableColumn`

`SortableColumn` describes the column represented by one item:

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `key` | `string` | Yes | Stable identifier for the column. |
| `label` | `string` | Yes | User-visible column name. |
| `sortKey` | `string` | No | Optional backend or query sort key when it differs from `key`. |

The component itself renders `label`. The parent can use `key` or `sortKey` when translating the callback result into a query, table state, or API request.

### `SortDirection`

`SortDirection` is the union `'asc' | 'desc'`. It is used by both `currentDirection` and `onSort`.

### `SortConfig`

`SortConfig` describes a complete sorting configuration for a parent controller:

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `columns` | `SortableColumn[]` | Yes | Available columns to render or manage. |
| `sortBy` | `string` | No | Active column identifier or sort key. |
| `sortDirection` | `SortDirection` | No | Active direction. |
| `title` | `string` | No | Optional title for a surrounding sort control. |

`SortConfig` is exported from the same module but is not read directly by `SortColumnItem`. A parent can use it to coordinate multiple items.

### `SortColumnItemProps`

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `column` | `SortableColumn` | Yes | Column metadata displayed by the item. |
| `currentDirection` | `SortDirection` | No | Current state for this column. Missing means neutral or unsorted. |
| `onSort` | `(direction: SortDirection) => void` | Yes | Called when the item selects ascending or descending order. |
| `onClear` | `() => void` | No | Called when descending state is clicked and the parent supports clearing. |

## State And Click Behavior

The item uses `currentDirection` as a controlled input. A click does not mutate local state; it invokes a parent callback. The transition rules are:

| Current state | Click result | Callback |
| --- | --- | --- |
| Unsorted | Ascending | `onSort('asc')` |
| Ascending | Descending | `onSort('desc')` |
| Descending, `onClear` supplied | Cleared | `onClear()` |
| Descending, no `onClear` supplied | Ascending | `onSort('asc')` |

The final row provides a deliberate fallback for consumers that want a two-direction cycle without a clear operation. Consumers that need a three-state cycle should provide `onClear`.

```mermaid
stateDiagram-v2
    [*] --> Unsorted
    Unsorted --> Ascending: click and onSort asc
    Ascending --> Descending: click and onSort desc
    Descending --> Cleared: click with onClear
    Descending --> Ascending: click without onClear
    Cleared --> Ascending: parent supplies asc state
```

The `Cleared` state is represented by the absence of `currentDirection`; it is not a separate value in `SortDirection`.

## Rendering And Visual States

The component renders a full-width `div` with the following visual behavior:

- A flex row aligns the label and icon at opposite ends.
- Padding, gap, card background, bottom border, and hover background establish the menu-row appearance.
- The final row removes its bottom border through the `last:border-b-0` class.
- The row uses a pointer cursor and a color transition to communicate clickability.
- The label uses the `text-h4` typography class.
- Unsorted labels use secondary text color; active labels use primary text color.
- The neutral icon uses secondary text color.
- Ascending and descending icons use the accent color.

```mermaid
flowchart TD
    DirectionInput["currentDirection"] --> StateCheck{{"Which direction?"}}
    StateCheck -->|"asc"| UpIcon["Arrow01UpIcon and accent color"]
    StateCheck -->|"desc"| DownIcon["Arrow01DownIcon and accent color"]
    StateCheck -->|"missing"| NeutralIcon["SwitchVrIcon and secondary color"]
    DirectionInput --> LabelStyle["Primary color when active, secondary color otherwise"]
```

## Interaction Flow

The component's interaction is synchronous and callback-driven. It does not await a request or inspect the result of a sort operation.

```mermaid
sequenceDiagram
    participant User
    participant Item as SortColumnItem
    participant Parent as ParentController
    participant Data as TableOrQueryState
    User->>Item: Click column row
    Item->>Item: Evaluate currentDirection
    alt Unsorted state
        Item->>Parent: onSort asc
    else Ascending state
        Item->>Parent: onSort desc
    else Descending state with clear callback
        Item->>Parent: onClear
    else Descending state without clear callback
        Item->>Parent: onSort asc
    end
    Parent->>Data: Update controlled sort state
    Data-->>Parent: Provide new direction
    Parent-->>Item: Re-render with currentDirection
```

## Data Flow In A Sortable List

A typical consumer keeps the selected column and direction outside the item. The item only emits a direction for its own column. The parent combines that direction with `column.key` or `column.sortKey` before applying it to a local collection or request.

```mermaid
flowchart TD
    ColumnDefinition["SortableColumn"] --> ItemProps["SortColumnItemProps"]
    SortState["SortConfig state"] --> ItemProps
    ItemProps --> SortRow["SortColumnItem"]
    SortRow -->|"onSort direction"| SortReducer["Parent sort reducer"]
    SortRow -->|"onClear"| SortReducer
    SortReducer -->|"column key and direction"| QueryState["Table or query state"]
    QueryState -->|"new controlled props"| SortRow
```

This flow keeps the reusable UI independent of the data source. A consumer may apply the resulting state to client-side sorting, server-side query parameters, cursor pagination, or another list mechanism without changing the item component.

## Usage Pattern

The following example shows the intended controlled usage. The example keeps active state in the parent and uses `sortKey` when the remote query names a field differently from the displayed column identifier.

```tsx
import { useState } from 'react';
import { SortColumnItem, type SortDirection, type SortableColumn } from '@flamingo-stack/openframe-frontend-core';

const column: SortableColumn = {
  key: 'createdAt',
  label: 'Created',
  sortKey: 'created_at',
};

export function SortMenu() {
  const [direction, setDirection] = useState<SortDirection | undefined>();

  return (
    <SortColumnItem
      column={column}
      currentDirection={direction}
      onSort={setDirection}
      onClear={() => setDirection(undefined)}
    />
  );
}
```

For multiple columns, the parent should decide whether selecting one column clears the others. `SortColumnItem` does not enforce single-column or multi-column sorting.

## Integration Contract

### Parent Responsibilities

The consuming parent should:

- Supply stable `column.key` and user-facing `column.label` values.
- Pass the current state back through `currentDirection` after every callback.
- Convert the selected column and direction into the appropriate table, API, or URL representation.
- Provide `onClear` when descending should transition to no active sort.
- Decide how multiple column items interact.

### Component Guarantees

The component guarantees that:

- `onSort` receives only `'asc'` or `'desc'`.
- A click on an unsorted item selects ascending order.
- A click on an ascending item selects descending order.
- A descending item calls `onClear` when that callback exists.
- The rendered icon always reflects the supplied controlled direction.

## Accessibility And Interaction Considerations

The supplied implementation makes the row clickable through an `onClick` handler on a `div`. It does not add an explicit button role, keyboard handler, accessible name, or `aria-sort` attribute in this file. Consumers embedding the item in an accessibility-sensitive sort menu should validate the surrounding interaction model and consider providing or composing an accessible interactive wrapper if the product surface requires keyboard activation and semantic sort-state announcements.

The visible label comes from `column.label`, and the icon is supplemental visual feedback. Because the icon components are rendered without an explicit accessible label in this source, the label remains the primary visible explanation of the action.

## Error Handling And Edge Cases

Sort Column Item Ui has no asynchronous work and no internal error boundary. Relevant edge cases are handled as follows:

- **No current direction:** The item is neutral and the first click selects ascending order.
- **Descending without `onClear`:** The item wraps to ascending order rather than becoming neutral.
- **Different `key` and `sortKey`:** The component displays the label only; the parent is responsible for choosing the identifier used by the data layer.
- **Multiple active items:** No conflict resolution occurs inside the item. The parent owns that policy.
- **Callback failures:** Exceptions from parent callbacks are not caught by the component.

## Testing Guidance

Tests for a consumer or a future library change should cover:

1. Neutral rendering with the switch icon and secondary label styling.
2. Ascending rendering with the up-arrow icon and accent styling.
3. Descending rendering with the down-arrow icon and accent styling.
4. The neutral-to-ascending click transition.
5. The ascending-to-descending click transition.
6. The descending-to-clear transition when `onClear` is supplied.
7. The descending-to-ascending fallback when `onClear` is omitted.
8. Rendering of the supplied `column.label`.
9. Parent-controlled re-rendering after each callback.

## Module Boundary Summary

Sort Column Item Ui is a small, controlled presentation component in the OpenFrame OSS Library's UI component collection. It defines the common sort-column data contracts and provides a predictable click cycle, while leaving sorting policy, persistence, data loading, and multi-column coordination to the consuming application.

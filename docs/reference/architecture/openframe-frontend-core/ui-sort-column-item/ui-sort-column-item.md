# Ui Sort Column Item

The Ui Sort Column Item module provides a reusable, presentation-focused control for choosing the sort direction of one column. It is implemented in the OpenFrame Frontend Core library and consumed by applications that use the library's shared UI components.

The component presents a column label and a direction icon, then cycles through ascending sort, descending sort, and an optional cleared state when the row is clicked. It does not own sort state or perform data fetching; the parent supplies the current state and receives the requested transition through callbacks.

## Module Location

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact:

- [sort-column-item.tsx source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/sort-column-item.tsx)

The OpenFrame OSS Frontend consumes the shared frontend-core artifact through its pinned package-preview dependency. The module itself is therefore a library UI primitive rather than an application-specific sorting service.

## Purpose And Responsibilities

Ui Sort Column Item has four responsibilities:

1. Represent one sortable column through a stable key and display label.
2. Interpret the current sort direction supplied by its parent.
3. Render an icon that communicates ascending, descending, or inactive sorting.
4. Emit the next requested direction, or request clearing when the descending state is clicked and `onClear` is available.

The component deliberately leaves the following responsibilities to its parent:

- Maintaining the active column and sort direction.
- Applying sorting to local data or translating the selection into a server query.
- Persisting sorting in URL parameters or local storage.
- Deciding how a cleared sort affects the surrounding table.
- Fetching or refreshing rows after a sort change.

## Architecture Overview

The module is a controlled UI boundary. The parent owns `currentDirection`, while `SortColumnItem` derives the next action and visual state from that value.

```mermaid
flowchart LR
    Parent["Table Or Sort Menu Owner"] -->|"column and currentDirection"| Item["SortColumnItem"]
    Item -->|"label and direction icon"| User["User"]
    User -->|"click"| Item
    Item -->|"onSort(direction) or onClear()"| Parent
    Parent -->|"apply local or remote ordering"| Data["Sorted Data"]
```

### Dependency Boundaries

The component has a small dependency surface:

- `cn` combines conditional utility classes for the row and label.
- `Arrow01UpIcon` represents ascending order.
- `Arrow01DownIcon` represents descending order.
- `SwitchVrIcon` represents an inactive or unsorted column.
- React client-component behavior enables click handling in the browser.

No API client, data store, router, or sorting algorithm is imported by the implementation.

```mermaid
flowchart TD
    Item["SortColumnItem"] --> Classes["cn class merger"]
    Item --> Icons["Generated sort icons"]
    Item --> Browser["Client-side click handling"]
    Parent["Parent state owner"] --> Item
```

## Core Types

### SortableColumn

`SortableColumn` describes the column shown by the item.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `key` | `string` | Yes | Stable identifier for the column in the parent sorting model. |
| `label` | `string` | Yes | Human-readable text rendered in the row. |
| `sortKey` | `string` | No | Optional alternate key for a backend or query-specific sort field. |

The component renders `label`. The `key` and optional `sortKey` are metadata for the parent and are not interpreted by `SortColumnItem` itself.

### SortDirection

`SortDirection` is the two-state direction union:

```typescript
type SortDirection = 'asc' | 'desc';
```

The absence of a direction is represented by an omitted `currentDirection`, not by a third value in the union.

### SortConfig

`SortConfig` describes a broader sorting configuration that a parent can use around one or more items.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `columns` | `SortableColumn[]` | Yes | Available sortable columns. |
| `sortBy` | `string` | No | Active column key or query key. |
| `sortDirection` | `SortDirection` | No | Active direction. |
| `title` | `string` | No | Optional title for the surrounding sort surface. |

`SortConfig` is a data type only in this module. `SortColumnItem` does not accept a complete `SortConfig` and does not manage a collection of columns.

### SortColumnItemProps

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `column` | `SortableColumn` | Yes | Column metadata to display. |
| `currentDirection` | `SortDirection` | No | Current direction for this column. Omitted means inactive. |
| `onSort` | `(direction: SortDirection) => void` | Yes | Callback for an ascending or descending request. |
| `onClear` | `() => void` | No | Optional callback to remove sorting after a descending item is clicked. |

## Interaction Model

Each click follows a deterministic three-state cycle:

1. No current direction: request ascending order.
2. Ascending: request descending order.
3. Descending:
   - call `onClear` when provided;
   - otherwise request ascending order.

The fallback from descending to ascending means the component remains usable when the parent does not support an explicit unsorted state. When `onClear` is provided, the parent can restore the inactive state by omitting `currentDirection` on the next render.

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> Ascending: click / onSort(asc)
    Ascending --> Descending: click / onSort(desc)
    Descending --> Inactive: click / onClear()
    Descending --> Ascending: click / onSort(asc) when onClear is absent
```

### Event Sequence

```mermaid
sequenceDiagram
    participant User
    participant Item as SortColumnItem
    participant Owner as Parent State Owner
    participant Data as Data Or Query Layer
    User->>Item: Click row
    Item->>Item: Read currentDirection
    alt No direction
        Item->>Owner: onSort(asc)
    else Ascending
        Item->>Owner: onSort(desc)
    else Descending with onClear
        Item->>Owner: onClear()
    else Descending without onClear
        Item->>Owner: onSort(asc)
    end
    Owner->>Data: Apply or request new ordering
    Data-->>Owner: Updated rows or query state
    Owner-->>Item: Render next currentDirection
```

## Rendering Behavior

The root element is a full-width clickable row with:

- a card-colored background;
- horizontal alignment between the label and icon;
- a pointer cursor and hover background transition;
- a bottom border except on the last row;
- padding and spacing suitable for a compact sort list.

The label uses a primary text color when a direction is active and a secondary text color when the column is inactive. The icon uses the accent color for active directions and the secondary text color for the inactive state.

| State | Icon | Icon color | Label color |
| --- | --- | --- | --- |
| Inactive | `SwitchVrIcon` | Secondary | Secondary |
| Ascending | `Arrow01UpIcon` | Accent | Primary |
| Descending | `Arrow01DownIcon` | Accent | Primary |

The icons are rendered at `h-4 w-4`, and the row uses the shared `cn` utility to compose conditional classes.

## Data And Control Flow

The item does not transform records. Its data flow is limited to input props, a click-derived action, and a parent callback.

```mermaid
flowchart TD
    Column["SortableColumn"] --> Render["Render column.label"]
    Direction["currentDirection"] --> Icon["Select direction icon"]
    Direction --> Transition["Determine next action"]
    Click["User click"] --> Transition
    Transition --> Asc["onSort(asc)"]
    Transition --> Desc["onSort(desc)"]
    Transition --> Clear["onClear()"]
    Asc --> Owner["Parent sorting state"]
    Desc --> Owner
    Clear --> Owner
    Owner --> Next["Render updated currentDirection"]
    Next --> Direction
```

## Usage Pattern

A parent should keep the active column and direction in its own state, then pass the direction for the matching column to each item. The following example illustrates the control contract without prescribing a data-fetching implementation.

```typescript
import { useState } from 'react';
import { SortColumnItem, type SortDirection, type SortableColumn } from '@flamingo-stack/openframe-frontend-core';

const columns: SortableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'lastSeen', label: 'Last Seen', sortKey: 'last_seen' },
];

export function SortMenu() {
  const [sortBy, setSortBy] = useState<string>();
  const [sortDirection, setSortDirection] = useState<SortDirection>();

  const selectColumn = (column: SortableColumn, direction: SortDirection) => {
    setSortBy(column.sortKey ?? column.key);
    setSortDirection(direction);
  };

  const clearSort = () => {
    setSortBy(undefined);
    setSortDirection(undefined);
  };

  return (
    <div>
      {columns.map((column) => (
        <SortColumnItem
          key={column.key}
          column={column}
          currentDirection={sortBy === (column.sortKey ?? column.key) ? sortDirection : undefined}
          onSort={(direction) => selectColumn(column, direction)}
          onClear={clearSort}
        />
      ))}
    </div>
  );
}
```

In a real application, the parent can use the callback to update a table model, query variables, or a URL-backed state object. Those integrations are intentionally outside this module.

## Accessibility And Interaction Considerations

The current implementation exposes a clickable `div` rather than a native button. Consumers should account for this when integrating the component into keyboard- or screen-reader-sensitive interfaces. In particular:

- Ensure the surrounding sort surface has an accessible name or explanatory context.
- Consider providing a keyboard-accessible wrapper or adapting the shared component if keyboard activation is required.
- Avoid nesting the item inside another interactive element.
- Make sure the parent communicates the active sort state through the surrounding UI when the icon alone is insufficient.

These considerations follow from the implementation: the component defines an `onClick` handler and visual state, but it does not add keyboard handlers, ARIA attributes, or a native button role.

## State Ownership And Integration Guidance

### Controlled State

Treat `currentDirection` as derived input. Do not expect the item to remember a click after the parent has rendered it. A callback that does not update the parent's state will leave the icon and label unchanged.

### Single-Column Sorting

For a single active column, clear or replace the previous column when a new item receives `onSort`. Pass `undefined` to all inactive items so only the active column receives the primary label color and directional icon.

### Multi-Column Sorting

The component only models one direction for one column. If the application supports priority-based multi-column sorting, maintain that priority list outside the component and map each column's effective direction into `currentDirection`.

### Backend Sort Keys

Use `sortKey` when the UI key differs from the field expected by a backend or query layer. `SortColumnItem` does not automatically choose or submit `sortKey`; the parent must read it from `column` in its `onSort` handler.

## Edge Cases

| Situation | Result |
| --- | --- |
| `currentDirection` is omitted | The item renders inactive and the first click requests ascending order. |
| `currentDirection` is `asc` | The item renders the up arrow and the next click requests descending order. |
| `currentDirection` is `desc` and `onClear` exists | The item renders the down arrow and the next click invokes `onClear`. |
| `currentDirection` is `desc` and `onClear` is absent | The next click requests ascending order. |
| `column.sortKey` is omitted | The component still renders normally; the parent may use `column.key`. |
| Callback does not update parent state | The component remains visually unchanged on the next render. |

## Testing Considerations

Tests for consumers or the shared component should verify:

- the column label is rendered;
- the inactive icon appears without a direction;
- the ascending icon appears for `asc`;
- the descending icon appears for `desc`;
- the first click calls `onSort('asc')`;
- an ascending click calls `onSort('desc')`;
- a descending click calls `onClear` when supplied;
- a descending click falls back to `onSort('asc')` when `onClear` is absent;
- the parent correctly updates `currentDirection` after each callback;
- multiple items show only the active column as selected.

Because the component has no network or persistence behavior, tests can focus on rendered state, callback arguments, and the parent-controlled transition contract.

## Maintenance Notes

When changing this module, preserve the separation between presentation and sorting ownership. Changes to the transition cycle affect every consumer that relies on the callback contract, while changes to icon classes or layout affect visual consistency across shared sort surfaces.

The source of truth for the implementation is the OpenFrame OSS Library file linked above. For application-specific behavior, inspect the consuming parent rather than adding data-fetching, URL, or store logic to `SortColumnItem`.

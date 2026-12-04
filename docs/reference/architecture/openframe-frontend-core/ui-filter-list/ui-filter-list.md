# Ui Filter List

The Ui Filter List module provides a reusable, accessible list control for selecting one or more filter values. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this application's web frontend. The module combines a list-level selection coordinator, `FilterList`, with a row-level interactive option, `FilterListItem`.

The implementation is intentionally presentational: it renders the supplied items and reports selection changes through callbacks. It does not fetch options, persist selections, or modify URLs.

## Module Purpose

Ui Filter List is designed for filter panels and other option lists where each option may include:

- A required display title.
- Optional metadata values rendered beneath the title.
- A selected state represented by a checkbox.
- A disabled state that prevents interaction.
- A caller-owned identifier used to maintain selection state.

The list supports both multi-select and single-select behavior. The default is multi-select.

## Architecture Overview

The module has two layers. `FilterList` owns the list-level selection rule and translates row events into an updated identifier array. `FilterListItem` owns the interaction surface and visual state for one option.

```mermaid
flowchart TD
    Caller["Feature or page"] --> FilterList["FilterList"]
    FilterList --> SelectionRule["Multiple or single selection rule"]
    FilterList --> Item["FilterListItem"]
    Item --> Row["Interactive row"]
    Item --> Checkbox["Radix checkbox"]
    Item --> Icon["Checkbox checkmark icon"]
    FilterList --> Change["onChange(selectedIds)"]
```

The source implementation is maintained in the [OpenFrame frontend core filter-list source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/filter-list.tsx).

## Component Responsibilities

### FilterList

`FilterList<T>` is the collection component. It:

1. Receives the available options through `items`.
2. Determines whether each option is selected with `selectedIds.includes(item.id)`.
3. Passes item content and state to `FilterListItem`.
4. Applies the `multiple` selection policy when a row changes.
5. Reports the next selection through `onChange`.
6. Renders a `listbox` container and exposes whether multiple values can be selected through `aria-multiselectable`.

The generic type parameter `T` allows callers to attach application-specific data to each item through `data`. The current rendering path does not read or forward that field to the row component, so callers should treat it as item-level context for their own surrounding logic rather than as rendered row content.

### FilterListItem

`FilterListItem` is the option component. It:

- Renders the title and optional metadata.
- Uses a button-like `div` with `role="button"` for the full row interaction surface.
- Supports pointer activation and keyboard activation with Enter or Space.
- Uses a Radix checkbox as a visible and independently operable control.
- Stops checkbox click propagation so a checkbox click does not also trigger the row click handler.
- Suppresses interaction when disabled.
- Uses `aria-pressed` for selection and `aria-disabled` for disabled state.

The row and checkbox are controlled by the `selected` prop. The component does not keep internal selection state; it calls `onToggle` and expects the parent to render the resulting state.

## Public API

### `FilterListItemProps`

| Property | Type | Default | Description |
|---|---|---:|---|
| `title` | `string` | — | Primary label for the option. It is also used as the checkbox accessible label and as the title attribute on the truncated text. |
| `meta` | `Array<string \| number>` | `undefined` | Optional values displayed below the title and separated by bullet markers. |
| `selected` | `boolean` | `false` | Controlled selection state. |
| `onToggle` | `(selected: boolean) => void` | `undefined` | Callback invoked when the row or checkbox requests a new state. |
| `disabled` | `boolean` | `false` | Prevents pointer and keyboard activation and disables the checkbox. |
| `className` | `string` | `undefined` | Additional classes merged into the row classes. |

### `FilterListProps<T>`

| Property | Type | Default | Description |
|---|---|---:|---|
| `items` | `Array<{ id: string; title: string; meta?: Array<string \| number>; disabled?: boolean; data?: T }>` | — | Options to render, in display order. |
| `selectedIds` | `string[]` | — | Controlled identifiers currently selected. |
| `onChange` | `(selectedIds: string[]) => void` | — | Callback receiving the next selected identifier array. |
| `multiple` | `boolean` | `true` | Selects multi-select or single-select behavior. |
| `className` | `string` | `undefined` | Additional classes merged into the list container. |

## Selection Model

Selection is controlled by the caller. The list never mutates `selectedIds` directly and does not maintain a separate internal selection store.

```mermaid
flowchart LR
    State["Caller selectedIds"] --> Render["FilterList renders rows"]
    Render --> Toggle["User toggles an item"]
    Toggle --> Policy{"Multiple?"}
    Policy -->|"Yes"| AddRemove["Add id or remove id"]
    Policy -->|"No"| Replace["Use id or empty array"]
    AddRemove --> Notify["onChange(nextIds)"]
    Replace --> Notify
    Notify --> State
```

### Multi-select behavior

When `multiple` is `true`:

- Selecting an item appends its `id` to the existing `selectedIds` array.
- Clearing an item removes every matching occurrence through `filter`.
- Other selected identifiers remain unchanged.

The implementation appends the identifier when the row reports `selected: true`; it assumes the caller supplies a consistent `selectedIds` collection and item identifiers.

### Single-select behavior

When `multiple` is `false`:

- Selecting an item replaces the selection with an array containing only that item identifier.
- Clearing the active item produces an empty array.
- Selecting a new item therefore clears any previously selected identifier on the next render.

## Interaction Flow

A row can be activated from either the full row surface or the checkbox. The row handles Enter and Space, while the checkbox delegates its checked state to the same callback path.

```mermaid
sequenceDiagram
    participant User
    participant Row as FilterListItem
    participant List as FilterList
    participant Parent as Caller
    User->>Row: Click row or press Enter or Space
    Row->>List: onToggle(nextSelected)
    List->>List: Apply selection policy
    List->>Parent: onChange(nextSelectedIds)
    Parent->>List: Render with updated selectedIds
    List->>Row: Pass selected state
    Row-->>User: Update row and checkbox appearance
```

For a direct checkbox interaction, the Radix checkbox invokes the row's `onToggle` callback with `true` or `false`. Click propagation is stopped before the row click handler runs, avoiding a double toggle.

## Rendering and Styling

`FilterList` renders a full-width vertical container with `role="listbox"`. Each item is rendered in the order supplied by `items`.

`FilterListItem` uses design-system utility classes and applies the following visual states:

- Unselected rows use the normal background and secondary metadata text.
- Selected rows use the accent-secondary background and accent metadata text.
- Disabled rows use reduced opacity and a not-allowed cursor.
- Enabled rows expose a hover background.
- Focus-visible rows expose an accent focus ring.
- A bottom border separates rows except for the final row.
- Long titles are truncated visually while remaining available through the title attribute.
- Metadata values are separated with a decorative bullet marked `aria-hidden="true"`.

The checkbox uses a secondary border and card background when unselected, and an accent border and background with an accent checkmark when selected.

## Accessibility Behavior

The module includes several accessibility affordances:

- The collection is identified as a `listbox`.
- `aria-multiselectable` reflects the `multiple` prop.
- Each row exposes its state with `aria-pressed`.
- Disabled rows expose `aria-disabled` and are removed from the normal tab sequence with `tabIndex={-1}`.
- Enabled rows are keyboard-focusable with `tabIndex={0}`.
- Enter and Space activate an enabled row, with Space's default scrolling behavior prevented.
- The checkbox uses the item title as its accessible label.
- Decorative metadata separators are hidden from assistive technology.
- Both the row and checkbox expose visible focus rings through `focus-visible` styles.

Consumers should preserve unique, stable `id` values and provide meaningful titles so the controlled state and checkbox labels remain unambiguous.

## Data Flow and State Ownership

```mermaid
flowchart TD
    Items["items"] --> Rows["Rendered FilterListItem rows"]
    Selected["selectedIds"] --> Checked["selected = selectedIds.includes(id)"]
    Checked --> Rows
    UserAction["Row or checkbox action"] --> Toggle["handleToggle(id, selected)"]
    Toggle --> Next["Compute next identifier array"]
    Next --> Callback["onChange(next identifiers)"]
    Callback --> Owner["Caller updates state"]
    Owner --> Selected
```

The parent or consuming feature owns the source of truth. This makes the component suitable for URL-backed filters, server queries, form state, or local page state, but those integrations must be implemented by the consumer.

## Usage Pattern

The following example shows the controlled shape expected by `FilterList` without assuming a particular application state library.

```tsx
import { useState } from 'react';
import { FilterList } from '@flamingo-stack/openframe-frontend-core';

type FilterData = {
  category: string;
};

const filterItems = [
  { id: 'open', title: 'Open', meta: [12], data: { category: 'status' } },
  { id: 'closed', title: 'Closed', meta: [8], data: { category: 'status' } },
] satisfies Array<{
  id: string;
  title: string;
  meta: Array<string | number>;
  data: FilterData;
}>;

export function StatusFilter() {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  return (
    <FilterList
      items={filterItems}
      selectedIds={selectedIds}
      onChange={setSelectedIds}
      multiple
    />
  );
}
```

The example demonstrates the component contract only. The `data` field is accepted by the generic item type but is not rendered by `FilterList` itself.

## Operational Considerations

### Controlled updates

`selectedIds` must be updated in response to `onChange`. If a consumer ignores the callback or supplies stale values, the rendered checkbox and row state will not reflect the user's action.

### Identifier uniqueness

Identifiers are used for both React keys and membership checks. They should be unique within one list and stable across renders. Duplicate identifiers can produce ambiguous selection and repeated React keys.

### Disabled items

A disabled item remains visible and retains its supplied selection state, but it cannot be toggled through the row or checkbox. The list does not automatically remove a disabled item's identifier from `selectedIds`; callers must decide whether disabled values should remain selected.

### Empty and metadata-free items

An empty `items` array renders an empty listbox. Omitting `meta` or passing an empty metadata array renders no metadata line. The component does not provide an empty-state message.

### Selection normalization

In multi-select mode, the component does not deduplicate an already duplicated `selectedIds` array before adding a new identifier. Consumers should normalize identifiers if their state can contain duplicates.

## Dependencies

The module relies on the following implementation dependencies:

- `@radix-ui/react-checkbox` supplies the controlled checkbox primitive and indicator behavior.
- The shared `cn` utility merges conditional class names.
- The generated `CheckboxCheckmarkIcon` renders the selected-state checkmark.
- The `@flamingo-stack/openframe-frontend-core` artifact supplies the module to the web application.

The module has no direct data, network, routing, persistence, or analytics dependency.

## Testing Guidance

Tests for consumers or future changes should verify:

1. All supplied items render in order.
2. The selected identifier appears selected.
3. Multi-select adds and removes only the toggled identifier.
4. Single-select replaces the previous identifier and can clear itself.
5. Disabled rows do not respond to click, keyboard, or checkbox interaction.
6. Enter and Space activate enabled rows.
7. Clicking the checkbox produces one state change rather than a row toggle plus a checkbox toggle.
8. Metadata values render in order with visual separators.
9. The listbox and row accessibility attributes match the current selection policy.
10. Custom `className` values are applied without removing the component's state classes.

## Limitations

Ui Filter List intentionally does not provide filtering text search, option virtualization, asynchronous option loading, pagination, URL synchronization, persistence, or an empty-state presentation. Those concerns belong to the consuming feature or to a higher-level component that composes this module.

# Features Filters Dropdown

The Features Filters Dropdown module provides a reusable, client-side filter control for OpenFrame frontend applications. It combines a trigger, grouped filter options, local selection state, responsive positioning, reset and apply actions, and an optional state-management hook.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source of truth is [`filters-dropdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/filters-dropdown.tsx) in the OpenFrame OSS Library.

## Module Scope

This module contains one exported component, its public configuration types, and one convenience hook:

- `FilterOption` describes one selectable option or a visual separator.
- `FilterSection` groups options and defines whether they behave as checkboxes, radio choices, or select-style groups.
- `FiltersDropdownProps` defines the component contract.
- `FiltersDropdown` renders and manages the dropdown interaction.
- `useFiltersDropdown` stores the filters that have been applied by a consumer.

The module does not fetch filter options, serialize filters into URLs, or apply filters to a data set. The parent application supplies sections and decides what `onApply` means.

## Architecture Overview

`FiltersDropdown` separates three responsibilities:

1. **Configuration**: callers provide sections, labels, defaults, counts, and placement preferences.
2. **Interaction state**: the component owns temporary selections while the panel is open and synchronizes externally applied filters.
3. **Application state**: the caller receives the selected values through `onApply`; `useFiltersDropdown` is provided when a small local applied-filter store is sufficient.

```mermaid
flowchart LR
    Consumer["OpenFrame Application"] -->|"sections and callbacks"| Dropdown["FiltersDropdown"]
    Dropdown -->|"temporary selections"| Panel["Filter Panel"]
    Panel -->|"onApply(filters)"| Consumer
    Consumer -->|"currentFilters"| Dropdown
    Hook["useFiltersDropdown"] -->|"appliedFilters and handlers"| Consumer
    Dropdown -->|"portal when floating"| Portal["Portal Container"]
    Dropdown -->|"shared button and portal primitives"| UI["OpenFrame Frontend Core UI"]
```

## Public Data Model

### Filter Option

`FilterOption` has the following fields:

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier used in selection arrays. |
| `label` | `string` | Human-readable option text. |
| `value` | `string \| number \| boolean` | Domain value associated with the option. The component preserves this configuration value but emits option IDs in its filter record. |
| `count` | `number` (optional) | Optional result count shown at the end of the option row. |
| `type` | `'option' \| 'separator'` (optional) | Marks an option as selectable or renders a divider. |

A separator is identified by `type: 'separator'`. Its `id`, `label`, and `value` are not used for selection.

### Filter Section

`FilterSection` defines one group in the panel:

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Key used in the emitted filter record. |
| `title` | `string` | Section heading displayed above the options. |
| `type` | `'checkbox' \| 'radio' \| 'select'` | Controls selection behavior. |
| `options` | `FilterOption[]` | Options rendered in the group. |
| `allowSelectAll` | `boolean` (optional) | Enables the Select All or Deselect All action for checkbox sections. |
| `defaultSelected` | `string[]` (optional) | Option IDs selected when no external current filters are supplied. |

Although `select` is accepted as a section type, the implementation applies the same toggle behavior as a checkbox section. Only `radio` enforces one selected option.

### Applied Filter Record

The component passes a `Record<string, string[]>` to `onApply`. Each property is keyed by `FilterSection.id`, and each array contains selected `FilterOption.id` values.

```typescript
const appliedFilters: Record<string, string[]> = {
  status: ['active', 'pending'],
  priority: ['high'],
};
```

The `value` field is useful to the consuming application when it builds its section configuration, but it is not converted into the callback payload by this component.

## Component Contract

`FiltersDropdown` accepts these principal props:

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `triggerElement` | `ReactNode` (optional) | — | Replaces the default trigger button with caller-provided content. |
| `triggerLabel` | `string` (optional) | `Filters` | Label for the default trigger. |
| `sections` | `FilterSection[]` | required | Filter groups and their options. |
| `onApply` | `(filters: Record<string, string[]>) => void` | required | Receives the current temporary selection when Apply is pressed. |
| `onReset` | `() => void` (optional) | — | Called after local selections are restored to section defaults. |
| `currentFilters` | `Record<string, string[]>` (optional) | — | Externally applied selections restored when the panel opens or when this value changes. |
| `placement` | `'bottom-start' \| 'bottom-end' \| 'bottom'` (optional) | `bottom-start` | Preferred desktop alignment. |
| `responsive` | `boolean` (optional) | `true` | Enables the small-screen fixed layout below the `sm` breakpoint. |
| `floating` | `boolean` (optional) | `false` | Portals the desktop panel and positions it with fixed coordinates. |
| `className` | `string` (optional) | — | Classes applied to the trigger container. |
| `dropdownClassName` | `string` (optional) | — | Additional classes applied to the panel. |

### Trigger Behavior

Without `triggerElement`, the component renders a compact link-style button. Its `aria-expanded` state reflects whether the panel is open. When one or more temporary selections exist, the trigger receives `data-state="active"` so the application theme can emphasize it.

When `triggerElement` is supplied, that node is wrapped in a clickable container. The custom trigger path does not add the default button's `aria-expanded` attribute, so accessible expanded-state semantics should be supplied by the custom trigger when needed.

## Selection Lifecycle

The component maintains a temporary `selectedFilters` record. Opening the panel does not apply changes. Selecting options changes this local record only; Apply sends it to the parent and closes the panel.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> OpenEditing: "Activate trigger"
    OpenEditing --> OpenEditing: "Toggle option"
    OpenEditing --> OpenEditing: "Select all or deselect all"
    OpenEditing --> Closed: "Apply, reset, outside click, or Escape"
    Closed --> Closed: "Restore external currentFilters"
```

### Initialization And Synchronization

On initial render, selection state is initialized in this order:

1. Use `currentFilters` when it is provided.
2. Otherwise create an entry for each section from `defaultSelected`, or an empty array.

Later `currentFilters` changes are compared by serialized content rather than object identity. This prevents a parent that creates an equivalent object on every render from repeatedly overwriting local state. When the serialized content changes, the component replaces its local selection with the externally applied record.

### Checkbox And Select Sections

For checkbox and select sections, selecting an option adds its ID and selecting it again removes its ID. Multiple options can be active at once.

If `allowSelectAll` is true for a checkbox section, the section header displays:

- **Select All** when at least one option is not selected.
- **Deselect All** when every option ID is selected.

The Select All calculation includes every entry in `options`; separator entries should therefore be excluded from a section that uses Select All if they are not intended to participate in selection.

### Radio Sections

For radio sections, selecting an option replaces the section's current array with a one-item array containing that option ID. The rendered control remains a checkbox-shaped visual indicator, but the state transition is single-selection.

### Reset And Apply

- **Reset** restores every section to its `defaultSelected` array, invokes `onReset` when supplied, and closes the panel.
- **Apply** calls `onApply(selectedFilters)` and closes the panel without changing the temporary selection first.
- Applying does not automatically update `currentFilters`; the parent should store the callback result and pass it back when it wants the applied state to be preserved.

## Rendering And Layout

The panel consists of a scrollable options region and a fixed action row:

1. Each section renders a sticky header containing its title and optional Select All action.
2. Options render as row buttons with a custom checkmark indicator, a truncated label, and an optional localized count.
3. The options region is capped at 250 pixels and scrolls independently.
4. Reset and Apply remain below the option list and do not scroll away.

```mermaid
flowchart TD
    Trigger["Trigger"] --> Panel["Dropdown Panel"]
    Panel --> List["Scrollable Option List"]
    List --> SectionHeader["Sticky Section Header"]
    SectionHeader --> Options["Option Rows"]
    Options --> Checkmark["Selection Indicator"]
    Options --> Count["Optional Count"]
    Panel --> Actions["Reset and Apply"]
```

### Desktop Positioning

For a normal desktop panel, positioning is absolute inside the trigger's relatively positioned container:

- `bottom-start` uses the trigger's left edge.
- `bottom-end` uses the trigger's right edge.
- `bottom` centers the panel under the trigger.

When the requested placement does not fit inside the relevant horizontal clipping ancestors, the component can flip between start and end placement. It measures clipping ancestors with `overflow-x` values such as `hidden`, `auto`, `scroll`, or `clip`, rather than assuming the viewport is the only boundary.

### Responsive Positioning

When `responsive` is enabled and the viewport is narrower than 640 pixels, the panel becomes fixed, uses horizontal page margins, and is capped at 320 pixels wide. Its vertical position is measured from the trigger. This allows the panel to remain aligned while surrounding content changes size.

The component listens for window resize events to update the mobile measurement and removes the listener when the responsive behavior is disabled or the component unmounts.

### Floating Positioning

With `floating: true`, the desktop panel is rendered through `createPortal` into the configured portal container, or into `document.body` as a fallback. The panel is fixed rather than absolute, which allows it to escape clipping boxes such as table headers.

Floating placement uses these rules:

- The preferred horizontal alignment is derived from `placement`.
- The panel is clamped to the horizontal room available to the trigger and its clipping context.
- The panel opens below the trigger when the natural height fits there.
- If it does not fit below, it opens above when that side provides more room.
- If neither side can hold the full panel, the options list shrinks while the action row remains available.
- The selected side is held while it can still show the minimum useful panel, avoiding unnecessary flips during scrolling.
- If the trigger's table header scrolls completely out of view, the floating panel closes while preserving unapplied selections for the next opening.

A collision boundary supplied by the surrounding portal system can further constrain the panel, for example to keep an overlay inside a chat panel.

## Open And Close Transitions

Opening and closing are deliberately split into mounting state and visual state:

- `shouldRender` keeps the panel mounted during its exit animation.
- `isVisible` controls opacity and scale classes.
- Opening mounts the closed visual state, then uses two animation frames before switching to the visible state.
- Closing switches to the invisible state immediately and unmounts after 200 milliseconds.
- CSS transitions allow an interrupted transition to continue from its current computed position.

```mermaid
sequenceDiagram
    participant User
    participant Trigger
    participant Component
    participant Browser

    User->>Trigger: Activate trigger
    Trigger->>Component: Set isOpen true
    Component->>Browser: Mount closed panel
    Browser-->>Component: First animation frame
    Component->>Browser: Set isVisible true on second frame
    Browser-->>User: Animate panel open
    User->>Component: Apply, reset, Escape, or outside click
    Component->>Browser: Set isVisible false
    Browser-->>User: Animate panel closed
    Component->>Component: Unmount after 200 ms
```

## Interaction And Accessibility Behavior

The component supports the following dismissal paths:

- Clicking outside the component and, for floating panels, outside the portalled panel.
- Pressing `Escape` while the panel is open.
- Pressing Apply or Reset.
- Automatic close when a floating trigger's visible header leaves its clipping context.

Option rows and actions are rendered with the shared `Button` component. Each custom checkbox exposes `role="checkbox"` and `aria-checked` for its visual state. The default trigger exposes `aria-expanded`; custom trigger consumers should provide equivalent semantics if their trigger is not itself an accessible control.

The outside-click listener is installed after a zero-delay timer. This avoids treating the same pointer interaction that opened the panel as an outside click.

## Convenience Hook

`useFiltersDropdown(initialSections)` is intended for consumers that want to keep applied filter state locally:

```typescript
const {
  appliedFilters,
  handleApply,
  handleReset,
  getActiveFiltersCount,
} = useFiltersDropdown(sections);

return (
  <FiltersDropdown
    sections={sections}
    currentFilters={appliedFilters}
    onApply={handleApply}
    onReset={handleReset}
  />
);
```

The hook:

- Initializes applied state from each section's `defaultSelected` value.
- Replaces applied state when `handleApply` receives a filter record.
- Rebuilds applied state from section defaults in `handleReset`.
- Reports the total number of selected option IDs across all sections through `getActiveFiltersCount`.

The hook does not fetch data or trigger a query. The consuming page remains responsible for using `appliedFilters` to filter records, request data, or update another state store.

## Data And Event Flow

```mermaid
flowchart TD
    Config["FilterSection Configuration"] --> Init["Initialize Local Selection"]
    Applied["currentFilters Prop"] --> Sync["Synchronize By Content"]
    Init --> Render["Render Section Headers and Options"]
    Sync --> Render
    UserAction["Option Interaction"] --> Toggle["Toggle or Replace Section Selection"]
    Toggle --> Render
    Render --> Decision{""Apply or Reset?""}
    Decision -->|"Apply"| Apply["Call onApply with IDs"]
    Decision -->|"Reset"| Reset["Restore Section Defaults"]
    Apply --> Consumer["Parent-Owned Filtering"]
    Consumer --> Applied
    Reset --> OnReset["Call Optional onReset"]
```

## Integration Guidance

### Supplying Sections

Use stable section and option IDs. The IDs are the component's selection keys and are more important to downstream consumers than the display labels.

```typescript
const sections: FilterSection[] = [
  {
    id: 'status',
    title: 'Status',
    type: 'checkbox',
    allowSelectAll: true,
    options: [
      { id: 'active', label: 'Active', value: 'active', count: 42 },
      { id: 'paused', label: 'Paused', value: 'paused', count: 7 },
    ],
  },
  {
    id: 'visibility',
    title: 'Visibility',
    type: 'radio',
    defaultSelected: ['all'],
    options: [
      { id: 'all', label: 'All', value: 'all' },
      { id: 'mine', label: 'Assigned to me', value: 'mine' },
    ],
  },
];
```

### Controlled Applied State

For a controlled integration, pass the last applied record back through `currentFilters`:

```typescript
const [filters, setFilters] = useState<Record<string, string[]>>({});

<FiltersDropdown
  sections={sections}
  currentFilters={filters}
  onApply={setFilters}
  onReset={() => setFilters({})}
  triggerLabel="Filter"
/>
```

Because `currentFilters` is synchronized by serialized content, avoid mutating the record in place. Replace it with a new record when the application changes the applied filter set.

### Choosing Floating Mode

Use the default absolute mode when the panel belongs inside an ordinary layout box. Use floating mode when the trigger is inside an ancestor that clips overflow, such as a data-table header or horizontally scrolling region. If a parent supplies a portal container or collision boundary, keep the dropdown inside that overlay context so its placement remains consistent with surrounding UI.

## Failure Modes And Maintenance Notes

- **A filter does not appear selected after Apply**: pass the callback result back through `currentFilters`; Apply alone does not mutate parent state.
- **A radio section has multiple selected IDs**: normalize the incoming `currentFilters` or defaults before passing them to the component. User interaction itself reduces radio selection to one ID.
- **Select All includes a divider unexpectedly**: separators are represented in the same `options` array. Keep separators out of selectable sections that use Select All, or account for their IDs in the supplied configuration.
- **A custom trigger lacks expanded-state feedback**: add accessible button semantics and an expanded state to the custom trigger.
- **A portalled panel appears in the wrong overlay**: provide the intended portal container through the surrounding frontend-core portal context.
- **A floating panel closes while scrolling**: this is intentional when the trigger's header is no longer visible within its clipping room.
- **Positioning constants drift from styles**: the floating implementation assumes a 320-pixel panel width, an 8-pixel gap, a 250-pixel list cap, and a 200-millisecond transition. Changes to corresponding CSS classes should be kept synchronized with those constants.

## Runtime Dependencies

The module is a library component, not an app-local data feature. At runtime it relies on frontend-core infrastructure for:

- React client rendering, state, effects, refs, portals, and DOM measurements.
- `useIsomorphicLayoutEffect` for pre-paint placement updates.
- `cn` for conditional class composition.
- The generated checkbox checkmark icon.
- Shared `Button` primitives for triggers, option rows, and actions.
- `usePortalContainer` and `useCollisionBoundary` for portal and overlay positioning.

The OpenFrame OSS Frontend consumes this functionality through the pinned `@flamingo-stack/openframe-frontend-core` artifact rather than defining a duplicate implementation locally.

## Source Reference

- [OpenFrame OSS Library `filters-dropdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/filters-dropdown.tsx)

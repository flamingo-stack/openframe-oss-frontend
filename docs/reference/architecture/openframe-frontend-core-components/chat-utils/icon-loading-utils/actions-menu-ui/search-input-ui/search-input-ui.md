# Search Input Ui

The Search Input Ui module provides a reusable, client-side search field for OpenFrame interfaces. It combines text entry, debounced query state, grouped result presentation, keyboard navigation, filter chips, responsive collapse behavior, and accessible popover-based results.

The implementation is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The primary source file is [search-input.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/search-input.tsx).

## Purpose and Scope

Search Input Ui is a presentation and interaction boundary rather than a search-data service. It owns the input experience and communicates with its host through props and callbacks:

- The host supplies the current value, result rows, loading state, optional grouping, and optional filter chips.
- The component manages input state when used in uncontrolled mode, or reflects the supplied value in controlled mode.
- The component debounces the current value for dropdown visibility decisions but reports raw changes immediately.
- The host performs the actual search and handles selected-result navigation or actions.
- The result list is rendered in a Radix popover with a scrollable viewport.

```mermaid
flowchart LR
    Host["Host Search Logic"] -->|"value and results"| Search["Search Input Ui"]
    Search -->|"onChange and onSubmit"| Host
    Search -->|"onResultSelect"| Host
    Search -->|"filter removal"| Host
    Search --> Popover["Results Popover"]
    Search --> Chips["Filter Chips"]
    Popover --> Rows["Search Result Rows"]
```

## Architecture Overview

The module is a single exported React component, `SearchInput`, supported by three public TypeScript contracts:

- `SearchResult` describes a selectable result row.
- `FilterChipData` describes a selected filter rendered inside the field.
- `SearchInputProps` defines configuration, controlled state, callbacks, rendering hooks, and responsive behavior.

The component composes several library primitives and local UI helpers:

| Area | Responsibility | Main dependency in the implementation |
| --- | --- | --- |
| Field shell | Border, adornments, input, clear action, and chip row | `Button`, `Tag`, generated search and clear icons |
| Dropdown | Positioning, open state, collision handling, and animation | Radix Popover |
| Result viewport | Scrollable, height-constrained result area | Radix Scroll Area |
| Results | Empty state, loading rows, grouping, highlighting, and selection | `SearchInputResults` |
| Filter overflow | Measuring chip widths and presenting hidden chips | `useAutoLimitTags`, `HiddenTagsPopup`, `useHiddenTagsList` |
| Responsive interaction | Mobile collapse and expansion | `useSearchCollapse` |
| Query timing | Debounced visibility threshold | `useDebounce` |

## Component Relationships

```mermaid
flowchart TD
    SearchInput["SearchInput"] --> Types["SearchResult and FilterChipData"]
    SearchInput --> Popover["Radix Popover"]
    SearchInput --> ScrollArea["Radix Scroll Area"]
    SearchInput --> Results["SearchInputResults"]
    SearchInput --> AutoTags["useAutoLimitTags"]
    SearchInput --> Collapse["useSearchCollapse"]
    SearchInput --> HiddenTags["HiddenTagsPopup and useHiddenTagsList"]
    SearchInput --> Debounce["useDebounce"]
    SearchInput --> Collision["useViewportCollisionPadding"]
    Results --> ResultRows["Result Rows"]
```

The result-row implementation is delegated to `SearchInputResults`. Search Input Ui passes the flattened result list, optional groups, loading configuration, highlighted index, and selection handlers to that child. This keeps result-row rendering separate from field layout and input event handling.

## Public Data Contracts

### Search Result

`SearchResult` is the normalized shape consumed by the result dropdown:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable result identity. |
| `title` | `string` | Primary result label. |
| `description` | `string` | Optional supporting text. |
| `path` | `string` | Optional route or path associated with the result. |
| `type` | `string` | Optional result category or kind. |
| `icon` | `ReactNode` | Optional result icon. |
| `metadata` | `Record<string, unknown>` | Optional host-defined result metadata. |

`metadata` is intentionally open-ended. Search Input Ui does not interpret it; custom result rendering or the host may use it.

### Filter Chip Data

`FilterChipData` represents a selected filter shown before the text input:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier passed to `onFilterRemove`. |
| `label` | `string` | Visible chip label. |
| `variant` | `selected \| category \| subcategory \| tag` | Optional visual category. |
| `loading` | `boolean` | Optional loading presentation while the host resolves the label. |

The component maps chip variants to Tag variants. `selected` uses the primary style, `tag` uses the badge style, and `category` or `subcategory` use the outline style.

## Search Input Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `placeholder` | `string` | `Search...` | Placeholder when no chips are present. |
| `value` | `string` | — | Controlled value. |
| `defaultValue` | `string` | `''` | Initial value for uncontrolled mode. |
| `onChange` | `(value: string) => void` | — | Receives every raw input change. |
| `onSubmit` | `(value: string) => void` | — | Receives Enter submissions and an empty string when existing text is cleared. |
| `results` | `SearchResult[]` | `[]` | Rows displayed by the dropdown. |
| `isLoading` | `boolean` | `false` | Replaces result-list semantics with loading presentation. |
| `loadingRows` | `number` | `8` | Number of loading rows drawn by the result view. |
| `onResultSelect` | `(result, modifiers?) => void` | — | Called for mouse or keyboard result selection. |
| `debounceMs` | `number` | `300` | Debounce interval used for query threshold evaluation. `0` disables debounce. |
| `renderResult` | `(result, isHighlighted) => ReactNode` | — | Custom result-row renderer. |
| `groupBy` | `(result) => string` | — | Derives a group key while retaining a flat keyboard-selection order. |
| `emptyResultsText` | `string` | `No results found` | Empty-state text after the minimum query length is met. |
| `showDropdown` | `boolean` | automatic | Overrides automatic dropdown visibility when supplied. |
| `filterChips` | `FilterChipData[]` | `[]` | Chips rendered before the input. |
| `onFilterRemove` | `(id: string) => void` | — | Removes a chip selected by the user. |
| `startAdornment` | `ReactNode` | Search icon | Replaces the leading search icon. |
| `endAdornment` | `ReactNode` | — | Adds content after the clear action. |
| `className` | `string` | — | Adds classes to the outer container. |
| `dropdownClassName` | `string` | — | Adds classes to the results popover. |
| `minQueryLength` | `number` | `2` | Minimum debounced characters for automatic dropdown display. |
| `disabled` | `boolean` | `false` | Disables input and dropdown interaction, chip removal, and clearing. |
| `collapsible` | `boolean` | `false` | Allows a phone-width field to collapse to its search icon. |
| `limitTags` | `number \| auto` | `auto` | Maximum visible chip count or measured automatic capacity. |
| `getLimitTagsText` | `(more: number) => ReactNode` | `+N` | Customizes the hidden-chip count badge. |

## State Model

Search Input Ui has three categories of state:

1. **Host-facing value state**: controlled through `value` and `onChange`, or stored internally from `defaultValue` when `onChange` is absent.
2. **Interaction state**: popover open state, highlighted result index, hidden-chip popup state, and responsive collapse state.
3. **Derived state**: debounced query, dropdown visibility, visible and hidden chip slices, grouped results, and accessibility identifiers.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Typing: "input changes"
    Typing --> Searching: "debounced query meets threshold"
    Searching --> ResultsVisible: "dropdown opens"
    Searching --> EmptyState: "no results"
    ResultsVisible --> Highlighted: "ArrowDown or ArrowUp"
    Highlighted --> ResultsVisible: "highlight changes"
    ResultsVisible --> Selected: "Enter or result click"
    Highlighted --> Selected: "Enter"
    Selected --> Empty: "selection closes dropdown"
    Typing --> Empty: "clear or delete all text"
    ResultsVisible --> Empty: "Escape"
    EmptyState --> Empty: "Escape"
```

The component resets the highlighted index when the result-list length changes. It performs this reset during rendering so the current render does not briefly expose a stale highlighted row to an Enter key event.

## Query and Dropdown Flow

The displayed dropdown is controlled by `dropdownVisible`:

- It is always hidden when `disabled` is true.
- It is hidden while the field is collapsed.
- `showDropdown` overrides automatic visibility when provided.
- Otherwise, the popover requires the field to be open and the debounced value to meet `minQueryLength`.

The raw value is passed immediately to `onChange`, while the debounced value is used only for the automatic minimum-length check. Clearing an existing value calls `onSubmit('')` so a previously submitted query is not left applied by the host.

```mermaid
sequenceDiagram
    participant User
    participant Input as SearchInput
    participant Host
    participant Popover
    User->>Input: Types a query
    Input->>Host: onChange(raw value)
    Input->>Input: Debounce current value
    Input->>Popover: Open when threshold is met
    Host->>Input: Supplies loading or result state
    Input->>Popover: Render loading, empty, or result rows
    User->>Input: Selects a row
    Input->>Host: onResultSelect(result, modifiers)
    Input->>Popover: Close dropdown
```

## Keyboard and Pointer Interaction

### Keyboard Behavior

| Key | Behavior |
| --- | --- |
| `ArrowDown` | Opens the field if needed and advances the highlighted result, wrapping to the first row. |
| `ArrowUp` | Moves to the previous result, wrapping to the last row. |
| `Enter` | Selects the highlighted result, or calls `onSubmit` with the current value when no row is highlighted. |
| `Escape` | Closes the dropdown and clears highlighting. An empty collapsible field also collapses. |
| `Backspace` | Removes the last filter chip when the text value is empty and chip removal is available. |

The input exposes the highlighted result through `aria-activedescendant`. Result rows are identified using the list identifier and their flattened index.

### Pointer Behavior

- Clicking the field focuses the input and opens the search interaction unless the field is disabled.
- Clicking the clear button empties the value, calls `onSubmit('')` when appropriate, and returns focus to the input.
- Clicking a result forwards mouse modifier state, including command, control, shift, alternate, and button values.
- Clicking the overflow badge opens the hidden-chip popup and closes the search dropdown first.
- Interactions inside the field container are kept from being treated as outside-popover interactions.

The modifier payload exists because result rows are rendered as option-like elements rather than native anchors. A host can use the payload to preserve command-click, control-click, shift-click, or middle-click navigation semantics.

## Result Presentation

Search Input Ui keeps two result representations:

- `flatResults` preserves the original array order for keyboard navigation and selection.
- `groups` is an optional `Map` created from `groupBy`, allowing the result renderer to display headings or sections without changing the selection index space.

The result popover uses a viewport capped at 320 pixels and a width matching the trigger. It uses viewport collision padding from `useViewportCollisionPadding` and continuously updates its position so the list follows a mobile viewport when the software keyboard changes the available space.

Loading state is intentionally not wrapped in a listbox role. Once loading finishes, the result container exposes `role="listbox"` and result rows can expose their option semantics through the delegated result component.

## Filter Chip and Overflow Handling

The field supports inline filters before the text input. Chip layout is measured off-screen so the component can reserve room for the input and determine how many chips fit.

The algorithm is:

1. Measure the placeholder and all chip widths.
2. Calculate the visible chip capacity from `limitTags` and available width.
3. Keep at least one chip visible whenever chips exist.
4. Render remaining chips behind a `+N` badge or a custom `getLimitTagsText` result.
5. Position the hidden-chip popup below the overflow badge.
6. Remove chips through `onFilterRemove` and close the popup when its last hidden chip is removed.

The popup is outside the field's overflow-hidden chip row. A layout effect recalculates its horizontal position after every commit, which keeps it aligned when chip removal changes the badge position.

## Collapsible Mobile Behavior

When `collapsible` is enabled, the field can appear as a square magnifier at phone-width breakpoints. The component expands on tap, focuses the input, and remains expanded while it contains text or a filter chip. It can collapse after focus leaves an empty field or when Escape is pressed.

At wider breakpoints the field remains visible even when it is logically collapsible. This prevents a magnifier-only control from replacing a useful search field on larger layouts. The collapsed state hides the input and end-adornment region while preserving the field's own height to avoid layout movement.

## Accessibility

Search Input Ui includes several accessibility behaviors:

- The collapsed trigger uses the search placeholder as its accessible label.
- The input supplies `aria-autocomplete="list"` unless the host explicitly disables the dropdown with `showDropdown={false}`.
- `aria-controls` is attached only when a non-loading result list is visible.
- `aria-activedescendant` identifies the highlighted result.
- The overflow badge announces the number of hidden selected filters.
- The clear action is labeled `Clear search`.
- The input is natively disabled in read-only mode, and the clear and chip-removal affordances are removed.
- Result loading avoids advertising a listbox before selectable options exist.

Hosts should provide meaningful placeholder text and ensure that custom result renderers preserve the result identity and highlighted-state cues expected by the result-list implementation.

## Controlled and Uncontrolled Usage

Use controlled mode when the host owns query state, performs server-side searches, or needs to synchronize the field with URL or application state. Supply `onChange` and read the current value from `value`.

```typescript
<SearchInput
  value={query}
  onChange={setQuery}
  results={results}
  isLoading={isLoading}
  onSubmit={submitSearch}
  onResultSelect={selectResult}
/>
```

Use uncontrolled mode for a self-contained field initialized with a known value. Supply `defaultValue` and omit `onChange`.

```typescript
<SearchInput
  defaultValue="printer"
  results={results}
  onSubmit={submitSearch}
  onResultSelect={selectResult}
/>
```

In either mode, the host remains responsible for retrieving results and deciding what selecting a result means.

## Integration Guidance

### Server-Backed Search

For server-backed search, connect `onChange` to host state, use `debounceMs` to limit request frequency, and pass request status through `isLoading`. The component does not cancel requests or decide which response is current, so the host should protect against stale responses when requests can complete out of order.

### Grouped Results

Provide `groupBy` when result categories should be displayed separately. Return a stable, human-readable group key. Keyboard navigation still follows the original `results` order, so the host should keep that order intentional.

### Filtered Lists

Pass resolved filters through `filterChips` and implement `onFilterRemove`. When a filter label is still being resolved, set `loading: true`; this lets the chip retain its layout while communicating that its label is pending.

### Custom Rows

Use `renderResult` when the default row presentation does not contain enough context. The callback receives the result and whether it is currently highlighted. Selection remains centralized in Search Input Ui, so custom rendering should focus on display rather than duplicating selection logic.

## Operational Considerations

- Set `minQueryLength` according to the cost and usefulness of short searches. The default is two characters.
- Set `loadingRows` to the result limit used by the host when a loading skeleton should reflect the expected response size.
- Preserve stable result identifiers so the delegated result list can produce reliable option identifiers.
- Keep `onSubmit` idempotent because it can be invoked by Enter and by clearing an already-submitted query.
- Treat the `onResultSelect` modifier payload as optional because keyboard selection supplies an empty or absent modifier object rather than mouse event state.
- Test the field with a software keyboard viewport when using mobile layouts, since the popover intentionally tracks viewport changes.

## Failure Modes and Boundaries

Search Input Ui does not provide an API client, caching, request cancellation, ranking, URL synchronization, or navigation. Those concerns belong to the host application or an adjacent search module.

Common integration mistakes include:

- Supplying `value` without an `onChange` callback and expecting the field to update itself. Controlled behavior is enabled by the presence of `onChange`.
- Assuming `results` automatically refreshes from the query. The host must perform the search and pass new results.
- Treating `onSubmit('')` as an incidental event. It is deliberate and clears the host's previously applied search.
- Ignoring mouse modifiers when implementing navigation. Result rows do not receive native anchor behavior automatically.
- Using an unstable `groupBy` result, which can produce confusing group headings even though selection order remains stable.

## Source Reference

The implementation and public contracts documented here come from the `openframe-frontend-core` library source:

- [Search Input Ui implementation and types](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/search-input.tsx)

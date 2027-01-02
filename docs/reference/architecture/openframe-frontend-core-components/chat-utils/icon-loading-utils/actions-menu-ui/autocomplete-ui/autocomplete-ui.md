# Autocomplete Ui

## Overview

The **Autocomplete Ui** module provides a reusable, client-side autocomplete field for OpenFrame applications. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is assembled from two related components:

- `Autocomplete`, the complete single-select and multi-select field.
- `AutocompleteToggle`, the field-height toggle control that displays a chevron or loading spinner.

The module supports local filtering, server-side search, keyboard navigation, asynchronous loading states, creatable values, deletion of unselected options, validation feedback, and responsive multi-value tag presentation.

The implementation is defined in the OpenFrame OSS Library rather than in this repository:

- [`autocomplete.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/autocomplete.tsx)
- [`autocomplete-toggle.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/autocomplete-toggle.tsx)

## Architecture Overview

Autocomplete Ui is a controlled selection surface around a text input and a Radix popover. The field owns transient interaction state, while the host application owns selected values and receives changes through callbacks.

```mermaid
flowchart LR
    Host["Host Application"] -->|"value and options"| Autocomplete["Autocomplete"]
    Autocomplete -->|"renders"| Anchor["Field Anchor and Input"]
    Autocomplete -->|"opens"| Popover["Popover Option List"]
    Autocomplete -->|"delegates"| Toggle["Autocomplete Toggle"]
    Autocomplete -->|"uses"| SearchState["Search and Selection State"]
    Popover -->|"shows"| Options["Options or Loading Rows"]
    Anchor -->|"reports"| Host
    Toggle -->|"opens or closes"| Popover
```

### Runtime Boundaries

| Boundary | Responsibility |
| --- | --- |
| Host application | Supplies options, selected value or values, loading state, and change handlers. |
| `Autocomplete` | Manages input text, open state, highlighted option, filtering, selection, creation, and clearing. |
| `AutocompleteToggle` | Renders the right-edge affordance and prevents the caret from losing focus when the toggle is clicked. |
| Radix Popover | Positions the option list, handles collision-aware placement, and coordinates outside interaction. |
| Shared OpenFrame UI primitives | Provide fields, buttons, tags, loading regions, truncation, scrolling, and design-token styling. |

## Core Components

### Autocomplete

`Autocomplete` is a generic component parameterized by the option value type. Its option model is conceptually:

```typescript
interface AutocompleteOption<T = string> {
  label: string;
  value: T;
  icon?: ReactNode;
  description?: ReactNode;
}
```

The `label` is the primary displayed text and the `value` is the application-owned identity. An optional `icon` appears in the default option row and can also become the selected single-value adornment. An optional `description` provides a secondary line for contextual information such as an email address, location, or related entity.

The component exposes two mutually exclusive selection modes:

- **Single select**: `value` is `T | null`, and `onChange` receives `T | null`.
- **Multiple select**: `multiple` is `true`, `value` is `T[]`, and `onChange` receives the updated array.

The component forwards a ref to its outer field container, allowing an enclosing form or validation flow to locate the control.

### Autocomplete Toggle

`AutocompleteToggle` is the right-edge control used by `Autocomplete`. It is intentionally removed from the tab order because keyboard users operate the field through the input and arrow keys.

Its behavior is state-dependent:

- Displays a spinning loader while options are loading.
- Otherwise displays a downward chevron.
- Rotates the chevron when the list is open.
- Uses invalid, accent, or secondary text colors according to field state.
- Closes an open list when its button is clicked.
- Leaves opening behavior to the field when the list is closed.
- Can render only the loading icon when `showChevron` is false.

The toggle prevents default mouse-down behavior so focus remains on the input and reopening does not occur as a side effect of focus returning to the field.

## Selection Modes

### Single Select

Single-select mode is the default. The field displays the selected option label when closed and changes the selection immediately when an option is chosen. The list closes after a selection.

Important single-select controls include:

| Prop | Purpose |
| --- | --- |
| `value` | Current selected value or `null`. |
| `onChange` | Receives the selected value or `null` after clearing. |
| `clearOnOpen` | Clears the input when opening by default. When false, the selected label remains available as the initial query. |
| `freeSolo` | Allows Enter to commit the typed text when no listed option is selected. |
| `selectedOptions` | Supplies metadata for selected values that are not in the current server response. |

When no explicit `startAdornment` is supplied, the selected option's icon is used automatically. This keeps the closed field and its option list visually consistent.

### Multiple Select

Multi-select mode uses tags inside the field and keeps the option list open after a selection by default. Selecting an already-selected option toggles it off.

Important multi-select controls include:

| Prop | Purpose |
| --- | --- |
| `maxItems` | Prevents additional selections after the configured limit. |
| `closeOnSelect` | Closes the list after a pick when enabled. |
| `renderTag` | Replaces the default tag label rendering. |
| `limitTags` | Sets a numeric visible-tag limit or enables automatic width-based calculation with `auto`. |
| `getLimitTagsText` | Customizes the overflow indicator such as `+3`. |
| `wrapTags` | Keeps all tags visible by allowing the field to grow vertically. |
| `onDeleteOption` | Enables deletion controls for unselected option rows. |

When tags do not fit, the field displays an overflow button. That button opens a separate hidden-tags popup, where selected values can be reviewed and removed without changing the option list itself.

## Input and Filtering Flow

The input may be controlled with `inputValue` or left uncontrolled. Every input transition can be observed through `onInputChange`, which identifies whether the change came from typing, a reset, or clearing.

```mermaid
flowchart TD
    Start["User focuses or types"] --> Open["Open the option list"]
    Open --> Mode{{"Search mode?"}}
    Mode -->|"Local"| Local["Apply filterOptions or label matching"]
    Mode -->|"Server"| Server["Call onSearchChange with the raw query"]
    Local --> Render["Render filtered options"]
    Server --> Settled["Keep the last settled list while loading"]
    Settled --> Render
    Render --> Choice{{"Selection action?"}}
    Choice -->|"Pick"| Reset["Update value and reset query"]
    Choice -->|"Create"| Create["Commit a new value"]
    Choice -->|"Clear"| Clear["Clear value and query"]
    Choice -->|"Escape or close"| Close["Close and restore the field"]
```

### Local Filtering

By default, a non-empty input is matched case-insensitively against each option's `label`. A caller can replace that behavior with `filterOptions`, or bypass client-side filtering with `disableClientFilter`.

### Server Search

Providing `onSearchChange` switches the component into server-search mode:

- The callback receives the raw query on each distinct keystroke.
- Resets, closing, Escape, selection, and clearing report an empty query.
- The component does not apply local filtering to the server response.
- The caller is responsible for debouncing and fetching options.
- While a request is loading, the last settled option list remains visible when available.
- Loading rows appear when there is no settled list to display.
- `selectedOptions` preserves labels and icons for selected values absent from the current response.

`useSettledOptions` and `useRememberedSelection` provide the continuity needed for this behavior.

## Loading and Empty States

Autocomplete Ui distinguishes between loading the field itself and loading search results:

- `fieldLoading` renders a field-shaped skeleton instead of the interactive control.
- The surrounding loading scope can produce the same skeleton behavior.
- `loading` keeps the field present and shows loading rows in the popover.
- `loadingText` supplies the accessible status label.
- `loadingRows` controls the number of placeholder rows.
- `noOptionsText` is displayed when there are no results and creation or free-solo guidance does not apply.

A server search with an existing settled result keeps those results visible during a request, preventing the list from flashing into an empty state.

## Creatable and Deletable Options

Creatable behavior is opt-in through `creatable`. When the trimmed input is non-empty and no option matches, the list offers a `+ Create` row. Selecting it:

1. Validates the optional `maxCreateLength` limit.
2. Adds the trimmed value to the selected value or values.
3. Clears the query and closes the list.
4. Calls `onCreateOption` so the host can persist the new option.

`freeSolo` is a separate behavior. It permits pressing Enter to select typed text without requiring a visible create row.

When `onDeleteOption` is provided, unselected rows receive a delete action. The callback receives the option value, and `isDeletingOption` disables delete buttons while the host performs its operation. Selected options do not show delete buttons, avoiding ambiguity between deleting an option from the data source and removing a selection.

## Keyboard and Pointer Interaction

| Interaction | Behavior |
| --- | --- |
| Focus | Opens the list and focuses the input. |
| Arrow Down | Opens the list if necessary and advances the highlight, wrapping to the first option. |
| Arrow Up | Moves the highlight upward, wrapping to the last option. |
| Enter | Selects the highlighted option, creates a value, or commits free-solo text when applicable. |
| Escape | Closes the list, clears or restores the query according to `clearOnOpen`, and removes the highlight. |
| Field click | Focuses the input and opens the list. |
| Toggle click while open | Closes the list without moving focus away from the input. |
| Option click | Selects or toggles the option. |
| Option hover | Updates the highlighted option. |
| Clear button | Clears the selected value or values and the active query. |

The highlighted index is reset synchronously when the option count changes. This prevents a stale index from selecting a different row when a new result set arrives between renders.

## Layout, Accessibility, and Responsive Behavior

The field uses a shared `FieldWrapper`, including label, error, and invalid-field conventions. The anchor exposes `data-invalid` when `invalid` or `error` is present, allowing form-level validation behavior to recognize it.

The option list uses a listbox structure when it contains options. Loading content is instead exposed through a loading region so placeholder rows are not announced as selectable options. Each option is marked with `role="option"` and reports its selected state through `aria-selected`.

The popover uses viewport collision padding and continuously updates its position. This is especially important when the input is near the viewport edge or when a mobile keyboard changes the available visible area.

Responsive behavior includes:

- Smaller and larger field and icon sizes at mobile and desktop breakpoints.
- A bounded scroll viewport for long option lists.
- Truncated labels and descriptions to protect row layout.
- Automatic tag measurement based on available width.
- Optional wrapped tags for fields where readability is more important than a single-line height.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: focus, click, or Arrow Down
    Open --> Open: type or move highlight
    Open --> Closed: select in single mode
    Open --> Open: select in multiple mode
    Open --> Creating: choose create row
    Creating --> Closed: commit value
    Open --> Closed: Escape, outside close, or toggle
    Closed --> Loading: fieldLoading or loading scope
    Loading --> Closed: field data arrives
    Open --> Loading: search request with no settled options
    Loading --> Open: settled options arrive
```

## Integration Guidance

A host should treat selection as the source of truth and keep option identity stable. For server search, the host should debounce `onSearchChange`, replace `options` with the response, and use `selectedOptions` when the response does not contain every selected value.

A typical integration shape is:

```tsx
<Autocomplete
  label="Assignee"
  options={assigneeOptions}
  value={selectedAssignee}
  onChange={setSelectedAssignee}
  onSearchChange={searchAssignees}
  loading={assigneesLoading}
  selectedOptions={selectedAssigneeOption ? [selectedAssigneeOption] : []}
/>
```

The component does not persist options, debounce requests, or decide how newly created values are stored. Those responsibilities remain with the consuming feature.

## Dependency and Ownership Notes

Autocomplete Ui is part of the published `@flamingo-stack/openframe-frontend-core` package consumed by the OpenFrame OSS Frontend application. Its implementation composes these library capabilities:

- Radix Popover for anchored dropdown behavior.
- Radix Scroll Area for the bounded option viewport.
- Shared OpenFrame field, button, tag, loading, truncation, and icon components.
- `useAutoLimitTags` for responsive multi-select tag measurement.
- `useViewportCollisionPadding` for viewport-aware popover placement.
- `useSettledOptions` and `useRememberedSelection` for server-search continuity.
- `useHiddenTagsList` for the overflow-tag removal surface.

No additional sub-module documentation is generated because Autocomplete Ui is a focused two-file component module with no child module in the supplied tree.

## Source Reference

The authoritative implementation and types are maintained in the OpenFrame OSS Library:

- [`Autocomplete` implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/autocomplete.tsx)
- [`AutocompleteToggle` implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/autocomplete-toggle.tsx)

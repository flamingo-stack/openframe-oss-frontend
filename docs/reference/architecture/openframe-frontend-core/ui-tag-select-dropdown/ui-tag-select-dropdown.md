# Ui Tag Select Dropdown

The Ui Tag Select Dropdown module provides a reusable multi-select tag picker for OpenFrame interfaces. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by the frontend application as a client-side React component.

The component combines a button trigger, a non-modal Radix popover, an auto-focused search field, a keyboard-accessible option list, inline tag creation, and optional deletion controls. The caller owns the selected tag chips and receives the complete next selection through `onChange`.

## Module Scope

The module contains three exported definitions from the library source file:

| Definition | Role |
| --- | --- |
| `TagSelectDropdown` | Renders and coordinates the interactive multi-select dropdown. |
| `TagSelectDropdownProps` | Defines configuration, state, callbacks, and presentation options. |
| `TagSelectOption` | Defines the identifier and display label for a selectable tag. |

Source: [tag-select-dropdown.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tag-select-dropdown.tsx)

## Architectural Position

Ui Tag Select Dropdown is a presentation and interaction component rather than a data-fetching module. The consuming application supplies the available tags, selected identifiers, mutation callbacks, and loading state. The component transforms that input into a searchable and ordered option list, then delegates persistence to the callbacks.

```mermaid
flowchart LR
    App["Frontend Application"] -->|"options and selectedIds"| Dropdown["TagSelectDropdown"]
    Dropdown -->|"onChange(nextIds)"| App
    Dropdown -->|"onCreate(name)"| Create["Tag Creation Handler"]
    Dropdown -->|"onDelete(id)"| Delete["Tag Deletion Handler"]
    Dropdown --> Radix["Radix Popover"]
    Dropdown --> Input["Search Input"]
    Dropdown --> Portal["Portal Container"]
```

The module is part of the OpenFrame OSS Frontend application but its implementation comes from the separately published OpenFrame frontend core library. The repository ecosystem records the dependency as `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Component Responsibilities

### Trigger And Popover

`TagSelectDropdown` renders an outline, small button with a plus icon. The button opens and closes a Radix popover. The popover is non-modal, which allows interaction patterns that do not trap the rest of the page behind a modal layer.

The popover is mounted through `PopoverPrimitive.Portal`. When a portal container is available, the component uses it; otherwise, Radix receives an undefined container and applies its default behavior. The content is aligned according to `align`, uses a six-pixel side offset, and is constrained by the available viewport height.

### Search And Filtering

The component maintains an internal `search` string. The visible query is the trimmed value of that string, so leading and trailing whitespace does not affect filtering or creation.

Filtering is case-insensitive and compares the query with each option label. An empty query returns every option. The filtered result is memoized against `options` and the normalized query.

The input is auto-focused when the popover opens. Pressing Enter creates the queried tag when creation is available and valid.

### Selection Ordering

Selected options are moved to the beginning of the visible list while preserving the relative order produced by the filtered input. Unselected options follow them. This keeps current selections easy to find without changing the caller's underlying option collection.

### Selection Toggling

Each option is represented as an accessible listbox option. Clicking an option, pressing Enter, or pressing Space toggles its identifier:

- If the identifier is already selected, it is removed.
- If the identifier is not selected, it is appended.
- `onChange` receives the complete resulting array.

The component does not mutate `selectedIds` in place. It creates a new array for each toggle, leaving ownership of the controlled selection with the caller.

### Creation

Creation is enabled only when all of the following are true:

1. `onCreate` is supplied.
2. The normalized query is not empty.
3. No existing option has a case-insensitive label equal to the query.
4. The query does not exceed `maxCreateLength`, when a maximum is supplied.

When creation is valid, an inline row displays `Create “query”`. Selecting that row or pressing Enter calls `onCreate(query)` and clears the search field. The component does not add the new option itself; the caller is expected to persist it and update `options`.

If the query exceeds the configured maximum, the create row becomes an error message showing the maximum character count. If no options match and creation is unavailable, the component displays `No tags found`.

### Deletion

When `onDelete` is supplied, unselected options expose a hover-visible trash button. The delete control stops propagation so deleting a tag does not also toggle its selection. The control is disabled while `isDeleting` is true.

Selected options do not display the delete button. This prevents the row's deletion action from competing with the selected-state interaction and leaves selected-tag removal to the surrounding UI or its own controls.

## Data And State Flow

The component uses controlled inputs for the option collection and selection, while maintaining only transient interaction state internally.

```mermaid
flowchart TD
    Props["Caller Props"] --> Normalize["Trim Search Query"]
    Search["Internal Search State"] --> Normalize
    Normalize --> Filter["Case-Insensitive Filtering"]
    Props --> Filter
    Filter --> Order["Selected Options First"]
    Props --> Order
    Order --> List["Rendered Option List"]
    List --> Toggle["Toggle Identifier"]
    Toggle --> Change["onChange(nextIds)"]
    Normalize --> CreateCheck["Creation Eligibility"]
    CreateCheck --> CreateRow["Create Row or Length Error"]
    CreateRow --> Create["onCreate(query)"]
    List --> Delete["onDelete(id)"]
```

### Internal State

| State or derived value | Description |
| --- | --- |
| `isOpen` | Controls the Radix popover's open state. |
| `search` | Stores the raw text entered in the search field. |
| `query` | Trimmed version of `search`, used for filtering and creation. |
| `filtered` | Options whose labels contain the query, ignoring case. |
| `ordered` | Filtered options with selected entries moved to the front. |
| `showCreate` | Indicates that a valid creation candidate should be considered for display. |
| `isCreateTooLong` | Indicates that the candidate exceeds `maxCreateLength`. |
| `canCreate` | Indicates that the create action can be invoked. |

When the popover closes, the component clears a non-empty search value during rendering. This avoids retaining a stale query when the popover closes and reopens without unmounting, including the frame in which a reopened field could otherwise show the old query.

## Public API

### `TagSelectOption`

```typescript
interface TagSelectOption {
  id: string;
  label: string;
}
```

`id` is the stable value used in `selectedIds` and callback payloads. `label` is the human-readable value used for display, filtering, duplicate-create detection, and the delete button's accessible label.

### `TagSelectDropdownProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `options` | `TagSelectOption[]` | Required | All selectable tags. |
| `selectedIds` | `string[]` | Required | IDs currently selected by the caller. |
| `onChange` | `(ids: string[]) => void` | Required | Receives the next complete selection after a toggle. |
| `onCreate` | `(name: string) => void` | Omitted | Enables the inline create action. |
| `maxCreateLength` | `number` | Omitted | Limits the normalized name used for creation. |
| `onDelete` | `(id: string) => void` | Omitted | Enables deletion controls for unselected rows. |
| `isCreating` | `boolean` | `false` | Disables the create row while creation is in progress. |
| `isDeleting` | `boolean` | `false` | Disables delete buttons while deletion is in progress. |
| `triggerLabel` | `string` | `Add Tags` | Text displayed in the trigger button. |
| `searchPlaceholder` | `string` | `Search or create tags...` | Placeholder displayed in the search input. |
| `disabled` | `boolean` | `false` | Disables the trigger button. |
| `align` | `'start' \| 'center' \| 'end'` | `start` | Popover alignment relative to the trigger. |
| `className` | `string` | Omitted | Additional classes forwarded to the trigger button. |

## Interaction Process

```mermaid
sequenceDiagram
    participant User
    participant Trigger
    participant Dropdown
    participant Caller
    User->>Trigger: Click Add Tags
    Trigger->>Dropdown: Open popover
    Dropdown->>Dropdown: Focus search field
    User->>Dropdown: Type query
    Dropdown->>Dropdown: Filter and reorder options
    User->>Dropdown: Toggle option
    Dropdown->>Caller: onChange(nextIds)
    Caller-->>Dropdown: Render updated selectedIds
    User->>Dropdown: Choose create row
    Dropdown->>Caller: onCreate(query)
    Caller-->>Dropdown: Refresh options after persistence
```

## Layout, Collision, And Responsive Behavior

The content panel has a fixed width of `w-72`, a maximum height based on Radix's available viewport height, and a scrollable option region capped at `max-h-72`. The search field remains fixed at the top while the option list scrolls independently.

The component calls `useViewportCollisionPadding` and passes the result to Radix as `collisionPadding`. It also sets `updatePositionStrategy` to `always`. Together, these settings allow the popover to follow viewport changes, including mobile software-keyboard movement while the search field is focused.

The portal target comes from `usePortalContainer`, allowing the consuming application to place overlays within its preferred stacking or layout container. The popover uses a high stacking level and animated open and close transitions.

## Accessibility Behavior

The implementation provides several accessibility affordances:

- The option region uses `role="listbox"`.
- Each tag row uses `role="option"` and reports selection with `aria-selected`.
- Option rows use `tabIndex={0}` and support Enter and Space activation.
- Delete buttons receive an accessible label containing the tag name.
- The search input is auto-focused when the dropdown opens.
- The trigger and destructive actions are disabled when their corresponding states require it.

The component does not expose a separate selection-label prop or render selected chips. The documentation comment explicitly establishes that selected chips are rendered by the caller, allowing the surrounding form or page to choose the appropriate chip layout and removal behavior.

## Styling And Visual States

The implementation uses the shared button and input primitives from the frontend core library, plus the library's `cn` class composition helper. Its visual states include:

- Outline trigger with a plus icon.
- Search field with a search icon and no independent border.
- Selected rows with an accent label, check icon, and hover background.
- Unselected rows with primary text and an optional error-colored trash icon.
- Create rows with an accent plus icon and accent label.
- Invalid create attempts with an error-colored maximum-length message.
- Empty search results with secondary text.

The popover uses OpenFrame design tokens such as `ods-border`, `ods-card`, `ods-bg-hover`, `ods-accent`, `ods-error`, and spacing variables rather than hard-coded application colors.

## Integration Guidance

A consumer should treat `options` and `selectedIds` as controlled values:

1. Load or derive the available tags.
2. Pass stable tag identifiers and labels through `options`.
3. Pass the current selection through `selectedIds`.
4. Persist the complete array received by `onChange`.
5. Persist newly created names from `onCreate`, then refresh `options`.
6. Persist deletions from `onDelete`, then remove the deleted option or refresh the source.
7. Use `isCreating` and `isDeleting` to prevent duplicate asynchronous actions.

Because duplicate detection is label-based and case-insensitive, consumers should apply any server-side uniqueness rules consistently with that behavior. The component does not reconcile newly created or deleted records on its own.

## Edge Cases And Maintenance Notes

- A query containing only whitespace behaves as an empty query.
- Creation is not offered when the query matches an existing label case-insensitively, even if identifiers differ.
- `maxCreateLength` applies to the trimmed query, not the raw input including surrounding whitespace.
- Deletion controls appear only for unselected options.
- A selected identifier that is absent from `options` is not rendered as a row; the caller remains responsible for keeping the selection and option set consistent.
- Option identity is based on `id`, while search and duplicate creation are based on `label`.
- The search query is cleared after a successful create and whenever the popover closes.
- `onCreate` and `onDelete` are callback boundaries; persistence, error reporting, and option refresh remain outside this module.

## Related Library Boundaries

The module directly relies on the following implementation boundaries in `@flamingo-stack/openframe-frontend-core`:

- Radix Popover primitives provide trigger, portal, content positioning, collision handling, and open-state coordination.
- `useViewportCollisionPadding` provides viewport-aware collision padding.
- `usePortalContainer` provides the optional overlay mount target.
- Shared `Button` and `Input` primitives provide consistent control behavior and styling.
- Generated icon components provide the plus, search, check, and trash affordances.
- The shared `cn` utility composes conditional utility classes.

These dependencies are implementation details of the library artifact. The application-facing contract remains the `TagSelectDropdownProps` interface and its controlled callbacks.

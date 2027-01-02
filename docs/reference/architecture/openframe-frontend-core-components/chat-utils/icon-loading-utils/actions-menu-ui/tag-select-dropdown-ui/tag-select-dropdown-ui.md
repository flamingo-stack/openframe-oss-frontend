# Tag Select Dropdown Ui

The Tag Select Dropdown Ui module provides a reusable, button-triggered multi-select control for managing tags. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in OpenFrame OSS Frontend.

The control combines a Radix popover, searchable tag list, multi-selection behavior, optional tag creation, and optional tag deletion. The caller owns the selected tag state and renders any selected-tag chips outside the dropdown.

## Source And Ownership

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [tag-select-dropdown.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tag-select-dropdown.tsx)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Primary component:** `TagSelectDropdown`

The module is a UI component rather than a data-access layer. It does not persist tags, call an API, or mutate a server-side collection directly. Instead, it communicates user intent through `onChange`, `onCreate`, and `onDelete` callbacks.

## Responsibilities

The Tag Select Dropdown Ui module is responsible for:

- Opening and closing a non-modal popover from an outline button.
- Maintaining the transient open state and search query.
- Filtering options by case-insensitive label matching.
- Placing selected options before unselected options.
- Toggling individual tag IDs while preserving the caller's full selection list.
- Offering an inline create action for a new search term.
- Enforcing an optional maximum length for newly created names.
- Offering a hover delete action for unselected options when deletion is enabled.
- Providing keyboard activation for option rows and Enter-to-create behavior.
- Positioning the popover around viewport and software-keyboard collisions.
- Rendering the popover into an application-provided portal container when one is available.

It deliberately leaves persistence, optimistic updates, error handling, notification, chip rendering, and synchronization with a backend to the parent application.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Parent application"] -->|"options and selectedIds"| Dropdown["TagSelectDropdown"]
    Dropdown --> Trigger["Button trigger"]
    Dropdown --> Popover["Radix popover"]
    Popover --> Search["Search input"]
    Popover --> List["Ordered option list"]
    List --> Toggle["Selection toggle"]
    List --> Delete["Optional delete action"]
    Search --> Create["Optional create row"]
    Toggle -->|"onChange(next IDs)"| Parent
    Create -->|"onCreate(name)"| Parent
    Delete -->|"onDelete(id)"| Parent
    Dropdown --> Portal["Portal container"]
    Dropdown --> Collision["Viewport collision padding"]
```

The component is a controlled selection boundary with local presentation state. `selectedIds` is received from the parent, while `isOpen` and `search` are maintained internally. Every selection change is emitted as a complete replacement array rather than as a single add or remove event.

## Component Relationships

```mermaid
flowchart TD
    Root["TagSelectDropdown"] --> Props["TagSelectDropdownProps"]
    Root --> Option["TagSelectOption"]
    Root --> State["Local open and search state"]
    Root --> Filtering["Filtering and ordering memoization"]
    Root --> Radix["Popover primitives"]
    Root --> OdsButton["Shared Button"]
    Root --> OdsInput["Shared Input"]
    Root --> Icons["Search, plus, check, and trash icons"]
    Root --> PortalHook["usePortalContainer"]
    Root --> CollisionHook["useViewportCollisionPadding"]
    Filtering --> Option
    Filtering --> State
    Radix --> PortalHook
    Radix --> CollisionHook
```

### `TagSelectDropdown`

`TagSelectDropdown` renders the complete interaction surface. Its trigger uses a plus icon and configurable text. Its content contains a search field followed by a scrollable listbox. The component uses `PopoverPrimitive.Root` with `modal={false}`, allowing the surrounding interface to remain non-modal while the menu is open.

### `TagSelectOption`

`TagSelectOption` is the option data contract:

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable identifier passed through selection and deletion callbacks. |
| `label` | `string` | Human-readable name used for display and search matching. |

### `TagSelectDropdownProps`

| Property | Type | Default | Description |
| --- | --- | --- |
| `options` | `TagSelectOption[]` | Required | Complete set of selectable tags. |
| `selectedIds` | `string[]` | Required | IDs currently selected by the parent. |
| `onChange` | `(ids: string[]) => void` | Required | Receives the next complete selection after a toggle. |
| `onCreate` | `(name: string) => void` | Not set | Enables the inline create row when a query is new. |
| `maxCreateLength` | `number` | Not set | Maximum permitted length for a new tag name. |
| `onDelete` | `(id: string) => void` | Not set | Enables delete buttons for unselected rows. |
| `isCreating` | `boolean` | `false` | Disables the create row while creation is in progress. |
| `isDeleting` | `boolean` | `false` | Disables delete buttons while deletion is in progress. |
| `triggerLabel` | `string` | `Add Tags` | Text rendered by the trigger button. |
| `searchPlaceholder` | `string` | `Search or create tags...` | Search input placeholder. |
| `disabled` | `boolean` | `false` | Disables the trigger. |
| `align` | `'start' \| 'center' \| 'end'` | `start` | Popover alignment relative to the trigger. |
| `className` | `string` | Not set | Additional classes forwarded to the trigger button. |

## Interaction And Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Trigger as Trigger button
    participant Dropdown as TagSelectDropdown
    participant Parent as Parent application
    participant Creator as Create handler
    participant Deleter as Delete handler

    User->>Trigger: Click Add Tags
    Trigger->>Dropdown: Open popover
    Dropdown->>Dropdown: Focus search and show ordered options
    User->>Dropdown: Type a query
    Dropdown->>Dropdown: Trim and filter labels
    User->>Dropdown: Activate an option
    Dropdown->>Parent: onChange with next full ID list
    Parent-->>Dropdown: Re-render with selectedIds
    User->>Dropdown: Choose Create row
    Dropdown->>Creator: onCreate with query
    Creator-->>Parent: Persist or reconcile new tag
    User->>Dropdown: Click delete on an unselected row
    Dropdown->>Deleter: onDelete with option ID
```

### Search And Ordering

The raw input is stored as `search`. A trimmed `query` is derived from it. Filtering behavior is:

1. An empty trimmed query returns every option in the original order.
2. A non-empty query is lowercased and matched against each option's lowercased label using substring matching.
3. The filtered result is split into selected and unselected groups.
4. Selected options are concatenated before unselected options.

The filtering and ordering calculations use `useMemo`, with dependencies on `options`, `query`, and `selectedIds`. The selected check is based on IDs, while duplicate labels are treated as an existing name for creation purposes.

### Selection Toggle

When an option is activated:

- If its ID is already in `selectedIds`, that ID is removed.
- Otherwise, the ID is appended to the existing array.
- The resulting full array is passed to `onChange`.

The component does not modify `selectedIds` locally. The parent must update its state in response to `onChange` for the visual selection state to change.

### Creation

The create row is shown only when all of the following are true:

- `onCreate` is supplied.
- The trimmed query is non-empty.
- No existing option has a case-insensitive label equal to the query.

If `maxCreateLength` is set and the query exceeds it, the row becomes an error message showing the maximum length. Otherwise, the row invokes `onCreate(query)`. Pressing Enter in the search field invokes the same action when creation is allowed. After a create action is accepted, the local search query is cleared.

The component does not automatically add the newly created tag to `selectedIds`; the parent controls that result after creation succeeds.

### Deletion

When `onDelete` is supplied, an unselected row displays a trash button. Selected rows do not display the delete button, preventing a row from presenting selection and destructive actions simultaneously. The delete click stops propagation so it does not also toggle the row. `isDeleting` disables the button while the parent handles the operation.

## Process Flows

### Opening And Closing

```mermaid
flowchart TD
    Start["Trigger activated"] --> Open["Set isOpen to true"]
    Open --> Mount["Render popover content in portal"]
    Mount --> Focus["Auto-focus search input"]
    Focus --> Interact["Search, select, create, or delete"]
    Interact --> Close["Popover reports closed"]
    Close --> Clear["Clear non-empty search query"]
    Clear --> End["Wait for next trigger activation"]
```

The query is cleared when the popover is closed. This is performed during rendering with a guard rather than in an effect, avoiding a stale query during a rapid close-and-reopen cycle when the popover remains mounted.

### Create Decision

```mermaid
flowchart TD
    Query["User enters query"] --> Trim["Trim whitespace"]
    Trim --> HasQuery{{"Query is non-empty?"}}
    HasQuery -->|"No"| NoCreate["Hide create row"]
    HasQuery -->|"Yes"| Existing{{"Case-insensitive label exists?"}}
    Existing -->|"Yes"| NoCreate
    Existing -->|"No"| Handler{{"onCreate supplied?"}}
    Handler -->|"No"| NoCreate
    Handler -->|"Yes"| Length{{"Query exceeds max length?"}}
    Length -->|"Yes"| Error["Show maximum-length message"]
    Length -->|"No"| Create["Show Create row"]
```

## Accessibility And Keyboard Behavior

- The option container is marked with `role="listbox"`.
- Each option row is marked with `role="option"` and exposes its current state through `aria-selected`.
- Each option row has `tabIndex={0}` and can be activated with Enter or Space.
- The search input receives focus automatically when the popover opens.
- Enter in the search field creates a tag only when the create action is valid.
- Delete buttons expose an accessible label containing the tag name.
- The trigger is a real button and respects the `disabled` prop.

The component does not implement arrow-key roving focus, Home/End navigation, or an explicit empty-state announcement. Consumers requiring those behaviors should add them at a higher interaction layer or use a component designed for that navigation model.

## Layout, Portals, And Mobile Positioning

The popover content has a fixed width of `w-72`, a maximum height derived from Radix's available viewport height, and a scrollable option list capped at `max-h-72`. The list uses the OpenFrame design tokens for borders, surfaces, text, spacing, hover states, and accents.

`usePortalContainer` supplies the Radix portal destination when the host application has registered one. If no container is available, the component lets Radix use its default portal behavior.

`useViewportCollisionPadding` supplies collision padding to the popover. The content also uses `updatePositionStrategy="always"`; this is important when a mobile software keyboard changes the visible viewport and the search field is repeatedly scrolled into view.

## Integration Pattern

The parent should keep the authoritative selection state and connect the callbacks to its domain operations. The following example demonstrates the contract without assuming a persistence API:

```tsx
import { useState } from 'react';
import { TagSelectDropdown } from '@flamingo-stack/openframe-frontend-core';

type Tag = {
  id: string;
  label: string;
};

export function TagPicker({ options }: { options: Tag[] }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  return (
    <TagSelectDropdown
      options={options}
      selectedIds={selectedIds}
      onChange={setSelectedIds}
      onCreate={name => {
        // Persist the new tag, then reconcile options and selectedIds.
        console.log('create tag', name);
      }}
      onDelete={id => {
        // Confirm and persist deletion in the parent application.
        console.log('delete tag', id);
      }}
      maxCreateLength={40}
    />
  );
}
```

Replace the placeholder `forty` value with a numeric limit or omit `maxCreateLength`. The example intentionally leaves persistence behavior to the host application; creation and deletion callbacks are notification points, not built-in mutations.

## State And Failure Considerations

- **Selection synchronization:** Because selection is controlled, a parent that ignores `onChange` will leave the displayed check state unchanged.
- **Creation latency:** `isCreating` should be set while the parent submits a new tag to prevent repeated create actions.
- **Deletion latency:** `isDeleting` should be set while deletion is pending to prevent repeated delete clicks.
- **Creation errors:** The component has no error callback or error display for failed creation. The parent should provide feedback and reconcile the option list.
- **Deletion errors:** The component has no rollback logic because it does not remove options itself. The parent remains the source of truth.
- **Duplicate labels:** Creation compares labels case-insensitively, so a query matching an existing label will not offer a create row even when IDs differ.
- **Whitespace:** Leading and trailing whitespace is removed for filtering and creation. The original untrimmed input is not sent to `onCreate`.
- **Option identity:** IDs should be stable and unique. Repeated IDs make selection membership and rendering ambiguous.

## Performance Characteristics

Filtering and selected-first ordering are memoized. Each recalculation scans the filtered options and checks membership in `selectedIds` using `includes`. For ordinary tag lists this is simple and sufficient. For very large option sets, the parent can reduce unnecessary `options` and `selectedIds` identity changes; the component itself does not normalize IDs into a `Set`.

## Dependency Summary

| Dependency | Role |
| --- | --- |
| `@radix-ui/react-popover` | Popover root, trigger, portal, and content primitives. |
| React `useState` | Local open and search state. |
| React `useMemo` | Memoized filtering and ordering. |
| `useViewportCollisionPadding` | Collision padding for viewport and keyboard-aware positioning. |
| `cn` | Conditional class-name composition. |
| `CheckIcon`, `PlusIcon`, `SearchIcon`, `TrashIcon` | Selection, trigger, search, creation, and deletion affordances. |
| `Button` | Trigger, create row, and delete action styling and behavior. |
| `Input` | Search field and keyboard interaction. |
| `usePortalContainer` | Host-controlled popover portal destination. |

## Testing Guidance

Tests for consumers or maintainers should cover:

1. Opening the dropdown and focusing the search field.
2. Selecting and deselecting an option, including verification of the complete ID array sent to `onChange`.
3. Case-insensitive substring filtering.
4. Selected options appearing before unselected filtered options.
5. Creation visibility for a new query and suppression for an existing label.
6. Maximum-length rejection and the exact accepted boundary.
7. Enter-key creation and clearing of the query after creation.
8. Delete visibility only for unselected rows, including event isolation from row selection.
9. Disabled trigger, create, and delete states.
10. Empty results with and without a valid create action.
11. Query clearing after close and after reopening.
12. Keyboard activation of option rows with Enter and Space.
13. Portal and viewport-collision behavior in narrow or keyboard-constrained viewports.

## Operational Boundary

The Tag Select Dropdown Ui module is a presentation and interaction primitive supplied by OpenFrame Frontend Core. It should be configured by an application that owns tag lifecycle, authorization, persistence, loading states, and domain-specific feedback. Its stable integration boundary is the option list plus the three event callbacks: `onChange`, `onCreate`, and `onDelete`.

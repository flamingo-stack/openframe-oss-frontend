# Ui Tags Manager

The Ui Tags Manager module provides an interactive, multi-select tag field for OpenFrame interfaces. It combines inline search, selected-tag chips, tag creation, tag renaming, tag deletion, keyboard interaction, and responsive popover positioning in one reusable client-side component.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [tags-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tags-manager.tsx).

## Purpose And Scope

Ui Tags Manager is a presentation and interaction component. It does not own a tag database, call a network endpoint, or define mutation behavior. Instead, the host application supplies the available tags and selected IDs, then handles selection and asynchronous create, update, and delete operations through callbacks.

This separation lets the same component support several host-managed workflows:

- Selecting one or more existing tags.
- Searching the available tag list while typing.
- Creating a tag when the entered name does not already exist.
- Renaming an existing tag.
- Deleting an existing tag.
- Clearing the complete selection.
- Retrying failed asynchronous operations without losing the relevant input state.

## Module Architecture

The module is a thin orchestration layer over shared UI primitives and browser interaction state.

```mermaid
flowchart TD
    Host["Host Application"] --> Props["TagsManagerProps"]
    Props --> Manager["TagsManager"]
    Manager --> Field["FieldWrapper"]
    Manager --> Popover["Radix Popover"]
    Manager --> Scroll["Radix Scroll Area"]
    Manager --> Tag["Tag Chips"]
    Manager --> Controls["Input and Button Controls"]
    Manager --> Viewport["Viewport Collision Padding"]
    Manager --> Callbacks["Create, Update, Delete, and Change Callbacks"]
    Callbacks --> Host
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `TagsManagerProps` | Defines the controlled tag data, selection state, optional mutation callbacks, loading flags, labels, and presentation options. |
| `TagItem` | Defines the minimal tag record rendered by the manager: `id`, `name`, and optional `color`. |
| `TagsManager` | Coordinates filtering, selection, creation, editing, deletion, clearing, keyboard behavior, and popover presentation. |
| `FieldWrapper` | Supplies the field label and common field layout. |
| `Tag` | Renders each currently selected tag as a removable chip when the manager is enabled. |
| Radix Popover primitives | Anchor and position the tag list relative to the field. |
| Radix Scroll Area primitives | Keep the tag list bounded and scrollable. |
| `useViewportCollisionPadding` | Supplies collision padding so the popover remains visible near viewport edges and while the mobile keyboard is open. |

## Data Model And Controlled State

### Tag Item

`TagItem` contains three fields:

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier used in `selectedIds` and callback operations. |
| `name` | `string` | Displayed and searchable tag name. |
| `color` | `string` (optional) | Available to the host data model, but not directly used by `TagsManager` when rendering the tag chip. |

### Controlled Selection

The host owns selection through two props:

- `selectedIds` is the current array of selected tag IDs.
- `onChange` receives the next array whenever selection changes.

The component derives `selectedTags` by filtering `tags` against `selectedIds`. This means the displayed selection is always based on the latest host-provided tag collection. The component does not maintain a second, independent selection store.

```mermaid
flowchart LR
    Tags["Available Tags"] --> Selected["Filter By selectedIds"]
    Ids["selectedIds"] --> Selected
    Selected --> Chips["Selected Tag Chips"]
    User["User Selection"] --> Change["onChange(nextIds)"]
    Change --> HostState["Host Selection State"]
    HostState --> Ids
```

## Interaction Flow

The primary interaction surface is a labeled field containing selected chips and an inline search input. Focusing, clicking, or typing in the field opens the dropdown.

```mermaid
sequenceDiagram
    participant User
    participant Field as TagsManager Field
    participant List as Tag List
    participant Host as Host Application
    User->>Field: Focus or click field
    Field->>List: Open popover and focus input
    User->>Field: Type search text
    Field->>List: Filter tags by case-insensitive name
    User->>List: Select or deselect a tag
    List->>Host: Call onChange with next selected IDs
    Host-->>Field: Render updated selectedIds
```

### Searching And Filtering

Filtering is local and case-insensitive:

1. The entered value is stored in `search`.
2. Each tag name is lowercased.
3. The search value is lowercased.
4. Tags whose names contain the search value remain visible.

The search value is not submitted to a server by this module. The host remains responsible for supplying `tags` if remote searching is required.

### Selecting And Deselecting

Selecting a row calls `toggleTag`:

- If the ID is already selected, it is removed from the next array.
- Otherwise, the ID is appended to the next array.
- The next array is passed to `onChange`.

Selected rows show a check icon and use the accent text treatment. Selected chips expose a close action unless the manager is disabled.

### Clearing All Tags

The clear button appears when at least one tag is selected and the manager is enabled. It:

1. Stops event propagation so the surrounding field does not receive the click as a separate interaction.
2. Calls `onChange([])`.
3. Clears the search value.
4. Refocuses the inline input.

### Creating A Tag

The create option is shown only when all of the following are true:

- `onCreateTag` is provided.
- The trimmed search value is not empty.
- No existing tag has the same name under a case-insensitive comparison.

Creation can be started by clicking the option or pressing Enter while it is available. The component awaits `onCreateTag` and expects the callback to return the created `TagItem`.

When a created item has an ID, the component appends that ID to the current selection, clears the search text, and relies on the host to provide the new tag in the next `tags` collection. If creation fails, the typed name remains in the input so the user can retry. The component logs the failure and leaves user-facing error reporting to the host.

The `isCreating` flag disables pointer interaction with the create row and reduces its opacity while creation is in progress.

```mermaid
flowchart TD
    Search["Trim Search Value"] --> Valid{{"Has Search Text?"}}
    Valid -->|"No"| Hidden["Hide Create Option"]
    Valid -->|"Yes"| Duplicate{{"Existing Name Match?"}}
    Duplicate -->|"Yes"| Hidden
    Duplicate -->|"No"| Create["Show Create Option"]
    Create --> Callback["Await onCreateTag(name)"]
    Callback --> Result{{"Created Tag Has ID?"}}
    Result -->|"Yes"| Select["Append ID and Clear Search"]
    Result -->|"No"| Keep["Keep Current Input State"]
    Callback --> Failure["On Error, Preserve Typed Name"]
```

### Renaming A Tag

When `onUpdateTag` is provided, each tag row exposes a pencil action on hover. Starting an edit stores:

- `editingId`, identifying the row being edited.
- `editingName`, containing the editable name.

The edit input receives focus after the edit state is entered. Enter confirms the rename, while Escape cancels it. Confirmation trims the name and awaits `onUpdateTag`.

Edit mode is cleared only after the callback resolves successfully. If the callback rejects, the component logs the failure and preserves edit mode and the entered name, allowing the host operation to be retried. The `isUpdating` flag disables the confirm button during an update.

### Deleting A Tag

When `onDeleteTag` is provided, each row exposes a trash action on hover. The delete callback receives the tag ID and is awaited before local selection cleanup.

If deletion succeeds and the deleted ID was selected, the component removes that ID through `onChange`. If deletion fails, the selection is left unchanged so the form cannot silently diverge from the server state. The `isDeleting` flag disables the delete action while deletion is in progress.

## Keyboard And Accessibility Behavior

The module supports both input-level and row-level keyboard interaction.

### Search Input Keys

| Key | Behavior |
| --- | --- |
| `Escape` | Closes the popover. |
| `Enter` | Creates the displayed new tag when the create option is available. |
| `Backspace` | When the search input is empty and tags are selected, removes the last selected ID. |

### Tag Row Keys

Each tag row has `role="option"`, an `aria-selected` state, and a keyboard focus target. Enter and Space toggle the row selection. The create row uses the same option role and reports `aria-selected` as false because it creates a value rather than selecting an existing one.

The field exposes a clear button with the accessible name `Clear all tags`. Tag rows also expose the tag name through their visible text and a title attribute for truncated names.

## Popover Positioning And Responsive Behavior

The dropdown uses the field as its anchor and matches the anchor width through the Radix popover trigger-width variable. Its maximum height is constrained by the available popper height, while the internal viewport limits the list to a compact scrolling region.

Important positioning details include:

- An eight-pixel `sideOffset` separates the list from the field.
- Collision padding comes from `useViewportCollisionPadding`.
- `updatePositionStrategy="always"` keeps the list aligned as the viewport changes.
- The positioning strategy accounts for mobile keyboard movement because the anchor field may be scrolled into view while the keyboard rises.
- Automatic popover focus is prevented so focus returns to the inline search input.
- Interactions within the manager container are prevented from being interpreted as outside interactions, which keeps related controls usable while the popover is open.

```mermaid
flowchart TD
    Anchor["Tag Field Anchor"] --> Position["Radix Popover Positioning"]
    Padding["Viewport Collision Padding"] --> Position
    Keyboard["Mobile Keyboard and Viewport Changes"] --> Position
    Position --> Dropdown["Aligned Tag Dropdown"]
    Dropdown --> Scroll["Bounded Scrollable Viewport"]
```

## Rendering States

| State | Visible Behavior |
| --- | --- |
| Closed | The field shows selected chips and the inline search input; the list is hidden. |
| Open | The dropdown is displayed and the search input remains focused. |
| Filtered results | Matching rows are displayed in the scrollable viewport. |
| No results | `No tags found` is displayed when no match and no create option are available. |
| Create available | A `Create “name”` row is displayed beneath matching results. |
| Editing | The selected row is replaced by an input and confirm/cancel actions. |
| Creating | The create row becomes visually disabled through `isCreating`. |
| Updating | The edit confirmation action is disabled through `isUpdating`. |
| Deleting | The delete action is disabled through `isDeleting`. |
| Disabled | The field and selection controls cannot be edited; selected chips do not expose close actions. |

## Public API

### `TagsManagerProps`

| Property | Type | Default | Description |
| --- | --- | --- |
| `tags` | `TagItem[]` | Required | All available tags. |
| `selectedIds` | `string[]` | Required | IDs currently selected by the host. |
| `onChange` | `(ids: string[]) => void` | Required | Receives the next selection. |
| `onCreateTag` | `(name: string) => Promise<TagItem \| null \| undefined>` | None | Creates a tag and optionally returns the created record. |
| `onUpdateTag` | `(id: string, name: string) => Promise<void>` | None | Persists a renamed tag. |
| `onDeleteTag` | `(id: string) => Promise<void>` | None | Deletes a tag. |
| `isCreating` | `boolean` | `false` | Indicates that creation is in progress. |
| `isUpdating` | `boolean` | `false` | Indicates that updating is in progress. |
| `isDeleting` | `boolean` | `false` | Indicates that deletion is in progress. |
| `label` | `string` | `Tags` | Text displayed above the field. |
| `searchPlaceholder` | `string` | `Search and add Tags` | Placeholder shown when no tags are selected. |
| `disabled` | `boolean` | `false` | Prevents editing and selection changes. |
| `className` | `string` | None | Additional class name for the root field wrapper. |

## Integration Guidance

A host integration should treat `TagsManager` as a controlled component and keep the callback state transitions authoritative.

1. Load or derive the available `TagItem[]` records.
2. Store the selected ID array in the host form or view state.
3. Pass the current array as `selectedIds`.
4. Update host state from `onChange`.
5. Implement mutation callbacks using the application data layer.
6. Set the corresponding progress flag while each asynchronous mutation is active.
7. Update the supplied `tags` array after successful create, rename, or delete operations.
8. Surface mutation errors in the host application if user-facing feedback is required.

The component intentionally catches mutation errors and logs them, but it does not render an error message or manage notifications. This keeps transport, authorization, cache invalidation, and error presentation outside the reusable UI module.

## Behavioral Invariants

The implementation preserves several consistency guarantees:

- A tag is selected or deselected through `onChange`; selection is not silently mutated in place.
- A newly created tag is selected only when the create callback returns a record with an ID.
- A failed create keeps the typed search value.
- A failed rename keeps edit mode and the entered name.
- A failed delete does not remove the tag from the selected ID array.
- Duplicate create options are suppressed using a trimmed, case-insensitive name comparison.
- Disabled mode prevents opening through field interaction, disables the input, and removes chip close actions.
- Popover focus is returned to the search input rather than being moved to the dropdown content.

## Maintenance Considerations

When changing this module, preserve the boundaries between UI state and host-owned data:

- Keep `selectedIds` and `tags` controlled by the caller.
- Do not assume that a successful mutation immediately changes the `tags` prop; the host may update it asynchronously.
- Preserve the failure behavior that avoids silently desynchronizing selection from persisted data.
- Keep row action clicks from toggling the row by retaining event propagation guards.
- Re-test keyboard behavior whenever row markup, focus handling, or popover composition changes.
- Re-test mobile positioning when changing the anchor, collision padding, or popover update strategy.

## Source Reference

The documented implementation is maintained in the OpenFrame frontend core library:

- [Ui Tags Manager source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tags-manager.tsx)

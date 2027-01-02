# Tags Manager Ui

The Tags Manager Ui module provides a client-side, multi-select tag field for React applications. It combines inline search, selected-tag chips, keyboard interaction, tag creation, tag renaming, and tag deletion in a single popover-based control.

The implementation is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is used by applications in this repository through the frontend core component library. The implementation source is available in the [OpenFrame OSS Library tags-manager source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tags-manager.tsx).

## Purpose And Scope

Tags Manager Ui is a controlled form component. It does not own the authoritative tag collection or persist changes itself. Instead, the parent supplies the available tags and selected IDs, receives selection changes through `onChange`, and optionally supplies asynchronous callbacks for creating, renaming, and deleting tags.

The module is responsible for:

- Rendering selected tags as removable chips.
- Filtering available tags as the user types.
- Toggling tags in and out of the selection.
- Offering a create action when the search text is not already an existing tag.
- Providing inline rename and delete actions when their callbacks are configured.
- Preserving user input and selection state when asynchronous mutations fail.
- Positioning the dropdown around the field while accounting for viewport collision and mobile keyboard movement.

The parent application remains responsible for data fetching, mutation execution, error presentation, loading-state management, and persistence.

## Module Architecture

Tags Manager Ui is built around one exported React component, one item contract, and one props contract. The component assembles primitives from the frontend core component library with Radix popover and scroll-area primitives.

```mermaid
flowchart TD
    ParentApp["Parent Application"] -->|"tags and selectedIds"| TagsManager["TagsManager"]
    TagsManager -->|"onChange"| ParentApp
    TagsManager -->|"optional async callbacks"| TagMutations["Tag Mutation Handlers"]
    TagMutations -->|"created, renamed, or deleted data"| ParentApp
    TagsManager --> Popover["Radix Popover"]
    TagsManager --> ScrollArea["Radix Scroll Area"]
    TagsManager --> CoreControls["Frontend Core Controls"]
    CoreControls --> FieldWrapper["FieldWrapper"]
    CoreControls --> Tag["Tag"]
    CoreControls --> Buttons["Button and Input"]
    TagsManager --> ViewportHook["useViewportCollisionPadding"]
```

### Source And Runtime Boundary

The source file belongs to the OpenFrame OSS Library rather than this repository. The frontend application consumes the published frontend core artifact, while the component itself executes in the browser because the module begins with the client-component directive.

At runtime, the component requires:

- React state, callback, and ref hooks.
- Radix Popover for the anchored dropdown and outside-interaction handling.
- Radix Scroll Area for the bounded tag list.
- The frontend core `useViewportCollisionPadding` hook for collision padding.
- Frontend core presentation primitives including `Button`, `FieldWrapper`, `Input`, `Label`, and `Tag`.
- Generated icon components for search, selection, editing, creation, deletion, clearing, and cancellation.

## Core Contracts

### TagItem

`TagItem` describes one available tag:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier used in `selectedIds` and mutation callbacks. |
| `name` | `string` | Yes | Display name and search text. |
| `color` | `string` | No | Optional color metadata. The current component does not pass this value to the rendered `Tag`. |

### TagsManagerProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `tags` | `TagItem[]` | None | Complete list of available tags. |
| `selectedIds` | `string[]` | None | IDs currently selected by the parent. |
| `onChange` | `(ids: string[]) => void` | None | Receives the next selected-ID list. |
| `onCreateTag` | `(name: string) => Promise<TagItem \| null \| undefined>` | None | Creates a tag and returns the created item when successful. |
| `onUpdateTag` | `(id: string, name: string) => Promise<void>` | None | Persists a tag rename. |
| `onDeleteTag` | `(id: string) => Promise<void>` | None | Deletes a tag. |
| `isCreating` | `boolean` | `false` | Disables and dims the create action while creation is in progress. |
| `isUpdating` | `boolean` | `false` | Disables the rename confirmation button while updating. |
| `isDeleting` | `boolean` | `false` | Disables delete buttons while deletion is in progress. |
| `label` | `string` | `Tags` | Label rendered above the field. |
| `searchPlaceholder` | `string` | `Search and add Tags` | Placeholder shown when no tags are selected. |
| `disabled` | `boolean` | `false` | Prevents opening, typing, and removing tags through the field. |
| `className` | `string` | None | Additional class applied to the field wrapper. |

`TagsManager` is exported as a named function. `TagItem` and `TagsManagerProps` are exported TypeScript interfaces.

## State Model

The component uses controlled selection state and local interaction state.

| State | Owner | Purpose |
| --- | --- | --- |
| `selectedIds` | Parent | Authoritative selection represented by tag IDs. |
| `tags` | Parent | Authoritative available-tag collection. |
| `open` | Tags Manager Ui | Controls whether the Radix popover is open. |
| `search` | Tags Manager Ui | Current inline search or create text. |
| `editingId` | Tags Manager Ui | ID of the tag currently being renamed, or `null`. |
| `editingName` | Tags Manager Ui | Draft name used by the inline rename input. |
| `viewportPadding` | Viewport hook | Collision padding used by the popover. |

The rendered selected tags are derived by filtering `tags` against `selectedIds`. The dropdown list is derived by case-insensitive substring matching against `search`.

```mermaid
flowchart LR
    AvailableTags["tags"] --> SelectedView["Filter selected tags"]
    SelectedIds["selectedIds"] --> SelectedView
    AvailableTags --> SearchView["Filter by search text"]
    SearchText["search"] --> SearchView
    SelectedView --> Anchor["Field Anchor"]
    SearchView --> Dropdown["Dropdown List"]
    CreateCheck["No exact case-insensitive match"] --> CreateOption["Create Option"]
    SearchText --> CreateCheck
    Dropdown --> CreateOption
```

## Rendering Structure

The component renders the following hierarchy:

1. `FieldWrapper` provides the external label and accepts the caller's `className`.
2. A relative container holds the popover and prevents internal interactions from being treated as outside clicks.
3. `PopoverPrimitive.Root` manages open state.
4. `PopoverPrimitive.Anchor` wraps a surface-style `Label` that acts as the visible field.
5. The anchor contains the search icon, selected `Tag` components, the inline native input, and the clear-all button when applicable.
6. `PopoverPrimitive.Content` renders the filtered list and create option.
7. `ScrollAreaPrimitive.Viewport` constrains the list to a maximum height of 15rem through the `max-h-60` class.
8. Each existing tag is rendered as an accessible option, while editing replaces that row with an input and action buttons.

The dropdown width follows the anchor through Radix's trigger-width CSS variable. Its position is continuously updated with `updatePositionStrategy="always"`, which is important when the mobile keyboard changes the viewport.

## Selection Flow

Selection is deliberately controlled by the parent. `toggleTag` checks whether an ID is already selected:

- If selected, it removes the ID while preserving the order of the other IDs.
- If not selected, it appends the ID to the end of the array.
- The resulting array is sent to `onChange`.

The same callback is used when a selected chip is closed, when the clear-all button is pressed, and when Backspace removes the last selected ID while the search field is empty.

```mermaid
sequenceDiagram
    participant User
    participant TagsManager
    participant Parent
    User->>TagsManager: Click or activate a tag option
    TagsManager->>TagsManager: Check selectedIds
    alt Tag is selected
        TagsManager->>Parent: onChange without the tag ID
    else Tag is not selected
        TagsManager->>Parent: onChange with the tag ID appended
    end
    Parent-->>TagsManager: Re-render with updated selectedIds
    TagsManager-->>User: Update chip and option state
```

## Search And Create Flow

Search is local and case-insensitive. Every tag whose name contains the search text remains in the dropdown. A create option appears only when all of the following are true:

- `onCreateTag` is provided.
- The trimmed search text is not empty.
- No existing tag has the same name under a case-insensitive exact comparison.

The create action can be activated by clicking it or by pressing Enter while the create option is available. The handler trims the name before invoking `onCreateTag`. If the callback returns a tag with an ID, the new ID is immediately appended to the controlled selection and the search text is cleared.

If creation throws or returns no usable ID, the component does not change the selection. Errors are logged to the console and the typed search value remains available for retry. User-facing error reporting belongs to the caller.

```mermaid
flowchart TD
    SearchInput["User enters search text"] --> TrimCheck{{"Trimmed text present?"}}
    TrimCheck -->|"No"| ExistingList["Show filtered existing tags"]
    TrimCheck -->|"Yes"| ExactMatch{{"Exact case-insensitive tag exists?"}}
    ExactMatch -->|"Yes"| ExistingList
    ExactMatch -->|"No and onCreateTag exists"| CreateAction["Show Create Option"]
    CreateAction --> CreateHandler["Call onCreateTag"]
    CreateHandler --> CreateResult{{"Created tag has an ID?"}}
    CreateResult -->|"Yes"| SelectCreated["Append ID and clear search"]
    CreateResult -->|"No or throws"| RetryState["Keep typed text for retry"]
```

## Rename Flow

Rename controls are shown only when `onUpdateTag` is supplied. The controls are visually revealed on row hover, while the tag row itself remains keyboard-activatable.

When the edit action is selected:

1. `editingId` is set to the selected tag ID.
2. `editingName` is initialized from the current tag name.
3. A zero-delay callback focuses the edit input through `editInputRef`.
4. The row is replaced by an `Input` and confirm and cancel buttons.

Enter invokes `confirmEdit`; Escape invokes `cancelEdit`. Confirmation is ignored when there is no update callback, no editing ID, or only whitespace in the draft. The submitted name is trimmed. Edit mode closes only after the asynchronous update resolves successfully. If the callback fails, the draft remains visible so the user can retry.

## Delete Flow

Delete controls are shown only when `onDeleteTag` is supplied. The delete button stops event propagation so deleting a tag does not also toggle its selection.

After `onDeleteTag` resolves successfully, the component removes the deleted ID from the controlled selection if it was selected. If deletion fails, selection is left unchanged. This avoids silently desynchronizing the form from the server when a delete mutation did not complete.

The `isDeleting` flag disables the delete buttons while deletion is in progress. The component does not implement a confirmation dialog; callers that need confirmation must wrap or gate the supplied deletion callback.

## Keyboard And Pointer Interaction

The field supports the following interactions:

| Interaction | Result |
| --- | --- |
| Click the field surface | Opens the popover unless disabled. |
| Focus the inline input | Opens the popover. |
| Type text | Updates the local search and opens the popover if necessary. |
| Escape in the search input | Closes the popover. |
| Enter with a create option | Creates the trimmed tag. |
| Backspace with an empty search | Removes the last selected ID. |
| Click or activate an existing option | Toggles that tag. |
| Enter or Space on an option | Toggles that tag without browser scrolling. |
| Click a selected chip close action | Removes that tag from selection. |
| Click Clear All | Clears all selected IDs, clears search, and refocuses the input. |
| Enter in the edit input | Confirms the rename. |
| Escape in the edit input | Cancels the rename. |

The existing tag rows use `role="option"`, `aria-selected`, and `tabIndex={0}`. The create row also uses `role="option"` and explicitly reports `aria-selected={false}` because it is an action rather than a selected tag value.

## Popover Positioning And Mobile Behavior

The dropdown uses `useViewportCollisionPadding` to supply Radix collision padding. The implementation treats the field as the anchor that may bring up the software keyboard, so it updates its position continuously while the viewport changes. The content uses an eight-pixel `sideOffset`, and the offset is configured as a positioning offset rather than a margin so collision calculations include the gap.

When the popover opens, the default autofocus is prevented and the inline search input is focused instead. Interactions inside the field container are prevented from being treated as outside interactions. This supports clicking selected chips, the input, and the clear button without unexpectedly closing the dropdown.

## Loading And Failure Semantics

The component exposes separate loading flags because creation, update, and deletion have different controls:

- `isCreating` applies pointer-event suppression and reduced opacity to the create row.
- `isUpdating` disables only the rename confirmation button.
- `isDeleting` disables delete buttons.

Mutation errors are caught locally and logged with an operation-specific message. The component intentionally avoids inventing toast or inline error UI. A parent can expose errors through its own mutation state, notifications, or form validation.

The mutation handlers should be idempotent or protected by the parent where appropriate. In particular, the component may remain open after an error so that a user can retry without re-entering a name.

## Styling And Presentation Responsibilities

The component uses utility classes and frontend core primitives for its visual contract:

- The field uses the ODS border, card, background, text, and accent tokens.
- The field switches to accent-border styling while open.
- Selected tags use the `Tag` component with the `outline` variant.
- Existing rows show the selected state through accent text and a check icon.
- Mutation actions are compact transparent buttons.
- The list is scrollable but its Radix scrollbar is hidden.
- Responsive `content-md` classes increase field and row heights at the content breakpoint.

The optional `color` property on `TagItem` is part of the public item contract but is not currently used to choose a visual variant. Consumers that need color-specific rendering must provide that behavior elsewhere or extend the component implementation.

## Integration Guidance

A parent integrating Tags Manager Ui should:

1. Load the complete tag collection and pass it through `tags`.
2. Store the selected ID list and pass it through `selectedIds`.
3. Update that store synchronously in `onChange` or reconcile it with the result of a mutation.
4. Return the newly created `TagItem` from `onCreateTag` so the new tag can be selected immediately.
5. Keep `onUpdateTag` and `onDeleteTag` pending until the server operation succeeds or fails.
6. Set the matching loading flag during each mutation.
7. Provide user-facing error feedback outside the component if a mutation fails.
8. Decide whether deletion requires confirmation before invoking `onDeleteTag`.

A minimal controlled usage shape is:

```tsx
<TagsManager
  tags={availableTags}
  selectedIds={selectedTagIds}
  onChange={setSelectedTagIds}
  onCreateTag={createTag}
  onUpdateTag={renameTag}
  onDeleteTag={deleteTag}
  isCreating={createMutation.isPending}
  isUpdating={renameMutation.isPending}
  isDeleting={deleteMutation.isPending}
/>
```

The example assumes that the parent has already defined the tag data, state setter, and mutation functions. It does not prescribe a particular data-fetching or state-management library.

## Dependency Relationships

Within the supplied implementation, the direct relationships are:

| Dependency | Role |
| --- | --- |
| `@radix-ui/react-popover` | Anchors and positions the dropdown, controls open state, and handles outside interaction. |
| `@radix-ui/react-scroll-area` | Provides the bounded scrolling viewport for available tags. |
| `useViewportCollisionPadding` | Supplies viewport-aware collision padding. |
| `cn` | Merges conditional utility classes. |
| `Button` | Renders clear, edit, confirm, cancel, and delete actions. |
| `FieldWrapper` | Renders the field label and outer form layout. |
| `Input` | Renders the inline rename editor. |
| `Label` | Provides the styled field anchor surface. |
| `Tag` | Renders selected tag chips and their close actions. |
| Generated icons | Provide search, add, selected, edit, delete, clear, confirm, and cancel affordances. |

The component is part of the broader frontend core components module. Related tag controls in that library include tag selection, tag search, tag input, and tag key-value filtering, but Tags Manager Ui is self-contained in the supplied source and does not directly import those controls.

## Operational Invariants

The following invariants are important when maintaining the component:

- Selection is always represented by IDs, not by copied tag objects.
- A created tag is selected only when the callback returns a truthy ID.
- A failed create does not clear the search input.
- A failed rename does not leave edit mode.
- A failed delete does not remove the tag from selection.
- A tag with an exact case-insensitive name cannot be created through the create option.
- Disabled mode prevents field opening, input editing, and chip removal, but the parent still controls the supplied values.
- The dropdown's filtered list is derived from the current `tags` prop, so the parent must refresh that prop after server-side changes if names or membership change.

## Maintenance Considerations

When modifying Tags Manager Ui, preserve the separation between local interaction state and parent-owned data. Changes to mutation behavior should continue to avoid optimistic selection changes that could diverge from the server. Changes to popover positioning should be tested with a mobile software keyboard because the component explicitly relies on continuous position updates.

Accessibility changes should retain keyboard activation for existing and create rows, selected-state reporting, and focus restoration to the inline input. Visual changes should continue to use the existing frontend core primitives and ODS design tokens rather than introducing a separate control vocabulary.

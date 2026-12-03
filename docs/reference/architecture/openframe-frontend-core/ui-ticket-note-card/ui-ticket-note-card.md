# Ui Ticket Note Card

The Ui Ticket Note Card module provides a client-side React component for presenting one ticket note in a compact card. It displays the note author, optional avatar, text, and creation time, and conditionally exposes edit and delete actions for notes owned by the current user.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and consumed by this application through its frontend-core artifact. Its source is maintained in the [OpenFrame OSS Library ticket note card implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-note-card.tsx).

## Purpose and Scope

Ui Ticket Note Card is a presentational and interaction component at the boundary between ticket-note data and the ticket interface. It owns the local editing experience but does not persist notes, call an API, show confirmation dialogs, or manage a collection of notes.

The component is responsible for:

- Rendering a note inside a bordered card surface.
- Showing the author identity through a small round avatar with a fallback.
- Showing note text and a compact author and timestamp line.
- Showing edit and delete controls only when the note belongs to the current user.
- Managing edit-mode text locally.
- Validating edited text by trimming whitespace and rejecting an empty result.
- Reporting valid edits and deletes through optional callback props.
- Supporting keyboard save and cancel behavior.

The component is not responsible for:

- Loading or saving notes.
- Determining the current user.
- Deciding whether a note is editable beyond the supplied `isOwn` flag.
- Formatting timestamps.
- Rendering a notes list or an empty state.
- Handling server errors or optimistic update reconciliation.

## Module Architecture

The module contains one data contract, one props contract, and one React component. The component composes shared frontend-core primitives for class-name composition, buttons, text input, icons, and avatars.

```mermaid
flowchart LR
    Consumer["Ticket note parent"] --> Card["TicketNoteCard"]
    Consumer --> Data["TicketNote"]
    Card --> Avatar["SquareAvatar"]
    Card --> Input["Input"]
    Card --> Button["Button"]
    Card --> Icons["Generated icons"]
    Card --> Utility["cn utility"]
    Card --> Callbacks["onEdit and onDelete callbacks"]
```

The source file belongs to the shared library rather than the application repository. The application supplies note data and callback behavior, while the library supplies the visual and interaction implementation.

## Core Contracts

### TicketNote

`TicketNote` is the value rendered by the card:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier passed back to edit and delete callbacks. |
| `text` | `string` | Yes | Note body displayed in read mode and used as the initial edit value. |
| `authorName` | `string` | Yes | Author label and avatar fallback source. |
| `authorAvatar` | `string` | No | Optional avatar image source. |
| `createdAt` | `string` | Yes | Already-formatted creation-time text displayed to the user. |
| `isOwn` | `boolean` | Yes | Controls whether edit and delete actions are available. |

The component treats `createdAt` as display-ready text. No date parsing or timezone conversion occurs in this module.

### TicketNoteCardProps

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `note` | `TicketNote` | Yes | Note data rendered by the card. |
| `onEdit` | `(id: string, text: string) => void` | No | Receives the note identifier and trimmed replacement text. |
| `onDelete` | `(id: string) => void` | No | Receives the note identifier when deletion is requested. |
| `className` | `string` | No | Additional classes merged into the card container. |

The optional callbacks also control action availability. If `onEdit` is absent, the edit control is not rendered and saving is a no-op. If `onDelete` is absent, the delete control is not rendered.

## Rendered States

The card has two principal visual states.

### Read Mode

Read mode renders:

- A `SquareAvatar` using `authorAvatar` as the image source.
- The author name as the avatar alternative text and fallback value.
- The note text using the primary text treatment.
- A secondary line containing `authorName`, a bullet separator, and `createdAt`.
- Optional delete and edit icon buttons when `isOwn` is true and their corresponding callbacks exist.

The metadata line is truncated visually and exposes the complete author and timestamp string through its title attribute.

### Edit Mode

Edit mode replaces the note body and metadata with:

- An `Input` initialized from the current local edit value.
- A save button with a success tone.
- A cancel button.

The input receives focus automatically. The action controls remain compact icon buttons and have explicit accessible labels: `Save note` and `Cancel editing`.

```mermaid
stateDiagram-v2
    [*] --> ReadMode
    ReadMode --> EditMode: edit action
    EditMode --> ReadMode: save valid text
    EditMode --> ReadMode: cancel action
    EditMode --> ReadMode: Escape key
    EditMode --> EditMode: save empty text
    ReadMode --> ReadMode: delete action
```

A save attempt with only whitespace does not invoke `onEdit` and leaves the component in edit mode. This behavior applies both to the save button and to the Enter-key shortcut.

## Interaction Flow

The component keeps two local state values:

- `isEditing`, initially `false`, controls the rendered branch.
- `editText`, initially `note.text`, holds the in-progress replacement text.

The edit state is intentionally local. A parent receives the proposed change through `onEdit` and is responsible for updating the source `note` value after persistence. The component does not independently synchronize `editText` when `note.text` changes while the card remains mounted.

```mermaid
flowchart TD
    Start["Read note"] --> OwnCheck{"Note is own?"}
    OwnCheck -->|"No"| Display["Display text and metadata"]
    OwnCheck -->|"Yes"| Actions["Display available actions"]
    Actions -->|"Edit"| Draft["Copy current text into local draft"]
    Draft --> Input["User changes draft"]
    Input --> Submit{"Trimmed text empty?"}
    Submit -->|"Yes"| Input
    Submit -->|"No"| EditCallback["Call onEdit with id and trimmed text"]
    EditCallback --> Display
    Actions -->|"Delete"| DeleteCallback["Call onDelete with id"]
    DeleteCallback --> Display
    Input -->|"Escape"| Cancel["Restore note text and leave edit mode"]
    Cancel --> Display
```

## Keyboard Behavior

The input handles key events as follows:

| Key combination | Behavior |
| --- | --- |
| `Enter` without `Shift` | Prevents the default action and attempts to save. |
| `Shift+Enter` | Does not trigger the save shortcut. The event is left available to the input behavior. |
| `Escape` | Restores the original `note.text` to the local draft and exits edit mode. |

The card uses a single-line `Input`, so the `Shift+Enter` distinction primarily prevents the save handler from treating modified Enter as a submit command.

## Callback and Validation Semantics

### Edit

When saving, the component trims the draft first. If the result is empty, or if `onEdit` is not supplied, it returns without changing modes or invoking a callback. Otherwise it calls:

```typescript
onEdit(note.id, trimmedText)
```

After a valid callback invocation, the card exits edit mode. Persistence success is not awaited because the callback returns `void`; any asynchronous work must be managed by the parent.

### Cancel

Cancel always resets the local draft to the current `note.text` captured by the render and exits edit mode. It does not call a parent callback.

### Delete

The delete button invokes:

```typescript
onDelete(note.id)
```

There is no local confirmation step or delete-state handling. Consumers that require confirmation or error recovery should wrap `onDelete` with that behavior.

## Component Interaction Diagram

```mermaid
sequenceDiagram
    participant User
    participant Card as TicketNoteCard
    participant Parent as Ticket parent
    participant Service as Note persistence

    User->>Card: Select edit
    Card->>Card: Set edit mode and focus input
    User->>Card: Change draft text
    User->>Card: Press Enter
    Card->>Card: Trim draft and validate
    Card->>Parent: onEdit(note id, trimmed text)
    Parent->>Service: Persist updated note
    Service-->>Parent: Persistence result
    Parent-->>Card: Re-render with updated note data
    User->>Card: Select delete
    Card->>Parent: onDelete(note id)
    Parent->>Service: Delete note
```

The sequence shows the intended integration boundary. The card emits user intent; the parent owns persistence and eventual data refresh.

## Layout and Styling

The outer container uses a flex row with a small gap, rounded corners, padding, a border, and the ODS card background. The avatar does not shrink. The content column can shrink and hides overflow, while the action group remains non-shrinking.

The component relies on shared design-system class names and primitives:

- `border-ods-border` and `bg-ods-card` define the card surface.
- `text-ods-text-primary` styles note content.
- `text-ods-text-secondary` styles metadata.
- `text-ods-success` emphasizes the save icon.
- `cn` merges the default classes with an optional consumer `className`.
- `Button`, `Input`, and `SquareAvatar` provide consistent interaction and identity presentation.

The final class name order allows a consumer-supplied `className` to participate in the merge. Consumers should use that extension point for layout placement rather than duplicating the card implementation.

## Accessibility Characteristics

The implementation includes several accessibility-oriented details:

- The avatar receives the author name as alternative text.
- The edit, delete, save, and cancel controls have explicit `aria-label` values.
- The edit input is focused automatically when edit mode starts.
- Enter and Escape provide keyboard alternatives to pointer actions.
- The metadata title preserves the full author and timestamp when the visible line is truncated.

The component does not announce save or delete results and does not expose a busy or error state. Those concerns belong to the parent workflow and its notification or form-status components.

## Integration Guidance

A parent should provide a complete `TicketNote` value and keep the callbacks close to the ticket data layer. A minimal integration shape is:

```typescript
<TicketNoteCard
  note={note}
  onEdit={(id, text) => updateTicketNote(id, text)}
  onDelete={id => removeTicketNote(id)}
/>
```

Recommended parent responsibilities include:

1. Format `createdAt` before passing it to the card.
2. Set `isOwn` from the authenticated user and the note author.
3. Persist edits and deletes through the ticket data layer.
4. Refresh or update the note collection after a successful mutation.
5. Add confirmation, pending, failure, or retry behavior when required.
6. Avoid treating the presence of a callback as authorization; authorization must be enforced by the owning service.

## Dependency and Delivery Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned preview artifact URL recorded for this application. Ui Ticket Note Card is therefore assembled from library code at runtime by the application rather than implemented as an application-local component.

The direct source-level dependencies visible in this module are:

| Dependency | Role |
| --- | --- |
| `cn` | Merges base and caller-provided class names. |
| `CheckIcon` | Save affordance. |
| `PenEditIcon` | Edit affordance. |
| `TrashIcon` | Delete affordance. |
| `XmarkIcon` | Cancel affordance. |
| `Button` | Consistent icon-button behavior and styling. |
| `Input` | Local note editing control. |
| `SquareAvatar` | Author image and fallback presentation. |

These dependencies are imported from the OpenFrame OSS Library source file and are not reimplemented by Ui Ticket Note Card.

## Testing Considerations

Tests for this module should cover behavior at the component boundary rather than persistence details:

- A note renders its text, author, and creation time.
- An avatar uses the supplied image and author fallback values.
- Non-owned notes do not show edit or delete controls.
- Owned notes show only the actions whose callbacks are supplied.
- Editing focuses the input and initializes it with the note text.
- A valid save trims whitespace, calls `onEdit` with the note ID, and exits edit mode.
- An empty or whitespace-only save does not call `onEdit`.
- Escape restores the original text and exits edit mode.
- Delete calls `onDelete` with the note ID.
- Enter saves, while Shift+Enter does not invoke the save path.
- A caller-supplied class name is included on the outer card.

Persistence success, server errors, authorization, and collection updates should be tested in the parent integration rather than inferred from this component.

## Operational Boundaries and Edge Cases

- If `authorAvatar` is absent or cannot be displayed, `SquareAvatar` receives `authorName` as its fallback input.
- If `onEdit` is absent, the card cannot enter edit mode through its rendered controls.
- If `onDelete` is absent, no delete control is rendered.
- If `isOwn` is false, callbacks do not create visible actions; ownership gates the action group.
- A valid edit is reported immediately through the callback, even if the parent later fails to persist it.
- The local draft starts from `note.text`; parent code should provide a fresh note value when external updates must replace an in-progress draft.
- The card does not normalize or sanitize note text beyond trimming the submitted edit value.

## Source Reference

The authoritative implementation for this module is the `ticket-note-card.tsx` file in the OpenFrame OSS Library. The source link is pinned to the revision used by the generated component inventory: [ticket-note-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-note-card.tsx).

# Ticket Note Card Ui

The Ticket Note Card Ui module provides a client-side React card for displaying one ticket note and, when permitted by its inputs, editing or deleting that note. It is published by the OpenFrame OSS Library as part of the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this frontend through the pinned package version `0.0.1124`.

The component is intentionally presentational. It receives the note data and optional mutation callbacks from its parent, manages only the temporary edit state locally, and delegates persistence to the caller.

## Module Scope

The module contains three public TypeScript definitions:

- `TicketNote`: the data contract for a note.
- `TicketNoteCardProps`: the component input contract.
- `TicketNoteCard`: the rendered note card and its interaction state machine.

The implementation source is maintained in the OpenFrame OSS Library:

[Ticket Note Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-note-card.tsx)

## Architecture Overview

Ticket Note Card Ui sits at the presentation boundary of a ticket experience. The parent owns the note collection and persistence operations, while the card owns rendering and the transient draft used during editing.

```mermaid
flowchart LR
    Parent["Ticket note parent"] -->|"note and callbacks"| Card["Ticket Note Card"]
    Card -->|"renders"| Avatar["Square Avatar"]
    Card -->|"renders"| Controls["Button and Input"]
    Card -->|"onEdit or onDelete"| Parent
    Parent -->|"persists changes"| Backend["Ticket data service"]
```

The component is assembled from shared UI primitives and icon exports in the same frontend-core library. The card does not directly call an API, access a store, or subscribe to a ticket service.

## Public Data Contracts

### Ticket Note

`TicketNote` describes the information required to render a note:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier passed to edit and delete callbacks. |
| `text` | `string` | Yes | Note body displayed in the card and used as the initial edit value. |
| `authorName` | `string` | Yes | Author name used for the avatar fallback and metadata line. |
| `authorAvatar` | `string` | No | Optional avatar image source. |
| `createdAt` | `string` | Yes | Display-ready creation timestamp. |
| `isOwn` | `boolean` | Yes | Controls whether the current user sees edit and delete actions. |

The component does not parse or format `createdAt`; the caller supplies the string that should be displayed.

### Ticket Note Card Props

`TicketNoteCardProps` contains the note and optional behavior hooks:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `note` | `TicketNote` | Yes | Note data to render. |
| `onEdit` | `(id: string, text: string) => void` | No | Called with the note identifier and trimmed replacement text. |
| `onDelete` | `(id: string) => void` | No | Called with the note identifier when deletion is requested. |
| `className` | `string` | No | Additional class names merged into the card root. |

Both callbacks are optional so the card can be used in read-only contexts. Edit and delete controls are also gated by `note.isOwn`.

## Component Structure

The rendered card has three primary regions:

1. **Author identity**: a small round `SquareAvatar` uses `authorAvatar` when available and `authorName` as its fallback and accessible alternative text.
2. **Note content**: the note text and an author-and-time metadata line in display mode, or an `Input` with save and cancel controls in edit mode.
3. **Actions**: delete and edit buttons for an owned note when the corresponding callback is supplied.

```mermaid
flowchart TD
    Root["Ticket Note Card"] --> Identity["Author identity"]
    Root --> Content["Content region"]
    Root --> Actions["Owned-note actions"]
    Identity --> Avatar["Square Avatar"]
    Content --> Display["Text and metadata"]
    Content --> Editing["Input, save, and cancel"]
    Actions --> Delete["Delete button"]
    Actions --> Edit["Edit button"]
```

The root uses a flex layout with a border, card background, rounded corners, and padding. The content region is allowed to shrink and hides overflow, while the avatar and action controls remain non-shrinking.

## Interaction Model

The card has two visual states: display mode and edit mode. `isEditing` is local component state and starts as `false`. `editText` is initialized from `note.text`.

```mermaid
stateDiagram-v2
    [*] --> Display
    Display --> Editing: Edit button
    Editing --> Display: Save valid draft
    Editing --> Display: Cancel button
    Editing --> Display: Escape key
    Display --> Display: Delete callback
    Editing --> Editing: Invalid save attempt
```

### Display Mode

In display mode:

- The note text is rendered as the primary content.
- The author name and creation time are rendered as secondary metadata.
- The metadata line is truncated visually and exposes the full author-and-time string through its title attribute.
- Owned notes show a delete button only when `onDelete` exists.
- Owned notes show an edit button only when `onEdit` exists.
- Notes where `isOwn` is `false` do not show either mutation action.

### Entering Edit Mode

Selecting the edit button sets `isEditing` to `true`. The existing note text remains in `editText`, and the input requests focus through `autoFocus` when the editing view mounts.

The edit view contains a single-line `Input`, a save button, and a cancel button. The save button is disabled when the draft contains no non-whitespace characters.

### Saving

Saving follows this sequence:

```mermaid
flowchart TD
    Save["Save requested"] --> Trim["Trim draft text"]
    Trim --> Valid{{"Has content?"}}
    Valid -->|"No"| Stop["Do nothing"]
    Valid -->|"Yes"| Callback{{"onEdit exists?"}}
    Callback -->|"No"| Stop
    Callback -->|"Yes"| Notify["Call onEdit with id and trimmed text"]
    Notify --> Close["Leave edit mode"]
```

The callback receives the note identifier and trimmed text. The card does not wait for a promise, show a loading state, or update the canonical note object itself. The parent is responsible for persistence, error handling, and supplying updated `note` data after a successful mutation.

### Cancelling

Cancelling restores `editText` from the current `note.text` and leaves edit mode. This prevents an abandoned draft from being retained the next time editing begins.

### Keyboard Handling

The input handles two keyboard shortcuts:

- **Enter without Shift**: prevents the default behavior and attempts to save.
- **Escape**: restores the original note text and cancels editing.
- **Shift+Enter**: is not intercepted by the component and therefore does not trigger the save path.

Because the control is an `Input`, the note editor is visually and behaviorally a single-line editor. The Shift+Enter branch is still explicitly preserved in the keyboard handler so an Enter event with Shift does not invoke saving.

## Data And Event Flow

The note enters from the parent, is copied into local edit state only when editing starts, and leaves through callback events. Persistence remains outside the component.

```mermaid
sequenceDiagram
    participant Parent as Ticket note parent
    participant Card as Ticket Note Card
    participant User as User
    participant Service as Ticket data service
    Parent->>Card: Render note and optional callbacks
    Card-->>User: Show note and permitted actions
    User->>Card: Select edit
    Card-->>User: Show focused input with note text
    User->>Card: Change draft
    User->>Card: Press Enter or select save
    Card->>Card: Trim and validate draft
    Card->>Parent: onEdit(note.id, trimmedText)
    Parent->>Service: Persist note update
    Service-->>Parent: Return mutation result
    Parent->>Card: Render updated note data
```

Deletion is similarly delegated: the card calls `onDelete(note.id)` when the owned-note delete button is selected. No confirmation dialog or optimistic update is implemented in this module.

## Dependency Boundaries

The direct implementation dependencies are:

| Dependency | Role |
| --- | --- |
| `cn` utility | Merges the base root classes with the optional `className`. |
| `CheckIcon` | Indicates the save action. |
| `PenEditIcon` | Indicates the edit action. |
| `TrashIcon` | Indicates the delete action. |
| `XmarkIcon` | Indicates cancellation. |
| `Button` | Provides action buttons with size, tone, and variant styling. |
| `Input` | Provides the editable note field. |
| `SquareAvatar` | Displays the author image or fallback identity. |
| React `useState` | Stores edit mode and the current draft. |

These dependencies are imported from the OpenFrame OSS Library frontend-core source. The consuming frontend receives them through the `@flamingo-stack/openframe-frontend-core` package rather than implementing them in this module.

## Styling And Accessibility

The card uses utility classes from the shared design system:

- `border-ods-border` and `bg-ods-card` establish the card surface.
- `text-ods-text-primary` and `text-ods-text-secondary` establish content hierarchy.
- `text-h4` and `text-h6` provide typography roles for note text and metadata.
- `data-tone="success"` and `data-tone="danger"` communicate save and delete intent to the button styling system.

The mutation buttons have explicit accessible labels: `Save note`, `Cancel editing`, `Delete note`, and `Edit note`. The avatar receives the author name as its alternative text and fallback value. The metadata title preserves the complete author-and-time string when the visible line is truncated.

## Ownership And Permissions

`isOwn` is the only ownership signal consumed by the component. It is a display-level guard, not an authorization mechanism. The parent or backend must enforce actual permissions before providing mutation callbacks or accepting mutations.

The effective action matrix is:

| `isOwn` | `onEdit` | `onDelete` | Visible mutation controls |
| --- | --- | --- | --- |
| `false` | Any | Any | None |
| `true` | Missing | Missing | None |
| `true` | Present | Missing | Edit |
| `true` | Missing | Present | Delete |
| `true` | Present | Present | Edit and delete |

## Integration Guidance

A parent integrating Ticket Note Card Ui should:

1. Provide a stable note identifier and display-ready metadata.
2. Pass `isOwn` based on the authenticated user and the note author.
3. Pass `onEdit` only when the parent can persist an edit and refresh or reconcile the note.
4. Pass `onDelete` only when the parent can handle deletion and update the surrounding note list.
5. Handle asynchronous service failures outside the card, because callback results are not inspected by the component.
6. Use `className` for layout-specific adjustments while preserving the card's base surface and spacing classes.

A minimal usage shape is:

```tsx
<TicketNoteCard
  note={note}
  onEdit={(id, text) => updateTicketNote(id, text)}
  onDelete={id => deleteTicketNote(id)}
/>
```

The example shows the callback boundary only. The parent remains responsible for the definitions of `note`, `updateTicketNote`, and `deleteTicketNote`.

## Behavioral Considerations

- An empty or whitespace-only draft cannot be saved.
- The saved value is trimmed before `onEdit` is called.
- A missing `onEdit` prevents saving even if edit mode is somehow entered.
- A missing `onDelete` removes the delete control.
- Editing does not automatically synchronize the local draft if the parent changes `note.text` while the card is already in edit mode; cancelling explicitly restores the current prop value.
- The component does not render loading, error, confirmation, or success feedback for mutations.
- The component is marked `'use client'` because it uses React state and event handlers.

## Source And Version Context

Ticket Note Card Ui is part of the OpenFrame OSS Library frontend-core artifact consumed by OpenFrame OSS Frontend. The repository ecosystem records the dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. For implementation details and changes to the component, consult the versioned source file in the OpenFrame OSS Library:

[OpenFrame OSS Library Ticket Note Card implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-note-card.tsx)

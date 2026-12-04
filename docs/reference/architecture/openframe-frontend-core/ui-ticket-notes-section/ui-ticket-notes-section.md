# Ui Ticket Notes Section

The Ui Ticket Notes Section module renders the notes attached to a ticket and, when configured, provides a compact input for adding new notes. It is a controlled presentation component from the `@flamingo-stack/openframe-frontend-core` artifact. The component owns only the draft text for a new note; the consuming application owns note data, persistence, editing, and deletion.

The implementation is provided by [`ticket-notes-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-notes-section.tsx).

## Purpose and Scope

Ui Ticket Notes Section is responsible for:

- Rendering each supplied note in list order.
- Delegating note presentation and per-note interactions to `TicketNoteCard`.
- Maintaining the draft value for a new note locally.
- Trimming note text before submission.
- Supporting Enter-to-submit while preserving Shift+Enter for multiline input behavior.
- Disabling the add-note controls while an add operation is in progress.

It does not fetch notes, assign identifiers, format timestamps, call an API, or update the `notes` array after a callback. A parent component must perform those operations and pass the resulting state back to the section.

## Architecture Overview

The module is a thin orchestration layer around a list of ticket-note cards and an optional composer. `TicketNotesSection` supplies note-specific callbacks to `TicketNoteCard`, while the parent remains the state and data boundary.

```mermaid
flowchart TD
    Parent["Ticket detail parent"] -->|"notes and callbacks"| Section["TicketNotesSection"]
    Section -->|"one note per item"| Card["TicketNoteCard"]
    Section -->|"draft text and add controls"| Composer["Note composer"]
    Composer -->|"trimmed text"| Parent
    Card -->|"edit or delete events"| Parent
    Parent -->|"updated notes"| Section
```

## Component Structure

### TicketNotesSection

`TicketNotesSection` accepts the note collection and optional event handlers. It maps `notes` to `TicketNoteCard` instances using `note.id` as the React key. The section wrapper uses a vertical flex layout with a small gap and merges an optional caller-provided class name through the shared `cn` utility.

The component uses one local state value:

- `noteText`: the current value in the add-note input.

The local state is intentionally limited to the in-progress draft. Existing notes remain controlled by the `notes` prop.

### TicketNoteCard

Each note is rendered by the library's `TicketNoteCard` component. That component receives the complete `TicketNote` value and the section's edit and delete handlers. It is responsible for displaying author identity, note text, creation time, and ownership-sensitive edit and delete controls.

The section therefore does not duplicate card behavior. A note's `isOwn` value determines whether the card can expose edit and delete actions, while the presence of `onEditNote` and `onDeleteNote` determines whether those actions are wired.

### Note Composer

The composer is rendered only when `onAddNote` is provided. It contains:

- An `Input` whose value is bound to `noteText`.
- A send `Button` with an outline icon-button presentation.
- A `Send03Icon` visual affordance.

The input and button are disabled when `isAddingNote` is true. The button is also disabled when the trimmed draft is empty.

## Public API

### TicketNotesSectionProps

| Property | Type | Required | Description |
|---|---|---:|---|
| `notes` | `TicketNote[]` | Yes | Notes to render, in the order they should appear. |
| `onAddNote` | `(text: string) => void` | No | Called with trimmed text when a new note is submitted. Its presence enables the composer. |
| `onEditNote` | `(id: string, text: string) => void` | No | Passed to each note card to handle edits. |
| `onDeleteNote` | `(id: string) => void` | No | Passed to each note card to handle deletion. |
| `isAddingNote` | `boolean` | No | Disables the composer while an add operation is pending. |
| `className` | `string` | No | Additional classes merged onto the outer section container. |

### TicketNote

The `TicketNote` model is supplied by the sibling ticket-note-card module in the upstream library:

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Stable note identifier and React list key. |
| `text` | `string` | Note body displayed by the card. |
| `authorName` | `string` | Author name used for attribution and avatar fallback. |
| `authorAvatar` | `string` | Optional avatar source. |
| `createdAt` | `string` | Display-ready creation-time value. |
| `isOwn` | `boolean` | Indicates whether the current user owns the note and may receive edit or delete controls. |

## Interaction and Data Flow

The section supports three independent parent-controlled mutations: add, edit, and delete. Only the add draft is held locally.

```mermaid
sequenceDiagram
    participant User
    participant Section as TicketNotesSection
    participant Parent as Ticket detail parent
    participant Service as Note persistence service

    User->>Section: Enter note text
    User->>Section: Press Enter or select Send
    Section->>Section: Trim draft and validate guards
    Section->>Parent: onAddNote(trimmedText)
    Parent->>Service: Persist new note
    Service-->>Parent: Updated note result
    Parent-->>Section: Re-render with updated notes
```

### Add Flow

1. The user types into the input, updating `noteText`.
2. Enter without Shift or the send button invokes `handleSend`.
3. The handler trims the draft.
4. Submission stops when the trimmed value is empty, `onAddNote` is absent, or `isAddingNote` is true.
5. Otherwise, `onAddNote` receives the trimmed value.
6. The local draft is cleared immediately after the callback is invoked.
7. The parent is expected to persist the note and provide the updated `notes` prop.

The component does not await the callback and does not infer success or failure. If the parent needs to preserve the draft after a failed request, it must provide a separate recovery mechanism because the section clears its draft after invoking the callback.

### Keyboard Behavior

- Enter submits the draft when Shift is not held.
- The default Enter behavior is prevented for a submit attempt.
- Shift+Enter does not invoke the section's submit handler, allowing the underlying input behavior to decide how multiline entry is represented.
- The send button uses the same guarded handler as the keyboard path, so both submission methods apply identical validation.

### Edit and Delete Flow

Edit and delete handlers are passed unchanged to every `TicketNoteCard`:

```mermaid
flowchart LR
    NoteCard["TicketNoteCard"] -->|"onEditNote(id, text)"| Parent["Ticket detail parent"]
    NoteCard -->|"onDeleteNote(id)"| Parent
    Parent --> Service["Note persistence service"]
    Service --> Parent
    Parent -->|"new notes prop"| Section["TicketNotesSection"]
```

The section does not check ownership itself. The card uses `TicketNote.isOwn` together with the presence of each callback to decide whether the corresponding controls are available.

## Rendering and State Rules

### Notes List

Every item in `notes` produces one `TicketNoteCard`. An empty array produces no cards, but the add composer can still be shown when `onAddNote` is supplied.

The list is not sorted or filtered by the section. Ordering, pagination, and deduplication belong to the caller.

### Conditional Composer

The add composer is an opt-in capability. Omitting `onAddNote` makes the section read-only with respect to adding notes and removes the input and send button entirely. Edit and delete behavior can still be configured independently through their respective callbacks.

### Loading State

`isAddingNote` is an interaction lock for the composer. It disables both the input and send button, preventing duplicate add submissions while the parent performs persistence. It does not disable existing note-card actions.

### Validation

The section applies whitespace normalization only at submission time:

- A whitespace-only draft is rejected.
- Leading and trailing whitespace is removed before `onAddNote` is called.
- Existing note text is not transformed by this component.

## Dependency Relationships

```mermaid
flowchart TD
    Section["TicketNotesSection"] --> React["React useState and keyboard events"]
    Section --> Utility["cn utility"]
    Section --> Input["Shared Input"]
    Section --> Button["Shared Button"]
    Section --> Icon["Send03Icon"]
    Section --> Card["TicketNoteCard"]
    Card --> NoteModel["TicketNote"]
```

The upstream library owns the reusable UI primitives and note-card implementation. The frontend application supplies the domain callbacks that connect those primitives to ticket APIs or local state.

## Integration Guidance

A typical integration should:

1. Load ticket notes in the parent or a ticket data hook.
2. Pass the current array to `notes`.
3. Implement `onAddNote` to start persistence and set `isAddingNote`.
4. Replace the notes array after a successful add, edit, or delete operation.
5. Pass `onEditNote` and `onDeleteNote` only when the surrounding ticket view supports those actions.
6. Keep `TicketNote.createdAt` ready for display because this section does not format dates.
7. Ensure `TicketNote.id` is stable and unique within the rendered collection.

The module is suitable for both read-only and interactive ticket views:

```typescript
<TicketNotesSection
  notes={ticketNotes}
  onAddNote={handleAddNote}
  onEditNote={handleEditNote}
  onDeleteNote={handleDeleteNote}
  isAddingNote={isAddingNote}
/>
```

For a read-only view, omit `onAddNote`, `onEditNote`, and `onDeleteNote` as appropriate.

## Error and Concurrency Considerations

The component does not expose an error callback, retry behavior, or optimistic-update policy. The parent should decide how to handle:

- Network or authorization failures.
- Duplicate requests from other clients.
- Conflicts between an edit and a concurrent update.
- Whether a newly added note appears optimistically or only after persistence.
- Whether a failed operation should produce a notification or restore data.

`isAddingNote` should remain true for the duration of the add request and should be reset on both success and failure. Because the local draft is cleared when `onAddNote` is invoked, failure recovery should be designed at the parent level.

## Accessibility Notes

The component provides an accessible name for the send control through `aria-label="Send note"`. The underlying shared input should retain its normal input semantics. Note-card edit, delete, save, and cancel controls are also named by the upstream `TicketNoteCard` implementation.

The Enter shortcut is convenient for single-line submission, while Shift+Enter is intentionally reserved for multiline input behavior. Consumers should preserve the supplied labels and ensure the surrounding ticket page exposes an appropriate heading or landmark when needed.

## Testing Considerations

Tests for an integration should verify:

- All supplied notes render in the supplied order.
- The composer is absent when `onAddNote` is omitted.
- Empty and whitespace-only drafts do not invoke `onAddNote`.
- Submitted text is trimmed.
- Enter submits and Shift+Enter does not trigger the section submit path.
- The send button is disabled for an empty draft and while `isAddingNote` is true.
- The input is disabled while `isAddingNote` is true.
- Edit and delete callbacks receive the expected note identifier and text through the note card.
- The parent re-renders the component with updated notes after mutations.

## Source and Ownership

Ui Ticket Notes Section is consumed by this frontend application from the published `@flamingo-stack/openframe-frontend-core` package. The component source and the related `TicketNoteCard` implementation are maintained in the [`flamingo-stack/openframe-oss-lib` repository](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-notes-section.tsx). Application-specific persistence and ticket data orchestration remain outside this module.

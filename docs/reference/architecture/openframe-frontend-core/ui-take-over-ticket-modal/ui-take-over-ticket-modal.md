# Ui Take Over Ticket Modal

The Ui Take Over Ticket Modal is a reusable React confirmation dialog for transferring an actively assisted ticket from the AI assistant to a technician. It presents a target ticket status and technician selector, preserves the selected technician's identity during server-backed searches, and delegates the actual ticket mutation to its consumer through `onConfirm`.

The module is implemented in the OpenFrame Frontend Core artifact and consumed by applications through the shared UI package. [View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/take-over-ticket-modal.tsx).

## Purpose and Scope

The modal coordinates the presentation and local selection state required before a technician takes ownership of a ticket. It does not perform the backend mutation, change ticket state directly, start the direct chat, or stop the AI assistant itself. Those operations belong to the consumer supplied through `onConfirm`.

Its responsibilities are to:

- Display the ticket reference and explain the consequences of taking over.
- Select a destination ticket status, defaulting to the first status when no explicit status is selected.
- Select an assignable technician, with optional server-side search.
- Render status colors and technician avatars consistently.
- Re-seed selections whenever the modal opens with new defaults.
- Prevent accidental closure and duplicate confirmation while a confirmation is pending.
- Adapt the footer for desktop and mobile layouts.

## Architecture Overview

The module is a presentational boundary around shared modal, autocomplete, and identity-rendering primitives. Its parent supplies data and owns the side effects.

```mermaid
flowchart LR
    Consumer["Ticket workflow consumer"] --> Modal["Take Over Ticket Modal"]
    Modal --> Status["Status Autocomplete"]
    Modal --> Assignee["Assigned Autocomplete"]
    Modal --> Dialog["Modal V2"]
    Status --> StatusRows["Status option renderer"]
    Assignee --> AssigneeRows["Assignee option renderer"]
    Assignee --> Search["Optional server search callback"]
    Modal --> Confirm["onConfirm selection"]
    Confirm --> Workflow["Status, assignment, and chat transition"]
```

The implementation is part of `@flamingo-stack/openframe-frontend-core`, version `0.0.977` in this application’s dependency graph. The application supplies the ticket workflow context; the shared artifact supplies the reusable UI behavior and types.

## Component Model

### TakeOverTicketModal

`TakeOverTicketModal` is the primary client component. It owns two pieces of transient state:

- `statusId`, initialized from `initialStatusId`.
- `assigneeId`, initialized from `initialAssigneeId`.

The component derives `selectedStatusId` from the current status selection, or from the first item in `statusOptions` when the current selection is null. The selected status is then used to render the color swatch in the status field.

The modal is intentionally controlled for visibility. The consumer passes `isOpen`, handles closing through `onClose`, and receives a valid selection through `onConfirm`.

### TakeOverTicketModalProps

The public props define the boundary between the shared component and the ticket workflow.

| Prop | Type | Behavior |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the dialog is displayed. |
| `onClose` | `() => void` | Called when the user closes the modal, unless confirmation is pending. |
| `ticketRef` | `string` | Highlighted ticket identifier and title shown in the explanation. |
| `statusOptions` | `TakeOverStatusOption[]` | Allowed target statuses in the order supplied by the consumer. |
| `assigneeOptions` | `TakeOverAssigneeOption[]` | Assignable technicians in the order supplied by the consumer. |
| `assigneesLoading` | `boolean` | Shows loading state in the assigned picker while retaining prior rows. |
| `initialStatusId` | `string \| null` | Initial status; the first status is used as the effective fallback. |
| `initialAssigneeId` | `string \| null` | Initial technician; there is no technician fallback inside the modal. |
| `initialAssigneeOption` | `TakeOverAssigneeOption` | Supplies the selected technician’s display data when server results omit that technician. |
| `isPending` | `boolean` | Locks close behavior and confirmation while the consumer performs the operation. |
| `onAssigneeSearchChange` | `(query: string) => void` | Optional callback for raw assigned-picker queries. |
| `onConfirm` | `(selection: TakeOverTicketSelection) => void` | Receives the selected status and technician identifiers. |

### Selection Types

`TakeOverStatusOption` extends the shared `AutocompleteOption` with a required `color` value. `TakeOverAssigneeOption` extends the same option shape with an optional, already-resolved `imageUrl`.

`TakeOverTicketSelection` is the confirmation payload:

```typescript
interface TakeOverTicketSelection {
  statusId: string;
  assigneeId: string;
}
```

The callback is invoked only when both identifiers are present and `isPending` is false.

## Selection Lifecycle

The component re-seeds selections when the opening state or either initial identifier changes. This is performed during rendering rather than in an effect so the first visible frame of a newly opened modal does not briefly show the previous session’s selections. The initial state initializers cover the first mount.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Opened: isOpen becomes true
    Opened --> Editing: seed initial selections
    Editing --> Editing: change status or technician
    Editing --> Searching: technician query changes
    Searching --> Editing: options update
    Editing --> Pending: valid confirmation
    Pending --> Closed: consumer completes and closes
    Pending --> Pending: ignore close and duplicate confirm
    Editing --> Closed: close requested
```

The effective status selection follows this rule:

1. Use the current `statusId` when it is non-null.
2. Otherwise use `statusOptions[0].value`.
3. If neither exists, the Take Over button remains disabled.

The assignee selection does not have an internal fallback. A consumer that wants the signed-in technician selected by default must pass that identifier as `initialAssigneeId`.

## User Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Consumer
    participant Modal
    participant Search as Assignee Search
    participant Backend as Ticket Workflow Backend

    Consumer->>Modal: Open with ticket, statuses, and assignees
    Modal-->>User: Show explanation and selectors
    User->>Modal: Select status
    User->>Modal: Type technician query
    Modal->>Search: onAssigneeSearchChange(raw query)
    Search-->>Consumer: Return matching technician options
    Consumer->>Modal: Update assigneeOptions and loading state
    User->>Modal: Select technician
    User->>Modal: Activate Take Over
    Modal->>Consumer: onConfirm({ statusId, assigneeId })
    Consumer->>Backend: Apply status and assignment workflow
    Backend-->>Consumer: Report completion
    Consumer->>Modal: Close or retain modal based on result
```

The modal does not debounce the search callback. The callback receives the raw query on each keystroke; debouncing belongs to the consumer. The callback is also expected to receive an empty string when the picker resets, such as after a pick, close, or clear action, according to the shared autocomplete behavior described by the component contract.

## Rendering Details

### Status Selector

The status selector uses the shared `Autocomplete` component with:

- The supplied `statusOptions` list.
- The effective selected status value.
- A `ColorSwatch` adornment for the selected status.
- `renderTicketStatusOption` for each dropdown row.

Each status row contains a color swatch, a truncated label, and a check icon when selected. The consumer controls the option ordering and any grouping, such as placing custom statuses before standard statuses.

### Assigned Selector

The assigned selector uses the shared `Autocomplete` component with:

- Options transformed by `withTicketAssigneeAvatars`.
- The current `assigneeId`.
- The optional `assigneesLoading` indicator.
- The optional `onAssigneeSearchChange` callback.
- `initialAssigneeOption` passed as a selected option when supplied.
- `renderTicketAssigneeOption` for each dropdown row.

Each technician row contains a round `SquareAvatar`, a truncated label, and a check icon when selected. The avatar falls back to the technician label when no image URL is available.

### Footer and Responsive Layout

The dialog uses `ModalV2`, `ModalV2Header`, `ModalV2Title`, and `ModalV2Footer`.

- On desktop, the footer displays the accent Take Over button and an empty flexible area; the close control is provided by the modal header.
- On mobile, the footer adds an outline Cancel button and keeps the Take Over button full width.
- The two selectors stack vertically by default and switch to a two-column layout at the medium breakpoint.
- The dialog uses a medium-screen maximum width of 600 pixels.

## Helper Functions

### renderTicketStatusOption

`renderTicketStatusOption(option, isSelected)` renders a status dropdown row. It reads the option’s `label` and `color`, displays the color through `ColorSwatch`, truncates long labels with `TruncateText`, and adds a check icon for the selected row.

Although its argument is typed as `AutocompleteOption` for compatibility with the autocomplete renderer, the implementation expects the option to satisfy `TakeOverStatusOption`.

### renderTicketAssigneeOption

`renderTicketAssigneeOption(option, isSelected)` renders a technician row. It reads `label` and `imageUrl`, creates a round `SquareAvatar`, truncates the label, and displays a check icon when selected.

### withTicketAssigneeAvatars

`withTicketAssigneeAvatars(options)` returns a new array in which each technician option receives an `icon` containing its avatar. This matters for server-backed search: the selected technician can remain displayed with the correct avatar even after a later search response no longer includes that technician in the current option page.

The helper is used both for the visible option list and for `initialAssigneeOption`, ensuring that the leading selected-value adornment and dropdown rows use the same identity presentation.

## Confirmation and Close Semantics

The confirmation handler validates the local state before invoking the consumer:

- If no effective status exists, it returns without calling `onConfirm`.
- If no technician is selected, it returns without calling `onConfirm`.
- If `isPending` is true, it returns without calling `onConfirm`.
- Otherwise, it sends `{ statusId: selectedStatusId, assigneeId }` to `onConfirm`.

When `isPending` is true, the modal receives a no-op close handler. The Cancel button is disabled, and the Take Over button shows loading state. This prevents the user from abandoning or duplicating an in-flight workflow.

The rendered Take Over button is also disabled when either required selection is missing. The handler-level checks remain important because UI disabled state alone is not a complete event boundary.

## Server-Side Assignee Search

The assigned picker supports a consumer-managed search model rather than local filtering. When `onAssigneeSearchChange` is supplied:

1. The modal forwards the raw input query.
2. The consumer debounces the query if needed and requests matching technicians.
3. The consumer updates `assigneeOptions` and `assigneesLoading`.
4. The modal keeps rendering previous rows while loading.
5. The selected technician can continue to render from `initialAssigneeOption` even if the current server result omits it.

This design keeps network policy, pagination, authorization, and caching outside the shared presentational component.

## Consumer Integration Responsibilities

A consumer integrating the module should:

- Build status options with stable identifiers, labels, and colors.
- Build technician options with stable identifiers and display labels.
- Pass a deliberate `initialAssigneeId`, commonly the signed-in technician’s identifier.
- Pass `initialAssigneeOption` when the selected technician may be absent from the first server result page.
- Debounce and authorize server-side assignee searches.
- Treat `onConfirm` as the start of the take-over workflow, not as proof that the backend mutation succeeded.
- Set `isPending` while applying the status and assignment transition.
- Close the modal only after the workflow has reached the desired state, or provide an error path that clears the pending state.

The consumer is also responsible for any atomic backend mutation or coordinated sequence that changes the ticket status, assigns the technician, switches the conversation to direct mode, and stops the AI assistant.

## Error and Empty-State Considerations

The modal itself does not render a backend error state. Consumers should surface failures outside or alongside the modal and reset `isPending` so the user can retry or cancel.

If `statusOptions` is empty, no status can be confirmed and the effective status is null. If `assigneeOptions` is empty, the user cannot select a technician unless a valid selected value is already retained by the autocomplete contract. In either case, the Take Over action remains unavailable until both identifiers are valid.

Long status and technician labels are truncated in option rows to preserve layout. Avatar loading and fallback behavior are delegated to `SquareAvatar`.

## Testing and Maintenance Guidance

Tests for consumers of this module should verify:

- The first status is used when no initial status is provided.
- Explicit initial status and technician selections are restored each time the modal opens.
- Changing either selector changes the confirmation payload.
- Confirmation is blocked when a required identifier is missing.
- Confirmation is blocked while pending.
- Closing is blocked while pending.
- The mobile Cancel action invokes `onClose` when not pending.
- Raw assignee search queries reach the consumer callback.
- A selected technician retains its label and avatar when server search results omit it.
- Status colors and technician avatars appear in both selected values and option rows.

When modifying the module, preserve the separation between presentation and ticket orchestration. Changes to backend behavior, ticket state transitions, or chat mode should be implemented by the consuming workflow rather than embedded in this shared UI component.

## Dependency Summary

The module directly composes these primitives from the same OpenFrame Frontend Core artifact:

- `Autocomplete` and `AutocompleteOption` for status and technician selection.
- `Button` for responsive footer actions.
- `ColorSwatch` for status identity.
- `ModalV2`, `ModalV2Footer`, `ModalV2Header`, and `ModalV2Title` for dialog structure.
- `SquareAvatar` for technician identity.
- `TruncateText` for bounded option labels.
- `CheckIcon` for selected-option feedback.

No additional module documentation links are included because the supplied module tree does not verify separate generated documentation files for these dependencies. The source link above is the verified cross-repository reference for the implementation.

# Ui Reopen Ticket Modal

The Ui Reopen Ticket Modal module provides the presentational dialog used to reopen a resolved or archived ticket. It collects a target ticket status, an assignee, and an optional explanation of what remains unresolved. The component does not perform the reopen request itself; the consuming application supplies option data, controls loading state, and handles the confirmed selection.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. The source is available in [reopen-ticket-modal.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/reopen-ticket-modal.tsx).

## Purpose And Scope

Ui Reopen Ticket Modal is responsible for:

- Presenting a modal titled “Reopen Ticket”.
- Explaining that the ticket will return to the selected status and appear on the board.
- Requiring both a status and an assignee before confirmation.
- Providing an optional reason field capped at 1,000 characters.
- Supporting server-backed assignee search and loading states.
- Resetting the form when a new modal session opens.
- Preventing dismissal while confirmation is in flight.
- Adapting its footer controls for desktop and mobile layouts.

It is intentionally a controlled, presentational boundary. It does not fetch statuses or users, mutate ticket data, display a success toast, or decide how the backend reopen operation is implemented.

## Module Architecture

The modal combines local form state with caller-owned data and shared UI primitives from the frontend core library.

```mermaid
flowchart TD
    Consumer["Ticket Consumer"] --> Modal["ReopenTicketModal"]
    Consumer --> StatusData["Status Options"]
    Consumer --> AssigneeData["Assignee Options"]
    Modal --> Dialog["ModalV2"]
    Modal --> StatusPicker["Autocomplete: Status"]
    Modal --> AssigneePicker["Autocomplete: Assigned"]
    Modal --> ReasonField["Textarea: Reason"]
    Modal --> Confirm["ReopenTicketSelection"]
    Confirm --> Consumer
    AssigneePicker --> Search["Optional Server Search Callback"]
    Consumer --> Search
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `ReopenTicketModal` | Owns transient status, assignee, and reason state; validates the confirmation boundary; renders the dialog. |
| `ModalV2` | Provides dialog presentation, open state, close behavior, and layout. |
| `Autocomplete` | Provides single-select status and assignee controls, including search and loading behavior. |
| `ColorSwatch` | Displays the selected status color beside the status field. |
| `Textarea` | Captures the optional reopen reason and enforces the visible character limit. |
| `Button` | Renders mobile cancellation and the reopen action. |
| Take-over option helpers | Reuse status and assignee option rendering and avatar decoration shared with the take-over workflow. |

## Public API

### `ReopenTicketModalProps`

The public props are defined by the library component `ReopenTicketModalProps`.

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `isOpen` | `boolean` | Yes | Controls whether the modal is visible. |
| `onClose` | `() => void` | Yes | Called when the user closes the modal, unless confirmation is pending. |
| `ticketRef` | `string` | Yes | Ticket reference shown in the explanatory text, such as a ticket number and subject. |
| `statusOptions` | `TakeOverStatusOption[]` | Yes | Allowed target statuses in display order. Each status includes an autocomplete value, label, and color. |
| `assigneeOptions` | `TakeOverAssigneeOption[]` | Yes | Assignable users in display order. Each option can include a resolved avatar URL. |
| `onConfirm` | `(selection: ReopenTicketSelection) => void` | Yes | Receives the normalized selection after validation. |
| `assigneesLoading` | `boolean` | No | Shows the assignee picker loading state while retaining previous rows. |
| `initialStatusId` | `string \| null` | No | Seeds the status selection when the modal opens. If absent, the first status option is used for the effective selection. |
| `initialAssigneeId` | `string \| null` | No | Seeds the assignee selection. Unlike status, there is no fallback assignee. |
| `initialAssigneeOption` | `TakeOverAssigneeOption` | No | Supplies display data for a pre-selected assignee that is missing from the current server result. |
| `isPending` | `boolean` | No | Locks dismissal and reason editing while the consumer performs the reopen operation. Defaults to `false`. |
| `onAssigneeSearchChange` | `(query: string) => void` | No | Receives the raw assignee query on each keystroke and an empty string when the picker resets. Debouncing belongs to the consumer. |

### `ReopenTicketSelection`

The confirmation payload has the following shape:

| Field | Type | Description |
| --- | --- | --- |
| `statusId` | `string` | Effective selected status. This is the current status selection or the first status option when no explicit status has been selected. |
| `assigneeId` | `string` | Selected assignee identifier. Confirmation is blocked when this value is absent. |
| `reason` | `string \| null` | Trimmed reason, capped at 1,000 characters; blank input becomes `null`. |

The option types and render helpers come from the sibling library module [Take Over Ticket Modal](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/take-over-ticket-modal.tsx). `TakeOverStatusOption` extends the autocomplete option shape with `color`, while `TakeOverAssigneeOption` can provide `imageUrl` for avatar rendering.

## State Model

The component maintains three user-editable values:

- `statusId`: Explicit status selection, initially seeded from `initialStatusId`.
- `assigneeId`: Explicit assignee selection, initially seeded from `initialAssigneeId`.
- `reason`: Local text input, initially empty.

The displayed or submitted status is computed as `statusId`, followed by the first entry in `statusOptions` when `statusId` is empty. The assignee has no equivalent fallback. This distinction ensures that a missing assignee never silently routes a reopened ticket to an unintended user.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Opened: isOpen becomes true
    Opened --> Editing: seed initial values and clear reason
    Editing --> Editing: change status, assignee, or reason
    Editing --> Pending: confirm valid selection
    Pending --> Pending: keep modal open and lock dismissal
    Pending --> Closed: consumer completes and sets isOpen false
    Editing --> Closed: close requested
```

### Session Reseeding

A new opening session reseeds status and assignee from the current initial props and clears the reason. The implementation tracks the previous `{ isOpen, initialStatusId, initialAssigneeId }` tuple and performs this update during rendering rather than in an effect.

This avoids showing one frame of the previous session's values when the modal remains mounted while closed. It also means consumers should update the initial values before or with the next opening session when they need to restore a different ticket assignment.

## Interaction Flow

The normal confirmation path is:

```mermaid
sequenceDiagram
    participant User
    participant Modal as ReopenTicketModal
    participant Consumer
    participant Backend
    User->>Modal: Open modal
    Modal->>Modal: Seed status and assignee, clear reason
    User->>Modal: Select status and assignee
    User->>Modal: Enter optional reason
    User->>Modal: Click Reopen Ticket
    Modal->>Modal: Trim and cap reason
    Modal->>Consumer: onConfirm(selection)
    Consumer->>Backend: Reopen ticket request
    Backend-->>Consumer: Success or failure
    Consumer-->>Modal: Update isPending and isOpen
```

The component itself does not await the consumer callback. The consumer owns request lifecycle state and should set `isPending` while the backend operation is active.

## Status Selection

The status picker uses the caller's `statusOptions` without reordering them. The first option is the effective fallback when no explicit status is selected. When a status is selected, its color is rendered as a `ColorSwatch` adornment in the field, and `renderTicketStatusOption` renders each menu row with:

- A color swatch.
- A truncated status label.
- An accent check mark for the selected row.

The component does not know which status represents “Tech Required”. The consumer is responsible for ordering options and passing the intended default through `initialStatusId`.

## Assignee Selection And Search

The assignee picker follows the same single-select autocomplete pattern as the take-over workflow. Before rendering, `withTicketAssigneeAvatars` adds avatar adornments to the supplied options, and `renderTicketAssigneeOption` renders the avatar, label, truncation, and selected-state check mark.

Server search behavior is delegated to `onAssigneeSearchChange`:

1. The callback receives the raw query on each keystroke.
2. The consumer may debounce the callback before querying its service.
3. `assigneesLoading` displays the loading state while prior rows remain available.
4. Selecting an option, closing the picker, or clearing it causes the autocomplete to report an empty query.
5. `initialAssigneeOption` keeps the selected user's label and avatar available when the selected user is not present in the current server result.

The modal never filters `assigneeOptions` locally when server search is configured. This prevents the client from discarding valid server-side matches.

## Reason Handling

The reason field is optional and uses the shared `Textarea` component.

- The visible input limit is 1,000 characters.
- On confirmation, surrounding whitespace is removed.
- An empty result is converted to `null`.
- A non-empty result is capped again before it is passed to `onConfirm`.
- The field is disabled while `isPending` is true.

The duplicated client-side cap mirrors the backend contract and prevents the modal from presenting a value that the server will later truncate.

## Confirmation And Close Behavior

The confirmation action is available only when an effective status and an assignee exist. The internal `handleConfirm` also guards against confirmation while `isPending` is true, so a programmatic or rapid interaction cannot submit a second request.

While pending:

- `ModalV2` receives a no-op close handler.
- The mobile Cancel button is disabled.
- The reason field is disabled.
- The primary button shows its loading state.

On desktop, the footer visually reserves the secondary-button space and shows only the accent Reopen button. On mobile, the footer includes both Cancel and Reopen Ticket buttons. The modal's close affordance remains the primary dismissal path on desktop.

## Responsive Layout

The status and assignee fields are stacked vertically by default and become two equal-width columns at the medium breakpoint. The footer follows the same design intent as the related take-over modal: mobile exposes an explicit Cancel action, while desktop relies on the modal close affordance.

```mermaid
flowchart LR
    Mobile["Mobile Layout"] --> Stack["Stacked Fields"]
    Mobile --> MobileActions["Cancel and Reopen Buttons"]
    Desktop["Desktop Layout"] --> Columns["Two Equal Columns"]
    Desktop --> DesktopActions["Close Affordance and Reopen Button"]
```

## Dependency Relationships

The module's direct functional dependencies are summarized below.

```mermaid
flowchart TD
    Reopen["ReopenTicketModal"] --> Types["TakeOverStatusOption and TakeOverAssigneeOption"]
    Reopen --> Renderers["Status and Assignee Render Helpers"]
    Reopen --> AvatarHelper["withTicketAssigneeAvatars"]
    Reopen --> Autocomplete["Autocomplete"]
    Reopen --> Modal["ModalV2"]
    Reopen --> Button["Button"]
    Reopen --> Swatch["ColorSwatch"]
    Reopen --> Textarea["Textarea"]
    Types --> Autocomplete
    Renderers --> Swatch
    AvatarHelper --> AssigneeAvatar["Assignee Avatar Presentation"]
```

The shared take-over module is a library dependency, not a module in this repository. Its source is linked directly above so that the option contracts and rendering behavior remain traceable to their owning artifact.

## Integration Guidance

A consumer should:

1. Load or derive status options in the desired display order.
2. Load assignable users and preserve the selected option when server pagination or search changes the visible result set.
3. Pass the ticket reference used in the confirmation copy.
4. Pass the ticket's previous assignee as both `initialAssigneeId` and, when needed, `initialAssigneeOption`.
5. Pass the intended default status through `initialStatusId`.
6. Set `isPending` during the asynchronous reopen operation.
7. In `onConfirm`, send `statusId`, `assigneeId`, and the normalized nullable `reason` to the application service.
8. Close the modal only after the consumer has decided the operation should end.

A minimal integration shape is:

```typescript
<ReopenTicketModal
  isOpen={isReopenOpen}
  onClose={() => setIsReopenOpen(false)}
  ticketRef={ticketReference}
  statusOptions={statusOptions}
  assigneeOptions={assigneeOptions}
  initialStatusId={techRequiredStatusId}
  initialAssigneeId={previousAssigneeId}
  initialAssigneeOption={previousAssigneeOption}
  assigneesLoading={assigneesLoading}
  onAssigneeSearchChange={handleAssigneeSearch}
  isPending={isReopening}
  onConfirm={handleReopenConfirm}
/>
```

## Edge Cases And Maintenance Notes

- If `statusOptions` is empty, the effective status is `null` and confirmation remains unavailable.
- If `initialStatusId` is not present in the current options, the autocomplete receives that identifier while the effective fallback logic is governed by the current option list. Consumers should keep initial values consistent with available options.
- If `initialAssigneeId` is set but its option is absent, provide `initialAssigneeOption` so the field can still display a meaningful name and avatar.
- The reason is cleared every time `isOpen` transitions into an opening session or the tracked initial selection inputs change while open.
- The component assumes the consumer owns option identity, ordering, localization, server errors, and mutation feedback.
- Changes to the shared autocomplete or take-over rendering helpers can alter this modal's search, avatar, and option-row behavior without changing this file.

## Source And Ownership

The component is implemented in the `openframe-oss-lib` repository as part of `@flamingo-stack/openframe-frontend-core`. This repository consumes that artifact rather than defining a duplicate local implementation. For changes to prop contracts, shared option types, or rendering helpers, update and review the library source first, then verify the consuming application's integration.

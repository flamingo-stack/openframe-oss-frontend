# Ui Reopen Ticket Request Modal

The Ui Reopen Ticket Request Modal is a client-side dialog for end users who want to reopen a resolved ticket from a closed chat. It collects an optional explanation and, when applicable, lets the user route the reopened ticket to a technician. The modal does not perform the reopen operation itself; it normalizes the user's input and passes the resulting selection to the `onConfirm` callback.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [reopen-ticket-request-modal.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/reopen-ticket-request-modal.tsx).

## Purpose And Scope

The Ui Reopen Ticket Request Modal provides a focused end-user reopening flow:

- Presents a `Reopen Ticket` dialog.
- Captures an optional reason for reopening.
- Trims the reason and converts an empty value to `null`.
- Caps the reason at 1,000 characters before confirmation.
- Optionally exposes a technician handoff checkbox for tickets resolved by Fae.
- Resets form values whenever the modal transitions from closed to open.
- Prevents edits, confirmation, and dismissal while a confirmation is pending.
- Delegates the actual ticket-reopen request to the caller.

It is intentionally different from the administrative reopen modal. It does not expose status or assignee selection. The backend chooses the reopening target through the caller's request flow.

## Architecture Overview

The component is a presentational boundary between the closed-chat user interface and the application's ticket-reopen operation.

```mermaid
flowchart LR
    User["End User"] --> Modal["Ui Reopen Ticket Request Modal"]
    Modal --> Controls["Reason And Handoff Controls"]
    Controls --> Selection["Normalized Reopen Ticket Request Selection"]
    Selection --> Consumer["Consumer On Confirm Handler"]
    Consumer --> Backend["Ticket Reopen Request"]
    Modal --> Primitives["Modal, Button, Textarea, And Checkbox Primitives"]
```

The component owns transient form state, while the consumer owns the request lifecycle, error handling, cache updates, and any success feedback.

## Component Relationships

The module contains three exported TypeScript identities:

| Identity | Kind | Responsibility |
| --- | --- | --- |
| `ReopenTicketRequestModal` | React component | Renders the dialog, manages temporary input state, and emits a normalized selection. |
| `ReopenTicketRequestModalProps` | Interface | Defines visibility, lifecycle, pending-state, feature-variant, and confirmation inputs. |
| `ReopenTicketRequestSelection` | Interface | Defines the normalized payload returned to the consumer. |

The component composes the following UI primitives from the same frontend-core library:

- `ModalV2`, `ModalV2Header`, `ModalV2Title`, and `ModalV2Footer` provide dialog structure and lifecycle behavior.
- `Textarea` provides the optional reason field.
- `CheckboxBlock` provides the conditional technician handoff choice.
- `Button` provides cancel and confirmation actions.

The module itself does not call a backend client, mutate ticket state, navigate, or display request errors.

## Props And Selection Contract

### `ReopenTicketRequestModalProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `isOpen` | `boolean` | Required | Controls whether the modal is visible. |
| `onClose` | `() => void` | Required | Called when the user dismisses the modal, unless confirmation is pending. |
| `showHandoffOption` | `boolean` | `false` | Shows the technician handoff checkbox when the ticket was resolved by Fae. |
| `defaultHandoff` | `boolean` | `false` | Initial and per-opening value for the handoff checkbox. |
| `isPending` | `boolean` | `false` | Locks the dialog while the consumer's reopen request is in flight. |
| `onConfirm` | `(selection: ReopenTicketRequestSelection) => void` | Required | Receives the normalized user selection. |

The Fae-resolved variant can continue the AI conversation by default and offers the user a technician handoff choice. The technician-closed variant hides that choice; reopening therefore goes to a technician and omits the handoff field from the emitted selection.

### `ReopenTicketRequestSelection`

| Property | Type | Presence | Normalization |
| --- | --- | --- | --- |
| `reason` | `string \| null` | Always | Whitespace is trimmed. Blank input becomes `null`. Nonblank input is capped at 1,000 characters. |
| `handoffToTechnician` | `boolean` | Only when `showHandoffOption` is `true` | Contains the current checkbox value. It is omitted entirely when the handoff option is hidden. |

This conditional field shape mirrors the backend's ticket-reopen input distinction: a hidden handoff option should not be represented as `false` in the request payload.

## Internal State And Lifecycle

The component maintains two pieces of local state:

- `reason`, initialized to an empty string.
- `handoff`, initialized from `defaultHandoff`.

It also tracks the previous `isOpen` value with `wasOpen`. During render, a change in `isOpen` is detected. When the modal transitions to open, the component clears the reason and reseeds the handoff value from `defaultHandoff`.

This reset is deliberate. The modal remains mounted while closed, so resetting only during unmount would allow a previous session's reason to appear briefly in the next opening. Resetting at the open transition avoids that stale opening frame.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: isOpen becomes true
    Open --> Open: User edits reason or handoff
    Open --> Pending: Confirm request starts
    Pending --> Open: Request settles and modal remains open
    Pending --> Closed: Request settles and consumer closes modal
    Open --> Closed: User cancels
    Closed --> Open: Reset reason and reseed handoff
```

## User Interaction Flow

### Opening The Modal

1. The consumer renders the component with `isOpen={true}`.
2. The component detects the closed-to-open transition.
3. The reason is cleared.
4. The handoff checkbox is set to `defaultHandoff`.
5. The dialog displays the title, explanatory copy, reason field, optional handoff control, and footer actions.

### Entering A Reason

The reason field is optional. The `Textarea` receives the current local value and updates it on every change. Its `maxLength` is set to `1000`, providing immediate client-side enforcement in addition to the normalization performed during confirmation.

### Selecting Technician Handoff

When `showHandoffOption` is true, the checkbox is rendered with the stable identifier `reopen-handoff-to-technician`. Its label tells the user that a technician will review and reply when available. When the option is false, no checkbox is rendered and the emitted selection contains no `handoffToTechnician` property.

### Confirming

The confirm handler follows this sequence:

1. Return immediately if `isPending` is true.
2. Trim the locally stored reason.
3. Convert an empty trimmed reason to `null`.
4. Cap a nonempty reason at 1,000 characters.
5. Add `handoffToTechnician` only when the handoff option is shown.
6. Invoke `onConfirm` with the resulting selection.

```mermaid
flowchart TD
    Start["User Selects Reopen Ticket"] --> PendingCheck{"Confirmation Pending?"}
    PendingCheck -->|"Yes"| Ignore["Ignore Action"]
    PendingCheck -->|"No"| Trim["Trim Reason"]
    Trim --> EmptyCheck{"Reason Empty?"}
    EmptyCheck -->|"Yes"| NullReason["Use null"]
    EmptyCheck -->|"No"| Cap["Cap At 1,000 Characters"]
    NullReason --> HandoffCheck{"Handoff Option Shown?"}
    Cap --> HandoffCheck
    HandoffCheck -->|"Yes"| AddHandoff["Add Handoff Selection"]
    HandoffCheck -->|"No"| Emit["Emit Selection"]
    AddHandoff --> Emit
    Emit --> Consumer["Consumer Performs Reopen Request"]
```

### Canceling And Closing

The cancel button calls `onClose`. While pending, the button is disabled. The modal also receives a no-op close handler while pending, preventing dismissal through the modal's close affordance or backdrop behavior. This ensures the consumer can finish or explicitly handle the in-flight request before the dialog disappears.

## Pending-State Behavior

`isPending` coordinates the UI with the caller's asynchronous request:

- The cancel button is disabled.
- The reason textarea is disabled.
- The handoff checkbox is disabled.
- The confirm handler refuses to emit a second confirmation.
- The confirm button displays its loading state.
- The modal close handler becomes a no-op.

The component does not set `isPending` itself. The consumer should set it when its reopen operation starts and clear it when the operation settles.

## Integration Pattern

A consumer supplies the lifecycle state and performs the actual request. The component can be integrated with a request function that accepts the emitted selection:

```tsx
function ClosedTicketActions() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);

  const confirmReopen = async (selection: ReopenTicketRequestSelection) => {
    setIsPending(true);
    try {
      await requestTicketReopen(selection);
      setIsModalOpen(false);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <ReopenTicketRequestModal
      isOpen={isModalOpen}
      onClose={() => setIsModalOpen(false)}
      showHandoffOption={true}
      defaultHandoff={false}
      isPending={isPending}
      onConfirm={confirmReopen}
    />
  );
}
```

The example illustrates the ownership boundary; the actual request function, notification behavior, and cache refresh strategy belong to the consuming application.

## Variant Behavior

### Fae-Resolved Ticket

Use `showHandoffOption={true}` when Fae resolved the ticket. The user can leave the handoff checkbox clear to resume AI assistance or select it to route the ticket to a technician. `defaultHandoff` can be set to true when the user reached the dialog through an explicit technician request.

### Technician-Closed Ticket

Use `showHandoffOption={false}` when a technician closed the ticket. The handoff control is hidden and the selection omits `handoffToTechnician`. The caller and backend treat reopening as a technician-directed flow.

### Reopen Request Initiated By A Technician Ask

Set `defaultHandoff={true}` when the modal was opened because the user already asked for a technician. The checkbox is checked on every opening, including later openings after the component has remained mounted.

## Error And Retry Responsibilities

The modal has no error state or retry action of its own. Consumers should decide how to handle request failures. A typical failure path should:

1. Keep the modal open.
2. Clear `isPending`.
3. Preserve the user's input, because the component only resets when it opens again.
4. Present the failure through the application's established notification or inline-error mechanism.
5. Allow the user to retry confirmation.

On success, the consumer should close the modal by changing `isOpen` to false and can then update the ticket view or conversation state.

## Accessibility And Interaction Notes

The implementation delegates dialog semantics and focus behavior to `ModalV2`. The reason field has a visible `Reason` label, and the handoff control has a stable identifier, label, and description. Disabled controls communicate the pending state while preventing edits and duplicate submissions.

The modal uses left-aligned text and a medium-width layout on desktop through the class configuration passed to `ModalV2`. Both footer actions use equal flexible widths, keeping the primary and secondary actions balanced across supported layouts.

## Testing Considerations

Tests for consumers and UI integration should cover:

- Opening clears a reason left over from a previous session.
- Opening reseeds the handoff checkbox from the current `defaultHandoff` value.
- Blank or whitespace-only reasons emit `null`.
- Reasons are trimmed before emission.
- Reasons longer than 1,000 characters are capped.
- `handoffToTechnician` is emitted only when `showHandoffOption` is true.
- A pending confirmation does not call `onConfirm` a second time.
- Pending state disables controls and blocks modal dismissal.
- Cancel calls `onClose` when not pending.
- A successful consumer request can close the modal without losing the normalized selection.

## Source And Ownership

The module implementation is owned by the OpenFrame frontend core library and is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package. Application code owns the request orchestration; the library component owns only presentation, local form state, input normalization, and callback emission.

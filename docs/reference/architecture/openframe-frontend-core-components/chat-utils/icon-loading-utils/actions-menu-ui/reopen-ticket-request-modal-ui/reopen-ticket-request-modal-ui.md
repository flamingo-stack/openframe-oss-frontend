# Reopen Ticket Request Modal Ui

The Reopen Ticket Request Modal Ui module provides the client-side dialog used when an end user wants to reopen a resolved ticket. It is a presentational React component from the OpenFrame frontend core library. The component collects an optional reason, optionally lets the user hand the ticket to a technician, and returns the normalized selection to the consuming application through a callback.

The component does not perform the ticket-reopen request itself. The consumer owns the side effect, including calling the backend, handling errors, updating ticket state, and closing or retaining the dialog.

## Module Location and Ownership

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend.

- Source repository: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- Source file: [reopen-ticket-request-modal.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/reopen-ticket-request-modal.tsx)
- Exported component: `ReopenTicketRequestModal`
- Exported props contract: `ReopenTicketRequestModalProps`
- Exported result contract: `ReopenTicketRequestSelection`
- Runtime model: client-side React component

## Purpose and Scope

The Reopen Ticket Request Modal Ui module standardizes the end-user reopen experience for tickets that have already been resolved. It covers the interaction surface only:

1. Display a modal titled “Reopen Ticket”.
2. Explain whether the reopened conversation continues with the AI assistant or is routed to a technician.
3. Capture an optional reason.
4. Offer a technician handoff choice when the caller enables it.
5. Prevent edits and dismissal while confirmation is pending.
6. Return a trimmed, length-capped selection to the caller.

It intentionally does not determine the ticket identity, issue a network request, choose a backend route, display a success notification, or mutate ticket data.

## Architecture Overview

The module sits at the presentation boundary between a ticket-facing application and the shared OpenFrame frontend component library. The application supplies modal state and receives a semantic selection. Shared UI primitives provide the modal shell, text input, checkbox, buttons, and footer layout.

```mermaid
flowchart LR
    App["Ticket-facing application"] -->|"isOpen and configuration"| Modal["ReopenTicketRequestModal"]
    Modal -->|"onConfirm selection"| App
    Modal --> ModalShell["ModalV2"]
    Modal --> ReasonInput["Textarea"]
    Modal --> HandoffInput["CheckboxBlock"]
    Modal --> ActionButtons["Button components"]
    App -->|"reopen side effect"| Backend["Ticket reopen backend integration"]
```

The backend integration is represented as a consumer-owned boundary. The component source defines the callback contract but does not define a specific endpoint or transport.

## Exported Contracts

### Reopen Ticket Request Selection

`ReopenTicketRequestSelection` is the normalized payload emitted by `onConfirm`.

| Field | Type | Availability | Behavior |
| --- | --- | --- | --- |
| `reason` | `string \| null` | Always present | Leading and trailing whitespace is removed. Blank input becomes `null`. Non-blank input is capped at 1,000 characters. |
| `handoffToTechnician` | `boolean` | Only when `showHandoffOption` is true | Indicates whether the user selected technician handoff. The field is omitted for the technician-closed variant. |

The distinction between an omitted `handoffToTechnician` field and `false` is intentional. It mirrors the two supported ticket-reopen contexts:

- When the handoff option is shown, the caller receives an explicit routing choice.
- When the option is hidden, the reopen is implicitly directed to a technician and the field is not emitted.

### Reopen Ticket Request Modal Props

| Prop | Type | Default | Responsibility |
| --- | --- | --- | --- |
| `isOpen` | `boolean` | Required | Controls whether the modal is visible. |
| `onClose` | `() => void` | Required | Requests dismissal when confirmation is not pending. |
| `showHandoffOption` | `boolean` | `false` | Shows the technician handoff checkbox and enables the explicit handoff result field. |
| `defaultHandoff` | `boolean` | `false` | Seeds the handoff checkbox whenever the modal opens. |
| `isPending` | `boolean` | `false` | Locks the dialog during confirmation and displays loading on the confirm button. |
| `onConfirm` | `(selection: ReopenTicketRequestSelection) => void` | Required | Receives the normalized user selection. |

## Component Structure

The rendered component is composed of four regions:

1. **Header** — `ModalV2Header` and `ModalV2Title` render the “Reopen Ticket” title.
2. **Explanation** — a sentence changes according to the effective destination.
3. **Input area** — a `Textarea` collects the optional reason, and `CheckboxBlock` appears only when technician handoff is supported for the current context.
4. **Footer** — outline Cancel and accent Reopen Ticket buttons occupy equal width.

```mermaid
flowchart TD
    Open["Modal opens"] --> Header["Reopen Ticket header"]
    Header --> Explanation["Routing explanation"]
    Explanation --> Reason["Optional reason textarea"]
    Reason --> HandoffDecision{{"Handoff option enabled?"}}
    HandoffDecision -->|"Yes"| Handoff["Technician handoff checkbox"]
    HandoffDecision -->|"No"| Footer["Cancel and Reopen Ticket actions"]
    Handoff --> Footer
    Footer --> Confirm["Normalized selection callback"]
```

## Routing Explanation Behavior

The component derives `toAssistant` from two values:

```text
showHandoffOption && !handoff
```

When `toAssistant` is true, the dialog tells the user that the AI assistant will continue helping. In every other case, it tells the user that a technician will reply when available.

This produces the following behavior:

| Context | Handoff checkbox | Checkbox state | Explanation | Result field |
| --- | --- | --- | --- | --- |
| Fae-resolved ticket, default path | Shown | Unchecked | AI assistant continues helping | `handoffToTechnician: false` |
| Fae-resolved ticket, technician requested | Shown | Checked | Technician replies when available | `handoffToTechnician: true` |
| Technician-closed ticket | Hidden | Not applicable | Technician replies when available | Field omitted |

The component therefore keeps the copy and emitted selection aligned: the displayed destination is derived from the same handoff state returned to the caller.

## State Lifecycle

The module maintains two local values:

- `reason`, initialized to an empty string.
- `handoff`, initialized from `defaultHandoff`.

The component also tracks the previous `isOpen` value. When the open state changes, it re-seeds the inputs during rendering rather than in an effect. On each transition to open:

1. The reason is cleared.
2. The handoff value is reset to the current `defaultHandoff` prop.
3. The new session starts without data from the previous session.

This behavior is important because the modal can remain mounted while closed. Resetting during rendering prevents an intermediate open frame from displaying the previous session’s reason before an effect clears it.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> OpenUnedited: "isOpen becomes true"
    OpenUnedited --> OpenEdited: "user edits reason or handoff"
    OpenEdited --> OpenEdited: "user continues editing"
    OpenUnedited --> Pending: "confirm accepted"
    OpenEdited --> Pending: "confirm accepted"
    Pending --> Pending: "confirmation remains in flight"
    Pending --> Closed: "consumer clears pending and closes"
    OpenUnedited --> Closed: "user cancels"
    OpenEdited --> Closed: "user cancels"
```

## User Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Consumer as "Ticket application"
    participant Modal as "Reopen Ticket Request Modal Ui"
    participant Service as "Ticket reopen integration"

    User->>Consumer: "Initiates ticket reopen"
    Consumer->>Modal: "Opens modal with context"
    Modal-->>User: "Shows destination explanation and inputs"
    User->>Modal: "Optionally enters reason"
    User->>Modal: "Optionally selects technician handoff"
    User->>Modal: "Selects Reopen Ticket"
    Modal->>Modal: "Trims and caps reason"
    Modal-->>Consumer: "Calls onConfirm(selection)"
    Consumer->>Service: "Performs reopen side effect"
    Consumer->>Modal: "Sets isPending while request runs"
    Modal-->>User: "Locks controls and shows loading"
```

## Reason Normalization

The reason field is optional and is normalized only when the user confirms:

1. Read the current textarea value.
2. Remove leading and trailing whitespace with `trim()`.
3. Return `null` if the trimmed value is empty.
4. Otherwise, cap the trimmed value at 1,000 characters.

The textarea also receives `maxLength={1000}`, so normal typing is constrained in the browser. The normalization step remains necessary because the backend contract trims and caps the value as well, and because the callback should always return a safe, deterministic payload.

| Input | Emitted `reason` |
| --- | --- |
| Empty string | `null` |
| Whitespace-only string | `null` |
| `  Screen still blank  ` | `Screen still blank` |
| More than 1,000 characters | First 1,000 characters after trimming |

## Confirmation and Dismissal Semantics

Confirmation is guarded by `isPending`:

- A confirm click is ignored while `isPending` is true.
- The modal receives a no-op close handler while pending, so dismissal through the modal shell is blocked.
- The Cancel button is disabled while pending.
- The reason textarea and handoff checkbox are disabled while pending.
- The Reopen Ticket button displays its loading state while pending.

When `isPending` is false, Cancel calls `onClose`, and Reopen Ticket calls the internal confirmation handler. The component does not automatically close after confirmation. This allows the consumer to decide whether to close immediately, wait for a successful response, or show an error while keeping the dialog open.

## Dependency Relationships

The direct UI dependencies are local exports from the OpenFrame frontend core library:

| Dependency | Role in this module |
| --- | --- |
| `Button` | Renders Cancel and Reopen Ticket actions, including disabled and loading states. |
| `CheckboxBlock` | Renders the optional technician handoff control. |
| `ModalV2` | Provides modal visibility, close behavior, and layout shell. |
| `ModalV2Footer` | Provides footer layout for the action buttons. |
| `ModalV2Header` | Provides the modal header region. |
| `ModalV2Title` | Renders the modal title. |
| `Textarea` | Captures the optional reopen reason and enforces the client-side maximum length. |
| React `useState` | Stores the reason, handoff selection, and previous open state. |

```mermaid
flowchart TD
    ReopenModal["ReopenTicketRequestModal"] --> Button["Button"]
    ReopenModal --> Checkbox["CheckboxBlock"]
    ReopenModal --> ModalV2["ModalV2"]
    ReopenModal --> Footer["ModalV2Footer"]
    ReopenModal --> Header["ModalV2Header"]
    ReopenModal --> Title["ModalV2Title"]
    ReopenModal --> Textarea["Textarea"]
    ReopenModal --> ReactState["React useState"]
```

## Integration Guidance

A consumer should treat the component as a controlled modal with an externally managed request lifecycle.

Recommended integration sequence:

1. Set `isOpen` to true when the user requests a reopen.
2. Set `showHandoffOption` according to how the ticket was resolved.
3. Set `defaultHandoff` to true when the user arrived specifically requesting a technician.
4. Pass the consumer’s close handler as `onClose`.
5. In `onConfirm`, use the selection to perform the ticket-reopen operation.
6. Set `isPending` before starting the operation and clear it when the operation settles.
7. Close the modal after success, or retain it and surface an error after failure.

The consumer should not rely on the component to infer a ticket identifier or to invoke a route. Those concerns belong to the application’s ticket service or request hook.

## Accessibility and Interaction Considerations

The component delegates modal semantics and focus behavior to `ModalV2`, while the input primitives provide their own labels and interaction behavior.

Important interaction properties include:

- The reason input has the visible label “Reason”.
- The optional checkbox has a stable identifier, `reopen-handoff-to-technician`.
- The Cancel action is a button with `type="button"`, preventing accidental form submission when embedded in a form context.
- The confirm action is also a `type="button"` control.
- Pending state disables editable controls and both actions, preventing conflicting submissions or edits.
- The explanatory text makes the effective destination explicit before confirmation.

## Error and Side-Effect Boundaries

The module has no error state and no asynchronous logic. Errors from the reopen operation must be handled by the caller. A consumer may use the controlled `isPending` prop to keep the dialog locked during a request and then choose one of these outcomes:

- Close the modal after success.
- Keep the modal open and display an external error message after failure.
- Retry by clearing `isPending` and allowing another confirmation.

Because `onConfirm` receives a normalized value, the consumer can pass the selection to its request layer without repeating whitespace or length handling.

## Testing Considerations

Tests for this module should focus on observable behavior and the callback contract.

### Rendering

- The modal title is rendered when open.
- The reason textarea is rendered with the optional placeholder.
- The handoff checkbox is rendered only when `showHandoffOption` is true.
- The explanation mentions the AI assistant when the handoff option is available and unchecked.
- The explanation mentions a technician when handoff is selected or when the handoff option is hidden.

### State Reset

- Opening the modal starts with an empty reason.
- Reopening after a previous session does not retain the prior reason.
- Opening with `defaultHandoff` applies the requested initial checkbox state.
- A new opening re-applies the current `defaultHandoff` value.

### Confirmation Payload

- Empty reason emits `reason: null`.
- Whitespace-only reason emits `reason: null`.
- A non-empty reason is trimmed.
- A reason longer than 1,000 characters is capped.
- Handoff emits `handoffToTechnician: true` or `false` when the option is shown.
- Handoff is omitted when the option is hidden.
- Confirming while pending does not invoke `onConfirm`.

### Pending Behavior

- The textarea and checkbox become disabled.
- Cancel becomes disabled.
- The confirm button shows loading.
- Modal close attempts do not invoke the consumer close handler while pending.

## Design Constraints and Maintenance Notes

- Keep the component presentational. Network calls and ticket mutations belong in the consumer.
- Preserve the conditional omission of `handoffToTechnician`; changing it to an always-present field can break consumers that distinguish ticket contexts.
- Keep reason normalization at the callback boundary even if the textarea has a maximum length.
- Preserve reset-on-open behavior so a mounted modal cannot expose stale input from a previous session.
- Keep destination copy derived from the same state used to build the callback payload.
- If the backend reason limit changes, update the client constant and input limit together.

## Summary

Reopen Ticket Request Modal Ui is a focused, controlled React dialog for reopening resolved tickets from an end-user experience. It presents the routing consequence, collects an optional normalized reason, conditionally captures technician handoff, and protects the interaction during an in-flight confirmation. The consuming application remains responsible for the actual reopen request and all resulting success or error behavior.

# Tickets Ticket Reply Composer

The Tickets Ticket Reply Composer is the reply-and-close surface used inside an open ticket detail drawer. It combines the shared chat input with staged attachment handling and an optional close-resolution workflow. The component is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame frontend application.

Source implementation: [ticket-reply-composer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-reply-composer.tsx)

## Purpose And Scope

The Tickets Ticket Reply Composer owns the presentation and interaction logic for:

- Writing a ticket reply through the shared `ChatInput` control.
- Adding, displaying, removing, and clearing staged attachments.
- Waiting for attachment uploads before allowing an attachment-only reply.
- Preserving the draft and staged files when a send fails.
- Requesting confirmation before closing a ticket.
- Collecting an optional resolution note during close confirmation.

The component does **not** own ticket persistence, API requests, drawer lifecycle, or ticket status synchronization. Those responsibilities are supplied through callbacks and state from the parent ticket-detail surface.

## Architecture Overview

The component is a thin orchestration layer over shared chat and ticket primitives. The parent provides the current ticket and action callbacks. The attachment hook manages local staged-file state and upload progress, while the shared input invokes the composer callback when the user sends.

```mermaid
flowchart TD
    Parent["Ticket Detail Drawer"] --> Composer["Tickets Ticket Reply Composer"]
    Composer --> Input["Shared Chat Input"]
    Composer --> Attachments["Chat Attachment Hook"]
    Composer --> AddButton["Attachment Add Button"]
    Composer --> ChipStrip["Attachment Chip Strip"]
    Composer --> CloseDialog["Close Confirmation Dialog"]
    Input --> SendCallback["Parent Send Callback"]
    CloseDialog --> CloseCallback["Parent Close Callback"]
    Attachments --> UploadEndpoint["Attachment Upload Runtime"]
```

### Ownership Boundaries

| Concern | Owner | Composer Responsibility |
| --- | --- | --- |
| Ticket identity | Parent and ticket model | Build a `TicketRef` from `id` and `external_id` |
| Reply text | Shared `ChatInput` | Pass limits, disabled state, and send handler |
| Attachment staging | `useChatAttachments` | Read the hook API and render its controls |
| Attachment upload | Chat runtime used by the hook | Block sending while uploads are in flight |
| Reply persistence | Parent `onSendMessage` callback | Pass trimmed text and ready attachments |
| Ticket close persistence | Parent `onClose` callback | Pass an optional trimmed resolution |
| Drawer lifecycle | Parent | Avoid collapsing the drawer after close |

## Core Components

### `TicketReplyComposer`

`TicketReplyComposer` renders the complete interaction surface. It maintains only the state that is local to the composer:

- `resolution`: the optional close-resolution draft.
- `closeDialogOpen`: whether the close confirmation dialog is visible.
- The staged attachment state returned by `useChatAttachments`.

The component receives `busy` and `supportSystemDown` from its parent. These flags control action availability without duplicating request state internally.

### `TicketReplyComposerProps`

The public props are:

| Prop | Shape | Purpose |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Supplies the ticket identifiers used by reply and close actions. |
| `busy` | `boolean` | Indicates that a parent ticket action is in progress. |
| `supportSystemDown` | `boolean` | Disables reply and attachment controls when the support system is unavailable. |
| `onSendMessage` | `(ticket, text, attachments) => Promise<boolean>` | Persists one combined reply engagement. |
| `onClose` | `(ticket, resolution?) => Promise<boolean>` | Closes the ticket and optionally records a resolution note. |

The callback types are derived from the ticket detail drawer contract. A reply is delivered as one combined message containing the text and any ready attachments.

## Rendered Layout

The layout intentionally matches the global Ask-AI composer rather than the former raw textarea-based ticket action. The order is significant:

1. A compact staged-file chip strip, rendered only when files exist.
2. The shared chat input.
3. A bottom control row with attachment add on the left and the low-emphasis close action on the right.
4. A modal confirmation dialog rendered alongside the controls.

```mermaid
flowchart TD
    Start["Composer Render"] --> Chips["Render Ready Or In-Progress File Chips"]
    Chips --> TextInput["Render Shared Chat Input"]
    TextInput --> Toolbar["Render Bottom Toolbar"]
    Toolbar --> Attach["Attachment Plus Button"]
    Toolbar --> Close["Close Ticket Button"]
    Close --> Dialog["Open Confirmation Dialog"]
    Dialog --> Resolution["Optional Resolution Text"]
    Resolution --> Confirm["Invoke Close Callback"]
```

The close action is styled as a normal accent action rather than a destructive action because closing is reversible through the ticket workflow. The component also does not collapse the drawer after a successful close; the parent can keep the row mounted while applying the optimistic status update.

## Reply Send Flow

The shared input calls `handleSend` with the current draft. The handler creates a ticket reference, trims the text, and delegates persistence to `onSendMessage`.

```mermaid
sequenceDiagram
    participant User as User
    participant Input as Chat Input
    participant Composer as Tickets Ticket Reply Composer
    participant Parent as Ticket Parent
    participant System as Ticket Service
    User->>Input: Enter text or prepare attachments
    Input->>Composer: Call handleSend(text)
    Composer->>Parent: onSendMessage(ticketRef, trimmedText, readyAttachments)
    Parent->>System: Persist combined reply engagement
    System-->>Parent: Return success or failure
    Parent-->>Composer: Resolve callback result
    alt send succeeds
        Composer->>Composer: Clear staged attachments
        Composer-->>Input: Return true
        Input-->>User: Reset completed input
    else send fails
        Composer-->>Input: Return false
        Input-->>User: Preserve draft and attachments
    end
```

### Send Semantics

- Text is trimmed before it reaches the parent callback.
- Attachments are passed only after they reach the `ready` state and have both a storage path and view token.
- The input is marked as sending while `busy` is true or while attachment uploads are in flight.
- `allowEmptySend` is enabled only when at least one attachment is ready. This permits an attachments-only reply, but not an empty text-only reply.
- Attachments are cleared only when `onSendMessage` resolves to `true`.
- A failed send returns `false`, allowing `ChatInput` to retain the typed draft while the attachment hook retains its staged files.

## Attachment Lifecycle

The composer delegates attachment state to `useChatAttachments`. The hook stages selected files, validates their content, uploads them through the configured chat runtime endpoint, tracks progress, and exposes ready attachment metadata.

```mermaid
stateDiagram-v2
    [*] --> Selected
    Selected --> Sniffing: accepted by addFiles
    Selected --> Error: size or duplicate rejection
    Sniffing --> Uploading: MIME validation succeeds
    Sniffing --> Error: content validation fails
    Uploading --> Ready: upload completes
    Uploading --> Error: upload fails
    Uploading --> Removed: user removes file
    Ready --> Removed: user removes file
    Ready --> Cleared: successful reply
    Error --> Removed: user removes error chip
    Removed --> [*]
    Cleared --> [*]
```

Important attachment behaviors include:

- File content is checked using magic-byte sniffing rather than trusting the browser-provided MIME value.
- Oversized files are represented as error chips without consuming an active upload slot.
- In-flight uploads have abort controllers, so removing a chip or clearing the composer cancels pending work.
- Ready attachment metadata contains the storage path, view token, content type, file name, and size.
- The attachment add control is hidden while `supportSystemDown` is true.
- The shared chip strip is disabled whenever the composer is busy or the support system is down.

The composer destructures `readyAttachments` and `clear` from the hook once for callback dependency stability. This avoids rebuilding the send handler merely because the hook returns a fresh API object during a render.

## Disabled And Availability States

The component has two related but distinct availability controls:

| Condition | Input | Attachment Add | Close Action |
| --- | --- | --- | --- |
| Normal | Enabled | Visible and enabled subject to upload limits | Enabled |
| Parent action busy | Sending state is active through `busy` | Disabled | Disabled |
| Attachment upload active | Sending state is active through `hasInflightUploads` | Hook controls availability | Close remains governed by `busy` |
| Support system down | Disabled with the connection-lost placeholder | Hidden | Disabled |

`supportSystemDown` is passed directly to `ChatInput`, making it the flag responsible for the connection-lost presentation. The attachment add button uses the same support-system gate as the prior composer, while `busy` prevents concurrent close or reply actions.

## Close Ticket Flow

Closing is a separate interaction from sending a reply. Clicking **Close ticket** opens the confirmation dialog and does not immediately invoke the parent callback.

```mermaid
sequenceDiagram
    participant User as User
    participant Composer as Tickets Ticket Reply Composer
    participant Dialog as Close Confirmation Dialog
    participant Parent as Ticket Parent
    User->>Composer: Click Close ticket
    Composer->>Dialog: Open dialog
    User->>Dialog: Enter optional resolution
    User->>Dialog: Confirm close
    Dialog->>Composer: Invoke confirmClose
    Composer->>Parent: onClose(ticketRef, trimmedResolutionOrUndefined)
    Parent-->>Composer: Resolve close request
    Composer->>Composer: Reset dialog and resolution state
    Composer-->>User: Keep ticket surface mounted
```

The resolution field is constrained by the same `TICKET_TEXT_MAX_CHARS` limit used for ticket text. Whitespace-only resolution input becomes `undefined`, so the parent can distinguish an omitted resolution from a meaningful note.

The dialog has two paths:

- **Cancel:** closes the dialog and keeps the resolution draft in local state unless the dialog is confirmed later.
- **Confirm:** closes the dialog, calls `onClose`, clears the resolution state, and leaves drawer collapsing to the parent lifecycle.

## Integration Contract

The parent ticket detail surface must provide callbacks that return promises resolving to booleans. The boolean result is important for reply handling: only `true` means that staged attachments should be cleared.

A parent integration should therefore:

1. Supply a ticket with stable `id` and `external_id` values.
2. Map `onSendMessage` to the ticket service's combined reply operation.
3. Return `true` only after the reply has been accepted and persisted.
4. Surface reply failures independently if the surrounding drawer supports a persistent failure banner.
5. Map `onClose` to the ticket status transition and optional resolution persistence.
6. Apply any optimistic status update in the parent without requiring this composer to collapse the drawer.
7. Pass `supportSystemDown` when the support backend cannot accept ticket actions.

The composer does not call `onActionCollapsed`. That callback belongs to the broader ticket detail contract for cases where the parent intentionally collapses stale action controls after a status transition.

## Dependency Relationships

The module relies on the following conceptual dependencies:

- **Ticket detail contract:** supplies `TicketRef`, callback signatures, and parent action state.
- **Ticket types:** supplies `AnyTicket` and the shared `TICKET_TEXT_MAX_CHARS` validation limit.
- **Chat input:** supplies text editing, send affordance, autofocus, disabled presentation, length enforcement, and empty-send policy.
- **Chat attachment bar:** supplies the compact chip strip and file-picker add button.
- **Chat attachment hook:** supplies staging, validation, upload progress, cancellation, ready metadata, and clearing.
- **UI dialog primitives:** provide accessible close confirmation behavior.
- **UI button and textarea primitives:** provide toolbar and resolution-note controls.

These dependencies are supplied by the shared frontend-core artifact at the pinned package reference recorded for this application: `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Accessibility And Interaction Notes

- The attachment picker uses a hidden multi-file input with an explicit **Add attachments** accessible label.
- The file input value is reset after selection so selecting the same file again emits another change event.
- The shared input autofocuses without forcing page scroll, keeping the reply surface immediately usable when the drawer opens.
- The close confirmation uses an alert dialog with a title, explanatory text, cancel action, and confirm action.
- The close action remains a text-level secondary control, preserving visual priority for the primary send action.
- Disabled states are propagated to chips, input, attachment add, and close controls according to the current action state.

## Failure Handling And Recovery

### Failed Reply

A failed `onSendMessage` result leaves the draft and staged files intact. This lets the user retry without reconstructing the response or re-uploading attachments. The parent remains responsible for displaying a failure message or banner.

### Failed Attachment Upload

An upload failure is represented in the attachment hook as an error-status item with an error message. The chip remains available for removal, and error items do not consume the active upload limit.

### Support System Outage

When `supportSystemDown` is true, the reply input is disabled, the attachment add control is not rendered, staged chips cannot be modified, and the close action is disabled. Existing staged state is not implicitly discarded.

### Close Failure

The close handler is awaited by `confirmClose`, but this component does not implement a separate close-error presentation. The parent owns error reporting and status reconciliation. The resolution state is reset after the close attempt, consistent with the current callback contract.

## Testing Considerations

Tests for this module should verify behavior rather than implementation details:

- The composer renders the chip strip only when attachments exist.
- `onSendMessage` receives the correct ticket reference, trimmed text, and ready attachments.
- `busy` disables close and attachment interactions and participates in the input sending state.
- In-flight uploads participate in the input sending state.
- An attachment-only send is allowed only when a ready attachment exists.
- Successful sends clear attachments; failed sends preserve them.
- Support-system outage disables the input and hides the attachment add control.
- Closing opens the dialog and passes a trimmed resolution or `undefined`.
- Confirming close does not invoke drawer-collapse behavior.
- The resolution field enforces `TICKET_TEXT_MAX_CHARS`.

## Operational Summary

The Tickets Ticket Reply Composer is deliberately small: ticket persistence stays in the parent, file transport stays in the shared attachment hook, and text behavior stays in the shared chat input. Its primary architectural role is to bind those systems into one ticket-specific workflow while preserving drafts across failed sends and keeping ticket closure reversible and locally visible.

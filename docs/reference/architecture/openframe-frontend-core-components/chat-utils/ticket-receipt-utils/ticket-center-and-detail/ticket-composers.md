# Ticket Composers

Ticket Composers are the ticket-entry surfaces supplied by the OpenFrame frontend core library. They provide two related workflows:

- `TicketOpenForm` creates a new support ticket from the ticket center.
- `TicketReplyComposer` adds a reply to an existing ticket and optionally closes it with a resolution note.

Both components are composition layers rather than ticket-service implementations. They own local draft state, attachment presentation, input gating, and retry-friendly interaction behavior while delegating ticket mutations to callbacks supplied by the consuming application.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend. The source files are [Ticket Open Form](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-open-form.tsx) and [Ticket Reply Composer](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-reply-composer.tsx).

## Module Scope

The module sits beneath the ticket center and ticket detail experiences in the frontend component library. It does not fetch tickets directly, select a ticket, or decide how ticket mutations are transported. Instead, parent components provide mutation callbacks and status flags.

```mermaid
flowchart TD
    TicketCenter["Ticket Center"] --> TicketOpenForm["Ticket Open Form"]
    TicketDetail["Ticket Detail Drawer"] --> TicketReplyComposer["Ticket Reply Composer"]
    TicketOpenForm --> TicketActions["Parent Ticket Actions"]
    TicketReplyComposer --> TicketActions
    TicketActions --> TicketService["Ticket Service"]
    TicketActions --> SupportSystem["Support System"]
```

The module is therefore responsible for the presentation-to-callback boundary:

1. Collect user input.
2. Reuse the shared attachment staging pipeline.
3. Prevent invalid or conflicting submissions.
4. Normalize text before invoking parent callbacks.
5. Clear local state only after a successful operation, with explicit retry behavior for failures.

## Components

### Ticket Open Form

`TicketOpenForm` renders a two-column card containing a subject field, a message field, an attachment strip, and an `Open Ticket` action. It is intended for the top-level support entry point in a ticket center.

Its public props are:

| Prop | Shape | Purpose |
| --- | --- | --- |
| `onSubmit` | `(input: { subject: string; content: string; attachments: ChatAttachment[] }) => Promise<boolean>` | Parent-owned ticket creation callback. Returning `true` permits the form to reset. |
| `isSubmitting` | `boolean` | Indicates that the parent is processing a ticket creation request. |
| `supportSystemDown` | `boolean` | Disables support-dependent controls and displays an availability message. |

The form trims the subject and message before submission. The subject must be non-empty after trimming, and the message must be non-empty after trimming and no longer than `TICKET_TEXT_MAX_CHARS`. The visible character counter appears once the message reaches 80 percent of that limit.

### Ticket Reply Composer

`TicketReplyComposer` renders the reply area inside an existing ticket detail drawer. It uses the shared `ChatInput` rather than a ticket-specific raw text input, so reply behavior follows the global chat composer interaction model.

Its public props are:

| Prop | Shape | Purpose |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Supplies the ticket identifiers used for reply and close operations. |
| `busy` | `boolean` | Prevents reply and close actions while a parent operation is active. |
| `supportSystemDown` | `boolean` | Disables support interaction and changes the input to the connection-lost state. |
| `onSendMessage` | `TicketDetailDrawerProps['onSendMessage']` | Parent-owned reply mutation callback. |
| `onClose` | `TicketDetailDrawerProps['onClose']` | Parent-owned close mutation callback, including an optional resolution note. |

The reply composer also owns the close confirmation dialog and its resolution-note draft. Closing is presented as a reversible status change, so the confirmation action uses the normal accent treatment rather than a destructive treatment.

## Architecture Overview

The components share the attachment subsystem and ticket text limit, but have different mutation contracts. The open form creates a ticket from three user-controlled values. The reply composer sends a message against a stable ticket reference and can separately request closure.

```mermaid
flowchart LR
    User["User"] --> OpenSurface["Ticket Open Form"]
    User --> ReplySurface["Ticket Reply Composer"]
    OpenSurface --> OpenFields["Subject and Message"]
    OpenSurface --> OpenFiles["Staged Attachments"]
    ReplySurface --> ReplyInput["Shared Chat Input"]
    ReplySurface --> ReplyFiles["Staged Attachments"]
    ReplySurface --> CloseDialog["Close Confirmation"]
    OpenFields --> OpenCallback["onSubmit"]
    OpenFiles --> OpenCallback
    ReplyInput --> ReplyCallback["onSendMessage"]
    ReplyFiles --> ReplyCallback
    CloseDialog --> CloseCallback["onClose"]
    OpenCallback --> Parent["Consuming Application"]
    ReplyCallback --> Parent
    CloseCallback --> Parent
```

### Shared Building Blocks

Both components use `useChatAttachments`, which provides:

- `attachments` for the staged attachment presentation.
- `readyAttachments` for the wire-shape attachment list passed to callbacks.
- `hasInflightUploads` to prevent sending while uploads are incomplete.
- `addFiles`, `removeAttachment`, and `clear` for attachment lifecycle control.

The attachment UI is split into a chip strip and an add-files button. This keeps the visible staging behavior consistent with the global chat experience.

Other shared primitives are supplied by the frontend core library:

- `Button` for primary and secondary actions.
- `Card`, `Form`, `Input`, `Label`, and `Textarea` for the open-ticket form.
- `ChatInput` for replies.
- `AlertDialog` primitives for close confirmation.

## Ticket Creation Flow

The open form uses a single-flight submission model. The parent owns the asynchronous operation through `onSubmit`, while the form owns the decision to allow the operation and whether local state can be reset.

```mermaid
flowchart TD
    Start["User Enters Subject and Message"] --> StageFiles["Stage Attachments"]
    StageFiles --> Check["Evaluate Submit Gate"]
    Check --> Valid{{"All Conditions Valid?"}}
    Valid -->|"No"| Wait["Keep Form Disabled"]
    Valid -->|"Yes"| Normalize["Trim Subject and Message"]
    Normalize --> Submit["Invoke onSubmit"]
    Submit --> Result{{"Callback Returns True?"}}
    Result -->|"Yes"| Reset["Clear Text and Attachments"]
    Result -->|"No"| Preserve["Preserve Draft for Retry"]
    Reset --> Done["Ready for Another Ticket"]
    Preserve --> Wait
```

The submit gate requires all of the following:

- `isSubmitting` is false.
- `supportSystemDown` is false.
- No attachment upload is in flight.
- The trimmed subject is non-empty.
- The trimmed message is non-empty.
- The untrimmed message length does not exceed `TICKET_TEXT_MAX_CHARS`.

The text fields are disabled while submitting or while the support system is unavailable. The attachment add button remains disabled during submission, and attachments are not enabled when the support system is down.

## Reply And Close Flow

Reply sending and ticket closing are intentionally independent operations. A failed reply preserves the typed draft because `ChatInput` receives a false result from `handleSend`. Attachments are cleared only after a successful reply.

```mermaid
sequenceDiagram
    participant User
    participant Composer as Ticket Reply Composer
    participant Input as Shared Chat Input
    participant Parent as Parent Ticket Actions
    participant Service as Support System
    User->>Composer: Type reply and stage files
    User->>Input: Activate Send
    Input->>Composer: Call handleSend(text)
    Composer->>Parent: onSendMessage(ticketRef, trimmedText, readyAttachments)
    Parent->>Service: Send reply
    Service-->>Parent: Success or failure
    Parent-->>Composer: Boolean result
    alt success
        Composer->>Composer: Clear staged attachments
        Composer-->>Input: Return true
        Input-->>User: Clear successful draft
    else failure
        Composer-->>Input: Return false
        Input-->>User: Preserve draft for retry
    end
```

The composer sets `sending` to `busy || hasInflightUploads`. It permits an attachments-only reply when at least one ready attachment exists. The input remains disabled when `supportSystemDown` is true, which also changes the placeholder to the shared connection-lost state.

## Ticket Close Behavior

Selecting `Close ticket` opens a confirmation dialog with an optional resolution note. Confirming the dialog calls `onClose` with a stable ticket reference containing `id` and `external_id`, plus the trimmed resolution note when one was entered.

The resolution note follows these rules:

- Canceling the dialog preserves the note in local state.
- A failed close preserves the note for retry.
- If the close succeeds, the note is cleared.
- If the close operation reports that the note was sent even though closing did not complete, the note is also cleared to avoid posting it twice on retry.
- The composer does not collapse the ticket drawer after close. The parent can update the ticket status in place, allowing the updated row or badge to remain visible.

```mermaid
flowchart TD
    CloseAction["Select Close Ticket"] --> Dialog["Open Confirmation Dialog"]
    Dialog --> EditNote["Edit Optional Resolution Note"]
    EditNote --> Cancel{{"Cancel?"}}
    Cancel -->|"Yes"| Keep["Keep Note in Local State"]
    Cancel -->|"No"| Confirm["Invoke onClose"]
    Confirm --> Outcome{{"Closed or Note Sent?"}}
    Outcome -->|"Yes"| Clear["Clear Resolution Note"]
    Outcome -->|"No"| Retry["Preserve Note for Retry"]
    Clear --> Status["Parent Updates Ticket Status"]
    Retry --> Dialog
```

## State And Data Contracts

### Local State

`TicketOpenForm` stores the subject and message drafts locally. Attachment state comes from `useChatAttachments`.

`TicketReplyComposer` stores the resolution note and whether the close dialog is open. Reply text is owned by `ChatInput`, while attachment state comes from `useChatAttachments`.

### Ticket Reference

Reply and close operations use a `TicketRef` containing:

```typescript
const ticketRef: TicketRef = {
  id: ticket.id,
  external_id: ticket.external_id,
};
```

The reply handler creates the reference at send time, while the close handler reuses the component-level reference. Both forms ensure the parent receives the identifiers needed to address the ticket in the support system.

### Attachment Projection

The attachment hook exposes a UI-oriented collection and a ready-to-submit collection. The components pass only `readyAttachments` to ticket callbacks. This prevents incomplete uploads or presentation-only attachment state from entering the ticket mutation contract.

## Availability And Submission Matrix

| Condition | Ticket Open Form | Ticket Reply Composer |
| --- | --- | --- |
| Parent operation active | Inputs and add-files control disabled; submit cannot run | Reply and close controls disabled; input reports sending when `busy` is true |
| Attachment upload active | Submit cannot run | Shared input reports sending and cannot send until upload completion |
| Support system unavailable | Form inputs and submit disabled; availability message shown | Input disabled; add-files control hidden; close action disabled |
| Empty text with no files | Submit disabled | Send remains governed by `ChatInput` empty-send behavior |
| Ready attachments with empty reply | Not valid because subject and content are required | Allowed through `allowEmptySend` |
| Failed mutation | Parent result leaves form draft intact | Reply draft and failed close note remain available for retry |

## Rendering And Interaction Details

### Ticket Open Form Layout

The open form is rendered inside a padded card. The explanatory panel and input panel are arranged in a responsive row on medium-sized layouts and stack on smaller layouts. The message counter is hidden until the message reaches 80 percent of the configured maximum, then changes to an error color when the cap is exceeded.

The form uses semantic labels associated with the subject and message controls. The submit button exposes the parent loading state through its `loading` prop and is disabled whenever the submit gate fails.

### Ticket Reply Composer Layout

The reply composer follows the global chat arrangement:

1. Compact staged-file chips.
2. Full-width shared chat input.
3. Bottom toolbar with the attachment add action and a low-emphasis close action.
4. A modal confirmation dialog rendered when close is requested.

The reply input requests focus when the drawer opens and uses the shared input behavior to avoid unintended page scrolling. Closing is not styled as destructive because reopening is available as a reversible follow-up action.

## Integration Responsibilities

The consuming application must:

- Supply callbacks that perform the actual ticket creation, reply, and close mutations.
- Keep `isSubmitting` and `busy` synchronized with those callbacks.
- Report support availability through `supportSystemDown`.
- Return `true` from `onSubmit` only when ticket creation succeeded.
- Return the expected reply success boolean from `onSendMessage` so failed drafts remain retryable.
- Return the close result with `closed` and `noteSent` semantics so the composer can safely retain or clear the resolution note.
- Provide a ticket with stable `id` and `external_id` values.

The components do not own notifications, cache invalidation, ticket-list refresh, drawer status updates, or transport error presentation. Those concerns remain at the parent integration boundary.

## Failure And Retry Semantics

The module favors preserving user-authored work over clearing it optimistically:

- Ticket creation clears the form only after a successful callback result.
- Reply attachments clear only after a successful reply.
- A failed reply leaves the text in `ChatInput` for another attempt.
- A failed close leaves the resolution note available for another attempt.
- A note that was already sent is cleared even if the close itself failed, preventing duplicate notes.
- Support outages block new interaction rather than allowing callbacks to receive requests known to be unavailable.

These rules make the components safe to use with asynchronous network mutations and transient support-system outages.

## Extension Guidance

When modifying Ticket Composers:

1. Preserve the callback boundary; transport and cache behavior belong to the parent.
2. Keep attachment submissions based on `readyAttachments`, not the raw staged collection.
3. Do not clear drafts before the parent confirms success.
4. Keep upload-in-flight state in the send gate so incomplete files cannot be submitted.
5. Preserve the distinction between `busy` and `supportSystemDown`: the former represents an active operation, while the latter represents unavailable support infrastructure.
6. Maintain the shared `TICKET_TEXT_MAX_CHARS` limit for both ticket creation and replies.
7. Avoid collapsing the ticket drawer as a side effect of close; the parent should render the resulting status update in place.
8. Keep user-facing labels associated with their controls and retain the shared chat input for reply behavior consistency.

## Verification Checklist

A focused verification pass should cover:

- Empty and whitespace-only subject or message values.
- Message lengths at, near, and above `TICKET_TEXT_MAX_CHARS`.
- Submission while an attachment upload is in flight.
- Successful ticket creation and state reset.
- Failed ticket creation and draft preservation.
- Successful reply with and without attachments.
- Attachments-only reply after uploads complete.
- Failed reply with draft and attachments preserved as designed.
- Support-system-down rendering and blocked actions.
- Canceling close with a resolution note.
- Failed close with the note retained.
- Successful close with the note cleared.
- Close responses where the note was sent but the ticket did not close.
- In-place status updates without collapsing the ticket drawer.

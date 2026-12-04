# Tickets Ticket Open Form

The Tickets Ticket Open Form module provides the support-ticket creation surface displayed at the top of the ticket center. It collects a subject, a detailed message, and optional file attachments, then delegates ticket creation to its parent through an asynchronous callback.

The module is implemented in the shared OpenFrame frontend library and consumed by this repository's web application. The primary implementation is [`ticket-open-form.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-open-form.tsx).

## Purpose and Scope

Tickets Ticket Open Form is intentionally a composition component rather than a ticket-creation API client. It owns the interactive form state and submission safeguards while the parent owns the actual ticket action.

Its responsibilities are to:

- Capture and locally manage the ticket subject and message.
- Reuse the shared chat attachment pipeline for selecting, uploading, removing, and clearing files.
- Prevent incomplete, oversized, unavailable, duplicate, or partially uploaded submissions.
- Pass trimmed text and upload-ready attachment data to the parent callback.
- Clear the form only after the parent reports a successful submission.
- Present support availability, validation, upload, and submission states through existing UI primitives.

It does not own ticket persistence, success notifications, routing, or support-system health detection.

## Architecture Overview

The component sits between the ticket-center orchestration layer and reusable frontend primitives. The parent supplies the submission boundary and status flags. Tickets Ticket Open Form supplies the user-facing composition and derives whether submission is currently allowed.

```mermaid
flowchart LR
    Parent["Ticket Center Parent"] -->|"onSubmit, isSubmitting, supportSystemDown"| Form["Tickets Ticket Open Form"]
    Form --> Subject["Subject Input"]
    Form --> Message["Message Textarea"]
    Form --> Attachments["Chat Attachment Pipeline"]
    Form --> Submit["Open Ticket Button"]
    Attachments -->|"readyAttachments"| Form
    Form -->|"trimmed text and attachments"| Parent
    Parent -->|"success result"| Form
```

### Component Composition

The form uses the following implementation-level building blocks:

| Area | Component or value | Role |
| --- | --- | --- |
| Container | `Card` | Provides the bordered or elevated form surface and spacing container. |
| Subject | `Label` and `Input` | Associates and captures the ticket subject. |
| Message | `Label` and `Textarea` | Associates and captures the issue description. |
| Attachments | `useChatAttachments` | Provides the shared upload state, file actions, and wire-shape projection. |
| Attachment list | `ChatAttachmentChipStrip` | Displays selected files and allows removal. |
| Attachment control | `ChatAttachmentAddButton` | Starts file selection and reports added files. |
| Submission | `Button` | Shows disabled and loading states and triggers form submission. |
| Privacy behavior | `HUBSPOT_DO_NOT_COLLECT_FORM_PROPS` | Applies the shared opt-out attributes to the form. |
| Validation limit | `TICKET_TEXT_MAX_CHARS` | Defines the message length cap and counter threshold. |

## Public API

### `TicketOpenFormProps`

`TicketOpenFormProps` defines the parent-to-child contract:

| Property | Type | Description |
| --- | --- | --- |
| `onSubmit` | `(input: { subject: string; content: string; attachments: ChatAttachment[] }) => Promise<boolean>` | Parent-owned ticket submission function. A `true` result tells the form to reset itself. |
| `isSubmitting` | `boolean` | Indicates that a submission is in progress. It disables editable controls and puts the submit button into its loading state. |
| `supportSystemDown` | `boolean` | Indicates that the support backend is unavailable. It disables the form's text fields and attachment interaction and prevents submission. |

The callback receives normalized text values: both `subject` and `content` are trimmed before dispatch. Attachments are passed as `readyAttachments`, which is the shared hook's upload-ready wire representation rather than the complete local presentation state.

### `TicketOpenForm`

`TicketOpenForm` is a client-side React component. It accepts `TicketOpenFormProps` and renders the complete form surface. It does not expose imperative methods; consumers control submission and availability through props.

## State Model

The form maintains two local text values:

- `subject`: the current subject input, initially empty.
- `content`: the current message input, initially empty.

Attachment state is delegated to `useChatAttachments`, which returns:

- `attachments`: the current attachment presentation state used by the chip strip.
- `readyAttachments`: attachments that have completed the shared upload preparation and can be sent to the parent.
- `hasInflightUploads`: whether one or more uploads are still in progress.
- `addFiles`: the file-addition handler.
- `removeAttachment`: the file-removal handler.
- `clear`: the attachment reset handler.

The component derives additional values on every render:

| Derived value | Meaning |
| --- | --- |
| `trimmedSubject` | Subject with leading and trailing whitespace removed. |
| `trimmedContent` | Message with leading and trailing whitespace removed. |
| `overCap` | The raw message length is greater than `TICKET_TEXT_MAX_CHARS`. |
| `showCounter` | The raw message length has reached 80% of `TICKET_TEXT_MAX_CHARS`. |
| `canSubmit` | All submission gates currently pass. |

## Submission Gating

The submit button is enabled only when all of the following conditions are true:

1. A submission is not already in progress.
2. The support system is available.
3. No attachment upload is in flight.
4. The trimmed subject is non-empty.
5. The trimmed message is non-empty.
6. The raw message length does not exceed `TICKET_TEXT_MAX_CHARS`.

This produces a single-flight submission model. The parent remains the source of truth for the asynchronous submission state through `isSubmitting`.

```mermaid
flowchart TD
    Start["Submit Attempt"] --> Submitting{"Already submitting?"}
    Submitting -->|"Yes"| Reject["Keep Form Unsubmitted"]
    Submitting -->|"No"| Available{"Support system available?"}
    Available -->|"No"| Reject
    Available -->|"Yes"| Uploads{"Uploads in flight?"}
    Uploads -->|"Yes"| Reject
    Uploads -->|"No"| Text{"Subject and message are non-empty after trim?"}
    Text -->|"No"| Reject
    Text -->|"Yes"| Length{"Message is within character cap?"}
    Length -->|"No"| Reject
    Length -->|"Yes"| Dispatch["Call Parent onSubmit"]
    Dispatch --> Result{"Callback returns true?"}
    Result -->|"Yes"| Reset["Clear text and attachments"]
    Result -->|"No"| Preserve["Preserve entered values"]
```

The `handleSubmit` handler also calls `preventDefault()` so the browser does not perform a native form navigation. It checks `canSubmit` again at event time, which protects the callback from invalid submissions even if a submit event is triggered outside the normal button interaction.

## User Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as Tickets Ticket Open Form
    participant Uploads as Shared Attachment Hook
    participant Parent as Ticket Center Parent
    User->>Form: Enter subject and message
    User->>Form: Select optional files
    Form->>Uploads: Add selected files
    Uploads-->>Form: Attachment state and readiness flags
    User->>Form: Select Open Ticket
    Form->>Form: Recheck submission gates
    Form->>Parent: Submit trimmed text and ready attachments
    Parent-->>Form: Return success or failure
    alt Submission succeeds
        Form->>Form: Clear subject, message, and attachments
    else Submission fails
        Form->>Form: Preserve entered values for correction or retry
    end
```

## Attachment Handling

Tickets Ticket Open Form deliberately shares the chat attachment infrastructure instead of implementing a second ticket-specific upload path. This keeps file selection, upload readiness, and attachment removal behavior consistent with the rest of the application.

The attachment lifecycle is:

1. `ChatAttachmentAddButton` invokes `addFiles` when the user selects files.
2. `useChatAttachments` tracks local attachment entries and upload progress.
3. `ChatAttachmentChipStrip` renders the tracked entries and calls `removeAttachment` when a file is removed.
4. `hasInflightUploads` blocks submission until all uploads settle.
5. `readyAttachments` is passed to `onSubmit` after the text values are trimmed.
6. A successful submission invokes `clear`, removing the attachment state.

The attachment chip strip is disabled while submitting or while the support system is down. The add-files button is disabled only while submitting, while its `attachmentsEnabled` prop is tied to support availability. This allows the shared attachment control to reflect the system-down state without allowing a submission.

## Text Validation and Accessibility

The subject field uses the stable identifier `ticket-subject`, and the message field uses `ticket-content`. Each field has a corresponding `Label` with `htmlFor`, preserving the accessible relationship between label and control.

The subject input has a native maximum length of 200 characters. The message field uses the shared `TICKET_TEXT_MAX_CHARS` value for validation. Its counter appears only after the content reaches 80% of that limit. The counter changes to the error color once the limit is exceeded.

Whitespace-only values are rejected because submission checks the trimmed values. However, the component retains the user's raw input while editing, so the visible fields are not unexpectedly rewritten before a successful submission.

The submit button communicates asynchronous progress with `loading={isSubmitting}` and remains disabled whenever `canSubmit` is false. Text inputs are disabled during submission and when support is unavailable.

## Support Availability Behavior

When `supportSystemDown` is true, the component:

- Shows an inline availability message beneath the introductory copy.
- Disables the subject input.
- Disables the message textarea.
- Disables attachment presentation controls.
- Disables attachment selection through `attachmentsEnabled`.
- Makes `canSubmit` false.

The component does not determine why the support system is unavailable or retry the backend. Those concerns belong to the parent or the support-system integration layer.

## Reset and Failure Semantics

Resetting is intentionally success-dependent:

- If `onSubmit` resolves to `true`, the component clears the subject, message, and attachment state.
- If `onSubmit` resolves to `false`, the component leaves all entered values and selected attachments intact.
- If the callback rejects, the form does not reach its reset branch. Error presentation and recovery are therefore parent-owned unless the surrounding runtime handles the rejection.

This behavior protects users from losing a detailed issue report after a failed ticket request.

## Integration Responsibilities

A consuming ticket-center implementation should:

1. Provide an `onSubmit` callback that maps the form payload to the ticket action layer.
2. Return `true` only when the ticket has been accepted successfully.
3. Set `isSubmitting` for the complete asynchronous request lifetime.
4. Set `supportSystemDown` from the current support-service health state.
5. Handle success notifications, errors, cache updates, and navigation outside this component.

The form is designed to be rendered near the top of the ticket center, as indicated by the implementation's documented relationship with `TicketCenter`. The parent should preserve the callback contract when adapting the form to a different ticket workflow.

## Dependency Boundaries

The module depends on shared library functionality from the `@flamingo-stack/openframe-frontend-core` artifact. The important boundaries are:

```mermaid
flowchart TD
    Form["Tickets Ticket Open Form"] --> FormState["Local React State"]
    Form --> AttachHook["useChatAttachments"]
    AttachHook --> AttachBar["Chat Attachment Controls"]
    Form --> UiPrimitives["Card, Input, Label, Textarea, Button"]
    Form --> TicketLimit["TICKET_TEXT_MAX_CHARS"]
    Form --> Privacy["HubSpot Collection Opt-Out"]
    Parent["Ticket Center Parent"] --> Form
    Form --> Parent
```

The component should not duplicate attachment upload logic, ticket action logic, or global support-health logic. Changes in those areas should be made at their respective boundaries and then reflected through the existing props or hook contract.

## Operational Considerations

### In-Flight Uploads

A user may have entered valid text while an attachment is still uploading. The form correctly keeps submission disabled until `hasInflightUploads` is false, preventing a ticket from being created with an incomplete attachment set.

### Double Submission

The local event guard and the parent-controlled `isSubmitting` flag work together. The event handler refuses invalid or stale submit attempts, while the parent flag disables the button and controls remain unavailable during the request.

### Character Limit Changes

The counter threshold is calculated from `TICKET_TEXT_MAX_CHARS` rather than hard-coded separately. If the shared limit changes, the cap and visibility threshold remain internally consistent.

### Privacy Metadata

The form spreads `HUBSPOT_DO_NOT_COLLECT_FORM_PROPS` onto the native form element. This metadata must remain attached if the form markup is refactored, because it prevents the support content from being collected by the configured HubSpot forms integration.

## Testing Guidance

Tests for this module should verify behavior at the public boundary rather than implementation details. At minimum, cover:

- Empty subject and empty message keep submission disabled.
- Whitespace-only subject or message keeps submission disabled.
- Subject and message are trimmed in the callback payload.
- Messages over `TICKET_TEXT_MAX_CHARS` cannot be submitted.
- The message counter appears at the 80% threshold and uses the error presentation over the cap.
- In-flight uploads prevent submission.
- A support-system outage disables fields, attachment interaction, and submission.
- `isSubmitting` disables editing and displays the button loading state.
- A successful callback clears all form and attachment state.
- A failed callback preserves entered text and selected attachments.
- Native form submission is prevented.

## Source and Ownership

The implementation and public component definitions are maintained in the OpenFrame frontend core library:

- [Ticket Open Form source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-open-form.tsx)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version recorded for this application: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

Tickets Ticket Open Form publishes no standalone API or backend endpoint. Its stable integration surface is the React component, its two props types, the shared attachment hook contract, and the parent callback result semantics.

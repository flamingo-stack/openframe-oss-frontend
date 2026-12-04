# Contact Form

The Contact Form module is the reusable, schema-validated contact and ticket-entry surface supplied by the `@flamingo-stack/openframe-frontend-core` artifact. It is implemented in the shared library and consumed by the OpenFrame Frontend application through the library's public component API.

The component is intentionally configurable rather than tied to one page. A host can render a conventional contact form, hide fields for a ticket workflow, add a host-owned field such as a subject, enable attachment staging, or replace the built-in contact submission with a custom side-effect chain.

## Purpose and Scope

The Contact Form component provides:

- A consistent presentation for contact and ticket-oriented forms.
- React Hook Form state management with `ContactSchema` validation through Zod.
- Optional prefilled values and support for hidden, schema-required fields.
- A built-in submission path to the endpoint supplied by the endpoints runtime.
- A custom submission path for hosts that own the destination and success UX.
- Honeypot and elapsed-time humanity signals on both submission paths.
- Opt-in form rescue for visible, partially completed fields.
- Optional file attachment staging using the same attachment primitives as the chat composer.
- Responsive layout, accessible labels, required-field indicators, and inline validation messages.

The component does not define a backend endpoint itself. The built-in path obtains `contactUrl` from the required endpoints runtime. A custom path receives validated data and ready attachment metadata and decides how to persist or forward it.

## Library Ownership and Source

The component runs from the shared OpenFrame Frontend Core library rather than being reimplemented in this repository. The published dependency is consumed at the version recorded for this application: `@flamingo-stack/openframe-frontend-core@0.0.977`.

The verified implementation source is [`contact-form.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/contact/contact-form.tsx).

## Architecture Overview

The form coordinates four concerns: schema-driven input, optional bot and rescue signals, attachment staging, and one of two submit handlers. The shared component owns the orchestration while the host supplies context-specific values and behavior through props.

```mermaid
flowchart TD
    Host["Host surface"] --> Form["ContactForm"]
    Form --> Schema["ContactSchema"]
    Form --> Humanity["Humanity signals"]
    Form --> Rescue["Optional form rescue"]
    Form --> Attachments["Optional attachment staging"]
    Form --> BuiltIn["Built-in submission"]
    Form --> Custom["Custom submission"]
    BuiltIn --> Endpoint["Endpoints runtime contactUrl"]
    Custom --> Sink["Host-owned sink"]
    Attachments --> Storage["Attachment upload endpoint"]
```

### Host Surfaces

The component is designed to serve several public or authenticated surfaces without forking the form layout. Examples described by the implementation include a generic contact page, a TMCG join flow, a case-study pitch, and Help Center ticket creation.

A host may resolve values from its own context and pass them into the component. For example, the host can provide:

- `userId` for attribution.
- Platform-specific `helpCategoryOptions`.
- A Reddit click identifier through `rdtCid`.
- A success callback that clears attribution storage.
- `defaultValues` for fields that are hidden but still required by the schema.

## Component API

### `ContactForm`

`ContactForm` is a client component. It accepts an optional props object and supplies defaults for the standard contact-page presentation.

| Prop | Type | Default | Description |
|---|---|---|---|
| `userId` | `string` | None | User identifier passed to the built-in submission hook. Omit for anonymous flows. |
| `helpCategoryOptions` | `readonly string[]` | `defaultHelpCategoryOptions` | Options shown in the main-interest selector. |
| `rdtCid` | `string` | None | Reddit click attribution identifier added to the submission payload. |
| `onSubmitSuccess` | `() => void` | None | Runs after either submission path succeeds. |
| `prefilledReason` | `string` | None | Legacy prefill for `helpCategory`. |
| `prefilledMessage` | `string` | None | Legacy prefill for `message`. |
| `hideFields` | `ContactFormHideableField[]` | `[]` | Hides selected schema-backed fields while preserving their validation. |
| `defaultValues` | `Partial<ContactFormData>` | None | Authoritative initial values; these override the legacy prefill props. |
| `onCustomSubmit` | `(data, attachments) => Promise<void>` | None | Replaces the built-in contact request and gives the host ownership of side effects. |
| `attachmentsEnabled` | `boolean` | `false` | Enables the file picker and attachment chip strip. |
| `extraTopField` | `ReactNode` | None | Host-rendered field above the name and email row, such as a ticket subject. |
| `title` | `string` | `Hit Us Up` | Form heading. |
| `subtitle` | `string` | None | Supporting text below the heading. |
| `footerText` | `string` | Privacy and response-time copy | Footer copy beside the submit button. |
| `noBorder` | `boolean` | `false` | Removes the outer border and rounded container treatment. |
| `noPadding` | `boolean` | `false` | Removes the responsive container padding. |
| `buttonVariant` | `ButtonProps['variant']` | `accent` | Visual variant for the submit button. |
| `buttonClassName` | `string` | `''` | Additional submit-button classes. |
| `submitLabel` | `string` | `Send Message` | Label while the form is ready to submit. |
| `submitSuccessLabel` | `string` | `Message Sent!` | Temporary success label for the built-in path. |
| `successRedirectUrl` | `string` | `/blog#community` | Redirect used by the built-in submission hook after success. |
| `successToastMessage` | `string` | Community redirect copy | Additional built-in success-toast text. |
| `rescue` | `FormRescueDefinition \| null` | `null` | Opt-in definition for saving and restoring a partial form. |

### Hideable Fields

The `ContactFormHideableField` union contains:

- `name`
- `email`
- `companySize`
- `referralSource`
- `helpCategory`
- `message`

Hiding a field changes presentation, not validation. When `name`, `email`, `helpCategory`, or `message` is hidden, the component registers a hidden input so React Hook Form includes the value in the submit payload. The caller must provide valid values through `defaultValues` when a hidden field is required by `ContactSchema`.

This behavior is especially important for ticket creation. A ticket form can hide the visitor-facing identity and contact fields while still submitting schema-valid values established by the host.

## Rendered Form Structure

The visible layout is assembled in this order:

1. Optional title and subtitle.
2. Hidden registered inputs for suppressed schema fields.
3. Invisible honeypot field.
4. Host-owned `extraTopField`.
5. Name and email row, when either field is visible.
6. Company-size and referral-source row, when either field is visible.
7. Main-interest selector, when visible.
8. Message textarea, when visible.
9. Optional attachment chips and add-files control.
10. Footer text and submit button.

The component uses shared UI controls such as `Input`, `Textarea`, `Select`, `Label`, `Button`, `RequiredMark`, and `HoneypotField`. Error messages are rendered next to the corresponding visible fields and use `aria-invalid`, `aria-required`, and `aria-describedby` where applicable.

```mermaid
flowchart LR
    Values["Default and prefilled values"] --> RHF["React Hook Form"]
    RHF --> Zod["Zod resolver"]
    Zod -->|"Valid"| Payload["Submission payload"]
    Zod -->|"Invalid"| Errors["Inline errors and warning log"]
    Payload --> Signals["Humanity signals"]
    Signals --> RescueFields["Rescue fields"]
    RescueFields --> Submit["Active submit path"]
```

## Validation and Data Preparation

The form creates a React Hook Form instance using `zodResolver(ContactSchema)`. The initial values are merged in this order:

1. No values by default.
2. `prefilledReason`, when present, becomes `helpCategory`.
3. `prefilledMessage`, when present, becomes `message`.
4. `defaultValues`, when present, overrides both legacy prefills.

The shared `ContactSchema` extends the base contact schema. The implementation confirms that `companySize` and `referralSource` are optional, but when supplied they must match their respective option lists. The base schema owns the required contact fields and their core validation.

On successful validation, the component builds a payload containing:

- Schema-validated contact data.
- `rdt_cid` when `rdtCid` is supplied.
- Humanity signals from the honeypot and elapsed-time hooks.
- Rescue metadata returned by the active rescue definition.

The host-owned extra field is deliberately outside `ContactSchema`. This allows a ticket surface to manage a subject or similar field using its own state and validation. The extra field's value must be captured by the custom submit handler.

## Submission Paths

### Built-In Contact Submission

When `onCustomSubmit` is absent, the component calls `useContactSubmission.submit` with the prepared payload. That hook:

1. Obtains `contactUrl` from the required endpoints runtime.
2. Sends a JSON `POST` request.
3. Adds `user_id` from `userId` to the request body.
4. Treats non-OK responses as failures and attempts to read an API error message.
5. Shows success or failure toast feedback.
6. Marks the form successful and, when configured, performs a delayed navigation.

The success state changes the button label to `submitSuccessLabel` and disables the button while the success state is active. The Contact Form does not consume a success response body, which allows successful endpoints to return an empty or non-JSON body.

```mermaid
sequenceDiagram
    participant Visitor
    participant Form as ContactForm
    participant Hook as useContactSubmission
    participant Runtime as Endpoints runtime
    participant API as Contact endpoint

    Visitor->>Form: Submit valid fields
    Form->>Hook: submit(payload)
    Hook->>Runtime: Resolve contactUrl
    Hook->>API: POST JSON payload
    API-->>Hook: Success or failure response
    Hook-->>Form: Submission state and toast
    Form-->>Visitor: Success label or validation feedback
```

### Custom Submission

When `onCustomSubmit` is supplied, the built-in network request, built-in toast, and built-in redirect are bypassed. The component instead:

1. Sets its independent `customSubmitting` state.
2. Calls `onCustomSubmit(payload, readyAttachments)`.
3. Waits for the returned promise.
4. Clears the submitting state in a `finally` block.
5. Completes rescue handling, invokes `onSubmitSuccess`, resets the form and humanity signals, and clears attachments after success.

The custom handler owns its endpoint, error toast, navigation, and any host-specific fields. A thrown error is swallowed by the component after the active flow has had an opportunity to report it, preventing an unhandled rejection from escaping through the form tree.

### Submit Guards

Submission is ignored when either of these conditions is true:

- A submission is already active.
- Attachments are enabled and at least one attachment is still sniffing or uploading.

The submit button reflects these guards through its `loading` and `disabled` states.

## Attachment Flow

Attachments are opt-in. When `attachmentsEnabled` is false, the attachment controls are not rendered and the array passed to a custom submit handler is always empty.

When enabled, the form uses `useChatAttachments`, `ChatAttachmentAddButton`, and `ChatAttachmentChipStrip`, the same primitives used by the chat composer. The hook stages selected files and uploads them before the form submission:

1. The user selects files.
2. The hook deduplicates files and applies its client-side size cap.
3. File content is checked using magic-byte sniffing rather than trusting the browser-provided MIME type.
4. The hook requests an upload URL from the chat runtime's attachment endpoint.
5. The file bytes are uploaded with progress updates.
6. Ready files become `ChatAttachment` wire-shape entries containing storage path, view token, content type, name, and size.
7. The Contact Form blocks submission while any upload is in flight.
8. A successful form submission clears staged attachments.

The custom callback receives only ready attachments. Error-status chips remain visible for diagnosis and can be removed by the user. The built-in contact path does not forward the attachment array through `useContactSubmission`; attachment forwarding is therefore primarily a custom-submit integration concern.

```mermaid
stateDiagram-v2
    [*] --> Staged
    Staged --> Sniffing: Select file
    Sniffing --> Uploading: MIME accepted
    Sniffing --> Error: MIME rejected
    Uploading --> Ready: Upload succeeds
    Uploading --> Error: Upload fails
    Ready --> [*]: Submit and clear
    Error --> [*]: Remove chip
```

## Humanity Signals and Form Rescue

### Humanity Signals

`useHumanitySignals` supplies an invisible honeypot input and an elapsed-time value measured with the monotonic performance clock. Both signals are included in the payload for built-in and custom paths. After a successful submission, the component clears the honeypot and restarts the timing window.

The honeypot is not a visible user field. Bots that populate every input can therefore be identified by the receiving system without adding friction to normal interaction.

### Form Rescue

Form rescue is explicitly opt-in. If `rescue` is omitted or `null`, the component does not save visitor-entered values.

When rescue is enabled:

- Only currently visible schema-backed fields are tracked.
- Hidden prefilled values are excluded from rescue tracking.
- Restored values fill only empty fields and never overwrite current user input.
- Rescue metadata is included in the submission payload.
- Successful submission calls `rescue.complete()`.

The shared library provides a named `RESCUE_FORMS.contact` definition, along with definitions for other public workflows. A host may instead provide its own definition created with the library's rescue utilities.

## State and Lifecycle

The main state transitions are:

| State | Built-in path | Custom path |
|---|---|---|
| Ready | `isSubmitting` is false and `isSuccess` is false | `customSubmitting` is false |
| Submitting | Built-in hook sets `isSubmitting` | Component sets `customSubmitting` |
| Upload blocked | Attachment upload is in flight | Attachment upload is in flight |
| Success | Hook sets `isSuccess`; button uses success label | No built-in success label; host owns success UX |
| Failure | Hook displays an error toast and rethrows to the component | Host reports the error inside `onCustomSubmit` |

After a successful active submission, the component completes rescue, calls `onSubmitSuccess`, resets React Hook Form values, resets humanity signals, and clears attachments when enabled. The reset sequence does not run after a failed submission.

## Integration Guidance

### Standard Contact Page

Use the default built-in path when the host should submit to the configured contact endpoint and use the shared toast and redirect behavior. Supply host-specific identity, category options, attribution, or redirect values through props.

### Ticket Creation

Use `hideFields` for fields that should not be displayed, provide their required values through `defaultValues`, render a subject or other host-owned control through `extraTopField`, enable attachments if ticket notes support them, and pass `onCustomSubmit` to the ticket action. The custom handler should forward the subject from its own state and the received attachment array to the ticket sink.

### Attribution Cleanup

Pass `rdtCid` only after resolving it from the host's storage or attribution mechanism. Use `onSubmitSuccess` to clear that stored identifier after either built-in or custom success. The callback is intentionally shared by both paths.

### Runtime Providers

The built-in path requires the endpoints runtime provider. Attachment-enabled usage requires the chat runtime provider because the attachment hook resolves its upload endpoint from that runtime. A host using custom submission without attachments still owns the custom sink, but the component continues to call its hooks unconditionally to preserve React hook ordering.

## Error Handling and Diagnostics

Validation errors are rendered for visible fields. If validation fails for a hidden field, the component logs the field messages with a `[ContactForm] submit blocked by validation:` warning. This is a developer diagnostic for incorrect hidden-field defaults; it is not a user-facing error surface.

Submission errors are owned by the active flow:

- Built-in errors are converted into a destructive toast by `useContactSubmission`.
- Custom errors must be surfaced by the `onCustomSubmit` implementation.
- The Contact Form catches the error after the active flow reports it so the form tree remains stable.

Attachment errors are represented on their individual chips. In-flight uploads disable submission; completed errors do not silently become ready attachments.

## Accessibility and UX Characteristics

The form provides:

- Explicit labels associated with visible controls.
- Required markers for required visible fields.
- `aria-required` and `aria-invalid` attributes where applicable.
- Field-specific error descriptions through `aria-describedby` on text controls.
- Responsive single-column and two-column layouts.
- Loading and disabled submit states.
- Visible attachment progress and removal controls when attachments are enabled.
- A honeypot that remains invisible to ordinary visitors.

## Maintenance Considerations

When changing the Contact Form module:

1. Keep `ContactSchema` and hidden-field behavior aligned. A required hidden field must receive a valid `defaultValues` entry.
2. Preserve the distinction between built-in and custom side effects. Do not add host-specific navigation or toasts to the shared component unless they are valid for every consumer.
3. Keep attachment submission blocked until all enabled uploads settle.
4. Track only visible fields for rescue so signed-in or host-provided hidden values are not persisted as visitor drafts.
5. Preserve the unconditional hook calls, especially for contact submission, humanity signals, rescue, and attachments.
6. Update the shared library implementation and its published artifact usage together; this application consumes the library rather than owning a local duplicate.

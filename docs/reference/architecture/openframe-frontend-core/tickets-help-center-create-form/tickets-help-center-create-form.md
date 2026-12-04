# Tickets Help Center Create Form

The Tickets Help Center Create Form module provides the signed-in ticket-creation surface used by the Help Center. It is a deliberately thin composition wrapper around the shared `ContactForm` component from the `@flamingo-stack/openframe-frontend-core` artifact. The wrapper adds the ticket-specific Subject field, supplies the authenticated contact identity, enables attachments, and delegates ticket creation to the parent action bag.

The module is implemented in the upstream library and consumed by this repository's web application. It does not own ticket storage, pagination, support-system connectivity, or ticket-list state.

## Module Location

- **Upstream source:** [`help-center-create-form.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/help-center-create-form.tsx)
- **Published artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Primary exported component:** `HelpCenterCreateForm`
- **Primary exported type:** `HelpCenterCreateFormProps`

## Responsibilities

The Tickets Help Center Create Form has five principal responsibilities:

1. Render a loading-compatible form while session identity is unavailable.
2. Configure the shared contact form for support-ticket creation rather than lead capture.
3. Add and validate the ticket Subject field locally.
4. Pass the authenticated name, email address, and support category as hidden form defaults.
5. Submit the message and optional attachments through `actions.submitTicket`.

The shared `ContactForm` remains responsible for the common form layout, message handling, contact-schema validation, attachment interaction, submission lifecycle, and reset behavior. The wrapper only supplies the ticket-specific configuration and callback.

## Architecture Overview

The module sits between the Help Center orchestration layer and reusable form primitives. The parent resolves identity and owns the `useTicketActions` action bag. The form wrapper adapts those values to `ContactForm`, while the shared UI components render the controls.

```mermaid
flowchart TD
    Parent["Help Center Parent"] --> Form["HelpCenterCreateForm"]
    Parent --> Identity["Session Identity"]
    Parent --> Actions["UseTicketActionsReturn"]
    Form --> Body["HelpCenterCreateFormBody"]
    Body --> Contact["ContactForm"]
    Body --> Subject["Subject Input"]
    Body --> Loading["Loading Scope"]
    Contact --> Submit["actions.submitTicket"]
    Submit --> Ticket["Ticket Creation Flow"]
```

The component is part of the `openframe-frontend-core` library rather than application-local ticket orchestration. This allows the Help Center and other consuming applications to share the same ticket form behavior and visual primitives.

## Component Model

### `HelpCenterCreateForm`

`HelpCenterCreateForm` is the exported boundary component. It accepts a discriminated union of loaded and loading properties:

- A loaded form receives `actions`, `sessionName`, and `sessionEmail`.
- A loading form sets `loading: true`; the remaining loaded properties are optional.
- `supportSystemDown` can disable the interactive controls when the support backend is unavailable.

The component also checks `useLoadingScope`. If either the explicit `loading` property or the surrounding loading scope is active, it renders the same form structure inside `AnnouncedLoadingScope`. Otherwise, it renders the loaded form body.

### `HelpCenterCreateFormProps`

`HelpCenterCreateFormProps` is a union of two shapes:

- `HelpCenterCreateFormLoadedProps` with `loading` fixed to `false` or omitted.
- A loading shape with `loading: true` and a partial set of the loaded properties.

This design prevents callers from having to manufacture action and identity values during loading while retaining a stable visual footprint for the form.

### `HelpCenterCreateFormBody`

The body component owns the small amount of state that is specific to ticket creation:

- `subject`, initialized to an empty string.
- `subjectError`, initialized to `null`.

It constructs the Subject field and passes it to `ContactForm` through `extraTopField`. In the loading path, the body is rendered without actions and with empty identity values; the form is non-submitting because no custom submission can occur without the loaded action bag.

## Form Configuration

The wrapper configures `ContactForm` with the following ticket-specific behavior:

| Configuration | Behavior |
| --- | --- |
| `rescue` | Set to `null`, because signed-in ticket creation is not a form-rescue flow. |
| `title` | Displays `Open a new ticket`. |
| `footerText` | Explains that the support team typically responds within one business day. |
| `hideFields` | Hides name, email, company size, referral source, and help category inputs. |
| `defaultValues` | Supplies session name, session email, and `Support Request` as the category. |
| `extraTopField` | Inserts the locally managed Subject input above the shared message fields. |
| `submitLabel` | Displays `Open ticket`. |
| `attachmentsEnabled` | Allows the requester to include attachments. |
| `onCustomSubmit` | Converts the shared form result into a ticket action request. |

The hidden fields are still populated even though their controls are not displayed. This is important because the shared contact form's schema expects the required contact values to be present during validation.

## Subject Field

The Subject field is intentionally managed outside the contact schema. Subject is a ticket concern and is not part of the shared `ContactSchema`, so the wrapper owns its value and validation.

The field has the following behavior:

- Uses the stable identifier `help-center-subject`.
- Is required and marked with `RequiredMark`.
- Limits input to `200` characters through `SUBJECT_MAX_CHARS`.
- Uses the placeholder `Briefly describe what's going on`.
- Sets `aria-invalid` when a subject error exists.
- References `help-center-subject-error` through `aria-describedby` when invalid.
- Clears the current subject error when the user edits the field.
- Is disabled when `supportSystemDown` is true.

The wrapper trims the subject before submission. A value containing only whitespace is treated as missing.

## Identity Handling

The parent passes the authoritative `sessionName` and `sessionEmail` into the form. The wrapper does not call `useChatIdentity` itself.

This avoids a race caused by mounting a second, independent identity hook inside the child. The parent has already gated the loaded form on identity readiness, so passing the resolved values ensures that `ContactForm` receives correct `defaultValues` on its first render. In particular, the email value cannot become permanently initialized to an empty string before the session value arrives.

The category is prefilled with `Support Request`. Since the category input is hidden, the requester does not need to choose a lead-oriented help category.

## Submission Flow

The shared form calls `onCustomSubmit` with the validated contact-form data and an attachment collection. The wrapper then performs ticket-specific validation and action dispatch.

```mermaid
sequenceDiagram
    participant User
    participant Form as HelpCenterCreateForm
    participant Contact as ContactForm
    participant Actions as Ticket Actions
    participant Backend as Support Backend

    User->>Form: Enter subject and message
    User->>Contact: Submit form
    Contact->>Form: Call onCustomSubmit(data, attachments)
    Form->>Form: Trim and validate subject
    alt Subject is missing
        Form-->>Contact: Throw SUBJECT_REQUIRED
        Contact-->>User: Keep typed values and show subject error
    else Subject is present
        Form->>Actions: submitTicket(subject, content, attachments)
        Actions->>Backend: Create ticket
        alt Ticket created
            Backend-->>Actions: Success
            Actions-->>Form: Return true
            Form->>Form: Clear subject
        else Ticket creation failed
            Backend-->>Actions: Failure
            Actions-->>Form: Return false
            Form-->>Contact: Throw TICKET_SUBMIT_FAILED
            Contact-->>User: Keep values for retry
        end
    end
```

### Successful Submission

When `submitTicket` returns a truthy result, the wrapper clears the local Subject state. The shared form controls follow their own successful-submission behavior, including any reset behavior implemented by `ContactForm`.

### Missing Subject

When the trimmed Subject is empty, the wrapper sets `subjectError` to `Subject is required` and throws `SUBJECT_REQUIRED`. Throwing is intentional: it prevents the shared form's catch path from resetting the message body, allowing the requester to add the missing subject without losing their description.

### Failed Ticket Submission

If `submitTicket` returns a falsy result, the wrapper throws `TICKET_SUBMIT_FAILED`. The ticket action layer is responsible for surfacing its failure notification. The thrown error tells `ContactForm` to preserve the entered values so the requester can retry.

### Loading-Time Submission

The loading body does not receive an action bag. If submission were attempted before loading completed, the callback would throw `TICKET_FORM_LOADING`. Under normal rendering this path is unreachable because the loading form is presented as a loading scope rather than an active loaded form.

## Loading Behavior

The module uses `useLoadingScope` and `AnnouncedLoadingScope` from the shared loading primitives. It preserves one structural form layout across loaded and loading states instead of replacing the form with an unrelated page-level placeholder.

In the loading state:

- The form is rendered at the loaded form's approximate size.
- The title, labels, and footer structure remain represented.
- Individual fields and controls are rendered in their loading form.
- The loading state is announced once through the loading scope.
- No session identity or action bag is required.

This approach reduces layout shift and keeps the loading experience consistent when the component is nested inside a page that already manages loading state.

## Support-System Availability

The optional `supportSystemDown` property disables the Subject input and is passed into the shared form configuration through the component's disabled behavior. The flag is intended to be derived from the parent action layer's `onSupportSystemDown` state.

The form itself does not probe HubSpot or another support provider. It only reflects the availability decision supplied by the parent and delegates the actual operation to `submitTicket`.

## Dependencies

### Shared Library Components

The source file imports the following reusable library components:

- `ContactForm` for the canonical form layout, schema-driven fields, message input, attachments, and submission lifecycle.
- `Input` and `Label` for the Subject control.
- `AnnouncedLoadingScope` and `useLoadingScope` for loading presentation and announcement behavior.
- `RequiredMark` for required-field labeling.
- `UseTicketActionsReturn` for the parent action-bag type.

### Runtime Concepts

The form participates in these surrounding concepts without owning them:

- `useChatIdentity` resolves the signed-in session identity in the parent.
- `useTicketActions` supplies `submitTicket` and support-system availability state.
- The Help Center's optimistic placeholder flow updates the ticket experience after submission.
- The support backend receives the final subject, message content, and optional attachments through the action layer.

## Data Mapping

The custom submit callback maps values as follows:

| Form value | Ticket request value |
| --- | --- |
| Local `subject`, after trimming | `subject` |
| `data.message` | `content` |
| Non-empty `attachments` collection | `attachments` |
| Empty `attachments` collection | `undefined` |

The wrapper intentionally omits empty attachments rather than sending an empty collection. This keeps the request shape aligned with the action layer's optional attachment contract.

## Error And Retry Semantics

The module distinguishes between local validation and backend failure:

1. **Local subject validation:** Sets an inline error and preserves all entered values.
2. **Missing action bag:** Signals that the form was used before loading completed.
3. **Ticket action failure:** Leaves the form values intact and relies on the action layer for the user-facing toast.
4. **Successful action:** Clears the local Subject and allows the shared form to complete its normal success path.

Editing the Subject clears only the Subject error. It does not modify the message or attachment state managed by `ContactForm`.

## Accessibility Considerations

The Subject control follows the accessibility conventions established by the shared form:

- The `Label` is associated with the input through `htmlFor` and `id`.
- The field is explicitly marked as required with `aria-required`.
- Invalid state is exposed with `aria-invalid`.
- Error text has a stable identifier and is connected with `aria-describedby`.
- The disabled state reflects support-system unavailability.

The loading state is announced through the shared loading scope rather than requiring every loading control to announce independently.

## Extension Guidance

Changes to this module should preserve its adapter role:

- Prefer extending `ContactForm` when behavior is generally useful across contact and ticket forms.
- Keep ticket-only state, such as Subject validation, in the wrapper.
- Do not duplicate contact-schema validation or shared form layout here.
- Pass identity from the parent rather than mounting a second identity-resolution hook.
- Preserve thrown-error behavior when a failed submission must retain user input.
- Keep support-system availability controlled by the parent action layer.

If the ticket request contract changes, update the action-layer mapping and its tests together with this wrapper. If the shared contact form changes its callback or attachment contract, update this adapter at the same time.

## Operational Summary

The Tickets Help Center Create Form is a focused composition boundary:

- The parent supplies ready identity and ticket actions.
- The wrapper adds the Subject field and ticket-specific configuration.
- `ContactForm` supplies the common interaction model.
- `submitTicket` owns optimistic ticket creation and backend integration.
- Successful submission clears the local Subject; failed submission preserves input for retry.

This separation keeps Help Center list and pagination concerns out of the form while ensuring ticket creation behaves consistently with the rest of the Help Center.
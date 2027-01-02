# Help Center Create Form

The Help Center Create Form module is the authenticated ticket-submission form used by the Help Center. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame frontend. The component specializes the shared `ContactForm` for support tickets rather than reimplementing form layout, validation, attachment handling, or loading primitives.

[View the Help Center Create Form source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-create-form.tsx)

The form is rendered by [Help Center List](help-center-list.md), which supplies the authenticated identity, ticket action bag, support-system availability, and presentation layout. The related [Help Center Card](help-center-card.md) handles the ticket-row and ticket-detail experience after submission.

## Purpose And Scope

Help Center Create Form provides one narrow composition boundary between the shared contact form and the Help Center ticket workflow. It is responsible for:

- Presenting the title `Open a new ticket` and the ticket-specific submit label `Open ticket`.
- Adding a locally managed required Subject field above the shared message form.
- Hiding contact-lead fields that are not meaningful for an authenticated support ticket.
- Supplying the session name, email, and support request category as hidden form defaults.
- Enabling attachments.
- Delegating ticket creation to `actions.submitTicket`.
- Preserving user-entered content when subject validation or ticket submission fails.
- Rendering the same form structure in a loading scope while session identity is unresolved.
- Reading the parent-selected visual layout from `HelpCenterFormLayoutContext`.

It deliberately does not own ticket-list fetching, pagination, optimistic-list reconciliation, identity resolution, or the server implementation of ticket submission. Those concerns remain with the Help Center List orchestration and `useTicketActions`.

## Component Architecture

```mermaid
flowchart TD
    Parent["Help Center List"] --> Layout["Help Center Form Layout Context"]
    Parent --> Identity["Resolved Session Identity"]
    Parent --> Actions["useTicketActions Actions Bag"]
    Parent --> Form["Help Center Create Form"]
    Form --> Contact["Shared Contact Form"]
    Form --> Subject["Local Subject Field"]
    Form --> Loading["Loading Scope"]
    Contact --> Submit["Custom Submit Callback"]
    Subject --> Submit
    Submit --> Actions
    Actions --> Ticket["Ticket Service"]
    Actions --> Optimistic["Help Center Optimistic Flow"]
```

### Source Ownership

The implementation belongs to the `openframe-oss-lib` repository, not to the application repository. The published artifact consumed by this frontend is `@flamingo-stack/openframe-frontend-core`, pinned by the application ecosystem to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The two documented source files are:

| Source file | Responsibility |
| --- | --- |
| `openframe-frontend-core/src/components/tickets/help-center-create-form.tsx` | Form wrapper, subject state, ticket-submit callback, and loading branch. |
| `openframe-frontend-core/src/components/tickets/help-center-form-layout-context.ts` | Context type, default layout, and `useHelpCenterFormLayout`. |

## Public Component Contract

The exported component is `HelpCenterCreateForm`. Its props are a discriminated union represented by `HelpCenterCreateFormProps`.

### Loaded Props

| Prop | Type | Required | Purpose |
| --- | --- | --- | --- |
| `actions` | `UseTicketActionsReturn` | Yes | Supplies `submitTicket` and keeps the form compatible with the parent action-bag composition pattern. |
| `sessionName` | `string` | Yes | Hidden `ContactForm` name value used to satisfy the shared schema and identify the requester. |
| `sessionEmail` | `string` | Yes | Hidden `ContactForm` email value and the authoritative authenticated contact address. |
| `supportSystemDown` | `boolean` | No | Defaults to `false`. Disables the Subject input when the support backend is unavailable. |
| `loading` | `false` or omitted | No | Selects the loaded form branch. |

### Loading Props

A loading form is represented by `{ loading: true }` combined with a partial version of the loaded props. The parent can therefore render the form skeleton before identity and actions are available without manufacturing placeholder identity values.

```typescript
<HelpCenterCreateForm loading />
```

The loading branch does not submit. It creates the same form body with empty identity values under `AnnouncedLoadingScope`, so the loading presentation preserves the final form's geometry and labels.

## Layout Context

`useHelpCenterFormLayout` reads the `HelpCenterFormLayoutContext` value. The context defaults to `default` and exposes the non-null layout type accepted by `ContactForm`.

`HelpCenterList` provides the context once around its viewer content from its `formLayout` prop. Help Center Create Form only consumes that value and passes it to `ContactForm`; it does not select or mutate the layout itself. This keeps page-level presentation configuration in the parent while keeping form rendering local to the form component.

```mermaid
flowchart LR
    Host["Help Center Host"] --> List["Help Center List formLayout"]
    List --> Context["Help Center Form Layout Context"]
    Context --> Hook["useHelpCenterFormLayout"]
    Hook --> Form["Help Center Create Form"]
    Form --> Contact["Contact Form layout"]
```

## Form Composition

The wrapper configures `ContactForm` with the following values:

| Configuration | Value | Effect |
| --- | --- | --- |
| `rescue` | `null` | Treats the form as a signed-in support request rather than a lead form that can be rescued. |
| `title` | `Open a new ticket` | Gives the form its ticket-creation heading. |
| `footerText` | `The support team typically responds within one business day.` | Sets the response-time guidance below the form. |
| `submitLabel` | `Open ticket` | Names the primary action. |
| `attachmentsEnabled` | `true` | Allows the requester to attach files to the ticket. |
| `layout` | Context value | Preserves the Help Center host's selected form presentation. |
| `hideFields` | `name`, `email`, `companySize`, `referralSource`, `helpCategory` | Removes contact-only controls from the visible form. |
| `defaultValues.name` | `sessionName` | Supplies the hidden requester name. |
| `defaultValues.email` | `sessionEmail` | Supplies the hidden requester email. |
| `defaultValues.helpCategory` | `Support Request` | Categorizes the ticket without exposing a category selector. |
| `extraTopField` | Local Subject field | Places the ticket subject before the shared form fields. |

The message body remains the canonical `ContactForm` message field. The wrapper receives it as `data.message` in `onCustomSubmit` and does not duplicate its validation or input implementation.

## Subject Field State

Subject is intentionally kept outside the shared `ContactSchema`: contact submissions do not require a subject, while tickets do. The wrapper therefore maintains two local state values:

- `subject`: the current input value, initialized to an empty string.
- `subjectError`: the current subject error message or `null`.

The field is rendered through `ContactField` with the ID `help-center-subject`, label `Subject`, and `required` enabled. Its `Input` control has a maximum length of `200` characters and the placeholder `Briefly describe what's going on`.

Typing into the field updates the local value and clears an existing subject error immediately. If the support system is down, the input is disabled. The input also receives the shared control's invalid state so the local error is reflected consistently with the other form controls.

## Submission Flow

The submission callback combines the locally held subject with the canonical message and attachment values supplied by `ContactForm`.

```mermaid
flowchart TD
    Start["User Selects Open Ticket"] --> Read["Read Trimmed Subject"]
    Read --> HasSubject{"Subject Present?"}
    HasSubject -->|"No"| SubjectError["Set Subject Required Error"]
    SubjectError --> KeepDraft["Throw Without Resetting Draft"]
    HasSubject -->|"Yes"| HasActions{"Actions Available?"}
    HasActions -->|"No"| LoadingError["Throw Ticket Form Loading Error"]
    HasActions -->|"Yes"| Submit["Call submitTicket"]
    Submit --> Result{"Submission Succeeds?"}
    Result -->|"Yes"| Clear["Clear Subject"]
    Result -->|"No"| Failure["Throw Ticket Submit Failed"]
    Failure --> Retry["Keep Draft For Retry"]
    Clear --> Complete["Contact Form Completes Submission"]
```

The exact sequence is:

1. Read `subject.trim()` so leading and trailing whitespace does not count as meaningful subject text.
2. If the trimmed value is empty, set `Subject is required` and throw `SUBJECT_REQUIRED`.
3. If no action bag is available, throw `TICKET_FORM_LOADING`. This is defensive behavior for the loading form, which has no submit path.
4. Call `actions.submitTicket` with the trimmed subject, `data.message`, and optional attachments.
5. Include `attachments` only when at least one attachment exists.
6. If the action returns `true`, clear the local subject.
7. If the action returns `false`, throw `TICKET_SUBMIT_FAILED` and retain the user's draft.

```typescript
await actions.submitTicket({
  subject: trimmedSubject,
  content: data.message,
  attachments: attachments.length > 0 ? attachments : undefined,
});
```

The callback uses thrown errors to cooperate with `ContactForm`'s catch path. In particular, the wrapper does not reset the form after a missing subject or failed ticket mutation. The message and attachments remain available for correction or retry, while `useTicketActions` is responsible for surfacing the submission failure toast.

## Identity And Default Values

The parent resolves identity before rendering the loaded form and passes `sessionName` and `sessionEmail` directly to the child. The form does not call `useChatIdentity` itself.

This is important because `useChatIdentity` uses local state and an effect rather than a shared cache. A second hook invocation inside the form could initially return a null user and an empty session email. Since form default values are established when the form mounts, that race could leave the hidden email empty for the lifetime of the form and cause the shared schema to reject submission.

The identity flow is therefore:

```mermaid
sequenceDiagram
    participant List as Help Center List
    participant Identity as Session Identity
    participant Form as Help Center Create Form
    participant Contact as Contact Form
    List->>Identity: Resolve authenticated viewer
    Identity-->>List: Name and email
    List->>Form: Pass sessionName and sessionEmail
    Form->>Contact: Set hidden defaults
    Contact-->>Form: Message and attachment data
    Form->>List: Submit through actions bag
```

## Loading Behavior

`HelpCenterCreateForm` calls `useLoadingScope` before deciding which branch to render. It renders the loading form when either condition is true:

- The component receives `loading: true`.
- An ancestor already provides a loading scope.

The loading branch wraps `HelpCenterCreateFormBody` in `AnnouncedLoadingScope` with the label `Loading the form` and the `contents` class. The body receives empty identity strings and no action bag. Its controls are therefore present for layout and loading rendering, but there is no usable submission action.

`AnnouncedLoadingScope` avoids duplicate status announcements when an outer loading scope already exists. It also keeps the loading status from changing the form's layout flow. The result is a single visual structure that transitions from loading controls to the loaded form without replacing the form with a separate skeleton tree.

## Support-System Availability

The parent passes `supportSystemDown` from `useTicketActions.onSupportSystemDown`. The value defaults to `false` in the form body. In the documented implementation, it is applied to the locally owned Subject input, preventing new subject edits while the support system is unavailable.

The broader action and contact-form integration remains owned by the parent and shared form implementation. Help Center Create Form does not probe backend health or implement an availability retry policy.

## Error And Retry Semantics

| Condition | Local behavior | Draft behavior |
| --- | --- | --- |
| Subject is empty or whitespace | Set `Subject is required`; throw `SUBJECT_REQUIRED`. | Preserve message and other form values. |
| Submit action is unavailable | Throw `TICKET_FORM_LOADING`. | No normal submit is expected in this state. |
| `submitTicket` returns `false` | Clear no fields; throw `TICKET_SUBMIT_FAILED`. | Preserve the draft for retry. |
| `submitTicket` returns `true` | Clear the local Subject. | `ContactForm` completes its normal success path for the message and attachments. |

The component does not catch these errors itself. Throwing lets the shared `ContactForm` own the submit lifecycle while preventing a failed ticket attempt from erasing useful user input.

## Integration Boundary

Help Center Create Form depends on the following contracts:

- `ContactForm` provides shared field rendering, message validation, attachment collection, submit lifecycle, and reset behavior.
- `ContactField` and `Input` provide the Subject field primitives.
- `useHelpCenterFormLayout` supplies the layout selected by Help Center List.
- `AnnouncedLoadingScope` and `useLoadingScope` provide accessible, geometry-preserving loading behavior.
- `UseTicketActionsReturn.submitTicket` accepts the ticket subject, message content, and optional attachments and returns a `Promise<boolean>`.

The form produces one mutation request shape:

| Property | Source | Notes |
| --- | --- | --- |
| `subject` | Local Subject state | Trimmed before submission. |
| `content` | `ContactForm` `data.message` | The requester's message body. |
| `attachments` | `ContactForm` attachment argument | Omitted when there are no attachments. |

## Maintenance Guidance

When changing this module:

1. Keep Subject state local unless the shared contact schema is intentionally changed to include a subject.
2. Preserve the direct identity props from the parent; do not add a second identity-hook invocation to the form.
3. Preserve thrown-error behavior for validation and mutation failures so drafts remain retryable.
4. Keep ticket-specific presentation in this wrapper and shared field behavior in `ContactForm`.
5. Update the source-linked implementation documentation when the upstream `openframe-oss-lib` file changes.
6. Treat `200` as the current subject limit and update both product expectations and validation behavior if that limit changes.

## Related Documentation

- [Help Center List](help-center-list.md) — supplies identity, actions, layout context, and the authenticated Help Center surface.
- [Help Center Card](help-center-card.md) — displays submitted tickets and provides the post-submission ticket interaction surface.

# Rescued Form Hooks

## Overview

The Rescued Form Hooks module provides the React Hook Form adapter for OpenFrame's form-rescue capability. It connects a `react-hook-form` instance to the shared rescue runtime supplied by `@flamingo-stack/openframe-frontend-core`, allowing partially completed forms to be saved locally and remotely, restored when a visitor returns, and closed after a successful submission.

The adapter is implemented in the OpenFrame OSS Library and consumed by this repository's web application. Its source is [use-rescued-form.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-rescued-form.ts).

## Responsibilities

The module has four primary responsibilities:

- Adapt the minimum React Hook Form API needed by rescue: `watch`, `getValues`, and `setValue`.
- Track visible form fields as they change without overwriting values already entered by the visitor.
- Restore values from a resume link or the local draft store into the form.
- Expose submission and completion operations so the host form can associate a submit request with its rescue attempt and clear the attempt after success.

It does not submit the business form itself, define the server-side draft API, or decide how the host application displays validation errors. Those concerns remain with the form and the shared form-rescue implementation.

## Module Position

Rescued Form Hooks is a child of the frontend core hooks package. The application imports the adapter from the OpenFrame frontend core artifact, while the adapter delegates persistence and lifecycle behavior to the lower-level form-rescue hook and utilities.

```mermaid
flowchart LR
    App["Web Form"] --> Adapter["useRescuedForm"]
    Adapter --> RHF["React Hook Form"]
    Adapter --> RescueHook["useFormRescue"]
    RescueHook --> RescueUtils["Form Rescue Utilities"]
    RescueHook --> DraftStore["Local Draft Store"]
    RescueHook --> DraftEndpoint["Configured Draft Endpoint"]
    RescueHook --> Analytics["Form Rescue Events"]
```

The module is delivered through the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this repository, that artifact is consumed from the pinned package preview version recorded for the application.

## Public API

### `UseRescuedFormOptions<T>`

`UseRescuedFormOptions<T>` configures the adapter for a particular form.

| Property | Type | Description |
| --- | --- | --- |
| `rescue` | `FormRescueDefinition \| null` | Stable form definition. Passing `null` disables rescue. |
| `fields` | `readonly string[]` | Visible field names, using the names under which rescue stores values. Hidden fields are excluded from tracking and restoration. |
| `getSignals` | `() => Record<string, string \| number>` | Optional provider for humanity or bot-gate signals. The values are included with draft saves and should match the signals used by submission. |
| `fieldPath` | `(name: string) => Path<T>` | Optional mapping from a rescued field name to its nested React Hook Form path. Without it, the field name itself is used as the path. |

The generic `T` is the React Hook Form field-value type. It allows the adapter to preserve type-safe paths when restoring values into flat or nested forms.

### `useRescuedForm`

```typescript
function useRescuedForm<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, 'watch' | 'getValues' | 'setValue'>,
  options: UseRescuedFormOptions<T>,
): FormRescueHandle
```

The hook returns a `FormRescueHandle` with three operations:

| Operation | Purpose |
| --- | --- |
| `track(values, lastField?)` | Reports the current visible values and optionally the field most recently edited. The adapter normally calls this through the form watcher. |
| `submitFields()` | Returns rescue metadata to spread into the host form's submit payload. |
| `complete()` | Closes the current rescue attempt after the business submission succeeds and resets the adapter for a later submission on the same page. |

### `FormRescueDefinition`

The rescue definition comes from the shared form-rescue utility. It contains:

- `id`: a stable lower-snake-case wire identifier stored with the draft.
- `label`: the human-readable form label used by rescue alerts or operational messaging.

A missing definition or a definition with no configured runtime endpoint makes the corresponding rescue operation a no-op rather than preventing the form from rendering.

## Architecture And State Ownership

The adapter deliberately keeps ownership split between React Hook Form and the rescue runtime.

| Concern | Owner | Behavior |
| --- | --- | --- |
| Current editable form state | React Hook Form | The host form owns validation, rendering, and submission state. |
| Field observation | `useRescuedForm` | Subscribes to `watch` and converts changes into rescue updates. |
| Draft identity and lifecycle | `useFormRescue` | Creates attempt identifiers, tracks resume tokens, and marks completion. |
| Draft persistence | Form-rescue utilities and configured endpoint | Writes local drafts immediately and debounced remote progress. |
| Restoration | Adapter plus `useFormRescue` | The runtime obtains values; the adapter maps them into form paths. |
| Submission association | Host form plus `submitFields()` | The host includes rescue metadata in the business request. |

```mermaid
flowchart TD
    Definition["Form Rescue Definition"] --> Runtime["useFormRescue Runtime"]
    Form["React Hook Form Instance"] --> Adapter["useRescuedForm Adapter"]
    Adapter --> Runtime
    Runtime --> Attempt["Attempt And Resume State"]
    Runtime --> Local["Local Draft"]
    Runtime --> Remote["Remote Progress Save"]
    Adapter --> Restore["Restore Empty Fields"]
    Restore --> Form
    Form --> Submit["Business Submit"]
    Runtime --> Metadata["submitFields() Metadata"]
    Metadata --> Submit
    Submit --> Complete["complete() After Success"]
    Complete --> Runtime
```

## Initialization And Restoration

On mount, the underlying rescue hook performs restoration when a rescue definition has an identifier:

1. It checks the current URL for the configured rescue resume parameter.
2. If a valid resume token and draft endpoint are available, it requests the matching remote draft.
3. A valid matching remote draft takes precedence over the local draft on the device.
4. If the resume request fails, returns no matching form, or no usable token is present, the runtime falls back to the local draft.
5. The adapter receives restored values through `onRestore`.
6. For every configured field, the adapter maps the rescue name with `fieldPath` when supplied and fills the form only if the destination is empty.
7. Restored values are marked dirty through `setValue(..., { shouldDirty: true })`, so the form reflects that it contains populated values.

The non-overwrite rule is important: a value already entered by the visitor wins over a restored value. The adapter also ignores falsy restored values, so empty strings and other empty values do not replace an existing form value.

```mermaid
flowchart TD
    Mount["Form Mounts"] --> ResumeCheck["Resume Token Present?"]
    ResumeCheck -->|"Yes"| RemoteRead["Read Remote Draft"]
    ResumeCheck -->|"No"| LocalRead["Read Local Draft"]
    RemoteRead --> Match["Draft Matches Form?"]
    Match -->|"Yes"| RemoteValues["Use Remote Values"]
    Match -->|"No"| LocalRead
    RemoteRead -->|"Request Fails"| LocalRead
    LocalRead --> Values["Candidate Values"]
    RemoteValues --> Values
    Values --> Empty["Destination Field Empty?"]
    Empty -->|"Yes"| SetValue["setValue With Dirty Flag"]
    Empty -->|"No"| Keep["Keep Visitor Value"]
```

## Change Tracking And Persistence

The adapter installs a React Hook Form `watch` subscription in an effect. Each form change is handled as follows:

1. React Hook Form supplies the current values and the changed field name.
2. `flattenOneLevel` removes one object nesting level. For example, `{ formFields: { company } }` becomes `{ company }`. Arrays remain intact and are not flattened.
3. The adapter passes the flattened values and the final segment of the changed field path to `handle.track`.
4. The rescue runtime filters the values to the configured visible fields.
5. If at least one visible field is filled, it sanitizes the values, calculates completion, and records the last field.
6. The runtime writes a local draft immediately and schedules a debounced remote save.
7. The save includes the attempt identifier, form identifier, filled-field list, completion percentage, source path, UTM information, an existing resume token when applicable, and optional humanity signals.

The watch subscription is cleaned up when the component unmounts. The adapter's effect depends on `watch` and the returned handle, so it does not leave an active subscription behind.

```mermaid
sequenceDiagram
    participant Visitor
    participant Form as React Hook Form
    participant Adapter as useRescuedForm
    participant Runtime as useFormRescue
    participant Storage as Draft Storage
    participant Endpoint as Draft Endpoint
    Visitor->>Form: Edit visible field
    Form->>Adapter: watch values and changed name
    Adapter->>Adapter: Flatten one nested level
    Adapter->>Runtime: track visible values and last field
    Runtime->>Storage: Write local draft
    Runtime->>Runtime: Debounce remote save
    Runtime->>Endpoint: Save progress with signals
```

### Debouncing And Page Exit

Remote progress is debounced by the shared rescue runtime. If the visitor hides or leaves the page, the runtime attempts a keepalive save immediately, provided that the form has started, is not complete, and has unsaved progress. It also records an abandonment event for the current attempt.

A failed asynchronous save is intentionally non-blocking. The next tracked change can retry the save, and a failure does not interrupt the visitor's form interaction.

## Submission Lifecycle

The adapter does not call the business form's submit function. The host must explicitly use the returned metadata and complete the attempt only after successful submission.

```typescript
const rescue = useRescuedForm(form, {
  rescue: RESCUE_FORMS.contact,
  fields: ['name', 'email', 'message'],
  getSignals: readHumanitySignals,
});

const onSubmit = async (data: ContactFormValues) => {
  const response = await submitContact({
    ...data,
    ...readHumanitySignals(),
    ...rescue.submitFields(),
  });

  if (response.ok) {
    rescue.complete();
  }
};
```

The expected lifecycle is:

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Tracking: Visitor fills a visible field
    Tracking --> Tracking: More edits
    Tracking --> Submitted: Host includes submitFields()
    Submitted --> Completed: Business submit succeeds
    Submitted --> Tracking: Business submit fails
    Tracking --> Abandoned: Page becomes hidden
    Abandoned --> Tracking: Visitor returns and edits
    Completed --> Idle: complete() resets attempt
```

`submitFields()` returns an attempt field and, when the form was restored through a resume link, a resume field. The host should spread these fields into the request body sent to the business submission endpoint. Calling `complete()` then clears the local rescue draft through the shared completion utility, cancels pending saves, and resets attempt, token, progress, and lead-capture state so a second submission from the same page starts a fresh attempt.

## Nested Form Values

The adapter supports a common form shape in which rescue names are flat but React Hook Form values are nested:

```typescript
const form = useForm<Values>({
  defaultValues: {
    formFields: {
      company: '',
    },
  },
});

const rescue = useRescuedForm(form, {
  rescue: RESCUE_FORMS.company,
  fields: ['company'],
  fieldPath: name => `formFields.${name}` as Path<Values>,
});
```

Tracking uses one-level flattening so nested answers are available to the rescue runtime under their stored names. Restoration uses `fieldPath` in the opposite direction. This keeps the persistence contract independent of the form's internal nesting.

The flattening behavior is intentionally limited:

- Plain objects are merged one level deep.
- Arrays are treated as values and remain unchanged.
- Deeper nesting is not recursively flattened.
- Restoration is field-by-field and uses the explicit path mapper when the form requires one.

## Safety And Data Boundaries

The module restricts rescue data to the configured `fields` list. This means hidden or unrelated form values are not included in draft tracking. The shared runtime sanitizes rescue values before storing or sending them, and the optional `getSignals` callback supplies the same bot-gate context expected by the final submission.

Consumers should therefore:

- List only visitor-visible fields in `fields`.
- Use stable rescue definitions rather than changing the form identifier between renders or releases.
- Return current humanity signals from `getSignals` instead of caching stale values.
- Include `submitFields()` in the actual business request.
- Call `complete()` only after the server confirms successful submission.
- Avoid using the adapter for non-React-Hook-Form forms; those forms should use the lower-level `useFormRescue` hook directly.

## Failure Behavior

| Situation | Result |
| --- | --- |
| `rescue` is `null` | Tracking, restoration, and completion become inactive for this form. |
| No configured draft endpoint | Local behavior can still apply, but remote draft operations are skipped. |
| Remote restoration fails | The runtime falls back to the local draft. |
| Remote draft belongs to another form | It is rejected and local restoration is attempted. |
| A destination already contains a value | The adapter preserves the visitor's value. |
| A remote save fails | The error is swallowed; later changes can retry. |
| Form has no filled visible fields | No rescue progress is recorded or persisted. |
| Form submission fails | The attempt remains active so later edits can continue rescue tracking. |
| `complete()` is called after success | Pending saves are canceled, the draft is completed, and a fresh attempt is prepared. |

## Integration Checklist

1. Create or select a stable `FormRescueDefinition` for the form.
2. Pass the React Hook Form instance with `watch`, `getValues`, and `setValue`.
3. List only visible, rescue-eligible field names in `fields`.
4. Add `fieldPath` when stored names and React Hook Form paths differ.
5. Provide `getSignals` when the form's bot gate requires humanity signals.
6. Spread `rescue.submitFields()` into the business submission payload.
7. Call `rescue.complete()` only after successful submission.
8. Verify that unmounting the form removes the watcher and that page-hide behavior is acceptable for the hosting page.

## Related Implementation Sources

- [use-rescued-form.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-rescued-form.ts)
- [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

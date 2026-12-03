# Hooks Use Rescued Form

The Hooks Use Rescued Form module provides a single React hook for adding draft recovery, resume links, and abandonment tracking to any `react-hook-form` form. It is implemented in the OpenFrame frontend core library and consumed by applications through `@flamingo-stack/openframe-frontend-core`.

The hook coordinates form observation, safe restoration, draft persistence, submission metadata, and successful-submission cleanup without requiring each form to repeat the rescue lifecycle.

## Purpose and Scope

Hooks Use Rescued Form adapts a `react-hook-form` instance to the lower-level form-rescue engine. It provides the integration layer that:

- Observes changes through `watch`.
- Flattens one level of nested form values for the rescue engine.
- Restores saved values through `setValue`.
- Maps rescue field names to nested form paths when necessary.
- Avoids overwriting values already entered by the visitor.
- Returns rescue metadata for the submit request.
- Exposes cleanup after a successful submit.

The lower-level `useFormRescue` hook owns persistence, resume-token handling, local drafts, debouncing, page-hide saves, analytics events, and attempt state. Hooks Use Rescued Form supplies the `react-hook-form` adapter for that engine.

## Source and Ownership

The module is supplied by the OpenFrame frontend core library rather than defined directly in this repository. The pinned source file is:

[View the Hooks Use Rescued Form source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-rescued-form.ts)

## Architecture Overview

```mermaid
flowchart TD
    Form["React Hook Form"] --> Adapter["useRescuedForm"]
    Adapter --> Engine["useFormRescue"]
    Adapter --> Restore["setValue restoration"]
    Engine --> Local["Local draft storage"]
    Engine --> Api["Form draft endpoint"]
    Engine --> Events["Rescue analytics events"]
    Engine --> Submit["submitFields and complete"]
```

The adapter accepts only the `react-hook-form` methods required for rescue: `watch`, `getValues`, and `setValue`. This keeps the hook usable with a complete `UseFormReturn` object or with a deliberately narrowed form interface.

## Core Components

### UseRescuedFormOptions

`UseRescuedFormOptions<T>` configures rescue for a form.

| Option | Type | Description |
| --- | --- | --- |
| `rescue` | `FormRescueDefinition \| null` | Stable form identity and display label. Passing `null` disables rescue. |
| `fields` | `readonly string[]` | Visitor-visible field names stored in a draft. Hidden fields are excluded. |
| `getSignals` | `() => Record<string, string \| number>` | Optional humanity signals included with draft saves and submission data. |
| `fieldPath` | `(name: string) => Path<T>` | Optional mapping from a rescue field name to a nested form path. |

The generic `T` is the form's `react-hook-form` field-value type. `fieldPath` is useful when the draft stores `company` but the form value is located at `formFields.company`.

### useRescuedForm

The hook signature is conceptually:

```typescript
function useRescuedForm<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, 'watch' | 'getValues' | 'setValue'>,
  options: UseRescuedFormOptions<T>,
): FormRescueHandle
```

It returns a `FormRescueHandle` with three operations:

| Operation | Purpose |
| --- | --- |
| `track(values, lastField?)` | Reports current visible values to the rescue engine. The adapter invokes this automatically from the form watch subscription. |
| `submitFields()` | Returns attempt and, when applicable, resume metadata to spread into the submit body. |
| `complete()` | Clears the completed attempt and local draft after a successful submit. |

## Form Identity and Definitions

Rescue definitions are created with `defineRescueForm`. A definition contains:

- `id`: a stable lower snake case wire identifier stored on every draft.
- `label`: the human-readable form name used by rescue alerts.

The shared `RESCUE_FORMS` registry currently defines these supported identities:

| Registry entry | Identifier | Label |
| --- | --- | --- |
| `contact` | `contact` | Contact form |
| `caseStudyPitch` | `case_study_pitch` | Case study pitch |
| `dataRoomRequest` | `data_room_request` | Data room request |
| `trustCenterRequest` | `trust_center_request` | Trust Center document request |
| `meetingBooking` | `meeting_booking` | Meeting booking |
| `waitlist` | `waitlist` | Waitlist |

`defineRescueForm` validates the identifier, freezes new definitions, and rejects conflicting redefinitions of an existing identifier. Applications should reuse a registry definition instead of creating a second definition with the same identifier.

## Change Tracking and Persistence Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Form as React Hook Form
    participant Hook as useRescuedForm
    participant Engine as useFormRescue
    participant Store as Local Draft
    participant Api as Draft Endpoint

    Visitor->>Form: Edit a visible field
    Form-->>Hook: watch values and field name
    Hook->>Hook: Flatten one nested level
    Hook->>Engine: track visible values and last field
    Engine->>Store: Write sanitized draft
    Engine-->>Api: Debounced draft save
    Visitor->>Form: Hide or leave the page
    Form-->>Engine: Page visibility event
    Engine-->>Api: Keepalive final save
```

The adapter registers a `watch` subscription in an effect. For each change it passes the flattened values and the final segment of the changed field name to `handle.track`. The subscription is removed when the component unmounts.

The engine ignores empty forms, sanitizes rescue values, records filled fields and completion percentage, writes a local draft, and schedules a debounced remote save. When the document is hidden or the page is unloaded, the engine attempts a keepalive save.

## Nested Values and Restoration

### Flattening

The adapter's `flattenOneLevel` helper converts one level of object nesting into rescue field names:

```typescript
const values = {
  formFields: { company: 'Example MSP' },
  email: 'operator@example.test',
};

// Values passed to the rescue engine
const rescueValues = {
  company: 'Example MSP',
  email: 'operator@example.test',
};
```

Arrays remain top-level values. Only non-array objects are flattened, and the helper is intentionally limited to one level.

### Restoration Rules

On mount, the underlying engine tries a valid resume link first and falls back to the device-local draft. Restored values are passed to the adapter's `onRestore` callback.

For each configured field, Hooks Use Rescued Form:

1. Looks up the saved value by rescue field name.
2. Skips falsy saved values.
3. Resolves the destination with `fieldPath`, or uses the field name directly.
4. Reads the current form value with `getValues`.
5. Calls `setValue` only when the destination is empty.
6. Marks the restored field dirty with `shouldDirty: true`.

This preserves visitor input if the form has already been populated by another source or by an earlier interaction.

## Resume and Submission Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Started: First non-empty field
    Started --> Drafted: Debounced change
    Drafted --> Drafted: More edits
    Drafted --> Resumed: Resume link or local draft
    Started --> Abandoned: Page hidden or left
    Drafted --> Abandoned: Page hidden or left
    Started --> Submitted: Submit request includes metadata
    Drafted --> Submitted: Submit request includes metadata
    Resumed --> Submitted: Successful submit
    Submitted --> Empty: complete()
    Abandoned --> [*]
```

A host form should include rescue metadata in the request body and call `complete()` only after the host confirms a successful submission. Calling `complete()` too early can clear the local draft before the submission has actually succeeded.

## Integration Pattern

A typical integration creates the hook beside the form and spreads `submitFields()` into the request payload:

```typescript
const rescue = useRescuedForm(form, {
  rescue: RESCUE_FORMS.contact,
  fields: ['name', 'email', 'company', 'message'],
  getSignals: readHumanitySignals,
});

const onSubmit = async (data: ContactValues) => {
  const response = await submitContact({
    ...data,
    ...readHumanitySignals(),
    ...rescue.submitFields(),
  });

  if (response.ok) rescue.complete();
};
```

For nested values, keep the draft field names stable and map them to form paths:

```typescript
const rescue = useRescuedForm(form, {
  rescue: RESCUE_FORMS.contact,
  fields: ['company', 'email'],
  fieldPath: name => (name === 'company' ? 'formFields.company' : name),
});
```

The actual submit endpoint and response type remain application concerns. Hooks Use Rescued Form only provides the rescue metadata and lifecycle behavior.

## Humanity Signals

`getSignals` is optional, but it should be supplied when the form's submit path uses humanity or bot-detection signals. The same signal source should be used for draft saves and final submission so the draft endpoint applies the same gate as the submit endpoint.

The engine obtains signals when it sends a draft. The host should also spread the signals into the final request, as shown in the integration example. The hook does not generate, validate, or interpret the signal values.

## Disabled Rescue

Passing `rescue: null` turns rescue off while leaving the form integration safe to render. In this mode the engine returns an inert handle; change tracking and restoration do not create drafts, and `submitFields()` contributes no rescue fields.

This is useful when a form is conditionally unavailable for rescue or when an application wants to keep one rendering path for rescued and non-rescued forms.

## Operational Considerations

- **Stable identifiers:** Treat a rescue form identifier as a wire-level contract. Changing it starts a separate draft namespace.
- **Visible fields only:** Include only fields the visitor can meaningfully edit. Hidden or derived values should not be placed in `fields`.
- **Privacy:** The rescue engine sanitizes values before persistence, but form authors remain responsible for selecting appropriate fields.
- **Successful submission:** Call `complete()` after confirmed success to remove the local draft and reset the attempt state.
- **Repeated submissions:** Completion resets the attempt references so a second submission from the same page starts a fresh attempt.
- **Non-React forms:** Forms that do not use `react-hook-form` should use the lower-level `useFormRescue` hook directly.
- **Nested structures:** The adapter intentionally flattens only one object level. More complex transformations should be handled by the form integration or by using the lower-level hook.

## Dependency Relationships

```mermaid
flowchart LR
    App["Application Form"] --> Package["OpenFrame Frontend Core"]
    Package --> Adapter["useRescuedForm"]
    Adapter --> Hook["useFormRescue"]
    Hook --> Definitions["form-rescue definitions"]
    Hook --> Runtime["Endpoints Runtime"]
    Hook --> Storage["Local Storage and Draft API"]
```

The module depends on the following library-level contracts:

- `react-hook-form` supplies `FieldValues`, `Path`, `PathValue`, `UseFormReturn`, and the runtime form methods.
- `useFormRescue` supplies the rescue lifecycle and returns `FormRescueHandle`.
- `FormRescueDefinition` and `RESCUE_FORMS` identify the form.
- The form-rescue utility types describe draft progress, save requests, and resume responses.
- The endpoints runtime supplies the configured form-draft URL to the lower-level engine.

## Troubleshooting

### Drafts Do Not Save

Check that `rescue` is not `null`, the configured definition has an identifier, and at least one configured field becomes non-empty. Also verify that the application runtime provides the form-draft endpoint.

### Restored Values Replace User Input

The adapter is designed not to overwrite truthy current values. Check the `fieldPath` mapping and ensure it returns the actual `react-hook-form` path for each nested field.

### Submit Creates an Unlinked Draft

Ensure the final request spreads the result of `rescue.submitFields()`. The rescue engine can track a draft, but the host submit must send the attempt metadata that associates the submission with that draft.

### A Successful Form Reappears on Reload

Call `rescue.complete()` only after the submit operation succeeds. This clears the local draft and resets the attempt; omitting it leaves the draft available for restoration.

## Summary

Hooks Use Rescued Form is a thin but important integration boundary. It translates `react-hook-form` change and value APIs into the shared OpenFrame form-rescue lifecycle, while the lower-level engine handles persistence and recovery policy. Use a stable rescue definition, list only visible fields, map nested paths explicitly, include `submitFields()` in the final payload, and call `complete()` after confirmed success.

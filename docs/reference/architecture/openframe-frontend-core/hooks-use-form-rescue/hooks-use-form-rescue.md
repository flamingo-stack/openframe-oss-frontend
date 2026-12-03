# Hooks Use Form Rescue

The Hooks Use Form Rescue module provides a resilient draft-saving lifecycle for public forms. It records meaningful visitor progress locally and, when the host application supplies a draft endpoint, remotely. It can restore a visitor's values from a resume link or a recent local draft, adds attempt metadata to a successful submission, and clears rescue state after completion.

The module is implemented in the shared OpenFrame frontend library and consumed by this repository's web application. The source file is [`use-form-rescue.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-form-rescue.ts).

## Purpose and Scope

Hooks Use Form Rescue addresses the gap between a visitor beginning a form and submitting it. A form can be abandoned because of navigation, a closed tab, a temporary interruption, or a multi-step flow that unmounts the form before the final submission. The module preserves enough sanitized information to support follow-up and restoration without becoming part of the form's blocking submission path.

Its responsibilities are:

- Identify a form and a visitor's current attempt.
- Track only visible, configured fields.
- Sanitize values before local persistence or network transmission.
- Debounce remote draft saves.
- Make a final best-effort save when the page is hidden or unloaded.
- Restore a remote draft from a valid resume token, with local fallback.
- Expose attempt and resume metadata for the host's submit body.
- Clear local state and record completion after a successful submit.
- Emit analytics events without allowing analytics failures to affect the form.

It does not validate the complete form, submit the form, or guarantee delivery of a draft. All persistence is intentionally best effort.

## Architecture Overview

Hooks Use Form Rescue is a client-side orchestration layer around the form-rescue utility contract, the endpoint runtime, browser storage, and the host form.

```mermaid
flowchart LR
    Form["Public Form"] --> Hook["useFormRescue"]
    Hook --> Utility["Form Rescue Utilities"]
    Hook --> Runtime["Endpoints Runtime"]
    Runtime --> Drafts["Host Draft Endpoint"]
    Hook --> Storage["Browser Local Storage"]
    Hook --> Analytics["Optional PostHog Capture"]
    Form --> Submit["Host Submit Handler"]
    Hook --> Submit
```

The hook is defined in `openframe-frontend-core`, while the application supplies the form definition, visible field list, restore callback, humanity signals, and endpoint runtime configuration. The endpoint runtime is optional; without a draft URL, local rescue remains available.

## Core API

### `UseFormRescueOptions`

The hook accepts the following options:

| Option | Type | Description |
| --- | --- | --- |
| `form` | `FormRescueDefinition \| null` | Stable form identity and display label. `null` disables rescue. |
| `fieldNames` | `readonly string[]` | Every visible field that may be tracked. Hidden fields are not sent by the hook. |
| `onRestore` | `(values: Record<string, string>) => void` | Optional callback invoked once when a remote or local draft is restored. |
| `getSignals` | `() => Record<string, string \| number>` | Optional humanity signals added to remote draft requests. |

A form definition contains a stable lower-snake-case `id` and a human-readable `label`. The `id` is used in local-storage keys and remote draft payloads.

### `FormRescueHandle`

The returned handle contains three operations:

| Operation | Purpose |
| --- | --- |
| `track(values, lastField?)` | Records the current visible values after a change and schedules persistence. |
| `submitFields()` | Returns attempt and, when applicable, resume fields to merge into the submit body. |
| `complete()` | Marks the attempt submitted, clears local state, and resets the hook for a later submission. |

The returned object is memoized from these callbacks, so consumers can retain it without creating a new handle on every render.

## Form Rescue Utility Contract

Hooks Use Form Rescue relies on shared utility definitions from `utils/form-rescue`. The utility layer supplies the wire types and normalization rules used by the hook.

### Draft Progress

A `FormDraftProgress` value contains:

- `values`: sanitized string values.
- `fields_filled`: the filled, eligible field names.
- `last_field`: the sanitized name of the field most recently edited, or `null`.
- `completion_pct`: a bounded percentage derived from filled fields and configured field count.

A `FormDraftSaveRequest` extends that progress with:

- `attempt_id`: the idempotency key for one form attempt.
- `form_id`: the stable rescue form identifier.
- `source_path`: the current browser path.
- `utm`: optional campaign attribution values read from the URL.
- `resume_token`: optional token that tells the host to update the original draft after a return visit.

A resume response contains `form_id` and a string-valued `values` object. The hook accepts the response only when its form identity matches the mounted form.

### Filtering and Sanitization

`track` first projects the caller's values onto `fieldNames`. The utility functions then determine which fields are filled and sanitize supported rescue values. This provides two protections:

1. Fields not visible to the visitor cannot be transmitted through this hook.
2. Unsupported, empty, non-string, excluded, or oversized values do not enter the rescue payload.

The utility layer also limits the number of reported filled fields and bounds completion to a percentage from zero through one hundred. Field names such as the last edited field are sanitized before analytics and persistence.

## State and Persistence Model

The hook keeps transient orchestration state in refs so tracking does not require a render for every keystroke. The important state is:

- `attemptIdRef`: lazily created identifier for the current attempt.
- `resumeTokenRef`: token from a successful remote restore.
- `latestRef`: most recent sanitized progress snapshot.
- `dirtyRef`: indicates that the latest snapshot needs persistence.
- `startedRef`: indicates that the visitor has filled at least one eligible field.
- `leadCapturedRef`: prevents duplicate lead-captured events for one attempt.
- `completedRef`: prevents late saves after successful submission.
- `timerRef`: debounced remote-save timer.

Local drafts are stored under the `form-rescue:v1:` prefix followed by the form identifier. A local draft contains an attempt ID, sanitized values, and a save timestamp. Local drafts older than seven days are ignored. Storage exceptions are swallowed, so blocked or full browser storage does not break the form or prevent remote rescue.

```mermaid
flowchart TD
    Change["Form value changes"] --> Visible["Select configured visible fields"]
    Visible --> Filled["Find filled rescue fields"]
    Filled --> Empty{{"Any eligible value?"}}
    Empty -->|"No"| Ignore["Ignore change"]
    Empty -->|"Yes"| Clean["Sanitize values and metadata"]
    Clean --> Local["Write local draft"]
    Clean --> Dirty["Mark progress dirty"]
    Dirty --> Debounce["Schedule debounced remote save"]
    Debounce --> Save["Send draft when timer fires"]
```

## Restore Behavior

Restore runs once after mount for an enabled form:

1. Read the resume parameter from the current URL.
2. If the token is valid and a draft endpoint exists, request the remote draft.
3. Accept the response only when `data.form_id` matches the current form.
4. Restore sanitized remote values and retain the resume token for subsequent saves and submission metadata.
5. If the remote response is missing, mismatched, or fails, restore the device-local draft instead.
6. If there is no usable resume token or no remote endpoint, restore the local draft directly.

A resume link has precedence over local state, but a failed or mismatched remote restore does not discard a valid local draft.

```mermaid
flowchart TD
    Mount["Hook mounts"] --> Token["Read resume token"]
    Token --> RemoteCheck{{"Valid token and draft URL?"}}
    RemoteCheck -->|"Yes"| Fetch["Fetch remote draft"]
    Fetch --> Match{{"Response matches form?"}}
    Match -->|"Yes"| RestoreRemote["Sanitize and restore remote values"]
    Match -->|"No"| RestoreLocal["Restore recent local draft"]
    Fetch -->|"Request fails"| RestoreLocal
    RemoteCheck -->|"No"| RestoreLocal
    RestoreRemote --> Ready["Form is ready"]
    RestoreLocal --> Ready
```

The restore callback is optional. Applications that provide it should merge the returned values into their form state without bypassing their normal field registration or validation behavior.

## Tracking and Save Lifecycle

### Starting an Attempt

The first change that produces at least one filled eligible field starts the attempt and emits the `started` rescue event. The attempt ID is generated lazily with the shared random ID helper and remains stable until completion.

When the sanitized `email` value is recognized as a rescue email, the hook emits `leadCaptured` once. An email is not required for progress tracking; it only controls this additional event.

### Debounced Saves

Each accepted change updates the latest progress snapshot, writes a local draft, marks the snapshot dirty, and resets the debounce timer. When the timer expires, the hook sends a `POST` request to `EndpointsRuntime.formDraftsUrl` if that URL is available.

The request includes:

- Attempt and form identifiers.
- Sanitized values and progress metadata.
- The current pathname as `source_path`.
- Selected `utm_*` parameters, each truncated by the utility contract.
- The resume token when the form was restored remotely.
- Current humanity signals, when supplied.

The request uses `contentFetch`, which delegates to the normal fetch implementation unless an embed authentication adapter is active. Network failures are ignored and the dirty state can be retried by a later change.

### Hidden-Page Save

The hook listens for both `visibilitychange` and `pagehide`. When the document becomes hidden or the page is being unloaded, it clears the pending debounce timer and performs one final best-effort request with `keepalive` enabled. It then records the `abandoned` event for an attempt that had started but was not completed.

This handler does not run for an already completed attempt and does not treat a form with no filled field as started.

## Submission and Completion

The host form should spread `submitFields()` into its successful-submission request. The returned object contains the current attempt field and, after remote restoration, the resume field.

```typescript
const rescue = useFormRescue({
  form: RESCUE_FORMS.waitlist,
  fieldNames,
  onRestore: values => form.reset(values),
  getSignals: () => humanitySignals,
});

function onChange(values: Record<string, unknown>, changedField: string) {
  rescue.track(values, changedField);
}

async function onSubmit(data: Record<string, unknown>) {
  await submit({ ...data, ...rescue.submitFields() });
  rescue.complete();
}
```

`complete()` cancels a pending timer, records a submitted event, clears the local draft, and resets attempt, resume, progress, and lead-capture state. Resetting the attempt allows a second submission from the same mounted page to receive a fresh attempt ID.

For flows in which the form unmounts before the host receives the successful-submit result, `completeFormRescue(form, attemptId?)` provides the equivalent completion operation. It reads the local attempt when no valid attempt ID is supplied, captures submission, and clears local state.

Completion is intentionally separate from `track`: the host must call it only after the business submission succeeds. Calling it before success would discard the local recovery draft.

## Analytics Events

Analytics is optional. `captureFormRescueEvent` safely calls the browser's PostHog instance when available and swallows all errors. The hook emits these lifecycle events:

| Event | When it is emitted | Typical properties |
| --- | --- | --- |
| `started` | First meaningful eligible field is filled. | `form_id`, `attempt_id` |
| `leadCaptured` | A valid rescue email is observed for the first time in an attempt. | `form_id`, `attempt_id` |
| `progress` | A remote-save operation is initiated. | `form_id`, `attempt_id`, filled fields, last field, completion percentage |
| `resumed` | A matching remote resume response is restored. | `form_id`, `attempt_id` |
| `abandoned` | The started form is hidden or unloaded before completion. | `form_id`, `attempt_id`, last field, completion percentage |
| `submitted` | `complete()` or `completeFormRescue()` closes the attempt. | `form_id`, `attempt_id` |

Analytics must be treated as observability only. No event is required for a successful form submission to proceed.

## Process Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Form
    participant Rescue
    participant Browser
    participant Host
    Visitor->>Form: Edit visible field
    Form->>Rescue: track(values, lastField)
    Rescue->>Browser: Store sanitized local draft
    Rescue-->>Host: Debounced POST draft
    Visitor->>Form: Submit form
    Form->>Rescue: submitFields()
    Form->>Host: Submit data and rescue metadata
    Host-->>Form: Successful response
    Form->>Rescue: complete()
    Rescue->>Browser: Remove local draft
```

## Integration Guidance

### Configure the Form Identity

Use one stable `FormRescueDefinition` per public form. Do not derive the ID from a transient component instance or localized label. The same ID must be available to the host's draft service and the frontend build.

### Pass Visible Fields Explicitly

Build `fieldNames` from the fields the visitor can actually see. Do not pass an unrestricted object-key list. The hook uses this list as a privacy boundary before sanitization.

### Track After Meaningful Changes

Call `track` after the form state reflects the change. Passing `lastField` improves progress analytics, but it may be omitted. Empty changes do not start an attempt or schedule a save.

### Preserve Humanity Signals

When the form already uses humanity or bot-detection signals, return the same signal set from `getSignals`. The hook adds those values only to draft requests; the host remains responsible for applying its normal validation to final submissions.

### Do Not Await Rescue Operations

`track`, `submitFields`, and `complete` are synchronous from the consumer's perspective. Remote saves are fire-and-forget. The submit handler should await the actual business submission, then call `complete()` after success.

## Failure and Edge-Case Behavior

| Condition | Behavior |
| --- | --- |
| `form` is `null` | Rescue is disabled; tracking, submit fields, and completion are no-ops. |
| No `formDraftsUrl` | Local drafts and analytics continue; remote saving and remote restore are skipped. |
| Browser storage is blocked or full | Local operation is ignored; remote saving can still work. |
| Remote save fails | The error is swallowed; a later change can trigger another save. |
| Resume response has another form ID | It is rejected and local restore is attempted. |
| Resume request fails | Local restore is attempted. |
| Draft is older than seven days | It is ignored. |
| Form completes while a timer is pending | The timer is cleared and late saves are prevented. |
| Analytics is unavailable | No analytics call is made and form behavior is unchanged. |
| Page hides before any meaningful input | No abandoned event or draft save is produced. |

## Security and Privacy Considerations

Hooks Use Form Rescue is designed to minimize accidental data collection:

- Only configured visible fields are projected into rescue state.
- The utility sanitizer decides which field names and string values are eligible.
- Values are trimmed and length-limited before persistence.
- Hidden fields are not listed or transmitted by the hook.
- The host's humanity signals are sent only when the application explicitly supplies them.
- Local drafts are scoped by form ID and expire after seven days.
- Endpoint authentication follows the host's normal content-fetch and embed-auth configuration.

The rescue endpoint must enforce its own authorization, validation, retention, and access controls. A frontend hook cannot make a public endpoint private.

## Testing and Maintenance Checklist

When changing Hooks Use Form Rescue, verify the following scenarios:

- A null form produces no local, remote, or analytics side effects.
- A first filled field starts exactly one attempt.
- Only visible and eligible fields are persisted.
- Values and last-field names are sanitized before use.
- Repeated changes reset the debounce timer.
- A hidden page sends the latest dirty progress with keepalive enabled.
- A valid matching resume response wins over local state.
- A mismatched or failed resume response falls back to local state.
- `submitFields()` preserves the attempt and resume metadata.
- Successful completion clears local state and prevents late saves.
- A second submission receives a new attempt ID.
- Storage, network, and analytics failures do not block form submission.

For endpoint changes, keep the request and response shapes aligned with the shared `FormDraftSaveRequest` and `FormDraftResumeResponse` contracts. For changes to eligible fields or sanitization, update the utility contract and the host draft service together rather than duplicating filtering logic in the hook.

## Related Implementation Boundaries

Hooks Use Form Rescue intentionally delegates responsibilities:

- The shared form-rescue utility defines eligible fields, sanitization, validation helpers, event names, and wire types.
- The endpoints runtime provides the optional draft URL.
- The content-fetch utility selects ordinary or embed-authenticated transport.
- The host form owns field state, validation, final submission, and restoration into its form library.
- The host draft service owns server-side storage, resume-token issuance, authorization, and follow-up behavior.

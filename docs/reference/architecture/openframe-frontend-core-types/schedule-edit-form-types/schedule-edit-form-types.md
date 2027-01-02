# Schedule Edit Form Types

The Schedule Edit Form Types module defines the public options contract for the schedule editing form hook and documents the form workflow that consumes it. Its central contract is `UseEditScheduleFormOptions`, which selects create or update behavior through a nullable schedule identifier.

The implementation lives in [`use-edit-schedule-form.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/hooks/use-edit-schedule-form.ts) in the OpenFrame OSS Frontend repository.

## Purpose and Scope

The Schedule Edit Form Types module supports the create and edit screens for script schedules. It provides the input boundary for the `useEditScheduleForm` hook and coordinates:

- React Hook Form state and Zod validation.
- Create and update Relay mutations.
- Conversion of date, time, recurrence, and reconnect-window values into API payloads.
- Translation of script ordering, platform selections, and custom script parameters.
- Validation feedback, toast notifications, and navigation after save.
- A shared return shape for form methods, save state, error visibility, and back navigation.

Despite its name, the module contains one exported type-level contract in the supplied source: `UseEditScheduleFormOptions`. The operational behavior is implemented by the hook that consumes that contract.

## Contract

### `UseEditScheduleFormOptions`

```typescript
interface UseEditScheduleFormOptions {
  /** `null` on the create page — which is also what picks create over update. */
  scheduleId: string | null;
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `scheduleId` | `string \| null` | Identifies the schedule being edited. `null` selects the create path. A non-null value selects the update path. |

The nullable identifier is deliberately both a route-context value and a mode selector. Consumers should pass `null` for a new schedule and the persisted schedule identifier for an existing schedule. The hook derives `isEditMode` with a boolean conversion, so an empty string is not a valid substitute for `null` or a real identifier.

## Returned Hook State

The hook returns the following values to its form page. These values are not part of `UseEditScheduleFormOptions`, but they define the integration surface for the form UI.

| Return value | Role |
| --- | --- |
| `methods` | React Hook Form methods for `EditScheduleFormData`, including registration, submission, reset, and field-state access. |
| `showErrors` | Indicates whether the user has attempted to save and validation errors should be displayed. |
| `handleSave` | Starts validation, submits valid data, or reports and focuses the first invalid field. |
| `isSaving` | True while either the create or update Relay mutation is in flight. |
| `isEditMode` | True when `scheduleId` is present. |
| `backFallback` | Existing-schedule detail route in edit mode, or the schedule list route in create mode. |

The page is expected to seed the initially empty form after the schedule record arrives. The hook intentionally keeps the form mounted from the first render rather than maintaining a separate skeleton copy.

## Architecture Overview

```mermaid
flowchart LR
    FormPage["Schedule form page"] --> Hook["useEditScheduleForm"]
    Hook --> Contract["UseEditScheduleFormOptions"]
    Hook --> FormState["React Hook Form state"]
    Hook --> Validation["Zod schema validation"]
    Hook --> Payload["Schedule mutation payload"]
    Payload --> Create["Create schedule mutation"]
    Payload --> Update["Update schedule mutation"]
    Create --> Assignment["Device assignment route"]
    Update --> Details["Schedule details route"]
    Validation --> Feedback["Toast and invalid-field feedback"]
```

The hook is an application-layer adapter. It combines the form model with shared frontend-core helpers, local schedule utilities, Relay mutations, and application navigation. The type contract itself does not perform validation or persistence; it tells the hook which persisted record, if any, is being edited.

## Create and Update Selection

The mode decision occurs before submission:

```mermaid
flowchart TD
    Start["Receive scheduleId"] --> HasId{{"scheduleId is present?"}}
    HasId -->|"No"| CreateMode["Create mode"]
    HasId -->|"Yes"| EditMode["Edit mode"]
    CreateMode --> CreateMutation["Commit create mutation"]
    EditMode --> UpdateMutation["Commit update mutation"]
    CreateMutation --> Continue["Replace with device assignment route"]
    UpdateMutation --> ReturnDetails["Navigate to schedule details"]
```

Create mode uses `commitCreate` and, after success, replaces the current route with the device-assignment step. This reflects the product flow: a newly created schedule has no assigned devices yet. Edit mode uses `commitUpdate` and returns to the edited schedule's details route.

## Form Initialization and Validation

The hook initializes React Hook Form with:

- `DEFAULT_SCHEDULE_FORM_VALUES` as the default state.
- `editScheduleFormSchema` through `zodResolver`.
- `reValidateMode: 'onBlur'`.
- A local `showErrors` flag initialized to `false`.

Errors remain hidden on a pristine form. `handleSave` sets `showErrors` to `true` and invokes React Hook Form's submit handler. Invalid data triggers a destructive validation toast and calls `scrollToFirstInvalidField`, allowing the page to move the user to the first offending control.

The blur-based revalidation behavior is important for numeric fields and cross-field constraints. It avoids judging partially typed values on every keystroke and lets settled values participate in rules such as a recurrence window being shorter than its cadence.

```mermaid
flowchart TD
    Edit["User edits fields"] --> Save["handleSave"]
    Save --> Reveal["Set showErrors to true"]
    Reveal --> Validate["Run editScheduleFormSchema"]
    Validate -->|"Valid"| Submit["Build payload and commit mutation"]
    Validate -->|"Invalid"| Invalid["Toast validation error"]
    Invalid --> Scroll["Scroll to first invalid field"]
    Submit --> Result{{"Mutation succeeds?"}}
    Result -->|"Yes"| Navigate["Show success toast and navigate"]
    Result -->|"No"| MutationError["Show destructive error toast"]
```

## Submission Data Flow

`onSubmit` transforms `EditScheduleFormData` into the input accepted by the create or update mutation. The transformation preserves the form's semantic distinctions instead of blindly sending every visible control.

```mermaid
flowchart LR
    FormData["EditScheduleFormData"] --> Trigger["Resolve trigger mode"]
    FormData --> Timing["Resolve date, time, and recurrence"]
    FormData --> Scripts["Map platforms and scripts"]
    FormData --> Offline["Resolve offline behavior"]
    FormData --> Params["Collect custom parameters"]
    Trigger --> Payload["Mutation input"]
    Timing --> Payload
    Scripts --> Payload
    Offline --> Payload
    Params --> Payload
    Payload --> Relay["Relay create or update mutation"]
```

### Schedule Timing

For a date-and-time schedule, the hook combines the selected date and time with `applyTimeSlot`, then converts the pair through `toScheduleInstant` using the form's `timeReference`.

- `SERVER` time reference stores the instant named by the server-oriented interpretation.
- `DEVICE_LOCAL` preserves the wall-clock interpretation for per-device rebasing.
- Event-driven schedules do not carry a scheduled instant, so `startAt` is sent as `null`.

The hook always sends `timeReference` explicitly. This prevents an edit from silently falling back to an input default and unintentionally re-timing a device-local schedule.

### Recurrence and Reconnect Windows

The hook uses `resolveDurationSeconds` for both recurrence and reconnect windows. This preserves stored second-level precision when the display unit cannot represent the exact persisted value.

- `repeat` is present only when a start instant exists, repetition is enabled, and an interval is available.
- `reconnectWindowSeconds` is present only when the offline behavior is retry-on-reconnect and an interval is available.
- Event-driven schedules send no recurrence and force the offline behavior to `SKIP`.

This prevents hidden or stale controls from changing schedule semantics during an unrelated edit.

### Script Ordering and Custom Parameters

The payload maps `data.scripts` in its current order. Because the form supports drag-and-drop ordering, array order is the execution order sent to the API.

`collectScriptCustomParams` produces a sparse override list. A script contributes an entry only when its arguments or environment variables differ from its defaults. An empty override array has PUT semantics on update: it clears all stored overrides.

Platform selections are converted with `platformsToEnums`, and the schedule name and trimmed description are included directly. An empty description becomes `null`, which clears a stored description on update.

## Event-Driven Versus Time-Driven Behavior

The trigger controls whether timing fields have meaning:

| Concern | Time-driven schedule | Event-driven schedule |
| --- | --- | --- |
| `startAt` | Derived from date, time, and time reference | `null` |
| `repeat` | Sent when recurrence is enabled | `null` |
| `offlineBehavior` | Uses the selected form value | Forced to `SKIP` |
| `reconnectWindowSeconds` | Sent only for retry-on-reconnect | `null` |
| Triggered execution | At the scheduled instant | On the relevant event, such as reconnect |

This normalization is especially important when a user changes an existing schedule from time-driven to event-driven. Old timing values may remain in local form state, but they are not allowed to leak into the mutation payload.

## Mutation Lifecycle and Navigation

### Create Success

A successful create operation shows a success toast and uses `router.replace` to open the device-assignment route for the newly created schedule. Replacement prevents the create form from remaining in browser history as a page that could create a duplicate schedule if revisited.

### Update Success

A successful update operation shows a success toast and calls `safeBackOrReplace` with the schedule details route. This preserves the intended back-navigation behavior while providing a safe route fallback.

### Failure Handling

Create and update failures are handled independently. The Relay error is converted with `getRelayErrorMessage`, then shown in a destructive toast with an operation-specific fallback message. Mutation failures do not navigate away from the form, allowing the user to correct or retry the submission.

## Integration Guidance

Consumers of the hook should:

1. Pass `null` when rendering the create page.
2. Pass the persisted schedule identifier when rendering the edit page.
3. Use `methods` to register fields and seed existing data.
4. Use `showErrors` to control when field-level validation messages become visible.
5. Disable or otherwise guard save controls while `isSaving` is true.
6. Use `backFallback` for the form's cancel or back action.
7. Keep schedule-specific field rendering separate from mutation orchestration; the hook owns payload normalization and navigation.

The form page should not reconstruct recurrence, timezone, platform, or custom-parameter payload rules. Those transformations are centralized in the hook so create and update paths remain consistent.

## Dependencies and Boundaries

The supplied implementation depends on the following local or shared boundaries:

| Dependency | Responsibility |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core/components/features` | Default values and schedule-related predicates and time-slot helpers. |
| `@flamingo-stack/openframe-frontend-core/hooks` | Toast access. |
| `editScheduleFormSchema` and `EditScheduleFormData` | Form shape and validation rules. |
| `schedule-script-params` utilities | Sparse custom-parameter extraction. |
| `schedule-timing` utilities | Instant and duration normalization. |
| `script-mappers` utilities | Platform-to-enum conversion. |
| Relay mutations | Persistence for create and update operations. |
| Application route helpers | Details, list, and device-assignment destinations. |
| `scrollToFirstInvalidField` | Validation error navigation. |

The module does not own backend validation. The API may reject combinations that the UI exposes, such as unsupported offline behavior alongside a device-local schedule. Such failures surface through the mutation error toast rather than being silently rewritten by the hook.

## State and Process Invariants

The following invariants are useful when changing the form or its options contract:

- `scheduleId === null` means create mode; a non-null identifier means update mode.
- Event-driven schedules never send stale timing or reconnect-window values.
- Update payloads use null and empty-array values intentionally to clear persisted state.
- Script card order is execution order.
- Stored duration precision is preferred over the rounded value displayed by a unit control.
- Validation is surfaced after the first save attempt and revalidated on blur.
- Successful creation continues to device assignment; successful editing returns to schedule details.
- `isSaving` covers both mutation branches and should be treated as a shared submit lock.

## Extension Considerations

Changes to `UseEditScheduleFormOptions` can affect every create and edit page that instantiates the hook. If additional mode or navigation context is introduced, preserve the current meaning of `scheduleId` unless all consumers are migrated together.

Changes to timing or trigger fields should be reviewed against both branches of the payload normalization. In particular, verify that hidden controls cannot reintroduce stale values when a schedule changes trigger type, time reference, offline behavior, or recurrence settings.

Changes to the returned hook state should account for loading, validation, mutation errors, route transitions, and the form's initial empty-render strategy. The page should continue to receive a stable way to seed data after the schedule record arrives without requiring a duplicate loading form.

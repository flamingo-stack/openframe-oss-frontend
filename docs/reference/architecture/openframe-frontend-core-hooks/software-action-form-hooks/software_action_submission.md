# Software Action Submission

## Overview

The Software Action Submission module is the submission boundary for software actions in the web application. It converts an action-form draft into the `submitSoftwareBundle` GraphQL mutation, performs client-side checks that provide immediate feedback, and routes the user to either the Software Actions list or an individual run.

The module is implemented by `useSoftwareActionSubmit` in [`use-software-action-submit.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-form/use-software-action-submit.ts). It belongs to the `software-action-form-hooks` area of the frontend hooks package and is the `software_action_submission` child module.

## Responsibilities

The module has five closely related responsibilities:

1. **Normalize form state** into package, device, action, scheduling, and update-settings inputs.
2. **Reject immediately invalid submissions** such as missing packages, missing devices, incomplete schedules, or past start times.
3. **Submit the draft** through the Relay `submitSoftwareBundle` mutation.
4. **Report lifecycle state and outcomes** through `isSubmitting` and toast notifications.
5. **Resolve post-submit navigation** based on whether a run row already exists for a returned execution identifier.

It deliberately does not implement device selection, package-row editing, schedule-name generation, update-settings conversion, or server-side validation. Those concerns are represented as inputs or delegated to imported helpers.

## Module Position

```mermaid
flowchart TD
    ActionForm["Software action form"] --> SubmitHook["Software Action Submission"]
    BundleDraft["Software bundle draft"] --> SubmitHook
    SubmitHook --> RelayMutation["submitSoftwareBundle mutation"]
    RelayMutation --> ServerValidation["Server validation"]
    ServerValidation --> ExecutionRows["Software action run rows"]
    SubmitHook --> Toasts["Toast feedback"]
    SubmitHook --> Router["Next.js router"]
```

The module is a leaf under the software action form hooks grouping. The module tree identifies these neighboring responsibilities:

- `bundle_device_assignment` prepares or manages device assignment for the draft.
- `software_action_submission` submits the assigned draft.
- The wider software action form area supplies the rows, selected software, run mode, and update settings consumed here.

The neighboring module names are included for architectural orientation only; this document does not assume their implementation details.

## Public Contract

### `SoftwareActionForm`

`SoftwareActionForm` is the complete submission snapshot passed to `submit`.

| Field | Type | Meaning |
| --- | --- | --- |
| `rows` | `SoftwareRow[]` | Package rows used for multi-package actions. |
| `software` | `Pick<SoftwareActionTitle, 'id' \| 'name'>` | Optional single software title. When present, the server selects the managing package on each device. |
| `bundleId` | `string \| null` | Draft bundle identifier. It remains null until a device is assigned. |
| `deviceCount` | `number` | Number of devices assigned to the draft. |
| `mode` | `SoftwareRunMode` | Determines whether the action runs immediately or is scheduled. |
| `date` | `Date \| null` | Schedule date. Required in schedule mode. |
| `time` | `string` | Schedule time. Required in schedule mode. |
| `timeReference` | `ScheduleTimeReference` | Time-zone or time-reference interpretation used for scheduling. |
| `updateSettings` | `SoftwareUpdateSettingsValues \| undefined` | Optional update behavior for update actions. |

The `software` and `rows` paths are mutually selected by the implementation. A single software title becomes `{ softwareId }`; otherwise, rows are converted with `toPackageInputs`.

### `SoftwareActionSubmitOptions`

The hook accepts an `onSubmitted` callback. The callback is invoked after the mutation completes successfully and before post-submit navigation. Its purpose is to let the page stop treating the draft as disposable history.

### `SoftwareActionSubmit`

The hook returns:

- `submit(form)`, which validates, submits, and navigates.
- `isSubmitting`, which remains true while the Relay mutation is active and, when required, while the execution lookup used for navigation is active.

## Submission Pipeline

```mermaid
flowchart TD
    Submit["submit(form)"] --> PackageCheck{{"Packages valid?"}}
    PackageCheck -->|"No"| PackageError["Show package error toast"]
    PackageCheck -->|"Yes"| DeviceCheck{{"Bundle and devices present?"}}
    DeviceCheck -->|"No"| DeviceError["Show device error toast"]
    DeviceCheck -->|"Yes"| ModeCheck{{"Scheduled mode?"}}
    ModeCheck -->|"No"| ImmediateInput["Build immediate mutation input"]
    ModeCheck -->|"Yes"| ScheduleCheck["Validate date, time, and start"]
    ScheduleCheck -->|"Invalid"| ScheduleError["Show schedule error toast"]
    ScheduleCheck -->|"Valid"| ScheduledInput["Build schedule mutation input"]
    ImmediateInput --> Commit["Commit Relay mutation"]
    ScheduledInput --> Commit
    Commit -->|"Error"| MutationError["Show server error toast"]
    Commit -->|"Success"| Submitted["Invoke onSubmitted"]
    Submitted --> Navigation{{"Scheduled or immediate?"}}
    Navigation -->|"Scheduled"| ActionList["Navigate to Software Actions list"]
    Navigation -->|"Immediate"| RunDecision{{"One run and one package?"}}
    RunDecision -->|"No"| ActionList
    RunDecision -->|"Yes"| Lookup["Look up run by execution id"]
    Lookup -->|"Row exists"| ActionPage["Navigate to action detail"]
    Lookup -->|"Not found or lookup error"| ActionList
```

## Input Construction

### Package Selection

The hook derives `packages` before any mutation is committed:

- If `form.software` exists, it creates one `{ softwareId: form.software.id }` input. The server is responsible for choosing the package that manages that software title on each device.
- Otherwise, it calls `toPackageInputs(form.rows)`.
- If row conversion returns null, submission stops and the user receives a `No software selected` destructive toast.

Package names are also collected for schedule naming and immediate-run feedback. Software-title submissions use the selected title name; row submissions use the package names present in the converted inputs.

### Device and Bundle Requirements

The hook requires both a non-null `bundleId` and a non-zero `deviceCount`. If either condition fails, it shows a `No devices selected` destructive toast and does not call the mutation.

This is a client-side guard for a server rule documented in the source comments: the server refuses an empty bundle. The server remains authoritative for complete bundle validation.

### Update Settings

When `form.updateSettings` is present, `toUpdateSettingsInputs` adds the corresponding mutation fields. When it is absent, no update-settings fields are added. This keeps update-only behavior out of the generic package and scheduling logic.

## Scheduling Behavior

Immediate mode sends `schedule: null`.

Scheduled mode uses `scheduleInput` and requires both a date and a time. The helper then:

1. Checks whether the selected start is in the past with `isScheduleStartInPast`.
2. Converts the date and time into a time slot with `applyTimeSlot`.
3. Generates a display name with `softwareScheduleName`.
4. Converts the start into the mutation's instant representation with `toScheduleInstant`.
5. Preserves `timeReference` in the schedule input.

A missing date or time produces a `No start time` toast. A past start produces an `Invalid start time` toast using `PAST_START_MESSAGE`. In either case, the mutation is not sent.

```mermaid
sequenceDiagram
    participant User as User
    participant Hook as Submission hook
    participant Relay as Relay mutation
    participant Server as Software action server
    participant Router as Application router

    User->>Hook: Submit form
    Hook->>Hook: Validate packages and devices
    alt Scheduled action
        Hook->>Hook: Validate start and build schedule
    else Immediate action
        Hook->>Hook: Set schedule to null
    end
    Hook->>Relay: submitSoftwareBundle(input)
    Relay->>Server: Submit bundle
    Server-->>Relay: id and executionIds
    Relay-->>Hook: Mutation success
    Hook->>Router: Navigate to list or run detail
```

## GraphQL Boundary

The module declares this mutation:

```graphql
mutation useSoftwareActionSubmitMutation($input: SubmitSoftwareBundleInput!) {
  submitSoftwareBundle(input: $input) {
    id
    executionIds
  }
}
```

The input always includes:

- `id`: the draft bundle identifier.
- `action`: the `SoftwareActionKind` selected by the caller.
- `packages`: either title identifiers or converted package inputs.
- `schedule`: a schedule object or `null`.

It conditionally includes the fields returned by `toUpdateSettingsInputs`.

The server response contains the submitted action identifier and zero or more execution identifiers. The implementation treats execution identifiers as identifiers for dispatched package executions, not as the Software Action row identifier.

## Post-Submission Navigation

### Scheduled Actions

After a successful scheduled submission, the hook:

1. Calls `onSubmitted`.
2. Shows the action-specific success message from `SOFTWARE_ACTION_COPY[action].scheduled`.
3. Navigates to `routes.software.actions`.

The scheduled action does not attempt to resolve an individual execution row.

### Immediate Actions

For an immediate submission, the hook shows the action-specific started message and describes the number of packages and devices. It then branches:

- With exactly one returned execution identifier and exactly one package, it calls `leaveForRun`.
- Otherwise, it navigates to the Software Actions list.

`leaveForRun` performs a network-only Relay query using the execution identifier:

```graphql
query useSoftwareActionSubmitActionQuery($id: ID!) {
  softwareAction(id: $id) {
    id
  }
}
```

If the server has already created the aggregate Software Action row, the hook navigates using that row's identifier. If the row is not available yet, it navigates to the list. A query error also falls back to the list, because the run has already started and can appear there once a device reports it.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Validating: submit
    Validating --> Draft: client validation fails
    Validating --> Submitting: input accepted
    Submitting --> Submitted: mutation succeeds
    Submitting --> Draft: mutation fails
    Submitted --> ScheduledList: scheduled action
    Submitted --> ImmediateList: multiple runs or packages
    Submitted --> ResolvingRun: one run and one package
    ResolvingRun --> RunDetail: row found
    ResolvingRun --> ImmediateList: row pending or lookup fails
    ScheduledList --> [*]
    ImmediateList --> [*]
    RunDetail --> [*]
```

## Loading and Error State

The returned `isSubmitting` value is the logical OR of Relay's mutation state and the local `isLeaving` state. This prevents the submit control from becoming active between a completed mutation and the completion of the execution-row lookup.

Errors are presented through `useToast` with a destructive variant:

- Local validation errors use specific titles such as `No software selected`, `No devices selected`, `No start time`, or `Invalid start time`.
- Mutation failures use the title `Error` and obtain a readable description from `getRelayErrorMessage`, falling back to the action-specific `copy.failed` message.
- Execution lookup failures do not show a second error toast. They fall back to the Software Actions list because submission itself has already succeeded.

## Dependencies and Collaborators

| Collaborator | Role in this module |
| --- | --- |
| `SOFTWARE_ACTION_COPY` | Supplies action-specific success and failure copy, including the action verb used for schedule names. |
| `SoftwareActionKind` | Identifies the action being submitted. |
| `SoftwareRow` | Represents row-based software selections. |
| `SoftwareRunMode` | Selects immediate or scheduled execution. |
| `SoftwareUpdateSettingsValues` | Carries update-specific settings. |
| `applyTimeSlot` | Combines the selected date and time. |
| `isScheduleStartInPast` and `PAST_START_MESSAGE` | Validate and explain invalid schedule starts. |
| `toScheduleInstant` | Converts the local schedule selection into the mutation's instant representation. |
| `useToast` | Displays validation, success, and mutation feedback. |
| Relay `useMutation`, `fetchQuery`, and `useRelayEnvironment` | Commit the mutation and perform the network-only run-row lookup. |
| Next.js `useRouter` | Performs application navigation. |
| `toPackageInputs` | Converts form rows into package mutation inputs. |
| `toUpdateSettingsInputs` | Converts update settings into mutation fields. |
| `softwareScheduleName` | Creates the submitted schedule name. |
| `getRelayErrorMessage` | Converts Relay errors into user-facing text. |
| `pluralize` | Formats package and device counts in success feedback. |
| `routes.software.actions` and `routes.software.action` | Provide list and action-detail destinations. |

These collaborators are imported from the frontend core package or nearby application modules. The submission hook coordinates them but does not redefine their contracts.

## Server and Device Timing Considerations

The source comments describe an asynchronous lifecycle that affects navigation:

- An execution identifier is returned per dispatched package.
- The aggregate Software Action row is built from executions reported by devices.
- An online device may cause the row to exist immediately.
- An offline device may cause the row to appear only after reconnect and pickup.

Consequently, an immediate submission can succeed before its detail row exists. The network-only lookup and list fallback are intentional consistency handling, not a second submission attempt.

## Operational Invariants

Maintainers changing this module should preserve these invariants:

1. Never submit without a converted package selection or a selected software title.
2. Never submit an empty bundle or a bundle with zero devices.
3. Never create a schedule with a missing, empty, or past start.
4. Keep `schedule: null` for immediate actions.
5. Invoke `onSubmitted` only after mutation success.
6. Keep the submit control busy through post-submit run lookup.
7. Treat `executionIds` as execution identifiers and resolve them before constructing an action-detail route.
8. Preserve the list fallback for delayed device reporting and lookup errors.
9. Keep update settings conditional so unrelated action submissions do not receive update-only fields.

## Testing Guidance

The most valuable tests should exercise observable behavior rather than implementation details:

- A row-based form produces package inputs through `toPackageInputs`.
- A selected software title produces one `softwareId` package input.
- Missing packages and missing devices prevent mutation calls and show destructive feedback.
- Scheduled submissions reject missing or past starts and include the generated schedule when valid.
- Immediate submissions send a null schedule.
- Update settings are included only when supplied.
- Scheduled success navigates to the list.
- Multi-package or multi-run immediate success navigates to the list.
- A single-package immediate success navigates to detail when the lookup returns a row.
- A delayed or failed lookup falls back to the list.
- `isSubmitting` remains true during both mutation and detail lookup.

## Source Reference

The implementation documented here is [`use-software-action-submit.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-form/use-software-action-submit.ts).

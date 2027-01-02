# Software Action Form Hooks

The Software Action Form Hooks module coordinates the two write paths used by the software-action form:

- Assigning and unassigning devices from a draft software bundle.
- Validating and submitting that draft as an immediate software run or a future schedule.

The module is intentionally thin at the UI boundary. It keeps form state in the page, while these hooks translate that state into Relay mutations, update the Relay store, refresh filtered device lists when necessary, display success and error feedback, and navigate to the resulting software-action view.

## Module Scope

The module is implemented by two hooks in the web application:

| Hook | Responsibility | Main output |
| --- | --- | --- |
| `useBundleDeviceAssignment` | Single-device and filtered bulk assignment for a draft bundle | `busy`, `addDevice`, `removeDevice`, `addAllDevices`, and `removeAllDevices` |
| `useSoftwareActionSubmit` | Client-side validation, bundle submission, scheduling, feedback, and navigation | `submit` and `isSubmitting` |

The detailed component documentation is split into these generated files:

- [Bundle Device Assignment](bundle_device_assignment.md)
- [Software Action Submission](software_action_submission.md)

## Architecture Overview

The form is backed by a draft software bundle. Device assignment mutates that draft first. Submission then sends the draft, selected packages, action kind, optional schedule, and optional update settings to the server. Relay is the shared client data layer for both operations.

```mermaid
flowchart TD
    FormPage["Software Action Form"] --> Assignment["useBundleDeviceAssignment"]
    FormPage --> Submission["useSoftwareActionSubmit"]
    Assignment --> Relay["Relay Environment"]
    Submission --> Relay
    Relay --> GraphQL["GraphQL Mutations"]
    Assignment --> DevicePicker["Filtered Device Picker"]
    DevicePicker --> Assignment
    Submission --> Router["Next.js Router"]
    Router --> ActionList["Software Actions List"]
    Router --> ActionDetail["Software Action Detail"]
    Assignment --> Toasts["Toast Notifications"]
    Submission --> Toasts
```

## Responsibilities and Boundaries

### Draft Device Assignment

`useBundleDeviceAssignment` owns writes that change which devices belong to the draft. It supports two different consistency strategies:

- **Row-level changes** add or remove one device at a time. Relay optimistic updaters change the assigned and available connections and adjust the draft count by a delta.
- **Bulk changes** add or remove every device matching the current filter and search term. Because the client may have loaded only one page of the candidate set, the server resolves the complete selection. The hook then re-reads both picker connections from the network.

The hook receives both live narrowing and deferred query narrowing. Live narrowing is used for the server-side bulk mutation at click time. Deferred narrowing is used for Relay connection keys and refresh queries because it identifies the variables used by the mounted picker queries.

### Action Submission

`useSoftwareActionSubmit` converts the form model into `SubmitSoftwareBundleInput` and calls `submitSoftwareBundle`. It validates the conditions that can be determined before the request:

- Every package row must produce a package input, unless the update form supplies a software title for server-side package selection.
- A draft bundle must exist and contain at least one device.
- A scheduled action must have a date and time.
- The scheduled start must not be in the past for the selected time reference.

The server remains authoritative for complete bundle validation, including device and package validity. A rejected mutation is presented as one Relay error message.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as "Software Action Form"
    participant Assign as "Device Assignment Hook"
    participant Submit as "Submission Hook"
    participant Relay
    participant Server as "GraphQL Server"
    participant Router as "Next.js Router"

    User->>Form: Select devices and packages
    Form->>Assign: Add, remove, or bulk assign devices
    Assign->>Relay: Commit assignment mutation
    Relay->>Server: Change draft bundle assignments
    Server-->>Relay: Assignment result
    Relay-->>Assign: Update or refresh picker data
    Assign-->>Form: Return busy state and callbacks
    User->>Form: Submit action
    Form->>Submit: Pass SoftwareActionForm
    Submit->>Submit: Validate packages, devices, and schedule
    Submit->>Relay: Commit software bundle submission
    Relay->>Server: Submit bundle
    Server-->>Relay: Bundle id and execution ids
    Relay-->>Submit: Complete submission
    Submit->>Router: Open run detail or actions list
```

## Submission Modes

### Run Now

For an immediate run, the hook sends `schedule: null`. On success it displays the action-specific started message and reports the selected package and device counts. If the server returns exactly one execution id for exactly one package, the hook performs a network-only lookup:

- If the software-action row already exists, the user is routed to its detail page.
- If the row does not exist yet, the user is routed to the software-actions list. This handles devices that have not reported the execution yet.
- If the lookup fails, the user is also routed to the list because submission itself has already succeeded.

### Schedule

For a scheduled action, the hook builds a schedule input containing a generated name, the selected time reference, and a normalized start instant. A missing or past start time stops submission before the mutation. After a successful scheduled submission, the draft is marked as submitted through `onSubmitted`, a success toast is shown, and the user returns to the actions list.

### Update Actions

When update settings are present, the hook converts them with `toUpdateSettingsInputs` and merges the resulting fields into the submission input. This allows the same submission path to represent update-specific behavior without changing the core bundle or navigation flow.

## Concurrency And Consistency

The hooks distinguish between optimistic row operations and server-resolved bulk operations.

```mermaid
flowchart LR
    ClickRow["Click One Device"] --> RowGuard{{"Bulk Operation Active?"}}
    RowGuard -->|"Yes"| IgnoreRow["Ignore Click"]
    RowGuard -->|"No"| InFlightGuard{{"Device Already In Flight?"}}
    InFlightGuard -->|"Yes"| IgnoreDuplicate["Ignore Duplicate"]
    InFlightGuard -->|"No"| Optimistic["Apply Optimistic Relay Patch"]
    Optimistic --> RowMutation["Commit Single-Device Mutation"]
    RowMutation -->|"Success"| RowToast["Show Success Toast"]
    RowMutation -->|"Failure"| Rollback["Relay Removes Optimistic Layer"]
    BulkClick["Click Bulk Action"] --> BulkMutation["Commit Server-Resolved Mutation"]
    BulkMutation --> BulkRefresh["Network-Only Refresh of Both Lists"]
```

For row operations, an in-flight device set prevents a second click from submitting an add and remove that could be applied in the wrong order. A failure does not require a custom rollback: Relay removes the optimistic layer and restores the last server-backed state.

For bulk operations, the `busy` result is true while either bulk mutation is active. The hook also mirrors that state in a ref so a stale row handler cannot submit after the picker has become locked. Bulk results include the server-calculated device count, which is used for feedback rather than inferred from the currently loaded page.

## Error And Feedback Behavior

Both hooks use the shared toast facility and Relay error formatting:

- Device assignment errors use action-specific fallback text such as failed add or remove messages.
- Failed bulk refreshes report that the server write succeeded but the lists could not be refreshed.
- Submission errors use the action-specific failure copy when the server rejects the mutation.
- Client-side validation errors use focused titles such as `No devices selected`, `No start time`, or `Invalid start time`.

Success feedback is emitted only after the corresponding mutation completes. The submission hook keeps `isSubmitting` true while it performs the post-submit execution lookup, preventing the form button from becoming active during navigation resolution.

## Dependency Relationships

The module composes local and shared infrastructure rather than implementing transport details itself:

- **React** supplies callback, effect, ref, and local state primitives.
- **React Relay** supplies GraphQL documents, mutations, network-only reads, the Relay environment, and optimistic store updates.
- **OpenFrame frontend core** supplies software-action copy and types, device-name formatting, toast integration, and software action domain helpers.
- **Local software helpers** normalize package inputs, update settings, schedule instants, generated schedule names, routes, and Relay error messages.
- **The GraphQL server** owns bundle validation, package dispatch, device assignment resolution, and execution creation.

The module consumes the pinned OpenFrame frontend core artifact documented by the repository ecosystem metadata. The runtime contract exposed by that artifact is represented here through the imported feature and hook APIs; the hook itself remains application-specific because it binds those APIs to local software routes and generated Relay documents.

## Operational Invariants

Maintainers should preserve these invariants when changing the hooks:

1. A bundle mutation must always target the current `bundleId`.
2. Bulk assignment must send the live filter and search values, not only the devices currently paged into the browser.
3. Relay connection updates and refresh queries must use the deferred narrowing that keyed the mounted picker queries.
4. A single device must not receive overlapping add and remove requests.
5. An empty bundle must never be submitted.
6. Schedule validation must use the selected time reference before converting the start into an instant.
7. A successful submission must call `onSubmitted` before the page treats the draft as disposable.
8. Navigation after an immediate run must tolerate the execution row appearing asynchronously.
9. Success and error toasts must correspond to the completed operation, including the distinction between a successful bulk write and a failed refresh.

## Change Guidance

When extending this module, first determine whether the change affects assignment consistency, submission validation, or navigation. Keep server-resolved behavior server-resolved, especially for bulk device selection. Add or update generated GraphQL types whenever a mutation shape changes, and preserve the distinction between the software-action id and execution ids when changing post-submit navigation.

For deployment and platform-specific API details, refer to the platform documentation and the GraphQL schema used by the application.

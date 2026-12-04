# Schedule Hooks

The Schedule Hooks module contains the client-side orchestration for script-schedule editing, targeting, discovery, and lifecycle actions. It is implemented as React client hooks over Relay mutations and queries. The hooks keep form state, optimistic device assignment, cache invalidation, asynchronous autocomplete, and user feedback consistent across the schedule editor and schedule detail views.

The module is a child of the Scripts Schedule area. The surrounding feature is documented in [Scripts Schedule](scripts-schedule.md), while the visual schedule controls that consume these hooks are documented in [Schedule Components](schedule-components.md).

## Responsibilities

Schedule Hooks coordinates six related concerns:

- Creating and updating a schedule through validated form state.
- Archiving and restoring schedules while keeping detail and list views synchronized.
- Assigning and unassigning individual devices, device sets, or criteria-based targets.
- Loading filter facets for assigned and available device sets.
- Searching for scripts to add to a schedule without suspending the form.
- Switching a schedule from criteria targeting back to explicit device targeting.

The hooks do not define the schedule screens, GraphQL schema, or reusable schedule data types. Instead, they translate screen interactions into the existing Relay operations and shared feature utilities.

## Architecture Overview

```mermaid
flowchart LR
    Editor["Schedule Editor"] --> Form["useEditScheduleForm"]
    Editor --> Autocomplete["useScheduleScriptsAutocomplete"]
    Detail["Schedule Detail"] --> Archive["useScheduleArchive"]
    Detail --> Assignment["useScheduleDeviceAssignment"]
    Detail --> Filters["useScheduleDeviceFilters"]
    Detail --> Mode["useScheduleSelectionMode"]
    Form --> Relay["Relay Mutations and Queries"]
    Archive --> Relay
    Assignment --> Relay
    Filters --> Relay
    Autocomplete --> Relay
    Mode --> Relay
    Relay --> Server["Schedule API"]
    Relay --> Store["Relay Store"]
    Store --> Detail
```

All hooks use client-only React behavior. Relay is the transport and cache boundary, while toast notifications provide the user-visible result of successful and failed operations. The module uses optimistic store updates only where the client can derive the result safely; operations whose result depends on server-side membership or filtering invalidate or refresh the relevant data instead.

## Core Component Contracts

The module tree identifies six exported contracts that describe the options supplied to the hooks:

| Contract | Purpose |
| --- | --- |
| `UseEditScheduleFormOptions` | Selects create mode with a null schedule identifier or edit mode with an existing identifier. |
| `SetArchivedOptions` | Allows archive and restore callers to provide a Relay updater and completion or error callbacks. |
| `UseScheduleDeviceAssignmentOptions` | Supplies the schedule identifier, live device narrowing, and the deferred narrowing used by mounted Relay connections. |
| `ScheduleDeviceFiltersOptions` | Controls whether both assigned and available facet sets are prefetched. |
| `PickerScript` | Defines the minimal script record needed to seed a schedule card after autocomplete selection. |
| `SaveSpecificModeCallbacks` | Reports completion or failure when switching back to explicit device targeting. |

These contracts separate interaction-specific state from the hooks' mutation and query behavior. In particular, the assignment options distinguish the narrowing currently shown in the controls from the narrowing used by the mounted queries.

## Hook Inventory

### `useEditScheduleForm`

`useEditScheduleForm({ scheduleId })` owns the schedule create and edit form behavior.

#### Form Initialization And Validation

The hook creates a `react-hook-form` instance with `editScheduleFormSchema` through `zodResolver` and initializes it with `DEFAULT_SCHEDULE_FORM_VALUES`. Validation is intentionally quiet on the initial render. `showErrors` becomes true when the user attempts to save, and subsequent validation runs on blur.

This gives the form two useful properties:

- A pristine form does not display a wall of errors.
- After the first failed save, corrections are validated as fields are completed rather than while a value is still being typed.

`onInvalid` displays a destructive toast and calls `scrollToFirstInvalidField`, making validation failures visible even when the first invalid control is outside the viewport.

#### Payload Construction

`onSubmit` converts the UI model into the GraphQL input model:

1. It determines whether the schedule is event-driven with `isEventTrigger`.
2. For date-time schedules, it combines the selected date and time with `applyTimeSlot` and converts them with `toScheduleInstant`.
3. It maps supported platforms with `platformsToEnums`.
4. It preserves script card order in `scriptIds`, making drag-and-drop order the execution order.
5. It collects sparse per-script argument and environment overrides with `collectScriptCustomParams`.
6. It resolves display units into seconds for recurrence and reconnect windows.
7. It sends `null` for timing fields that do not apply to event-driven schedules.
8. It sends `SKIP` as the offline behavior for event-driven schedules because there is no scheduled time at which a device can be offline.

The hook deliberately preserves stored precision using `resolveDurationSeconds`. A unit selector may display a rounded value, but an unrelated edit must not rewrite a stored cadence or reconnect window using that rounded display value.

#### Create And Update Behavior

The presence of `scheduleId` chooses the mutation:

- Create commits `createScriptScheduleMutation`, shows a success toast, and replaces the current route with the schedule's device-assignment step.
- Edit commits `updateScriptScheduleMutation`, shows a success toast, and returns to the schedule detail route using `safeBackOrReplace`.
- Both mutations show a destructive toast containing the Relay error message on failure.

The returned state is:

- `methods`, the form methods object.
- `showErrors`, the post-save validation state.
- `handleSave`, the save entry point.
- `isSaving`, the combined create/update pending state.
- `isEditMode`, derived from the identifier.
- `backFallback`, the detail route for edit mode or schedule list route for create mode.

### `useScheduleArchiveMutations` And `useScheduleArchive`

The archive hooks expose both a low-level mutation API and a detail-oriented toggle API.

`useScheduleArchiveMutations` selects between archive and unarchive mutations based on a Boolean argument. The mutations return the schedule identifier and status, allowing a caller-provided Relay updater to update a mounted detail record directly. On success, `markListChanged('scriptSchedules')` tells schedule lists to read their page again because archiving changes which paged collection contains the record.

`useScheduleArchive` adapts that primitive for a schedule detail view:

- `isArchived` is derived from `ScriptStatus.ARCHIVED`.
- `toggleArchive` chooses archive or restore from the current record rather than requiring the caller to track the direction.
- `isPending` combines archive and unarchive pending states.
- Completion and failure both invoke `onSettled`, allowing a confirmation dialog to close regardless of result.
- Success and failure are reported through toasts.

This split reflects the two cache requirements: the detail record can be patched from the mutation payload, but paged lists must be refreshed because the server decides the record's collection membership.

### `useScheduleDeviceAssignment`

`useScheduleDeviceAssignment` handles explicit and criteria-based device targeting actions.

#### Assignment Modes And Concurrency

The hook supports two write models:

| Operation | Cache strategy | Page locking |
| --- | --- | --- |
| Add one device | Optimistic row and count update | No global lock |
| Remove one device | Optimistic row and count update | No global lock |
| Add all matching devices | Server resolves the set, then network refresh | `busy` |
| Remove all matching devices | Server resolves the set, then network refresh | `busy` |
| Save device criteria | Invalidate schedule record and navigate or refresh through the caller | `busy` |

`busy` combines `isAddingAll`, `isRemovingAll`, and `isSavingCriteria`. Single-row operations remain available while another row is being changed because a page-wide lock would unnecessarily serialize independent actions.

#### Live And Deferred Narrowing

Two refs preserve different meanings of the filter state:

- `narrowingRef` stores the live filter and search values. Bulk actions read this ref at click time so the server receives exactly what the user sees when clicking.
- `queryVarsRef` stores the deferred filter and search values used by the mounted Relay connections. Store updates and network refreshes must address those connection keys, not a transition that has not yet reached the screen.

Both refs are updated in effects rather than during render. This prevents an abandoned or replayed render from publishing filter state that the user never saw.

#### Single-Device Operations

`addDevice` and `removeDevice` commit the schedule identifier and one machine identifier. They use `assignmentUpdaters` with `SCHEDULE_PICKER_CONNECTION_KEYS` and the connection narrowing to patch the relevant Relay connection optimistically.

A successful operation shows a device-specific toast. A failed operation lets Relay remove the optimistic layer and shows an error toast. No refetch is needed because the optimistic patch represents the exact row and count change.

#### Bulk Operations

`addAllDevices` and `removeAllDevices` send the live filter and search values after converting the filter with `toRelayDeviceFilter`. The server resolves the complete set and returns the resulting device count. On success, the hook shows that count and calls `refreshLists`.

`refreshLists` performs two `network-only` reads:

- The general picker connection.
- The assigned-device picker connection.

Each read has its own error callback. A refresh failure is surfaced as a distinct error because the mutation may have succeeded while the visible lists still show their previous data.

#### Criteria Saves

`saveCriteria` converts a `ScheduleCriteria` value with `toRelayCriteria` and commits `setScheduleDeviceCriteriaMutation`. Because the server-side rule can change membership without returning every member, the hook invalidates the schedule record instead of attempting to patch cached device connections. This ensures later reads do not render the old rule's membership.

The completion callback is supplied by the caller so the surrounding page can finish the criteria flow. The hook also reports success and failure with toasts.

### `useScheduleDeviceFilters`

`useScheduleDeviceFilters(scheduleId, half, options)` loads filter facets for one side of the schedule's device picker.

The `half` value is either `assigned` or `available`. The hook sends an unfiltered Relay device filter and null search term because facet options must remain useful while the user is choosing filters. Passing the current narrowing would cause the facet menu to close behind each selection.

When `prefetchOtherHalf` is enabled, both assigned and available facet sets are requested with stable query variables. A tab switch can then read the other half without changing query variables or suspending the picker.

The hook uses `store-and-network` with `useRetryKey`, reads the schedule's scoped facet fields, and supplements tag keys from the fleet-wide `useDeviceFilters(UNFILTERED)` result. `toDeviceFilters` converts the Relay response into the shared `DeviceFilters` shape. The result is memoized so a search keystroke does not rebuild table columns and filter groups unnecessarily.

Facet loading is expected to occur inside the same Suspense boundary as the list it controls, with a separate error boundary so a facet failure does not remove the device rows.

### `useScheduleScriptsAutocomplete`

`useScheduleScriptsAutocomplete(supportedPlatforms)` provides server-backed script discovery for the schedule form.

The returned `PickerScript` records contain:

- Script identity and display name.
- Supported platforms.
- Default timeout.
- Default arguments.
- Environment variables.

The hook keeps the dropdown responsive by using imperative `fetchQuery` rather than a suspending query. It only fetches while the picker is active, debounces input by 300 milliseconds, and limits results to 20 scripts. Platform values are normalized with `platformsToEnums` before being sent to Relay.

The Relay fetch policy is `store-or-network`, so a repeated search can render from the store while still allowing new data to arrive. The subscription handles `next`, `error`, and `complete`; all terminal outcomes clear `isLoading`. Closing the picker clears both the active state and input, so the next opening begins with an unfiltered search.

The returned controls are:

- `scripts` — current picker results.
- `isLoading` — whether the active search is pending.
- `inputValue` — current search text.
- `onInputChange` — updates the search text.
- `onOpen` — activates querying.
- `onClose` — deactivates querying and clears the text.

### `useScheduleSelectionMode`

`useScheduleSelectionMode(schedule)` handles the immediate switch from criteria targeting to explicit device targeting.

The switch to `SPECIFIC` is committed as soon as the radio control is selected. The per-row `assigned` flag has different meaning under criteria and explicit targeting, so delaying the mutation would allow the picker to display and act on misleading membership information.

The hook uses the full `updateScriptScheduleMutation` input because the update behaves like a PUT: writable fields omitted from the input can be cleared or reset. It therefore round-trips the schedule's name, description, platforms, scripts, custom parameters, trigger, timing, offline behavior, reconnect window, repeat interval, and the changed `selectionMode`.

The conversion helpers preserve schema-safe values:

- `platformsToIds` and `platformsToEnums` normalize platform values.
- `toEnvVarInputs` preserves null versus empty environment-variable arrays.
- `resolveOfflineBehavior` preserves offline execution behavior.
- `resolveTimeReference` preserves whether timing is interpreted by the server or by each device.

The mutation invalidates the schedule record because changing selection mode changes the meaning of cached device membership. On success, the hook reports that targeting was updated and calls `onSaved`. On failure, it shows an error and calls `onFailed` so the caller can restore its optimistic radio selection.

The reverse direction, from `SPECIFIC` to criteria targeting, is intentionally not performed by this hook. It requires the rule being edited and is handled by the criteria-save flow in `useScheduleDeviceAssignment`.

## Data And Control Flows

### Schedule Save Flow

```mermaid
flowchart TD
    Start["User Selects Save"] --> Validate["Validate Form Schema"]
    Validate -->|"Invalid"| Invalid["Toast Error and Scroll to Field"]
    Validate -->|"Valid"| Build["Build Schedule Input"]
    Build --> Trigger{{"Event Driven?"}}
    Trigger -->|"Yes"| EventFields["Clear Timing and Use Skip"]
    Trigger -->|"No"| TimeFields["Resolve Timing and Recurrence"]
    EventFields --> Mutation["Create or Update Mutation"]
    TimeFields --> Mutation
    Mutation -->|"Success"| Success["Toast and Navigate"]
    Mutation -->|"Failure"| Failure["Toast Relay Error"]
```

### Device Assignment Flow

```mermaid
sequenceDiagram
    participant User
    participant Picker
    participant Hook
    participant Relay
    participant API
    User->>Picker: Select device action
    Picker->>Hook: addDevice or removeDevice
    Hook->>Relay: Commit optimistic mutation
    Relay->>Picker: Update row and count immediately
    Relay->>API: Persist membership change
    API-->>Relay: Mutation result
    Relay-->>Hook: Complete or rollback optimistic layer
    Hook-->>User: Show success or error toast
```

Bulk actions use a different path: the hook sends the live narrowing to the API, waits for the server-resolved count, then performs network-only reads for both picker connections. Criteria saves and selection-mode changes invalidate the schedule record because the client cannot derive the affected membership from the mutation response.

### Archive Flow

```mermaid
flowchart LR
    Action["Archive or Restore Action"] --> Choose["Choose Mutation from Current Status"]
    Choose --> Commit["Relay Mutation"]
    Commit --> DetailStore["Update Detail Record"]
    Commit --> Lists["Mark Schedule Lists Changed"]
    Lists --> Refetch["List Reads Its Page Again"]
    Commit --> Result{{"Mutation Result"}}
    Result -->|"Success"| Toast["Success Toast"]
    Result -->|"Failure"| Error["Error Toast and Settled Callback"]
```

## Cache Consistency Strategy

The module follows a practical rule: patch Relay when the response fully describes the local change, and invalidate or refetch when the server determines a set or changes the interpretation of cached data.

| Situation | Strategy | Reason |
| --- | --- | --- |
| One device added or removed | Optimistic connection updater | The affected row and count are known exactly. |
| All devices matching a filter changed | Network-only refresh | The server resolves the complete matching set. |
| Criteria changed | Record invalidation | The response contains the rule, not its resulting members. |
| Selection mode changed | Record invalidation | The `assigned` flag changes meaning and cached connections are stale. |
| Schedule archived or restored | Detail patch plus list-change marker | Detail status is returned, but paged list membership changes. |
| Schedule create or update | Navigation after mutation | The form's destination changes after persistence. |

This strategy avoids unnecessary table-wide rerenders for single-row actions while preventing stale assignments from remaining visible after server-side set replacement.

## Error Handling And User Feedback

All mutation hooks use the shared Relay error formatter, `getRelayErrorMessage`, with operation-specific fallback messages. The feedback conventions are:

- Success uses a success toast and describes the affected schedule, device, or target set.
- Validation uses a destructive toast and focuses the first invalid field.
- Mutation failures use a destructive toast with the server-derived message when available.
- Refresh failures after a successful bulk mutation explicitly say that the devices were saved but the lists could not be refreshed.
- Optimistic single-device failures rely on Relay rollback so the UI returns to the last confirmed server state.

Callbacks such as `onSettled`, `onSaved`, and `onFailed` let parent components coordinate dialogs, navigation, and optimistic controls without duplicating mutation state.

## Integration Notes For Maintainers

When changing these hooks, preserve the following invariants:

1. Treat `updateScriptScheduleMutation` as a full replacement input. A partial round trip can clear fields or silently apply schema defaults.
2. Keep event-driven schedules free of stale timing and reconnect values.
3. Preserve `timeReference`; dropping it can reinterpret device-local wall-clock schedules using the viewer's clock.
4. Keep live narrowing separate from deferred query narrowing. Bulk writes use the former, Relay connection updates use the latter.
5. Do not replace single-device optimistic updates with a page-wide refetch unless the mutation response no longer describes the exact row change.
6. Invalidate schedule data when a mutation changes device membership indirectly or changes the meaning of membership.
7. Keep autocomplete imperative and debounced so the schedule form does not suspend on each keystroke.
8. Handle observable completion in autocomplete so a completed query cannot leave the picker in a permanent loading state.
9. Preserve null versus empty custom-parameter values because null inherits script defaults while an empty array explicitly overrides them.
10. Keep route and GraphQL operation details in their existing application modules rather than duplicating them in the hooks.

## Relationship To The Schedule Feature

Schedule Hooks is the behavior layer between the schedule screens and the application data layer. The parent Scripts Schedule module owns the broader feature composition and schedule data types. Schedule Components consume the returned state and callbacks to render forms, tabs, pickers, archive controls, and run information. Shared device, script, timing, and platform utilities provide normalization without moving presentation responsibilities into this module.

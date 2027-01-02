# Schedule Device Assignment Types

The Schedule Device Assignment Types module defines the option contract and orchestration hook used by the schedule device picker. It coordinates assigning individual devices, assigning or removing all devices matching the current narrowing, and replacing a schedule's device-selection criteria.

The module is implemented by `useScheduleDeviceAssignment` in `apps/web/src/app/(app)/scripts/schedule/hooks/use-schedule-device-assignment.ts`. Although the module is categorized as a type module, its core component is a client-side React hook: the `UseScheduleDeviceAssignmentOptions` interface describes its inputs, while the hook owns mutation lifecycle, Relay-store updates, network refreshes, error reporting, and user feedback.

## Purpose And Scope

The hook provides a stable command surface for a schedule device-assignment editor. It separates two kinds of narrowing:

- **Live narrowing**: the filter and search values currently visible to the user. Bulk operations use these values at click time.
- **Deferred narrowing**: the filter and search values used by the mounted Relay picker queries. Store updates and refresh queries use these values because Relay connection records are keyed by them.

It also separates two write strategies:

- **Incremental writes**: adding or removing one device uses Relay optimistic updates and updates the affected row and count without a refetch.
- **Wholesale writes**: adding all, removing all, or saving criteria changes an assignment set that the client cannot completely infer. These operations expose busy state and refresh or invalidate Relay data as appropriate.

## Public Contract

### Use Schedule Device Assignment Options

`UseScheduleDeviceAssignmentOptions` is an internal TypeScript interface with the following fields:

| Field | Type | Role |
| --- | --- | --- |
| `scheduleId` | `string` | Identifies the schedule whose assignment is being edited. |
| `filter` | `DeviceFilterInput` | Live device filter shown by the picker. |
| `search` | `string` | Live search text shown by the picker. |
| `deferredFilter` | `DeviceFilterInput` | Filter used by the currently mounted picker queries. |
| `deferredSearch` | `string` | Search text used by the currently mounted picker queries. |

The hook returns the following operations and state:

| Member | Description |
| --- | --- |
| `busy` | `true` while a bulk assignment, bulk removal, or criteria save is in flight. |
| `isSavingCriteria` | Relay's in-flight state for the criteria mutation. |
| `addDevice(device)` | Optimistically assigns one device. |
| `removeDevice(device)` | Optimistically removes one device. |
| `addAllDevices()` | Assigns every device matching the live narrowing captured at click time. |
| `removeAllDevices()` | Removes every device matching the live narrowing captured at click time. |
| `saveCriteria(criteria, onSaved)` | Replaces the schedule's criteria and invokes `onSaved` after success. |
| `refreshLists()` | Re-reads both picker halves from the network using the deferred narrowing. |

The `device` argument to the single-device operations is the local `Device` type. The criteria argument is `ScheduleCriteria`; it is converted to the Relay mutation representation before submission.

## Architecture Overview

```mermaid
flowchart TD
    Picker["Schedule Device Picker"] --> Hook["useScheduleDeviceAssignment"]
    Hook --> Single["Single-device mutations"]
    Hook --> Bulk["Bulk assignment mutations"]
    Hook --> Criteria["Criteria mutation"]
    Hook --> Relay["Relay environment and store"]
    Hook --> Toast["Toast notifications"]
    Single --> Updaters["assignmentUpdaters"]
    Bulk --> Refresh["Network-only list refresh"]
    Criteria --> Invalidate["Schedule record invalidation"]
    Relay --> Queries["Picker connections"]
```

The hook is the boundary between picker interactions and the data layer. It imports device filtering and display helpers from the frontend core library, Relay mutation and query primitives, schedule-specific GraphQL documents, device-filter conversion utilities, assignment updater logic, and API error formatting.

## Dependency Responsibilities

| Dependency | Responsibility in this module |
| --- | --- |
| Frontend core `DeviceFilterInput` | Describes the device-picker filter input. |
| Frontend core `getDeviceName` | Produces the device label used in success toasts. |
| Frontend core `useToast` | Presents success and error feedback. |
| React `useCallback`, `useEffect`, and `useRef` | Stabilize handlers and publish only committed narrowing values. |
| Relay `useMutation` | Commits the five GraphQL mutations and exposes in-flight state. |
| Relay `useRelayEnvironment` and `fetchQuery` | Re-read picker data with a network-only policy after wholesale writes. |
| `assignmentUpdaters` | Applies the optimistic single-device assignment change to the relevant Relay connections. |
| `SCHEDULE_PICKER_CONNECTION_KEYS` | Identifies the schedule picker connections that receive single-device updates. |
| `DEVICE_PICKER_PAGE_SIZE` | Sets the first page size for both refresh queries. |
| `toRelayDeviceFilter` | Converts picker filter values into the GraphQL filter shape. |
| `toRelayCriteria` | Converts `ScheduleCriteria` into the criteria mutation input. |
| `getRelayErrorMessage` | Converts Relay errors into user-facing fallback messages. |

The GraphQL documents represent five distinct writes: add devices, remove devices, add all matching devices, remove all matching devices, and set schedule criteria. The picker refresh uses separate assigned and unassigned query documents so both sides of the picker reflect a wholesale change.

## Narrowing Model

The live and deferred values intentionally have different lifetimes and responsibilities.

```mermaid
flowchart LR
    Input["User changes filter or search"] --> Live["Live narrowing"]
    Live --> Capture["Committed effect updates live ref"]
    Capture --> BulkClick["Bulk click reads current live ref"]
    Live --> Transition["Deferred query transition"]
    Transition --> Mounted["Mounted Relay queries"]
    Mounted --> Deferred["Deferred narrowing ref"]
    Deferred --> StoreWrites["Connection updates and refresh variables"]
```

The live values are stored in `narrowingRef` from an effect rather than during render. This prevents an abandoned or replayed render from publishing a filter that is not actually visible. Since a click follows a committed render, the effect-backed ref supplies the live narrowing at the correct moment.

The deferred values are stored in `queryVarsRef`, also from an effect. `connectionNarrowing` converts these values into `{ filter, search }`, with an empty search normalized to `null`. This object is used for optimistic connection updates and for both network refreshes. Using live values for those operations during a transition could target a Relay connection that is not mounted on screen.

## Mutation Strategies

### Single-Device Assignment

`addDevice` and `removeDevice` submit one machine ID at a time. Each operation passes the schedule ID, a one-element `machineIds` array, the picker connection keys, the device ID, the desired assigned state, and the deferred connection narrowing to `assignmentUpdaters`.

The resulting behavior is deliberately optimistic:

1. Relay applies the row and count change immediately.
2. The server mutation settles against the same assignment change.
3. No list refetch is performed.
4. If the mutation fails, Relay removes the optimistic layer and restores the previous server state.
5. Success produces a device-specific toast using `getDeviceName`.

There is no global busy flag for these operations. A page-level lock would prevent independent picker rows from being changed while another row is settling.

### Bulk Assignment And Removal

`addAllDevices` and `removeAllDevices` read `narrowingRef.current` when the handler is invoked. They submit the live filter and search text, not the deferred query values, because the server operation is intended to apply to what the user is looking at at click time.

On success, each operation:

1. Reports the server-provided device count in a success toast.
2. Calls `refreshLists`.
3. Re-reads the assigned and unassigned picker halves with `fetchQuery` and `fetchPolicy: 'network-only'`.

The `busy` value includes both bulk mutations. This prevents a second wholesale operation from acting on a list that is about to be replaced.

### Criteria Save

`saveCriteria` converts the supplied `ScheduleCriteria` with `toRelayCriteria` and submits it with the schedule ID. The criteria mutation changes the rule that determines membership, including membership of future devices; its response does not provide the complete resulting device set.

Its Relay updater invalidates the schedule record. This invalidates all cached `assignedDevices` connections derived from that record, including connections with different narrowings or connections used by another schedule view. The next read must therefore obtain the new assignment from the network rather than displaying the previous criteria's device set.

On success, the hook displays a criteria-specific toast and invokes `onSaved`, allowing the caller to continue its navigation or form flow. Criteria save contributes to both `busy` and `isSavingCriteria`.

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Picker
    participant Hook
    participant Relay
    participant Server
    User->>Picker: Choose an assignment action
    Picker->>Hook: Invoke a returned handler
    alt Single-device change
        Hook->>Relay: Commit mutation with optimistic updater
        Relay-->>Picker: Render row and count immediately
        Relay->>Server: Submit one machine ID
        Server-->>Relay: Mutation result
    else Bulk change
        Hook->>Relay: Commit live filter and search
        Relay->>Server: Resolve matching devices
        Server-->>Relay: Return affected count
        Hook->>Relay: Fetch assigned and unassigned lists
        Relay->>Server: Network-only reads with deferred narrowing
        Server-->>Picker: Reconcile both picker halves
    else Criteria change
        Hook->>Relay: Commit converted criteria
        Relay->>Server: Replace schedule criteria
        Server-->>Relay: Return mutation result
        Hook->>Relay: Invalidate schedule record
        Relay-->>Picker: Force a later network read
    end
    Hook-->>User: Show success or error toast
```

## Refresh Behavior

`refreshLists` constructs one variable object:

- `scheduleId`
- the converted deferred filter
- the deferred search, or `null` when empty
- `first: DEVICE_PICKER_PAGE_SIZE`
- `after: null`

It uses that object for both `scheduleDevicePickerRelayQuery` and `scheduleDevicePickerRelayAssignedQuery`. The two subscriptions are independent, and both attach the same error handler. This is intentional: a successful mutation followed by a failed refresh must still tell the user that the lists may not represent the newly saved assignment.

The refresh fallback is `Devices were saved, but the lists could not be refreshed`. Mutation-specific failures use narrower fallbacks such as `Failed to assign device`, `Failed to unassign devices`, or `Failed to save device criteria`.

## State And Concurrency Rules

The hook exposes `busy` as:

```typescript
const busy = isAddingAll || isRemovingAll || isSavingCriteria;
```

This state excludes single-device writes because those are row-scoped and optimistic. It includes every wholesale write because each can replace the assignment set and make the currently displayed connections stale.

All action handlers are memoized with `useCallback`. The narrowing callback has an empty dependency list because it reads the latest committed values from `queryVarsRef`. Mutation callbacks depend on the relevant Relay commit function, schedule ID, toast function, error handler, and refresh or connection helpers they use.

## Error And Feedback Contract

Every mutation supplies `onCompleted` and `onError` callbacks:

- Success callbacks show a success toast with the affected device, count, or criteria outcome.
- Error callbacks call `getRelayErrorMessage` with a mutation-specific fallback and show a destructive error toast.
- Refresh query errors use the shared refresh fallback and are reported independently for each query.
- Single-device failures rely on Relay to remove the optimistic layer; the hook does not implement a second rollback path.

## Operational Considerations

When modifying this module, preserve the distinction between the two narrowing pairs. Bulk mutation variables should continue to use the committed live values, while Relay connection updates and refresh queries should continue to use the deferred values that identify mounted connections.

Changes to the single-device path should account for optimistic-store semantics and connection keys. Changes to wholesale operations should account for stale assigned and unassigned lists, the device count returned by the server, and the possibility that a refresh fails after the mutation succeeds.

Changes to criteria saving should retain schedule-record invalidation unless the mutation response is expanded to describe every affected device connection. A criteria response containing only rule information and a count cannot safely reconstruct the members of every cached connection.

## Related Module Concepts

The hook consumes schedule criteria conversion and schedule device-filter conversion from the schedule scripting area, and it shares device-picker connection-update behavior with the device selector. Those implementations are represented in the supplied module tree as the Schedule Criteria Types, Schedule Device Filters Types, and shared device-selector components. No links are included here because their generated documentation files were not part of this documentation run.

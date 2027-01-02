# Bundle Device Assignment

The Bundle Device Assignment module provides the device-selection workflow for software bundles. It exposes a React hook that coordinates single-device assignment, single-device removal, filter-scoped bulk operations, Relay store updates, network refreshes, concurrency guards, and user notifications.

The module is implemented in [`use-bundle-device-assignment.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-form/use-bundle-device-assignment.ts). It is a child of the software action form hooks area and is used by the bundle device picker rather than being a standalone page or service.

## Purpose And Scope

Bundle Device Assignment keeps the UI representation of a software bundle's assigned and available devices synchronized with mutations against the GraphQL API. It supports two operation classes:

- **Single-device operations:** Add or remove one device using an optimistic Relay update.
- **Bulk operations:** Add or remove every device matching the current filter and search, with the server resolving the complete candidate set.

The distinction is important. The picker is paginated, so the browser cannot safely construct a complete bulk-operation input from the rows it has loaded. Bulk mutations therefore receive the narrowing criteria and are followed by network-only reads of both picker lists.

## Position In The Frontend

The hook sits between the software action form and shared device-picker infrastructure. The form supplies the draft bundle identifier and two versions of the picker narrowing: the live values visible to the user and the deferred values used by the mounted Relay connections.

```mermaid
flowchart TD
    Form["Software Action Form"] --> Hook["Bundle Device Assignment Hook"]
    Hook --> Relay["Relay Mutations And Queries"]
    Hook --> Updaters["Assignment Store Updaters"]
    Hook --> Toast["Toast Notifications"]
    Relay --> GraphQL["Software Bundle GraphQL API"]
    Updaters --> Connections["Assigned And Available Device Connections"]
    Connections --> Picker["Bundle Device Picker"]
```

The module consumes functionality from the frontend core packages and local application utilities:

| Dependency | Role in Bundle Device Assignment |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core/components/features` | Supplies `DeviceFilterInput` and `getDeviceName`. |
| `@flamingo-stack/openframe-frontend-core/hooks` | Supplies `useToast`. |
| React | Supplies stable callbacks, effects, and mutable refs. |
| `react-relay` | Supplies GraphQL documents, mutation commits, the Relay environment, and network reads. |
| Local device selector helpers | Supply connection keys, narrowing types, page size, and optimistic assignment updates. |
| Local error and formatting helpers | Convert API failures to user-facing messages and pluralize bulk-result counts. |

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The exact package version is pinned in the repository dependency metadata; this module specifically uses its feature and hook exports described above.

## Public Hook Contract

The hook accepts `UseBundleDeviceAssignmentOptions`:

| Option | Type | Meaning |
| --- | --- | --- |
| `bundleId` | `string` | Identifier of the draft software bundle targeted by every mutation. |
| `filter` | `DeviceFilterInput` | Current filter shown in the picker and sent by a bulk action at click time. |
| `search` | `string` | Current search text shown in the picker and sent by a bulk action at click time. |
| `deferredFilter` | `DeviceFilterInput` | Filter used by the mounted Relay picker queries and connection records. |
| `deferredSearch` | `string` | Search text used by the mounted Relay picker queries and connection records. |

It returns:

| Return value | Description |
| --- | --- |
| `busy` | `true` while an add-all or remove-all mutation is in flight. |
| `addDevice(device)` | Optimistically assigns one device to the bundle. |
| `removeDevice(device)` | Optimistically removes one device from the bundle. |
| `addAllDevices()` | Assigns all server-side matches for the current live narrowing. |
| `removeAllDevices()` | Removes all server-side matches for the current live narrowing. |

The hook does not expose single-row loading state. Single-row writes use the optimistic Relay layer for immediate visual state and maintain an internal per-device guard only to prevent duplicate clicks while a write is pending.

## Internal State Model

The module maintains three categories of state and references:

1. **Bulk busy state:** Relay reports whether either wholesale mutation is active. This state locks the picker because bulk operations replace many rows beneath the user.
2. **Per-device in-flight guard:** A `Set<string>` tracks device identifiers with an outstanding single-device mutation. A second click for the same device is ignored until completion or failure.
3. **Narrowing snapshots:**
   - The live narrowing ref is updated after committed renders and is read when a bulk button is clicked.
   - The query-variable ref tracks the deferred narrowing used to read the Relay connections and is used for store patches and refreshes.

This separation prevents two common consistency errors: sending a stale filter to the server and patching a Relay connection with variables that do not identify the connection currently displayed.

```mermaid
flowchart LR
    Live["Live Filter And Search"] --> LiveRef["Committed Live Narrowing Ref"]
    Deferred["Deferred Filter And Search"] --> QueryRef["Mounted Query Narrowing Ref"]
    LiveRef --> Bulk["Bulk Mutation Variables"]
    QueryRef --> Patch["Connection Store Patch"]
    QueryRef --> Refresh["Network Refresh Variables"]
```

## GraphQL Operations

The hook defines four GraphQL mutations:

| Mutation | Variables | Payload used by the hook | Behavior |
| --- | --- | --- | --- |
| `addDevicesToSoftwareBundle` | `bundleId`, `machineIds` | `id` | Adds one device in this hook, with a one-element machine ID list. |
| `removeDevicesFromSoftwareBundle` | `bundleId`, `machineIds` | `id` | Removes one device in this hook, with a one-element machine ID list. |
| `addAllDevicesToSoftwareBundle` | `bundleId`, `filter`, `search` | `id`, `deviceCount` | Adds every server-side match for the current narrowing. |
| `removeAllDevicesFromSoftwareBundle` | `bundleId`, `filter`, `search` | `id`, `deviceCount` | Removes every server-side match for the current narrowing. |

For single-device mutations, the payload intentionally reads only `id`. The device count is adjusted by a delta through the assignment updater rather than accepting an absolute count from a response. This avoids an older response overwriting a newer count when concurrent responses arrive out of order.

For bulk mutations, the returned count is used only for the success toast. The client does not attempt to infer which paginated rows changed from that count.

## Single-Device Assignment Flow

`addDevice` and `removeDevice` follow the same sequence:

1. Ignore the event if a bulk operation is active.
2. Ignore the event if that device already has a pending single-device mutation.
3. Mark the device as in flight.
4. Commit the corresponding GraphQL mutation with the bundle ID and one machine ID.
5. Apply the shared assignment updater to the assigned and available connections using the deferred query narrowing.
6. On success, clear the guard and show a device-specific success toast.
7. On failure, clear the guard, show the normalized API error, and allow Relay to discard the optimistic layer.

```mermaid
flowchart TD
    Click["User Clicks Add Or Remove"] --> Guard{"Bulk Busy Or Device In Flight?"}
    Guard -->|"Yes"| Ignore["Ignore Click"]
    Guard -->|"No"| Mark["Mark Device In Flight"]
    Mark --> Commit["Commit Single-Device Mutation"]
    Commit --> Optimistic["Apply Optimistic Assignment Update"]
    Optimistic --> Result{"Mutation Result"}
    Result -->|"Success"| Success["Clear Guard And Show Success Toast"]
    Result -->|"Failure"| Failure["Clear Guard, Show Error, Drop Optimistic Layer"]
```

The optimistic update is intentionally rendered once. Relay displays the optimistic change immediately and reapplies the same updater when the real response arrives. If the request fails, Relay removes the optimistic layer so the row and related count return to the last server-backed state.

## Bulk Assignment Flow

`addAllDevices` and `removeAllDevices` read the live narrowing from a ref at the moment the callback runs. The filter is converted with `toRelayDeviceFilter`, and an empty search string is normalized to `null` for GraphQL.

The server resolves all matching devices. This is safer than assembling IDs from the currently loaded page because the picker may contain only a subset of matching devices.

```mermaid
sequenceDiagram
    participant User as User
    participant Hook as Bundle Device Assignment
    participant API as GraphQL API
    participant Relay as Relay Environment
    participant Picker as Device Picker

    User->>Hook: Click bulk action
    Hook->>Hook: Read live filter and search
    Hook->>API: Submit bundle ID and narrowing
    API-->>Hook: Return bundle ID and device count
    Hook->>User: Show selected count toast
    Hook->>Relay: Network-only read of available list
    Hook->>Relay: Network-only read of assigned list
    Relay-->>Picker: Replace both displayed connections
```

While a bulk mutation is active, `busy` is true. The hook also checks a ref inside the event handlers, not only through rendered button state. This protects against an event delivered to a row between the start of the mutation and the next React render.

After a successful bulk operation, `refreshLists` reads both the available and assigned picker queries with:

- the deferred filter and search used by the mounted connections,
- `DEVICE_PICKER_PAGE_SIZE` as `first`,
- `null` as `after`, and
- Relay's `network-only` fetch policy.

Refresh failures are reported separately as “Devices were saved, but the lists could not be refreshed,” because the mutation may already have succeeded even if either follow-up read fails.

## Narrowing And Connection Consistency

The module deliberately uses two narrowing snapshots for different purposes:

| Snapshot | Captured from | Used for | Why |
| --- | --- | --- | --- |
| Live narrowing | `filter` and `search` | Bulk mutation variables | Represents what the user sees when clicking the action. |
| Query narrowing | `deferredFilter` and `deferredSearch` | Optimistic connection updates and refresh queries | Matches the variables that keyed the mounted Relay connection records. |

A filter is converted to the Relay-compatible shape before it is sent or used to identify a connection. Search values are sent as `null` when empty. This normalization keeps the mutation and connection variable shapes consistent.

```mermaid
flowchart TD
    UserView["User-Visible Filter And Search"] --> BulkInput["Bulk Mutation Input"]
    MountedQuery["Mounted Picker Query Variables"] --> ConnectionKey["Relay Connection Narrowing"]
    ConnectionKey --> SinglePatch["Single-Row Optimistic Patch"]
    ConnectionKey --> ListRefresh["Bulk List Refresh"]
```

## Error Handling And Notifications

All mutation errors pass through `getRelayErrorMessage` with an operation-specific fallback. The hook displays destructive error toasts for:

- failed single-device assignment,
- failed single-device removal,
- failed bulk assignment,
- failed bulk removal, and
- failed post-bulk list refreshes.

Successful single-device actions identify the device using `getDeviceName`. Successful bulk actions use `pluralize` with the server-returned `deviceCount`, producing grammatically correct messages for one or many devices.

## Concurrency And Failure Semantics

The module's concurrency policy is intentionally asymmetric:

- **Single-device writes may proceed for different devices concurrently.** Each device has its own in-flight guard.
- **Repeated writes for the same device are suppressed.** This prevents an add and remove from racing before the first server operation has settled.
- **Bulk writes lock the picker.** They replace the assignment set based on a server-side query and cannot safely overlap row-level changes.
- **Bulk results are refreshed from the network.** The hook does not reconstruct the resulting assigned and available lists locally.
- **Single-device failures roll back through Relay.** No manual rollback state is needed because the optimistic layer is removed on failure.

## Integration Guidance

Consumers should treat the hook as the action layer for a bundle device picker:

1. Pass the draft bundle ID associated with the currently edited form.
2. Pass the picker’s live filter and search values.
3. Pass the deferred values used by the mounted assigned and available queries.
4. Bind `addDevice` and `removeDevice` to row actions.
5. Bind `addAllDevices` and `removeAllDevices` to bulk controls.
6. Use `busy` to disable or otherwise lock bulk-sensitive picker interactions.

The consumer should not create a client-side list of all matching device IDs for bulk actions, and should not substitute live narrowing for deferred narrowing when updating Relay connections.

## Operational Checklist

When changing this module, verify the following:

- Every mutation includes the current `bundleId`.
- Bulk mutations use the live narrowing captured at click time.
- Connection patches and post-bulk reads use the deferred narrowing.
- Empty search values become `null` in GraphQL variables.
- Single-device updates remain optimistic and per-device guarded.
- Bulk operations remain locked until their mutation settles.
- Both assigned and available lists are refreshed after a successful bulk operation.
- Mutation and refresh errors remain distinguishable to users.
- Success counts come from the server response rather than paginated client state.

## Source Reference

- [Bundle Device Assignment source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-form/use-bundle-device-assignment.ts)

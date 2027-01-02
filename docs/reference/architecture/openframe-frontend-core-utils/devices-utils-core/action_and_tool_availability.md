# Action And Tool Availability

The Action And Tool Availability module is the device-action policy boundary for the web application. It converts a device's lifecycle status, current connectivity, tool connections, and timestamps into safe, UI-ready decisions for remote operations, device management, and Fleet-backed screens.

The module is implemented in [`device-action-utils.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-action-utils.ts). Its central contract is `DeviceActionAvailability`, returned by `getDeviceActionAvailability`.

## Purpose and Scope

The module provides four related capabilities:

- Normalizes operating-system and connectivity checks.
- Determines whether remote actions can be dispatched to a device.
- Enforces lifecycle rules for editing and deleting device records.
- Extracts and indexes MeshCentral and Fleet MDM identifiers without treating stale connections as usable targets.

It is a presentation and policy utility, not an action executor. Consumers use its booleans to enable or disable controls and use its returned identifiers when an enabled handler starts a remote operation.

## Position in the Device Utilities

Action And Tool Availability sits below the device-facing screens and alongside other device utilities such as tool-connection status, command construction, menu presentation, and Fleet host mapping.

```mermaid
flowchart TD
    DeviceScreens["Device Screens"] --> ActionPolicy["Action And Tool Availability"]
    ActionPolicy --> DeviceModel["Device Model"]
    ActionPolicy --> ToolConnections["Tool Connections"]
    ActionPolicy --> StatusHelpers["Frontend Core Status Helpers"]
    ActionPolicy --> RemoteControls["Remote Shell, Desktop, Files, Scripts, Reboot"]
    ActionPolicy --> LifecycleControls["Edit, Delete, Force Delete"]
    ActionPolicy --> FleetScreens["Monitoring and Policy Screens"]
```

The module consumes shared frontend-core helpers for operating-system normalization, connectivity, lifecycle status, and UI status conversion. It also consumes the local tool-connection state helper, which classifies missing, disconnected, error, and usable connections.

## Core Contract

`DeviceActionAvailability` contains three groups of information:

| Group | Fields | Meaning |
| --- | --- | --- |
| Remote action flags | `remoteShellEnabled`, `remoteControlEnabled`, `manageFilesEnabled`, `runScriptEnabled`, `rebootEnabled` | Whether the corresponding device action should be enabled. |
| Lifecycle action flags | `editDisplayNameEnabled`, `deleteEnabled`, `forceDeleteEnabled` | Whether a record-management action is valid for the device's lifecycle state. |
| Handler and state data | `meshcentralAgentId`, `isOnline` | The MeshCentral identifier passed to handlers and the normalized current connectivity state. |

The result deliberately distinguishes `isOnline` from action readiness. A device can be online while still being unable to accept a remote action because it is pending management or because its MeshCentral connection is stale or unavailable.

## Availability Pipeline

`getDeviceActionAvailability` computes shared state once and uses it to populate all action flags. MeshCentral-backed operations require both device reachability and a live MeshCentral connection. Run Script currently requires only device reachability.

```mermaid
flowchart TD
    InputDevice["Device"] --> Connectivity["Normalize Connectivity"]
    InputDevice --> Lifecycle["Read Lifecycle Status"]
    InputDevice --> MeshConnection["Find MeshCentral Connection"]
    MeshConnection --> ConnectionState["Classify Tool Connection"]
    Connectivity --> Reachability["Managed and Online"]
    Lifecycle --> Reachability
    ConnectionState --> MeshReady["MeshCentral Ready"]
    Reachability --> MeshReady
    MeshReady --> RemoteFlags["Remote Action Flags"]
    Reachability --> ScriptFlag["Run Script Flag"]
    Lifecycle --> RecordFlags["Edit and Delete Flags"]
    MeshConnection --> AgentId["MeshCentral Agent ID"]
    Connectivity --> OnlineFlag["isOnline"]
```

## Remote Action Rules

### Device Reachability

`isDeviceOnline` delegates to the shared `isDeviceConnected` helper using the device's `connectivity` field. The lifecycle `status` is not used as a substitute for current connectivity. A null or missing connectivity value is treated as offline.

`canRunRemoteActions` then requires both conditions:

1. The lifecycle status is managed. The shared `isManagedStatus` helper accepts the current `MANAGED` state and the legacy `ONLINE` and `OFFLINE` states.
2. The device is online according to `connectivity`.

A `PENDING` device is therefore not reachable for action purposes even if its connectivity field reports online. This mirrors the backend dispatch rule while keeping the device details UI consistent.

### MeshCentral-Backed Actions

The following flags share the `meshcentralReady` decision:

- `remoteShellEnabled`
- `remoteControlEnabled`
- `manageFilesEnabled`
- `rebootEnabled`

MeshCentral is ready only when all of the following are true:

- A MeshCentral tool connection exists.
- The connection has an agent tool ID.
- The connection state is `live`.
- The device is managed and currently online.
- The connection's own status is not `offline`.

The connection-state helper treats a connection without an agent ID as `pending`, and `DISCONNECTED` or `ERROR` as `disconnected`. Other statuses with an agent ID are treated as live by that helper. The explicit offline check in this module adds a defensive block for a lowercase or otherwise case-variant `offline` status.

The same readiness rule applies to reboot because reboot uses the MeshCentral control socket rather than a separate device capability.

### Run Script

`runScriptEnabled` is based on `canRunRemoteActions`, not on MeshCentral readiness. A managed, online device may run a script even if its MeshCentral connection is unavailable. The implementation documents this as the native Scripts flow's current behavior and leaves room to add an OpenFrame RMM-agent requirement when that flow is wired to such an agent.

## Lifecycle Action Rules

Lifecycle actions operate on the device record rather than on a live remote session.

| Device status | Edit display name | Delete | Force delete | Interpretation |
| --- | ---: | ---: | ---: | --- |
| `DELETED` | No | No | No | Read-only record in the Trash. |
| `ARCHIVED` | No | Yes | No | Legacy archived record; editing is blocked, but it is not already deleted. |
| `PENDING_DELETION` | No | No | Yes | Uninstall is already scheduled; force delete is the recovery path. |
| Any other status | Yes | Yes | No | Normal record-management path. |

Status comparisons for deletion and display-name editing are case-insensitive. `isDeletedDevice` additionally converts legacy `ARCHIVED` input through the shared UI status conversion, so callers that need the canonical deleted-record interpretation can use that helper.

Deletion is intentionally two-stage. `canDeleteDevice` prevents a second delete request after deletion has started or completed. `canForceDeleteDevice` exposes force delete only while uninstall is pending, covering devices that are lost, destroyed, or unable to come back online.

## Tool Connection Helpers

### Selecting a Tool Connection

`getToolConnection` searches the optional `toolConnections` array for an exact tool type of `MESHCENTRAL` or `FLEET_MDM`. It returns the first matching connection or `undefined` when the array is missing or no connection matches.

### MeshCentral Agent ID

`getMeshCentralAgentId` returns the selected MeshCentral connection's `agentToolId`. It does not itself verify that the connection is live. This pass-through is intentional: the availability result provides the ID for handlers, while `remoteShellEnabled`, `remoteControlEnabled`, `manageFilesEnabled`, and `rebootEnabled` determine whether those handlers should be offered.

Consumers should not infer action readiness from the presence of this ID alone because disconnected or error connections can retain stale identifiers.

### Fleet Host ID

`getFleetHostId` returns a numeric Fleet host ID only when the Fleet connection is classified as `live`. It rejects:

- Missing connections.
- Connections without an agent tool ID.
- `DISCONNECTED` and `ERROR` connections.
- Non-numeric agent tool IDs.

This prevents stale Fleet IDs from reintroducing torn-down devices into monitoring, onboarding, policy, or live-query selection flows.

## Fleet Device Indexing

`indexDevicesByFleetHostId` creates a `Map<number, Device>` for screens that begin with a Fleet host and need to locate the corresponding OpenFrame device.

Only devices with a valid, live Fleet host ID are inserted. If multiple device records share a Fleet host ID, the record with the most recent `lastSeen` or legacy `last_seen` timestamp wins. Missing timestamps resolve to the Unix epoch, so a device without a last-seen value cannot displace a device with a real observation.

```mermaid
flowchart LR
    Devices["Device List"] --> FleetId["Get Live Fleet Host ID"]
    FleetId -->|"No ID"| Skip["Skip Device"]
    FleetId -->|"Valid ID"| Existing["Check Existing Map Entry"]
    Existing --> Newer{{"More Recently Seen?"}}
    Newer -->|"Yes"| Replace["Replace Map Entry"]
    Newer -->|"No"| Keep["Keep Existing Entry"]
    Replace --> FleetMap["Fleet Host ID Map"]
    Keep --> FleetMap
```

This conflict-resolution rule accounts for re-enrollment: a new OpenFrame device record can carry the same Fleet host ID while an older record still retains its connection.

## Operating-System Normalization

`isWindowsDevice` checks the first available operating-system field in this order:

1. `platform`
2. `osType`
3. `operating_system`

The selected value is passed to the shared `normalizeOSType` helper and compared with the canonical `WINDOWS` value. The function accepts a `Pick<Device, ...>` shape, so callers need to provide only the operating-system fields required for the decision.

Although this helper is colocated with action availability, it is not currently used by `getDeviceActionAvailability`. It is available to device action consumers that need Windows-specific presentation or behavior.

## State and Decision Matrix

The following matrix summarizes the most important combinations. `Mesh live` means a MeshCentral connection has an agent ID and is not classified as disconnected or errored.

| Managed | Online | Mesh live | Mesh status offline | Remote actions | Run Script |
| ---: | ---: | ---: | ---: | ---: | ---: |
| No | Yes | Yes | No | Disabled | Disabled |
| Yes | No | Yes | No | Disabled | Disabled |
| Yes | Yes | No | No | Disabled | Enabled |
| Yes | Yes | Yes | Yes | Disabled | Enabled |
| Yes | Yes | Yes | No | Enabled | Enabled |

The matrix describes only remote-operation flags. Edit, delete, and force-delete decisions depend independently on lifecycle status.

## Consumer Guidance

- Use `getDeviceActionAvailability(device)` as the single source for action-control state instead of duplicating status and connectivity checks in individual components.
- Use `meshcentralAgentId` only together with the relevant enabled flag.
- Treat `isOnline` as current connectivity, not proof that the device is managed or remotely actionable.
- Use `getFleetHostId` when a Fleet identifier will target a device. Do not read `agentToolId` directly for this purpose.
- Use `indexDevicesByFleetHostId` when resolving Fleet-originated records in bulk, preserving its most-recent-observation rule.
- Keep lifecycle controls separate from remote controls: a device can be eligible for deletion while being offline, and it can be online while still pending management.

## Failure-Safety Properties

The module favors disabling an action when evidence is incomplete or stale:

- Missing connectivity is offline.
- Pending lifecycle status blocks remote operations.
- Missing tool IDs are not targetable.
- Disconnected and error tool connections are not live.
- Stale Fleet host IDs are excluded from Fleet indexing.
- Deleted and pending-deletion records cannot be edited or deleted again.
- Force delete is unavailable unless deletion is already pending.

These defaults reduce the risk of opening a remote tunnel to a stale agent, dispatching work to a device that the backend will refuse, or mutating a record that is already in the Trash.

## Maintenance Notes

When adding a new device action, place its policy in `getDeviceActionAvailability` if it is a device-level action surfaced by multiple screens. Reuse the existing intermediate decisions where possible:

- `isOnline` for current connectivity.
- `reachable` for managed-and-online dispatch eligibility.
- `meshcentralReady` for MeshCentral control-socket actions.
- Lifecycle helpers for record mutation rules.

If backend dispatch requirements change, update the shared policy here and keep the UI's enabled state aligned with the backend's acceptance criteria. If a new tool connection type is introduced, extend `getToolConnection` and define whether its identifier must be live before it can be used.

## Source Reference

- [Action And Tool Availability implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-action-utils.ts)

# Action And Tool Availability

## Purpose

This utility is the policy boundary for device actions. `getDeviceActionAvailability` converts lifecycle status, connectivity, and tool-connection state into one `DeviceActionAvailability` result consumed by device menus and action handlers.

## Action Rules

- `isDeviceOnline` uses current `connectivity`, not lifecycle status.
- Remote shell, remote control, file management, and reboot require a managed, online device and a live MeshCentral connection with a usable agent identifier.
- Run Script requires a managed, online device and currently does not require MeshCentral.
- Deleted, archived, and pending-deletion records cannot be renamed.
- Delete is unavailable for `DELETED` and `PENDING_DELETION`; force delete is available only for `PENDING_DELETION`.

`isOnline` is intentionally weaker than action readiness: an online device may still be pending management or have a stale tool connection.

## Fleet Resolution

`getFleetHostId` returns a numeric host ID only for a live Fleet MDM connection. `indexDevicesByFleetHostId` excludes missing or stale connections and resolves duplicate host IDs by retaining the device with the latest `lastSeen` or `last_seen` timestamp.

## Data Flow

```mermaid
flowchart TD
    Device["Device record"] --> Connectivity["Connectivity"]
    Device --> Lifecycle["Lifecycle status"]
    Device --> Mesh["MeshCentral connection"]
    Connectivity --> Reachable["Managed and online"]
    Lifecycle --> Reachable
    Mesh --> Live["Live tool connection"]
    Reachable --> Remote["Remote action flags"]
    Live --> Remote
    Lifecycle --> RecordActions["Edit, delete, force delete"]
    Device --> Fleet["Live Fleet host mapping"]
```

## Core Contract

`DeviceActionAvailability` contains remote-action flags, lifecycle-action flags, `meshcentralAgentId`, and normalized `isOnline`. Consumers should use the flags rather than infer readiness from an ID alone.

## Source

[Implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-action-utils.ts)
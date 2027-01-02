# Monitoring Query Device Row Types

The Monitoring Query Device Row Types module defines the normalized row contract used by the Query Details **Assigned Devices** table. It combines identity, organization, operating-system, status, connectivity, and tag information for a Fleet host and its corresponding device-registry record.

The module is type-only: it does not fetch data, merge records, calculate status, or render UI. Those responsibilities belong to the query and device features that construct and consume these rows.

## Module Location

The source file is `apps/web/src/app/(app)/monitoring/query/types/query-device-row.ts`.

The module exports two interfaces:

- `QueryDeviceTag`, which represents one device tag.
- `QueryDeviceRow`, which represents one row in the Assigned Devices table.

## Role in the Monitoring Query Feature

A query can be assigned to Fleet hosts while the device registry contains additional presentation and operational information. `QueryDeviceRow` is the boundary model that gives the table one consistent shape regardless of whether a host has a matching device record.

```mermaid
flowchart LR
    FleetHosts["Assigned Fleet Hosts"] --> RowBuilder["Query Row Builder"]
    DeviceRegistry["Device Registry"] --> RowBuilder
    RowBuilder --> QueryDeviceRow["QueryDeviceRow"]
    QueryDeviceRow --> AssignedDevices["Assigned Devices Table"]
    QueryDeviceRow --> StatusFilter["Status Funnel"]
    QueryDeviceRow --> TagFilter["Tag Filtering"]
```

## Exported Contracts

### Query Device Tag

`QueryDeviceTag` is the smallest contract in the module. It preserves a tag as a key-value pair:

| Property | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Tag name or namespace. |
| `value` | `string` | Tag value associated with the key. |

Tags are represented as an array on each row. The interface does not enforce uniqueness, ordering, normalization, or a restricted vocabulary.

### Query Device Row

`QueryDeviceRow` contains the data required to identify and display an assigned device, filter it, and show its current operational state.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable row or device identifier used by consumers. |
| `hostname` | `string` | Hostname associated with the assigned Fleet host. |
| `name` | `string` | Display name. The normal source is the device name produced by `getDeviceName`; if no device record exists, the Fleet host name is used. |
| `deviceType` | `string \| undefined` | Device type when available. |
| `organization` | `string \| undefined` | Organization name when the device is associated with one. |
| `organizationImageUrl` | `string \| null \| undefined` | Organization image URL, when configured or returned. |
| `organizationImageHash` | `string \| null \| undefined` | Organization image hash, when available for cache or identity purposes. |
| `osType` | `string \| undefined` | Operating-system type when known. |
| `status` | `string` | Status used by the STATUS funnel, such as `MANAGED` or `PENDING`. Legacy display values may use `ONLINE` or `OFFLINE`. |
| `connectivity` | `string \| null` | Current connectivity, normally `ONLINE` or `OFFLINE`; `null` means the device has never reported or no device record exists for the host. |
| `lastSeen` | `string \| undefined` | Timestamp or serialized last-seen value when available. |
| `machineId` | `string \| undefined` | Machine identifier when the registry provides one. |
| `fleetHostId` | `number` | Numeric identifier of the Fleet host. |
| `tags` | `QueryDeviceTag[]` | Tags associated with the row. |

## Data Ownership And Fallbacks

The row model intentionally distinguishes between missing values represented by `undefined`, explicitly empty values represented by `null`, and required values.

- Required identity fields are `id`, `hostname`, `name`, `status`, `fleetHostId`, and `tags`.
- Optional descriptive fields use `undefined` when the upstream source does not provide a value.
- Organization image fields allow both `null` and `undefined`, preserving the difference between an explicit empty image value and an omitted value.
- `connectivity` uses `null` for a known no-value state: a host has never reported or has no matching device record.
- `name` is always present because the row builder falls back to the Fleet host name when a device record is unavailable.

This distinction lets presentation code avoid treating an unreported device as equivalent to a device that is currently offline.

## Status And Connectivity Semantics

`status` and `connectivity` represent different dimensions of a row:

- `status` is the workflow or management state used by the STATUS funnel. Examples include `MANAGED` and `PENDING`.
- `connectivity` is the current online state and is expected to contain `ONLINE`, `OFFLINE`, or `null`.
- A legacy display can expose online state as `status`, but the row contract retains `connectivity` separately so current connectivity does not overwrite management status.

The two fields should therefore not be merged into one filter or displayed as interchangeable values without an explicit compatibility rule.

```mermaid
flowchart TD
    Row["QueryDeviceRow"] --> Status["status"]
    Row --> Connectivity["connectivity"]
    Status --> Funnel["STATUS Funnel"]
    Connectivity --> Presence["Current Presence Display"]
    StatusNote["Managed or pending state"] --> Status
    ConnectivityNote["Online, offline, or no report"] --> Connectivity
```

## Row Construction Flow

The module comment describes a merge between the query's assigned Fleet hosts, obtained through `getQueryHosts`, and the device registry. The resulting row is enriched for table display and filtering.

```mermaid
sequenceDiagram
    participant Query as Query Details
    participant Fleet as Fleet Host Source
    participant Registry as Device Registry
    participant Builder as Row Builder
    participant Table as Assigned Devices Table
    Query->>Fleet: Load assigned hosts
    Query->>Registry: Load device records
    Fleet-->>Builder: Return host identity and host name
    Registry-->>Builder: Return device display and operational data
    Builder->>Builder: Match host and device records
    Builder->>Builder: Apply name and connectivity fallbacks
    Builder-->>Table: Provide QueryDeviceRow array
    Table->>Table: Render rows and apply filters
```

## Merge Behavior

A conforming row builder should follow these principles:

1. Preserve the Fleet host identity in `fleetHostId`.
2. Preserve the host name in `hostname`.
3. Prefer the device-registry display name produced by `getDeviceName`.
4. Fall back to the Fleet host name for `name` when no device record is available.
5. Copy organization and image metadata when present.
6. Keep management `status` separate from current `connectivity`.
7. Set `connectivity` to `null` when the host has no device record or has never reported.
8. Preserve the device's `lastSeen`, `machineId`, and tags when available.
9. Emit the complete row shape even when optional enrichment is absent.

The type contract does not specify the matching algorithm or conflict resolution strategy. Those choices remain with the consuming query implementation.

## Missing Device Records

A Fleet host can remain an assigned row even when the device registry has no corresponding record. This is why the contract includes both required Fleet-originated identity and optional device-originated enrichment.

For such a row:

- `fleetHostId` and `hostname` remain available.
- `name` falls back to the Fleet host name.
- Device-specific optional fields can be `undefined`.
- `connectivity` is `null`.
- `tags` remains an array, typically empty when no tags are available.

This behavior allows the Assigned Devices table to show assignment coverage and pending registration instead of silently dropping hosts.

## Consumer Expectations

Consumers of `QueryDeviceRow` should:

- Use `id` or `fleetHostId` as the row identity according to the surrounding table contract.
- Render `name` rather than independently reconstructing the display-name fallback.
- Treat `undefined` and `null` according to the field semantics above.
- Use `status` for management-state filtering.
- Use `connectivity` for online or offline presentation.
- Render tags from `tags` without assuming a particular order.
- Avoid deriving a device's existence solely from `connectivity`, because `null` also represents a host that has not reported.

## Example Shape

The following example illustrates the contract without prescribing a particular API payload or component implementation.

```typescript
const row: QueryDeviceRow = {
  id: "device-123",
  hostname: "host-01",
  name: "Accounting Laptop",
  deviceType: "laptop",
  organization: "Example Organization",
  organizationImageUrl: null,
  organizationImageHash: undefined,
  osType: "macOS",
  status: "MANAGED",
  connectivity: "ONLINE",
  lastSeen: "2025-01-15T10:30:00Z",
  machineId: "machine-456",
  fleetHostId: 42,
  tags: [
    { key: "department", value: "accounting" },
    { key: "environment", value: "production" },
  ],
};
```

## Type Design Considerations

### Required Versus Optional Data

Required fields describe the minimum information needed for a stable table row. Optional fields represent enrichment that can be absent because a host is pending, a device has not reported, or an upstream integration omits the value.

### Strings For External Status Values

`status`, `connectivity`, `deviceType`, and `osType` are strings rather than local unions or enums. This keeps the row compatible with values supplied by Fleet, the device registry, and legacy display paths, but it also means consumers must validate or normalize values before relying on a closed set.

### Array-Based Tags

Tags use a dedicated interface rather than an object map. This preserves repeated keys if the source permits them and retains the source ordering. Consumers that need lookup semantics should build that index explicitly.

### Stable Boundary Model

The interface is a presentation-oriented boundary rather than a raw API response. It gives table code one predictable shape and centralizes fallback expectations without coupling the table to the details of either the Fleet host source or the device registry.

## Failure And Edge Cases

| Case | Expected row behavior |
| --- | --- |
| Host has a matching device record | Use registry display, organization, OS, status, connectivity, and tags where available. |
| Host has no device record | Keep Fleet identity, use the host name as `name`, leave enrichment optional, and set `connectivity` to `null`. |
| Device has never reported | Preserve the row and set `connectivity` to `null`; do not reinterpret it as `OFFLINE` without an explicit product rule. |
| Organization has no image | Keep the organization name and allow image URL or hash to be `null` or `undefined`. |
| Device has no tags | Return an empty `tags` array rather than an absent tags property. |
| Unknown upstream status | Preserve the string in `status`; filtering and display code should handle unsupported values safely. |

## Testing Guidance

Tests around this module should focus on the row-building code that produces the interfaces rather than on the interfaces themselves. Important scenarios include:

- A complete Fleet host and device-record merge.
- A host with no device record.
- A device with no last-seen value.
- A device that has never reported.
- A managed device whose connectivity is offline.
- A pending device whose connectivity is online or `null`.
- Organization image values represented as `null` and `undefined`.
- Empty and multi-entry tag arrays.
- Preservation of unknown status strings.
- Correct use of the device display-name helper before falling back to the Fleet host name.

## Summary

Monitoring Query Device Row Types provides the shared TypeScript boundary for assigned-device rows in Query Details. `QueryDeviceTag` models tag entries, while `QueryDeviceRow` unifies Fleet host identity with device-registry enrichment. Its most important contract decisions are the host-name fallback, the separation of management status from connectivity, and the explicit representation of missing device or reporting data.
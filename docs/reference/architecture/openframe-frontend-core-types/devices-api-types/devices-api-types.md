# Devices Api Types

The Devices Api Types module defines the contracts used by the imperative device data layer. It describes paginated device results, query inputs, status facets, organization facets, and the GraphQL response envelopes used by device reads.

The module is implemented in `apps/web/src/app/(app)/devices/queries/devices-api.ts`. Although the file contains the associated query functions, the types documented here are the boundary between device queries and their callers. Callers receive normalized `Device` values or count maps rather than raw GraphQL envelopes.

## Purpose and Scope

The Devices Api Types module supports four read patterns:

- Reading one page of devices for list views, pickers, and autocomplete.
- Walking all pages to build a whole-fleet device lookup.
- Loading status and connectivity facets for dashboard counters.
- Loading organization-level device counts and an individual raw GraphQL device node.

The module deliberately hides transport details. GraphQL requests are unwrapped by the local `postDeviceQuery` helper, Relay results are converted through the machine-edge reader, and filter values are converted to the Relay representation before a request is sent.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Device List, Picker, Dashboard, or Fleet Consumer"] --> QueryApi["Devices Api Types Boundary"]
    QueryApi --> Relay["Relay Query Runtime"]
    QueryApi --> Graphql["GraphQL API"]
    Relay --> MachineEdges["Machine Edge Reader"]
    MachineEdges --> Device["Normalized Device Values"]
    Graphql --> Envelopes["Facet and Detail Envelopes"]
    Envelopes --> Maps["Count Maps or Raw Device Node"]
```

The module has two transport paths:

1. **Relay path:** `fetchDevicesPage` executes the device page Relay document and transforms machine edges into `Device` values.
2. **Direct GraphQL path:** `fetchDeviceStatusCounts`, `fetchDeviceOrganizationCounts`, and `fetchDeviceNode` post query documents to `/api/graphql`, unwrap the response, and transform the result into the public return shape.

## Type Inventory

| Type | Shape | Role |
| --- | --- | --- |
| `DevicesPageInfo` | Cursor and navigation metadata | Describes the continuation state of one page. |
| `DevicesPage` | Devices, page information, and filtered count | Public result for one page read. |
| `DevicesQueryVariables` | Filter, search, page size, and cursor | Input contract for page reads. |
| `DeviceStatusCounts` | Total, status map, and connectivity map | Public result for dashboard facet counts. |
| `DeviceOrganizationCounts` | Read-only organization-to-count map | Public result for organization facets. |
| `DeviceStatusCountsResponse` | `deviceFilters` GraphQL envelope | Internal response shape for status and connectivity facets. |
| `DeviceOrganizationCountsResponse` | `deviceFilters` GraphQL envelope | Internal response shape for organization facets. |

The `Device`, `DeviceGraphQlNode`, `DeviceFilterInput`, and `GraphQlResponse` types are defined outside this module and are consumed as dependencies. This module does not redefine the device record or filter schema.

## Pagination Contracts

### DevicesPageInfo

`DevicesPageInfo` contains the cursor state associated with one device page:

- `hasNextPage: boolean` indicates whether the server reports another page.
- `hasPreviousPage?: boolean` is optional navigation metadata for consumers that support backward traversal.
- `startCursor?: string` identifies the first item in the page when supplied.
- `endCursor?: string` identifies the cursor to pass as `after` for the next request.

`fetchDevicesPage` currently returns `hasNextPage` and `endCursor`. Missing Relay metadata is normalized to `false` for `hasNextPage` and `undefined` for `endCursor`.

### DevicesPage

`DevicesPage` is the normalized result of one page request:

- `devices: Device[]` contains machine edges converted into device records.
- `pageInfo: DevicesPageInfo` contains continuation metadata.
- `filteredCount: number` is the total number of devices matching the active filter, not merely the number in the current page.

The default page size is `DEVICES_PAGE_SIZE`, which is `20`. Whole-fleet reads use `DEVICES_BULK_PAGE_SIZE`, which is `100`, to reduce round trips.

### DevicesQueryVariables

`DevicesQueryVariables` supports the following inputs:

- `filter?: DeviceFilterInput` applies structured device filtering.
- `search?: string` applies free-text search. The page function defaults it to an empty string and sends `null` when it is empty.
- `first?: number` controls the number of records requested.
- `after?: string | null` supplies the cursor after which the server should continue.

All properties are optional so the default call reads the first page using the standard page size and no search term.

## Facet And Count Contracts

### DeviceStatusCounts

`DeviceStatusCounts` is the public dashboard-facing status result:

- `filteredCount: number` is the total matching the same filter used for the facet query.
- `byStatus: ReadonlyMap<string, number>` maps backend status values to counts.
- `byConnectivity: ReadonlyMap<string, number>` maps connectivity values, such as `ONLINE` and `OFFLINE`, to counts.

The implementation converts missing `statuses` and `connectivity` arrays to empty maps. This lets dashboard consumers render zero-result states without handling an absent GraphQL array.

### DeviceOrganizationCounts

`DeviceOrganizationCounts` is a `ReadonlyMap<string, number>` keyed by organization ID. The map is created from the backend `organizationIds` facet and defaults to empty when that facet is absent.

The organization facet uses self-exclusion semantics on the backend: an `organizationIds` filter does not restrict the organization facet's own `WHERE` clause. Consequently, a request can return counts for every organization in the tenant even when the input filter contains organization IDs. Consumers can safely read the IDs they need and ignore additional entries.

### Internal GraphQL Envelopes

`DeviceStatusCountsResponse` models the response returned by the status facet query:

- `deviceFilters.filteredCount` contains the matching total.
- `deviceFilters.statuses` contains `{ value, count }` entries for device status.
- `deviceFilters.connectivity` contains `{ value, count }` entries for connectivity.

`DeviceOrganizationCountsResponse` models the response returned by the organization facet query:

- `deviceFilters.organizationIds` contains `{ value, count }` entries.

These envelope types are implementation details. Public callers receive `DeviceStatusCounts` or `DeviceOrganizationCounts`, not the GraphQL response shape.

## Data Flow

```mermaid
flowchart TD
    Input["Filter, Search, and Cursor"] --> Normalize["Normalize Defaults and Relay Filter"]
    Normalize --> PageRequest["Execute Device Page Query"]
    PageRequest --> Validate["Validate Devices Payload"]
    Validate --> ReadEdges["Read Machine Edges"]
    ReadEdges --> PageResult["Return DevicesPage"]
    PageResult --> More{{"More Pages?"}}
    More -->|"Yes"| Cursor["Advance to End Cursor"]
    Cursor --> PageRequest
    More -->|"No"| Fleet["Return Complete Device Array"]
```

The cursor walk in `fetchAllDevices` stops when any of the following conditions is true:

- The server reports no next page.
- The response has no end cursor.
- The cursor does not advance.
- The server reports another page but returns an empty page.

The final three checks protect callers from an invalid or inconsistent backend response causing an unbounded loop.

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Device Consumer
    participant Api as Devices Api Types
    participant Relay as Relay Runtime
    participant Graphql as GraphQL Endpoint
    participant Reader as Machine Edge Reader

    Consumer->>Api: Request page or fleet
    Api->>Relay: Execute devices page document
    Relay-->>Api: Relay connection response
    Api->>Reader: Convert machine edges
    Reader-->>Api: Device array
    Api-->>Consumer: DevicesPage or complete Device array
    Consumer->>Api: Request status or organization counts
    Api->>Graphql: Post facet query and variables
    Graphql-->>Api: GraphQL response envelope
    Api-->>Consumer: Count map result
```

## Read Operations

### Fetching One Page

`fetchDevicesPage` is the primary page contract. It uses Relay's `fetchQuery` rather than a React hook so it can be called from a React Query `queryFn`, a picker, or another imperative context. It uses the same device page document as suspending picker queries, allowing the result to populate Relay's normalized `Machine` records.

If the Relay observable completes without emitting a device connection, the function throws `No device data received from server`. Returning an empty page in this case would incorrectly allow a fleet lookup to cache an empty fleet as a successful result.

### Fetching The Whole Fleet

`fetchAllDevices` repeatedly calls `fetchDevicesPage` and appends each page's `devices` array. It is intended for lookup scenarios, such as enriching Fleet hosts with device records, rather than for user-facing scrolling.

The function omits `after` from its input because it owns cursor traversal. Callers may still provide a filter, search string, and bulk page size.

### Fetching Status Counts

`fetchDeviceStatusCounts` posts the status facet query and returns a `DeviceStatusCounts` value. It converts each `{ value, count }` entry into a `Map`, preserving backend values without imposing a frontend enum that could become stale when the backend adds a status.

### Fetching Organization Counts

`fetchDeviceOrganizationCounts` posts the organization facet query and returns a map keyed by organization ID. Because the backend facet can include organizations beyond an input organization filter, cache keys and consumers should account for the map being tenant-wide rather than assuming it contains only requested IDs.

### Fetching One Raw Device Node

`fetchDeviceNode` requests a single device by `machineId`. The returned `DeviceGraphQlNode` includes detail-only data such as `installedAgents`. If the backend returns no device, the function throws `MissingRecordError` with the message `Device not found`.

The raw node is intentionally not converted to the public `Device` list shape here. Detail consumers merge it with Fleet and MeshCentral data through the surrounding device-detail flow.

## Error And Data-Quality Behavior

The module standardizes direct GraphQL failures through `postDeviceQuery`. Transport failures, empty bodies, and GraphQL errors are unwrapped by `extractGraphQlData` into a thrown `Error`, allowing device hooks to expose failures consistently.

Important safeguards include:

- Empty Relay results are errors rather than successful empty pages.
- Missing facet arrays become empty maps.
- Missing filtered counts become zero.
- Missing device detail records become `MissingRecordError`.
- Cursor walks terminate on non-progressing cursors and empty pages.
- Backend error information is preserved by the shared GraphQL extraction path so refused reads are not silently treated as empty data.

## Integration Boundaries

The module sits between device UI consumers and several neighboring device areas:

- Device list and picker consumers use `DevicesPage` and `DevicesQueryVariables`.
- Dashboard cards use `DeviceStatusCounts`.
- Organization-oriented views use `DeviceOrganizationCounts`.
- Fleet enrichment uses `fetchAllDevices` and the `Device` type from the device type definitions.
- Device detail views use `fetchDeviceNode` and merge the raw node with Fleet and MeshCentral information.
- Relay device filtering depends on the shared `DeviceFilterInput` contract and the Relay filter conversion utility.

These integrations are intentionally described at the contract level here. The module owns request orchestration and response normalization; device presentation, Fleet shapes, and remote-access concerns remain in their respective modules.

## Maintenance Guidelines

When changing this module:

1. Preserve the distinction between public normalized results and private GraphQL envelopes.
2. Keep page and bulk page sizes in the data layer so list panels and cursor walkers share the same constants.
3. Update cursor termination safeguards whenever pagination semantics change.
4. Preserve empty-result versus missing-result behavior; an absent device page is not equivalent to an empty fleet.
5. Add new facet values without narrowing maps to a fixed frontend enum unless the backend contract requires it.
6. Keep raw detail-node retrieval separate from list-device transformation because detail data is merged with other device sources.

## Source Location

The implementation documented here is in `apps/web/src/app/(app)/devices/queries/devices-api.ts`. The module consumes query documents from the device query layer and device record types from the adjacent device type definitions.

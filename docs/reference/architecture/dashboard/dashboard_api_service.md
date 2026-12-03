# Dashboard API Service

The Dashboard API Service is the dashboard data-access boundary for device and ticket summary metrics. It exposes one shared service instance that retrieves raw statistics, applies dashboard-specific status semantics, calculates percentages, and returns presentation-ready values for dashboard cards and related views.

Implementation source: [dashboard-api-service.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/dashboard/services/dashboard-api-service.ts)

## Purpose And Scope

The service provides two asynchronous operations:

- `fetchDeviceStats()` loads device status and connectivity counts and converts them into `DashboardDeviceStats`.
- `fetchTicketStats()` sends the ticket-statistics GraphQL query and converts the response into `DashboardTicketStats`.

The service deliberately keeps dashboard aggregation out of UI components. Consumers receive stable metrics instead of needing to understand device lifecycle values, connectivity buckets, ticket-status kinds, GraphQL response nesting, or fallback formatting.

## Architecture Overview

```mermaid
flowchart LR
    DashboardView["Dashboard View"] --> DashboardService["Dashboard Api Service"]
    DashboardService --> DeviceQuery["Device Status Query Layer"]
    DashboardService --> ApiClient["Shared API Client"]
    DeviceQuery --> DeviceBackend["Device Statistics Backend"]
    ApiClient --> GraphQlEndpoint["GraphQL Endpoint"]
    GraphQlEndpoint --> TicketBackend["Ticket Statistics Backend"]
    DashboardService --> DeviceModel["Dashboard Device Stats"]
    DashboardService --> TicketModel["Dashboard Ticket Stats"]
```

The service belongs to the dashboard feature, but it reuses the device query layer and ticket statistics utilities owned by their respective feature areas. This keeps endpoint access and domain-specific normalization close to the data source while leaving the dashboard responsible for combining the results into dashboard metrics.

## Public Service Contract

### DashboardApiService

`DashboardApiService` is a singleton service class. Its constructor is private, and callers obtain the instance through `DashboardApiService.getInstance()`. The module also exports the ready-to-use `dashboardApiService` instance.

The singleton is stateless: it does not cache responses or retain request-specific data. Each method performs a fresh data request when called.

| Method | Return Type | Responsibility |
| --- | --- | --- |
| `getInstance()` | `DashboardApiService` | Lazily create and return the shared service instance. |
| `fetchDeviceStats()` | `Promise<DashboardDeviceStats>` | Retrieve device counts and calculate dashboard device metrics. |
| `fetchTicketStats()` | `Promise<DashboardTicketStats>` | Retrieve ticket statistics and calculate dashboard ticket metrics. |

### DashboardDeviceStats

`DashboardDeviceStats` contains the device totals and percentage values used by dashboard status cards.

| Field | Type | Meaning |
| --- | --- | --- |
| `total` | `number` | Number of devices in the default dashboard status set. |
| `active` | `number` | Managed devices currently online. |
| `inactive` | `number` | Managed devices currently offline. |
| `pending` | `number` | Devices in the pending lifecycle status. |
| `trash` | `number` | Devices in the expanded trash status set. |
| `activePercentage` | `number` | Rounded active count as a percentage of `total`. |
| `inactivePercentage` | `number` | Rounded inactive count as a percentage of `total`. |
| `pendingPercentage` | `number` | Rounded pending count as a percentage of `total`. |
| `trashPercentage` | `number` | Rounded trash count as a percentage of `total`. |

Percentages are whole numbers. When `total` is zero, every percentage is `0` rather than producing a division-by-zero result.

### DashboardTicketStats

`DashboardTicketStats` contains aggregate ticket performance and lifecycle-kind metrics.

| Field | Type | Meaning |
| --- | --- | --- |
| `total` | `number` | Total number of tickets reported by the statistics response. |
| `resolved` | `number` | Resolved ticket count derived by the ticket statistics utility. |
| `avgResolveTime` | `string` | Formatted average resolution time, or the shared empty-value marker when absent. |
| `avgFaeRate` | `number` | Average rating rounded to one decimal place, or `0` when unavailable. |
| `resolvedPercentage` | `number` | Rounded resolved count as a percentage of `total`. |
| `aiAssistance` | `number` | Tickets assigned to the AI-assistance lifecycle kind. |
| `techRequired` | `number` | Tickets assigned to the technician-required lifecycle kind. |
| `otherStatuses` | `number` | Tickets in other lifecycle kinds. |
| `techRequiredColor` | `string` or absent | Color derived for the technician-required kind. |

Lifecycle-kind fields are populated through the ticket statistics utility and support the ticket-statuses feature. The service does not define the classification rules itself.

## Device Statistics Flow

`fetchDeviceStats()` makes two device status-count requests concurrently with `Promise.all()`:

1. The first request uses `DEFAULT_DASHBOARD_STATUSES` and supplies the dashboard-wide total and lifecycle status counts.
2. The second request filters to `DEVICE_STATUS.MANAGED` and supplies online and offline connectivity counts for managed devices.

```mermaid
sequenceDiagram
    participant View as Dashboard View
    participant Service as Dashboard Api Service
    participant Query as Device Status Query Layer
    participant Backend as Device Statistics Backend
    View->>Service: fetchDeviceStats()
    par Dashboard status request
        Service->>Query: fetchDeviceStatusCounts(default statuses)
        Query->>Backend: Request status counts
        Backend-->>Query: Filtered total and status map
        Query-->>Service: Dashboard counts
    and Managed connectivity request
        Service->>Query: fetchDeviceStatusCounts(managed status)
        Query->>Backend: Request managed connectivity counts
        Backend-->>Query: Connectivity map
        Query-->>Service: Managed counts
    end
    Service-->>View: DashboardDeviceStats
```

### Device Metric Semantics

The device metrics intentionally combine two dimensions:

- `total` is based on the filtered count from the default dashboard status set.
- `active` and `inactive` are connectivity buckets within managed devices only. They come from `byConnectivity`, not from lifecycle status counts.
- `pending` is the count for `DEVICE_STATUS.PENDING` in the dashboard-wide status map.
- `trash` sums every backend status returned by `expandDeviceStatuses(TRASH_STATUSES, true)`. This preserves the legacy archived representation represented by the backend deleted value and includes all statuses displayed by the Trash list.

The percentage denominator is always the dashboard-wide `total`. Consequently, the category percentages may not sum to 100 when the categories represent different subsets or when backend status groups overlap by design.

## Ticket Statistics Flow

`fetchTicketStats()` posts `GET_TICKET_STATISTICS_QUERY` to `API_ENDPOINTS.GRAPHQL` through the shared `apiClient`. It expects a response containing `data.ticketStatistics` and combines the raw aggregate fields with ticket-specific utility functions.

```mermaid
flowchart TD
    Start["Fetch Ticket Stats"] --> Post["POST Ticket Statistics Query"]
    Post --> Response["Receive GraphQL Response"]
    Response --> HttpCheck{"HTTP Response OK?"}
    HttpCheck -->|"No"| Error["Throw Request Error"]
    HttpCheck -->|"Yes"| ShapeCheck{"Statistics Data Present?"}
    ShapeCheck -->|"No"| Invalid["Throw Invalid Structure Error"]
    ShapeCheck -->|"Yes"| Normalize["Normalize Counts and Ratings"]
    Normalize --> Result["Return Dashboard Ticket Stats"]
    Error --> Wrap["Wrap With Ticket Stats Fetch Context"]
    Invalid --> Wrap
```

The response is validated in two stages:

1. A non-OK `apiClient` response becomes an error using the client-provided error message or the HTTP status.
2. A missing `data.ticketStatistics` value becomes an invalid-response-structure error.

After validation, the service maps values as follows:

- `total` uses `totalCount`, defaulting to `0` when the value is falsy.
- `resolved` comes from `resolvedCountFromStatistics(data)`.
- Lifecycle counts come from `kindCountsFromStatistics(data)`.
- `avgResolveTime` uses `averageResolutionTimeFormatted`, with `EMPTY_VALUE` as the fallback.
- `avgFaeRate` accepts numeric `averageRating` values and rounds them to one decimal place; non-numeric values become `0`.
- `resolvedPercentage` is a rounded percentage of resolved tickets, with `0` for an empty total.
- `techRequiredColor` comes from `kindColorFromStatistics(data, TICKET_STATUS_KIND.TECH_REQUIRED)`.

## Error Handling

Both public fetch methods use the same private `handleApiError()` helper. The helper preserves the original error message when the caught value is an `Error`, while unknown thrown values receive a deterministic fallback message.

| Operation | Wrapped Error Prefix |
| --- | --- |
| Device statistics | `Device stats fetch failed:` |
| Ticket statistics | `Ticket stats fetch failed:` |

This gives callers a consistent operation-level context while retaining the underlying failure reason. The service does not retry, cache, log, or suppress errors; retry and presentation behavior remain responsibilities of the caller or surrounding data-loading layer.

## Dependencies And Ownership

The service depends on the following collaborators:

| Dependency | Role In This Module |
| --- | --- |
| Frontend core feature constants and helpers | Supplies default dashboard statuses, device lifecycle and connectivity values, trash expansion, and ticket-status kind definitions. |
| Shared API client | Sends the ticket GraphQL request and returns response status, errors, and data. |
| Empty-value utility | Provides the display fallback for a missing average resolution time. |
| Device status query layer | Retrieves filtered device totals, status counts, and managed-device connectivity counts. |
| Ticket GraphQL query | Defines the ticket statistics operation sent to the GraphQL endpoint. |
| Ticket statistics utilities | Derive resolved counts, lifecycle-kind counts, and kind colors from the ticket statistics payload. |

The service does not directly construct device or ticket backend queries beyond selecting the imported ticket query constant. It therefore acts as an orchestration and normalization layer rather than a backend client implementation.

## Runtime And Data Invariants

- The module is client-only because it begins with the `use client` directive.
- `dashboardApiService` is initialized at module load by calling `DashboardApiService.getInstance()`.
- Device requests run in parallel, so the method waits for both the dashboard-status and managed-connectivity results before calculating the return value.
- Missing map entries are treated as zero for device status and connectivity counts.
- All calculated percentages are rounded with `Math.round()`.
- Ticket average ratings are rounded with `toFixed(1)` and converted back to a number.
- A missing ticket statistics payload is treated as an error rather than as an empty dashboard.
- The service returns new plain objects for each successful call; it does not expose the underlying response maps or GraphQL payload.

## Maintenance Guidance

When changing this service, preserve the separation between source-domain semantics and dashboard presentation:

1. Update device lifecycle or connectivity interpretation through the shared feature constants and query layer when possible.
2. Keep ticket lifecycle classification in the ticket statistics utilities rather than duplicating classification logic here.
3. Preserve zero-safe percentage calculations for empty organizations.
4. Treat response-shape changes as contract changes and update validation and mapping together.
5. Keep operation names in error messages stable because they provide the primary diagnostic context to dashboard callers.
6. Add or update tests at the caller-facing contract level so counts, percentages, fallbacks, and wrapped errors are verified without depending on implementation details.

## Summary

The Dashboard Api Service translates device and ticket backend statistics into a compact dashboard model. Its singleton access pattern provides one shared entry point, concurrent device queries reduce waiting for dashboard data, and explicit normalization keeps UI code independent of backend status representations and GraphQL response details.

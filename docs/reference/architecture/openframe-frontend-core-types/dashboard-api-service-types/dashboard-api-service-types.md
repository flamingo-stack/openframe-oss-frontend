# Dashboard Api Service Types

The Dashboard Api Service Types module defines the dashboard statistics contract and the client-side service that loads device and ticket aggregates. It sits between dashboard consumers and the existing device and ticket data-access layers, converting backend responses into stable, presentation-ready statistics.

The implementation is in [`dashboard-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/dashboard/services/dashboard-api-service.ts).

## Purpose

The module provides two read operations:

- `fetchDeviceStats()` obtains device lifecycle and connectivity counts and calculates dashboard percentages.
- `fetchTicketStats()` executes the ticket statistics GraphQL query and maps the response into ticket totals, resolution metrics, ratings, and lifecycle-kind counts.

The exported `dashboardApiService` is a singleton instance of `DashboardApiService`, giving dashboard code one stable entry point for these operations.

## Module Contents

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `DashboardApiService` | Class | Coordinates device and ticket statistics requests and normalizes failures. |
| `DashboardDeviceStats` | Interface | Defines the dashboard device summary, including counts and percentages. |
| `DashboardTicketStats` | Interface | Defines the dashboard ticket summary, including resolution, rating, and status-kind metrics. |
| `TicketStatsResponse` | Interface | Describes the GraphQL envelope consumed by the ticket statistics operation. |
| `dashboardApiService` | Exported value | Singleton service instance used by dashboard consumers. |

## Architecture Overview

The service is intentionally a small orchestration layer. Device statistics reuse the shared device query function, while ticket statistics use the existing GraphQL client and ticket-statistics mapping utilities. The dashboard receives normalized objects rather than needing to understand backend status values or GraphQL response structure.

```mermaid
flowchart LR
    Dashboard["Dashboard Consumer"] --> Service["DashboardApiService"]
    Service --> DeviceQuery["fetchDeviceStatusCounts"]
    Service --> ApiClient["apiClient"]
    ApiClient --> GraphQL["GraphQL Ticket Statistics"]
    DeviceQuery --> DeviceBackend["Device Data Source"]
    GraphQL --> TicketBackend["Ticket Data Source"]
    DeviceQuery --> DeviceStats["DashboardDeviceStats"]
    GraphQL --> TicketMapper["Ticket Statistics Helpers"]
    TicketMapper --> TicketStats["DashboardTicketStats"]
```

## Public Contracts

### Dashboard Device Stats

`DashboardDeviceStats` is the presentation contract for the device summary card or equivalent dashboard view.

| Field | Type | Meaning |
| --- | --- | --- |
| `total` | `number` | Number of devices in the default dashboard status set. |
| `active` | `number` | Managed devices currently online. |
| `inactive` | `number` | Managed devices currently offline. |
| `pending` | `number` | Devices in the pending lifecycle status. |
| `trash` | `number` | Devices represented by the configured trash statuses. |
| `activePercentage` | `number` | Rounded active count as a percentage of `total`. |
| `inactivePercentage` | `number` | Rounded inactive count as a percentage of `total`. |
| `pendingPercentage` | `number` | Rounded pending count as a percentage of `total`. |
| `trashPercentage` | `number` | Rounded trash count as a percentage of `total`. |

All percentage fields are integers. When `total` is zero, every percentage is `0`, preventing division-by-zero and avoiding a non-finite dashboard value.

### Dashboard Ticket Stats

`DashboardTicketStats` is the normalized contract for the ticket summary.

| Field | Type | Meaning |
| --- | --- | --- |
| `total` | `number` | Total tickets returned by the statistics query. |
| `resolved` | `number` | Resolved ticket count calculated by the ticket-statistics helper. |
| `avgResolveTime` | `string` | Backend-formatted average resolution time, or the shared empty-value marker when absent. |
| `avgFaeRate` | `number` | Average rating rounded to one decimal place, or `0` when the backend value is not numeric. |
| `resolvedPercentage` | `number` | Rounded resolved count as a percentage of `total`. |
| `aiAssistance` | `number` | Tickets in the AI-assistance lifecycle kind. |
| `techRequired` | `number` | Tickets in the technician-required lifecycle kind. |
| `otherStatuses` | `number` | Tickets in lifecycle kinds outside the two named categories. |
| `techRequiredColor` | `string \| undefined` | Optional display color calculated for the technician-required kind. |

The lifecycle-kind fields are populated by the ticket-statistics helpers. This keeps status interpretation in the ticket domain instead of duplicating it in the dashboard service.

### Ticket Statistics Response

`TicketStatsResponse` models the relevant GraphQL data shape:

- `ticketStatistics` contains the shared `TicketStatisticsCounts` fields.
- `totalCount` supplies the dashboard total.
- `averageResolutionTimeFormatted` supplies a display-ready resolution duration.
- `averageRating` supplies the rating used to calculate `avgFaeRate`.

The interface is private to the service because it represents the response needed by this operation, not a general dashboard-facing contract.

## Service Lifecycle

`DashboardApiService` uses a private constructor and a static `instance` field. `getInstance()` lazily creates the object on first access and returns the same instance thereafter. The exported `dashboardApiService` is initialized by calling that method.

```mermaid
stateDiagram-v2
    [*] --> Uninitialized
    Uninitialized --> Initialized: getInstance()
    Initialized --> Initialized: subsequent getInstance()
    Initialized --> DeviceRequest: fetchDeviceStats()
    Initialized --> TicketRequest: fetchTicketStats()
    DeviceRequest --> Initialized: resolved or normalized error
    TicketRequest --> Initialized: resolved or normalized error
```

The singleton does not hold request data or mutable dashboard state. It only centralizes request orchestration and error normalization.

## Device Statistics Flow

`fetchDeviceStats()` makes two status-count requests concurrently with `Promise.all`:

1. It requests `DEFAULT_DASHBOARD_STATUSES` to establish the dashboard population and lifecycle counts.
2. It requests the managed status to obtain the online and offline connectivity split.
3. It uses `filteredCount` from the first response as the denominator.
4. It reads lifecycle values from `counts.byStatus`.
5. It reads online and offline values from `managed.byConnectivity`.
6. It expands `TRASH_STATUSES` with legacy support enabled and sums every matching status.
7. It rounds each count-to-total ratio to an integer percentage.

```mermaid
flowchart TD
    Start["fetchDeviceStats"] --> Parallel["Request dashboard statuses and managed statuses in parallel"]
    Parallel --> Counts["Read filteredCount and byStatus"]
    Parallel --> Connectivity["Read managed byConnectivity"]
    Counts --> Lifecycle["Calculate total, pending, and trash"]
    Connectivity --> ConnectivityCounts["Calculate active and inactive"]
    Lifecycle --> Percentages["Calculate rounded percentages"]
    ConnectivityCounts --> Percentages
    Percentages --> Result["Return DashboardDeviceStats"]
```

### Device Status Semantics

- **Total** is based on the filtered count for the default dashboard status set.
- **Active** and **inactive** are connectivity states of managed devices, not independent lifecycle filters.
- **Pending** is read from the pending lifecycle status.
- **Trash** is the sum of all statuses returned by `expandDeviceStatuses(TRASH_STATUSES, true)`. The legacy archived representation is therefore included when the shared status helper expands the set.
- Missing map entries default to `0`, so a partial status response produces a complete numeric contract.

## Ticket Statistics Flow

`fetchTicketStats()` posts `GET_TICKET_STATISTICS_QUERY` to the GraphQL endpoint represented by `API_ENDPOINTS.GRAPHQL`.

1. The typed client response is passed to `extractGraphQlField` for the `ticketStatistics` field.
2. A missing field is treated as an invalid response structure.
3. `totalCount` defaults to `0` when absent or falsy.
4. `resolvedCountFromStatistics` calculates the resolved count.
5. `kindCountsFromStatistics` calculates AI-assistance, technician-required, and other lifecycle-kind counts.
6. `kindColorFromStatistics` determines the optional technician-required display color.
7. The average rating is rounded to one decimal place when it is a number.
8. The normalized `DashboardTicketStats` object is returned.

```mermaid
sequenceDiagram
    participant Dashboard as Dashboard Consumer
    participant Service as DashboardApiService
    participant Client as apiClient
    participant GraphQL as GraphQL Endpoint
    participant Helpers as Ticket Statistics Helpers

    Dashboard->>Service: fetchTicketStats()
    Service->>Client: POST ticketStatistics query
    Client->>GraphQL: Execute query
    GraphQL-->>Client: Ticket statistics response
    Client-->>Service: Typed GraphQL response
    Service->>Helpers: Resolve count, kind counts, and color
    Helpers-->>Service: Normalized ticket metrics
    Service-->>Dashboard: DashboardTicketStats
```

The method no longer uses the legacy dialog-statistics query. Its contract is explicitly based on `ticketStatistics`, reflecting the backend separation of tickets from dialogs.

## Error Handling

Both public fetch methods wrap their work in `try` and `catch` blocks and delegate failures to `handleApiError`.

The error policy is:

- Existing `Error` instances are preserved when `isAccessRefusal(error)` identifies an access refusal. The original error code remains available to callers, and the refusal is not transformed into a generic error.
- Other `Error` instances receive an operation-specific prefix: `Device stats fetch failed: ...` or `Ticket stats fetch failed: ...`.
- Non-`Error` thrown values become an operation-specific `Unknown error occurred` error.
- Invalid ticket response structure is raised as an error and then normalized by the same policy.

This gives dashboard consumers a predictable error boundary while preserving access-control semantics.

## Dependency Responsibilities

| Dependency | Role in this module |
| --- | --- |
| Shared feature status constants and helpers | Defines dashboard status sets, connectivity values, lifecycle values, and trash expansion behavior. |
| `fetchDeviceStatusCounts` | Supplies device counts by lifecycle status and connectivity. |
| `apiClient` | Sends the typed GraphQL request through the application client. |
| `extractGraphQlField` | Extracts the requested field from the GraphQL response envelope. |
| Ticket statistics helpers | Converts ticket statistics into resolved counts, lifecycle-kind counts, and display color. |
| `isAccessRefusal` | Identifies access failures that must retain their original error. |
| `EMPTY_VALUE` | Supplies the dashboard fallback for a missing formatted resolution time. |

The service does not define device status semantics or ticket lifecycle semantics itself. It composes those domain utilities and exposes their results through dashboard-specific contracts.

## Operational Considerations

### Concurrent Device Reads

The two device queries run concurrently. This reduces the time required to build the dashboard summary, but the operation succeeds only when both requests succeed because `Promise.all` rejects on the first failure.

### Zero-Value Handling

The service defaults missing map entries and absent numeric response values to safe dashboard values. It also explicitly guards percentage calculations when the denominator is zero.

### Rating Precision

Ticket ratings are rounded with `toFixed(1)` and converted back to a number. Consumers therefore receive a numeric value with at most one decimal place rather than a formatted string.

### Access Refusals

Access refusals are intentionally not wrapped in a new generic error. Callers can use the preserved error identity or code to render an authorization-specific state instead of a generic request failure.

## Extension Guidance

When adding a dashboard statistic:

1. Add or derive its public shape in the appropriate dashboard contract.
2. Reuse the owning domain's query and mapping helpers instead of duplicating status interpretation.
3. Keep backend response types private unless another module genuinely needs the same response shape.
4. Preserve zero, missing-field, and access-refusal behavior.
5. Add the statistic to the relevant fetch method only when it belongs to that method's data source.
6. Keep request orchestration in the service and presentation decisions in dashboard consumers.

The module is best treated as a boundary adapter: backend and domain-specific details enter through existing data-access utilities, while dashboard code receives compact, stable, and display-oriented statistics.
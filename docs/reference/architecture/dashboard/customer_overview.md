# Customer Overview

The Customer Overview module supplies the customer summary shown on the dashboard. It reads the tenant's organizations and combines them with managed-device connectivity counts. The result is a ranked set of customer rows that emphasizes organizations with the largest managed-device footprint.

The module is implemented by the `useCustomersOverview` React hook and its exported `OrganizationOverviewRow` model. Although the UI calls these records customers, the source data is the GraphQL `organizations` collection.

## Responsibilities

The Customer Overview module is responsible for:

- Loading organizations from the dashboard GraphQL endpoint.
- Loading online and offline counts for managed devices by organization.
- Combining organization metadata and device counts into display-ready rows.
- Computing active and inactive percentages for each organization.
- Ranking organizations by total managed devices and applying the display limit.
- Coordinating authentication, loading, offline, error, cache, and refresh states.
- Preserving the customer list when device-count requests fail, while treating an organization-list failure as a real query failure.

It does not create, update, or delete organizations or devices. It also does not render the table or cards itself. The hook exposes data and state for the dashboard presentation layer.

## Architecture Overview

The module sits between dashboard presentation code and two data sources: the organization GraphQL query and the device organization-count query. Shared application services provide authentication, HTTP transport, query-state normalization, and device filter constants.

```mermaid
flowchart LR
    DashboardView["Dashboard presentation"] --> CustomerHook["useCustomersOverview"]
    CustomerHook --> AuthStore["Authentication store"]
    CustomerHook --> ReactQuery["TanStack Query"]
    CustomerHook --> OrgQuery["Organizations GraphQL query"]
    CustomerHook --> DeviceCounts["Device organization counts"]
    OrgQuery --> ApiClient["API client"]
    DeviceCounts --> DeviceApi["Devices API query"]
    CustomerHook --> QueryState["Query state normalization"]
    CustomerHook --> Rows["OrganizationOverviewRow rows"]
```

The source implementation is available in [`use-customers-overview.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/dashboard/hooks/use-customers-overview.ts).

## Core Data Model

### Organization Source Record

The organization query maps each edge to an `OrganizationNode` with these fields:

- `id`: The organization record identifier.
- `organizationId`: The identifier used to associate device counts with the organization.
- `name`: The customer-facing organization name.
- `websiteUrl`: An optional website address.
- `image.imageUrl`: An optional organization image URL.
- `image.hash`: An optional image hash.

The query requests up to 100 organizations in one call. The response also supplies `filteredCount`, `hasNextPage`, and `endCursor`. The hook uses `filteredCount` as the dashboard's total organization count and does not paginate beyond the requested organization page.

### Organization Overview Row

`OrganizationOverviewRow` is the public display model returned by the hook:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Organization record identifier. |
| `organizationId` | `string` | Identifier shared with device count results. |
| `name` | `string` | Organization name. |
| `websiteUrl` | `string` | Website URL, normalized to an empty string when absent. |
| `imageUrl` | `string \| null` | Image URL, normalized to `null` when absent. |
| `imageHash` | `string \| null` | Image hash, normalized to `null` when absent. |
| `total` | `number` | Managed devices that are either online or offline. |
| `active` | `number` | Managed devices currently online. |
| `inactive` | `number` | Managed devices currently offline. |
| `activePct` | `number` | Rounded online percentage of the organization's managed devices. |
| `inactivePct` | `number` | Rounded offline percentage of the organization's managed devices. |

For an organization with no counted devices, both percentages are `0`. For organizations with devices, the two percentages are rounded independently from the same total and normally sum to 100.

## Request And Data Flow

The hook starts three independent requests. This is intentional: the organization identifiers are not needed to query the backend's organization facet, so waiting for the organization list would add a needless request-latency stage.

```mermaid
sequenceDiagram
    participant View as Dashboard view
    participant Hook as Customer Overview hook
    participant Query as TanStack Query
    participant GraphQL as GraphQL endpoint
    participant Devices as Devices API
    View->>Hook: Request customer rows
    Hook->>Query: Read or run cached query
    par Load organizations
        Query->>GraphQL: POST organizations query
        GraphQL-->>Query: Organization edges and filtered count
    and Load online counts
        Query->>Devices: Count managed online devices
        Devices-->>Query: Counts by organization ID
    and Load offline counts
        Query->>Devices: Count managed offline devices
        Devices-->>Query: Counts by organization ID
    end
    Query-->>Hook: Resolve three results
    Hook->>Hook: Merge, calculate percentages, sort, and slice
    Hook-->>View: Rows, totals, state, and refresh
```

### Organization Request

`fetchOrganizations` posts `GET_ORGANIZATIONS_QUERY` to `/api/graphql` through `apiClient`. It requests organization metadata and pagination information with `first: 100`.

The function rejects the request when:

- The HTTP-level response is not successful.
- The response does not contain the expected `data.organizations` structure.

A rejected organization request causes the React Query query to enter its error state. This prevents a temporary transport failure from being presented as a valid empty customer list.

### Device Count Requests

The module calls `fetchDeviceOrganizationCounts` twice through `organizationCountsFor`:

1. Managed devices with online connectivity.
2. Managed devices with offline connectivity.

The two filters use the shared `DEVICE_STATUS.MANAGED`, `DEVICE_CONNECTIVITY.ONLINE`, and `DEVICE_CONNECTIVITY.OFFLINE` values. The online and offline sets partition managed devices for this view, so the hook derives `total` locally as `active + inactive` rather than issuing a third count request.

A count failure is deliberately softer than an organization-list failure. `organizationCountsFor` logs a warning and returns an empty map. The organization rows remain available and their device metrics become zeroes. This keeps a detail-data outage from hiding the primary customer list.

## Row Construction And Ranking

After all three requests resolve, the hook performs these transformations:

1. If no organizations are returned, it returns an empty row list and the server-provided organization total.
2. For each organization, it looks up online and offline counts by `organizationId`.
3. It computes `total` as `active + inactive`.
4. It computes each percentage only when `total` is greater than zero.
5. It normalizes optional organization fields to the stable output types.
6. It sorts rows in descending order by `total`.
7. It takes the first `limit` rows.

The default limit is `CUSTOMERS_OVERVIEW_LIMIT`, which is `10`. The limit is applied after sorting, ensuring that the view displays the customers with the most managed devices rather than an arbitrary first page of organizations.

```mermaid
flowchart TD
    Start["Three request results"] --> HasOrgs{{"Organizations returned?"}}
    HasOrgs -->|"No"| Empty["Return empty rows and total count"]
    HasOrgs -->|"Yes"| Map["Map organizations to overview rows"]
    Map --> Counts["Read online and offline counts"]
    Counts --> Metrics["Calculate total and percentages"]
    Metrics --> Sort["Sort by total descending"]
    Sort --> Limit["Take the configured limit"]
    Limit --> Result["Return dashboard rows"]
```

## Query Lifecycle And State

`useCustomersOverview` uses TanStack Query with a key produced by `dashboardQueryKeys.orgStats(limit)`. Different limits therefore represent different query entries.

The query is enabled only after `useAuthStore` reports that the user is authenticated. Until then, the hook remains in a loading-oriented state rather than incorrectly presenting an empty customer result.

The returned state is normalized through `queryState(query)` and includes:

- `rows`: Query rows, or the shared `NO_ITEMS` fallback before data is available.
- `loading`: Loading state that accounts for the normalized query lifecycle.
- `isOffline`: Whether the query is currently paused or offline.
- `canClaimEmpty`: Whether the UI can safely interpret the result as an empty state.
- `error`: The query error, when the organization request ultimately fails.
- `totalOrganizations`: The server-reported filtered organization count.
- `refresh`: The React Query refetch function.

The dashboard should use `canClaimEmpty` together with the loading and error state before displaying an empty-state message. An empty row array after a successful organization request means the source reported no organizations. It is not interchangeable with an unresolved or failed query.

## Caching And Refetch Policy

The hook configures the following lifecycle behavior:

| Setting | Value | Effect |
| --- | --- | --- |
| `staleTime` | 3 minutes | Keeps a successful result fresh for a short dashboard session. |
| `refetchOnMount` | `always` | Refreshes when the dashboard is entered again while retaining the previous result during the refresh. |
| `gcTime` | 10 minutes | Retains unused query data for up to ten minutes. |
| `retry` | 1 | Allows one retry after a failed query. |
| `retryDelay` | 1 second | Waits one second before the retry. |
| `throwOnError` | `false` | Exposes errors through the returned state instead of throwing from the hook. |
| `refetchOnWindowFocus` | `false` | Avoids automatic refreshes solely from browser focus changes. |

The organization request must throw on failure so React Query can retry and expose an error. Returning an empty organization result on failure would mark the query successful and could leave a false empty state cached until garbage collection.

## Failure And Recovery Behavior

### Authentication Is Not Ready

The query is disabled until authentication is available. The hook continues to expose a loading-oriented state, allowing the dashboard skeleton to remain visible while the session resolves.

### Organization Request Fails

The query enters an error state after its configured retry behavior. The dashboard can render its existing error branch and use `refresh` to request the data again.

### Device Counts Fail

The organization list remains usable. The affected count map is empty, so `active`, `inactive`, `total`, and both percentages are zero for the rows that cannot be enriched.

### No Organizations Exist

The hook returns no rows and the server's `filteredCount`. The presentation layer can use `canClaimEmpty` to distinguish this valid empty result from loading, offline, or error states.

### Network Reconnects

The normalized offline state allows the dashboard to communicate that the query is paused or unavailable. Organization failures remain eligible for refetch because they are represented as errors rather than successful empty data.

## Dependency Boundaries

The module depends on the following application boundaries:

- `@flamingo-stack/openframe-frontend-core/components/features`: Supplies device status and connectivity filter constants and the `DeviceFilterInput` type.
- `@tanstack/react-query`: Provides query caching, retry behavior, refetching, and lifecycle state.
- `useAuthStore`: Supplies the authentication gate.
- `apiClient`: Performs the GraphQL HTTP request.
- `queryState`: Converts TanStack Query state into the dashboard's loading, offline, empty-state, and error contract.
- `fetchDeviceOrganizationCounts`: Supplies device counts grouped by organization.
- `GraphQlResponse`: Describes the GraphQL response envelope used by the organization request.
- `dashboardQueryKeys`: Produces the stable query key for organization statistics.
- `NO_ITEMS`: Provides the shared empty collection fallback.

These dependencies keep transport, authentication, device filtering, and common query-state semantics outside the Customer Overview hook.

## Performance Characteristics

The critical path is designed around one parallel batch:

- Organization metadata, online counts, and offline counts begin together.
- No organization identifier list is sent to the count helper because the backend organization facet already covers the organizations needed by this view.
- Total device count is calculated locally from the two partition counts.
- Sorting and slicing occur in memory after the requests resolve.

The organization query is capped at 100 records, while the rendered result defaults to 10 rows. If the tenant can exceed the organization-query cap, the current implementation's `hasNextPage` value is informational only and does not trigger additional pages. Any future change to show more than the first 100 organizations should define pagination and preserve the post-sort ranking semantics.

## Extension And Maintenance Guidance

When changing this module:

1. Preserve `organizationId` as the join key between organization records and device counts.
2. Keep the online and offline filters aligned with managed-device semantics unless the displayed metric is intentionally changed.
3. Preserve the distinction between primary data failure and detail-data failure.
4. Apply the display limit after sorting if the requirement remains “customers with the most devices.”
5. Update the query key if new inputs affect the result.
6. Keep optional metadata normalized to the `OrganizationOverviewRow` contract.
7. Ensure the skeleton count uses `CUSTOMERS_OVERVIEW_LIMIT` when the default limit changes.
8. Avoid converting a failed organization request into an empty successful response.

## Testing Considerations

Tests for the module should cover:

- Authenticated and unauthenticated query enabling.
- Successful organization and count requests.
- Empty organization results.
- HTTP failures and malformed GraphQL responses.
- Retry and error-state behavior.
- Online-only, offline-only, and mixed device counts.
- Zero-device percentage handling.
- Descending total-device ordering.
- Applying a custom limit after sorting.
- Device-count failure preserving organization rows with zero metrics.
- Offline or paused query state normalization.
- Refresh behavior through the returned `refresh` function.

The most important regression case is a failed organization request: it must remain an error, not become a successful empty response. The second is parallel request execution: count requests should not wait for the organization list when their backend facet does not require organization IDs.

## Summary

Customer Overview is a read-only dashboard aggregation hook. It combines organization metadata with managed-device connectivity counts, ranks customers by device footprint, and exposes a compact state contract for the dashboard. Its reliability model intentionally treats organizations as the primary subject and device counts as optional enrichment, while its query lifecycle keeps loading, offline, empty, error, retry, and refresh behavior distinguishable.

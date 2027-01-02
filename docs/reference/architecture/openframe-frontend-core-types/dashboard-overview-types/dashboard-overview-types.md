# Dashboard Overview Types

The Dashboard Overview Types module defines the customer-level row contract used by the dashboard overview and implements the query orchestration that supplies those rows. It combines an organization list with optional managed-device connectivity counts, normalizes incomplete organization data, derives totals and percentages, and exposes React Query state to the dashboard section.

The module is located in [`use-customers-overview.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/dashboard/hooks/use-customers-overview.ts). Although the module is categorized as a types module, its exported `OrganizationOverviewRow` interface is coupled to the `useCustomersOverview` data-fetching hook in the same source file.

## Purpose and Scope

Dashboard Overview Types has four responsibilities:

1. Define the normalized row shape for an organization in the customer overview.
2. Fetch organizations through the dashboard GraphQL endpoint.
3. Fetch online and offline managed-device counts when the current user can view devices.
4. Convert request results into a sorted, limited, and query-state-aware dashboard result.

It does not own the visual customer list, authentication storage, permission policy, GraphQL transport, device-count query implementation, or dashboard query-key definitions. Those concerns are supplied by the surrounding dashboard and shared frontend infrastructure.

## Architecture Overview

```mermaid
flowchart TD
    DashboardSection["Dashboard customer section"] --> CustomersHook["useCustomersOverview"]
    CustomersHook --> ReactQuery["TanStack Query"]
    CustomersHook --> AuthStore["Authentication store"]
    CustomersHook --> PermissionGate["Device view permission gate"]
    ReactQuery --> FetchOverview["fetchCustomersOverview"]
    FetchOverview --> Organizations["GraphQL organizations query"]
    FetchOverview --> OnlineCounts["Managed devices, online"]
    FetchOverview --> OfflineCounts["Managed devices, offline"]
    Organizations --> RowMapper["OrganizationOverviewRow mapper"]
    OnlineCounts --> RowMapper
    OfflineCounts --> RowMapper
    RowMapper --> SortedRows["Sort by total devices and apply limit"]
    SortedRows --> QueryState["queryState adapter"]
    QueryState --> DashboardSection
```

## Core Type: `OrganizationOverviewRow`

`OrganizationOverviewRow` is the module's public display contract. Every returned row represents one organization and contains both identity information and derived device metrics.

```typescript
export interface OrganizationOverviewRow {
  id: string;
  organizationId: string;
  name: string;
  websiteUrl: string;
  imageUrl: string | null;
  imageHash: string | null;
  total: number;
  active: number;
  inactive: number;
  activePct: number;
  inactivePct: number;
}
```

### Field Semantics

| Field | Meaning | Normalization or calculation |
| --- | --- | --- |
| `id` | GraphQL node identifier | Copied from the organization node |
| `organizationId` | Backend organization identifier used by device facets | Copied from the organization node |
| `name` | Organization display name | Copied from the organization node |
| `websiteUrl` | Organization website | Missing values become an empty string |
| `imageUrl` | Organization image URL | Missing image data becomes `null` |
| `imageHash` | Image cache or version hash | Missing image data becomes `null` |
| `total` | Managed devices associated with the organization | `active + inactive` |
| `active` | Managed devices currently online | Read from the online count map |
| `inactive` | Managed devices currently offline | Read from the offline count map |
| `activePct` | Online share of the organization's managed devices | Rounded percentage, or `0` when there are no devices |
| `inactivePct` | Offline share of the organization's managed devices | Rounded percentage, or `0` when there are no devices |

The two percentages are independently rounded with `Math.round`. For normal non-empty inputs, the source proportions sum to one before rounding. Empty organizations receive zero counts and zero percentages rather than `NaN` or an undefined value.

## Input and Output Contracts

The GraphQL request uses an internal `OrganizationNode` shape. The node keeps the optional image object separate from the normalized row so that the mapper can establish stable null and empty-string defaults.

```typescript
type OrganizationNode = {
  id: string;
  organizationId: string;
  name: string;
  websiteUrl?: string;
  image?: {
    imageUrl?: string;
    hash?: string;
  };
};
```

`fetchCustomersOverview` returns the section data consumed by the hook:

```typescript
type CustomersOverviewResult = {
  rows: OrganizationOverviewRow[];
  totalOrganizations: number;
};
```

The public hook adds query state and a refresh function:

```typescript
{
  rows: OrganizationOverviewRow[];
  loading: boolean;
  isOffline: boolean;
  canClaimEmpty: boolean;
  error: Error | null;
  totalOrganizations: number;
  refresh: () => Promise<unknown>;
}
```

The exact return type of `refresh` is supplied by TanStack Query through `query.refetch`; consumers should treat it as an asynchronous refresh operation rather than depending on a specific response payload.

## Data Flow

```mermaid
flowchart LR
    Start["Dashboard requests overview"] --> Gate["Authentication and device permission resolved"]
    Gate -->|"Authenticated"| Parallel["Start independent requests"]
    Gate -->|"Not ready"| Waiting["Keep query disabled and show loading state"]
    Parallel --> OrgRequest["Fetch up to 100 organizations"]
    Parallel --> OnlineRequest["Fetch managed online counts"]
    Parallel --> OfflineRequest["Fetch managed offline counts"]
    OnlineRequest -->|"Failure"| EmptyOnline["Use empty count map"]
    OfflineRequest -->|"Failure"| EmptyOffline["Use empty count map"]
    OrgRequest --> OrgResult["Organization nodes and filtered count"]
    EmptyOnline --> Combine["Map counts to organizations"]
    EmptyOffline --> Combine
    OrgResult --> Combine
    Combine --> Derive["Derive totals and percentages"]
    Derive --> Rank["Sort descending and slice to limit"]
    Rank --> Result["Rows and total organization count"]
    Waiting --> Result
```

### Organization Request

`fetchOrganizations` sends a `POST` request to `/api/graphql` with the `GetOrganizations` query and `first: 100`. The query requests:

- `filteredCount` for the unpaginated organization total reported by the backend.
- Organization identity and display fields.
- Optional image URL and hash.
- Page metadata, including `hasNextPage` and `endCursor`.

The current mapper uses the returned edges and `filteredCount`. It does not follow `pageInfo` to request additional pages, so the organization read is bounded by the request's first-page size. If the expected `organizations` field is missing from the GraphQL response, `fetchOrganizations` throws `Invalid organizations overview response structure` rather than returning a misleading empty list.

### Device Count Requests

When device access is allowed, the hook starts two count reads in parallel:

- Managed devices with online connectivity.
- Managed devices with offline connectivity.

The backend facet already covers all organizations for the supplied device filters. Consequently, the hook does not pass an organization ID list to the count helper. The two count maps partition managed devices, allowing the module to calculate `total` locally as `active + inactive` without a third total-count request.

A count request is treated as detail data. If either count request fails, `organizationCountsFor` logs a warning and returns the shared empty `NO_COUNTS` map. The organization list still renders with zero-valued device fields.

### Row Construction and Ranking

For each organization, the mapper:

1. Reads online and offline counts by `organizationId`.
2. Defaults missing map entries to zero.
3. Computes total and percentages.
4. Normalizes website and image values.
5. Sorts rows by descending total device count.
6. Applies the requested limit after sorting.

Applying the limit after sorting is significant: the dashboard shows the organizations with the most managed devices, rather than an arbitrary first page of organizations.

## Query Lifecycle

`useCustomersOverview` uses TanStack Query with a key from `dashboardQueryKeys.orgStats(limit, withDeviceCounts)`. The permission mode is part of the key, so a transition from unavailable to allowed device access does not reuse a result produced without device counts.

| Option | Behavior |
| --- | --- |
| `enabled` | Requires authentication and a resolved device permission state |
| `staleTime` | Three minutes |
| `refetchOnMount` | Always refetches when the dashboard is mounted, while retaining the previous result during the refresh |
| `gcTime` | Ten minutes |
| `retry` | Uses `retryUnlessRefused(1)` |
| `retryDelay` | One second |
| `throwOnError` | Disabled; errors are returned through hook state |
| `refetchOnWindowFocus` | Disabled |

The default section limit is exported as `CUSTOMERS_OVERVIEW_LIMIT` and is `10`. Keeping the default in the module allows a dashboard skeleton to use the same intended row count as the data hook.

## Authentication and Permission Gating

The hook reads authentication from `useAuthStore` and device visibility from `usePermissionGate('DEVICES_VIEW')`.

- `devices === 'allowed'` enables the two device-count requests.
- `devices === 'loading'` keeps the query disabled while access is being resolved.
- Any resolved non-allowed state still permits the organization list to load, but count requests are omitted.
- The query is disabled for unauthenticated users.

This produces a least-privilege behavior: users without device-view permission can see customer organizations, while device-derived detail is not requested from the backend.

```mermaid
stateDiagram-v2
    [*] --> ResolvingAccess
    ResolvingAccess --> Disabled: "Session or permission unresolved"
    Disabled --> CountsAllowed: "Authenticated and device access allowed"
    Disabled --> OrganizationsOnly: "Authenticated without device access"
    Disabled --> [*]: "Unauthenticated"
    CountsAllowed --> Refreshing: "Query enabled"
    OrganizationsOnly --> Refreshing: "Query enabled"
    Refreshing --> Ready: "Organization request succeeds"
    Refreshing --> ErrorState: "Organization request fails"
    Ready --> Refreshing: "Dashboard mount or manual refresh"
    ErrorState --> Refreshing: "Retry or reconnect refetch"
```

## Error and Empty-State Semantics

The module distinguishes the primary subject from optional detail:

- **Organization request failure:** the query rejects. The hook exposes an error through the existing query-state adapter, allowing the dashboard to render its error branch and making the query eligible for retry or reconnect refetch.
- **Device count failure:** the count helper resolves with an empty map. The customer section remains available and displays zero counts for the affected detail.
- **No organizations:** the mapper returns an empty `rows` array with the backend's `totalOrganizations` value.
- **Disabled query:** the hook returns the query-state adapter's loading and offline semantics instead of treating a not-yet-enabled query as a confirmed empty result.
- **Offline or paused query:** `queryState` supplies `isOffline` and loading behavior so the dashboard can distinguish connectivity problems from a tenant with no customers.

This separation prevents a transient device-count failure from replacing the entire section with a “no customers” state. It also prevents an organization request that failed during reconnect from being cached as a successful empty answer.

## Performance Characteristics

The three independent reads are started with `Promise.all` when counts are enabled. Organization retrieval and both count retrievals therefore share one critical-path request stage rather than waiting for the organization list before starting device counts.

The implementation makes two count requests instead of three because online and offline managed devices form the complete managed-device partition for this view. It also avoids sending an organization ID list that the backend facet ignores, reducing request payload size and preventing unnecessary dependency between the list and count reads.

The query retains the previous data while a mount-triggered refresh is in progress. This supports a dashboard refresh without replacing the existing rows with a skeleton.

## Component Interaction

```mermaid
sequenceDiagram
    participant Section as Dashboard section
    participant Hook as useCustomersOverview
    participant Query as TanStack Query
    participant GraphQL as GraphQL API
    participant Counts as Device count API
    participant State as queryState

    Section->>Hook: Request rows
    Hook->>Query: Build key and query options
    Query->>GraphQL: Get organizations
    Query->>Counts: Get managed online counts
    Query->>Counts: Get managed offline counts
    GraphQL-->>Query: Organization edges and filtered count
    Counts-->>Query: Online count map
    Counts-->>Query: Offline count map
    Query->>Hook: Resolve rows and total
    Hook->>State: Normalize loading, offline, and error state
    State-->>Section: Renderable overview model
```

## Usage Guidance

Use `OrganizationOverviewRow` when a dashboard component needs the normalized customer overview contract. Prefer the hook's returned `rows` rather than reconstructing organization and device data in the component layer.

```typescript
const {
  rows,
  loading,
  error,
  isOffline,
  totalOrganizations,
  refresh,
} = useCustomersOverview();

if (loading) {
  // Render the customer-section skeleton.
}

if (error) {
  // Render the section error state.
}

// Rows are already normalized, ranked, and limited.
```

When a different row count is needed, pass a positive limit explicitly. The limit affects both the query key and the final post-sort slice, so changing it creates a distinct cached overview result.

## Maintenance Considerations

When changing this module, preserve the following invariants:

- Keep `OrganizationOverviewRow` stable unless every dashboard consumer is updated.
- Keep organization-request failures distinct from device-count failures.
- Do not make the count requests depend on the organization list unless the backend contract changes.
- Preserve post-sort limiting so the displayed organizations remain the highest-device organizations.
- Include permission mode in cache identity when changing which fields are requested.
- Keep disabled-query behavior separate from a confirmed empty organization result.
- Revisit the `first: 100` bound if the dashboard must support more than 100 organizations or if pagination becomes part of the overview.

## Related Runtime Dependencies

The module relies on shared frontend capabilities for authentication, permission evaluation, GraphQL field extraction, API transport, query-state normalization, retry policy, device filtering constants, and dashboard query keys. Those capabilities are imported at runtime and are intentionally not duplicated in this document.

The only local source component documented by this module is `OrganizationOverviewRow`; the fetch helpers and `useCustomersOverview` hook remain private implementation details in the same file. No additional module-documentation links are included because no other generated documentation files were verified for this run.

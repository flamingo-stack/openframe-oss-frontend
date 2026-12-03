# Dashboard

The Dashboard module is the web application's operational summary surface. It combines organization-level customer visibility with device and ticket metrics so an authenticated operator can assess fleet health, workload, and service outcomes from one page.

## Purpose

The Dashboard module provides two complementary data views:

- **Customer device overview** — lists organizations and ranks them by the number of managed devices, while exposing online and offline device counts and percentages.
- **Summary statistics** — reports device lifecycle and connectivity buckets alongside ticket volume, resolution performance, average resolution time, and average Fae rating.

The module is intentionally thin at the API boundary. It reuses the shared device query layer, ticket statistics query and transformation helpers, authenticated API client, and query-state handling rather than duplicating domain behavior.

## Architecture Overview

```mermaid
flowchart LR
    Page["Dashboard page"] --> Overview["Customer overview hook"]
    Page --> Stats["Dashboard API service"]
    Overview --> OrgQuery["Organizations GraphQL query"]
    Overview --> DeviceOrg["Device organization counts"]
    Stats --> DeviceStats["Device status counts"]
    Stats --> TicketStats["Ticket statistics GraphQL query"]
    OrgQuery --> Api["Authenticated API client"]
    TicketStats --> Api
    DeviceOrg --> DeviceLayer["Shared device query layer"]
    DeviceStats --> DeviceLayer
    Overview --> QueryState["React Query and query state"]
```

## Module Structure

The Dashboard module is divided into two focused implementation areas:

- [Customer Overview](customer_overview.md) — loads organizations and device counts concurrently, normalizes them into display rows, and manages authenticated query state.
- [Dashboard API Service](dashboard_api_service.md) — exposes singleton service methods for device and ticket summary statistics.

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Dashboard
    participant Overview as "Customer overview"
    participant Service as "Dashboard API service"
    participant API as "GraphQL and device APIs"

    User->>Dashboard: Open dashboard
    Dashboard->>Overview: Request organization overview
    Dashboard->>Service: Request summary statistics
    Overview->>API: Fetch organizations and online or offline counts
    API-->>Overview: Organization and count maps
    Overview-->>Dashboard: Ranked customer rows
    Service->>API: Fetch device status counts
    Service->>API: Fetch ticket statistics
    API-->>Service: Device and ticket aggregates
    Service-->>Dashboard: Summary cards data
    Dashboard-->>User: Render dashboard metrics
```

## Customer Overview Behavior

The customer overview treats the organization list as the primary subject and device counts as supporting detail. Organization failures therefore remain query errors, while failures in either device-count request degrade the device columns to zeroes instead of replacing the customer list with an empty state.

The hook runs the organization request and both managed-device connectivity requests in parallel. Online and offline managed devices form a partition, so the total for each organization is calculated locally as `active + inactive`. Rows are sorted by total device count before the default display limit of 10 is applied.

Query behavior is designed for dashboard navigation:

- Requests are enabled only after authentication is available.
- Cached data remains available for up to 10 minutes.
- Returning to the dashboard always triggers a refresh while retaining the previous answer during loading.
- A failed organization query remains an error and can retry once; it must not be converted into a successful empty response.
- Offline and paused states are surfaced through the shared query-state abstraction.

## Summary Statistics Behavior

The Dashboard API service exposes device and ticket statistics through a singleton instance:

- Device statistics combine the default dashboard lifecycle statuses with a managed-device connectivity query.
- Active and inactive values represent online and offline managed devices.
- Pending and trash values are derived from lifecycle status counts.
- Percentages are calculated against the overall dashboard device total and safely resolve to zero when that total is zero.
- Ticket statistics use the ticket statistics query, resolve the ticket-status kind breakdown, preserve a formatted average resolution time, and round the average Fae rating to one decimal place.

## Error Handling and Resilience

The two areas use different failure policies because their data has different user value. The customer overview preserves a valid organization list when its secondary device counters fail, whereas the Dashboard API service wraps device and ticket failures with operation-specific errors so callers can render an appropriate error state.

The implementation also validates response structure before reading nested GraphQL data. Missing organization or ticket statistics payloads are treated as failures rather than being presented as legitimate zero-valued dashboards.

## Dependencies

The Dashboard module depends on the following repository areas:

- The shared device query layer for organization, status, connectivity, and lifecycle counts.
- The ticket query and statistics helpers for ticket aggregates and status-kind presentation.
- The authenticated API client for GraphQL requests.
- React Query and the shared query-state helper for caching, refresh, loading, offline, and error state.
- The OpenFrame frontend core feature constants for device statuses, connectivity values, dashboard status expansion, and trash status expansion.

## Maintenance Notes

When changing the Dashboard module, preserve the distinction between primary and secondary data. Do not turn an organization request failure into an empty successful result, and do not make the organization list depend serially on device count requests. When adding a metric, document its source query, denominator for percentages, empty-value behavior, and whether its failure should block the entire dashboard section.

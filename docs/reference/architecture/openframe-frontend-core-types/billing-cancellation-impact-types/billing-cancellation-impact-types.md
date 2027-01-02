# Billing Cancellation Impact Types

The Billing Cancellation Impact Types module defines the type contracts and query behavior used to estimate what a customer may lose when cancelling a subscription. It is implemented alongside the cancellation-impact hook and supplies counts for tickets, monitoring policies, and saved queries.

The module is intentionally read-only and best effort. It gathers data from the ticket GraphQL service and Fleet REST endpoints without blocking the cancellation experience when an ancillary source is unavailable.

## Purpose and Scope

The module has two exported TypeScript interfaces:

- `GraphQlEnvelope<T>` describes the optional `data` and `errors` fields returned by the ticket GraphQL request.
- `ExternalCancellationImpact` describes the normalized counts consumed by the cancellation flow.

The module also contains the `useCancellationImpact` React hook and its ticket-count helper. Although the module is named for its types, its types are closely coupled to the query boundary that produces them.

The source implementation is in [`use-cancellation-impact.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/cancel/use-cancellation-impact.ts).

## Architecture Overview

The hook combines three independently obtained values into one stable shape. Tickets use the application API client to issue a raw POST to the AI agent GraphQL endpoint. Monitoring policies and saved queries use the Fleet API client, subject to the administrative role gate.

```mermaid
flowchart LR
    Consumer["Cancellation Flow"] --> Hook["useCancellationImpact"]
    Hook --> RoleGate["useAdminRoleGate"]
    Hook --> ReactQuery["TanStack Query"]
    ReactQuery --> TicketFetch["Ticket Count Fetch"]
    ReactQuery --> FleetFetch["Fleet Count Fetches"]
    TicketFetch --> TicketsApi["AI Agent GraphQL\n/chat/graphql"]
    FleetFetch --> PoliciesApi["Fleet Policies REST"]
    FleetFetch --> QueriesApi["Fleet Queries REST"]
    TicketsApi --> Normalized["ExternalCancellationImpact"]
    PoliciesApi --> Normalized
    QueriesApi --> Normalized
```

## Core Type Contracts

### GraphQlEnvelope

`GraphQlEnvelope<T>` models the response envelope used by the ticket GraphQL request:

- `data?: T` contains the successful payload when present.
- `errors?: Array<{ message: string }>` contains GraphQL-level failures.

The envelope is generic so the transport wrapper can describe the payload shape without coupling the transport to a particular query. For the cancellation query, the payload is expected to contain an optional `ticketStatistics.totalCount` value.

This interface is local to the cancellation-impact implementation and is not a general GraphQL response abstraction for the application.

### ExternalCancellationImpact

`ExternalCancellationImpact` is the normalized result returned by `useCancellationImpact`:

| Field | Type | Meaning |
| --- | --- | --- |
| `tickets` | `number` | Total tickets across all lifecycle statuses, including active, on-hold, and resolved tickets. |
| `monitoringPolicies` | `number` | Number of Fleet monitoring policies available to the request. |
| `savedQueries` | `number` | Number of Fleet saved queries available to the request. |

All fields are required and numeric. A value of `0` means either that the source reported zero or that the source was unavailable, unauthorized, or returned an unusable response. Consumers should therefore treat these counts as impact estimates rather than authoritative deletion totals.

## Query and Transport Boundaries

### Ticket GraphQL Query

Tickets are queried from `/chat/graphql`, not the main `/api/graphql` schema. The request posts the `CancellationTicketTotal` operation and asks for `ticketStatistics.totalCount`.

The helper validates both transport and GraphQL failures:

1. A non-OK API response becomes a failed request.
2. A GraphQL response containing errors becomes a failed request.
3. A missing `totalCount` is normalized to `0`.
4. A successful numeric `totalCount` is returned unchanged.

The implementation deliberately uses the lifecycle-aware `totalCount` field. It does not reconstruct the total from legacy status-count fields because those fields may be empty when custom ticket statuses are enabled.

### Fleet Counts

The hook obtains policy and query counts through `fleetApiClient`:

- `getPoliciesCount()` supplies `monitoringPolicies`.
- `getQueriesCount()` supplies `savedQueries`.

A Fleet result contributes a value only when its promise fulfills and its response has `ok === true`. Otherwise, the corresponding field becomes `0`.

Fleet is queried only when `useAdminRoleGate()` does not return `'denied'`. When the gate denies access, the hook still returns the complete `ExternalCancellationImpact` shape, but the Fleet fields resolve to `0`. This keeps the result predictable while avoiding requests that the Fleet proxy will reject.

## Data Flow

```mermaid
sequenceDiagram
    participant View as Cancellation View
    participant Hook as useCancellationImpact
    participant Query as TanStack Query
    participant Gate as Admin Role Gate
    participant Tickets as Ticket GraphQL
    participant Fleet as Fleet API

    View->>Hook: Render cancellation impact
    Hook->>Gate: Read current access state
    Hook->>Query: Read or create cached query
    Query->>Tickets: POST CancellationTicketTotal
    alt Fleet access is allowed
        Query->>Fleet: Request policies count
        Query->>Fleet: Request saved queries count
    else Fleet access is denied
        Query->>Fleet: Skip protected count requests
    end
    Tickets-->>Query: totalCount or failure
    Fleet-->>Query: Policy and query results or failures
    Query-->>Hook: Normalized counts
    Hook-->>View: ExternalCancellationImpact or undefined
```

Within the query function, the three operations are settled independently with `Promise.allSettled`. This means a ticket failure does not prevent successful Fleet counts from appearing, and a Fleet failure does not prevent a ticket count from appearing.

## Hook Lifecycle

### Initial State

`useCancellationImpact` returns `undefined` until TanStack Query has produced data. This distinguishes the loading state from a completed result whose counts happen to be zero.

### Cache Identity

The query key is:

```typescript
['cancellation-impact', fleet]
```

The Boolean role decision is part of the key. Consequently, a transition between Fleet-allowed and Fleet-denied states does not reuse a result generated under the other access state.

### Freshness

The query uses a `staleTime` of 60 seconds. Re-renders within that interval can reuse the cached estimate, while later reads may refresh the counts.

### Completion and Failure Semantics

The query function always returns an `ExternalCancellationImpact` object after settling its sources. Individual failures are converted to zero values rather than surfaced as query failures or user-facing toasts. This is appropriate because the data is ancillary to cancellation, but it also means consumers cannot distinguish an actual zero from an unavailable source using this type alone.

## Process Flow

```mermaid
flowchart TD
    Start["Cancellation impact requested"] --> Access["Evaluate admin role gate"]
    Access --> Key["Build query key with Fleet access"]
    Key --> Ticket["Fetch ticketStatistics.totalCount"]
    Key --> FleetDecision{{"Fleet access allowed?"}}
    FleetDecision -->|"Yes"| Policies["Fetch policy count"]
    FleetDecision -->|"Yes"| Queries["Fetch saved-query count"]
    FleetDecision -->|"No"| Skip["Skip Fleet requests"]
    Ticket --> Settle["Settle all sources independently"]
    Policies --> Settle
    Queries --> Settle
    Skip --> Settle
    Settle --> Normalize["Map unavailable values to zero"]
    Normalize --> Result["Return ExternalCancellationImpact"]
```

## Consumer Guidance

Consumers should use the result as explanatory cancellation UI data:

- Render a loading state while the hook returns `undefined`.
- Render each count only when the product flow wants to communicate possible impact.
- Do not interpret `0` as proof that no tickets, policies, or queries exist.
- Avoid issuing duplicate requests in components; use the hook and its TanStack Query cache.
- Treat the ticket count as a cross-status total rather than an active-ticket count.
- Keep Fleet-dependent UI tolerant of zero values because access restrictions and source failures are intentionally silent.

A consumer should not call the ticket endpoint directly. The endpoint selection and GraphQL envelope validation belong to this module so that the cancellation flow remains aligned with the AI agent schema.

## Dependency Relationships

| Dependency | Role in this module |
| --- | --- |
| TanStack Query `useQuery` | Caches the estimate, controls freshness, and exposes the result to React consumers. |
| `useAdminRoleGate` | Determines whether protected Fleet count requests should be attempted. |
| `apiClient` | Sends the raw ticket GraphQL POST request. |
| `fleetApiClient` | Retrieves monitoring-policy and saved-query counts. |
| Ticket GraphQL schema | Supplies the lifecycle-aware ticket total. |
| Fleet REST APIs | Supply the policy and saved-query totals. |

The module does not mutate billing state, cancel subscriptions, or delete any of the counted resources. Those responsibilities remain outside this read-only impact query.

## Error Handling and Operational Considerations

- **Ticket transport failure:** `tickets` becomes `0` after the rejected promise settles.
- **Ticket GraphQL error:** `tickets` becomes `0` after the helper rejects on the returned `errors` array.
- **Missing ticket data:** `tickets` becomes `0` through optional access and nullish fallback.
- **Fleet non-OK response:** The relevant Fleet field becomes `0`.
- **Fleet request rejection:** The relevant Fleet field becomes `0`.
- **Fleet role denial:** Both Fleet requests are skipped and both Fleet fields become `0`.
- **Partial outage:** Successful sources remain visible because each source is settled independently.

Because the normalized type has no per-source status, telemetry or a future richer contract would be required if the product needs to communicate whether a zero is authoritative or degraded.

## Maintenance Notes

When changing this module:

1. Preserve `/chat/graphql` for the ticket query unless the ticket schema is intentionally migrated.
2. Keep `ticketStatistics.totalCount` as the source of truth for cross-status totals.
3. Update the `ExternalCancellationImpact` interface and normalization logic together when adding a new impact category.
4. Include any access condition in the TanStack Query key if it changes which sources are queried.
5. Preserve independent settlement unless cancellation must become dependent on every ancillary source.
6. Revisit the silent-zero behavior before adding UI that presents these values as guaranteed inventory.

## Summary

Billing Cancellation Impact Types provides the cancellation flow with a stable, three-field impact estimate. Its type contracts describe the GraphQL envelope and normalized counts, while `useCancellationImpact` coordinates cached reads from the ticket GraphQL service and Fleet REST APIs. Access-aware querying, independent settlement, and zero-value degradation keep the cancellation experience responsive even when ancillary services are unavailable.

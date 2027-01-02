# Tickets List Hooks

The Tickets List Hooks module provides the customer-scoped ticket-list query used by the OpenFrame frontend. It is implemented by `useTicketsList` in the OpenFrame frontend core library and consumed by the web application through the published frontend-core artifact.

The hook coordinates identity gating, runtime endpoint resolution, request normalization, authenticated pagination, TanStack Query caching, live-refresh behavior, and a stable return contract for ticket-list views. It does not resolve the customer identity itself. Instead, its parent passes the already-resolved customer email so the list can move monotonically from gated to loading to rendered states without an identity-resolution race.

**Source:** [OpenFrame frontend core `use-tickets-list.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/hooks/use-tickets-list.ts)

## Position In The System

Tickets List Hooks is part of the ticket-related hook and engagement area of the OpenFrame frontend core library. The current application consumes that library through the pinned `@flamingo-stack/openframe-frontend-core` preview package. The hook is a client-side adapter between a ticket-list view and the `/api/chat/agent/find-ticket` service endpoint.

```mermaid
flowchart LR
    ParentView["Ticket List Parent"] -->|"customerEmail and filters"| TicketsHook["Tickets List Hooks"]
    Runtime["Chat Runtime Context"] -->|"findTicketUrl"| TicketsHook
    TicketsHook -->|"authenticated POST"| FindTicket["find-ticket Endpoint"]
    FindTicket -->|"tickets, count, page, sync"| TicketsHook
    TicketsHook -->|"normalized list state"| ParentView
    LiveProvider["Ticket Live Provider"] -->|"invalidate tickets queries"| QueryCache["TanStack Query Cache"]
    TicketsHook --> QueryCache
```

The module does not publish a standalone frontend artifact. It is assembled into the `@flamingo-stack/openframe-frontend-core` package, which this repository consumes at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Responsibilities

Tickets List Hooks has the following responsibilities:

- Select the configured `findTicketUrl` from the required chat runtime, with `/api/chat/agent/find-ticket` as the fallback.
- Accept the parent-resolved customer email as the identity source for the query.
- Normalize search text, status, page number, and page size before building the request.
- Disable the query when no customer email is available.
- Submit an authenticated `POST` request through `embedAuthedFetch`.
- Convert the endpoint response into a stable ticket-list return object.
- Preserve separate cache slots for identity, filters, page, and page size.
- Treat ticket freshness as refetch-driven rather than interval-polling-driven.
- Expose pagination metadata, synchronization metadata, loading state, errors, and manual refetching to the caller.

It intentionally does not perform customer identity resolution, render ticket rows, own URL state, or define ticket mutation behavior. Mutation invalidation is performed by ticket action consumers, while live updates are expected to invalidate the shared `['tickets']` query family.

## Core Components

### `UseTicketsListFilters`

`UseTicketsListFilters` is the input contract for `useTicketsList`.

| Field | Type | Normalization | Purpose |
| --- | --- | --- | --- |
| `customerEmail` | `string` | Used as supplied for identity gating and cache identity | Customer identity resolved by the parent view |
| `search` | `string` | Trimmed, default `''` | Free-text ticket search sent as `query` |
| `status` | `string` | Trimmed and lowercased; `''` and `all` become no filter | Canonical ticket status filter |
| `page` | `number` | Positive integer, default `1` | One-based page number |
| `pageSize` | `number` | Positive integer, default `20`, capped by `PAGE_PARAM_LIMITS.maxPageSize` | Number of tickets requested per page |

The hook does not add a client-supplied scope to the request. The endpoint self-scopes the result using the authenticated session identity. The customer email is used locally to decide whether the query may run and to partition client cache entries.

### `UseTicketsListReturn`

The return contract gives list views all state needed for rendering and pagination.

| Field | Type | Meaning |
| --- | --- | --- |
| `tickets` | `TicketData[]` | Current page of tickets, or an empty array before data is available |
| `isLoading` | `boolean` | No data exists for the active query slot, or an empty result is being fetched |
| `isFetching` | `boolean` | TanStack Query is currently fetching, including background refetches |
| `error` | `Error \| null` | Request or response error |
| `refetch` | `() => void` | Starts a manual refetch without exposing the query object |
| `lastUpdatedAt` | `number \| null` | Timestamp of the last successful query update |
| `sync` | `DataSync \| null` | Mirror source and last-read metadata returned by the endpoint |
| `totalCount` | `number` | Total matching tickets across all pages |
| `page` | `number` | Server-echoed page, falling back to the normalized request page |
| `pageSize` | `number` | Server-echoed page size, falling back to the normalized request size |
| `totalPages` | `number` | Server-provided page count or locally computed page count, clamped by the shared helper |

### `useTicketsList`

`useTicketsList` is the executable hook. It combines the input contract, runtime configuration, request execution, query policy, and response projection.

## Request Processing

The hook processes inputs in a fixed order:

1. Read the endpoint from `useRequiredChatRuntime().endpoints.findTicketUrl`.
2. Fall back to `FIND_TICKET_ENDPOINT` when runtime configuration does not provide a URL.
3. Trim the search string.
4. Trim and lowercase the status string.
5. Convert `all` and an empty status to an omitted status filter.
6. Normalize page and page size with `positiveInt`.
7. Disable the query when `customerEmail` is empty.
8. Submit the normalized request only when the query is enabled.

```mermaid
flowchart TD
    Inputs["Hook Filters"] --> Endpoint["Resolve Runtime Endpoint"]
    Endpoint --> Normalize["Normalize Search, Status, Page, and Page Size"]
    Normalize --> Identity{{"Customer Email Present?"}}
    Identity -->|"No"| Disabled["Query Disabled"]
    Identity -->|"Yes"| Key["Build Identity-Keyed Query Key"]
    Key --> Request["POST Authenticated Request"]
    Request --> Response{{"HTTP Response OK?"}}
    Response -->|"No"| Error["Throw Request Error"]
    Response -->|"Yes"| Project["Project Response Into Return Contract"]
    Project --> Render["Ticket List Consumer"]
```

## Endpoint Contract

The endpoint is called with an authenticated JSON `POST` request. The request always contains `query`, `page`, and `pageSize`. It contains `status` only when a non-empty status other than `all` remains after normalization.

```json
{
  "query": "printer",
  "page": 1,
  "pageSize": 20,
  "status": "open"
}
```

The server treats an empty `query` as a request to list all tickets in the caller's self-scoped collection. The server may cap the requested page size at 100 and may echo the effective pagination values in its response.

The response is interpreted using this shape:

```typescript
interface FindTicketResponse {
  tickets?: TicketData[];
  count?: number;
  totalCount?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  scope?: 'self' | 'all';
  sync?: DataSync;
}
```

The hook prefers `totalCount` over `count`, and both over the current page length. This preserves a server-provided total while still allowing a minimal response to render. It prefers server-provided `totalPages`; otherwise it computes the value from the total count and effective page size.

## Query Identity And Cache Behavior

Each combination of customer identity, search, status, page, and page size receives a distinct TanStack Query key:

```text
['tickets', 'self', identity, search, status, page, pageSize]
```

The identity segment is the customer email, with `anon` used as a defensive fallback when the hook is mounted without an email. Because identity is part of the key, switching proxy credentials or customer context creates a new cache slot instead of briefly displaying the previous identity's list.

Separate filter and pagination combinations also remain separate. Changing the URL or a list filter therefore selects another query slot instead of overwriting the previous slot.

The query is configured with the following freshness policy:

| Option | Value | Effect |
| --- | --- | --- |
| `staleTime` | `0` | Data is immediately eligible for refetch |
| `gcTime` | `0` | Inactive query data is not retained for a normal cache lifetime |
| `refetchOnMount` | `always` | Mounting a consumer requests fresh data |
| `refetchOnWindowFocus` | `true` | Returning to the window requests fresh data |
| Interval polling | Not configured | Freshness is driven by mounts, focus, navigation, and invalidation |

The hook's implementation notes identify `TicketLiveProvider` as the push-driven freshness mechanism. Ticket action consumers invalidate the `['tickets']` query family after mutations so all matching list slots can refresh.

## Loading And Error Semantics

The hook derives the primary loading state from whether the active query slot has data rather than relying only on TanStack Query's status flags.

- Before the enabled query has received data, `isLoading` is `true`.
- When existing data is being refreshed, `isLoading` is normally `false`, while `isFetching` remains `true`.
- If a filter change is fetching and the active slot has an empty ticket array, `isLoading` remains `true` to bridge the empty-result transition with a skeleton state.
- When the query is disabled because the email is empty, `isLoading` is `false` even though no request is made.
- `error` contains the query error or `null`.

For non-successful HTTP responses, the hook reads up to 200 characters of response text and throws an error in the form `find-ticket failed: status body`. JSON parsing errors and authentication errors also surface through the query error path.

This separation supports a list UI that can distinguish three states: first load, background refresh with visible data, and a fresh empty result.

## Pagination And Result Projection

The projection logic applies conservative fallbacks:

1. `tickets` defaults to `[]`.
2. `totalCount` uses `totalCount`, then `count`, then the current ticket-page length, then `0`.
3. `page` uses the server echo or the normalized request page.
4. `pageSize` uses the server echo or the normalized request page size.
5. `totalPages` uses the server value or `pageCount(totalCount, pageSize)`.
6. The shared page-count helper keeps an empty result renderable as at least one page.

```mermaid
flowchart LR
    Payload["Endpoint Payload"] --> Rows["tickets or empty array"]
    Payload --> Count["totalCount, count, or row length"]
    Payload --> Page["echoed page or requested page"]
    Payload --> Size["echoed size or requested size"]
    Count --> Pages["server totalPages or pageCount"]
    Rows --> Contract["UseTicketsListReturn"]
    Pages --> Contract
    Page --> Contract
    Size --> Contract
    Payload --> Sync["sync or null"]
    Sync --> Contract
```

The server-echoed page and page size are important because the server may apply its own limits. Consumers should use the returned values, rather than assuming that the requested values were accepted unchanged.

## Authentication And Scoping

Requests use `embedAuthedFetch`, which supplies the embedding application's authentication behavior. The endpoint self-scopes tickets from the authenticated session email. The hook does not send `customerEmail` as a scope parameter and does not attempt to broaden the result to an administrator-wide list.

An empty customer email is treated as a mounting or parent-gating error. The hook prevents the request instead of issuing an unauthenticated call that would predictably fail. The parent is expected to resolve identity before mounting the list consumer.

## Integration Sequence

```mermaid
sequenceDiagram
    participant Parent as Ticket List Parent
    participant Hook as Tickets List Hooks
    participant Runtime as Chat Runtime
    participant Query as TanStack Query
    participant Fetch as Authenticated Fetch
    participant Api as find-ticket Endpoint
    Parent->>Hook: Pass customerEmail and list filters
    Hook->>Runtime: Read findTicketUrl
    Hook->>Query: Register identity and filter query key
    Query->>Fetch: Execute normalized POST
    Fetch->>Api: Send query, status, page, and pageSize
    Api-->>Fetch: Return tickets, totals, and sync metadata
    Fetch-->>Query: Resolve response or error
    Query-->>Hook: Expose data and fetch state
    Hook-->>Parent: Return list, pagination, loading, and sync state
```

## Freshness And Mutation Flow

Ticket data is intended to appear live. The hook does not poll on a timer. Instead, freshness comes from query lifecycle events and explicit invalidation.

```mermaid
flowchart TD
    Mutation["Ticket Mutation"] --> Invalidate["Invalidate tickets Query Family"]
    LiveEvent["Ticket Live Event"] --> Invalidate
    Focus["Window Focus"] --> Refetch["Fresh Refetch"]
    Mount["List Mount"] --> Refetch
    Invalidate --> Refetch
    Refetch --> Endpoint["find-ticket Endpoint"]
    Endpoint --> Updated["Update Active Query Slot"]
    Updated --> View["Render Current Ticket List"]
```

A consumer that performs a ticket mutation should invalidate the shared `['tickets']` key family after the mutation completes. A live-event provider should use the same family so all identity and filter-specific slots can be refreshed consistently.

## Usage Guidance

A list consumer should:

- Resolve the customer identity before mounting the hook.
- Pass the resolved email unchanged as `customerEmail`.
- Keep search and status values suitable for URL or view state, since the hook performs trimming and canonicalization.
- Use `tickets` for the current page and `totalCount` or `totalPages` for pagination controls.
- Use `isLoading` for initial and empty-transition skeletons.
- Use `isFetching` to indicate a background refresh without replacing visible rows.
- Display `sync` when the UI needs to explain mirror provenance or freshness.
- Use the returned `page` and `pageSize` values when the server may have adjusted pagination.
- Call `refetch` only for an explicit user action; normal freshness is already handled by query lifecycle and invalidation.

## Operational Considerations

### Reverse Proxy Deployments

Embedding hosts can provide `endpoints.findTicketUrl` through the required chat runtime. This allows the endpoint to be routed through a host-specific path, including a reverse-proxy content route. If no endpoint is configured, the hook uses the bare hub path.

### Empty Result Sets

An empty result is a valid successful response, not an error. The return contract supplies an empty `tickets` array and a pagination value that remains renderable as one page. Consumers should avoid using the absence of rows alone to infer that the request has not completed; consult `isLoading` and `isFetching`.

### Identity Changes

When the customer email changes, the query key changes. The new identity therefore receives a separate query slot, preventing stale rows from the previous identity from being treated as current data.

### Server Compatibility

The response parser supports both `totalCount` and the older or alternate `count` field. It also tolerates omitted pagination and synchronization fields. This makes the client resilient to a response that contains only ticket rows while still taking advantage of richer metadata when supplied.

## Testing And Debugging Checklist

When diagnosing a ticket-list issue, verify the following in order:

1. The parent has a non-empty customer email before mounting the consumer.
2. The chat runtime contains the expected `findTicketUrl`, or the default endpoint is reachable.
3. The request body contains the normalized search, status, page, and page size.
4. Authentication is available to `embedAuthedFetch`.
5. The response has a successful HTTP status and valid JSON.
6. The server's echoed page and page size match the pagination controls' assumptions.
7. `totalCount` or `count` represents the full result set rather than only the current page.
8. Mutation and live-event paths invalidate the `['tickets']` query family.
9. A filter change is not being mistaken for a background refresh of the previous query slot.
10. `sync` is interpreted as mirror metadata and not as ticket content.

## Summary

Tickets List Hooks is the frontend boundary for self-scoped, paginated ticket retrieval. Its most important design choices are parent-provided identity, runtime-configurable endpoint resolution, normalized request inputs, identity-aware query keys, no interval polling, and a return contract that distinguishes first-load state from background refresh. Together these choices let ticket-list views render predictable loading and pagination states while remaining fresh through query invalidation and live events.

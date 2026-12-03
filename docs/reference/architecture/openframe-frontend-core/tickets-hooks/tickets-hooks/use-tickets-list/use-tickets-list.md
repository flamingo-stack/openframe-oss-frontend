# Tickets List Hook

The Tickets List Hook, `useTicketsList`, provides the customer-scoped ticket collection used by list and help-center surfaces. It normalizes filters and pagination, owns the TanStack Query key, and exposes response metadata needed by pagination and synchronization indicators.

Its implementation is supplied by the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks/use-tickets-list.ts).

## Public Contract

| Export | Purpose |
| --- | --- |
| `useTicketsList` | Fetches one customer-scoped list page. |
| `UseTicketsListFilters` | Accepts customer email, search, status, page, and page size. |
| `UseTicketsListReturn` | Returns tickets, query state, sync metadata, and normalized pagination. |
| `TICKETS_PAGE_SIZE` | Default page size of 20. |

## Inputs And Normalization

The parent supplies `customerEmail`; this hook intentionally does not call `useChatIdentity`. Passing the already-resolved identity avoids a one-frame race in which a newly mounted identity hook reports no user and the parent incorrectly renders an empty state.

The hook trims search, lowercases status, treats `all` as no status filter, coerces page and page size to positive integers, and caps page size using the shared page parameter limits. The default page is 1 and the default page size is 20.

## Query Key And Request

The query key is:

```text
["tickets", "self", identity, search, status, page, pageSize]
```

Each filter and page combination has an independent cache slot. The request body contains `query`, `page`, and `pageSize`, with `status` added only when a real status filter is present. The endpoint interprets an empty query as a request for all tickets in the authenticated user's self-scoped mirror.

The client does not send an arbitrary customer scope. The server derives ownership from the authenticated session email and rejects anonymous access. The hook stays disabled when `customerEmail` is empty.

## Response And Pagination

The endpoint returns an object, not a bare ticket array. The hook reads the nested `tickets` array and supports both `totalCount` and legacy `count` metadata. It exposes:

- `tickets` for the current page.
- `totalCount` across all pages.
- `page` and `pageSize` echoed by the server when available.
- `totalPages`, computed when the server does not provide it and clamped through shared pagination logic.
- `sync`, describing the mirror source and last-read information.
- `lastUpdatedAt`, based on the successful query timestamp.

Consumers should use `totalPages` rather than calculating from the current page length.

## Freshness And Loading

The list has zero stale time and zero cache retention. Every mount, focus, and navigation fetches current data. Live ticket events invalidate the `tickets` query family, so the module does not use interval polling.

The loading contract is based on data availability for the current key:

- No data for the current slot means `isLoading`.
- An enabled refetch with an empty result also bridges through a skeleton while it is fetching.
- Existing rows remain visible during background refreshes.
- `isFetching` reports any active network refresh.

This prevents a sibling cache slot or a transient enabled-but-not-yet-fetched state from being mistaken for a successful empty list.

## Cache Interaction With Actions

`useTicketActions` invalidates the ticket query family after creation and patches the nested ticket array for status changes. Because the response shape is `{ tickets, count, page, ... }`, consumers and mutation code must preserve that wrapper when updating cache data.

A status mutation may leave a row visible in a cache slot whose filter it no longer matches. This is deliberate when a detail drawer is open: removing the row immediately would unmount the drawer. A later filter change, navigation, manual refresh, or live invalidation reconciles the slot with the server.

## Integration Checklist

- Mount the hook only after the parent has a non-empty authenticated customer email.
- Pass the canonical `open` or `closed` status value, or omit it for all statuses.
- Treat `isLoading` and `isFetching` differently in the UI.
- Render pagination from `totalCount`, `pageSize`, and `totalPages`.
- Display `sync` only when the endpoint supplies mirror metadata.
- Do not assume the returned query data is an array; use the hook's `tickets` field.

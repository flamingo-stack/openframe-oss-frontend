# Chat Card Item Hook

## Overview

The Chat Card Item Hook is a client-side hook in the OpenFrame Frontend Core library. It resolves a compact inline chat-card reference into the complete item record used by the corresponding public list page.

The hook is implemented by `useChatCardItem` and returns a normalized result through `UseChatCardItemResult`. It uses the chat runtime's per-type list URL builder, the shared authenticated embed transport, and shared card-item extraction utilities. This keeps inline chat cards aligned with canonical list APIs instead of reconstructing images, metadata, or relationships inside the chat surface.

The OpenFrame OSS Frontend consumes this functionality from `@flamingo-stack/openframe-frontend-core` version `0.0.977`. The implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-card-item.ts).

## Purpose and Scope

The Chat Card Item Hook fetches the full entity represented by a chat card's `(type, id)` reference. It is intended for cards rendered inside streamed assistant messages, where the surrounding markdown can be parsed and mounted repeatedly.

Its design provides four guarantees:

- **Canonical data:** the hook uses the same list endpoint used by public pages, preserving joins such as authors, categories, platforms, and hosts.
- **Authenticated access:** requests use the host's registered embed authentication adapter rather than an unauthenticated browser request.
- **Request deduplication:** equal `(type, id)` references share a TanStack Query entry and an in-flight request.
- **Reliable state distinction:** a missing entity, a failed request, and a query that never ran are represented differently.

The hook does not render a card, synthesize display metadata, decide how a tombstone is presented, or define the endpoint registry. Those responsibilities belong to the entity-card consumer, chat runtime, and configured list APIs.

## Architecture

```mermaid
flowchart LR
    Card["Inline Chat Card"] --> Hook["useChatCardItem"]
    Hook --> Runtime["Chat Runtime"]
    Runtime --> Builder["buildListUrl(type, id)"]
    Hook --> Query["TanStack Query"]
    Query --> Fetch["embedAuthedFetch"]
    Fetch --> Endpoint["Per-Type List Endpoint"]
    Endpoint --> Extract["extractCardItems and extractItemId"]
    Extract --> Result["UseChatCardItemResult"]
    Result --> Card
```

### Runtime Boundary

Before creating the query, `useChatCardItem` calls `useRequiredChatRuntime`. The runtime supplies `runtime.endpoints.buildListUrl(type, [id])`.

The URL builder is deliberately host-configurable:

- The hub can use its registry-driven list URL builder.
- An embedded application can provide a per-type URL builder that targets its reverse proxy.
- If no URL is registered for a type, the query is disabled and no network request is attempted.

Because the hook uses `useRequiredChatRuntime`, it must run below a configured chat runtime provider.

## Public API

### `useChatCardItem`

```typescript
function useChatCardItem<T = unknown>(
  type: string,
  id: string,
): UseChatCardItemResult<T>
```

| Argument | Type | Description |
| --- | --- | --- |
| `type` | `string` | The card/entity type used by the endpoint builder and extraction utilities. |
| `id` | `string` | The entity identifier used to build the list request and select the returned row. |

The generic `T` lets a caller provide the expected item shape. The default is `unknown`, which keeps the hook safe for entity types whose exact shape is supplied by the consuming card implementation.

### `UseChatCardItemResult`

```typescript
interface UseChatCardItemResult<T = unknown> {
  item: T | undefined;
  isLoading: boolean;
  isError: boolean;
  isFetched: boolean;
  notFound: boolean;
}
```

| Property | Meaning |
| --- | --- |
| `item` | The matching normalized row, or `undefined` while unavailable. |
| `isLoading` | TanStack Query loading state for the item request. |
| `isError` | The request failed with a non-OK status other than 404, or otherwise failed during execution. |
| `isFetched` | True only after a fetch actually completed. It remains false for a disabled query. |
| `notFound` | True only when the server returned HTTP 404. This indicates that the host answered that it has no readable row for the request. |

## Request Lifecycle

```mermaid
sequenceDiagram
    participant Card as Inline Card
    participant Hook as Chat Card Hook
    participant Runtime as Chat Runtime
    participant Query as TanStack Query
    participant Auth as Authenticated Fetch
    participant API as List Endpoint
    Card->>Hook: Call with type and id
    Hook->>Runtime: Build list URL
    Runtime-->>Hook: URL or no URL
    alt URL missing or id empty
        Hook-->>Card: Disabled result, isFetched false
    else URL available
        Hook->>Query: Query by type and id
        Query->>Auth: Fetch URL
        Auth->>API: Authenticated request
        API-->>Auth: Response
        Auth-->>Query: Response
        alt HTTP 404
            Query-->>Hook: notFound true
        else Other non-OK response
            Query-->>Hook: Error state
        else HTTP 200
            Query->>Hook: Extract items and match id
            Hook-->>Card: Item or undefined
        end
    end
```

The query function follows these steps:

1. Return a non-fetching result when the URL is absent. The same disabled behavior applies when `id` is empty because `enabled` requires both a URL and a non-empty identifier.
2. Fetch through `embedAuthedFetch`.
3. Treat HTTP 404 as a completed answer with `notFound: true`; it is not thrown as a query error.
4. Throw for every other non-OK response. This allows callers to distinguish transient failures such as authentication refresh failures, rate limits, and server errors from a deleted or unavailable row.
5. Parse the response as `unknown` and pass it to `extractCardItems(type, data)`.
6. Find the item whose `extractItemId(type, item)` equals the requested `id`.
7. Return the matching row, or `null` internally when a successful response contains no matching row.

## Query Identity, Freshness, and Caching

Each request uses the query key:

```text
["chat-card-item", type, id]
```

This key makes the `(type, id)` pair the cache identity. Concurrent references to the same pair therefore share TanStack Query's in-flight request. Different types or identifiers produce separate entries.

The query options are intentional:

- `staleTime: 0` means data is always considered stale. Every mount can refetch, which is important for mutable entities such as tickets and tasks.
- `gcTime: 30 * 60 * 1000` retains unused data for 30 minutes. This is not a freshness guarantee; it preserves render continuity when streaming markdown remounts a card between chunks.

During a remount, the previous item can remain visible while a fresh request runs. This avoids a skeleton flash without allowing an old row to be treated as permanently current.

## Authentication and Transport

The hook must not replace `embedAuthedFetch` with bare `fetch`. The shared transport follows the same authentication path as chat streams and commands. Depending on the host adapter, that path can include:

- Cross-origin cookies with `credentials: 'include'`.
- A development-ticket Bearer token.
- Refresh and retry behavior after a 401 response.

Using bare `fetch` would omit host-registered credentials and can turn a valid card lookup into a 401 response and an empty card.

## Response Semantics

The distinction between response states is central to safe card rendering:

| Situation | `item` | `isFetched` | `isError` | `notFound` | Recommended interpretation |
| --- | --- | --- | --- | --- | --- |
| URL unavailable or ID empty | `undefined` | `false` | `false` | `false` | The query was disabled; do not claim the entity is absent. |
| Request is in progress | Usually `undefined` | `false` until completion | `false` | `false` | Show loading behavior if the card requires it. |
| HTTP 200 with matching row | Row | `true` | `false` | `false` | Render the current entity. |
| HTTP 200 without matching row | `undefined` | `true` | `false` | `false` | The endpoint completed successfully but returned no matching item; apply consumer-specific handling. |
| HTTP 404 | `undefined` | `true` | `false` | `true` | The host answered that the row cannot be read; this can support a deleted or unavailable tombstone. |
| Other non-OK response | `undefined` or prior data | Query-dependent | `true` | `false` | Treat as a fetch failure, not as proof that the entity was deleted. |

A caller must not infer a deleted entity merely from `item === undefined`. Disabled queries and failed requests also have no item. The `isFetched` and `notFound` flags are the explicit gates for those decisions.

## Data Normalization

The response body is intentionally handled at an `unknown` boundary. `extractCardItems` owns response-shape normalization for the requested type, and `extractItemId` owns type-specific identifier extraction. The hook then performs only the final equality check.

This arrangement avoids a second card-specific implementation of image URL construction, metadata joins, or response parsing. When the canonical list API changes its joins or item shape, the shared extraction path remains the single place to adapt.

## Consumer Integration

The code graph identifies the entity-card dispatch path as a consumer of this functionality. In practice, a card renderer should follow this pattern:

```tsx
const result = useChatCardItem<Entity>(type, id);

if (!result.isFetched && result.isLoading) {
  return <CardSkeleton />;
}

if (result.isError) {
  return null;
}

if (result.notFound) {
  return <DeletedCard />;
}

if (!result.item) {
  return null;
}

return <EntityCard item={result.item} />;
```

The example is illustrative: the exact loading, error, and tombstone components are chosen by the consuming card system. In particular, disabled queries should not take the deleted-card branch.

## Operational Considerations

### Mutable Records

Cards can represent records whose status changes while a conversation is open. The zero freshness window ensures that a newly mounted card does not intentionally reuse an old status indefinitely.

### Streaming Remounts

Assistant messages can remount card components as new chunks arrive. The 30-minute garbage-collection window retains prior data long enough to bridge those remounts, while `staleTime: 0` still triggers a refresh.

### Cross-Host Conversations

A conversation may contain a card produced on a different platform or host. A 404 is therefore a meaningful host-level answer, not necessarily a transport failure. The caller can use `notFound` to render an unavailable or deleted representation without retrying the same request repeatedly.

### Endpoint Configuration

A type without a registered list URL cannot be fetched by this hook. Adding support for a new type requires configuring the runtime endpoint builder and ensuring that the extraction utilities understand that type; changing the card renderer alone is insufficient.

## Testing and Maintenance Guidance

The provided code graph reports no test files directly referencing `useChatCardItem`. Changes to this hook should nevertheless cover the following behavior at the consumer or library level:

- Disabled queries for an empty ID and an unregistered type.
- Query-key reuse and concurrent deduplication for the same `(type, id)`.
- Authenticated transport usage rather than bare `fetch`.
- 404 mapping to `notFound: true` without `isError`.
- Non-404 failures mapping to `isError: true`.
- Successful matching and non-matching rows.
- `isFetched` remaining false when the query is disabled.
- Fresh remount behavior with retained prior data.

When changing endpoint or response-shape behavior, update the shared runtime builder or extraction utilities rather than adding parallel normalization logic to this hook.

## Summary

The Chat Card Item Hook is the data boundary between inline chat-card references and canonical OpenFrame content records. It combines runtime-selected list URLs, authenticated embedded requests, type-aware extraction, TanStack Query deduplication, and explicit response-state semantics. Its most important contract is that missing data, failed data, and data that was never requested remain distinguishable to the card renderer.

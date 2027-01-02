# Chat Card Item Hooks

The Chat Card Item Hooks module provides the data-loading boundary for inline entity cards rendered inside chat messages. Its public hook, `useChatCardItem`, resolves one referenced entity by type and identifier, fetches the entity through the host-configured list endpoint, normalizes the response, and exposes query state suitable for card rendering.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [use-chat-card-item.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-card-item.ts).

## Purpose And Scope

Inline chat cards often reference records that are represented compactly in a conversation. The hook retrieves the complete mapped row using the same list API used by public application pages. This keeps chat cards aligned with the canonical page data shape, including joins such as authors, categories, platforms, and hosts.

The module is responsible for:

- Building a type-specific list URL through the active chat runtime.
- Avoiding requests when no URL is registered or the identifier is empty.
- Sending authenticated requests through the embedding host's authentication adapter.
- Extracting and matching the requested row from a list-shaped response.
- Distinguishing a confirmed `404` from a successful response with no matching row.
- Exposing TanStack Query lifecycle state to card renderers.
- Sharing concurrent requests for the same `(type, id)` pair through a stable query key.

The module does not synthesize image URLs or metadata, own the endpoint registry, or decide how a card is visually rendered.

## Module Contents

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `UseChatCardItemResult<T>` | TypeScript interface | Describes the item and fetch-state contract returned to card consumers. |
| `useChatCardItem<T>` | React hook | Resolves, fetches, normalizes, and caches one chat-card item. |

## Architecture Overview

The hook is a thin adapter between a chat runtime, the authentication boundary, shared response extraction utilities, and TanStack Query.

```mermaid
flowchart LR
    CardRenderer["Inline Card Renderer"] --> Hook["useChatCardItem"]
    Hook --> Runtime["Chat Runtime"]
    Runtime --> UrlBuilder["buildListUrl(type, ids)"]
    Hook --> Query["TanStack Query"]
    Query --> AuthFetch["embedAuthedFetch"]
    AuthFetch --> HostAuth["Host EmbedAuthAdapter"]
    AuthFetch --> ListApi["Type-Specific List API"]
    ListApi --> Extract["extractCardItems and extractItemId"]
    Extract --> Hook
```

## Runtime And Dependency Boundaries

### Chat Runtime

`useRequiredChatRuntime` supplies the required runtime context. The hook reads `runtime.endpoints.buildListUrl`, allowing each host to map a card type to the correct list endpoint. The hub can provide a registry-driven builder, while an embedded application can provide a reverse-proxy-aware builder.

The hook does not hard-code routes. A missing URL is treated as a disabled query rather than as a network failure.

### Authenticated Fetch

Requests use `embedAuthedFetch`, not the browser's bare `fetch`. This preserves the same authentication path used by chat streams and commands. Depending on the host adapter, that path can provide cookie credentials, a development-ticket bearer token, and refresh-and-retry behavior after an unauthorized response.

This boundary is important for embedded and cross-origin deployments. A bare request could omit credentials and cause a valid card to appear blank because the list endpoint returns `401`.

### Response Extraction

The response is parsed as `unknown` and passed to `extractCardItems`. The resulting items are matched with `extractItemId(type, item)`. This keeps response-shape normalization in shared utilities rather than duplicating type-specific mapping logic in the hook.

## Query Identity And Batching

Each request uses the query key:

```text
["chat-card-item", type, id]
```

Consequently, all mounted consumers that reference the same type and identifier share one TanStack Query entry. Concurrent references in the same assistant message can therefore reuse one in-flight request. The key includes both dimensions so records with the same identifier in different card domains do not collide.

```mermaid
flowchart TD
    ReferenceA["Card Reference A"] --> QueryKey["chat-card-item, type, id"]
    ReferenceB["Card Reference B"] --> QueryKey
    QueryKey --> OneRequest["One Shared In-Flight Request"]
    OneRequest --> SharedData["Shared Query Result"]
```

## Request And Matching Flow

The query function follows a deliberately strict sequence.

```mermaid
flowchart TD
    Start["Hook Called"] --> BuildUrl["Build List URL"]
    BuildUrl --> Enabled{"URL And ID Present?"}
    Enabled -->|"No"| Disabled["Query Disabled"]
    Enabled -->|"Yes"| Request["Call embedAuthedFetch"]
    Request --> Status404{"Response Is 404?"}
    Status404 -->|"Yes"| Missing["Return notFound True"]
    Status404 -->|"No"| StatusOk{"Response Is OK?"}
    StatusOk -->|"No"| Failure["Throw Fetch Error"]
    StatusOk -->|"Yes"| Parse["Parse JSON As Unknown"]
    Parse --> ExtractItems["Extract Card Items"]
    ExtractItems --> Match["Match Extracted ID"]
    Match --> Result["Return Row Or Null"]
```

### Disabled Queries

The query is enabled only when both conditions are true:

- `runtime.endpoints.buildListUrl(type, [id])` returns a URL.
- `id.length > 0`.

A disabled query does not perform a fetch and does not mean that the entity was absent. Consumers should use `isFetched` to distinguish this state from a completed read.

### Successful Responses

For an HTTP success, the hook parses JSON, extracts the card items for the requested type, and finds the item whose extracted identifier equals the supplied `id`. If the list response is valid but does not contain the identifier, the query returns `row: null` with `notFound: false`.

That distinction prevents a successful, incomplete response from being confused with a transport-level or authorization failure.

### Not Found Responses

An HTTP `404` is represented as `{ row: null, notFound: true }`. This means the current host has no readable row for the reference, or cannot read that type. It is an explicit answer and is not retried by the query function as another lookup attempt.

### Other Errors

Any non-OK response other than `404` throws an error containing the HTTP status. TanStack Query then exposes the failure through `isError`. This preserves the difference between a missing entity and a transient or operational failure such as an authentication refresh miss, rate limit, or server error.

## Public Result Contract

`UseChatCardItemResult<T>` returns the following fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `item` | `T \| undefined` | The matched row, or `undefined` when no row is currently available. |
| `isLoading` | `boolean` | The query is loading according to TanStack Query. |
| `isError` | `boolean` | The query function failed with a non-404 error. |
| `isFetched` | `boolean` | A fetch has actually completed. Disabled queries remain false. |
| `notFound` | `boolean` | The completed response was an HTTP `404`. |

The generic parameter defaults to `unknown`, allowing a caller to provide its expected mapped entity type when the card renderer knows the record shape.

## Cache And Freshness Policy

The hook configures TanStack Query with:

```text
staleTime: 0
gcTime: 30 minutes
```

`staleTime: 0` makes every mounted read immediately stale and eligible for refetch. This is intentional because card entities are mutable. A cached status, badge, or workflow state can become incorrect while a chat conversation remains open.

The thirty-minute garbage-collection time is not a freshness guarantee. It preserves render continuity when streaming assistant content causes surrounding markdown and card components to remount. Existing data can remain visible while the remount-triggered refetch runs, avoiding an unnecessary skeleton flash.

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Loading: URL and ID become available
    Loading --> Success: HTTP success and matching row
    Loading --> Empty: HTTP success without matching row
    Loading --> NotFound: HTTP 404
    Loading --> Error: Other non-OK response
    Success --> Loading: Remount or refetch
    Empty --> Loading: Remount or refetch
    NotFound --> Loading: Explicit refetch
    Error --> Loading: Retry or remount
    Success --> [*]: Query garbage collected
    Empty --> [*]: Query garbage collected
    NotFound --> [*]: Query garbage collected
    Error --> [*]: Query garbage collected
```

## Card Rendering Guidance

A consumer should treat the returned flags as separate signals rather than deriving state from `item` alone:

1. Use `isLoading` to show an initial loading state when appropriate.
2. Render the item only when `item` is defined.
3. Use `isFetched` before interpreting an empty `item` as a confirmed completed read.
4. Use `notFound` for a deleted or unavailable entity presentation, such as a tombstone.
5. Use `isError` for transient or operational failure handling, without labeling the entity as deleted.

The distinction is especially important for disabled queries. Both a disabled query and a completed response without a row can expose an undefined item, but only the latter has completed a fetch.

## Operational Considerations

### Embedded Hosts

Embedded applications must provide a list URL builder for each card type they support and must register an authentication adapter compatible with `embedAuthedFetch`. If either boundary is missing, the hook can remain disabled or receive an unauthorized response even though the chat reference is valid.

### Mutable Records

The hook intentionally favors current data over long-lived cache reuse. Card consumers should not add an independent freshness assumption that would undermine `staleTime: 0`.

### Streaming Messages

Streaming messages can be reparsed as chunks arrive. The query key and thirty-minute garbage-collection window work together to retain the last result while a new mount refetches it. This improves visual stability without allowing the item to be treated as permanently fresh.

### API Shape Changes

Because extraction is delegated to `extractCardItems` and `extractItemId`, changes to list response envelopes or identifiers should be implemented in the shared extraction boundary when possible. The hook should remain focused on query orchestration and state semantics.

## Error And State Matrix

| Situation | Network request | `item` | `isFetched` | `notFound` | `isError` |
| --- | --- | --- | --- | --- | --- |
| No URL or empty ID | No | `undefined` | `false` | `false` | `false` |
| Successful response with match | Yes | Matched row | `true` | `false` | `false` |
| Successful response without match | Yes | `undefined` | `true` | `false` | `false` |
| HTTP `404` | Yes | `undefined` | `true` | `true` | `false` |
| Other non-OK response | Yes | `undefined` | Query-dependent after failure | `false` | `true` |

## Maintenance Checklist

When changing this module, verify that:

- The query key still uniquely identifies a card by type and identifier.
- URL construction remains delegated to the runtime endpoint builder.
- Requests continue to use `embedAuthedFetch`.
- `404` remains distinct from thrown non-OK failures.
- Disabled queries remain distinguishable through `isFetched`.
- Item matching continues to use the shared extraction utilities.
- Freshness behavior does not reintroduce stale card state.
- Streaming remounts retain render continuity through the configured garbage-collection period.

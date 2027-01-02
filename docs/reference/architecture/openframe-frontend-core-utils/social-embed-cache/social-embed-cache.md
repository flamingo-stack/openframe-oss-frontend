# Social Embed Cache

The Social Embed Cache module is the shared client-side fetch layer for Reddit and Twitter embeds. It provides per-page memory reuse and concurrent-request deduplication, then delegates content retrieval to an embed-specific server proxy. The module is intentionally small: the server proxy owns the durable cache and authenticated upstream access, while the browser coordinates reuse, validation, loading state, and user-facing errors.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes that artifact through the pinned package URL recorded in the repository ecosystem metadata.

## Source And Ownership

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [social-embed-cache.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/social-embed-cache.ts)
- **Runtime consumer:** OpenFrame OSS Frontend applications under `apps/web`
- **Public exports:** `FetchOptions`, `SocialEmbedCache`, and the shared `socialCache` instance

## Purpose And Scope

Social platforms can expose embed data through APIs with different authentication, availability, and response-shape requirements. The Social Embed Cache module normalizes the browser-side part of that problem without trying to model either platform's payload.

Its responsibilities are to:

1. Check a memory cache shared by all embed instances in the current page load.
2. Validate cached and fetched values with the caller-provided type guard.
3. Route misses to the caller-provided proxy endpoint.
4. Deduplicate simultaneous requests for the same URL.
5. Store validated results for later instances.
6. Report data, loading completion, and user-facing errors through callbacks.

It does **not**:

- Persist data across page loads.
- Fetch Reddit or Twitter directly from the browser.
- Refresh stale entries in the background.
- Push browser-fetched data back to the server.
- Define the payload shape for either platform.
- Own the server-side durable cache or upstream authentication.

## Architecture Overview

The browser-side design has two caches with different lifetimes. The memory cache is a module-level map and survives component unmounts during the current page load. The in-flight map exists only while a proxy request is active. Durable caching and authenticated upstream retrieval remain server responsibilities.

```mermaid
flowchart LR
    EmbedA["Reddit or Twitter Embed"] --> Singleton["socialCache Singleton"]
    EmbedB["Another Embed Instance"] --> Singleton
    Singleton --> Memory["Per-Page Memory Cache"]
    Singleton --> Inflight["In-Flight Request Map"]
    Singleton --> Proxy["Configured GET Proxy Endpoint"]
    Proxy --> ServerCache["Server Durable Cache"]
    Proxy --> Upstream["Authenticated Social Upstream"]
```

The `SocialEmbedCache` singleton protects the public access point, but the actual maps are module-level state. This means all instances imported from the same loaded module share cache entries, including callers that instantiate the class directly.

## Component Relationships

```mermaid
classDiagram
    class FetchOptions~TData~ {
        +platform: reddit | twitter
        +url: string
        +apiEndpoint: string
        +dataValidator(data: unknown): boolean
        +onDataUpdate(data: TData): void
        +onError(error: string): void
        +onLoading(loading: boolean): void
    }
    class SocialEmbedCache {
        -instance: SocialEmbedCache
        +getInstance(): SocialEmbedCache
        +getFromMemory(url: string): unknown
        +setInMemory(url: string, data: unknown): void
        +fetchWithHierarchy(options: FetchOptions): Promise~void~
        -fetchFromProxy(url, apiEndpoint, dataValidator): Promise
    }
    class socialCache {
        <<shared export>>
    }
    FetchOptions --> SocialEmbedCache : configures
    socialCache --> SocialEmbedCache : references singleton
```

### `FetchOptions<TData>`

`FetchOptions<TData>` is the integration contract for an embed client:

| Field | Meaning |
| --- | --- |
| `platform` | Selects Reddit or Twitter wording in errors. It does not alter the request URL or response parsing. |
| `url` | The canonical content URL and the key for both memory and in-flight deduplication. |
| `apiEndpoint` | The proxy route used for this call. The module appends the encoded URL as the `url` query parameter. |
| `dataValidator` | A type guard that validates both cached values and proxy responses. |
| `onDataUpdate` | Receives a validated payload. |
| `onError` | Receives a human-readable failure message. |
| `onLoading` | Receives `false` when the operation has completed or failed. |

The generic type is deliberately owned by the caller. This keeps the cache payload-agnostic and lets Reddit and Twitter clients use their own concrete response types.

### `SocialEmbedCache`

`SocialEmbedCache` exposes the singleton accessor, memory-cache helpers, and the historical `fetchWithHierarchy` entry point. The historical name is retained for compatibility with existing embed call sites; the current hierarchy contains only memory lookup followed by proxy retrieval.

### `socialCache`

`socialCache` is the eagerly exported result of `SocialEmbedCache.getInstance()`. Embed clients should normally use this shared export rather than creating their own coordination object.

## Request Lifecycle

```mermaid
flowchart TD
    Start["Embed Requests Content"] --> MemoryLookup["Read Memory Cache By URL"]
    MemoryLookup --> CachedValid{{"Cached Value Valid?"}}
    CachedValid -->|"Yes"| CachedUpdate["Call onDataUpdate"]
    CachedUpdate --> CachedLoading["Call onLoading(false)"]
    CachedValid -->|"No"| ProxyLookup["Look Up In-Flight Proxy Request"]
    ProxyLookup --> Existing{{"Request Already Active?"}}
    Existing -->|"Yes"| Share["Share Promise And Revalidate Result"]
    Existing -->|"No"| GetProxy["GET apiEndpoint?url=EncodedUrl"]
    GetProxy --> Response["Inspect HTTP Response"]
    Response --> Success{{"HTTP 2xx?"}}
    Success -->|"Yes"| Validate["Validate JSON Payload"]
    Success -->|"No"| NotFound{{"HTTP 404?"}}
    NotFound -->|"Yes"| Missing["Return Null"]
    NotFound -->|"No"| Failure["Throw Proxy Error"]
    Validate --> Valid{{"Payload Valid?"}}
    Valid -->|"Yes"| Store["Store In Memory"]
    Store --> Update["Call onDataUpdate"]
    Valid -->|"No"| Invalid["Throw Invalid Shape Error"]
    Share --> SharedResult["Use Validated Shared Result"]
    SharedResult --> SharedOutcome{{"Result Present?"}}
    Missing --> Unavailable["Report Content Unavailable"]
    SharedOutcome -->|"Yes"| Store
    SharedOutcome -->|"No"| Unavailable
    Update --> Done["Call onLoading(false)"]
    Unavailable --> ErrorDone["Call onError, Then onLoading(false)"]
    Failure --> FetchError["Log Failure And Report Error"]
    Invalid --> FetchError
    FetchError --> ErrorDone
```

### 1. Memory Lookup

`fetchWithHierarchy` first calls `getFromMemory(url)`. A cache hit is useful only when the current embed client's `dataValidator` accepts the value. Valid cached data is delivered immediately, and loading is completed without a network request.

A missing entry is represented internally as `null` by `getFromMemory`, although the underlying map stores `unknown` values. The validator therefore remains the authority on whether an entry is usable.

### 2. Proxy Retrieval

On a miss, `fetchFromProxy` performs a `GET` request to:

```text
{apiEndpoint}?url={encodeURIComponent(url)}
```

The request uses `AbortSignal.timeout(15_000)`, so the fetch is bounded by a 15-second timeout. The endpoint is supplied on every call, allowing each embed host to route through its own reverse proxy.

### 3. Response Handling

- A successful response is parsed as JSON and must pass `dataValidator`.
- A `404` is treated as a structured unavailable-content result and becomes `null`.
- Any other non-success status throws an error.
- A successful response with the wrong shape also throws an error.

The caller does not receive raw unvalidated JSON.

### 4. Memory Population

Validated proxy data is stored under the URL and delivered to `onDataUpdate`. Later embed instances on the same page can use that value without another request.

### 5. Completion And Errors

The method always completes the loading state by calling `onLoading(false)` after the memory-hit path, successful proxy path, unavailable-content path, or caught failure path. The method does not call `onLoading(true)`, so the embed client is responsible for setting the initial loading state.

## Concurrency And Deduplication

The in-flight map prevents duplicate proxy requests when several components mount for the same URL before the first response arrives.

```mermaid
sequenceDiagram
    participant First as First Embed
    participant Cache as Social Embed Cache
    participant Proxy as Proxy Endpoint
    participant Second as Second Embed
    First->>Cache: fetchWithHierarchy(url)
    Cache->>Proxy: GET encoded URL
    Second->>Cache: fetchWithHierarchy(same URL)
    Cache-->>Second: Join existing promise
    Proxy-->>Cache: JSON payload
    Cache-->>First: Validated payload
    Cache-->>Second: Revalidated shared payload
    Cache->>Cache: Store payload in memory
```

The tracked promise is removed from `inflightRequests` in a `finally` handler, regardless of success or failure. Rejected requests are therefore not retained as permanent in-flight entries, and a later call can retry.

The map stores `Promise<unknown>` because it is payload-agnostic. A caller joining an existing request runs its own validator against the shared result. This preserves type safety across clients, but a validator that rejects the shared payload receives the same unavailable-content treatment as a structured missing result.

## Cache Keys And Endpoint Selection

Both maps are keyed only by `url`:

- `dataCache`: `url` to `unknown`
- `inflightRequests`: `url` to `Promise<unknown>`

The API endpoint and platform are not part of the key. Integrations must therefore use a stable canonical URL and ensure that the same URL does not require incompatible proxy routes or payload contracts within one page load. If multiple embedders can serve the same URL through different endpoints, they should coordinate their endpoint and validator behavior or normalize their URL strategy before calling this module.

There is no expiry, size limit, persistence, or explicit invalidation method. A page reload creates fresh module state.

## Error Semantics

| Condition | Internal result | Callback behavior |
| --- | --- | --- |
| Valid memory entry | Valid `TData` | `onDataUpdate(data)`, then `onLoading(false)` |
| Valid proxy response | Valid `TData` | Cache, `onDataUpdate(data)`, then `onLoading(false)` |
| Proxy returns `404` | `null` | Platform-specific unavailable message, then `onLoading(false)` |
| Proxy returns another failure status | Thrown error | Log diagnostic, report `Unable to load reddit content` or `Unable to load twitter content`, then finish loading |
| Proxy returns invalid JSON shape | Thrown error | Same generic platform error path |
| Request times out or rejects | Thrown error | Same generic platform error path |
| Shared result fails the joining caller's validator | `null` for that caller | Platform-specific unavailable message, then finish loading |

The method logs proxy failures with the requested platform and URL. The user-facing callbacks intentionally receive short messages rather than raw server or network errors.

## Integration Guidance

An embed client should:

1. Set its own loading state to `true`.
2. Supply the canonical social URL and its proxy endpoint.
3. Provide a narrow type guard for the expected proxy payload.
4. Handle `onDataUpdate` by replacing the embed's data state.
5. Render the `onError` message without exposing internal exception details.
6. Set loading to `false` through the supplied callback behavior.

A representative call shape is:

```typescript
socialCache.fetchWithHierarchy<RedditEmbedPayload>({
  platform: 'reddit',
  url: canonicalRedditUrl,
  apiEndpoint: '/content/api/blog/reddit-proxy',
  dataValidator: isRedditEmbedPayload,
  onDataUpdate: setEmbedData,
  onError: setEmbedError,
  onLoading: setEmbedLoading,
});
```

The example shows the contract only; the concrete `RedditEmbedPayload`, validator, and state handlers belong to the consuming embed client.

### Proxy Contract

The proxy is expected to accept the encoded `url` query parameter and return one of these observable outcomes:

- A successful JSON payload matching the consuming validator.
- `404` when the requested social content is unavailable.
- Another failure status when the proxy or upstream operation fails.

The browser module does not add authentication headers, credentials, cache-control headers, or platform-specific request parameters. Those concerns belong to the configured server proxy.

## Security And Reliability Considerations

- **Server authority:** Direct browser requests are intentionally absent. This avoids relying on unauthenticated upstream APIs and keeps upstream credentials and durable caching on the server.
- **URL encoding:** The requested URL is encoded with `encodeURIComponent` before being placed in the query string.
- **Runtime validation:** JSON is treated as `unknown` until the caller's type guard accepts it.
- **Timeout boundary:** A 15-second abort prevents a hanging proxy request from remaining active indefinitely.
- **Shared failures:** A rejected in-flight promise is propagated to all current sharers, while the `finally` cleanup permits future retries.
- **Page-local data:** The memory cache is not durable storage and should not be treated as a cross-session cache.
- **Logging:** Failed proxy requests include the source URL in console output. Consumers should consider the sensitivity of URLs in their runtime logging environment.

## Testing Considerations

Tests for this module should cover the observable contract rather than implementation details alone:

- A valid memory entry avoids `fetch` and updates data immediately.
- An invalid or absent memory entry calls the configured endpoint with an encoded URL.
- A valid response is validated, cached, and delivered.
- A `404` produces the platform-specific unavailable message.
- Non-404 failures, invalid payloads, timeouts, and rejected fetches produce the generic platform error.
- Concurrent calls for the same URL issue one network request.
- Joining callers independently validate the shared payload.
- In-flight state is removed after both resolved and rejected requests.
- Loading completion is reported on every path, while loading start remains the caller's responsibility.
- Different URLs do not share in-flight work or cached payloads.
- Cache state is reused across multiple `SocialEmbedCache` instances loaded from the same module.

## Design Constraints And Maintenance Notes

The comments in the source describe a deliberate simplification following an incident in which Reddit embeds were unavailable. Do not reintroduce the removed client-side hierarchy of cache-only preflight requests, direct browser fetches, client-to-server cache pushes, or background refreshes without revisiting the server authority model. The supported flow is intentionally limited to:

```text
memory cache → GET proxy → server durable cache or authenticated upstream
```

When changing this module, preserve the following invariants:

1. Raw proxy data must never bypass `dataValidator`.
2. A request for the same URL must be deduplicated while active.
3. In-flight entries must be cleaned up after settlement.
4. The proxy endpoint must remain configurable per call.
5. `404` must remain distinguishable from transport and server failures.
6. Loading completion must be reported for all terminal paths.
7. The cache must remain page-local unless persistence is explicitly designed and reviewed.

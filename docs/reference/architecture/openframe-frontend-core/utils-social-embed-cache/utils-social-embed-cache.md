# Utils Social Embed Cache

The Utils Social Embed Cache module provides the shared client-side fetch layer for Reddit and Twitter embeds. It reduces duplicate work during a page load by combining a payload-agnostic in-memory cache with deduplication of concurrent proxy requests.

The module is implemented in the published `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application. The authoritative source is [`social-embed-cache.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/social-embed-cache.ts).

## Purpose and Scope

Utils Social Embed Cache standardizes how social embed clients obtain Reddit and Twitter payloads:

1. Check a shared memory cache for the requested URL.
2. If the cache does not contain a payload accepted by the caller, request the content from the caller-provided server proxy.
3. Share one in-flight request when multiple embed instances request the same URL concurrently.
4. Validate the untyped proxy response using the caller's type guard.
5. Report data, loading completion, unavailable content, or fetch failure through callbacks.

The server proxy is the authority for authenticated upstream access and durable caching. The browser-side module intentionally does not perform direct Reddit or Twitter requests, write payloads back to a server cache, or refresh entries in the background.

## Architectural Overview

The module sits between embed clients and an application-specific proxy endpoint. Reddit and Twitter clients retain control over their concrete payload types, while Utils Social Embed Cache owns common request coordination.

```mermaid
flowchart LR
    RedditClient["Reddit Embed Client"] --> Cache["Utils Social Embed Cache"]
    TwitterClient["Twitter Embed Client"] --> Cache
    Cache --> Memory["Per-Page-Load Memory Cache"]
    Cache --> Inflight["In-Flight Request Map"]
    Cache --> Proxy["Caller-Provided Social Proxy"]
    Proxy --> Durable["Server Cache"]
    Proxy --> Upstream["Authenticated Social Upstream"]
```

### Runtime Boundary

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact, pinned by OpenFrame OSS Frontend to the package preview version recorded for that dependency. The application supplies the proxy endpoint on every call through `apiEndpoint`, allowing different embedders to route requests through their own reverse proxy.

The source file is owned by the OpenFrame OSS Library rather than this repository. Changes to the cache implementation should therefore be coordinated with the library artifact version consumed by the application.

## Core Components

### FetchOptions

`FetchOptions<TData>` describes one fetch operation. Its fields are:

| Field | Type | Responsibility |
| --- | --- | --- |
| `platform` | `'reddit' \| 'twitter'` | Selects platform-specific unavailable-content and failure messages. |
| `url` | `string` | Social content URL and memory-cache key. |
| `apiEndpoint` | `string` | Proxy endpoint used to retrieve the content. |
| `dataValidator` | `(data: unknown) => data is TData` | Confirms that a proxy payload has the caller's expected shape. |
| `onDataUpdate` | `(data: TData) => void` | Receives a cache hit or validated proxy result. |
| `onError` | `(error: string) => void` | Receives user-facing unavailable or failure text. |
| `onLoading` | `(loading: boolean) => void` | Receives the loading-state transition after completion or failure. |

The generic type is resolved by the embed client. The cache remains intentionally unaware of Reddit and Twitter response schemas.

### SocialEmbedCache

`SocialEmbedCache` is a singleton service. `getInstance()` lazily creates the single instance, and the exported `socialCache` constant exposes that instance for normal consumers.

The class provides three public operations:

- `getInstance()` returns the singleton.
- `getFromMemory(url)` reads a URL's cached payload, returning `null` when no entry exists.
- `setInMemory(url, data)` stores a payload for the current page load.
- `fetchWithHierarchy(options)` executes the memory-to-proxy flow.

The historical method name `fetchWithHierarchy` is retained so existing embed-client call sites do not need to change. Its current behavior has only two data sources: memory and the proxy.

## Internal State

Two module-level maps coordinate all instances and all callers in the loaded JavaScript context:

| State | Key | Value | Lifetime | Role |
| --- | --- | --- | --- | --- |
| `dataCache` | Social URL | `unknown` payload | Current page load | Reuses validated payloads across component instances. |
| `inflightRequests` | Social URL | `Promise<unknown>` | Until request settles | Prevents duplicate concurrent proxy requests. |

The cache is payload-agnostic. Each caller runs its own `dataValidator`, both for a memory hit and for the result of a shared request. This allows different clients to define their own concrete response shape without making the utility depend on platform-specific types.

Because entries are keyed by `url`, the URL is the identity used for both memory reuse and in-flight request sharing. Callers should use a consistent URL representation when they expect reuse. The proxy endpoint is not part of either map key, so an application should avoid concurrently using different proxy authorities for the same URL within one page context unless that sharing is intentional.

## Fetch Flow

```mermaid
flowchart TD
    Start["Embed Requests Social Content"] --> Read["Read Memory Cache by URL"]
    Read --> ValidMemory{"Payload Valid?"}
    ValidMemory -->|"Yes"| MemoryData["Call onDataUpdate"]
    MemoryData --> MemoryDone["Call onLoading(false)"]
    ValidMemory -->|"No"| ProxyFetch["Fetch Proxy URL with Encoded Social URL"]
    ProxyFetch --> Status{"Proxy Result"}
    Status -->|"200 and Valid"| Store["Store Payload in Memory"]
    Store --> Update["Call onDataUpdate"]
    Update --> SuccessDone["Call onLoading(false)"]
    Status -->|"404"| Missing["Report Content Unavailable"]
    Status -->|"Other Failure or Invalid Shape"| Failed["Report Load Failure"]
    Missing --> ErrorDone["Call onLoading(false)"]
    Failed --> ErrorDone
```

### Memory-Cache Path

`fetchWithHierarchy` first calls `getFromMemory(url)`. A cache entry is usable only when the current caller's `dataValidator` accepts it. On a valid hit, the method:

1. Calls `onDataUpdate` with the validated payload.
2. Calls `onLoading(false)`.
3. Returns without making a network request.

An absent entry and an entry rejected by the validator both proceed to proxy fetching.

### Proxy Path

The private `fetchFromProxy` method constructs a GET request in the form `apiEndpoint?url=<encoded social URL>`. It applies a 15-second timeout through `AbortSignal.timeout(15_000)`.

The response handling rules are:

- A successful response is parsed as JSON and validated with `dataValidator`.
- A successful response with an invalid shape throws an error.
- HTTP 404 returns `null`, representing structured content unavailability.
- Any other non-success status throws an error.

A validated result is stored in `dataCache` by `fetchWithHierarchy`, then sent to `onDataUpdate`.

## Concurrent Request Deduplication

When several components mount with the same URL before the first request completes, the first caller creates and registers a proxy promise. Later callers find that promise in `inflightRequests` and attach their own validator to its result.

```mermaid
sequenceDiagram
    participant A as Reddit Embed A
    participant B as Reddit Embed B
    participant C as Social Cache
    participant P as Proxy
    A->>C: fetchWithHierarchy(url)
    C->>P: GET proxy?url=encoded-url
    B->>C: fetchWithHierarchy(url)
    C-->>B: Share existing in-flight promise
    P-->>C: JSON payload
    C-->>A: Validated payload
    C-->>B: Re-validate and return payload
    C->>C: Delete in-flight entry in finally
```

The tracked promise removes its URL entry in `finally`, so later requests can create a new request after the current request settles. Rejections propagate to every caller sharing that request.

## Error and Loading Semantics

The method distinguishes content absence from operational failure:

| Condition | `onDataUpdate` | `onError` | `onLoading(false)` |
| --- | --- | --- | --- |
| Valid memory entry | Called | Not called | Called |
| Valid proxy response | Called | Not called | Called |
| Proxy returns 404 | Not called | `This Reddit post could not be loaded.` or `This tweet could not be loaded.` | Called |
| Invalid payload, timeout, network error, or other HTTP error | Not called | `Unable to load reddit content` or `Unable to load twitter content` | Called |

For operational failures, the method logs the failed proxy fetch with the platform and URL before invoking `onError`. The utility does not retry requests. Retry behavior, if needed, belongs at the proxy or embed-client boundary rather than in this cache layer.

## Integration Guidance

A Reddit or Twitter embed client should provide:

- Its platform identifier.
- The original social URL.
- The proxy endpoint appropriate for its application route.
- A type guard for its response payload.
- State callbacks that update the embed view.

A typical integration shape is:

```typescript
await socialCache.fetchWithHierarchy({
  platform: 'reddit',
  url: postUrl,
  apiEndpoint: '/content/api/blog/reddit-proxy',
  dataValidator: isRedditEmbedPayload,
  onDataUpdate: setPayload,
  onError: setError,
  onLoading: setLoading,
})
```

The example illustrates the interface shape; the actual endpoint and validator must come from the embedding application. The cache does not define proxy routes.

## Design Constraints

### Server Proxy Is the Authority

The browser must use the proxy path rather than attempting a direct social-platform fetch. This is especially important for Reddit, whose unauthenticated `.json` access can fail with HTTP 403. Durable caching and authenticated upstream access are server responsibilities.

### No Client-Side Cache Synchronization

The module does not push browser-fetched results to the server, perform a cache-only preflight, or run background refreshes. Reintroducing those behaviors would create multiple authorities and restore the failure modes this design removed.

### Validation Is Caller-Owned

The utility treats response data as `unknown`. This prevents an unsafe cast at the shared boundary and keeps platform-specific schema decisions with the embed client. A caller should make its validator strict enough to reject malformed or unrelated proxy payloads.

### Page-Load Lifetime

`dataCache` is an in-memory map. It is not durable storage and does not survive a page reload. The server proxy remains responsible for reuse across page loads.

## Maintenance and Troubleshooting

When diagnosing an embed problem, inspect the stages in this order:

1. Confirm that the caller supplies the expected social URL and a stable URL representation.
2. Confirm that `apiEndpoint` identifies the intended application proxy.
3. Check the proxy's HTTP status: 404 means unavailable content, while other failures are operational errors.
4. Verify that the proxy JSON matches the caller's `dataValidator`.
5. Check whether multiple components are intentionally sharing the same URL and therefore the same in-flight request.
6. Confirm that the embed client always clears its loading state through the supplied callback path.

Changes should preserve the invariant that the client flow is memory deduplication followed by one proxy GET. The source implementation and its surrounding comments are the authoritative reference for behavior changes.

## Related Library Boundaries

Utils Social Embed Cache is used alongside the library's social embed clients and server-facing embed routes. Those clients own rendering and payload-specific validation; the proxy owns authenticated upstream access and durable caching. Refer to the corresponding library source modules when changing either side of that boundary.

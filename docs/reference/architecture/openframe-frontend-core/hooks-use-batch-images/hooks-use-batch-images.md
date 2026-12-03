# Hooks Use Batch Images

The Hooks Use Batch Images module provides authenticated image loading for frontend applications. It converts a collection of relative or absolute image endpoints into browser-managed blob URLs, exposes those results through an imperative batch function or the `useBatchImages` React hook, and releases blob resources when the hook instance unmounts.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The source of record is [`use-batch-images.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-batch-images.ts).

## Purpose and Scope

The module addresses image endpoints that cannot be used directly as public image sources because they require one or both of the following:

- Browser credentials, supplied through `credentials: 'include'`.
- A development-mode bearer token read from browser storage.

It also standardizes URL construction, disables intermediary caching with request headers and a timestamp query parameter, performs requests concurrently, and translates successful responses into object URLs suitable for image rendering.

The module does not provide image resizing, MIME-type validation, retry scheduling, persistent caching, or cancellation of in-flight requests. A failed individual request is logged and represented by an undefined result rather than rejecting the complete batch.

## Module Boundary

The module is a small client-side utility layer inside the shared frontend library. Application code configures optional global defaults during startup, then either calls the batch function directly or supplies image URLs to the React hook.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Hook["useBatchImages hook"]
    App --> Batch["batchFetchAuthenticatedImages"]
    Hook --> Batch
    Config["configureBatchImageFetch"] --> Settings["Global fetch settings"]
    Settings --> Batch
    Batch --> Browser["Browser fetch and blob URL APIs"]
    Browser --> Image["Rendered image elements"]
```

The dependency is delivered through the shared library rather than implemented in this repository. As a result, behavior changes should be evaluated against the pinned library artifact and its source revision.

## Core Components

### Batch Image Fetch Configuration

`BatchImageFetchConfig` describes configuration accepted by the global setup function, the batch function, and the hook:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `tenantHostUrl` | `string` | `''` | Host prefix used for relative API paths. |
| `enableDevMode` | `boolean` | `false` | Enables bearer-token lookup from browser storage. |
| `accessTokenKey` | `string` | `'of_access_token'` | Storage key used when development mode is enabled. |

The interface is intentionally optional because callers can configure only the values that differ from the defaults. The internal `getBatchImageConfig` function resolves the effective configuration into a complete object.

### `configureBatchImageFetch`

`configureBatchImageFetch(config)` merges the supplied values into a module-level configuration object. It is intended to run once during application initialization, such as in an application layout or startup entry point.

Configuration is merged rather than replaced. Therefore, a later call changes only the properties supplied by that call. Per-call configuration passed to `batchFetchAuthenticatedImages` or `useBatchImages` is merged on top of the resolved global configuration for that operation.

A typical initialization pattern is:

```typescript
configureBatchImageFetch({
  tenantHostUrl: runtimeTenantHost,
  enableDevMode: isDevelopment,
  accessTokenKey: 'of_access_token',
});
```

The configuration function does not perform network activity and does not read local storage. Token access occurs only when a batch request is assembled and development mode is enabled.

### `batchFetchAuthenticatedImages`

`batchFetchAuthenticatedImages(imageUrls, config?)` accepts an array of image URL references and returns a promise for a record keyed by each original input URL:

```typescript
Promise<Record<string, string | undefined>>
```

Successful entries contain a `blob:` URL created from the response body. Failed entries contain `undefined`. An empty input array returns an empty record immediately.

The function starts one fetch operation per input URL and waits for all operations with `Promise.all`. Because each operation catches its own error, one failed image does not reject the whole batch.

### `useBatchImages`

`useBatchImages(imageUrls, config?)` adapts the batch function to React rendering. It accepts nullable URL values and returns a state-backed map:

```typescript
Record<string, string | undefined>
```

The hook provides three important guarantees:

1. Falsy URL values are removed before fetching.
2. Duplicate URL values are reduced to one request candidate.
3. A URL already marked as requested is not fetched again by that hook instance.

The hook keeps completed results in state and merges new results into the existing map. It does not clear the map when the input list becomes empty, because entries that are no longer indexed by the caller are unreachable from the current input while retaining them allows the unmount cleanup to revoke their blob URLs.

## URL Resolution

Each input is normalized before the request is made. The original string remains the key in the returned result map.

| Input form | Effective URL construction |
| --- | --- |
| Absolute `http://` or `https://` URL | Use the URL unchanged, then append the cache-buster. |
| Path beginning with `/api/` | Prepend `tenantHostUrl`. |
| Other path beginning with `/` | Prepend `tenantHostUrl` and `/api`. |
| Relative path without a leading slash | Prepend `tenantHostUrl` and `/api/`. |

For every request, the function appends `?t=<current timestamp>`. The implementation assumes the input does not already require query-string merging; it concatenates the cache buster directly to the URL.

```mermaid
flowchart TD
    Start["Original image URL"] --> Absolute{"Absolute URL?"}
    Absolute -->|"Yes"| Keep["Keep URL"]
    Absolute -->|"No"| ApiPath{"Starts with /api/?"}
    ApiPath -->|"Yes"| ApiHost["Prepend tenant host"]
    ApiPath -->|"No"| SlashPath{"Starts with /?"}
    SlashPath -->|"Yes"| AddApi["Prepend tenant host and /api"]
    SlashPath -->|"No"| AddApiPath["Prepend tenant host and /api/"]
    Keep --> Cache["Append timestamp cache buster"]
    ApiHost --> Cache
    AddApi --> Cache
    AddApiPath --> Cache
    Cache --> Request["Issue authenticated GET request"]
```

## Authentication and Request Headers

Every request uses:

- `method: 'GET'`.
- `credentials: 'include'`, allowing cookies to participate in authentication.
- `Accept: 'image/*'`.
- `Cache-Control: 'no-cache, no-store, must-revalidate'`.
- `Pragma: 'no-cache'`.

When `enableDevMode` is true, the function reads `accessTokenKey` from `localStorage`. If a token is present, it adds an `Authorization` header in the form `Bearer <token>`. Access to local storage is guarded, so environments where storage is unavailable do not abort the request; the request continues without the bearer token.

The module therefore supports two authentication paths simultaneously: cookie-based authentication for normal browser sessions and optional bearer authentication for development environments.

## Fetch and Blob Lifecycle

The response must have an OK status. For an unsuccessful response, the operation throws an error containing the HTTP status. For a successful response, the body is read as a blob and passed to `URL.createObjectURL`.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Batch as "Batch fetcher"
    participant API as "Image endpoint"
    participant Browser as "Blob URL API"
    Caller->>Batch: "Provide image URL list"
    Batch->>Batch: "Normalize and add cache buster"
    Batch->>API: "GET with cookies and optional bearer token"
    API-->>Batch: "Image response"
    alt response is successful
        Batch->>Browser: "Create object URL from blob"
        Browser-->>Batch: "blob URL"
        Batch-->>Caller: "Original URL mapped to blob URL"
    else response fails
        Batch-->>Caller: "Original URL mapped to undefined"
    end
```

Blob URLs are browser resources and must be revoked. The hook tracks the latest result map in `fetchedImagesRef`. A cleanup effect with an empty dependency array runs only when the hook unmounts and revokes every current value beginning with `blob:`.

Using a ref for cleanup is significant: it prevents the cleanup from closing over an older state snapshot, which could either leak later-created URLs or revoke URLs still needed after ordinary input or configuration changes.

## Hook Processing Flow

The hook processing sequence is:

1. React memoizes a filtered, deduplicated URL list from `imageUrls`.
2. The effect compares that list with `requestedUrls`, a ref-backed set.
3. Only URLs absent from the set are selected for fetching.
4. Selected URLs are marked as requested before the asynchronous operation starts.
5. The batch function runs with the optional per-hook configuration.
6. Results are merged into state rather than replacing prior entries.
7. When the hook unmounts, all current blob URLs are revoked.

```mermaid
flowchart TD
    Inputs["imageUrls and optional config"] --> Normalize["Filter null values and deduplicate"]
    Normalize --> Pending["Select URLs not in requested set"]
    Pending --> Empty{"Any new URLs?"}
    Empty -->|"No"| Return["Return current result map"]
    Empty -->|"Yes"| Mark["Mark URLs as requested"]
    Mark --> Fetch["Fetch URLs concurrently"]
    Fetch --> Merge["Merge results into React state"]
    Merge --> Return
    Return --> Unmount["Hook unmounts"]
    Unmount --> Revoke["Revoke current blob URLs"]
```

Marking URLs before starting the request prevents repeated effect executions from scheduling duplicate requests for the same URL. A failed request is still considered requested for that hook instance, so the hook does not automatically retry it. Consumers that need a retry must provide a new hook instance or otherwise change the request-tracking context.

## Result Semantics

The returned record uses original URL strings as keys, not normalized request URLs. This makes it straightforward to look up an image using the same value supplied to the hook:

```typescript
const fetchedImages = useBatchImages(imageUrls);
const source = fetchedImages[organization.imageUrl] ?? undefined;
```

Possible states for a key are:

| State | Meaning |
| --- | --- |
| Key is absent | The URL has not yet been requested, or it was not a truthy input. |
| Key maps to a `blob:` URL | The image request succeeded and the body was converted to a blob URL. |
| Key maps to `undefined` | The request was attempted but failed. |

Because the hook initially returns an empty record and updates asynchronously, renderers should tolerate an absent value while requests are pending.

## Integration Guidance

### Initialization

Call `configureBatchImageFetch` before components that use the hook begin fetching. Supply a tenant host when relative paths must target a tenant-specific origin. Enable development mode only when the application intentionally uses a local bearer token.

### Component Usage

Keep the input array stable when practical, for example by deriving it with `useMemo`. The hook already deduplicates values, but stable inputs reduce unnecessary dependency comparisons and effect evaluation.

```typescript
const imageUrls = useMemo(
  () => organizations.map(item => item.imageUrl),
  [organizations],
);

const fetchedImages = useBatchImages(imageUrls);
```

Render a placeholder or omit the image while the map has no entry. Do not attempt to revoke a blob URL from a component using this hook; lifecycle ownership belongs to the hook instance.

### Direct Batch Usage

Use `batchFetchAuthenticatedImages` when the caller needs a one-time operation outside React state management. The caller then owns the returned blob URLs and should revoke each successful URL when it is no longer needed.

```typescript
const fetched = await batchFetchAuthenticatedImages([
  '/api/organizations/123/image',
  '/api/organizations/456/image',
]);

for (const blobUrl of Object.values(fetched)) {
  if (blobUrl?.startsWith('blob:')) {
    // Revoke when the caller has finished using the image.
    URL.revokeObjectURL(blobUrl);
  }
}
```

## Operational Considerations

### Caching

The module uses both request cache-control headers and a timestamp query parameter. This favors fresh image content over browser or intermediary reuse. It can increase network traffic, particularly when callers create a new hook instance for the same image URLs.

### Error Isolation

Errors are isolated per image. The implementation logs a warning containing the original image URL and returns `undefined` for that entry. The outer hook also logs an error if the batch promise itself rejects, although the current batch implementation normally resolves after handling individual failures.

### Resource Management

The hook revokes blob URLs at unmount. It does not revoke URLs immediately when an input disappears, because the state map remains the lifecycle source for cleanup and stale entries are no longer addressable through the current input list.

### Security

Bearer tokens are read only in development mode and are never included for production-mode requests by this module. Cookies are included for every request, so the target origin and server cookie policy must be configured appropriately. The module does not independently validate origins or sanitize arbitrary URLs; callers should pass trusted application endpoints.

## Limitations and Extension Points

The current implementation intentionally keeps the API small. Potential extensions would need to preserve its lifecycle guarantees and result-key behavior. Areas to consider include:

- Abort signals for unmounting or superseded requests.
- Explicit retry controls for failed URLs.
- Query-parameter-safe cache-buster construction.
- Concurrency limits for very large image collections.
- A shared cache across hook instances.
- Separate ownership tracking when individual URLs must be revoked before unmount.

These behaviors are not currently part of the module contract and should not be assumed by consumers.

## Summary

Hooks Use Batch Images is the authenticated image-loading boundary used by frontend code that needs protected image resources. `configureBatchImageFetch` establishes application defaults, `batchFetchAuthenticatedImages` performs concurrent authenticated fetches, and `useBatchImages` adds React-friendly deduplication, request tracking, state merging, and unmount cleanup. The module is implemented in the shared OpenFrame frontend library and consumed by applications in the OpenFrame OSS Frontend ecosystem.

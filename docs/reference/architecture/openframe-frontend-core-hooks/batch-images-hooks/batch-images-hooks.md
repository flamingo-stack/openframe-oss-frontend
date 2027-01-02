# Batch Images Hooks

The Batch Images Hooks module provides authenticated, browser-side loading of multiple image resources. It belongs to the OpenFrame frontend core hook library and is consumed at runtime by the web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module has two complementary entry points:

- `batchFetchAuthenticatedImages` performs one batch operation and returns a map from each original image reference to a generated browser blob URL.
- `useBatchImages` provides the React integration. It filters and deduplicates inputs, requests only URLs that have not been requested by the hook instance, exposes the accumulated result map, and revokes blob URLs when the component unmounts.

The implementation is defined in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-batch-images.ts).

## Module Position

Batch Images Hooks is part of the frontend core hooks supplied by OpenFrame OSS Library. The application provides image references and optional tenant or development settings; the hook delegates authenticated retrieval to the browser Fetch API and converts successful responses into object URLs suitable for image rendering.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Hook["Batch Images Hooks"]
    Hook --> Core["OpenFrame Frontend Core"]
    Hook --> Fetch["Browser Fetch API"]
    Fetch --> Tenant["Tenant Image API"]
    Fetch --> Blob["Browser Blob URL Store"]
    Hook --> App
```

The module does not publish an application route, persist image data, or define a server-side image endpoint. It constructs the request URL from the caller's reference and configured tenant host, then relies on the existing tenant API and browser authentication context.

## Responsibilities

The module is responsible for:

1. Normalizing relative image references into request URLs.
2. Preserving absolute `http://` and `https://` references without adding a tenant host.
3. Adding a timestamp query parameter to reduce reuse of cached responses.
4. Supplying image-oriented request headers and browser credentials.
5. Optionally adding a development Bearer token read from `localStorage`.
6. Fetching multiple images concurrently with `Promise.all`.
7. Converting successful response bodies to object URLs.
8. Returning per-image success or failure results without rejecting the whole batch for an individual image failure.
9. Managing React-side deduplication and object URL cleanup.

It is not responsible for image decoding, visual fallback presentation, retry scheduling, server authorization policy, or revoking URLs during ordinary input changes.

## Public API

### `BatchImageFetchConfig`

`BatchImageFetchConfig` controls URL construction and optional development authentication.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `tenantHostUrl` | `string` | `''` | Base host used for relative API paths. |
| `enableDevMode` | `boolean` | `false` | Enables lookup of a Bearer token in browser storage. |
| `accessTokenKey` | `string` | `'of_access_token'` | `localStorage` key used when development mode is enabled. |

The configuration can be supplied in two ways:

- Call `configureBatchImageFetch` once during application initialization to establish global defaults.
- Pass a configuration object to `batchFetchAuthenticatedImages` or `useBatchImages` to override those defaults for that operation or hook instance.

### `configureBatchImageFetch`

```typescript
configureBatchImageFetch(config: BatchImageFetchConfig): void
```

This function merges the supplied values into module-level configuration. Repeated calls update only the properties supplied by the latest call. The function does not perform a request and does not validate the host URL or token key.

A typical initialization call is conceptually placed in the application's startup or layout code:

```typescript
configureBatchImageFetch({
  tenantHostUrl: runtimeTenantHost,
  enableDevMode: isDevelopment,
  accessTokenKey: 'of_access_token',
})
```

### `batchFetchAuthenticatedImages`

```typescript
batchFetchAuthenticatedImages(
  imageUrls: string[],
  config?: BatchImageFetchConfig,
): Promise<Record<string, string | undefined>>
```

The function accepts image references and returns a record keyed by the original references. Each value is either:

- a `blob:` URL created from a successful image response, or
- `undefined` when that image could not be fetched or converted.

An empty input array resolves immediately to an empty record. Individual failures are logged with `console.warn` and do not cause the returned promise to reject. A rejection from the overall operation is therefore reserved for unexpected failures outside the per-image handling path.

### `useBatchImages`

```typescript
useBatchImages(
  imageUrls: (string | null | undefined)[],
  config?: BatchImageFetchConfig,
): Record<string, string | undefined>
```

The hook returns the current URL-to-blob-URL map. It accepts nullable entries so callers can pass optional image properties directly. Falsy entries are discarded before deduplication.

The hook starts with an empty result map. Fetching occurs from an effect after the render that identifies new URLs, so the first render should account for missing values. Once a result arrives, the map is merged with existing results rather than replaced.

## URL Construction

Each input is transformed independently according to its shape:

| Input shape | Constructed request URL |
| --- | --- |
| Absolute URL beginning with `http://` or `https://` | The original absolute URL |
| Path beginning with `/api/` | `tenantHostUrl + imageUrl` |
| Other path beginning with `/` | `tenantHostUrl + '/api' + imageUrl` |
| Any other non-empty reference | `tenantHostUrl + '/api/' + imageUrl` |

After construction, the function appends `?t=<current timestamp>`. Because the implementation appends rather than parses and merges query parameters, callers should provide references that are compatible with this behavior.

```mermaid
flowchart TD
    Input["Image Reference"] --> Absolute{"Absolute HTTP URL?"}
    Absolute -->|"Yes"| Keep["Keep Reference"]
    Absolute -->|"No"| ApiPath{"Starts With /api/?"}
    ApiPath -->|"Yes"| Api["Prefix With Tenant Host"]
    ApiPath -->|"No"| RootPath{"Starts With /?"}
    RootPath -->|"Yes"| Root["Prefix Tenant Host And /api"]
    RootPath -->|"No"| Relative["Prefix Tenant Host And /api/"]
    Keep --> Cache["Append Timestamp Query"]
    Api --> Cache
    Root --> Cache
    Relative --> Cache
    Cache --> Request["Fetch Request URL"]
```

The module does not normalize trailing slashes on `tenantHostUrl`. Applications should provide a host value that combines cleanly with the selected path form.

## Authentication And Request Policy

Every request uses:

- `GET` as the HTTP method.
- `credentials: 'include'`, allowing browser cookies to accompany the request.
- `Accept: image/*`, expressing that image content is expected.
- `Cache-Control: no-cache, no-store, must-revalidate`.
- `Pragma: no-cache`.

When `enableDevMode` is true, the function attempts to read the configured access-token key from `localStorage`. If a token exists, it sends `Authorization: Bearer <token>`. Access to `localStorage` is wrapped in a `try`/`catch`; storage failures are ignored and the request continues without the header.

Development mode therefore adds a possible token source; it does not replace cookie authentication. The function does not log token values, and it does not report whether the token lookup succeeded.

## Batch Fetch Process

The standalone function maps every input to an asynchronous fetch task and executes those tasks concurrently. Each task follows the same lifecycle:

```mermaid
sequenceDiagram
    participant Caller
    participant Batch as Batch Images Hooks
    participant Browser as Browser APIs
    participant Tenant as Tenant Image API

    Caller->>Batch: Provide image references
    Batch->>Batch: Resolve configuration and build URLs
    Batch->>Browser: Read development token when enabled
    Batch->>Tenant: Concurrent GET requests with cookies
    Tenant-->>Batch: HTTP response
    Batch->>Browser: Convert response body to Blob
    Browser-->>Batch: Create blob URL
    Batch-->>Caller: Original URL to blob URL map
```

For each response, a non-2xx status produces an error for that image. Successful responses are converted with `response.blob()` and `URL.createObjectURL(blob)`. The returned record is assembled after all per-image tasks settle.

## React Hook Behavior

`useBatchImages` adds lifecycle and render-aware behavior around the standalone fetch function.

### Input Preparation

The hook uses `useMemo` to:

1. Remove `null`, `undefined`, and other falsy values.
2. Narrow the remaining values to strings.
3. Remove duplicate strings with a `Set`.

The memoized array is used as an effect dependency. Callers should provide a stable `imageUrls` array when practical, especially when constructing it from derived data.

### Request Tracking

A `useRef` stores the set of URLs already requested by that hook instance. The effect computes:

```text
urlsToFetch = uniqueUrls minus requestedUrls
```

URLs are marked as requested before the asynchronous batch begins. This prevents duplicate requests when a render occurs while a prior request is still pending. The tracking set is not cleared when inputs become empty, so a URL that remains part of the same hook instance's history is not automatically fetched again merely because it disappeared and later returned.

### Result Merging

When a batch completes, its result is merged into the prior state:

```typescript
setFetchedImages(previous => ({ ...previous, ...newResults }))
```

This preserves previously fetched entries and makes the state a URL-keyed cache for the lifetime of the hook instance. Empty input does not synchronously reset the map. Existing entries become unreachable to callers that no longer index them, while their blob URLs remain available for unmount cleanup.

### Cleanup And Blob URL Ownership

The hook keeps a ref synchronized with the latest result map. An unmount-only effect reads that ref and revokes every current value that begins with `blob:`.

This design avoids two common lifecycle errors:

- Cleanup does not close over an old result map and miss blob URLs created later.
- Changes to the input list or configuration do not revoke URLs that the current state still exposes.

The module does not revoke an individual URL when it leaves the input list. Cleanup occurs when the component using the hook unmounts.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Fetching: New non-empty URLs
    Fetching --> Ready: Batch results merged
    Ready --> Fetching: Previously unseen URLs
    Ready --> Ready: Existing URLs only
    Ready --> Ready: Input becomes empty
    Empty --> Empty: Input remains empty
    Ready --> [*]: Component unmounts and blob URLs are revoked
    Fetching --> [*]: Component unmounts and current blob URLs are revoked
```

## Component Interaction And Data Flow

The following view separates caller state, hook state, network behavior, and browser-owned object URLs.

```mermaid
flowchart TD
    Caller["Component Image Props"] --> Filter["Filter Null Values"]
    Filter --> Dedup["Deduplicate References"]
    Dedup --> Track["Compare Requested URL Set"]
    Track --> Batch["Batch Fetch Authenticated Images"]
    Batch --> Normalize["Normalize URL And Add Cache Buster"]
    Normalize --> Auth["Cookies And Optional Bearer Token"]
    Auth --> Network["Tenant Image API"]
    Network --> Response["Image Response"]
    Response --> Object["Blob And Object URL"]
    Object --> Merge["Merge Into Hook Result Map"]
    Merge --> Render["Caller Uses Blob URL"]
    Merge --> Latest["Latest Result Ref"]
    Latest --> Unmount["Unmount Cleanup"]
    Unmount --> Revoke["URL.revokeObjectURL"]
```

The map key remains the original caller-provided reference, not the normalized request URL. This lets callers use the same string they supplied when selecting the corresponding fetched image.

## Error Handling

Errors are isolated per image during the standalone batch operation:

- URL construction or Fetch API errors produce an `undefined` result for that original reference.
- Non-success HTTP responses produce an `undefined` result.
- Blob conversion or object URL creation errors are handled the same way.
- A warning is emitted with the original image reference and error.
- The batch still waits for and records the outcomes of the other images.

The hook additionally logs an error if the batch promise itself rejects. It does not expose an error object or loading state in its return type, so consumers must infer availability from the returned map or implement separate loading and fallback UI.

## Configuration Guidance

Configure global defaults before components that use the hook mount. Use per-call configuration when a particular batch needs a different tenant host, development-mode setting, or token key.

Important operational considerations:

- A blank `tenantHostUrl` is valid for deployments where relative requests resolve against the current origin.
- Absolute image URLs bypass tenant-host prefixing but still receive the cache-buster query parameter.
- Development-token access depends on browser `localStorage`; server-rendered execution does not provide that storage API, but the guarded lookup prevents storage access from breaking the request path.
- Cookies are always requested through `credentials: 'include'`, so the server's cookie and cross-origin policy must permit the intended request.
- Blob URLs are temporary browser resources. Consumers should keep the hook mounted for as long as rendered images need to remain usable.

## Usage Pattern

A component can derive optional image references, pass them to the hook, and index the returned record with the original reference:

```typescript
const imageUrls = organizations
  .map(organization => organization.imageUrl)
  .filter((url): url is string => Boolean(url));

const fetchedImages = useBatchImages(imageUrls);

const imageSource = fetchedImages[organization.imageUrl];
```

The first render may have no fetched value. The consuming component should provide an appropriate loading, placeholder, or fallback behavior rather than assuming that every key is immediately populated.

For a one-off operation outside React, use the standalone function:

```typescript
const fetchedImages = await batchFetchAuthenticatedImages([
  '/api/organizations/123/image',
  '/api/organizations/456/image',
]);

const imageSource = fetchedImages['/api/organizations/123/image'];
```

The caller that uses `batchFetchAuthenticatedImages` directly owns the resulting blob URLs and should revoke them with `URL.revokeObjectURL` when they are no longer needed. The automatic unmount cleanup described above applies only to `useBatchImages`.

## Design Constraints And Maintenance Notes

- The requested-URL set is scoped to one hook instance and is not a shared cache across components.
- The result map retains entries for URLs that are no longer present in later inputs until unmount.
- Concurrent batches are not limited by a worker pool or request-count semaphore.
- There is no built-in retry, cancellation, timeout, or abort controller.
- The timestamp cache buster is generated independently for each image task, so images in one batch can receive slightly different timestamps.
- Duplicate input strings are fetched once by the hook, while the standalone function does not perform deduplication itself.
- The function returns `undefined` for a failed image rather than throwing an aggregate error, so a missing value is not distinguishable from a result that has not arrived when looking only at the map.

Changes to URL joining, request headers, token handling, or object URL cleanup should be evaluated together because they affect authentication, caching behavior, rendering availability, and browser memory usage.

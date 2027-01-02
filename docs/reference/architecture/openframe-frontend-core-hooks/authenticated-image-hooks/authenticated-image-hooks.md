# Authenticated Image Hooks

The Authenticated Image Hooks module provides a React hook for loading a single image through an authenticated browser request. It belongs to the `@flamingo-stack/openframe-frontend-core` library consumed by the OpenFrame OSS Frontend web application.

The module converts an authenticated image response into a browser object URL that can be assigned to an image source. It supports tenant-relative API paths, cookie authentication, optional development-mode bearer authentication, request deduplication, global blob caching, refresh keys, loading state, error state, and automatic object URL cleanup.

The implementation is provided by [`use-authenticated-image.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-authenticated-image.ts) in the OpenFrame OSS Library.

## Purpose and Scope

Authenticated image URLs often cannot be placed directly in an image element because the image endpoint requires browser credentials. This module performs the request with `credentials: 'include'`, reads the response as a `Blob`, and exposes a local object URL suitable for an image source.

The module is intentionally focused on one image at a time. It shares its configuration model and global caching strategy with the library's batch image facilities, but its public API is the `useAuthenticatedImage` hook and the `configureAuthenticatedImage` initializer.

## Architecture Overview

The module has four main responsibilities:

1. **Configuration** — combines application-wide defaults with per-hook overrides.
2. **URL resolution** — converts absolute, API-relative, root-relative, and path-only inputs into a request URL.
3. **Authenticated fetching** — sends cookies on every request and can add a development bearer token.
4. **Lifecycle management** — caches blob URLs, deduplicates in-flight requests, tracks references, and revokes expired object URLs.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Hook["useAuthenticatedImage Hook"]
    Init["configureAuthenticatedImage"] --> Config["Global Image Configuration"]
    Hook --> Config
    Hook --> Resolve["URL Resolution"]
    Resolve --> Request["Authenticated Fetch"]
    Request --> Endpoint["Tenant Image Endpoint"]
    Request --> Blob["Response Blob"]
    Blob --> Cache["Global Blob URL Cache"]
    Cache --> Result["imageUrl, isLoading, error"]
    Result --> View["Image View"]
```

## Core Components

### Authenticated Image Configuration

`AuthenticatedImageConfig` defines the configuration shared by the single-image and batch-image loading paths:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `tenantHostUrl` | `string` | `''` | Base URL used for tenant-relative requests, such as `https://tenant.openframe.dev`. |
| `enableDevMode` | `boolean` | `false` | Enables lookup of a bearer token in browser local storage. |
| `accessTokenKey` | `string` | `'of_access_token'` | Local-storage key used when development mode is enabled. |

The configuration is optional. The hook normalizes missing values through its internal configuration resolver before constructing a request.

### configureAuthenticatedImage

`configureAuthenticatedImage(config)` merges the supplied values into a module-level configuration object. It is intended to run once during application initialization, for example in an application layout or startup module.

Configuration is merged rather than replaced. This allows initialization code to set only the values it needs while retaining earlier defaults. A hook may also receive a `config` argument to override global values for that hook invocation.

### useAuthenticatedImage

`useAuthenticatedImage` accepts an optional image URL, an optional refresh key, and an optional configuration override. It returns:

| Return property | Type | Meaning |
| --- | --- | --- |
| `imageUrl` | `string \| undefined` | A blob URL suitable for an image source, or `undefined` when no image is active. |
| `isLoading` | `boolean` | `true` while the active cache key has no settled result and no cached blob. |
| `error` | `string \| null` | The most recent error for the active cache key, or `null`. |

The hook does not return the original authenticated URL as the display URL. The returned URL is generated with `URL.createObjectURL` from the fetched response blob.

## URL Resolution

The hook accepts four URL forms:

| Input form | Resolved form |
| --- | --- |
| Absolute `http://` or `https://` URL | Used unchanged. |
| `/api/...` path | `tenantHostUrl` plus the path. |
| Other root-relative path beginning with `/` | `tenantHostUrl` plus `/api` and the path. |
| Path without a leading slash | `tenantHostUrl` plus `/api/` and the path. |

A missing, empty, `null`, or `undefined` image URL produces no request. In that state, the hook releases its reference to the previous cache entry and returns an undefined image URL, `false` for loading, and `null` for error.

```mermaid
flowchart TD
    Input["imageUrl Input"] --> Present{{"URL Present?"}}
    Present -->|"No"| None["No Request"]
    Present -->|"Yes"| Absolute{{"Absolute URL?"}}
    Absolute -->|"Yes"| Direct["Use URL Unchanged"]
    Absolute -->|"No"| ApiPath{{"Starts With /api/?"}}
    ApiPath -->|"Yes"| ApiUrl["tenantHostUrl + imageUrl"]
    ApiPath -->|"No"| RootPath{{"Starts With /?"}}
    RootPath -->|"Yes"| RootUrl["tenantHostUrl + /api + imageUrl"]
    RootPath -->|"No"| RelativeUrl["tenantHostUrl + /api/ + imageUrl"]
    Direct --> Key["Build Cache Key"]
    ApiUrl --> Key
    RootUrl --> Key
    RelativeUrl --> Key
```

## Cache Keys and Refresh Behavior

The cache key is the resolved full URL. When `refreshKey` is truthy, the hook appends `?v=<refreshKey>` to that URL and uses the result as the cache key. This provides a straightforward way to represent a new image version after an upload or replacement.

When `refreshKey` is not truthy, the cache key is the resolved URL without a version query parameter. The fetch request receives an additional timestamp query parameter in this mode:

```text
<resolved-image-url>?t=<current-time>
```

The timestamp prevents the browser from reusing a stale network response while preserving a stable cache key for the resulting blob. When a truthy refresh key is supplied, the request URL is the versioned cache key instead.

Because the implementation tests `refreshKey` for truthiness, values such as `0`, an empty string, or `false` do not create a versioned cache key. Use a non-empty string or a non-zero number when a refresh marker is required.

## Authentication and Request Construction

Each new image request uses `fetch` with the following behavior:

- Method: `GET`.
- `credentials: 'include'`, so browser cookies are sent to the image endpoint.
- `Accept: image/*`.
- `Cache-Control: no-cache, no-store, must-revalidate`.
- `Pragma: no-cache`.

When `enableDevMode` is enabled, the hook attempts to read the configured token from `localStorage` and adds an `Authorization: Bearer <token>` header when a token is present. Local-storage access is wrapped in a `try/catch`; failures are ignored and the request continues without the bearer header.

A non-successful HTTP response causes the hook to reject the request with an error containing the HTTP status. Successful responses are converted to blobs and then to object URLs.

```mermaid
sequenceDiagram
    participant View as Image View
    participant Hook as Authenticated Image Hook
    participant Cache as Global Cache
    participant Browser as Browser Fetch
    participant Api as Tenant Image Endpoint

    View->>Hook: Request image URL and optional refresh key
    Hook->>Cache: Check cache and pending request maps
    alt Cached blob exists
        Cache-->>Hook: Return cached blob URL
        Hook-->>View: Render blob URL
    else Request is already pending
        Cache-->>Hook: Share pending promise
        Browser-->>Hook: Resolve shared blob URL or error
        Hook-->>View: Publish settled result
    else No cache entry or pending request
        Hook->>Browser: GET with cookies and optional bearer token
        Browser->>Api: Authenticated image request
        Api-->>Browser: Image response
        Browser-->>Hook: Response blob
        Hook->>Cache: Create and store object URL
        Hook-->>View: Publish blob URL
    end
```

## Request Deduplication

Two module-level maps coordinate concurrent and completed work:

- `imageCache` stores completed blob URLs by cache key.
- `pendingRequests` stores promises for requests currently in progress by cache key.

If a cache entry exists, the hook increments its reference count and uses the cached blob URL without starting another request. If a request is already pending, later hook instances attach to the existing promise instead of issuing a duplicate fetch. This allows multiple components displaying the same image to share one network request and one object URL.

The hook stores only the most recent settled result in React state. The cache itself is consulted during rendering, so a cache hit can display the blob on the first render rather than requiring an extra loading render.

## Reference Counting and Cleanup

Each cached entry contains:

| Field | Description |
| --- | --- |
| `blobUrl` | The object URL created from the image blob. |
| `timestamp` | Last time the entry was used or created. |
| `refCount` | Number of active hook references using the entry. |

When a hook changes to a different cache key, it decrements the previous entry's reference count. When the hook unmounts, its cleanup effect decrements the current entry's reference count.

A browser-only interval runs every five minutes. Cleanup removes entries only when both conditions are true:

1. The entry has a reference count of zero.
2. The entry is older than thirty minutes.

Before deletion, the implementation calls `URL.revokeObjectURL` to release the browser resource. Referenced entries remain available even when older than the maximum age.

```mermaid
stateDiagram-v2
    [*] --> Unreferenced
    Unreferenced --> Referenced: Hook starts using cache key
    Referenced --> Referenced: Cache hit or shared consumer
    Referenced --> Unreferenced: Hook changes key or unmounts
    Unreferenced --> Expired: Cleanup interval and age over limit
    Expired --> Revoked: Revoke object URL
    Revoked --> [*]
```

## Loading and Error State Semantics

The hook derives its status from the current cache key and the last settled result:

- A `null` cache key means no image was requested. The hook is not loading and has no error.
- A matching settled result with a blob URL means the image is ready.
- A matching settled result with an error means loading has finished with an error.
- No matching settled result and no cached blob means the image is loading.
- A cached blob can be displayed immediately, without a spinner frame caused by the cache lookup.

When the refresh key changes, an earlier settled image can remain visible through the fallback to the previous settled blob URL while the new request is in progress. The new request still receives its own cache key, so an old result cannot incorrectly settle the new request's loading or error state.

## Component Interaction Flow

The typical consumer flow is:

```mermaid
flowchart TD
    Component["React Component"] --> HookCall["Call useAuthenticatedImage"]
    HookCall --> Merge["Merge Global and Local Config"]
    Merge --> ResolveUrl["Resolve Full Image URL"]
    ResolveUrl --> DeriveKey["Derive Cache Key"]
    DeriveKey --> Lookup["Lookup Cache and Pending Requests"]
    Lookup --> Hit{{"Cached or Pending?"}}
    Hit -->|"Cached"| CachedResult["Use Blob URL and Increment Reference"]
    Hit -->|"Pending"| SharedResult["Await Shared Promise"]
    Hit -->|"Neither"| FetchImage["Fetch Authenticated Blob"]
    FetchImage --> StoreImage["Create Object URL and Store Entry"]
    CachedResult --> Render["Render Image or State"]
    SharedResult --> Render
    StoreImage --> Render
    Render --> Cleanup["Decrement Reference on Key Change or Unmount"]
```

## Usage Pattern

Configure application-wide behavior during startup, then call the hook from a component that needs an authenticated image:

```typescript
configureAuthenticatedImage({
  tenantHostUrl: 'https://tenant.openframe.dev',
  enableDevMode: false,
});

function OrganizationImage({
  imageUrl,
  imageVersion,
}: {
  imageUrl?: string | null;
  imageVersion?: string | number;
}) {
  const result = useAuthenticatedImage(imageUrl, imageVersion);

  if (result.isLoading) {
    return 'Loading organization image';
  }

  if (result.error) {
    return 'Organization image unavailable';
  }

  return result.imageUrl ? 'Render the image using result.imageUrl' : 'No organization image';
}
```

In a real React view, the returned `imageUrl` can be assigned to the image element's source property. The authenticated request must be allowed by the target service, and cookie-based authentication must be available in the browser context.

## Operational Considerations

### Initialization

Call `configureAuthenticatedImage` before components begin fetching images when application-wide tenant or development settings are required. A local configuration object can be passed when a component needs an explicit override.

### Tenant Routing

For relative image paths, `tenantHostUrl` determines which tenant host receives the request. Absolute URLs bypass this base URL. Verify that the selected host is the intended tenant endpoint before rendering user-controlled or externally supplied image paths.

### Development Authentication

Development mode is optional and is disabled by default. When enabled, the hook reads a bearer token from local storage on the client. The token is not added when the key is absent, and local-storage access failures do not stop the request.

### Browser Resource Lifetime

Object URLs are browser resources. The reference-counted cleanup mechanism is therefore part of the module's correctness, not merely an optimization. Consumers should avoid copying object URLs into long-lived state independently of the hook unless they also manage their lifetime.

### Error Handling

The hook exposes errors as strings and does not retry failed requests. A consumer that needs retry behavior can change `refreshKey` to create a new cache key and trigger another request, provided the new value is truthy.

## Relationship to Adjacent Image Facilities

The module is part of the OpenFrame frontend hook family. Its configuration is deliberately compatible with batch authenticated image fetching. The broader hook library also includes authenticated asset and authenticated image source helpers, but this module specifically documents the single-image implementation defined in `use-authenticated-image.ts`.

## Summary

Authenticated Image Hooks provide a small authenticated image pipeline for React components:

1. Resolve a tenant-aware image URL.
2. Build a stable cache key, optionally versioned by `refreshKey`.
3. Reuse an existing blob or in-flight request when possible.
4. Fetch with cookies and an optional development bearer token.
5. Convert the response to a blob URL.
6. Expose the URL and request state to the component.
7. Track references and revoke unused expired object URLs.

This design keeps authentication details and browser blob management out of individual image-rendering components while retaining explicit refresh and error controls.

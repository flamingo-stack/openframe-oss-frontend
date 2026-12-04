# Hooks Use Authenticated Image

The Hooks Use Authenticated Image module provides a React hook for loading protected image resources into browser-renderable object URLs. It belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application.

The module handles URL normalization, cookie-based authentication, optional development-mode bearer authentication, request deduplication, blob caching, loading and error state derivation, and object URL lifecycle management. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-authenticated-image.ts).

## Purpose And Scope

Browser image elements cannot reliably attach custom authentication headers to an image request. The Hooks Use Authenticated Image module solves that limitation by fetching the image with `fetch`, converting the response to a `Blob`, creating an object URL, and returning that object URL for use as an image source.

The module is deliberately focused on one image per hook instance. It does not render an image component, define a placeholder, or decide how a consuming screen presents failures. Consumers receive a small state object and choose the visual behavior.

## Core Components

| Component | Kind | Responsibility |
| --- | --- | --- |
| `AuthenticatedImageConfig` | Type | Describes the tenant host, development-mode behavior, and access-token storage key. |
| `configureAuthenticatedImage` | Function | Merges application-wide image-fetching settings into module-level configuration. |
| `useAuthenticatedImage` | React hook | Resolves, fetches, caches, and exposes one authenticated image. |

## Architecture Overview

The module has three cooperating layers: configuration, request coordination, and React lifecycle integration. Configuration is global by default, while individual hook calls may override it.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend Application"] --> Config["configureAuthenticatedImage"]
    Config --> GlobalConfig["Global Image Configuration"]
    Consumer["React Consumer"] --> Hook["useAuthenticatedImage"]
    GlobalConfig --> Hook
    Hook --> Url["URL Normalization"]
    Url --> Coordinator["Request Coordinator"]
    Coordinator --> Cache["Image Cache"]
    Coordinator --> Pending["Pending Request Deduplication"]
    Coordinator --> Fetch["Authenticated Fetch"]
    Fetch --> Blob["Blob Response"]
    Blob --> ObjectUrl["Browser Object URL"]
    ObjectUrl --> Consumer
```

## Configuration

### Authenticated Image Configuration

`AuthenticatedImageConfig` contains three optional settings:

| Property | Meaning | Default |
| --- | --- | --- |
| `tenantHostUrl` | Base URL used when the supplied image path is relative or begins with `/api/`. | Empty string |
| `enableDevMode` | Enables lookup of a bearer token in `localStorage`. | `false` |
| `accessTokenKey` | The `localStorage` key containing the development access token. | `of_access_token` |

The module stores configuration in `globalImageConfig`. Calling `configureAuthenticatedImage` merges the supplied fields with the existing values, so later calls change only the fields they provide. The hook then combines the resolved global settings with an optional per-call override.

### Application Initialization

Application startup can configure a tenant host once. The configuration is appropriate for a client-side initialization path, such as an application layout.

```typescript
import {
  configureAuthenticatedImage,
} from '@flamingo-stack/openframe-frontend-core/hooks/use-authenticated-image';

configureAuthenticatedImage({
  tenantHostUrl: 'https://tenant.openframe.dev',
  enableDevMode: false,
});
```

The exact package export path may vary according to the consuming application's package setup. The public symbols documented here are `configureAuthenticatedImage`, `AuthenticatedImageConfig`, and `useAuthenticatedImage`.

## URL Resolution

The hook accepts an image URL that may be absolute or relative. When an image URL is absent, no request is made and the returned `imageUrl` is `undefined`.

| Input form | Resolved request URL |
| --- | --- |
| `https://example.test/image.png` | Used unchanged |
| `http://example.test/image.png` | Used unchanged |
| `/api/images/logo` | `tenantHostUrl` followed by the path |
| `/images/logo` | `tenantHostUrl` followed by `/api` and the path |
| `images/logo` | `tenantHostUrl` followed by `/api/` and the path |

The resolved URL becomes the basis of the cache key. If `refreshKey` is truthy, the key receives a `?v=` suffix containing that value. This allows a caller to distinguish a newly uploaded or versioned asset from an older cached result.

```mermaid
flowchart TD
    Input["Optional Image URL"] --> Present{{"URL Present?"}}
    Present -->|"No"| NoFetch["No Request"]
    Present -->|"Yes"| Absolute{{"Absolute HTTP URL?"}}
    Absolute -->|"Yes"| Keep["Keep URL"]
    Absolute -->|"No"| ApiPath{{"Starts With /api/?"}}
    ApiPath -->|"Yes"| AddHost["Prefix Tenant Host"]
    ApiPath -->|"No"| Relative["Prefix Tenant Host And /api"]
    Keep --> Version["Apply Optional Refresh Key"]
    AddHost --> Version
    Relative --> Version
    Version --> Key["Cache Key"]
```

## Request And Cache Lifecycle

### Request Preparation

For a cache miss, the hook performs a `GET` request with:

- `credentials: 'include'`, allowing cookie-based authentication.
- `Accept: image/*`, indicating that the response should be an image.
- `Cache-Control: no-cache, no-store, must-revalidate` and `Pragma: no-cache`, discouraging intermediary reuse.
- An `Authorization: Bearer ...` header only when development mode is enabled and a token is available under the configured storage key.

Reading `localStorage` is protected by a `try`/`catch`. Storage failures do not prevent the request; the hook simply continues without a bearer token.

### Cache Hits

The module uses a module-level `imageCache` map keyed by the resolved cache key. Each entry stores:

- `blobUrl`: the object URL returned to consumers.
- `timestamp`: the most recent time the entry was used or created.
- `refCount`: the number of mounted hook users currently retaining the entry.

A cache hit increments the reference count and refreshes the timestamp. The hook reads the cache during render, which allows a cached object URL to be returned immediately without an additional loading frame.

### Request Deduplication

The `pendingRequests` map stores in-flight promises by cache key. If another hook requests the same key before the first request completes, it attaches to the existing promise instead of issuing another network request. This prevents duplicate downloads when several components display the same protected image.

```mermaid
flowchart TD
    Start["Hook Receives Cache Key"] --> Cached{{"Cached Entry?"}}
    Cached -->|"Yes"| Hit["Increment Reference Count"]
    Cached -->|"No"| Pending{{"Pending Request?"}}
    Pending -->|"Yes"| Share["Subscribe To Existing Promise"]
    Pending -->|"No"| Request["Create Authenticated Fetch"]
    Request --> Store["Store Promise By Key"]
    Store --> Response["Read Response Blob"]
    Response --> Create["Create Object URL And Cache Entry"]
    Create --> Settle["Publish Settled Result"]
    Share --> Settle
    Hit --> Render["Return Blob URL"]
    Settle --> Render
```

### Response Handling

A non-successful HTTP response throws an error containing the response status. Successful responses are converted to blobs, and `URL.createObjectURL` creates the browser URL used by the consumer. The pending-request entry is removed in `finally`, regardless of whether the request succeeds or fails.

The hook returns the following shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `imageUrl` | `string \| undefined` | Object URL suitable for an image source, or `undefined` when no usable image is available. |
| `isLoading` | `boolean` | `true` while the current key has neither a settled result nor a cached object URL. |
| `error` | `string \| null` | Error message for the current key, or `null` when no current error exists. |

## React State And Refresh Behavior

The hook stores only the last completed result, tagged with its cache key. Loading and error values are derived from the key currently requested rather than being independently mutated in every effect branch. This prevents a result for an old URL or old refresh key from being treated as the answer for a new request.

When a caller changes `refreshKey`, the new key causes a new fetch. Until that request settles, the previously resolved blob URL remains available through the settled-result fallback. This avoids unnecessarily blanking an image while its replacement is being fetched.

The effect dependencies include the derived cache key, the resolved URL, the refresh key, and the primitive configuration fields needed by the request. The configuration object itself is not used as a dependency, so passing an inline object does not repeatedly rerun the effect or inflate reference counts.

## Reference Counting And Cleanup

Each hook instance tracks its current cache key in `currentCacheKeyRef`.

- When the key changes, the previous cache entry's reference count is decremented.
- When the image URL becomes absent, the current entry is released.
- When the component unmounts, the current entry is released.
- A cache entry is eligible for cleanup only when its reference count is zero and it is older than 30 minutes.
- A browser-side interval checks for expired entries every five minutes.
- Cleanup calls `URL.revokeObjectURL` before deleting an entry from the cache.

This lifecycle prevents object URLs from being revoked while another mounted consumer still uses them, while also preventing unused blobs from remaining indefinitely.

```mermaid
stateDiagram-v2
    [*] --> Unrequested
    Unrequested --> Loading: image URL appears
    Loading --> Cached: request succeeds
    Loading --> Failed: request fails
    Cached --> Loading: cache key changes
    Cached --> Released: component unmounts or URL clears
    Failed --> Loading: retry with new key
    Released --> Expired: zero references and max age reached
    Expired --> [*]: revoke object URL and delete cache entry
```

## Usage

### Basic Usage

```tsx
import { useAuthenticatedImage } from '@flamingo-stack/openframe-frontend-core/hooks/use-authenticated-image';

function OrganizationLogo({ imageUrl }: { imageUrl?: string }) {
  const image = useAuthenticatedImage(imageUrl);

  if (image.isLoading) {
    return <span>Loading organization image</span>;
  }

  if (image.error || !image.imageUrl) {
    return <span>Organization image unavailable</span>;
  }

  return <img src={image.imageUrl} alt="Organization" />;
}
```

### Refreshing After An Upload

Use a changing version, timestamp, or other truthy value to create a new cache key after the underlying image changes.

```tsx
const { imageUrl, isLoading, error } = useAuthenticatedImage(
  organization?.imageUrl,
  organization?.imageVersion,
);
```

A falsy `refreshKey` does not add a version suffix. Applications that need to force a refresh should provide a truthy value that changes when the asset changes.

### Per-Call Configuration

A hook call can override global settings for a specific image.

```tsx
const image = useAuthenticatedImage('/images/customer-logo', undefined, {
  tenantHostUrl: 'https://customer.openframe.dev',
  enableDevMode: true,
  accessTokenKey: 'customer_access_token',
});
```

Use per-call configuration sparingly. Stable application-wide settings are easier to reason about, especially when multiple components share cache keys.

## Data Flow Summary

```mermaid
sequenceDiagram
    participant View as React Consumer
    participant Hook as Authenticated Image Hook
    participant Cache as Image Cache
    participant Server as Tenant API
    View->>Hook: Provide image URL and optional refresh key
    Hook->>Hook: Resolve URL and derive cache key
    Hook->>Cache: Look up cached object URL
    alt Cache hit
        Cache-->>Hook: Return cached blob URL
        Hook-->>View: imageUrl, isLoading false
    else Request already pending
        Hook->>Cache: Subscribe to pending promise
        Cache-->>Hook: Share settled result
        Hook-->>View: imageUrl or error
    else Cache miss
        Hook->>Server: GET with cookies and optional bearer token
        Server-->>Hook: Image response
        Hook->>Hook: Convert response to blob
        Hook->>Cache: Store object URL and reference count
        Hook-->>View: imageUrl, loading state, and error state
    end
```

## Error And Edge-Case Behavior

- `null`, `undefined`, or an empty image URL produces no request and returns `imageUrl: undefined`, `isLoading: false`, and `error: null`.
- A non-2xx response becomes an error such as `Failed to fetch image: 404`.
- A failed blob conversion or object URL operation is surfaced through the hook's error path.
- A pending request that resolves without a usable cached blob ends the loading state without inventing an image URL.
- A stale completion cannot replace the state for a newer cache key because settled results are tagged and checked against the active key.
- Cookie authentication is always requested through `credentials: 'include'`.
- Development bearer authentication is optional and should not be treated as the production authentication mechanism.

## Security Considerations

The module is intended for protected media, so image paths should be resolved against the correct tenant host and server-side authorization must remain authoritative. The hook does not validate that an arbitrary absolute URL belongs to the tenant. Callers should therefore supply trusted URLs or enforce an allowlist before passing external values to the hook.

Bearer tokens are read from `localStorage` only when development mode is explicitly enabled. Because `localStorage` is accessible to same-origin scripts, applications should avoid storing production-sensitive credentials there and should prefer the application's normal cookie-based authentication path.

Object URLs are temporary browser references, not durable asset URLs. They should not be persisted in application data, sent to an API, or assumed to remain valid after their cache entry is revoked.

## Operational Guidance

- Configure the tenant host before components begin requesting relative image paths.
- Use a stable image URL and change `refreshKey` only when the underlying asset changes.
- Render a loading state only when `isLoading` is true; cached images are available immediately.
- Provide a useful fallback for both `error` and a missing `imageUrl`.
- Avoid manually revoking the returned object URL because the module manages it through reference counting.
- When diagnosing duplicate requests, compare the resolved URL and refresh key; different cache keys intentionally produce separate requests.

## Relationship To The Frontend Application

OpenFrame OSS Frontend consumes this module through the `@flamingo-stack/openframe-frontend-core` package. The application supplies tenant context and presentation behavior, while the library owns the reusable authenticated-media mechanics. The module is therefore a library-level boundary between protected tenant media endpoints and ordinary browser image rendering.

The implementation source, including the exact cache, request, and lifecycle behavior described here, is maintained in the [OpenFrame OSS Library repository](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-authenticated-image.ts).

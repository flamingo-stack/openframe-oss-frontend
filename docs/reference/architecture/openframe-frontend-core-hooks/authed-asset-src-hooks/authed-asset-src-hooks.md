# Authed Asset Src Hooks

The Authed Asset Src Hooks module provides a React hook for loading asset URLs that may require host-specific routing or bearer authentication. It presents a single `src` value to consumers such as images, tracks, fonts, and posters while deciding whether the browser can load the asset natively or whether the asset must be fetched with authenticated application logic and converted to a blob URL.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The source of truth is [`use-authed-asset-src.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-authed-asset-src.ts).

## Purpose And Scope

Native browser subresource requests cannot generally attach an `Authorization` header. This is important for native shells and bearer-authenticated development environments, where directly assigning a gateway URL to an element can produce a `401 Unauthorized` response. The module closes that gap by:

- Resolving an input URL through the host's asset resolver.
- Passing cookie-authenticated or otherwise public assets through as native URLs.
- Fetching bearer-authenticated assets through `embedAuthedFetch`.
- Returning a blob object URL only after a successful authenticated response.
- Deduplicating requests for the same resolved URL across mounted consumers.
- Reacting to credential changes and network recovery according to the failure type.
- Revoking unused blob URLs and clearing session-bound assets during logout.

The module is intentionally asset-type agnostic. The `Accept` argument lets a caller describe the resource it intends to render, for example `image/*` for an image or `text/vtt` for a media track.

## Module Architecture

The hook is a small external-store layer around the host authentication and asset-resolution utilities. React components observe snapshots from the module-level store rather than reading the mutable cache directly during render.

```mermaid
flowchart LR
    Consumer["React consumer"] --> Hook["useAuthedAsset or useAuthedAssetSrc"]
    Hook --> Store["Module asset store"]
    Store --> Resolver["resolveAssetUrl"]
    Store --> Mode["assetLoadMode"]
    Mode --> Native["Native browser load"]
    Mode --> Bearer["Bearer fetch path"]
    Bearer --> Fetch["embedAuthedFetch"]
    Fetch --> Blob["Blob object URL"]
    Store --> ReactStore["useSyncExternalStore"]
    ReactStore --> Consumer
    Credential["Credential source"] --> Store
    Network["Browser online event"] --> Store
```

### Runtime Boundary

The source file belongs to the OpenFrame OSS Library rather than the application repository. OpenFrame OSS Frontend runs this library code in its web application. The module therefore delegates environment-specific behavior to the host utilities instead of embedding token storage, gateway selection, or authentication adapter logic in the hook itself.

The important boundary is:

1. `resolveAssetUrl` determines the effective URL.
2. `assetLoadMode` determines whether that URL is `native` or `bearer`.
3. `embedAuthedFetch` performs an authenticated request when bearer mode is required.
4. The hook exposes a browser-compatible URL and status to the component.

## Public API

### `AuthedAssetStatus`

`AuthedAssetStatus` is the union of statuses exposed to consumers:

| Status | Meaning | Returned `src` |
| --- | --- | --- |
| `native` | The resolved URL can be loaded by the browser without this module fetching it. | The resolved URL, or `undefined` when no source was supplied. |
| `pending` | The module is waiting for credentials or an authenticated request is in progress. | `undefined`. |
| `ready` | The authenticated request succeeded and produced a blob URL. | The blob object URL. |
| `failed` | The authenticated request failed. A retry may be running without exposing a usable asset. | `undefined`. |

### `AuthedAsset`

`AuthedAsset` contains three readonly fields:

| Field | Description |
| --- | --- |
| `src` | The value a rendering element should use. It is the native URL, a blob URL, or `undefined`. |
| `url` | The URL after host resolution. It remains available in `pending` and `failed` states for diagnostics or fallback decisions. |
| `status` | The current `AuthedAssetStatus`. |

### `useAuthedAsset`

```typescript
useAuthedAsset(src?: string | null, accept = '*/*'): AuthedAsset
```

Use this hook when the component needs both status and URL information. The `src` parameter accepts a relative URL, an absolute URL, `null`, or `undefined`. The `accept` parameter becomes the `Accept` header for an authenticated fetch.

The hook returns a stable semantic result reconstructed from an encoded external-store snapshot. A missing source returns the module's no-asset result and does not subscribe to the store.

### `useAuthedAssetSrc`

```typescript
useAuthedAssetSrc(src?: string | null, accept = '*/*'): string | undefined
```

Use this convenience hook when the component only needs a value to assign to an asset element. It delegates all lifecycle, caching, and retry behavior to `useAuthedAsset`.

### `clearAuthedAssetCache`

```typescript
clearAuthedAssetCache(): void
```

Call this at session end, including logout or forced re-authentication. It revokes cached blob URLs, resets still-mounted entries to `pending` behavior, and fences in-flight requests started under the previous session.

## URL Resolution And Load Modes

Every non-empty source follows the same decision path.

```mermaid
flowchart TD
    Input["Input source"] --> Present{{"Source present?"}}
    Present -->|"No"| Empty["Return no-asset result"]
    Present -->|"Yes"| Resolve["Resolve through host asset resolver"]
    Resolve --> Classify["Classify asset load mode"]
    Classify -->|"native"| Native["Return resolved URL as native src"]
    Classify -->|"bearer"| Lookup["Read or create resolved-URL cache entry"]
    Lookup --> Credential{{"Credential available?"}}
    Credential -->|"No"| Pending["Return pending"]
    Credential -->|"Yes"| Request["Fetch with authenticated adapter"]
    Request --> Validate["Validate status and content type"]
    Validate -->|"Valid response"| Object["Create blob object URL"]
    Validate -->|"Invalid response"| Failed["Return failed and classify retry"]
    Object --> Ready["Return ready blob src"]
```

A native result is a pass-through. No cache entry or authenticated request is needed. Bearer-mode URLs are keyed by their resolved URL, so two consumers that resolve to the same URL share the same fetch and blob URL. A gateway URL containing a content-hash query parameter naturally receives a new cache key when its content changes.

## Authenticated Fetch Lifecycle

The authenticated path is asynchronous and guarded against stale session results.

```mermaid
sequenceDiagram
    participant Component as React consumer
    participant Store as Asset store
    participant Adapter as Auth adapter
    participant Fetch as Authenticated fetch
    participant Browser as Browser URL API
    Component->>Store: Subscribe to resolved bearer URL
    Store->>Adapter: Check credential-backed load mode
    Store->>Fetch: Request URL with Accept header
    Fetch-->>Store: Response or fetch error
    alt Response is successful and not HTML
        Store->>Browser: Create object URL from response blob
        Browser-->>Store: Blob URL
        Store-->>Component: ready with blob src
    else Response is non-2xx or text/html
        Store-->>Component: failed with retry policy
    end
    Adapter-->>Store: Credential change notification
    Store->>Store: Sweep mounted entries and retry eligible failures
```

The response validator rejects both non-2xx responses and successful `text/html` responses. The HTML check protects against native-shell asset servers that return an application shell page for an unknown asset path. Such a page is not a valid image, track, font, or poster and is treated as a failed asset response.

## State Model

Each resolved bearer URL has one internal entry. The entry stores its state, requested `Accept` value, mounted-consumer reference count, and a delayed-release timer.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> loading: join, mount, credential, or online
    loading --> ready: valid response and blob created
    loading --> failed: request or validation error
    failed --> loading: eligible trigger
    ready --> idle: session cache cleared
    ready --> [*]: no refs after release delay
    failed --> [*]: no refs after release delay
    idle --> [*]: no refs after release delay
```

The externally visible state is slightly more conservative than the internal state:

- `loading` after a normal first request is exposed as `pending`.
- `loading` after a failed request remains exposed as `failed`, so a fallback does not disappear while a retry is underway.
- `ready` exposes the generated blob URL.
- `idle` exposes `pending` for bearer-mode consumers until a request can start.

## Retry Policy

Failures are categorized by what can reasonably make the request succeed later.

| Failure classification | Retry trigger | Rationale |
| --- | --- | --- |
| `credential-or-online` | A new credential or the browser `online` event | `fetch` rejected without a response, which commonly indicates offline operation, DNS failure, or a refused redirect. |
| `credential` | A new credential | The response was `401`, and the authenticated fetch did not already obtain a refreshed credential. |
| `remount` | A consumer mounts again after all consumers have released the entry | Retrying on every credential rotation could repeatedly rotate the session when the refreshed credential still receives `401`. |

A new consumer joining an already mounted entry starts only an idle entry. The first consumer mounting after all previous consumers have released an entry can retry a failure. Credential notifications and network recovery sweep only entries that still have active references.

```mermaid
flowchart TD
    Error["Fetch failure"] --> Type{{"Failure type"}}
    Type -->|"No response TypeError"| Offline["credential-or-online"]
    Type -->|"401 before refresh exhaustion"| Credential["credential"]
    Type -->|"Other response or refreshed 401"| Remount["remount"]
    Offline --> OnlineTrigger["Credential change or online event"]
    Credential --> CredentialTrigger["Credential change"]
    Remount --> MountTrigger["Mount after all consumers release"]
    OnlineTrigger --> Retry["Retry while entry is referenced"]
    CredentialTrigger --> Retry
    MountTrigger --> Retry
```

## Cache, Reference Counting, And Memory Management

The cache is module-scoped and shared by all hook instances in the browser context. This provides request deduplication for repeated assets, such as one avatar displayed in multiple rows.

- Entries are keyed by the resolved URL, not the original input string.
- Each mounted consumer increments the entry reference count.
- Unmounting decrements the count.
- A ready entry remains cached for 60 seconds after its last consumer releases it.
- A remount inside that interval cancels the release timer and reuses the blob URL.
- After the interval, a ready blob URL is revoked and the entry is deleted.
- Unused failed and idle entries are also removed after the same release window.

This delayed release balances fast remounts against long-lived desktop shells that might otherwise retain every asset ever rendered.

## Session Invalidation And Stale Fetch Protection

`clearAuthedAssetCache` implements a session boundary rather than merely clearing a performance cache.

1. The cache generation counter advances.
2. Every ready blob URL is revoked.
3. Mounted entries are reset to idle so they can be fetched again later.
4. Unmounted entries are removed immediately.
5. In-flight requests from the old generation are fenced off.
6. A stale response's newly created blob URL is revoked instead of being stored.
7. No new fetch starts as a side effect of clearing the cache.

The last point lets a host clear assets immediately before dropping credentials. A later credential notification, render, or mount can start the next request using the credential belonging to the new session.

## React Integration

The module uses `useSyncExternalStore` because the cache is mutable shared state observed by many components. The snapshot is encoded as a string containing status, resolved URL, and drawable source. Since React compares snapshots by identity, the string representation prevents a new result object from causing unnecessary store churn while still reflecting changes in the underlying entry.

The integration has three relevant lifecycle steps:

1. **Render:** Read the current snapshot and determine whether the resolved URL needs tracking.
2. **Layout effect:** Acquire a reference before a committed element can be affected by the delayed-release timer, then release it on cleanup.
3. **Passive effect:** If the consumer is still waiting, kick an idle entry. This covers credentials that arrived between acquisition and subscription, or adapters that did not emit a notification.

The server snapshot treats a provided source as native because the server has no browser authentication adapter. The client takes over after hydration and may change the result to `pending`, `ready`, or `failed`.

## Store Notifications And Credential Sources

The store subscribes lazily. The first real asset consumer attaches to the host credential source and the browser's `online` event. When the last listener leaves, both subscriptions are detached.

Notifications are coalesced with a microtask. This matters when a credential change affects many mounted assets: the store can settle multiple entries and then notify listeners once for the burst rather than causing one notification per entry.

The store also performs a sweep even when no request starts. A credential change can alter how a URL is classified or make a previously waiting URL drawable, so consumers must be able to observe the updated status independently of whether a fetch was launched immediately.

## Consumer Usage Pattern

A component that needs an explicit fallback can use the full result:

```tsx
const asset = useAuthedAsset(avatarUrl, 'image/*');

if (asset.status === 'pending') {
  return <AvatarPlaceholder />;
}

if (asset.status === 'failed') {
  return <AvatarFallback />;
}

return <img src={asset.src} alt={name} />;
```

A component that only needs the drawable URL can use the convenience hook:

```tsx
const posterSrc = useAuthedAssetSrc(posterUrl, 'image/*');

return posterSrc ? <img src={posterSrc} alt="Video poster" /> : <PosterPlaceholder />;
```

These examples illustrate the contract; callers should follow the rendering conventions of the application and avoid drawing an undefined source.

## Operational Guidance

### Choose A Narrow `Accept` Header

Pass the media type expected by the consumer instead of relying on `*/*` when the asset type is known. This helps the authenticated request communicate intent and avoids the default JSON content type behavior of the lower-level fetch adapter.

### Clear On Identity Changes

Call `clearAuthedAssetCache` when a session ends or a different identity takes over. Otherwise, a subsequent identity could briefly receive a blob fetched under the previous bearer credential.

### Treat `failed` As A Real UI State

A failed asset should have an immediate fallback. The status remains `failed` while eligible retries run, so a component should not assume that a retry means a usable `src` is available during that render.

### Do Not Reimplement Authentication In Components

Components should pass the source and expected media type to the hook. URL routing, bearer handling, refresh behavior, cross-origin protection, request deduplication, and object URL cleanup belong to the module and its host adapters.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Expected module behavior |
| --- | --- | --- |
| Asset is pending before shell credentials arrive | The URL is bearer-mode and no usable credential exists yet. | Wait for the credential source notification, a later render, or a mount-triggered kick. |
| Asset fails with an HTML response | The asset server returned an SPA fallback page. | Mark the entry failed rather than creating a blob from HTML. |
| Asset stays failed after repeated credential changes | The failure was a refreshed `401` or another remount-only failure. | Wait until all consumers release the entry and a later consumer mounts. |
| Asset does not retry while offline | The browser has not emitted `online` yet. | Retry on the next credential change or network recovery event. |
| Old-session image disappears after logout | The cache was explicitly cleared. | The blob was revoked intentionally and mounted consumers return to pending. |
| Several identical consumers issue one request | They share a resolved URL. | The module deduplicates through one cache entry and one blob URL. |

## Dependencies And Ownership

The module is part of the `openframe-frontend-core` hooks surface and is consumed at runtime by OpenFrame OSS Frontend applications. Its direct behavior depends on the following utilities imported by the source file:

- `resolveAssetUrl`, which maps an application asset reference to the host-served URL.
- `assetLoadMode`, which identifies native and bearer loading paths.
- `embedAuthedFetch`, which performs authenticated fetching and refresh-aware retry behavior.
- `answeredAfterRefresh`, which identifies a response that still failed after refresh handling.
- `subscribeEmbedCredentialSource`, which reports credential or adapter changes.
- `useIsomorphicLayoutEffect`, which makes reference acquisition safe for browser and server-rendered environments.

Those utilities are outside the supplied core component set, so this document describes their role at the integration boundary without duplicating their implementation.

## Source Reference

- [`use-authed-asset-src.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-authed-asset-src.ts)

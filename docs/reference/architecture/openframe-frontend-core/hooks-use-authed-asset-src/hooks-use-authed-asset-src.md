# Hooks Use Authed Asset Src

## Overview

The Hooks Use Authed Asset Src module provides a React hook for resolving asset URLs that may require authenticated browser requests. It lives in the OpenFrame Frontend Core library and is consumed at runtime by the OpenFrame OSS Frontend web application.

The module supports both ordinary browser-native loading and bearer-authenticated loading. Native-compatible URLs are returned unchanged. URLs that must carry credentials in request headers are fetched with the shared authenticated-fetch utility, converted to blob object URLs, and exposed through the same hook interface. This allows callers to use one asset-loading contract for images, tracks, posters, fonts, and other browser-consumed resources.

Source implementation: [`use-authed-asset-src.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-authed-asset-src.ts) in `@flamingo-stack/openframe-frontend-core`.

## Responsibilities

The module has five closely related responsibilities:

- Resolve an input asset path through the host-provided asset URL resolver.
- Decide whether the browser can load the resolved URL natively or whether a bearer-authenticated fetch is required.
- Deduplicate authenticated requests by resolved URL across all mounted consumers.
- Expose loading and failure state through a React external store that remains correct as asynchronous fetches complete.
- Manage blob URL lifetime, including delayed release, session-bound cache invalidation, and stale-request fencing.

The module does not implement authentication itself. It delegates credential discovery, bearer injection, refresh-and-retry behavior, and cross-origin checks to the authenticated-fetch utilities.

## Architecture Overview

The implementation is a small module-level resource manager behind two public hooks. React consumers observe the manager through `useSyncExternalStore`; the manager observes credential and browser-online events and uses the host's asset resolver to determine the request target.

```mermaid
flowchart LR
    Consumer["React Consumer"] --> Hook["useAuthedAsset or useAuthedAssetSrc"]
    Hook --> Store["Module Asset Store"]
    Store --> Resolver["resolveAssetUrl"]
    Store --> Mode["assetLoadMode"]
    Mode --> Native["Native Browser Load"]
    Mode --> Bearer["Bearer Fetch Path"]
    Bearer --> Fetch["embedAuthedFetch"]
    Fetch --> Blob["Blob Object URL"]
    Credential["Credential Source"] --> Store
    Network["Browser Online Event"] --> Store
    Session["Session End"] --> Clear["clearAuthedAssetCache"]
    Clear --> Store
```

### Runtime Dependency Boundaries

The module assembles behavior from the following library components:

| Component | Role in this module |
| --- | --- |
| `resolveAssetUrl` | Maps a relative or absolute input to the URL served by the active host or gateway. |
| `assetLoadMode` | Classifies a resolved URL as native-loadable or bearer-authenticated. |
| `embedAuthedFetch` | Performs the authenticated request, including bearer credentials, refresh-and-retry handling, and the adapter's cross-origin guard. |
| `answeredAfterRefresh` | Identifies a 401 response that was returned after a refresh attempt, which changes retry policy. |
| `subscribeEmbedCredentialSource` | Notifies the asset store when an adapter or credential becomes available or changes. |
| `useIsomorphicLayoutEffect` | Acquires and releases tracked assets at layout-effect timing in browser and compatible server environments. |
| React `useSyncExternalStore` | Provides consistent snapshots for asynchronous module-level state. |

The authenticated-fetch components are part of the OpenFrame Frontend Core artifact. The application consumes that artifact at the pinned package URL recorded for the OpenFrame OSS Frontend ecosystem.

## Public API

### `AuthedAssetStatus`

`AuthedAssetStatus` describes what a consumer should do with the returned asset:

| Status | Meaning | `src` |
| --- | --- | --- |
| `native` | The browser should load the resolved URL directly. | The resolved URL, or `undefined` when no input was supplied. |
| `pending` | The module is waiting for credentials or an authenticated request is in flight. | `undefined` |
| `ready` | The authenticated request succeeded and produced a blob URL. | The blob object URL. |
| `failed` | The authenticated request failed. A retry may be scheduled or permitted later. | `undefined` |

### `AuthedAsset`

`useAuthedAsset` returns an immutable-shape result with three fields:

| Field | Description |
| --- | --- |
| `src` | The value a rendered element should use. It is a native URL, a blob URL, or `undefined`. |
| `url` | The resolved URL used as the cache key and request target. It is `undefined` when no source was supplied. |
| `status` | One of the four `AuthedAssetStatus` values. |

### `useAuthedAsset`

```typescript
useAuthedAsset(src?: string | null, accept = '*/*'): AuthedAsset
```

Use this hook when the caller needs both the URL and its status. The `accept` argument becomes the `Accept` header for authenticated requests. Callers should narrow it to the representation they render, such as `image/*` for an image or `text/vtt` for a track.

An absent source returns the shared no-asset result. Native URLs are returned immediately without being placed in the authenticated asset store. Bearer URLs are tracked, acquired, and released according to the component lifecycle.

### `useAuthedAssetSrc`

```typescript
useAuthedAssetSrc(src?: string | null, accept = '*/*'): string | undefined
```

Use this convenience hook when the caller only needs the value for an element's `src`-like property. It returns a native URL immediately, a blob URL after authentication succeeds, or `undefined` while pending or failed.

## Asset Resolution And Loading Modes

The input source is processed in this order:

1. An empty, `null`, or `undefined` source returns a native-status no-asset result.
2. A non-empty source is passed to `resolveAssetUrl`.
3. `assetLoadMode` classifies the resolved URL.
4. Native URLs are returned unchanged and are loaded by the browser.
5. Bearer URLs are looked up in the module store and fetched only when a consumer has acquired the entry and a credential is available.

```mermaid
flowchart TD
    Start["Input Source"] --> Present{{"Source Present?"}}
    Present -->|"No"| Empty["Return No Asset"]
    Present -->|"Yes"| Resolve["Resolve Host Asset URL"]
    Resolve --> Classify["Classify Load Mode"]
    Classify --> NativeCheck{{"Native Mode?"}}
    NativeCheck -->|"Yes"| Direct["Return Resolved URL"]
    NativeCheck -->|"No"| Lookup["Read Bearer Entry"]
    Lookup --> Credential{{"Credential Available?"}}
    Credential -->|"No"| Pending["Return Pending"]
    Credential -->|"Yes"| Request["Fetch Authenticated Asset"]
    Request --> Response{{"Valid Non-HTML Success?"}}
    Response -->|"Yes"| Ready["Create Blob URL"]
    Response -->|"No"| Failed["Return Failed"]
```

A successful response must be `ok` and must not be an HTML response. The HTML check protects native shells and asset servers that respond to unknown paths with the application's SPA document instead of an asset. Such a response is represented as a failed asset, not as a usable image or track.

## External Store And Cache

The store is module-scoped and keyed by the resolved URL. This means multiple rows showing the same avatar or other asset share one request and one blob URL. Gateway URLs can include a content-hash query parameter; when the content changes, the changed URL naturally becomes a new cache key.

Each entry contains:

- The current entry state.
- The most recent `Accept` value supplied by a consumer.
- A reference count for mounted consumers.
- A delayed-release timer.

The React snapshot is encoded as a string containing status, resolved URL, and drawable source. `useSyncExternalStore` compares snapshots by value, avoiding stale reads caused by reading a mutable map directly during render and avoiding an ever-growing cache of snapshot objects.

### Reference Counting

A tracked consumer acquires its entry in an isomorphic layout effect. It releases the entry when the effect is cleaned up. When the reference count reaches zero, a ready blob remains for 60 seconds. A remount during that period cancels the release timer and reuses the existing blob.

After the delay, an unused ready blob is revoked with `URL.revokeObjectURL`, and the entry is removed. This bounds memory use for long-lived desktop shells while retaining useful short-lived remount behavior.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Loading: first consumer and credential
    Loading --> Ready: valid asset response
    Loading --> Failed: request or response failure
    Failed --> Loading: permitted trigger
    Ready --> Ready: additional consumer
    Ready --> Releasing: last consumer releases
    Releasing --> Ready: remount within delay
    Releasing --> [*]: delay expires and blob revoked
```

## Request Lifecycle

The authenticated request path is intentionally separate from browser-native loading:

1. The store confirms that the entry is due for loading and that the URL is in bearer mode.
2. `embedAuthedFetch` is called with an `Accept` header from the consumer.
3. The response is rejected when it is non-2xx or has an HTML content type.
4. The response body is converted to a blob.
5. `URL.createObjectURL` creates the drawable source.
6. The entry becomes `ready`, and all subscribed consumers receive a coalesced notification.

Notifications are batched with a microtask. A credential update can settle many entries, so one burst produces one listener pass rather than one notification per asset.

```mermaid
sequenceDiagram
    participant View as "React Consumer"
    participant Hook as "Hook"
    participant Store as "Asset Store"
    participant Fetch as "embedAuthedFetch"
    participant Browser as "Browser URL API"
    View->>Hook: render source and accept
    Hook->>Store: read encoded snapshot
    Hook->>Store: acquire resolved URL in layout effect
    Store->>Fetch: authenticated GET with Accept
    Fetch-->>Store: response
    Store->>Store: reject non-2xx or text/html
    Store->>Browser: create object URL from blob
    Browser-->>Store: blob URL
    Store-->>Hook: notify external-store subscribers
    Hook-->>View: return ready src
```

## Retry Policy

Failures are classified by what can reasonably make the request succeed later. A failed entry remains visibly failed while a retry is running; it does not briefly appear pending again.

| Failure or condition | Retry classification | Retry trigger |
| --- | --- | --- |
| No response, including offline, DNS failure, or refused redirect | `credential-or-online` | A new credential or the browser's `online` event |
| 401 that authenticated fetch could not overcome with refresh | `credential` | A new credential or adapter registration |
| Any other failure, including a 401 after a refreshed credential was used | `remount` | A later mount after all consumers have released the entry |

The remount-only rule prevents credential rotation loops. If every credential change retried a 401 that had already failed after refresh, multiple assets could continuously refresh the same session without improving the result.

The `online` event only retries failures classified as recoverable network absence. Credential changes do not retry an entry that is explicitly classified as remount-only.

## Credential And Network Coordination

The store subscribes to credential-source changes only while it has React listeners. It also listens for the browser `online` event. A credential change or adapter registration sweeps active entries and starts requests that are now due. A consumer-side join check provides an additional safeguard when a credential arrived between layout acquisition and passive subscription, or when an adapter did not announce a credential transition.

This coordination is particularly important for native shells and embedded environments. A shell can render before its bearer token arrives; the module keeps the asset pending instead of allowing a native subresource request to fail once and remain permanently broken.

## Session Invalidation

`clearAuthedAssetCache()` is intended for logout, forced re-login, or another identity boundary. It:

- Increments a cache generation counter.
- Revokes every cached blob URL.
- Clears release timers.
- Resets entries with mounted consumers to `idle`.
- Removes entries without mounted consumers.
- Notifies current consumers without starting a request.

The generation counter fences in-flight requests. If a request started under the old session completes after the cache is cleared, its blob URL is revoked rather than inserted into the new session's cache. The clear operation deliberately does not fetch immediately, allowing a host to clear the cache just before dropping credentials in the same task. A later credential event, mount, or join check starts the request with the credential currently held by the host.

## Consumer Integration Pattern

Use the structured hook when rendering needs fallback behavior:

```tsx
const asset = useAuthedAsset(assetPath, 'image/*');

if (asset.status === 'failed') {
  return <FallbackAvatar />;
}

return asset.src ? <img src={asset.src} alt={label} /> : <ImageSkeleton />;
```

Use the convenience hook when the surrounding component already owns fallback and status behavior:

```tsx
const imageSrc = useAuthedAssetSrc(assetPath, 'image/*');

return imageSrc ? <img src={imageSrc} alt={label} /> : <ImageSkeleton />;
```

The examples show the expected API shape; callers should apply the rendering conventions of their component framework. In particular, a caller should not substitute the original protected URL while the hook is pending, because doing so would bypass the bearer-aware loading path.

## Operational Considerations

### Security

Blob URLs are scoped to the current browser context, but they still represent authenticated content. Hosts should call `clearAuthedAssetCache()` at session boundaries so a subsequent identity cannot receive content fetched under the previous bearer credential.

### Memory

Consumers should preserve stable source and `accept` values where practical. The store already deduplicates by resolved URL, and the delayed release policy prevents unnecessary churn during brief unmount and remount cycles. Long-lived applications rely on the 60-second release timer and blob revocation to prevent unbounded asset retention.

### Server Rendering And Hydration

The server snapshot treats a supplied source as native because no embed adapter is available during server rendering. After hydration, the client classifies the resolved URL and can transition to pending, ready, or failed. This avoids requiring server code to access browser credential state while preserving a deterministic server snapshot.

### Content-Type Validation

Authenticated endpoints must return the requested asset representation. A successful HTML document is treated as an error, which commonly indicates a shell fallback page, an incorrect route, or an asset server misconfiguration.

## Testing And Troubleshooting Guidance

When changing this module, cover the following behavioral groups:

- Empty and native URLs bypass the authenticated store.
- Multiple consumers share one bearer request and one blob URL.
- A credential arriving after initial render moves a pending entry into loading.
- Offline failures retry when the browser becomes online.
- Recoverable 401 failures retry after a credential change.
- Post-refresh 401 failures wait for a full remount.
- HTML responses fail even when the HTTP status is successful.
- Blob URLs are revoked after the release delay.
- Session clearing revokes ready blobs and fences in-flight results.
- Server snapshots remain native and hydrate into client state without a mismatch in hook shape.

For a stuck asset, inspect the resolved URL and status first. `pending` indicates credential or initial-request waiting; `failed` indicates that a retry trigger is required according to the failure classification. If the resolved URL is wrong, investigate the host's `resolveAssetUrl` implementation. If the URL is correct but the request is unauthorized, inspect the embed credential adapter and the authenticated-fetch refresh path rather than changing this hook to send credentials directly.

## Module Boundaries

Hooks Use Authed Asset Src is a focused adapter between React rendering and the shared authenticated asset-fetch infrastructure. Related authenticated-image and batch-image hooks may provide specialized image APIs, but this module is the general URL-oriented primitive: it supports any browser asset type and deliberately leaves representation-specific rendering and fallback UI to its consumers.

The implementation is owned by the OpenFrame Frontend Core library, while the OpenFrame OSS Frontend application supplies the runtime host and consumes the published library artifact. No separate child modules are defined under Hooks Use Authed Asset Src.

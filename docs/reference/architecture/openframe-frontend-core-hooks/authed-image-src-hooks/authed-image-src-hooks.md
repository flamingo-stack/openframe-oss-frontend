# Authed Image Src Hooks

The Authed Image Src Hooks module provides the image-specific interface for rendering URLs that may require host-managed authentication. It is a thin specialization of the shared authenticated-asset store: callers provide an optional image URL, receive a renderable source plus lifecycle status, and can clear the shared cache when a session ends.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application through its hooks package.

## Purpose And Scope

The module solves a narrow problem: an image source can be either directly loadable by the browser or require an authenticated fetch before it can be displayed. `useAuthedImage` selects the image media type for the shared asset hook, while `useAuthedImageSrc` exposes only the source string for common consumers such as avatars, entity images, and rendered markdown images.

The module does not define authentication credentials or an authentication transport. Those responsibilities belong to the host's registered `EmbedAuthAdapter`, which is the authentication control used by the underlying authenticated-asset implementation.

## Public API

| Export | Signature | Description |
| --- | --- | --- |
| `useAuthedImage` | `useAuthedImage(src?: string \| null): AuthedAsset` | Returns the image source, resolved URL, and loading status. It delegates to the shared asset hook with `Accept: image/*`. |
| `useAuthedImageSrc` | `useAuthedImageSrc(src?: string \| null): string \| undefined` | Returns only the source suitable for an image consumer. It is the convenience API for callers that do not need status details. |
| `clearAuthedImageCache` | `clearAuthedImageCache(): void` | Alias of the shared `clearAuthedAssetCache` function. It invalidates cached authenticated assets, including images and caption tracks. |

The source implementation is maintained in [use-authed-image-src.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-authed-image-src.ts).

## Return Contract

`useAuthedImage` returns the `AuthedAsset` shape:

| Field | Meaning |
| --- | --- |
| `src` | The value to draw. It is the original or resolved URL for native loading, a blob URL after an authenticated fetch, or `undefined` when there is nothing to draw. |
| `url` | The URL after the host's asset URL resolver has processed the input. It is `undefined` when no source was provided. |
| `status` | The current asset state: `native`, `pending`, `ready`, or `failed`. |

### Status Semantics

- **`native`**: The browser can load the source directly. The hook passes the source through rather than creating a blob URL.
- **`pending`**: No source is currently renderable. The hook is waiting for credentials or for the first authenticated request to finish.
- **`ready`**: The authenticated request produced a blob URL. The `src` field contains that URL.
- **`failed`**: The authenticated request failed. The returned `url` identifies the requested asset, while `src` remains unavailable. The shared store may retry.

A caller that needs loading and failure behavior should use `useAuthedImage` and inspect `status`. A caller that only needs a source should use `useAuthedImageSrc`; `undefined` covers missing, pending, and failed sources.

## Architecture Overview

The module is an image-oriented adapter over the shared authenticated-asset lifecycle. It fixes the media negotiation value to `image/*`, while the shared store owns URL resolution, authentication, caching, reference counting, blob URL creation, and invalidation.

```mermaid
flowchart LR
    Consumer["Image Consumer"] --> ImageHook["useAuthedImage or useAuthedImageSrc"]
    ImageHook --> AssetHook["useAuthedAsset(src, image/*)"]
    AssetHook --> Resolver["Host Asset URL Resolver"]
    AssetHook --> Adapter["Registered EmbedAuthAdapter"]
    AssetHook --> Store["Shared Authenticated Asset Store"]
    Store --> Native["Native Browser URL"]
    Store --> Blob["Authenticated Blob URL"]
    Store --> State["AuthedAsset Status"]
    ImageHook --> CacheClear["clearAuthedImageCache"]
    CacheClear --> Store
```

## Component Relationships

### `useAuthedImage`

`useAuthedImage` delegates directly to the shared `useAuthedAsset` hook with the caller's optional source and the fixed `image/*` accept value. This keeps image behavior aligned with other authenticated assets while ensuring that the first consumer acquiring a store entry establishes the image-oriented `Accept` value for that entry.

The hook returns the complete `AuthedAsset` object. This is the appropriate API for components that need to distinguish an absent source from a pending request or a failed authenticated fetch.

### `useAuthedImageSrc`

`useAuthedImageSrc` calls `useAuthedImage` and projects the result to its `src` field. It exists as a stable, frequently used host-facing export for simple image consumers. It deliberately does not expose status, retry state, or the resolved URL separately.

### `clearAuthedImageCache`

`clearAuthedImageCache` is an alias rather than a second cache implementation. The underlying cache is shared across authenticated asset types. Clearing it increments the cache generation, revokes ready blob URLs, cancels release timers, resets referenced entries, removes unreferenced entries, and notifies subscribers.

This makes the image-named function convenient at session boundaries without fragmenting cache ownership.

## Resolution And Loading Flow

```mermaid
flowchart TD
    Start["Caller Provides Image URL"] --> Input{"Source Provided?"}
    Input -->|"No"| Empty["Return Undefined Source"]
    Input -->|"Yes"| Resolve["Resolve Asset URL"]
    Resolve --> NativeCheck{"Native Load Path?"}
    NativeCheck -->|"Yes"| Native["Return Native URL"]
    NativeCheck -->|"No"| Acquire["Acquire Shared Store Entry"]
    Acquire --> Credential{"Credential Available?"}
    Credential -->|"No"| Pending["Return Pending"]
    Credential -->|"Yes"| Fetch["Fetch With Image Accept"]
    Fetch --> Result{"Fetch Succeeds?"}
    Result -->|"Yes"| Ready["Create or Reuse Blob URL"]
    Result -->|"No"| Failed["Return Failed Status"]
    Ready --> Render["Return Renderable Source"]
    Native --> Render
```

On the server, the underlying hook has no authentication adapter. It therefore exposes the provided URL as a native source for the initial render. After hydration, the client store can take over and resolve the authenticated path. This behavior avoids requiring server-side access to browser-only authentication state.

On the client, a non-native asset is tracked by the hook. A layout-effect acquisition protects a blob URL before a committed element can use it, and cleanup releases the reference. A follow-up effect can kick a pending entry so that credentials arriving between subscription points are noticed.

## Cache And Lifecycle Management

The shared store is reference-counted. Each mounted image consumer acquires the tracked asset, and cleanup releases it. This allows multiple consumers to reuse one fetched blob URL and prevents an early release from revoking a URL still used by another consumer.

The image hook's `Accept` value is part of the store-entry contract. The first consumer acquiring an entry determines the stored `Accept` value, so all consumers of the same asset should request it consistently as an image. This is especially important when an image is rendered through more than one component.

Call `clearAuthedImageCache` when the authentication session is invalidated, such as during logout or forced re-login. Because the cache is shared, the operation also affects other authenticated asset consumers by design.

```mermaid
sequenceDiagram
    participant Component as Image Consumer
    participant Hook as Authed Image Hook
    participant Store as Shared Asset Store
    participant Auth as Embed Auth Adapter
    participant Browser as Browser

    Component->>Hook: Provide source URL
    Hook->>Store: Resolve and acquire with image/*
    Store->>Auth: Request authentication context
    Auth-->>Store: Credential or unavailable
    alt Native URL
        Store-->>Hook: native source
        Hook-->>Browser: Draw original URL
    else Authenticated URL succeeds
        Store->>Store: Fetch and create blob URL
        Store-->>Hook: ready source
        Hook-->>Browser: Draw blob URL
    else Request fails
        Store-->>Hook: failed status
        Hook-->>Component: No renderable source
    end
    Component-->>Hook: Unmount or change source
    Hook->>Store: Release tracked entry
```

## Integration Guidance

Use the full hook when the UI needs an explicit loading or error state:

```typescript
const asset = useAuthedImage(profileImageUrl);

if (asset.status === 'pending') {
  return <ImagePlaceholder />;
}

if (asset.status === 'failed' || !asset.src) {
  return <FallbackAvatar />;
}

return <img src={asset.src} alt="Profile" />;
```

Use the source-only hook when the surrounding component already has fallback behavior:

```typescript
const imageSrc = useAuthedImageSrc(entityImageUrl);

return <img src={imageSrc ?? fallbackImageUrl} alt={entityName} />;
```

When showing a loading or failure state, prefer `useAuthedImage` so that `pending` and `failed` are not conflated. When only a URL is needed, `useAuthedImageSrc` keeps the component independent of the asset state model.

## Security And Compatibility Considerations

- Authentication is delegated to the registered `EmbedAuthAdapter`; this module does not accept credentials or expose them to callers.
- Native URLs remain native where possible, avoiding unnecessary blob fetching and preserving the shared pass-through-first behavior.
- Authenticated responses are represented as blob URLs, so consumers should treat the returned `src` as opaque and should not persist it as a durable application URL.
- Cache clearing revokes ready blob URLs. Consumers should be prepared for a subsequent render to return `pending` while the asset is reacquired.
- The hook is a client module, but its underlying server snapshot safely returns the input URL during server rendering and lets the client reconcile after hydration.
- All consumers sharing an asset entry should use the image contract consistently because the first acquisition establishes the entry's `Accept` value.

## Failure Modes And Troubleshooting

| Symptom | Likely interpretation | Recommended response |
| --- | --- | --- |
| `status` is `pending` | Credentials are unavailable or the authenticated request has not completed. | Render a placeholder and allow the hook to retry or re-render when the store changes. |
| `status` is `failed` | The authenticated fetch failed or the asset could not be resolved. | Render a fallback, inspect the host adapter and resolved URL, and rely on the shared retry behavior where applicable. |
| The browser receives a native URL unexpectedly | The URL was classified as pass-through, or the server snapshot is being observed before hydration. | Verify host URL resolution and inspect the post-hydration state before changing the consumer. |
| An image disappears after logout | The shared cache was intentionally cleared and blob URLs were revoked. | Treat the next render as a fresh authenticated load and provide a fallback during `pending`. |
| Different consumers behave inconsistently | Consumers may have acquired the same entry with incompatible media expectations. | Ensure all image consumers use `useAuthedImage` or the `image/*` contract for that asset. |

## Dependency Boundary

The module has one direct implementation dependency: the shared authenticated-asset hook in the same frontend-core library. It also depends operationally on the host's registered `EmbedAuthAdapter` and on browser URL/blob APIs for client-side authenticated assets.

The module does not depend on the NATS client, application-specific data models, or image component styling. Those concerns remain outside this hook's boundary.

## Source And Ownership

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [use-authed-image-src.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-authed-image-src.ts)
- **Consumed by:** OpenFrame OSS Frontend web applications

The module intentionally keeps its public surface small. Changes to authentication, URL resolution, cache ownership, or retry behavior should be made in the shared authenticated-asset implementation and evaluated for their effect on every authenticated asset consumer.

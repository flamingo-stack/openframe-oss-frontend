# Hooks Use Authed Image Src

The Hooks Use Authed Image Src module provides the image-specific interface for loading protected or public image URLs in OpenFrame frontend applications. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application.

The module deliberately delegates asset loading to the shared authenticated-asset store. This keeps image consumers aligned with other authenticated assets, uses the host-registered `EmbedAuthAdapter` as the authentication boundary, and provides a single cache invalidation function for logout and forced re-authentication.

Source implementation: [use-authed-image-src.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-authed-image-src.ts)

## Module Role

Hooks Use Authed Image Src is a thin adapter around the shared `useAuthedAsset` hook:

- `useAuthedImage` requests an asset with the image media type `image/*`.
- `useAuthedImageSrc` exposes only the resolved drawable source for common image consumers such as avatars, entity images, and Markdown images.
- `clearAuthedImageCache` is an alias for the shared `clearAuthedAssetCache` operation.

The module does not define a separate authentication mechanism, fetch configuration, or image cache. Those responsibilities remain in the shared authenticated-asset implementation and its registered host adapter.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Image Consumer"] --> ImageHook["useAuthedImage or useAuthedImageSrc"]
    ImageHook --> AssetHook["useAuthedAsset"]
    AssetHook --> Store["Shared Authenticated Asset Store"]
    Store --> Adapter["Registered EmbedAuthAdapter"]
    Store --> Drawable["Native URL or Blob URL"]
    Drawable --> Consumer
    Logout["Logout or Forced Re-login"] --> Clear["clearAuthedImageCache"]
    Clear --> Store
```

The module belongs to the hooks layer of `@flamingo-stack/openframe-frontend-core`, which this repository consumes at the pinned package preview version `0.0.977`. The frontend application publishes the `openframe_console` Cargo artifact, but these hooks are supplied by the frontend-core npm dependency rather than implemented in the console crate.

## Public API

### `useAuthedImage`

```typescript
function useAuthedImage(src?: string | null): AuthedAsset
```

`useAuthedImage` is the image flavor of `useAuthedAsset`. It passes the source and the media type `image/*` to the shared hook and returns an `AuthedAsset` snapshot.

The returned object has the following conceptual fields:

| Field | Meaning |
| --- | --- |
| `src` | The value an image element should draw. It can be the original URL, a blob URL, or `undefined`. |
| `url` | The URL after the host's asset-URL resolution. It is `undefined` when no source was supplied. |
| `status` | The current loading state: `native`, `pending`, `ready`, or `failed`. |

The source may be omitted or `null`. In that case, the hook returns the no-asset state rather than attempting a request.

### `useAuthedImageSrc`

```typescript
function useAuthedImageSrc(src?: string | null): string | undefined
```

`useAuthedImageSrc` is the convenience API for consumers that need only an image source. Internally it calls `useAuthedImage(src)` and returns its `src` field.

Use this form when the component only needs to assign a source and does not need to render a status-specific loading or failure state. Use `useAuthedImage` when the component needs to distinguish between a native URL, an in-flight authenticated request, a resolved blob, and a failed request.

### `clearAuthedImageCache`

```typescript
const clearAuthedImageCache: typeof clearAuthedAssetCache
```

`clearAuthedImageCache` is an alias, not a second cache. Calling it clears the shared authenticated-asset cache used by images and other authenticated assets, including caption tracks.

Hosts should call this function when the current session ends or when a forced re-login invalidates the credentials used to obtain protected assets.

## Asset States

```mermaid
stateDiagram-v2
    [*] --> Native
    [*] --> Pending
    Native --> Pending: "Credentialed resolution required"
    Pending --> Ready: "Authenticated fetch succeeds"
    Pending --> Failed: "Authenticated fetch fails"
    Failed --> Pending: "Retry or credential change"
    Ready --> Pending: "Cache cleared or asset reacquired"
```

### `native`

The original source is drawn as provided. This is also the server-rendering fallback: the server has no authentication adapter, so it renders the supplied URL and the client can take over after hydration.

### `pending`

There is no drawable source yet. The hook may be waiting for credentials or waiting for the first authenticated fetch to complete. Consumers should avoid treating an absent `src` in this state as a permanent failure.

### `ready`

The authenticated request produced a blob URL. The returned `src` is the blob URL that the image consumer should draw. The shared store owns the lifecycle of that blob URL and revokes it when the entry is cleared or released according to the shared cache rules.

### `failed`

The authenticated request failed. The returned `url` identifies the resolved URL that was requested, while `src` is not drawable. The shared implementation may retry, including after credentials change.

## Request And Rendering Flow

```mermaid
sequenceDiagram
    participant View as "Image Consumer"
    participant Hook as "useAuthedImage"
    participant Store as "Authenticated Asset Store"
    participant Auth as "EmbedAuthAdapter"
    participant Server as "Asset Server"

    View->>Hook: "Pass image URL"
    Hook->>Store: "Request URL with Accept image/*"
    Store->>Store: "Read native or cached state"
    alt "Native URL can be used"
        Store-->>Hook: "native with original source"
        Hook-->>View: "Drawable original URL"
    else "Authenticated fetch is required"
        Store->>Auth: "Resolve credentials and asset URL"
        Auth-->>Store: "Credential context"
        Store->>Server: "Fetch image with image Accept"
        Server-->>Store: "Image response or failure"
        Store-->>Hook: "ready, pending, or failed"
        Hook-->>View: "Updated asset snapshot"
    end
```

The shared store records the `Accept` value associated with the first consumer that acquires an entry. For a given image, surrounding consumers must therefore request the same image media type. `useAuthedImage` centralizes that value as `image/*` so boxed images and adjacent image components use a consistent contract.

## React Subscription And Lifecycle

The underlying `useAuthedAsset` implementation uses an external-store subscription. Its observable lifecycle is:

1. The hook receives an optional source and derives a snapshot from the shared store.
2. During server rendering, the snapshot preserves the source as a native URL because no adapter is available.
3. On the client, a resolved asset can be returned from the shared store, or the hook can expose `pending` while credentials or a fetch are unavailable.
4. A layout-time acquisition keeps a blob URL alive before the committed image can draw it.
5. Cleanup releases the acquired asset when the consumer no longer tracks that URL.
6. A passive effect can start or re-check a pending request when credentials became available between acquisition and subscription.
7. Store notifications cause consumers to render again when the asset changes state.

This layout-time acquisition is important for image rendering. It prevents a release timer from revoking a cached blob URL before the committed image consumer has had an opportunity to retain it.

## Cache And Session Boundaries

All authenticated image consumers share entries by resolved asset URL through the underlying authenticated-asset store. The image module does not expose per-image cache controls. Instead, it exposes the session-level alias `clearAuthedImageCache`.

When the alias is called, the shared operation:

- Advances the cache generation so stale work cannot repopulate the previous session's state.
- Revokes blob URLs for ready entries.
- Cancels pending release timers.
- Resets entries still referenced by mounted consumers.
- Removes entries with no remaining references.
- Notifies subscribed consumers so they can render from the new state.

This makes cache clearing suitable for logout and forced re-login flows, where retaining a blob from the previous credential context would be incorrect.

## Integration Pattern

A component that only needs a source can use the convenience hook:

```tsx
import { useAuthedImageSrc } from '@flamingo-stack/openframe-frontend-core';

type AvatarProps = {
  imageUrl?: string | null;
};

export function Avatar({ imageUrl }: AvatarProps) {
  const src = useAuthedImageSrc(imageUrl);

  return <img src={src} alt="User avatar" />;
}
```

A component that needs an explicit loading or failure branch should use the full result:

```tsx
import { useAuthedImage } from '@flamingo-stack/openframe-frontend-core';

type ProtectedImageProps = {
  imageUrl?: string | null;
};

export function ProtectedImage({ imageUrl }: ProtectedImageProps) {
  const asset = useAuthedImage(imageUrl);

  if (asset.status === 'pending') {
    return <span>Loading image</span>;
  }

  if (asset.status === 'failed') {
    return <span>Image unavailable</span>;
  }

  if (!asset.src) {
    return <span>No image</span>;
  }

  return <img src={asset.src} alt="Protected content" />;
}
```

The examples show the public hook contract. Applications should still provide meaningful alternative content and accessible `alt` text appropriate to the surrounding UI.

## Authentication Boundary

Hooks Use Authed Image Src is pass-through-first. It does not always blob-fetch and it does not maintain the legacy hook's independent global configuration. Instead, authenticated behavior is selected by the shared asset loader and the host's registered `EmbedAuthAdapter`.

This distinction is important when migrating from the legacy `useAuthenticatedImage` hook:

- Do not assume every source becomes a blob URL.
- Do not configure this hook through the legacy hook's global settings.
- Register and maintain the host authentication adapter used by the shared asset loader.
- Treat `native` as a valid state rather than as an error.
- Use `clearAuthedImageCache` at session boundaries so all authenticated asset types are invalidated together.

## Dependency Relationships

```mermaid
flowchart TD
    Consumer["Avatar, Entity Image, or Markdown Image"] --> ImageSrc["useAuthedImageSrc"]
    Consumer --> Image["useAuthedImage"]
    ImageSrc --> Image
    Image --> Asset["useAuthedAsset"]
    Asset --> Contract["AuthedAsset and AuthedAssetStatus"]
    Asset --> Cache["clearAuthedAssetCache"]
    ImageCache["clearAuthedImageCache"] --> Cache
    Asset --> Adapter["EmbedAuthAdapter"]
```

The module has two direct implementation dependencies from the shared library:

- `useAuthedAsset` supplies acquisition, subscription, status transitions, URL resolution, and shared cache behavior.
- `clearAuthedAssetCache` supplies session-wide invalidation and is re-exported under the image-specific name.

The `AuthedAsset` and `AuthedAssetStatus` types define the result contract consumed by image components. The implementation source for these dependencies is in the `openframe-oss-lib` repository referenced by the module's source link.

## Operational Guidance

### Choose The Appropriate Hook

Use `useAuthedImageSrc` for simple source plumbing. Use `useAuthedImage` when the UI needs status-aware behavior, diagnostics, or a fallback that differs between loading and failure.

### Keep Image Consumers Consistent

For a single image URL, use `useAuthedImage` or `useAuthedImageSrc` consistently across the image and its wrappers. The shared store retains the `Accept` value from the first acquiring consumer, so mixing incompatible asset expectations for the same entry can produce inconsistent behavior.

### Handle Session Changes

Call `clearAuthedImageCache` during logout and forced re-login handling. The alias clears the common cache rather than only image entries, which prevents old-session authenticated assets from surviving credential changes.

### Account For Server Rendering

The server snapshot may contain the original URL because authentication adapters are client-side. Components should tolerate the source changing after hydration and should not rely on a blob URL being available during server rendering.

## Failure Modes And Troubleshooting

| Symptom | Likely interpretation | Recommended response |
| --- | --- | --- |
| `status` is `native` | The source is being passed through without an authenticated blob fetch. | Render the returned source normally; this is a supported state. |
| `status` remains `pending` | Credentials are unavailable, the first request is still running, or the adapter has not announced a credential change. | Keep a loading state, verify adapter registration, and allow the store to retry or re-check. |
| `status` is `failed` | The authenticated asset request failed. | Show a fallback and inspect authentication, URL resolution, and server response behavior. |
| Images from a previous session remain visible | The shared cache was not cleared at the session boundary. | Invoke `clearAuthedImageCache` during logout or forced re-login. |
| A blob URL is revoked while an image is rendering | A consumer did not acquire or retain the asset through the shared hook lifecycle. | Ensure all image consumers use the authenticated hook and do not manually manage the shared blob URL. |

## Scope And Non-Goals

Hooks Use Authed Image Src does not:

- Implement image rendering or layout.
- Define the authentication adapter.
- Replace the shared authenticated-asset store.
- Provide an independent cache for images.
- Guarantee that every URL is fetched as a blob.
- Expose retry controls beyond the behavior supplied by the shared asset implementation.

Its purpose is to provide a stable, image-oriented API while preserving one authentication, subscription, and cache contract for the frontend.

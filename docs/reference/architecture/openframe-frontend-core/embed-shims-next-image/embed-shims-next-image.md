# Embed Shims Next Image

The Embed Shims Next Image module provides an environment-aware image component for the OpenFrame frontend core library. It lets shared components use one image contract across Next.js and non-Next.js hosts while preserving authenticated asset loading, loading placeholders, responsive resizing, fetch priority, and `fill` layout behavior.

The implementation is supplied by the [OpenFrame OSS Library `next-image.tsx` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/embed-shims/next-image.tsx). This frontend consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package.

## Purpose and Scope

The module solves two integration problems:

- Shared library code cannot assume that the host application is running Next.js.
- Images may need host-specific URL transformation or authenticated fetching before they can be displayed.

The default rendering path is a native image element. A Next.js host can register the real Next Image component once during application initialization. After registration, the shim delegates to that implementation and retains Next-specific behavior such as optimization, blur placeholders, `sizes`, `priority`, and custom loaders.

The module also exposes a host image-resizer registration point. Shared code can request a smaller representation for measured image slots or lightweight tasks such as color sampling without downloading the original asset.

## Architecture Overview

The module is a small adapter layer between shared UI components, host application services, and image delivery mechanisms.

```mermaid
flowchart TD
    Consumer["Shared UI component"] --> Shim["Embed Shims Next Image"]
    Shim --> Auth["Authenticated image resolver"]
    Auth --> Asset["Native URL or fetched blob"]
    Shim --> Decision{{"Registered Next Image?"}}
    Decision -->|"Yes"| Next["Host registered Next Image"]
    Decision -->|"No"| Native["Native image element"]
    Resizer["Host image resizer"] --> Shim
    Native --> Browser["Browser image rendering"]
    Next --> Browser
```

### Host Integration Boundary

The host controls two optional capabilities:

1. **Image implementation registration** through `registerImage`. This is intended for a Next.js host that imports `next/image`.
2. **Image URL resizing** through `registerImageResizer`. This is intended for a host that exposes an image transformation or optimization endpoint.

Neither capability is mandatory. If neither is registered, the module remains usable with a plain browser image request.

## Core Components

### `registerImage`

`registerImage(component)` stores the host's image implementation in a module-level slot. Subsequent renders delegate to that implementation.

Important behavior:

- Registration is designed to happen once during application initialization.
- A later registration replaces the earlier implementation silently.
- Skipping registration is safe for Vite, Create React App, esbuild, and other non-Next.js hosts.
- The host-provided component receives the shim's supported image props, including Next-oriented props that the fallback path removes.

The registration contract is intentionally narrow: the host asserts that its component can handle the forwarded image props. The implementation performs the only necessary type assertion at the registration boundary rather than weakening the type of every caller.

### `registerImageResizer`

`registerImageResizer(fn)` stores a host-provided function with the following conceptual contract:

```typescript
(sourceUrl: string, widthPx: number) => string
```

The function returns a URL for the same image at approximately the requested width. The shim does not perform the transformation itself; it only invokes the registered host function.

### `resizedImageUrl`

`resizedImageUrl(sourceUrl, widthPx)` returns the resized URL when a resizer is registered. Otherwise, it returns the original source URL unchanged.

This fallback makes callers independent of host capabilities. Code can always ask for a resized image without first checking whether the current environment supports image transformation.

### Default Image Export

The default export is a ref-forwarding image component. It accepts ordinary image attributes plus a compatibility set of Next Image-style properties, including:

- `src` as a string or an object containing `src`.
- `width`, `height`, and `fill` layout options.
- `sizes`, `quality`, `priority`, and `loading`.
- `placeholder`, `blurDataURL`, and `unoptimized`.
- `optimizedWidth` for host-provided resizing.
- `onLoadingComplete` and an optional `loader` value.
- `data-asset-src` for retaining the original asset URL when the rendered source is a blob.

The component chooses between a loading placeholder, an authenticated asset result, the registered implementation, and the native fallback.

## Rendering Lifecycle

```mermaid
flowchart TD
    Start["Receive image props"] --> Scope["Read loading scope"]
    Scope --> Held{{"Loading scope active?"}}
    Held -->|"Yes"| Skeleton["Render held image skeleton"]
    Held -->|"No"| Size{{"optimizedWidth and resizer available?"}}
    Size -->|"Yes"| Sized["Replace source with resized URL"]
    Size -->|"No"| Original["Keep source URL"]
    Sized --> Asset["Resolve authenticated image"]
    Original --> Asset
    Asset --> Pending{{"Asset pending?"}}
    Pending -->|"Yes"| Skeleton
    Pending -->|"No"| Status{{"Asset failed?"}}
    Status -->|"Yes"| Failed["Use original URL and remount"]
    Status -->|"No"| Ready["Use URL or fetched blob"]
    Failed --> Renderer{{"Registered Next Image?"}}
    Ready --> Renderer
    Renderer -->|"Yes"| Optimized["Delegate to registered implementation"]
    Renderer -->|"No"| Plain["Render native image element"]
```

### 1. Loading Scope Handling

The component calls `useLoadingScope` before requesting an image. When a parent loading scope is active, no image request is made. Instead, `HeldImage` renders a rectangular `UnifiedSkeleton` in the picture's expected position.

The held state preserves:

- The image's own classes, including width, height, radius, and positioning.
- The declared width-to-height ratio through `aspectRatio` when both dimensions are valid.
- Absolute positioning and full-size behavior when `fill` is enabled.

The `SIZED_BY_CLASS` expression prevents the placeholder from imposing a numeric width when the caller already controls sizing through a responsive width, height, size, or inset class.

### 2. Optional Width Transformation

When `optimizedWidth` is positive, a resizer is registered, and `src` is a string, the component asks the host resizer for a new source URL. It marks the resulting image as `unoptimized` so a registered Next implementation does not apply a second optimizer pass.

If any prerequisite is missing, the original source is retained.

### 3. Authenticated Asset Resolution

For non-held string sources, `useAuthedImage` resolves how the image should be fetched. The result can represent a native URL, a fetched blob, a pending request, or a failed request.

This supports several host behaviors:

- Cookie-authenticated web assets can pass through unchanged.
- Public images can pass through unchanged.
- Bearer-authenticated assets can be fetched with credentials and rendered from a blob.
- Backend paths can be resolved through the host's asset gateway.

The authenticated hook is not called with a source while the image is held by a loading scope.

### 4. Pending and Failed States

Pending credential or asset work returns to `HeldImage`, so the layout remains stable while no image is available to draw.

When an asset fails, the shim uses the original URL rather than leaving the element blank. This allows native browser failure behavior and gives the caller's `onError` fallback an opportunity to run.

A failed asset also receives a `failed` React key. The remount is deliberate: if a caller hid the failed element in `onError`, an in-place source swap could leave that element hidden during retry. A bearer-authenticated source can therefore show the held box while a replacement blob is fetched, then mount a fresh image.

### 5. Render Selection

After asset resolution, the component calculates fetch priority and selects the rendering implementation:

- If `registerImage` has been called, the registered component receives the complete shim prop set.
- Otherwise, the shim removes Next-only props and renders a native image element.

## Next.js and Non-Next.js Behavior

```mermaid
flowchart LR
    App["Host application"] --> Register{{"Calls registerImage?"}}
    Register -->|"Yes"| NextPath["Real Next Image behavior"]
    Register -->|"No"| BrowserPath["Native image behavior"]
    NextPath --> Features["Optimization, blur, priority, sizes"]
    BrowserPath --> Compatibility["Portable rendering without Next runtime"]
```

### Registered Path

The registered path forwards Next-specific options intact. This allows a Next.js application to use the real optimizer and features without changing shared component call sites.

The shim still supplies the resolved asset source and computed `fetchPriority`, so authenticated image behavior and request ranking remain consistent with the fallback path.

### Fallback Path

The fallback path reduces an object source to its string `src` value and removes props that native image elements do not understand, including `quality`, `placeholder`, `blurDataURL`, `loader`, and `priority`.

It maps `onLoadingComplete` to the native `onLoad` event and preserves ordinary image attributes through the remaining props.

## Layout and Styling Semantics

### `fill` Images

For fallback rendering, `fill` produces the same positioning model as the real Next Image behavior:

- `position: absolute`
- `inset: 0`
- `width: 100%`
- `height: 100%`

The shim intentionally does not add `objectFit: cover`. Object-fit remains controlled by the caller's classes. This keeps `object-contain` and other explicit choices consistent between Next.js and non-Next.js hosts.

The same positioning model is used by the held skeleton so loading state and loaded state occupy the same box.

### Explicit Dimensions

For non-`fill` images, width and height are passed through to the fallback element. During the held state, valid numeric dimensions establish the aspect ratio and, when appropriate, the placeholder width.

### Source Metadata

When an authenticated asset is ready as a blob, the rendered source is the blob URL but `data-asset-src` retains the original asset URL. Consumers that inspect the DOM, such as an image gallery expansion flow, can therefore identify the original picture address.

## Fetch Priority

The shim derives `fetchPriority` from `priority` only when the caller has not supplied an explicit priority:

- An explicit `fetchPriority` always wins.
- `priority` implies high fetch priority.
- No priority prop leaves fetch priority unset.

The computed value is applied on both rendering paths. The native path uses `fetchPriorityProp` to account for the attribute spelling expected by the host React version. The registered path receives the normalized `fetchPriority` prop directly.

This keeps the meaning of `priority` consistent for hero images and other pictures that the page is waiting for, including hosts where Next's `priority` behavior is limited to preloading.

## Data and Dependency Flow

```mermaid
flowchart TD
    Source["Source URL"] --> Width["Optional host resizer"]
    Width --> Credential["Authenticated image hook"]
    Credential --> NativeUrl["Native URL"]
    Credential --> Blob["Credentialed blob"]
    NativeUrl --> Draw["Resolved image props"]
    Blob --> Draw
    Draw --> NextImpl["Registered Next Image"]
    Draw --> Img["Native image element"]
    Scope["Loading scope"] --> Hold["Held image skeleton"]
    Hold --> DrawLater["Retry after scope ends"]
```

The module depends on shared library services for behavior rather than implementing authentication or loading primitives itself:

- `useAuthedImage` and `AuthedAsset` define authenticated asset resolution.
- `useLoadingScope` coordinates parent loading state.
- `UnifiedSkeleton` supplies the stable placeholder surface.
- `cn` merges the placeholder's structural classes with caller classes.
- `fetchPriorityProp` bridges React attribute naming differences.

These services are part of the same OpenFrame frontend core artifact. Their detailed implementations are outside the current module's supplied component set, so this document describes their role at the integration boundary only.

## Host Setup Guidance

A Next.js host should register its image implementation during application initialization and may register its image transformation function at the same boundary. The registration should occur before shared components render.

A non-Next.js host needs no setup. It can use the default export directly and receives native image rendering, authenticated asset handling, loading placeholders, and optional resizing whenever a resizer is registered.

The expected initialization sequence is:

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Shim as Embed Shims Next Image
    participant UI as Shared UI component
    Host->>Shim: Register image implementation once
    Host->>Shim: Register optional image resizer
    UI->>Shim: Render image props
    Shim->>Shim: Resolve loading and asset state
    Shim-->>UI: Render registered or native image path
```

## Operational Considerations

### Registration State

The implementation and resizer are module-level mutable slots. They are process-local to the loaded JavaScript module and are not persisted. Registration must therefore happen in every application runtime that uses the shared components.

### Resizer Output

A registered resizer is responsible for returning a valid URL and for ensuring that the returned representation is appropriate for the requested width. The shim does not validate dimensions, inspect the response, or perform a second optimization pass.

### Authenticated Blob Sources

A blob source is marked `unoptimized` because it has already been fetched by the authentication path and is not a normal optimizer input. The original URL is retained separately for inspection and fallback behavior.

### Error Recovery

The failed state intentionally falls back to the original URL. Callers should continue to provide normal `onError` handling when an image has a meaningful fallback, because the shim does not invent replacement artwork or placeholder content after a final browser failure.

## Summary

Embed Shims Next Image gives OpenFrame shared components one portable image API. It adapts to the host's rendering stack, avoids requests during coordinated loading states, supports authenticated image delivery, optionally requests width-specific assets, preserves layout semantics, and normalizes fetch priority. Next.js hosts opt into full Next Image behavior through registration; all other hosts receive a robust native image fallback without aliasing or framework-specific setup.

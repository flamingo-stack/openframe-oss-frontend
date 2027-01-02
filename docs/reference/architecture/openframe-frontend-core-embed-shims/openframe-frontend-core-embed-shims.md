# Openframe Frontend Core Embed Shims

## Purpose

The Openframe Frontend Core Embed Shims module provides a host-adaptation boundary for frontend code that normally imports Next.js runtime APIs. It lets shared OpenFrame components run in both Next.js applications and non-Next.js hosts such as Vite, Create React App, or esbuild bundles.

The module uses two complementary strategies:

- **Registration:** a Next.js host can register the real `next/dynamic`, `next/image`, and `next/navigation` implementations during application startup.
- **Fallback behavior:** an embedded or non-Next.js host receives lightweight React, DOM, and History API implementations without aliasing every Next.js import.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend at snapshot version `0.0.1124`.

## Architecture Overview

The module contains three independent shims. Each exposes a stable shared-library API while keeping host-specific behavior behind a registration point.

```mermaid
flowchart LR
    SharedComponents["Shared OpenFrame Components"] --> DynamicShim["Dynamic Shim"]
    SharedComponents --> ImageShim["Image Shim"]
    SharedComponents --> NavigationShim["Navigation Shim"]

    DynamicShim -->|"Registered implementation"| NextDynamic["next/dynamic"]
    DynamicShim -->|"Fallback"| ReactLazy["React.lazy"]

    ImageShim -->|"Registered implementation"| NextImage["next/image"]
    ImageShim -->|"Fallback"| PlainImage["Plain image element"]
    ImageShim --> AssetHooks["Authenticated asset hooks"]

    NavigationShim -->|"Registered implementation"| NextNavigation["next/navigation"]
    NavigationShim -->|"Fallback"| BrowserRuntime["Window, History API, and URLSearchParams"]
```

The registration state is module-local and intentionally simple. A host registers an implementation once at startup, after which calls made through the shim delegate to that implementation. If no registration occurs, the fallback remains active.

## Host Integration Model

A Next.js host should register the runtime implementations from its application bootstrap layer. The shared library should continue importing the shim rather than importing Next.js directly. This keeps the shared component graph usable by non-Next.js consumers.

```typescript
import nextDynamic from 'next/dynamic'
import NextImage from 'next/image'
import {
  registerDynamic,
  registerImage,
  registerNavigation,
} from '@flamingo-stack/openframe-frontend-core/embed-shims'
import {
  notFound,
  permanentRedirect,
  redirect,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from 'next/navigation'

registerDynamic(nextDynamic)
registerImage(NextImage)
registerNavigation({
  notFound,
  permanentRedirect,
  redirect,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
})
```

Registration is optional for non-Next.js hosts. The host must provide a React `Suspense` boundary when it uses the unregistered dynamic shim, because the fallback is based on `React.lazy`.

## Dynamic Loading Shim

Source: [`next-dynamic.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-dynamic.tsx)

The dynamic loading shim exports a `dynamic` function with a signature compatible with `next/dynamic` and a `registerDynamic` function for host registration.

### Registered Behavior

When a host calls `registerDynamic`, subsequent calls delegate to the registered function. This preserves Next.js behavior such as server-side rendering controls, loading components, and prefetch hints.

### Fallback Behavior

Without registration, the shim converts the loader into a `React.lazy` component:

1. The loader is invoked only when the component is rendered.
2. A module result with a `default` export is passed through unchanged.
3. A bare component result is normalized to `{ default: component }`.
4. The returned lazy component suspends while the module is loading.
5. The caller is responsible for placing a `Suspense` boundary above the component.

The fallback accepts the same option shape as the Next.js API for source compatibility. Options such as `ssr` and `loading` cannot change `React.lazy` behavior and are therefore ignored by the fallback.

### Key Contract

The dynamic shim is a compatibility adapter, not a second routing or rendering system. It guarantees that shared components can request lazy loading while leaving SSR-specific behavior to a registered Next.js host.

## Image Shim

Source: [`next-image.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-image.tsx)

The image shim exports a component compatible with the common `next/image` prop surface, plus two host registration helpers:

- `registerImage` selects the real host image component.
- `registerImageResizer` supplies host-specific URL transformation for a requested width.
- `resizedImageUrl` asks the registered resizer for a URL and returns the original URL when no resizer exists.

### Registered Image Path

When `registerImage` has been called, the shim forwards the normalized image props to the registered component. Next.js-specific behavior such as optimization, blur placeholders, priority handling, and loader support remains available.

If `optimizedWidth` is supplied and an image resizer has been registered, the shim first replaces the source with the resized URL and marks the image as unoptimized. This prevents a second optimizer pass over an already transformed image.

### Fallback Image Path

Without a registered image component, the shim renders a normal image element. It removes props that are specific to Next.js and reduces an object-shaped static source to its string URL.

The fallback preserves several important visual contracts:

- `fill` produces absolute positioning with `inset: 0`, full width, and full height.
- The fallback does not force `object-fit: cover`; caller classes retain control over containment or cropping.
- `onLoadingComplete` is mapped to the native load event.
- `priority` maps to a high fetch priority unless the caller provides an explicit priority.
- The spelling of the fetch-priority attribute is selected through the shared compatibility helper.

### Loading Scope Behavior

The shim integrates with the shared loading scope. While a loading scope is active, or while an authenticated asset is pending, it renders a rectangular skeleton instead of requesting the image. The skeleton retains the image class, dimensions, aspect ratio, and fill behavior so layout does not shift when the image becomes available.

### Authenticated Asset Behavior

String sources pass through the shared authenticated-image path. Depending on the host and asset status, the image can be rendered from:

- The original URL for public or cookie-authenticated content.
- A fetched blob for bearer-authenticated content.
- The original URL after a failed authenticated fetch, allowing the caller's normal error fallback to run.

When a blob is used, the original address is retained in `data-asset-src` for code that needs to identify the image represented by the DOM element, such as an image gallery. A failed asset remounts the image so an earlier caller-side error state does not permanently hide a retry.

## Navigation Shim

Source: [`next-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-navigation.tsx)

The navigation shim supplies app-router-like hooks and redirect functions to shared components. Its public surface includes:

- `useRouter`
- `usePathname`
- `useSearchParams`
- `useParams`
- `redirect`
- `permanentRedirect`
- `notFound`
- `pushQuery`
- `RedirectType`

A `ServerInsertedHTMLContext` compatibility export is also provided as `null` for code that needs to import the Next.js context shape but does not require server-side insertion in an embed host.

### Registered Behavior

`registerNavigation` accepts a partial implementation and merges it with existing registrations. This permits a host to register only the APIs required by its route surface while preserving previously registered functions.

When a function is registered, the corresponding public export delegates to it. This allows Next.js to retain its router state, scroll behavior, dynamic parameters, redirects, and not-found handling.

### Router Fallback

Without registration, `useRouter` returns a browser-backed router:

| Operation | Fallback behavior |
| --- | --- |
| `push` | Same-origin History API navigation with a synthetic `popstate`; cross-origin or malformed URLs use location navigation. |
| `replace` | Same-origin `replaceState` navigation; cross-origin or malformed URLs use `location.replace`. |
| `back` | Calls `history.back`. |
| `forward` | Calls `history.forward`. |
| `refresh` | Calls `location.reload`. |
| `prefetch` | No operation. |

Same-origin `push` and `replace` avoid a full document reload. They also dispatch a synthetic `popstate` because the native History API does not emit one for `pushState` or `replaceState`.

### URL Hooks

The fallback URL hooks are intentionally small:

- `usePathname` reads `window.location.pathname`.
- `useSearchParams` creates a `URLSearchParams` view from `window.location.search`.
- `useParams` returns an empty object because an embed host has no Next.js dynamic-route matcher. Consumers that need route parameters must parse the pathname or register a real router.

The pathname and search-parameter hooks subscribe to `popstate`, which causes a component to re-render after fallback navigation, browser back/forward actions, and `pushQuery`. They do not observe URL changes made by unrelated code through `pushState` or `replaceState`; those hosts should register a real router or dispatch their own update event.

### Redirect and Not-Found Fallbacks

The fallback redirect functions use browser navigation where possible and then throw an error so the current render cannot continue:

- `redirect` uses `location.assign`.
- `permanentRedirect` uses `location.replace`.
- `notFound` throws a shim-specific error because an embed host does not have a Next.js not-found boundary.

The `RedirectType` export supplies `push` and `replace` values for source compatibility.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as "Application Host"
    participant Shim as "Embed Shim"
    participant Runtime as "Registered Runtime"
    participant Fallback as "Browser or React Fallback"
    participant Component as "Shared Component"

    Host->>Shim: Register optional host implementation
    Component->>Shim: Call dynamic, image, or navigation API
    alt Implementation registered
        Shim->>Runtime: Delegate compatible call
        Runtime-->>Component: Host-specific result
    else No implementation registered
        Shim->>Fallback: Execute fallback behavior
        Fallback-->>Component: Portable result
    end
```

## Lifecycle and Safety Considerations

### Register During Application Startup

Registration is a process-level configuration action. Hosts should call the registration functions once, before rendering shared components. Re-registering is supported by the image and navigation modules, but a changing registration during normal rendering can make behavior difficult to reason about.

### Keep Shared Imports Host-Neutral

Shared library code should import from the embed-shims entry point or its internal shim paths. Direct imports from `next/dynamic`, `next/image`, or `next/navigation` make non-Next.js consumers responsible for providing those modules and bypass the compatibility boundary.

### Treat Fallbacks as Best-Effort Equivalents

The fallbacks cover the browser behavior needed by embedded components, but they do not reproduce all Next.js infrastructure. In particular:

- The dynamic fallback has no SSR or Next.js loading-option semantics.
- The image fallback has no Next.js image optimizer unless the host registers one.
- The navigation fallback has no dynamic route parameter resolution, route prefetching, or framework-level not-found boundary.

Hosts that require those capabilities should register the corresponding real implementation rather than extending the fallback ad hoc.

## Dependency Position in OpenFrame OSS Frontend

OpenFrame OSS Frontend consumes the embed shims from the OpenFrame OSS Library package. The shims form an integration boundary for the much larger shared component, hook, utility, and chat surfaces exposed by that package. They do not publish a separate runtime service or network endpoint.

At runtime, the module primarily depends on:

- React for lazy loading, hooks, contexts, and rendered fallback elements.
- Browser APIs for URL reading, history navigation, redirects, and image loading in non-Next.js hosts.
- Shared OpenFrame asset and loading utilities for authenticated images and layout-preserving placeholders.
- Optional Next.js registrations supplied by the host application.

```mermaid
flowchart TD
    HostApp["OpenFrame Frontend Host"] --> Registration["Startup Registration"]
    Registration --> DynamicRuntime["Dynamic Runtime"]
    Registration --> ImageRuntime["Image Runtime"]
    Registration --> NavigationRuntime["Navigation Runtime"]

    SharedLibrary["OpenFrame OSS Library"] --> Shims["Embed Shims"]
    Shims --> DynamicRuntime
    Shims --> ImageRuntime
    Shims --> NavigationRuntime

    Shims --> ReactFallback["React and Browser Fallbacks"]
    ImageRuntime --> AssetHandling["Authenticated Asset Handling"]
    NavigationRuntime --> UrlState["Path and Query State"]
```

## Operational Checklist

When embedding shared OpenFrame components in a new host:

1. Decide whether the host needs real Next.js behavior or portable fallback behavior.
2. Register `next/dynamic` when SSR-aware dynamic loading or Next loading options are required.
3. Register `next/image` when host image optimization or Next image semantics are required.
4. Register the navigation exports when the host uses framework routing, dynamic parameters, or framework redirects.
5. Provide a `Suspense` boundary when using the unregistered dynamic shim.
6. Confirm that same-origin query updates are observed through `popstate` when using fallback navigation.
7. Use `registerImageResizer` when components request width-specific images or color samples and the host has an image transformation service.
8. Keep host-specific registration in application startup code rather than inside reusable shared components.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library repository:

- [`next-dynamic.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-dynamic.tsx)
- [`next-image.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-image.tsx)
- [`next-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/embed-shims/next-navigation.tsx)

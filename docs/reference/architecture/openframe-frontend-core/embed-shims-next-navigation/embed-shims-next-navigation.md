# Embed Shims Next Navigation

## Overview

The Embed Shims Next Navigation module provides an environment-aware compatibility layer for code that imports `next/navigation`. It lets shared OpenFrame frontend components use App Router-style navigation hooks in both of the following environments:

- A Next.js host that supplies the real `next/navigation` implementations.
- An embedded or non-Next.js host that relies on browser APIs such as `window.location`, the History API, and `URLSearchParams`.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The pinned package reference recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The source of the implementation is [`next-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/embed-shims/next-navigation.tsx) in the OpenFrame OSS Library.

## Purpose And Scope

The module normalizes a small, practical subset of the Next.js App Router navigation surface. Its primary responsibilities are:

1. Expose stable hook and function names for shared components.
2. Delegate to real Next.js implementations when a host registers them.
3. Supply browser-backed fallbacks when no registration is present.
4. Preserve client-side navigation for same-origin URLs without forcing a document reload.
5. Provide import-compatible values for `RedirectType` and `ServerInsertedHTMLContext` in embed environments.

It is a shim rather than a complete replacement for the Next.js router. In particular, fallback dynamic route parameters are not inferred, and URL changes made by arbitrary callers through `pushState` or `replaceState` are not observed unless the caller also dispatches a suitable event or the host registers a real router.

## Architecture Overview

The implementation consists of a registry, public forwarding exports, and browser fallback implementations.

```mermaid
flowchart TD
    Host["Application Host"] -->|"Optional registerNavigation()"| Registry["Navigation Implementation Registry"]
    Shared["Shared OpenFrame Components"] -->|"useRouter, usePathname, and related exports"| Public["Public Shim Exports"]
    Public -->|"Registered implementation exists"| Registry
    Public -->|"No registered implementation"| Fallback["Browser Fallbacks"]
    Registry --> Next["Real Next.js App Router"]
    Fallback --> Location["window.location"]
    Fallback --> History["History API"]
    Fallback --> Params["URLSearchParams"]
```

### Runtime Modes

| Mode | Activation | Navigation behavior | URL state behavior |
| --- | --- | --- | --- |
| Registered | The host calls `registerNavigation()` with one or more real exports | Delegates to the registered Next.js implementation | Determined by the registered router and hooks |
| Fallback | No implementation has been registered for a requested export | Uses browser navigation and History API behavior | Reads `window.location`; pathname and search-param hooks observe `popstate` |
| Partial registration | The host registers only some exports | Registered exports delegate; omitted exports use fallbacks | Each export is resolved independently |

## Public API

### `registerNavigation`

Although it is not one of the Next-compatible exports, `registerNavigation` is the host integration point. It accepts a `Partial<NavigationImpl>` and merges the supplied values into the existing registry. This permits incremental or partial registration and avoids replacing previously registered implementations.

A Next.js host should call it once during application initialization, passing the corresponding real exports:

```typescript
import {
  notFound,
  permanentRedirect,
  redirect,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from 'next/navigation'
import { registerNavigation } from '@flamingo-stack/openframe-frontend-core/embed-shims'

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

Registration is module-instance local. If an application accidentally loads multiple copies or incompatible module formats of the library, registering one copy does not automatically register the others. The fallback implementation is designed to remain useful in that situation.

### `useRouter`

`useRouter` returns a router object with the following supported operations:

| Operation | Registered mode | Fallback mode |
| --- | --- | --- |
| `push(href, options?)` | Delegates to the host router | Performs same-origin `pushState` navigation and dispatches `popstate` |
| `replace(href, options?)` | Delegates to the host router | Performs same-origin `replaceState` navigation and dispatches `popstate` |
| `back()` | Delegates to the host router | Calls `history.back()` |
| `forward()` | Delegates to the host router | Calls `history.forward()` |
| `refresh()` | Delegates to the host router | Calls `location.reload()` |
| `prefetch(href, options?)` | Delegates to the host router | No-op |

The fallback router accepts a `scroll` option for compatibility with call sites that use the Next.js shape. The option does not change fallback behavior.

#### Same-Origin Navigation

Fallback `push` and `replace` resolve the supplied value with `new URL(href, window.location.href)`. For a same-origin URL, the module updates the address bar through the History API and emits a synthetic `popstate` event. This keeps components that use the shim's pathname and search-param hooks synchronized without reloading the document.

For cross-origin URLs, the implementation uses `location.assign` for `push` and `location.replace` for `replace`. This preserves the requested history semantics while allowing the browser to perform the external navigation.

Malformed URLs also fall back to `location.assign` or `location.replace`. The implementation does not silently discard a navigation request.

### `usePathname`

`usePathname` returns the current `window.location.pathname` in fallback mode. It subscribes to `popstate`, so browser back and forward actions, as well as same-origin fallback navigation, cause the component to re-render with the new pathname.

During server rendering or when `window` is unavailable, it returns `/`.

### `useSearchParams`

`useSearchParams` returns a new `URLSearchParams` view of `window.location.search` in fallback mode. It also subscribes to `popstate` and therefore updates after fallback navigation and browser history traversal.

When `window` is unavailable, it returns an empty `URLSearchParams` instance. Consumers should treat the result as a read view of the current URL and should use `useRouter` or a host-specific routing abstraction to write changes.

### `useParams`

`useParams` delegates to the registered implementation when available. The fallback returns an empty object cast to the requested record type:

```typescript
const params = useParams<{ customerId: string }>()
```

In an embed environment, dynamic route parameters are not known to the shim. Components that require them must parse the pathname returned by `usePathname()` or obtain them from their host integration.

### `redirect`

`redirect(url, type?)` delegates to the registered implementation when available. The fallback calls `window.location.assign(url)` in a browser and then throws an error with a shim-specific message. The throw ensures the function retains a `never` return type if navigation does not immediately terminate execution.

### `permanentRedirect`

`permanentRedirect(url, type?)` delegates to the registered implementation when available. The fallback calls `window.location.replace(url)` and then throws an error if execution continues. `replace` is used so the old location is not retained as a back-button entry.

### `notFound`

`notFound()` delegates to the registered implementation when available. The fallback cannot reproduce Next.js server-rendered not-found handling, so it throws an error identifying the shim operation.

### `RedirectType`

`RedirectType` mirrors the commonly imported Next.js enum surface with two literal values:

- `RedirectType.push`
- `RedirectType.replace`

The fallback navigation functions accept a second type argument but do not interpret it themselves. Host registration supplies the real semantics when those semantics are required.

### `ServerInsertedHTMLContext`

`ServerInsertedHTMLContext` is exported as an import-compatible placeholder. Its declared type is a nullable React context whose callback accepts a function returning `ReactNode`, but its runtime value is `null` in the embed environment. It is intentionally non-functional outside an SSR shell and exists so consumers can import the symbol without crashing.

## Navigation And State Flow

The following sequence shows a same-origin fallback query update, such as a table filter writing a `search` parameter.

```mermaid
sequenceDiagram
    participant Component as "Shared Component"
    participant Shim as "Embed Shims Next Navigation"
    participant History as "Browser History API"
    participant Window as "Window Event System"
    participant Hook as "Pathname or Search Params Hook"
    Component->>Shim: "router.replace('?search=value', options)"
    Shim->>History: "replaceState(null, '', resolved URL)"
    Shim->>Window: "dispatch popstate"
    Window->>Hook: "Invoke subscribed listener"
    Hook->>Hook: "Increment state tick"
    Hook-->>Component: "Re-render with current URL"
```

### Back And Forward Flow

The fallback router does not manually calculate history entries. `back()` and `forward()` delegate to the browser, while the hook subscription observes the resulting `popstate` event.

```mermaid
flowchart LR
    Action["router.back() or router.forward()"] --> Browser["Browser History"]
    Browser --> Event["popstate"]
    Event --> Subscription["useLocationSubscription"]
    Subscription --> Render["Component Re-render"]
```

### Cross-Origin Flow

Cross-origin navigation bypasses the History API because a same-origin SPA update cannot represent a different origin. The implementation preserves push versus replace semantics:

```mermaid
flowchart TD
    Request["Fallback Navigation Request"] --> Resolve["Resolve URL"]
    Resolve --> Decision{{"Same origin?"}}
    Decision -->|"Yes"| HistoryAction["pushState or replaceState"]
    HistoryAction --> Notify["Synthetic popstate"]
    Decision -->|"No, push"| Assign["location.assign"]
    Decision -->|"No, replace"| Replace["location.replace"]
    Resolve -->|"Malformed"| BrowserFallback["location.assign or location.replace"]
```

## Internal Design Details

### Registry Resolution

Each public export resolves its implementation at call time:

1. Read the corresponding property from the module-level `impl` registry.
2. Use the registered implementation when present.
3. Otherwise call the matching fallback.

Hooks always invoke a hook-shaped function on both branches. This preserves React's Rules of Hooks and avoids conditional early returns before a hook call.

### Location Subscription

The fallback pathname and search-param hooks share `useLocationSubscription`. That hook:

- Maintains an internal numeric tick state.
- Adds one `popstate` listener after mount.
- Increments the tick whenever the event fires.
- Removes the listener during cleanup.

The tick is used to trigger a render; the actual pathname or search parameters are read from `window.location` after the render.

### Server-Safe Reads

The fallback code guards access to `window`. This allows module code to be evaluated where browser globals do not exist. The server-safe defaults are:

- Router: a no-op router object.
- Pathname: `/`.
- Search parameters: an empty `URLSearchParams` object.
- Dynamic parameters: an empty object.
- Redirect functions: throw after attempting browser navigation when possible.

These defaults are compatibility behavior, not a substitute for a server router. Hosts that need server-side redirects, route parameters, or SSR-specific navigation must register the real Next.js exports.

## Integration Guidance

### For A Next.js Host

Register the real exports once, as early as practical in application initialization. Pass all exports used by shared components, including redirect functions if any route can invoke them.

The real router is important when components depend on Next.js-specific behavior such as router cache integration, route-segment updates, scroll handling, or dynamic parameter resolution.

### For An Embedded Host

Do not register anything if the browser-backed behavior is sufficient. The fallback supports:

- Same-origin client-side URL changes.
- Browser back and forward.
- Full reload through `refresh()`.
- External navigation through `assign` and `replace`.
- Read-only pathname and query access.

If the host changes the URL through another mechanism, it should either dispatch `popstate` after the change or provide a real navigation implementation through `registerNavigation`.

### For Partial Registration

Partial registration is supported. For example, a host may register `useRouter` and `usePathname` while leaving redirect functions on their fallback behavior. This is useful when an application has a router shell but does not expose every Next.js export to a shared package.

## Limitations And Edge Cases

- `pushState` and `replaceState` do not natively emit `popstate`; the shim emits a synthetic event only for navigation performed by its own fallback router.
- URL mutations performed by another library are not automatically observed by the fallback hooks.
- `useParams` returns no values in fallback mode.
- `prefetch` is intentionally a no-op in fallback mode because an embed host has no Next.js route prefetch cache.
- `redirect` and `permanentRedirect` use browser navigation only when `window` exists; their post-navigation error is still thrown to satisfy the `never` contract.
- `notFound` cannot create a Next.js not-found response in an embed and therefore throws.
- The shim registry is in-memory and local to the loaded module instance.
- `ServerInsertedHTMLContext` is an inert compatibility export and does not insert HTML.

## Testing Considerations

Tests and host integrations should cover both registry states:

1. No registered implementation, verifying browser fallback behavior.
2. Fully registered implementations, verifying delegation.
3. Partial registration, verifying fallback resolution for omitted exports.
4. Same-origin `push` and `replace`, including synthetic `popstate` updates.
5. Cross-origin and malformed navigation URLs.
6. Browser back and forward behavior.
7. Server-like execution where `window` is unavailable.
8. Cleanup of `popstate` listeners when components unmount.

When testing fallback URL behavior, assert both the URL mutation and the event-driven re-render. A URL may change correctly while a component still fails to update if the event path is not exercised.

## Relationship To The OpenFrame Frontend

The Embed Shims Next Navigation module is a low-level compatibility boundary in the OpenFrame Frontend Core library. It allows higher-level shared components to remain portable across the repository's application shells without importing Next.js directly into every reusable component.

The repository consumes this functionality from the `openframe-frontend-core` artifact. The implementation itself is maintained in the OpenFrame OSS Library, so changes to navigation semantics should be reviewed against both the library source and the host application's registration strategy.

## Source Reference

- [OpenFrame OSS Library `next-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/embed-shims/next-navigation.tsx)

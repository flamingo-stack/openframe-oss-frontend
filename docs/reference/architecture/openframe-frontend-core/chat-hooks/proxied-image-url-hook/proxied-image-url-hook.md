# Proxied Image Url Hook

The Proxied Image Url Hook is the React integration point for resolving image sources in OpenFrame chat experiences. It centralizes the decision to use an image directly or route it through the configured image proxy, while allowing an embedding host to override the resolution strategy.

The module is implemented in the OpenFrame Frontend Core library and is consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package. Its source is available in [use-proxied-image-url.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-proxied-image-url.ts).

## Purpose And Scope

The hook provides one consistent URL-resolution policy for avatars, logos, covers, and other chat-related images. It combines three inputs:

- A caller-provided host mapper, when the host application owns image resolution.
- The ambient chat runtime's image-proxy configuration.
- The image URL and the `directHttps` policy supplied by the component.

It returns a render-ready string. An absent URL becomes an empty string, enabling components to render a fallback such as initials instead of passing an invalid source to an image component.

The module does not fetch images, validate image content, perform authentication, or render UI. It only resolves the URL synchronously during React rendering.

## Module Location And Ownership

| Item | Value |
| --- | --- |
| Source repository | OpenFrame OSS Library |
| Source file | `openframe-frontend-core/src/components/chat/hooks/use-proxied-image-url.ts` |
| Consumed artifact | `@flamingo-stack/openframe-frontend-core` |
| Consumed version | `0.0.977` preview package URL |
| Runtime environment | Client-side React component |
| Main public API | `useProxiedImageUrl` |
| Supporting public type | `UseProxiedImageUrlOptions` |
| Pure utility used internally | `getProxiedImageUrl` |

## Architecture Overview

The hook sits between chat UI components and the image-proxy utility. The chat runtime supplies ambient endpoint configuration, while the embedding host can take precedence with a mapper passed directly to the hook.

```mermaid
flowchart LR
    Component["Chat Image Component"] --> Hook["useProxiedImageUrl"]
    Hook --> Override["Host proxyImageUrl mapper"]
    Hook --> Runtime["ChatRuntime context"]
    Runtime --> Endpoints["Image proxy prefix and skip domains"]
    Hook --> Utility["getProxiedImageUrl"]
    Utility --> Result["Resolved image URL"]
    Override --> Result
    Result --> Browser["Image renderer"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useProxiedImageUrl` | React-safe adapter that obtains runtime configuration and applies precedence rules. |
| `UseProxiedImageUrlOptions` | Describes the host override and HTTPS behavior controls. |
| `useChatRuntime` | Reads the ambient `ChatRuntime`; returns `null` when no provider is available. |
| `getProxiedImageUrl` | Pure URL transformation utility used when no host override is supplied. |
| Calling component | Calls the hook at component scope and chooses image or fallback rendering. |

## Public API

### `UseProxiedImageUrlOptions`

```typescript
export interface UseProxiedImageUrlOptions {
  proxyImageUrl?: (url: string) => string;
  directHttps?: boolean;
}
```

#### `proxyImageUrl`

An optional host-injected URL mapper. When present, it is called with the original URL and its return value is used immediately. This option takes precedence over the ambient runtime and the library's proxy utility.

Use this when the host application has its own image gateway, signing process, tenant routing, or URL policy.

#### `directHttps`

Controls whether HTTPS image URLs bypass the shared proxy. It defaults to `true` in the hook. Set it to `false` when an HTTPS image must be routed through the configured proxy.

This option does not make HTTP URLs direct. HTTP URLs remain eligible for proxying because the shared proxy is intended to support HTTP sources and hosts that reject cross-origin requests.

### `useProxiedImageUrl`

```typescript
export function useProxiedImageUrl(
  url: string | null | undefined,
  options?: UseProxiedImageUrlOptions,
): string;
```

The function always returns a string:

- `''` when `url` is `null`, `undefined`, or otherwise empty.
- The host mapper's result when `options.proxyImageUrl` is provided.
- Otherwise, the result of `getProxiedImageUrl`, falling back to the original URL if the utility returns `null`.

## Resolution Order

The effective policy is intentionally ordered so that the embedding host has the final say over runtime defaults.

```mermaid
flowchart TD
    Start["Input image URL"] --> Present{"URL present?"}
    Present -->|"No"| Empty["Return empty string"]
    Present -->|"Yes"| Host{"Host mapper provided?"}
    Host -->|"Yes"| Map["Call proxyImageUrl"]
    Map --> Resolved["Return mapped URL"]
    Host -->|"No"| Context["Read ChatRuntime"]
    Context --> Proxy["Pass proxy prefix and skip domains to utility"]
    Proxy --> Policy["Apply direct HTTPS policy and URL rules"]
    Policy --> ResolvedUtility["Return utility result or original URL"]
```

The order is:

1. Read the ambient chat runtime with `useChatRuntime`.
2. Return `''` for a missing URL.
3. Use `options.proxyImageUrl` when supplied.
4. Otherwise call `getProxiedImageUrl` with:
   - `runtime?.endpoints.imageProxyUrlPrefix` as `proxyPrefix`.
   - `runtime?.endpoints.imageProxySkipDomains` as `skipDomains`.
   - `options?.directHttps ?? true` as `directHttps`.
5. If the utility returns `null`, return the original URL. In normal operation, a non-empty input produces a non-null result.

## URL Transformation Rules

The underlying utility applies the following rules after host override selection:

| Input or condition | Result |
| --- | --- |
| Empty URL | The hook returns `''`. |
| Host mapper supplied | The mapper's result is returned without consulting the runtime proxy settings. |
| URL already contains the configured proxy prefix | The URL is returned unchanged. |
| Relative URL, `data:` URL, or `blob:` URL | The URL is returned unchanged. |
| HTTPS URL with `directHttps: true` | The URL is returned unchanged. |
| No proxy prefix configured | The URL is returned unchanged. |
| Host matches a configured skip domain | The URL is returned unchanged. |
| HTTP URL or forced HTTPS proxying with a configured proxy | The URL is encoded and appended to the proxy prefix as a `url` query parameter. |

The self-proxy check happens before the HTTPS bypass check. This prevents an already-proxied absolute HTTPS URL from being proxied again.

## Proxy Construction

When proxying is required, the pure utility constructs a URL equivalent to:

```text
{proxyPrefix}?url={percent-encoded-original-image-url}
```

The original URL is encoded with `encodeURIComponent`, so query strings and other URL delimiters remain part of the target value rather than becoming parameters of the proxy request.

```mermaid
sequenceDiagram
    participant Image as Image Component
    participant Hook as Proxied Image Url Hook
    participant Runtime as Chat Runtime
    participant Utility as Image Proxy Utility
    participant Proxy as Image Proxy

    Image->>Hook: Provide image URL and options
    Hook->>Runtime: Read runtime configuration
    Runtime-->>Hook: Return proxy prefix and skip domains
    Hook->>Utility: Resolve URL with policy
    Utility-->>Hook: Return direct or proxied URL
    Hook-->>Image: Return render-ready source
    Image->>Proxy: Request image when source is proxied
```

## Usage Pattern

Call the hook once at the top level of the component that owns the image. The returned value can then be used to choose between an image renderer and a fallback.

```tsx
'use client';

import { useProxiedImageUrl } from '@flamingo-stack/openframe-frontend-core';

interface AvatarProps {
  imageUrl?: string | null;
  name: string;
}

export function Avatar({ imageUrl, name }: AvatarProps) {
  const src = useProxiedImageUrl(imageUrl);

  if (!src) {
    return <span>{name.slice(0, 1).toUpperCase()}</span>;
  }

  return <img src={src} alt={`${name} avatar`} />;
}
```

### Host-Owned Resolution

A host can bypass the ambient runtime policy by supplying a mapper.

```tsx
const src = useProxiedImageUrl(imageUrl, {
  proxyImageUrl: (url) => tenantImageGateway.resolve(url),
});
```

The host mapper is responsible for returning a usable URL. The hook does not apply an additional proxy transformation to the mapper's result.

### Forcing HTTPS Through the Proxy

The default behavior returns HTTPS URLs directly. Set `directHttps` to `false` when the proxy must mediate the request.

```tsx
const src = useProxiedImageUrl(imageUrl, {
  directHttps: false,
});
```

## React Rules And Rendering Guidance

The hook uses `useChatRuntime`, so it must follow the Rules of Hooks:

- Call it at the top level of a React function component or another custom hook.
- Do not call it inside loops, conditions, callbacks, or event handlers.
- For a list of images, render a child component per row and call the hook in that child.
- Do not use it in server-only code or non-React code. Use the pure `getProxiedImageUrl` utility there, with explicit configuration.

The hook remains usable when no chat runtime provider is present. In that case, runtime-derived proxy settings are undefined, and the utility normally returns the original URL after applying the direct URL rules.

## Data And Dependency Flow

```mermaid
flowchart TD
    Input["URL and hook options"] --> Hook["useProxiedImageUrl"]
    Runtime["ChatRuntime context"] --> Hook
    Hook --> OverridePath["Host override path"]
    Hook --> UtilityPath["Shared utility path"]
    UtilityPath --> Prefix["imageProxyUrlPrefix"]
    UtilityPath --> Skip["imageProxySkipDomains"]
    UtilityPath --> Direct["directHttps policy"]
    OverridePath --> Output["Resolved source string"]
    UtilityPath --> Output
```

The hook does not maintain local state, issue asynchronous requests, or subscribe to image-loading events. Its output is derived from the current arguments and the current runtime context.

## Configuration Contract

The chat runtime is expected to expose endpoint configuration under `runtime.endpoints`:

- `imageProxyUrlPrefix`: the base URL used to proxy eligible images.
- `imageProxySkipDomains`: domains that should be loaded directly.

Because the hook accesses these values through optional chaining, missing runtime configuration is treated as an unconfigured proxy rather than an error. The host mapper remains the preferred extension point when runtime configuration is insufficient for an embedding environment.

## Security And Reliability Considerations

- Proxy targets are encoded as a query parameter, preventing the target image URL's query delimiters from being interpreted as proxy parameters.
- Already-proxied URLs are preserved to avoid recursive proxying.
- Skip-domain configuration can prevent unnecessary proxy traffic for trusted or compatible image hosts.
- Returning an empty string for absent input lets callers avoid rendering an invalid image source.
- The hook does not itself establish trust for remote domains. The proxy service and host application remain responsible for access control, outbound-request policy, and response validation.
- A host-provided mapper can override all shared behavior, so host implementations should preserve their own URL-safety and tenant-isolation requirements.

## Testing And Troubleshooting

When testing or diagnosing this module, cover the decision branches rather than only the common HTTPS case:

1. Missing, `null`, and `undefined` URLs return an empty string.
2. A host mapper wins over runtime configuration.
3. HTTPS URLs are direct by default.
4. HTTPS URLs are proxied when `directHttps` is `false`.
5. HTTP URLs are proxied when a prefix is configured.
6. Relative, `data:`, and `blob:` URLs remain unchanged.
7. Already-proxied URLs remain unchanged.
8. Skip-domain matches remain unchanged.
9. An absent runtime does not throw.
10. Query strings in source URLs are encoded as one proxy target value.

Common symptoms and likely causes:

| Symptom | Likely cause |
| --- | --- |
| An image is loaded directly when proxying was expected | `directHttps` was left at its default for an HTTPS source, a skip domain matched, or no proxy prefix was configured. |
| An image is proxied twice | The host mapper may be transforming an already-proxied URL, or its output does not preserve the configured proxy prefix. |
| The result is empty | The input URL is missing; render the component's fallback instead of passing the result to an image renderer. |
| Runtime settings appear ignored | `proxyImageUrl` is intentionally taking precedence over the ambient runtime. |
| A hook error appears in a list | The hook is being called inside a loop or conditional; move it into the component rendered for each image. |

## Related Library Boundary

The Proxied Image Url Hook is part of the OpenFrame OSS Library's chat hooks. This repository consumes that library as `@flamingo-stack/openframe-frontend-core`; the hook's implementation and the pure image-proxy utility therefore evolve in the library source rather than in this application's local module tree.

For non-React callers, use the library's pure `getProxiedImageUrl` utility with explicit options. For React chat components, use `useProxiedImageUrl` so host overrides and ambient runtime configuration follow the same policy.

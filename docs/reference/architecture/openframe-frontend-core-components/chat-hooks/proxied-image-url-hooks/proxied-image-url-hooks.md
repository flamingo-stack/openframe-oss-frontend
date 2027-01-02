# Proxied Image Url Hooks

The Proxied Image Url Hooks module provides the React hook used by OpenFrame chat components to resolve image sources consistently. It centralizes host-provided image mapping, ambient chat-runtime proxy configuration, HTTPS direct loading, skip-domain handling, and empty-image behavior for avatars, logos, covers, and other image content.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by this repository's `apps/web` application.

## Purpose And Scope

The module exposes one public option interface and one hook:

- `UseProxiedImageUrlOptions` describes host customization and HTTPS behavior.
- `useProxiedImageUrl` converts an optional image URL into a renderable source string.

The hook is the React-facing boundary for the pure `getProxiedImageUrl` utility. Components should call the hook instead of reading runtime proxy endpoints or constructing proxy URLs themselves. This keeps image behavior consistent across library components and host applications.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application:

[View the implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-proxied-image-url.ts)

The hook depends on the library's chat runtime context and image proxy utility. The runtime context supplies optional endpoint configuration, while the utility applies URL classification and proxying rules.

## Architecture Overview

The hook sits between image-rendering components and two configuration sources: a host-injected mapper and the ambient `ChatRuntime`. If neither source supplies a transformation, the original URL is returned.

```mermaid
flowchart LR
    Component["Chat image component"] --> Hook["useProxiedImageUrl"]
    Hook --> HostMapper["Host proxyImageUrl mapper"]
    Hook --> Runtime["ChatRuntime context"]
    Runtime --> RuntimeConfig["imageProxyUrlPrefix and imageProxySkipDomains"]
    Hook --> Utility["getProxiedImageUrl"]
    Utility --> Decision["URL and proxy policy"]
    Decision --> Result["Renderable image source"]
```

## Public API

### `UseProxiedImageUrlOptions`

The options object is optional. Its properties are:

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `proxyImageUrl` | `(url: string) => string` | Not set | A host-injected mapper. When present, it receives the URL and its result is returned immediately. |
| `directHttps` | `boolean` | `true` | Allows HTTPS images to load directly. Set to `false` when HTTPS images must pass through the configured proxy. HTTP images remain eligible for proxying. |

### `useProxiedImageUrl`

```typescript
useProxiedImageUrl(
  url: string | null | undefined,
  options?: UseProxiedImageUrlOptions,
): string
```

The return value is always a string:

- `''` when `url` is `null`, `undefined`, or otherwise empty.
- The host mapper's result when `proxyImageUrl` is supplied.
- A direct or proxied URL for all other non-empty inputs.

The hook calls `useChatRuntime` at the top level, satisfying React's rules of hooks. Consumers should call it at component scope, not inside loops, conditions, or utility functions.

## Resolution Precedence

Resolution follows a deliberate precedence order. The host mapper has complete ownership when supplied, so runtime configuration is not consulted for the final URL in that branch.

```mermaid
flowchart TD
    Start["Receive optional image URL"] --> HasUrl{{"URL present?"}}
    HasUrl -->|"No"| Empty["Return empty string"]
    HasUrl -->|"Yes"| HostMapper{{"Host mapper supplied?"}}
    HostMapper -->|"Yes"| Mapped["Return proxyImageUrl result"]
    HostMapper -->|"No"| RuntimeConfig["Read optional ChatRuntime proxy settings"]
    RuntimeConfig --> ProxyUtility["Call getProxiedImageUrl"]
    ProxyUtility --> UtilityResult{{"Utility returned a value?"}}
    UtilityResult -->|"Yes"| Proxied["Return resolved value"]
    UtilityResult -->|"No"| Original["Return original URL"]
```

In normal operation, the utility returns the original URL or a proxy URL for a non-empty input. The nullish fallback to `url` also protects the hook's string return contract if the utility returns `null`.

## URL Processing Rules

After the host mapper branch, the hook passes the following values to `getProxiedImageUrl`:

- `proxyPrefix`: `runtime?.endpoints.imageProxyUrlPrefix`
- `skipDomains`: `runtime?.endpoints.imageProxySkipDomains`
- `directHttps`: `options?.directHttps ?? true`

The utility then applies these rules:

1. An empty input is treated as absent.
2. If a proxy prefix is configured and the URL already contains that prefix, the URL is returned unchanged. This prevents double proxying, including for an absolute HTTPS proxy URL.
3. Relative URLs and `data:` or `blob:` URLs are returned unchanged because they are not absolute HTTP image origins.
4. When `directHttps` is enabled, HTTPS URLs are returned unchanged. HTTP URLs do not receive this exemption.
5. Without a proxy prefix, the original absolute URL is returned unchanged.
6. A host matching a configured skip domain is returned unchanged.
7. Remaining absolute URLs are encoded and appended to the proxy prefix as the `url` query parameter.

A proxied URL therefore has the conceptual form:

```text
<proxy prefix>?url=<URL-encoded original image URL>
```

The utility uses URL encoding for the original image URL, so query parameters and other reserved characters are preserved as data within the proxy request.

## Detailed Data Flow

```mermaid
sequenceDiagram
    participant Image as Image component
    participant Hook as Proxied image hook
    participant Context as Chat runtime context
    participant Utility as Image proxy utility
    Image->>Hook: Provide image URL and options
    Hook->>Context: Read ambient runtime
    Context-->>Hook: Return runtime or null
    alt Host mapper exists
        Hook-->>Image: Return mapper result
    else No host mapper
        Hook->>Utility: Resolve URL with runtime settings
        Utility-->>Hook: Return direct URL or proxy URL
        Hook-->>Image: Return resolved source
    end
```

## Runtime Integration

`useChatRuntime` returns either the current `ChatRuntime` object or `null`. The hook uses optional chaining when reading runtime endpoint configuration, which allows it to operate in an unconfigured or bare embedded environment.

The resulting integration modes are:

| Runtime state | Host mapper | Resulting behavior |
| --- | --- | --- |
| No runtime | Not supplied | Images are returned directly because no proxy prefix is available. |
| Runtime with proxy settings | Not supplied | The shared utility applies HTTPS, skip-domain, already-proxied, and proxy rules. |
| Any runtime state | Supplied | The host mapper controls the result and wins over ambient runtime settings. |

This design supports both the standard OpenFrame runtime and hosts that resolve image URLs through their own authentication or asset gateway.

## Component Usage Pattern

A component should resolve its source once at component scope and render a fallback when no URL exists:

```typescript
const src = useProxiedImageUrl(imageUrl, {
  directHttps: true,
});

return src ? renderImage(src) : renderInitials();
```

The example uses a placeholder renderer rather than prescribing a particular UI component. The important contract is that an empty result means there is no image source and the caller should select an alternate presentation.

For a host-owned image gateway, provide a mapper:

```typescript
const src = useProxiedImageUrl(imageUrl, {
  proxyImageUrl: url => hostImageGateway(url),
});
```

When `proxyImageUrl` is present, `directHttps`, runtime proxy prefixes, and runtime skip domains do not alter the result. The mapper is responsible for returning the final source string.

## Processing Examples

| Input or configuration | Result |
| --- | --- |
| `null` or `undefined` URL | `''` |
| Relative URL such as `/images/avatar.png` | The same relative URL |
| `data:` or `blob:` URL | The same URL |
| HTTPS URL with default `directHttps` | The same HTTPS URL |
| HTTPS URL with `directHttps: false` and no proxy prefix | The same HTTPS URL |
| HTTP URL with a configured proxy prefix | Proxy prefix plus encoded `url` parameter, unless skipped |
| URL matching `imageProxySkipDomains` | The original URL |
| URL already containing the configured proxy prefix | The original URL |
| Any non-empty URL with `proxyImageUrl` | The mapper's return value |

The HTTPS opt-out only affects whether HTTPS is eligible for proxying. It does not force proxying when no proxy prefix is configured, and it never causes HTTP URLs to bypass a configured proxy.

## Design Constraints

### React Hook Rules

`useProxiedImageUrl` calls `useChatRuntime` unconditionally before evaluating the URL. It must therefore be called from a React function component or another hook and at a stable call position. For a list, render one child component per image and call the hook in that child rather than iterating over URLs with conditional hook calls.

### Host Ownership

The host mapper is intentionally checked before ambient runtime configuration. This allows an embedding host to apply authentication, signing, tenant routing, or another image policy without competing with the library's default runtime.

### No Runtime Fallback Proxy

A missing runtime does not produce a guessed proxy endpoint. The hook returns the original URL, which keeps bare embeds functional and avoids inventing network routes.

### Pure Utility Boundary

Server-side code, non-React code, and callers that already have explicit proxy settings should use the pure `getProxiedImageUrl` utility rather than this hook. The hook exists to combine React runtime context with that utility for component rendering.

## Failure Handling And Fallbacks

The hook does not fetch images, validate response status, or retry failed requests. Its responsibilities end after selecting a source string. Network failures, authorization failures, broken image rendering, and visual fallbacks remain the responsibility of the consuming component or a higher-level image component.

The only local absence handling is the empty-string result for a missing input. This makes it possible for a caller to choose initials, a placeholder, or another fallback without attempting to render an invalid source.

## Maintenance Guidance

When changing this module, preserve the following invariants:

- Keep host-provided `proxyImageUrl` precedence over ambient runtime settings.
- Keep missing URLs mapped to `''`.
- Keep the default `directHttps` behavior as direct loading.
- Do not construct proxy URLs independently in individual components.
- Keep already-proxied URLs from being proxied a second time.
- Keep relative, `data:`, and `blob:` sources unchanged.
- Keep pure URL processing in `getProxiedImageUrl` so React and non-React callers share the same policy.

These invariants ensure that avatars, logos, covers, and other chat imagery behave consistently across the library and its host applications.

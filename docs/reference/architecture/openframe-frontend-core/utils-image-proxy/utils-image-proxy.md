# Utils Image Proxy

The Utils Image Proxy module provides pure, runtime-configurable helpers for deciding whether an external image should be loaded directly or through an image proxy. It also supplies small presentation utilities for SVG detection, image-optimizer bypass decisions, and responsive image sizing.

The module is implemented by the shared `@flamingo-stack/openframe-frontend-core` library and is consumed by applications such as `apps/web`. The application supplies the proxy prefix and any domain-specific bypass configuration; the utility itself does not read environment variables or perform network requests.

## Purpose and Scope

The Utils Image Proxy module addresses four related concerns:

- Building a proxied URL without double-wrapping URLs that are already proxied.
- Allowing relative, data, blob, direct HTTPS, and configured skip-domain URLs to bypass proxying.
- Identifying likely SVG resources for direct delivery.
- Deciding when an image should bypass the host framework's image optimizer.
- Providing a stable responsive `sizes` attribute for image elements.

The module is deliberately side-effect free. All decisions are synchronous and deterministic for the same input values.

## Architecture Overview

The module sits between application-specific runtime configuration and image-rendering components. Runtime code provides the proxy endpoint and policy, while image consumers use the resulting URL and optimizer decision.

```mermaid
flowchart LR
    Runtime["Application Runtime"] --> Config["Proxy Configuration"]
    Config --> Resolver["getProxiedImageUrl"]
    Image["Image Consumer"] --> Resolver
    Resolver --> Result["Direct URL or Proxied URL"]
    Image --> Policy["skipsImageOptimizer"]
    Policy --> Optimizer["Image Optimizer Decision"]
    Resolver --> HostMatch["hostMatches"]
```

The shared library is the source of the implementation:

- [image-proxy.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/image-proxy.ts)

## Public Components

| Component | Role |
| --- | --- |
| `GetProxiedImageUrlOptions` | Configuration accepted by `getProxiedImageUrl`. |
| `getProxiedImageUrl` | Resolves an image URL to its direct or proxied form. |
| `shouldProxyImage` | Performs a lightweight check for whether an absolute URL is a proxy candidate. |
| `urlPathLooksLikeSvg` | Detects an SVG-looking URL path. |
| `generateImageSizes` | Returns the module's responsive `sizes` policy. |
| `skipsImageOptimizer` | Identifies URLs that should bypass image optimization. |

## Runtime Configuration

`GetProxiedImageUrlOptions` contains three optional fields:

| Field | Meaning | Default |
| --- | --- | --- |
| `proxyPrefix` | Proxy URL prefix that receives the encoded image URL as the `url` query parameter. | Unset; URLs remain unchanged. |
| `skipDomains` | Hostnames that should be loaded directly. Matching is against the parsed URL host and includes exact or subdomain matches. | `[]` |
| `directHttps` | Loads HTTPS image URLs directly rather than through the proxy. HTTP URLs remain eligible for proxying. | `false` |

The proxy prefix is expected to represent the endpoint before its query string. For example, a prefix such as `/api/image-proxy` produces a URL shaped like `/api/image-proxy?url=<encoded-image-url>`.

The application owns this configuration because different hosts and embedded deployments can expose different proxy routes or trusted domains. The shared utility does not assume a fixed endpoint or a fixed platform domain.

## URL Resolution

### `getProxiedImageUrl`

`getProxiedImageUrl(imageUrl, options)` returns either a string or `null`.

- A null, empty, or otherwise falsy input returns `null`.
- An already-proxied URL is returned unchanged when it contains the configured `proxyPrefix`.
- Relative URLs and non-HTTP schemes, including data and blob URLs, are returned unchanged.
- HTTPS URLs can bypass the proxy when `directHttps` is enabled.
- If no `proxyPrefix` is configured, absolute URLs are returned unchanged.
- URLs whose parsed host matches an entry in `skipDomains` are returned unchanged.
- All remaining HTTP and HTTPS URLs are encoded and appended to the proxy prefix.

The self-skip check occurs before the HTTP and HTTPS scheme check. This allows an absolute proxy URL to remain unchanged even when the proxy endpoint itself uses HTTPS.

### Resolution Order

The order of checks is significant because it prevents double wrapping and preserves explicit opt-outs.

```mermaid
flowchart TD
    Start["Input image URL"] --> Present{"URL present?"}
    Present -->|"No"| Null["Return null"]
    Present -->|"Yes"| Self["Contains proxy prefix?"]
    Self -->|"Yes"| Original["Return unchanged"]
    Self -->|"No"| Scheme["HTTP or HTTPS URL?"]
    Scheme -->|"No"| Relative["Return unchanged"]
    Scheme -->|"Yes"| Direct["Direct HTTPS enabled for HTTPS URL?"]
    Direct -->|"Yes"| Original
    Direct -->|"No"| Prefix["Proxy prefix configured?"]
    Prefix -->|"No"| Original
    Prefix -->|"Yes"| Domain["Skip-domain host match?"]
    Domain -->|"Yes"| Original
    Domain -->|"No"| Encode["Encode URL and append to proxy prefix"]
    Encode --> Proxied["Return proxied URL"]
```

### Encoding and Host Matching

The original image URL is passed to `encodeURIComponent` before it is appended to the proxy URL. This keeps the source URL as one query-parameter value, including its own query string and fragment characters.

Skip-domain matching uses the URL's parsed `host`, which includes a non-default port. As a result, a configured `host:port` entry can match that port. A domain-like string appearing in a path or query value does not qualify as a host match.

The implementation delegates exact and subdomain matching to the shared `hostMatches` helper from the library's social-platform utilities.

## Proxy Eligibility

### `shouldProxyImage`

`shouldProxyImage(imageUrl, proxyPrefix)` is a deliberately simpler predicate than `getProxiedImageUrl`. It returns `true` when:

- The input is non-null and non-empty.
- The URL starts with `http://` or `https://`.
- The URL does not already contain the supplied proxy prefix.

It returns `false` for relative URLs, non-HTTP schemes, missing URLs, and URLs already containing the prefix.

This helper does not evaluate `skipDomains` or `directHttps`. Consumers that need the complete runtime policy should use `getProxiedImageUrl` as the source of truth rather than treating `shouldProxyImage` as a complete resolution decision.

## SVG Detection

### `urlPathLooksLikeSvg`

`urlPathLooksLikeSvg(imageUrl)` checks whether the URL path ends in `.svg`, case-insensitively.

The function first attempts to parse the URL with the platform `URL` constructor and tests the parsed pathname. If parsing fails, it falls back to a string heuristic that recognizes `.svg` before a query string, fragment, or end of input.

This makes the helper useful for both absolute URLs and malformed or partial URL-like values. It is a heuristic, not a MIME-type verification step: it does not fetch the resource and does not inspect response headers.

A common policy is to proxy raster images while serving SVGs directly when a particular proxy or upstream CDN does not handle SVG content types reliably.

## Image Optimizer Bypass

### `skipsImageOptimizer`

`skipsImageOptimizer(url)` returns `true` when the image should be delivered as-is to the browser rather than passed through the host image optimizer.

It bypasses optimization for:

1. SVG-looking URLs, as detected by `urlPathLooksLikeSvg`.
2. URLs hosted at `googleusercontent.com`.
3. URLs hosted on a subdomain of `googleusercontent.com`.

Protocol-relative URLs beginning with `//` are interpreted as HTTPS for hostname inspection. Invalid or missing URLs return `false`, except that a valid SVG-looking URL can still be recognized by the SVG helper's fallback logic before hostname parsing.

The Google-hosted exception reflects the module's stated rendering policy: the optimizer may refuse to fetch Google-hosted avatars, while Google already serves the requested avatar size. SVGs are also not useful candidates for raster resizing.

This helper is independent of proxy selection. An image may be directly loaded because it skips the optimizer, while proxy selection remains a separate decision.

## Responsive Image Sizing

### `generateImageSizes`

`generateImageSizes(url)` returns the same responsive policy for every input. The URL parameter is retained for API compatibility but is not currently inspected.

The returned value is:

```text
(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw
```

The policy communicates that an image occupies the full viewport width on small screens, half the viewport width at medium sizes, and approximately one third of the viewport width on larger screens. It is suitable for an `<img>` or framework image component's `sizes` attribute.

## Component Interaction

A typical image-rendering path uses the resolver for the source URL, the optimizer helper for framework-specific behavior, and the sizing helper for responsive layout metadata.

```mermaid
sequenceDiagram
    participant Consumer as Image Consumer
    participant Runtime as Runtime Config
    participant Resolver as Image Proxy Utility
    participant Host as Host Matcher
    participant Optimizer as Image Optimizer
    Consumer->>Runtime: Read proxy prefix and policy
    Consumer->>Resolver: Resolve source URL with options
    Resolver->>Host: Check parsed host against skip domains
    Host-->>Resolver: Match or no match
    Resolver-->>Consumer: Direct or encoded proxy URL
    Consumer->>Optimizer: Evaluate optimizer bypass
    Optimizer-->>Consumer: Optimize or serve unchanged
    Consumer->>Consumer: Apply responsive sizes policy
```

## Behavioral Matrix

| Input or option | Result from `getProxiedImageUrl` |
| --- | --- |
| `null` or empty input | `null` |
| Relative path such as `/logo.svg` | Returned unchanged |
| Data or blob URL | Returned unchanged |
| Absolute URL with no proxy prefix | Returned unchanged |
| URL containing the proxy prefix | Returned unchanged |
| HTTPS URL with `directHttps: true` | Returned unchanged |
| URL matching a configured skip domain | Returned unchanged |
| HTTP or HTTPS URL meeting none of the above conditions | Proxy prefix plus encoded `url` parameter |

The matrix describes URL resolution only. Whether the browser's image optimizer is bypassed is controlled separately by `skipsImageOptimizer`.

## Integration Guidance

### Configure at the Runtime Boundary

Pass deployment-specific values from the application's runtime layer. Do not hardcode an application route or organization domain inside shared consumers. This preserves compatibility with embedded applications and alternate platform hosts.

### Avoid Double Proxying

Always pass the same proxy prefix to the resolver that the application uses to construct its proxy endpoint. The resolver's self-skip behavior depends on finding that prefix in the input URL.

### Use Complete Resolution for Rendering

Use `getProxiedImageUrl` when producing the final source value. Use `shouldProxyImage` only when a lightweight eligibility check is specifically needed, because it does not account for skip domains or the direct HTTPS option.

### Treat SVG Detection as a Policy Signal

`urlPathLooksLikeSvg` identifies likely SVG paths; it does not verify resource content. If the application uses it to enable direct HTTPS delivery, keep that behavior explicit in the caller's policy.

### Keep Optimizer and Proxy Policies Separate

Proxying controls how the browser reaches an origin. Optimizer bypass controls whether the host image component fetches or transforms the image. Evaluate both independently, especially for SVGs and Google-hosted avatars.

## Error and Edge-Case Behavior

- URL parsing failures do not throw from the public helpers described here.
- Invalid URL values can still pass through unchanged when they are relative or non-HTTP strings.
- `getProxiedImageUrl` treats only strings beginning exactly with `http://` or `https://` as absolute proxy candidates.
- URL substring detection for an existing proxy prefix is intentionally simple. A prefix appearing anywhere in the image URL causes self-skip.
- `urlPathLooksLikeSvg` can classify a URL based on its textual suffix when parsing is unavailable.
- `skipsImageOptimizer` returns `false` for missing, invalid, or non-SVG URLs that cannot be parsed for hostname inspection.

## Testing Considerations

Tests for this module should cover decision ordering rather than only happy-path proxy construction. In particular, verify:

- Null and empty input handling.
- Relative, data, and blob URL pass-through.
- HTTP and HTTPS proxying with URL encoding.
- Self-skip for both relative and absolute proxy URLs.
- Direct HTTPS behavior without accidentally bypassing HTTP proxying.
- Exact, subdomain, and port-aware skip-domain matching.
- Invalid URL fallback behavior for SVG detection.
- SVG, Google-hosted, subdomain, protocol-relative, and invalid URLs in optimizer decisions.
- The stable responsive value returned by `generateImageSizes`.

## Module Boundaries

The Utils Image Proxy module does not own:

- Authentication or authorization for the proxy endpoint.
- Fetching, caching, content-type validation, or image transformation.
- Runtime endpoint discovery.
- Framework-specific image component rendering.
- Verification that a URL actually contains image data.

Those responsibilities remain with the application runtime, proxy service, browser, or image-rendering framework. The module's role is to provide predictable URL and policy decisions that those layers can consume.

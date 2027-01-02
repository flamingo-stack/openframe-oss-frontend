# Image Proxy

The Image Proxy module is a pure TypeScript utility from the OpenFrame Frontend Core library. It resolves external image URLs into proxy URLs when appropriate, preserves URLs that should remain direct, identifies SVG paths, provides a responsive image `sizes` value, and identifies Google-hosted avatars that should bypass an image optimizer.

The module has no side effects and does not read environment variables. Applications supply proxy configuration at runtime, typically through their chat or application runtime endpoint configuration.

## Source And Ownership

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository's web application.

- [Image Proxy source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/image-proxy.ts)
- Package: `@flamingo-stack/openframe-frontend-core`
- Responsibility: deterministic image URL resolution and image-rendering policy helpers

## Responsibilities

Image Proxy centralizes several decisions that would otherwise be duplicated across image-bearing UI components:

1. Decide whether an absolute HTTP or HTTPS image URL should be proxied.
2. Avoid wrapping a URL more than once when it already contains the configured proxy prefix.
3. Preserve relative, data, and blob URLs.
4. Bypass the proxy for configured domains.
5. Optionally load HTTPS images directly while continuing to proxy HTTP images.
6. Detect SVG paths for callers that need an SVG-specific direct-loading policy.
7. Generate a shared responsive `sizes` attribute.
8. Bypass the host image optimizer for Google-hosted avatar URLs.

## Architecture Overview

The module is intentionally small. `getProxiedImageUrl` is the main resolver, while the other helpers support policy checks or image-rendering integration. The resolver delegates host matching to the library's `social-platforms` utility.

```mermaid
flowchart TD
    Caller["UI component or hook"] --> Resolver["getProxiedImageUrl"]
    Config["Runtime proxy configuration"] --> Resolver
    Resolver --> HostParse["Parse URL host"]
    Resolver --> HostMatch["hostMatches skip-domain check"]
    Resolver --> Result["Original URL or encoded proxy URL"]
    SvgCheck["urlPathLooksLikeSvg"] --> SvgPolicy["Optional SVG direct-load policy"]
    OptimizerCheck["skipsImageOptimizer"] --> ImageRender["Image rendering policy"]
    Sizes["generateImageSizes"] --> ImageRender
```

## Runtime Configuration

`GetProxiedImageUrlOptions` is the configuration contract for the main resolver.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `proxyPrefix` | `string \| undefined` | Unset | Proxy URL prefix. The resolver appends `?url=` and an encoded source URL. |
| `skipDomains` | `string[] \| undefined` | `[]` | Hosts that bypass proxying. A configured host matches itself and its subdomains through `hostMatches`. A `host:port` entry includes the port in the match. |
| `directHttps` | `boolean \| undefined` | `false` | Returns HTTPS URLs directly. HTTP URLs remain eligible for proxying. |

The proxy prefix is application-specific. The library does not hardcode the hub's former `/api/image-proxy` route, so embedded applications can provide their own prefix. When no prefix is supplied, the original URL is returned unchanged.

## Public API

### GetProxiedImageUrlOptions

`GetProxiedImageUrlOptions` describes the runtime inputs accepted by `getProxiedImageUrl`.

### getProxiedImageUrl

```typescript
getProxiedImageUrl(
  imageUrl: string | null,
  options?: GetProxiedImageUrlOptions,
): string | null
```

The function returns `null` for a null or empty input. For a non-empty input, it returns either the original URL or a proxy URL.

The output format for a proxied image is:

```text
<proxyPrefix>?url=<encodeURIComponent(imageUrl)>
```

### shouldProxyImage

```typescript
shouldProxyImage(imageUrl: string | null, proxyPrefix?: string): boolean
```

This is a lightweight eligibility check. It returns `true` only for absolute HTTP or HTTPS URLs that do not already contain the configured proxy prefix. It does not apply `skipDomains` or `directHttps`, so callers that need the complete resolution policy should use `getProxiedImageUrl`.

### urlPathLooksLikeSvg

```typescript
urlPathLooksLikeSvg(imageUrl: string): boolean
```

This helper checks whether the URL path ends in `.svg`, case-insensitively. It first uses the parsed URL pathname and falls back to a string pattern when parsing fails. The fallback recognizes `.svg` before a query string or fragment.

### generateImageSizes

```typescript
generateImageSizes(_url: string): string
```

The URL argument is retained for compatibility but is not used. The function always returns:

```text
(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw
```

This value describes a full-width mobile image, a half-width medium viewport image, and a one-third-width larger viewport image.

### skipsImageOptimizer

```typescript
skipsImageOptimizer(url: string | null | undefined): boolean
```

The function returns `true` for `googleusercontent.com` and any subdomain beneath it. It accepts protocol-relative URLs by assuming HTTPS during parsing. Invalid, missing, or unrelated URLs return `false`.

## Proxy Resolution Flow

`getProxiedImageUrl` evaluates conditions in a deliberate order. The self-skip check occurs before the protocol gate so an already-proxied absolute URL is not wrapped again.

```mermaid
flowchart TD
    Start["Receive image URL"] --> Present{{"URL present?"}}
    Present -->|"No"| NullResult["Return null"]
    Present -->|"Yes"| AlreadyProxy{{"Contains proxy prefix?"}}
    AlreadyProxy -->|"Yes"| OriginalResult["Return original URL"]
    AlreadyProxy -->|"No"| Absolute{{"Starts with HTTP or HTTPS?"}}
    Absolute -->|"No"| PassThrough["Return original URL"]
    Absolute -->|"Yes"| DirectHttps{{"directHttps and HTTPS?"}}
    DirectHttps -->|"Yes"| OriginalResult
    DirectHttps -->|"No"| Prefix{{"Proxy prefix configured?"}}
    Prefix -->|"No"| OriginalResult
    Prefix -->|"Yes"| Host["Parse URL host"]
    Host --> SkipDomain{{"Host matches skipDomains?"}}
    SkipDomain -->|"Yes"| OriginalResult
    SkipDomain -->|"No"| Encode["Encode source URL"]
    Encode --> ProxyResult["Return proxyPrefix plus encoded URL"]
```

### Resolution Rules

The resolver applies these rules:

1. **Empty input:** A null or empty URL returns `null`.
2. **Self-skip:** If `imageUrl` contains `proxyPrefix`, it is returned unchanged. This prevents double wrapping.
3. **Relative and non-HTTP URLs:** URLs that do not start with `http://` or `https://` pass through. This includes relative, `data:`, and `blob:` URLs.
4. **Direct HTTPS:** When `directHttps` is enabled, HTTPS URLs pass through. HTTP URLs do not receive this exemption.
5. **Missing proxy configuration:** Without `proxyPrefix`, an absolute URL passes through unchanged.
6. **Configured skip domains:** The URL host is compared against `skipDomains`. A match passes through unchanged.
7. **Proxying:** All remaining absolute HTTP or HTTPS URLs become proxy URLs with the source URL encoded using `encodeURIComponent`.

## Host Matching And URL Safety

The module parses the URL's `host`, which includes a non-default port. It then passes that host and each configured skip-domain entry to `hostMatches` from the library's social-platforms utility.

This means a domain appearing in a path, query string, or fragment does not count as a host match. Matching is based on the actual parsed host and supports the documented exact-host or subdomain behavior. If the source cannot be parsed, no skip-domain match is produced and the URL remains eligible for proxying when it otherwise meets the resolver rules.

The self-skip test uses a string containment check rather than URL parsing. This is intentional: an absolute proxy URL containing the configured prefix is recognized before the HTTP or HTTPS gate.

## SVG Handling

`urlPathLooksLikeSvg` is separate from `getProxiedImageUrl`. It does not proxy or rewrite a URL. Instead, it gives callers a narrow heuristic for choosing a direct-loading policy when SVG responses are incompatible with the proxy.

A common policy is:

```mermaid
flowchart LR
    ImageUrl["Image URL"] --> SvgTest["urlPathLooksLikeSvg"]
    SvgTest -->|"SVG"| Direct["Use direct HTTPS policy"]
    SvgTest -->|"Raster or unknown"| Proxy["Keep proxy policy"]
```

The helper uses the parsed pathname when possible, so a query string does not prevent a normal `.svg` path from matching. For malformed URLs, it falls back to a `.svg` suffix check that allows a query string or fragment after the extension.

## Image Optimizer Policy

`skipsImageOptimizer` is independent of proxy resolution. It answers a different question: whether the host image optimizer should serve the source as-is.

The policy has one rule:

- Return `true` for `googleusercontent.com` or any subdomain of `googleusercontent.com`.
- Return `false` for all other hosts, missing values, and invalid URLs.

The helper normalizes the hostname to lowercase and converts protocol-relative URLs such as `//lh3.googleusercontent.com/...` to an HTTPS URL before parsing. This supports Google-hosted avatar URLs that already request an appropriate size and may reject optimizer fetches.

```mermaid
flowchart TD
    Avatar["Image URL"] --> Normalize["Normalize protocol-relative URL and hostname"]
    Normalize --> GoogleHost{{"googleusercontent.com or subdomain?"}}
    GoogleHost -->|"Yes"| Unoptimized["Skip image optimizer"]
    GoogleHost -->|"No"| Optimized["Use normal optimizer policy"]
    Normalize --> Invalid["Parse failure"]
    Invalid --> Optimized
```

## Responsive Image Sizing

`generateImageSizes` supplies a fixed responsive layout policy:

| Viewport condition | Declared image width |
| --- | --- |
| Up to 768 pixels | `100vw` |
| Up to 1200 pixels | `50vw` |
| Above 1200 pixels | `33vw` |

Because the input URL is unused, the function is deterministic for every URL. Its URL parameter exists for compatibility with the earlier stub and allows existing call sites to retain the same invocation shape.

## Component Interaction

The following flow shows how a typical image-rendering caller can combine the helpers. The exact UI component is outside this module; Image Proxy supplies the decisions and values.

```mermaid
sequenceDiagram
    participant Caller as Image caller
    participant Proxy as Image Proxy
    participant Host as Host matcher
    participant Browser as Browser or image loader
    Caller->>Proxy: getProxiedImageUrl(source, options)
    Proxy->>Proxy: Check empty, self-skip, protocol, and HTTPS policy
    Proxy->>Host: Match parsed host against skipDomains
    Host-->>Proxy: Match or no match
    Proxy-->>Caller: Original URL or encoded proxy URL
    Caller->>Proxy: generateImageSizes(source)
    Proxy-->>Caller: Responsive sizes string
    Caller->>Proxy: skipsImageOptimizer(source)
    Proxy-->>Caller: Optimizer bypass decision
    Caller->>Browser: Load resolved URL with image policy
```

## Examples

### Proxy An External HTTP URL

```typescript
const resolved = getProxiedImageUrl('http://cdn.example.test/photo.jpg', {
  proxyPrefix: '/api/image-proxy',
});

// /api/image-proxy?url=http%3A%2F%2Fcdn.example.test%2Fphoto.jpg
```

### Preserve A Relative URL

```typescript
const resolved = getProxiedImageUrl('/images/logo.png', {
  proxyPrefix: '/api/image-proxy',
});

// /images/logo.png
```

### Bypass A Configured Domain

```typescript
const resolved = getProxiedImageUrl('https://cdn.example.test/photo.jpg', {
  proxyPrefix: '/api/image-proxy',
  skipDomains: ['example.test'],
});

// https://cdn.example.test/photo.jpg
```

### Load HTTPS Directly

```typescript
const resolved = getProxiedImageUrl('https://cdn.example.test/photo.jpg', {
  proxyPrefix: '/api/image-proxy',
  directHttps: true,
});

// https://cdn.example.test/photo.jpg
```

### Avoid Double Wrapping

```typescript
const resolved = getProxiedImageUrl('/api/image-proxy?url=https%3A%2F%2Fcdn.example.test%2Fphoto.jpg', {
  proxyPrefix: '/api/image-proxy',
});

// The original proxy URL is returned unchanged.
```

### Apply The Rendering Helpers

```typescript
const source = 'https://lh3.googleusercontent.com/a/avatar=s96-c';
const url = getProxiedImageUrl(source, {
  proxyPrefix: '/api/image-proxy',
});
const sizes = generateImageSizes(source);
const unoptimized = skipsImageOptimizer(source);

// url: /api/image-proxy?url=...
// sizes: (max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw
// unoptimized: true
```

## Testing And Maintenance Considerations

When changing this module, preserve the distinctions between the helpers:

- Test null and empty inputs separately from relative URLs.
- Verify that already-proxied URLs are not wrapped again.
- Verify that `directHttps` affects HTTPS only, not HTTP.
- Test exact skip domains, subdomains, and `host:port` entries.
- Confirm that a domain appearing outside the URL host does not bypass the proxy.
- Test malformed URLs because `urlPathLooksLikeSvg` and host parsing have explicit fallbacks.
- Test protocol-relative Google avatar URLs with `skipsImageOptimizer`.
- Keep `generateImageSizes` deterministic unless the compatibility contract changes.

## Operational Boundaries

Image Proxy does not perform network requests, validate that a remote resource is actually an image, fetch image bytes, inspect response headers, or resize content. The configured proxy endpoint and the browser or image framework remain responsible for those operations. The module only constructs URLs and returns deterministic policy decisions.

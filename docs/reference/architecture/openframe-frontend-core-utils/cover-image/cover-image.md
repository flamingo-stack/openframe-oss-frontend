# Cover Image

The Cover Image module builds the canonical URL for a generated record cover when a record does not provide its own picture. It is a small, pure utility from the OpenFrame Frontend Core library, consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/cover-image.ts).

## Purpose And Responsibilities

The Cover Image module centralizes construction of generated cover-image addresses so that cards and pages do not assemble image URLs independently. Its responsibilities are deliberately limited to URL construction:

- Select the generated-images folder from host-provided endpoints, a sibling image-proxy route, or the hub default.
- Select a wide or square cover asset.
- Encode the required title and optional site and domain metadata as query parameters.
- Return the same result in browser and server contexts because the builder is pure and has no network or browser dependencies.

The module does not fetch images, determine branding, render an image element, or define fallback behavior. The generated image service supplies the logo, name, and colors. Consumers handle an image-load failure, typically through their own image error behavior.

## Architecture Overview

The module sits at the boundary between application runtime configuration and generated-image URL construction. The host may explicitly provide the generated-images folder. If it does not, the utility derives that folder from the configured image-proxy prefix.

```mermaid
flowchart LR
    HostConfig["Host endpoint configuration"] --> Resolver["imagesFolder resolution"]
    Resolver --> Builder["buildCoverImageUrl"]
    RecordData["Title, site, domain, aspect"] --> Builder
    Builder --> CoverUrl["Generated cover-image URL"]
    CoverUrl --> Consumer["Card or page image consumer"]
    Consumer --> Fallback["Consumer-owned load fallback"]
```

## Core Components

### Cover Image Endpoints

`CoverImageEndpoints` is the endpoint slice required by the builder:

| Field | Type | Meaning |
| --- | --- | --- |
| `imagesUrl` | `string` or omitted | Explicit folder for generated images. The implementation expects the configured value to have no trailing slash. |
| `imageProxyUrlPrefix` | `string` or omitted | Image-proxy URL used as a fallback source for deriving the generated-images folder. |

The endpoints object itself may be `null` or `undefined` when passed to `buildCoverImageUrl`.

### Build Cover Image Options

`BuildCoverImageOptions` controls the metadata included in the generated-image request:

| Field | Type | Default | Behavior |
| --- | --- | --- | --- |
| `site` | `string` or omitted | Not included | Adds the name shown on the cover when it is not the site's own name. Empty strings are skipped. |
| `domain` | `string`, `null`, or omitted | Not included | Adds the host whose logo and color should be used. Falsy values are skipped. |
| `aspect` | `wide` or `square` | `wide` | Selects `cover.png` or `cover-square.png`. |

### Build Cover Image URL

`buildCoverImageUrl(endpoints, title, options)` returns a URL string. It creates a `URLSearchParams` instance with the title first, then conditionally adds `site` and `domain`. Consequently, reserved characters and spaces in metadata are percent-encoded by the platform URL implementation.

The asset mapping is:

| Aspect | Asset | Intended slot |
| --- | --- | --- |
| `wide` | `cover.png` | Wide cover, documented by the source as 1200 by 630 pixels |
| `square` | `cover-square.png` | Small square cover, documented by the source as 1024 by 1024 pixels |

## Image Folder Resolution

The private `imagesFolder` helper applies a strict precedence order:

1. Return `endpoints.imagesUrl` when it is present and truthy.
2. Otherwise inspect `endpoints.imageProxyUrlPrefix`. If it ends in `/image-proxy`, `/image-proxy?…`, `/image-proxy/…`, or the equivalent route with an optional `/api` prefix, replace that route and everything after it with `/images`.
3. Otherwise use `/images`.

This allows a host to state the canonical folder directly while still supporting deployments where the generated-images folder is colocated with an image-proxy API. A proxy string that does not match the recognized route is not transformed.

```mermaid
flowchart TD
    Start["Start with endpoint configuration"] --> Explicit{{"imagesUrl provided?"}}
    Explicit -->|"Yes"| UseExplicit["Use imagesUrl"]
    Explicit -->|"No"| Proxy{{"imageProxyUrlPrefix matches image-proxy route?"}}
    Proxy -->|"Yes"| Derive["Replace proxy route with /images"]
    Proxy -->|"No"| Default["Use /images"]
    UseExplicit --> Join["Append selected cover asset and query string"]
    Derive --> Join
    Default --> Join
```

The recognized route is represented by the module's `IMAGE_PROXY_ROUTE` regular expression. It accepts both `/image-proxy` and `/api/image-proxy` forms and preserves neither the proxy suffix nor its query string when deriving the images folder.

## URL Construction Flow

The builder always starts with the required `title` query parameter. Optional values are included only when truthy:

```mermaid
sequenceDiagram
    participant Consumer as "Card or page"
    participant Builder as "buildCoverImageUrl"
    participant Folder as "imagesFolder"
    Consumer->>Builder: "Pass endpoints, title, and options"
    Builder->>Folder: "Resolve generated-images folder"
    Folder-->>Builder: "Return folder path"
    Builder->>Builder: "Select cover asset and encode parameters"
    Builder-->>Consumer: "Return generated cover URL"
```

For example, the following call requests a wide cover and includes a site and domain:

```typescript
const url = buildCoverImageUrl(
  { imagesUrl: 'https://hub.example.com/images' },
  'Quarterly security review',
  {
    site: 'Example News',
    domain: 'news.example.com',
  },
);
```

The resulting shape is equivalent to:

```text
https://hub.example.com/images/cover.png?title=Quarterly+security+review&site=Example+News&domain=news.example.com
```

The exact encoding is produced by `URLSearchParams`; consumers should treat the returned value as opaque rather than reconstructing it manually.

## Example Variants

### Explicit Wide Cover

```typescript
buildCoverImageUrl(
  { imagesUrl: 'https://hub.example.com/images' },
  'OpenFrame overview',
);
```

This selects `cover.png` and includes only `title`.

### Square Cover Derived From The Image Proxy

```typescript
buildCoverImageUrl(
  { imageProxyUrlPrefix: 'https://hub.example.com/content/api/image-proxy' },
  'OpenFrame overview',
  { aspect: 'square' },
);
```

The proxy route is replaced with `/images`, and the selected asset is `cover-square.png`.

### Default Hub Path

```typescript
buildCoverImageUrl(undefined, 'OpenFrame overview');
```

With no endpoint configuration, the URL begins with `/images/cover.png`.

### External Site Branding

```typescript
buildCoverImageUrl(
  { imagesUrl: 'https://hub.example.com/images' },
  'A partner article',
  {
    site: 'Partner News',
    domain: 'news.example.com',
  },
);
```

The site and domain are request metadata. The Cover Image module does not resolve the domain, fetch its logo, or choose its colors; those decisions belong to the service that generates the image.

## Integration Contract

Consumers should follow these integration rules:

- Pass the runtime endpoint configuration available to the host rather than hard-coding an image folder.
- Pass the record title exactly as the cover service should receive it; URL encoding is handled by the builder.
- Use `aspect: 'square'` only for a square presentation slot. The default is wide.
- Provide `site` and `domain` only when the cover represents an external or otherwise non-default site identity.
- Render or request the returned URL without appending a second query string or manually changing the asset name.
- Keep image-load fallback behavior in the consuming card or page, because URL construction does not perform a request or detect availability.

## Runtime And Dependency Context

This repository consumes the Cover Image implementation from the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact. The utility is therefore shared across host applications while remaining independent of the repository's rendering framework. Its only runtime inputs are endpoint data, a title, and optional cover metadata.

```mermaid
flowchart TD
    App["OpenFrame web application"] --> CorePackage["OpenFrame Frontend Core package"]
    CorePackage --> CoverModule["Cover Image module"]
    CoverModule --> Url["Generated image URL"]
    Url --> ImageService["Hub generated-images service"]
```

The generated image service is responsible for interpreting `title`, `site`, and `domain`, then returning the corresponding branded image. The module itself has no state, side effects, persistence, authentication flow, or retry policy.

## Failure Modes And Boundaries

| Situation | Module behavior | Consumer or service responsibility |
| --- | --- | --- |
| `endpoints` is absent | Uses `/images` | Ensure that the current host serves or routes that path correctly. |
| `imagesUrl` is present | Uses it as the folder base | Supply a value without a trailing slash, as required by the endpoint contract. |
| Proxy prefix matches the supported route | Derives `/images` from the proxy URL | Ensure the deployment places generated images beside the proxy route. |
| Proxy prefix does not match | Falls back to `/images` | Provide `imagesUrl` when the deployment uses a different route shape. |
| `title` contains spaces or reserved characters | Encodes it through `URLSearchParams` | Do not pre-encode the title, or it may be encoded twice. |
| Generated image cannot load | Returns no error; URL construction still succeeds | Handle the image error and fallback presentation in the card or page. |
| Invalid aspect value at runtime | The asset lookup has no defined mapping for that value | Pass one of the typed values, `wide` or `square`. |

## Testing Considerations

Tests for this module should verify the observable URL contract rather than implementation details:

- Explicit `imagesUrl` takes precedence over `imageProxyUrlPrefix`.
- Both `/image-proxy` and `/api/image-proxy` route forms derive the `/images` folder.
- A proxy suffix or query string is removed when deriving the folder.
- Unrecognized proxy paths fall back to `/images`.
- The default aspect selects `cover.png`, while `square` selects `cover-square.png`.
- Empty `site` and falsy `domain` values are omitted.
- Titles and optional metadata are URL-encoded once.
- Repeated calls with the same inputs return the same URL and do not mutate the endpoint or options objects.

## Summary

The Cover Image module is the single URL-construction point for generated record covers. It combines host endpoint discovery, deterministic aspect selection, and safe query-parameter encoding while leaving branding, image generation, fetching, and fallback rendering to the appropriate surrounding systems.

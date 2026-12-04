# Utils Og Placeholder

The Utils Og Placeholder module provides the canonical URL builder for branded Open Graph placeholder images. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by the frontend application through the shared runtime endpoint configuration.

The module keeps route resolution, query preservation, title encoding, site metadata, and image dimensions in one pure function. Entity-card and onboarding-detail surfaces can therefore request a consistent fallback image without assembling URLs independently.

## Purpose and Scope

The Utils Og Placeholder module addresses the missing-image path for entity cards, including onboarding guides, blog content, case studies, and releases. It is responsible for constructing a request URL; it does not generate the image itself and does not determine platform brand colors. The server-side `/api/og-placeholder` route resolves platform-specific colors.

The module is deliberately small:

- `OgPlaceholderEndpoints` describes the endpoint values supplied by the host runtime.
- `BuildOgPlaceholderOptions` describes optional site, aspect, and dimension settings.
- `buildOgPlaceholderUrl` resolves the route base and returns the final URL.
- `resolveOgPlaceholderBase` is an internal helper that applies endpoint fallback rules.

The implementation is pure string construction, so it is safe for server-side rendering and browser execution.

## Architecture Overview

The module sits at the boundary between application runtime configuration and image-bearing UI surfaces. The frontend application supplies configured endpoints and a title, while the shared library owns URL construction.

```mermaid
flowchart LR
    Host["Frontend Host Runtime"] --> Endpoints["Runtime Endpoints"]
    Endpoints --> Builder["buildOgPlaceholderUrl"]
    Surface["Entity Cards and Onboarding Detail"] --> Builder
    Builder --> Request["OG Placeholder Image Request"]
    Request --> Route["/api/og-placeholder Route"]
    Route --> Brand["Server-Side Platform Branding"]
```

The runtime endpoint object is intentionally narrow. The builder needs only the explicit placeholder route and, when that is absent, the sibling image proxy route.

## Endpoint Resolution

`buildOgPlaceholderUrl` resolves the base URL in the following order:

1. Use `endpoints.ogPlaceholderUrl` when it is provided.
2. Otherwise, rewrite a path-segment-boundary match of `/image-proxy` in `endpoints.imageProxyUrlPrefix` to `/og-placeholder`.
3. Otherwise, use the same-origin relative path `/api/og-placeholder`.

The rewrite is constrained by a lookahead for the end of the string, a query delimiter, or a path delimiter. This prevents an incidental substring from being replaced.

```mermaid
flowchart TD
    Start["Receive Endpoint Configuration"] --> Explicit{{"Explicit Placeholder URL?"}}
    Explicit -->|"Yes"| UseExplicit["Use ogPlaceholderUrl"]
    Explicit -->|"No"| Proxy{{"Image Proxy Prefix Available?"}}
    Proxy -->|"Yes"| Rewrite{{"Trailing image-proxy Segment Matches?"}}
    Proxy -->|"No"| Default["Use /api/og-placeholder"]
    Rewrite -->|"Yes"| UseDerived["Replace with og-placeholder"]
    Rewrite -->|"No"| Default
    UseExplicit --> Query["Layer Query Parameters"]
    UseDerived --> Query
    Default --> Query
    Query --> Result["Return Usable URL"]
```

### Endpoint Contract

| Field | Type | Role | Fallback behavior |
| --- | --- | --- | --- |
| `ogPlaceholderUrl` | `string` | Explicit base URL for the placeholder route | Takes precedence over every other source |
| `imageProxyUrlPrefix` | `string` | Sibling route under the same API base | Its `/image-proxy` segment is changed to `/og-placeholder` |
| No endpoint | — | No host-specific configuration | Uses `/api/og-placeholder` |

An explicit or derived base may already contain query parameters. Those parameters are parsed and preserved before the module adds or replaces placeholder-specific values.

## URL Construction

The public function accepts an endpoint object, a title, and optional presentation settings. It separates the base path from any existing query string, initializes `URLSearchParams` with the existing parameters, and then applies the current request values.

```mermaid
sequenceDiagram
    participant Surface as "UI Surface"
    participant Builder as "URL Builder"
    participant Params as "URLSearchParams"
    participant Image as "Image Route"
    Surface->>Builder: "endpoints, title, options"
    Builder->>Builder: "Resolve explicit, derived, or default base"
    Builder->>Params: "Preserve existing query parameters"
    Builder->>Params: "Set title and optional site"
    Builder->>Params: "Apply aspect or explicit dimensions"
    Params-->>Builder: "Encoded query string"
    Builder-->>Surface: "Usable image URL"
    Surface->>Image: "Request generated placeholder"
```

The title is always set, including when it is an empty string. Setting it through `URLSearchParams` ensures that spaces and special characters are encoded consistently. If a base URL already contains a `title` parameter, the current title replaces it.

## Options and Dimension Rules

`BuildOgPlaceholderOptions` supports the following values:

| Option | Values | Behavior |
| --- | --- | --- |
| `site` | Optional string | Adds or replaces the `site` query parameter when the value is non-empty |
| `aspect` | `wide` or `square` | Selects the default image shape |
| `width` | Optional number | Explicit width override |
| `height` | Optional number | Explicit height override |

The dimension precedence is:

1. An explicit `width` or `height` wins when it is finite.
2. `square` supplies `w=1024` and `h=1024` for compact image slots.
3. `wide` leaves dimensions unspecified so the route can use its default of 1200 by 630.

Width and height are evaluated independently. For example, a caller can provide a square aspect and override only the width. The other dimension continues to use the square default. Non-finite values are ignored.

```mermaid
flowchart TD
    Options["Read Build Options"] --> Site{{"Non-Empty Site?"}}
    Site -->|"Yes"| AddSite["Set site"]
    Site -->|"No"| Aspect["Resolve Dimensions"]
    AddSite --> Aspect
    Aspect --> Width{{"Finite Explicit Width?"}}
    Width -->|"Yes"| SetWidth["Set w"]
    Width -->|"No"| Square{{"Square Aspect?"}}
    Square -->|"Yes"| DefaultWidth["Set w=1024"]
    Square -->|"No"| Height{{"Finite Explicit Height?"}}
    SetWidth --> Height
    DefaultWidth --> Height
    Height -->|"Yes"| SetHeight["Set h"]
    Height -->|"No"| SquareHeight{{"Square Aspect?"}}
    SquareHeight -->|"Yes"| DefaultHeight["Set h=1024"]
    SquareHeight -->|"No"| Finish["Serialize URL"]
    SetHeight --> Finish
    DefaultHeight --> Finish
```

## Component Responsibilities

### `OgPlaceholderEndpoints`

`OgPlaceholderEndpoints` is the host-facing endpoint contract. It intentionally mirrors only the endpoint slice required by the utility rather than coupling the utility to the complete chat runtime type. Both fields are optional because hosts may rely on the same-origin default or derive the route from an existing image proxy configuration.

### `BuildOgPlaceholderOptions`

`BuildOgPlaceholderOptions` captures visual metadata that affects the generated image request. The `site` value is optional and is omitted when empty. Aspect selection is optimized for two common surfaces: wide social-style covers and square compact inline slots.

### `buildOgPlaceholderUrl`

`buildOgPlaceholderUrl` is the single public entry point. It performs four operations:

1. Resolve the route base.
2. Preserve existing query parameters.
3. Set the title, optional site, and applicable dimensions.
4. Return the path and serialized query string.

It always returns a URL string. When no endpoint configuration is available, the relative default remains usable for a host that serves the route locally.

### `resolveOgPlaceholderBase`

`resolveOgPlaceholderBase` is private to the module. Keeping fallback logic internal prevents callers from duplicating route derivation and ensures all consumers apply the same precedence rules.

## Integration With the Frontend

The library artifact consumed by this repository is `@flamingo-stack/openframe-frontend-core`. The source implementation is maintained in the OpenFrame OSS Library repository at [`og-placeholder.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/og-placeholder.ts).

At runtime, an integrating surface should provide the endpoint slice and a meaningful title. The surface should not concatenate the route or query string itself.

```typescript
import { buildOgPlaceholderUrl } from '@flamingo-stack/openframe-frontend-core'

const imageUrl = buildOgPlaceholderUrl(
  runtime.endpoints,
  article.title,
  { site: 'OpenFrame', aspect: 'wide' },
)
```

For a compact square slot, the caller can request the square defaults:

```typescript
const compactImageUrl = buildOgPlaceholderUrl(
  runtime.endpoints,
  article.title,
  { aspect: 'square' },
)
```

The examples show the intended boundary: the caller supplies runtime configuration and content metadata, while the utility owns URL semantics.

## Data Flow and Failure Behavior

The normal data flow starts with an entity that lacks a source image. A UI surface calls the shared builder, receives a relative or absolute URL, and passes it to its image component. The route then generates the branded placeholder.

If endpoint configuration is missing, the builder does not throw. It falls back to `/api/og-placeholder`. If the image request itself fails, the consuming card components are expected to handle image recovery through their existing image error behavior. That recovery is outside this utility's responsibility.

```mermaid
flowchart LR
    Entity["Entity Without Image"] --> Surface["Card or Detail Surface"]
    Surface --> Builder["buildOgPlaceholderUrl"]
    Builder --> Url["Relative or Absolute URL"]
    Url --> Img["Image Component"]
    Img --> Route["OG Placeholder Endpoint"]
    Route --> Placeholder["Branded Placeholder Image"]
    Img -.-> Recovery["Consumer Image Error Recovery"]
```

## Existing Query Parameters

The base URL may include query parameters supplied by a host. The builder preserves them and layers the current values on top. Parameters with the same names are replaced through `URLSearchParams.set`, while unrelated parameters remain present.

For example, a base such as `https://api.example.test/api/og-placeholder?tenant=demo` remains tenant-scoped after the builder adds the title. The resulting URL also includes the encoded title and any applicable site or dimension values.

The utility does not append a second question mark and does not manually concatenate unescaped user-facing text.

## Design Constraints

- Keep all placeholder URL construction in the shared library.
- Pass the host's configured endpoints rather than hard-coding an API origin in a consumer.
- Prefer `ogPlaceholderUrl` when a host explicitly configures it.
- Reuse `imageProxyUrlPrefix` when both routes share an API base.
- Leave platform color selection to the server-side route.
- Use `square` for compact slots where a wide crop could remove title content.
- Treat the returned value as a URL string suitable for SSR and browser execution.
- Avoid adding surface-specific callbacks that recreate the builder's behavior.

## Testing Considerations

Tests for this module should focus on observable URL construction rather than browser APIs. Important cases include:

- Explicit endpoint precedence over the image proxy endpoint.
- Derivation from a path ending in `/image-proxy`.
- Derivation when the image proxy route has a query string.
- Rejection of incidental substrings that are not a route segment.
- Same-origin fallback when endpoints are absent or null.
- Preservation of unrelated existing query parameters.
- Replacement of an existing `title` or `site` parameter.
- URL encoding for titles and site names containing spaces or special characters.
- Square defaults of 1024 by 1024.
- Wide behavior with no emitted dimensions.
- Explicit dimensions overriding aspect defaults.
- Ignoring non-finite dimensions.

Because the function is pure, these cases can be tested with ordinary string assertions without a DOM, network request, or image loader.

## Operational Notes

The module is a utility layer, not an image service. Changes to the generated image design, branding resolution, or route response belong to the server-side `/api/og-placeholder` implementation. Changes to endpoint wiring belong to the host runtime configuration. Changes to query semantics or fallback precedence belong here so every consumer receives the same behavior.

The frontend application consumes this functionality transitively through the shared OpenFrame frontend core artifact. The module does not publish a separate endpoint or artifact of its own.

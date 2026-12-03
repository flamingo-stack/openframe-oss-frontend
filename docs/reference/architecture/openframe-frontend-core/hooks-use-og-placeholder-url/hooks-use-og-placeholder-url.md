# Hooks Use Og Placeholder Url

The Hooks Use Og Placeholder Url module provides the application-facing React hook for resolving branded Open Graph placeholder image URLs. It lives in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application through the shared frontend core package.

The hook deliberately keeps URL construction in the shared `buildOgPlaceholderUrl` utility. It reads endpoint configuration from the chat runtime, applies title, optional site name, and aspect-ratio parameters, and returns a memoized URL suitable for image placeholders. When the hook is disabled or has no title, it returns `null`.

## Module Role

The Hooks Use Og Placeholder Url module is an adapter between React component state and the frontend core's URL-building utility:

- **Runtime integration:** Reads `endpoints` from the optional chat runtime context.
- **Input normalization:** Converts an empty site name to an omitted site parameter.
- **Rendering policy:** Supports wide social-card placeholders and square compact-slot placeholders.
- **Lifecycle behavior:** Recomputes only when its inputs or runtime endpoint configuration change.
- **Fallback behavior:** Returns `null` when disabled or when the title is absent.
- **Branding ownership:** Leaves platform-specific colors to the server-side placeholder route.

## Architecture Overview

The module itself is intentionally small. Endpoint resolution and query-string construction are delegated to the shared utility so that all placeholder-producing surfaces use one implementation.

```mermaid
flowchart LR
    Surface["Entity Card or Other Surface"] --> Hook["useOgPlaceholderUrl"]
    Hook --> Runtime["Chat Runtime Context"]
    Runtime --> Endpoints["Runtime Endpoints"]
    Hook --> Builder["buildOgPlaceholderUrl"]
    Endpoints --> Builder
    Builder --> Route["OG Placeholder Route"]
    Route --> Image["Branded Placeholder Image"]
```

The hook is defined in the shared library source file [`use-og-placeholder-url.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-og-placeholder-url.ts). The consuming application receives the implementation through the pinned `@flamingo-stack/openframe-frontend-core` dependency rather than maintaining a local copy.

## Core Components

### Use Og Placeholder Url Args

`UseOgPlaceholderUrlArgs` describes the hook input:

| Field | Type | Default | Behavior |
| --- | --- | --- | --- |
| `title` | `string \| undefined \| null` | Required | Text displayed by the placeholder route. A falsy value produces `null`. |
| `siteName` | `string` | `''` | Optional site label displayed below the title. Empty values are omitted from the generated query. |
| `aspect` | `'wide' \| 'square'` | `'wide'` | Selects the route's default wide card or requests square dimensions for compact slots. |
| `enabled` | `boolean` | `true` | Controls whether URL resolution is active. `false` produces `null`. |

The argument interface keeps presentation decisions close to the caller while leaving endpoint and branding decisions to runtime configuration and the server route.

### useOgPlaceholderUrl

`useOgPlaceholderUrl` returns `string | null`.

Its processing sequence is:

1. Read the optional chat runtime with `useChatRuntime()`.
2. Extract `endpoints` when a runtime is available.
3. Memoize the result with `useMemo`.
4. Return `null` when `enabled` is `false` or `title` is empty.
5. Call `buildOgPlaceholderUrl` with the runtime endpoints, title, and normalized options.
6. Return the resulting URL to the caller.

The dependency list includes `endpoints`, `title`, `siteName`, `aspect`, and `enabled`. A changed runtime configuration therefore invalidates the memoized value, while repeated renders with unchanged inputs reuse the existing URL.

## Endpoint Resolution

The hook does not define a fixed API path. `buildOgPlaceholderUrl` resolves the base URL in this order:

1. Use the explicit `ogPlaceholderUrl` endpoint when present.
2. Otherwise derive the placeholder route from `imageProxyUrlPrefix` by replacing its trailing `/image-proxy` segment with `/og-placeholder`.
3. Otherwise fall back to a same-origin `/api/og-placeholder` route.

Existing query parameters on an explicit endpoint are preserved. The builder then sets or replaces the `title`, `site`, `w`, and `h` parameters as appropriate.

```mermaid
flowchart TD
    Start["Resolve Endpoint Base"] --> Explicit{"Explicit og-placeholder URL?"}
    Explicit -->|"Yes"| UseExplicit["Use ogPlaceholderUrl"]
    Explicit -->|"No"| Proxy{"Image proxy prefix available?"}
    Proxy -->|"Yes"| Derive["Swap image-proxy for og-placeholder"]
    Proxy -->|"No"| SameOrigin["Use same-origin /api/og-placeholder"]
    UseExplicit --> Query["Append or preserve query parameters"]
    Derive --> Query
    SameOrigin --> Query
    Query --> Result["Return Placeholder URL"]
```

`OgPlaceholderEndpoints` documents the two runtime endpoint inputs. The explicit route may already contain query parameters, and the image proxy prefix provides a zero-additional-wiring derivation path for hosts that already expose image proxying.

## Aspect Ratio and Dimensions

The default `wide` aspect leaves dimensions to the route, whose documented default is 1200 by 630. This is appropriate for social-card layouts.

The `square` aspect requests 1024 by 1024 pixels. It is intended for compact inline surfaces where a wide image could cause `object-cover` to crop the title. The hook exposes only the aspect choice; explicit width and height overrides remain available to direct callers of `buildOgPlaceholderUrl`.

| Aspect | Generated dimensions | Intended use |
| --- | --- | --- |
| `wide` | No `w` or `h` emitted by default | Open Graph and social-card presentation |
| `square` | `w=1024` and `h=1024` | Compact chat-inline image slots |

The builder gives explicit numeric width and height values precedence over aspect-derived dimensions. The hook's public argument shape intentionally keeps that lower-level override out of the React API.

## Data Flow

```mermaid
sequenceDiagram
    participant Surface as Calling Surface
    participant Hook as useOgPlaceholderUrl
    participant Context as Chat Runtime Context
    participant Builder as buildOgPlaceholderUrl
    participant Route as Placeholder Route

    Surface->>Hook: Provide title, siteName, aspect, enabled
    Hook->>Context: Read optional runtime
    Context-->>Hook: Return endpoints or null
    Hook->>Builder: Build URL from endpoints and options
    Builder-->>Hook: Return encoded placeholder URL
    Hook-->>Surface: Return URL or null
    Surface->>Route: Request image when rendered
    Route-->>Surface: Return branded placeholder image
```

The route, not the hook, resolves platform-specific brand colors. This keeps the client implementation free of duplicated branding rules and ensures that a runtime platform change is reflected by the server-side response.

## Consumer Delegation

The shared frontend core also exposes `useEntityCardPlaceholder`, which delegates URL derivation to `useOgPlaceholderUrl`. Its precedence rule is:

- An explicitly supplied `placeholderUrl`, including `null`, wins.
- An `undefined` `placeholderUrl` causes the hook-derived URL to be used.

This gives entity-card callers an escape hatch for known image URLs while ensuring that derived placeholders follow the same memoization and endpoint behavior as other surfaces.

```mermaid
flowchart TD
    Card["Entity Card"] --> Override{"placeholderUrl supplied?"}
    Override -->|"Yes, including null"| Provided["Use explicit value"]
    Override -->|"No, undefined"| Derived["Call useOgPlaceholderUrl"]
    Derived --> Placeholder["Use derived placeholder URL or null"]
```

## Usage Pattern

A component can use the hook as an image source decision without constructing an endpoint locally:

```tsx
const placeholderUrl = useOgPlaceholderUrl({
  title: record.title,
  siteName: 'OpenFrame',
  aspect: 'square',
  enabled: shouldShowPlaceholder,
});
```

The caller should treat `null` as the absence of a placeholder and choose its normal rendering fallback. Endpoint strings, route paths, query encoding, and platform color selection should not be duplicated in the caller.

## State and Failure Behavior

The hook has no request state and does not fetch the image itself. It only constructs a URL. Image loading, HTTP failures, retries, and visual fallback behavior belong to the component or image layer that consumes the returned URL.

| Condition | Result |
| --- | --- |
| `enabled` is `false` | `null` |
| `title` is `undefined`, `null`, or an empty string | `null` |
| Chat runtime is unavailable | The builder resolves its configured fallback route |
| `siteName` is empty | No `site` query parameter |
| Existing endpoint query parameters are present | They are preserved while managed parameters are updated |
| Runtime endpoints change | A new memoized URL is generated |

Because the hook is marked `'use client'`, it must run within a client-capable React environment. The optional runtime lookup makes endpoint availability non-fatal at hook evaluation time; the shared builder supplies the route fallback.

## Design Constraints

- **Do not inject a URL builder.** The hook is the single runtime-driven entry point for this behavior.
- **Do not bake platform colors into client code.** Branding is resolved by the placeholder route.
- **Do not manually concatenate query strings.** `buildOgPlaceholderUrl` handles encoding and preserves existing parameters.
- **Use `square` for compact slots.** This avoids title cropping caused by fitting a wide image into a square surface.
- **Keep `enabled` tied to rendering intent.** Returning `null` avoids creating a placeholder source when the surface does not need one.
- **Preserve explicit placeholder overrides.** Consumers such as entity cards should distinguish `undefined` from an explicit `null`.

## Dependency Summary

| Dependency | Responsibility |
| --- | --- |
| `useChatRuntime` | Provides the optional runtime context and its endpoint configuration. |
| `buildOgPlaceholderUrl` | Resolves the route base and builds an encoded URL with title, site, and dimension parameters. |
| Chat runtime endpoint configuration | Supplies explicit or derivable placeholder route information. |
| Server-side OG placeholder route | Produces the branded image and resolves platform-specific colors. |

The hook is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend at the pinned package URL recorded in the repository ecosystem metadata.

## Testing and Maintenance Guidance

When changing this module, verify the following behaviors:

1. No title and disabled rendering both return `null`.
2. Titles and site names containing spaces or special characters are encoded by the shared builder.
3. Wide mode does not add square dimensions.
4. Square mode requests 1024 by 1024 dimensions.
5. Explicit endpoint query parameters remain intact.
6. A runtime endpoint change causes the memoized result to update.
7. Consumers that provide an explicit `placeholderUrl` retain override precedence.
8. The hook remains independent of platform-specific color logic.

The source implementation and its surrounding shared-library context are maintained in the external library file linked in the architecture section above; this repository consumes that implementation rather than redefining it locally.

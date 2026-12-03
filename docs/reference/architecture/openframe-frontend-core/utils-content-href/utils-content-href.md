# Utils Content Href

The Utils Content Href module is the central URL-composition utility for content that can be rendered by the OpenFrame frontend or by an embedding host. It provides one seam for onboarding guides, product releases, documentation, roadmap items, delivery items, FAQs, tickets, trust-center content, and records that must remain on the hub.

The module is implemented by the shared `@flamingo-stack/openframe-frontend-core` artifact consumed by `apps/web`. Its source is [content-href.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/content-href.ts).

## Purpose and Scope

Utils Content Href standardizes the decision between:

- A relative route owned by the current host.
- The canonical URL returned by the server.
- A hub origin fallback when no record URL is available.
- A same-origin default route when no runtime composer is configured.

The module is pure and server-safe. It does not depend on React, browser APIs, navigation hooks, or a particular router. Callers receive an object containing both the resolved `href` and an optional `targetPlatform`.

## Architectural Role

The module sits between content-producing views and the runtime navigation topology. Page views typically know a content type, slug, and base route. Chat rows may instead know a primary-key identifier and a server-provided external URL. The shared seam accepts both forms without requiring each caller to reproduce routing policy.

```mermaid
flowchart LR
    PageViews["Catalog and detail views"] --> Resolver["resolveContentHref"]
    ChatSurfaces["Chat cards, chips, and search results"] --> Composer["composeContentUrl seam"]
    Resolver --> Composer
    Composer --> Embedder["makeEmbedderComposeContentUrl"]
    Composer --> Hub["Host-provided hub composer"]
    Embedder --> RouteDecision["Host route or server URL"]
    Hub --> RouteDecision
    RouteDecision --> Link["href and targetPlatform"]
```

The repository consumes the implementation through the `openframe-frontend-core` library. The library is pinned in the repository ecosystem facts as `@flamingo-stack/openframe-frontend-core@0.0.977` from the package preview registry.

## Core Types

### Compose Content URL Input

`ComposeContentUrlInput` is the normalized input object accepted by the composition seam.

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | `string` | Canonical content type, such as `product_release`, `blog_post`, or `markdown`. |
| `identifier` | `string` | A slug for page views, or a primary-key identifier for chat rows. |
| `slug` | `string \| null \| undefined` | A separate path value for document tree paths or other cases where the identifier must remain a primary key. |
| `platforms` | `Array<{ name?: string }> \| undefined` | Hydrated platform associations used by a platform-aware hub composer. |
| `externalUrl` | `string \| null \| undefined` | The authoritative server-provided record address. |
| `targetPlatform` | `string \| null \| undefined` | The platform owning an external address, primarily relevant to hub composition. |

The distinction between `identifier`, `slug`, and `externalUrl` is important. A chat row can carry an ID as its identifier while recovering a host-local detail slug from the external URL. A document can preserve its primary-key identifier while using a separate tree path for display routing.

### Composed Content URL

`ComposedContentUrl` contains:

- `href`: the route or URL to open.
- `targetPlatform`: the platform associated with the destination, or `null` when the embedding host owns the route or the destination is not assigned to a platform.

`ComposeContentUrl` is a function type that always returns `ComposedContentUrl`; it is non-nullable. Consumers can therefore read `.href` without a null check.

### Embedder Content Routes

`EmbedderContentRoutes` describes the subset of hub content that an embedding host serves itself:

- `onboardingGuide(slug)`: host-local onboarding guide detail route.
- `release(slug)`: host-local product release detail route.
- `knowledgeBase`: base route for documentation pages.
- `roadmap`: roadmap list route.
- `delivery`: bug-fixes and enhancements list route.
- `faqs`: FAQ page route.
- `tickets`: ticket list route.
- `trustCenter`: trust-center page route.

Every property is optional. Omitting a route means that the corresponding content remains on the hub rather than being assigned a guessed host-local path.

## URL Composition Behavior

### Canonicalization

`makeEmbedderComposeContentUrl` and the surrounding list-routing conventions use `canonicalContentRefType` before applying route overrides. This prevents aliases such as `blog_post_existing` from bypassing a host route that is declared using the canonical vocabulary.

### Route Precedence

For an embedder composer, resolution follows this order:

1. Explicit content override for roadmap, delivery, FAQ, tickets, or trust-center content.
2. The host's knowledge-base route for `markdown` content.
3. A host detail route for onboarding guides or product releases.
4. The server-provided `externalUrl`.
5. The configured `contentOrigin` when no record address exists.

```mermaid
flowchart TD
    Start["Content input"] --> Canonical["Canonicalize content type"]
    Canonical --> Override{"Explicit override?"}
    Override -->|"Yes"| OverrideHref["Build host list or detail href"]
    Override -->|"No"| Markdown{"Markdown with knowledge-base route?"}
    Markdown -->|"Yes"| DocHref["Sanitize document path and build viewer href"]
    Markdown -->|"No"| Detail{"Host detail route exists?"}
    Detail -->|"Yes"| DetailHref["Recover slug and build host href"]
    Detail -->|"No"| ServerUrl{"Server external URL exists?"}
    ServerUrl -->|"Yes"| ExternalHref["Use server URL"]
    ServerUrl -->|"No"| OriginHref["Use content origin"]
    OverrideHref --> Result["Return href and targetPlatform"]
    DocHref --> Result
    DetailHref --> Result
    ExternalHref --> Result
    OriginHref --> Result
```

### Explicit Overrides

The factory builds overrides only for routes supplied by the caller:

- Roadmap items use the configured roadmap route and the encoded `search` query parameter.
- Delivery items use the configured delivery route and the encoded `search` query parameter.
- FAQs use the configured FAQ route plus `faqItemAnchor(identifier)` as the hash fragment.
- `hubspot_ticket` and `hubspot_ticket_self` use the configured tickets route and `buildTicketOpenHref`.
- Trust-center records resolve to the configured trust-center route and do not require an identifier.

These routes return `targetPlatform: null` because they are owned by the embedder.

### Knowledge-Base Documents

When `knowledgeBase` is configured and the type is `markdown`, the module treats the document path as a tree path rather than as a final URL segment. It trims surrounding slashes from the configured base route and passes `slug` or, when absent, `identifier` through `sanitizeDocPath`.

This prevents a nested document path from being flattened to only its final segment. It also keeps document-path normalization in one place before the path is appended to the host's viewer route.

### Detail Pages

For onboarding guides and product releases, the factory selects the host detail builder by canonical type. The slug is chosen in this order:

1. The last path segment recovered from `externalUrl`, when it represents a detail URL.
2. The trimmed `slug` input.
3. The `identifier` input.

`detailSlugOf` parses both absolute and relative URLs against a dummy base. It returns a slug only when the parsed path has more than one non-empty segment, which distinguishes a detail page from a list-level URL.

### Fallback URLs

For content with no host-local route, the embedder uses `externalUrl` verbatim. If the server provides no URL, it uses `contentOrigin`. The implementation deliberately does not infer a path from the content type or identifier, because the server's address is authoritative.

## Public Functions

### `makeEmbedderComposeContentUrl`

Creates a `ComposeContentUrl` implementation for a host that embeds hub content.

```typescript
const composeContentUrl = makeEmbedderComposeContentUrl({
  contentOrigin: HUB_PUBLIC_ORIGIN,
  routes: {
    onboardingGuide: slug => `/onboarding-guides/${slug}`,
    knowledgeBase: '/docs',
  },
});
```

The returned function is appropriate for an embedding host that wants local soft navigation for selected content while leaving all unrecognized content on the hub.

### `buildDefaultHref`

Builds the single-platform fallback shape:

```typescript
buildDefaultHref('/releases', 'my-release');
// { href: '/releases/my-release', targetPlatform: null }
```

The function does not normalize or encode `basePath` or `slug`; callers are expected to pass the route and slug in the form required by their view. Its purpose is to provide one shared fallback rather than duplicating a string template in every catalog or detail page.

### `resolveContentHref`

Resolves a page-view link through the runtime composer when one is available. When it is absent, it calls `buildDefaultHref` with the supplied `basePath` and `slug`.

```typescript
const resolved = resolveContentHref(composeContentUrl, {
  type: 'product_release',
  slug: 'my-release',
  basePath: '/releases',
  url: serverRecordUrl,
});
```

When `url` is a non-empty value, it is forwarded as `externalUrl`. The `platforms` collection is also forwarded. The `slug` becomes the seam's `identifier`, which matches the contract for page views.

## Data Flow by Caller

```mermaid
sequenceDiagram
    participant View as "Page view"
    participant Resolver as "resolveContentHref"
    participant Runtime as "composeContentUrl"
    participant Factory as "Embedder composer"
    participant RenderedLink as "Rendered link"
    View->>Resolver: type, slug, basePath, platforms, url
    Resolver->>Runtime: normalized content input
    Runtime->>Factory: resolve host or hub destination
    Factory-->>Runtime: href and targetPlatform
    Runtime-->>Resolver: composed result
    Resolver-->>RenderedLink: render destination
```

Chat surfaces can call the runtime seam directly. Their identifier can remain the record ID, while `externalUrl` supplies the address from which a host-local detail slug may be recovered. This allows page views and chat surfaces to converge on the same destination policy.

## Integration Contract

A host integrating this module should:

1. Define route builders only for pages the host actually serves.
2. Provide the hub's public origin as `contentOrigin`.
3. Use canonical content types in route declarations.
4. Preserve the server-provided URL for records without a local page.
5. Pass document tree paths through `slug` when the identifier is a primary key.
6. Treat `targetPlatform` as part of the navigation result rather than recomputing it from the href.
7. Wire the resulting composer to the runtime seam used by both page and chat surfaces.

## Safety and Correctness Considerations

- **No guessed routes:** Unknown content falls back to the server URL or hub origin.
- **Path sanitization:** Markdown document paths pass through `sanitizeDocPath`.
- **Query encoding:** Roadmap and delivery identifiers pass through `encodeURIComponent`.
- **Canonical type handling:** Aliases are normalized before route lookup.
- **Stable return shape:** Every successful composition returns an object with `href` and `targetPlatform`.
- **Host ownership:** Host-local routes return `targetPlatform: null`; they are not treated as hub-platform destinations.
- **Server safety:** The implementation uses URL parsing and string operations only, so it can run during server rendering and in non-browser environments.

## Testing Guidance

Tests for this module should verify the resolution matrix rather than only individual string examples:

| Scenario | Expected result |
| --- | --- |
| Configured onboarding route with an external detail URL | Host route built from the external URL's detail slug. |
| Configured release route without an external URL | Host route built from `slug`, then `identifier`. |
| Markdown with nested tree path | Knowledge-base base route plus sanitized tree path. |
| Roadmap or delivery override | Encoded `search` query parameter. |
| FAQ override | FAQ route with the generated question anchor. |
| Ticket override | Ticket route produced by `buildTicketOpenHref`. |
| Unknown content with external URL | External URL returned unchanged. |
| Unknown content without external URL | `contentOrigin` returned. |
| No runtime composer | `buildDefaultHref` result returned. |
| Alias content type | Canonical route selected after type normalization. |

The most important regression cases are the distinction between a primary-key identifier and a document slug, preservation of nested document paths, and fallback to an authoritative server URL instead of constructing an unverified route.

## Dependency Relationships

The module composes behavior from three neighboring utilities in the shared library:

- `canonicalContentRefType` normalizes content-type aliases.
- `sanitizeDocPath` protects and normalizes documentation tree paths.
- `faqItemAnchor` creates the FAQ hash fragment.
- `buildTicketOpenHref` creates ticket list links with the ticket-open state.

The module is consumed by the application's runtime navigation seam and can serve page views and chat surfaces without requiring either caller to duplicate routing rules.

## Summary

Utils Content Href is the single content-navigation authority for embeddable surfaces. `makeEmbedderComposeContentUrl` defines the host-versus-hub policy, `buildDefaultHref` supplies the single-platform fallback, and `resolveContentHref` gives page views one consistent entry point. Together they preserve server-provided addresses, support host-owned routes, handle nested documentation paths, and keep navigation behavior consistent across the application.

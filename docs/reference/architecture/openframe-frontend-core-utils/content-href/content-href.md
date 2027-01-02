# Content Href

The Content Href module provides the shared, server-safe contract for resolving links to content records. It does not invent routes. Instead, it uses the address returned by the server or delegates to an optional host-specific composer, allowing the same link behavior to work across page views, chat cards, onboarding catalogs, product releases, source chips, and search results.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [Content Href source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/content-href.ts).

## Purpose and Scope

Content Href centralizes three concerns:

- Defining the input and output contracts for host-specific content URL composition.
- Extracting the detail slug from a URL when a caller needs the final path segment.
- Resolving a page-view record to either a composed URL or the server-provided URL.

It intentionally leaves host ownership and navigation-target decisions to the caller. In particular, it does not determine whether the current host owns a page, choose a browser tab, or build a URL from a record type and identifier.

## Architecture Overview

Content Href sits between record-producing surfaces and navigation policy. A surface supplies the canonical content type, slug, optional platform data, and the server-provided address. An optional host composer can override the destination. The result always has a non-null `href` and an optional target platform.

```mermaid
flowchart LR
    Surface["Content Surface"] --> Resolver["resolveContentHref"]
    Resolver --> Safety["safeHref"]
    Resolver --> Composer["Optional Host Composer"]
    Safety --> ServerAddress["Server-Provided Address"]
    Composer --> Composed["ComposedContentUrl"]
    ServerAddress --> Fallback["Fallback Result"]
    Fallback --> Navigation["Navigation Decision"]
    Composed --> Navigation
```

### Runtime Boundary

The module defines the `ComposeContentUrl` seam used by a host runtime. A host that has a special rule for an address, such as a hub displaying content from several sites, provides the composer. An embedder that has no host-specific rule can omit it and use the server-provided address.

The seam is deliberately pure and server-safe:

- It has no React dependency.
- It does not use browser APIs.
- It does not inspect the current host.
- It returns a result synchronously.
- Its return value is non-nullable, so callers can read `href` without a null check.

## Core Contracts

### ComposeContentUrlInput

`ComposeContentUrlInput` is the single input shape shared by page views and chat rows.

```typescript
interface ComposeContentUrlInput {
  type: string;
  identifier: string;
  platforms?: Array<{ name?: string }>;
  externalUrl?: string | null;
  targetPlatform?: string | null;
}
```

Field semantics:

| Field | Meaning |
| --- | --- |
| `type` | The canonical content `documentType`, such as `product_release` or `blog_post`. Aliases must be canonicalized before they reach the composer. |
| `identifier` | A slug for a page view, or a primary-key identifier for a chat row. |
| `platforms` | Optional hydrated platform junctions. A host can use these to place content according to its owning platform. |
| `externalUrl` | The address returned by the server for the record. It is optional because some records have no page. |
| `targetPlatform` | Optional platform ownership information supplied by chat rows. |

The contract allows one composer to support both major caller shapes without forcing page-view and chat implementations to maintain separate APIs.

### ComposedContentUrl

`ComposedContentUrl` is the normalized result:

```typescript
interface ComposedContentUrl {
  href: string;
  targetPlatform: string | null;
}
```

`href` is always a string. When no URL exists and no composer is configured, it is the empty string. `targetPlatform` is either the composer-selected platform or `null` for the default fallback path.

### ComposeContentUrl

`ComposeContentUrl` is a function type:

```typescript
type ComposeContentUrl = (
  input: ComposeContentUrlInput,
) => ComposedContentUrl;
```

The composer must always return a `ComposedContentUrl`. Returning `null` is outside the seam contract and would break callers that read `href` unconditionally.

## `resolveContentHref`

`resolveContentHref` resolves the destination for a page-view record.

```typescript
function resolveContentHref(
  composeContentUrl: ComposeContentUrl | undefined,
  args: {
    type: string;
    slug: string;
    platforms?: ComposeContentUrlInput['platforms'];
    url: string | null | undefined;
  },
): ComposedContentUrl;
```

### Resolution Algorithm

1. The supplied `url` is passed through `safeHref`.
2. If a safe URL remains and a composer exists, the resolver calls the composer with:
   - `type` from `args.type`;
   - `identifier` from `args.slug`;
   - optional `platforms`; and
   - `externalUrl` containing the safe URL.
3. If no composer exists, the resolver returns the safe URL with `targetPlatform: null`.
4. If the URL is absent or rejected by `safeHref` and no composer exists, the resolver returns an empty `href` with `targetPlatform: null`.
5. When a composer exists, the composer remains responsible for producing the final `ComposedContentUrl`, including its platform value.

```mermaid
flowchart TD
    Start["Page View Record"] --> Sanitize["Sanitize Server URL"]
    Sanitize --> HasComposer{{"Composer Configured?"}}
    HasComposer -->|"Yes"| Compose["Pass Type, Slug, Platforms, and Safe URL"]
    HasComposer -->|"No"| HasUrl{{"Safe URL Present?"}}
    Compose --> Result["Return ComposedContentUrl"]
    HasUrl -->|"Yes"| Fallback["Return Safe URL and Null Platform"]
    HasUrl -->|"No"| Empty["Return Empty Href and Null Platform"]
    Fallback --> Result
    Empty --> Result
```

### Important URL Behavior

The resolver does not construct a path from `type` and `slug`. Those fields are inputs to a configured composer only. Without a composer, the server-provided URL is the sole destination source.

This makes the server authoritative for record addresses and prevents each surface from implementing a different route convention. It also means a record with no page is represented explicitly by an empty `href` in the no-composer fallback.

## `detailSlugOf`

`detailSlugOf` extracts the final path segment from an address when the address contains more than one non-empty path segment.

```typescript
function detailSlugOf(url: string): string | null;
```

Examples of the observable behavior:

| Input shape | Result |
| --- | --- |
| A detail address with multiple path segments | The final non-empty segment |
| A one-segment path | `null` |
| An empty or root path | `null` |
| A malformed URL | `null` |
| A relative URL | Parsed against an internal dummy origin, then evaluated by path segments |

The function uses the standard `URL` parser with a dummy base, so relative inputs can be handled without requiring a browser origin. It catches parsing failures and converts them into `null` rather than throwing.

```mermaid
flowchart LR
    Input["URL String"] --> Parse["Parse with URL and Dummy Base"]
    Parse --> Segments["Filter Empty Path Segments"]
    Segments --> Count{{"More Than One Segment?"}}
    Count -->|"Yes"| Last["Return Final Segment"]
    Count -->|"No"| None["Return Null"]
    Parse -->|"Parse Failure"| None
```

A detail slug is not automatically used by `resolveContentHref`. Callers that need to derive a slug from an existing address can use `detailSlugOf`, then pass the resulting value to a composer through the normal resolution contract.

## Surface Integration

Content Href is designed for surfaces that display or link to records. The same contract supports several caller patterns:

| Surface | `identifier` supplied to a composer | URL source |
| --- | --- | --- |
| Page view | The record slug | The record's server-provided address |
| Chat row | The record primary-key identifier | The chat row's server-provided address |
| Onboarding catalog | The record's resolved page information | The server-provided record address |
| Product release or search result | The record's page-view slug | The list API's `url` value |
| Source chip or card | The record's address context | The hydrated record address |

The module itself does not render links. A consuming surface uses the returned `href` and `targetPlatform` with its own navigation policy, including the separate decision about whether the current host owns the destination.

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as Content Surface
    participant Resolver as Content Href Resolver
    participant Safety as Safe Href Utility
    participant Composer as Host Composer
    participant Navigation as Navigation Policy
    Surface->>Resolver: Provide type, slug, platforms, and server URL
    Resolver->>Safety: Sanitize server URL
    Safety-->>Resolver: Safe URL or absent URL
    alt Host composer is configured
        Resolver->>Composer: Compose canonical type, slug, platforms, and safe URL
        Composer-->>Resolver: href and targetPlatform
    else Host composer is absent
        Resolver-->>Resolver: Keep safe server URL and null platform
    end
    Resolver-->>Surface: Return ComposedContentUrl
    Surface->>Navigation: Apply ownership and tab policy
```

## Canonicalization and Ownership

The `type` field is expected to use the canonical content reference vocabulary. A rail-level alias, such as `blog_post_existing`, must be canonicalized by the caller before invoking the seam. A composer names host pages against the canonical vocabulary, so passing an alias directly can cause a valid page rule to be missed.

Content Href also separates URL composition from ownership:

- Composition answers where the record should be linked.
- Navigation policy answers whether the current host has that page.
- Navigation policy can then choose behavior based on the destination address and platform information.

This separation keeps the resolver reusable across a first-party host, a multi-site hub, and an embedder.

## Safety and Failure Handling

The module is intentionally conservative when handling addresses:

- `resolveContentHref` sanitizes the server-provided URL before using it as fallback data or passing it to a composer.
- `detailSlugOf` returns `null` for malformed input instead of propagating a parsing exception.
- Missing URLs do not cause `resolveContentHref` to throw.
- Missing composers do not prevent a safe server URL from being returned.
- A missing URL and missing composer produce an explicit empty `href`, allowing the caller to decide whether the record should be rendered as non-navigable.

The module does not claim that a URL belongs to the current host. That decision must remain in the consuming navigation layer.

## Usage Pattern

A page-view surface can resolve a record using the optional runtime composer:

```typescript
const destination = resolveContentHref(runtime.composeContentUrl, {
  type: record.documentType,
  slug: record.slug,
  platforms: record.platforms,
  url: record.url,
});

if (destination.href) {
  // Pass destination.href to the surface's navigation component.
  // Use destination.targetPlatform in the host's navigation policy.
}
```

When no host-specific composer is available, pass `undefined`:

```typescript
const destination = resolveContentHref(undefined, {
  type: record.documentType,
  slug: record.slug,
  url: record.url,
});
```

The result then reflects the sanitized server address, or an empty `href` when the record has no usable page address.

## Maintenance Guidance

When changing this module:

- Preserve the non-nullable `ComposedContentUrl` result shape.
- Keep URL construction out of the generic resolver. Host-specific route rules belong in the injected composer.
- Keep canonical content-type normalization at the caller boundary.
- Preserve the distinction between a missing URL and a composed URL.
- Avoid browser, React, or other client-only APIs so the module remains usable in server-side code.
- Treat `safeHref` as part of the URL safety boundary rather than bypassing it for fallback addresses.
- Update both page-view and chat-row callers when changing `ComposeContentUrlInput`.

## Summary

Content Href is a small URL-resolution seam with a broad integration role. It standardizes how content surfaces receive destinations, keeps server-provided addresses authoritative, provides an extension point for host-specific routing, and exposes defensive behavior for malformed or missing addresses. Its two runtime operations are complementary: `detailSlugOf` reads a detail slug from an address, while `resolveContentHref` produces the final navigation contract for a record.

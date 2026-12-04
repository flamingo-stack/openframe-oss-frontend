# Onboarding Guides Hooks

The Onboarding Guides Hooks module provides the public React Query read layer for onboarding-guide content in OpenFrame. It exposes a shared cache-key namespace and three client hooks for loading guide catalogs, individual guides, and section summaries.

The implementation is delivered by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The source file is [`use-onboarding-guides.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/onboarding-guides/hooks/use-onboarding-guides.ts).

## Purpose and Scope

The module is intentionally read-only. It coordinates public catalog and detail reads, but it does not create, update, delete, publish, or calculate guide statistics. Those administrative mutations remain in the host application while reusing the cache namespace defined here.

Its responsibilities are to:

- Define stable React Query keys for guide lists, guide details, sections, and administrative cache entries.
- Translate supported catalog filters into query-string parameters.
- Fetch JSON from host-supplied `/api/onboarding-guides` routes.
- Suppress requests while a loading scope is holding the page in a coordinated loading state.
- Expose typed results based on the shared onboarding-guide entity contracts.
- Keep public and administrative cache invalidation connected through one key namespace.

Its responsibilities do not include rendering cards, catalog pages, detail pages, video players, or administrative forms.

## Architecture Overview

The module sits between UI consumers and host-provided onboarding-guide endpoints. React Query owns request state and caching, while the shared frontend-core package owns the hooks and entity contracts.

```mermaid
flowchart LR
    Consumer["Catalog or detail consumer"] --> Hooks["Onboarding Guides Hooks"]
    Hooks --> Loading["Loading scope"]
    Hooks --> Query["TanStack Query"]
    Query --> Routes["Host API routes"]
    Routes --> Catalog["GET /api/onboarding-guides"]
    Routes --> Detail["GET /api/onboarding-guides/:slug"]
    Routes --> Sections["GET /api/onboarding-guides/sections"]
    Query --> Cache["Shared onboarding-guides cache"]
    Admin["Host administrative hooks"] --> Cache
```

### Runtime Placement

The hook source belongs to `openframe-oss-lib`, not to the application repository. The application supplies the runtime routes and must make the same paths available when embedding the package outside a Next.js host. In a non-Next.js embedder, the host should reverse-proxy the equivalent routes rather than changing the hook contract.

The module consumes these shared contracts:

- `OnboardingGuide` represents a complete guide, including ordering, body content, video metadata, images, SEO fields, workflow state, tags, platform associations, and audit fields.
- `OnboardingGuideFilters` describes catalog filters such as search, section, pagination, platform, status, and explicit guide IDs.
- `OnboardingGuideListResponse` contains `data`, an array of guides, and `count`, the result count.
- `OnboardingGuideSectionSummary` contains a section name, its display order, and its guide count.

## Public API

### `onboardingGuideKeys`

`onboardingGuideKeys` is the canonical cache-key builder for the `['onboarding-guides']` namespace. It is exported so host-side administrative hooks can invalidate public reads without duplicating key conventions.

| Builder | Key shape | Use |
| --- | --- | --- |
| `all` | `['onboarding-guides']` | Invalidate the complete public namespace. |
| `lists()` | `['onboarding-guides', 'list']` | Address all catalog queries. |
| `list(filters)` | `['onboarding-guides', 'list', filters]` | Address one filter combination. |
| `details()` | `['onboarding-guides', 'detail']` | Address all detail queries. |
| `detail(slug)` | `['onboarding-guides', 'detail', slug]` | Address one guide detail. |
| `sections()` | `['onboarding-guides', 'sections']` | Address the section-summary query. |
| `admin.all` | `['admin', 'onboarding-guides']` | Root for host administrative queries. |
| `admin.lists()` | `['admin', 'onboarding-guides', 'list']` | Administrative list queries. |
| `admin.detail(slug)` | `['admin', 'onboarding-guide', slug]` | Administrative detail queries. |
| `admin.stats()` | `['admin', 'onboarding-guides', 'stats']` | Administrative statistics queries. |

The public builders are rooted at `onboardingGuideKeys.all`, while the administrative sub-namespace is separately rooted at `['admin', 'onboarding-guides']`. The shared exported object is still the single source of truth for both areas. A host mutation can therefore invalidate `onboardingGuideKeys.all` to clear public catalog and detail data after a content change.

### `useOnboardingGuides(filters?)`

Loads a paginated or filtered catalog and returns the standard TanStack Query result for `OnboardingGuideListResponse`.

Supported serialized filters are:

| Filter | Query parameter | Behavior |
| --- | --- | --- |
| `search` | `search` | Included when non-empty. |
| `section` | `section` | Included when non-empty. |
| `limit` | `limit` | Included when truthy and converted to text. |
| `offset` | `offset` | Included when truthy and converted to text. |
| `ids` | `ids` | Joined with commas when the array is non-empty. |

The query key always receives an object: when no filters are supplied, the key is equivalent to `onboardingGuideKeys.list({})`. This keeps the unfiltered request distinct from filtered requests while avoiding an undefined key segment.

The hook requests `GET /api/onboarding-guides?` followed by the generated query string. A non-OK response rejects with `Failed to fetch onboarding guides`; successful JSON is treated as `OnboardingGuideListResponse`.

The `ids` behavior is significant. IDs are sent as one comma-separated parameter, and the route uses their presence to select the ID-filtered catalog behavior. Omitting the parameter can produce a platform-scoped catalog rather than the requested ID set, while the cache key would otherwise imply that the result was ID-filtered.

### `useOnboardingGuide(slug)`

Loads one guide by slug and returns the TanStack Query result for `OnboardingGuide`.

The query uses `onboardingGuideKeys.detail(slug || '')` and requests `GET /api/onboarding-guides/{slug}`. A non-OK response rejects with `Failed to fetch onboarding guide`.

The query is enabled only when both conditions hold:

1. `slug` is truthy.
2. The loading scope is not holding requests.

When `slug` is absent, the key still has a deterministic empty-string segment, but no network request is made.

### `useOnboardingGuideSections()`

Loads the available guide sections and returns the TanStack Query result for `OnboardingGuideSectionSummary[]`.

It requests `GET /api/onboarding-guides/sections`, rejects non-OK responses with `Failed to fetch onboarding-guide sections`, and uses `onboardingGuideKeys.sections()` as its cache key. The query explicitly sets `staleTime: 0`, so section data is immediately considered stale after it is fetched and may be refreshed whenever React Query's normal refetch triggers occur.

## Request and Data Flow

A catalog read proceeds through filter normalization, loading-scope gating, cache lookup, route construction, and typed response handling.

```mermaid
sequenceDiagram
    participant View as "Guide view"
    participant Hook as "useOnboardingGuides"
    participant Scope as "Loading scope"
    participant Query as "TanStack Query"
    participant API as "Host onboarding-guide API"

    View->>Hook: Provide optional filters
    Hook->>Scope: Read held state
    alt Loading scope is held
        Scope-->>Hook: held is true
        Hook-->>View: Disabled query state
    else Loading scope is open
        Scope-->>Hook: held is false
        Hook->>Query: Register key and query function
        Query->>API: GET catalog with serialized filters
        API-->>Query: JSON list response or HTTP error
        Query-->>Hook: Cached or refreshed result
        Hook-->>View: data, loading, error, and status
    end
```

For a detail read, the slug is part of both the URL and the cache key. This prevents one guide's response from being reused for another guide.

```mermaid
flowchart TD
    Start["Detail hook receives slug"] --> Gate{{"Slug and loading scope valid?"}}
    Gate -->|"No"| Disabled["Query disabled"]
    Gate -->|"Yes"| Key["Build detail key with slug"]
    Key --> Fetch["Fetch guide detail route"]
    Fetch --> Status{{"HTTP response OK?"}}
    Status -->|"No"| Error["Expose fetch error"]
    Status -->|"Yes"| Decode["Decode OnboardingGuide"]
    Decode --> Result["Expose query result"]
```

## Loading Coordination

Each hook calls `useLoadingScope()` before registering its query. When the returned `held` value is true, the hook disables fetching:

- `useOnboardingGuides` sets `enabled` to `!held`.
- `useOnboardingGuide` sets `enabled` to `!!slug && !held`.
- `useOnboardingGuideSections` sets `enabled` to `!held`.

This allows a surrounding page or transition to own the loading presentation without competing requests. The hook does not manufacture a separate loading screen; consumers continue to use the query result while the loading scope controls whether a request begins.

## Cache and Invalidation Model

The cache hierarchy separates list, detail, and section data while preserving a common invalidation root.

```mermaid
flowchart TD
    Root["onboarding-guides"] --> Lists["list"]
    Lists --> Filtered["filters object"]
    Root --> Details["detail"]
    Details --> Slug["guide slug"]
    Root --> SectionCache["sections"]
    AdminRoot["admin onboarding-guides"] --> AdminLists["admin list"]
    AdminRoot --> AdminDetail["admin guide detail"]
    AdminRoot --> AdminStats["admin stats"]
    Mutation["Administrative mutation"] --> Invalidate["Invalidate shared public root"]
    Invalidate --> Root
```

Because filter objects are included in list keys, each distinct filter combination has an independent cache entry. Consumers should pass stable, semantically equivalent filter values when they expect cache reuse. Administrative code should use the exported builders rather than hand-written arrays.

## Filter Semantics and Edge Cases

- `status` and `platform` are part of the shared `OnboardingGuideFilters` type but are not serialized by this public hook implementation. They may be intended for other host-side or administrative consumers; adding them to this hook requires a coordinated route and cache-contract change.
- `limit` and `offset` are serialized only when truthy. A value of `0` is therefore omitted. This is usually appropriate for a default offset, but callers should not rely on an explicit zero being sent.
- An empty `ids` array is omitted. A non-empty array is serialized as a comma-separated list.
- Query parameters are generated with `URLSearchParams`, so values are URL-encoded by the platform implementation.
- The request URL includes a trailing question mark even when no parameters are added. Hosts should treat `/api/onboarding-guides?` as the catalog route.
- HTTP failures are converted into generic `Error` instances. The hooks do not expose response bodies or status codes through their own error messages.
- Response JSON is asserted to the shared TypeScript contract at the hook boundary; runtime schema validation is not performed here.

## Guide Data Model

A returned `OnboardingGuide` combines several concerns that downstream views may render independently:

- **Identity and ordering:** `id`, `title`, `slug`, `section`, `step_order`, and `section_order`.
- **Written and transcript content:** `content`, `video_summary`, `transcript`, `transcript_words_data`, `srt_content`, and `ai_transcript_formatted`.
- **Video sources:** independent main-video and YouTube URLs, thumbnails, highlight-video metadata, and published `video_bites`.
- **Presentation and discovery:** `featured_image`, `og_image_url`, SEO fields, optional absolute `url`, tags, and platform associations.
- **Workflow:** `status`, `published_at`, author information, custom instructions, configuration, and AI effort score.
- **Audit:** creation and update timestamps plus creator and updater identifiers.

The hooks do not transform this model. They preserve the API payload so catalog and detail consumers can choose the appropriate fields.

## Integration Guidance

When using the module in a catalog consumer:

1. Call `useOnboardingGuides` with only filters supported by the public serializer.
2. Render the query's pending state and error state before reading `data`.
3. Use `data.data` for guide rows and `data.count` for pagination or result totals.
4. Keep pagination values in the filter object so the query key tracks the visible page.

When using the module in a detail consumer:

1. Pass the route slug, or `undefined` while the route is not resolved.
2. Treat the disabled state as expected while the slug is absent or a loading scope is held.
3. Read the complete guide from the query result without assuming optional media or transcript fields are populated.

When implementing host-side mutations:

1. Import and reuse `onboardingGuideKeys`.
2. Invalidate the appropriate administrative key for mutation-specific state.
3. Invalidate `onboardingGuideKeys.all` when a mutation changes public catalog or detail content.

## Operational Considerations

The module has no independent environment variables, database connection, or transport client. Its operational dependency is the host route contract. A deployment that includes the hooks but does not expose the three expected endpoint families will produce query errors rather than a fallback response.

The public hooks are safe to share across application surfaces because they do not expose administrative mutation functions. Administrative behavior remains a host responsibility, while the common key object prevents public and administrative cache state from drifting apart.

## Summary

Onboarding Guides Hooks is a thin, typed React Query adapter for public onboarding-guide reads. Its key design decisions are a shared cache namespace, loading-scope-aware request gating, explicit filter serialization, slug-based detail keys, and host-supplied API routes. The implementation leaves presentation and administration to surrounding modules while providing the stable data and invalidation contract those modules need.

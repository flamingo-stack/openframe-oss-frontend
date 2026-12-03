# Onboarding Guides

The Onboarding Guides module provides the public catalog and article-detail experience for OpenFrame's getting-started content. It is implemented by the reusable `@flamingo-stack/openframe-frontend-core` package and executed by this repository's web application. The module supports both server-rendered host pages and configuration-only embeds that fetch their own content.

The module has two primary views:

- `OnboardingGuidesCatalogView` presents searchable, sectioned guide lists.
- `OnboardingGuideDetailView` presents one guide, its media, article content, author information, and related guides.

The implementation is intentionally embeddable. The views own their content-specific controls and loading states, while the host application supplies route chrome, server-fetched data, endpoint configuration, platform-aware links, and optional rendering slots.

## Module Scope

The module is located in the upstream OpenFrame frontend library at the following verified source files:

- [Catalog view source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/onboarding-guides/onboarding-guides-catalog-view.tsx)
- [Detail view source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/onboarding-guides/onboarding-guide-detail-view.tsx)

The frontend consumes the package version recorded by the repository ecosystem facts:

- Package: `@flamingo-stack/openframe-frontend-core`
- Pinned package URL: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Architecture Overview

The host application composes the reusable views with runtime providers and page-level chrome. Data can enter through server-rendered props or through API endpoints supplied to the views.

```mermaid
flowchart TD
    Host["OpenFrame Web Host"] --> Runtime["Chat Runtime Context"]
    Host --> Catalog["Onboarding Guides Catalog View"]
    Host --> Detail["Onboarding Guide Detail View"]
    Catalog --> CatalogData["Initial Props or Guides Endpoint"]
    Catalog --> Sections["Section Summary Endpoint"]
    Detail --> DetailData["Initial Guide or Guide Endpoint"]
    Catalog --> GuideCard["Onboarding Guide Cards"]
    Detail --> GuideCard
    Detail --> Media["Video, Captions, and Video Bites"]
    Detail --> Markdown["Rich Markdown Renderer"]
    Catalog --> Search["Scoped Document Search"]
    Runtime --> Links["Runtime-Composed Content URLs"]
```

### Host Responsibilities

The host is responsible for:

- Wrapping the catalog in the appropriate page chrome, such as the development-center page layout.
- Supplying initial server-rendered data when using controlled mode.
- Supplying list, section, and detail endpoints when using self-fetching mode.
- Providing route targets for author links and back navigation when the defaults are insufficient.
- Wiring the chat runtime when content links must be composed for a particular platform or deployment.
- Supplying the optional cross-type related-content or FAQ rail to the detail view.

The views are responsible for:

- Fetching data in self-fetching mode.
- Keeping the URL section filter synchronized with catalog state.
- Rendering guide cards, metadata, article content, media, related guides, loading skeletons, and retryable errors.
- Applying consistent empty, loading, and error behavior.

## Catalog View

`OnboardingGuidesCatalogView` is the body of the `/onboarding-guides` experience. It deliberately does not render page chrome. This lets a host reuse the same content view in a development-center page, a tabbed context, or a configuration-only embed.

### Data Modes

The catalog supports two mutually exclusive data strategies.

#### Controlled Server-Rendered Mode

The host supplies:

- `initialGuides`
- `initialSections`
- `initialSection` when a section is selected

The host reads the URL and performs the server-side data work. Selecting a section pushes a new query string, after which the host re-renders the view with new props.

#### Self-Fetching Embed Mode

The host omits the initial guide data and supplies:

- `guidesEndpoint`
- `sectionsEndpoint`

The view reads the `section` query parameter, appends it to the guide endpoint, and refetches guides whenever the selected section changes. The section summary endpoint is fetched separately. The view uses the shared `useSelfFetch` primitive and does not require a host data layer.

### Catalog Data Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Catalog as "Catalog View"
    participant Search as "Document Search"
    participant API as "Guide API"
    participant Host as "Host Router"

    Visitor->>Catalog: Open onboarding guide catalog
    Catalog->>Search: Search onboarding-guides records
    Catalog->>API: Fetch guides and section summaries when self-fetching
    API-->>Catalog: Return guides and counts
    Catalog-->>Visitor: Render controls and grouped guide cards
    Visitor->>Catalog: Select a section
    Catalog->>Host: Push ?section=value
    Host-->>Catalog: Provide new data or trigger self-fetch
    Catalog-->>Visitor: Dim during transition, then render results
```

### Search and Section Filtering

The catalog uses `useDocSearch` with the `onboarding-guides` table identifier. Search results are therefore scoped to onboarding guide content rather than the entire document corpus. The search bar supports result selection through the configured base route.

Section controls are rendered as filter pills. The first option is `All`, followed by section summaries and their counts. Selecting `All` removes the `section` query parameter; selecting a named section writes it to the URL. The active section is read from the URL in self-fetching mode and from `initialSection` in controlled mode.

After data arrives, guides are grouped by `section`. Within each group, guides are sorted by `step_order`, then by title. Sections are sorted by `section_order`, then by section name. This preserves the intended step-by-step reading order and prevents a visual grid from reordering consecutive steps.

### Loading, Empty, and Error States

The catalog uses a view-sized loading representation rather than replacing the page with an unrelated spinner:

- The search bar remains part of the view chrome.
- Section pills render their own loading representation.
- One representative section is rendered with three loading cards.
- A later section change keeps the controls visible and dims the existing content while the request is pending.
- A successful response with no guides renders a graduation-cap empty state.
- A failed self-fetch renders `Failed to load onboarding guides.` with a retry action.

The first-load skeleton is distinguished from a legitimately empty result by checking whether the outer fetch response is still `null`, rather than only checking the normalized guide array.

### Catalog Props

| Prop | Purpose |
| --- | --- |
| `initialGuides` | Server-fetched guides for controlled mode. |
| `initialSections` | Server-fetched section summaries for controlled mode. |
| `initialSection` | Server-selected section in controlled mode. |
| `guidesEndpoint` | Self-fetch endpoint for guide lists. The view appends `?section=` when needed. |
| `sectionsEndpoint` | Self-fetch endpoint for section summaries. |
| `renderCard` | Optional replacement for the default guide-card renderer. |
| `basePath` | Mount path used for fallback links and section navigation. Defaults to `/onboarding-guides`. |

## Detail View

`OnboardingGuideDetailView` renders `/onboarding-guides/<slug>` and supports the same two data strategies as the catalog. Unlike the catalog, the detail view can render its own `PageShell` by default, while still allowing a host to supply an existing page container.

### Data Modes

Controlled mode supplies `initialData`, typically from a server-rendered hub. Self-fetching mode supplies `slug` and `guideEndpoint`; the view constructs the URL and reads the guide with `useSelfFetch`.

The view disables self-fetching while a parent loading scope is active. During that scope it renders an empty guide record so the actual page structure remains stable while each content region draws its own skeleton.

### Detail Rendering Pipeline

```mermaid
flowchart LR
    Request["Guide Request"] --> Read["Read Initial Data or Fetch by Slug"]
    Read --> Loading{"Guide Available?"}
    Loading -->|"No"| Skeleton["Loading Fallback and Field Skeletons"]
    Loading -->|"Yes"| Metadata["Tags and Metadata"]
    Metadata --> Video["Optional Main and Highlight Video"]
    Video --> Body["Markdown Article Body"]
    Body --> Bites["Published Video Bites"]
    Bites --> Author["Author Byline"]
    Author --> Related["Same-Section Related Guides"]
    Related --> Slot["Host Related Content Slot"]
```

### Page Composition

The detail view renders these regions in order:

1. Page title and back button.
2. Entity tags from `onboarding_guide_tags`.
3. Metadata containing section, step, publication date, and author.
4. Optional video content.
5. Markdown article content.
6. Published video bites.
7. End-of-article author byline.
8. Same-section related guides.
9. An optional host-provided related-content or FAQ slot.

The section metadata is displayed as `Section · Step <number>`. Author links are host-provided because public author routes are application-specific.

### Media Handling

The detail view treats the main video URL and YouTube URL as independent sources. Either can cause the video region to render. It also supports a highlight video and published video bites.

The video poster fallback chain is:

1. `main_video_thumbnail`
2. `featured_image`
3. `og_image_url`
4. An Open Graph placeholder generated from the guide title

`useVideoWarmup` preconnects or warms the main video source when available. `useCaptions` derives the main and highlight caption URLs for the `onboarding_guide` entity type. This centralizes caption URL configuration and avoids page-specific caption wiring.

### Markdown and Related Content

The article body is rendered through `RichMarkdownRenderer` by default. Hosts can replace it with a `MarkdownRenderer` component that accepts the article content as a string.

Related guide cards use `resolveContentHref`. When `runtime.composeContentUrl` is available, links can be composed for the current platform; otherwise the view falls back to `basePath` and the guide slug. A `renderRelatedCard` override lets a host replace the default `OnboardingGuideCard` without changing data or loading behavior.

The `relatedContent` slot is rendered after the article and same-section related guides. It is intentionally keyed with a fragment so server-created slot content can cross the React server-component boundary without introducing a DOM wrapper or reconciliation warning.

### Loading and Error Behavior

The detail view preserves its final layout while loading:

- The title, tags, metadata, body, byline, and related cards draw skeletons.
- Optional video and video-bite regions are omitted while loading because their presence depends on guide data.
- A loading announcement is emitted through `LoadingFallback` unless the host already owns the loading scope.
- If loading completes without a guide, the view renders `Guide not found.` with a retry action.

The `shell` prop controls whether the view renders a standalone `PageShell`. Hosts that already provide the page container can set `shell={false}` to render only the content box and avoid nested main regions.

### Detail Props

| Prop | Purpose |
| --- | --- |
| `initialData` | Server-fetched guide for controlled mode. |
| `slug` | Guide slug used by self-fetching mode. |
| `guideEndpoint` | Function that builds the single-guide API URL. |
| `related` | Same-section guides displayed below the article. |
| `authorHref` | Optional public author link. |
| `authorBio` | Explicit author bio override. |
| `fallbackBio` | Platform-aware fallback when the author bio is empty. |
| `MarkdownRenderer` | Optional article renderer override. |
| `renderRelatedCard` | Optional related-card renderer override. |
| `backHref` | Back-link destination; defaults to `basePath`. |
| `backLabel` | Back-link label; defaults to `Back to Getting Started`. |
| `basePath` | Default content route and fallback related-card prefix. |
| `relatedContent` | Host-provided cross-type related-content or FAQ rail. |
| `shell` | Whether to render the standalone page shell; defaults to `true`. |

## Shared Runtime Dependencies

The views assemble several library capabilities rather than duplicating them locally:

- `useChatRuntime` supplies endpoint configuration, content URL composition, and the search source.
- `useSelfFetch` provides endpoint-based loading, error, and reload behavior.
- `useLoadingScope` coordinates parent-owned and view-owned loading states.
- `resolveContentHref` creates platform-aware or relative content links.
- `OnboardingGuideCard` provides the consistent catalog and related-guide presentation.
- `useCaptions`, `useVideoWarmup`, and video-bite helpers provide media behavior.
- `RichMarkdownRenderer` provides the default rich article renderer.
- Shared loading, error, search, filter, page-layout, author, and tag components keep the experience visually consistent with other OpenFrame content surfaces.

The module does not directly own authentication, API transport policy, route definitions, or page-level development-center chrome. Those concerns remain with the host application and runtime providers.

## Integration Guidance

### Choosing a Data Mode

Use controlled mode when the host already has server-side route handling, authorization, caching, or data fetching. It provides the best fit for SSR and lets the host coordinate section changes with its route model.

Use self-fetching mode for configuration-only embeds or hosts that can expose stable API routes but do not have a dedicated data layer. Supply the endpoints explicitly and keep the view mounted under the runtime providers it needs.

### Preserving URL State

Mount the catalog at the same `basePath` used to build guide-card links. The catalog owns only the `section` query parameter; hosts should preserve unrelated query parameters when integrating it into a larger route.

### Preserving Loading Geometry

Do not wrap the views in an unrelated loading placeholder that changes their dimensions. Both views intentionally render their real structure with skeleton content. For the detail view, omit the shell only when the parent layout already supplies the page container.

### Extending Presentation Safely

Prefer `renderCard`, `renderRelatedCard`, and `MarkdownRenderer` for presentation changes. Prefer host props and runtime configuration for routes, author destinations, endpoint construction, and platform-specific copy. Avoid modifying shared page-layout behavior to solve a concern that is local to this module.

## Operational Considerations

- A missing guide is distinguishable from a failed request in the detail view and produces a retryable error surface.
- A failed guide-list request is distinguishable from an empty catalog and produces a retryable error surface.
- Section filtering is server-side or endpoint-side; the catalog only groups and orders the returned rows.
- The catalog reads all returned guides and does not implement page-size pagination.
- Optional media is rendered only when its corresponding guide fields are present.
- Related links may be platform-aware when `runtime.composeContentUrl` is configured; otherwise they remain relative to `basePath`.
- The library source is maintained in the separate OpenFrame frontend library repository, while this application consumes the pinned package artifact listed above.

## Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `OnboardingGuidesCatalogView` | Catalog controls, search, section filtering, grouping, ordering, cards, empty state, loading state, and list-fetch errors. |
| `OnboardingGuideDetailView` | Guide detail layout, data loading, metadata, media, markdown, author presentation, related guides, host slot, and detail-fetch errors. |
| `OnboardingGuide` | Shared guide entity shape used by catalog rows, detail content, cards, authors, tags, and media. |
| `OnboardingGuideCard` | Reusable guide-card presentation used in the catalog and related-guide list. |
| `useSelfFetch` | Controlled endpoint fetch lifecycle and retry support. |
| `useLoadingScope` | Coordination between host loading scopes and view-owned skeleton rendering. |
| `useChatRuntime` | Runtime endpoints, content URL composition, and search source. |

## Summary

Onboarding Guides is a composable content module rather than a standalone route implementation. Its catalog owns discovery and section navigation, while its detail view owns article presentation and media. Both can be server-fed or self-fetching, both preserve layout during loading, and both defer deployment-specific routing and platform concerns to the host runtime. This separation allows the same guide experience to be reused across the OpenFrame web application and compatible embeds without duplicating content, loading, or error behavior.

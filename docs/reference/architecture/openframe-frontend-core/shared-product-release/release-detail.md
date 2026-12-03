# Release Detail

The Release Detail module provides a reusable client-side page for displaying one product release. It is implemented by `ReleaseDetailPage` in the OpenFrame Frontend Core library and is consumed by applications that use the `@flamingo-stack/openframe-frontend-core` package.

The page combines release metadata, rich Markdown content, media, changelog entries, linked roadmap and delivery work, and external documentation links. It can run as a standalone page or inside a host-provided layout, and it supports server-prefetched data as well as client-side fetching.

Source implementation: [release-detail-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/product-release/release-detail-page.tsx)

## Purpose And Scope

Release Detail is responsible for the presentation and orchestration of a single release record. It does not define a release-management backend or persist changes to the release itself. Instead, it:

- Resolves a release by slug from a configurable endpoint.
- Supports an optional prefetched release for server-rendered, RSC, or administrative preview flows.
- Presents release identity, tags, type, status, date, author, summary, content, media, videos, and changelog sections.
- Optionally loads related roadmap and delivery tasks.
- Delegates Markdown, roadmap, delivery, and video presentation to injectable components when a host needs application-specific behavior.
- Provides loading, not-found, progressive-disclosure, and empty-content states.
- Supports standalone page chrome or embedding inside an existing host layout.

## Architecture Overview

The page is an orchestration component. Its primary responsibilities are data acquisition, normalization, conditional rendering, and coordination of host-provided slots.

```mermaid
flowchart LR
    Host["Host Application"] --> Page["ReleaseDetailPage"]
    Page --> ReleaseFetch["Release Fetch"]
    Page --> TaskFetch["Roadmap And Delivery Fetches"]
    Page --> Metadata["Release Metadata"]
    Page --> Content["Markdown Content"]
    Page --> Media["Media And Video"]
    Page --> Changelog["Changelog Sections"]
    Page --> Links["Related Links"]
    ReleaseFetch --> Endpoint["Release Endpoint"]
    TaskFetch --> RoadmapEndpoint["Roadmap Endpoint"]
    TaskFetch --> DeliveryEndpoint["Delivery Endpoint"]
    Content --> Markdown["Markdown Renderer"]
    Media --> VideoSection["Video Display Slot"]
    Host --> Injected["Injectable Sections"]
    Injected --> Page
```

The implementation comes from the OpenFrame Frontend Core artifact rather than from a local application feature. The application supplies configuration and optional rendering components; the shared library supplies the default page behavior and visual composition.

## Component Relationships

### Page Container

`ReleaseDetailPage` builds a `PageLayout` containing the release view. The page is wrapped in `PageShell` by default. When `shell` is `false`, it renders a padding container instead, which prevents a host that already owns the page container from receiving a nested main layout.

The page can also render an optional `relatedContent` slot after the article body. The slot is wrapped in a keyed Fragment so it can safely participate in static page children and does not add a DOM element.

### Data And Presentation Components

The page composes the following shared capabilities:

- `useSelfFetch` loads the release record and supports seeded initial data.
- `contentFetch` retrieves linked roadmap and delivery records.
- `useCaptions` derives caption URLs from release caption fields when the host does not supply explicit URLs.
- `EntityTagBadges` renders product release tags.
- `EntityMetadataValueCell` renders release type, status, and date.
- `EntityMetadataAuthorCell` renders author information and an optional author link.
- `MediaGalleryStrip` renders release media.
- `RichMarkdownRenderer` is the default Markdown implementation.
- `Video` is the fallback video renderer when no `VideoDisplaySection` is injected.
- `ReleaseChangelogSection` renders breaking changes, features, bugs, and improvements.
- `FadePreview` provides collapsed previews for delivery records.
- `LoadingFallback` and skeleton components provide the loading experience.

## Public Contracts

### ReleaseDetailPageProps

`ReleaseDetailPageProps` is the main integration contract.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `slug` | `string` | None | Identifies the release to fetch. |
| `initialData` | `unknown` | None | Prefetched release data that skips the initial release request. |
| `endpoint` | `string` | `/api/releases` | Base endpoint for a single release. The encoded slug is appended. |
| `MarkdownRenderer` | Component | Rich Markdown renderer | Renders release Markdown content. |
| `RoadmapSection` | Component | None | Renders linked roadmap items. |
| `DeliverySection` | Component | None | Renders completed and in-progress delivery items. |
| `VideoDisplaySection` | Component | None | Replaces the built-in video arrangement. |
| `roadmapApiEndpoint` | `string` | `/api/roadmap` | Endpoint for linked roadmap task lookup. |
| `deliveryApiEndpoint` | `string` | `/api/delivery` | Endpoint for linked delivery task lookup. |
| `backButton` | Object or `false` | Back to home | Configures or hides the back button. |
| `authorHref` | `string` | None | Target for the author metadata link. |
| `relatedContent` | `ReactNode` | None | Host-owned content rendered below the article body. |
| `shell` | `boolean` | `true` | Controls whether the standalone page shell is rendered. |

The release record is intentionally treated as a loosely shaped object at the page boundary. The component reads known fields and casts them to shared types such as `EntityAuthor`, `ChangelogEntry`, `VideoTeaser`, and `RoadmapItem`.

### MarkdownRendererProps

`MarkdownRendererProps` contains one property:

- `content`: the Markdown string to render.

The default is `RichMarkdownRenderer`, which supports the shared rich Markdown behavior. A host can inject another renderer for a different presentation or host-specific data integration.

### RoadmapSectionProps

`RoadmapSectionProps` contains:

- `items`: the resolved `RoadmapItem` array.
- `isLoading`: whether linked roadmap tasks are being fetched.
- `onItemUpdate`: an optional callback for replacing an updated item in the page state.

### DeliverySectionProps

`DeliverySectionProps` contains:

- `data`: either `DeliveryResponse` or `null`.
- `isLoading`: whether linked delivery tasks are being fetched.

### VideoDisplaySectionProps

The optional video slot receives URLs and display metadata for the release. It may receive a primary video, YouTube URL, highlight video and thumbnail, summary, video bites, captions, and a release-specific bites navigation target. The page also supplies an author-derived profile when available.

## Release Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Page as Release Detail Page
    participant Release as Release Endpoint
    participant Roadmap as Roadmap Endpoint
    participant Delivery as Delivery Endpoint
    participant View as Page Sections
    Host->>Page: Provide slug or initial data
    alt Prefetched data exists
        Page->>View: Render seeded release without initial fetch
    else Slug exists
        Page->>Release: Fetch encoded slug
        Release-->>Page: Release record or error
    else No slug and no seed
        Page->>View: Render not-found state
    end
    Page->>Page: Inspect linked roadmap and delivery task IDs
    opt Roadmap section and linked tasks exist
        Page->>Roadmap: Fetch task IDs
        Roadmap-->>Page: Roadmap items
    end
    opt Delivery section and linked tasks exist
        Page->>Delivery: Fetch task IDs
        Delivery-->>Page: Completed and in-progress items
    end
    Page->>View: Render metadata, content, media, and links
```

### Release Fetching

The release request is created as follows:

1. If `initialData` is not `null` or `undefined`, it becomes the fetch seed.
2. If `slug` exists, the page requests the configured endpoint followed by `encodeURIComponent(slug)`.
3. If there is no slug, the request URL is `null`, so no release request is made.
4. The loading state remains active while the release is being read, unless seeded data is already available.
5. A failed request or absent release produces the `Release Not Found` view after loading completes.

Passing `null` explicitly as `initialData` is treated as no seed. This is important because a seeded `null` value would otherwise prevent the client fetch and permanently produce a not-found result.

### Linked Task Fetching

Roadmap and delivery requests are separate from the main release request. They are performed only when:

- A release has resolved.
- The page is not inside a loading scope.
- The release contains linked task IDs.
- The corresponding rendering component was provided.

Task IDs are joined into a comma-separated `task_ids` query parameter. Non-successful responses are not passed into the renderers. Roadmap failures become an empty item list, while delivery payloads are normalized so `completed` and `inProgress` are always arrays when a successful response is present.

Each effect run has a cancellation flag. If the release changes or the effect is cleaned up, a superseded request cannot update the current release's roadmap or delivery state.

## Rendering Lifecycle

```mermaid
flowchart TD
    Start["Page Mounted"] --> Seed["Resolve Initial Data"]
    Seed --> Request["Fetch Release If Needed"]
    Request --> Loading["Render Loading Scope"]
    Loading --> Resolved["Release Resolved"]
    Resolved --> Linked["Fetch Linked Tasks"]
    Linked --> Main["Render Release Sections"]
    Request --> Failure["Request Failed Or Release Missing"]
    Failure --> NotFound["Render Release Not Found"]
    Resolved --> Optional["Render Optional Sections"]
    Optional --> Progressive["Apply Changelog And Delivery Previews"]
    Main --> EndState["Interactive Release Detail"]
    Progressive --> EndState
```

### Loading Behavior

The page uses an empty release object while loading so structural components can draw their own skeletons. The loading state is true when the surrounding loading scope is active or when the release request is still pending without a resolved release.

Loading behavior includes:

- Title skeleton lines responsive to viewport size.
- Skeleton tag badges capped to the normal tag row.
- Metadata cells that preserve the final grid shape.
- A media gallery placeholder while the release is loading.
- A summary skeleton when the summary is expected.
- A single page-level loading announcement through `LoadingFallback`.
- Optional record-dependent sections omitted until release data exists.

When `initialData` is provided, the page does not flash the loading state because the seeded release is available immediately.

### Not-Found Behavior

The not-found state is rendered when loading has finished and either the release request failed or no release is available. It contains the heading `Release Not Found` and a secondary explanation that the requested release does not exist.

## Displayed Release Sections

### Identity And Metadata

The page title is taken from `title`, with `version` displayed as the subtitle. A configurable back button is rendered by `PageLayout`; by default it navigates to `/` with the label `Back to home`.

The metadata grid displays:

- Release type from `release_type`.
- Release status from `release_status`.
- Formatted release date from `release_date`.
- Author information from the shared `EntityAuthor` shape.

Author linking is conditional. The supplied `authorHref` is used only when the release has an author name; otherwise the author is rendered as the legacy unknown-author state.

### Tags, Summary, And Content

Product release tags are displayed through `EntityTagBadges` with a maximum of three visible badges. The summary is rendered only when present. Release body content is rendered through the selected Markdown renderer and is omitted when the content field is empty.

### Media And Captions

Release media is rendered by `MediaGalleryStrip`. The page reads media entries containing an optional ID, media type, media URL, and optional title.

Caption URLs are selected in this order:

1. Explicit `captionsUrl` or `highlightCaptionsUrl` fields from the release record.
2. URLs derived by `useCaptions` from the release's caption fields.

This allows a host to enrich the release while retaining a shared fallback for embedders.

### Video Content

If a host provides `VideoDisplaySection`, the page delegates the complete video experience to that component. Otherwise, the fallback behavior is:

- Render the YouTube video when `youtube_url` exists.
- Otherwise render the primary video from `main_video_url`.
- Render the highlight video when `highlight_video_url` exists.
- Apply the highlight thumbnail and caption URL when available.

The fallback uses the shared `Video` component so YouTube, HLS, and MP4 presentation follows the library's common video behavior.

### Changelog

Four changelog collections are supported:

- `breaking_changes`
- `features_added`
- `bugs_fixed`
- `improvements`

Breaking changes are rendered as critical information with an alert icon and warning card. The changelog section for breaking changes remains fully expanded. Features, bugs, and improvements use progressive disclosure: the first entry is shown initially and additional entries can be expanded.

The visual taxonomy is consistent across sections: alert for breaking changes, sparkle for features, wrench for bugs, and trend arrow for improvements.

### Roadmap And Delivery Sections

Roadmap items are shown only when a `RoadmapSection` component is supplied and the release contains linked roadmap task IDs. The page passes an update callback that replaces the matching item by ID.

Delivery records are shown only when a `DeliverySection` component is supplied and linked delivery tasks resolve. Completed and in-progress records are rendered inside a fixed-height `FadePreview`. The preview keeps loading and loaded layouts aligned and allows users to expand long lists.

### Related Links

The related-links card can include:

- GitHub release URLs from `github_releases`.
- Knowledge base paths or absolute URLs from `knowledge_base_links`.
- A migration guide from `migration_guide_url`.
- General documentation from `documentation_url`.

Relative knowledge base paths are prefixed with `/knowledge-base`. Absolute paths are used as supplied. External GitHub, migration, and documentation links open in a new tab with a `noopener noreferrer` relationship.

## State And Error Handling

The page keeps the following local state:

| State | Purpose |
| --- | --- |
| `roadmapTasks` | Resolved roadmap items for the current release. |
| `deliveryData` | Normalized completed and in-progress delivery items. |
| `roadmapLoading` | Loading indicator for the roadmap request. |
| `deliveryLoading` | Loading indicator for the delivery request. |
| `scoped` | Indicates that the surrounding loading scope controls the page skeleton. |

The linked-task effect catches request errors, logs the error, and clears both task loading flags. A cancelled effect exits before applying any result, preventing stale data from a previous release from appearing in the current view.

The page does not throw an error for a failed linked-task request. Instead, it renders the main release and leaves the affected optional section empty.

## Integration Guidance

### Standalone Page

Use the default shell when the release page owns its route-level layout. Supply a slug and, if needed, override the release endpoint:

```tsx
<ReleaseDetailPage slug={releaseSlug} endpoint="/api/releases" />
```

### Prefetched Or Administrative Preview

Use `initialData` when a host already has the release record. This avoids the first client fetch and prevents a loading flash:

```tsx
<ReleaseDetailPage initialData={release} slug={release.slug} />
```

### Embedded Page

Set `shell` to `false` when the host already provides the page container. The page then renders its content padding without introducing a nested main layout:

```tsx
<ReleaseDetailPage slug={releaseSlug} shell={false} relatedContent={relatedContent} />
```

### Injectable Sections

Provide host-specific components when roadmap, delivery, video, or Markdown behavior is application-owned. The page remains responsible for fetching and passing normalized values, while the injected components own their visual details.

```tsx
<ReleaseDetailPage
  slug={releaseSlug}
  MarkdownRenderer={ProductMarkdownRenderer}
  RoadmapSection={RoadmapItems}
  DeliverySection={DeliveryItems}
  VideoDisplaySection={ReleaseVideos}
/>
```

## Design Constraints And Maintenance Notes

- Keep `ReleaseDetailPage` focused on orchestration rather than duplicating host-specific business logic.
- Preserve the `initialData == null` distinction so an explicit no-data value does not disable fetching.
- Keep linked-task writes guarded by effect cancellation when changing request dependencies.
- Normalize delivery response arrays before rendering because the delivery section reads both arrays directly.
- Preserve the distinction between optional record-dependent content and loading structure; optional sections should not create layout shifts during the initial read.
- Use shared entity, author, roadmap, delivery, video, and Markdown types where available instead of creating structurally similar local types.
- When changing a public prop, update all host adapters that inject the affected section.
- Keep the external source reference aligned with the exact library revision used by the application.

## Summary

Release Detail is the shared product-release detail surface for OpenFrame applications. It coordinates release retrieval, responsive loading states, metadata and content presentation, media and captions, changelog disclosure, linked work, and related resources. Its injectable sections and shell controls allow the same page implementation to serve standalone routes, embedded experiences, server-prefetched previews, and host-specific content systems without duplicating the core release workflow.

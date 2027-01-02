# Release Detail Page

The Release Detail Page is the single-release presentation surface for OpenFrame product releases. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and rendered by applications in the OpenFrame OSS Frontend repository. The page loads a release by slug, presents release metadata and rich content, and optionally enriches the view with videos, changelog entries, roadmap work, delivery work, and related links.

The implementation is maintained in the [release-detail-page.tsx source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/product-release/release-detail-page.tsx).

## Purpose and Responsibilities

The Release Detail Page is responsible for:

- Resolving one release from a configurable endpoint and URL-safe slug.
- Supporting server-rendered, React Server Component, and admin-preview data through `initialData`.
- Rendering a consistent page shell, title, subtitle, navigation control, tags, metadata, media, summary, video, Markdown, changelog, and related-link regions.
- Fetching linked roadmap and delivery tasks only when the host supplies the corresponding rendering slot.
- Providing injectable renderers and sections so a host can adapt Markdown, roadmap, delivery, and video presentation without replacing the page's data and loading lifecycle.
- Maintaining a stable loading experience with scoped skeletons and fixed-height previews.
- Handling missing releases and failed reads with a not-found state.
- Supporting authenticated embedded deployments through the shared `contentFetch` and self-fetch infrastructure.

The page is a display and orchestration component. It does not define the release API schema, roadmap table UI, delivery table UI, or host-specific related-content rail; those are supplied by the release data, shared frontend primitives, and optional injected components.

## Position in the Frontend

The OpenFrame OSS Frontend consumes the Release Detail Page from the OpenFrame OSS Library's frontend-core artifact. The repository's ecosystem metadata identifies the dependency as `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend application"] --> ReleasePage["Release Detail Page"]
    ReleasePage --> FrontendCore["OpenFrame frontend-core artifact"]
    FrontendCore --> ContentApi["Release content API"]
    FrontendCore --> RoadmapApi["Roadmap API"]
    FrontendCore --> DeliveryApi["Delivery API"]
    FrontendCore --> RuntimeAuth["Embed authentication runtime"]
    ReleasePage --> SharedUi["Shared layout and UI primitives"]
    ReleasePage --> HostSlots["Optional host renderers and content slots"]
```

## Component Architecture

The page is a client component and uses a layered composition model:

1. **Page orchestration** — `ReleaseDetailPage` resolves data, derives fields, controls loading, and coordinates linked-task requests.
2. **Page chrome** — `PageShell` optionally supplies the standalone container, while `PageLayout` renders the title, subtitle, loading treatment, and back navigation.
3. **Release identity** — tags, metadata cells, author metadata, release date formatting, and the media gallery establish the release context.
4. **Content presentation** — summary text, optional videos, rich Markdown, and changelog sections render the release body.
5. **Operational context** — optional roadmap and delivery sections show linked work items.
6. **Navigation context** — GitHub releases, knowledge-base articles, migration guides, documentation links, and related content connect the release to further resources.

```mermaid
flowchart TD
    Page["ReleaseDetailPage"] --> Fetch["Release read and loading state"]
    Page --> Shell["PageShell or padding-only host container"]
    Shell --> Layout["PageLayout"]
    Layout --> Identity["Tags, metadata, author, media"]
    Layout --> Summary["Release summary"]
    Layout --> Video["Video display or default video fallback"]
    Layout --> Markdown["Markdown renderer"]
    Layout --> Changelog["Changelog sections"]
    Layout --> Roadmap["Optional roadmap section"]
    Layout --> Delivery["Optional delivery section"]
    Layout --> Links["Related links"]
    Layout --> Related["Related-content slot or shared suggestions"]
```

## Public Component Contracts

### ReleaseDetailPageProps

`ReleaseDetailPageProps` is the primary integration contract.

| Prop | Purpose | Default or behavior |
| --- | --- | --- |
| `slug` | Identifies the release to fetch. | No request is made when absent. |
| `initialData` | Supplies a pre-fetched release for SSR, RSC, or preview use. | Skips the initial release fetch when non-null. |
| `endpoint` | Base release GET endpoint. | `/api/releases`; the slug is URL-encoded and appended. |
| `MarkdownRenderer` | Replaces the default rich Markdown renderer. | Defaults to `RichMarkdownRenderer`. |
| `RoadmapSection` | Renders linked roadmap items. | Roadmap requests are skipped when absent. |
| `DeliverySection` | Renders completed and in-progress delivery work. | Delivery requests are skipped when absent. |
| `VideoDisplaySection` | Supplies a host-specific video tab or presentation surface. | The page uses the built-in `Video` fallback when absent. |
| `roadmapApiEndpoint` | Base endpoint for linked roadmap tasks. | `/api/roadmap`. |
| `deliveryApiEndpoint` | Base endpoint for linked delivery tasks. | `/api/delivery`. |
| `backButton` | Configures or disables back navigation. | `{ label: 'Back to home', href: '/' }`; `false` hides it. |
| `authorHref` | Link target for the author metadata cell. | Used only when an author has a name. |
| `relatedContent` | Host-provided content rendered after the article body. | Falls back to shared product-release suggestions. |
| `shell` | Controls whether the page owns the outer shell. | `true`; `false` renders a padding-only container. |

The source also defines `VideoDisplaySectionProps` for the injectable video region, including full and highlight video URLs, thumbnails, captions, video bites, title, and release navigation target.

### MarkdownRendererProps

`MarkdownRendererProps` contains one field:

- `content: string` — release Markdown to render.

The default renderer is `RichMarkdownRenderer`, which provides the library's rich-link, embedded-media, and social-card behavior. A host may inject a renderer when it needs different sanitization, styling, or data access.

### RoadmapSectionProps

`RoadmapSectionProps` contains:

- `items: RoadmapItem[]` — normalized roadmap tasks returned by the roadmap endpoint.
- `isLoading: boolean` — linked-task loading state.
- `onItemUpdate?: (item: RoadmapItem) => void` — optional callback used to replace an updated task in local page state.

### DeliverySectionProps

`DeliverySectionProps` contains:

- `data: DeliveryResponse | null` — normalized completed and in-progress delivery collections.
- `isLoading: boolean` — delivery-task loading state.

The page normalizes missing `completed` and `inProgress` fields to empty arrays before rendering, preventing malformed successful responses from causing render-time failures.

## Release Data Used by the Page

The release object is intentionally read as a loose record and then field-cast into shared types. The page consumes these groups of fields:

| Data group | Fields |
| --- | --- |
| Identity | `id`, `slug`, `title`, `version`, `summary`, `content` |
| Classification | `release_type`, `release_status`, `release_date`, `product_release_tags` |
| Author | `author` |
| Media | `release_media` |
| Video | `youtube_url`, `main_video_url`, `highlight_video_url`, `highlight_video_thumbnail`, `video_bites` |
| Captions | `captionsUrl`, `highlightCaptionsUrl`, and release SRT fields consumed by `useCaptions` |
| Changelog | `breaking_changes`, `features_added`, `bugs_fixed`, `improvements` |
| Linked work | `clickup_roadmap_tasks`, `clickup_delivery_tasks` |
| External references | `github_releases`, `knowledge_base_links`, `migration_guide_url`, `documentation_url` |

The shared `EntityAuthor`, `RoadmapItem`, `ChangelogEntry`, `DeliveryResponse`, `TagAssoc`, and `VideoTeaser` types keep the page aligned with the broader frontend-core data model.

## Release Read and Loading Lifecycle

The primary release read uses `useSelfFetch`. The request URL is formed as follows:

```text
<endpoint>/<encodeURIComponent(slug)>
```

The default endpoint is `/api/releases`. When `initialData` is supplied, it becomes the fetch seed and prevents the first client request. A literal `null` is treated as no seed so that a host can represent "no server data" without permanently forcing the not-found state.

A slug-less, seed-less mount performs no release request. If the page is not loading and either the fetch reports an error or no release exists, it renders a not-found state with the title `Release Not Found`.

The page combines two loading sources:

- The page's own `isLoading` state when no release object has arrived.
- The surrounding `useLoadingScope()` state, which lets a host render the page as part of a larger skeleton scope.

While loading, the page uses `EMPTY_RELEASE` as a shape-preserving placeholder. The title, metadata cells, tags, summary, and media gallery can therefore render their own skeletons without inventing partial release values. Optional record-dependent sections remain hidden until release data is available.

```mermaid
stateDiagram-v2
    [*] --> RequestDecision
    RequestDecision --> Seeded: "initialData is present"
    RequestDecision --> Fetching: "slug is present and no seed"
    RequestDecision --> NotFound: "no slug and no seed"
    Fetching --> Loaded: "release response succeeds"
    Fetching --> NotFound: "error or empty response"
    Seeded --> Loaded
    Loaded --> LinkedTaskReads: "optional linked task arrays exist"
    LinkedTaskReads --> Rendered
    Loaded --> Rendered: "no linked task reads"
    Rendered --> [*]
    NotFound --> [*]
```

## Linked Roadmap and Delivery Requests

After the release read resolves, an effect inspects the release's linked task arrays. It performs a request only when both conditions are true:

1. The release contains at least one linked task identifier.
2. The matching rendering component was supplied by the host.

Roadmap identifiers are joined into a `task_ids` query parameter and fetched from `roadmapApiEndpoint`. A successful response reads its `items` array; a non-success response produces an empty roadmap result rather than passing an error envelope into the renderer.

Delivery identifiers use the same query convention and are fetched from `deliveryApiEndpoint`. Successful delivery data is normalized to `{ completed, inProgress }`, with missing arrays replaced by empty arrays.

Each effect run has a cancellation flag. This prevents an older release request from painting stale roadmap or delivery rows after a newer release has resolved, and prevents a superseded request from clearing loading state belonging to the live request.

```mermaid
sequenceDiagram
    participant Page as Release Detail Page
    participant Release as Release endpoint
    participant Roadmap as Roadmap endpoint
    participant Delivery as Delivery endpoint
    participant Host as Injected sections
    Page->>Release: GET endpoint plus encoded slug
    Release-->>Page: Release record
    alt Release has roadmap links and RoadmapSection exists
        Page->>Roadmap: GET task_ids list
        Roadmap-->>Page: Items or non-success response
        Page->>Host: Render roadmap items and loading state
    end
    alt Release has delivery links and DeliverySection exists
        Page->>Delivery: GET task_ids list
        Delivery-->>Page: Completed and in-progress items
        Page->>Host: Render delivery data and loading state
    end
```

## Page Regions and Rendering Rules

### Header and Identity

`PageLayout` receives the release title and, after loading, a subtitle in the form `Version: <version>`. The title can wrap and has responsive skeleton line counts for phone, medium, and large layouts. The back button uses `router.push` and can be configured, hidden, or left at its default home destination.

The identity region includes:

- Up to three product-release tags, followed by a count badge when more exist.
- Release type, status, and formatted release date.
- A shared author cell using `EntityMetadataAuthorCell`.
- A `MediaGalleryStrip` for release media and its lightbox or inline-clip behavior.

The author cell preserves an `Unknown Author`-style rendering when the release has no author. An author link is supplied only when the author has a usable name and the host supplied `authorHref`.

### Summary and Article Content

The summary is rendered as prominent text when present. During loading it uses responsive line skeletons; an empty summary is omitted after loading.

The article body is rendered only when `content` is present and is marked as an optional loading region. The page passes the body to the injected Markdown renderer or to the default `RichMarkdownRenderer`.

### Video Presentation

Video content is optional and is not rendered while the release is loading. If `VideoDisplaySection` is supplied, it receives the release's full video, YouTube, highlight, thumbnail, captions, and video-bite data. Published video bites are filtered before they reach the injected section, and author information is converted to the strip profile format.

Without an injected section, the page uses the shared `Video` component:

- YouTube content takes precedence over `main_video_url`.
- `main_video_url` is rendered when no YouTube URL exists.
- `highlight_video_url` is rendered independently and may include a poster and captions.

Caption URLs supplied directly by the release take precedence. Otherwise, `useCaptions().forEntity('product_release', ...)` derives URLs from the release's caption fields and runtime caption configuration.

### Changelog

The page renders four changelog categories:

- **Breaking Changes** — uses warning styling and remains fully expanded because it is critical upgrade information.
- **Features Added** — uses the sparkles icon and preview-first disclosure.
- **Bugs Fixed** — uses the wrench icon and preview-first disclosure.
- **Improvements** — uses the trending-up icon and preview-first disclosure.

The three non-breaking categories show the first entry and progressively disclose the remainder through a `Show N more` / `Show less` interaction supplied by `ReleaseChangelogSection`. Each category receives the active Markdown renderer.

### Related Work

Roadmap work appears only when a host supplies `RoadmapSection` and the linked-task read is loading or returned items. Delivery work appears only when `DeliverySection` is supplied and the response contains completed or in-progress items.

Delivery content uses a 300-pixel collapsed `FadePreview`. The loading preview is given the same fixed frame as the loaded preview so the page does not jump when delivery rows arrive. The loaded preview masks all but the first item and resets when the delivery count changes.

### Related Links

The related-links card is omitted when no link source is present. Supported sources are:

- GitHub release URLs, rendered as external links with the GitHub brand icon.
- Knowledge-base paths or absolute URLs. Relative paths are prefixed with `/knowledge-base`.
- Migration guide URLs.
- Documentation URLs.

External links use a new tab and `noopener noreferrer` where the link is explicitly treated as an external GitHub release. Markdown address links are used for migration and documentation URLs so the shared link policy remains in effect.

### Host Content Slot

The `relatedContent` slot is rendered after the article body and page sections, inside `PageLayout`. It is intended for a host's author byline, related-content rail, or FAQ content. When omitted, the page renders `SharedRecordSuggestions` for the current `product_release` identifier.

The slot is wrapped in a keyed `Fragment`. This produces no extra DOM but protects React reconciliation across server-component boundaries when a future host supplies a server-built slot.

## Fetch and Interaction Flow

```mermaid
flowchart TD
    Start["Open release route"] --> Input["Resolve slug, endpoint, and optional seed"]
    Input --> SeedCheck{{"Seed supplied?"}}
    SeedCheck -->|"Yes"| UseSeed["Use initialData and skip first release fetch"]
    SeedCheck -->|"No"| SlugCheck{{"Slug supplied?"}}
    SlugCheck -->|"No"| Missing["Render Release Not Found"]
    SlugCheck -->|"Yes"| Read["Fetch encoded slug from release endpoint"]
    UseSeed --> Build["Derive release fields"]
    Read --> ReadCheck{{"Read succeeded?"}}
    ReadCheck -->|"No"| Missing
    ReadCheck -->|"Yes"| Build
    Build --> Identity["Render title, tags, metadata, media, and summary"]
    Identity --> Optional["Render videos, Markdown, changelog, links, and host slot"]
    Optional --> TaskCheck{{"Linked tasks and injected sections?"}}
    TaskCheck -->|"Yes"| Tasks["Fetch and normalize roadmap or delivery data"]
    TaskCheck -->|"No"| Complete["Finish page"]
    Tasks --> Complete
```

## Error and Concurrency Behavior

The page intentionally treats linked-task failures as empty optional content rather than as a failure of the release page itself. Non-OK roadmap and delivery responses are not parsed as domain data. Unexpected exceptions clear the linked-task loading flags and are logged with `console.error`.

Release-level errors and missing release data are different: once the page is no longer loading, either condition produces the not-found presentation. A seeded release avoids a loading flash because `useSelfFetch` is not waiting for a client read.

The linked-task effect is safe across release changes. Its cancellation guard protects every state update after an asynchronous request, including result data and loading flags. This is important when a route transition or refetch causes two request pairs to overlap.

## Integration Guidance

### Standalone Page

Use the default shell when the Release Detail Page owns the page container and navigation context. Configure `slug` and, when necessary, `endpoint`.

### Embedded Page

Set `shell={false}` when the host already provides the outer page or `main` container. The component then renders only its internal padding box and avoids nested page shells.

For authenticated embeds, configure the endpoint base URL while continuing to use the library's `contentFetch` path. The shared embed authentication adapter carries bearer credentials and refresh behavior; callers do not need to provide a custom fetcher prop.

### Server-Provided Data

Pass `initialData` for SSR, RSC, or admin-preview scenarios. Use `undefined` when no seed exists; do not pass `null` as a seed, because the component treats `null` as no initial data and proceeds through its normal no-data behavior.

### Host-Specific Sections

Inject `MarkdownRenderer`, `VideoDisplaySection`, `RoadmapSection`, or `DeliverySection` only when the host needs a different presentation. The page will avoid fetching roadmap or delivery data when the corresponding renderer is absent, which prevents unnecessary network work.

## Operational Invariants

- The release request is self-managed by `useSelfFetch`; the page does not accept a host hook.
- Release slugs are URL-encoded before being appended to the endpoint.
- A release with no slug and no seed does not trigger a request.
- A non-null seed suppresses the initial release fetch.
- Optional sections do not appear during the page's release-loading state unless they are part of the page skeleton.
- Roadmap and delivery requests require both linked task identifiers and matching injected sections.
- Failed linked-task responses never become renderer input.
- Delivery payload arrays are normalized before render.
- Older linked-task requests cannot overwrite newer release state.
- Breaking changes are emphasized and fully expanded; other changelog categories use progressive disclosure.
- The default related-content fallback is scoped to the current `product_release` record.
- `shell={false}` prevents a nested standalone page container.

## Maintenance Notes

Changes to the release data contract should be reflected in the shared product-release types rather than introducing inline shadow types. In particular, roadmap items should continue using the canonical `RoadmapItem` shape, and authors should continue using `EntityAuthor`.

When adding a release field, decide whether it belongs to the release fetch, an optional linked-task request, or an injectable host concern. Keep host-specific rendering in an injected section or slot when it does not apply to every consumer. Preserve the loading-scope behavior and optional-region markers when adding content so embedded pages retain stable skeletons and avoid layout shifts.

For source-level implementation details, consult the [versioned Release Detail Page implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/product-release/release-detail-page.tsx).

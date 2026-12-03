# Types Blog

The Types Blog module defines the shared TypeScript contract for blog content across OpenFrame frontend applications. It models blog posts, authors, categories, tags, media assets, platform associations, filtering, pagination, dashboard statistics, content authoring, and SEO analysis.

The module is implemented in the OpenFrame Frontend Core package and consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its source of truth is [`blog.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/blog.ts).

## Purpose and Scope

Types Blog is a type-only boundary between blog-related data producers and consumers. It does not fetch data, render pages, validate input at runtime, or persist records. Instead, it gives those layers a consistent vocabulary for:

- Representing complete blog posts and lightweight post summaries.
- Describing authors and the author metadata used by public content and SEO markup.
- Connecting posts to categories, tags, and platforms.
- Representing uploaded media and SEO analysis results.
- Structuring create and update forms.
- Expressing list queries, search parameters, filters, pagination, and dashboard statistics.

The definitions preserve both normalized client-facing relationships and raw API relationship fields. This allows application code to work with convenient arrays while still accepting database-shaped responses.

## Architectural Position

The module sits in the shared type layer of OpenFrame Frontend Core. Blog pages, administrative editors, list views, filtering controls, SEO tooling, and dashboard code can depend on these contracts without duplicating shapes.

```mermaid
flowchart LR
    App["OpenFrame Applications"] --> Core["OpenFrame Frontend Core"]
    Core --> Types["Types Blog"]
    Types --> Domain["Blog Domain Contracts"]
    Domain --> Posts["Posts and Summaries"]
    Domain --> Taxonomy["Categories, Tags, and Platforms"]
    Domain --> Media["Media and SEO"]
    Domain --> Views["Filters, Pagination, and Statistics"]
```

The package is consumed by OpenFrame OSS Frontend at the pinned package preview version recorded by the repository ecosystem metadata. The source file belongs to OpenFrame OSS Library, so changes to these contracts should be coordinated with that library's release and with every application that consumes the artifact.

## Domain Model

### Blog Post Aggregate

`BlogPost` is the complete record model. Its required fields identify and timestamp the post, provide its title and body, assign its status, and track views. Optional fields cover summaries, imagery, publication timing, and SEO metadata.

A post also exposes two relationship representations:

- **Normalized relationships:** `author`, `categories`, and `tags` are convenient client-side values.
- **Raw API relationships:** `profiles`, `blog_post_platforms`, `blog_post_categories`, `blog_post_tags`, and `blog_media_assets` preserve response structures used during database queries and hydration.

```mermaid
flowchart TD
    Post["Blog Post"] --> Author["Blog Author"]
    Post --> Category["Blog Categories"]
    Post --> Tag["Blog Tags"]
    Post --> Platform["Platform Associations"]
    Post --> Asset["Media Assets"]
    Post --> SEO["SEO Analytics"]
    Post --> Status["Draft, Published, Scheduled, or Archived"]
```

### Status Lifecycle

`BlogStatus` supports editorial and AI-assisted states:

| Status | Meaning |
| --- | --- |
| `draft` | An unpublished post being authored or edited. |
| `ai_drafted` | A draft produced or substantially prepared with AI assistance. |
| `published` | A manually or conventionally published post. |
| `ai_published` | A published post associated with an AI-assisted publishing flow. |
| `scheduled` | A post configured for publication at a future time. |
| `archived` | A post retained for historical purposes but removed from active publishing. |

The type does not enforce transitions between statuses. Workflow code is responsible for deciding which transitions are permitted and how `published_at` should be handled.

### Authors

`BlogAuthor` represents the author information needed by blog clients. The `id` is required, while display name, avatar, biography, job title, public slug, and LinkedIn URL are optional.

The optional `slug` is present only when the public-author gate allows an author page. `linkedinUrl` supports article structured data and can also act as the author URL fallback when no public slug exists. The model uses camelCase because it is the blog contract's normalized shape, while the raw `profiles` relationship on `BlogPost` uses API-oriented field names.

### Categories, Tags, and Associations

`BlogCategory` and `BlogTag` share a vocabulary shape: numeric identity, display name, URL slug, optional description, and optional creation timestamp. Categories additionally support an optional color.

The module defines several association forms:

- `BlogPostCategory` links a post to a category through `post_id` and `category_id`, with an optional embedded category.
- `BlogPostTag` describes the legacy nested tag relationship shape for compatibility with raw responses.
- `TagAssoc` is the current flat hydrated association. `tag_id` is always present; embedded `id`, `name`, and `slug` values are optional.
- `BlogPostPlatform` aliases `EntityPlatformAssoc`, making platform links consistent with the shared platform association contract.

The flat tag association is the preferred hydrated representation. Consumers should not assume that `blog_post_tags` contains a nested `blog_tags` object.

### Media Assets

`BlogMediaAsset` describes files attached to a blog post. It includes the asset identifier, owning post, filename, storage path, public URL, byte size, MIME type, upload path, uploader, and creation timestamp. Alternative text and captions are optional and should be preserved for accessibility and editorial presentation.

### SEO Analytics

`BlogSEOAnalytics` stores a dated analysis for a post. It records separate scores for the title, meta description, content, and readability, plus an overall score. Optional keyword-density data and suggestions preserve analyzer output for later display or review.

`SEOAnalysisResult` is the operational result shape returned by an analysis process. In addition to the score fields and keyword density, it includes suggestions, errors, and warnings. `SEOAnalysisOptions` controls analysis behavior through target keywords, readability analysis, and duplicate checking flags.

## Data Flow

The following flow shows how a blog response can move from an API-shaped payload to a normalized list or detail view and then into authoring or SEO workflows.

```mermaid
sequenceDiagram
    participant API as "Blog API"
    participant Adapter as "Data Adapter"
    participant Types as "Types Blog Contracts"
    participant View as "Blog View"
    participant Editor as "Editor or SEO Tool"
    API->>Adapter: "Return post, relationships, and metadata"
    Adapter->>Types: "Interpret BlogPost and association shapes"
    Types-->>Adapter: "Provide compile-time structure"
    Adapter->>View: "Expose normalized post or BlogPostSummary"
    View->>Editor: "Open create, update, or analysis workflow"
    Editor-->>API: "Submit CreateBlogPostData or UpdateBlogPostData"
```

Types Blog is compile-time guidance in this flow. It does not transform or validate the payload itself; adapters and services remain responsible for runtime mapping, error handling, and validation.

## Authoring Contracts

### CreateBlogPostData

`CreateBlogPostData` describes the complete input required to create a post:

- Required title, slug, content, author identifier, status, platform list, category identifiers, and tag identifiers.
- Optional summary, featured image, SEO fields, Open Graph image, and publication timestamp.
- Optional `featured_platform`, represented as a platform UUID string.

The `platforms`, `categories`, and `tags` fields use identifier arrays rather than embedded objects. This keeps form submissions compact and lets the persistence layer update junction tables independently.

### UpdateBlogPostData

`UpdateBlogPostData` mirrors the create contract but makes every field optional. This supports partial edits and avoids requiring an editor to resubmit unchanged values. A nullable `published_at` permits an update flow to explicitly clear a publication timestamp.

```mermaid
flowchart TD
    Form["Authoring Form"] --> Create["CreateBlogPostData"]
    Form --> Update["UpdateBlogPostData"]
    Create --> Persist["Persistence or API Layer"]
    Update --> Persist
    Persist --> Junctions["Category, Tag, and Platform Junctions"]
    Persist --> Assets["Media Asset Records"]
```

## Query, Search, and Filtering

### GetBlogPostsOptions

`GetBlogPostsOptions` supports administrative or API-oriented post retrieval. It can constrain results by platform, status, category, author, and free-text search. It also provides page and page-size controls plus explicit sorting by creation date, update date, publication date, or title in ascending or descending order.

The `platform` and `status` fields accept `all`, allowing callers to express an unfiltered selection without omitting the property. Runtime query builders must still translate that sentinel consistently for the target API.

### BlogSearchParams

`BlogSearchParams` is a URL- or route-friendly search shape. It uses string category and tag values, alongside page, page size, and search text. It is intentionally smaller than `GetBlogPostsOptions` and is suitable for public list navigation.

### Filter Sidebar Types

`BlogFilterSidebarProps` supplies categories and tags to a sidebar, with optional selected category and tag slugs and a loading state. `BlogFilterOption` is a generic key-label-count option, and `BlogFilters` groups those options into category and tag collections.

`BlogCategoryType` and `BlogCategoryForSidebar` adapt blog categories to a sidebar-oriented contract. The `subcategories?: never` declaration explicitly communicates that blog categories do not support nested subcategories.

## List and Dashboard Read Models

### BlogPostSummary

`BlogPostSummary` is a compact public-list representation. It contains identity, title, slug, summary, featured image, publication date, author display fields, category and tag labels, and optional featured and view-count values. Nullable fields represent incomplete or unpublished data without requiring placeholder strings.

### BlogPagination

`BlogPagination` wraps summary rows with total count, current page, page size, total page count, and an optional indication that a featured post is present. A list view can use this contract without loading full post bodies or raw relationships.

### BlogPostStats

`BlogPostStats` supports dashboard reporting. It provides total, published, draft, scheduled, and archived counts; aggregate views; counts grouped by platform; and recent full `BlogPost` records.

```mermaid
flowchart LR
    Query["Search or List Query"] --> Results["BlogPostSummary[]"]
    Results --> Page["BlogPagination"]
    DashboardQuery["Dashboard Query"] --> Stats["BlogPostStats"]
    Stats --> Counts["Status and View Counts"]
    Stats --> Recent["Recent BlogPost Records"]
```

## Type Inventory

| Type | Responsibility |
| --- | --- |
| `BlogAuthor` | Normalized author presentation and public profile metadata. |
| `BlogPost` | Complete post and relationship model. |
| `BlogCategory`, `BlogTag` | Category and tag vocabulary records. |
| `BlogPostCategory`, `BlogPostTag`, `TagAssoc` | Post-to-taxonomy association shapes. |
| `BlogPostPlatform` | Shared platform association alias. |
| `BlogMediaAsset` | Uploaded post media metadata. |
| `BlogSEOAnalytics` | Persisted SEO analysis record. |
| `CreateBlogPostData`, `UpdateBlogPostData` | Authoring and mutation payloads. |
| `GetBlogPostsOptions`, `BlogSearchParams` | Retrieval and URL search options. |
| `BlogPostSummary`, `BlogPagination` | Efficient public list read models. |
| `BlogPostStats` | Dashboard aggregate read model. |
| `SEOAnalysisOptions`, `SEOAnalysisResult` | SEO analysis configuration and output. |
| `BlogFilterSidebarProps`, `BlogFilterOption`, `BlogFilters` | Filtering UI contracts. |
| `BlogCategoryType`, `BlogCategoryForSidebar` | Sidebar category compatibility shapes. |
| `BlogCategoryType` | Blog-specific category shape without subcategories. |
| `BlogStatus`, `Platform`, `BlogCategoryType` | Domain aliases and status vocabulary. |

## Integration Guidelines

### Preserve Normalized and Raw Shapes

Adapters should preserve normalized fields for UI code while retaining raw relationship fields when the API response requires them. Do not replace `blog_post_tags` with a nested-only representation when the response has been hydrated into `TagAssoc` values.

### Treat Optionality as Meaningful

Optional and nullable fields communicate different states. For example, an omitted `published_at` can mean that no value was supplied, while `published_at: null` in an update payload can explicitly clear an existing value. Similar care applies to author profile fields, media descriptions, SEO suggestions, and summary metadata.

### Keep Identifiers in Mutation Payloads

Create and update inputs intentionally use category, tag, and platform identifiers rather than full records. Fetch display records separately and submit only the identifiers expected by the persistence layer.

### Keep Runtime Validation Outside the Module

These interfaces do not perform runtime validation. API clients, form schemas, and persistence adapters should validate status values, identifiers, timestamps, slugs, SEO fields, and uploaded media before sending or storing data.

## Testing and Maintenance Considerations

When changing Types Blog, review the following compatibility areas:

1. Public blog lists that consume `BlogPostSummary` and `BlogPagination`.
2. Detail pages that consume `BlogPost`, author metadata, media assets, categories, and tags.
3. Administrative forms that submit create or partial update payloads.
4. Filter and search controls that serialize category, tag, status, platform, and pagination values.
5. Dashboard cards that consume status totals, platform counts, recent posts, and views.
6. SEO tooling that reads or writes analysis scores, keyword density, suggestions, errors, and warnings.
7. Relationship hydration code, especially the migration from nested tag rows to flat `TagAssoc` values.

Because the definitions are published by OpenFrame Frontend Core and consumed by applications, a breaking change should be treated as a package API change. Prefer additive optional fields where possible, and coordinate required-field changes with all consumers before publishing a new artifact version.

## Summary

Types Blog is the shared contract layer for OpenFrame blog content. It unifies full post records, lightweight list results, taxonomy relationships, authoring payloads, SEO analysis, filtering, pagination, and dashboard reporting. Its most important design characteristics are the separation between normalized and raw API shapes, identifier-based mutation inputs, explicit editorial statuses, and support for the current flat tag-association model.

# Blog Types

The Blog Types module defines the TypeScript contracts used to represent blog content, editorial relationships, filtering, dashboard summaries, media assets, and search-engine-optimization analysis. It is supplied by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module is a type-only boundary: it does not fetch data, persist records, render UI, or perform SEO calculations. Instead, it gives API clients, forms, dashboards, filters, and content views a shared vocabulary for blog data.

The canonical implementation is [`blog.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/blog.ts).

## Module Position

Blog Types belongs to the `openframe-frontend-core-types` family. Its interfaces model a content domain that crosses several application boundaries: database-shaped API responses, normalized client state, write forms, list queries, sidebar filters, and SEO reporting.

```mermaid
flowchart LR
    Library["OpenFrame Frontend Core Library"] --> Contract["Blog Types Contract"]
    Contract --> Api["Blog API and Data Access"]
    Contract --> Forms["Create and Update Forms"]
    Contract --> Views["Blog Lists and Detail Views"]
    Contract --> Filters["Search and Filter UI"]
    Contract --> Seo["SEO Analysis and Reporting"]
    Contract --> Dashboard["Blog Dashboard Statistics"]
```

The repository consumes the module from the OpenFrame Frontend Core package. The module itself has one explicit local type dependency: `BlogPostPlatform` is an alias of the shared `EntityPlatformAssoc` contract from `entity-platform`.

```mermaid
flowchart TD
    EntityPlatform["Entity Platform Association"] --> BlogPlatform["Blog Post Platform Alias"]
    BlogPlatform --> BlogPost["Blog Post"]
    BlogPost --> Normalized["Normalized Relationships"]
    BlogPost --> Raw["Raw API Relationships"]
    WriteModels["Create and Update Data"] --> BlogApi["Blog Write Operations"]
    QueryModels["Query and Search Options"] --> BlogApi
    BlogApi --> BlogPost
```

## Core Domain Model

### Blog Posts

`BlogPost` is the central persisted-content model. It combines required identity and lifecycle fields with optional publishing and SEO metadata:

- `id`, `title`, `slug`, and `content` identify and describe the post.
- `summary` provides optional excerpt text.
- `author_id` identifies the author in the backing system.
- `created_at` and `updated_at` are required timestamps.
- `published_at` is optional because drafts and unpublished records may not have a publication time.
- `status` uses the `BlogStatus` union.
- `featured_image`, `og_image_url`, and SEO fields support presentation and search metadata.
- `view_count` records aggregate readership.

A post exposes two relationship representations. The normalized fields `author`, `categories`, and `tags` are intended for client-side use. The optional `profiles`, `blog_post_platforms`, `blog_post_categories`, `blog_post_tags`, and `blog_media_assets` fields preserve raw or hydrated API structures for database-oriented queries and relationship handling.

### Lifecycle Status

`BlogStatus` allows the following states:

| Status | Meaning |
|---|---|
| `draft` | Editorial content that is not published. |
| `ai_drafted` | Content initially prepared through an AI-assisted workflow. |
| `published` | Content available as published editorial material. |
| `ai_published` | Content published through an AI-assisted workflow. |
| `scheduled` | Content prepared for a future publication time. |
| `archived` | Content retained but no longer active in the normal publishing flow. |

The type deliberately models workflow state as a closed union, allowing consumers to validate status values at compile time and making status filters predictable.

### Authors

`BlogAuthor` is the blog-specific author shape. It uses camelCase fields and supports optional presentation and public-profile metadata:

- `id` is required.
- `name`, `avatar`, `bio`, and `jobTitle` are optional display data.
- `slug` is an optional public author-page identifier, available when the public-author gate permits it.
- `linkedinUrl` is an optional social identity used for author structured data and slug-less author fallbacks.

The raw `BlogPost.profiles` property is intentionally different from `BlogAuthor`: it represents a database-shaped profile row with fields such as `full_name`, `avatar_url`, and `about`. Consumers should use `author` for normalized client behavior and `profiles` when handling the raw API response.

### Categories and Tags

`BlogCategory` and `BlogTag` share the same vocabulary pattern:

- Required numeric `id`, human-readable `name`, and URL-safe `slug`.
- Optional `description`, `color` for categories, and `created_at`.

`BlogPostCategory` represents a post-to-category junction with `post_id`, `category_id`, and an optional embedded `blog_categories` row. `BlogPostTag` provides the analogous legacy nested relationship shape for tags.

`TagAssoc` is the current flat hydrated tag-association shape. It always contains `tag_id`; the embedded vocabulary data is optional through `id`, `name`, and `slug`. `BlogPost.blog_post_tags` uses `TagAssoc[]`, which aligns tag associations with the shared flat association pattern used by other taggable entities.

### Platforms

`Platform` is a string alias because platform records are dynamically fetched from the database. `BlogPostPlatform` aliases the shared `EntityPlatformAssoc` shape rather than declaring a blog-specific junction structure. This keeps platform association behavior consistent across entities and allows `BlogPost.blog_post_platforms` to carry hydrated association rows.

## Media and Analytics

### Media Assets

`BlogMediaAsset` describes an uploaded asset associated with a post. It includes:

- Identity and ownership: `id`, `blog_post_id`, and optional `uploaded_by`.
- Storage metadata: `file_name`, `file_path`, `upload_path`, and `file_url`.
- File metadata: `file_size` and `mime_type`.
- Editorial metadata: optional `alt_text` and `caption`.
- Lifecycle metadata: required `created_at`.

`BlogPost.blog_media_assets` makes these assets available as an optional raw relationship collection.

### Stored SEO Analytics

`BlogSEOAnalytics` represents persisted SEO analysis for a post. It records component scores for the title, meta description, content, and readability, plus `overall_score`. It also supports optional keyword-density data and free-form improvement suggestions.

`keyword_density` maps each keyword to a numeric percentage. This is distinct from the analysis result's diagnostics, which also include errors and warnings.

### SEO Analysis Results

`SEOAnalysisResult` is the runtime result contract for an analysis operation. It contains the same score dimensions as `BlogSEOAnalytics`, plus:

- `keyword_density` for measured keyword usage.
- `suggestions` for recommended improvements.
- `errors` for analysis failures or invalid content conditions.
- `warnings` for non-fatal quality concerns.

`SEOAnalysisOptions` controls analysis behavior. Callers may provide target keywords, enable or disable readability analysis, and request duplicate-content checks.

```mermaid
flowchart TD
    Draft["Blog Draft"] --> Options["SEO Analysis Options"]
    Options --> Analyzer["SEO Analysis Process"]
    Draft --> Analyzer
    Analyzer --> Result["SEO Analysis Result"]
    Result --> Scores["Quality Scores"]
    Result --> Diagnostics["Suggestions, Errors, and Warnings"]
    Result --> Persisted["Blog SEO Analytics"]
```

## Write Contracts

### CreateBlogPostData

`CreateBlogPostData` describes the complete input needed to create a post:

- Required content fields: `title`, `slug`, `content`, `author_id`, and `status`.
- Optional editorial and SEO fields: `summary`, `featured_image`, SEO metadata, Open Graph image, and `published_at`.
- Relationship selections: `platforms`, `featured_platform`, `categories`, and `tags`.

`published_at` accepts `string | null` so a caller can explicitly clear or omit a publication timestamp while creating a record. `featured_platform` is a platform UUID represented as `string`; it is separate from the list of selected `platforms`.

### UpdateBlogPostData

`UpdateBlogPostData` makes all editable fields optional. It supports partial updates without requiring callers to resend the complete post. Relationship fields are also optional, so a mutation can update only content, only metadata, or only associations.

The create and update contracts both represent category and tag selections as numeric ID arrays and platform selections as string arrays. This is a write-oriented representation; it is intentionally simpler than the relationship-rich `BlogPost` read model.

## Query, Search, and Filtering Contracts

### GetBlogPostsOptions

`GetBlogPostsOptions` supports list retrieval and dashboard-style queries:

| Field | Purpose |
|---|---|
| `platform` | Restricts results to a platform or uses `all`. |
| `status` | Restricts results to a lifecycle status or uses `all`. |
| `category` | Filters by numeric category ID. |
| `page` and `pageSize` | Control pagination. |
| `sortBy` | Selects `created_at`, `updated_at`, `published_at`, or `title`. |
| `sortOrder` | Selects ascending or descending order. |
| `search` | Supplies free-text search input. |
| `author_id` | Restricts results to one author. |

`BlogSearchParams` is a URL or public-search-oriented shape. It uses string category and tag values, allowing slugs or other serialized filter values, and supports page, page size, and free-text search.

### Sidebar Filters

`BlogFilterSidebarProps` describes the data and state required by a filter sidebar. It accepts category and tag vocabularies, optional selected category and tag keys, and an optional loading state.

`BlogFilterOption` is the display-ready option shape with a stable `key`, a `label`, and an optional result `count`. `BlogFilters` groups these options into `categories` and `tags` collections.

`BlogCategoryType` adapts blog categories to a generic category-sidebar contract. Its `subcategories` property is typed as `never`, explicitly documenting that blog categories do not support nested subcategories. `BlogCategoryForSidebar` adds an optional `slug` for navigation and URL construction.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Sidebar as "Blog Filter Sidebar"
    participant Query as "Blog Query"
    participant Results as "Blog Results"
    User->>Sidebar: "Select category, tag, or search text"
    Sidebar->>Query: "Build BlogSearchParams or GetBlogPostsOptions"
    Query->>Results: "Request filtered posts"
    Results-->>Sidebar: "Return posts and filter state"
    Sidebar-->>User: "Render matching content"
```

## Summary and Dashboard Contracts

### BlogPostSummary

`BlogPostSummary` is a compact read model for cards, feeds, and search results. It includes post identity, title, slug, summary, featured image, publication time, flattened author display fields, and compact category and tag values.

The optional `is_featured` and `view_count` fields allow the same summary shape to support featured-content and engagement displays without requiring every endpoint to return those values.

### BlogPostStats

`BlogPostStats` describes aggregate dashboard data:

- Total, published, draft, scheduled, and archived post counts.
- Total views.
- `posts_by_platform`, keyed by the dynamic `Platform` string alias.
- `recent_posts`, using full `BlogPost` models for recent-content detail.

```mermaid
flowchart LR
    Posts["Blog Post Collection"] --> Aggregator["Dashboard Aggregation"]
    Aggregator --> Counts["Lifecycle Counts"]
    Aggregator --> Views["Total Views"]
    Aggregator --> Platforms["Posts by Platform"]
    Aggregator --> Recent["Recent Blog Posts"]
    Counts --> Stats["Blog Post Stats"]
    Views --> Stats
    Platforms --> Stats
    Recent --> Stats
```

## Data Flow and Representation Boundaries

The module separates data by its intended boundary rather than forcing one universal shape:

1. A data-access layer receives a raw post response, including optional database relationships.
2. Relationship hydration exposes normalized `author`, `categories`, and `tags` values for client code.
3. Forms produce `CreateBlogPostData` or partial `UpdateBlogPostData` inputs.
4. List queries use `GetBlogPostsOptions`; public search uses `BlogSearchParams`.
5. The API or client transforms full posts into `BlogPostSummary` values for compact views.
6. Dashboard aggregation produces `BlogPostStats`.
7. SEO tooling returns `SEOAnalysisResult` and may persist a compatible `BlogSEOAnalytics` record.

```mermaid
flowchart TD
    ApiResponse["Raw Blog API Response"] --> FullModel["Blog Post"]
    FullModel --> NormalizedModel["Normalized Client Relationships"]
    FullModel --> Summary["Blog Post Summary"]
    Form["Editorial Form"] --> Create["Create Blog Post Data"]
    Form --> Update["Update Blog Post Data"]
    QueryInput["List or Search Input"] --> QueryOptions["Query Contracts"]
    QueryOptions --> ApiResponse
    FullModel --> Dashboard["Blog Post Stats"]
    FullModel --> SeoInput["SEO Analysis Input"]
    SeoInput --> SeoResult["SEO Analysis Result"]
    SeoResult --> SeoRecord["Stored SEO Analytics"]
```

## Design Conventions

### Read Models Versus Write Models

`BlogPost` is relationship-rich and supports both normalized and raw API representations. The create and update interfaces are intentionally narrower and use IDs for categories and tags. This prevents form code from depending on the complete shape of database joins.

### Optionality Represents Workflow State

Optional fields are used where data may not exist for every lifecycle stage. For example, drafts may lack `published_at`, authors may lack public slugs, and API responses may omit relationship expansions. Required fields identify the minimum contract needed to render or persist the corresponding model.

### Stable Unions for Controlled Values

Status, sorting fields, and sort order are closed unions. These constraints help callers avoid unsupported values while leaving dynamic domain values such as platforms, categories, and tags open to server-provided records.

### Hydrated Association Shapes

Platform and tag associations use hydrated junction shapes. Platform associations reuse `EntityPlatformAssoc`, while tag associations use the flat `TagAssoc` structure. Consumers should not assume the old nested tag object is present in `blog_post_tags`.

## Consumer Guidance

- Use `BlogPost` when a detail view or data layer needs the complete post contract.
- Use `BlogPostSummary` for cards, feeds, and search result rows.
- Use `CreateBlogPostData` and `UpdateBlogPostData` at mutation boundaries.
- Use `GetBlogPostsOptions` for structured list retrieval and `BlogSearchParams` for serialized public-search state.
- Treat `BlogPost.blog_post_tags` as flat associations and read tag vocabulary fields directly from the association when they are hydrated.
- Prefer normalized `author`, `categories`, and `tags` for client-side rendering; use raw relationship fields only when processing API/database response structures.
- Check optional SEO, media, author, and publication fields before rendering or serializing them.
- Preserve numeric category and tag IDs in write payloads, even when the UI displays names or slugs.

## Source and Dependency Notes

Blog Types is implemented in the OpenFrame OSS Library rather than directly in this repository. The frontend consumes it from the `@flamingo-stack/openframe-frontend-core` artifact. The source file also imports the shared `EntityPlatformAssoc` type from the library's entity-platform types, making that shared association contract the only explicit type-level dependency shown by the supplied component.

No runtime service, endpoint, environment variable, or persistence operation is declared by this module. Endpoint names, authorization behavior, and storage semantics therefore belong to the consuming data-access code and are not inferred here.

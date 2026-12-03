# Types Product Release

The Types Product Release module defines the shared TypeScript contract for product-release data across OpenFrame frontend applications. It models release records, changelog entries, media, external references, publishing metadata, video-processing outputs, filtering, list responses, and the option catalogs used by release-management interfaces.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository through the frontend-core package. The authoritative implementation is in [product-release.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/product-release.ts).

## Module Role

Types Product Release is a domain-model module rather than a visual component or data-access layer. It gives list pages, detail pages, administration forms, content-generation workflows, and release integrations a common vocabulary.

Its responsibilities are to:

- Describe the persisted product-release entity and its optional hydrated relations.
- Describe create and update payloads separately from the read model.
- Represent changelog categories and per-entry metadata.
- Connect a release with GitHub, knowledge-base articles, ClickUp roadmap tasks, ClickUp delivery tasks, platforms, tags, and media.
- Carry video transcription, AI summary, highlight-video, subtitle, speaker, and confidence data.
- Define filters and paginated list responses.
- Provide stable option metadata for release type, release status, and changelog labels.
- Expose the semantic-version validation pattern used by release forms.

## Architecture Overview

The module sits at the boundary between application features and shared frontend infrastructure. The primary release model composes types from related domains while preserving optional fields for progressively hydrated responses.

```mermaid
flowchart TD
    App["OpenFrame Frontend Applications"] --> Core["Frontend Core Artifact"]
    Core --> Types["Types Product Release"]
    Types --> Release["Product Release"]
    Types --> Payloads["Create And Update Payloads"]
    Types --> Filters["Filters And List Response"]
    Types --> Options["Release Options And Labels"]
    Release --> Changelog["Changelog Entries"]
    Release --> Relations["External Relations"]
    Release --> Video["Video And AI Metadata"]
    Release --> Publishing["Publishing And SEO Metadata"]
```

## Core Data Model

### Product Release

`ProductRelease` is the complete read-side representation of a release. Its required fields identify the release and describe its lifecycle:

- `id` identifies the persisted record.
- `title`, `slug`, and `version` identify the public release.
- `summary` and `content` hold editorial content and may be absent from a partial response.
- `release_type` classifies the magnitude or maturity of the release as `major`, `minor`, `patch`, `beta`, or `alpha`.
- `release_status` describes product maturity as `alpha`, `beta`, `stable`, or `deprecated`.
- `release_date` records the release date.
- `status` controls publication state as `draft`, `published`, or `archived`.
- `published_at` and `author_id` provide publication attribution.
- `created_at` and `updated_at` support record auditing.
- `view_count` and `download_count` provide basic release analytics.

The optional `url` field represents the absolute URL returned by the server for opening the release. Optional `author`, platform, tag, and junction fields support hydrated list and detail responses without making those joins mandatory for every consumer.

### Changelog Entries

`ChangelogEntry` is used by four arrays on a release:

- `features_added`
- `bugs_fixed`
- `improvements`
- `breaking_changes`

Each entry has a required `title` and an optional `description`. It can also carry:

- `visibility`, which is `public` or `internal`. Product releases normally render publicly, while the shared type remains compatible with other content workflows.
- `tag`, an optional manager-selected classification. Product releases do not require this field, but the shape supports shared changelog tooling.

The `changelogLabels` constant maps the four storage property names to display labels: **Features Added**, **Bugs Fixed**, **Improvements**, and **Breaking Changes**.

### Related Records

A release may contain one-to-many relationships represented by dedicated interfaces:

| Relation | Interface | Purpose |
|---|---|---|
| Media | `ReleaseMedia` | Images, videos, screenshots, or demos displayed with the release. |
| GitHub references | `ProductReleaseGitHubLink` | Full URLs to GitHub release pages. |
| Knowledge-base references | `KnowledgeBaseLink` | Relative paths to supporting articles. |
| Roadmap work | `ClickUpRoadmapTask` | ClickUp task IDs resolved against roadmap data. |
| Delivery work | `ClickUpDeliveryTask` | ClickUp task IDs resolved against delivery data. |

Every relation includes a release identifier. Most include `display_order`, allowing callers to preserve editorial ordering while tolerating a null value when ordering is not set.

### Platform And Tag Associations

The read model supports two forms of classification:

- `platforms` contains hydrated `PlatformRecord` values.
- `tags` contains hydrated `BlogTag` values.
- `product_release_platforms` contains junction records with platform IDs, featured state, featured order, and optional flattened platform names.
- `product_release_tags` contains the flat `TagAssoc` association shape.

The junction platform shape intentionally exposes optional `name` and `display_name` values because the release data-access layer can flatten joined platform fields onto each junction record. This lets URL-composition and platform-selection code use the response without an unsafe cast.

## Content, Media, And Video

Product releases support both editorial media and AI-assisted video workflows.

### Editorial Media

`featured_image` is the hero image for a release. `release_media` stores additional ordered assets with a `media_type` of `image`, `video`, `screenshot`, or `demo`. Each media item can include a title and description, along with creation and update timestamps and the creating user.

`migration_guide_url` and `documentation_url` provide optional supporting destinations. The type does not impose route semantics on either URL; consumers should treat them as content references supplied by the server or editor.

### Video Processing

The model distinguishes an embeddable video from a video used for processing:

- `youtube_url` is intended for embeds.
- `main_video_url` is the primary source for processing.
- `main_video_thumbnail` stores the main-video preview image.
- `transcript`, optional transcript-word data, and optional SRT content represent transcription output.
- `ai_transcript_formatted` provides a formatted transcript when available.
- `speaker_mapping` associates transcript speakers with display identities.
- `video_summary` stores an AI-generated summary.
- `video_bites` stores extracted `VideoTeaser` clips.
- `highlight_video_url`, `highlight_video_thumbnail`, and `highlight_video_duration_ms` describe a generated or manually selected highlight.
- `highlight_video_source` identifies whether the highlight is `manual` or `ai_generated`.
- `highlight_srt_content` stores subtitle content for the highlight.

Three confidence fields allow interfaces to communicate processing quality:

- `ai_confidence_transcript` for transcript confidence.
- `ai_confidence_video_summary` for the video-derived summary.
- `ai_confidence_summary` for generated release-content summaries.

```mermaid
flowchart LR
    Source["Main Video Source"] --> Transcript["Transcript And Words"]
    Transcript --> Summary["AI Video Summary"]
    Transcript --> Highlights["Video Bites And Highlight"]
    Source --> Thumbnail["Main Thumbnail"]
    Highlights --> HighlightMedia["Highlight URL And Subtitles"]
    ReleaseRecord["Product Release"] --> Source
    ReleaseRecord --> Editorial["Featured Image And Release Media"]
```

## Create And Update Contracts

`CreateProductReleaseData` represents form or mutation input. It deliberately differs from `ProductRelease`:

- Database-generated fields such as IDs and timestamps are not part of the create contract.
- Optional fields allow forms to submit only the content being edited.
- `platforms` is a required array of platform UUIDs, while `featured_platform` optionally identifies the featured platform.
- `tags` is a required array of numeric tag IDs.
- Relationship inputs contain only the values needed to create links, such as a GitHub URL, knowledge-base path, or ClickUp task ID.
- The author is supplied by `author_id`.
- Publication state is explicit through the required `status` field.

`UpdateProductReleaseData` is a partial version of `CreateProductReleaseData`, so every create field can be omitted during an update. This supports patch-style editor operations while retaining the same domain constraints and value unions.

## Filtering And Retrieval

`ProductReleaseFilters` describes list and search state. It supports:

| Filter | Meaning |
|---|---|
| `platform` | A platform identifier or `all`. |
| `tags` | One or more tag identifiers. |
| `version` | A version match or version search value. |
| `release_type` | One or more release-type classifications. |
| `release_status` | One or more maturity states. |
| `has_breaking_changes` | Restricts results by the presence of breaking changes. |
| `search` | Free-text search criteria. |
| `featured` | Restricts results to featured releases when supported by the host. |
| `status` | Publication-state filtering. |
| `limit` and `offset` | Result-window pagination. |
| `ids` | A selected set of numeric or string release IDs. |

`ProductReleaseListResponse` wraps the result in `data` and includes a `count`. It may also include `sync`, a `DataSync` value describing where the releases were mirrored from when the host exposes that information.

## Release Lifecycle And Classification

Release type and release status are separate dimensions. A minor release can be stable, beta, or deprecated; the type describes the change shape, while the status describes maturity and support state.

The supplied option constants provide UI metadata:

| Constant | Values | Intended Use |
|---|---|---|
| `releaseTypeOptions` | Major, Minor, Patch, Beta, Alpha | Release-type selectors and explanatory copy. |
| `releaseStatusOptions` | Alpha, Beta, Stable, Deprecated | Maturity and support-state selectors. |
| `changelogLabels` | Four changelog categories | Section headings and editor labels. |

The release-type descriptions distinguish breaking architectural work, backward-compatible features, bug-fix releases, pre-release testing, and early testing. Status descriptions distinguish unstable development, feature-complete testing, production readiness, and unsupported releases.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Published: "Publish release"
    Published --> Archived: "Archive release"
    Archived --> Published: "Restore release"
    Published --> Draft: "Unpublish release"
    Draft --> [*]
    Archived --> [*]
```

The publication state machine is independent of `release_status`. Publication controls visibility of the record; maturity controls how ready or supported the product version is.

## External Integration Boundaries

The type definitions describe references, not integration behavior. Consumers resolve each reference through the appropriate application service:

- GitHub links are stored as complete release URLs and can be opened without reconstructing a repository route.
- Knowledge-base links are relative article paths and require the host documentation resolver.
- ClickUp fields store task IDs only; roadmap and delivery details are resolved from their respective data sources.
- Platform associations use IDs for mutations and hydrated platform records for presentation.
- Tags use numeric IDs in create and update payloads, then may be hydrated into tag objects or flat associations in reads.
- HubSpot fields support an optional stored email ID and an optional computed email URL. The URL is described as server-derived rather than persisted.

This separation keeps the shared model independent from network clients, route definitions, and provider-specific request code.

## SEO And Publishing Metadata

The release model includes optional search and sharing metadata:

- `seo_title` controls the page title presented to search engines.
- `seo_description` provides the search description.
- `seo_keywords` stores keyword metadata when used by the host.
- `og_image_url` identifies the social-preview image.
- `published_at` records when the release became published.

These fields are independent of the editorial `content` field. A release can therefore have content and publication state while still leaving SEO metadata unset.

## Validation Contract

The source defines `SEMVER_REGEX` for versions with the following accepted structure:

- Required numeric major, minor, and patch segments.
- Optional prerelease suffix beginning with `-`.
- Optional build suffix beginning with `+`.
- Alphanumeric characters, periods, and hyphens in suffixes.

Conceptually, accepted values follow this pattern:

```text
MAJOR.MINOR.PATCH[-PRERELEASE][+BUILD]
```

The type itself does not perform validation at runtime. Forms and mutation boundaries should apply the shared pattern before submitting `version` values.

## Data Flow

```mermaid
sequenceDiagram
    participant Editor
    participant Form
    participant API
    participant Store
    participant View
    Editor->>Form: Enter release metadata and content
    Form->>Form: Validate version and normalize selections
    Form->>API: Submit CreateProductReleaseData or UpdateProductReleaseData
    API-->>Store: Return ProductRelease
    Store-->>View: Provide release and hydrated relations
    View-->>Editor: Render changelog, media, links, and status
```

For list experiences, the same contracts support a filter-driven flow:

1. The UI builds `ProductReleaseFilters` from search, classification, and pagination state.
2. The host requests a release collection.
3. The response returns `ProductReleaseListResponse` with data, count, and optional synchronization metadata.
4. The view renders the returned records and uses optional relations only when they are hydrated.

## Compatibility And Optionality

The model uses optional properties intentionally:

- Relations are optional because list and detail queries may hydrate different joins.
- Author hydration is optional for compatibility with administrative forms and consumers that do not render authors.
- Transcript words, subtitle data, speaker mapping, and formatted transcripts are optional because video processing is asynchronous.
- Server-derived URLs and HubSpot fields may be present only for particular hosts or administration responses.
- Nullable fields represent an explicitly empty value in a persisted release, while optional fields represent an omitted value in a partial response.

When extending the model, preserve this distinction. Add a field as nullable when the backend returns the field with no value, and add it as optional when older consumers or partial queries may omit it.

## Maintenance Guidance

When changing Types Product Release:

1. Keep create/update input types aligned with the mutation boundary rather than copying every read-side field.
2. Preserve literal unions for release type, maturity, publication state, media type, and highlight source so invalid states are rejected by TypeScript.
3. Update option constants when adding a new selectable value.
4. Keep relation shapes compatible with both ID-only mutation input and hydrated read responses.
5. Treat video-processing fields as asynchronous and retain nullable or optional behavior where processing may not have completed.
6. Update changelog labels when adding a new changelog category.
7. Keep semantic-version validation consistent with the `SEMVER_REGEX` contract.
8. Review downstream list, detail, editor, and content-generation consumers when changing field names or nullability.

## Summary

Types Product Release is the shared schema for release publishing and presentation. It unifies editorial content, changelog structure, external work references, platform and tag classification, media, AI-generated video data, SEO, publishing state, filtering, and analytics. Its read, write, and list contracts allow the surrounding frontend to evolve independently while retaining a consistent representation of a product release.
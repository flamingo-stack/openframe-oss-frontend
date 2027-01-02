# Product Release Types

The Product Release Types module defines the shared TypeScript contracts and display metadata used to model, create, filter, list, and publish product releases. It is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and consumed by applications in this repository.

The module is intentionally data-oriented. It does not fetch records, render pages, or perform persistence. Instead, it provides the stable vocabulary that release-management forms, list views, detail pages, video-processing workflows, marketing integrations, and release APIs use to exchange product-release data.

## Source And Ownership

The definitions are implemented in the OpenFrame OSS Library repository:

- [product-release.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/product-release.ts)
- Published artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version in OpenFrame OSS Frontend: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The module imports shared types for tags, synchronization metadata, authors, platforms, and video processing. Those imports allow a release record to carry hydrated relationships without duplicating the underlying contracts.

## Responsibilities

Product Release Types covers six related responsibilities:

1. **Release identity and lifecycle** — title, slug, version, dates, release type, release status, publication status, and timestamps.
2. **Release content** — summary, body content, changelog groups, migration information, and documentation links.
3. **External relationships** — GitHub releases, knowledge-base paths, ClickUp roadmap tasks, and ClickUp delivery tasks.
4. **Media and video intelligence** — featured media, video URLs, transcripts, subtitle content, extracted video bites, thumbnails, speaker mappings, and confidence scores.
5. **Audience and discovery metadata** — authors, platforms, tags, SEO fields, Open Graph imagery, analytics, and optional marketing-email identifiers.
6. **UI and API conventions** — filter shapes, list responses, dropdown options, changelog labels, pagination defaults, and semantic-version validation.

## Architecture Overview

The module sits between release data producers and release data consumers. Producers include admin forms, GitHub-release import flows, video-processing services, and persistence or API layers. Consumers include public release pages, release lists, search and filtering controls, SEO metadata generation, and marketing workflows.

```mermaid
flowchart LR
    AdminForm["Release Admin Form"] --> CreateData["CreateProductReleaseData"]
    GitHubImport["GitHub Release Import"] --> GitHubType["GitHubRelease"]
    VideoPipeline["Video Processing Pipeline"] --> VideoFields["Transcript And Video Fields"]
    CreateData --> ReleaseRecord["ProductRelease"]
    GitHubType --> ReleaseRecord
    VideoFields --> ReleaseRecord
    ReleaseRecord --> ListResponse["ProductReleaseListResponse"]
    Filters["ProductReleaseFilters"] --> ReleaseQuery["Release Query"]
    ReleaseQuery --> ListResponse
    ListResponse --> PublicPage["Release List And Detail Views"]
    ReleaseRecord --> Seo["SEO And Social Metadata"]
    ReleaseRecord --> Marketing["HubSpot Marketing Workflow"]
```

## Core Data Model

### Product Release

`ProductRelease` is the hydrated, read-oriented representation of a release. It combines required release fields with optional relationships and generated content.

#### Identity And Routing

- `id` is the numeric release identifier.
- `title` is the human-readable release title.
- `slug` is the stable, URL-friendly identifier.
- `url` is an optional absolute URL supplied by the server.
- `version` stores the release version and is expected to follow the module's semantic-versioning convention.

#### Release Classification

`release_type` describes the scope of a release:

| Value | Intended Meaning | Display Metadata |
| --- | --- | --- |
| `major` | Breaking changes or new architecture | Major Release, red |
| `minor` | New backward-compatible features | Minor Release, blue |
| `patch` | Bug fixes | Patch Release, green |
| `beta` | Pre-release testing version | Beta Release, yellow |
| `alpha` | Early testing version | Alpha Release, orange |

`release_status` describes the maturity or support state:

| Value | Intended Meaning | Display Metadata |
| --- | --- | --- |
| `alpha` | Early development and unstable | Alpha, orange |
| `beta` | Feature complete and under testing | Beta, yellow |
| `stable` | Production ready | Stable, green |
| `deprecated` | No longer supported | Deprecated, gray |

These dimensions are separate. For example, a minor release can be in beta status, while a patch release can be stable.

#### Publication State

The `status` field controls editorial publication state:

- `draft` — being prepared and not yet published.
- `published` — available to the intended release surfaces.
- `archived` — retained for history but no longer part of the active catalog.

`published_at` records the publication timestamp when one exists. The editorial publication state is distinct from `release_status`, which describes software maturity.

### Changelog Entries

A `ChangelogEntry` contains a required `title` and an optional `description`. It can also carry:

- `visibility`, either `public` or `internal`, for workflows that need per-entry visibility.
- `tag`, an optional manager-selected classification such as owner, priority, or severity.

`ProductRelease` groups entries into four arrays:

- `features_added`
- `bugs_fixed`
- `improvements`
- `breaking_changes`

The `changelogLabels` constant maps those storage keys to display labels. Product releases generally render entries publicly, while the optional visibility and tag fields preserve compatibility with shared content-management workflows.

### External Relationship Records

The relationship interfaces represent ordered references associated with a release. Each record has a numeric `id`, a `release_id`, a nullable `display_order` where applicable, and a creation timestamp.

| Interface | Reference | Purpose |
| --- | --- | --- |
| `ProductReleaseGitHubLink` | `github_release_url` | Full GitHub release URL, including the repository and tag. |
| `KnowledgeBaseLink` | `kb_article_path` | Relative path to a knowledge-base article. |
| `ClickUpRoadmapTask` | `clickup_task_id` | Task identifier resolved from roadmap data. |
| `ClickUpDeliveryTask` | `clickup_task_id` | Task identifier resolved from delivery-list data. |
| `ReleaseMedia` | `media_url` | Image, video, screenshot, or demo associated with the release. |

The ClickUp interfaces deliberately store only task IDs. Task details come from the corresponding roadmap or delivery data source rather than being duplicated in the release record.

### Platform And Tag Relationships

A hydrated release can include:

- `platforms`, an array of `PlatformRecord` values.
- `tags`, an array of `BlogTag` values.
- `product_release_platforms`, junction records containing platform IDs, featured state, display order, and optionally flattened platform names.
- `product_release_tags`, a flat `TagAssoc` array populated by entity-tag hydration.

The junction representation supports presentation rules such as selecting a featured platform and preserving the order in which platforms appear. The optional flattened `name` and `display_name` fields reflect the release data-access layer's joined result and allow host applications to compose content URLs without casting.

## Creation And Update Contracts

### CreateProductReleaseData

`CreateProductReleaseData` describes the payload used to create or fully edit a release. Required fields establish the release identity, classification, publication state, author, and associations:

- `title`, `slug`, and `version`
- `release_type`, `release_status`, and `release_date`
- `status` and `author_id`
- `platforms`, as platform UUIDs
- `tags`, as numeric tag IDs

Most content, media, links, SEO values, and video fields are optional. Relationship inputs are simplified compared with hydrated records: for example, GitHub links contain a URL and optional order, while the server supplies IDs and timestamps after persistence.

`UpdateProductReleaseData` is a partial version of the creation contract. It allows update callers to submit only the fields that changed, while retaining the same field names and value constraints.

```typescript
interface UpdateProductReleaseData extends Partial<CreateProductReleaseData> {}
```

### Read Versus Write Shapes

The read and write contracts intentionally differ:

```mermaid
flowchart TD
    Input["Create Or Update Input"] --> Validation["Required Fields And Domain Unions"]
    Validation --> Persistence["Release Persistence Layer"]
    Persistence --> Hydration["Relationship And Author Hydration"]
    Hydration --> ProductRelease["ProductRelease"]
    ProductRelease --> Presentation["Release Pages, SEO, Analytics, And Marketing"]
```

A write payload contains IDs and simple nested inputs. A hydrated `ProductRelease` can additionally include server-generated IDs, timestamps, related entities, absolute URLs, author details, analytics, and generated video artifacts.

## Filtering And Pagination

`ProductReleaseFilters` is the query contract for release lists. It supports:

- `platform` — a platform identifier or `all`.
- `tags` — one or more tag values.
- `version` — a version filter.
- `release_type` — one or more release classifications.
- `release_status` — one or more maturity states.
- `has_breaking_changes` — whether the release contains breaking-change entries.
- `search` — free-text search input.
- `featured` — featured-release filtering.
- `status` — editorial status filtering.
- `ids` — numeric or string identifiers.
- `limit` and `offset` — pagination controls.

`PRODUCT_RELEASES_PAGE_SIZE` is `5`. It defines the default number of releases shown on a list page when the host does not provide an explicit `itemsPerPage` value.

`ProductReleaseListResponse` contains:

- `data`, the hydrated release records.
- `count`, the total matching record count.
- `sync`, optional `DataSync` metadata describing where the releases were mirrored from.

## Media And Video Processing

The release model supports both editorial media and AI-assisted video processing.

### Editorial Media

`ReleaseMedia` supports four media types:

- `image`
- `video`
- `screenshot`
- `demo`

Each item stores a URL, optional title and description, optional display order, and audit timestamps. `featured_image` remains a separate field for the release hero or primary image.

### Video Fields

The model separates source media, derived content, and confidence information:

- `youtube_url` is intended for embeds.
- `main_video_url` is the source used by AI processing.
- `transcript` and optional `ai_transcript_formatted` store transcript output.
- `transcript_words_data` stores word-level transcript data.
- `srt_content` and `highlight_srt_content` store subtitle files.
- `speaker_mapping` associates transcript speakers with display identities.
- `video_summary` stores an AI-generated summary from video transcription.
- `video_bites` stores extracted `VideoTeaser` clips.
- `highlight_video_url`, thumbnail, duration, and source describe a selected highlight video.
- `main_video_thumbnail` stores the primary video thumbnail.
- `ai_confidence_transcript`, `ai_confidence_video_summary`, and `ai_confidence_summary` quantify generated-content confidence.

`highlight_video_source` distinguishes manually selected highlights from `ai_generated` highlights. Nullable fields allow a release to be created before video processing has completed.

```mermaid
sequenceDiagram
    participant Editor as Editor
    participant Release as Release Model
    participant Video as Video Processing
    participant Page as Release Page
    Editor->>Release: Save main video URL
    Release->>Video: Provide source video for processing
    Video-->>Release: Transcript, subtitles, summary, bites, and confidence
    Release-->>Page: Hydrated video fields
    Page->>Page: Render embed, summary, and highlight media
```

## GitHub Release Import

`GitHubRelease` is a compact external-release shape used by a release wizard or import workflow. It contains the GitHub release identifier, tag, name, body, publication timestamp, HTML URL, and `prerelease` and `draft` flags.

The type is separate from `ProductReleaseGitHubLink`:

- `GitHubRelease` represents an external GitHub API result.
- `ProductReleaseGitHubLink` represents the persisted association between an OpenFrame product release and a GitHub URL.

This separation prevents external API fields from being confused with local relationship records.

## SEO, Publishing, And Marketing Fields

The model includes fields needed to publish a release as discoverable content:

- `seo_title`, `seo_description`, and `seo_keywords` provide search metadata.
- `og_image_url` provides Open Graph imagery.
- `documentation_url` and `migration_guide_url` point readers to supporting material.
- `author_id` identifies the author, while the optional hydrated `author` contains `EntityAuthor` data.
- `hubspot_email_id` stores an associated HubSpot email identifier.
- `hubspot_email_url` is computed by an admin read route and is not persisted.

The optional author field is specifically compatible with both hydrated list/detail responses and consumers that only need the scalar author ID.

## Analytics

`view_count` and `download_count` provide aggregate release engagement values. They are part of the hydrated read model and are not required in `CreateProductReleaseData`, which keeps creation focused on editorial input rather than derived counters.

## Validation And Display Constants

### Release Option Constants

`releaseTypeOptions` and `releaseStatusOptions` provide immutable dropdown metadata. Each option combines a domain value with a label, description, and color token. Consumers should use these constants for consistent form controls, badges, and filters rather than recreating labels in individual components.

### Semantic Versioning

`SEMVER_REGEX` accepts versions with:

- Three numeric components separated by dots.
- An optional prerelease suffix beginning with a hyphen.
- An optional build-metadata suffix beginning with a plus sign.

Examples of accepted shapes include `1.2.3`, `1.2.3-beta.1`, and `1.2.3+build.7`. The expression validates the basic shape only; it does not enforce every rule in the full Semantic Versioning specification.

```typescript
const versionExamples = [
  '1.2.3',
  '2.0.0-beta.1',
  '3.4.5+build.7',
];
```

## End-To-End Release Flow

The following flow shows how the contracts cooperate during a typical release lifecycle.

```mermaid
flowchart TD
    Draft["Editor Starts Draft"] --> Form["CreateProductReleaseData"]
    Form --> VersionCheck["Validate Version Shape"]
    VersionCheck --> Associations["Attach Platforms, Tags, And Links"]
    Associations --> Save["Persist Release"]
    Save --> Enrich["Hydrate Author And Relationships"]
    Enrich --> VideoCheck{{"Video Available?"}}
    VideoCheck -->|"Yes"| ProcessVideo["Generate Transcript And Video Summary"]
    VideoCheck -->|"No"| PublishCheck{{"Ready To Publish?"}}
    ProcessVideo --> PublishCheck
    PublishCheck -->|"No"| DraftState["Remain Draft"]
    PublishCheck -->|"Yes"| Published["Publish Release"]
    Published --> List["Return In ProductReleaseListResponse"]
    List --> Detail["Render Release Detail"]
    Detail --> Analytics["Record Views And Downloads"]
```

## Consumer Guidance

### Creating A Release

1. Populate the required identity, classification, date, author, platform, tag, and editorial-status fields.
2. Validate `version` against `SEMVER_REGEX` before submission.
3. Use the option constants for type and status controls.
4. Send relationship inputs as the simplified create shapes rather than hydrated database records.
5. Treat video and SEO fields as optional because they may be generated or completed after the initial save.

### Rendering A Release

1. Use `ProductRelease.status` for editorial visibility decisions.
2. Use `release_status` for maturity badges and support messaging.
3. Render changelog groups through `changelogLabels` so storage keys and visible labels remain aligned.
4. Preserve relationship ordering when `display_order` is present.
5. Guard optional hydrated relationships such as `author`, `platforms`, and link arrays.
6. Do not assume transcript, video, migration-guide, or documentation fields are populated.

### Filtering A Release List

Construct `ProductReleaseFilters` from UI state and pass pagination through `limit` and `offset`. Use `count` from `ProductReleaseListResponse` for pagination calculations, and use `sync` only when the host needs to display data-source synchronization information.

## Compatibility Considerations

- Optional fields are used extensively to support partially authored releases, delayed hydration, and backwards-compatible consumers.
- The `release_type` and `release_status` unions are independent and should not be collapsed into a single state.
- `status` is an editorial state, not a substitute for software maturity.
- External relationship records contain persistence metadata, while create inputs contain only user-editable values.
- `hubspot_email_url` is computed and should not be treated as a durable database field.
- Video-derived fields may be null or absent until asynchronous processing completes.
- `ProductReleaseListResponse.sync` is optional because not every host supplies mirroring metadata.

## Summary

Product Release Types is the shared contract layer for OpenFrame release content. Its central `ProductRelease` model unifies editorial information, release classification, changelog data, external references, platform and tag associations, video intelligence, SEO metadata, publishing state, and analytics. The companion create, update, filter, list-response, option, and validation contracts keep those concerns consistent across release-management interfaces and runtime consumers while leaving data retrieval and presentation to the surrounding application layers.

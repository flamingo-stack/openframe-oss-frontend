# Types Case Study

The Types Case Study module defines the shared TypeScript contract for customer success stories in OpenFrame. It models the complete case study record, the reduced data needed by case study cards, create and update payloads, filtering options, headline metrics, publishing state, media-processing metadata, and list responses.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application. Its source implementation is maintained in the [OpenFrame Frontend Core case study types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/case-study.ts).

## Module Purpose

Types Case Study provides a stable boundary between case study data and the application surfaces that create, filter, publish, render, and enrich customer stories. It is intentionally type-only: it does not fetch data, validate records at runtime, transform media, or render user interface elements.

The contract brings together five concerns:

- **Story content:** title, slug, summary, challenge, solution, and results.
- **Evidence:** headline metrics and short customer quotes.
- **Media:** testimonial videos, thumbnails, video bites, transcripts, captions, summaries, highlights, and processing configuration.
- **Publishing and discovery:** SEO fields, publication status, timestamps, author identity, platform associations, tags, and filters.
- **Relationships:** users, MSP profiles, platforms, tags, authors, customer interviews, and normalized association records.

## Architectural Role

The module belongs to the shared type layer of OpenFrame Frontend Core. Its types are designed to be reused by administrative forms, public case study pages, card and menu surfaces, search or filter controls, and video-processing workflows.

```mermaid
flowchart LR
    Core["OpenFrame Frontend Core"] --> Types["Types Case Study"]
    Types --> Record["CaseStudy record"]
    Types --> Card["CaseStudyCardData"]
    Types --> Write["Create and update payloads"]
    Types --> Query["Filters and list response"]
    Record --> Story["Case study page and administration"]
    Card --> Surface["Cards and navigation surfaces"]
    Write --> Mutation["Create and edit workflows"]
    Query --> Listing["Search and listing workflows"]
```

The repository consumes this contract through the published frontend-core artifact. The type module therefore acts as an integration seam rather than an application-owned domain implementation.

## Type Inventory

| Type | Role | Primary Consumers |
| --- | --- | --- |
| `CaseStudyMetric` | Represents one headline value and its label. | Story pages and case study cards. |
| `CaseStudy` | Represents a hydrated case study record and its optional relations. | Detail views, administration, publishing, and media workflows. |
| `CaseStudyCardData` | Represents the minimal card-oriented projection of a case study. | Cards, menus, and lightweight browser payloads. |
| `CreateCaseStudyData` | Defines the create payload and required publishing associations. | Create forms and mutation clients. |
| `UpdateCaseStudyData` | Partial version of the create payload. | Edit forms and patch-style updates. |
| `CaseStudyFilters` | Defines list, search, discovery, and pagination criteria. | Case study listings and APIs. |
| `CaseStudyListResponse` | Wraps rows with a total count. | Paginated or filtered list responses. |

## Case Study Record

`CaseStudy` is the canonical, full record. It contains required identity and lifecycle fields, nullable editorial fields, optional processing fields, and optional relations populated by joins.

### Identity And Story Fields

The identity fields are:

- `id`: Numeric case study identifier.
- `title`: Display title.
- `slug`: URL-friendly identifier.
- `summary`: Optional short description.
- `featured_image`: Optional cover image URL.

The story body is represented by nullable `challenge`, `solution`, and `results` fields. Nullability allows drafts and partially authored records to exist without pretending that an unfinished section is an empty string.

### Ownership And Related Profiles

`user_id` identifies the OpenMSP user who owns the story. The comments in the source establish an important relationship rule: MSP information is obtained through `user.msp_id`, and company, industry, and testimonial details come from the MSP profile.

The hydrated record can additionally include:

- `user`, containing the owning user profile.
- `msp`, containing MSP information reached through the user relationship.
- `author`, containing the article author profile.
- `customer_interview`, containing the linked interview.
- `platforms`, containing platform records.
- `tags`, containing blog tag records.
- `case_study_platforms`, containing entity-to-platform associations.
- `case_study_tags`, containing the flat tag-association shape produced by tag hydration utilities.

These relation fields are optional because the base row does not require every join to be loaded.

### Publishing And Analytics

The publishing lifecycle is constrained to five states:

- `draft`: Work in progress.
- `ai_drafted`: Draft content produced or assisted by an AI workflow.
- `published`: Publicly available content.
- `scheduled`: Prepared for future publication.
- `archived`: Retained but no longer active.

`published_at` records the publication time when applicable. `author_id` identifies the author, while `created_at` and `updated_at` provide record timestamps. `view_count` carries the aggregate view total used by analytics or editorial surfaces.

## Metrics And Evidence

### Headline Metrics

`CaseStudyMetric` contains exactly two strings:

- `value`: The headline number, such as a percentage or count.
- `label`: The meaning of that number.

A case study may expose at most three headline metrics. The full record models the collection as optional and nullable, so a missing or empty collection explicitly means that the story has no headline metrics. `CaseStudyFilters.withMetrics` supports discovering only records with at least one metric.

### Customer Quotes

`quotes` is an optional array of `EntityQuote` values. The source documents these as short customer quotes stored in JSON and used by the landing hero marquee. This keeps quote presentation separate from the longer `challenge`, `solution`, and `results` narrative fields.

## Media And Video Processing

Types Case Study supports both manually supplied and AI-assisted video workflows.

### Testimonial Sources

The record can hold both possible testimonial URLs:

- `testimonial_video_url`: A YouTube URL, preferred when both sources are present.
- `main_video_url`: An uploaded video URL, used as a fallback when no YouTube URL exists.
- `main_video_thumbnail`: An optional manually selected poster image.

`video_source_type` is retained for compatibility but is deprecated. The source comments indicate that URL detection should be preferred instead.

`video_source` records whether the video is `manual` or `ai_generated`. `video_bites` stores reusable `VideoTeaser` clips, and `customer_interview_id` links the story to the originating customer interview.

### Processing Fields

The processing contract is aligned with the customer interview video pipeline:

- `transcript`: Full transcript text.
- `srt_content`: Standard subtitle content.
- `highlight_srt_content`: Subtitle content for the highlight video.
- `video_summary`: Generated or authored summary.
- `custom_instructions`: Instructions for processing or generation.
- `config`: Extensible clip or highlight configuration.
- `highlight_video_url`: Generated or manually supplied highlight URL.
- `highlight_video_thumbnail`: Highlight poster image.
- `highlight_video_source`: Manual or AI-generated highlight origin.
- `highlight_video_duration_ms`: Highlight duration in milliseconds.

The server-only `transcript_words_data` field is deliberately not included in this client-facing type. This prevents an implementation detail intended for server processing from becoming part of the browser contract.

### Media Selection Flow

```mermaid
flowchart TD
    Start["Case study has media"] --> Youtube{{"YouTube URL available?"}}
    Youtube -->|"Yes"| UseYoutube["Prefer testimonial_video_url"]
    Youtube -->|"No"| Uploaded{{"Uploaded video available?"}}
    Uploaded -->|"Yes"| UseUploaded["Use main_video_url"]
    Uploaded -->|"No"| NoVideo["Render story without testimonial video"]
    UseYoutube --> Poster["Resolve optional poster image"]
    UseUploaded --> Poster
    Poster --> Bites["Attach optional video_bites"]
    Bites --> Highlight["Attach optional highlight video"]
```

## Card Projection

`CaseStudyCardData` is a deliberate lightweight projection rather than a second full record. It uses `Pick` to require only `id`, `title`, `summary`, and `featured_image`, then makes selected media fields optional:

- `main_video_url`
- `main_video_thumbnail`
- `highlight_video_url`
- `highlight_video_thumbnail`
- `video_bites`
- `metrics`

The card projection also narrows related data:

- `user` includes `full_name` and `job_title`, with an optional `avatar_url`.
- `msp` includes `name` and `icon_url`.

This design supports small payloads for menus and card strips while preserving enough information to identify the story, show its cover, display its owner, and expose relevant media or evidence.

```mermaid
flowchart LR
    Full["CaseStudy full row"] --> Projection["Pick identity and editorial fields"]
    Projection --> Optional["Add optional card media and metrics"]
    Optional --> User["Narrow user profile"]
    Optional --> Msp["Narrow MSP profile"]
    User --> Card["CaseStudyCardData"]
    Msp --> Card
    Card --> Render["Card or navigation surface"]
```

## Create And Update Contracts

### Create Payload

`CreateCaseStudyData` describes the fields required to create a story and the fields accepted by the create workflow.

Required fields are:

- `title`
- `slug`
- `status`
- `author_id`
- `platforms`
- `tags`

`platforms` contains platform identifiers as strings, and `tags` contains numeric tag identifiers. `featured_platform` optionally selects one platform as the featured association.

Most editorial, media, SEO, and relationship fields are optional. Nullable video-processing fields allow an administrator to explicitly clear stored values, which is especially important for thumbnails and generated media when a video source changes.

### Update Payload

`UpdateCaseStudyData` is defined as `Partial<CreateCaseStudyData>`. Every create field is therefore optional during updates, allowing patch-style edits without duplicating the field list or drifting from the create contract.

This also means that callers should distinguish between:

- An omitted property, which generally means "leave the existing value unchanged".
- An explicit `null`, where the property permits it, which can clear stored media, processing, or relationship data.
- An empty array, where documented, which can clear metrics or replace associations.

```mermaid
sequenceDiagram
    participant Editor as "Editor"
    participant Form as "Case study form"
    participant Payload as "Create or update payload"
    participant API as "Case study API"
    Editor->>Form: Enter story, media, SEO, and associations
    Form->>Payload: Build typed values
    Payload->>API: Submit required and optional fields
    API-->>Form: Return hydrated CaseStudy
    Form-->>Editor: Show saved status and validation state
```

## Filtering And List Responses

`CaseStudyFilters` supports both editorial discovery and API pagination.

| Filter | Meaning |
| --- | --- |
| `platform` | Filter by a platform identifier or use `all`. |
| `tags` | Filter by one or more tag values. |
| `industry` | Filter using MSP profile industry data. |
| `company_size` | Filter using MSP profile company-size data. |
| `search` | Search case study content or indexed metadata. |
| `featured` | Restrict results to featured stories. |
| `withMetrics` | Restrict results to stories with at least one headline metric. |
| `status` | Filter by publishing state. |
| `limit` | Maximum number of records to return. |
| `offset` | Number of records to skip. |
| `ids` | Restrict results to numeric or string identifiers. |

`CaseStudyListResponse` returns the matching rows in `data` and a numeric `count`. The count is separate from the returned array so consumers can render pagination or result totals without inferring them from the current page length.

```mermaid
flowchart TD
    Input["CaseStudyFilters"] --> Normalize["Normalize platform, tags, profile, and status criteria"]
    Normalize --> Search["Apply search and discovery filters"]
    Search --> Window["Apply limit, offset, or ids"]
    Window --> Response["CaseStudyListResponse"]
    Response --> Rows["data: CaseStudy[]"]
    Response --> Count["count: number"]
```

## Relationship Model

The most important relationship path is the ownership path from a case study to an OpenMSP user and then to the user's MSP profile.

```mermaid
flowchart TD
    Case["CaseStudy"] --> User["UserProfile"]
    User --> MspId["user.msp_id"]
    MspId --> Msp["MSP"]
    Case --> Interview["CustomerInterview"]
    Case --> Platform["PlatformRecord[]"]
    Case --> Tags["BlogTag[]"]
    Case --> Author["Author UserProfile"]
    Case --> PlatformAssoc["EntityPlatformAssoc[]"]
    Case --> TagAssoc["TagAssoc[]"]
```

The model permits both rich joined records and compact records. Consumers should not assume that optional relations are populated merely because the base `CaseStudy` type can represent them.

## Data Lifecycle

A typical case study moves through the following conceptual lifecycle:

1. A user or administrator supplies the required identity, author, platform, and tag fields.
2. Editorial content is added to the challenge, solution, and results sections.
3. Optional metrics, quotes, testimonial media, and SEO metadata are attached.
4. Video-processing fields may be populated manually or by an AI-assisted workflow.
5. The record is saved as a draft or AI-drafted story.
6. A scheduled or published state makes the story eligible for public surfaces.
7. Card projections and filtered list responses expose the appropriate subset of the record.
8. Archived stories remain representable but can be excluded through status filtering.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> AiDrafted
    Draft --> Scheduled
    Draft --> Published
    AiDrafted --> Draft
    AiDrafted --> Scheduled
    AiDrafted --> Published
    Scheduled --> Published
    Published --> Archived
    Archived --> Draft
```

## Design Decisions And Invariants

### Shared Composition

The module imports shared domain types rather than redefining them. This keeps platform, user, MSP, interview, blog tag, entity association, quote, and video teaser shapes consistent with the rest of the frontend-core library.

### Nullable Editorial And Media Fields

Nullable fields distinguish absent content from a populated value. This is important for drafts, explicit clearing in update requests, and records whose video or SEO work is incomplete.

### Bounded Metric Collections

The source documents a maximum of three headline metrics. The TypeScript type models the item shape and optional collection, while enforcement of the maximum remains the responsibility of the form or API layer.

### Compatibility Fields

`video_source_type` remains available but is deprecated. Consumers should prefer URL detection and the newer `video_source` field, while preserving the compatibility field when integrating with older records or external consumers.

### Client-Safe Processing Contract

The type intentionally omits server-only transcript word data. Client code can work with transcript and subtitle results without receiving the internal word-level processing representation.

### Single Source Of Truth For Writes

Update data is derived from create data with `Partial`, preventing create and update payloads from diverging as the case study schema evolves.

## Consumer Guidance

- Use `CaseStudy` when a detail or administration surface needs the full record and may receive hydrated relations.
- Use `CaseStudyCardData` when shipping a compact card or navigation payload to the browser.
- Use `CreateCaseStudyData` for creation workflows, including required platform and tag associations.
- Use `UpdateCaseStudyData` for partial edits and explicit clearing of nullable values.
- Use `CaseStudyFilters` rather than inventing page-specific filter shapes.
- Treat relation fields as optional and handle records returned without joins.
- Prefer `testimonial_video_url` when both testimonial sources are present, as documented by the source contract.
- Treat `video_source_type` as compatibility data and prefer URL detection plus `video_source` for new logic.
- Preserve `null` and empty-array semantics when clearing metrics, posters, highlights, or other optional collections.
- Avoid depending on `transcript_words_data`; it is intentionally outside the client type.

## Source And Ownership

The implementation is owned by the OpenFrame Frontend Core library and is consumed by this repository's web application through the frontend-core package. The authoritative source is the versioned file linked below:

- [Case Study TypeScript Definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/case-study.ts)

Changes to this contract should be evaluated across case study detail pages, cards, administrative forms, list filters, platform and tag association handling, customer interview integration, and video-processing workflows.

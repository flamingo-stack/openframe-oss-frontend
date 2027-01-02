# Case Study Types

The Case Study Types module defines the TypeScript contracts for customer success stories shared through OpenFrame. It models the complete case study record, the reduced shape used by cards, create and update payloads, filtering options, list responses, headline metrics, customer testimonial videos, video-processing output, SEO metadata, publishing state, and joined relations.

The module is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's web application as a shared, compile-time contract. The source of truth is [`case-study.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/case-study.ts).

## Module Role

Case Study Types sits at the boundary between content management, public presentation, customer and MSP identity, platform classification, and testimonial-video processing. It does not fetch data, render components, or perform validation itself. Instead, it gives those layers a common vocabulary for reading and writing case-study data.

```mermaid
flowchart LR
    Content["Content Management"] --> Contract["Case Study Types"]
    Identity["User and MSP Profiles"] --> Contract
    Classification["Platforms and Tags"] --> Contract
    Video["Video Processing"] --> Contract
    Contract --> Cards["Case Study Cards"]
    Contract --> Detail["Case Study Detail Views"]
    Contract --> Admin["Create and Update Forms"]
```

## Architecture Overview

The central `CaseStudy` interface is intentionally broader than the data required by a card or a write form. It can contain persisted fields as well as optional relation fields populated by joins. The smaller types derive from it where possible so that card contracts remain aligned with the full record.

```mermaid
flowchart TD
    Metric["CaseStudyMetric"] --> Study["CaseStudy"]
    Study --> Card["CaseStudyCardData"]
    Create["CreateCaseStudyData"] --> Update["UpdateCaseStudyData"]
    Filters["CaseStudyFilters"] --> List["CaseStudyListResponse"]
    Study --> List
    VideoTypes["VideoTeaser and EntityQuote"] --> Study
    ProfileTypes["UserProfile and MSP"] --> Study
    ContentTypes["BlogTag and TagAssoc"] --> Study
    PlatformTypes["PlatformRecord and EntityPlatformAssoc"] --> Study
    Interview["CustomerInterview"] --> Study
```

## Core Type Inventory

### Case Study Metric

`CaseStudyMetric` represents one headline result, such as a percentage or an automation outcome.

| Field | Type | Meaning |
| --- | --- | --- |
| `value` | `string` | The displayed number or value. |
| `label` | `string` | The explanation displayed with the value. |

A case study supports at most three headline metrics. `CaseStudy.metrics` is nullable and optional because older or partially loaded records may contain no metrics.

### Case Study

`CaseStudy` is the canonical persisted and hydrated record. Its required scalar fields are grouped below.

#### Identity and Story

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Numeric case-study identifier. |
| `title` | `string` | Story title. |
| `slug` | `string` | URL-friendly story identifier. |
| `summary` | `string \| null` | Short description for listings and previews. |
| `featured_image` | `string \| null` | Primary cover-image URL. |
| `user_id` | `string \| null` | OpenMSP user who owns the story. The MSP is resolved through the user's `msp_id`. |
| `challenge` | `string \| null` | Customer or business problem. |
| `solution` | `string \| null` | Approach or intervention described by the story. |
| `results` | `string \| null` | Outcome narrative. |
| `metrics` | `CaseStudyMetric[] \| null` | Optional headline results, with at most three entries. |

Company, industry, size, and testimonial profile information is supplied by the related user and MSP records rather than duplicated as scalar fields on `CaseStudy`.

#### Testimonial Video and Processing

| Field | Type | Meaning |
| --- | --- | --- |
| `testimonial_video_url` | `string \| null` | Preferred YouTube testimonial URL. |
| `main_video_url` | `string \| null` | Uploaded testimonial-video URL, used as a fallback when no YouTube URL exists. |
| `main_video_thumbnail` | `string \| null` | Optional manual poster image for the main testimonial video. |
| `video_source_type` | `'youtube' \| 'uploaded' \| null` | Deprecated source classification. URL detection is preferred. |
| `video_source` | `'manual' \| 'ai_generated' \| null` | Origin of the video. |
| `video_bites` | `VideoTeaser[]` | Short clips derived from an interview or added manually. |
| `customer_interview_id` | `number \| null` | Linked customer-interview identifier. |
| `transcript` | `string \| null` | Optional transcript text. |
| `srt_content` | `string \| null` | Optional subtitle file content. |
| `highlight_srt_content` | `string \| null` | Optional subtitles for the highlight video. |
| `video_summary` | `string \| null` | Generated or authored video summary. |
| `quotes` | `EntityQuote[]` | Short customer quotes used by presentation surfaces such as a hero marquee. |
| `custom_instructions` | `string \| null` | Instructions for video processing. |
| `config` | `Record<string, unknown> \| null` | Clip or highlight-processing configuration. |
| `highlight_video_url` | `string \| null` | URL for a generated or manually supplied highlight video. |
| `highlight_video_thumbnail` | `string \| null` | Poster image for the highlight video. |
| `highlight_video_source` | `'manual' \| 'ai_generated' \| null` | Origin of the highlight video. |
| `highlight_video_duration_ms` | `number \| null` | Highlight duration in milliseconds. |

The type deliberately does not expose server-only `transcript_words_data`. The optional processing fields provide parity with the customer-interview video pipeline while keeping the public contract explicit.

#### SEO, Publishing, and Analytics

| Field | Type | Meaning |
| --- | --- | --- |
| `seo_title` | `string \| null` | Search-result title. |
| `seo_description` | `string \| null` | Search-result description. |
| `seo_keywords` | `string \| null` | SEO keyword string. |
| `og_image_url` | `string \| null` | Open Graph image URL. |
| `status` | `'draft' \| 'ai_drafted' \| 'published' \| 'scheduled' \| 'archived'` | Editorial lifecycle state. |
| `published_at` | `string \| null` | Publication timestamp, when applicable. |
| `author_id` | `string \| null` | User who authored the story. |
| `created_at` | `string` | Creation timestamp. |
| `updated_at` | `string` | Last-update timestamp. |
| `view_count` | `number` | Recorded view count. |

#### Hydrated Relations

All relation fields are optional because they are populated only when the relevant query or join requests them.

| Field | Type | Purpose |
| --- | --- | --- |
| `platforms` | `PlatformRecord[]` | Platform records associated with the story. |
| `tags` | `BlogTag[]` | Blog-style tag records. |
| `user` | `UserProfile` | Owner profile, including the MSP reference. |
| `msp` | `MSP` | MSP profile with company, industry, size, and testimonial context. |
| `author` | `UserProfile` | Article or story author profile. |
| `customer_interview` | `CustomerInterview` | Linked interview record. |
| `case_study_platforms` | `EntityPlatformAssoc[]` | Flat platform-association rows. |
| `case_study_tags` | `TagAssoc[]` | Flat tag-association rows hydrated by shared entity-tag utilities. |

## Presentation and Write Shapes

### Case Study Card Data

`CaseStudyCardData` is optimized for list cards and lightweight surfaces. It requires only `id`, `title`, `summary`, and `featured_image` from `CaseStudy`. Video fields, thumbnails, highlight data, video bites, and metrics are partial because a card may receive only the subset needed by its surface.

The card also accepts compact identity data:

- `user.full_name` and `user.job_title` are required when `user` is present.
- `user.avatar_url` is optional.
- `msp.name` and `msp.icon_url` are available when `msp` is present.

A full `CaseStudy` satisfies the card shape, while a menu or public listing can safely send a reduced object.

### Create Case Study Data

`CreateCaseStudyData` describes the administrative write payload. It requires:

- `title`, `slug`, and `author_id`;
- an explicit editorial `status`;
- `platforms` as an array of platform UUID strings; and
- `tags` as an array of numeric tag identifiers.

Most story, media, SEO, and relation inputs are optional. Nullable video-processing fields allow an editor to clear previously stored values. `main_video_thumbnail` is specifically nullable so an admin form can remove a stale poster when the testimonial source changes.

The payload uses `featured_platform` for the selected featured platform, while `platforms` carries the full platform selection.

`UpdateCaseStudyData` is `Partial<CreateCaseStudyData>`, so every create field becomes optional for patch-style updates. The implementation should still preserve any API-level requirements that are not represented by this type.

## Filtering and List Responses

`CaseStudyFilters` describes query controls for case-study listings.

| Field | Type | Meaning |
| --- | --- | --- |
| `platform` | `string \| 'all'` | Restrict by platform or request all platforms. |
| `tags` | `string[]` | Restrict by tag values. |
| `industry` | `string` | Filter by industry from the MSP profile. |
| `company_size` | `string` | Filter by company size from the MSP profile. |
| `search` | `string` | Free-text search term. |
| `featured` | `boolean` | Restrict to featured stories. |
| `withMetrics` | `boolean` | Restrict to stories with at least one headline metric. |
| `status` | `string` | Editorial status filter. |
| `limit` | `number` | Maximum number of records. |
| `offset` | `number` | Pagination offset. |
| `ids` | `(number \| string)[]` | Restrict the result to selected identifiers. |

`CaseStudyListResponse` returns the matching records in `data` and the total or reported result count in `count`.

## Data Flow

The type relationships support two common flows: an editor creates or updates a story, and a reader receives either a card projection or a complete detail record.

```mermaid
sequenceDiagram
    participant Editor as Editor
    participant Form as Admin Form
    participant Service as Content Service
    participant Store as Case Study Store
    participant View as Public View

    Editor->>Form: Enter story, SEO, platform, tag, and video data
    Form->>Service: CreateCaseStudyData or UpdateCaseStudyData
    Service->>Store: Persist case study fields and associations
    Store-->>Service: Hydrated CaseStudy
    Service-->>View: CaseStudyCardData or CaseStudy
    View->>View: Render story, metrics, identity, and media
```

## Invariants and Compatibility Notes

- `CaseStudyMetric` values are strings so formatting remains under presentation control; consumers should not assume the value is numeric.
- Metrics are intended to contain no more than three entries. The type documents this product constraint but does not enforce it at runtime.
- `summary`, story sections, media URLs, SEO values, and publication timestamps commonly use `null` to represent an explicitly empty persisted value.
- Relation fields are optional and must be handled as absent when a query does not hydrate them.
- `video_source_type` is retained for compatibility but is deprecated. Consumers should prefer URL detection and `video_source`.
- `video_bites` is a required array on `CaseStudy`, while the card projection makes it optional to support compact payloads.
- `transcript_words_data` is intentionally excluded because it is server-only.
- `UpdateCaseStudyData` permits partial updates, including nullable fields that clear stored media or processing output.
- The type declarations do not validate slug uniqueness, URL format, UUID format, status transitions, metric count, or platform and tag existence. Those constraints belong to the service or persistence layer.

## Usage Guidance

Use `CaseStudy` when a detail view or service needs the complete hydrated story. Use `CaseStudyCardData` when sending only card-safe data to a listing, navigation surface, or menu. Use `CreateCaseStudyData` for complete creation forms and `UpdateCaseStudyData` for partial edits. Pair `CaseStudyFilters` with `CaseStudyListResponse` for paginated or filtered listings.

Keep relation-dependent UI defensive: a case study can be valid without `platforms`, `tags`, `msp`, `author`, or `customer_interview` being present in the response. For media, prefer the explicit main or highlight URLs and treat thumbnails and generated processing output as optional enhancements.

## Source and Ownership

The implementation is maintained in the OpenFrame OSS Library rather than in this repository. Changes to the shared contracts should be coordinated with consumers of `@flamingo-stack/openframe-frontend-core`, especially forms, listing cards, detail views, and video-processing integrations.

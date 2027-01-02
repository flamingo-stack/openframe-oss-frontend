# Customer Interview Types

The Customer Interview Types module defines the TypeScript contracts used to represent customer interview content, create and update interview records, filter interview collections, and return paginated results. It is published by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module models an interview as a publishable customer story centered on video content. It combines customer and MSP relationships, platform associations, optional case-study linkage, SEO metadata, publishing state, analytics, and AI-generated transcription and video-processing results.

## Source And Ownership

The definitions are implemented in [`customer-interview.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/customer-interview.ts) in the `@flamingo-stack/openframe-frontend-core` artifact. The frontend imports these contracts rather than redefining the interview payload shape locally.

The module exports five named contracts and one related update type:

| Contract | Purpose |
| --- | --- |
| `CustomerInterviewConfig` | Per-interview options for AI highlight generation. |
| `CustomerInterview` | Complete persisted interview model, including optional joined relations and AI output. |
| `CreateCustomerInterviewData` | Required and optional fields for creating an interview. |
| `UpdateCustomerInterviewData` | Partial form of the create payload for updates. |
| `CustomerInterviewFilters` | Collection filtering and pagination parameters. |
| `CustomerInterviewListResponse` | Collection result containing records and a total count. |

## Module Architecture

The module is a type boundary. It does not implement persistence, video processing, transcription, publishing, or API requests. Instead, it gives those layers a shared vocabulary for the data crossing their boundaries.

```mermaid
flowchart LR
    Editor["Interview Editor"] --> Create["CreateCustomerInterviewData"]
    Create --> Record["CustomerInterview"]
    Record --> List["CustomerInterviewListResponse"]
    Filters["CustomerInterviewFilters"] --> List
    Record --> AI["AI Transcript And Video Results"]
    Record --> Relations["Customer, MSP, Platform, Author, Case Study Relations"]
    Config["CustomerInterviewConfig"] --> AI
```

## Core Domain Model

### Customer Interview

`CustomerInterview` is the canonical read model. It includes the fields needed to display, publish, search, analyze, and enrich a customer interview.

#### Identity And Content

- `id` is the numeric persisted identifier.
- `title` is the human-readable interview title.
- `slug` is the URL-oriented identifier.
- `video_summary` stores an AI-generated summary and may contain Markdown.
- `transcript` stores the formatted transcript and may contain Markdown.
- `custom_instructions` contains editor-provided instructions used to steer case-study generation and video-processing prompts.

#### Customer And Media Associations

- `user_id` identifies the OpenMSP customer and may be null.
- `main_video_url` identifies the primary interview video and may be null.
- `main_video_thumbnail` optionally identifies the primary video's thumbnail.
- `teasers` contains `VideoTeaser` records. It is represented as an array rather than a nullable value.
- `quotes` contains short customer quotes as `EntityQuote` records. The source contract documents this as a non-null JSONB array whose default is an empty array.
- `case_study_id` optionally links the interview to a case study.

#### Highlight Video

The model supports a generated or manually supplied highlight video:

- `highlight_video_url` stores the highlight video URL.
- `highlight_video_thumbnail` stores its thumbnail.
- `highlight_video_duration_ms` stores duration in milliseconds.
- `highlight_video_source` distinguishes `manual` from `ai_generated` output, or represents an unavailable source with `null`.
- `highlight_srt_content` stores subtitle content for the highlight video.

#### SEO And Presentation Metadata

The following nullable strings support public presentation and search indexing:

- `seo_title`
- `seo_description`
- `seo_keywords`
- `og_image_url`
- `featured_image`

The contract intentionally keeps these values separate from the interview's editorial content, allowing presentation metadata to be incomplete while the record remains valid.

#### Publishing And Audit State

`status` is a two-state workflow:

- `draft` indicates an interview that is not complete.
- `completed` indicates an interview that has completed the publishing workflow.

`completed_at` records the completion timestamp when available. `author_id` identifies the user responsible for the interview. `created_at` and `updated_at` provide record timestamps. `view_count` stores the interview's analytics count.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Completed: Editorial completion
    Completed --> Completed: Content or metadata update
    Draft --> Draft: Save changes
```

The type does not define a transition function or enforce that `completed_at` is populated when the status is `completed`; those invariants belong to the application or persistence layer.

## AI Processing Model

AI-related fields are optional because an interview may exist before processing starts, while processing is underway, or after a processing failure.

### Processing Statuses

There are three independent status channels:

- `ai_transcript_status`
- `ai_summary_status`
- `ai_clips_status`

Each status can be `pending`, `processing`, `completed`, or `failed`. The independent fields allow transcription, summarization, and clip generation to progress or fail separately.

`ai_processing_started_at`, `ai_processing_completed_at`, and `ai_processing_error` provide coarse-grained processing timing and error information. They do not replace the three per-output statuses.

### Generated Output

The model can carry the following generated results:

- `ai_transcript_raw`: raw transcription output.
- `ai_transcript_formatted`: formatted transcript suitable for presentation.
- `ai_confidence_transcript`: confidence score for the transcript.
- `ai_confidence_video_summary`: confidence score for the video-derived summary.
- `ai_summary_bullets`: concise summary points.
- `ai_summary_gist`: a short summary gist.
- `ai_speakers`: identified speakers as `Speaker` records.
- `ai_video_clips`: generated clips as `VideoClip` records.

External provider identifiers are retained for correlation and webhook processing:

- `assemblyai_transcript_id` identifies the AssemblyAI transcript.
- `twelvelabs_video_id` identifies the Twelve Labs video.

```mermaid
flowchart TD
    Interview["Customer Interview"] --> Transcript["Transcription"]
    Interview --> Summary["Video Summary"]
    Interview --> Clips["Video Clips"]
    Transcript --> TranscriptState["ai_transcript_status"]
    Summary --> SummaryState["ai_summary_status"]
    Clips --> ClipsState["ai_clips_status"]
    Transcript --> TranscriptData["Raw And Formatted Transcript"]
    Summary --> SummaryData["Gist, Bullets, Confidence"]
    Clips --> ClipsData["Clips, Speakers, Word Data"]
```

### Transcript Processing Data

The module also carries lower-level data needed for subtitle and highlight production:

- `transcript_words_data` contains word-level `TranscriptWord` entries.
- `srt_content` contains subtitles for the main transcript.
- `highlight_srt_content` contains subtitles for the highlight video.
- `incentive_excluded_ranges` identifies transcript ranges excluded during incentive-related processing.
- `speaker_mapping` maps provider speaker labels such as `A` and `B` to actual person information.

These fields separate machine-processing artifacts from the Markdown transcript intended for ordinary presentation.

## Configuration

`CustomerInterviewConfig` currently exposes one optional setting:

```typescript
export interface CustomerInterviewConfig {
  /** Target duration in seconds for an AI-generated highlight video. */
  highlight_target_duration_seconds?: number;
}
```

The documented default target is 180 seconds. Because the property is optional, callers should apply the default when the configuration or property is absent rather than assuming the value is always serialized.

## Create And Update Contracts

`CreateCustomerInterviewData` describes the write-side payload. The required fields are:

- `title`
- `slug`
- `status`
- `author_id`
- `platforms`

`platforms` is an array of platform IDs represented as strings. `featured_platform` optionally identifies the featured platform.

Most content and presentation properties are optional during creation, including the transcript, summary, media URLs, subtitles, teasers, quotes, case-study association, SEO values, configuration, and custom instructions. This supports creating a draft before all editorial and AI content is available.

The create contract accepts `completed_at` as nullable and permits `highlight_video_url` and `main_video_thumbnail` to be explicitly null. `user_id` is the customer UUID, while `author_id` identifies the author of the interview; these fields represent different actors.

`UpdateCustomerInterviewData` is defined as `Partial<CreateCustomerInterviewData>`. An update can therefore contain any subset of create fields, including an explicit null for fields whose create contract allows null. The type does not define patch semantics beyond optionality; the API or repository layer determines how omitted and null values are applied.

```mermaid
flowchart LR
    Draft["Draft Form"] --> Payload["CreateCustomerInterviewData"]
    Payload --> Persist["Persist Interview"]
    Existing["Existing Interview"] --> Patch["UpdateCustomerInterviewData"]
    Patch --> Persist
    Persist --> Read["CustomerInterview"]
```

## Filtering And Collection Results

`CustomerInterviewFilters` supports list and search views:

| Field | Type | Meaning |
| --- | --- | --- |
| `platform` | `string \| 'all'` | Restricts results to a platform or requests all platforms. |
| `industry` | `string` | Filters by industry derived from MSP profile data. |
| `company_size` | `string` | Filters by company size derived from MSP profile data. |
| `search` | `string` | Free-text search criteria. |
| `featured` | `boolean` | Restricts results by featured state. |
| `status` | `'draft' \| 'completed' \| 'all'` | Restricts the publishing state or requests all states. |
| `limit` | `number` | Maximum number of records requested. |
| `offset` | `number` | Starting position for offset pagination. |
| `ids` | `(number \| string)[]` | Restricts results to specific interview identifiers. |

All filter fields are optional. A caller can combine platform, profile-derived filters, search, status, featured state, and pagination in one request.

`CustomerInterviewListResponse` returns:

- `data`: the matching `CustomerInterview` records.
- `count`: the collection count supplied by the list operation.

The contract does not distinguish whether `count` is the total matching count or the current page size. Consumers should follow the semantics of the backing API.

## Relations And Imported Types

The read model uses related contracts from the same frontend-core type library:

| Relation or field | Imported type | Role |
| --- | --- | --- |
| `case_study` | `CaseStudy` | Optional linked case study. |
| `customer_interview_platforms` | `EntityPlatformAssoc[]` | Platform association rows. |
| `platforms` | `PlatformRecord[]` | Joined platform records for display and filtering. |
| `msp` | `MSP` | The customer's managed service provider data. |
| `user`, `author` | `UserProfile` | Customer and interview-author profiles. |
| `quotes` | `EntityQuote[]` | Short customer quotations. |
| `teasers` | `VideoTeaser[]` | Short video teaser metadata. |
| `ai_speakers` | `Speaker[]` | Identified speakers. |
| `ai_video_clips` | `VideoClip[]` | Generated video clips. |
| `transcript_words_data` | `TranscriptWord[]` | Word-level transcript timing or content. |
| `speaker_mapping` | `SpeakerMapping` | Provider-label to person mapping. |
| `incentive_excluded_ranges` | `ExcludedRange[]` | Ranges omitted from incentive-related processing. |

The relations are optional on `CustomerInterview` because they are populated by joins. A base record may therefore contain only scalar fields and media or AI data, while detail views can receive enriched records with customer, platform, author, MSP, and case-study objects.

```mermaid
classDiagram
    class CustomerInterview {
        +number id
        +string title
        +string slug
        +string status
        +number view_count
        +CustomerInterviewConfig config
    }
    class CustomerInterviewConfig {
        +number highlight_target_duration_seconds
    }
    class UserProfile {
        +string profile
    }
    class MSP {
        +string organization
    }
    class PlatformRecord {
        +string platform
    }
    class CaseStudy {
        +number id
    }
    CustomerInterview --> CustomerInterviewConfig
    CustomerInterview --> UserProfile : customer
    CustomerInterview --> UserProfile : author
    CustomerInterview --> MSP
    CustomerInterview --> PlatformRecord
    CustomerInterview --> CaseStudy
```

The diagram shows the contract-level relationships rather than concrete fields from the imported types. Those imported types remain owned by their respective modules.

## Nullability And Optionality

The module uses nullability and optionality for different purposes:

- A nullable property is part of the persisted or returned shape but may have no value, such as `video_summary`, `user_id`, or `case_study_id`.
- An optional property may be absent because it is loaded only for certain queries, produced only after AI processing, or not required in a create payload.
- An optional nullable property, such as `highlight_video_url`, can be omitted or explicitly set to null.
- `teasers` and `quotes` are arrays on the read model, with `quotes` explicitly documented as non-null and defaulting to an empty array.

Consumers should avoid treating absent AI fields as processing failures. The corresponding status fields and error field provide the processing context.

## Typical Data Flow

A typical interview lifecycle crosses several boundaries:

1. An editor supplies the required identity, author, status, and platform information.
2. The application creates a record using `CreateCustomerInterviewData`, commonly as a draft.
3. Media, transcript, SEO, and customer details are added or joined as they become available.
4. AI processing produces transcript, summary, speaker, subtitle, and clip fields independently.
5. The interview is completed through the `draft` to `completed` workflow.
6. List views request `CustomerInterviewFilters` and receive `CustomerInterviewListResponse`.
7. Detail views consume the enriched `CustomerInterview` model and may use its optional relations.

```mermaid
sequenceDiagram
    participant Editor
    participant Frontend
    participant API
    participant AI
    Editor->>Frontend: Enter interview metadata
    Frontend->>API: Submit CreateCustomerInterviewData
    API-->>Frontend: Return CustomerInterview draft
    Frontend->>AI: Start transcript, summary, or clip processing
    AI-->>API: Store independent processing results
    API-->>Frontend: Expose updated CustomerInterview
    Editor->>Frontend: Mark interview completed
    Frontend->>API: Submit status update
    API-->>Frontend: Return completed CustomerInterview
```

## Implementation Guidance

- Use `CustomerInterview` for read models and joined detail responses.
- Use `CreateCustomerInterviewData` for creation forms and write requests.
- Use `UpdateCustomerInterviewData` for partial edits rather than duplicating an ad hoc patch type.
- Preserve provider identifiers when integrating asynchronous AssemblyAI or Twelve Labs workflows.
- Treat AI statuses independently. A completed transcript does not imply that summary or clip generation has completed.
- Apply the documented 180-second target when `highlight_target_duration_seconds` is absent.
- Keep customer identity (`user_id`) separate from authorship (`author_id`).
- Render `video_summary` and `transcript` as Markdown only in a surface that intentionally supports Markdown.
- Do not assume optional relations are present; they depend on the query and join strategy.
- Validate status, URLs, identifiers, and timestamps at the API or persistence boundary because the TypeScript interfaces describe shape, not runtime validation.

## Summary

Customer Interview Types provides the shared contracts for a video-first customer-story workflow. Its central `CustomerInterview` model unifies editorial content, customer and platform relationships, publishing state, SEO metadata, analytics, subtitles, and asynchronous AI outputs. The write contracts support incremental drafting and partial updates, while the filter and list contracts standardize collection views. The module's type-only design keeps orchestration and validation in application services while ensuring that frontend consumers agree on the shape of interview data.
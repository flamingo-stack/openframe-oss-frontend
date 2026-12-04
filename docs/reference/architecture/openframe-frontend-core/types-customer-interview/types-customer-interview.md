# Types Customer Interview

The Types Customer Interview module defines the shared TypeScript contracts for customer-interview records, authoring payloads, filtering, list responses, video content, AI-generated processing results, publishing state, and related customer data. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application.

The module is a type-only integration boundary. It does not fetch data, persist records, invoke AI providers, render a page, or implement video processing. Instead, it gives those layers a common vocabulary for representing a customer interview and the content produced from it.

Source definition: [customer-interview.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/customer-interview.ts) in the OpenFrame Frontend Core library.

## Module Scope

The module covers five primary contracts:

- `CustomerInterviewConfig` describes per-interview generation options.
- `CustomerInterview` describes a persisted interview and its optional joined relations.
- `CreateCustomerInterviewData` describes the required and optional fields for creating an interview.
- `UpdateCustomerInterviewData` is a partial version of the creation payload for updates.
- `CustomerInterviewFilters` describes list and search criteria.
- `CustomerInterviewListResponse` wraps a collection and its total count.

The contracts deliberately reference neighboring domain types rather than duplicating them. Video-processing structures represent transcript and clip data, platform structures represent categorization, user structures represent customers and authors, and case-study structures represent an optional downstream content relationship.

## Architecture Overview

```mermaid
flowchart LR
    App["Web Application"] --> Contracts["Types Customer Interview"]
    Contracts --> Interview["Customer Interview Record"]
    Contracts --> Create["Create and Update Payloads"]
    Contracts --> Filters["Filter and List Contracts"]
    Contracts --> Video["Video Processing Types"]
    Contracts --> Relations["Customer, Platform, MSP, and Case Study Types"]
    Video --> Transcript["Transcript and Speaker Data"]
    Video --> Clips["Video Teasers and Clips"]
    Relations --> Joined["Optional Joined Relations"]
```

The application uses the module in several directions:

1. A persisted record is represented by `CustomerInterview`.
2. An authoring surface sends `CreateCustomerInterviewData` or an update payload derived from it.
3. A list surface supplies `CustomerInterviewFilters` and receives `CustomerInterviewListResponse`.
4. AI and media workflows populate transcript, summary, speaker, quote, subtitle, and clip fields on the record.
5. Relation fields allow a detail response to include customer, MSP, author, platform, and case-study information when the data layer joins them.

## Core Data Model

`CustomerInterview` combines editorial metadata, media references, customer relationships, publishing state, AI-processing state, and analytics.

```mermaid
flowchart TD
    Root["Customer Interview"] --> Identity["Identity and Editorial Fields"]
    Root --> Customer["Customer and Organization"]
    Root --> Media["Video and Subtitle Data"]
    Root --> AI["AI Processing and Generated Content"]
    Root --> Publishing["Publishing and SEO"]
    Root --> Relations["Optional Joined Relations"]
    Identity --> IdFields["id, title, slug, timestamps"]
    Customer --> CustomerFields["user_id, user, msp"]
    Media --> MediaFields["main video, highlight video, teasers, quotes"]
    AI --> AIFields["transcript, summary, speakers, clips, confidence"]
    Publishing --> PublishFields["status, completed_at, author, SEO fields"]
    Relations --> RelationFields["platforms, author, case study, associations"]
```

### Identity And Editorial Fields

- `id` is the numeric record identifier.
- `title` and `slug` identify and address the interview in editorial contexts.
- `video_summary` stores an AI-generated, Markdown-capable summary.
- `transcript` stores a Markdown-capable transcript.
- `custom_instructions` stores editor-provided instructions that guide case-study generation and video-processing prompts.
- `created_at` and `updated_at` record lifecycle timestamps.
- `view_count` stores the interview's analytics count.

`video_summary`, `transcript`, and `custom_instructions` are nullable on the persisted record because a draft or an incompletely processed interview may not yet have those values.

### Customer And Organization Fields

- `user_id` identifies the OpenMSP user who is the customer and may be null.
- `user` optionally contains the joined `UserProfile`.
- `msp` optionally contains the customer's joined `MSP`; the source comment indicates that the customer relationship is obtained through the user's `msp_id`.
- `author_id` identifies the user who authored the interview and may be null on the persisted record.
- `author` optionally contains the joined author `UserProfile`.

The separation between identifier fields and relation fields allows lightweight list queries to return IDs while detail queries can include expanded objects.

### Media And Video Fields

The record supports both the original interview media and a generated highlight experience:

- `main_video_url` points to the primary interview video.
- `main_video_thumbnail` optionally provides its thumbnail.
- `teasers` is a non-null `VideoTeaser[]` JSONB collection.
- `quotes` is a non-null `EntityQuote[]` JSONB collection. The source specifies that the database column defaults to an empty array.
- `highlight_video_url` points to an optional AI-generated or manually supplied highlight video.
- `highlight_video_thumbnail` and `highlight_video_duration_ms` describe the highlight asset.
- `highlight_video_source` distinguishes `manual` from `ai_generated` content, or represents no source with `null`.
- `srt_content` stores subtitles for the main video.
- `highlight_srt_content` stores subtitles for the highlight video.

The module does not prescribe how URLs are uploaded, authenticated, transcoded, or played. Those responsibilities belong to the media and application layers that consume these contracts.

## AI Processing Model

AI work is represented by independent status fields for transcription, summarization, and clip generation. Each status may be `pending`, `processing`, `completed`, or `failed`.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Processing
    Processing --> Completed
    Processing --> Failed
    Failed --> Pending
    Completed --> [*]
```

The record can additionally contain:

- `ai_processing_started_at` and `ai_processing_completed_at` for overall processing timing.
- `ai_processing_error` for an overall processing failure message.
- `ai_transcript_raw` for raw transcription output.
- `ai_transcript_formatted` for formatted transcription output.
- `ai_confidence_transcript` for transcript confidence.
- `ai_confidence_video_summary` for video-summary confidence.
- `ai_summary_bullets` and `ai_summary_gist` for structured summary output.
- `ai_speakers` for identified speakers.
- `ai_video_clips` for generated clip metadata.
- `assemblyai_transcript_id` and `twelvelabs_video_id` for external-provider tracking.
- `transcript_words_data` for word-level timing and transcript processing.
- `incentive_excluded_ranges` for transcript ranges excluded from processing because they mention incentives.
- `speaker_mapping` for mapping provider labels such as `A` and `B` to actual people.

The three task statuses are independent rather than a single union status. This supports, for example, a completed transcript while clip generation is still processing or has failed.

## Publishing And SEO

Publishing uses a deliberately small workflow:

- `draft` indicates an interview that is still being prepared.
- `completed` indicates an interview ready for the completed state.
- `completed_at` records when completion occurred and may be null.

SEO fields are optional or nullable on the persisted record:

- `seo_title`
- `seo_description`
- `seo_keywords`
- `og_image_url`
- `featured_image`

The type layer does not enforce SEO content quality or validate that media URLs are reachable. Those checks must be implemented by the authoring or API layer.

## Related Domain Types

The module imports and reuses these library contracts:

| Related Type | Role In Types Customer Interview |
| --- | --- |
| `CaseStudy` | Optional case-study content linked by `case_study_id` and `case_study`. |
| `EntityPlatformAssoc` | Joined platform-association records in `customer_interview_platforms`. |
| `PlatformRecord` | Expanded platform records in `platforms`. |
| `MSP` | The customer's managed-service-provider organization in `msp`. |
| `UserProfile` | The customer and author profiles in `user` and `author`. |
| `VideoTeaser` | Short teaser media entries in `teasers`. |
| `EntityQuote` | Short customer quotes in `quotes`. |
| `Speaker` | AI-identified speaker entries in `ai_speakers`. |
| `VideoClip` | AI-generated or processed clips in `ai_video_clips`. |
| `TranscriptWord` | Word-level transcript timing data in `transcript_words_data`. |
| `SpeakerMapping` | Provider-label to person mapping in `speaker_mapping`. |
| `ExcludedRange` | Transcript ranges omitted from incentive-related processing. |

These imports keep the customer-interview contract aligned with the library's shared customer, platform, case-study, and video-processing models.

## Configuration

`CustomerInterviewConfig` currently contains one optional setting:

- `highlight_target_duration_seconds`: the target duration, in seconds, for an AI-generated highlight video. The source documents a default of 180 seconds, but the type itself does not apply that default at runtime.

The configuration is stored on `CustomerInterview.config` and may be supplied through `CreateCustomerInterviewData.config`.

## Creation And Update Payloads

`CreateCustomerInterviewData` is the authoring boundary. It requires:

- `title`
- `slug`
- `status`, restricted to `draft` or `completed`
- `author_id`
- `platforms`, an array of platform IDs

Most content, customer, media, SEO, and configuration fields are optional during creation. This supports drafts and workflows where transcription or highlight generation occurs after the initial record is created.

Notable creation-only workflow fields include:

- `featured_platform`, identifying the featured platform ID.
- `platforms`, identifying all associated platform IDs.
- `user_id`, identifying the customer UUID.
- `case_study_id`, linking an optional case study.
- `custom_instructions`, steering downstream generation prompts.

`UpdateCustomerInterviewData` is defined as `Partial<CreateCustomerInterviewData>`. Therefore, an update may contain any subset of creation fields, but the type does not itself distinguish between omitted values and explicit null values where the underlying property permits null.

## Filtering And List Responses

`CustomerInterviewFilters` supports list, search, and administrative views:

- `platform` filters by one platform or the special value `all`.
- `industry` and `company_size` filter using MSP profile data.
- `search` provides free-text filtering.
- `featured` filters featured interviews when supplied.
- `status` accepts `draft`, `completed`, or `all`.
- `limit` and `offset` support offset pagination.
- `ids` restricts results to numeric or string identifiers.

`CustomerInterviewListResponse` returns:

- `data`: the matching `CustomerInterview[]` records.
- `count`: the total count associated with the query result.

```mermaid
sequenceDiagram
    participant UI as "Interview List UI"
    participant Query as "Query Layer"
    participant Types as "Types Customer Interview"
    participant Store as "Interview Store"
    UI->>Query: Build filters
    Query->>Types: Validate contract shape
    Query->>Store: Request filtered interviews
    Store-->>Query: data and count
    Query-->>UI: CustomerInterviewListResponse
```

The sequence shows the contract boundary, not a concrete runtime API. The module defines the shapes exchanged by these layers but does not define the query implementation.

## End-To-End Content Flow

```mermaid
flowchart TD
    Draft["Create Draft"] --> Configure["Apply Interview Configuration"]
    Configure --> Source["Attach Customer and Platform IDs"]
    Source --> Process["Run Transcription and Video Processing"]
    Process --> Transcript["Store Transcript and Speaker Data"]
    Process --> Summary["Store Summary and Confidence"]
    Process --> Clips["Store Teasers, Quotes, and Clips"]
    Transcript --> Review["Editorial Review"]
    Summary --> Review
    Clips --> Review
    Review --> Publish["Mark Completed"]
    Publish --> List["Expose in Filtered Lists"]
```

A typical implementation can use the contracts in this order:

1. Create a draft with the required authoring fields.
2. Associate the customer and platforms.
3. Configure the target highlight duration and any custom instructions.
4. Run transcription, summary, and clip workflows independently.
5. Store provider IDs, statuses, confidence values, and generated media.
6. Review the generated content and complete the interview.
7. Return the completed record through list or detail responses.

The type definitions permit this flow but do not require a specific orchestration strategy.

## Nullability And Optionality

The distinction between nullable and optional fields is important:

- A nullable field is part of the persisted record shape but may contain `null`, such as `main_video_url`, `case_study_id`, or `seo_title`.
- An optional field may be absent, which is used extensively for AI output, processing metadata, configuration, and generated assets.
- Creation fields are generally optional when the value can be generated later or omitted for a draft.
- `teasers` and `quotes` are required arrays on `CustomerInterview`, reflecting their non-null JSONB representation.

Consumers should avoid assuming that an optional AI field exists merely because the corresponding processing status is present. They should also handle `null` media and relation fields before rendering or linking them.

## Consumer Guidance

When using the module:

1. Use `CustomerInterview` for persisted or fetched records, especially when optional joined relations may be present.
2. Use `CreateCustomerInterviewData` for create forms and request payloads.
3. Use `UpdateCustomerInterviewData` for partial edits rather than rebuilding a full record.
4. Treat AI task statuses independently and display failures using `ai_processing_error` or task-specific errors supplied by the surrounding API.
5. Render `video_summary` and `transcript` as Markdown only through the application's approved, sanitized Markdown pipeline.
6. Treat `main_video_url`, highlight URLs, thumbnails, subtitle content, and external provider IDs as untrusted external data.
7. Preserve platform IDs in `platforms` and use `featured_platform` separately when a featured association is required.
8. Use `count` from `CustomerInterviewListResponse` for pagination metadata rather than inferring it from the current page length.
9. Do not assume that `user`, `msp`, `author`, `case_study`, or `platforms` were populated unless the response contract from the data layer guarantees those joins.

## Boundaries And Non-Responsibilities

The Types Customer Interview module does not define:

- HTTP or GraphQL endpoints.
- Database schemas or migrations.
- Authorization and role checks.
- File upload or media delivery behavior.
- AssemblyAI or Twelve Labs request formats beyond stored tracking fields.
- AI prompt construction.
- Markdown rendering and sanitization.
- Pagination algorithms.
- Default application behavior for omitted configuration values.

Those concerns should remain in the application, API, persistence, media, and processing layers while using these types as their shared data contract.

## Summary

Types Customer Interview is the shared schema for customer-interview content across authoring, processing, publishing, and discovery workflows. Its central `CustomerInterview` model combines customer relationships, platform classification, original and generated video assets, transcript and speaker data, AI processing state, SEO metadata, and publishing status. The companion payload, filter, configuration, and list-response types let independent application layers exchange that information consistently while keeping runtime behavior outside the type module.

# Types Video Processing

The Types Video Processing module defines the shared TypeScript contract for video ingestion, transcription, speaker attribution, AI-selected clips, highlight videos, and customer-facing quotes. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by video-enabled applications in OpenFrame.

The module is intentionally type-focused: it does not upload media, call transcription providers, run AI extraction, or render a player. Instead, it gives those workflows a common vocabulary and persistence shape.

## Module Location And Ownership

The source file is maintained in the OpenFrame OSS Library rather than in the frontend application repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/types/video-processing.ts`
- **Verified source:** [Video Processing Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/video-processing.ts)
- **Primary consumers named by the source:** Customer Interview, Product Release, and future video-enabled entities

The frontend application consumes this module through its pinned preview dependency on the OpenFrame OSS Library. The module therefore acts as a compatibility boundary between persistence, AI processing, administration, and presentation code.

## Architectural Role

Types Video Processing sits between media sources and product features. A source video can produce a transcript and word-level timing data, while AI or editorial workflows can derive clips, highlights, teasers, and quotes. Entity-specific records reuse the common `VideoProcessingFields` shape and select an applicable `VideoProcessingEntityType`.

```mermaid
flowchart LR
    Source["Uploaded Or Recorded Video"] --> Processing["Transcription And AI Processing"]
    Processing --> Fields["VideoProcessingFields"]
    Processing --> Clip["VideoClip"]
    Fields --> Transcript["Transcript And Speaker Data"]
    Fields --> Highlight["Highlight Video Metadata"]
    Fields --> Teaser["VideoTeaser Persistence Shape"]
    Transcript --> Quote["EntityQuote"]
    Clip --> Teaser
    Fields --> Entity["Video-Enabled Entity"]
    Teaser --> Entity
    Quote --> Entity
```

The source comments identify Customer Interview and Product Release as current consumers and leave room for additional video-enabled entities. The entity union documents the supported processing categories without implementing the processing workflow itself.

## Core Type Families

The module contains four related groups of contracts:

1. **Persisted and presentational media:** `VideoTeaser`, `EntityQuote`, and the `ENTITY_QUOTES_TITLE` label.
2. **AI analysis output:** `VideoClip`, `Speaker`, and `TranscriptWord`.
3. **Attribution and editing controls:** `SpeakerMapping` and `ExcludedRange`.
4. **Entity-level shared fields:** `VideoProcessingFields` and `VideoProcessingEntityType`.

```mermaid
flowchart TD
    Shared["Video Processing Types"] --> Media["Media And Presentation"]
    Shared --> Analysis["AI Analysis"]
    Shared --> Attribution["Attribution And Controls"]
    Shared --> Entity["Entity Contract"]
    Media --> Teaser["VideoTeaser"]
    Media --> Quote["EntityQuote"]
    Analysis --> Clip["VideoClip"]
    Analysis --> Word["TranscriptWord"]
    Analysis --> Speaker["Speaker"]
    Attribution --> Mapping["SpeakerMapping"]
    Attribution --> Range["ExcludedRange"]
    Entity --> Fields["VideoProcessingFields"]
    Entity --> Kind["VideoProcessingEntityType"]
```

## `VideoTeaser`

`VideoTeaser` is the canonical persistence shape for a short clip extracted from a longer video. The source describes it as the base shape and the true superset of fields stored in `video_bites` or `teasers` JSON data. Display and aggregation code may extend it with an aspect-ratio field, while the AI-oriented `VideoClip` remains a separate shape.

### Identity And Source URLs

- `id?: string` is a stable, eight-character lowercase hexadecimal element identifier.
- The identifier is stamped when a teaser is created by an editor or AI save workflow.
- A Mux reconciliation sweep can lazily backfill the identifier.
- The identifier, rather than the URL, is the identity key for the Mux transcode pipeline because URLs can be duplicated in real-world data.
- `url: string` is the current playback or media URL.
- `source_url?: string` preserves the original storage URL when a Mux pipeline changes `url` to an HLS playback URL.
- Editors do not set `source_url`; it is used for merge identity, redelivered ingests, and transcode deduplication.

### Presentation And Editorial State

- `title?: string` provides an optional human-readable label.
- `thumbnail_url?: string` provides an optional preview image. Without it, a player may use the first video frame.
- `published?: boolean` controls public preview visibility and defaults to `false` when not selected by an administrator.
- `featured?: boolean` independently opts a teaser into cross-entity featured surfaces.
- `featured_at?: string` stores the ISO timestamp at which the teaser was featured. It is cleared when the teaser is unfeatured, and featured surfaces rank by this timestamp.
- `source?: 'manual' | 'ai_generated'` records whether the teaser originated from editorial work or AI extraction.
- `created_at?: string` is an ISO timestamp used for ordering, normally newest first.

### Extraction Metadata

- `start_time_ms?: number` and `end_time_ms?: number` describe the clip offsets in the source video.
- `confidence?: number` stores a Vizard virality confidence score from 0 to 100.
- `viral_reason?: string` records why the extraction system selected the clip.
- Duration is intentionally not persisted as an explicit field in this interface; the source notes that it is detected automatically from the video file.

`VideoTeaser` is therefore suitable for both manually curated bites and AI-generated clips, while retaining the metadata needed for publishing, featuring, sorting, playback conversion, and deduplication.

## `EntityQuote`

`EntityQuote` models a short customer quote extracted from a video entity such as a case study or customer interview. It is designed for headline-style presentation in an editor and in an `EntityQuotesPanel`.

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Stable row identity used to reconcile quote lists across edits. |
| `text` | `string` | The quote text shown to users. |
| `speaker` | `string \| null \| undefined` | Optional speaker name when a recording contains several voices. Case studies attribute to the entity customer instead. |
| `source` | `'ai' \| 'manual' \| undefined` | `ai` means the text still exactly matches Transcribe and Summarize output; an editor edit changes it to `manual`. |

Attribution is deliberately not stored as a customer identity on the quote. The source entity supplies customer attribution through its own relationship, such as `user_id` and the associated profile or MSP.

The module also defines `ENTITY_QUOTES_TITLE` with the value `Key Quotes`, which provides the shared caption for quote editors and presentation components.

## Transcript And Speaker Contracts

### `TranscriptWord`

`TranscriptWord` provides word-level timing for precise transcript and video operations:

- `text: string` is the recognized word.
- `start: number` and `end: number` are millisecond offsets.
- `confidence: number` is the recognition confidence.
- `speaker?: string` optionally identifies the diarized speaker label.

The millisecond units allow consumers to align words with playback, generate captions, select exact ranges, and support transcript-driven editing without re-parsing the full transcript.

### `Speaker`

`Speaker` represents a speaker identified during transcription:

- `label: string` is the provider or diarization label.
- `name?: string` is an optional resolved person name.
- `confidence?: number` indicates confidence in the identification.

### `SpeakerMapping`

`SpeakerMapping` maps provider labels such as `A` and `B` to application-level speaker information. Each mapped value contains:

- `name: string`
- `role`, constrained to `interviewer`, `interviewee`, `presenter`, `host`, or `guest`
- `userId?: string` for an optional application user association

The index signature allows provider labels to vary without changing the type. This keeps raw diarization labels separate from the human-readable identity shown by the application.

```mermaid
sequenceDiagram
    participant Video as Video Source
    participant ASR as Transcription Service
    participant Map as Speaker Mapping
    participant Editor as Transcript Editor
    Video->>ASR: Process audio and video
    ASR-->>Editor: Transcript and TranscriptWord records
    ASR-->>Map: Provider speaker labels
    Map-->>Editor: Human names and roles
    Editor->>Editor: Align words and speakers by time
```

## AI Analysis Types

### `VideoClip`

`VideoClip` describes a segment selected by AI analysis. Unlike `VideoTeaser`, it represents analysis output and is intentionally not the canonical persisted teaser shape.

| Field | Type | Meaning |
| --- | --- | --- |
| `start_time` | `number` | Start offset of the identified segment. |
| `end_time` | `number` | End offset of the identified segment. |
| `description` | `string` | Human-readable description of the segment. |
| `query_used` | `string` | Search or analysis query that produced the segment. |
| `confidence` | `number` | Confidence in the analysis result. |
| `twelve_labs_id?` | `string` | Optional Twelve Labs result identifier. |
| `thumbnail_url?` | `string` | Optional preview image. |

The interface does not prescribe units for `start_time` and `end_time`; consumers must follow the contract of the AI provider that produced the result. This differs from `TranscriptWord`, whose offsets are explicitly milliseconds, and from `ExcludedRange`, whose offsets are explicitly seconds.

### `ExcludedRange`

`ExcludedRange` identifies a time interval that should be omitted from a processing operation, for example an incentive mention:

- `start: number` is the start offset in seconds.
- `end: number` is the end offset in seconds.

The explicit seconds unit is important when converting between exclusion controls and the millisecond-based `TranscriptWord` data. Consumers should convert at the boundary rather than treating these values as interchangeable.

## `VideoProcessingFields`

`VideoProcessingFields` is the entity-level aggregate for video processing state. It combines original media, transcript outputs, derived highlight media, and AI confidence information.

| Field | Type | Purpose |
| --- | --- | --- |
| `main_video_url` | `string \| null` | Main source video. Required as a property, but may be empty. |
| `transcript` | `string \| null` | Primary transcript text. |
| `transcript_words_data?` | `TranscriptWord[]` | Optional word-level transcript timing and confidence. |
| `srt_content?` | `string \| null` | Optional subtitle file content. |
| `highlight_video_url?` | `string \| null` | Optional derived highlight video. |
| `highlight_video_thumbnail?` | `string \| null` | Optional highlight preview image. |
| `highlight_video_duration_ms?` | `number \| null` | Optional highlight duration in milliseconds. |
| `highlight_video_source?` | `'manual' \| 'ai_generated' \| null` | Origin of the highlight video. |
| `main_video_thumbnail?` | `string \| null` | Persisted first-frame thumbnail from client-side canvas extraction. |
| `ai_transcript_formatted?` | `string` | Optional AI-formatted transcript. |
| `speaker_mapping?` | `SpeakerMapping` | Optional mapping from diarization labels to people and roles. |
| `ai_confidence_transcript?` | `number \| null` | Optional confidence for transcript processing. |
| `ai_confidence_summary?` | `number \| null` | Optional confidence for summary processing. |

### Optional And Nullable Values

The interface uses both optional and nullable properties intentionally:

- An optional property may be absent because a workflow has not produced that value or because the entity does not use it.
- A nullable property is present in the shape but may explicitly contain `null`, which can represent an empty value or a cleared value.
- Consumers should preserve this distinction when mapping API responses, database rows, forms, or update payloads.

## `VideoProcessingEntityType`

`VideoProcessingEntityType` is a string-literal union identifying the entity categories that can participate in agent processing:

| Entity type | Intended video use |
| --- | --- |
| `customer_interview` | Customer interview transcription, bites, and highlights. |
| `product_release` | Product release video processing and derived media. |
| `marketing_campaign` | Autonomous marketing content generation. |
| `case_study` | Case study generation from customer interviews. |
| `webinar` | Webinar processing. |
| `podcast_episode` | Podcast episode processing. |
| `investor_update` | Investor update video processing. |
| `onboarding_guide` | Step-by-step onboarding guides with optional walkthrough video. |
| `what_i_shipped` | Monthly employee entries with transcription, bites, and highlights. |
| `how_i_work` | Recorded employee AI-workflow sessions with transcription, bites, and highlights. |
| `walkthrough_video` | Walkthrough video processing. |
| `recorded_call` | Recorded-call processing, including multi-speaker attribution. |

This union provides a compile-time allowlist. Adding a new processing category requires updating the union and the workflows that interpret it; passing an arbitrary string is not type-safe.

## End-To-End Data Flow

The following flow shows how the contracts relate without implying that this module owns any external service call.

```mermaid
flowchart TD
    Upload["Main Video Upload"] --> Main["main_video_url"]
    Upload --> Poster["main_video_thumbnail"]
    Main --> Transcribe["Transcription Workflow"]
    Transcribe --> Text["transcript"]
    Transcribe --> Words["transcript_words_data"]
    Transcribe --> Srt["srt_content"]
    Transcribe --> Speakers["speaker_mapping"]
    Text --> Format["AI Transcript Formatting"]
    Format --> Formatted["ai_transcript_formatted"]
    Main --> Analyze["Clip Or Highlight Analysis"]
    Analyze --> Clip["VideoClip Analysis Result"]
    Clip --> Teaser["VideoTeaser"]
    Analyze --> Highlight["highlight_video_url And Metadata"]
    Text --> Quotes["EntityQuote Extraction"]
    Quotes --> Review["Editorial Review"]
    Review --> Published["Published Or Featured Teasers And Quotes"]
```

## Design Invariants And Integration Guidance

### Keep Analysis And Persistence Shapes Separate

Do not substitute `VideoClip` for `VideoTeaser`. `VideoClip` captures an AI analysis result and includes fields such as `description`, `query_used`, and `twelve_labs_id`. `VideoTeaser` is the canonical persisted bite shape and includes editorial state, stable identity, source URL tracking, and publishing metadata.

### Use Stable Teaser Identity

Use `VideoTeaser.id` as the merge and reconciliation identity when it exists. Do not derive identity from `url`, because the source explicitly allows duplicate real-world URLs and uses the identifier for Mux transcode deduplication.

### Preserve Provider Boundaries

Keep provider labels in `SpeakerMapping` and optional `TranscriptWord.speaker` values distinct from resolved names and roles. This allows diarization output to be retained while supporting later editorial correction.

### Respect Time Units

- `TranscriptWord.start` and `TranscriptWord.end` use milliseconds.
- `ExcludedRange.start` and `ExcludedRange.end` use seconds.
- `VideoTeaser.start_time_ms` and `VideoTeaser.end_time_ms` use milliseconds.
- `VideoClip.start_time` and `VideoClip.end_time` have no unit documented in this interface and must follow their producer's contract.

Conversions should be explicit at integration boundaries to avoid silent offset errors.

### Treat Publishing And Featuring Independently

`published` controls visibility on a public preview page, while `featured` controls eligibility for configured cross-entity surfaces. A teaser can therefore be featured independently of the publishing flag according to the consuming product workflow.

### Preserve AI Provenance

Use the source fields to distinguish generated output from editorial changes:

- `VideoTeaser.source` distinguishes manual and AI-generated teasers.
- `VideoTeaser.confidence` and `viral_reason` retain extraction context.
- `EntityQuote.source` identifies whether a quote remains unchanged AI output or has been manually edited.
- `VideoProcessingFields.highlight_video_source` identifies highlight origin.

## Scope And Non-Responsibilities

Types Video Processing does not define:

- Upload or storage APIs.
- Mux, Vizard, Twelve Labs, or AssemblyAI client implementations.
- Transcript generation or summarization algorithms.
- Database migrations or JSON serialization logic.
- Video playback behavior.
- Public routes or administrative screens.

Those concerns consume these contracts from the OpenFrame OSS Library. Changes to field names, literal unions, units, or identity semantics should therefore be treated as shared-library contract changes and reviewed for all video-enabled entity workflows.

## Maintenance Checklist

When extending this module:

1. Confirm whether the new field belongs to persisted teaser data, AI analysis output, transcript data, or entity-level processing state.
2. Document units for every timestamp and duration.
3. Preserve the distinction between optional and nullable fields.
4. Avoid adding provider-specific analysis fields to the canonical `VideoTeaser` shape unless they are persisted across all teaser producers.
5. Update the `VideoProcessingEntityType` union when introducing a new agent-processing entity.
6. Preserve stable teaser IDs and never replace them with URL-derived identity.
7. Record whether generated content remains AI output or has been manually edited.
8. Verify downstream library and application consumers before changing public field names or literal values.

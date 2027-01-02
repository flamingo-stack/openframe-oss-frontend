# Video Processing Types

The Video Processing Types module defines the shared TypeScript contracts used to represent uploaded videos, transcripts, speakers, extracted clips, quotes, teasers, and processing metadata. It is supplied by the OpenFrame OSS Library and consumed by OpenFrame frontend applications that support customer interviews, product releases, marketing content, case studies, onboarding material, and other video-enabled workflows.

The module is intentionally type-focused. It does not upload media, call transcription or video-analysis providers, persist records, or render a player. Instead, it gives those layers a common vocabulary for exchanging video-processing data.

## Source and Ownership

The canonical implementation is maintained in the OpenFrame OSS Library:

- [video-processing.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/video-processing.ts)
- Package: `@flamingo-stack/openframe-frontend-core`
- Source module: `src/types/video-processing`

The frontend repository consumes this shared package rather than defining a second, application-specific copy of these contracts.

## Responsibilities

Video Processing Types covers five related concerns:

1. **Persisted video media** — `VideoTeaser` and `VideoProcessingFields` describe source videos, generated highlights, thumbnails, and processing status metadata.
2. **Transcript representation** — `TranscriptWord` preserves word-level timing and confidence, while `VideoProcessingFields` stores the complete transcript and optional subtitle content.
3. **Speaker identity** — `Speaker` represents detected speaker labels, and `SpeakerMapping` maps provider labels to people and roles.
4. **AI extraction results** — `VideoClip` describes a segment returned by video analysis, including its time range, query, description, and confidence.
5. **Editorial content** — `EntityQuote` represents a short quote selected for an entity, with stable row identity and provenance.

## Architecture Overview

The module sits between media-processing providers, persistence, and frontend presentation. Provider adapters produce transcripts and clips, application services combine those results with entity metadata, and editors or preview surfaces consume the resulting shapes.

```mermaid
flowchart LR
    SourceVideo["Source Video"] --> Processing["Transcription and Video Analysis"]
    Processing --> Transcript["TranscriptWord and Transcript Fields"]
    Processing --> Clips["VideoClip Results"]
    Processing --> Speakers["Speaker and SpeakerMapping"]
    Processing --> Quotes["EntityQuote Items"]
    Editors["Editors and Admin Workflows"] --> Teasers["VideoTeaser Persistence"]
    Clips --> Teasers
    Transcript --> Fields["VideoProcessingFields"]
    Speakers --> Fields
    Teasers --> Preview["Preview and Public Surfaces"]
    Fields --> Entity["Video-Enabled Entity"]
    Quotes --> Entity
```

## Type Inventory

| Type | Kind | Purpose |
| --- | --- | --- |
| `VideoTeaser` | Interface | Persisted short clip or bite extracted from a longer video. |
| `EntityQuote` | Interface | Short, attributed or unattributed quote associated with a video-enabled entity. |
| `ENTITY_QUOTES_TITLE` | Constant | Shared display caption, currently `Key Quotes`. |
| `Speaker` | Interface | Detected speaker label with optional identity and confidence. |
| `VideoClip` | Interface | AI-selected segment returned from a video search or analysis operation. |
| `TranscriptWord` | Interface | Word-level transcript token with millisecond timing. |
| `SpeakerMapping` | Index-signature interface | Maps provider speaker labels to a person, role, and optional user ID. |
| `ExcludedRange` | Interface | Time interval that should be omitted from processing or selection. |
| `VideoProcessingFields` | Interface | Shared persisted fields for a video-enabled entity. |
| `VideoProcessingEntityType` | Union type | Enumerates entity kinds supported by video processing. |

## Core Data Model

### VideoTeaser

`VideoTeaser` is the canonical persistence shape for a short clip extracted from a longer source video. It is used for preview-page teasers and video bites. The shape is designed to be a superset of fields persisted in `video_bites` or `teasers` JSON data.

Important properties include:

- `id` is an optional stable eight-character lowercase hexadecimal identifier. When present, it is the identity key for Mux transcoding and deduplication. It must not be derived from `url`, because real-world URLs can be duplicated.
- `url` is the current playback or storage URL and is required.
- `source_url` retains the original storage URL when the Mux pipeline replaces `url` with an HLS playback URL. Editors do not set this field.
- `title` and `thumbnail_url` support editorial presentation. A missing thumbnail permits the player to use the first video frame.
- `published` controls public preview visibility and defaults to unpublished behavior when absent.
- `featured` controls inclusion in configured cross-entity featured surfaces independently from publication.
- `featured_at` records when featuring occurred and is used for featured ranking.
- `source` distinguishes manually created teasers from AI-generated teasers.
- `created_at` supplies an ISO timestamp that can be used for recency sorting.
- `start_time_ms` and `end_time_ms` record the source-video offsets used during Vizard extraction.
- `confidence` and `viral_reason` preserve AI extraction confidence and the explanation for selecting a clip.

The interface does not declare a duration property. Duration is auto-detected from the video file by the media-processing or playback layer.

```typescript
export interface VideoTeaser {
  id?: string;
  url: string;
  source_url?: string;
  title?: string;
  thumbnail_url?: string;
  published?: boolean;
  featured?: boolean;
  featured_at?: string;
  source?: 'manual' | 'ai_generated';
  created_at?: string;
  start_time_ms?: number;
  end_time_ms?: number;
  confidence?: number;
  viral_reason?: string;
}
```

The source file documents `VideoTeaserWithRatio` as a display and aggregation extension defined elsewhere. That extension adds only `aspect_ratio`; it is not part of this module's exported core type.

### EntityQuote

`EntityQuote` is a concise editorial quote extracted from a video-backed entity, such as a customer interview or case study. Its `key` remains stable across edits so list editors can reconcile rows without treating an edited quote as a new item.

- `text` contains the quote shown to users.
- `speaker` is optional and nullable. It is useful when a recording has several voices.
- `source` is either `ai` or `manual`. The AI value means the text still exactly matches the transcription-and-summary output; an editor change should use `manual`.
- Attribution for case studies is not stored directly on the quote. The entity's customer identity supplies attribution in that workflow.

`ENTITY_QUOTES_TITLE` provides the shared caption `Key Quotes` for administrative editors and quote panels.

### Speaker and SpeakerMapping

`Speaker` represents a detected speaker label and optional enrichment:

- `label` is the provider-facing label, such as `A` or `B`.
- `name` is an optional resolved display name.
- `confidence` is an optional detection or identification confidence value.

`SpeakerMapping` is a dictionary keyed by provider label. Each entry contains a required `name`, a constrained `role`, and an optional `userId`. Supported roles are:

- `interviewer`
- `interviewee`
- `presenter`
- `host`
- `guest`

This separation allows provider output to remain stable while application code resolves labels to people and presentation roles.

### VideoClip

`VideoClip` describes a segment identified by AI analysis. Unlike `VideoTeaser`, it represents an analysis result and does not include publication, featuring, or persistence-origin flags.

Required fields are:

- `start_time` and `end_time`, the clip boundaries in the provider's time unit.
- `description`, the semantic description of the segment.
- `query_used`, the query or prompt that produced the result.
- `confidence`, the provider's confidence score.

Optional fields include `twelve_labs_id`, which identifies a Twelve Labs result, and `thumbnail_url`, which supports result previews.

The time-unit distinction is important: `VideoClip` does not document milliseconds, while `TranscriptWord` explicitly uses milliseconds and `ExcludedRange` explicitly uses seconds. Callers should not convert values implicitly; they should follow the contract of the specific type and provider adapter.

### TranscriptWord

`TranscriptWord` preserves word-level alignment for transcript rendering, precise clip selection, and subtitle or highlight workflows.

- `text` is the recognized word or token.
- `start` and `end` are millisecond offsets.
- `confidence` is the recognition confidence for the token.
- `speaker` optionally records the provider speaker label.

The array of these records is stored by `VideoProcessingFields.transcript_words_data` when precise timing is available.

### ExcludedRange

`ExcludedRange` describes a range that should be excluded from a processing operation, such as removing incentive mentions from candidate highlights. Its `start` and `end` values are measured in seconds, unlike the millisecond offsets used by `TranscriptWord` and some `VideoTeaser` fields.

### VideoProcessingFields

`VideoProcessingFields` is the shared entity-level contract. It contains the original video, transcript variants, generated highlight information, thumbnail data, speaker information, and confidence metadata.

| Field | Type | Meaning |
| --- | --- | --- |
| `main_video_url` | `string \| null` | URL of the primary uploaded video. Required as a property, but may be null. |
| `transcript` | `string \| null` | Main transcript text. |
| `transcript_words_data` | `TranscriptWord[]` | Optional word-level transcript alignment. |
| `srt_content` | `string \| null` | Optional subtitle file content. |
| `highlight_video_url` | `string \| null` | Optional generated or manually selected highlight URL. |
| `highlight_video_thumbnail` | `string \| null` | Optional thumbnail for the highlight. |
| `highlight_video_duration_ms` | `number \| null` | Optional highlight duration in milliseconds. |
| `highlight_video_source` | `'manual' \| 'ai_generated' \| null` | Origin of the highlight. |
| `main_video_thumbnail` | `string \| null` | Persisted first-frame thumbnail from the main upload. |
| `ai_transcript_formatted` | `string` | Optional presentation-formatted AI transcript. |
| `speaker_mapping` | `SpeakerMapping` | Optional mapping from transcript labels to people and roles. |
| `ai_confidence_transcript` | `number \| null` | Optional confidence for transcript processing. |
| `ai_confidence_summary` | `number \| null` | Optional confidence for summary processing. |

The required properties are deliberately nullable rather than optional. This lets entity records distinguish a known empty value from an omitted field while retaining a consistent base shape. Processing-specific and enrichment fields are optional because older records or partially completed workflows may not have them.

## Processing and Persistence Flow

```mermaid
sequenceDiagram
    participant Upload as "Upload Workflow"
    participant Processor as "Video Processing"
    participant Types as "Shared Type Contracts"
    participant Store as "Entity Persistence"
    participant Editor as "Editor or Preview"
    Upload->>Processor: "Submit source video"
    Processor->>Types: "Produce transcript, speakers, clips, and confidence"
    Types-->>Processor: "Validate shared shapes"
    Processor->>Store: "Write VideoProcessingFields and optional teasers"
    Store-->>Editor: "Return entity and video metadata"
    Editor->>Store: "Edit quote or teaser provenance"
    Store-->>Editor: "Publish or feature selected teaser"
```

A typical workflow is:

1. An upload workflow records `main_video_url` and may derive `main_video_thumbnail` from the first frame.
2. A transcription provider returns transcript text and, when supported, `TranscriptWord` records with speaker labels.
3. Speaker resolution populates `Speaker` values and `speaker_mapping`.
4. An analysis provider returns `VideoClip` candidates with descriptions, queries, confidence, and optional thumbnails.
5. The application turns selected candidates into `VideoTeaser` persistence records or creates a highlight represented by the highlight fields.
6. An editor may create or revise `EntityQuote` records. AI-origin quotes should change to `manual` after edits.
7. Publication and featuring are controlled independently on each teaser.

## Relationships Between Types

```mermaid
flowchart TD
    Entity["Video-Enabled Entity"] --> Fields["VideoProcessingFields"]
    Fields --> MainVideo["Main Video URL and Thumbnail"]
    Fields --> TranscriptText["Transcript Text and SRT"]
    Fields --> WordData["TranscriptWord Array"]
    Fields --> Mapping["SpeakerMapping"]
    Mapping --> SpeakerInfo["Speaker Name and Role"]
    Processor["AI or Provider Processor"] --> Clip["VideoClip"]
    Clip --> Teaser["VideoTeaser"]
    Fields --> Highlight["Highlight Video Fields"]
    Entity --> Quote["EntityQuote Array"]
    Range["ExcludedRange"] --> Processor
```

The relationships are complementary rather than inheritance-based:

- `VideoProcessingFields` is the entity-level aggregate.
- `TranscriptWord` and `SpeakerMapping` enrich transcript data.
- `VideoClip` is an analysis result that can become a `VideoTeaser` after selection and persistence.
- `EntityQuote` is editorial content associated with the entity, not a transcript token.
- `ExcludedRange` is an input constraint for processing rather than persisted media output.

## Supported Entity Kinds

`VideoProcessingEntityType` is a string union that limits agent-processing requests to known entity categories:

| Entity type | Intended use |
| --- | --- |
| `customer_interview` | Customer interview transcription, bites, and highlights. |
| `product_release` | Product release video transcription, bites, and highlights. |
| `marketing_campaign` | Autonomous marketing-content generation. |
| `case_study` | Case study generation from customer interviews. |
| `webinar` | Webinar processing. |
| `podcast_episode` | Podcast episode processing. |
| `investor_update` | Investor update processing. |
| `onboarding_guide` | Step-by-step onboarding guides with optional video walkthroughs. |
| `what_i_shipped` | Employee monthly shipping updates with transcription, bites, and highlights. |
| `how_i_work` | Recorded employee AI-workflow sessions with transcription, bites, and highlights. |
| `walkthrough_video` | Walkthrough-specific video processing. |
| `recorded_call` | Multi-speaker recorded-call processing. |

The union is useful at service boundaries because it prevents arbitrary entity strings from entering agent-processing workflows and makes newly supported entity kinds explicit in TypeScript.

## Data and Time Semantics

### URL Semantics

`url` always represents the current playback or storage location of a teaser. When a Mux pipeline replaces the original URL with an HLS playback URL, `source_url` preserves the original location for merge identity and redelivery deduplication. URLs are not identity keys.

### Timestamp Semantics

The module uses multiple time conventions:

- `TranscriptWord.start` and `TranscriptWord.end` are milliseconds.
- `VideoTeaser.start_time_ms` and `VideoTeaser.end_time_ms` are milliseconds.
- `VideoProcessingFields.highlight_video_duration_ms` is milliseconds.
- `ExcludedRange.start` and `ExcludedRange.end` are seconds.
- `VideoClip.start_time` and `VideoClip.end_time` have no unit annotation in this contract and must be interpreted according to the provider that produced them.

Consumers should preserve the unit at boundaries and convert explicitly when combining values from different types.

### Confidence Semantics

Confidence fields are optional because not every processing path produces a score. `VideoTeaser.confidence` is documented as a Vizard virality confidence from 0 to 100, while `Speaker.confidence`, `TranscriptWord.confidence`, and the aggregate AI confidence fields are provider or workflow outputs without a range enforced by these interfaces.

## Integration Guidance

### Creating a Teaser

A teaser creator should always provide a playback `url`. It should preserve the stable `id` once assigned, set `source` to reflect whether the teaser was manually selected or AI-generated, and avoid deriving identity from the URL.

```typescript
const teaser: VideoTeaser = {
  id: 'a1b2c3d4',
  url: 'https://media.example.test/highlight.m3u8',
  source_url: 'https://storage.example.test/source.mp4',
  title: 'A customer explains the outcome',
  source: 'ai_generated',
  start_time_ms: 12_500,
  end_time_ms: 28_400,
  confidence: 91,
  published: false,
};
```

### Storing Transcript Results

The entity-level fields can retain both a readable transcript and precise timing data. Keep `transcript` and `transcript_words_data` from the same processing revision when possible so a word highlight does not drift from the displayed transcript.

```typescript
const processingFields: VideoProcessingFields = {
  main_video_url: 'https://media.example.test/interview.mp4',
  transcript: 'Welcome to the interview.',
  transcript_words_data: [
    { text: 'Welcome', start: 0, end: 420, confidence: 0.99, speaker: 'A' },
    { text: 'to', start: 430, end: 510, confidence: 0.98, speaker: 'A' },
  ],
  srt_content: null,
  speaker_mapping: {
    A: { name: 'Host', role: 'interviewer' },
    B: { name: 'Customer', role: 'interviewee', userId: 'user-123' },
  },
  ai_confidence_transcript: 0.97,
  ai_confidence_summary: null,
};
```

### Editing Quotes

Use the stable `key` to update an existing quote. Preserve `source: 'ai'` only while the text remains exactly as extracted. Set `source: 'manual'` whenever an editor changes the wording.

## Invariants and Compatibility Notes

- Treat `VideoTeaser.id` as a stable identity when present. Do not use the URL as a substitute identity.
- Do not assume optional teaser fields exist on older records.
- Keep `published` and `featured` independent. A teaser can be featured according to application policy without inferring its publication state from the other flag.
- Do not treat an AI-generated highlight and an AI-generated teaser as the same concept. Highlight provenance is stored in `highlight_video_source`; teaser provenance is stored in `VideoTeaser.source`.
- Keep provider speaker labels separate from resolved names. `SpeakerMapping` provides the explicit translation layer.
- Preserve nullability for required entity-level fields when no media or transcript is available.
- Convert time units explicitly between seconds, milliseconds, and provider-specific clip offsets.
- Treat unsupported entity kinds as invalid at processing boundaries rather than silently accepting arbitrary strings.

## Extension Boundaries

The module is shared by multiple domains, so domain-specific behavior should remain outside these base contracts:

- Upload, transcoding, and playback logic belongs to media services and UI components.
- Provider-specific API payloads should be adapted into `TranscriptWord`, `VideoClip`, `Speaker`, or related shared shapes.
- Entity-specific attribution rules, such as customer attribution for case studies, belong to the owning entity workflow.
- Display-only extensions such as aspect ratio should extend `VideoTeaser` at the presentation boundary rather than changing the canonical persistence shape.

This boundary keeps the shared package stable while allowing individual workflows to add provider metadata or presentation fields without weakening the common contracts.

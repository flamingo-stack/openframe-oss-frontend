# Types Customer Interview Ai

The Types Customer Interview Ai module defines the shared TypeScript contracts for AI-assisted customer-interview video processing. It models transcription, speaker metadata, summaries, semantic video clips, asynchronous processing jobs, provider webhooks, status displays, and the configuration needed by AssemblyAI and Twelve Labs integrations.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this frontend application. Its source of truth is the [`customer-interview-ai.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/customer-interview-ai.types.ts) file in the OpenFrame OSS Library.

## Module Scope

This module is a type-only boundary. It does not perform network requests, invoke AI providers, calculate progress, render transcript content, or play video. Instead, it gives those layers a stable vocabulary for exchanging data.

The contracts cover five related concerns:

- **Processing state:** independent lifecycle status for transcripts, summaries, and clips.
- **Transcription:** formatted and raw transcript data, utterances, confidence, warnings, and AssemblyAI responses.
- **Video intelligence:** semantic search results and extracted clips returned by Twelve Labs.
- **Application integration:** job requests, job responses, status polling, and provider webhooks.
- **Presentation and configuration:** props for transcript and clip views plus provider and retry settings.

## Architecture Overview

The module sits between application features and external video-AI services. The application can request one or more processing products, track each product independently, and present whichever results are available without requiring all products to finish together.

```mermaid
flowchart LR
    App["Customer Interview Features"] --> Contracts["Types Customer Interview Ai"]
    Contracts --> Transcription["Transcription And Summary Contracts"]
    Contracts --> Clips["Video Clip Contracts"]
    Transcription --> Assembly["AssemblyAI"]
    Clips --> Twelve["Twelve Labs"]
    Assembly --> WebhookA["AssemblyAI Webhook"]
    Twelve --> WebhookT["Twelve Labs Webhook"]
    WebhookA --> Contracts
    WebhookT --> Contracts
```

## Type Families

### Processing Status

`AIProcessingStatus` is a four-state lifecycle vocabulary: `pending`, `processing`, `completed`, and `failed`. `AIProcessingState` applies that lifecycle independently to `transcript`, `summary`, and `clips`.

`AIProcessingState` also supports optional operational metadata:

- `error` records a processing failure or diagnostic message.
- `startedAt` records when processing began.
- `completedAt` records when processing finished.

The independent fields are important because transcription, summarization, and clip extraction may complete at different times.

### Transcription And Speaker Data

`TranscriptionUtterance` represents a speaker-attributed segment. Its `start` and `end` values are milliseconds, while `confidence` is expressed on a 0-to-1 scale.

`TranscriptionResult` is the application-facing transcription result. It includes:

- `transcript_raw`, containing the provider response as a JSON string.
- `transcript_formatted`, containing Markdown-formatted speaker text.
- `summary_bullets` and `summary_gist`, providing structured and concise summaries.
- Optional `speakers` metadata.
- `confidence_transcript` and `confidence_summary`, both expressed on a 0-to-100 scale.
- `assemblyai_id`, which identifies the provider transcript.
- `processing_duration`, measured in seconds.
- Optional processing `warnings`.

`AssemblyAITranscript` models the provider's asynchronous transcript state. Provider status values are `queued`, `processing`, `completed`, and `error`; the text, utterances, confidence, duration, and error fields are optional because they become available at different points in the lifecycle.

`AssemblyAISummary` captures the summary response and optional derived fields such as bullets, gist, and headline. `request_id` provides the provider request correlation identifier.

```mermaid
flowchart TD
    Input["Interview Audio Or Video"] --> AssemblyJob["AssemblyAI Transcript Job"]
    AssemblyJob --> ProviderState["AssemblyAI Transcript State"]
    ProviderState --> Utterances["Transcription Utterances"]
    Utterances --> Result["Transcription Result"]
    ProviderState --> Summary["AssemblyAI Summary"]
    Result --> Viewer["Transcript Viewer"]
    Summary --> Viewer
```

### Video Clip Data

`VideoClipsResult` is the application-facing collection of extracted clips. It contains an array of `VideoClip` values, the Twelve Labs identifier, processing duration in seconds, and optional warnings.

The imported `VideoClip` contract supplies the clip interval and presentation metadata used by `VideoClipCardProps`: start and end times, description, originating query, confidence, and optional provider or thumbnail identifiers.

`TwelveLabsSearchResult` models semantic search matches before they are converted into application clips. Each match includes:

- `video_id` for the source video.
- A string confidence category: `high`, `medium`, or `low`.
- `start` and `end` positions in seconds.
- `metadata` describing the matched segment.
- A numeric relevance `score` from 0 to 1.

The module therefore uses two time-unit conventions: transcription utterance offsets are milliseconds, while semantic search and clip playback offsets are seconds. Integrations must convert explicitly rather than assuming a shared unit.

```mermaid
flowchart LR
    Query["Clip Query"] --> Search["Twelve Labs Search Result"]
    Search --> Match["Matched Time Range In Seconds"]
    Match --> Clip["Video Clip"]
    Clip --> Card["Video Clip Card"]
    Card --> Playback["Video Playback"]
```

## Combined Processing Contracts

`VideoProcessingOptions` controls a combined processing operation:

- `processTranscription` enables transcription.
- `processSummary` enables summary generation.
- `processClips` enables clip extraction.
- `clipQueries` supplies semantic queries for clip extraction.
- `enableSpeakerDiarization` requests speaker separation.
- `language` provides an ISO language code and defaults conceptually to English when omitted.

`VideoProcessingResult` returns optional transcription and clip results, along with total processing time, errors, and warnings. Optional result fields allow a caller to request or receive only the products that apply to a given interview.

The combined result does not contain a separate summary property because summary data is carried inside `TranscriptionResult` through `summary_bullets` and `summary_gist`.

```mermaid
flowchart TD
    Options["Video Processing Options"] --> Transcribe{{"Process Transcription?"}}
    Options --> Summarize{{"Process Summary?"}}
    Options --> Extract{{"Process Clips?"}}
    Transcribe -->|"yes"| Transcript["Transcription Result"]
    Summarize -->|"yes"| SummaryResult["Summary In Transcription Result"]
    Extract -->|"yes"| ClipsResult["Video Clips Result"]
    Transcript --> Combined["Video Processing Result"]
    SummaryResult --> Combined
    ClipsResult --> Combined
    Transcribe -->|"no"| Combined
    Summarize -->|"no"| Combined
    Extract -->|"no"| Combined
```

## Asynchronous API Lifecycle

`AIProcessingRequest` is the API-facing subset of the combined options. It controls transcription, summary, and clip processing and can carry clip queries. It intentionally omits presentation- or provider-specific controls such as language and speaker diarization.

`AIProcessingResponse` acknowledges an accepted job with:

- `jobId` for subsequent status or result correlation.
- A starting status of `queued` or `processing`.
- `estimatedDuration` in seconds.

`AIStatusResponse` exposes progress independently for transcript, summary, and clips. Each operation can report its own status, optional progress percentage, optional error, and completion timestamp. `overallProgress` provides a single 0-to-100 value for aggregate UI presentation.

```mermaid
sequenceDiagram
    participant User as User Interface
    participant App as Application API Layer
    participant AI as AI Processing Services
    participant Status as Status Display
    User->>App: Submit AIProcessingRequest
    App-->>User: AIProcessingResponse with jobId
    App->>AI: Start selected processing tasks
    loop Until all selected tasks settle
        User->>App: Request status for jobId
        App-->>Status: AIStatusResponse
        Status-->>User: Show per-task and overall progress
    end
    AI-->>App: Completed results or errors
```

## Webhook Contracts

`AssemblyAIWebhookPayload` identifies an AssemblyAI transcript with `transcript_id` and reports either `completed` or `error`. Failed notifications may include an error message.

`TwelveLabsWebhookPayload` identifies a video with `video_id` and reports either `ready` or `failed`. Failed notifications may also include an error message.

These payloads are deliberately small event envelopes. They signal provider state changes; they do not carry the full transcript, summary, search result, or clip collection. A webhook handler should use the provider identifier to retrieve or reconcile the complete result through the application's integration layer.

```mermaid
flowchart TD
    Job["Provider Job"] --> Event["Provider Webhook Payload"]
    Event --> Verify["Verify Provider Event"]
    Verify -->|"completed or ready"| Retrieve["Retrieve Provider Result"]
    Verify -->|"error or failed"| Failure["Record Processing Error"]
    Retrieve --> State["Update AI Processing State"]
    Failure --> State
    State --> UI["Refresh Status And Results"]
```

## Presentation Contracts

### TranscriptViewerProps

`TranscriptViewerProps` describes a transcript viewer without prescribing its implementation. It accepts Markdown transcript content and optional speaker metadata. Presentation behavior can be configured with:

- `collapsible` and `defaultExpanded` for disclosure behavior.
- `showTimestamps` for time markers.
- `highlightSearch` for a search term.
- `showCard` to control card wrapping, defaulting conceptually to enabled.
- `className` for styling integration.

### AIProcessingStatusDisplayProps

`AIProcessingStatusDisplayProps` accepts an `AIStatusResponse`, an optional `onRetry` callback, and an optional CSS class name. The callback allows a UI to expose retry behavior without coupling the shared type to a specific request implementation.

### VideoClipCardProps

`VideoClipCardProps` combines a `VideoClip` with its playable `videoUrl`. The optional `onPlay` callback receives a start time in seconds, allowing a card to delegate seeking to its parent player.

## Configuration Contract

`VideoAIConfig` groups provider and processing configuration into three sections:

- **`assemblyai`:** API key, base URL, and feature flags for speaker diarization, sentiment analysis, and entity detection.
- **`twelvelabs`:** API key, base URL, and default semantic queries.
- **`processing`:** timeout in milliseconds, webhook enablement, and retry count.

API keys are represented for configuration typing only. They should remain in a protected server-side or otherwise secure configuration boundary and should not be exposed through client-rendered data unless the deployment architecture explicitly requires that behavior.

## Data And Time Conventions

| Data | Convention |
| --- | --- |
| `TranscriptionUtterance.start` and `end` | Milliseconds |
| `TwelveLabsSearchResult.start` and `end` | Seconds |
| `VideoClipCardProps.onPlay` argument | Seconds |
| `processing_duration` and `overallDuration` | Seconds |
| `estimatedDuration` | Seconds |
| `confidence` on an utterance | 0 to 1 |
| `confidence_transcript` and `confidence_summary` | 0 to 100 |
| Search `score` | 0 to 1 |
| Status progress and `overallProgress` | 0 to 100 |

Keeping these conventions explicit prevents incorrect playback seeks, misleading progress indicators, and inconsistent confidence displays.

## Error And Warning Handling

The contracts distinguish between operation failures and non-fatal processing warnings:

- Per-operation errors appear in `AIProcessingState`, `AIStatusResponse`, provider webhook payloads, and the `errors` array of `VideoProcessingResult`.
- Warnings appear on `TranscriptionResult`, `VideoClipsResult`, and the combined `VideoProcessingResult`.
- `AIProcessingStatusDisplayProps.onRetry` gives the presentation layer an optional recovery action.

Consumers should preserve warnings when transforming provider results. A completed result may still contain warnings, and a failed operation should not imply that other independently requested operations failed.

## Integration Guidance

1. Create an `AIProcessingRequest` containing only the requested processing products.
2. Persist the returned `jobId` and use it to correlate status responses, webhook effects, and final results.
3. Render transcript, summary, and clip states independently from `AIStatusResponse`.
4. Treat transcription offsets as milliseconds and clip offsets as seconds at every conversion boundary.
5. Convert provider-specific responses into `TranscriptionResult` and `VideoClipsResult` before passing them to presentation components.
6. Surface `errors` and `warnings` separately so users can distinguish unavailable output from output that completed with caveats.
7. Keep provider credentials and retry configuration outside untrusted client input.

## Relationship To Adjacent Types

The module imports `Speaker` and `VideoClip` from the OpenFrame frontend core video-processing type family. Those shared types provide the speaker metadata and clip records used by this module's transcription and video-card contracts. The current module owns the AI workflow and provider-envelope types; it does not redefine the underlying speaker or clip models.

## Source And Ownership

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [`openframe-frontend-core/src/types/customer-interview-ai.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/customer-interview-ai.types.ts)
- **Local role:** shared contracts consumed by the frontend application

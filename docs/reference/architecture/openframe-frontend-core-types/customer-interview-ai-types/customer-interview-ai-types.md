# Customer Interview Ai Types

The Customer Interview Ai Types module defines the shared TypeScript contracts for AI-assisted customer-interview video processing. It models transcription, summarization, video-clip extraction, asynchronous job status, provider webhooks, UI properties, and provider configuration.

The module is published by the OpenFrame frontend core library and consumed by the web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/customer-interview-ai.types.ts).

## Purpose And Scope

Customer Interview Ai Types is a contract-only module. It does not start jobs, call AssemblyAI or Twelve Labs, render a transcript, or play a video. Instead, it gives those layers consistent shapes for:

- Selecting transcription, summary, and clip-processing work.
- Representing independent and aggregate processing state.
- Carrying AssemblyAI transcription data and summary output.
- Carrying Twelve Labs search results and webhook notifications.
- Returning normalized processing results, warnings, and errors.
- Supplying props to transcript and clip presentation components.
- Describing provider and retry configuration.

The module separates provider-facing payloads from application-facing results. This allows provider responses to remain close to their external API shape while UI and orchestration code consume more stable application contracts.

## Architecture Overview

The module sits at the type boundary between customer-interview workflows, external AI providers, and frontend presentation components.

```mermaid
flowchart LR
    Interview["Customer Interview Workflow"] --> Options["Video Processing Options"]
    Options --> Orchestrator["Processing Orchestrator"]
    Orchestrator --> Assembly["AssemblyAI Transcription"]
    Orchestrator --> Twelve["Twelve Labs Clip Search"]
    Assembly --> Results["Video Processing Result"]
    Twelve --> Results
    Assembly --> WebhookA["AssemblyAI Webhook"]
    Twelve --> WebhookT["Twelve Labs Webhook"]
    WebhookA --> Status["AI Status Response"]
    WebhookT --> Status
    Results --> Transcript["Transcript Viewer"]
    Results --> Clips["Video Clip Card"]
    Status --> StatusView["Processing Status Display"]
```

### Design Boundaries

| Boundary | Types | Responsibility |
| --- | --- | --- |
| Processing input | `VideoProcessingOptions`, `AIProcessingRequest` | Select work and optional provider behavior. |
| Processing state | `AIProcessingState`, `AIStatusResponse`, `AIProcessingResponse` | Track queued, active, completed, and failed work. |
| Transcription | `TranscriptionUtterance`, `TranscriptionResult`, `AssemblyAITranscript`, `AssemblyAISummary` | Represent transcript content, speakers, confidence, and summaries. |
| Clip extraction | `VideoClipsResult`, `TwelveLabsSearchResult` | Represent searchable time ranges and normalized clips. |
| Provider callbacks | `AssemblyAIWebhookPayload`, `TwelveLabsWebhookPayload` | Carry completion or failure notifications. |
| Presentation | `TranscriptViewerProps`, `AIProcessingStatusDisplayProps`, `VideoClipCardProps` | Pass normalized data and UI behavior to components. |
| Configuration | `VideoAIConfig` | Describe credentials, provider endpoints, features, timeouts, and retries. |

## Type Model

The module has four related contract groups: processing control, provider data, normalized results, and presentation configuration.

```mermaid
flowchart TD
    Control["Processing Control"] --> Request["AI Processing Request"]
    Control --> Options["Video Processing Options"]
    Provider["Provider Data"] --> AssemblyData["AssemblyAI Transcript And Summary"]
    Provider --> TwelveData["Twelve Labs Search Result"]
    Normalized["Normalized Results"] --> TranscriptResult["Transcription Result"]
    Normalized --> ClipResult["Video Clips Result"]
    Normalized --> Combined["Video Processing Result"]
    AssemblyData --> TranscriptResult
    TwelveData --> ClipResult
    TranscriptResult --> Combined
    ClipResult --> Combined
    Combined --> Presentation["Presentation Props"]
    Request --> Status["AI Status Response"]
```

## Processing Control And State

### Video Processing Options

`VideoProcessingOptions` is the broad orchestration contract. Every processing capability is independently optional:

- `processTranscription` enables transcript generation.
- `processSummary` enables summary generation.
- `processClips` enables clip extraction.
- `clipQueries` provides natural-language queries for clip discovery.
- `enableSpeakerDiarization` requests speaker separation.
- `language` supplies an ISO language code and defaults conceptually to English when omitted.

`AIProcessingRequest` is the narrower API request contract. It contains the processing switches and clip queries but omits language and diarization controls, which indicates that those settings may be managed by server-side defaults or another configuration boundary.

### Processing Lifecycle

`AIProcessingStatus` is a union of `pending`, `processing`, `completed`, and `failed`. The same lifecycle is applied independently to transcript, summary, and clip work.

`AIProcessingState` is a compact aggregate state. It records the state for each output and may include an error plus start and completion timestamps. `AIStatusResponse` expands each output into a status object that can also expose progress, an error, and a completion timestamp. Its `overallProgress` field represents the aggregate percentage for a status display.

`AIProcessingResponse` represents job creation. A successful submission returns a `jobId`, an initial `queued` or `processing` status, and an estimated duration in seconds.

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> processing
    processing --> completed
    processing --> failed
    failed --> processing
```

The retry transition is represented by the consumer that invokes a retry operation; the type system exposes this through the optional `onRetry` callback on `AIProcessingStatusDisplayProps`.

## Transcription Contracts

### Utterances And Speakers

`TranscriptionUtterance` is the time-coded unit of a transcript. It contains:

- `speaker`: the provider or application speaker identifier.
- `text`: the spoken content.
- `start` and `end`: millisecond offsets.
- `confidence`: a normalized confidence value from 0 to 1.

`TranscriptionResult.speakers` optionally carries shared `Speaker` metadata imported from the library's video-processing type family. The imported type lets the viewer associate utterance labels with richer speaker information without duplicating that model here.

### Normalized Transcription Result

`TranscriptionResult` is the application-facing output of transcription and summarization. It contains both raw and presentation-ready forms:

- `transcript_raw`: the raw AssemblyAI response serialized as a string.
- `transcript_formatted`: Markdown formatted with speaker information.
- `summary_bullets`: concise bullet points.
- `summary_gist`: a one- or two-sentence overview.
- `confidence_transcript` and `confidence_summary`: overall confidence values on a 0-to-100 scale.
- `assemblyai_id`: the provider transcript identifier.
- `processing_duration`: elapsed processing time in seconds.
- `warnings`: optional non-fatal processing messages.

The differing confidence scales are intentional: utterances use 0-to-1 provider-style confidence, while normalized result confidence uses 0-to-100 display-oriented values.

### AssemblyAI Provider Shapes

`AssemblyAITranscript` models the asynchronous provider transcript resource. It supports `queued`, `processing`, `completed`, and `error` states, with optional text, utterances, confidence, audio duration, and error details.

`AssemblyAISummary` models summary output with a required response and request identifier, plus optional bullets, gist, and headline fields. These optional fields allow consumers to support providers or processing modes that return different levels of summary structure.

## Video Clip Contracts

`TwelveLabsSearchResult` contains an array of search matches. Each match identifies a source video, a qualitative confidence value, a start and end time in seconds, descriptive metadata, and a numeric relevance score from 0 to 1.

`VideoClipsResult` is the normalized application result. It contains:

- `clips`: shared `VideoClip` values imported from the video-processing type family.
- `twelvelabs_id`: the Twelve Labs processing or indexing identifier.
- `processing_duration`: elapsed processing time in seconds.
- `warnings`: optional non-fatal messages.

The provider search result uses seconds, while transcription utterances use milliseconds. Consumers should convert units explicitly when correlating transcript ranges with video playback.

## Combined Results And Error Handling

`VideoProcessingResult` combines optional transcription and clip results with aggregate timing, errors, and warnings. It intentionally does not contain a separate summary property because summary data is embedded in `TranscriptionResult` through `summary_bullets` and `summary_gist`.

The result distinguishes:

- `errors`: failures that prevent one or more requested operations from completing.
- `warnings`: degraded or informational outcomes that do not necessarily prevent use of the result.
- Optional result branches: omitted transcription or clips indicate that the corresponding operation was not requested or did not produce a normalized result.

```mermaid
flowchart TD
    Start["Processing Request"] --> Select["Select Enabled Operations"]
    Select --> Transcript["Run Transcription And Summary"]
    Select --> Search["Run Clip Queries"]
    Transcript --> TranscriptOutcome{{"Transcript Succeeds?"}}
    Search --> ClipOutcome{{"Clips Succeed?"}}
    TranscriptOutcome -->|"Yes"| AddTranscript["Add Transcription Result"]
    TranscriptOutcome -->|"No"| AddTranscriptError["Record Transcript Error"]
    ClipOutcome -->|"Yes"| AddClips["Add Video Clips Result"]
    ClipOutcome -->|"No"| AddClipError["Record Clip Error"]
    AddTranscript --> Combine["Combine Results And Diagnostics"]
    AddTranscriptError --> Combine
    AddClips --> Combine
    AddClipError --> Combine
    Combine --> Final["Video Processing Result"]
```

## Webhook Contracts

The webhook types are deliberately small notification envelopes:

- `AssemblyAIWebhookPayload` identifies a transcript and reports `completed` or `error`, with an optional error message.
- `TwelveLabsWebhookPayload` identifies a video and reports `ready` or `failed`, with an optional error message.

These contracts are suitable for status updates, but they do not contain the full provider result. A webhook consumer should use the identifier to retrieve or resolve the complete resource before constructing `TranscriptionResult` or `VideoClipsResult`.

```mermaid
sequenceDiagram
    participant App as Frontend Application
    participant Job as Processing Service
    participant Provider as AI Provider
    participant Callback as Webhook Receiver
    App->>Job: Submit AI Processing Request
    Job-->>App: Return Job Identifier And Estimate
    Job->>Provider: Start Transcription Or Clip Processing
    Provider-->>Callback: Send Completion Or Failure Payload
    Callback->>Job: Update Processing Status
    Job-->>App: Expose AI Status Response
    App->>Job: Read Normalized Result
```

## Presentation Contracts

### Transcript Viewer

`TranscriptViewerProps` passes Markdown transcript content to a viewer. It supports optional speaker metadata, collapsible behavior, an initial expansion state, timestamp visibility, search-term highlighting, card wrapping, and a CSS class name.

The `showCard` option defaults conceptually to true according to its comment. Consumers should apply that default in the component implementation rather than assuming the field is always present.

### Processing Status Display

`AIProcessingStatusDisplayProps` combines an `AIStatusResponse` with an optional retry callback and class name. The display can therefore render independent progress for transcript, summary, and clips while exposing retry behavior only when the caller supports it.

### Video Clip Card

`VideoClipCardProps` supplies a shared `VideoClip`, a video URL, an optional `onPlay` callback receiving a start time, and a class name. The callback enables a card to request playback at the clip's start position without owning the player implementation.

## Configuration Contract

`VideoAIConfig` groups configuration by responsibility:

- `assemblyai`: API key, base URL, and feature flags for speaker diarization, sentiment analysis, and entity detection.
- `twelvelabs`: API key, base URL, and default search queries.
- `processing`: timeout in milliseconds, webhook enablement, and retry count.

The type requires API keys because it models the complete provider configuration shape. Applications should keep actual secrets outside client-delivered bundles and use a server-side boundary whenever provider credentials must remain private.

```mermaid
flowchart LR
    Config["Video AI Config"] --> AssemblyConfig["AssemblyAI Settings"]
    Config --> TwelveConfig["Twelve Labs Settings"]
    Config --> ProcessingConfig["Processing Settings"]
    AssemblyConfig --> AssemblyFeatures["Provider Feature Flags"]
    TwelveConfig --> Queries["Default Clip Queries"]
    ProcessingConfig --> Reliability["Timeouts And Retries"]
```

## Integration Guidance

1. Build an `AIProcessingRequest` from the selected transcript, summary, and clip operations.
2. Submit the request and retain the returned `jobId` and estimated duration.
3. Poll or subscribe to status updates and map them to `AIStatusResponse`.
4. Render each output independently because transcript, summary, and clips have separate lifecycles.
5. Convert time units explicitly: utterance offsets are milliseconds, while clip search ranges are seconds.
6. Preserve warnings when presenting successful or partially successful results.
7. Treat webhook payloads as notifications and resolve the full provider resource by identifier.
8. Invoke the optional retry callback only for operations that can safely be repeated.

## Invariants And Validation Notes

- `AIProcessingStatus` values are intentionally different from provider-specific statuses. Do not pass AssemblyAI or Twelve Labs status strings directly into the application status fields without mapping them.
- `confidence` on `TranscriptionUtterance` uses a 0-to-1 scale; normalized transcript and summary confidence use 0-to-100.
- `processing_duration`, `overallDuration`, and `estimatedDuration` are measured in seconds unless their names explicitly state milliseconds.
- `VideoProcessingOptions.language` is an ISO language code, but the type does not validate the code. Validation belongs at the request boundary.
- `clipQueries` is optional and may be empty. Consumers should define behavior for an enabled clip operation with no query.
- Optional result properties should not be interpreted as successful empty results. Distinguish an omitted branch from a present result whose collection is empty.
- API keys and provider URLs are configuration concerns; avoid exposing secrets in browser-visible state, logs, or serialized UI props.

## Source Reference

The authoritative implementation is the `customer-interview-ai.types.ts` source file in the OpenFrame OSS Library:

[Customer Interview Ai Types Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/customer-interview-ai.types.ts)

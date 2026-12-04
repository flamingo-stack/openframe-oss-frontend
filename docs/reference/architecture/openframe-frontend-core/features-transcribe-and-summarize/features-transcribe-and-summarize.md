# Features Transcribe And Summarize

## Overview

The Features Transcribe And Summarize module provides a unified interface for generating, reviewing, and editing video-derived content. It is implemented by the `TranscribeAndSummarizeCombinedSection` component from the published `@flamingo-stack/openframe-frontend-core` package and is used by applications in this repository.

The component combines two responsibilities:

- An AI enrichment control that starts, monitors, and optionally cancels transcription processing.
- An editor for the generated video summary, transcript, and optional SRT subtitles.

The module is presentation-focused. It receives processing state, generated values, validation requirements, and event handlers from its parent rather than owning persistence or transcription orchestration.

## Source And Ownership

The module is supplied by the OpenFrame frontend core library rather than being implemented directly in this repository.

- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [transcribe-and-summarize-combined-section.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/transcribe-and-summarize-combined-section.tsx)
- **Integration:** OpenFrame OSS Frontend consumes the package through its pinned package-preview dependency.

The source file is the authoritative reference for implementation details. This document describes the component contract and observable behavior represented by that source.

## Architecture Overview

`TranscribeAndSummarizeCombinedSection` is a composition component. It does not implement the AI request, transcript parsing, persistence, or subtitle storage itself. Instead, it adapts one prop object into two child components and keeps their visual presentation together.

```mermaid
flowchart TD
    Parent["Customer Interview or Product Release Parent"] --> Combined["TranscribeAndSummarizeCombinedSection"]
    Combined --> Enrich["AIEnrichSection"]
    Combined --> Editor["TranscriptSummaryEditor"]
    Enrich --> Processing["Transcription Processing State"]
    Editor --> Summary["Video Summary Field"]
    Editor --> Transcript["Transcript Field"]
    Editor --> Subtitles["SRT Subtitles Field"]
```

### Composition Boundaries

| Area | Responsibility | Owner |
| --- | --- | --- |
| Processing orchestration | Starts transcription, reports status, and handles cancellation | Parent application |
| Enrichment controls | Renders the action, requirements, loading state, status, and cancellation affordance | `AIEnrichSection` |
| Summary editing | Displays and edits the video summary | `TranscriptSummaryEditor` |
| Transcript editing | Displays and edits the transcript | `TranscriptSummaryEditor` |
| Subtitle editing | Displays and edits optional SRT content | `TranscriptSummaryEditor` and its shared subtitles editor |
| Persistence | Saves changes to the relevant entity | Parent application or backend integration |

## Component Contract

### `TranscribeAndSummarizeCombinedSection`

The exported component accepts a single `TranscribeAndSummarizeCombinedSectionProps` object. Its props fall into two groups: enrichment controls and transcript-editor values.

#### Enrichment Props

| Prop | Type | Purpose |
| --- | --- | --- |
| `onTranscribe` | `() => void` | Starts transcription processing. |
| `isProcessing` | `boolean` | Indicates that transcription is running. |
| `canEnrich` | `boolean` | Controls whether generation can be started. |
| `requiredFields` | `AIRequiredField[]` | Describes fields that must be present before generation. |
| `status` | `'loading' \| 'success' \| 'error' \| undefined` | Current operation status. |
| `statusMessage` | `string \| undefined` | Status text shown to the user. |
| `disabledMessage` | `string \| undefined` | Explains why generation is unavailable. Defaults to `Upload a video first`. |
| `showCancel` | `boolean \| undefined` | Enables the cancellation affordance. Defaults to `true`. |
| `onCancel` | `(() => void) \| undefined` | Handles a cancellation request. |
| `isCancelling` | `boolean \| undefined` | Indicates that cancellation is being processed. |
| `hasResult` | `boolean \| undefined` | Changes the default action label from `Generate` to `Regenerate`. |
| `buttonLabel` | `string \| undefined` | Overrides the default action label. |
| `title` | `string \| undefined` | Overrides the section title. Defaults to `Transcribe & Summarize`. |
| `description` | `string \| undefined` | Overrides the explanatory text. |
| `loadingLabel` | `string \| undefined` | Overrides the loading text. Defaults to `Processing...`. |

#### Editor Props

| Prop | Type | Purpose |
| --- | --- | --- |
| `videoSummary` | `string \| undefined` | Current summary value. Defaults to an empty string. |
| `onVideoSummaryChange` | `(value: string) => void` | Receives summary edits. |
| `transcript` | `string \| undefined` | Current transcript value. Defaults to an empty string. |
| `onTranscriptChange` | `(value: string) => void` | Receives transcript edits. |
| `isAIGenerated` | `boolean \| undefined` | Marks generated content in the editor. |
| `videoSummaryConfidence` | `number \| null \| undefined` | Optional summary confidence score. |
| `transcriptConfidence` | `number \| null \| undefined` | Optional transcript confidence score. |
| `videoSummaryLabel` | `string \| undefined` | Custom summary label. |
| `videoSummaryHelperText` | `string \| undefined` | Custom summary helper text. |
| `videoSummaryPlaceholder` | `string \| undefined` | Custom summary placeholder. |
| `transcriptLabel` | `string \| undefined` | Custom transcript label. |
| `transcriptHelperText` | `string \| undefined` | Custom transcript helper text. |
| `transcriptPlaceholder` | `string \| undefined` | Custom transcript placeholder. |
| `transcriptMinHeight` | `number \| undefined` | Minimum transcript editor height. |
| `subtitles` | `string \| undefined` | Optional SRT subtitle content. |
| `onSubtitlesChange` | `((value: string) => void) \| undefined` | Receives subtitle edits. |
| `disabled` | `boolean \| undefined` | Disables editor fields. Defaults to `false`. |
| `className` | `string \| undefined` | Adds styling classes to the outer container. |
| `hasSubtitles` | `boolean \| undefined` | Declares whether subtitles were generated alongside transcription. The combined component exposes this prop, but the current implementation does not forward it to `TranscriptSummaryEditor`. |

The confidence values are documented by the editor contract as scores from 0 to 100. The combined component forwards them without transforming or validating the values.

## Rendering And Data Flow

The component renders a vertical layout with two sections. The first section receives the enrichment-related props. The second receives the summary, transcript, subtitle, and editing-related props.

```mermaid
sequenceDiagram
    participant Parent as Parent Feature
    participant Combined as Combined Section
    participant Enrich as AI Enrich Section
    participant Editor as Transcript Summary Editor

    Parent->>Combined: Provide state, values, and callbacks
    Combined->>Enrich: Forward processing and action props
    Combined->>Editor: Forward summary, transcript, and subtitle props
    Parent->>Enrich: Respond to onTranscribe callback
    Enrich-->>Parent: Report action through supplied handlers
    Editor-->>Parent: Report edited summary, transcript, or subtitles
    Parent->>Combined: Re-render with updated values
```

### Generation Flow

1. The parent determines whether a video is available and whether generation is allowed.
2. The parent passes `canEnrich`, `requiredFields`, and the current processing state to the combined component.
3. The user activates the enrichment action rendered by `AIEnrichSection`.
4. `AIEnrichSection` invokes the supplied `onTranscribe` callback.
5. The parent performs the transcription operation and updates `isProcessing`, `status`, and related messages.
6. The combined component re-renders the action state and editor values supplied by the parent.

```mermaid
flowchart TD
    Start["User Opens Video Form"] --> Check["Parent Computes canEnrich"]
    Check --> Ready{"Required Input Available?"}
    Ready -->|"No"| Disabled["Show Disabled Message"]
    Ready -->|"Yes"| Generate["User Selects Generate"]
    Generate --> Callback["Invoke onTranscribe"]
    Callback --> Loading["Render Processing State"]
    Loading --> Result{"Processing Result"}
    Result -->|"Success"| Values["Render Summary, Transcript, and Subtitles"]
    Result -->|"Error"| Error["Render Error Status"]
    Result -->|"Cancelled"| Cancelled["Render Updated Parent State"]
    Values --> Edit["User Edits Content"]
    Edit --> Change["Invoke Change Callback"]
```

## Child Component Responsibilities

### `AIEnrichSection`

The combined component supplies `AIEnrichSection` with:

- A Sparkles icon.
- The configured title and description.
- A `Generate` or `Regenerate` default action label.
- Processing and cancellation state.
- Required-field metadata.
- Success, loading, and error status information.
- The `onTranscribe` callback as the child component's enrichment action.

The combined component does not determine whether a request succeeds or fails. It only forwards the state needed for the enrichment control to represent the parent-owned operation.

The standalone `TranscribeSummarizeSection` in the same library contains the enrichment-only variant of this behavior. The combined module is appropriate when the action and editable results need to appear together.

### `TranscriptSummaryEditor`

The editor renders three content areas:

1. **Video summary** — a controlled textarea with optional AI-generated and confidence indicators.
2. **Transcript** — a controlled textarea intended for speaker diarization and timestamped text.
3. **Subtitles** — an SRT editor backed by the shared subtitles editing component.

The editor uses controlled values. Every user change is sent to the parent through a callback; the combined component does not maintain a local copy of the content.

The source defaults communicate the expected formats:

- Summary content may use Markdown.
- Transcript content may include entries such as `**[00:00] Speaker Name:** Text here...`.
- Subtitle content follows SRT structure, including sequence numbers and timestamp ranges.

## State And Interaction Model

The module has no internal asynchronous state machine. Its behavior is driven by props supplied by the parent.

| State or event | Supplied by | Effect in the module |
| --- | --- | --- |
| Processing begins | Parent via `isProcessing` | Enrichment control enters its loading presentation. |
| Processing succeeds | Parent via `status` and content props | Status is displayed and returned content is shown in the editor. |
| Processing fails | Parent via `statusMessage` and `status` | Enrichment control displays the failure state. |
| Cancellation begins | Parent via `isCancelling` | Cancellation presentation is shown. |
| Summary changes | Editor callback | Parent receives the new summary value. |
| Transcript changes | Editor callback | Parent receives the new transcript value. |
| Subtitles change | Optional editor callback | Parent receives the new SRT value. |
| Fields become read-only | Parent via `disabled` | Editor inputs are disabled. |

Because values are controlled, a parent that wants to persist edits should update its source state in each callback and pass the updated value back to the component.

## Subtitles And Caption Integration

The combined component passes `subtitles` and `onSubtitlesChange` to the transcript editor. The editor displays the SRT content and allows it to be edited unless the overall editor is disabled.

The core library also exposes `getCaptionsUrl`, which builds a caption endpoint URL only when SRT content is present. The helper includes a lightweight content-derived version token based on the SRT length and its first characters. This allows consumers that serve captions to request a refreshed URL when content changes. The combined component itself does not call this helper; caption URL construction belongs to the surrounding feature integration.

## Integration Guidance

### Parent Responsibilities

A parent integrating the module should:

1. Store the summary, transcript, and optional subtitle values.
2. Implement `onTranscribe` to start the actual processing workflow.
3. Compute `canEnrich` and `requiredFields` from the current form state.
4. Update `isProcessing` and `isCancelling` while asynchronous work is active.
5. Supply `status` and `statusMessage` for user-visible outcomes.
6. Persist edits received through the three change callbacks.
7. Set `disabled` when edits must be temporarily prevented.

### Example Integration Shape

```tsx
<TranscribeAndSummarizeCombinedSection
  onTranscribe={startTranscription}
  isProcessing={isProcessing}
  canEnrich={Boolean(videoFile)}
  requiredFields={requiredFields}
  status={status}
  statusMessage={statusMessage}
  videoSummary={videoSummary}
  onVideoSummaryChange={setVideoSummary}
  transcript={transcript}
  onTranscriptChange={setTranscript}
  subtitles={subtitles}
  onSubtitlesChange={setSubtitles}
  isAIGenerated={isAIGenerated}
  disabled={isSaving}
/>
```

The example shows the controlled-component pattern. The actual parent may use a form library, server actions, API clients, or another state mechanism.

## Accessibility And UX Considerations

The composed editor assigns stable identifiers to the summary and transcript fields and pairs each field with a label and helper text. Consumers should preserve meaningful labels when customizing the component, especially when multiple instances appear on the same page.

The enrichment section communicates unavailable prerequisites through `disabledMessage` and communicates long-running work through `loadingLabel`, status text, and optional cancellation. Parent implementations should keep these values synchronized with the actual operation so the UI does not imply that processing has completed prematurely.

## Error Handling And Cancellation

Error and cancellation handling are intentionally delegated to the parent:

- `onTranscribe` starts the operation.
- `status` and `statusMessage` describe the outcome.
- `onCancel` requests cancellation.
- `isCancelling` indicates cancellation progress.

The combined component does not retry requests, interpret backend errors, or roll back edited values. Those policies belong to the integration layer.

## Maintenance Notes

- Keep the combined component focused on composition and prop forwarding.
- When adding a new editor value, update the combined props, destructuring defaults, and the `TranscriptSummaryEditor` invocation together.
- When adding an enrichment control option, verify that it is forwarded to `AIEnrichSection` and that the parent can supply the required state.
- Treat `TranscriptSummaryEditor` as the source of truth for summary, transcript, and subtitle field behavior.
- Review the `hasSubtitles` prop carefully: it is part of the public combined-section contract, but the current implementation does not use it when rendering the editor.
- Keep backend persistence and caption endpoint construction outside this presentation component.

## Summary

Features Transcribe And Summarize is a reusable composition layer for video AI workflows. It joins the action and status surface from `AIEnrichSection` with the controlled content editors from `TranscriptSummaryEditor`, allowing parent features to own processing, persistence, and domain-specific validation while presenting one consistent transcription and summarization experience.

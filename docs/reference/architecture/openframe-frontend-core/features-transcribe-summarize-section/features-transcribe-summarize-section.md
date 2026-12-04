# Features Transcribe Summarize Section

The Features Transcribe Summarize Section module provides a reusable user-interface section for starting, monitoring, cancelling, and repeating AI video transcription and summarization. It is implemented in the published `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application through that library.

The module is intentionally an adapter rather than a transcription engine. It accepts operation state and callbacks from its host, then presents that state through the shared `AIEnrichSection` interaction pattern.

## Module Scope

The module contains two public symbols:

| Symbol | Role |
| --- | --- |
| `TranscribeSummarizeSection` | React client component that renders the transcription and summarization action section. |
| `TranscribeSummarizeSectionProps` | TypeScript contract for callbacks, operation state, required fields, labels, and cancellation behavior. |

The implementation is supplied by the OpenFrame OSS Library source file [`transcribe-summarize-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/transcribe-summarize-section.tsx).

## Architectural Position

The component sits between an entity-specific host and the shared AI enrichment presentation layer. The host owns video availability, processing requests, asynchronous status, and persistence. This module translates those concerns into the props expected by `AIEnrichSection`.

```mermaid
flowchart LR
    Host["Entity-specific host"] --> State["Processing state and callbacks"]
    State --> Section["TranscribeSummarizeSection"]
    Section --> Enrich["Shared AIEnrichSection"]
    Enrich --> User["Generate, regenerate, or cancel interaction"]
    User --> Host
```

The published library is an upstream dependency of OpenFrame OSS Frontend at the pinned package reference recorded in the repository ecosystem metadata. The frontend application does not reimplement this section locally; it consumes the library component at runtime.

## Component Responsibilities

### Transcribe Summarize Section

`TranscribeSummarizeSection` is a controlled presentation component. Its responsibilities are to:

- Render the standard transcription and summarization title, description, and Sparkles icon.
- Forward the host's `onTranscribe` callback as the enrichment action.
- Represent active work through `isProcessing`.
- Enable or disable generation according to `canEnrich`.
- Display host-provided required fields and operation status.
- Provide an optional cancellation interaction.
- Select `Generate` for a new result and `Regenerate` when `hasResult` is true.
- Allow host applications to override user-facing labels and explanatory text.

It does not perform media upload, transcription, speaker diarization, summarization, polling, persistence, or API communication itself.

### Transcribe Summarize Section Props

The props type defines the integration boundary between the host and the reusable section.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `onTranscribe` | `() => void` | Required | Starts or requests transcription processing. |
| `isProcessing` | `boolean` | Required | Indicates that transcription processing is active. |
| `canEnrich` | `boolean` | Required | Controls whether the generate action is available. |
| `requiredFields` | `AIRequiredField[]` | Required | Fields that the shared enrichment UI should display as required. |
| `status` | `'loading' \| 'success' \| 'error' \| undefined` | `undefined` | Current operation status. |
| `statusMessage` | `string` | Not set | Additional status text supplied by the host. |
| `disabledMessage` | `string` | `Upload a video first` | Explanation shown when generation is unavailable. |
| `showCancel` | `boolean` | `true` | Whether the cancellation affordance is shown. |
| `onCancel` | `() => void` | Not set | Cancels the active operation when supported by the host. |
| `isCancelling` | `boolean` | `false` | Indicates that cancellation is currently being processed. |
| `hasResult` | `boolean` | `false` | Changes the default action label from `Generate` to `Regenerate`. |
| `title` | `string` | `Transcribe & Summarize` | Section heading. |
| `description` | `string` | `Generate transcript with speaker diarization and AI summary` | Section explanatory text. |
| `buttonLabel` | `string` | Derived | Explicit action label; overrides the `Generate` or `Regenerate` default. |
| `loadingLabel` | `string` | `Processing...` | Label shown during active processing. |

`AIRequiredField` is imported from the shared `ai-enrich` feature in the upstream library. The current module passes required-field data through without defining or transforming the field model.

## Rendering Behavior

The component destructures props, applies defaults, derives the action label, and renders one `AIEnrichSection`. The `Sparkles` icon from `lucide-react` is supplied as the section icon.

```typescript
const defaultButtonLabel = hasResult ? 'Regenerate' : 'Generate';

return (
  <AIEnrichSection
    title={title}
    description={description}
    icon={<Sparkles className="h-5 w-5" />}
    buttonLabel={buttonLabel || defaultButtonLabel}
    loadingLabel={loadingLabel}
    onEnrich={onTranscribe}
    loading={isProcessing}
    canEnrich={canEnrich}
    requiredFields={requiredFields}
    status={status}
    statusMessage={statusMessage}
    disabledMessage={disabledMessage}
    showCancel={showCancel}
    onCancel={onCancel}
    isCancelling={isCancelling}
  />
);
```

The `buttonLabel || defaultButtonLabel` expression means an explicitly non-empty custom label takes precedence. An empty string falls back to the derived label.

## Interaction Flow

The host determines whether a video and the required metadata are ready. When the action is available, the shared enrichment section invokes `onTranscribe`. The host then updates `isProcessing`, `status`, and related messages as its asynchronous workflow progresses.

```mermaid
flowchart TD
    Ready["Host evaluates video and required fields"] --> Available{"Can generate?"}
    Available -->|"No"| Disabled["Show disabled message"]
    Available -->|"Yes"| Action["Show Generate or Regenerate"]
    Action --> Start["User starts transcription"]
    Start --> Loading["Host sets processing state"]
    Loading --> Processing["Section displays loading label and status"]
    Processing --> Outcome{"Operation outcome"}
    Outcome -->|"Success"| Result["Host records result and success status"]
    Outcome -->|"Error"| Failure["Host records error status and message"]
    Result --> Action
    Failure --> Action
```

Cancellation follows a separate optional path. The section only exposes the cancel interaction when `showCancel` is enabled; the host supplies the actual cancellation behavior through `onCancel`.

```mermaid
sequenceDiagram
    participant User
    participant Section as TranscribeSummarizeSection
    participant Host
    participant Service as Host processing service
    User->>Section: Select Generate
    Section->>Host: onTranscribe()
    Host->>Section: isProcessing=true
    Host->>Service: Start transcription workflow
    Service-->>Host: Processing status
    Host-->>Section: status and statusMessage
    alt User cancels and cancellation is enabled
        User->>Section: Select Cancel
        Section->>Host: onCancel()
        Host-->>Section: isCancelling=true
        Service-->>Host: Cancellation result
        Host-->>Section: isProcessing=false
    else Processing completes
        Service-->>Host: Transcript and summary result
        Host-->>Section: status=success and hasResult=true
    end
```

## State Model

The component has no internal operation state. The following table describes the externally managed states that the UI can represent.

| State | Relevant props | Expected presentation |
| --- | --- | --- |
| Not ready | `canEnrich=false`, `disabledMessage` | Action is unavailable and the host's explanation is displayed. |
| Ready for first run | `canEnrich=true`, `hasResult=false` | Action uses the default `Generate` label. |
| Processing | `isProcessing=true`, optionally `status='loading'` | Shared enrichment UI displays the loading state and `loadingLabel`. |
| Cancelling | `isCancelling=true` | Shared enrichment UI can reflect cancellation progress. |
| Completed | `status='success'`, `hasResult=true` | The action defaults to `Regenerate`, unless overridden. |
| Failed | `status='error'`, `statusMessage` | Shared enrichment UI displays the error state and host-provided message. |

The component does not require `status` to mirror `isProcessing`; hosts can provide both independently. The host should keep these values coherent so that the visual state matches the actual processing lifecycle.

## Data And Control Flow

The data path is deliberately one-directional. Inputs flow from the host to the section, while user actions flow back through callbacks.

```mermaid
flowchart LR
    Video["Video and entity data"] --> HostState["Host-managed readiness and result state"]
    HostState --> Props["TranscribeSummarizeSection props"]
    Props --> SharedUI["AIEnrichSection"]
    SharedUI --> ActionEvent["onTranscribe or onCancel"]
    ActionEvent --> HostState
    HostState --> Persistence["Host-owned processing and persistence"]
```

This separation keeps the section reusable across entity types. The source documentation describes the component as a unified wrapper for the CustomerInterview and ProductRelease video-processing step, while leaving entity-specific orchestration to the consuming host.

## Integration Guidance

A host integration should:

1. Supply a stable `onTranscribe` callback that starts the appropriate processing workflow.
2. Set `canEnrich` from the actual readiness requirements, such as whether a video is available and required fields are complete.
3. Set `isProcessing` while the operation is active.
4. Supply `status` and `statusMessage` from the workflow's current result.
5. Provide `onCancel` only when the backend or host workflow can safely cancel processing.
6. Set `isCancelling` during cancellation so the action cannot be mistaken for an idle state.
7. Set `hasResult` after a usable transcript or summary has been persisted.
8. Use `buttonLabel`, `title`, and other text overrides only when the host context requires different copy.

A minimal usage shape is:

```typescript
<TranscribeSummarizeSection
  onTranscribe={handleTranscribe}
  isProcessing={processing}
  canEnrich={hasVideo && requiredFieldsValid}
  requiredFields={requiredFields}
  status={status}
  statusMessage={statusMessage}
  onCancel={handleCancel}
  isCancelling={cancelling}
  hasResult={Boolean(transcriptOrSummary)}
/>
```

The example shows the component contract only. It does not prescribe how a host obtains video metadata, performs AI processing, or stores the result.

## Accessibility And Presentation Considerations

The module delegates most interaction semantics and status presentation to `AIEnrichSection`. The wrapper contributes a visible Sparkles icon with fixed `h-5 w-5` sizing and provides meaningful default labels for generation and processing. Hosts should continue to provide specific `statusMessage` and `disabledMessage` values when the generic defaults do not explain the current state clearly.

Because this is a client component, it must be rendered in a client-capable React environment. The `default` export aliases `TranscribeSummarizeSection`, while the named export supports explicit imports.

## Testing Considerations

Tests for a host or wrapper around this module should verify:

- The default title and description are rendered.
- `Generate` is used when `hasResult` is false.
- `Regenerate` is used when `hasResult` is true.
- A custom `buttonLabel` overrides the derived label.
- `loadingLabel`, `disabledMessage`, and custom copy are forwarded.
- `onTranscribe` is invoked for the primary action.
- `onCancel` is forwarded and is available only when cancellation is enabled by the host configuration.
- `isProcessing`, `isCancelling`, `status`, and `statusMessage` reach the shared enrichment presentation layer.
- Required-field data is preserved when passed to the component.

The component itself is intentionally thin, so tests should focus on prop forwarding and label derivation rather than duplicating the behavior of `AIEnrichSection`.

## Dependency Summary

| Dependency | Use in this module |
| --- | --- |
| `AIEnrichSection` | Shared rendering and interaction surface for AI enrichment actions. |
| `AIRequiredField` | Type used to describe required fields displayed by the shared section. |
| `Sparkles` from `lucide-react` | Visual icon passed to the shared section. |
| React client runtime | Required because the source file declares `'use client'`. |

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation source remains in the OpenFrame OSS Library, so changes to the wrapper or its public props should be reviewed as library API changes as well as frontend integration changes.

## Maintenance Notes

- Keep the wrapper focused on transcription-and-summary semantics and avoid adding service calls to it.
- Preserve the pass-through relationship with `AIEnrichSection` so shared loading, status, required-field, and cancellation behavior remains consistent.
- Treat changes to `TranscribeSummarizeSectionProps` as public contract changes.
- Keep default copy aligned with the actual workflow: transcription includes speaker diarization, and the generated output includes an AI summary.
- Update consuming hosts when changing the meaning of `canEnrich`, `hasResult`, or cancellation state.

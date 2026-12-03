# Features Video Clips Section

The Features Video Clips Section module provides a reusable interface for starting and monitoring AI-powered video clip extraction. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by applications in this repository through the pinned prerelease package dependency.

The component is intentionally orchestration-light: the host owns extraction, validation, status, and cancellation state, while the section translates that state into the shared `AIEnrichSection` interaction pattern.

## Module Scope

The module contains two public exports from the shared library:

- `VideoClipsSection`, the default and named React component.
- `VideoClipsSectionProps`, the TypeScript contract for configuring the component.

The implementation source is maintained in the [OpenFrame Frontend Core video clips section](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-clips-section.tsx).

## Architecture Overview

`VideoClipsSection` is an adapter around `AIEnrichSection`. It adds video-specific defaults and terminology, then forwards the host-provided state and callbacks to the shared enrichment surface.

```mermaid
flowchart TD
    Host["Customer Interview or Product Release Host"] --> Section["VideoClipsSection"]
    Section --> Enrich["AIEnrichSection"]
    Enrich --> Icon["Sparkles Icon"]
    Enrich --> Controls["Generate, Loading, Status, and Cancel Controls"]
    Host --> State["Processing, Validation, Result, and Cancellation State"]
    State --> Section
    Enrich --> Host
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `VideoClipsSection` | Defines the video-clips API, applies defaults, chooses the generate or regenerate label, and delegates rendering. |
| `AIEnrichSection` | Supplies the shared AI enrichment presentation and interaction behavior. Its implementation is imported from the sibling `ai-enrich` module. |
| Host application | Performs extraction, determines whether enrichment is allowed, supplies required fields, and handles status and cancellation callbacks. |
| `Sparkles` | Provides the visual icon passed to the shared enrichment section. |

## Dependency Relationships

The module has one direct internal UI dependency and one icon dependency. It does not perform network requests, persist state, or invoke an extraction service itself.

```mermaid
flowchart LR
    App["Application Feature"] --> Clips["VideoClipsSection"]
    Clips --> AI["AIEnrichSection"]
    Clips --> Types["AIRequiredField Type"]
    Clips --> Spark["Lucide Sparkles"]
    App --> Callback["onExtractClips Callback"]
    Callback --> Service["Application-Owned Clip Extraction"]
```

The library relationship is:

- Repository: `flamingo-stack/openframe-oss-lib`
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Local source file: `openframe-frontend-core/src/components/features/video-clips-section.tsx`

The module does not directly depend on the Rust NATS client. Any backend or asynchronous transport used by the host remains outside this component's boundary.

## Public API

### `VideoClipsSectionProps`

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `onExtractClips` | `() => void` | Required | Starts video clip extraction when the user activates the action. |
| `isProcessing` | `boolean` | Required | Indicates that extraction is currently running. |
| `canEnrich` | `boolean` | Required | Controls whether the generate action is available. |
| `requiredFields` | `AIRequiredField[]` | Required | Describes fields that must be displayed or satisfied before enrichment. |
| `status` | `'loading' \| 'success' \| 'error' \| undefined` | `undefined` | Communicates the current operation state to the shared section. |
| `statusMessage` | `string \| undefined` | `undefined` | Provides status text for the current operation. |
| `disabledMessage` | `string \| undefined` | `'Upload a video first'` | Explains why the action cannot currently be used. |
| `showCancel` | `boolean \| undefined` | `true` | Controls whether cancellation is offered while processing. |
| `onCancel` | `() => void \| undefined` | `undefined` | Cancels the current operation when supplied. |
| `isCancelling` | `boolean \| undefined` | `false` | Indicates that cancellation is in progress. |
| `hasResult` | `boolean \| undefined` | `false` | Changes the default action label from generation to regeneration. |
| `title` | `string \| undefined` | `'Video Clips'` | Overrides the section title. |
| `description` | `string \| undefined` | `'Extract marketing-ready video clips from the video'` | Overrides the explanatory text. |
| `buttonLabel` | `string \| undefined` | Computed | Overrides the default generate or regenerate label. |
| `loadingLabel` | `string \| undefined` | `'Extracting clips...'` | Replaces the processing label. |

`AIRequiredField` is imported as a type from the sibling `ai-enrich` module. The video clips section does not inspect or transform the required-field entries; it forwards them unchanged.

## Rendering And State Flow

The host supplies state to the section. The section computes only one piece of presentation state: the default action label.

```mermaid
sequenceDiagram
    participant Host as Host Feature
    participant Section as VideoClipsSection
    participant Enrich as AIEnrichSection
    participant Worker as Clip Extraction Handler
    Host->>Section: Render props and current state
    Section->>Section: Choose Generate or Regenerate label
    Section->>Enrich: Forward props and Sparkles icon
    Enrich-->>Host: Render action and status UI
    Host->>Section: User activates extraction
    Section->>Enrich: Invoke onEnrich
    Enrich->>Host: Call onExtractClips
    Host->>Worker: Start extraction
    Worker-->>Host: Update processing or result state
    Host->>Section: Re-render with updated state
```

### Label Selection

The component calculates the default button label as follows:

```typescript
const defaultButtonLabel = hasResult ? 'Regenerate Clips' : 'Generate Clips';
```

A supplied `buttonLabel` takes precedence over that computed value. Because the implementation uses the `buttonLabel || defaultButtonLabel` expression, an empty string does not suppress the default label.

## Processing Lifecycle

The component supports a host-controlled lifecycle rather than maintaining an internal request state machine.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Ready: Action disabled by canEnrich
    Ready --> Processing: User activates enrichment
    Processing --> Success: Host reports success
    Processing --> Error: Host reports error
    Processing --> Cancelling: User requests cancellation
    Cancelling --> Ready: Host clears processing state
    Success --> Processing: User regenerates clips
    Error --> Processing: User retries extraction
    Success --> [*]
    Error --> [*]
```

The `status` value is passed through to `AIEnrichSection`; this component does not derive status from `isProcessing`, nor does it mutate status after a callback. The host should therefore update `status`, `statusMessage`, `isProcessing`, and `hasResult` consistently after extraction events.

## Interaction Contracts

### Starting Extraction

`onExtractClips` is a no-argument callback. The section does not receive the video itself and does not construct a request payload. The host should close over the relevant entity, video reference, and extraction configuration.

### Enabling The Action

`canEnrich` is the host's complete eligibility signal. The section also receives `requiredFields`, allowing the shared UI to explain prerequisites, but it does not independently validate the video or required fields.

When the action is not available, `disabledMessage` communicates the reason. The default message assumes that a video must be uploaded first, but callers can replace it for other validation failures.

### Cancellation

Cancellation is opt-in at the callback level:

- `showCancel` defaults to `true` and controls whether the shared UI exposes cancellation.
- `onCancel` supplies the host's cancellation operation.
- `isCancelling` communicates cancellation progress.

A host that does not support cancellation should set `showCancel` to `false`. If cancellation is shown, the host should provide `onCancel` and update `isCancelling` while the operation is being finalized.

## Integration Example

The following example shows the intended ownership boundary. The extraction implementation is represented by an application-owned function rather than a route or service that is not defined by this module.

```tsx
import { useState } from 'react';
import {
  VideoClipsSection,
  type AIRequiredField,
} from '@flamingo-stack/openframe-frontend-core';

export function InterviewVideoClips({ videoUploaded }: { videoUploaded: boolean }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [hasResult, setHasResult] = useState(false);
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | undefined>();
  const [statusMessage, setStatusMessage] = useState<string>();

  const requiredFields: AIRequiredField[] = [];

  function extractClips() {
    setIsProcessing(true);
    setStatus('loading');
    setStatusMessage('Preparing video clips...');

    // Connect this callback to the host feature's extraction workflow.
    void Promise.resolve().then(() => {
      setIsProcessing(false);
      setHasResult(true);
      setStatus('success');
      setStatusMessage('Video clips are ready.');
    });
  }

  return (
    <VideoClipsSection
      onExtractClips={extractClips}
      isProcessing={isProcessing}
      canEnrich={videoUploaded && !isProcessing}
      requiredFields={requiredFields}
      status={status}
      statusMessage={statusMessage}
      hasResult={hasResult}
    />
  );
}
```

The example demonstrates the component contract only. Production callers should replace the placeholder promise with their existing extraction workflow and error handling.

## Data And Side-Effect Boundaries

The component is a presentational adapter with these boundaries:

- **Inputs:** booleans, strings, required-field metadata, and callbacks.
- **Derived value:** the default button label.
- **Delegated rendering:** title, description, icon, labels, loading state, eligibility, required fields, status, and cancellation props are passed to `AIEnrichSection`.
- **External effects:** extraction and cancellation are initiated only through host callbacks.
- **No direct data access:** the component does not fetch video metadata, upload files, call a GraphQL operation, publish NATS messages, or write browser storage.

## Error And Empty States

Error presentation is controlled by `status` and `statusMessage`. The section does not catch exceptions from `onExtractClips` or `onCancel`; callers should catch failures in their own workflow and re-render with `status: 'error'` and an appropriate `statusMessage`.

Before a video is available, callers can set `canEnrich` to `false` and rely on the default disabled message, `Upload a video first`. If the prerequisite is different, pass a domain-specific `disabledMessage`.

## Accessibility And UX Considerations

The section delegates the interactive controls to `AIEnrichSection`, which is the single place to keep shared enrichment affordances consistent. Callers should therefore:

- Provide an actionable `statusMessage` for long-running, successful, and failed operations.
- Keep `loadingLabel` specific to the operation being performed.
- Avoid enabling extraction while a prior extraction is still active unless regeneration is intentionally supported.
- Expose cancellation only when the host can reliably stop or abandon the operation.
- Keep `requiredFields` synchronized with the same validation state used to calculate `canEnrich`.

## Testing Guidance

Tests for integrations should focus on the host-to-section contract:

1. Render the section with `hasResult: false` and verify the default generation label.
2. Render it with `hasResult: true` and verify the default regeneration label.
3. Supply `buttonLabel` and verify that it overrides both defaults.
4. Verify that `onExtractClips` is called when the shared action is activated.
5. Verify that disabled state and `disabledMessage` reflect missing prerequisites.
6. Verify that processing, status text, cancellation visibility, and cancellation progress are forwarded.
7. Verify that custom title, description, and loading label are preserved.

The implementation itself is small, so snapshot-heavy tests are less valuable than interaction tests against the shared enrichment surface and the host's state transitions.

## Maintenance Notes

When changing this module:

- Preserve `VideoClipsSectionProps` compatibility for both Customer Interview and Product Release consumers.
- Keep video-specific wording and defaults in this wrapper rather than duplicating them in each host feature.
- Treat `AIEnrichSection` as the shared interaction primitive; changes to its behavior may affect every AI enrichment section.
- Update the source-linked documentation when the public props, defaults, or delegation behavior changes.
- Avoid adding service calls to this component. Doing so would blur the existing separation between presentation and extraction orchestration.

## Summary

Features Video Clips Section standardizes the user interface for extracting marketing-ready clips from a video. It supplies video-specific defaults, selects the appropriate generate or regenerate label, and delegates the complete enrichment interaction to `AIEnrichSection`. Extraction, validation, status management, and cancellation remain explicit responsibilities of the embedding application.

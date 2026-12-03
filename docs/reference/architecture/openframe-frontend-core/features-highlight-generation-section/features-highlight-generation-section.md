# Features Highlight Generation Section

## Overview

The Features Highlight Generation Section is a client-side React wrapper for the shared `AIEnrichSection` experience. It standardizes the user interface for requesting an AI-generated highlight video from a transcribed source video.

The component is defined in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications built from this repository. It is intentionally presentation-focused: the caller owns generation, cancellation, eligibility, required-field preparation, and operation state.

Source implementation: [highlight-generation-section.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/highlight-generation-section.tsx)

## Purpose And Scope

The Features Highlight Generation Section provides a consistent generation step for entities that produce highlight videos, including customer interviews and product releases. It supplies domain-specific defaults while delegating the shared interaction model to `AIEnrichSection`.

Its responsibilities are:

- Present a highlight-video title, description, icon, and action label.
- Select “Generate Highlight” or “Regenerate Highlight” based on whether a result exists.
- Describe the default output as a target-duration summary generated with Claude AI and Shotstack.
- Pass eligibility, required fields, status, loading, and cancellation state to the shared AI enrichment UI.
- Preserve caller overrides for labels, descriptions, cancellation behavior, and status text.

Its responsibilities do not include:

- Uploading or transcribing source media.
- Calling Claude AI, Shotstack, or an application API.
- Tracking progress or persisting generated results.
- Determining whether required fields are complete.
- Implementing the visual behavior of the underlying enrichment section.

## Architecture Overview

The component has a thin adapter architecture. Application state and callbacks enter through `HighlightGenerationSectionProps`; the wrapper derives only the default action label and description; `AIEnrichSection` renders the shared interaction surface.

```mermaid
flowchart TD
    App["Application Or Entity Editor"] --> Props["HighlightGenerationSection Props"]
    Props --> Wrapper["HighlightGenerationSection"]
    Wrapper --> Defaults["Default Label And Description"]
    Wrapper --> Enrich["AIEnrichSection"]
    Enrich --> UI["Shared AI Enrichment UI"]
    Enrich --> Callback["onGenerateHighlight Callback"]
    Callback --> Service["Application Generation Workflow"]
    Service --> Result["Highlight Video Result"]
    Result --> App
```

The shared `AIEnrichSection` is the primary rendering and interaction dependency. The wrapper imports `AIRequiredField` from the same AI-enrichment feature and forwards the field descriptors without transforming them.

## Component Contract

### HighlightGenerationSection

`HighlightGenerationSection` is the default and named export. It accepts a single props object and returns the shared AI enrichment section configured for highlight generation.

The component is marked with `'use client'`, so it must be rendered within a client-capable application boundary. This is required because the underlying interaction includes event handlers and mutable processing state supplied by the caller.

### Props

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `onGenerateHighlight` | `() => void` | Required | Starts the caller-owned highlight generation workflow. |
| `isProcessing` | `boolean` | Required | Controls whether generation is currently in progress. |
| `canEnrich` | `boolean` | Required | Controls whether the generate action is eligible to run. |
| `requiredFields` | `AIRequiredField[]` | Required | Describes fields that the shared UI should display as required or incomplete. |
| `status` | `'loading' \| 'success' \| 'error' \| undefined` | `undefined` | Current operation status forwarded to the shared UI. |
| `statusMessage` | `string` | `undefined` | Additional status text supplied by the caller. |
| `disabledMessage` | `string` | `Upload a video and run transcription first` | Explains why generation is unavailable. |
| `showCancel` | `boolean` | `true` | Determines whether cancellation controls are offered. |
| `onCancel` | `() => void` | `undefined` | Cancels the caller-owned generation workflow when provided. |
| `isCancelling` | `boolean` | `false` | Indicates that cancellation is being processed. |
| `hasResult` | `boolean` | `false` | Selects initial-generation versus regeneration copy. |
| `targetDurationSeconds` | `number` | `180` | Supplies the duration used in the default description. |
| `title` | `string` | `Highlight Video` | Replaces the section title. |
| `description` | `string` | Derived | Replaces the generated default description. |
| `buttonLabel` | `string` | Derived | Replaces the generated or regenerated action label. |
| `loadingLabel` | `string` | `Generating highlight...` | Replaces the loading-state label. |

Optional string overrides use a truthy fallback expression. Consequently, an empty `description` or `buttonLabel` does not intentionally clear the default; it causes the default value to be used instead.

## Default Behavior

### Action Label Selection

The action label is derived from `hasResult`:

- `false` selects `Generate Highlight`.
- `true` selects `Regenerate Highlight`.
- A non-empty `buttonLabel` overrides either value.

This allows the same section to support first-time generation and replacement of an existing highlight without changing the caller’s event handler.

### Description Construction

When `description` is not supplied, the component constructs this message:

```text
Generate a <whole-minute>-minute summary video using Claude AI + Shotstack
```

The whole-minute value is computed with `Math.floor(targetDurationSeconds / 60)`. The prop is therefore treated as a display duration, not as a scheduling or validation constraint. For example, `180` produces `3-minute`; a value below 60 seconds produces `0-minute`.

### Icon And Loading Copy

The wrapper always passes a `Sparkles` icon sized with the classes `h-5 w-5`. The default loading label is `Generating highlight...`, while `loadingLabel` allows an entity-specific or localized alternative.

## Data And Event Flow

The component does not own a data store. Its data flow is unidirectional: the parent computes state, the wrapper forwards it, and user actions invoke parent callbacks.

```mermaid
sequenceDiagram
    participant Parent as Parent Component
    participant Section as Highlight Generation Section
    participant Enrich as AI Enrich Section
    participant Workflow as Generation Workflow

    Parent->>Section: Provide props and operation state
    Section->>Section: Derive label and description defaults
    Section->>Enrich: Forward normalized configuration
    Enrich-->>Parent: Render eligibility and status
    Parent->>Workflow: Start generation through callback
    Workflow-->>Parent: Update processing, status, and result state
    Parent->>Section: Re-render with updated state
    Enrich-->>Parent: Offer cancellation when enabled
    Parent->>Workflow: Cancel generation through callback
```

### Generation Flow

1. The parent determines whether source media and transcription prerequisites are satisfied.
2. The parent supplies `canEnrich` and `requiredFields`.
3. The section derives its display defaults and configures `AIEnrichSection`.
4. A user action invokes `onGenerateHighlight` through the shared UI.
5. The parent updates `isProcessing`, `status`, and optional status text while its workflow runs.
6. When the workflow completes, the parent sets `hasResult` as appropriate and renders the regenerated state on subsequent visits.

### Cancellation Flow

Cancellation is opt-in at the interaction level and callback-driven at the application level:

- `showCancel` controls whether the shared UI exposes cancellation.
- `onCancel` supplies the operation-specific cancellation behavior.
- `isCancelling` communicates cancellation progress.

The wrapper does not abort a request itself and does not infer cancellation support from the presence of `onCancel`.

```mermaid
flowchart TD
    Ready["Generation In Progress"] --> CancelAction{{"Cancellation Requested?"}}
    CancelAction -->|"No"| Continue["Continue Processing"]
    CancelAction -->|"Yes"| CancelState["Set isCancelling"]
    CancelState --> CancelCallback["Invoke onCancel"]
    CancelCallback --> ParentState["Parent Updates Operation State"]
    ParentState --> Finished["Render Final Status"]
```

## State Model

The wrapper exposes no internal state machine. The following states are represented by parent-provided props and interpreted by `AIEnrichSection`:

| State | Relevant props | Expected purpose |
| --- | --- | --- |
| Ineligible | `canEnrich: false`, `disabledMessage` | Explain missing prerequisites and prevent generation. |
| Ready | `canEnrich: true`, `isProcessing: false` | Allow initial generation or regeneration. |
| Generating | `isProcessing: true`, optional `status: 'loading'` | Show the loading label and prevent duplicate generation. |
| Cancelling | `isCancelling: true` | Indicate that a cancellation request is being handled. |
| Succeeded | `status: 'success'` | Show successful completion feedback. |
| Failed | `status: 'error'` | Show failure feedback using `statusMessage` when supplied. |

Because `status` and `isProcessing` are independent props, callers should keep them synchronized with the actual workflow. The wrapper forwards both values without reconciliation.

## Dependency Relationships

```mermaid
flowchart LR
    Feature["Features Highlight Generation Section"] --> AISection["AIEnrichSection"]
    Feature --> Required["AIRequiredField Type"]
    Feature --> Sparkles["Lucide Sparkles Icon"]
    AISection --> RequiredUI["Required Field Presentation"]
    AISection --> StatusUI["Loading And Status Presentation"]
    AISection --> CancelUI["Cancellation Presentation"]
```

### Shared AI Enrichment Layer

`AIEnrichSection` receives the domain-neutral values under the names expected by the shared enrichment UI:

- `onGenerateHighlight` becomes `onEnrich`.
- `isProcessing` becomes `loading`.
- All eligibility, required-field, status, and cancellation props are passed through.
- The highlight-specific title, description, icon, and labels define the presentation.

This naming boundary keeps the reusable enrichment component independent of highlight-video terminology while giving the application a domain-specific API.

### External Generation Services

The default description identifies Claude AI and Shotstack as the intended generation technology, but this component does not import or call either service. Any API client, job tracker, polling loop, media persistence, or error mapping belongs to the consuming application.

## Integration Guidance

A typical integration should:

1. Build `requiredFields` from the current entity and transcription state.
2. Set `canEnrich` only when the generation workflow can safely start.
3. Set `isProcessing` immediately when generation begins and clear it when the operation settles.
4. Provide `statusMessage` for actionable success or error details.
5. Provide `onCancel` only when the backend or local workflow can actually be cancelled.
6. Set `hasResult` after a generated highlight is available so the action communicates regeneration.
7. Use `targetDurationSeconds` only for user-facing copy unless the surrounding workflow separately enforces duration.

```tsx
<HighlightGenerationSection
  onGenerateHighlight={startHighlightGeneration}
  isProcessing={generationState.isProcessing}
  canEnrich={generationState.canEnrich}
  requiredFields={generationState.requiredFields}
  status={generationState.status}
  statusMessage={generationState.message}
  hasResult={Boolean(generationState.highlightVideo)}
  onCancel={cancelHighlightGeneration}
  isCancelling={generationState.isCancelling}
/>
```

The example shows the component contract; the names of the surrounding state and callbacks are application-defined.

## Accessibility And User Feedback

Accessibility behavior is primarily owned by `AIEnrichSection`. The wrapper contributes meaningful domain copy through its title, description, disabled message, loading label, and status message. Integrations should keep these values concise and actionable, especially when generation is unavailable or fails.

The `Sparkles` icon is decorative presentation associated with the section’s AI action. The action must remain understandable through its text labels and status content rather than relying on the icon alone.

## Error And Edge Considerations

- `onGenerateHighlight` is required by the type contract; the wrapper does not guard against a missing callback at runtime.
- `canEnrich` is the caller’s eligibility decision. The wrapper does not inspect `requiredFields` or derive eligibility from them.
- `targetDurationSeconds` is divided and floored for display. Callers should provide a finite, non-negative value when using the default description.
- `statusMessage` is optional, so the shared UI must provide a sensible status presentation when it is absent.
- `showCancel` defaults to `true`, but without an effective `onCancel` callback cancellation cannot perform application work.
- `hasResult` changes copy only; it does not load, validate, or replace a result.
- The wrapper does not catch errors from callbacks. Error handling belongs to the parent workflow.

## Testing Considerations

Tests for this module should focus on the adapter contract and avoid duplicating the full test surface of `AIEnrichSection`:

- Verify the default title, icon, loading label, disabled message, and cancellation visibility.
- Verify `Generate Highlight` when `hasResult` is false.
- Verify `Regenerate Highlight` when `hasResult` is true.
- Verify custom `title`, `description`, `buttonLabel`, and `loadingLabel` values are forwarded.
- Verify `targetDurationSeconds` is converted to whole minutes with floor semantics.
- Verify `onGenerateHighlight`, `onCancel`, `isProcessing`, `isCancelling`, `canEnrich`, `requiredFields`, `status`, and `statusMessage` reach the shared component.
- Verify the component does not initiate network activity or mutate generation state itself.

## Summary

The Features Highlight Generation Section is a focused presentation adapter. It translates highlight-video concepts into the generic `AIEnrichSection` contract, supplies sensible generation and regeneration copy, and forwards all workflow state to the shared UI. Generation, cancellation, validation, persistence, and service integration remain explicit responsibilities of the consuming application.

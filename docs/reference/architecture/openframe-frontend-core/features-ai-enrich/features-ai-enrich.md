# Features Ai Enrich

The Features Ai Enrich module is a reusable client-side feature set from the `@flamingo-stack/openframe-frontend-core` artifact. It provides the presentation layer for AI-assisted enrichment workflows: users can start or cancel processing, see required-field guidance, monitor processing status, review confidence, inspect warnings, and clear generated results.

The module is implemented in the OpenFrame OSS Library and consumed at runtime by this repository's web application. The repository consumes the pinned package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Purpose and Scope

Features Ai Enrich deliberately separates workflow orchestration from user-interface rendering. Its components do not perform enrichment requests themselves. Instead, the host form or page owns the asynchronous operation and supplies callbacks, status values, confidence values, warnings, and optional result content.

The module covers five related concerns:

- **Action initiation:** `AIEnrichButton` adapts a feature-level button API to the shared button component.
- **Workflow presentation:** `AIEnrichSection` composes the title, configuration slot, instructions, action controls, progress state, results, and validation guidance.
- **Field discoverability:** `AIRequiredBadge` identifies fields needed by the enrichment workflow.
- **Status feedback:** `AIStatusIndicator` presents idle, loading, success, and error states, optionally with confidence.
- **Result qualification:** `ConfidenceBadge` and `AIWarningsSection` communicate confidence and caveats without coupling the UI to a specific AI provider.

## Architecture Overview

Features Ai Enrich is a controlled component layer. The consuming form supplies state and handlers; the components render that state and emit user intent through callbacks.

```mermaid
flowchart LR
    Host["Host Form or Page"] -->|"props and callbacks"| Section["AIEnrichSection"]
    Section --> Button["AIEnrichButton"]
    Section --> Required["AIRequiredBadge"]
    Section --> Status["AIStatusIndicator"]
    Section --> Warnings["AIWarningsSection"]
    Section --> Confidence["ConfidenceBadge"]
    Host -->|"enrichment request"| Service["Application AI Workflow"]
    Service -->|"status, warnings, confidence, results"| Host
```

The shared library supplies the visual and utility dependencies used by the module:

- Shared `Button`, `Badge`, `Label`, and `Textarea` components provide common interaction and form presentation.
- `SparklesIcon` supplies the AI feature affordance consistently across the action button, section header, status indicator, and required badge.
- Confidence helper functions determine confidence level labels and border, text, and background styles.
- `cn` combines conditional utility classes.
- `LIVE_PULSE_CLASS` gives the loading status a live visual treatment.

## Component Responsibilities

### AIEnrichButton

`AIEnrichButton` is the smallest action primitive in the module. It accepts an `onClick` callback and exposes presentation controls for disabled and loading states, labels, size, variant, and custom classes.

Its behavior is intentionally defensive:

- The button is disabled when either `disabled` or `loading` is true.
- The shared button receives its loading state so the common loading presentation is used.
- The default action label is `AI Enrich`; the default loading label is `Enriching...`.
- The AI-specific `primary`, `secondary`, and `outline` variants are mapped to the shared button's `accent` or `outline` variants.
- The AI-specific `sm`, `md`, and `lg` sizes are mapped to the shared button's `small-legacy` or `default` sizes.
- The sparkles icon is shown only when the button is not loading.

Source: [AIEnrichButton.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ai-enrich/AIEnrichButton.tsx)

### AIEnrichSection

`AIEnrichSection` is the primary composition component. It renders a bordered card with a title area, optional configuration content, an optional custom-instructions editor, actions, validation guidance, processing feedback, and result content.

Its main responsibilities are:

1. **Present the feature context.** The section renders a title, optional description, and an optional custom icon. The default icon is the sparkles icon.
2. **Control action availability.** The action is disabled when `disabled` is true or `canEnrich` is false. The default `canEnrich` value is true.
3. **Explain missing prerequisites.** When the action is unavailable and the section is not loading, unfilled `requiredFields` are displayed as labeled pills below the disabled message.
4. **Support editor-specific configuration.** `configSlot` allows a host to place settings inside the card, below the heading and above the action.
5. **Support controlled instructions.** When `showCustomInstructions` is enabled, the host-owned instruction string is rendered in a textarea. Changes are reported through `onCustomInstructionsChange`; the component does not own or submit that value.
6. **Expose cancellation.** When `showCancel`, `onCancel`, and `loading` are all active, a cancellation button is rendered. `isCancelling` controls its disabled and spinner state.
7. **Present processing feedback.** A loading indicator and optional `statusMessage` are shown while loading.
8. **Present completed results.** Success and error statuses render a result panel, optional confidence, warnings, custom children, and an optional clear-results action.

The component treats `success` and `error` as result states. `idle` does not render the results panel, and `loading` renders progress feedback instead.

#### Controlled Enrichment Flow

```mermaid
sequenceDiagram
    participant User
    participant Section as "AIEnrichSection"
    participant Host as "Host Form"
    participant Workflow as "AI Workflow"

    User->>Section: Click AI Enrich
    Section->>Host: onEnrich()
    Host->>Workflow: Start enrichment
    Workflow-->>Host: loading and status message
    Host-->>Section: Render loading state
    Workflow-->>Host: success, confidence, warnings, results
    Host-->>Section: Render result state
    User->>Section: Clear Results
    Section->>Host: onClear()
    Host-->>Section: Reset status and results
```

Source: [AIEnrichSection.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ai-enrich/AIEnrichSection.tsx)

### AIRequiredBadge

`AIRequiredBadge` is a compact field-level marker. It communicates that a field participates in the AI enrichment prerequisites without implementing validation itself.

The badge has small and medium display sizes, uses the ODS flamingo-cyan palette, and includes the sparkles icon with the label `AI-required`. A host can place it beside a form label or other field metadata.

The badge is complementary to `AIRequiredField`: `AIRequiredField` drives the section's missing-field guidance, while `AIRequiredBadge` communicates the requirement at the field location.

Source: [AIRequiredBadge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ai-enrich/AIRequiredBadge.tsx)

### AIStatusIndicator

`AIStatusIndicator` is a compact status display for use outside the full enrichment card or wherever a page needs a persistent summary. It supports four statuses:

| Status | Default label | Visual treatment |
| --- | --- | --- |
| `idle` | `Ready` | Secondary text on a transparent background |
| `loading` | `Processing...` | Flamingo-cyan text and tinted background, with a live pulse |
| `success` | `Enriched` | Success text and tinted background |
| `error` | `Failed` | Error text and tinted background |

A caller can override the status label with `message`. When `showConfidence` is enabled and a confidence value is supplied, confidence is shown only for the success state. For successful results, the icon and text use confidence-aware styling rather than the generic success color.

Source: [AIStatusIndicator.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ai-enrich/AIStatusIndicator.tsx)

### ConfidenceBadge

`ConfidenceBadge` renders a confidence-aware pill for a numeric confidence value. It delegates interpretation and palette selection to the shared confidence helpers:

- `getConfidenceLevel` determines whether a value is meaningful and which confidence band it belongs to.
- `getConfidenceLabel` provides the human-readable confidence level.
- `getConfidenceBorderClass`, `getConfidenceTextClass`, and `getConfidenceBgClass` provide consistent visual treatment.

If the confidence level is `none`, the component renders nothing. Otherwise, the caller can independently control whether the label and percentage are shown and can choose `sm`, `md`, or `lg` sizing.

Source: [ConfidenceBadge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ai-enrich/ConfidenceBadge.tsx)

### AIWarningsSection

`AIWarningsSection` renders a warning panel from a list of strings. It returns no content for an empty or missing warning list, which lets callers render it conditionally without an additional guard.

For non-empty warnings, it renders:

- A warning icon using the ODS warning color.
- A configurable heading, defaulting to `AI Warnings`.
- A bulleted list preserving the supplied warning order.
- A customizable class name for host-level layout adjustments.

The component presents warnings only. It does not classify, deduplicate, or modify warning messages.

Source: [AIWarningsSection.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ai-enrich/AIWarningsSection.tsx)

## Data and State Model

The module uses a small, host-controlled state model:

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Loading: onEnrich
    Loading --> Success: workflow completes
    Loading --> Error: workflow fails
    Loading --> Idle: onCancel
    Success --> Idle: onClear
    Error --> Idle: onClear
    Success --> Loading: onEnrich again
    Error --> Loading: onEnrich again
```

The principal state inputs are:

- `loading`: whether processing is currently active.
- `status`: the semantic result state, typically `idle`, `loading`, `success`, or `error`.
- `canEnrich`: whether prerequisites have been satisfied.
- `disabled`: an external control that can disable the action regardless of prerequisite state.
- `statusMessage`: contextual progress or result text.
- `overallConfidence`: a success-state confidence percentage displayed by the section.
- `confidenceFields`: a typed input for field-level confidence data. It is accepted by the section API for callers that maintain field confidence, although the current section rendering does not display this list directly.
- `warnings`: non-fatal caveats associated with the generated result.
- `children`: host-rendered result details, such as created tags or generated field summaries.

## Integration Guidance

A host integration should keep the enrichment request and result state outside the presentation components. A typical integration sequence is:

1. Validate the form and compute `requiredFields`.
2. Set `loading` and an initial `statusMessage`.
3. Call the application workflow from `onEnrich`.
4. On completion, pass `success` or `error`, generated content through `children`, warnings, and confidence values.
5. On cancellation, stop the workflow if supported and reset the loading state.
6. On clear, remove or hide generated results and return the section to its idle state.

The component API supports custom instructions as a controlled value. The host is responsible for sending that value to the backend or prompt-building layer. The library source documents that the value is intended to be passed through the application workflow rather than interpreted by `AIEnrichSection`.

## Accessibility and Interaction Considerations

- Use `AIRequiredBadge` alongside a clear field label rather than as the only indication of a required field.
- Keep the action disabled while loading to prevent duplicate requests; `AIEnrichButton` enforces this even if the host forgets to set `disabled`.
- Provide a meaningful `statusMessage` during long-running work so the loading panel communicates more than a spinner.
- Use `onCancel` only when the underlying workflow can safely handle cancellation or abandonment.
- Keep custom instructions controlled by the host and use `customInstructionsMaxLength` to constrain input consistently.
- Preserve warning text supplied by the workflow so users can understand limitations in generated content.

## Dependency and Delivery Context

Features Ai Enrich is part of the `openframe-frontend-core` library rather than a repository-local implementation. The current dependency relationship is:

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"npm package 0.0.977"| Library["OpenFrame Frontend Core"]
    Library --> Button["Shared UI Controls"]
    Library --> Helpers["Confidence and Styling Helpers"]
    App --> Workflow["Application Enrichment Workflow"]
    Workflow --> App
```

The library provides reusable components and styling contracts; the application supplies the actual enrichment service, form data, persistence, and domain-specific result rendering. No API endpoint or AI provider is defined by the components documented here.

## File and Symbol Inventory

| Source file | Primary symbols | Responsibility |
| --- | --- | --- |
| `AIEnrichButton.tsx` | `AIEnrichButton`, `AIEnrichButtonProps` | Enrichment action button |
| `AIEnrichSection.tsx` | `AIEnrichSection`, `AIEnrichSectionProps`, `AIRequiredField`, `ConfidenceField` | Full workflow card and controlled state presentation |
| `AIRequiredBadge.tsx` | `AIRequiredBadge`, `AIRequiredBadgeProps` | Field-level prerequisite marker |
| `AIStatusIndicator.tsx` | `AIStatusIndicator`, `AIStatusIndicatorProps` | Compact lifecycle and confidence status |
| `AIWarningsSection.tsx` | `AIWarningsSection`, `AIWarningsSectionProps` | Warning list presentation |
| `ConfidenceBadge.tsx` | `ConfidenceBadge`, `ConfidenceBadgeProps` | Confidence level and percentage presentation |

All six source files are supplied by the `openframe-oss-lib` repository under the `@flamingo-stack/openframe-frontend-core` artifact. Their source links are included in the component sections above.

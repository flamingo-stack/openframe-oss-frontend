# Chat Openframe Attachment Counter

The Chat Openframe Attachment Counter module provides the compact file-count indicator shown in the Mingo and Fae chat composer immediately before Send. It is a presentational React client component from the `@flamingo-stack/openframe-frontend-core` library. The component receives a precomputed tray summary and renders its formatted `counter` value without performing attachment validation, counting, upload tracking, or send-state management.

The implementation is defined in the [OpenFrame frontend core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-attachment-counter.tsx).

## Purpose And Scope

The Chat Openframe Attachment Counter has one responsibility: present the counter text selected by the attachment-tray model in a stable, non-wrapping span.

It does not:

- Inspect individual files.
- Calculate message or chat limits.
- Track upload or scanning progress.
- Decide whether Send is enabled.
- Render refusal notes, pending notices, or context-limit explanations.
- Mutate attachment state or initiate a request.

Those decisions are represented by `OpenFrameTraySummary` before the component is rendered. This separation keeps the composer indicator simple and ensures that Mingo and Fae can share the same display boundary while their attachment policies may differ.

## Architecture Overview

The module sits at the presentation edge of the attachment tray. A tray-summary producer derives counts and user-facing messages, the composer passes that summary to `OpenFrameAttachmentCounter`, and the component emits the formatted counter string.

```mermaid
flowchart LR
    Source["Attachment Tray State"] --> Summary["OpenFrameTraySummary"]
    Summary --> Counter["OpenFrameAttachmentCounter"]
    Counter --> Surface["Chat Composer Input Row"]
    Summary --> Policy["Attachment And Send Policy"]
```

The counter is therefore a consumer of attachment state, not a second source of truth. The `counter` field is the display contract between the tray-summary logic and this component.

## Component Definition

The module exports one component:

| Symbol | Kind | Input | Output |
| --- | --- | --- | --- |
| `OpenFrameAttachmentCounter` | React function component | `{ summary: OpenFrameTraySummary }` | A styled span containing `summary.counter` |

The component is marked with the client directive because it is part of the interactive chat-composer surface. It does not itself use browser APIs, hooks, local state, or effects.

## Input Contract

`OpenFrameAttachmentCounter` accepts a single object prop named `summary`. The relevant source type is `OpenFrameTraySummary`, defined by the attachment-view utility.

| Summary Field | Meaning | Used Directly By Counter |
| --- | --- | --- |
| `counter` | Formatted count text, such as `2/10 · 5/20 in chat` | Yes |
| `messageCount` | Files the outgoing message will carry | No |
| `chatCount` | Files already in chat after sending | No |
| `pendingCount` | Files uploading or scanning | No |
| `erroredCount` | Files refused and omitted from Send | No |
| `sendBlocked` | Whether Send must wait | No |
| `notice` | Server-level refusal notice | No |
| `errorNotes` | Per-file refusal messages | No |
| `pendingNote` | Pending-upload or scanning explanation | No |
| `leftOutNote` | Explanation for refused files left out | No |
| `overMessageLimitNote` | Message file-limit explanation | No |
| `stagedTokens` | Estimated model-token cost of staged files | No |
| `overContextNote` | Context-capacity explanation | No |

The complete summary is passed rather than a bare string so the counter remains aligned with the same summary used by adjacent attachment-tray and composer controls. The counter intentionally reads only `summary.counter`.

## Rendering Behavior

The render path is deliberately linear:

1. The parent provides an `OpenFrameTraySummary` object.
2. The component reads the already formatted `counter` property.
3. The component renders that value inside a `span`.
4. The span uses layout and typography classes supplied by the OpenFrame design system.

```mermaid
sequenceDiagram
    participant Tray as Attachment Tray Logic
    participant Composer as Chat Composer
    participant Counter as Counter Component
    participant Browser as Browser
    Tray->>Tray: Derive counts and policy notes
    Tray-->>Composer: OpenFrameTraySummary
    Composer->>Counter: Pass summary
    Counter->>Counter: Read summary.counter
    Counter-->>Browser: Render formatted counter text
```

There is no conditional branch in the component. Empty, pending, refused, or over-limit states are handled upstream when the summary is created. If a different visual state is required, the summary producer must supply the appropriate formatted counter or the parent must choose a different presentation component.

## Rendered Markup And Styling

The component renders a single span with these stable attributes:

| Attribute | Value | Role |
| --- | --- | --- |
| `data-testid` | `openframe-attachment-counter` | Test and automation selector |
| `className` | `shrink-0 whitespace-nowrap text-ods-text-secondary text-h6` | Prevents shrinking and wrapping, and applies secondary text styling with the H6 text scale |
| Content | `summary.counter` | User-visible attachment count |

The `shrink-0` and `whitespace-nowrap` classes are important in the composer input row: the indicator should remain intact rather than collapse or split as nearby controls compete for horizontal space. The secondary text color keeps the count visually subordinate to the primary composer controls.

## Data Flow And State Ownership

The module follows a unidirectional data-flow model. Attachment state is owned by the chat attachment and tray infrastructure; summary derivation converts that state into counts, notices, and policy decisions; the counter only presents one derived field.

```mermaid
flowchart TD
    Files["Staged Files"] --> Validation["Validation And Upload State"]
    Validation --> Derivation["Tray Summary Derivation"]
    Derivation --> Counts["messageCount And chatCount"]
    Derivation --> CounterText["Formatted counter"]
    Derivation --> Notes["Pending, Refusal, And Context Notes"]
    CounterText --> View["OpenFrameAttachmentCounter"]
    Counts --> View
    Notes --> Composer["Other Composer Feedback"]
```

The counter does not consume `Counts` or `Notes` independently. They are shown in the diagram to clarify that the same summary derivation supports multiple composer surfaces while this module consumes only the formatted counter text.

## Component Interaction

The component is normally positioned beside the attachment controls and before Send. Its neighboring controls can use the other summary fields to disable Send or display notes, but those interactions are outside this module's implementation.

```mermaid
flowchart LR
    Attach["Attachment Controls"] --> Tray["Attachment Tray"]
    Tray --> Summary["OpenFrameTraySummary"]
    Summary --> Counter["Attachment Counter"]
    Summary --> Feedback["Composer Feedback"]
    Summary --> Send["Send State"]
    Counter --> Composer["Composer Input Row"]
    Feedback --> Composer
    Send --> Composer
```

This arrangement prevents the counter from becoming coupled to upload promises, server refusal handling, model context calculations, or send orchestration.

## Integration Guidance

Render the component from the composer layer that already owns the current tray summary. The parent should pass the complete summary object rather than reconstructing the display string from individual counts.

```tsx
<OpenFrameAttachmentCounter summary={traySummary} />
```

Integration expectations are:

- `traySummary` must be the current summary for the active composer.
- The summary producer should localize or format `counter` before passing it down.
- The parent should use the same summary instance, or equivalent current snapshot, for related send-state and feedback UI.
- The component should remain in the input row where its no-wrap behavior is useful.
- Tests can target `openframe-attachment-counter` when asserting that the formatted counter is visible.

The JSX example shows the public prop shape visible in the component source; the implementation does not prescribe how the parent obtains `traySummary`.

## Failure And Edge-Case Behavior

Because the component has no fallback or validation logic, its behavior follows the value supplied by the summary producer:

- A normal summary displays its formatted counter.
- A zero-file or otherwise empty state displays whatever counter string the producer supplies.
- Pending uploads do not create a loading state inside this component.
- Refused files do not create an error state inside this component.
- Message-limit and context-limit blocking do not alter the component directly.
- Missing or malformed summary data is a caller contract violation, not a condition handled locally.

This narrow behavior is intentional. Attachment policy changes should be made in summary derivation and its tests rather than duplicated in the display component.

## Testing Considerations

The stable test selector is `openframe-attachment-counter`. Focused component tests should verify:

1. The component renders the exact `summary.counter` value.
2. The selector is present on the rendered span.
3. The no-wrap and shrink-prevention classes remain attached to the indicator.
4. Changes to other summary fields do not cause the component to invent additional text.
5. Counter formatting behavior is tested at the summary-derivation layer, where the counts and policy rules are known.

The component has no asynchronous behavior, side effects, or internal state that requires timer, network, or browser-interaction setup.

## Dependencies And Packaging

The source component belongs to the `openframe-oss-lib` repository and is consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package. The repository ecosystem records the dependency at the pinned package URL ending in `@flamingo-stack/openframe-frontend-core@0.0.977`.

At runtime, the module relies on:

- React's function-component rendering model.
- The `OpenFrameTraySummary` type and summary contract from the OpenFrame attachment-view utility.
- OpenFrame design-system utility classes for layout and typography.

It has no direct API, NATS, storage, upload, or authentication dependency. Those concerns belong to the attachment and chat layers that produce and consume the summary.

## Maintenance Notes

When modifying this module:

- Preserve `summary.counter` as the single displayed value unless the component contract is intentionally changed.
- Preserve `data-testid="openframe-attachment-counter"` unless all consumers and tests are updated together.
- Keep count and policy calculations out of the component.
- Keep the indicator non-wrapping so it remains usable in constrained composer widths.
- Update the summary contract and its derivation when changing count semantics, then verify this component still presents the resulting formatted text.
- Keep source-level changes aligned with the library version consumed by the frontend.

## Summary

Chat Openframe Attachment Counter is a small, reusable presentation boundary for attachment counts in the OpenFrame chat composer. It receives an `OpenFrameTraySummary`, displays the summary's preformatted `counter`, and leaves attachment policy, validation, upload progress, context accounting, and Send orchestration to the surrounding chat system.

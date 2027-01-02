# Status Line Ui

The Status Line Ui module provides a compact, consistent summary of the state of an item in a feed or chat thread. It renders one short text label together with a tone-specific visual indicator, allowing incidents, tool runs, approvals, and other in-thread boxes to communicate progress using the same pattern.

The implementation is supplied at runtime by the OpenFrame Frontend Core artifact consumed by OpenFrame OSS Frontend. The source implementation is [`status-line.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/status-line.tsx).

## Purpose and Scope

Status Line Ui is intentionally narrower than a badge or a full status panel:

- It renders a single, non-pill line of status text.
- It expresses state through five semantic tones: working, waiting, success, error, and muted.
- It uses a live pulsing dot for work in progress and icons for completed or failed outcomes.
- It keeps the label as plain text so status messages remain visually consistent wherever they appear.
- It accepts an optional class name for local layout or styling extensions.

Status Line Ui does not own state, perform asynchronous work, decide when a process has completed, or transform a domain-specific status into a tone. The caller supplies the tone and label.

## Module Placement

The module belongs to the user-interface component layer of OpenFrame Frontend Core. OpenFrame OSS Frontend consumes that package rather than defining the component locally.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"consumes"| Core["OpenFrame Frontend Core"]
    Core --> StatusLine["Status Line Ui"]
    StatusLine --> Tone["Status Line Tone"]
    StatusLine --> Rendered["One Line Status Output"]
```

The component is therefore a reusable presentation primitive. Domain-specific feed, chat, incident, tool-run, or approval components can provide their own state mapping and label while sharing the same visual contract.

## Architecture Overview

Status Line Ui has one public rendering component and one public props interface in the provided source. The tone union is the semantic boundary between callers and the renderer.

```mermaid
flowchart TD
    Caller["Feed or Chat Component"] --> Props["Status Line Props"]
    Props --> Renderer["StatusLine Renderer"]
    Renderer --> ToneClass["Tone Text Class"]
    Renderer --> Indicator["Tone Indicator"]
    Renderer --> Label["Plain Text Label"]
    ToneClass --> Output["Inline Status Line"]
    Indicator --> Output
    Label --> Output
```

### Core Components

#### StatusLine

`StatusLine` is the functional renderer. It accepts a `StatusLineProps` object and returns a single inline-flex root element containing the optional visual indicator and the supplied label.

The component performs three presentation decisions:

1. It applies shared layout classes to the root.
2. It selects text color and indicator content from `tone`.
3. It renders `label` without additional formatting or domain-specific interpretation.

#### StatusLineProps

`StatusLineProps` defines the component input:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `tone` | `StatusLineTone` | Yes | Semantic state used to select text styling and the indicator. |
| `label` | `string` | Yes | Short status message rendered as plain text. |
| `className` | `string` | No | Additional classes merged onto the root element. |

#### StatusLineTone

`StatusLineTone` is the closed set of supported tones:

```typescript
type StatusLineTone = 'working' | 'waiting' | 'success' | 'error' | 'muted';
```

The tones carry the following meanings:

| Tone | Meaning | Indicator | Text treatment |
| --- | --- | --- | --- |
| `working` | Work is in progress. | Small cyan dot with the shared live-pulse class. | Primary text color. |
| `waiting` | A person needs to take action. | No separate icon or dot. | Warning text color. |
| `success` | Work completed successfully. | Sixteen-pixel check-circle icon. | Primary text color, with a success-colored icon. |
| `error` | Work failed or was refused. | Sixteen-pixel xmark-circle icon. | Error text color and error-colored icon. |
| `muted` | Work ended without a result, such as cancellation. | No separate icon or dot. | Secondary text color. |

The `waiting` tone is deliberately distinct from `error`: warning color means that a person is needed, not that the operation failed.

## Rendering Behavior

The root output uses the following shared layout characteristics:

- `inline-flex` keeps the status line inline with surrounding content while allowing alignment of its children.
- `items-center` vertically aligns the indicator and label.
- `gap-1.5` separates the indicator from the text.
- `whitespace-nowrap` keeps the status line on one line.
- `text-h6` applies the component's small status-text scale.

The optional `className` is merged with these classes through the shared `cn` utility. This permits callers to add layout or contextual styling without changing the component's tone behavior.

### Indicator Rules

The visual indicator is mutually exclusive and is selected directly from the tone:

- `working` renders a two-by-two style rounded cyan dot and applies `LIVE_PULSE_CLASS` to communicate ongoing activity.
- `success` renders `CheckCircleIcon` at size 16 with success coloring.
- `error` renders `XmarkCircleIcon` at size 16 with error coloring.
- `waiting` and `muted` render no separate indicator.

The dot and icons are marked as hidden from assistive technology with `aria-hidden`. The label remains the accessible textual status.

```mermaid
flowchart TD
    Start["Receive Tone and Label"] --> Working{{"Tone Is Working?"}}
    Working -->|"Yes"| Live["Render Cyan Live Dot"]
    Working -->|"No"| Success{{"Tone Is Success?"}}
    Success -->|"Yes"| Check["Render Check Circle"]
    Success -->|"No"| Error{{"Tone Is Error?"}}
    Error -->|"Yes"| Failure["Render Xmark Circle"]
    Error -->|"No"| TextOnly["Render Text Without Icon"]
    Live --> Label["Render Label"]
    Check --> Label
    Failure --> Label
    TextOnly --> Label
    Label --> Finish["Return Inline Status Line"]
```

## Tone and Style Mapping

Tone selection affects both the text class and, where applicable, the icon or dot. The style mapping is centralized in `StatusLine`, so callers do not need to coordinate colors and indicators themselves.

```mermaid
flowchart LR
    Tone["Supplied Tone"] --> WorkingStyle["Working: Primary Text and Cyan Pulse"]
    Tone --> WaitingStyle["Waiting: Warning Text"]
    Tone --> SuccessStyle["Success: Primary Text and Success Icon"]
    Tone --> ErrorStyle["Error: Error Text and Error Icon"]
    Tone --> MutedStyle["Muted: Secondary Text"]
    WorkingStyle --> Status["Rendered Status Line"]
    WaitingStyle --> Status
    SuccessStyle --> Status
    ErrorStyle --> Status
    MutedStyle --> Status
```

The source uses these semantic design tokens:

- `text-ods-warning` for `waiting`.
- `text-ods-error` for `error`.
- `text-ods-text-secondary` for `muted`.
- `text-ods-text-primary` for `working` and `success` text.
- `text-ods-flamingo-cyan` for the `working` dot.
- `text-ods-success` for the success icon.
- `text-ods-error` for the error icon.

## Data Flow

Status Line Ui is a pure rendering boundary. State originates in a parent component, is converted by that parent into the closed tone union and a label, and is then rendered without further stateful processing.

```mermaid
sequenceDiagram
    participant Parent as Parent Component
    participant Status as Status Line Ui
    participant Output as Rendered Line
    Parent->>Status: Provide tone, label, and optional className
    Status->>Status: Merge shared classes with className
    Status->>Status: Select text class from tone
    Status->>Status: Select optional indicator from tone
    Status->>Output: Render indicator and plain text label
```

This design keeps business logic outside the component. For example, a chat or feed component may decide that an approval requiring user input maps to `waiting`, while an accepted tool result maps to `success`. Status Line Ui only renders the resulting semantic choice.

## Integration Guidance

A caller should provide a concise label that remains understandable without relying on the icon. The tone should describe the state of the operation rather than the visual urgency of the surrounding card.

```tsx
<StatusLine tone="working" label="Running checks" />
<StatusLine tone="waiting" label="Waiting on you" />
<StatusLine tone="success" label="Done" />
<StatusLine tone="error" label="Could not complete" />
<StatusLine tone="muted" label="Cancelled" />
```

The example demonstrates the component contract without prescribing how a consuming application stores or derives its state.

### Choosing a Tone

Use the following decision sequence when mapping application state:

1. Choose `working` while the operation is actively progressing.
2. Choose `waiting` when progress depends on a person, even if no failure occurred.
3. Choose `success` when the intended operation completed.
4. Choose `error` when the operation failed or was refused.
5. Choose `muted` when the operation ended without a result, such as cancellation.

Do not use `error` as a general-purpose warning state. Use `waiting` for a human action requirement and reserve `error` for failure or refusal.

## Accessibility and Layout Considerations

The label is the primary status communication mechanism. The working dot and outcome icons are decorative because they carry `aria-hidden`; therefore, labels should not depend on color or icon shape to convey the result.

The component keeps content on one line with `whitespace-nowrap`. Callers should use short labels and place the component in a container that can accommodate the resulting width. If a surrounding layout needs additional spacing, alignment, or responsive behavior, add it through `className` or the parent layout rather than changing the semantic tone mapping.

## Dependencies

The provided implementation relies on the following OpenFrame Frontend Core pieces:

| Dependency | Role |
| --- | --- |
| `cn` utility | Merges the shared root classes, tone class, and optional caller class. |
| `CheckCircleIcon` | Success indicator. |
| `XmarkCircleIcon` | Error indicator. |
| `LIVE_PULSE_CLASS` | Animation class for the working dot. |
| ODS semantic color classes | Provide warning, error, muted, primary, cyan, and success styling. |

All of these dependencies are imported by the library source file linked at the beginning of this document. Their exact implementation details are outside the supplied Status Line Ui component source and are not duplicated here.

## Runtime Interaction Summary

```mermaid
flowchart TD
    State["Parent State"] --> Mapping["Parent Maps State to Tone and Label"]
    Mapping --> Inputs["Status Line Props"]
    Inputs --> Classes["Shared Layout and Tone Classes"]
    Inputs --> IndicatorChoice["Indicator Choice"]
    Inputs --> Text["Plain Text Label"]
    Classes --> Final["Status Line Output"]
    IndicatorChoice --> Final
    Text --> Final
```

Status Line Ui has no network boundary, persistence layer, event handler, or internal state store. Its runtime responsibility ends after producing the inline status line from the supplied props.

## Source Reference

- [Status Line Ui implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/status-line.tsx)

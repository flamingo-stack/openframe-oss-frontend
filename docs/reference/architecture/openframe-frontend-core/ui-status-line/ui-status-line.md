# Ui Status Line

The Ui Status Line module provides the shared, one-line status presentation used by OpenFrame interface surfaces such as feed cards and chat-thread boxes. It converts a small semantic state into a consistent text treatment and, where appropriate, a status icon or live indicator.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is run by this repository's `apps/web` application. Its implementation is defined in [`status-line.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/status-line.tsx).

## Purpose And Scope

Ui Status Line standardizes the final status row of an in-thread or feed item. The component intentionally presents status as plain text with a compact visual marker rather than as a badge or pill. This makes outcomes such as “waiting on you” and “done” visually comparable wherever they occur.

The module is responsible for:

- Defining the supported semantic status tones.
- Rendering a single-line, non-wrapping status row.
- Selecting the appropriate text color for each tone.
- Rendering a live pulse, success icon, or error icon when the tone requires one.
- Accepting an additional CSS class for controlled composition by the consuming surface.

The module does not fetch status, manage transitions, interpret backend responses, or decide which label to display. Those responsibilities remain with the feature that owns the incident, tool run, approval, or other feed item.

## Architecture Overview

Ui Status Line is a small presentation boundary in the shared frontend component library. A feature supplies a `tone` and human-readable `label`; the component maps those inputs to the shared design-system classes and visual affordances.

```mermaid
flowchart LR
    Feature["Feed or Chat Feature"] --> Props["StatusLine Props"]
    Props --> StatusLine["StatusLine"]
    StatusLine --> ToneMap["Tone and Color Mapping"]
    StatusLine --> Marker["Tone Marker"]
    StatusLine --> Text["Plain Text Label"]
    ToneMap --> Output["Rendered Status Row"]
    Marker --> Output
    Text --> Output
```

### Component Boundaries

| Boundary | Responsibility |
| --- | --- |
| Consuming feature | Determines the current semantic state and label. |
| `StatusLineProps` | Carries the tone, label, and optional class override. |
| `StatusLine` | Composes layout, tone styling, and conditional marker rendering. |
| Shared utility `cn` | Combines the base classes, tone class, and caller-supplied class. |
| Shared icon components | Render the success and error markers. |
| Shared live-pulse class | Adds the animation behavior for working state. |

## Public API

### `StatusLineTone`

`StatusLineTone` is a string union with five supported values:

| Tone | Meaning | Marker | Text Treatment |
| --- | --- | --- | --- |
| `working` | Work is currently in progress. | Cyan pulsing dot. | Primary text color. |
| `waiting` | A person needs to act or respond. | No separate icon. | Warning text color. |
| `success` | The operation completed successfully. | Sixteen-pixel check-circle icon. | Primary text color. |
| `error` | The operation failed or was refused. | Sixteen-pixel xmark-circle icon. | Error text color. |
| `muted` | The operation ended without a result, such as cancellation. | No separate icon. | Secondary text color. |

The warning tone is intentionally specific: it communicates that human attention is required, not that the operation failed.

### `StatusLineProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `tone` | `StatusLineTone` | Yes | Selects the semantic state, text color, and optional marker. |
| `label` | `string` | Yes | Short text describing the current state. It is rendered as text without additional transformation. |
| `className` | `string` | No | Additional CSS class names merged with the component's defaults. |

### `StatusLine`

`StatusLine` is a React function component with the following conceptual signature:

```typescript
function StatusLine(props: StatusLineProps): JSX.Element
```

The component returns one inline-flex container containing zero or one marker followed by the supplied label.

## Rendering Behavior

The component always applies the following structural behavior:

- `inline-flex` keeps the status line compact and aligned with adjacent content.
- `items-center` vertically aligns the marker and label.
- `gap-1.5` provides consistent spacing between the marker and text.
- `whitespace-nowrap` keeps the status message on one line.
- `text-h6` applies the shared status-line text sizing.

The marker is decorative and is rendered with `aria-hidden`. The label therefore remains the textual representation of the state and should be sufficiently clear without relying on color or iconography.

```mermaid
flowchart TD
    Start["Receive StatusLine Props"] --> Base["Build Inline Status Row"]
    Base --> Tone{{"Which Tone?"}}
    Tone -->|"working"| Working["Add Cyan Live Pulse"]
    Tone -->|"waiting"| Waiting["Use Warning Text"]
    Tone -->|"success"| Success["Add Check Circle"]
    Tone -->|"error"| Error["Add Error Text and Xmark Circle"]
    Tone -->|"muted"| Muted["Use Secondary Text"]
    Working --> Label["Render Label"]
    Waiting --> Label
    Success --> Label
    Error --> Label
    Muted --> Label
    Label --> EndState["Return One-Line Status Row"]
```

## Tone And Class Mapping

The text class is selected in the following order:

1. `waiting` uses `text-ods-warning`.
2. `error` uses `text-ods-error`.
3. `muted` uses `text-ods-text-secondary`.
4. Every other tone, including `working` and `success`, uses `text-ods-text-primary`.

Marker behavior is independent of the text-color selection:

- `working` renders a small rounded cyan dot with the shared `LIVE_PULSE_CLASS`.
- `success` renders `CheckCircleIcon` at size 16 with `text-ods-success`.
- `error` renders `XmarkCircleIcon` at size 16 with `text-ods-error`.
- `waiting` and `muted` render no marker.

The implementation uses `cn` to merge the base classes, the selected tone class, and the optional `className`. A caller can therefore add layout or context-specific styling without replacing the component's semantic defaults.

## Interaction And Data Flow

Ui Status Line is display-only. Its normal data flow begins in a feature state machine or response handler and ends in a rendered label. No event handler, network request, local state, or side effect is defined by the component.

```mermaid
sequenceDiagram
    participant Feature as Feature State
    participant Consumer as Rendering Surface
    participant Status as StatusLine
    participant Browser as Browser UI
    Feature->>Consumer: Resolve tone and label
    Consumer->>Status: Pass StatusLineProps
    Status->>Status: Merge layout and tone classes
    Status->>Status: Select optional marker
    Status-->>Consumer: Return status row
    Consumer->>Browser: Commit text and marker
    Browser-->>Feature: No callback or state mutation
```

### Typical State Progression

A consuming feature may progress through the tones, but the component does not enforce an order. A common lifecycle is:

```mermaid
stateDiagram-v2
    [*] --> Working
    Working --> Waiting: human action required
    Working --> Success: operation completes
    Working --> Error: operation fails or is refused
    Working --> Muted: operation is cancelled
    Waiting --> Working: work resumes
    Waiting --> Success: approval completes
    Waiting --> Error: request is refused
    Success --> [*]
    Error --> [*]
    Muted --> [*]
```

The labels in this diagram describe a possible feature-level workflow, not internal state held by Ui Status Line.

## Usage Pattern

A feature should derive the tone from its own domain state and keep the label concise. The component should be used for the terminal or current status of a card, feed entry, or chat-thread box rather than for arbitrary metadata.

```tsx
<StatusLine tone="working" label="Running command" />
<StatusLine tone="waiting" label="Waiting on you" />
<StatusLine tone="success" label="Completed" />
<StatusLine tone="error" label="Request refused" />
<StatusLine tone="muted" label="Cancelled" />
```

When composition needs additional spacing or positioning, pass a class through `className` rather than duplicating the tone mapping in the consuming feature.

## Accessibility And Content Guidance

The component provides several accessibility-friendly defaults:

- The status text is always present as ordinary text.
- Decorative markers are hidden from assistive technology with `aria-hidden`.
- The non-wrapping layout prevents a short status from breaking into an ambiguous two-line presentation.
- The component does not rely solely on color because every state is represented by a label.

Consumers should:

- Use labels that communicate the outcome or required action directly.
- Avoid labels whose meaning is conveyed only by color.
- Keep labels short enough to preserve the intended one-line layout.
- Avoid using `waiting` for a failure state; use `error` when the operation failed or was refused.
- Use `muted` for cancellation or another completed-without-result condition, not for an active operation.

## Dependency Relationships

The module has a narrow dependency surface:

```mermaid
flowchart TD
    StatusLine["StatusLine"] --> ClassMerge["cn Utility"]
    StatusLine --> SuccessIcon["CheckCircleIcon"]
    StatusLine --> ErrorIcon["XmarkCircleIcon"]
    StatusLine --> PulseClass["LIVE_PULSE_CLASS"]
    ClassMerge --> SharedStyles["Shared Design System Classes"]
    SuccessIcon --> SharedIcons["Generated Icon Set"]
    ErrorIcon --> SharedIcons
    PulseClass --> SharedSurfaceStyles["Skeleton Surface Styles"]
```

These dependencies are implementation details of the shared OpenFrame OSS Library. The consuming application supplies only the public props and does not need to coordinate the marker components directly.

## Testing Considerations

The core implementation is deterministic and is best validated through rendering and class assertions. A focused test suite should cover:

- Each of the five accepted tone values.
- The expected label for every tone.
- The working dot and pulse class.
- The success check-circle icon and size.
- The error xmark-circle icon and error color.
- The absence of a marker for waiting and muted states.
- The warning, error, secondary, and primary text classes.
- Merging of a caller-provided `className`.
- Preservation of the one-line layout classes.
- Decorative accessibility attributes on rendered markers.

Because the component has no asynchronous work or internal state, tests do not need network mocks, timers, storage, or event simulation.

## Maintenance Notes

When extending Ui Status Line:

1. Add a new tone to `StatusLineTone` and document its semantic meaning before adding visual treatment.
2. Decide whether the tone represents progress, human attention, success, failure, or an ended-without-result state.
3. Preserve the plain-text, non-pill presentation unless the shared design language changes intentionally.
4. Keep color and marker selection separate so text remains understandable without the marker.
5. Keep markers decorative unless they convey information that is not already present in the label.
6. Update rendering tests for both the new tone and the existing tone mapping.

The implementation source remains in the OpenFrame OSS Library, while this repository consumes the published frontend-core artifact at the pinned package reference recorded for the application.

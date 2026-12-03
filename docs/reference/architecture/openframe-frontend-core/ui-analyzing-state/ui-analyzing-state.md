# Ui Analyzing State

The Ui Analyzing State module provides a reusable live-progress indicator for situations where an agent is actively working but has not produced displayable results yet. It combines a three-row scan animation, a descriptive status label, and chat typing dots in a compact, centered layout.

The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this application through the pinned package version recorded in the repository ecosystem metadata.

## Purpose

Ui Analyzing State communicates that work is currently in progress rather than that content is merely loading. It is intended for feeds, panels, or windows where a user needs reassurance that an agent or process is active while the next result is being prepared.

The component deliberately separates meaning from decoration:

- The caller supplies the meaningful sentence through `label`.
- The component exposes the sentence through an accessible status region.
- The animated rows and typing dots are decorative and hidden from assistive technology.
- The visual treatment uses the shared design-system tokens and live-pulse animation classes.

## Architecture Overview

Ui Analyzing State is a presentation-only component. It does not fetch data, manage a request, subscribe to events, or determine when analysis has completed. The parent owns the lifecycle and renders or removes the component as the underlying operation changes state.

```mermaid
flowchart TD
    Caller["Parent Feature"] --> State["AnalyzingState"]
    State --> Status["Accessible Status Label"]
    State --> Rows["Decorative Scan Rows"]
    State --> Typing["ChatTypingIndicator"]
    State --> Tokens["Shared Design Tokens"]
```

### Component Boundaries

| Component | Responsibility |
| --- | --- |
| `AnalyzingState` | Composes the status region, scan rows, label, and typing indicator. |
| `AnalyzingStateProps` | Defines the public input contract. |
| `ChatTypingIndicator` | Supplies the chat-style animated typing dots. |
| `DOT_SIZE` | Supplies the shared small dot dimensions. |
| `cn` | Merges conditional and caller-provided class names. |
| `LIVE_PULSE_CLASS` | Provides the shared live pulse animation used by dots and row bars. |

The implementation source is [`analyzing-state.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/analyzing-state.tsx) in the OpenFrame frontend core library.

## Public API

### `AnalyzingStateProps`

`AnalyzingStateProps` contains two fields:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `label` | `string` | Yes | Sentence describing the active work. The intended form has no closing punctuation, for example, `Mingo is analyzing your logs`. |
| `className` | `string` | No | Additional class names merged onto the outer status container. |

### `AnalyzingState`

`AnalyzingState` accepts `AnalyzingStateProps` and returns the complete live-progress presentation. It has no callback props, state-management contract, or asynchronous behavior.

A typical usage shape is:

```tsx
<AnalyzingState label="Mingo is analyzing your logs" />
```

A caller can add layout-specific styling without replacing the component’s required layout classes:

```tsx
<AnalyzingState
  label="Mingo is preparing a response"
  className="mx-auto mt-6"
/>
```

## Rendered Structure

The component renders the following conceptual structure:

1. An outer `div` with `role="status"`, full available width, a maximum width of `max-w-sm`, column layout, centered items, and vertical spacing.
2. A decorative grid containing three scan rows.
3. A text row containing the caller’s label and a small `ChatTypingIndicator`.

```mermaid
flowchart LR
    Outer["Status Container"] --> Grid["Three-Row Grid"]
    Grid --> RowOne["Row One"]
    Grid --> RowTwo["Row Two"]
    Grid --> RowThree["Row Three"]
    Outer --> Copy["Label And Typing Dots"]
```

Each scan row contains:

- A small cyan live dot.
- A flexible bar representing the row’s primary text.
- A fixed-width bar representing a secondary text fragment.

The rows use a border, background, rounded corners, horizontal padding, and a consistent gap between their marks. The first, second, and third rows receive progressively lower opacity to create a fading scan trail.

## Animation And Timing

The visual animation is intentionally staged rather than simultaneous:

- The row opacity sequence is `100%`, `60%`, and `30%`.
- Each row starts its pulse `200` milliseconds after the previous row.
- The row dot and both bars in a row share the same delay.
- The component uses `LIVE_PULSE_CLASS`, indicating an active state rather than a skeleton placeholder.
- The typing indicator uses the small size and secondary text color.
- The typing indicator explicitly disables its animation under reduced-motion preferences.

The delay is calculated from the row index:

```text
row 1: 0 milliseconds
row 2: 200 milliseconds
row 3: 400 milliseconds
```

The component does not expose animation timing as a prop. Changes to pulse behavior should be made in the shared library classes or constants so other live-state surfaces remain consistent.

## Accessibility

Accessibility is a primary part of the component contract:

- The outer container uses `role="status"`, allowing assistive technologies to recognize the content as a live status update.
- The caller’s `label` is the semantic message and should be concise and meaningful.
- The scan grid is marked `aria-hidden` because it communicates no additional information.
- The typing dots are marked `aria-hidden` because the label already communicates that work is active.
- The component uses a `div` for the label row so the block-level typing indicator can be composed without relying on paragraph semantics.

Callers should not put essential information only in `className` or in the animated rows. If the operation has an error, completion message, or actionable result, the parent should replace this state with a semantic result or error presentation.

## State Lifecycle

Ui Analyzing State represents one transient state in a parent-owned lifecycle.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Analyzing: operation starts
    Analyzing --> Complete: result available
    Analyzing --> Failed: operation fails
    Complete --> [*]
    Failed --> [*]
```

The component itself does not transition between these states. A feature should mount it when analysis begins and unmount it, or render a different view, when the operation reaches `Complete` or `Failed`.

## Layout And Styling Contract

The base layout is designed to work inside a narrow panel or centered content area:

- `w-full` allows the component to fill its parent’s available width.
- `max-w-sm` prevents the indicator from becoming visually oversized.
- `flex-col items-center` centers the visual and text regions.
- The optional `className` is applied to the outer container, making it suitable for caller-controlled margins and placement.
- The row bars use flexible and fixed-width segments to resemble partially visible content without exposing actual content.
- ODS color tokens provide the cyan live signal, border, background, and secondary text colors.

The component’s visual classes should be treated as part of the shared UI language. Feature code should generally use `className` for placement rather than overriding the row structure or animation classes.

## Integration Guidance

### Choosing The Label

Use a sentence that describes the active operation and identifies the subject when useful:

- `Mingo is analyzing your logs`
- `Mingo is reviewing this device`
- `Mingo is preparing a response`

Avoid labels that imply completion, such as `Analysis complete`, because this component communicates ongoing work. Avoid a label that contains only `Loading`; the component is intended to distinguish active analysis from generic loading.

### Mounting Conditions

Render Ui Analyzing State only while the underlying operation is active. The parent should own request state, cancellation, retry behavior, and result handling. A conceptual integration looks like this:

```tsx
{analysis.status === 'running' ? (
  <AnalyzingState label="Mingo is analyzing your logs" />
) : analysis.status === 'failed' ? (
  <AnalysisError />
) : (
  <AnalysisResult result={analysis.result} />
)}
```

The surrounding feature should ensure that the status does not remain visible after a result or error has become available.

### Placement In A Feed Or Window

The component is suitable for an empty result region, a chat-adjacent panel, or a feed that is waiting for its first meaningful item. Because it has no knowledge of the surrounding scroll container, the caller is responsible for choosing whether it should be centered, padded, or placed below existing content.

## Dependency Relationships

The direct dependencies are small and all are presentation-oriented:

```mermaid
flowchart TD
    Analyzing["AnalyzingState"] --> Sizes["component-sizes: DOT_SIZE"]
    Analyzing --> Classes["utils/cn"]
    Analyzing --> Indicator["ChatTypingIndicator"]
    Analyzing --> Pulse["skeleton-surface: LIVE_PULSE_CLASS"]
```

The component does not depend on API clients, GraphQL data, NATS subscriptions, stores, or feature-specific models. Runtime behavior therefore comes entirely from its props and the shared UI primitives listed above.

## Testing Considerations

Tests for consumers should focus on the parent’s lifecycle decisions and the public contract:

- Verify that the supplied label is rendered while the operation is active.
- Verify that the analyzing state is replaced by the success view when data arrives.
- Verify that the analyzing state is replaced by the error view when the operation fails.
- Verify that caller-provided class names reach the outer container when placement matters.
- Verify that the status role is available to accessibility queries.
- Avoid asserting animation timing through visual snapshots unless animation styles are intentionally part of the test.

The component has no public event handlers or mutable state that require interaction tests.

## Maintenance Notes

When modifying Ui Analyzing State:

1. Preserve the `role="status"` semantics and the decorative `aria-hidden` boundaries.
2. Keep the label as the single source of semantic progress information.
3. Preserve reduced-motion behavior for animated indicators.
4. Prefer shared ODS tokens and live-pulse classes over feature-local colors or animation definitions.
5. Keep row staggering consistent unless the shared live-state design is being revised deliberately.
6. Update the library source and its consuming package version together when the public props or rendering contract changes.

## Summary

Ui Analyzing State is a small, reusable live-state surface from `@flamingo-stack/openframe-frontend-core`. `AnalyzingState` provides an accessible status message while using three progressively faded, staggered scan rows and chat typing dots to show that an agent is actively working. It is intentionally stateless, data-source agnostic, and controlled entirely by the parent feature’s operation lifecycle.

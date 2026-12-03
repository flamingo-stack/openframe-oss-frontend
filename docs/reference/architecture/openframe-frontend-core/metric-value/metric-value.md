# Metric Value

The Metric Value module provides a compact presentation component for a short metric and its descriptive label. It renders the metric as the primary value and the label as secondary text, while integrating with the shared loading scope so the value can be replaced by a dimensionally similar skeleton during loading.

The module is implemented by `MetricValue` in the published `@flamingo-stack/openframe-frontend-core` library. The application consumes that library through the pinned package preview `0.0.977`.

## Purpose And Scope

Metric Value is a display-only module. It does not fetch data, calculate metrics, manage state, or define a loading lifecycle. Its responsibilities are to:

- Render a string or numeric value.
- Render a required label beside the value.
- Apply the shared OpenFrame typography and spacing classes.
- Merge an optional caller-provided class name with the component's base layout.
- Render a loading placeholder when the surrounding loading scope is active.
- Keep the label visible while the metric value itself is loading.

The source implementation is [metric-value.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/metric-value.tsx).

## Architecture Overview

Metric Value is a small composition layer over shared frontend-core utilities. The component owns the display contract and layout classes, while the shared loading scope determines whether the normal value or its skeleton is displayed.

```mermaid
flowchart TD
    Consumer["Metric Consumer"] --> MetricValue["MetricValue"]
    MetricValue --> LoadingScope["useLoadingScope"]
    MetricValue --> ClassMerge["cn class merger"]
    MetricValue --> ValueLayout["Metric Value Layout"]
    LoadingScope --> Decision{"Loading Scope Active?"}
    Decision -->|"No"| ValueLayout
    Decision -->|"Yes"| Skeleton["MetricValueSkeleton"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    Skeleton --> Label["Metric Label"]
```

### Component Boundary

`MetricValue` is exported from the library's components area. The OpenFrame OSS Frontend application receives it from the `@flamingo-stack/openframe-frontend-core` dependency rather than implementing the component locally.

The module has one public component and one internal helper:

| Element | Visibility | Responsibility |
| --- | --- | --- |
| `MetricValue` | Public | Selects the loaded or loading presentation and renders the metric. |
| `MetricValueSkeleton` | Internal | Preserves the metric layout with a value skeleton and the supplied label. |

## Public API

### `MetricValue`

`MetricValue` accepts the following props:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `value` | `string \| number` | Yes | The primary metric content. It may be numeric or short text. |
| `label` | `string` | Yes | The secondary descriptor shown after the value. |
| `className` | `string` | No | Additional classes merged onto the outer layout element. |

The component has no event handlers, refs, callbacks, or asynchronous API. It returns a layout element containing the value and a label in the loaded state, or a loading skeleton and the label in the loading state.

### Type And Display Expectations

`value` is intentionally limited to `string` or `number`. This keeps the component suitable for concise dashboard and summary metrics, such as a duration, count, percentage, or short status value. Complex content should be formatted before it is passed to `MetricValue`.

`label` is rendered as supplied. The implementation does not translate, truncate, pluralize, or otherwise transform the label. Callers should provide the final user-facing wording.

## Rendering States

The component has two rendering states controlled by `useLoadingScope()`:

1. **Loaded state**: renders the supplied `value` followed by the supplied `label`.
2. **Loading state**: renders a `TextLineSkeleton` for the value and still renders the supplied `label`.

This state selection is local to rendering. `MetricValue` does not start or stop loading and does not accept a loading prop. A parent or provider must establish the loading scope consumed by `useLoadingScope()`.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    Loaded --> Loading: "Loading scope becomes active"
    Loading --> Loaded: "Loading scope becomes inactive"
    Loaded: "Value and label are rendered"
    Loading: "Value skeleton and label are rendered"
```

## Layout And Styling

The component centralizes its layout in two constants:

- `METRIC_VALUE_CLASS` defines a flex row aligned to the bottom, a small gap between value and label, no wrapping, primary text color, and the `text-h4` value scale.
- `METRIC_LABEL_CLASS` defines secondary text color and the `text-h6` label scale.

The same `METRIC_VALUE_CLASS` is used by both the loaded and loading branches. This is the key visual stability property: replacing the value with a skeleton does not change the surrounding alignment, typography step, or whitespace behavior.

The value skeleton uses `TextLineSkeleton` with `type="h4"` and `className="w-10"`. The label remains a normal span using `METRIC_LABEL_CLASS`, so the loading presentation communicates the metric's meaning while the value is unavailable.

```mermaid
flowchart LR
    Value["Loaded Value"] -->|"Uses text-h4"| Layout["Shared Metric Layout"]
    SkeletonValue["TextLineSkeleton type h4"] -->|"Uses matching value step"| Layout
    LabelNode["Label text-h6"] --> Layout
    Layout --> Stable["Stable Width And Alignment"]
```

### Class Name Extension

When `className` is provided, the component passes the base layout class and the caller class to `cn`. This allows a consuming view to add layout or presentation overrides without replacing the component's required base classes.

The additional class is applied to the outer element in both loaded and loading states. This keeps caller-level layout behavior consistent while data is being fetched.

## Data And Control Flow

Metric Value does not own data retrieval. Its data flow begins with a caller-provided value and label. The only runtime decision made by the component is whether the shared loading scope is active.

```mermaid
sequenceDiagram
    participant Consumer as "Consumer"
    participant Metric as "MetricValue"
    participant Scope as "Loading Scope"
    participant Skeleton as "TextLineSkeleton"
    Consumer->>Metric: "Pass value, label, and optional className"
    Metric->>Scope: "Read useLoadingScope()"
    alt Loading scope is inactive
        Scope-->>Metric: "false"
        Metric-->>Consumer: "Render value and label"
    else Loading scope is active
        Scope-->>Metric: "true"
        Metric->>Skeleton: "Render h4 value placeholder"
        Metric-->>Consumer: "Render skeleton and label"
    end
```

## Dependency Relationships

The module has three direct implementation dependencies:

| Dependency | Role in Metric Value |
| --- | --- |
| `cn` from the shared utility layer | Merges the required layout classes with the optional `className`. |
| `TextLineSkeleton` from the unified skeleton components | Represents the metric value while the loading scope is active. |
| `useLoadingScope` from the loading-scope UI utilities | Supplies the loading-state decision. |

```mermaid
flowchart TD
    MetricModule["Metric Value Module"] --> ClassUtility["cn"]
    MetricModule --> LoadingHook["useLoadingScope"]
    MetricModule --> SkeletonComponent["TextLineSkeleton"]
    ClassUtility --> SharedUtilities["Frontend-Core Shared Utilities"]
    LoadingHook --> LoadingInfrastructure["Frontend-Core Loading Infrastructure"]
    SkeletonComponent --> LoadingInfrastructure
```

These dependencies are presentation and infrastructure utilities. There is no direct dependency on a network client, GraphQL operation, store, router, authentication provider, or domain-specific metric type in the supplied implementation.

## Typical Integration Pattern

A consuming component should prepare the metric value and label, then render `MetricValue` within the loading-scope arrangement used by the surrounding page.

```tsx
import { MetricValue } from '@flamingo-stack/openframe-frontend-core';

export function GenerationTimeMetric({ seconds }: { seconds: number }) {
  return <MetricValue value={`${seconds}s`} label="Generation Time" />;
}
```

The example formats the value before rendering. This is appropriate when the display requires a unit or other concise presentation. The component itself remains responsible only for arranging the resulting value and label.

## Loading Integration Guidance

Because the component reads loading state from `useLoadingScope()`, loading behavior is configured outside the component. A page that uses a loading scope can render the same `MetricValue` invocation before and after data becomes available:

- Before the scope settles, the value area is represented by a fixed-width skeleton.
- The label remains present, preserving context for the user.
- After the scope settles, the supplied value replaces the skeleton.
- The outer layout and caller-provided classes remain unchanged between states.

The implementation does not define how a loading scope is created, nested, announced, or completed. Those behaviors belong to the shared loading-scope infrastructure.

## Accessibility And User Experience

The implementation uses a semantic inline span for the label and a layout container for the metric row. It does not add an explicit ARIA role, live-region behavior, tooltip, or accessible name. If a metric needs additional context for assistive technology, the surrounding page should provide that context rather than assuming Metric Value creates it.

Keeping the label visible during loading is especially useful for orientation: users can identify which metric is pending even when the value is temporarily unavailable. The `whitespace-nowrap` layout class also prevents the value-label pair from breaking across lines, which is useful in compact cards and dashboard summaries.

## Failure Modes And Boundaries

Metric Value is intentionally not a validation or formatting layer. The following behaviors are outside its contract:

- Fetching or refreshing the metric.
- Handling errors or empty responses.
- Formatting currencies, dates, durations, or percentages.
- Translating labels.
- Truncating long values or labels.
- Choosing colors based on metric thresholds.
- Displaying trends, deltas, or supporting explanations.

If a value is unavailable because of an error, the caller should decide whether to render an error state, an alternate value, or no metric. If a metric needs trend visualization or richer context, it should be composed with the appropriate higher-level UI rather than extending this component's narrow contract implicitly.

## Testing Considerations

Tests for a consumer or a future change to the library should cover the observable contract:

- A numeric value is rendered alongside its label.
- A short textual value is rendered without requiring numeric conversion.
- The optional `className` is present on the outer layout element.
- An inactive loading scope renders the value.
- An active loading scope renders a value skeleton and preserves the label.
- The loaded and loading branches retain the shared layout classes.

The supplied module tree identifies `MetricValue` as the only core component for this module. No module-specific test component or application caller was supplied, so broader integration behavior should be verified in the consuming page or in the shared loading-scope test suite.

## Maintenance Notes

When modifying Metric Value, preserve the following invariants unless the public contract is intentionally changed:

1. Keep the loaded and loading branches on the same base layout class.
2. Keep the label visible in both states.
3. Keep loading-state selection delegated to `useLoadingScope()` rather than adding a competing loading prop without a migration plan.
4. Keep `value` suitable for concise string and numeric content.
5. Keep caller-provided classes effective in both states.
6. Update the source library documentation and compatibility expectations if the component's props or export location changes.

## Source And Ownership

- **Implementation library:** `@flamingo-stack/openframe-frontend-core`
- **Implementation symbol:** `openframe-oss-lib.openframe-frontend-core.src.components.metric-value::MetricValue`
- **Source file:** [`metric-value.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/metric-value.tsx)
- **Consumed by:** OpenFrame OSS Frontend applications through the pinned package preview `0.0.977`

# Progress Bar Ui

The Progress Bar Ui module provides a responsive, segmented progress indicator for OpenFrame interfaces. It renders a row of fixed-width segments, chooses a fill colour from the current value and configured thresholds, and preserves the bar's layout while the value is loading.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications in this repository through that shared frontend library. The documented source is [`progress-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/progress-bar.tsx).

## Purpose and Scope

Progress Bar Ui is intended for values that can be represented as a percentage from zero to one hundred, including resource usage, health, completion, and count-based progress. Its visual model has three parts:

- A responsive container whose height and segment width change at the content `md` breakpoint.
- Filled segments representing the clamped progress value.
- Empty segments representing the remaining capacity, optionally with a dimmed track zone.

The component does not fetch data, calculate a percentage from a numerator and denominator, or manage a request lifecycle. The host supplies `progress` and may supply `loading` or participate in a loading scope.

## Architecture Overview

Progress Bar Ui is a small presentation component assembled from shared frontend primitives. The component owns segment measurement and colour selection, while shared hooks and the skeleton component provide responsive and loading behaviour.

```mermaid
flowchart TD
    Host["Host View"] --> ProgressBar["ProgressBar"]
    ProgressBar --> LoadingScope["useLoadingScope"]
    ProgressBar --> Breakpoint["useContentMdUp"]
    ProgressBar --> ResizeObserver["ResizeObserver"]
    ProgressBar --> Skeleton["UnifiedSkeleton"]
    ProgressBar --> Segments["Segment Row"]
    LoadingScope --> LoadingDecision["Loading Decision"]
    Breakpoint --> WidthDecision["Responsive Width Decision"]
    ResizeObserver --> SegmentCount["Segment Count"]
    LoadingDecision --> Skeleton
    LoadingDecision --> Segments
    WidthDecision --> Segments
    SegmentCount --> Segments
```

### Runtime Dependencies

| Dependency | Role in Progress Bar Ui |
| --- | --- |
| `useContentMdUp` | Selects desktop or mobile segment width and supports the content-width breakpoint rather than relying only on the viewport. |
| `cn` | Combines the base bar classes with the skeleton's rounded styling. |
| `UnifiedSkeleton` | Displays a loading placeholder with the same responsive box dimensions as the completed bar. |
| `useLoadingScope` | Allows a surrounding loading scope to switch the bar into its skeleton state without each host passing a separate flag. |
| `ResizeObserver` | Recalculates how many segments fit when the container width changes. |
| OpenFrame Design System tokens | Supplies semantic success, warning, error, secondary-text, and surface colours through CSS custom properties. |

## Component Contract

The module exposes one core component: `ProgressBar`.

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `progress` | `number` | Required | Percentage value. Finite values are clamped to the inclusive range `0`–`100`; non-finite values render as zero. |
| `warningThreshold` | `number` | `75` | Threshold at which normal or inverted threshold colouring enters the warning state. |
| `criticalThreshold` | `number` | `90` | Threshold at which threshold colouring enters the critical or success state, depending on `inverted`. |
| `segmentWidth` | `number` | `3.43` | Desktop segment width in pixels. |
| `mobileSegmentWidth` | `number` | `5` | Mobile segment width in pixels. |
| `segmentGap` | `number` | `2` | Gap between adjacent segments in pixels. |
| `height` | `number` | `24` | Desktop bar height in pixels. |
| `mobileHeight` | `number` | `8` | Mobile bar height in pixels. |
| `inverted` | `boolean` | `false` | Reverses the health interpretation: high values become good and low values become bad. |
| `tone` | `'threshold' \| 'neutral'` | `'threshold'` | Uses threshold colours or a constant secondary-text fill colour. |
| `fillColor` | `string` | Not set | CSS colour value that overrides `tone`, `inverted`, and thresholds for filled segments. |
| `trackColor` | `string` | `var(--color-bg-surface-active)` | Colour of ordinary empty segments. |
| `dimTrackFrom` | `number` | Not set | Percentage at which empty segments switch to `dimTrackColor`. |
| `dimTrackColor` | `string` | `var(--color-bg-surface-active)` | Colour for empty segments at or after `dimTrackFrom`. |
| `loading` | `boolean` | `false` | Explicitly requests the skeleton state. Loading scope state also enables the skeleton. |

The exported `PROGRESS_BAR_HEIGHT` constant defines the default dimensions as `mobile: 8` and `desktop: 24`. The desktop and mobile values are applied through CSS custom properties and the `content-md` class variant.

## Rendering Model

The component renders one of two mutually exclusive shapes:

1. **Loading state**: one `UnifiedSkeleton` with the responsive bar box dimensions.
2. **Ready state**: a flex container containing one child element per calculated segment.

The loading state is selected when either `useLoadingScope()` returns a truthy value or the `loading` prop is truthy. This is intentionally a single switch: the skeleton and the final bar occupy the same responsive box, reducing layout movement while the value is being read.

```mermaid
flowchart TD
    Input["ProgressBar Props"] --> Scope["Read Loading Scope"]
    Scope --> LoadingCheck{{"Loading Active?"}}
    LoadingCheck -->|"Yes"| SkeletonView["Render UnifiedSkeleton"]
    LoadingCheck -->|"No"| Responsive["Select Responsive Segment Width"]
    Responsive --> Measure["Measure Container Width"]
    Measure --> Count["Calculate Segment Count"]
    Count --> Clamp["Clamp Progress"]
    Clamp --> Fill["Calculate Filled Segment Count"]
    Fill --> Colour["Select Segment Colours"]
    Colour --> BarView["Render Segmented Bar"]
```

## Responsive Layout

The bar switches at the content `md` breakpoint, as reported by `useContentMdUp`:

- At or above the breakpoint, `segmentWidth` and `height` are used.
- Below the breakpoint, `mobileSegmentWidth` and `mobileHeight` are used.
- If the breakpoint hook has not yet produced a value, the component treats the layout as desktop by using `useContentMdUp() ?? true`.

The shared `PROGRESS_BAR_BOX_CLASS` gives the loading skeleton and completed bar the same width and responsive height. The component also sets these CSS custom properties inline:

- `--progress-bar-height`
- `--progress-bar-height-mobile`

This means a custom desktop height does not change the mobile height, and vice versa.

## Segment Measurement Algorithm

The component observes the rendered container with `ResizeObserver`. Whenever the container is resized, it computes the number of complete segments that fit:

```text
segmentCount = floor((containerWidth + segmentGap) / (segmentWidth + segmentGap))
```

The added gap is deliberate. A row of `N` segments has `N - 1` gaps, not `N` gaps. Adding one gap before division prevents the calculation from dropping the final segment because of an imaginary trailing gap.

The observer is recreated when the effective segment width, gap, or loading state changes. The loading dependency matters because the skeleton is replaced by the measured bar when loading ends; the component then measures the newly mounted bar box. The observer is disconnected during cleanup.

```mermaid
flowchart LR
    Box["Container Width"] --> Formula["Add One Gap"]
    Gap["Segment Gap"] --> Formula
    Width["Effective Segment Width"] --> Formula
    Formula --> Floor["Floor Division"]
    Floor --> Count["Segment Count"]
    Count --> Render["Render Fixed-Width Segments"]
```

## Progress and Fill Calculation

The input value is normalized before rendering:

- A finite value below zero becomes `0`.
- A finite value above one hundred becomes `100`.
- `NaN`, positive infinity, and negative infinity become `0`.

The number of filled segments is then calculated with nearest-integer rounding:

```text
filledCount = round((safeProgress / 100) * segmentCount)
```

Each segment is filled when its zero-based index is less than `filledCount`. Consequently, a zero value has no filled segments and a value of one hundred fills every available segment. The visual resolution depends on the number of segments that fit in the container, so two containers can show slightly different segment boundaries for the same percentage.

## Colour Resolution

Filled segment colour is resolved in this order:

1. `fillColor`, when provided.
2. Secondary text colour when `tone` is `neutral`.
3. Threshold logic when `tone` is `threshold`.

For the default, non-inverted interpretation, a lower value is healthy and a higher value indicates increasing usage or risk:

| Condition | Colour token |
| --- | --- |
| `progress >= criticalThreshold` | `var(--color-error)` |
| `progress >= warningThreshold` | `var(--color-warning)` |
| Otherwise | `var(--color-success)` |

When `inverted` is true, a higher value is healthy, such as battery health:

| Condition | Colour token |
| --- | --- |
| `progress >= criticalThreshold` | `var(--color-success)` |
| `progress >= warningThreshold` | `var(--color-warning)` |
| Otherwise | `var(--color-error)` |

Threshold comparisons use the original `progress` prop. Segment filling uses the clamped `safeProgress`. In normal usage these produce the same state, but hosts should provide values in the documented range so the colour meaning and displayed fill remain aligned.

## Track Zones

Unfilled segments normally use `trackColor`. If `dimTrackFrom` is supplied, the component converts that percentage to a segment index:

```text
dimFromIndex = round((dimTrackFrom / 100) * segmentCount)
```

For an unfilled segment at or after that index, `dimTrackColor` is used instead. Filled segments always retain the selected fill colour, even if their index falls inside the dimmed zone. This makes the dimming feature suitable for marking a future capacity zone without muting progress that has already been achieved.

If `dimTrackFrom` is omitted, its effective index is `segmentCount`, so no empty segment enters the dimmed zone. Both track colours default to `var(--color-bg-surface-active)`.

## State and Interaction Flow

Progress Bar Ui is display-only. It has no event handlers, internal request state, or user interaction. State changes originate from its host, a loading scope, or the browser's resize notifications.

```mermaid
sequenceDiagram
    participant Host as Host View
    participant Bar as ProgressBar
    participant Scope as Loading Scope
    participant Browser as Browser Layout

    Host->>Bar: Provide progress and options
    Bar->>Scope: Read loading state
    Scope-->>Bar: Loading or ready
    alt Loading
        Bar-->>Host: Render responsive skeleton box
    else Ready
        Bar->>Browser: Observe container size
        Browser-->>Bar: Report width
        Bar-->>Host: Render measured segment row
        Browser-->>Bar: Report later resize
        Bar-->>Host: Re-render with new segment count
    end
```

## Usage Guidance

### Health and Usage Readings

Use the default `threshold` tone for values whose colour communicates a health or risk interpretation. For disk usage, the default non-inverted behaviour makes low usage green and high usage red. For a metric where high is healthy, set `inverted` to true.

### Completion and Count Progress

Use `tone="neutral"` when the value represents completion or a count rather than health. This prevents a partial count from being interpreted as an error merely because it is below a warning threshold.

### Host-Owned Branding

Use `fillColor` when the host has a specific colour policy. It takes precedence over both threshold logic and neutral tone. Pass a CSS colour expression such as a design token rather than hard-coding a palette value when the surrounding surface supports theme changes.

### Loading Behaviour

Use `loading` when the host knows that the percentage is not ready. Use a loading scope when the bar is part of a larger page or panel loading transition. Do not render a separate placeholder around the component: Progress Bar Ui already preserves the final bar's responsive box dimensions.

## Accessibility and Semantics

The supplied implementation renders a visual `div` container and child `div` segments. It does not add a progress role, accessible name, value attributes, or text alternative itself. A host that needs the value exposed to assistive technology should provide an adjacent accessible description or wrap the component in an appropriate semantic progress pattern at the integration boundary.

Because the component is visual-only, hosts should also avoid relying on colour alone to communicate a critical state. Pair the bar with a textual value, status label, or other non-colour cue when the distinction is operationally important.

## Performance and Lifecycle Considerations

- Segment children are generated from the measured width, so a wider container creates more DOM nodes.
- `ResizeObserver` limits recalculation to actual container-size changes rather than polling.
- The observer is disconnected on effect cleanup, preventing it from retaining an unmounted container.
- Changing the effective segment width, gap, or loading state causes the measurement effect to be recreated.
- The component has no network activity and no timer-driven animation.

## Integration Boundaries

Progress Bar Ui belongs to the shared `openframe-frontend-core` component library rather than defining application-specific data fetching or domain calculations. The consuming application is responsible for:

- Converting domain data into a percentage.
- Choosing whether high or low values are healthy.
- Selecting thresholds appropriate to the metric.
- Deciding when the value is unavailable and enabling loading state.
- Providing accessible context for the displayed value.

The shared library is consumed at the pinned preview package version recorded for this application: `@flamingo-stack/openframe-frontend-core@0.0.1124`. The component source itself is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/progress-bar.tsx).

## Testing and Verification Checklist

When changing or integrating Progress Bar Ui, verify the following behaviours:

1. Zero, intermediate, and one-hundred values render the expected number of filled segments.
2. Negative, over-range, `NaN`, and infinite values do not produce a broken layout.
3. Default threshold colours match the normal interpretation.
4. `inverted` reverses the success and error meaning without changing segment fill calculation.
5. `neutral` and `fillColor` take precedence as documented.
6. `dimTrackFrom` affects only empty segments at or after its calculated index.
7. The skeleton uses the same mobile and desktop box heights as the finished bar.
8. Resizing the container recalculates the segment count and does not leave a stale observer.
9. Narrow and wide content containers use the intended mobile and desktop segment widths.
10. The host supplies non-colour context where the progress state is important to users.

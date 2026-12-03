# Ui Progress Bar

The Ui Progress Bar module provides a responsive, segmented progress indicator for the OpenFrame frontend. It is implemented by the `ProgressBar` component in the OpenFrame Frontend Core library and is consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The component supports threshold-based health readings, neutral progress counts, fixed host-defined colours, responsive segment sizing, dimmed track zones, and loading-scope-aware skeleton rendering.

## Module Purpose

The Ui Progress Bar module turns a numeric value from 0 to 100 into a row of rounded segments. Filled segments communicate the current value, while unfilled segments communicate the remaining capacity or progress. The component is designed for values that may arrive asynchronously and for layouts whose content width changes after rendering.

Typical uses include:

- Disk, memory, or capacity usage, where higher values become warning or critical states.
- Battery or health readings, where higher values are better than lower values.
- Neutral completion counts, where colour should not imply health.
- Upload or processing progress, where a host supplies a fixed fill colour.
- Memory or context visualisations, where a portion of the empty track needs a distinct colour.

## Architecture Overview

The component is a presentation boundary. It receives a numeric value and visual policy from its host, determines the available segment count from the rendered width, and renders either a skeleton or the segmented bar.

```mermaid
flowchart LR
    Host["Feature or Page Host"] --> Progress["ProgressBar"]
    Progress --> Breakpoint["Content Breakpoint Hook"]
    Progress --> Loading["Loading Scope"]
    Progress --> Resize["ResizeObserver"]
    Progress --> Skeleton["Unified Skeleton"]
    Progress --> Segments["Rendered Segments"]
    Breakpoint --> Responsive["Responsive Width and Height"]
    Resize --> Count["Segment Count"]
    Count --> Segments
    Loading --> Skeleton
```

The implementation belongs to the OpenFrame OSS Library rather than this application repository. The verified source is [progress-bar.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/progress-bar.tsx).

## Component Inventory

| Component | Responsibility |
| --- | --- |
| `ProgressBar` | Selects responsive dimensions, resolves loading state, calculates segments, assigns colours, and renders the bar. |
| `ProgressBarSkeleton` | Renders a full-width loading placeholder at the bar height. It is internal to the module. |
| `useContentMdUp` | Reports whether the content viewport is at or above the content `md` step. |
| `useLoadingScope` | Supplies page or region loading state through context. |
| `UnifiedSkeleton` | Supplies the shared skeleton surface used while the value is unavailable. |
| `cn` | Merges conditional class names using `clsx` and Tailwind merge semantics. |
| `ResizeObserver` | Recomputes the number of segments when the bar's rendered width changes. |

## Public API

`ProgressBar` accepts the following properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `progress` | `number` | Required | Numeric value interpreted as a percentage. Non-finite values become zero, and finite values are clamped to 0 through 100. |
| `warningThreshold` | `number` | `75` | Threshold at which the warning colour begins. |
| `criticalThreshold` | `number` | `90` | Threshold at which the critical colour begins. |
| `segmentWidth` | `number` | `3.43` | Desktop segment width in pixels. |
| `mobileSegmentWidth` | `number` | `5` | Mobile segment width in pixels. |
| `segmentGap` | `number` | `2` | Gap between adjacent segments in pixels. |
| `height` | `number` | `24` | Desktop segment height in pixels. |
| `mobileHeight` | `number` | `8` | Mobile segment height in pixels. |
| `inverted` | `boolean` | `false` | Reverses threshold semantics so high values are good and low values are bad. |
| `tone` | `'threshold' \| 'neutral'` | `'threshold'` | Uses threshold colours or a single secondary-text colour. |
| `fillColor` | `string` | Not set | CSS colour for filled segments. Overrides `tone`, threshold logic, and `inverted`. |
| `trackColor` | `string` | `var(--color-bg-surface-active)` | Colour for empty segments before any dimmed track zone. |
| `dimTrackFrom` | `number` | Not set | Percentage from which empty segments use `dimTrackColor`. |
| `dimTrackColor` | `string` | `var(--color-bg-surface-active)` | Colour for empty segments at or beyond `dimTrackFrom`. |
| `loading` | `boolean` | `false` | Explicitly requests the skeleton state. Loading scope state also activates the skeleton. |

The component also defines `PROGRESS_BAR_HEIGHT` with the standard heights `{ mobile: 8, desktop: 24 }`. The standard dimensions are applied through the responsive class `h-2 content-md:h-6` when the caller does not override either height.

## Rendering Lifecycle

The bar has two mutually exclusive render paths. Loading is resolved first, before segment measurement or colour calculation is used for the visible bar.

```mermaid
flowchart TD
    Start["Render ProgressBar"] --> Scope["Read Loading Scope"]
    Scope --> LoadingCheck{"Loading?"}
    LoadingCheck -->|"Yes"| Skeleton["Render ProgressBar Skeleton"]
    LoadingCheck -->|"No"| Breakpoint["Resolve Content Breakpoint"]
    Breakpoint --> Dimensions["Choose Width and Height"]
    Dimensions --> Observe["Observe Container Width"]
    Observe --> Count["Calculate Segment Count"]
    Count --> Clamp["Clamp Progress to 0–100"]
    Clamp --> Fill["Calculate Filled Segment Count"]
    Fill --> Colour["Resolve Segment Colours"]
    Colour --> Output["Render Segmented Bar"]
```

### Loading State

Loading is true when either `useLoadingScope()` returns true or the `loading` property is truthy. In that state, the component returns `ProgressBarSkeleton` immediately. The skeleton is full width, rounded, and uses the same standard responsive height class as the default bar.

This early return prevents the component from displaying stale or partially measured segments while a host is reading a value. When loading ends, the bar mounts its measurement container and counts its segments.

### Responsive Dimensions

`useContentMdUp()` determines the content breakpoint rather than using the browser viewport directly. At the mobile breakpoint, the component uses `mobileSegmentWidth` and `mobileHeight`. At `md` and above, it uses `segmentWidth` and `height`.

If the breakpoint is not yet available, the hook returns `undefined` and the component falls back to desktop dimensions by using `useContentMdUp() ?? true`. This provides a stable first render while breakpoint information is being resolved.

## Segment Calculation

The bar observes its own container with `ResizeObserver`. For a container width `W`, segment width `S`, and gap `G`, the count is calculated as:

```text
segmentCount = floor((W + G) / (S + G))
```

The extra gap added to the numerator accounts for the fact that `N` segments have `N - 1` gaps. Without that adjustment, the calculation would reserve a phantom trailing gap and could omit the final segment.

The observer is recreated when effective segment width, segment gap, or loading state changes. It is disconnected during cleanup to avoid observing an unmounted container.

Filled segments are calculated independently from the number of segments:

```text
filledCount = round((safeProgress / 100) * segmentCount)
```

This means the visual resolution adapts to the available width while the semantic value remains a percentage.

## Value Safety

The component protects the visual output from invalid upstream totals and out-of-range values:

- A non-finite value such as `NaN` becomes `0`.
- Negative values become `0`.
- Values above `100` become `100`.
- A zero or invalid upstream total therefore produces an empty, valid bar rather than broken layout or invalid CSS.

The original `progress` value is not mutated. A local `safeProgress` value is used for fill calculation.

## Colour Resolution

The colour of each filled segment is resolved by the following precedence:

1. `fillColor`, when provided.
2. Neutral tone, which uses `var(--color-text-secondary)`.
3. Threshold tone with normal or inverted semantics.

In normal threshold mode, lower values are good and higher values are bad:

| Condition | Colour |
| --- | --- |
| `progress < warningThreshold` | `var(--color-success)` |
| `warningThreshold <= progress < criticalThreshold` | `var(--color-warning)` |
| `progress >= criticalThreshold` | `var(--color-error)` |

In inverted threshold mode, higher values are good and lower values are bad:

| Condition | Colour |
| --- | --- |
| `progress >= criticalThreshold` | `var(--color-success)` |
| `warningThreshold <= progress < criticalThreshold` | `var(--color-warning)` |
| `progress < warningThreshold` | `var(--color-error)` |

The thresholds are compared with the original numeric `progress` value. The implementation clamps the value for segment filling, but threshold configuration should still be supplied in the same percentage domain as the displayed reading.

## Track Zones

Empty segments normally use `trackColor`. When `dimTrackFrom` is supplied, the component converts that percentage to a segment index:

```text
dimFromIndex = round((dimTrackFrom / 100) * segmentCount)
```

For each segment, filled segments always retain the resolved fill colour. Empty segments at or beyond `dimFromIndex` use `dimTrackColor`; earlier empty segments use `trackColor`. This allows a host to mark a region of the remaining track without changing the meaning of the filled value.

For example, a host can use a dimmed zone to show where context compaction begins while retaining the same filled usage colour.

```mermaid
flowchart LR
    Input["Progress and Colour Policy"] --> Filled{"Segment Before Filled Count?"}
    Filled -->|"Yes"| FillColour["Resolved Fill Colour"]
    Filled -->|"No"| Dimmed{"At or Beyond Dim Track Index?"}
    Dimmed -->|"Yes"| DimColour["Dim Track Colour"]
    Dimmed -->|"No"| TrackColour["Track Colour"]
```

## Dependency Relationships

The Ui Progress Bar module is a small leaf component with two kinds of dependencies:

- **Application-independent UI infrastructure:** the loading scope, unified skeleton, class-name composition, and breakpoint hook are shared by the OpenFrame Frontend Core library.
- **Browser layout infrastructure:** `ResizeObserver` supplies the rendered width needed to determine segment count.

```mermaid
flowchart TD
    Progress["ProgressBar"] --> Breakpoint["useContentMdUp"]
    Breakpoint --> Content["Content Breakpoint State"]
    Progress --> Scope["useLoadingScope"]
    Scope --> Context["Loading Scope Context"]
    Progress --> Classes["cn"]
    Classes --> Styling["Merged Utility Classes"]
    Progress --> Skeleton["UnifiedSkeleton"]
    Skeleton --> LoadingSurface["Shared Loading Surface"]
    Progress --> Observer["ResizeObserver"]
    Observer --> Layout["Container Width"]
```

The repository consumes the component through the pinned preview artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The component's implementation and its direct library dependencies therefore follow the library release or preview artifact used by the application.

## Integration Guidance

### Health-Oriented Usage

Use the default threshold tone for readings where the value represents risk or consumption. Disk usage is a normal example: low usage is successful, moderate usage is a warning, and high usage is critical.

Use `inverted` when the value represents remaining health or capacity. Battery health is an example: a high value should be green and a low value should be red.

### Neutral Progress Usage

Use `tone="neutral"` when colour should not classify the value as healthy or unhealthy. This is appropriate for sign-off counts, completion counts, or other progress indicators where a partial value is expected and not an error.

### Host-Defined Colour Usage

Use `fillColor` when the host owns the visual meaning of the bar. The value is treated as a CSS colour string and is applied directly to filled segments. Supplying `fillColor` takes precedence over both `tone` and threshold settings.

### Responsive Usage

The component should normally be placed in a container with a meaningful width. Because the segment count is based on the container rather than a fixed number, it works in cards, table cells, drawers, and responsive page regions. Custom dimensions should be supplied together when a host needs a nonstandard mobile and desktop presentation.

### Loading Usage

Use the `loading` property when loading is local to the value. Use a loading scope when the bar is part of a larger page or region transition. Both mechanisms intentionally produce the same skeleton path.

## Accessibility and Semantics

The implementation renders a visual `div` container and visual segment `div` elements. It does not add a progress role, accessible name, percentage text, or status announcement itself. Hosts that expose the value to assistive technology should provide the surrounding semantic label and, where appropriate, an accessible progress representation outside or around the visual bar.

The component does not animate segment changes. This avoids introducing motion requirements into a low-level visual primitive and leaves any transition behaviour to the host if needed.

## Operational Considerations

- `ResizeObserver` must be available in the browser environment. Test environments that do not provide it should mock it when rendering the component.
- The bar measures after mounting, so the initial non-loading render can contain zero segments until the observer callback runs.
- Changing the breakpoint or segment gap causes the segment count to be recalculated.
- Custom CSS colours should be valid CSS colour values, including design-token variables such as `var(--ods-accent)`.
- Thresholds should be configured consistently in percentage units from 0 through 100.
- Filled segments take precedence over dimmed track colours, so a dimmed zone never recolours already-filled segments.

## Summary

The Ui Progress Bar module combines responsive layout measurement, safe percentage handling, configurable threshold semantics, and shared loading infrastructure in one focused component. Its principal design decision is to derive segment count from the rendered container width, allowing the same progress value to remain legible across content breakpoints and host layouts. The component is supplied by OpenFrame Frontend Core and is available to this repository through its pinned frontend-core dependency.

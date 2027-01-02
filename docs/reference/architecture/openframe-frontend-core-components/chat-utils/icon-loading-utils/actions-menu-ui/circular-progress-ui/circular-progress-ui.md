# Circular Progress Ui

The Circular Progress Ui module provides a reusable React client component for displaying a numeric value as a circular SVG progress ring. It is implemented in the OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The component supports semantic variants, custom ring and track colors, configurable dimensions, optional center labels, and two overflow policies. It is presentation-only: callers provide the numeric value and visual configuration, while the component performs normalization, SVG geometry calculations, and rendering.

## Module Ownership and Source

- **Owning library:** OpenFrame OSS Library
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Source file:** [`circular-progress.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/circular-progress.tsx)
- **Core component:** `CircularProgress`

The source file is maintained in the library repository rather than in the local application repository. Changes to the component should therefore be made and reviewed in the OpenFrame OSS Library, then consumed through the pinned frontend-core artifact.

## Purpose and Responsibilities

Circular Progress Ui has one focused responsibility: translate a percentage-like number into a compact, accessible-to-the-host visual indicator composed of an SVG track, an SVG progress ring, and an optional centered text label.

The component is responsible for:

- Preventing negative values from producing negative progress geometry.
- Applying either clamped or wrapped overflow behavior.
- Calculating the ring radius, circumference, and dash offset.
- Selecting progress and track colors from a semantic variant.
- Allowing host applications to override both ring colors explicitly.
- Rendering a stable square layout based on the requested size.
- Animating changes to the progress ring through a CSS transition.

The component does not fetch data, manage progress state, validate business-specific limits, or determine which semantic variant should be used. Those decisions belong to the consuming feature.

## Architecture Overview

Circular Progress Ui sits at the presentation boundary between an application feature and the OpenFrame Frontend Core design system. The application supplies props, the component normalizes the value and resolves colors, and the browser renders the resulting SVG and label.

```mermaid
flowchart LR
    Feature["Application Feature"] -->|"percentage and display options"| Component["CircularProgress"]
    Component --> Normalize["Value Normalization"]
    Component --> Colors["Variant or Explicit Colors"]
    Normalize --> Geometry["SVG Ring Geometry"]
    Colors --> Geometry
    Geometry --> Render["SVG Track, Ring, and Label"]
    Render --> Browser["Browser UI"]
```

### Runtime Dependencies

The module has a deliberately small runtime dependency surface:

1. `cn` from the frontend-core utility layer combines the component's base class with an optional `className`.
2. React renders the client component and its SVG elements.
3. CSS custom properties provide the default semantic colors for success, warning, error, info, and accent variants.
4. The browser's SVG implementation renders the circular track and progress stroke.

No NATS, network, persistence, or domain-service dependency is involved in rendering this component. The repository's broader frontend runtime may use those systems elsewhere, but they are outside this module's execution path.

## Component Contract

`CircularProgress` accepts the following props. The props interface is defined alongside the component in the source file.

| Prop | Type | Default | Description |
|---|---|---:|---|
| `percentage` | `number` | Required | Numeric value represented by the ring. Negative values are treated as zero. |
| `variant` | `'success' \| 'warning' \| 'error' \| 'info' \| 'accent'` | `'success'` | Selects the default progress and track colors. |
| `size` | `number` | `56` | Width and height of the square component in pixels. |
| `strokeWidth` | `number` | `10` | Width of both SVG circles in pixels. |
| `showLabel` | `boolean` | `true` | Controls whether the centered numeric label is rendered. |
| `labelFormat` | `'percent' \| 'value'` | `'percent'` | Adds `%` after the rounded label when set to `'percent'`. |
| `overflow` | `'clamp' \| 'wrap'` | `'clamp'` | Controls how values greater than 100 are represented. |
| `color` | `string` | Variant color | Explicit CSS color for the progress ring. |
| `trackColor` | `string` | Variant track color | Explicit CSS color for the background track. |
| `className` | `string` | None | Additional class names applied to the outer container. |

### Semantic Variants

The default color mapping is defined by the component and uses CSS custom properties where the design system provides them:

| Variant | Progress color | Track color | Typical meaning |
|---|---|---|---|
| `success` | `var(--color-success)` | `var(--color-success-secondary)` | Healthy, complete, or successful state |
| `warning` | `var(--color-warning)` | `var(--color-warning-secondary)` | Approaching a limit or requiring attention |
| `error` | `var(--color-error)` | `var(--color-error-secondary)` | Failed, exceeded, or unhealthy state |
| `info` | `var(--ods-system-greys-white)` | A subtle translucent white track | Informational progress |
| `accent` | `var(--ods-accent)` | A subtle translucent white track | Brand or accent-colored progress |

A supplied `color` overrides the variant's progress color. A supplied `trackColor` independently overrides the variant's track color. This makes it possible for a host to follow a local color rule without changing the semantic variant used by the rest of the component.

## Value Normalization and Overflow

The component first computes `safePercentage` with a lower bound of zero. This means negative input never produces a negative dash offset or a negative label.

The `overflow` prop then determines how values above 100 are treated:

- **`clamp`**: the ring and label are both capped at 100. This is the default and is appropriate when the value represents a bounded percentage.
- **`wrap`**: the label displays the non-negative input value, while the ring displays the value modulo 100. For example, 130 renders a 30% ring and a `130%` label.
- **Exact laps in `wrap` mode**: values such as 200 or 300 render a full ring rather than an empty ring. This avoids interpreting an exact completed lap as zero visual progress.

The normalization path is summarized below.

```mermaid
flowchart TD
    Input["Input percentage"] --> NonNegative["Clamp lower bound to zero"]
    NonNegative --> Mode{"Overflow mode?"}
    Mode -->|"clamp"| Clamp["Ring and label capped at 100"]
    Mode -->|"wrap"| Above["Value greater than 100?"]
    Above -->|"no"| Direct["Use value for ring and label"]
    Above -->|"yes"| Modulo["Ring uses modulo 100"]
    Modulo --> Exact["Exact multiple of 100?"]
    Exact -->|"yes"| Full["Use a full ring"]
    Exact -->|"no"| Partial["Use remainder ring"]
    Clamp --> Geometry["Calculate dash offset"]
    Direct --> Geometry
    Full --> Geometry
    Partial --> Geometry
```

## SVG Rendering Model

The component renders a relative outer `div` with equal width and height. Inside it, an SVG contains two circles with the same center, radius, and stroke width:

1. The first circle is the track and is always rendered as a complete circle.
2. The second circle is the progress ring. Its dash array is set to the complete circumference, and its dash offset hides the portion that has not been completed.
3. The SVG is rotated by 90 degrees in the negative direction so that progress begins at the top rather than the default SVG position.
4. When enabled, the label is absolutely centered over the SVG.

```mermaid
flowchart TD
    Dimensions["size and strokeWidth"] --> Radius["radius = (size - strokeWidth) / 2"]
    Radius --> Circumference["circumference = radius x 2 x pi"]
    RingValue["normalized ring percentage"] --> Offset["dashOffset = circumference - filled length"]
    Circumference --> Offset
    Offset --> ProgressCircle["Progress SVG circle"]
    Circumference --> TrackCircle["Track SVG circle"]
    ProgressCircle --> RotatedSvg["SVG rotated negative 90 degrees"]
    TrackCircle --> RotatedSvg
    RotatedSvg --> CenterLabel["Optional centered label"]
```

The effective filled length is `ringPercentage / 100 * circumference`. The component uses `strokeLinecap="butt"`, so the leading and trailing ends of the progress stroke remain square rather than rounded.

## Rendering and Interaction Flow

Circular Progress Ui is not interactive. Its visual state changes when its parent renders it with different props. The ring uses a 300 millisecond ease-out transition, so updates appear as a short animated change rather than an abrupt jump.

```mermaid
sequenceDiagram
    participant Feature as Application Feature
    participant React as React Renderer
    participant Progress as CircularProgress
    participant SVG as Browser SVG Renderer
    Feature->>React: Render with percentage and options
    React->>Progress: Invoke component
    Progress->>Progress: Normalize value and resolve colors
    Progress->>Progress: Calculate radius, circumference, and offset
    Progress-->>React: Return container, SVG circles, and optional label
    React->>SVG: Apply SVG attributes and CSS classes
    SVG-->>Feature: Display updated progress ring
```

## Usage Pattern

A consuming feature should select the variant and overflow policy based on the meaning of its data. The following example illustrates the component contract without assuming a particular application route or feature.

```tsx
<CircularProgress
  percentage={70}
  variant="success"
  size={56}
  strokeWidth={10}
  showLabel
  labelFormat="percent"
/>
```

For a value that may exceed its nominal limit, wrapping can preserve the actual value in the label while showing the current cycle in the ring:

```tsx
<CircularProgress
  percentage={130}
  variant="warning"
  overflow="wrap"
  labelFormat="percent"
/>
```

For a host-controlled palette, provide CSS color values directly:

```tsx
<CircularProgress
  percentage={42}
  color="var(--my-progress-color)"
  trackColor="var(--my-progress-track-color)"
  showLabel={false}
/>
```

The exact import spec should follow the frontend-core package export map used by the consuming application. The source module path is documented in the ownership section, but this module documentation does not assume an unverified package subpath.

## Layout and Styling Considerations

- The outer container is always square, using the `size` value for both dimensions.
- The radius is reduced by half the stroke width so that the stroke remains inside the requested SVG bounds.
- A `strokeWidth` greater than or equal to `size` leaves little or no drawable radius. Callers should use compatible dimensions and stroke widths.
- The label font size is `10px` when `size` is 40 or less and `12px` otherwise.
- The label uses the `text-ods-text-primary` class and a medium font weight.
- The optional `className` affects the outer relative container, allowing positioning or host-level layout adjustments.
- The progress ring uses `transition-all duration-300 ease-out`; the track itself does not animate independently.

## Accessibility and Semantics

The component is a visual indicator and does not add an explicit ARIA role, accessible name, or hidden textual description in its implementation. If the progress value is important to users who rely on assistive technology, the consuming feature should provide surrounding semantic text or an appropriate accessible wrapper according to the host screen's accessibility pattern.

When `showLabel` is disabled, the component has no visible numeric value. In that case, callers should provide an equivalent accessible description elsewhere if the progress state is not decorative.

## Edge Cases

| Input or configuration | Result |
|---|---|
| Negative `percentage` | Treated as zero for both ring and label. |
| `percentage` between 0 and 100 in clamp mode | Ring and label represent the supplied value, rounded for display. |
| `percentage` greater than 100 in clamp mode | Ring and label display 100. |
| `percentage` greater than 100 in wrap mode | Ring displays the remainder; label displays the non-negative supplied value. |
| Exact multiple of 100 in wrap mode | Ring displays as full, not empty. |
| Fractional percentage | Ring uses the precise fraction; label uses `Math.round`. |
| `showLabel={false}` | The SVG remains, but the centered label is omitted. |
| `labelFormat="value"` | The rounded numeric label is shown without a percent sign. |
| Explicit `color` or `trackColor` | The corresponding variant-derived color is replaced. |

## Testing and Maintenance Guidance

Tests or visual checks for this module should cover the following behavior:

1. Default success rendering uses a 56 by 56 layout, a 10 pixel stroke, and a visible percent label.
2. Zero, midpoint, and full values produce the expected ring offsets.
3. Negative values render as zero.
4. Clamp mode caps both the ring and label at 100.
5. Wrap mode renders a remainder for values such as 130 and a full ring for exact laps such as 200.
6. `labelFormat="value"` removes the percent sign without changing the ring geometry.
7. Custom progress and track colors override the selected variant independently.
8. Small sizes use the smaller label font size.
9. The `className` is applied to the outer container.
10. Changing the percentage preserves the transition class on the progress circle.

When modifying the component, preserve the distinction between `ringPercentage` and `labelPercentage`. Conflating those values would break the intended wrap behavior. Also preserve the exact-lap special case, because a modulo result of zero would otherwise make a completed cycle appear empty.

## System Placement Summary

Circular Progress Ui is a leaf-level visual primitive inside the OpenFrame Frontend Core component collection. It receives already-prepared application data and emits DOM/SVG output. Its dependency and data boundaries are therefore simple:

```mermaid
flowchart LR
    App["OpenFrame Application"] -->|"prepared numeric value"| FrontendCore["OpenFrame Frontend Core"]
    FrontendCore -->|"CircularProgress"| Presentation["SVG progress presentation"]
    Presentation --> Browser["Browser rendering"]
    DesignTokens["CSS design tokens"] --> FrontendCore
```

The component is published as part of the OpenFrame Frontend Core artifact consumed by this repository. It does not publish a separate artifact and does not expose a service endpoint or persistent data contract.

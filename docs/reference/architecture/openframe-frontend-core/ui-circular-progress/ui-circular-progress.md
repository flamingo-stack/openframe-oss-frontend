# Ui Circular Progress

The Ui Circular Progress module provides a reusable circular progress indicator for OpenFrame interfaces. It is implemented by the `CircularProgress` component in the OpenFrame Frontend Core library and consumed at runtime by applications in the OpenFrame OSS Frontend repository.

The component renders an SVG ring with an optional centered numeric label. It supports semantic variants, custom ring and track colors, configurable dimensions, two overflow policies, and a short transition when the displayed progress changes.

## Module Scope

- **Primary component:** `CircularProgress`
- **Source library:** OpenFrame Frontend Core
- **Source file:** `src/components/ui/circular-progress.tsx`
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Upstream source:** [circular-progress.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/circular-progress.tsx)

The module contains one core component and has no child modules in the supplied module tree.

## Purpose and Responsibilities

`CircularProgress` is a presentation component rather than a data-fetching or state-management component. Its responsibilities are to:

1. Normalize the supplied percentage according to the selected overflow policy.
2. Convert the normalized value into an SVG circumference offset.
3. Select semantic progress and track colors from the selected variant, unless explicit colors are supplied.
4. Render a track circle and a progress circle in an SVG viewport.
5. Optionally render a rounded percentage or numeric value in the center.
6. Apply a visual transition when the progress ring changes.

The component does not retrieve progress data, persist state, validate application-specific ranges, or emit events. The host application owns those concerns and passes the current value as `percentage`.

## Architecture Overview

The module sits at the presentation edge of the frontend. The host feature supplies a numeric value and display options; the component derives visual geometry and renders the result using SVG and CSS variables from the shared design system.

```mermaid
flowchart LR
    Host["Host feature"] -->|"percentage and display options"| Progress["CircularProgress"]
    Progress -->|"variant color lookup"| Tokens["ODS color variables"]
    Progress -->|"radius and circumference math"| Geometry["SVG ring geometry"]
    Geometry --> Track["Track circle"]
    Geometry --> Ring["Progress circle"]
    Progress --> Label["Optional center label"]
    Track --> Surface["Rendered progress indicator"]
    Ring --> Surface
    Label --> Surface
```

### Component Relationship

`CircularProgress` is defined in the external OpenFrame Frontend Core repository. OpenFrame OSS Frontend consumes that library as an npm dependency; the frontend application supplies the runtime context and surrounding layout but does not own the component implementation.

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend application"] -->|"consumes pinned npm artifact"| Core["OpenFrame Frontend Core"]
    Core --> Component["CircularProgress component"]
    Component --> Svg["SVG circles"]
    Component --> Styles["cn utility and ODS CSS variables"]
```

## Public API

The implementation exports `CircularProgress` and the `CircularProgressVariant` and `CircularProgressOverflow` type aliases. The props interface is defined locally in the source file and is not exported as a named type.

| Prop | Type | Default | Description |
|---|---|---:|---|
| `percentage` | `number` | Required | Progress value. Clamp mode treats values above 100 as full; wrap mode can display values above 100. Negative values are treated as zero. |
| `variant` | `'success' \| 'warning' \| 'error' \| 'info' \| 'accent'` | `'success'` | Selects the semantic progress and track colors. |
| `size` | `number` | `56` | Width and height of the square component in pixels. |
| `strokeWidth` | `number` | `10` | Stroke width for both SVG circles. |
| `showLabel` | `boolean` | `true` | Controls whether the center label is rendered. |
| `labelFormat` | `'percent' \| 'value'` | `'percent'` | Adds `%` to the rounded label when set to `'percent'`; `'value'` renders only the number. |
| `overflow` | `'clamp' \| 'wrap'` | `'clamp'` | Controls how values above 100 affect the ring and label. |
| `color` | `string` | Variant color | Overrides the progress ring color with any CSS color value. |
| `trackColor` | `string` | Variant track color | Overrides the background track color with any CSS color value. |
| `className` | `string` | Unset | Additional classes applied to the outer wrapper. |

### Variants

The variant map separates the progress stroke from the track stroke:

| Variant | Progress color | Track color |
|---|---|---|
| `success` | `var(--color-success)` | `var(--color-success-secondary)` |
| `warning` | `var(--color-warning)` | `var(--color-warning-secondary)` |
| `error` | `var(--color-error)` | `var(--color-error-secondary)` |
| `info` | `var(--ods-system-greys-white)` | A subtle translucent white track |
| `accent` | `var(--ods-accent)` | A subtle translucent white track |

The `color` and `trackColor` props take precedence over the colors selected by `variant`. This allows a host feature to apply a domain-specific color without introducing another semantic variant.

## Rendering Model

The component renders a relatively positioned square wrapper containing three visual layers:

1. An SVG rotated by 90 degrees counterclockwise through the `-rotate-90` class, so the ring begins at the top rather than the default SVG starting point.
2. A full circumference track circle.
3. A progress circle whose dash offset exposes the selected portion of the track.
4. An absolutely positioned label layer, when `showLabel` is enabled.

The outer wrapper receives inline `width` and `height` values from `size`. Both circles share the same center, radius, and stroke width.

```mermaid
flowchart TD
    Input["percentage and props"] --> Safe["Clamp negative values to zero"]
    Safe --> Mode{{"Overflow mode?"}}
    Mode -->|"clamp"| Clamp["Ring and label capped at 100"]
    Mode -->|"wrap"| Wrap["Ring uses remainder, label keeps value"]
    Clamp --> Math["Calculate radius, circumference, and offset"]
    Wrap --> Math
    Math --> Track["Render full track circle"]
    Math --> Progress["Render progress circle"]
    Input --> LabelChoice{{"Show label?"}}
    LabelChoice -->|"yes"| Label["Render rounded label"]
    LabelChoice -->|"no"| Surface["Return ring surface"]
    Track --> Surface
    Progress --> Surface
    Label --> Surface
```

## Percentage Normalization

The implementation first computes `safePercentage` as the greater of zero and the supplied value. This means negative input never produces a negative dash offset or a negative label.

### Clamp Mode

Clamp mode is the default and is intended for ordinary completion percentages:

- Values below zero render as `0`.
- Values from `0` through `100` render proportionally.
- Values above `100` render as a full ring and a `100%` label, or `100` when `labelFormat` is `'value'`.

Examples:

| Input | Ring fill | Default label |
|---:|---:|---:|
| `-10` | `0%` | `0%` |
| `0` | `0%` | `0%` |
| `42.4` | `42.4%` | `42%` |
| `100` | `100%` | `100%` |
| `130` | `100%` | `100%` |

### Wrap Mode

Wrap mode is intended for values that represent repeated laps or an overage where the actual value should remain visible:

- Values at or below `100` use their value directly for the ring.
- Values above `100` use the remainder after division by `100` for the ring.
- Exact multiples above `100` render a full ring instead of an empty ring.
- The label remains the non-clamped value.

Examples:

| Input | Ring fill | Default label |
|---:|---:|---:|
| `70` | `70%` | `70%` |
| `130` | `30%` | `130%` |
| `200` | `100%` | `200%` |
| `230` | `30%` | `230%` |

The source documentation recommends pairing wrap mode with `warning` or `error` when the wrapped value communicates an overage. Wrap mode does not itself change the semantic color.

## SVG Geometry

The ring geometry is derived from the supplied size and stroke width:

```text
radius = (size - strokeWidth) / 2
circumference = radius * 2 * PI
ringOffset = circumference - (ringPercentage / 100) * circumference
```

The first circle uses the complete circumference as the track. The second circle uses `strokeDasharray` equal to the circumference and `strokeDashoffset` equal to the calculated offset. As the offset decreases, more of the progress stroke becomes visible.

The component uses `strokeLinecap="butt"`, so the visible progress ends are squared rather than rounded. The progress stroke has a `transition-all duration-300 ease-out` class, producing a 300 millisecond eased transition when the value changes.

### Geometry Constraints

The implementation does not clamp `size` or `strokeWidth` to a minimum. Callers should therefore provide sensible positive values and ensure that `strokeWidth` is smaller than `size` so that the calculated radius remains usable.

## Label Behavior

The center label is enabled by default. The value is rounded with `Math.round` before rendering:

- `labelFormat="percent"` renders a number followed by `%`.
- `labelFormat="value"` renders only the number.
- `showLabel={false}` removes the label layer entirely.
- The label font size is `10` when `size` is `40` or smaller, and `12` otherwise.
- The label uses the shared `text-ods-text-primary` text class and `font-medium` weight.

In wrap mode, the label reflects the actual non-clamped value. In clamp mode, it reflects the capped value. This distinction lets a wrapped ring show both a partial lap and the total overage.

## Color and Theming

Default colors are CSS custom properties rather than hard-coded hex values. This lets the component follow the active OpenFrame design theme. `info` and `accent` use a subtle translucent white track because the source does not define dedicated secondary track tokens for those variants.

A host can override either color independently:

- `color` changes only the progress stroke.
- `trackColor` changes only the background track.
- Supplying one override does not disable the other variant-derived color.

Because the props accept CSS color strings, overrides can use named colors, hexadecimal values, RGB values, or CSS custom properties resolved by the host environment.

## Data Flow and State Ownership

The module is stateless. Every visual update follows the current render props supplied by the host:

```mermaid
sequenceDiagram
    participant Host as Host feature
    participant Progress as CircularProgress
    participant SVG as SVG renderer
    Host->>Progress: Pass percentage and display options
    Progress->>Progress: Normalize percentage
    Progress->>Progress: Select colors
    Progress->>Progress: Calculate circumference offset
    Progress->>SVG: Render track and progress circles
    Progress->>Host: Render optional centered label
    Host->>Progress: Pass updated percentage
    Progress->>SVG: Animate changed stroke offset
```

There is no internal timer, effect, event handler, network request, or persistent store. If progress is asynchronous, loading-aware, or retryable, those behaviors belong to the parent feature.

## Usage Guidance

Use `CircularProgress` when the value benefits from a compact radial presentation, such as completion, quota usage, or an overage indicator. Choose the variant based on meaning rather than merely appearance:

- Use `success` for healthy completion or successful progress.
- Use `warning` for approaching a limit or a non-critical overage.
- Use `error` for a critical limit breach or failure condition.
- Use `info` for neutral informational progress.
- Use `accent` when the indicator should follow the product accent rather than a status meaning.

Use clamp mode for values whose visual meaning is a single completion cycle. Use wrap mode only when values above 100 are meaningful and should remain visible in the label.

## Accessibility and UX Considerations

The component provides visual progress and a text value when `showLabel` is enabled, but the supplied implementation does not add an explicit ARIA role, accessible name, or `aria-valuenow` attribute. A host feature that needs an announced progress value should provide an accessible description or wrap the component in an appropriately labeled region.

When hiding the label, ensure that the surrounding UI still communicates the value to users who cannot interpret the ring alone. Variant colors should not be the only signal for success, warning, or error state.

The transition is presentational and does not alter the value. If the surrounding experience must respect reduced-motion preferences, the host application should account for that requirement because this component unconditionally includes its transition classes.

## Maintenance Notes

When modifying this module, preserve the following behavioral contracts:

1. Negative percentages must remain visually equivalent to zero.
2. Clamp mode must never show a ring or label above 100.
3. Wrap mode must preserve the actual label value while using the remainder for the ring.
4. Exact wrapped laps above 100 must remain full rings, not empty rings.
5. Explicit `color` and `trackColor` values must override variant defaults independently.
6. The track and progress circles must share the same geometry.
7. Changes to the component should be made in the OpenFrame Frontend Core source repository, then consumed through the frontend artifact version used by the application.

## Dependency Summary

```mermaid
flowchart LR
    Consumer["OpenFrame OSS Frontend"] -->|"npm dependency"| Artifact["openframe-frontend-core artifact"]
    Artifact -->|"exports"| Circular["CircularProgress"]
    Circular -->|"uses"| Cn["cn utility"]
    Circular -->|"reads"| Ods["ODS and semantic color variables"]
    Circular -->|"renders"| Browser["Browser SVG and CSS"]
```

The component has no direct dependency on the frontend's GraphQL, NATS, authentication, stores, or route modules. Its only implementation-level helper dependency shown in the supplied source is the shared `cn` utility; visual theming is provided through CSS variables and utility classes.

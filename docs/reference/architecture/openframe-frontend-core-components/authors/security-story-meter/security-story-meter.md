# Security Story Meter

The Security Story Meter module provides the compact progress-meter presentation used by Security Story and CVE views. It renders a horizontal sequence of rounded cells, an optional title, and a caption beneath the cells. Filled cells use the OpenFrame accent color while remaining cells use the border color.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. Its implementation is a client component and is designed to work in both standalone loading states and a shared loading scope.

## Purpose and Scope

Security Story Meter has three responsibilities:

- Present a normalized quantity as a row of `cells` with the first `filled` cells highlighted.
- Preserve the layout of a meter when no value is available, so neighboring tiles can remain aligned.
- Provide a loading representation that follows either the explicit `loading` prop or the surrounding loading scope.

The module does not calculate security scores, dates, CVE severity, or story metrics. Callers supply the display model through `SecurityStoryMeterValue`.

## Architecture Overview

```mermaid
flowchart LR
    StoryPage["Security Story or CVE Page"] --> Meter["SecurityStoryMeter"]
    Meter --> Value["SecurityStoryMeterValue"]
    Meter --> LoadingScope["Loading Scope"]
    Meter --> Skeletons["Unified Skeleton Components"]
    Meter --> Typography["Typography Span"]
    Meter --> ClassNames["Class Name Utility"]
    Value --> Cells["Filled and Empty Cells"]
    Cells --> AccessibleMeter["Accessible Meter Image"]
```

`SecurityStoryMeter` is the rendering boundary. A parent page or tile supplies the value and, optionally, a title or explicit loading flag. The component obtains shared loading state from `useLoadingScope`, uses skeleton components while loading, and uses the shared `Span` typography primitive for text.

## Public Components and Types

### SecurityStoryMeterValue

`SecurityStoryMeterValue` is the input model for a loaded meter.

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `cells` | `number` | Yes | Total number of visible meter cells. |
| `filled` | `number` | Yes | Number of leading cells rendered with the accent color. |
| `label` | `string` | Yes | Screen-reader description for the meter. |
| `caption` | `string` | Yes | Text displayed below the meter. |

The component treats the model as presentation data. It does not clamp `filled`, validate the relationship between `filled` and `cells`, or transform the caption.

### SecurityStoryMeter

`SecurityStoryMeter` accepts the following props:

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `meter` | `SecurityStoryMeterValue \| null \| undefined` | `undefined` | Loaded meter data. A missing value reserves space but remains visually and accessibly empty. |
| `title` | `string \| undefined` | `undefined` | Optional secondary-tone text above the cells. It is rendered in both loaded and loading states. |
| `loading` | `boolean` | `false` | Explicitly requests the loading representation. |

The effective loading state is the logical OR of the explicit `loading` prop and the value returned by `useLoadingScope`.

## Rendering States

### Loaded State

When loading is false, the component renders a meter container with a top border and vertical spacing. If a title is supplied, it appears above the cell row. The cell row contains `cells` spans generated from an array of the requested length:

- Cell indexes less than `filled` receive `bg-ods-accent`.
- Other cell indexes receive `bg-ods-border`.
- Every cell uses equal flex growth, so the row distributes its width evenly.
- The caption is rendered below the row in secondary tone and is allowed to wrap.

A meter value causes the cell row to receive `role="img"` and the supplied `label` as its `aria-label`. The caption is marked `aria-hidden` because the meter label is the accessible description for the graphic and the caption is visual supporting text.

### Empty State

When `meter` is null or undefined and loading is false, the component still renders the meter container. It uses an internal fallback of one cell, zero filled cells, an undefined label, and a single-space caption. The container receives an `invisible` class and `aria-hidden`, preserving the layout without exposing an empty meter to assistive technology.

This state is intentionally different from loading: it is a layout placeholder, not an indication that data is being fetched.

### Loading State

When either loading source is active, the component renders:

1. The shared meter container styling.
2. The optional title in secondary tone.
3. A `UnifiedSkeleton` bar spanning the available width.
4. A `TextLineSkeleton` using the `h6` line type at half width.

The loaded meter model is not read in this branch, so a caller can omit `meter` while data is loading.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Story Page
    participant Meter as SecurityStoryMeter
    participant Scope as Loading Scope
    participant UI as Shared UI Primitives

    Parent->>Meter: Provide meter, title, and loading
    Meter->>Scope: Read scoped loading state
    Scope-->>Meter: Return true or false
    alt Loading is active
        Meter->>UI: Render title and skeleton primitives
        UI-->>Parent: Loading layout
    else Loading is inactive
        Meter->>Meter: Resolve supplied or empty meter value
        Meter->>UI: Render border, cells, and caption
        UI-->>Parent: Loaded or invisible layout
    end
```

## Data Flow

```mermaid
flowchart TD
    Input["Caller Props"] --> LoadingDecision{{"Loading Active?"}}
    LoadingDecision -->|"Yes"| LoadingView["Title and Skeleton View"]
    LoadingDecision -->|"No"| MeterValue{{"Meter Value Present?"}}
    MeterValue -->|"No"| EmptyView["Invisible Layout Placeholder"]
    MeterValue -->|"Yes"| ReadValue["Read Cells, Filled, Label, Caption"]
    ReadValue --> BuildCells["Create Cell Sequence"]
    BuildCells --> ColorCells["Accent Filled Cells and Border Empty Cells"]
    ColorCells --> AccessibleView["Role Image with Accessible Label"]
    LoadingView --> Output["Rendered Meter Region"]
    EmptyView --> Output
    AccessibleView --> Output
```

## Layout and Styling

All branches use the same `METER_CLASS` foundation:

- `flex flex-col` arranges the title, meter row, and caption vertically.
- The system extra-extra-small gap separates the rows.
- A top border visually separates the meter from the figure above it.
- System spacing tokens provide border-to-content padding.

The cell row uses the same small gap between cells. Each cell has a fixed height represented by the `h-3` utility, equal flexible width, and small rounded corners. Color selection is controlled by the cell index rather than by an individual value or severity mapping.

The module does not define responsive breakpoints, animation, interaction handlers, or click behavior. It is a presentational component.

## Accessibility Behavior

The accessibility contract differs by state:

| State | Accessibility behavior |
| --- | --- |
| Loaded | The cell row is exposed as an image-like element with `aria-label` set to `meter.label`. The visible caption is hidden from assistive technology. |
| Empty | The entire meter container is hidden with `aria-hidden`, preventing a layout placeholder from being announced. |
| Loading | Skeleton semantics are delegated to `UnifiedSkeleton` and `TextLineSkeleton`; the meter role is not rendered. |

Callers should provide a meaningful `label` that describes the represented quantity rather than relying on the visual count of cells. The component itself does not generate or localize that text.

## Processing and Branch Rules

```mermaid
flowchart TD
    Start["Render SecurityStoryMeter"] --> ScopeState["Read useLoadingScope"]
    ScopeState --> CombineState["Combine Scoped and Explicit Loading"]
    CombineState --> IsLoading{{"Loading?"}}
    IsLoading -->|"Yes"| RenderSkeleton["Render Loading Form"]
    IsLoading -->|"No"| ResolveMeter["Resolve meter or Empty Fallback"]
    ResolveMeter --> HasMeter{{"Meter Exists?"}}
    HasMeter -->|"No"| HidePlaceholder["Apply Invisible and Hidden State"]
    HasMeter -->|"Yes"| RenderMeter["Render Cells and Accessible Label"]
    RenderSkeleton --> Finish["Return JSX"]
    HidePlaceholder --> Finish
    RenderMeter --> Finish
```

The loading branch has precedence over the meter branch. Consequently, a supplied meter value is not displayed while either loading source is active.

## Integration Guidance

Use the meter when a Security Story or CVE presentation needs a compact, non-interactive visualization with a textual explanation. A typical integration should:

1. Derive the number of cells and filled cells in the parent feature or data-mapping layer.
2. Produce a complete `SecurityStoryMeterValue`, including a localized `label` and `caption`.
3. Pass `loading` when the parent owns the request lifecycle, or place the component inside a loading scope when loading is coordinated at a higher level.
4. Keep `meter` absent or null while data is unavailable if preserving the tile row geometry is important.
5. Avoid using `filled` as a security decision in the component; it only controls visual cell coloring.

## Dependency Boundaries

The implementation imports the following shared primitives from the frontend core library:

| Dependency | Role in this module |
| --- | --- |
| `cn` | Combines the base meter class with the empty-state class. |
| `TextLineSkeleton` | Provides the caption-shaped loading line. |
| `UnifiedSkeleton` | Provides the full-width loading bar. |
| `useLoadingScope` | Supplies inherited loading state. |
| `Span` | Renders the title and caption using shared typography styling. |

These dependencies are implementation details of the frontend core artifact. The application consumes that artifact at the pinned prerelease package URL recorded for OpenFrame OSS Frontend.

## Operational Considerations

- The component is marked `'use client'`, so it must be rendered in a client-capable React environment.
- The component has no network calls, timers, local state, side effects, or persistence.
- Rendering cost is proportional to `cells`, since one visual element is created for each requested cell.
- Stable React keys are generated from the cell index. This is appropriate because the cells have no independent identity and are recreated from the numeric meter shape.
- Invalid numeric inputs are not corrected by this module. Upstream mapping code should provide non-negative, finite values and ensure that `filled` represents the intended portion of `cells`.

## Source Reference

The implementation is maintained in the OpenFrame OSS Library:

[Security Story Meter source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-meter.tsx)

The source defines `SecurityStoryMeterValue`, `METER_CLASS`, and `SecurityStoryMeter`, including the loaded, empty, and loading branches described above.

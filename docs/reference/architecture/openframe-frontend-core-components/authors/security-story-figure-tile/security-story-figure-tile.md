# Security Story Figure Tile

The Security Story Figure Tile module provides one presentation component for rendering an impact figure consistently across Security Story experiences. It supports a compact card tile and a larger lead-figure layout, formats monetary values, derives an optional proportional meter, exposes the source study, and preserves layout during loading.

The implementation is supplied by the OpenFrame Frontend Core artifact consumed by this application. The verified implementation is [`security-story-figure-tile.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-figure-tile.tsx).

## Purpose And Scope

SecurityStoryFigureTile is the shared rendering boundary for a `SecurityStoryFigure`. A figure contains:

- `value`: the displayed metric, such as a currency amount, duration, or percentage.
- `label`: the sentence explaining what the metric counts.
- `study`: an optional supporting study with a name and URL.

The component deliberately separates content interpretation from layout:

- `compactMoneyValue` normalizes recognizable monetary values for display.
- `figureShare` recognizes selected percentage and day values and converts them into meter data.
- `SecurityStoryImpactTile` supplies the card layout for grid tiles.
- `SecurityStoryFigureValue` supplies the emphasized value styling.
- `SecurityStoryMeter` supplies proportional visualization and accessible labeling.
- `SecurityStoryStudyLink` renders the source attribution or a fallback source label.

It does not fetch figures, mutate story state, or decide which story is displayed.

## Module Location And Runtime Boundary

The module belongs to the shared Security Story component family in the OpenFrame Frontend Core library. The frontend application consumes that library rather than defining a second local implementation.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Tile["Security Story Figure Tile"]
    Tile --> Figure["Security Story Figure"]
    Tile --> Impact["Security Story Impact Tile"]
    Tile --> Meter["Security Story Meter"]
    Tile --> Study["Security Story Study Link"]
```

At runtime, the component is client-rendered because its module is marked with `'use client'`. Its loading state can come from either the explicit `loading` prop or the surrounding loading scope.

## Public API

### SecurityStoryFigureTileProps

The exported props are:

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `figure` | `SecurityStoryFigure \| null \| undefined` | — | Figure data. It is not required while loading. |
| `caption` | `string` | — | Small label above the metric, such as “Money” or “Time”. |
| `loading` | `boolean` | `false` | Requests the component's skeleton state. |
| `size` | `'lead' \| 'tile'` | `'tile'` | Chooses card-grid or standalone lead presentation. |
| `className` | `string` | — | Additional classes passed to the selected root presentation. |

`figure` may be absent in a loading state. When it is absent outside loading, the component still renders a loading-like placeholder for the metric content rather than attempting to read figure fields.

### SecurityStoryFigure

The component expects the following figure shape:

```typescript
interface SecurityStoryFigure {
  value: string;
  label: string;
  study: SecurityStoryStudy | null;
}
```

The value remains a string because the display layer supports human-readable values such as percentages and durations in addition to monetary strings.

## Rendering Modes

### Tile Mode

`size="tile"` is the default and is intended for a content-card or impact grid. The component delegates to `SecurityStoryImpactTile` with these derived values:

1. `caption` becomes the small heading, defaulting to an empty string.
2. `headline` is the compacted figure value when data is ready.
3. `label` is the explanatory figure label.
4. `meter` is the result of `shareMeter`.
5. `foot` is a `SecurityStoryStudyLink` when a figure exists.
6. `loading` combines the local prop and the loading scope.

The card component owns the fact-card frame and aligns the value, label, meter, and footer across a grid.

### Lead Mode

`size="lead"` renders a standalone vertical layout. It uses the optional caption, the emphasized `SecurityStoryFigureValue`, the explanatory label, the optional meter, and the study link.

The lead mode does not use the card wrapper. This allows a story page's principal money figure to share the same value formatting and attribution behavior without inheriting the grid tile frame.

```mermaid
flowchart TD
    Input["Figure Tile Props"] --> Scope["Resolve Loading Scope"]
    Scope --> Mode{"Select Size"}
    Mode -->|"tile"| Card["Security Story Impact Tile"]
    Mode -->|"lead"| Lead["Lead Figure Layout"]
    Card --> Value["Compact Figure Value"]
    Lead --> Value
    Value --> Label["Figure Label"]
    Label --> Meter["Optional Share Meter"]
    Meter --> Source["Study Link or Story Fallback"]
```

## Value Formatting

The component passes every ready figure value through `compactMoneyValue` before displaying it as the headline. Recognizable monetary strings are compacted only when the resulting amount is at least 1,000. Values that do not match the supported money pattern, are below that threshold, or cannot be parsed safely are returned unchanged.

This means the component does not convert every metric into currency. A percentage or duration remains a textual figure value, while a large monetary amount can be rendered in a shorter currency form.

The value presentation is then handled by `SecurityStoryFigureValue`, which separates numeric portions from surrounding words so the number can receive primary emphasis while descriptive words use a smaller secondary treatment.

## Share Meter Behavior

The private `shareMeter` helper calls `figureShare` only when a figure value exists. It returns a meter with `cells`, `filled`, `label`, and `caption`, or `null` when the value does not represent a supported share.

`figureShare` currently recognizes two forms:

- Percentages from `0%` through `100%`. They become a ten-cell meter, with filled cells rounded to tenths.
- Day values from 1 month through 365 days. They become a twelve-cell year meter, with filled cells rounded to months.

Day values below the minimum share range, values above one year, malformed values, and unsupported units do not produce a meter. This prevents a visual proportion from implying a denominator that the source figure does not establish.

The meter label is written in words, for example “About 3 of the 12 months of a year” or “40% of them”. The label is used for the meter's accessible image role, while the same words are shown as its caption.

```mermaid
flowchart TD
    FigureValue["Figure Value String"] --> HasValue{"Value Present?"}
    HasValue -->|"No"| NoMeter["No Meter"]
    HasValue -->|"Yes"| Parse["Parse Percentage or Days"]
    Parse --> Supported{"Supported Share?"}
    Supported -->|"No"| NoMeter
    Supported -->|"Yes"| MeterData["Cells, Filled, Words"]
    MeterData --> MeterRender["Security Story Meter"]
```

## Loading And Empty Data

Loading is resolved as:

```text
loading = surrounding loading scope OR explicit loading prop
```

In tile mode, loading is passed to `SecurityStoryImpactTile`. That component renders skeletons for the headline, label, meter, and footer while retaining the card structure.

In lead mode, the component renders:

- An `h1` line skeleton for the main value.
- Two `h4` line skeletons for the explanatory text.

If `figure` is missing, the lead presentation uses the same placeholder branch even when `loading` was not explicitly requested. This avoids dereferencing missing data and keeps the layout stable until a usable figure is available.

The component also preserves vertical space for a missing non-loading meter through `SecurityStoryMeter`; the meter is visually hidden when no meter data exists, maintaining consistent rows in a collection of tiles.

## Study Attribution

Every ready figure receives a `SecurityStoryStudyLink`:

- If `figure.study` is absent, it displays “From the story”.
- If a study exists but its URL is unsafe or unavailable, it displays the study name as non-link text.
- If a safe URL exists, it renders the study name as a new-tab link with `noopener noreferrer`.

The figure tile therefore owns the attribution slot but delegates URL safety and link presentation to the study-link component.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as "Security Story Parent"
    participant Tile as "Security Story Figure Tile"
    participant Share as "Figure Share Helper"
    participant Card as "Security Story Impact Tile"
    participant Meter as "Security Story Meter"
    participant Study as "Security Story Study Link"

    Parent->>Tile: Provide figure and presentation props
    Tile->>Tile: Combine explicit loading with loading scope
    Tile->>Share: Convert supported value into meter data
    alt tile presentation
        Tile->>Card: Pass headline, label, meter, and footer
        Card->>Meter: Render meter or loading form
        Card->>Study: Render source attribution
    else lead presentation
        Tile->>Meter: Render optional meter
        Tile->>Study: Render source attribution
    end
    Tile-->>Parent: Render figure presentation
```

## Layout And Accessibility Responsibilities

The module standardizes the semantic order of an impact figure:

1. Optional caption.
2. Primary figure value.
3. Sentence describing what the value counts.
4. Optional proportional meter.
5. Study attribution.

`SecurityStoryMeter` marks a populated meter as an image with a textual `aria-label`. When no meter exists, it keeps the layout slot but hides it from assistive technology. Loading skeletons are used instead of exposing incomplete values.

The study link opens external sources in a new tab with protective link attributes. Unsafe URLs are not passed through as links.

## Integration Guidance

Use tile mode when the figure appears among several impact figures:

```tsx
<SecurityStoryFigureTile
  figure={figure}
  caption="Money"
  size="tile"
/>
```

Use lead mode when the same figure is the primary metric in a story page:

```tsx
<SecurityStoryFigureTile
  figure={figure}
  caption="Estimated impact"
  size="lead"
/>
```

For asynchronous data, it is valid to omit `figure` while setting `loading`:

```tsx
<SecurityStoryFigureTile
  caption="Time"
  loading
/>
```

The parent should provide a complete `SecurityStoryFigure` once the data is available. It should not precompute meter cells or compact the value, because those presentation rules belong to this module and its delegated components.

## Failure And Boundary Cases

| Condition | Result |
| --- | --- |
| No figure during loading | Skeleton content is rendered. |
| No figure without explicit loading | Placeholder branch remains safe and avoids field access. |
| Unrecognized figure value | Value is shown without a proportional meter. |
| Unsupported or out-of-range day value | No meter is shown. |
| Percentage above `100%` | No meter is shown. |
| Missing study | “From the story” is shown. |
| Unsafe study URL | Study name is shown without a link. |
| Loading scope active | Loading presentation is forced even if the local prop is false. |

## Design Constraints

The module intentionally keeps content and presentation policies local to the shared component:

- It does not fetch or transform story records beyond display formatting.
- It does not invent a meter for arbitrary values.
- It does not render a source URL unless the delegated safety check accepts it.
- It uses the same figure anatomy in card and lead layouts.
- It supports stable loading geometry so adjacent impact figures do not shift as data arrives.

These constraints make the Security Story Figure Tile suitable for reuse by story grids, impact summaries, and story detail pages without duplicating metric formatting or attribution logic.

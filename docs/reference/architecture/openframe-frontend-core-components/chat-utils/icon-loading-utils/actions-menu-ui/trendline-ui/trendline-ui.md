# Trendline Ui

The Trendline Ui module provides compact trend visualizations for tables, statistic cards, and other dense interfaces. It renders a recent-value sparkline or bar series beside a formatted change value, assigns semantic status tones, and optionally exposes a lazily mounted history card.

The module is implemented by the OpenFrame frontend core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` package. The documented source is [trendline.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/trendline.tsx).

## Purpose and Scope

Trendline Ui addresses a specific presentation problem: showing direction and recent history without introducing a charting dependency or taking the space of a full chart. It combines four responsibilities:

- Render a fixed-size 56 by 16 inline SVG as either a line or a bar chart.
- Calculate and format the latest change, including unknown values.
- Map change direction to semantic positive, negative, or neutral tones.
- Display a hover and keyboard-accessible history card only when a caller supplies details.

The module is deliberately presentational. It does not fetch data itself, define a data service, or decide whether a higher value is desirable. Callers provide ordered values, the meaning of an increase, and any history content or loading behavior.

## Module Placement

Trendline Ui is a child of the frontend core components package. It sits alongside shared UI primitives such as loading-scope components, floating tooltips, typography, and data-display controls.

```mermaid
flowchart TD
    FrontendApp["OpenFrame Frontend Application"] --> FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> Components["Core Components"]
    Components --> TrendlineUi["Trendline Ui"]
    TrendlineUi --> LoadingScope["Loading Scope"]
    TrendlineUi --> FloatingTooltip["Floating Tooltip"]
    TrendlineUi --> FormatUtils["Number Formatting"]
```

The dependency is pinned in the repository ecosystem metadata to the OpenFrame frontend core preview package at `@flamingo-stack/openframe-frontend-core@0.0.1124`. The source implementation belongs to the OpenFrame OSS Library rather than this repository.

## Architecture Overview

The module has three layers:

1. **Pure presentation helpers** calculate labels, tones, line points, and bar geometry.
2. **Trendline** composes the visual, change label, loading state, accessibility semantics, and optional tooltip.
3. **TrendHistory** renders the tooltip body as a stable-height, loading-aware grid.

```mermaid
flowchart LR
    InputValues["Ordered Values"] --> Helpers["Pure Trend Helpers"]
    ChangeInput["Optional Change"] --> Trendline["Trendline"]
    Helpers --> Trendline
    Trendline --> Spark["Line SVG"]
    Trendline --> Bars["Bars SVG"]
    Trendline --> ChangeLabel["Formatted Change"]
    Trendline --> HistoryGate["Details Gate"]
    HistoryGate --> TrendHistory["TrendHistory"]
    TrendHistory --> HistoryGrid["History Grid"]
```

### Public Components and Types

| Export | Role |
| --- | --- |
| `Trendline` | Main compact visualization and change indicator. |
| `TrendlineProps` | Input contract for values, label, change semantics, variant, tones, details, and tooltip placement. |
| `TrendHistory` | Optional history-card body with title, columns, rows, loading rows, error text, and trailing content. |
| `TrendHistoryProps` | Contract for the history-card body. |
| `TrendHistoryColumn` | Column label and optional left or right alignment. |
| `TREND_TONES` | Default semantic text classes for positive, negative, and neutral states. |
| `formatTrendChange` | Formats a numeric delta as a signed display string. |
| `trendTone` | Determines the semantic meaning of a delta. |
| `trendToneClass` | Resolves a semantic tone to a CSS class, with per-instance overrides. |
| `trendlinePoints` | Calculates line-chart coordinates. |
| `trendBars` | Calculates bar-chart rectangles. |

## Data and State Flow

Values must be ordered oldest first. A `null` value represents an unknown point, while an empty array represents no history. The component derives the delta from the final two known values unless the caller explicitly supplies `change`.

```mermaid
sequenceDiagram
    participant Host as Host Component
    participant Trend as Trendline
    participant Helper as Trend Helpers
    participant Tip as Floating Tooltip
    participant History as Trend History
    Host->>Trend: Pass values, label, and display options
    Trend->>Helper: Calculate delta, tone, and geometry
    Helper-->>Trend: SVG points or bars and tone class
    Trend-->>Host: Render compact trend and change
    Host->>Trend: Hover or focus trend
    Trend->>Tip: Mount lazy details content
    Tip->>History: Render title, columns, and rows
    History-->>Tip: Show loaded, loading, or error state
```

When `details` is supplied, its function is not evaluated during the ordinary render path. The function is passed into a small details boundary and is evaluated only while the floating tooltip is open. This lets callers start an expensive history read on demand rather than for every row in a table.

## Trendline Component

### Input Contract

`Trendline` accepts the following behavior-defining properties:

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `values` | `ReadonlyArray<number \| null>` | Required | Recent values, oldest first. `null` means unknown. |
| `label` | `string` | Required | Accessible name and subject of the history card. |
| `change` | `number \| null` | Derived | Explicit delta; when omitted, the last value minus the preceding value is used. |
| `higherIsBetter` | `boolean` | `false` | Makes a rise positive instead of negative. |
| `variant` | `line \| bars` | `line` | Chooses a range-scaled line or zero-based bars. |
| `tones` | Partial tone map | Default tones | Replaces one or more semantic text classes for this instance. |
| `details` | `() => ReactNode` | None | Enables the hover and focus history card and lazily supplies its content. |
| `side` | `top \| right \| bottom \| left` | `top` | Chooses the floating-tooltip placement. |

### Delta Derivation

The default delta is calculated as follows:

1. Read the final value as `last`.
2. Read the preceding value as `before`, if one exists.
3. If either value is unknown, use `null`.
4. Otherwise calculate `last - before`.
5. If `change` is provided, use it instead, including an explicit `null`.

`formatTrendChange` displays the result as `0`, a plus-prefixed number such as `+3`, or a minus sign followed by the absolute value such as `−2`. Numeric formatting is delegated to the shared number formatter, so large values follow the library's number-formatting conventions.

### Tone Semantics

The component distinguishes trend meaning from direction. `trendTone` returns:

- `neutral` for zero or unknown change.
- `positive` when the direction matches `higherIsBetter`.
- `negative` when it does not.

Because `higherIsBetter` defaults to `false`, an increase is negative by default. This is appropriate for metrics such as errors, incidents, or unresolved work. Set it to `true` for metrics such as revenue, availability, or online devices.

The defaults use OpenFrame Design System semantic tokens:

| Tone | Default class | Typical meaning |
| --- | --- | --- |
| `positive` | `text-ods-success` | Desired movement. |
| `negative` | `text-ods-error` | Undesired movement. |
| `neutral` | `text-ods-text-secondary` | No change or unavailable change. |

A caller may replace only the tones it needs through `tones`. The override is a class name, not a raw color value, preserving the host application's design-token boundary.

## Visualization Algorithms

### Line Variant

The default line variant uses `trendlinePoints` to map known values into the 56 by 16 SVG view box:

- Unknown values are omitted from the point list.
- The x-axis follows the original positions, so gaps remain visible rather than being compressed.
- Known values are scaled between the series minimum and maximum.
- Negative numbers remain inside the chart bounds.
- A flat series is placed at mid-height.
- A single known value is centered horizontally.
- A final point is always drawn as a circle; the connecting polyline appears only when at least two known points exist.

This range-based scaling emphasizes relative movement in a level metric. It is useful when the important question is whether a value is rising or falling, even when the absolute values are large.

### Bars Variant

The `bars` variant uses `trendBars` and treats each value as a period-based count:

- Bars are distributed across equal slots in the same 56 by 16 view box.
- Heights are scaled against the highest non-negative value.
- Values at or below zero become a one-unit baseline stub with reduced opacity.
- Unknown values render no rectangle but retain their slot.
- Negative values are treated as zero for bar sizing.
- A zero-only series still receives visible baseline stubs.

Bars are preferable for counts per period, where a value of zero should be visually distinct from an unknown value and all periods should retain their positions.

```mermaid
flowchart TD
    Values["Values Oldest First"] --> VariantCheck{{"Line or Bars?"}}
    VariantCheck -->|"line"| KnownPoints["Keep Known Positions"]
    KnownPoints --> Range["Scale Between Minimum and Maximum"]
    Range --> LineSvg["Polyline and Last-Point Circle"]
    VariantCheck -->|"bars"| Slots["Create Equal Period Slots"]
    Slots --> ZeroScale["Scale Against Highest Non-Negative Value"]
    ZeroScale --> BarSvg["Rectangles and Baseline Stubs"]
```

## Loading and Empty States

Trendline Ui uses the shared loading scope rather than a local asynchronous request. This allows a page or host component to control loading consistently:

- When a loading scope is active, the component renders a fixed-size skeleton and an empty change slot.
- When `values` is empty outside a loading scope, it renders an empty fixed-size box and no change.
- Once values arrive, the chart occupies the same dimensions, minimizing layout movement.

`TrendHistory` adds a second loading mechanism for its rows. When `rows` is `null`, it renders the requested number of loading rows. Each cell produces a text-line skeleton sized according to its alignment. If `error` is present, the grid is replaced by the error message; trailing `children` remain available for supporting content in either state.

```mermaid
stateDiagram-v2
    [*] --> LoadingScope
    LoadingScope --> LoadedValues: Scope ends
    LoadingScope --> LoadingScope: Skeleton keeps size
    LoadedValues --> Empty: Values array is empty
    LoadedValues --> Rendered: Values are available
    Rendered --> HistoryClosed: No details
    Rendered --> HistoryClosed: Details supplied but closed
    HistoryClosed --> HistoryLoading: Details opens with null rows
    HistoryLoading --> HistoryReady: Rows arrive
    HistoryLoading --> HistoryError: Error supplied
    HistoryReady --> HistoryClosed: Tooltip closes
    HistoryError --> HistoryClosed: Tooltip closes
```

## History Card

`TrendHistory` is intentionally generic so callers can choose the row data and formatting. It accepts:

- `title`: visible heading for the history.
- `columns`: ordered labels, with optional right alignment for numeric columns.
- `rows`: a two-dimensional array of React nodes, or `null` while loading.
- `loadingRows`: number of skeleton rows to reserve while loading.
- `error`: replacement text when the history cannot be read.
- `children`: optional content after the grid, such as attribution or a link.

The grid uses the first column as flexible space and the remaining columns as automatic-width columns. Right-aligned cells use tabular numerals, which keeps numeric values visually aligned as they change. The loading and loaded row structures use the same number of rows supplied by the caller, helping the tooltip maintain a stable height.

## Accessibility and Interaction

Trendline Ui includes several interaction safeguards for dense parent layouts:

- The inline SVGs are decorative and hidden from assistive technology.
- The surrounding element exposes an accessible label containing the metric label, number of values, and formatted delta when known.
- Without details, the trend is exposed as an image-like presentation.
- With details, it becomes a keyboard-focusable button-like trigger and declares a dialog relationship.
- The focus-visible ring is applied to the trigger when history is available.
- Clicking the trend stops propagation so an enclosing clickable card or table row does not also activate.
- FloatingTooltip is responsible for opening the details content on hover and focus.

The label describes the trend at a summary level. Consumers that need precise per-period values should provide the history card through `details` rather than relying on the compact SVG alone.

## Integration Guidance

Use the component when a metric benefits from a compact recent-history cue. Select the visualization based on the metric's semantics:

- Use the default line for levels and continuously interpreted values.
- Use bars for counts by day, period, or discrete event bucket.
- Set `higherIsBetter` explicitly when a positive delta is desirable; do not rely on the default for business metrics.
- Preserve unknown values as `null` instead of converting them to zero.
- Pass an explicit `change` when the displayed delta comes from a different comparison than the final two points.
- Provide `details` only when a useful history view exists. Otherwise the component remains a non-interactive visual.
- Use `TrendHistory` for consistent loading, error, alignment, and row sizing in the details card.

A representative integration pattern is:

```tsx
<Trendline
  values={[12, 14, null, 18]}
  label="Online devices"
  higherIsBetter
  details={() => (
    <TrendHistory
      title="Online devices history"
      columns={[{ label: "Day" }, { label: "Devices", align: "right" }]}
      rows={historyRows}
      loadingRows={4}
      error={historyError}
    />
  )}
/>
```

The example shows the public composition pattern; the actual history acquisition remains the host application's responsibility. In particular, the details callback is the appropriate boundary for a lazy read, while `Trendline` itself remains free of transport and cache concerns.

## Performance Characteristics

The implementation is lightweight by design:

- It uses inline SVG rather than a charting library.
- Geometry calculations are synchronous and proportional to the number of supplied values.
- Unknown values are filtered for line points but do not require data transformation by the caller.
- Full history content is deferred until the details card opens.
- Fixed dimensions and skeletons reduce layout shift in tables and cards.

For very large histories, keep the compact `values` array bounded to the visible trend window and load detailed history separately through the lazy `details` callback.

## Maintenance Notes

When changing this module, preserve the following contracts:

- Keep `SPARK_W` and `SPARK_H` behavior consistent with the fixed visual footprint unless the surrounding layout contract is intentionally changed.
- Preserve `null` as unknown across both line and bar variants.
- Keep tone decisions semantic and based on `higherIsBetter`; do not infer business meaning from metric names.
- Continue using ODS semantic classes for defaults and overrides.
- Keep details lazy so lists with many trendlines do not mount every history view.
- Keep the accessible label synchronized with any change-formatting behavior.
- Treat the source implementation as part of the OpenFrame OSS Library artifact consumed by this application; changes to the shared component should be coordinated with that library's release or preview version.

## Source Reference

The complete implementation and inline API comments are maintained in the OpenFrame OSS Library:

- [Trendline Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/trendline.tsx)

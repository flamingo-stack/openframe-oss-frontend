# Ui Trendline

The Ui Trendline module provides compact trend visualization for tables, statistic cards, and other dense interfaces. It combines an inline SVG sparkline, a formatted change value, semantic trend coloring, loading-state geometry, and an optional lazy-loaded history card.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in [`trendline.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/trendline.tsx).

## Purpose and Scope

Ui Trendline is designed for a single metric cell rather than a full analytics chart. It answers three compact questions:

- What are the recent values?
- How did the latest value change from the previous value?
- Is that change positive, negative, or neutral for this metric?

The component intentionally has no chart-library dependency. It renders a fixed-size `56 × 16` SVG sparkline, formats the change beside it, and can mount a full history only when a user opens the hover card.

## Architecture Overview

```mermaid
flowchart TD
    Input["Trendline Props"] --> State["Loading Scope Check"]
    State --> Loading["Fixed-Size Skeleton"]
    State --> Empty["Fixed-Size Empty Box"]
    State --> Values["Value and Delta Resolution"]
    Values --> Tone["Tone Resolution"]
    Values --> Points["Sparkline Point Mapping"]
    Tone --> Spark["Inline SVG Sparkline"]
    Points --> Spark
    Tone --> Change["Formatted Change"]
    Spark --> Line["Accessible Trendline"]
    Change --> Line
    Line --> Details{“History Details?”}
    Details -->|"No"| Output["Inline Metric Cell"]
    Details -->|"Yes"| Tooltip["Floating Tooltip"]
    Tooltip --> History["TrendHistory Grid"]
    History --> Lazy["Lazy Details Renderer"]
```

The implementation is organized around four responsibilities:

1. **Presentation** — `Trendline` lays out the sparkline and change value.
2. **Numerical transformation** — `trendlinePoints` maps known values into the SVG coordinate space.
3. **Semantic interpretation** — `trendTone`, `trendToneClass`, and `TREND_TONES` translate a delta into a visual meaning.
4. **History presentation** — `TrendHistory` renders loading, error, and loaded states for the optional detail card.

## Component Relationships

```mermaid
flowchart LR
    Trendline["Trendline"] --> Spark["Spark SVG"]
    Trendline --> Format["formatTrendChange"]
    Trendline --> Tone["trendToneClass"]
    Trendline --> Tooltip["FloatingTooltip"]
    Tooltip --> TrendDetails["TrendDetails"]
    TrendDetails --> History["TrendHistory"]
    TrendHistory --> Cell["TrendHistoryCell"]
    Trendline --> LoadingScope["useLoadingScope"]
    TrendHistory --> LoadingWhen["LoadingWhen"]
    LoadingScope --> Skeleton["UnifiedSkeleton and TextLineSkeleton"]
```

`Trendline` and `TrendHistory` are the public React components. The remaining exported functions and constant are reusable calculation and styling primitives. `Spark`, `TrendDetails`, and `TrendHistoryCell` are internal implementation details.

## Public API

### `Trendline`

`Trendline` accepts the following properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `values` | `ReadonlyArray<number \| null>` | Required | Recent values in oldest-first order. A `null` value means that the value is unknown. An empty array means no history. |
| `label` | `string` | Required | Accessible metric name and subject of the optional history card. |
| `change` | `number \| null` | Derived | Explicit change to display. When omitted, the component derives the last value minus the preceding value when both are known. |
| `higherIsBetter` | `boolean` | `false` | Controls whether a positive change receives the positive or negative tone. |
| `tones` | `Partial<Record<TrendTone, string>>` | `{}` | Per-instance overrides for semantic text classes. |
| `details` | `() => ReactNode` | `undefined` | Lazy renderer for the hover-card body. It is mounted only while the card is open. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `'top'` | Placement passed to the floating tooltip. |

### `TrendHistory`

`TrendHistory` is intended to be passed through `Trendline`'s `details` property. It accepts:

| Property | Type | Description |
| --- | --- | --- |
| `title` | `string` | Title shown above the history grid. |
| `columns` | `TrendHistoryColumn[]` | Grid columns. The first column occupies the flexible width; later columns use automatic widths. |
| `rows` | `ReactNode[][] \| null` | One row per historical value. `null` means the history is loading. |
| `loadingRows` | `number` | Number of skeleton rows to reserve while the history loads. |
| `error` | `string \| null` | Error message shown instead of the grid. |
| `children` | `ReactNode` | Optional content rendered after the grid, such as attribution or a link. |

Each `TrendHistoryColumn` has a required `label` and an optional `align` value of `left` or `right`. Right-aligned columns use tabular numerals and are appropriate for numeric values.

### Calculation Primitives

#### `formatTrendChange`

`formatTrendChange(change)` returns a signed display string:

- Positive values use a plus sign, such as `+3`.
- Negative values use a typographic minus sign, such as `−2`.
- Zero is rendered as `0`.
- Absolute values are formatted through the shared `formatNumber` utility.

#### `trendTone`

`trendTone(change, higherIsBetter)` returns one of `positive`, `negative`, or `neutral`.

- `null` and `0` are always `neutral`.
- A positive change is `positive` when `higherIsBetter` is true.
- A positive change is `negative` when `higherIsBetter` is false.
- Negative changes invert the positive and negative result.

This default treats an increase as worse, which suits problem counts and error metrics. Set `higherIsBetter` to true for metrics such as revenue or online-device counts.

#### `trendToneClass`

`trendToneClass` resolves the class for a change. It first checks the per-instance `tones` override and then falls back to `TREND_TONES`:

| Tone | Default class |
| --- | --- |
| `positive` | `text-ods-success` |
| `negative` | `text-ods-error` |
| `neutral` | `text-ods-text-secondary` |

The component expects ODS semantic classes rather than raw color values. This keeps the visualization compatible with the host application's theme.

#### `trendlinePoints`

`trendlinePoints(values)` returns `{ x, y }` coordinates for known values only. The mapping has these properties:

- The oldest value is on the left and the newest value is on the right.
- `null` values are skipped rather than plotted as zero.
- The series is scaled against its own minimum and maximum.
- A flat series is centered vertically.
- A single value is centered horizontally.
- The coordinate box leaves a two-unit inset around the 56-by-16 SVG.
- An input with no known values returns an empty array.

Because the scale is local to the series, a small change remains visible even when the absolute values are large. It also means that two sparklines should not be compared by pixel height alone.

## Value and Change Flow

```mermaid
sequenceDiagram
    participant Host as "Host Component"
    participant Trend as "Trendline"
    participant Points as "trendlinePoints"
    participant Tone as "trendToneClass"
    participant SVG as "Inline SVG"
    Host->>Trend: "Pass values, label, and optional change"
    Trend->>Trend: "Read latest and previous values"
    Trend->>Trend: "Derive delta when change is omitted"
    Trend->>Points: "Map known values to coordinates"
    Trend->>Tone: "Resolve semantic class"
    Points-->>SVG: "Render polyline and latest-point circle"
    Tone-->>SVG: "Apply currentColor class"
    Trend-->>Host: "Render sparkline and formatted change"
```

Change resolution follows this order:

1. If `change` is explicitly provided, including `null`, use it.
2. Otherwise, subtract the preceding value from the latest value when both are known.
3. If either required value is unknown, use `null` and render no change text.

This distinction lets a caller intentionally suppress or provide a change that is not simply the difference between the last two displayed values.

## Loading and Empty States

Ui Trendline preserves its layout while data is unavailable.

### Trendline Loading State

When `useLoadingScope()` reports loading, `Trendline` renders:

- A `UnifiedSkeleton` with the same `h-4 w-14` dimensions as the sparkline.
- An empty change-value slot with the same fixed width as loaded content.
- An aria-hidden wrapper, because the loading placeholder is not the metric itself.

The component does not calculate values or render the interactive detail trigger in this state.

### Empty Trendline State

When `values` is an empty array, the component renders the same fixed-width box without a line or change value. This prevents tables and cards from shifting when history is absent.

### History Loading State

`TrendHistory` uses `LoadingWhen` while `rows` is `null`. It creates `loadingRows` placeholder rows and each cell renders a `TextLineSkeleton`. The grid structure and row count are therefore known before the history request finishes.

### History Error State

When `error` is truthy, the history grid is replaced with the error message. Children remain rendered after the error area, allowing a caller to provide recovery or contextual content.

## Lazy History Loading

The `details` property is a function rather than an already-rendered node. The function is passed to the internal `TrendDetails` component, which is mounted only when `FloatingTooltip` opens.

This enables a history fetch or other expensive read to start on demand:

```tsx
<Trendline
  values={[12, 14, 13, 18]}
  label="Open incidents"
  details={() => (
    <TrendHistory
      title="Open incidents history"
      columns={[{ label: 'Period' }, { label: 'Count', align: 'right' }]}
      rows={historyRows}
      loadingRows={4}
      error={historyError}
    />
  )}
/>
```

The host should arrange for the data used by the details renderer to transition from `null` to loaded rows or an error message. The trendline itself does not fetch data and does not own history state.

## Accessibility and Interaction

The component has separate semantics for interactive and non-interactive use:

- Without `details`, the wrapper has `role="img"` and exposes an accessible label containing the metric label and the number of values. If a delta is known, the formatted delta is appended.
- With `details`, the wrapper has `role="button"`, `tabIndex={0}`, and `aria-haspopup="dialog"`. Keyboard focus can open the floating history card.
- The SVG itself is `aria-hidden` because the wrapper supplies the accessible description.
- A focus-visible ring is applied to the interactive trendline.
- Click propagation is stopped so pointing at a trendline inside a clickable card or table row does not also activate the surrounding surface.
- The history card uses textual headers and values rather than relying on the SVG to communicate details.

The `label` should identify the metric in user-facing language. It is used directly in the accessible name, so callers should avoid ambiguous internal identifiers.

## Styling and Layout Contracts

The implementation uses several fixed layout contracts:

- Sparkline: `h-4 w-14`, corresponding to 56 by 16 SVG units.
- Change value: fixed `w-8`, right-aligned, tabular numerals.
- Overall layout: inline flex, non-shrinking, with a small ODS spacing gap.
- History card: fixed width `w-72`, with flexible first column and automatic subsequent columns.
- Tone color: semantic ODS text classes applied to the SVG and change value.

The SVG uses `currentColor`, so the resolved tone class controls both the polyline and latest-value circle without embedding color values in the component.

## Usage Patterns

### Problem Count

For a problem metric, the default interpretation is appropriate: a rise is negative.

```tsx
<Trendline
  values={[4, 3, 5, 2]}
  label="Failed checks"
/>
```

The derived change is `−3`, and the line receives the negative tone because a lower problem count is better.

### Positive-Growth Metric

For a metric where an increase is desirable, opt into `higherIsBetter`.

```tsx
<Trendline
  values={[1200, 1280, 1350, 1425]}
  label="Monthly revenue"
  higherIsBetter
/>
```

The derived change is `+75`, and the line receives the positive tone.

### Unknown Latest Values

Unknown values remain unknown rather than being interpreted as zero.

```tsx
<Trendline
  values={[8, 9, null]}
  label="Online devices"
  higherIsBetter
/>
```

Since the latest value is unknown, the derived change is `null` and no change text is shown. Known earlier values still contribute to the sparkline.

### Explicit Change

Use `change` when the displayed delta comes from a different comparison or a server-provided calculation.

```tsx
<Trendline
  values={[18, 21, 23]}
  label="Resolved tickets"
  change={5}
  higherIsBetter
/>
```

The sparkline still uses the supplied values, while the displayed change uses the explicit value.

## Integration Guidance

When integrating Ui Trendline into a host screen:

1. Pass values in chronological order, oldest first.
2. Use `null` for unavailable values; do not substitute zero unless zero is the actual metric value.
3. Decide whether an increase is desirable and set `higherIsBetter` explicitly when the default does not match the metric.
4. Provide a stable, human-readable `label` for accessibility.
5. Use `details` only when a history card adds value. The function should render the current loading, loaded, or error state.
6. Use `TrendHistory` for consistent history-card geometry and skeleton behavior.
7. Prefer semantic ODS classes in `tones` when a local visual treatment is required.
8. Keep the trendline inside a stable-width table or card cell when possible; its own fixed geometry prevents content-driven movement.

## Behavioral Edge Cases

| Input | Result |
| --- | --- |
| `values: []` | Empty fixed-size box, no accessible metric trigger. |
| All values are `null` | Empty SVG sparkline and no change text. |
| One known value | One centered point and no derived delta. |
| Flat known series | Horizontal centered line with the latest point visible. |
| One known value among unknown values | One point at the corresponding horizontal position, with no interpolation. |
| Last two values include `null` | Derived delta is `null`; no change text is shown. |
| Explicit `change: null` | Suppresses derivation and displays no change text. |
| `higherIsBetter: false` | Positive changes are negative unless the change is zero or unknown. |
| `details` present | Keyboard and pointer interaction expose the lazy history card. |
| Loading scope active | Loaded-size skeleton replaces the trendline content. |

## Dependency and Ownership Notes

Ui Trendline is a UI component from the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend applications. The module relies on shared package facilities for number formatting, floating tooltips, loading scopes, and skeletons. It does not define a network endpoint, persistence layer, or data-fetching hook.

The host application owns metric retrieval, refresh timing, history retrieval, and error policy. Ui Trendline owns only the transformation and presentation of the values it receives.

## Source Reference

- [Ui Trendline implementation in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/trendline.tsx)

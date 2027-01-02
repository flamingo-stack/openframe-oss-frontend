# Chart

The Chart module provides a reusable React presentation layer for Recharts visualizations. It standardizes chart configuration, responsive sizing, theme-aware CSS variables, tooltip rendering, legend rendering, and the shared styling applied to Recharts primitives.

The module is implemented in the OpenFrame OSS Library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The documented source is [chart.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chart.tsx).

## Purpose and Scope

Chart is a composition layer rather than a charting engine. Recharts remains responsible for drawing axes, series, grids, and other visualization primitives. Chart supplies the surrounding contract that makes those primitives consistent across OpenFrame surfaces:

- `ChartConfig` describes labels, colors, themes, and optional icons for named data series.
- `ChartContainer` establishes the chart context, responsive layout, generated chart identity, and shared CSS variables.
- `ChartTooltip` and `ChartLegend` expose Recharts' base components under module-level names.
- `ChartTooltipContent` renders configured tooltip rows with optional indicators, labels, icons, and formatters.
- `ChartLegendContent` renders configured legend entries with optional icons.
- `ChartStyle` translates configuration into chart-scoped CSS custom properties.
- `useChart` and `getPayloadConfigFromPayload` keep configuration lookup inside the module and protect consumers from Recharts payload shape details.

The module does not fetch data, transform business records, choose a chart type, or own application state.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Feature component"] --> Config["ChartConfig"]
    Consumer --> Container["ChartContainer"]
    Container --> Context["Chart context"]
    Container --> Style["ChartStyle"]
    Container --> Responsive["Recharts ResponsiveContainer"]
    Responsive --> Primitives["Recharts chart primitives"]
    Context --> TooltipContent["ChartTooltipContent"]
    Context --> LegendContent["ChartLegendContent"]
    TooltipContent --> TooltipBase["Recharts Tooltip"]
    LegendContent --> LegendBase["Recharts Legend"]
    Style --> Variables["Chart-scoped CSS variables"]
    Variables --> Primitives
```

A consumer supplies the data and Recharts primitives as children of `ChartContainer`. The container provides the shared environment; content components use the context to resolve human-readable labels, icons, and configured colors.

## Package and Runtime Boundaries

Chart runs in the browser because its source is marked as a client module and uses React hooks. It is assembled into the frontend-core artifact rather than implemented directly in the application repository.

The relevant dependency boundary is:

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["OpenFrame frontend core package"]
    Core --> ChartModule["Chart module"]
    ChartModule --> React["React runtime"]
    ChartModule --> Recharts["Recharts"]
    ChartModule --> Styling["Shared cn utility"]
```

The frontend consumes the pinned `@flamingo-stack/openframe-frontend-core` artifact version `0.0.1124` from the package preview registry. The source implementation belongs to the OpenFrame OSS Library; application code should therefore treat the exported component contract as the integration surface.

## Core Contract: `ChartConfig`

`ChartConfig` is a string-keyed map. Each entry may contain:

| Field | Meaning |
| --- | --- |
| `label` | Optional React node used as the display label in tooltips and legends. |
| `icon` | Optional React component rendered instead of the default color marker. |
| `color` | A single color used for the entry in all themes. |
| `theme` | A map containing the `light` and `dark` theme colors. |

An entry uses either `color` or `theme`; the type prevents both forms from being supplied together. Theme keys correspond to the module's internal theme selectors: the default light context and the `.dark` selector for dark mode.

```tsx
const chartConfig = {
  requests: {
    label: 'Requests',
    color: 'hsl(var(--chart-1))',
  },
  failures: {
    label: 'Failures',
    theme: {
      light: 'hsl(var(--destructive))',
      dark: 'hsl(var(--destructive-foreground))',
    },
  },
};
```

Configuration keys are also used to produce custom properties named `--color-<key>`. A key should therefore be stable and suitable for use in a CSS custom-property name.

## `ChartContainer`

`ChartContainer` is the required outer boundary for the module's context-aware content components. It accepts normal `div` properties plus:

- `config`, the required `ChartConfig` object.
- `children`, constrained to the children accepted by Recharts `ResponsiveContainer`.
- `id`, an optional caller-provided identity used to scope generated styles.
- `className`, which is merged with the module's baseline chart classes.
- `ref`, forwarded to the outer `HTMLDivElement`.

At render time, the container:

1. Creates a stable React identifier with `useId`.
2. Builds a chart identity in the form `chart-<id>` or a sanitized value derived from the React identifier.
3. Publishes `config` through `ChartContext`.
4. Renders a `data-chart` attribute containing the chart identity.
5. Injects `ChartStyle` so configuration colors are scoped to this chart.
6. Wraps the supplied children in Recharts `ResponsiveContainer`.

The default class list establishes an aspect-video flex layout and normalizes common Recharts surfaces, axes, grid lines, cursors, dots, sectors, and layers. A consumer may append classes, but the module's base styling remains present.

## Theme-Aware Styling

`ChartStyle` filters configuration entries that define either `color` or `theme`. For each supported theme it generates rules scoped to the container's `data-chart` value:

```text
[data-chart="chart-example"] {
  --color-requests: hsl(var(--chart-1));
}

.dark [data-chart="chart-example"] {
  --color-failures: hsl(var(--destructive-foreground));
}
```

The actual selector is generated from the runtime chart identity, so one chart's custom properties do not intentionally leak into another chart. If no configuration entry contains a color or theme, `ChartStyle` renders nothing.

The style block is intentionally colocated with the chart container in the current implementation. The source marks this inline style as an existing lint exception and notes that it may be moved to the Tailwind preset or a stylesheet in a future change.

## Tooltip Components

### `ChartTooltip`

`ChartTooltip` is an alias of Recharts `Tooltip`. It preserves Recharts' tooltip behavior while giving consumers a consistent module import name.

### `ChartTooltipContent`

`ChartTooltipContent` is a context-aware content renderer intended for the Recharts `content` property. It accepts the injected Recharts tooltip values along with presentation options:

| Option | Behavior |
| --- | --- |
| `hideLabel` | Suppresses the tooltip heading. |
| `hideIndicator` | Suppresses the color or shape indicator. |
| `indicator` | Chooses `dot`, `line`, or `dashed`; defaults to `dot`. |
| `nameKey` | Selects the payload field used to resolve a configured series entry. |
| `labelKey` | Selects the payload field used to resolve the tooltip heading. |
| `labelFormatter` | Formats the resolved heading. |
| `formatter` | Replaces the default row rendering for a payload entry. |
| `color` | Overrides the indicator color. |
| `className` | Adds classes to the tooltip root. |

The renderer returns no output when the tooltip is not active or has no payload. Otherwise it:

1. Resolves the heading from `labelKey`, the first payload entry, and `ChartConfig`.
2. Applies `labelFormatter` when supplied.
3. Resolves each row's configuration using `nameKey`, `name`, `dataKey`, or `value`.
4. Uses a configured icon when available.
5. Otherwise selects an indicator color from the explicit `color`, the original row's `fill`, or the Recharts entry color.
6. Displays the configured label or payload name and a locale-formatted value.

For a single payload row with a non-dot indicator, the label is nested with that row. This keeps line and dashed indicators compact while retaining a heading for multi-row tooltips.

The tooltip payload type narrows the original data row to the only field the component reads, `fill`. This prevents Recharts' broad `any` payload type from spreading into the rest of the component.

## Legend Components

### `ChartLegend`

`ChartLegend` is an alias of Recharts `Legend`.

### `ChartLegendContent`

`ChartLegendContent` consumes the payload injected by Recharts and resolves each item through the chart configuration. It supports:

- `hideIcon`, which replaces configured icons with color markers.
- `nameKey`, which controls the payload field used for configuration lookup.
- `verticalAlign`, which defaults to `bottom` and changes the padding above or below the legend.
- `className` and standard `div` properties.

When a configured icon exists and icons are enabled, the icon is rendered. Otherwise, the legend displays a small marker using the payload's color. The visible label comes from the configured `label`; if no configured label exists, the component currently renders no fallback text for that entry.

## Configuration Lookup

`getPayloadConfigFromPayload` is the module's shared lookup helper for tooltips and legends. It accepts a `ChartConfig`, an unknown Recharts payload object, and a lookup key.

The lookup algorithm is deliberately defensive:

1. Return no configuration when the payload is not a non-null object.
2. Inspect the payload's nested `payload` object when it is also a non-null object.
3. If the requested key exists directly on the payload and contains a string, use that string as the configuration key.
4. Otherwise, if the key exists on the nested data row and contains a string, use that string.
5. Return the matching configuration entry, or fall back to the original lookup key.

This supports payloads where the series identifier is represented directly on the Recharts entry and payloads where it is present only on the original data row.

## Typical Composition

A consumer normally composes the module with a Recharts chart type and series components. The example below demonstrates the relationship without prescribing a specific chart type or data model.

```tsx
<ChartContainer config={chartConfig} className="min-h-64">
  <BarChart data={rows}>
    <CartesianGrid vertical={false} />
    <XAxis dataKey="name" />
    <YAxis />
    <ChartTooltip content={<ChartTooltipContent />} />
    <ChartLegend content={<ChartLegendContent />} />
    <Bar dataKey="requests" fill="var(--color-requests)" radius={4} />
    <Bar dataKey="failures" fill="var(--color-failures)" radius={4} />
  </BarChart>
</ChartContainer>
```

The important integration rules are:

- Place `ChartTooltipContent` and `ChartLegendContent` under `ChartContainer`; both require the chart context.
- Keep a configuration key aligned with the corresponding series `dataKey`, or provide `nameKey` and `labelKey` when the payload uses different names.
- Use the generated `--color-<key>` variables when a series should follow the configured theme.
- Let `ResponsiveContainer` determine the chart's responsive dimensions rather than placing a chart outside the container.
- Provide stable, explicit `id` values when a view contains multiple charts whose identities need to remain predictable.

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Consumer as Feature component
    participant Container as ChartContainer
    participant Recharts as Recharts
    participant Content as Tooltip or legend content
    participant Config as ChartConfig

    Consumer->>Container: Provide config and chart children
    Container->>Config: Publish config through context
    Container->>Recharts: Mount ResponsiveContainer and primitives
    Recharts-->>Content: Inject payload and display state
    Content->>Config: Resolve label, icon, and color
    Config-->>Content: Return matching entry
    Content-->>Consumer: Render configured tooltip or legend
```

The data itself is owned by the consumer. Chart only reads Recharts' injected payload and maps that payload to presentation metadata.

## State and Error Behavior

Chart has no persistent state of its own. React's generated identifier and the context value are the only internal lifecycle-dependent values.

The main explicit error is raised by `useChart` when a context-aware component is rendered outside `ChartContainer`. The error identifies the required parent boundary. Tooltip and legend content also render `null` for inactive or empty payloads, which allows Recharts to mount them safely before data is available.

The implementation avoids assuming that every tooltip entry has an original data row. Indicator color resolution checks the nested row before reading its `fill` field, so entries without a payload do not fail during rendering.

## Accessibility and Presentation Considerations

Chart delegates semantic and interaction behavior to Recharts and the consuming chart primitives. The module contributes presentation details such as readable labels, tabular numeric values, visible color markers, and theme-aware contrast choices. Consumers remain responsible for supplying meaningful series labels and any surrounding heading, summary, or alternative representation required by the host view.

Because colors are configuration-driven, a consumer should not rely on color alone to distinguish series. Configured labels, icons, tooltip text, and the underlying chart primitive should provide additional identification.

## Extension and Maintenance Guidance

When extending Chart:

- Preserve the `ChartConfig` mutual exclusion between `color` and `theme`.
- Keep payload handling defensive because Recharts payload fields are optional and data rows are application-defined.
- Reuse `getPayloadConfigFromPayload` rather than introducing a second lookup convention.
- Keep chart-scoped CSS variables scoped by `data-chart` to avoid collisions between charts.
- Use `TooltipContentProps` for tooltip content props; Recharts injects `active`, `label`, and `payload` at render time rather than exposing them through the base `Tooltip` element props.
- Preserve the context boundary and the actionable error from `useChart`.
- Maintain the existing styling contract for Recharts layers unless a change is intentionally coordinated with consuming charts.

## Summary

Chart gives OpenFrame applications a consistent, responsive wrapper around Recharts. Its central design is configuration-driven: `ChartConfig` defines visual metadata, `ChartContainer` scopes that metadata to a chart instance, and tooltip and legend content resolve the metadata from Recharts payloads. This keeps chart drawing and data ownership in feature code while centralizing theme handling, responsive layout, payload safety, and visual consistency in one reusable module.

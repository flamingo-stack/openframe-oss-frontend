# Chart

The Chart module provides a shared React charting surface for the OpenFrame frontend. It wraps Recharts with OpenFrame layout, theme-aware color variables, tooltip formatting, legend rendering, and a shared configuration context.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by the frontend application. Its source is available in [chart.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chart.tsx).

## Purpose And Scope

Chart centralizes the presentation rules needed by chart views:

- Defines series labels, icons, and colors through `ChartConfig`.
- Provides a container that establishes chart context and responsive sizing.
- Exposes Recharts tooltip and legend primitives under stable module names.
- Supplies styled tooltip and legend content that resolves series metadata from the chart configuration.
- Supports fixed colors and separate light and dark theme colors.
- Normalizes chart-library output before it reaches application-level formatters and renderers.

Chart is a presentation module. It does not fetch data, transform business records into chart rows, choose a chart type, or own application state beyond the configuration context required by its children.

## Architecture Overview

The module has one public configuration type, one context boundary, a style generator, and a set of Recharts-based rendering primitives.

```mermaid
flowchart TD
    Consumer["Feature Or Page"] --> Config["ChartConfig"]
    Consumer --> Container["ChartContainer"]
    Config --> Container
    Container --> Context["Chart Context"]
    Container --> Styles["ChartStyle"]
    Container --> Responsive["ResponsiveContainer"]
    Responsive --> Plot["Recharts Plot"]
    Context --> TooltipContent["ChartTooltipContent"]
    Context --> LegendContent["ChartLegendContent"]
    Plot --> Tooltip["ChartTooltip"]
    Plot --> Legend["ChartLegend"]
    Tooltip --> TooltipContent
    Legend --> LegendContent
```

### Module Boundaries

| Area | Responsibility | Main API |
| --- | --- | --- |
| Configuration | Describes chart series and presentation metadata | `ChartConfig` |
| Layout | Provides a responsive, aspect-ratio-based host element | `ChartContainer` |
| Theme Styling | Converts configured colors into CSS custom properties | `ChartStyle` |
| Tooltip Integration | Exposes Recharts tooltip behavior | `ChartTooltip` |
| Tooltip Presentation | Renders labels, indicators, icons, and values | `ChartTooltipContent` |
| Legend Integration | Exposes Recharts legend behavior | `ChartLegend` |
| Legend Presentation | Renders configured labels, icons, and swatches | `ChartLegendContent` |

## Dependency Relationships

Chart depends on React for composition and context, Recharts for chart primitives, and the shared `cn` utility for conditional class names.

```mermaid
flowchart LR
    React["React Runtime"] --> ChartModule["Chart Module"]
    Recharts["Recharts"] --> ChartModule
    ClassNames["Shared cn Utility"] --> ChartModule
    ChartModule --> Frontend["OpenFrame Frontend"]
```

The module imports `Legend`, `ResponsiveContainer`, and `Tooltip` from Recharts. The actual plot component, such as a bar, line, area, or pie chart, remains the responsibility of the consuming feature. Chart supplies the surrounding container and optional presentation components.

## Configuration Model

`ChartConfig` is a string-keyed map. Each key normally represents a series or data key and maps to an object with optional display metadata:

- `label`: A `ReactNode` used by tooltip and legend content.
- `icon`: A React component rendered in place of the default indicator.
- `color`: A single color used in every theme.
- `theme`: A map with `light` and `dark` values for theme-specific colors.

The `color` and `theme` alternatives are mutually exclusive at the type level. A series should provide either one fixed `color` or a complete theme map, not both.

```typescript
import type { ReactNode, ComponentType } from 'react';

type ChartConfig = {
  [key: string]: {
    label?: ReactNode;
    icon?: ComponentType;
  } & (
    | { color?: string; theme?: never }
    | { color?: never; theme: { light: string; dark: string } }
  );
};

const config: ChartConfig = {
  successful: {
    label: 'Successful',
    color: '#22c55e',
  },
  failed: {
    label: 'Failed',
    theme: {
      light: '#dc2626',
      dark: '#f87171',
    },
  },
};
```

A configuration entry does not itself draw a series. Its key must correspond to the data key used by the Recharts series or to a value resolvable from the tooltip or legend payload.

## Component Interaction

`ChartContainer` is the required context boundary for the custom tooltip and legend content. `ChartTooltipContent` and `ChartLegendContent` call the internal `useChart` hook, which throws when either component is rendered outside a container.

```mermaid
sequenceDiagram
    participant Page as "Chart Consumer"
    participant Container as "ChartContainer"
    participant Plot as "Recharts Plot"
    participant Tooltip as "ChartTooltipContent"
    participant Legend as "ChartLegendContent"

    Page->>Container: Provide config and chart children
    Container->>Container: Create chart identifier
    Container->>Container: Publish config through context
    Container->>Plot: Render children inside ResponsiveContainer
    Plot->>Tooltip: Inject active state and payload
    Tooltip->>Container: Read config from context
    Container-->>Tooltip: Return series metadata
    Plot->>Legend: Inject legend payload
    Legend->>Container: Read config from context
    Container-->>Legend: Return series metadata
```

## Rendering And Data Flow

The normal render path is:

1. A feature builds chart rows and a `ChartConfig` map.
2. The feature renders `ChartContainer` with the configuration and a Recharts chart as its child.
3. The container creates an identifier using the caller-provided `id` or React's `useId` value.
4. `ChartStyle` emits theme selectors and series-specific CSS variables when colors are configured.
5. Recharts renders the plot within `ResponsiveContainer`.
6. Recharts injects tooltip and legend payloads into the corresponding custom content components.
7. The custom content resolves each payload item back to `ChartConfig` and renders the configured label, icon, color, or formatted value.

```mermaid
flowchart TD
    Rows["Chart Data Rows"] --> Plot["Recharts Plot"]
    Config["ChartConfig"] --> Style["Theme CSS Variables"]
    Config --> Resolver["Payload Config Resolver"]
    Plot --> Payload["Tooltip Or Legend Payload"]
    Payload --> Resolver
    Resolver --> Presentation["Styled Tooltip Or Legend"]
    Style --> Presentation
```

## ChartContainer

`ChartContainer` is a forwarded-ref `div` that accepts normal `div` properties plus:

- `config`: Required `ChartConfig` used by descendant presentation components.
- `children`: Recharts content rendered inside `ResponsiveContainer`.
- `id`: Optional stable identifier used in the generated `data-chart` attribute.
- `className`: Optional classes merged with the module's default chart styles.

The generated identifier has the form `chart-<id>` when `id` is supplied. Without an explicit identifier, the component derives one from `useId` and removes colon characters. The identifier scopes the generated CSS rules to the current chart instance.

The default container styles establish an aspect-video layout and normalize common Recharts elements. They remove unwanted outlines, map neutral chart strokes to OpenFrame border colors, and align axis and cursor colors with the surrounding design system. A caller can add classes without replacing these defaults.

## Theme Styling

`ChartStyle` translates configured colors into CSS variables scoped to the chart container:

- Fixed colors are used for both light and dark themes.
- Theme-specific entries use the `light` and `dark` values from the configuration.
- Each series becomes a variable named `--color-<key>`.
- Light rules target the chart data attribute directly.
- Dark rules target the same attribute beneath the `.dark` selector.

The generated variables are useful when chart series styles are expressed through CSS classes or when a tooltip indicator needs to match a series. `ChartStyle` returns no style element when no configuration entry supplies a color or theme.

Because the rules are scoped by the generated chart identifier, two charts can use the same series names with different colors without overwriting one another.

## Tooltip APIs

### ChartTooltip

`ChartTooltip` is the Recharts `Tooltip` component re-exported under the module's naming convention. Use it to configure tooltip behavior such as activation, placement, and the custom `content` renderer.

### ChartTooltipContent

`ChartTooltipContent` is a forwarded-ref `div` designed to be passed as Recharts tooltip content. In addition to ordinary `div` properties and Recharts content properties, it supports:

- `hideLabel`: Suppresses the tooltip heading.
- `hideIndicator`: Suppresses the color indicator when no configured icon is available.
- `indicator`: Selects `dot`, `line`, or `dashed` indicator styling. The default is `dot`.
- `nameKey`: Selects the payload field used to resolve the series configuration.
- `labelKey`: Selects the payload field used to resolve the tooltip heading.
- `formatter`: Uses the Recharts formatter contract to render a custom row.
- `labelFormatter`: Renders a custom tooltip heading.
- `color`: Overrides the indicator color for rendered rows.

The component returns no output when the tooltip is inactive or has no payload. For active payloads it resolves the series configuration using, in order, the requested key and the payload's data key or name. It then chooses the configured icon or renders an indicator using the configured color, the original datum's `fill`, or the Recharts item color.

When one payload item is present and the indicator is not a dot, the tooltip heading is nested with the row content. This keeps line and dashed indicators compact while preserving the label context.

Values are rendered with `toLocaleString()` when no custom formatter is supplied. The check is intentionally truthy-based in the implementation, so consumers should provide meaningful non-zero display values or use a formatter when zero values must be shown explicitly.

## Legend APIs

### ChartLegend

`ChartLegend` is the Recharts `Legend` component re-exported by the module.

### ChartLegendContent

`ChartLegendContent` is a forwarded-ref `div` intended for Recharts legend content. It supports:

- `hideIcon`: Replaces configured icons with no icon and suppresses the default color swatch.
- `nameKey`: Selects the payload field used to resolve a configuration entry.
- `verticalAlign`: Supports `top`, `middle`, and `bottom`; the default is `bottom`.
- `className`: Adds caller-specific presentation classes.

The component returns no output when Recharts supplies an empty payload. Otherwise, each legend entry is resolved against the chart configuration. A configured icon is preferred; when no icon is available, the component renders a small swatch using the payload color. The configured label is displayed beside the icon or swatch.

## Payload Resolution

The private `getPayloadConfigFromPayload` helper bridges Recharts payload shapes and the configuration map. It accepts an unknown payload and safely handles non-object values. It can resolve a configuration entry from either:

1. A string-valued key directly on the payload entry.
2. A string-valued key on the original data row nested in `payload`.
3. The requested configuration key as a fallback.

This accommodates payloads where a series name is represented by an alias in the original row while preventing unsafe property access. If no exact alias is found, the requested key is used as the final lookup.

## Integration Pattern

A consuming feature generally supplies the actual Recharts plot and connects the module's primitives as follows:

```tsx
<ChartContainer config={config}>
  <BarChart data={rows}>
    <CartesianGrid />
    <XAxis dataKey="period" />
    <YAxis />
    <ChartTooltip content={<ChartTooltipContent />} />
    <ChartLegend content={<ChartLegendContent />} />
    <Bar dataKey="successful" fill="var(--color-successful)" />
    <Bar dataKey="failed" fill="var(--color-failed)" />
  </BarChart>
</ChartContainer>
```

The example demonstrates the intended division of responsibility: the feature owns row shape and plot series, while Chart owns responsive layout, configuration lookup, theme variables, and shared presentation.

## Accessibility And Robustness Considerations

- Use meaningful `label` values because they are the primary human-readable names shown in tooltips and legends.
- Prefer a stable `id` when a chart is referenced by external styles or test selectors.
- Keep tooltip and legend content inside `ChartContainer` so the configuration context is available.
- Use `formatter` for domain-specific value formatting, especially when zero, currency, or unit-sensitive values must be displayed precisely.
- Supply theme colors with sufficient contrast against both chart surfaces.
- Use configured icons only when they remain understandable at the small sizes used by tooltip and legend rows.
- Keep payload keys aligned with the configuration keys, or provide `nameKey` and `labelKey` when the chart uses aliases.

## Failure Modes And Diagnostics

| Symptom | Likely Cause | Diagnostic Or Fix |
| --- | --- | --- |
| Tooltip or legend throws a context error | Custom content is outside `ChartContainer` | Render the content as a descendant of the container. |
| Tooltip or legend has no label | Payload key does not match `ChartConfig` | Align the series key or configure `nameKey` and `labelKey`. |
| Colors do not change with theme | A fixed `color` was supplied | Use a `theme` entry with both `light` and `dark` values. |
| A chart's CSS affects another chart | A caller bypassed the generated scope or reused custom global rules | Keep series rules under the container's `data-chart` scope. |
| Custom tooltip formatter behaves unexpectedly | The formatter assumes the wrong fifth argument | Follow Recharts' formatter contract; the fifth argument is the complete payload list. |
| Indicator color is missing | The payload has no configured color, datum fill, or item color | Configure a color or pass the tooltip `color` override. |

## Testing Guidance

Tests for consumers should cover the integration contract rather than Recharts internals:

- Render custom tooltip and legend content inside `ChartContainer`.
- Verify configured labels and icons are used for matching payload keys.
- Verify fixed colors and light or dark theme colors produce the expected chart variables.
- Verify empty and inactive payloads render no tooltip or legend content.
- Verify custom formatter and label formatter callbacks receive the expected values.
- Verify payloads with missing nested data do not throw.
- Verify an explicit container `id` produces a stable chart scope.

## Public API Summary

| Export | Kind | Description |
| --- | --- | --- |
| `ChartConfig` | Type | Series-keyed labels, icons, and color configuration. |
| `ChartContainer` | Component | Context provider, responsive chart host, and style scope. |
| `ChartTooltip` | Component | Recharts tooltip primitive. |
| `ChartTooltipContent` | Component | Shared tooltip content renderer. |
| `ChartLegend` | Component | Recharts legend primitive. |
| `ChartLegendContent` | Component | Shared legend content renderer. |
| `ChartStyle` | Component | Theme-scoped chart color variable generator. |

## Source And Ownership

Chart is supplied by the OpenFrame frontend core library rather than implemented directly in the application repository. Changes to the component implementation, its public type, or its Recharts integration should be made in the linked library source and then consumed through the frontend's pinned library artifact.

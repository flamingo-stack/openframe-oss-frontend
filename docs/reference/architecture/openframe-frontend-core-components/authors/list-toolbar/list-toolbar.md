# List Toolbar

The List Toolbar module provides a small, reusable React layout component for placing a list summary beside its search control. It belongs to the shared list-search component family in the OpenFrame Frontend Core library and is consumed by applications built from that library, including this repository's web applications.

The component deliberately owns layout only. It does not implement searching, filtering, pagination, data loading, or query state. The parent supplies the summary and search UI as React nodes, allowing the same toolbar to support different list domains and search implementations.

## Module Overview

| Item | Details |
| --- | --- |
| Component | `ListToolbar` |
| Props contract | `ListToolbarProps` |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/components/shared/list-search/list-toolbar.tsx` |
| Runtime shape | React function component |
| Primary responsibility | Responsive placement of a list summary and search field |
| State ownership | None; state remains with the supplied children and parent |

The implementation is provided by the OpenFrame OSS Library and consumed through the frontend-core artifact pinned by this repository. The source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/list-search/list-toolbar.tsx).

## Architecture Overview

`ListToolbar` is a presentation boundary between a list page and its search control. The list page owns content and state, while the toolbar chooses a responsive arrangement and renders the supplied nodes without inspecting or modifying them.

```mermaid
flowchart LR
    ListPage["List page"] --> Toolbar["ListToolbar"]
    ListPage --> Summary["Summary React node"]
    ListPage --> Search["Search React node"]
    Summary --> Toolbar
    Search --> Toolbar
    Toolbar --> Layout["Responsive toolbar row"]
    Layout --> ListContent["List content"]
```

The component is intentionally generic:

- `summary` may be text, a count component, a status indicator, or another React node.
- `children` is expected to be the list search field or a closely related search control.
- `oneRow` selects one of two predefined responsive layout policies.
- The toolbar does not call APIs, read browser state, or manage search events.

## Component API

### ListToolbarProps

The `ListToolbarProps` interface contains three properties.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `summary` | `ReactNode` | Required | Content describing what the list currently contains, such as `57 stories`. |
| `children` | `ReactNode` | Required | The search field or search control rendered at the opposite side of the toolbar. |
| `oneRow` | `boolean` | `false` | Selects the compact single-row behavior instead of the default stacked behavior. |

The component accepts `ReactNode` rather than a string for both visible regions. This permits callers to add formatting, icons, accessibility text, counters, or a complete search component without expanding the toolbar API.

### Rendering Contract

The function selects a layout configuration and renders two wrapper elements:

1. An outer `div` receives the selected row classes.
2. A nested `div` receives the selected search-region classes and contains `children`.
3. `summary` is rendered directly before the nested search region.

```typescript
export interface ListToolbarProps {
  summary: ReactNode;
  children: ReactNode;
  oneRow?: boolean;
}

export function ListToolbar({
  summary,
  children,
  oneRow = false,
}: ListToolbarProps) {
  const layout = oneRow ? ONE_ROW : STACKED;

  return (
    <div className={layout.row}>
      {summary}
      <div className={layout.search}>{children}</div>
    </div>
  );
}
```

The example above describes the public rendering contract. Consumers should import the component from the frontend-core package rather than copy its implementation into an application.

## Layout Modes

The module defines two immutable layout configurations: `STACKED` and `ONE_ROW`. Both use responsive utility classes and the project's spacing CSS variables.

### Stacked Mode

Stacked mode is the default because `oneRow` defaults to `false`.

- On narrow screens, the summary and search region are arranged vertically.
- The regions are separated by the small system spacing token.
- The search region fills the available width.
- At the `content-md` breakpoint, the layout becomes a horizontal row.
- On wider screens, the summary and search region are vertically centered and spaced apart.
- The search region uses a fixed width of `w-80` from the medium content breakpoint onward.

This mode is appropriate when the summary should remain visible above a full-width mobile search field.

```mermaid
flowchart TD
    NarrowStacked["Narrow viewport"] --> SummaryTop["Summary"]
    SummaryTop --> SearchFull["Full-width search"]
    WideStacked["Medium or wider viewport"] --> SummaryAndSearch["Summary and search in one row"]
    SummaryAndSearch --> SearchFixed["Search width: w-80"]
```

### One-Row Mode

When `oneRow` is `true`, the component uses the `ONE_ROW` configuration.

- The outer row has a fixed height of `h-11` below the medium content breakpoint and `h-12` at the medium breakpoint.
- The row is positioned relatively so the narrow-screen search region can overlay it.
- On narrow screens, the search region is absolutely positioned across the row with `inset-0`.
- At the medium breakpoint, the search region becomes a fixed-width region with `w-96`.
- At the large content breakpoint, the search region uses half of the available row width with `w-1/2`.
- The search region does not shrink at medium and larger widths.

This mode is intended for a collapsible search control that appears as a magnifier on a phone and expands over the row when opened. The component does not implement that collapse behavior; it provides the positioning envelope expected by the supplied child.

```mermaid
flowchart TD
    NarrowOneRow["Narrow viewport"] --> OverlaySearch["Search overlays the toolbar row"]
    MediumOneRow["Medium viewport"] --> FixedSearch["Search width: w-96"]
    LargeOneRow["Large viewport"] --> HalfSearch["Search width: w-1/2"]
```

## Responsive Behavior

The two layout policies can be compared as follows.

| Viewport | Default stacked mode | `oneRow` mode |
| --- | --- | --- |
| Narrow content width | Column layout, full-width search | One row, search positioned over the row when opened |
| Medium content width | Horizontal row, search width `w-80` | Fixed-height row, search width `w-96` |
| Large content width | Horizontal row, search width `w-80` | Search occupies half of the row |

The breakpoints are expressed through the project's `content-md` and `content-lg` variants. The component does not calculate viewport dimensions in JavaScript, so layout changes remain CSS-driven and do not require resize listeners or local state.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Parent as List page
    participant Toolbar as ListToolbar
    participant Child as Search child
    participant Browser as Browser layout engine

    Parent->>Toolbar: Provide summary, children, and optional oneRow
    Toolbar->>Toolbar: Select STACKED or ONE_ROW
    Toolbar->>Child: Render children inside search wrapper
    Toolbar->>Browser: Apply responsive row and search classes
    Browser-->>Parent: Display summary and search in the selected layout
```

The rendering flow has no asynchronous step. A change to `oneRow`, `summary`, or `children` causes a normal React render, and CSS determines the final responsive presentation.

## Data and State Boundaries

`ListToolbar` has no data pipeline of its own.

```mermaid
flowchart LR
    SearchState["Parent search state"] --> SearchControl["Supplied search control"]
    SearchControl --> ToolbarChild["ListToolbar children"]
    ToolbarChild --> ToolbarLayout["ListToolbar layout"]
    SummaryState["Parent list state"] --> SummaryNode["Supplied summary"]
    SummaryNode --> ToolbarLayout
    ToolbarLayout --> RenderedRow["Rendered toolbar"]
```

Responsibilities remain separated:

- The parent determines the current list summary and search state.
- The search child handles input, focus, suggestions, and query events where applicable.
- `ListToolbar` determines only placement and responsive sizing.
- The list view handles the resulting query, data fetching, empty states, and result rendering.

This separation makes the toolbar safe to reuse with different list-search controls. It also prevents layout concerns from becoming coupled to a particular data source or search protocol.

## Integration Guidance

A consumer normally supplies a summary and a search component as children. The exact search implementation is application-specific and should provide the behavior expected by its list page.

```tsx
<ListToolbar
  summary={<span>{resultCount} stories</span>}
  oneRow={isCompactToolbar}
>
  <ListSearchBar collapsible={isCompactToolbar} oneRow={isCompactToolbar} />
</ListToolbar>
```

When integrating the component:

1. Keep list count and summary computation in the parent list view.
2. Pass the search control as `children` so the toolbar can size its wrapper correctly.
3. Use `oneRow` only when the child supports the corresponding compact or collapsible interaction.
4. Avoid adding data-fetching or query transformation logic to the toolbar wrapper.
5. Ensure the supplied search control remains usable when its wrapper is full width on narrow screens or constrained at larger widths.

The `ListSearchBar` name shown in the example identifies the adjacent shared list-search concept from the module tree. Its detailed behavior is separate from the `ListToolbar` layout contract.

## Dependencies and System Context

The module is part of the `openframe-frontend-core-components` family in the OpenFrame OSS Library. This repository consumes the published frontend-core package through the pinned package preview version recorded in its ecosystem metadata.

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend app"] --> FrontendCore["openframe-frontend-core"]
    FrontendCore --> ListToolbarModule["ListToolbar module"]
    ListToolbarModule --> React["React rendering primitives"]
    ListToolbarModule --> UtilityClasses["Responsive utility classes"]
    ListToolbarModule --> SpacingTokens["Spacing CSS variables"]
```

The direct implementation dependencies are intentionally small:

- `ReactNode` is imported as a type from React.
- The output uses standard `div` elements and `className` values.
- Responsive behavior relies on existing utility-class and design-token conventions.
- No frontend hooks, context providers, network clients, NATS services, or OpenFrame domain types are referenced by this file.

## Accessibility Considerations

The toolbar does not create interactive elements itself, so accessibility behavior primarily comes from the supplied `summary` and search child.

- The search child should expose an accessible name and preserve keyboard focus behavior when it expands in `oneRow` mode.
- Summary content should communicate the current list context without relying only on color or visual position.
- When the child overlays the row on narrow screens, its focus and dismissal behavior should remain understandable to keyboard and assistive-technology users.
- Consumers should avoid placing unrelated interactive controls inside the search region unless their sizing and focus order are intentional.

Because the toolbar only wraps caller-provided nodes, it should not add redundant labels or manipulate ARIA state that belongs to the search control.

## Maintenance Notes

The main invariants to preserve are:

- `summary` remains before the search wrapper in document order.
- `children` remains inside the wrapper whose width and positioning are controlled by the selected layout.
- `oneRow` continues to default to `false` for backward-compatible stacked behavior.
- The `content-md` and `content-lg` breakpoint variants remain consistent with the frontend design system.
- Spacing continues to use the existing CSS variables rather than hard-coded design values.

Changes to the search child contract may require coordinated updates to the `oneRow` positioning rules. Changes to the design system's content breakpoints or spacing variables should be reviewed against both layout modes.

## Testing Focus

Tests or visual checks for this module should verify:

1. The summary renders in the first region.
2. The supplied child renders in the search region.
3. The default mode uses the stacked configuration on narrow screens.
4. The default mode becomes a two-sided row at the medium breakpoint.
5. `oneRow={true}` selects the compact fixed-height configuration.
6. The one-row search region overlays the row on narrow screens.
7. Medium and large one-row widths use the expected fixed and fractional sizing.
8. Updating `summary`, `children`, or `oneRow` updates the rendered output without internal state leakage.

## Source Reference

- [List Toolbar source in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/list-search/list-toolbar.tsx)

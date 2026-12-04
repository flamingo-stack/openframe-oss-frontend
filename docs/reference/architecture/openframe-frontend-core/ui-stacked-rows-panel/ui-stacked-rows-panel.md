# Ui Stacked Rows Panel

The Ui Stacked Rows Panel module provides a reusable React presentation component for displaying related values in a single bordered card. It supports full-width detail rows, multi-column rows, arbitrary nested content, loading placeholders, responsive column visibility, external value links, and a synchronized fade preview for long lists.

The module is implemented by the OpenFrame Frontend Core library and consumed by the OpenFrame OSS Frontend application. Its implementation is available in [`stacked-rows-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/stacked-rows-panel.tsx).

## Purpose And Scope

Ui Stacked Rows Panel standardizes detail-oriented card layouts that would otherwise require repeated row, cell, spacing, border, and skeleton markup. The component is intentionally data-driven:

- A panel receives an ordered `rows` array.
- A row can contain one or more `PanelColumn` values.
- A row can instead render arbitrary `content`, such as a nested table.
- Loading and loaded states use the same row geometry wherever possible.
- A preview can constrain the visible list while retaining the measured card height.

The module is a presentation layer. It does not fetch data, transform API responses, manage pagination, or perform mutations. Callers own data retrieval and pass the resulting display model to the panel.

## Architecture Overview

The implementation is a small composition of a public panel component, row and cell renderers, and shared loading and preview primitives from OpenFrame Frontend Core.

```mermaid
flowchart TD
    Caller["Feature Or Page"] --> Panel["StackedRowsPanel"]
    Panel --> Frame["PanelFrame"]
    Frame --> Card["Bordered Card"]
    Panel --> Preview["FadePreview"]
    Panel --> RowView["PanelRowView"]
    RowView --> Cell["PanelCell"]
    Cell --> Value["CellValue"]
    Value --> Link["Optional External Link"]
    RowView --> LoadingItems["LoadingItems"]
    LoadingItems --> Skeleton["TextLineSkeleton"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `StackedRowsPanel` | Selects loading or loaded rendering, creates loading markers, and optionally wraps the card in a preview. |
| `PanelFrame` | Places the optional uppercase title above the card while preserving the caller's class name. |
| `PanelRowView` | Renders one loaded row, one arbitrary-content row, or one loading row. |
| `PanelCell` | Applies column width, alignment, responsive visibility, and custom-content handling. |
| `CellValue` | Renders the value, label, icons, external link, truncation or wrapping, and null-aware skeleton bars. |
| `LoadingItems` | Repeats a loading row for the requested loading count. |
| `TextLineSkeleton` | Draws value and label placeholder bars using the corresponding text styles. |
| `FadePreview` | Shows a limited number of rows and fades or expands the remainder. |

## Data Model

### PanelColumn

`PanelColumn` describes one visual cell in a multi-column row.

| Property | Meaning |
| --- | --- |
| `key` | Stable identity used when rendering the column list. |
| `content` | Custom content such as a tag, avatar, button, or composite node. It takes precedence over `value` and `label`. |
| `value` | Primary value rendered with the OpenFrame h4 text treatment. A `null` value becomes a value skeleton inside a loading scope. |
| `label` | Secondary text rendered below the value with the h6 text treatment. A `null` label becomes a label skeleton inside a loading scope. |
| `wrap` | Allows the value and label to wrap instead of using one-line truncation. |
| `icon` | Icon placed before the primary value. |
| `leadingIcon` | Icon placed before the complete value and label stack. |
| `href` | Makes the value an external link opened in a new tab. |
| `width` | Tailwind width class. The default is `flex-[1_0_0] min-w-0`. |
| `align` | `left`, `center`, or `right`; defaults to `left`. |
| `hideAt` | `md`, `lg`, or `xl`; hides the column below the selected content breakpoint. |

A column should use `content` when the displayed value is not naturally represented by a primary value and secondary label. When `content` is absent, `CellValue` controls the standard value-and-label layout.

### PanelRow

`PanelRow` describes one horizontal unit in the card.

| Property | Meaning |
| --- | --- |
| `id` | Stable identity used when rendering rows. |
| `columns` | One column creates a full-width title and subtitle row. Multiple columns create a joined columns row. |
| `content` | Arbitrary row content. It takes precedence over `columns` and is useful for nested tables or edge-to-edge content. |
| `className` | Per-row class overrides, including height, padding, or nested-content adjustments. |

An arbitrary-content row does not receive a fixed row height. Its content determines its size unless the caller supplies an override. This is important for nested tables and other content whose height is not known by the panel.

### StackedRowsPanelProps

| Property | Meaning |
| --- | --- |
| `rows` | Ordered loaded rows. |
| `title` | Optional uppercase caption rendered above the card. |
| `className` | Class name applied to the outer frame. |
| `skeleton` | Defines default loading shape: number of rows, number of columns per loading row, and whether labels are shown. |
| `listItems` | Adds `data-loading-item` to rows in both loading and loaded forms, identifying the panel as a read list. |
| `loading` | Explicitly requests the loading form and ignores loaded rows for rendering. |
| `loadingRows` | Number of rows to draw while loading. It takes precedence over the preview and skeleton row counts. |
| `previewRows` | Number of rows to show before the `FadePreview` expansion behavior is used. |

## Rendering Modes

### Loaded Fixed-Field Panel

When `loading` is false and the panel is not in a loading scope with an empty row list, the panel maps each supplied row to `PanelRowView`. Rows preserve their input order. A row with one column uses the full-width row style, while a row with multiple columns uses the joined columns style.

```mermaid
flowchart LR
    Rows["rows[]"] --> RowMap["Map By Stable Row ID"]
    RowMap --> ContentCheck{{"Has Arbitrary Content?"}}
    ContentCheck -->|"Yes"| ContentRow["Render Edge-To-Edge Content"]
    ContentCheck -->|"No"| ColumnCount{{"One Column?"}}
    ColumnCount -->|"Yes"| FullRow["Render Full-Width Row"]
    ColumnCount -->|"No"| ColumnRow["Render Multi-Column Row"]
    FullRow --> Card["Card"]
    ColumnRow --> Card
    ContentRow --> Card
```

### Loading Panel

The panel renders its loading form when either of these conditions is true:

1. The caller sets `loading` to true.
2. The panel is inside a loading scope and `rows` is empty.

Loading rows retain the same card and row structure. The loading shape uses `skeleton.columns` and `skeleton.labels`, while the row count is selected in this order:

1. `loadingRows`
2. `previewRows`
3. `skeleton.rows`
4. The default count of three rows

The loading shape defaults to one full-width column with a label. Loading rows are marked `aria-hidden`, because they are visual placeholders rather than meaningful content for assistive technology.

```mermaid
flowchart TD
    Start["Panel Render"] --> Explicit{{"loading Is True?"}}
    Explicit -->|"Yes"| Loading["Render Loading Rows"]
    Explicit -->|"No"| Scope{{"Loading Scope And No Rows?"}}
    Scope -->|"Yes"| Loading
    Scope -->|"No"| Loaded["Render Supplied Rows"]
    Loading --> Count["Resolve Loading Row Count"]
    Count --> Shape["Resolve Column And Label Shape"]
    Shape --> Placeholder["Render Skeleton Bars"]
    Loaded --> Values["Render Values And Labels"]
```

### Loading Existing Rows

A loading scope can also contain rows that already describe the final layout. In that case, `CellValue` treats a `null` value or label as data that has not arrived yet and draws a skeleton bar in that text position. This preserves the loaded row height and prevents a partially populated row from collapsing.

A null value or label outside a loading scope does not automatically draw a skeleton. It remains absent, which allows callers to distinguish a value that is still being read from a value that is intentionally unavailable.

### Preview Panel

When `previewRows` is set, the card is passed through `FadePreview` in both loading and loaded modes. The preview receives `-1` as its reset key while loading and the loaded row count after data arrives. This allows the loading measurement to establish a stable card height that the loaded view can reuse.

The documented intent is to keep the panel height consistent when the loaded list is shorter than the preview target. The preview therefore acts as a layout coordination layer, not only as a visual fade.

```mermaid
sequenceDiagram
    participant Host as "Host Feature"
    participant Panel as "StackedRowsPanel"
    participant Preview as "FadePreview"
    participant Rows as "Rows Or Skeletons"

    Host->>Panel: Provide rows, loading, and previewRows
    Panel->>Rows: Select loading or loaded card
    Panel->>Preview: Wrap card when previewRows exists
    Preview->>Preview: Measure visible item height
    Preview-->>Panel: Render visible rows and fade remainder
    Panel-->>Host: Return stable panel layout
```

## Layout And Styling Behavior

The panel's visual system is centralized in constants in the implementation:

- The card has a border, card background, rounded medium corners, and clipped overflow.
- The container owns corner clipping, so individual rows do not need first-row or last-row radius rules.
- Multi-column rows use a mobile minimum height and a larger content-breakpoint minimum height.
- Full-width rows use symmetric spacing rather than the fixed multi-column row height.
- Every row has a bottom border except the final row.
- The default column width allows columns to share available space while preserving a minimum width of zero.
- Left-aligned cells retain stretch behavior so values can truncate.
- Center- and right-aligned cells shrink their content toward the requested alignment.

The container-level clipping produces the following geometry:

```mermaid
flowchart TD
    Card["Rounded Card With Overflow Clip"] --> First["First Row Clips To Top Corners"]
    First --> Middle["Middle Rows Keep Shared Borders"]
    Middle --> Last["Last Row Clips To Bottom Corners"]
    Last --> Single["A Single Row Uses All Four Corners"]
```

### Full-Width And Multi-Column Rows

A single-column row is intended for a title and subtitle or another full-width detail. Its content uses the panel spacing token on all sides.

Two or more columns use a horizontal flex layout. Each cell can have its own width, alignment, icon, responsive visibility, and custom content. The caller should provide stable column keys even when the displayed values change.

### Icons And Custom Content

`icon` belongs beside the primary value and participates in the value line. `leadingIcon` belongs beside the entire value-and-label stack and is vertically centered against both lines. These two options support different visual patterns and should not be treated as interchangeable.

`content` is the escape hatch for values that do not fit the standard text pattern. Because it takes precedence over `value`, `label`, icons, and links, callers should avoid supplying contradictory display fields on the same column.

### Truncation And Wrapping

By default, values and labels use one-line truncation. Set `wrap` when a full name, sentence, or other long text must remain visible across multiple lines. The `title` attribute is added automatically only when the value is a string, providing a native hover affordance for truncated string values.

### Responsive Column Visibility

`hideAt` uses content breakpoints rather than viewport-only assumptions. A column with `hideAt: 'md'` is hidden below the medium content breakpoint and becomes a flex column at that breakpoint. The same pattern applies to `lg` and `xl`.

Responsive hiding is applied per column, so the row can remain useful on narrow screens without requiring a separate mobile data model.

## Data And Interaction Flow

Ui Stacked Rows Panel has no network boundary. The typical flow is a feature-owned read followed by a view-model conversion and panel render.

```mermaid
flowchart LR
    Source["Feature Data Source"] --> Model["Feature View Model"]
    Model --> Props["Panel Props"]
    Props --> State["Loading Or Loaded Decision"]
    State --> Layout["Rows And Cells"]
    Layout --> Interaction["External Link Or Preview Interaction"]
```

The only navigation interaction built into the module is the optional column `href`. When present, the primary value is rendered through the library's link shim with a new-tab target and `noreferrer` relationship. Other interactions, such as buttons in `content`, are owned by the node supplied by the caller.

## Usage Pattern

The following example illustrates the component's data shape without depending on a specific page or API.

```tsx
import { StackedRowsPanel } from '@flamingo-stack/openframe-frontend-core';

const rows = [
  {
    id: 'identity',
    columns: [
      { key: 'name', value: 'Example Device', label: 'Name', leadingIcon: deviceIcon },
      { key: 'status', content: statusTag, align: 'right' },
    ],
  },
  {
    id: 'owner',
    columns: [{ key: 'owner', value: 'Operations Team', label: 'Owner', wrap: true }],
  },
];

export function DeviceSummary() {
  return (
    <StackedRowsPanel
      title="Device Summary"
      rows={rows}
      listItems
      previewRows={3}
    />
  );
}
```

For a loading state with a known list shape, callers can declare the expected number of rows and columns:

```tsx
<StackedRowsPanel
  title="Recent Activity"
  rows={[]}
  loading
  listItems
  loadingRows={5}
  skeleton={{ columns: 2, labels: true }}
/>
```

For an arbitrary row, use `content` rather than attempting to encode the nested structure as columns:

```tsx
<StackedRowsPanel
  rows={[
    {
      id: 'details-table',
      content: nestedTable,
      className: 'p-0',
    },
  ]}
/>
```

## Integration Guidance

### Choose A Row Shape Deliberately

Use one column for a full-width title-and-caption pattern. Use multiple columns when values form a horizontal detail row. Use arbitrary `content` for nested or interactive structures that need their own layout.

### Keep Identities Stable

Use stable `id` values for rows and stable `key` values for columns. Do not use display text as an identity when that text can change during refreshes.

### Match Loading Geometry To Loaded Geometry

Set `skeleton.columns` to the typical loaded column count and use `loadingRows` when the page has a known list size. For a fixed set of fields, leave `listItems` false. For a data list, set `listItems` true so loading markers are present in both forms.

### Use Null For In-Place Read Indicators

When a loaded row is present but one value is still being read, use `null` for that value or label inside a loading scope. Do not use an empty string when the distinction matters, because an empty string is not treated as a pending read.

### Avoid Conflicting Props

A column with `content` does not render its `value`, `label`, icons, or `href`. A row with `content` does not render its `columns`. Supplying both forms is valid but the higher-priority content form wins.

### Treat External Links As External

`href` is intentionally rendered as a new-tab external link. Use it for destinations where that behavior is appropriate. Put buttons, application navigation, and other custom actions inside `content` so their semantics remain under the caller's control.

## Accessibility Considerations

- Stable row and column identities improve predictable updates for assistive technology and React reconciliation.
- The loading card is marked `aria-hidden` because skeleton bars are not useful content.
- Truncated string values receive a native `title` attribute.
- Custom content remains responsible for its own accessible name, keyboard behavior, and focus semantics.
- Responsive hiding removes a column from the rendered layout below its breakpoint; critical information should therefore not exist only in a column that is hidden on small screens.
- External links open in a new tab and include `noreferrer`; callers should ensure the displayed value communicates the destination clearly.

## Performance And State Behavior

The component performs no data fetching and has no internal data cache. Rendering cost is proportional to the number of visible rows and columns, plus any custom content supplied by the caller. `previewRows` can reduce the visible list while retaining a stable measured card frame for larger lists.

The `loading` decision is computed during render from the explicit prop, the loading-scope context, and whether rows are empty. The component does not retain a separate copy of row data. Updates to the caller's `rows` are therefore reflected directly in the next render.

## Dependency Relationships

The module belongs to the `ui` component family of OpenFrame Frontend Core. Its direct implementation dependencies are:

- The Next navigation link shim for optional external value links.
- The shared `cn` class composition utility.
- `TextLineSkeleton` and loading-scope primitives for placeholder rendering.
- `FadePreview` for bounded list presentation and height coordination.

```mermaid
flowchart TD
    Stacked["Ui Stacked Rows Panel"] --> LinkShim["Next Link Shim"]
    Stacked --> ClassNames["Class Composition Utility"]
    Stacked --> Loading["Loading Scope And Skeletons"]
    Stacked --> Fade["Fade Preview"]
    Loading --> ODS["OpenFrame Design System Text Styles"]
    Stacked --> ODS
```

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The consuming application owns page-level data, route decisions, permissions, and event handlers; the library component owns the reusable card presentation.

## Testing And Maintenance Notes

When changing Ui Stacked Rows Panel, preserve the following behavioral contracts:

1. A one-column row remains full width and a multi-column row remains horizontally structured.
2. Row and column precedence remains explicit: row `content` wins over `columns`, and column `content` wins over value-based rendering.
3. Loading and loaded rows retain compatible geometry so transitions do not shift surrounding content unnecessarily.
4. `loadingRows`, `previewRows`, `skeleton.rows`, and the default count retain their documented precedence.
5. `hideAt` continues to use the content breakpoint classes expected by the surrounding layout system.
6. The card container, not each row, remains responsible for rounded-corner clipping.
7. The `data-loading-item` marker remains consistent between loading and loaded list forms.
8. The loading card remains hidden from assistive technology.

Useful verification scenarios include a single full-width row, a multi-column row with mixed alignments, a custom-content row, a hidden responsive column, an external link, an empty loading scope, a loading panel with explicit rows, null value and label placeholders, a short preview list, and a list longer than the preview count.

## Source And Ownership

Ui Stacked Rows Panel is not implemented in the OpenFrame OSS Frontend application checkout itself. It is assembled at runtime from the OpenFrame Frontend Core dependency, pinned by this application to the package preview version recorded in the repository ecosystem metadata. Refer to the linked library source for implementation-level changes and to the consuming application's feature code for page-specific usage.

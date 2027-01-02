# Stacked Rows Panel Ui

The Stacked Rows Panel Ui module provides a reusable React panel for presenting related fields as vertically stacked rows inside a bordered card. It supports full-width title rows, multi-column detail rows, arbitrary row content such as nested tables, responsive column visibility, external value links, loading placeholders, and compact previews of longer lists.

The implementation is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core`. In this frontend, the module is consumed as a shared UI primitive rather than as an application-specific data or networking layer.

## Source And Ownership

The implementation is defined in [`stacked-rows-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/stacked-rows-panel.tsx) in the OpenFrame OSS Library. The frontend consumes that library at the pinned preview dependency version recorded for this application.

The module exports the following public contracts:

- `PanelColumn`, the configuration for one value-and-label cell or custom cell.
- `StackedRowsPanelProps`, the configuration for the panel itself.
- `StackedRowsPanel`, the rendered panel component.

The source also defines `PanelRow`, `PanelColumnAlign`, and `PanelHideAt`, which describe row structure and responsive behavior used by the public panel props.

## Purpose And Responsibilities

Stacked Rows Panel Ui centralizes the visual and loading behavior for detail panels that would otherwise need to repeat the same layout logic. Its responsibilities are:

1. Render a bordered card containing an ordered set of rows.
2. Select a full-width row layout for one-column rows and a flexible column layout for rows with multiple columns.
3. Render either standard value-and-label cells or caller-supplied custom content.
4. Apply consistent OpenFrame Design System typography, spacing, borders, and colors.
5. Keep the loaded and loading panel frames structurally compatible.
6. Mark list rows for loading-state instrumentation when requested.
7. Hide columns at a responsive content breakpoint when configured.
8. Optionally reveal only a measured preview of the rows through `FadePreview`.

It does not fetch data, own application state, transform domain records, or define navigation destinations. Callers provide the rows, values, labels, icons, links, and loading policy.

## Architecture Overview

The module is a presentational composition around a small set of internal responsibilities. `StackedRowsPanel` owns panel-level decisions, `PanelFrame` adds the optional title, `PanelRowView` normalizes loaded and loading rows, and `PanelCell` plus `CellValue` render the cell contents.

```mermaid
flowchart TD
    Caller["Feature or Page Caller"] --> Panel["StackedRowsPanel"]
    Panel --> LoadingScope["useLoadingScope"]
    Panel --> Preview["FadePreview"]
    Panel --> Frame["PanelFrame"]
    Frame --> Card["Bordered Card"]
    Card --> RowView["PanelRowView"]
    RowView --> LoadedRow["Loaded Row"]
    RowView --> LoadingRow["Loading Row"]
    LoadedRow --> Cell["PanelCell"]
    Cell --> Value["CellValue"]
    LoadingRow --> Skeleton["LoadingItems and TextLineSkeleton"]
    Value --> Link["Optional External Link"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `StackedRowsPanel` | Resolves loading state, creates the row shape, selects preview behavior, and renders the card. |
| `PanelFrame` | Places the optional uppercase title above the card without changing card semantics. |
| `PanelRowView` | Renders one loaded row or one loading row and forwards loading-item markers. |
| `PanelCell` | Chooses custom content, leading-icon content, or a standard value-and-label cell. |
| `CellValue` | Renders the value, optional icon, optional link, label, wrapping, truncation, and null-driven skeleton bars. |
| `LoadingItems` | Repeats a row or cell skeleton the requested number of times. |
| `TextLineSkeleton` | Preserves the value and label line shapes during loading. |
| `FadePreview` | Limits visible rows and fades the remainder behind a show-more interaction. |
| `Link` | Uses the library embed shim to open configured value links in a new tab. |

## Data Model

### Panel Rows

Each `PanelRow` has a stable `id`. A row can use exactly one of the following presentation approaches:

- `columns`: an array of `PanelColumn` definitions.
- `content`: an arbitrary React node, such as a nested table or a custom block.

When `content` is present, it takes precedence over `columns`. When neither is present, the row renders an empty row frame because the component defaults the columns array to an empty array.

A row-level `className` is merged into the standard row class. This allows callers to adjust height or padding, including using zero padding for edge-to-edge nested content, while retaining the default border behavior unless the caller overrides it.

### Panel Columns

A `PanelColumn` requires a stable `key` and can be configured in three ways:

1. **Standard value cell**: provide `value`, optionally `label`, `icon`, `leadingIcon`, `href`, and `wrap`.
2. **Custom cell**: provide `content`; this takes precedence over all value-and-label rendering.
3. **Loading-aware standard cell**: provide `null` for a value or label while the component is inside a loading scope. The corresponding line becomes a skeleton bar.

Additional layout controls are:

- `width`: a Tailwind width class. The default is `flex-[1_0_0] min-w-0`.
- `align`: `left`, `center`, or `right`; the default is `left`.
- `hideAt`: `md`, `lg`, or `xl`; the column is hidden below that content breakpoint.
- `wrap`: allows both value and label text to wrap instead of using one-line truncation.

## Rendering Behavior

### Row Layout Selection

The component uses two row frames:

- A one-column row uses a padded, content-driven full-width layout. This is appropriate for a title and subtitle or another single primary block.
- A row with multiple columns uses a flexible horizontal layout with a minimum height of 56 pixels on small screens and 80 pixels from the medium content breakpoint onward.
- A row with arbitrary `content` has no fixed height. Its content determines the height and is wrapped only by the row border frame.

All standard rows use a bottom border except the final row. The card uses rounded corners and clipped overflow, so the card itself controls how the first and last rows meet the rounded edges. Individual rows do not need corner-specific classes.

```mermaid
flowchart TD
    Start["Receive PanelRow"] --> HasContent{{"Has arbitrary content?"}}
    HasContent -->|"Yes"| ContentRow["Render content-driven row"]
    HasContent -->|"No"| CountColumns["Count columns"]
    CountColumns --> OneColumn{{"Exactly one column?"}}
    OneColumn -->|"Yes"| FullRow["Render padded full-width row"]
    OneColumn -->|"No"| ColumnRow["Render flexible multi-column row"]
    ContentRow --> Border["Apply bottom border except on last row"]
    FullRow --> Border
    ColumnRow --> Border
```

### Cell Rendering

A standard cell renders an OpenFrame Design System value in `text-h4` styling and an optional secondary label in `text-h6` styling. A value can have an inline `icon`, while `leadingIcon` places an icon beside the complete value-and-label stack and vertically centers it against both lines.

When `href` is supplied, only the value is wrapped in the library `Link` component. The link opens in a new tab with `rel="noreferrer"` and uses a hover opacity transition. Labels remain outside the link.

By default, values and labels truncate to one line. Setting `wrap` changes both to normal whitespace wrapping. A string value also receives a `title` attribute containing the original value, which preserves access to truncated text through the browser tooltip behavior.

Custom `content` is placed in a flex column and receives the requested horizontal alignment. It is the escape hatch for tags, avatars, buttons, or other UI that cannot be represented as a value and label.

### Responsive Columns

`hideAt` maps to the following classes:

| `hideAt` | Behavior |
| --- | --- |
| `md` | Hidden below the medium content breakpoint, then displayed as a flex column. |
| `lg` | Hidden below the large content breakpoint, then displayed as a flex column. |
| `xl` | Hidden below the extra-large content breakpoint, then displayed as a flex column. |

The responsive behavior is applied per column, so the remaining columns continue to participate in the row's flex layout.

## Loading States

The panel supports two related loading mechanisms.

### Explicit Panel Loading

Set `loading` to `true` when the caller is reading the panel's rows. The component ignores the supplied row values for rendering and draws loading rows instead. The number of rows is selected in this order:

1. `loadingRows`
2. `previewRows`
3. `skeleton.rows`
4. Three rows, via the internal default `STACKED_ROWS_SKELETON_COUNT`

The loading row shape comes from `skeleton.columns` and `skeleton.labels`:

- `skeleton.columns` defaults to one value-and-label column per row.
- `skeleton.labels` defaults to `true`.
- `skeleton.rows` affects the fallback loading count but does not override `loadingRows` or `previewRows`.

Loading panels use `aria-hidden` on the card because skeleton content is visual placeholder material rather than user-facing data.

### Loading Scope

When the component is rendered inside the shared loading scope and `rows` is empty, it enters the same loading form automatically. This lets a page-level loading state produce a panel skeleton without every caller passing `loading` explicitly.

When the loading scope contains rows, those rows are treated as the page's own copy and render normally. An explicit `loading` prop still takes precedence and forces the loading form.

### Partially Read Values

A standard cell can represent data that is still being read by setting `value` or `label` to `null`. Inside a loading scope:

- `value: null` draws a value-sized bar using the value typography line.
- `label: null` draws a label-sized bar using the label typography line.

This preserves the loaded row height while individual fields resolve. Outside a loading scope, `null` produces no placeholder bar and follows normal React rendering behavior.

```mermaid
flowchart TD
    PanelState["Panel receives rows and loading options"] --> Explicit{{"Explicit loading is true?"}}
    Explicit -->|"Yes"| SkeletonRows["Draw loading rows"]
    Explicit -->|"No"| EmptyScope{{"Loading scope active and rows empty?"}}
    EmptyScope -->|"Yes"| SkeletonRows
    EmptyScope -->|"No"| LoadedRows["Draw supplied rows"]
    SkeletonRows --> Count["Resolve row count from loadingRows, previewRows, skeleton.rows, or 3"]
    Count --> Shape["Resolve columns and label bars from skeleton"]
    Shape --> Card["Render aria-hidden card"]
    LoadedRows --> NullFields{{"Field value or label is null in loading scope?"}}
    NullFields -->|"Yes"| FieldBar["Draw field-level skeleton bar"]
    NullFields -->|"No"| FieldText["Draw loaded field"]
```

## Preview Behavior

`previewRows` enables the `FadePreview` item mode. The component passes the same card to `FadePreview` in both loading and loaded states, with `visibleItems` set to the requested preview count. This is intentional: the loading card and the loaded card retain the same measured preview height, avoiding layout jumps while data arrives.

The preview is reset with a key based on the current state:

- `-1` while loading, so the loading preview is treated as a fresh state.
- `rows.length` after loading, so a changed result set can be measured again.

If `previewRows` is not set, the card is rendered directly without preview or fade behavior.

## Interaction And Data Flow

The component is controlled by its caller. No internal mutation changes rows, selection, sorting, or pagination. The primary flow is:

```mermaid
sequenceDiagram
    participant Caller as "Feature Caller"
    participant Panel as "StackedRowsPanel"
    participant Scope as "Loading Scope"
    participant Preview as "FadePreview"
    participant Row as "PanelRowView"
    participant Cell as "PanelCell and CellValue"
    Caller->>Panel: "Provide rows and presentation options"
    Panel->>Scope: "Read loading scope status"
    Scope-->>Panel: "Return scope state"
    Panel->>Panel: "Resolve loading mode and skeleton shape"
    Panel->>Preview: "Optionally provide card and visible item count"
    Preview->>Row: "Render visible card rows"
    Row->>Cell: "Render standard or custom cells"
    Cell-->>Caller: "Display values, labels, links, icons, or skeletons"
    Caller->>Panel: "Provide updated rows"
    Panel->>Preview: "Reset preview using loading state or row count"
```

## Styling And Layout Contract

The implementation uses shared ODS tokens and utility classes rather than hard-coded visual markup for most styling:

- `border-ods-border` defines the card and row separators.
- `bg-ods-card` defines the card surface.
- `text-ods-text-primary` and `text-ods-text-secondary` define text tones.
- `text-h4`, `text-h5`, and `text-h6` provide the value, title, and label hierarchy.
- `var(--spacing-system-m)`, `var(--spacing-system-s)`, and `var(--spacing-system-xxs)` provide spacing.
- `rounded-md` and `overflow-clip` make the card's outer frame responsible for corner clipping.

The default card class is a vertical, clipped, rounded, bordered flex container. Since row heights are content-driven, callers should avoid supplying content that depends on a fixed row height unless they also provide a suitable row-level `className`.

## List Markers And Instrumentation

When `listItems` is `true`, every rendered row receives `data-loading-item`. The marker is attached to both loaded and loading forms through `loadingItemProps`, so instrumentation can observe the same semantic items across the data transition.

When `listItems` is `false`, the marker is omitted. This is appropriate for panels of fixed fields where rows are not a repeated data list.

## Usage Pattern

The following example shows a detail panel with a title row, a multi-column row, a custom status cell, a responsive column, and a preview. It is illustrative and uses only the public contracts described by the module.

```tsx
import { StackedRowsPanel } from '@flamingo-stack/openframe-frontend-core'

const rows = [
  {
    id: 'identity',
    columns: [
      {
        key: 'name',
        value: 'Example Device',
        label: 'Device name',
        leadingIcon: deviceIcon,
      },
      {
        key: 'owner',
        value: 'Operations',
        label: 'Owner',
        hideAt: 'lg',
      },
      {
        key: 'status',
        content: statusTag,
        align: 'right',
      },
    ],
  },
  {
    id: 'description',
    columns: [
      {
        key: 'description',
        value: 'A longer description that may wrap across lines.',
        label: 'Description',
        wrap: true,
      },
    ],
  },
]

<StackedRowsPanel
  title="Device Details"
  rows={rows}
  listItems
  previewRows={3}
/>
```

For a loading state, a caller can provide the expected shape explicitly:

```tsx
<StackedRowsPanel
  title="Device Details"
  rows={[]}
  loading
  loadingRows={4}
  skeleton={{ columns: 2, labels: true }}
/>
```

## Extension And Integration Guidance

### Prefer Columns For Detail Fields

Use `columns` when a row consists of fields that should share a horizontal layout. Give every column a stable key, select a width class only when equal flex sizing is insufficient, and use `hideAt` for lower-priority fields on smaller screens.

### Prefer Content For Composite Blocks

Use `content` when the row is a nested table, a custom action surface, or another composition that should control its own internal layout. The row does not impose a fixed height on arbitrary content.

### Keep Loading Shape Stable

Choose `skeleton.columns` and `loadingRows` to approximate the loaded panel. If the loaded panel uses a preview, pass the same `previewRows` while loading so `FadePreview` can maintain the measured card height.

### Use Stable Identity

`id` and `key` are semantic stability requirements. They let React preserve row and cell identity as data updates and allow loading markers to remain associated with the same visual positions.

### Avoid Duplicating Shared Loading Logic

Do not build a separate skeleton card around this component. Use `loading`, the loading scope, `skeleton`, and `loadingRows` so the loading frame remains aligned with the loaded frame and uses the same row geometry.

## Operational Boundaries

The module has no direct API calls, persistence, event bus integration, or domain-specific dependencies. Its runtime dependencies are shared UI infrastructure from the OpenFrame OSS Library:

- the Next-compatible link embed shim,
- the class-name composition utility,
- unified skeleton primitives,
- loading-scope primitives, and
- the fade-preview primitive.

The application supplies domain data and any domain-specific child nodes. Consequently, changes to the panel's visual contract should be coordinated with callers that depend on row height, breakpoint visibility, loading markers, or preview measurements.

## Edge Cases

- An empty `rows` array renders an empty card unless explicit loading or an active empty loading scope selects the skeleton form.
- `content` wins over `columns` when both are supplied.
- A single-column row uses the full-width row frame, even if the column contains custom content.
- A row with no columns and no content still has a row frame but contains no cell content.
- `value: null` and `label: null` produce field-level bars only in a loading scope.
- `href` affects the value only; it does not make the label clickable.
- `wrap` applies to both value and label, not just the value.
- `previewRows` changes the visible preview but does not truncate the supplied `rows` array.
- `loadingRows` controls the loading count but does not alter the number of loaded rows.
- `listItems` controls the `data-loading-item` marker on both forms, not whether the component loads.

## Maintenance Checklist

When changing this module, verify the following:

1. Loaded and loading rows still use compatible outer frames.
2. One-column rows remain full-width and multi-column rows remain responsive.
3. `content` precedence is preserved.
4. Null-driven field placeholders remain scoped to `useLoadingScope`.
5. Loading row count precedence remains `loadingRows`, `previewRows`, `skeleton.rows`, then three.
6. Preview reset behavior still prevents stale measurements after loading or data-count changes.
7. `data-loading-item` remains forwarded in both loaded and loading forms.
8. External links retain safe new-tab attributes.
9. Card clipping continues to handle rounded corners without per-row corner logic.
10. Any source-level changes are synchronized with the OpenFrame OSS Library version consumed by this frontend.

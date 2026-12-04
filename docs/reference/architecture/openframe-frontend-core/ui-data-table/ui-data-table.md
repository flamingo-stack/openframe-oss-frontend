# Ui Data Table

The Ui Data Table module is the shared, client-side table system supplied by `@flamingo-stack/openframe-frontend-core`. It gives OpenFrame screens a consistent way to render tabular data in either responsive card rows or a horizontally scrollable grid. The module combines TanStack Table state with reusable rendering, loading, filtering, pagination, row selection, expandable row trees, column preferences, resizing, and accessibility behavior.

The implementation is consumed by this repository through the pinned frontend-core artifact. The source definitions documented here are maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table.tsx).

## Purpose and Scope

Ui Data Table separates table mechanics from screen-specific data access:

- `useDataTable` configures TanStack Table for server-driven or client-side sorting and filtering.
- `DataTableRoot` supplies the table instance and layout contexts to child parts.
- `DataTableHeader` and `DataTableBody` select the card or grid presentation.
- Grid-specific infrastructure manages column geometry, pinning, horizontal synchronization, settings, and resizing.
- Body and footer components coordinate loading placeholders so loading rows occupy the same space as loaded rows.
- Meta-row components standardize counts, page ranges, pagination, and optional actions above the table.
- Row helpers provide links, click handlers, nested content, selection controls, and expandable child rows without accidental navigation.

Ui Data Table does not own application data fetching. Consumers provide `data`, column definitions, query state, callbacks, and any server requests. The module owns how that state is represented and presented.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Screen or feature"] --> Hook["useDataTable"]
    Hook --> TanStack["TanStack Table instance"]
    Consumer --> Root["DataTableRoot"]
    TanStack --> Root
    Root --> Contexts["Table, layout, grid, preferences, load-more contexts"]
    Contexts --> Header["DataTableHeader"]
    Contexts --> Body["DataTableBody"]
    Contexts --> Meta["DataTableMeta and pagination"]
    Contexts --> Footer["Infinite or cursor footer"]
    Header --> Controls["Sort, filters, date filter, bulk actions"]
    Body --> Rows["Card rows or grid rows"]
    Rows --> Cell["DataTableCell and column cells"]
    Footer --> LoadMore["Load-more store"]
    LoadMore --> Body
```

The module is implemented in the `openframe-oss-lib` repository and runs in this repository's web application through `@flamingo-stack/openframe-frontend-core`. This arrangement keeps table behavior consistent across devices, logs, scripts, tenants, knowledge-base records, and other list-oriented features.

## Component Responsibilities

### Table Setup

`useDataTable` is a thin but opinionated wrapper around `useReactTable`:

- Core row modeling is always enabled.
- Client-side sorting is enabled only when `clientSideSorting` is true.
- Client-side filtering is enabled only when `clientSideFiltering` is true.
- Otherwise, sorting and filtering state is retained for the consumer to translate into server query variables.
- Optional `rowTree` configuration adds controlled expansion and lazy child-row support.
- Row-model factories are created once at module scope to preserve TanStack memoization.
- A fresh proxy handle is returned on each render so descendants respond when the mutable TanStack instance gains rows or changes state.

Consumers should keep `data`, `columns`, and state sub-values reference-stable. In practice, memoize transformed data and column definitions, and memoize row identifiers and derived sorting or filtering arrays where they are rebuilt from inputs.

### Root and Contexts

`DataTableRoot` accepts a TanStack table instance and renders its children inside the appropriate context providers. The root owns:

- The erased table context, restored to the consumer's row type by `useDataTableContext`.
- The layout context, with `cards` as the default and `grid` as the alternate.
- The load-more store shared by the body and infinite footer.
- Grid scroll state and geometry when the layout is `grid`.
- Column preference state when grid settings are enabled.

Using `useDataTableContext` outside a `DataTable` child is an error. `useOptionalDataTableContext` is available for components such as the infinite footer and row-count helpers that can also operate outside a table.

```mermaid
flowchart LR
    Root["DataTableRoot"] --> TableContext["Table context"]
    Root --> LayoutContext["Cards or grid context"]
    Root --> LoadContext["Load-more context"]
    GridRoot["Grid root"] --> ScrollContext["Scroll controller"]
    GridRoot --> PrefsContext["Preferences store"]
    Header["Header"] --> TableContext
    Body["Body"] --> TableContext
    Body --> LayoutContext
    Footer["Infinite footer"] --> LoadContext
    GridHeader["Grid header"] --> ScrollContext
    GridBody["Grid body"] --> ScrollContext
    GridSettings["Settings menu"] --> PrefsContext
```

## Presentation Layouts

### Cards Layout

The default `cards` layout renders each record as an independent responsive card. `DataTableHeader` keeps only actionable or explicitly retained header cells visible below the large breakpoint, while row cells use the same `hideAt` metadata. This prevents headers and cells from disagreeing about which columns occupy space on smaller screens.

`DataTableRow` supports:

- A full-row `onClick` handler.
- A row-level `href` rendered as a real link when there is no `onClick`.
- A compact mode.
- A single `rowHeightClassName` that applies to the whole row slot, including loading and pad rows.
- An expandable `subRow` below the main cells.
- Memoized rendering for long lists.

The row-link protocol uses `data-no-row-click` for buttons, selectors, expanders, and other controls that must not invoke the row action. Portalled controls are also ignored when their DOM target is outside the row. Link-mode controls are cancelled after their React handlers have run, allowing menus and dialogs to open without navigating away.

### Grid Layout

The `grid` layout is a 48-pixel row grid at every width. It provides:

- A single bordered table block.
- Column dividers and fixed geometry.
- Horizontal scrolling for narrow viewports.
- A pinned action block on the right.
- A selection column and the first data column pinned on sufficiently wide desktop content.
- Optional sticky headers.
- Optional fixed-height or fill-height scrolling.
- Edge gradients that show when additional horizontal or vertical content exists.

The grid does not switch into cards at smaller widths. Its columns remain the same logical table and scroll horizontally where necessary.

```mermaid
flowchart TD
    GridRoot["Grid root"] --> Geometry["CSS column geometry"]
    GridRoot --> HeaderViewport["Header viewport"]
    GridRoot --> BodyViewport["Body viewport"]
    Geometry --> HeaderViewport
    Geometry --> BodyViewport
    HeaderViewport --> HeaderCells["Header cells"]
    BodyViewport --> GridRows["Grid rows"]
    GridRows --> PinnedLeft["Selection and first data column"]
    GridRows --> DataColumns["Data columns"]
    GridRows --> PinnedRight["Action columns"]
    HeaderViewport -.->|"synchronizes horizontal position"| BodyViewport
```

`buildGridLayout` classifies columns as selection, data, action, or filler. Selection columns are first, action columns are last, and the final data column absorbs free width. Hidden and reordered data columns are applied before pinning. Column widths are exposed as CSS variables, allowing a resize to update geometry without rendering every row again.

## Columns and Cells

Column metadata extends TanStack's `ColumnMeta` with the table's presentation contract:

- `width` controls card and header sizing.
- `align` controls horizontal alignment.
- `hideAt` defines responsive visibility.
- `alwaysShowHeader` retains a custom header below the large breakpoint.
- `filter` adds a multi-select filter definition.
- `dateFilter` adds the grid date menu and date sort behavior.
- `sortable` opts into the module's visible sort indicator and callback.
- `cellClassName` and `headerClassName` provide local styling hooks.
- `hint` adds a consistent information hint beside the label.
- `headerLoading` displays a header skeleton without changing geometry.
- `gridCell` supplies a grid-specific cell renderer while `cell` remains the card renderer.
- `gridSecondLine` tells loading rows that the grid cell has a secondary line.
- `gridKind` identifies selection and action utility columns.
- `label` supplies the sentence-case name used by the grid settings menu.

`selectionColumn` creates a non-hideable, non-sortable checkbox column. `actionColumn` creates a non-hideable, non-sortable action column. Utility columns are always present in the grid layout and are not listed as user-managed data columns.

`DataTableCell` is the standard grid-cell content primitive. It supports an icon, image, or avatar leading item; primary and secondary text; tags; warning tone; an unread or status mark; trailing content; and hidden-tag aggregation. Main and secondary text truncate with tooltips, while tags and leading marks retain their space.

## Header Controls

`DataTableHeader` delegates to either the card header or the grid header.

### Sorting

Sorting is consumer-driven. A sortable column sets `meta.sortable` to true. The header calls `onSortChange(columnId)` and renders the direction from the supplied `DataTableSortState`. This supports both server sorting and TanStack client sorting without coupling the header to one data source.

The grid header gives date filters precedence over ordinary filters and ordinary filters precedence over sort controls. A date header therefore owns both range filtering and sort direction, while a regular filter header does not also render a sort arrow.

### Column Filters

`DataTableColumnFilter` adapts a column or an explicitly stored filter key to `FiltersDropdown`. It supports:

- Multi-select options.
- Additional option groups in one dropdown.
- Pending options, which preserve the funnel's space while options are loading.
- Applied-state count and accent treatment.
- Filters stored under a key different from the visible column id.
- Reset behavior that removes the filter value entirely.

Section values are encoded with `filterSectionValue` and decoded with `splitFilterSectionValues`. A section's options should normally use self-excluding facet counts so displayed counts describe the result of adding that option rather than the already selected value.

For client filtering, use `multiSelectFilterFn` with `clientSideFiltering: true`. For server filtering, leave filtering manual and translate the table's column-filter state into backend variables.

### Date Filters

`DataTableDateFilterHeader` combines a calendar trigger with sort direction and a date range. `isDateFilterApplied` marks the control active when a range exists or the current sort differs from its default. The trigger includes an accessible description that preserves the visible column label in the control name.

### Bulk Actions

`DataTableBulkBar` replaces the grid header cells after the selection column when one or more rows are selected. It displays the count, actions, an optional note, and a clear action without changing the header's height. The screen owns selection state and action behavior, so selection can span pages when the host supports it.

## Loading, Empty, and Stable Layout States

The body has three primary states:

1. **Loading with no rows**: generic skeleton rows are drawn for one full page, using the table page size when available.
2. **Loading with placeholder rows and `loadingCells`**: real cells are rendered inside a loading scope, allowing every cell component to draw its own loading form.
3. **Loaded or empty**: actual rows, pad rows, or an empty state are rendered.

`DataTableEmpty` defaults to a search icon, “No results found,” and “Try adjusting your search or filters.” Consumers can replace any `NoData` property or use the legacy `emptyMessage` prop.

`minRows` reserves a stable page height. In cards mode, `PlaceholderRows` occupy invisible row slots. In grid mode, the body reserves the missing height below the bordered block without drawing fake rows. Empty grid messages remain visible while columns scroll horizontally.

`rowHeightClassName` is the single source of truth for a custom row slot height. It is applied consistently to real rows, skeleton rows, and card pad rows. This avoids cumulative layout jumps when a custom row is taller than the design default.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> LoadingWithRows: "placeholder rows available"
    Loading --> Empty: "no rows returned"
    LoadingWithRows --> Loaded: "data resolved"
    LoadingWithRows --> Empty: "result becomes empty"
    Loaded --> LoadingWithRows: "refresh with retained rows"
    Loaded --> Empty: "filter removes all rows"
    Empty --> Loaded: "filter or query returns rows"
```

## Pagination and Incremental Loading

### Meta Row

`DataTableMeta` is the row above the table. It places a count or page range on the left, pagination beside it, and optional actions at the right. On narrow screens, pagination moves below the first line instead of forcing the table to resize.

`DataTableMetaRow` supplies the common paged-list composition. `tableMetaRowLayout` determines whether a row should be drawn, whether the first empty page should omit pagination, and whether a grid should always show its metadata row.

`DataTableRowCount` renders a current count, supports server totals, custom pluralization, and loading skeletons. `DataTablePageRange` renders ranges such as “21–40 of 340 results” and keeps the line height stable when the page is loading or empty. `DataTablePagination` suppresses the pager for an empty first page while preserving it for later empty pages so the viewer can navigate back.

### Cursor Footer

`DataTableCursorFooter` is a compatibility wrapper around `CursorPagination`. New paged tables should place pagination in the metadata row. The cursor footer remains available for consumers still using a footer-based arrangement.

### Infinite Footer

`DataTableInfiniteFooter` watches a sentinel with `IntersectionObserver` and calls `onLoadMore` when the sentinel enters the configured lead area. It chooses the actual vertical scrolling ancestor as the observer root when one exists, which prevents an inner application scroller from clipping the lead margin.

The footer detects stalled pagination. If a fetch finishes without changing the table's row tail, automatic requests stop and a `Load more` button appears. When client-side filtering hides newly fetched rows, consumers should pass `loadedCount` so the footer can distinguish “no visible match” from “no progress.”

The footer and body coordinate through `DataTableLoadMoreStore`. The footer announces the number of requested skeleton rows; a body that already has rows draws those placeholders inside its own row container, preserving its gap and row-height classes. If no body with rows is available, the footer draws fallback skeleton rows itself.

## Grid Preferences and Resizing

When `settings` is supplied to a grid table, the last action column contains a settings gear. The menu can:

- Hide and show data columns.
- Reorder visible columns by dragging.
- Reorder with Alt plus Arrow Up or Arrow Down.
- Keep non-hideable columns visible.
- Clear a column's filter when that column is hidden.
- Offer an auto-refresh switch when the screen supplies one.

`GridColumnPrefs` stores order, hidden ids, and custom widths. With `storageKey`, preferences are persisted under a namespaced browser-storage key. Stored ids that no longer exist are ignored, and newly added columns are merged back into their designed positions. A layout that hides every data column is not applied, ensuring that a table never becomes visually empty because of stale preferences.

`GridResizeHandle` supports pointer dragging, keyboard Arrow Left and Arrow Right movement, and double-click auto-fit. Width changes are updated per animation frame and persisted once the interaction ends. Minimum widths account for the column definition, the header's natural width, and the widest visible tag. A pinned first data column is capped at 40 percent of the root width.

## Expandable Row Trees

`DataTableRowTree` adds controlled, lazy expansion:

- `canExpand` identifies parent rows.
- `children` returns loaded children or `undefined` while children are loading.
- `loadingCount` supplies the number of placeholder child rows.
- `expanded` and `onExpandedChange` keep expansion controlled by the host.
- `childrenLabel` and `rowLabel` improve accessible names.

`rowTreeTableOptions` maps the feature to TanStack's sub-row and expanded-row APIs. `DataTableRowExpander` renders an indented chevron in the first cell. `DataTableExpandAllToggle` provides expand-all and collapse-all behavior in the first header cell. While child data is pending, the body draws child skeleton rows and counts them when calculating stable page padding.

## Accessibility and Interaction Rules

The module builds accessibility into its controls rather than leaving each screen to implement it:

- Loading regions announce “Loading results” and expose busy state where appropriate.
- Infinite loading exposes a screen-reader-only “Loading more results” status.
- Selection checkboxes have row and select-all labels.
- Resize handles use separator semantics, orientation, keyboard focus, and current width.
- Date controls preserve the visible column label in their accessible name.
- Filter triggers announce “Filter by …” only when there are options to choose.
- Expanders describe showing or hiding the configured child type.
- Empty states provide a standard message and can be customized with actions.
- Row links preserve native link behavior such as opening in a new tab, while nested controls are prevented from navigating.

Interactive content placed inside a row should carry `data-no-row-click` when it must not invoke the row action. This is required for action buttons, selection cells, menus, expanders, and similar controls.

## Data Flow for a Server-Driven Table

```mermaid
sequenceDiagram
    participant Screen as "Feature screen"
    participant Hook as "useDataTable"
    participant Query as "Server query"
    participant Table as "DataTable"
    participant Footer as "Infinite or cursor footer"

    Screen->>Hook: "Provide data, columns, and state"
    Hook->>Table: "Publish fresh table handle"
    Table->>Screen: "Render headers, rows, and metadata"
    Screen->>Query: "Translate sort and filter state"
    Query-->>Screen: "Return page or cursor data"
    Screen->>Hook: "Update data and pagination state"
    Hook->>Table: "Rebuild row model"
    Footer->>Screen: "Request next page when sentinel is visible"
    Screen->>Query: "Fetch next cursor"
    Query-->>Screen: "Append or replace page"
```

A typical server-driven integration owns query variables, URL synchronization, selection policy, and mutation behavior. Ui Data Table consumes the resulting state and emits user intent through callbacks.

## Recommended Integration Pattern

1. Build stable `data` and `columns` values.
2. Configure `useDataTable` with `manualSorting` and `manualFiltering` behavior appropriate to the screen, or opt into the client-side flags.
3. Pass the returned table to `DataTableRoot`.
4. Render `DataTableMeta` or `DataTableMetaRow` before the header when counts or pagination are needed.
5. Render `DataTableHeader` with the screen's sort state and callback.
6. Render `DataTableBody` with loading, empty-state, row-action, and stable-height options.
7. Add `DataTableInfiniteFooter` for cursor loading or metadata-row pagination for paged lists.
8. Mark nested controls with `data-no-row-click`.
9. For grid settings, provide a stable `storageKey` when preferences should survive reloads.
10. For custom grid cells, set `gridCell` and `gridSecondLine` consistently so loaded and loading shapes match.

## Performance Considerations

- Keep `data`, `columns`, and state sub-values stable to preserve TanStack row-model caches.
- Prefer `useCallback` for row click, row href, and function-valued row class names.
- Let grid resizing update CSS variables rather than forcing every row to render.
- Use the module's loading scopes and stores instead of duplicating skeleton rows beside the body.
- Use `minRows` and `rowHeightClassName` when a screen must avoid vertical shifts during filtering, pagination, or loading.
- Keep infinite-footer callbacks current through the supplied callback rather than recreating observer behavior in the screen.

## Source Components

The module's implementation is distributed across the following verified files in `openframe-oss-lib`:

- [Data table root and contexts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table.tsx)
- [Table setup hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/use-data-table.ts)
- [Card and grid bodies](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-body.tsx)
- [Grid layout and scroll controller](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-grid.tsx)
- [Grid header](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-grid-header.tsx)
- [Grid preferences](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-grid-prefs.ts)
- [Rows and cells](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-row.tsx)
- [Grid rows](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-grid-row.tsx)
- [Filters and types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/types.ts)
- [Pagination and incremental loading](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-infinite-footer.tsx)
- [Row-tree behavior](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-table/data-table-row-tree.tsx)

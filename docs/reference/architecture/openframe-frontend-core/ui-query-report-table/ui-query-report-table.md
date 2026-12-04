# Ui Query Report Table

The Ui Query Report Table module provides a reusable React client-side presentation for tabular query results. It accepts rows represented as records, derives or orders their columns, renders either card-like rows or a horizontally scrollable grid, exposes loading and empty states, and can export the visible result shape to CSV.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The documented source snapshot is [query-report-table-grid.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-grid.tsx), with the companion [header](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-header.tsx), [row](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-row.tsx), [skeleton](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-skeleton.tsx), [types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/types.ts), and [utilities](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/utils.ts).

## Purpose and Scope

Ui Query Report Table is designed for query-driven reports whose result columns are not necessarily known at compile time. Its responsibilities are deliberately limited to presentation and export:

- Derive a stable column list from the first result row.
- Apply an optional explicit column order while retaining unlisted fields.
- Render scalar string and numeric values, using a dash for `null` and `undefined`.
- Present default card rows, compact separated rows, or a grid table.
- Provide truncation-aware tooltips for headers and cells.
- Render an announced loading state with deterministic skeleton geometry.
- Render empty results through the surrounding data-table empty-state contract.
- Generate and download a CSV file in the browser.

The module does not fetch query data, interpret query syntax, sort rows, paginate results, or define a domain-specific row schema beyond scalar string, number, and null values.

## Architecture Overview

The module is a thin composition layer over the shared data-table and loading primitives. The main table orchestration owns the public options and delegates visual details to the row, header, grid, and skeleton components.

```mermaid
flowchart TD
    Consumer["Query result consumer"] --> Table["QueryReportTable"]
    Table --> Columns["deriveColumns"]
    Table --> Actions["Header actions and CSV export"]
    Table --> Layout["Cards or grid layout"]
    Layout --> Header["QueryReportTableHeader"]
    Layout --> Rows["QueryReportTableRow"]
    Layout --> Grid["QueryReportTableGrid"]
    Table --> Loading["QueryReportTableSkeleton"]
    Grid --> DataTable["Shared DataTable"]
    Loading --> LoadingRegion["LoadingRegion and skeleton primitives"]
    Actions --> Export["exportToCSV"]
```

### Runtime Composition

`QueryReportTableGrid` adapts query result records to TanStack Table column definitions and passes the resulting table instance to the shared `DataTable` with `layout="grid"`. Its body switches between card and grid implementations based on the shared layout context; the discovered dependency confirms that `DataTableBody` delegates to `DataTableGridBody` for grid layouts and to a card body otherwise.

The grid intentionally disables sorting. Query result columns are derived from the query response, so the component treats the supplied order as presentation metadata rather than a client-side sort instruction. Each grid row receives the array index as its row identifier because query result records do not require a domain identifier.

## Public Data Model

The central row type is `QueryResultRow`, equivalent to a record whose values are `string`, `number`, or `null`. The component reads values by column key, converts non-null values with `String`, and displays missing values as `-` in the visual table. CSV export uses an empty field for missing values instead.

The supported visual variants are:

| Variant | Row treatment | Intended use |
| --- | --- | --- |
| `default` | Card-like rows with spacing and desktop row height | Standard report presentation |
| `compact` | Flat 56-pixel rows with border separators | Dense report presentation |

The default table layout is `cards`. The `grid` layout uses a single bordered table with fixed starting widths and internal horizontal scrolling. Compact reports ignore the layout option and retain their separated-row presentation.

## Component Responsibilities

### Query Report Table Grid

`QueryReportTableGrid` is the grid-specific adapter. It performs the following work:

1. Builds placeholder column definitions while loading. Placeholder columns use `skeletonColumns`, have empty headers, and retain the configured `columnWidth`.
2. Builds real column definitions after loading. Each definition uses the result key as its identifier and header, reads the corresponding record property, disables sorting, and supplies a plain one-line grid cell renderer.
3. Uses `GRID_MIN_WIDTH` to prevent text columns from becoming narrower than the shared grid minimum when the configured width allows it.
4. Passes an empty data array to the shared table during loading so stale results are not displayed behind the loading state.
5. Renders the shared header and body with the requested loading-region behavior and skeleton row count.

The grid does not expose a column settings control. Its columns belong to the query response, so there is no independent persisted column layout to manage.

### Query Report Table Header

`QueryReportTableHeader` renders one fixed-width cell per column. Header text is truncated visually when it exceeds the available width. On pointer entry, the component compares the element's scroll width with its client width; it enables a tooltip only when truncation is detected. This keeps short headers free of redundant tooltip overlays while preserving access to long field names.

The header uses the same row shell as report rows and a 48-pixel header cell. Compact mode adds a bottom border and vertical padding to distinguish the header from the dense row stack.

### Query Report Table Row

`QueryReportTableRow` renders a result record as a sequence of fixed-width cells. Each cell:

- Uses the shared report cell class and prevents flex shrinking.
- Hides overflow and displays a single truncated line.
- Converts `null` and `undefined` to `-`.
- Shows the full value in a tooltip only when the text is actually truncated.
- Uses the default text scale for normal rows and the smaller text scale for compact rows.

Rows carry loading-item metadata through `loadingItemProps`, allowing the shared loading and accessibility machinery to treat loaded and loading rows consistently.

### Query Report Table Skeleton

`QueryReportTableSkeleton` mirrors the loaded structure before query columns or rows are available. It renders:

- One header skeleton cell per requested skeleton column.
- The requested number of skeleton rows.
- One text skeleton per cell.
- A deterministic width variation based on row and column indexes, avoiding a visually repetitive loading grid.

The skeleton is wrapped in `LoadingRegion` with the label `Loading results`. The `region` option controls whether that state announces itself, which allows callers to suppress duplicate announcements when a parent loading region already exists.

### Types

The types file defines the public contract:

- `QueryReportTableProps` controls data, loading, empty-state behavior, column order, export behavior, actions, layout, and styling hooks.
- `QueryReportTableHeaderProps` defines the header's columns, width, variant, and class name.
- `QueryReportTableRowProps` defines a row, its columns, width, variant, and class name.
- `QueryReportTableSkeletonProps` defines skeleton dimensions, width, variant, and announcement behavior.

Important defaults are eight skeleton rows, six skeleton columns, 160 pixels per column, CSV export enabled, and the default visual variant.

## Column Derivation

`deriveColumns` uses the first data row as the column vocabulary. If no rows exist, it returns an empty list. Without an explicit order, it preserves the first row's `Object.keys` order. With an explicit order, it first keeps only requested keys that exist in the first row, then appends remaining first-row keys that were not named in the order.

This means column derivation assumes the first row represents the report schema. If later rows contain fields absent from the first row, those fields are not added automatically. Callers that need a complete schema should normalize the result rows before passing them to the component.

```mermaid
flowchart LR
    Input["Result rows"] --> HasRows{"Rows available?"}
    HasRows -->|"No"| Empty["No columns"]
    HasRows -->|"Yes"| First["Read keys from first row"]
    First --> Explicit{"Explicit order supplied?"}
    Explicit -->|"No"| Natural["Use first-row key order"]
    Explicit -->|"Yes"| Ordered["Keep existing ordered keys"]
    Ordered --> Remaining["Append unlisted first-row keys"]
    Natural --> Output["Column list"]
    Remaining --> Output
```

## Loading, Empty, and Error Boundaries

The module models loading and empty results, but it does not define an error state. A consumer should handle query failures outside the table and pass successful data or an empty result set to the table.

- **Loading:** pass `loading={true}` and select suitable skeleton dimensions. The grid uses placeholder columns, while the card presentation uses the report skeleton.
- **Empty:** pass `emptyState` to configure the shared `NoData` presentation. `emptyMessage` remains as a deprecated compatibility option and is mapped to the empty-state title by the parent table.
- **Loaded:** pass `loading={false}` and the result rows. The table derives columns and renders values immediately.
- **Nested loading:** set `loadingRegion={false}` or `region={false}` when a parent region already announces the same operation.

## CSV Export

`exportToCSV` is a browser-only download helper. It exits without side effects when there are no rows or columns. Otherwise it:

1. Writes the supplied column names as the header row.
2. Writes one row for each result record in the supplied column order.
3. Converts missing values to empty CSV fields.
4. Converts other values to strings.
5. Wraps cells containing commas, quotes, or line breaks in double quotes.
6. Escapes embedded quotes by doubling them.
7. Creates a `text/csv;charset=utf-8;` blob.
8. Starts a hidden anchor download using `${filename}.csv`.
9. Removes the anchor and revokes the object URL.

The export helper does not prepend a byte-order mark, perform formula sanitization, or add fields not present in the `columns` argument. Applications exporting untrusted values should assess spreadsheet formula risks in their downstream workflow.

## Interaction and Data Flow

```mermaid
sequenceDiagram
    participant Consumer as "Report consumer"
    participant Table as "QueryReportTable"
    participant Utils as "Column and export utilities"
    participant View as "Header, rows, or grid"
    participant Browser as "Browser download API"

    Consumer->>Table: Supply result rows and options
    Table->>Utils: Derive columns from first row
    Utils-->>Table: Ordered column list
    Table->>View: Render selected variant and layout
    View-->>Consumer: Display values and truncation tooltips
    Consumer->>Table: Request CSV export
    Table->>Utils: Export rows and columns
    Utils->>Browser: Create blob and click hidden download link
    Browser-->>Consumer: Download filename.csv
```

## Styling and Layout Contracts

The module intentionally reuses shared class constants from the data-table row implementation rather than introducing an independent spacing system. The key layout contracts are:

- Columns are fixed-width flex items and do not shrink below their assigned width.
- Rows are horizontal flex containers, so wide reports overflow horizontally rather than wrapping cell content.
- Cells hide overflow and truncate text to preserve one-line row geometry.
- Default rows use the shared data-table card frame and spacing token.
- Compact rows use a 56-pixel row and border separators.
- Headers and cells use separate text scales appropriate to their role.

When adding a new layout, preserve these contracts so header and body columns remain aligned and loading geometry remains credible.

## Integration Guidance

Use the public table component as the integration boundary rather than importing the internal row or grid pieces directly. A typical integration should:

1. Normalize query records into `QueryResultRow` values.
2. Decide whether the first-row schema is sufficient or normalize all possible keys first.
3. Pass `columnOrder` when the query's natural key order is not suitable for users.
4. Set `columnWidth` consistently with the expected field lengths.
5. Provide `emptyState` for domain-specific no-result guidance.
6. Use `onExport` for notifications or analytics after a download request.
7. Disable duplicate loading announcements when embedded in another loading region.

The module is consumed through the application’s pinned preview artifact, `@flamingo-stack/openframe-frontend-core@0.0.977`, rather than publishing its own independent package.

## Constraints and Maintenance Notes

- The implementation is client-only because grid state, truncation measurement, tooltips, Blob creation, and DOM download operations require browser APIs.
- Column discovery is based on the first row, not the union of all row keys.
- Sorting is explicitly disabled in the grid adapter; changing that would require a defined semantic for heterogeneous query values.
- The row identifier is the array index, so this table is not intended to preserve row identity across reordering or streaming updates.
- CSV export uses the caller-provided column list, so the displayed order and downloaded order stay aligned.
- The header and row tooltip checks occur on pointer entry; if a container is resized while the pointer remains stationary, the truncation state is not proactively recomputed.
- The module relies on shared `DataTable`, loading, tooltip, and no-data contracts. Changes to those primitives should be checked against both default and compact variants.

## Source Components

All implementation source links below are pinned to the documented OpenFrame OSS Library revision:

- [Query report table grid](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-grid.tsx)
- [Query report table header](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-header.tsx)
- [Query report table row and styling helpers](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-row.tsx)
- [Query report table skeleton](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-skeleton.tsx)
- [Query report table public types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/types.ts)
- [Query report table utilities](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/query-report-table/utils.ts)

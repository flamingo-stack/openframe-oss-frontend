# Query Report Table Ui

The Query Report Table Ui module is a reusable React presentation layer for displaying tabular query results. It accepts rows represented as string, number, or null-valued records, derives a stable set of columns, renders default or compact layouts, exposes CSV export, and provides accessible loading and empty states.

The implementation is supplied at runtime by the pinned `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source files documented here are hosted in that library rather than in this repository.

## Purpose and Scope

Query Report Table Ui is designed for report-like result sets whose schema is determined by returned object keys. Its responsibilities are:

- Normalize the result shape into an ordered column list.
- Render a title bar, optional actions, export control, headers, rows, loading state, and empty state through the shared data-table system.
- Present null and undefined values consistently as `-` in the visual table.
- Keep long header and cell values usable through truncation detection and tooltips.
- Support card-style rows, compact separated rows, and a resizable grid layout for the default variant.
- Export the displayed columns and values as a browser-generated CSV file.

The module does not fetch query data, interpret query syntax, paginate results, or sort rows. Those concerns remain with the consuming application and its data or state layer.

## Detailed Sub-Modules

The implementation is split into two documented concerns:

- [Rendering](rendering.md) covers the grid adapter, headers, rows, truncation tooltips, visual variants, shared layout classes, and loading skeletons.
- [Contracts And Export](contracts-and-export.md) covers the public TypeScript contracts, column derivation, CSV escaping, browser download flow, and integration boundaries.

## Architecture Overview

The module is composed of a public table contract, column and export utilities, two loaded row presentations, a grid adapter, and a loading skeleton. The higher-level `QueryReportTable` composition is represented by `QueryReportTableProps`; the supplied implementation files provide the table-specific building blocks used by that composition.

```mermaid
flowchart TD
    Consumer["Report Consumer"] --> Props["QueryReportTableProps"]
    Props --> Columns["deriveColumns"]
    Props --> Export["exportToCSV"]
    Props --> Variant{{"Default or Compact?"}}
    Variant --> Header["QueryReportTableHeader"]
    Variant --> Row["QueryReportTableRow"]
    Variant --> Grid["QueryReportTableGrid"]
    Props --> Loading["QueryReportTableSkeleton"]
    Grid --> DataTable["Shared DataTable"]
    Grid --> UseTable["useDataTable"]
    Header --> Tooltip["Tooltip for truncated headers"]
    Row --> TooltipCell["Tooltip for truncated cells"]
    Loading --> LoadingRegion["LoadingRegion and LoadingItems"]
```

## Component Responsibilities

### Query Report Table Contract

The types file defines the public data model and component contracts:

- `QueryResultRow` is a `Record<string, string | number | null>`.
- `QueryReportTableVariant` permits `default` and `compact` presentations.
- `QueryReportTableProps` controls data, title, loading, empty content, column sizing and ordering, export behavior, header actions, layout, and CSS class overrides.
- `QueryReportTableHeaderProps` describes the columns, fixed starting width, variant, and optional class name for a header.
- `QueryReportTableRowProps` describes one result row and its visual configuration.
- `QueryReportTableSkeletonProps` describes the number of placeholder rows and columns and whether the loading region announces itself.

The default values encoded in the contract are intended for a conventional report: loading is enabled when requested by the parent, eight skeleton rows and six skeleton columns are typical, columns begin at 160 pixels, export is enabled, and the default visual variant uses card rows. Consumers can override these defaults at the composition boundary.

### Query Report Table Header

`QueryReportTableHeader` renders one horizontal header row. Each column receives the configured fixed width, allowing it to line up with the cells below. The `compact` variant changes the surrounding row classes but does not change the column contract.

Each header cell measures its rendered text on mouse entry. A tooltip is enabled only when the text overflows its available width. This keeps full column names discoverable without displaying redundant tooltips for text that already fits.

### Query Report Table Row

`QueryReportTableRow` renders one result object as a horizontal set of fixed-width cells. It converts `null` and `undefined` to `-`, while all other supported values are stringified.

The row uses shared data-table row classes:

- The default variant uses a bordered/card-like row frame and desktop row height.
- The compact variant uses a 56-pixel row with bottom separators and no card gap.
- Cells are non-shrinking, vertically centered, and overflow-hidden.
- Truncated cell values expose a top-positioned tooltip after overflow is detected on mouse entry.
- Loading-item properties are attached to the row so the row participates in the shared loading semantics.

The exported class helpers—`queryReportRowFrameClass`, `queryReportRowCellsClass`, `queryReportHeaderClass`, and `queryReportRowsClass`—keep loaded and skeleton presentations structurally aligned.

### Query Report Table Grid

`QueryReportTableGrid` adapts query results to the shared `DataTable` in `layout="grid"` mode. It is used by the default variant when a report needs one bordered, horizontally scrollable table rather than separate card rows.

During loading, it creates unnamed placeholder column definitions from `skeletonColumns`, disables sorting, and supplies no data rows. Once data is available, it creates one definition per derived column. Each definition:

- Uses the result key as its identifier and header.
- Reads the value from the corresponding row key.
- Starts at `columnWidth` and cannot shrink below the shared text grid minimum.
- Supplies a plain text grid-cell renderer that displays `-` for missing values.

The grid deliberately has no column-settings gear or sorting behavior: its columns are determined by the query result and the module explicitly disables sorting.

### Query Report Table Skeleton

`QueryReportTableSkeleton` mirrors the loaded header and row geometry while the result is being read. It wraps the placeholders in a `LoadingRegion` labeled `Loading results`; the `region` prop controls whether that region announces itself when already nested in another loading region.

The skeleton renders:

1. One placeholder header cell per requested column.
2. The requested number of placeholder rows.
3. One placeholder cell per column in every row.
4. Deterministic variation in text-line widths to avoid a visually uniform loading block.

The same compact/default class helpers are used for skeleton and loaded content, preventing layout shifts when the result arrives.

## Data Preparation and Export

### Column Derivation

`deriveColumns` obtains the initial column list from the keys of the first data row. With no explicit order, that key order is returned unchanged. With `columnOrder`, keys that exist in the first row are emitted in the requested order, followed by first-row keys not mentioned in the requested order.

This means the explicit order is advisory rather than a schema declaration: unknown requested keys are ignored, and discovered keys are not lost. Because the function inspects only the first row, callers should provide consistently shaped result objects when they need every row to share the same columns.

```mermaid
flowchart LR
    Input["Result Rows"] --> HasRows{{"Rows available?"}}
    HasRows -->|"No"| Empty["Return no columns"]
    HasRows -->|"Yes"| First["Read keys from first row"]
    First --> Order{{"Explicit column order?"}}
    Order -->|"No"| Natural["Return discovered key order"]
    Order -->|"Yes"| Requested["Keep known ordered keys"]
    Requested --> Remaining["Append undiscovered-order keys"]
    Natural --> Output["Renderable columns"]
    Remaining --> Output
```

### CSV Export

`exportToCSV` is a browser-only download helper. It returns immediately when the data or column list is empty. Otherwise it:

1. Writes the selected column names as the header row.
2. Writes one row per result object in the supplied column order.
3. Converts null and undefined values to empty CSV fields.
4. Stringifies supported non-null values.
5. Quotes values containing commas, double quotes, or line breaks, doubling embedded double quotes according to CSV escaping rules.
6. Creates a `text/csv;charset=utf-8;` blob.
7. Triggers an invisible anchor download using the requested filename plus `.csv`.
8. Removes the temporary anchor and revokes the object URL.

The helper does not invoke notifications itself. `QueryReportTableProps.onExport` exists so the consuming composition can show a toast or record an export event after the download is triggered.

## Rendering and State Flow

```mermaid
sequenceDiagram
    participant Consumer
    participant Table as "Query Report Table"
    participant Utility as "deriveColumns"
    participant View as "Header, Rows, or Grid"
    participant Loading as "Skeleton and Loading Region"

    Consumer->>Table: Provide data and display options
    Table->>Utility: Derive columns from first result row
    Utility-->>Table: Return ordered column keys
    alt loading is true
        Table->>Loading: Render requested skeleton rows and columns
        Loading-->>Consumer: Announce Loading results when enabled
    else data is available
        Table->>View: Render headers and result rows
        View-->>Consumer: Show values and overflow tooltips
    end
```

## Layout and Variant Behavior

| Configuration | Header and rows | Sorting | Horizontal behavior | Typical use |
|---|---|---|---|---|
| Default with card layout | Shared header plus card-like rows | Not provided by this module | Fixed-width cells in the parent layout | Readable report cards |
| Default with grid layout | Shared `DataTable` header and body | Disabled | Grid scrolls inside itself; columns start at `columnWidth` | Wide query results |
| Compact | Flat 56-pixel rows with separators | Not provided by this module | Fixed-width cells | Dense operational reports |
| Loading | Skeleton header and rows | Not applicable | Mirrors the selected geometry | Query execution or refresh |

The title bar, export action, empty state, and additional header actions are common table-level concerns. Compact reports ignore the grid layout option according to the public contract.

## Integration Guidance

When integrating Query Report Table Ui:

1. Convert query output into `QueryResultRow[]` before rendering.
2. Keep object keys stable across rows, especially when relying on `deriveColumns`.
3. Pass a `columnOrder` when report consumers require a presentation order independent of query response order.
4. Choose a `columnWidth` that accommodates the expected values while allowing the grid to scroll for wide schemas.
5. Set `loadingRegion` to `false` when a parent already announces the same loading operation.
6. Provide `emptyState` for structured empty-state content; use `emptyMessage` only for compatibility with older callers.
7. Use `onExport` for application-level feedback because `exportToCSV` performs the download but does not display a notification.
8. Treat export as a client-side operation: the implementation uses `Blob`, `URL.createObjectURL`, and the browser document.

## Dependency Boundaries

The module composes shared primitives from the OpenFrame frontend core library, including `DataTable`, `useDataTable`, tooltip primitives, loading-region primitives, skeleton primitives, and shared row class constants. It does not own those primitives or their data-fetching behavior.

At the repository level, the frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded in the repository ecosystem metadata. The documented source implementation is available in the library repository:

- [Query Report Table Grid source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-grid.tsx)
- [Query Report Table Header source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-header.tsx)
- [Query Report Table Row source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-row.tsx)
- [Query Report Table Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/query-report-table-skeleton.tsx)
- [Query Report Table types source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/types.ts)
- [Query Report Table utilities source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/utils.ts)

## Operational Considerations

- **Schema assumption:** Columns come from the first row, so heterogeneous row keys can produce incomplete or uneven displays.
- **Missing values:** Visual cells use `-`, while CSV fields for null and undefined are empty.
- **Performance:** Column definitions are memoized in the grid; the parent should avoid recreating large data sets unnecessarily when the result has not changed.
- **Accessibility:** Loading regions announce the loading label when enabled, and truncated text remains available through tooltips. Consumers should still provide meaningful titles and empty-state content.
- **Browser requirement:** CSV export depends on browser DOM and Blob APIs and should not run during server rendering.
- **Sorting and pagination:** Neither is implemented by this module. Add those behaviors at the consuming report or data-service layer if required.

## Summary

Query Report Table Ui provides a consistent, query-shaped table experience across card, compact, grid, empty, loading, and export states. Its small API separates data preparation and browser export utilities from presentation components, while shared OpenFrame data-table and loading primitives keep geometry, interaction, and accessibility behavior consistent with the rest of the frontend core library.

# Contracts And Export

The Contracts And Export module defines the data contracts and browser-side export utilities used by the Query Report Table. It turns a collection of query result records into a stable column model for rendering and, when requested, into a downloadable CSV file.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this application, it is consumed as part of the Query Report Table UI rather than as an independent screen or service.

## Purpose And Scope

Contracts And Export has two responsibilities:

1. **Describe table inputs and rendering states** through TypeScript types.
2. **Normalize and export tabular data** through `deriveColumns` and `exportToCSV`.

The module does not fetch query results, paginate data, render table rows, or persist exported files on a server. It receives already-materialized rows and uses browser download APIs for the final export.

## Module Location And Ownership

| Item | Value |
| --- | --- |
| Source package | `@flamingo-stack/openframe-frontend-core` |
| Source module | `openframe-frontend-core/src/components/ui/query-report-table` |
| Source files | `types.ts`, `utils.ts` |
| Consuming UI | Query Report Table |
| Runtime boundary | Browser, for CSV generation and download |
| Pinned package in this application | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |

The verified implementation source is [Contracts And Export source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/types.ts) for the contracts and [CSV and column utilities](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/query-report-table/utils.ts) for the behavior.

## Architecture Overview

Contracts And Export sits between query-result data and the Query Report Table's presentation layer. The contracts describe the table's complete input surface, while the utilities provide the column sequence and export representation used by the UI.

```mermaid
flowchart LR
    QueryData["Query result rows"] --> Contracts["Table contracts"]
    Contracts --> ColumnDerivation["deriveColumns"]
    ColumnDerivation --> TableHeader["Table header"]
    ColumnDerivation --> TableRows["Table rows"]
    Contracts --> ExportPolicy["Export configuration"]
    ExportPolicy --> CSVExport["exportToCSV"]
    CSVExport --> BrowserFile["Browser CSV download"]
```

### Architectural Boundaries

- **Input boundary:** `QueryResultRow[]` contains records whose values are strings, numbers, or `null`.
- **Contract boundary:** `QueryReportTableProps` combines data, loading, empty-state, layout, export, and styling options.
- **Column boundary:** `deriveColumns` converts the first row's keys and an optional requested order into the column list.
- **Export boundary:** `exportToCSV` serializes the selected columns and initiates a local browser download.
- **Presentation boundary:** Header, row, and skeleton contracts carry the dimensions and visual variant required by the surrounding table implementation.

## Data Contracts

### Query Result Rows

A query result row is a record with string keys and values of type `string`, `number`, or `null`:

```typescript
type QueryResultRow = Record<string, string | number | null>;
```

The contract intentionally excludes nested objects, arrays, booleans, and dates as distinct types. Values outside the declared type may still be coerced at runtime by the export utility, but they are not part of the supported TypeScript contract.

### Table Variants And Layout

`QueryReportTableVariant` supports two visual modes:

- `default`: card-oriented rows.
- `compact`: flat rows separated by borders.

The table also accepts a `DataTableLayout` for the default variant. The documented layouts are `cards` and `grid`; compact reports ignore this layout setting.

### QueryReportTableProps

`QueryReportTableProps` is the primary integration contract.

| Property | Type | Default or behavior |
| --- | --- | --- |
| `title` | `string` | Optional title above the table. |
| `data` | `QueryResultRow[]` | Required result rows. |
| `loading` | `boolean` | Controls the loading state. |
| `loadingRegion` | `boolean` | Announces the loading region; defaults to `true`. |
| `skeletonRows` | `number` | Skeleton row count; defaults to `8`. |
| `skeletonColumns` | `number` | Skeleton column count; defaults to `6`. |
| `emptyMessage` | `string` | Deprecated single-line empty-state title. |
| `emptyState` | `NoDataProps` | Preferred empty-state configuration and override for `emptyMessage`. |
| `columnWidth` | `number` | Initial fixed column width in pixels; defaults to `160`. |
| `columnOrder` | `string[]` | Optional preferred order for known keys. |
| `showExport` | `boolean` | Shows export controls; defaults to `true`. |
| `exportFilename` | `string` | Download filename stem; defaults to `query-results`. |
| `onExport` | `() => void` | Optional callback after export. |
| `headerActions` | `ReactNode` | Additional controls beside export. |
| `variant` | `QueryReportTableVariant` | `default` or `compact`. |
| `layout` | `DataTableLayout` | Applies to the default variant. |
| `className` | `string` | Container styling hook. |
| `tableClassName` | `string` | Table styling hook. |

`emptyState` supersedes `emptyMessage` when both are supplied. This allows callers to migrate from a legacy string message to the richer `NoDataProps` contract without changing the data contract.

### Row, Header, And Skeleton Contracts

The supporting contracts describe the shared information passed to table subcomponents:

- `QueryReportTableRowProps` contains one `row`, the resolved `columns`, a `columnWidth`, an optional `variant`, and an optional class name.
- `QueryReportTableHeaderProps` contains the resolved `columns`, a `columnWidth`, an optional `variant`, and an optional class name.
- `QueryReportTableSkeletonProps` contains skeleton `rows`, `columns`, and `columnWidth`, plus optional `variant`, class name, and loading-region announcement behavior through `region`.

Keeping the resolved column list in these contracts ensures the header and every row use the same ordering decision.

## Column Derivation

`deriveColumns(data, columnOrder)` produces the column list used by the table and export path.

```mermaid
flowchart TD
    Start["Receive data and optional order"] --> HasData{{"Has at least one row?"}}
    HasData -->|"No"| Empty["Return empty column list"]
    HasData -->|"Yes"| FirstKeys["Read keys from first row"]
    FirstKeys --> HasOrder{{"Has a non-empty column order?"}}
    HasOrder -->|"No"| Natural["Return first-row key order"]
    HasOrder -->|"Yes"| Filter["Keep requested keys that exist"]
    Filter --> Append["Append remaining first-row keys"]
    Append --> Result["Return resolved columns"]
    Natural --> Result
    Empty --> Result
```

### Derivation Rules

1. An empty data array returns `[]`.
2. Without a non-empty `columnOrder`, the function returns `Object.keys(data[0])`.
3. With an explicit order, keys absent from the first row are discarded.
4. Keys listed in the explicit order are emitted first.
5. Keys from the first row that were not explicitly ordered are appended in their original order.
6. Column discovery is based only on the first row. Keys that occur exclusively in later rows are not added.

For example, the following input produces `['id', 'name', 'status']` because `owner` is not present in the first row and is therefore not discovered:

```typescript
const data = [
  { name: 'Alpha', id: 1, status: 'open' },
  { name: 'Beta', id: 2, owner: 'Support', status: 'closed' },
];

const columns = deriveColumns(data, ['id', 'name']);
// ['id', 'name', 'status']
```

This first-row behavior is important when query results are sparse or when different records have different keys. Callers that need a union of keys must normalize the data before passing it to the table.

## CSV Export

`exportToCSV(data, columns, filename)` creates a CSV representation and starts a browser download. It returns `void` and has no server-side persistence behavior.

```mermaid
sequenceDiagram
    participant Table as Query Report Table
    participant Utility as exportToCSV
    participant Browser as Browser APIs
    participant User as User
    Table->>Utility: Pass rows, columns, filename
    Utility->>Utility: Build escaped header and rows
    Utility->>Browser: Create CSV Blob
    Utility->>Browser: Create object URL
    Utility->>Browser: Create hidden download link
    Browser-->>User: Download filename.csv
    Utility->>Browser: Remove link and revoke object URL
```

### Export Rules

- If `data` is empty or `columns` is empty, the function returns immediately and creates no file.
- The header is the comma-separated `columns` list.
- Each data row is serialized using the same column order.
- `null` and `undefined` values become empty fields.
- Other values are converted with `String(value)` before escaping.
- A cell is quoted when it contains a comma, a double quote, a line feed, or a carriage return.
- Double quotes inside a quoted cell are doubled, as required by CSV conventions.
- Rows are joined with line feeds.
- The generated Blob uses the MIME type `text/csv;charset=utf-8;`.
- The download name is the supplied `filename` followed by `.csv`.
- The temporary object URL and hidden anchor are cleaned up after the click is initiated.

### Escaping Example

```text
Input values:
name = Ada, status = "Ready", note = Line 1
Line 2

CSV row:
Ada,"""Ready""","Line 1
Line 2"
```

The utility protects commas, quotes, and line breaks from changing the CSV field structure. It does not add a byte-order mark, perform locale-specific number formatting, or sanitize formula-like values for spreadsheet applications.

## End-To-End Data Flow

```mermaid
flowchart TD
    Input["Query result data"] --> Props["QueryReportTableProps"]
    Props --> Resolve["Resolve columns"]
    Resolve --> Display["Render header and rows"]
    Resolve --> ExportButton["Export action"]
    Props --> ExportOptions["Filename and callback options"]
    ExportButton --> ExportOptions
    ExportOptions --> Serialize["Serialize selected columns"]
    Serialize --> Escape["Escape CSV cells"]
    Escape --> Blob["Create CSV Blob"]
    Blob --> Download["Start local download"]
    Download --> Callback["Run onExport callback in table integration"]
```

The callback is part of `QueryReportTableProps`; the utility itself only creates the download. The surrounding table is responsible for deciding when to call the utility and when to invoke `onExport`.

## Integration Guidance

### Supplying Stable Columns

Use `columnOrder` when the display or export order must be predictable. Include the preferred keys in the desired order; discovered keys not included in that list will still be appended.

```typescript
const reportProps: QueryReportTableProps = {
  data: rows,
  columnOrder: ['device', 'status', 'lastSeen'],
  exportFilename: 'device-report',
  showExport: true,
};
```

### Handling Empty And Loading States

Use `loading` while the query is pending and configure `skeletonRows` and `skeletonColumns` when the defaults do not match the expected report shape. Use `emptyState` for structured empty-state behavior. Avoid introducing a separate empty-state decision in consumers when the table contract already expresses it.

### Selecting A Visual Mode

Choose `variant: 'compact'` for dense, flat reports. Use the default variant when card rows or the configurable `cards` and `grid` layouts are appropriate. `columnWidth` applies as the starting width for table columns and skeleton presentation.

### Export Preconditions

Before invoking the export path, ensure that:

- the data has been normalized to the supported row shape;
- the resolved columns represent the intended fields;
- the filename is a meaningful stem without relying on the utility to sanitize it;
- the browser context supports `Blob`, object URLs, and programmatic anchor clicks.

## Invariants And Edge Cases

- Empty data always yields no derived columns and no CSV download.
- An empty `columnOrder` behaves the same as an omitted order.
- Unknown keys in `columnOrder` are ignored.
- Later-row-only keys are not exported unless they are also present in the first row's key set.
- Missing values for a resolved column produce empty CSV cells, preserving column positions.
- Header values are escaped through the same cell-escaping function as data values.
- The filename is used as supplied and receives a `.csv` suffix.
- Export is entirely client-side; large datasets consume memory for the assembled CSV string and Blob.

## Testing Considerations

Tests around this module should cover:

1. Empty data for both `deriveColumns` and `exportToCSV`.
2. Natural first-row key ordering.
3. Explicit ordering with unknown and duplicate requested keys.
4. Keys present only in later rows.
5. `null` and `undefined` cell output.
6. Commas, quotes, line feeds, and carriage returns in headers and values.
7. Numeric values and their string conversion.
8. Correct `.csv` filename construction.
9. Creation and cleanup of the temporary object URL and download anchor.
10. The distinction between deprecated `emptyMessage` and preferred `emptyState` at the contract boundary.

Because the export function uses browser globals, unit tests should provide controlled implementations for `Blob`, `URL.createObjectURL`, `URL.revokeObjectURL`, and DOM anchor operations rather than writing files to the test runner's filesystem.

## Operational Limitations

Contracts And Export is intentionally small and synchronous. It does not stream rows, chunk large files, encode alternate delimiters, or negotiate export capabilities with a backend. Consumers handling very large query results should consider the memory cost of constructing the complete CSV string and Blob before download.

The module also treats the first row as the schema source. That is efficient and deterministic, but it places responsibility on the caller to normalize heterogeneous query results when a complete union of fields is required.

## Summary

Contracts And Export is the contract and serialization seam for Query Report Table. Its TypeScript interfaces define how data, loading, empty states, layout, variants, and export controls are configured. `deriveColumns` establishes a deterministic first-row-based schema with optional ordering, while `exportToCSV` performs standards-compatible cell escaping and starts a client-side CSV download. Together, these pieces keep table rendering and export aligned without introducing a backend export dependency.

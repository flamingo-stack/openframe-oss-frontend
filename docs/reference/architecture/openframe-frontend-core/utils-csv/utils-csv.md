# Utils Csv

The Utils Csv module provides the shared CSV boundary for OpenFrame frontend applications. It serializes typed row data into CSV, parses RFC 4180-style CSV text into cell matrices, and protects exported cells from spreadsheet formula injection. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used at runtime by this repository's web application.

Source implementation: [`csv.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/csv.ts)

## Purpose And Scope

Utils Csv centralizes both sides of CSV exchange:

- **Export:** `toCsv` converts rows and column definitions into a header row followed by newline-delimited data rows.
- **Cell encoding:** `csvEscape` converts arbitrary values to safe CSV cells, including quoting for commas, quotation marks, and line breaks.
- **Import:** `parseCsv` reads quoted and unquoted CSV text into a two-dimensional array of trimmed strings.
- **Round-trip normalization:** `csvUnescape` removes the apostrophe added by formula neutralization when reading values written by this module.
- **Type guidance:** `CsvColumn<TRow>` describes how a source row maps to a CSV header and cell value.
- **Content metadata:** `CSV_CONTENT_TYPE` identifies generated output as UTF-8 CSV.

The module is deliberately small and dependency-free. It does not infer schemas, convert strings into numbers or dates, validate column counts, or provide domain-specific row models.

## Architecture Overview

The module sits in the shared frontend library rather than in an application-specific feature. Applications provide rows and column definitions; Utils Csv owns cell safety and CSV syntax.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Utils["Utils Csv"]
    Utils --> Export["CSV Export"]
    Utils --> Import["CSV Import"]
    Export --> Spreadsheet["Spreadsheet or File Consumer"]
    File["CSV File or Text Input"] --> Import
```

### Ownership And Delivery

The source file belongs to the `openframe-oss-lib` repository and is published as part of `@flamingo-stack/openframe-frontend-core`. OpenFrame OSS Frontend consumes that library through the pinned package URL recorded in the repository ecosystem metadata. Consequently, changes to the implementation are library changes, while application integration determines which rows and columns are exported or imported.

## Public API

### `CsvColumn<TRow>`

`CsvColumn<TRow>` is the configuration contract used by `toCsv`:

| Member | Type | Description |
| --- | --- | --- |
| `header` | `string` | Header text for the output column. It is passed through `csvEscape`, just like a data cell. |
| `value` | `(row: TRow) => unknown` | Extracts the value for the current row. The result is normalized by `csvEscape`. |

The generic row type keeps column extraction type-safe without requiring the CSV utility to know the shape of a feature's data.

### `csvEscape(value)`

`csvEscape` converts one value into a CSV-safe string.

Behavior:

1. `null` and `undefined` become an empty cell.
2. Other values are converted with `String(value)`.
3. Values beginning with `=`, `+`, `-`, or `@` are prefixed with an apostrophe unless they are plain numeric literals.
4. Cells containing a comma, quotation mark, line feed, or carriage return are wrapped in double quotes.
5. Double quotes inside a quoted cell are doubled according to CSV conventions.

The formula-neutralization step protects spreadsheet users when an exported CSV is opened in software that evaluates formulas. Numeric literals remain numeric-looking, including signed, decimal, and scientific notation forms accepted by the module's numeric pattern.

### `toCsv<TRow>(rows, columns)`

`toCsv` creates a complete CSV document:

- The first line is produced from `columns.map(column => csvEscape(column.header))`.
- Each following line maps one row through the same column order.
- Fields are joined with commas.
- Lines are joined with `\n`.
- An empty row collection still produces the escaped header line.
- An empty column collection produces an empty header and one empty line for each supplied row.

The function preserves the caller's column order and does not mutate the input rows or column definitions.

### `csvUnescape(cell)`

`csvUnescape` performs the inverse of the module's formula-neutralization convention rather than a full CSV parse. It:

- Trims leading and trailing whitespace from the supplied cell.
- Removes one leading apostrophe only when the next character is `=`, `+`, `-`, or `@`.

Use it after `parseCsv` when the consumer wants values written by `toCsv` to match their original pre-export form. It should not be treated as a general-purpose quote decoder; quote handling is performed by `parseCsv`.

### `parseCsv(csv)`

`parseCsv` returns `string[][]`, where each inner array represents one row and each item represents one cell.

Supported input forms include:

- Quoted cells containing commas.
- Quoted cells containing doubled quotation marks.
- Quoted cells containing line breaks.
- LF line endings.
- CRLF line endings.
- Unquoted cells.
- Empty input, which returns no rows.

Cells are trimmed when they are pushed into a row. Quoted content is accumulated across physical line breaks, so a newline inside a quoted cell is data rather than a row boundary.

## Export Flow

The export path is a pipeline from application data to safe text.

```mermaid
flowchart TD
    Rows["Typed Rows"] --> Columns["Column Definitions"]
    Columns --> Header["Escape Headers"]
    Rows --> Values["Extract Cell Values"]
    Values --> Cells["Escape Cells"]
    Header --> Join["Join Fields With Commas"]
    Cells --> Join
    Join --> Lines["Join Rows With Newlines"]
    Lines --> Csv["CSV Document"]
```

For every header and data value, `toCsv` delegates to `csvEscape`. This ensures that headers receive the same quoting and formula-neutralization treatment as ordinary data. A column extractor may return any value accepted by JavaScript string conversion, including numbers, booleans, `null`, and `undefined`.

## Import Flow

The import path uses a character scanner with explicit quoted-state handling.

```mermaid
flowchart TD
    Text["CSV Text"] --> Scan["Scan Characters"]
    Scan --> Quote["Quoted Cell State"]
    Scan --> Separator["Comma Separator"]
    Scan --> LineEnd["LF or CRLF"]
    Quote --> Cell["Accumulate Cell Content"]
    Separator --> Row["Append Trimmed Cell"]
    LineEnd --> Row
    Row --> Matrix["Rows of Cells"]
    Matrix --> Normalize["Optional csvUnescape"]
```

Inside a quoted cell, a pair of adjacent double quotes is interpreted as one literal quotation mark. A single closing quotation mark exits quoted mode. Outside quoted mode, commas terminate cells and LF or CRLF terminates rows. Any remaining cell or partially built row is appended after the scan completes.

## Security Model

CSV files can become executable input when opened by spreadsheet software. A cell beginning with a formula prefix can be interpreted as a formula rather than displayed as text. Utils Csv addresses this CSV injection risk during export:

- `=HYPERLINK(...)` is prefixed with an apostrophe.
- Text beginning with `+`, `-`, or `@` is treated the same way.
- Plain numeric literals beginning with a sign are allowed through so signed numbers are not altered.
- The apostrophe is removed from the logical value by `csvUnescape` for this module's own round trips.

This protection applies to generated output. `parseCsv` does not sanitize or neutralize imported content; it only parses syntax. Applications should treat imported cells as untrusted data and apply domain validation before using them in commands, URLs, queries, or rendered markup.

## Data Contracts And Edge Cases

| Input or condition | Result |
| --- | --- |
| `null` or `undefined` passed to `csvEscape` | Empty cell |
| Value containing comma, quote, LF, or CR | Quoted cell; internal quotes are doubled |
| Text beginning with `=`, `+`, `-`, or `@` | Apostrophe-prefixed cell unless it matches the numeric literal pattern |
| Empty string passed to `parseCsv` | No rows |
| Trailing newline in parsed input | No additional empty row is emitted solely by that newline |
| Quoted newline | Preserved as cell content |
| Whitespace around a parsed cell | Trimmed |
| Uneven row lengths | Preserved; no padding or validation is performed |
| Empty column list in `toCsv` | Empty header plus one empty output line per row |

The parser is intentionally permissive. It does not report malformed quoting, reject unterminated quoted cells, enforce a consistent number of cells per row, or expose row and column positions for diagnostics. Consumers that need strict validation should add it after parsing.

## Usage Pattern

The following example shows the intended typed export and import flow.

```typescript
import { parseCsv, toCsv, csvUnescape } from '@flamingo-stack/openframe-frontend-core'

type DeviceRow = {
  name: string
  status: string
}

const rows: DeviceRow[] = [
  { name: 'Workstation, East', status: 'Online' },
  { name: '=HYPERLINK("https://example.invalid")', status: 'Offline' },
]

const csv = toCsv(rows, [
  { header: 'Name', value: row => row.name },
  { header: 'Status', value: row => row.status },
])

const importedRows = parseCsv(csv).map(row => row.map(csvUnescape))
```

The example demonstrates two important boundaries: `toCsv` handles output encoding and formula neutralization, while `parseCsv` returns raw parsed cells and `csvUnescape` is an explicit opt-in for restoring values that this module neutralized during export.

## Integration Guidance

### Defining Columns

Keep column definitions close to the feature that owns the row type. Use stable, user-facing header text and deterministic value extractors. Avoid embedding feature-specific formatting decisions in the CSV utility itself; format dates, labels, or identifiers before returning them from a column extractor when that is part of the export contract.

### Handling Downloads

When exposing generated text as a browser download, use `CSV_CONTENT_TYPE` as the content type. The utility only creates text; download naming, Blob creation, browser APIs, and UI behavior remain application responsibilities.

### Handling Imports

After `parseCsv`:

1. Identify the header row according to the feature's import contract.
2. Validate required headers and row widths.
3. Apply `csvUnescape` if the producer is known to use this module's neutralization convention.
4. Convert strings into domain types explicitly.
5. Reject or report invalid rows before persistence or execution.

## Performance Characteristics

Both serialization and parsing are linear in the amount of input data, excluding the cost of user-provided value extractors:

- Export visits each row once and each configured column once per row.
- Parsing visits each input character once, with a constant amount of state per character.
- The output is materialized fully in memory as a string or matrix.

For very large files, callers should account for the memory cost of holding both the source data and the generated or parsed representation.

## Testing Considerations

Tests for consumers of Utils Csv should cover:

- Headers and rows with commas, quotes, LF, and CRLF content.
- Empty rows and empty values.
- Signed numbers, decimals, and scientific notation.
- Formula-like text beginning with each neutralized prefix.
- Round trips through `toCsv`, `parseCsv`, and `csvUnescape`.
- Uneven rows and malformed or incomplete quoted input if the application accepts external files.
- Preservation of quoted newlines.

The source implementation is the authoritative reference for exact parsing behavior, particularly for permissive or malformed input.

## Related Components

Utils Csv is a utility module within the `utils` area of `@flamingo-stack/openframe-frontend-core`. It is independent of UI components and domain modules. Feature modules that provide table data can depend on it for export, while import workflows should layer their own schema validation on top of the returned cell matrix.

## Summary

Utils Csv provides a single, shared CSV contract for OpenFrame frontend applications. `toCsv` and `csvEscape` produce RFC-style CSV with spreadsheet formula neutralization, while `parseCsv` and `csvUnescape` support safe, explicit round trips. The module handles syntax and cell-level safety; applications remain responsible for domain schemas, validation, download behavior, and imported-data policy.

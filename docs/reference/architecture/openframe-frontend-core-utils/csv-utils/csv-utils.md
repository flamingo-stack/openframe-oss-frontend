# Csv Utils

The Csv Utils module provides the shared CSV serialization and parsing primitives used by OpenFrame frontend applications. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and centralizes three concerns: converting row objects into CSV text, parsing CSV text into cell matrices, and neutralizing spreadsheet formulas during export.

The implementation is defined in [`csv.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/csv.ts) in the OpenFrame OSS Library.

## Purpose and Scope

Csv Utils is intentionally small and dependency-free. It supports application features that need to:

- Export arbitrary row objects through column descriptors.
- Escape CSV cells according to RFC 4180-style quoting rules.
- Neutralize potentially executable spreadsheet formulas in exported cells.
- Parse CSV text containing quoted commas, doubled quotes, and embedded line breaks.
- Restore values written by the exporter when reading them back through `csvUnescape`.

The module does not infer headers, convert cell types, validate a rectangular table, or perform schema mapping. `parseCsv` returns strings, while callers decide how those strings should be interpreted.

## Architecture Overview

Csv Utils is a pure transformation layer. Export callers provide rows and column definitions; import callers provide CSV text. No network, browser, storage, or application state is involved.

```mermaid
flowchart LR
    Rows["Application Rows"] --> Columns["CsvColumn Definitions"]
    Columns --> ToCsv["toCsv"]
    Rows --> ToCsv
    ToCsv --> Escape["csvEscape"]
    Escape --> CsvDocument["CSV Document"]
    CsvDocument --> Parse["parseCsv"]
    Parse --> Cells["String Cell Matrix"]
    Cells --> Unescape["csvUnescape"]
    Unescape --> Values["Original Export Values"]
```

## Package Context

The frontend consumes Csv Utils from the OpenFrame OSS Library's frontend-core package. The current repository's ecosystem metadata identifies that package as the pinned npm dependency `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

At runtime, the dependency relationship is therefore:

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] -->|"npm dependency"| Core["OpenFrame Frontend Core"]
    Core --> CsvUtils["Csv Utils"]
    CsvUtils --> Exporters["Export Features"]
    CsvUtils --> Importers["Import Features"]
```

## Core Data Model

### CsvColumn

`CsvColumn<TRow>` describes one output column for a row type:

- `header: string` is the column heading. It is escaped using the same rules as data cells.
- `value: (row: TRow) => unknown` extracts the value to write for each row.

The generic row type allows a caller to keep column extraction type-safe without requiring the CSV utility to know the shape of the application data.

Conceptually, a column definition maps each row to one cell:

```typescript
type CsvColumn<TRow> = {
  header: string
  value: (row: TRow) => unknown
}
```

### CSV_CONTENT_TYPE

The source file also exports `CSV_CONTENT_TYPE`, whose value is `text/csv;charset=utf-8;`. It can be used when a caller creates a download response or otherwise needs the module's canonical CSV content type.

## Export Flow

`toCsv` is the high-level serializer. It writes a header row first, then writes one row for every input object.

```mermaid
flowchart TD
    Start["Rows and Columns"] --> Header["Escape Each Column Header"]
    Header --> HeaderLine["Join Headers With Commas"]
    Start --> RowValues["Evaluate Each Column Value Per Row"]
    RowValues --> CellEscape["Escape and Neutralize Each Cell"]
    CellEscape --> RowLines["Join Cells With Commas"]
    HeaderLine --> Document["Join Header and Data Lines With LF"]
    RowLines --> Document
    Document --> Result["CSV String"]
```

### toCsv

Signature:

```typescript
function toCsv<TRow>(
  rows: readonly TRow[],
  columns: readonly CsvColumn<TRow>[]
): string
```

Behavior:

1. Each column header is passed to `csvEscape`.
2. Each row is projected through every column's `value` function.
3. Each projected value is passed to `csvEscape`.
4. Cells in a row are joined with commas.
5. The escaped header row and data rows are joined with `\n`.

An empty row collection still produces the escaped header row. An empty column collection produces an empty header and one empty line for each input row because the implementation joins the generated lines directly.

## Cell Escaping and Formula Neutralization

### csvEscape

Signature:

```typescript
function csvEscape(value: unknown): string
```

`csvEscape` applies two independent protections:

1. **Nullish normalization**: `null` and `undefined` become an empty cell.
2. **Spreadsheet formula neutralization**: values beginning with `=`, `+`, `-`, or `@` receive a leading apostrophe unless they are plain numeric literals.
3. **CSV quoting**: cells containing a comma, double quote, LF, or CR are wrapped in double quotes, and embedded double quotes are doubled.

The formula rule prevents spreadsheet applications from interpreting exported text as a formula. For example, a value such as `=HYPERLINK("http://evil","click")` is exported with a leading apostrophe. Plain numeric forms such as `-12`, `+3.5`, `.25`, and `1e4` remain numeric-looking values rather than being apostrophe-prefixed.

The numeric exception is defined by the module's numeric-literal pattern. It accepts an optional sign, decimal forms with digits before or after the decimal point, and an optional exponent.

### Escaping Examples

```typescript
csvEscape(null)                 // ""
csvEscape(undefined)            // ""
csvEscape("North, East")       // "\"North, East\""
csvEscape('Say "hello"')       // "\"Say \"\"hello\"\"\""
csvEscape("=SUM(A1:A2)")      // "'=SUM(A1:A2)"
csvEscape("-42")               // "-42"
csvEscape("line 1\nline 2")    // "\"line 1\nline 2\""
```

The returned strings in this example are illustrative JavaScript string values. Quoting is applied only when required by the cell content.

## Import Flow

`parseCsv` reads CSV text character by character and produces a two-dimensional array of strings. It recognizes quoted and unquoted cells and supports both LF and CRLF line endings.

```mermaid
sequenceDiagram
    participant Caller
    participant Parser as CsvParser
    participant Output as CellMatrix
    Caller->>Parser: CSV text
    Parser->>Parser: Read cells and delimiters
    Parser->>Parser: Decode doubled quotes
    Parser->>Parser: Preserve quoted commas and line breaks
    Parser->>Output: Trim completed cells
    Output-->>Caller: string[][]
```

### parseCsv

Signature:

```typescript
function parseCsv(csv: string): string[][]
```

Parsing rules:

- Commas delimit unquoted cells.
- Double quotes begin and end quoted cells.
- A doubled double quote inside a quoted cell becomes one double quote.
- Commas inside quoted cells are retained as cell content.
- LF and CRLF terminate rows. A CR that is part of CRLF is consumed with the LF.
- Cell content is trimmed when a cell is completed, including content from quoted cells.
- Empty input returns an empty array.
- A final row is emitted when it contains cell content or at least one cell delimiter, even if the input does not end with a line ending.

The parser is deliberately a lightweight RFC 4180-style reader. It does not report malformed quoting as a structured error, and it does not enforce equal cell counts across rows.

### Parsing Example

```typescript
const csv = [
  'name,notes',
  'Ada,"Uses, commas"',
  'Grace,"Line one',
  'Line two"',
].join('\n')

parseCsv(csv)
// [
//   ['name', 'notes'],
//   ['Ada', 'Uses, commas'],
//   ['Grace', 'Line one\nLine two'],
// ]
```

## Restoring Exported Values

### csvUnescape

Signature:

```typescript
function csvUnescape(cell: string): string
```

`csvUnescape` performs the inverse cleanup needed for values written by `csvEscape`:

1. It trims the input cell.
2. It removes one leading apostrophe when that apostrophe is immediately followed by `=`, `+`, `-`, or `@`.

The function does not parse CSV syntax. Callers should run `parseCsv` first when starting with a CSV document, then apply `csvUnescape` to the cells whose original values need to be restored.

```typescript
const written = csvEscape('=HYPERLINK("https://example.com","open")')
const restored = csvUnescape(written)

// written:  "'=HYPERLINK(\"https://example.com\",\"open\")"
// restored: '=HYPERLINK("https://example.com","open")'
```

Because `csvUnescape` trims every cell, leading and trailing whitespace is not preserved through this round trip. It also removes a matching leading apostrophe from input that was not produced by this module, so callers should use it only when that normalization is intended.

## End-To-End Example

The following example shows a typed export followed by parsing and formula-marker restoration:

```typescript
type Device = {
  name: string
  owner: string | null
  score: number
}

const devices: Device[] = [
  { name: 'Laptop, East', owner: '=untrusted', score: 98.5 },
]

const csv = toCsv(devices, [
  { header: 'Device Name', value: device => device.name },
  { header: 'Owner', value: device => device.owner },
  { header: 'Score', value: device => device.score },
])

const rows = parseCsv(csv)
const restoredRows = rows.map(row => row.map(csvUnescape))
```

The generated document contains a header row, quotes the device name because it contains a comma, and apostrophe-prefixes the owner so that spreadsheet software does not execute it as a formula. Parsing returns string cells, and `csvUnescape` removes the export-only formula marker.

## Operational Characteristics

- **Purity:** The functions only transform their arguments and have no observable side effects.
- **Ordering:** `toCsv` preserves input row order and column order.
- **Typing:** Export values are accepted as `unknown` and converted with `String`; parsed values are always strings.
- **Line endings:** Export uses LF separators. Import accepts LF and CRLF separators.
- **Multiline cells:** Supported when the cell is quoted by `csvEscape`; `parseCsv` preserves embedded line breaks within quoted cells before trimming the completed cell.
- **Schema validation:** Not provided. Consumers must validate headers, row widths, and domain values when required.
- **Error reporting:** No explicit parse-error result is exposed. Consumers should handle malformed or unexpected input at their integration boundary.

## Integration Guidance

Use `toCsv` when exporting application records because it keeps header selection, value projection, quoting, and formula neutralization in one path. Prefer `CsvColumn<TRow>` definitions over manually concatenating fields so that every exported value receives the same safety treatment.

When importing a file created by this module, call `parseCsv` for document structure and apply `csvUnescape` to cells that should recover their pre-export values. For external CSV files, treat parsed data as untrusted input and add application-specific validation before using it in mutations, queries, or display logic.

## Source Reference

- [Csv Utils implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/csv.ts)

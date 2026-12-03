# Utils Source Grouping

The Utils Source Grouping module is the presentation boundary for source citations in the OpenFrame chat interface. It transforms the flat source parts attached to a chat message into ordered source groups suitable for a sources strip, while preserving citation numbers and removing duplicate records.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The source file is [`source-grouping.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/source-grouping.ts).

## Purpose And Scope

The module owns grouping behavior for source-strip presentation. Its central rule is simple:

- A flat list of `ChatSourcePart` values enters the module.
- Each source URI is parsed to identify its document type and table.
- Sources belonging to the same table become one ordered `SourceGroup`.
- Sources whose type maps to no table remain independent chips.
- Duplicate source identifiers are emitted only once.
- Citation numbers are retained on source rows and can be rendered as compact ranges.

Grouping is derived at render time. The source data remains flat, which keeps the chat protocol independent from the visual arrangement used by the source strip.

## Architectural Role

Utils Source Grouping sits between the chat protocol and source-strip presentation. It depends on record-link parsing to interpret source identifiers and on source-icon metadata to map document types to table identifiers and human-readable labels.

```mermaid
flowchart LR
    ChatMessage["Chat Message Source Parts"] --> Grouping["Utils Source Grouping"]
    RecordLink["Record-Link Parser"] --> Grouping
    SourceIcons["Source-Icon Metadata"] --> Grouping
    Grouping --> SourceStrip["Sources Strip"]
    Grouping --> CitationDisplay["Citation Index Display"]
```

The module is server-safe: it does not import React and does not use browser APIs. This allows the same grouping contract to be used by rendering or host code without coupling the utility to a particular UI runtime.

## Core Components

### `SourceGroup`

`SourceGroup` describes one chip in the source strip:

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | The first source URI in the group. It is unique within the strip. |
| `tableId` | `string \| null` | The table associated with the group. A null value identifies a standalone source. |
| `label` | `string` | The display label for the chip. Table groups receive a source label and record count. |
| `rows` | `SourceRow[]` | The source rows represented by the chip. |

A group key is based on the first row's `sourceId`, so it is stable relative to the source order supplied to the function.

### `SourceRow`

`SourceRow` extends the chat protocol's `ChatSourcePart` with an optional `number` field. The number represents the citation index assigned to the source in the answer. Grouping does not renumber or discard it.

### `DOC_TABLE_TYPES`

The module defines three document types that are treated as whole documents by the server-side search model:

- `markdown`
- `data_room_doc`
- `policy_doc`

These types are excluded from server-side table grouping through `groupsByTable`. This distinction describes how search results reach the model; it does not change the source strip's rule that every source is rendered as one chip per table when a table can be identified.

### `groupsByTable`

`groupsByTable(documentType)` returns `false` for the three whole-document types and `true` for all other values, including nullish values. The function is intended to answer the server-search question: whether a document type represents rows from a knowledge table or a complete document.

It should not be used as a substitute for `groupSourcesByTable`. The source strip groups by the table resolved from each source URI, including document sources.

### `recordCountLabel`

`recordCountLabel(count)` creates the count suffix used by grouped chips:

- `1` becomes `(1 record)`.
- Any other count becomes `(N records)`.

The function centralizes singular and plural wording so labels remain consistent across the source strip.

### `groupSourcesByTable`

`groupSourcesByTable(sources)` is the module's primary operation. It returns an array of `SourceGroup` values while applying four invariants:

1. **First occurrence wins for duplicates.** A `Set` tracks `sourceId` values. Later rows with the same identifier are ignored.
2. **First table occurrence determines group order.** A group is appended when its table is encountered for the first time.
3. **Rows retain input order.** Additional rows are appended to the existing table group in the order received.
4. **Table-less sources stand alone.** If the URI cannot be parsed or its type maps to no table, the source is emitted as its own group.

For a table-backed source, the initial label is temporary. After all rows have been processed, the label is replaced with the source label from `getSourceLabel(tableId)` followed by `recordCountLabel(rows.length)`.

For a table-less source, the label is selected in this order:

1. The source title, when present.
2. The parsed record identifier, when the URI can be parsed.
3. The original `sourceId`.

### `formatCitationIndices`

`formatCitationIndices(indices)` converts citation numbers into compact, ascending text. It removes duplicates, sorts numerically, and folds consecutive values into ranges.

| Input | Output |
| --- | --- |
| `[1]` | `1` |
| `[3, 1, 2]` | `1-3` |
| `[1, 2, 4, 7, 8]` | `1-2, 4, 7-8` |
| `[2, 2, 3]` | `2-3` |

An empty array produces an empty string because there are no citation runs to render.

## Source Grouping Flow

```mermaid
flowchart TD
    Start["Read Source Rows"] --> Duplicate{"Source ID Already Seen?"}
    Duplicate -->|"Yes"| Skip["Skip Duplicate Row"]
    Duplicate -->|"No"| Mark["Remember Source ID"]
    Mark --> Parse["Parse Record URI"]
    Parse --> Resolve["Resolve Document Type To Table"]
    Resolve --> Existing{"Table Group Exists?"}
    Existing -->|"Yes"| Append["Append Row To Existing Group"]
    Existing -->|"No"| Create["Create Ordered Group"]
    Create --> More{"More Rows?"}
    Append --> More
    Skip --> More
    More -->|"Yes"| Duplicate
    More -->|"No"| Label["Apply Table Labels And Counts"]
    Label --> Result["Return Source Groups"]
```

## Data Flow And Ordering

The following example illustrates the ordering contract without depending on a particular application screen:

| Input position | Source type | Table | Result |
| ---: | --- | --- | --- |
| 1 | Ticket | `tickets` | Creates the first group |
| 2 | Ticket | `tickets` | Appends to the first group |
| 3 | Policy document | No table | Creates a standalone group |
| 4 | Knowledge article | `knowledge` | Creates the next table group |
| 5 | Duplicate of position 1 | `tickets` | Ignored |

The returned order is therefore `tickets`, the standalone policy document, then `knowledge`. The ticket group contains rows from positions 1 and 2, and its record count is two.

```mermaid
sequenceDiagram
    participant Parts as Source Parts
    participant Grouping as Utils Source Grouping
    participant Parser as Record-Link Parser
    participant Icons as Source-Icon Metadata
    participant Strip as Sources Strip
    Parts->>Grouping: Provide flat source rows
    Grouping->>Grouping: Remove repeated source IDs
    Grouping->>Parser: Parse each source URI
    Parser-->>Grouping: Return record type and ID
    Grouping->>Icons: Resolve table ID and source label
    Icons-->>Grouping: Return table metadata
    Grouping->>Grouping: Append rows or create ordered groups
    Grouping-->>Strip: Return labeled source groups
```

## Dependencies

### Chat Protocol Source Parts

The module imports `ChatSourcePart` from the chat-message protocol. This type defines the flat source records and fields consumed by the utility, including `sourceId`, `title`, and optional citation metadata.

### Record-Link Parsing

`parseRecordHref` interprets a source URI. When parsing succeeds, the grouping utility uses the record type to resolve a table and the record identifier as a fallback label for a table-less source.

Malformed or non-record source identifiers are supported. They resolve to a null table and become standalone groups rather than causing grouping to fail.

### Source-Icon Metadata

The utility imports `defaultTableIdForDocumentType` and `getSourceLabel` from the source-icons utilities:

- `defaultTableIdForDocumentType` maps a record document type to its canonical table identifier.
- `getSourceLabel` converts a table identifier into the human-readable label used in a grouped chip.

This keeps table naming and source presentation metadata in one shared source-icon layer.

## Contract And Invariants

### Duplicate Handling

Deduplication is based solely on `sourceId`. Two rows with the same source identifier are considered the same source even if their titles or citation numbers differ. The first row is retained, including its citation number and other metadata.

### Table Resolution

A table is resolved in two stages:

1. Parse the source identifier as a record URI.
2. Convert the parsed document type into a default table identifier.

If either stage cannot produce a table, the source remains independent. The utility does not invent a table from a title or source identifier.

### Group Identity

For table-backed sources, the table identifier is the logical group identity. For table-less sources, the source identifier is the group key and the source cannot merge with another row.

### Citation Preservation

`groupSourcesByTable` does not calculate citation numbers. It carries the optional `number` value from each input row into the grouped row. Consumers can collect the numbers represented by a group and pass them to `formatCitationIndices` for display.

### Stable Reading Order

The algorithm uses the first appearance of each table to determine group order. This preserves the reading order supplied by the chat protocol and avoids sorting groups alphabetically or by record count.

## Consumer Integration

A source-strip consumer can use the module in three stages:

1. Call `groupSourcesByTable` with the flat source rows from a chat message.
2. Render each returned `SourceGroup` as one chip.
3. Collect each group's row citation numbers and format them with `formatCitationIndices`.

A conceptual integration looks like this:

```typescript
const groups = groupSourcesByTable(sourceRows)

for (const group of groups) {
  const citationText = formatCitationIndices(
    group.rows.flatMap((row) => (row.number === undefined ? [] : [row.number])),
  )

  renderSourceChip({
    key: group.key,
    label: group.label,
    citationText,
    rows: group.rows,
  })
}
```

The example shows the data contract only. The utility itself does not render components, attach event handlers, or access browser state.

## Edge Cases

| Case | Behavior |
| --- | --- |
| Empty source list | Returns an empty array. |
| Repeated `sourceId` | Keeps the first occurrence only. |
| Missing source title | Uses the parsed record ID or original source ID for a standalone label. |
| Unparseable source URI | Creates a standalone group with `tableId` set to null. |
| Parsed type with no default table | Creates a standalone group. |
| One row for a table | Still creates a table group and uses `(1 record)`. |
| Repeated citation indices | Removes duplicates before formatting. |
| Unsorted citation indices | Sorts them numerically before creating ranges. |
| Empty citation index list | Returns an empty string. |

## Testing Guidance

Tests for this module should verify behavior rather than implementation details. The highest-value cases are:

- Multiple records from one table are combined.
- Groups retain the first table occurrence order.
- Rows retain their original order inside a group.
- Duplicate source identifiers are removed with the first row preserved.
- Table-less records remain separate from every table group.
- Standalone labels follow title, record ID, and source ID fallback order.
- Table labels include the correct singular or plural count.
- Citation indices are deduplicated, sorted, and compressed into ranges.
- Whole-document types return `false` from `groupsByTable`, while unknown or ordinary row types return `true`.

## Maintenance Notes

When changing this module, preserve the separation between server grouping semantics and source-strip presentation semantics. In particular, do not use `groupsByTable` to decide whether the strip should display a source: the strip's grouping function deliberately includes document sources when their URIs resolve to a table.

Changes to document-type-to-table mappings should be made alongside the source-icon metadata contract, because `groupSourcesByTable` relies on that mapping for both group identity and display labels. Changes to source URI formats should be validated against the record-link parser before adjusting grouping logic.

## Summary

Utils Source Grouping provides a small, deterministic boundary between flat chat citations and grouped source-strip presentation. Its behavior is defined by ordered first occurrence, source-identifier deduplication, URI-derived table identity, standalone fallback handling, preserved citation metadata, and compact citation formatting. Because it is server-safe and independent of React, it can remain the single owner of grouping behavior across OpenFrame source-strip consumers.

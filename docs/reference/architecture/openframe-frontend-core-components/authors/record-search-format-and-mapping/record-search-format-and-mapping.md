# Record Search Format And Mapping

The Record Search Format And Mapping module contains the pure data transformations used to present search results in the OpenFrame record-search interface. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module has two focused responsibilities:

- Convert a document path into a readable parent-folder breadcrumb with `formatRelativePath`.
- Convert RAG `/api/search` wire results into the `SearchResult` row shape expected by the search dropdown with `mapRecordSearchResults`.

Both functions are deterministic and side-effect free. They do not perform network requests, emit telemetry, navigate, or depend on React rendering.

## Module Scope

The Record Search Format And Mapping module is located in the shared record-search area of the OpenFrame frontend core library. Its two functions serve different stages of the same search experience:

| Function | Input | Output | Primary Use |
| --- | --- | --- | --- |
| `formatRelativePath` | A document path string | A breadcrumb string | Displaying parent folders beneath or beside a search result title |
| `mapRecordSearchResults` | `RecordSearchResult[]` | `SearchResult[]` | Building rows for the `RecordSearchBar` dropdown |

The mapper also establishes the boundary between search-result shaping and result activation. It prepares row metadata, while `resolveSearchResultAction` remains responsible for deciding where a selected row opens.

## Architecture Overview

The module sits between the search protocol and the UI search-input contract. It reuses record-link parsing and shared source utilities rather than duplicating record-type or source-label logic.

```mermaid
flowchart LR
    SearchApi["RAG /api/search response"] --> WireResults["RecordSearchResult[]"]
    WireResults --> Mapper["mapRecordSearchResults"]
    Mapper --> SearchRows["SearchResult[]"]
    SearchRows --> SearchBar["RecordSearchBar dropdown"]
    SearchBar --> ActionResolver["resolveSearchResultAction"]
    ActionResolver --> Destination["Record or document destination"]
    PathInput["Markdown document path"] --> PathFormatter["formatRelativePath"]
    PathFormatter --> Breadcrumb["Readable parent breadcrumb"]
    Breadcrumb --> SearchBar
```

### Runtime Dependencies

`mapRecordSearchResults` delegates format and classification decisions to shared library utilities:

- `parseRecordHref` identifies whether a `sourceId` is a record URI and exposes its record type and identifier.
- `defaultTableIdForDocumentType` maps a record type to its canonical source table.
- `getSourceLabel` supplies the display name for a grouped source table.
- `recordCountLabel` formats a count such as `12 records` for grouped rows.
- `SearchResult` defines the UI row contract consumed by the search-input components.

These dependencies are part of the OpenFrame OSS Library source. The implementation files are available at [format-relative-path.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/format-relative-path.ts) and [map-record-search-results.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/map-record-search-results.ts).

## Path Formatting

`formatRelativePath` turns a slash-delimited document path into a breadcrumb showing the parent path. The final path segment is treated as the document filename and is omitted because the result title already displays it.

### Processing Rules

1. An empty or otherwise falsy input returns an empty string.
2. A trailing `.md` extension is removed from the complete path.
3. The path is split on `/`.
4. If there is more than one segment, the final segment is excluded.
5. Each remaining segment is capitalized only at its first character.
6. Hyphens in each segment are replaced with spaces.
7. Segments are joined with ` / `.

For a nested document path, the transformation is equivalent to the following example:

```typescript
formatRelativePath('openframe-oss-tenant/architecture/api-controllers.md')
// Returns: 'Openframe oss tenant / Architecture'
```

### Important Edge Cases

- A single-segment path is retained as the breadcrumb because there is no separate parent segment.
- Only a lowercase `.md` suffix is removed. Other extensions remain unchanged.
- The formatter does not decode URL escaping, normalize repeated slashes, or capitalize every word.
- Hyphen replacement occurs after the first character is capitalized, so `api-controllers` becomes `Api controllers` rather than title-casing both words.

## Search Result Mapping

`mapRecordSearchResults` converts protocol-level search documents into rows accepted by the search dropdown. It preserves response order while applying one deliberate grouping rule for financial entity tables.

### Grouping Policy

The mapper groups only these source tables:

- `financial-cap-table`
- `financial-kpis`
- `financial-pnl`
- `financial-balance-sheet`
- `financial-cash-flow`

The grouping is intentionally narrower than generic chat-result grouping. These financial rows share a destination, so presenting one row avoids repeating equivalent destinations. Content sources such as blog, webinar, and podcast records are not grouped because each result can have a distinct URL.

### Mapping Flow

```mermaid
flowchart TD
    Start["For each RecordSearchResult"] --> Parse["Parse sourceId as a record href"]
    Parse --> Table["Resolve canonical table id"]
    Table --> GroupCheck{{"Is table financial and groupable?"}}
    GroupCheck -->|"Yes"| Collect["Collect row in table group"]
    GroupCheck -->|"No"| DocumentRow["Create individual SearchResult row"]
    Collect --> FirstSeen["Keep first-seen table position"]
    FirstSeen --> Next["Process remaining results"]
    DocumentRow --> Next
    Next --> Complete{{"All results processed?"}}
    Complete -->|"No"| Parse
    Complete -->|"Yes"| EmitGroups["Emit grouped rows at first-seen positions"]
    EmitGroups --> Output["Return SearchResult[]"]
```

### Response Ordering

The function keeps the position where each group first appeared in the incoming response:

- The first result for a group creates an entity entry in an internal ordering list.
- Later rows for the same table are appended to that group's collection without adding another ordering entry.
- Individual, non-grouped documents create their own ordering entries.
- The final output walks the ordering list, emitting each group or individual document exactly once.

This means grouping does not globally sort results. A grouped financial row remains near the location of its first matching result, and unrelated individual rows retain their relative positions.

### Grouped Row Shape

Each financial group becomes one `SearchResult` row with the following semantics:

| Field | Value |
| --- | --- |
| `id` | `group-${tableId}` |
| `title` | Source label followed by the formatted record count |
| `type` | `file` |
| `metadata.isGroup` | `true` |
| `metadata.url` | The first grouped row's URL, when present |
| `metadata.sourceId` | The first grouped row's source identifier, when present |

The first row supplies the group's navigation metadata because all rows in the group are expected to share one destination. The mapper conditionally omits absent `url` and `sourceId` properties rather than emitting undefined values.

A grouped title is conceptually shaped like this:

```text
Financial Cap Table (12 records)
```

The exact source label and count wording come from shared utilities, so consumers should not reconstruct those strings independently.

### Individual Row Shape

Rows outside the financial grouping set are mapped one at a time:

| Field | Mapping |
| --- | --- |
| `id` | `sourceId`, then markdown path, then title |
| `title` | Original result title |
| `description` | Original title for non-Markdown records, otherwise the search snippet |
| `path` | Markdown record identifier only |
| `type` | Original result type |
| `metadata.matchType` | Original match type |
| `metadata.url` | Original URL, when present |
| `metadata.sourceId` | Original source identifier, when present |

For Markdown records, the parsed record identifier is used as `path`. This allows the row to display the document's tree path beneath its title. For non-Markdown record results, the title is used as the description because a generic snippet may not provide the desired record-oriented presentation.

## Data Flow Example

The following conceptual example illustrates how mixed results are represented. It is intentionally focused on the transformation contract rather than a complete protocol payload.

```typescript
const rows = mapRecordSearchResults([
  {
    sourceId: 'record://financial-cap-table/one',
    title: 'Acme Holdings',
    snippet: 'Cap table match',
    type: 'record',
    matchType: 'title',
    url: '/admin/financial/cap-table',
  },
  {
    sourceId: 'record://financial-cap-table/two',
    title: 'Beta Holdings',
    snippet: 'Cap table match',
    type: 'record',
    matchType: 'title',
    url: '/admin/financial/cap-table',
  },
  {
    sourceId: 'docs://guides/getting-started.md',
    title: 'Getting Started',
    snippet: 'Introduction to OpenFrame',
    type: 'file',
    matchType: 'content',
  },
]);
```

The two financial rows become one grouped row, while the Markdown document remains an individual row. The resulting list preserves the position of the first financial match relative to the document result.

## Design Constraints

### Pure Transformation

The mapper deliberately has no navigation, telemetry, or React dependencies. This makes it suitable for unit testing and prevents UI side effects from leaking into protocol normalization.

### Single Mapping Boundary

The mapper is the one transformation point for search rows. Result activation is intentionally separate and belongs to `resolveSearchResultAction`. Keeping these responsibilities separate avoids coupling display grouping to navigation behavior.

### Destination-Aware Grouping

Grouping is based on destination equivalence, not only on record type. Financial rows are grouped because they open the same administrative page. Content rows remain separate because their URLs can differ.

### Defensive Group Emission

The implementation checks that a stored group exists and is non-empty before emitting it. The normal control flow makes a missing group unreachable, but the guard prevents one inconsistent internal state from discarding the entire dropdown.

## Maintenance Guidance

When adding a new groupable table:

1. Confirm that every row in the table resolves to one destination.
2. Add the canonical table identifier to `SEARCH_GROUP_TABLES`.
3. Verify that `defaultTableIdForDocumentType` and `getSourceLabel` support the table.
4. Preserve first-seen ordering and first-row navigation metadata.
5. Test mixed grouped and ungrouped results, empty input, missing `sourceId`, missing `url`, and Markdown paths.

When changing path presentation:

- Keep the filename omission aligned with the row title.
- Treat extension handling and capitalization as part of the display contract.
- Add cases for root-level, nested, hyphenated, and non-Markdown paths before changing normalization behavior.

## Component Inventory

| Component | Responsibility | Source |
| --- | --- | --- |
| `formatRelativePath` | Formats document parent segments as a breadcrumb | [format-relative-path.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/format-relative-path.ts) |
| `mapRecordSearchResults` | Maps search protocol results into dropdown rows and groups financial destinations | [map-record-search-results.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/map-record-search-results.ts) |

## Summary

The Record Search Format And Mapping module is a small but important normalization layer. `formatRelativePath` produces readable document context, while `mapRecordSearchResults` converts heterogeneous search results into a stable UI contract. Its financial-only grouping policy reduces duplicate destinations without obscuring content results, and its pure design keeps formatting, mapping, and navigation independently testable.
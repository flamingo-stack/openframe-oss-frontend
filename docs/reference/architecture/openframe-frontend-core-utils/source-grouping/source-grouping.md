# Source Grouping

The Source Grouping module is a server-safe presentation utility from the OpenFrame frontend core library. It converts a flat list of chat source parts into ordered source groups for a sources strip, preserves citation numbers, removes duplicate source records, and provides consistent labels for grouped records.

The module is implemented in the `openframe-oss-lib` repository and consumed at runtime by this repository's `apps/web` application through the `@flamingo-stack/openframe-frontend-core` artifact.

[View the Source Grouping implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/source-grouping.ts)

## Purpose And Scope

Source data arrives from the chat protocol as individual source parts. The user-facing sources strip does not display those parts as an unstructured list. Instead, it presents one chip per table, with the records associated with that table available as rows beneath the chip.

Source Grouping owns that transformation in one place:

- It derives a table identifier from each source record URI.
- It groups records by the first table in which they appear.
- It preserves the input reading order of groups and rows.
- It ignores repeated occurrences of the same `sourceId` after the first occurrence.
- It keeps an isolated row for a source whose document type does not resolve to a table.
- It retains optional citation numbers so answer references remain connected to grouped rows.
- It formats citation numbers as compact single values and ranges.

The module does not fetch sources, parse answer text, render React components, or use browser APIs. Its output is intended to be consumed by the sources-strip presentation layer.

## Architectural Position

Source Grouping sits between chat-protocol source data and source-strip UI. It depends on record-link parsing and source-icon metadata, while remaining independent of rendering and transport concerns.

```mermaid
flowchart LR
    ChatParts["Flat Chat Source Parts"] --> Grouping["Source Grouping"]
    RecordLinks["Record Link Parsing"] --> Grouping
    SourceMetadata["Source Icon Metadata"] --> Grouping
    Grouping --> Groups["Ordered Source Groups"]
    Grouping --> Citations["Compact Citation Text"]
    Groups --> Strip["Sources Strip"]
    Citations --> Strip
```

The implementation comes from the OpenFrame OSS Library rather than this repository's application code. The frontend application assembles the library's utilities into its chat experience.

## Core Contracts

### `SourceRow`

`SourceRow` is a `ChatSourcePart` with an optional `number` field. The source part supplies the source identity and display information; the optional number records the citation index assigned when the answer cites the source.

A row is the smallest unit processed by `groupSourcesByTable`. The function does not mutate the caller's input array, although it does place the original row objects into the resulting group arrays.

### `SourceGroup`

Each group has the following shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | The first row's `sourceId`; unique within the resulting strip. |
| `tableId` | `string \| null` | The table derived from the row's record URI, or `null` when no table can be resolved. |
| `label` | `string` | A table label with a record count, or the source's own fallback label. |
| `rows` | `SourceRow[]` | The de-duplicated rows represented by the group. |

A table-backed group initially uses the first source's identity as its key. Its final label is replaced after grouping with the source label and the number of rows, such as `Blog posts (3 records)`.

### Document Types And Table Grouping

The module declares three whole-document types:

- `markdown`
- `data_room_doc`
- `policy_doc`

`groupsByTable` returns `false` for these document types because the server treats them as complete documents rather than rows from a searchable table. For every other document type, including a missing or unknown type, it returns `true`.

This server-side grouping decision is distinct from the sources-strip rule. The strip still creates one visual chip per resolved table for every source, including whole-document sources.

## Public API

### `groupSourcesByTable`

```typescript
function groupSourcesByTable(sources: readonly SourceRow[]): SourceGroup[]
```

Transforms flat source rows into ordered groups.

The algorithm is:

1. Iterate through sources in input order.
2. Skip a row if its `sourceId` has already been seen.
3. Parse the row's `sourceId` as a record link.
4. Resolve the record type to a table identifier using source-icon metadata.
5. Append the row to the existing table group when that table has already appeared.
6. Otherwise create a new group at the current position.
7. For table-backed groups, replace the provisional label with the source label and record count.
8. Return the groups in first-occurrence order.

```mermaid
flowchart TD
    Start["Read Next Source"] --> Duplicate{"Source ID Already Seen?"}
    Duplicate -->|"Yes"| Next["Read Next Source"]
    Duplicate -->|"No"| Mark["Remember Source ID"]
    Mark --> Parse["Parse Record URI"]
    Parse --> Resolve["Resolve Document Type To Table"]
    Resolve --> Existing{"Table Group Exists?"}
    Existing -->|"Yes"| Append["Append Row To Existing Group"]
    Existing -->|"No"| Create["Create Group At Current Position"]
    Append --> Next
    Create --> Next
    Next --> More{"More Sources?"}
    More -->|"Yes"| Duplicate
    More -->|"No"| Label["Apply Table Labels And Counts"]
    Label --> Finish["Return Ordered Groups"]
```

#### Ordering Behavior

Ordering has two layers:

- Groups are ordered by the first source that introduces each table.
- Rows inside a group are ordered by their first appearance in the input.

For example, sources from tables A, B, A, and C produce groups A, B, and C. The third source is appended to A without moving A's group later in the output.

#### Duplicate Behavior

Deduplication is based only on `sourceId`. The first occurrence wins, including its title, citation number, and other row properties. Later rows with the same `sourceId` are ignored even if their other fields differ.

#### Table-Less Sources

If the source URI cannot be parsed or its document type does not resolve to a table, the row is not inserted into the table map. It becomes its own group instead of being merged with other table-less rows.

The fallback label is selected in this order:

1. `source.title`
2. The parsed record identifier
3. The raw `sourceId`

### `formatCitationIndices`

```typescript
function formatCitationIndices(indices: number[]): string
```

Normalizes citation indices for display by:

- removing duplicates;
- sorting numerically in ascending order;
- collapsing consecutive values into ranges; and
- joining separate runs with `, `.

Examples:

| Input | Output |
| --- | --- |
| `[3]` | `3` |
| `[1, 2, 3, 7]` | `1-3, 7` |
| `[7, 3, 3, 1]` | `1, 3, 7` |
| `[]` | an empty string |

The function does not validate whether indices are positive, nor does it preserve the caller's ordering. It treats the values as numeric citation positions and formats them deterministically.

### `recordCountLabel`

```typescript
function recordCountLabel(count: number): string
```

Returns the parenthesized count used by grouped labels:

- `1` becomes `(1 record)`.
- Any other count becomes `(N records)`.

The function performs only singular-versus-plural selection. It does not clamp, validate, or otherwise normalize the count.

### `groupsByTable`

```typescript
function groupsByTable(documentType: string | null | undefined): boolean
```

Reports whether a document type represents a table-oriented search result from the server's perspective.

It returns `false` for the three whole-document types and `true` for all other values. `null`, `undefined`, and an empty string are therefore treated as table-groupable by this predicate.

## Source Grouping Flow

The following sequence shows how a source row becomes a chip and how its citation numbers can be displayed.

```mermaid
sequenceDiagram
    participant Chat as Chat Protocol
    participant Grouping as Source Grouping
    participant LinkParser as Record Link Parser
    participant Metadata as Source Metadata
    participant Strip as Sources Strip
    Chat->>Grouping: Provide flat source rows
    Grouping->>LinkParser: Parse each source ID
    LinkParser-->>Grouping: Return record type and ID
    Grouping->>Metadata: Resolve table and display label
    Metadata-->>Grouping: Return table metadata
    Grouping-->>Strip: Return ordered groups and rows
    Strip->>Grouping: Format cited row numbers
    Grouping-->>Strip: Return compact citation text
```

## Component Interaction Details

### Record Link Parsing

The module calls `parseRecordHref` for each source's `sourceId`. The parser supplies the record information used for table resolution and for the record-identifier fallback label. Source Grouping does not independently interpret URI syntax, so changes to record-link formats should be made and tested at the record-link boundary as well.

### Source Icon Metadata

`defaultTableIdForDocumentType` maps a record's document type to a table identifier. `getSourceLabel` converts the resolved table identifier into the human-readable prefix used by a grouped chip. This keeps table naming and icon metadata in the source-icons utility rather than duplicating it in the grouping algorithm.

### Chat Protocol Types

`ChatSourcePart` defines the incoming source shape. Source Grouping adds only the optional citation number needed by answer rendering. It does not alter the protocol contract or add transport-specific state.

## Data And State Characteristics

Source Grouping is deliberately stateless between calls:

- `groupSourcesByTable` creates fresh `Map` and `Set` instances per invocation.
- Group order is derived entirely from the current input sequence.
- Duplicate tracking lasts only for the current call.
- No browser storage, network request, React state, or global registry is involved.
- The functions are suitable for server-side execution and deterministic rendering.

The source rows themselves are not cloned. Consumers should therefore treat returned rows as references to the input row values and should avoid mutating them after grouping if the original source collection is reused.

## Complexity

For `n` input rows and `g` distinct table groups:

- Grouping runs in expected `O(n)` time because table lookup and duplicate detection use maps and sets.
- Citation formatting runs in `O(k log k)` time for `k` citation indices because it deduplicates and sorts the input.
- Additional memory is `O(n + g)` for the duplicate set, table map, group list, and row references.

The final label pass is `O(g)`, and it does not change the ordering established during the input scan.

## Behavioral Examples

### Mixed Table Sources

Given rows in this order:

```text
Ticket 12, Blog post 4, Ticket 12 duplicate, Blog post 5, Policy document
```

The result has four logical outcomes:

1. The first ticket creates the ticket group.
2. The blog post creates the blog group.
3. The duplicate ticket is discarded.
4. The second blog post joins the existing blog group without changing group order.
5. The policy document remains a separate table-backed or table-less group according to its URI metadata.

### Citation Preservation

If grouped rows retain citation numbers `1`, `2`, and `3`, the strip can collect those numbers for the group and render `1-3`. A later citation at `7` produces `1-3, 7`. Grouping changes the visual organization of sources but does not renumber the answer's citations.

### Whole Documents

A `markdown`, `data_room_doc`, or `policy_doc` source is considered a whole document by `groupsByTable`. This affects the server's semantic grouping decision, but the strip-level `groupSourcesByTable` function still uses the record URI and table metadata to determine the chip it renders.

## Integration Guidance

When integrating Source Grouping into a source-strip or citation component:

1. Pass the flat source rows in the order supplied by the chat protocol.
2. Use the returned `rows` for per-record menus or source details.
3. Use `label` for the group chip text.
4. Use `key` as the stable group identity within the strip.
5. Collect each row's optional `number` before calling `formatCitationIndices`.
6. Do not regroup table-less rows together; the module intentionally gives each one its own group.
7. Do not infer server search semantics from the chip grouping; use `groupsByTable` when the distinction between whole documents and table rows matters.

## Testing Considerations

Tests for this module should cover the following observable contracts:

- one group per table, regardless of how many rows belong to that table;
- first-occurrence ordering for groups;
- input ordering for rows inside a group;
- duplicate suppression by `sourceId`;
- fallback labels for titled, parsed, and unparseable sources;
- standalone treatment of sources with no resolved table;
- correct singular and plural count labels;
- numeric sorting, de-duplication, and range folding for citation indices;
- `false` from `groupsByTable` for all three whole-document types;
- `true` from `groupsByTable` for ordinary, unknown, null, and undefined document types.

Because the implementation is server-safe and free of external state, these behaviors can be tested with direct function calls and fixed source fixtures.

## Operational Boundaries

Source Grouping does not decide whether a source is authoritative, does not rank sources, and does not fetch missing records. It also does not determine which citation number belongs to a source; it only carries an existing optional number and formats numbers supplied by the caller.

Changes to source URI parsing, document-type-to-table mappings, or source labels can change grouping output without changing this module. When investigating a display regression, inspect those upstream contracts together with the grouping logic.

## Source And Ownership

Source Grouping is owned by the `source-grouping.ts` utility in the OpenFrame OSS Library. The pinned frontend dependency used by this repository is `@flamingo-stack/openframe-frontend-core` version `0.0.1124` from the package preview registry. The implementation documented here is the source revision linked at the beginning of this document.

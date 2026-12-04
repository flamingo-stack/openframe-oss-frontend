# Cited Sources Utils

## Overview

The Cited Sources Utils module organizes source evidence associated with a chat answer. It is part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application through the shared chat utility layer.

The module turns chat parts into two presentation-ready groups:

- **Cited sources**: records referenced by numbered citations, links in the answer, or data-record cards.
- **Uncited sources**: retrieved records that were available to the answer but were not referenced by the rendered answer.

It also supplies the labels and normalized row input needed to render source chips and their dropdown rows. The implementation is defined in the [upstream `cited-sources.ts` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/cited-sources.ts).

## Module Responsibilities

The module has four closely related responsibilities:

1. **Normalize source identity** so record URI spellings resolve to one logical record.
2. **Determine citation membership** from citations, record links, and record cards.
3. **Group rows for presentation** by their source table.
4. **Adapt source parts for row actions** by extracting repository, document type, title, identifier, and external URL information.

It deliberately separates classification from presentation. `splitCitedSources` decides which records belong in each half, while `groupedRowLabels` and `sourceRowInputOf` prepare those records for UI components.

## Architecture Overview

```mermaid
flowchart LR
    Parts["Chat parts"] --> Split["splitCitedSources"]
    Split --> Citations["Citation numbers"]
    Split --> Links["Record links"]
    Split --> Cards["Data-record cards"]
    Split --> Groups["Source groups"]
    Groups --> Labels["groupedRowLabels"]
    Parts --> Title["sourceTitleOf"]
    Parts --> Row["sourceRowInputOf"]
    Row --> CTA["Source row actions"]
    Groups --> Strip["Cited sources strip"]
```

The module is a coordination layer over chat protocol and source metadata helpers. It does not fetch records, resolve URLs over the network, or render components.

## Dependencies And Data Boundaries

The implementation receives immutable chat parts and uses protocol helpers to interpret them:

| Dependency | Role in Cited Sources Utils |
| --- | --- |
| `ChatPart` | Union of chat content parts inspected by the splitter. |
| `ChatSourcePart` | Source-specific part containing a source identifier, optional title, and optional URL. |
| `isSourcePart` | Filters chat parts to source parts. |
| `citationNumbers` | Produces cited source identifiers and their displayed citation numbers. |
| `parseCollectionHref` | Detects collection-level citations. |
| `parseRecordHref` | Parses record identifiers into a type and record ID. |
| `recordHref` | Rebuilds canonical record URIs. |
| `recordLinksInParts` | Finds records linked from answer content. |
| `platformOfUrl` | Maps an external source URL to its target platform. |
| `canonicalContentRefType` | Normalizes document type aliases. |
| `groupSourcesByTable` | Converts source rows into table-based source groups. |
| `defaultTableIdForDocumentType` | Maps a document type to the default source table. |
| `SourceRowInput` | Contract consumed by source-row CTA resolution. |

The module is supplied by the OpenFrame OSS Library. In this repository, that library is consumed as `@flamingo-stack/openframe-frontend-core` at the generated package URL version `0.0.977`.

## Core Data Model

### `CitedSources`

`CitedSources` is the result of the classification operation:

```typescript
interface CitedSources {
  cited: SourceGroup[];
  uncited: SourceGroup[];
}
```

The `cited` and `uncited` arrays contain `SourceGroup` values rather than individual rows. Grouping occurs after classification so that a table can correctly appear in both halves when some of its rows were cited and others were not.

### Source Identity

A source can appear in multiple protocol representations. For example, a citation may use a record URI while a card or source part may provide the same record in another spelling. The private `sourceKey` operation provides a stable identity:

- A record URI is parsed.
- Its document type is converted to the canonical content-reference type.
- A canonical record URI is rebuilt from the normalized type and record ID.
- Non-record identifiers remain unchanged.

This identity is used for deduplication and membership checks.

### Drawn Source Rows

Not every source is represented by a row in the source strip. `isDrawnAsRow` excludes:

- Collection references, because a collection is not an individual record.
- Video records, because video content is represented by its card.

This filtering applies before citation matching. A collection can still influence which individual records are considered cited when it is used as a citation reference.

## Citation Classification Flow

```mermaid
flowchart TD
    Start["Read chat parts"] --> Filter["Keep source parts drawn as rows"]
    Filter --> Empty{"Any rows remain?"}
    Empty -->|"No"| None["Return empty cited and uncited groups"]
    Empty -->|"Yes"| Normalize["Normalize and deduplicate source keys"]
    Normalize --> Evidence["Collect citations, links, and cards"]
    Evidence --> Types["Record individually referenced types"]
    Types --> Numbered["Process numbered citations"]
    Numbered --> Collection{"Collection citation?"}
    Collection -->|"No"| Record["Cite the matching record"]
    Collection -->|"Yes"| TypeCheck{"Type cited individually?"}
    TypeCheck -->|"Yes"| Skip["Do not expand the collection"]
    TypeCheck -->|"No"| Expand["Cite matching records of the type"]
    Record --> Extra["Add linked and carded records"]
    Skip --> Extra
    Expand --> Extra
    Extra --> Remaining["Put all other rows in uncited"]
    Remaining --> Group["Group each half by table"]
    Group --> Finish["Return CitedSources"]
```

### Processing Order

`splitCitedSources` follows a deliberate order that matches how a reader encounters evidence:

1. **Numbered citations** are processed first. Their citation numbers are preserved on the corresponding rows.
2. **Record links** are added next. A linked record is cited even if it has no numbered citation.
3. **Records shown by data cards** are added last. A card is treated as evidence for the record it displays even when the card has no separate citation or link.
4. Each record is added at most once.
5. Remaining retrieved rows become uncited rows.
6. Both sets are grouped by table only after the split.

This order means the source strip acts as a reading-order legend rather than a copy of the retrieval list.

## Collection Citation Semantics

A citation may target a collection such as a document type rather than one record. The splitter handles that case conservatively:

- If no record of that type was individually cited, linked, or carded, the collection citation marks every matching retrieved record as cited.
- If at least one record of that type was individually referenced, the collection citation is not expanded.
- The collection citation number is copied to each record it expands to.

This prevents a broad collection citation from obscuring more precise record-level references. It also ensures that a collection citation does not duplicate or override individual evidence for the same type.

## Public API

### `FALLBACK_TOP_RETRIEVED`

```typescript
const FALLBACK_TOP_RETRIEVED = 3;
```

This exported policy constant indicates how many retrieved sources should be shown when an answer cited none of them. It is a display policy for consumers of the utility. `splitCitedSources` itself does not truncate the uncited list; it returns the complete grouped result.

### `splitCitedSources`

```typescript
function splitCitedSources(parts: readonly ChatPart[]): CitedSources;
```

Classifies source parts into cited and uncited source groups.

#### Input Behavior

- Accepts a read-only array, so callers do not need to copy chat state before passing it in.
- Ignores non-source parts.
- Ignores collection and video source parts as row candidates.
- Deduplicates source rows by normalized source identity.

#### Output Behavior

- Returns `{ cited: [], uncited: [] }` when there are no drawable source rows.
- Preserves citation numbers on rows that came from numbered citations.
- Adds linked and carded records without inventing citation numbers.
- Groups each result by source table after the membership decision.

### `sourceTitleOf`

```typescript
function sourceTitleOf(source: ChatSourcePart): string;
```

Returns the best display title for a source using this fallback chain:

1. The source part's explicit `title`.
2. The record ID parsed from its record URI.
3. The original `sourceId`.

This guarantees a non-empty identifying value even when protocol data does not contain a human-readable title.

### `sourceRowInputOf`

```typescript
function sourceRowInputOf(source: ChatSourcePart): SourceRowInput;
```

Adapts a protocol source part to the input expected by the source-row CTA resolver.

| Output field | Derivation |
| --- | --- |
| `sourceRepo` | Default table for the parsed document type, or `null` for non-record sources. |
| `documentType` | Parsed record type, or `null`. |
| `id` | Parsed record ID, or `null`. |
| `title` | Result of `sourceTitleOf`. |
| `externalUrl` | The URL for a `source-url` part, otherwise `null`. |
| `targetPlatform` | Platform detected from the external URL. |

Non-record sources remain usable: they retain their title and external URL while record-specific fields remain null.

### `groupedRowLabels`

```typescript
function groupedRowLabels(rows: readonly SourceRow[]): string[];
```

Builds display labels for rows inside a grouped source chip.

- If rows carry more than one citation number, each numbered row is prefixed with `[number]`.
- If all cited rows share one number, the chip-level number is sufficient and row labels contain only titles.
- Rows without a citation number never receive an artificial number.
- Titles are resolved through the same `sourceTitleOf` fallback behavior.

## Component Interaction

```mermaid
sequenceDiagram
    participant Answer as Chat answer
    participant Utils as Cited Sources Utils
    participant Protocol as Chat protocol helpers
    participant Grouping as Source grouping helpers
    participant View as Source strip view
    Answer->>Utils: Provide chat parts
    Utils->>Protocol: Read citations, links, and record parts
    Protocol-->>Utils: Normalized evidence references
    Utils->>Utils: Deduplicate and classify rows
    Utils->>Grouping: Group cited and uncited rows by table
    Grouping-->>Utils: Source groups
    Utils-->>View: CitedSources result
    View->>Utils: Resolve row labels and CTA input
    Utils-->>View: Titles and source-row metadata
```

The utility remains synchronous and side-effect free. All information required for classification is already present in the chat parts and imported protocol helpers.

## Ordering And Deduplication Guarantees

The implementation provides several useful guarantees for callers:

- **First source-part occurrence wins**: when duplicate normalized keys occur, the first `ChatSourcePart` is retained in the internal row map.
- **Citation order is retained**: numbered citations are iterated in the order returned by `citationNumbers`.
- **Linked and carded records follow citations**: these sources are appended only when not already cited.
- **Retrieved order is retained for uncited rows**: uncited rows are produced by filtering the original insertion-ordered row map.
- **Grouping does not change citation membership**: grouping happens after the split.

These rules make the result stable for rendering and prevent duplicate chips or rows when the same evidence appears through multiple mechanisms.

## Edge Cases

| Case | Result |
| --- | --- |
| No source parts | Both result arrays are empty. |
| Only collection source parts | No drawable rows are produced; both result arrays are empty. |
| A video source part | Excluded from row classification because the video is represented by a card. |
| A source with no title | Record ID is used, then raw source ID if it is not a record URI. |
| A source URL with no record URI | Record fields are null; external URL and platform metadata remain available. |
| Same record cited and linked | One cited row is returned, retaining the citation number. |
| Same record shown by a card and cited | One cited row is returned; the existing citation number is not replaced. |
| Collection citation plus individual citation of the same type | The collection is not expanded. |
| Partial citation of one table | The table can appear in both cited and uncited groups. |
| Cited record not present among retrieved source rows | It is not synthesized into the output. |

## Example Processing Scenario

Suppose an answer contains four retrieved records from two tables:

- A numbered citation for record A.
- A collection citation for the second table.
- A direct link to record B.
- A data card for record C.
- Record D is never referenced.

The resulting behavior is:

1. Record A is cited with its citation number.
2. The linked record B is cited without a newly assigned number.
3. The carded record C is cited without a newly assigned number.
4. The collection citation expands only if no record of that type was individually referenced.
5. Record D remains uncited.
6. Cited and uncited rows are grouped independently, so a partially cited table can produce one chip in each result.

## Maintenance Guidance

When changing this module, preserve the distinction between evidence discovery and presentation grouping. In particular:

- Normalize record identity before comparing citations, links, and cards.
- Keep collection expansion conditional on the absence of individual references for that type.
- Do not group before splitting; doing so can incorrectly classify an entire table as cited.
- Avoid assigning citation numbers to links or cards unless the protocol explicitly supplies one.
- Keep video and collection filtering aligned with how the chat UI represents those sources.
- Update source-row adaptation whenever the `SourceRowInput` contract changes.
- Preserve the title fallback so malformed or incomplete source metadata remains renderable.

## Summary

Cited Sources Utils is the evidence-normalization boundary between chat protocol data and the source strip UI. Its central operation, `splitCitedSources`, combines numbered citations, inline record links, and record cards into a deterministic cited set, retains all other retrieved rows as uncited, and groups both sets by table. The remaining helpers provide consistent titles, CTA-ready metadata, and concise row labels for the presentation layer.

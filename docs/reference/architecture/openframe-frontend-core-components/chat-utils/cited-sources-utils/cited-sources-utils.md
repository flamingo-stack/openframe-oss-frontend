# Cited Sources Utils

## Purpose

The Cited Sources Utils module prepares retrieved chat sources for display beneath an answer. It determines which sources were actually referenced, preserves the reader's citation order, adds citation numbers where needed, converts source records into the input expected by source-row actions, and groups the result by table for the source strip UI.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by this repository's web application. The primary implementation is [`cited-sources.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/cited-sources.ts).

## Module Scope

The module's direct source file exports five core utilities and one display constant:

- `CitedSources` describes the cited and uncited grouped output.
- `FALLBACK_TOP_RETRIEVED` documents the fallback display policy for answers with no citations. The splitting function itself does not apply this limit.
- `splitCitedSources` separates source rows into cited and uncited groups.
- `sourceTitleOf` derives a human-readable source title.
- `sourceRowInputOf` adapts a chat source to the source-row CTA contract.
- `groupedRowLabels` creates labels for rows inside a grouped source chip.

The module tree also lists file-upload and filter UI components in the surrounding component package. Those components are separate library exports and are not direct collaborators of `cited-sources.ts`; they are therefore treated as package context rather than as part of this module's source-processing pipeline.

## Architecture Overview

Cited Sources Utils sits between the chat protocol and the source-strip presentation layer. It consumes chat parts, citation metadata, record links, and card records, then emits grouped source rows and source-row action input.

```mermaid
flowchart LR
    ChatParts["Chat Parts"] --> SourceFilter["Source Row Filter"]
    ChatParts --> CitationReader["Citation Number Reader"]
    ChatParts --> LinkReader["Record Link Reader"]
    ChatParts --> CardReader["Data Record Card Reader"]
    SourceFilter --> Identity["Canonical Source Identity"]
    CitationReader --> Splitter["Cited Source Splitter"]
    LinkReader --> Splitter
    CardReader --> Splitter
    Identity --> Splitter
    Splitter --> Grouping["Group Sources by Table"]
    Grouping --> SourceGroups["Cited and Uncited Groups"]
    ChatSource["Chat Source Part"] --> Title["Source Title Resolver"]
    ChatSource --> RowInput["Source Row Input Adapter"]
    Title --> RowInput
    RowInput --> CTA["Source Row CTA Layer"]
```

## Data Flow

The main workflow is `splitCitedSources(parts)`:

1. Iterate over chat parts and retain only source parts that can appear as rows.
2. Exclude collection references and video records because those are rendered by cards or collection-level UI rather than as source-strip rows.
3. Canonicalize record identifiers so equivalent record URI spellings refer to one row.
4. Read numbered citations, record links, and records rendered by data cards.
5. Track content types that were individually referenced.
6. Resolve citation references in reading order.
7. Expand a cited collection to its records only when no record of that content type was individually cited, linked, or carded.
8. Add linked and carded records without assigning a citation number.
9. Place every remaining retrieved row in the uncited set.
10. Group both sets by table after splitting, allowing a partially cited table to produce separate cited and uncited groups.

```mermaid
flowchart TD
    Start["Receive Chat Parts"] --> Collect["Collect Unique Drawable Source Rows"]
    Collect --> Empty{{"Any Rows?"}}
    Empty -->|"No"| EmptyResult["Return Empty Cited and Uncited Groups"]
    Empty -->|"Yes"| ReadRefs["Read Citations, Links, and Card Records"]
    ReadRefs --> Individual["Record Individually Referenced Types"]
    Individual --> CiteNumbers["Resolve Numbered Citations in Reading Order"]
    CiteNumbers --> Collections{{"Citation Is a Collection?"}}
    Collections -->|"No"| AddRecord["Add Individual Record"]
    Collections -->|"Yes"| TypeCheck{{"Type Has Individual Reference?"}}
    TypeCheck -->|"Yes"| SkipCollection["Skip Collection Expansion"]
    TypeCheck -->|"No"| Expand["Add Rows of Collection Type"]
    AddRecord --> AddLinks["Add Linked and Carded Records"]
    Expand --> AddLinks
    SkipCollection --> AddLinks
    AddLinks --> Remaining["Compute Remaining Retrieved Rows"]
    Remaining --> Group["Group Cited and Uncited Rows by Table"]
    Group --> Result["Return CitedSources"]
```

## Core Components

### `CitedSources`

`CitedSources` is the result shape returned by `splitCitedSources`:

- `cited` contains source groups referenced by citations, links, or displayed cards.
- `uncited` contains retrieved source groups that were not referenced.

Both arrays contain `SourceGroup` values produced by the shared `groupSourcesByTable` utility. The order of cited groups is based on the order in which the reader encounters references, while uncited rows retain their supplied order before grouping.

### `splitCitedSources`

`splitCitedSources(parts: readonly ChatPart[]): CitedSources` is the module's orchestration function.

#### Row Eligibility

Only source parts satisfying `isSourcePart` and `isDrawnAsRow` enter the row map. `isDrawnAsRow` excludes:

- Collection references, because a collection is not itself a record row.
- Video records, because video content is rendered by its card.

A `Map` keyed by `sourceKey` removes duplicates while retaining the first source part encountered.

#### Canonical Identity

`sourceKey` normalizes record references through `parseRecordHref`, `canonicalContentRefType`, and `recordHref`. This prevents the same record from being counted twice when it appears under different content-type spellings. Non-record source identifiers remain unchanged.

#### Reference Sources

The splitter considers three kinds of references:

- Numbered citations returned by `citationNumbers(parts)`.
- Record links extracted by `recordLinksInParts(parts)`.
- Records displayed by `data-record-cards` parts.

A source cited by more than one mechanism is inserted only once. Citation numbers are retained for numbered citations; linked and carded sources are added without a number.

#### Collection Semantics

A citation to a collection can represent all retrieved records of that content type. The function expands that collection only if no record of the same canonical type was individually cited, linked, or displayed in a card. Individual references take precedence so the source strip does not overstate what a collection citation explains.

#### Grouping Semantics

Grouping occurs after the cited and uncited sets are separated. This is important for mixed tables: if only some rows from a table were cited, cited rows appear in the cited area and the rest remain in the uncited area instead of being merged into one misleading chip.

### `sourceTitleOf`

`sourceTitleOf(source: ChatSourcePart): string` resolves a display title using this fallback order:

1. The source part's explicit `title`.
2. The record identifier parsed from `sourceId`.
3. The original `sourceId`.

This guarantees that source-row labels remain usable even when an upstream source omits a title or is not a record URI.

### `sourceRowInputOf`

`sourceRowInputOf(source: ChatSourcePart): SourceRowInput` adapts protocol data for the source-row CTA resolver.

For record sources, it supplies:

- `sourceRepo` from `defaultTableIdForDocumentType(record.type)`.
- `documentType` from the parsed record type.
- `id` from the parsed record identifier.
- `title` from `sourceTitleOf`.

For URL sources, it supplies the source URL as `externalUrl` and derives `targetPlatform` with `platformOfUrl`. Non-record sources have null record fields, allowing the CTA layer to distinguish external links from internal records.

### `groupedRowLabels`

`groupedRowLabels(rows: readonly SourceRow[]): string[]` creates the visible labels for rows within a grouped chip.

It inspects the set of citation numbers present in the group:

- If multiple citation numbers occur, numbered rows receive a prefix such as `[2]` to distinguish them.
- If all numbered rows share one citation number, the chip-level number is sufficient and row labels omit the repeated prefix.
- Rows without a citation number always display their title alone.

## Component Interaction

```mermaid
sequenceDiagram
    participant Answer as "Chat Answer"
    participant Splitter as "splitCitedSources"
    participant Protocol as "Chat Protocol Helpers"
    participant Grouping as "Source Grouping"
    participant Strip as "Source Strip"

    Answer->>Splitter: Pass chat parts
    Splitter->>Protocol: Read source parts and citation numbers
    Splitter->>Protocol: Read record links and card records
    Protocol-->>Splitter: Canonical references
    Splitter->>Grouping: Group cited rows by table
    Splitter->>Grouping: Group uncited rows by table
    Grouping-->>Splitter: Source groups
    Splitter-->>Strip: CitedSources
    Strip->>Splitter: Resolve titles and row CTA input as needed
```

## Invariants and Edge Cases

- An empty or citation-free source list does not cause an error; it returns empty cited and uncited arrays when there are no drawable rows.
- Duplicate source identifiers are represented once, using the first source part encountered.
- A source's citation number is assigned only when it enters through numbered citation processing.
- Linked or carded records are considered cited even without a citation number.
- Collection citations do not override individually referenced records of the same canonical content type.
- Collection and video sources are excluded from row-strip processing because their presentation is handled elsewhere.
- The uncited result is derived from the complete unique row set, so no eligible retrieved source is silently lost.

## Package And Runtime Context

The implementation belongs to the upstream OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core`, consumed by OpenFrame OSS Frontend through the pinned package preview version recorded for this repository. The module is a pure TypeScript transformation layer: it does not fetch data, mutate application state, or render a component. Its runtime inputs are already assembled chat protocol parts, and its outputs are consumed by chat source-strip and source-row presentation code.

The module directly relies on shared library concerns for chat protocol parsing, canonical record URLs, platform detection, table grouping, source icons, and source-row CTA input. Those concerns should remain centralized in their respective helpers rather than duplicated in callers.

## Maintenance Guidance

When changing source identity or citation behavior, preserve the distinction between:

- A record citation and a collection citation.
- A citation number and an unnumbered link or card reference.
- A source that can appear as a row and a source rendered by a card.
- Splitting cited versus uncited rows and grouping rows for presentation.

Changes to record URI canonicalization, content-type aliases, citation extraction, record-card shapes, or table grouping can change this module's behavior even when `cited-sources.ts` itself is untouched. Such changes should be reviewed together with the upstream source file and the chat protocol contracts it imports.

## Source Reference

- [Cited Sources implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/cited-sources.ts)

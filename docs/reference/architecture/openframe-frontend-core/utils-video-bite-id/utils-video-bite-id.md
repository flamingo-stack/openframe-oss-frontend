# Utils Video Bite Id

The Utils Video Bite Id module provides the shared identity and reconciliation primitives for video-bite elements stored in `video_bites` and `teasers` JSON data. It is implemented in the OpenFrame Frontend Core library and consumed by applications that edit video bites in the browser or reconcile media records in Node.js.

The module has two responsibilities:

- Assign a valid, unique, short identifier to each bite within an array.
- Decide whether an incoming bite represents an existing bite, even when a media pipeline has changed its URL or regenerated its identifier.

The implementation is intentionally isomorphic and dependency-light. Its only local dependency is the library's `randomId` utility, while the module itself has no browser- or server-specific APIs.

## Module Position

Utils Video Bite Id belongs to the `utils` area of the `@flamingo-stack/openframe-frontend-core` package. The current application consumes that package from the OpenFrame OSS Library preview package at version `0.0.977`.

The source of truth for this module is [`video-bite-id.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/video-bite-id.ts) in the OpenFrame OSS Library. This repository runs the library through its web application rather than defining a second implementation locally.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame Frontend Core"]
    Core --> Utils["Utils Video Bite Id"]
    Utils --> Editor["Admin editor"]
    Utils --> Reconcile["Mux reconciliation"]
    Utils --> Records["Video-bite JSON records"]
```

## Design Goals

### Stable Element Identity

Every bite should have an element-level `id` that remains stable while the bite is edited or processed. The identifier is scoped to the containing table, row, and column rather than being globally unique across the system.

### Safe Repair of Legacy Data

Older or externally generated arrays may contain missing IDs, malformed IDs, or duplicate IDs caused by copying an existing bite. `ensureBiteIds` repairs these cases without changing already-valid unique elements.

### Tolerant Reconciliation

Media processing can replace an original storage URL with an HLS URL. A redelivered ingest can also carry a newly generated ID. `matchBiteElement` therefore uses multiple identity signals instead of treating an ID mismatch as an automatic non-match.

### Shared Matching Semantics

The same predicate is intended for both bite-writing paths: merging a saved entity-video result and guarding reconciliation clobbers. Keeping that logic in one function prevents the editor and reconciliation process from assigning different meanings to the same bite.

## Core Components

| Component | Kind | Responsibility |
|---|---|---|
| `BiteIdentity` | TypeScript interface | Defines the identity-relevant subset of a video teaser: optional `id`, required `url`, and optional `source_url`. |
| `generateBiteId` | Function | Produces an eight-character lowercase hexadecimal identifier. |
| `ensureBiteIds` | Function | Stamps missing or invalid IDs and replaces duplicate IDs within one array. |
| `matchBiteElement` | Function | Determines whether an existing bite and an incoming bite represent the same element. |
| `BITE_ID_RE` | Constant | Validates the eight-lowercase-hex-character ID format. |

## Identity Model

`BiteIdentity` deliberately contains only fields needed for matching:

- `id` is the preferred stable identity when both sides provide the same value.
- `url` is the current or incoming media URL and is always required.
- `source_url` is an optional original storage URL retained after a processing pipeline changes `url`, such as when a source becomes HLS media.

Other video metadata does not participate in identity matching. Changes to titles, descriptions, timestamps, authors, or presentation fields therefore do not by themselves make a bite a different element.

```mermaid
classDiagram
    class BiteIdentity {
        +string id
        +string url
        +string source_url
    }
    class BiteIdUtilities {
        +generateBiteId() string
        +ensureBiteIds(bites) Result
        +matchBiteElement(existing, incoming) boolean
    }
    BiteIdUtilities --> BiteIdentity : operates on
```

## ID Generation And Normalization

### `generateBiteId`

`generateBiteId` obtains a value from `randomId`, removes hyphens, and takes the first eight characters. The resulting format is intended to match `BITE_ID_RE`:

```text
^[0-9a-f]{8}$
```

The function does not attempt to provide a globally unique identifier. Uniqueness is enforced by the caller within the current bite array, and the identity is scoped to the containing record location.

### `ensureBiteIds`

`ensureBiteIds` walks the input array once and maintains a set of IDs already accepted for that array. An element keeps its original object and ID when all of the following are true:

1. Its ID is a string.
2. Its ID matches the eight-character lowercase hexadecimal format.
3. The ID has not already been seen in the current array.

For every other element, the function generates an ID, retries while that ID is already in the set, and returns a shallow copy of the bite with the repaired ID.

The function returns an object with two fields:

- `bites`: the original array reference when no repair was needed, or a new array when at least one element changed.
- `changed`: `true` when any element was stamped or re-stamped, otherwise `false`.

This reference-preserving behavior allows callers to skip persistence when the array is already canonical.

```mermaid
flowchart TD
    Start["Read bite array"] --> Next["Inspect next bite"]
    Next --> Valid{"Valid unique ID?"}
    Valid -->|"Yes"| Keep["Keep bite and record ID"]
    Valid -->|"No"| Generate["Generate candidate ID"]
    Generate --> Collision{"ID already seen?"}
    Collision -->|"Yes"| Generate
    Collision -->|"No"| Stamp["Copy bite with new ID"]
    Keep --> More{"More bites?"}
    Stamp --> More
    More -->|"Yes"| Next
    More -->|"No"| Result["Return bites and changed flag"]
```

### Idempotence

Once an array contains valid, unique IDs, calling `ensureBiteIds` again does not change its elements and reports `changed: false`. If a duplicate or invalid value is introduced later, only the affected element needs a new ID; earlier valid IDs remain reserved in the current pass.

## Matching Rules

`matchBiteElement(existing, incoming)` applies three matching legs in order:

1. **Matching IDs:** return `true` when both elements have IDs and those IDs are equal.
2. **Current URL equality:** return `true` when `incoming.url` equals `existing.url`.
3. **Original source URL equality:** return `true` when `existing.source_url` exists and `incoming.url` equals that source URL.

If none of these conditions holds, the function returns `false`.

The predicate intentionally does not reject a match merely because both elements have different IDs. This supports redelivered media ingests and stale editor arrays where the same clip may carry different generated IDs on each side.

```mermaid
flowchart TD
    Begin["Compare existing and incoming bites"] --> SameId{"Both IDs exist and match?"}
    SameId -->|"Yes"| Match["Match"]
    SameId -->|"No"| SameUrl{"Incoming URL equals existing URL?"}
    SameUrl -->|"Yes"| Match
    SameUrl -->|"No"| SourceUrl{"Incoming URL equals existing source URL?"}
    SourceUrl -->|"Yes"| Match
    SourceUrl -->|"No"| NoMatch["Do not match"]
```

## Multiset Matching Requirement

`matchBiteElement` compares two elements only. When a caller matches a whole incoming array against an existing array, the caller must enforce one-to-one consumption of existing elements.

For example, if two incoming bites have the same URL, both must not bind to one existing bite. The caller should mark an existing element as consumed after a successful match and exclude it from subsequent searches. This preserves the semantics of an array containing repeated media URLs and prevents one existing ID from being cloned onto multiple incoming elements.

```mermaid
flowchart LR
    Incoming["Incoming bite"] --> Predicate["matchBiteElement"]
    Existing["Unconsumed existing bite"] --> Predicate
    Predicate -->|"Match"| Consume["Consume existing element once"]
    Predicate -->|"No match"| Continue["Try next existing element"]
    Consume --> Preserve["Preserve or merge identity"]
```

## End-To-End Processing Flow

The module participates in two related paths:

1. An editor or writer normalizes the array with `ensureBiteIds` before persistence.
2. A reconciliation process compares incoming media results with existing records using `matchBiteElement` before updating URLs or other fields.

```mermaid
sequenceDiagram
    participant Editor as Admin editor
    participant Identity as Utils Video Bite Id
    participant Store as Video-bite record
    participant Mux as Mux reconciliation
    Editor->>Identity: ensureBiteIds(bites)
    Identity-->>Editor: normalized bites and changed flag
    Editor->>Store: Persist only when changed or content changed
    Mux->>Store: Read existing bites
    Mux->>Identity: matchBiteElement(existing, incoming)
    Identity-->>Mux: Match decision
    Mux->>Store: Merge or protect existing element
```

## Operational Behavior

### Persistence Optimization

Callers can use `changed` to distinguish normalization from a no-op. When `changed` is `false`, the returned `bites` value is the same array reference as the input, which can avoid an unnecessary database write or state update.

### Processing URL Transitions

A processed bite may have a new playback URL while retaining its original storage URL in `source_url`. Incoming data that still references the original URL can match the processed element through the third matching leg.

### Duplicate Copy-Paste Handling

When a user copies a bite, the copied object may retain the original ID. `ensureBiteIds` accepts the first occurrence and assigns a new ID to subsequent occurrences in the same array. This makes each array element independently addressable without requiring the user to manually repair the data.

### Runtime Compatibility

The implementation uses plain TypeScript data structures and string operations. It is suitable for both browser-side editing and Node.js reconciliation because it does not access the DOM, browser storage, or platform-specific media APIs.

## Complexity And Guarantees

- `generateBiteId` performs a bounded string transformation over the generated random ID.
- `ensureBiteIds` performs one pass over the array, plus retries if a generated ID collides with an already-seen ID.
- `matchBiteElement` performs constant-time comparisons over the three identity signals.
- ID uniqueness is guaranteed only within the array being normalized, not across records or tables.
- Matching is symmetric in intent but not literally symmetric in URL fallback behavior: the source URL is read from the `existing` argument, because it represents the already-processed record.

## Maintenance Guidance

When changing this module:

- Preserve the eight-lowercase-hex-character contract unless all stored data and callers are migrated together.
- Keep `matchBiteElement` as the single shared element predicate rather than duplicating its conditions in writers.
- Preserve one-to-one multiset matching in callers that compare arrays.
- Treat `source_url` as a compatibility bridge for URL transitions, not as a replacement for stable element IDs.
- Keep the implementation isomorphic so editor and reconciliation behavior cannot drift because of runtime-specific code.

## Summary

Utils Video Bite Id is a small identity boundary for video-bite JSON elements. `ensureBiteIds` establishes valid per-array IDs and exposes whether persistence is necessary. `matchBiteElement` provides tolerant identity matching across stable IDs, current URLs, and original source URLs. Together, these utilities make editor saves, media processing, and reconciliation updates converge on the same bite elements without relying on presentation metadata.

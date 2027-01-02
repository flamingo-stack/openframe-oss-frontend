# Video Bite Id

The Video Bite Id module provides the identity and reconciliation primitives for video-bite and teaser elements. It assigns stable, compact identifiers to individual elements and defines the single predicate used to decide whether an incoming bite represents an existing bite.

The module is published as part of the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in the shared library source file [`video-bite-id.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/video-bite-id.ts). It is intentionally isomorphic: the same logic can run in the browser-based admin editor and in the Node-based Mux reconciliation process.

## Purpose and Scope

Video-bite records are stored as JSON elements in `video_bites` or `teasers` columns. Their identity must survive ordinary edits, media URL transitions, stale editor state, and redelivered ingestion events. The module addresses that requirement with four closely related responsibilities:

- Define the identity-relevant shape through `BiteIdentity`.
- Generate new eight-character hexadecimal identifiers with `generateBiteId`.
- Repair missing or duplicated identifiers with `ensureBiteIds`.
- Match incoming and existing elements with `matchBiteElement`.

The module does not persist data, perform network requests, mutate a database, or understand the broader video-processing workflow. Callers decide when to persist a changed array and how to apply a match.

## Architecture Overview

```mermaid
flowchart LR
    Editor["Admin editor"] --> Identity["Video Bite Id utilities"]
    Reconciler["Mux reconciliation sweep"] --> Identity
    Identity --> Generator["generateBiteId"]
    Identity --> Stamper["ensureBiteIds"]
    Identity --> Matcher["matchBiteElement"]
    Generator --> RandomId["randomId utility"]
    Stamper --> Storage["video_bites or teasers JSON"]
    Matcher --> Merge["Bite merge and clobber guard"]
```

The module is a shared boundary between producers of bite arrays and consumers that merge or reconcile them. Both browser and server callers use the same identifier format and matching semantics, which prevents the two execution environments from drifting apart.

## Core Data Model

### Bite Identity

`BiteIdentity` is the minimal shape required by the matcher:

- `id?: string` — the stable per-element identifier.
- `url: string` — the current media URL.
- `source_url?: string` — the original storage URL retained after a media pipeline changes `url`, for example from an uploaded asset to an HLS URL.

The interface intentionally excludes presentation and processing fields. Matching is based only on the fields that establish element identity.

### Identifier Format

`BITE_ID_RE` accepts exactly eight lowercase hexadecimal characters:

```text
00000000 through ffffffff
```

`generateBiteId` obtains an identifier from the shared `randomId` utility, removes hyphens, and keeps the first eight characters. `ensureBiteIds` additionally guarantees uniqueness within the array it processes by retrying whenever the generated value is already present.

The identifier is not globally unique. Its scope is the containing table, row, and column. The implementation is designed for typical bite arrays of roughly one hundred elements, where the short identifier is practical while remaining collision-resistant for an individual array.

## Component Responsibilities

### BiteIdentity

`BiteIdentity` is the contract shared by all element-matching operations. It gives callers a stable vocabulary for the three possible identity signals:

1. A persisted element identifier.
2. The element's current URL.
3. The element's original source URL.

Because `id` and `source_url` are optional, the contract supports both newly created elements and elements at different stages of media processing.

### generateBiteId

`generateBiteId(): string` creates one candidate identifier.

Its algorithm is deliberately small:

1. Call `randomId()`.
2. Remove every hyphen.
3. Return the first eight characters.

The function does not inspect an existing array. Array-level uniqueness is the responsibility of `ensureBiteIds` or of a caller managing identifiers directly.

### ensureBiteIds

`ensureBiteIds<T extends { id?: string }>(bites: readonly T[]): { bites: T[]; changed: boolean }` normalizes identifiers for an entire array.

For each element, the function preserves the existing object when its identifier is a valid eight-character lowercase hexadecimal value that has not already appeared. Otherwise, it creates a shallow copy with a newly generated identifier.

The function handles two repair cases:

- **Missing or malformed identifiers:** an identifier is assigned.
- **In-array duplicates:** the later occurrence is assigned a replacement identifier while the first occurrence keeps its identifier.

The return value provides an important persistence optimization:

- When no element needs repair, `bites` is the original array reference and `changed` is `false`.
- When at least one element needs repair, `bites` is a new array containing repaired elements and `changed` is `true`.

Callers can therefore avoid a write when `changed` is `false` without comparing every object or array element themselves.

### matchBiteElement

`matchBiteElement(existing: BiteIdentity, incoming: BiteIdentity): boolean` is the module's one element-identity predicate. It returns `true` when any supported identity leg matches:

1. Both elements have an `id` and the identifiers are equal.
2. The incoming `url` equals the existing `url`.
3. The incoming `url` equals the existing `source_url`.

The predicate intentionally does not reject a match merely because both sides have different identifiers. A redelivered ingest can regenerate an identifier for the same clip, and an editor can hold a stale array while the processing pipeline has already transformed the stored media URL.

## Matching Semantics

```mermaid
flowchart TD
    Start["Compare existing and incoming bites"] --> SameId{{"Both ids exist and are equal?"}}
    SameId -->|"Yes"| Match["Match"]
    SameId -->|"No"| SameUrl{{"Incoming url equals existing url?"}}
    SameUrl -->|"Yes"| Match
    SameUrl -->|"No"| SourceUrl{{"Incoming url equals existing source_url?"}}
    SourceUrl -->|"Yes"| Match
    SourceUrl -->|"No"| NoMatch["No match"]
```

The order is an implementation detail for efficiency and readability, not a precedence rule that invalidates later legs. The three legs are alternatives. In particular, an unequal pair of present identifiers does not prevent URL-based matching.

## Array Reconciliation Contract

`matchBiteElement` compares two elements at a time, but callers commonly reconcile arrays. The source contract requires multiset-style matching:

- Each existing element may be consumed at most once.
- Duplicate incoming URLs must not bind repeatedly to one existing element.
- Once an existing element is matched, it should be removed from the pool of available candidates or marked as consumed.

This rule is outside the function's signature because the function has no array or stateful context. It is a responsibility of merge and reconciliation callers, including the bite writers that use the predicate for result merging and clobber protection.

```mermaid
flowchart TD
    Incoming["Incoming bite array"] --> Normalize["Ensure incoming ids"]
    Existing["Existing bite array"] --> Candidates["Available existing elements"]
    Normalize --> Iterate["Process each incoming element"]
    Candidates --> Iterate
    Iterate --> Find["Find one candidate using matchBiteElement"]
    Find --> Found{{"Candidate found?"}}
    Found -->|"Yes"| Consume["Consume candidate once"]
    Consume --> Preserve["Preserve or merge identity"]
    Found -->|"No"| NewElement["Treat as new element"]
    Preserve --> More{{"More incoming elements?"}}
    NewElement --> More
    More -->|"Yes"| Iterate
    More -->|"No"| Result["Reconciled bite array"]
```

## Typical Processing Flows

### Editor Save Flow

1. The editor holds a list of bites, potentially including copied or newly created elements.
2. The caller invokes `ensureBiteIds` before saving.
3. Existing valid unique identifiers are retained.
4. Missing, malformed, or duplicated identifiers are replaced.
5. The caller persists only when `changed` is `true`.

This flow makes identifiers stable during ordinary re-saves while repairing data introduced by copy and paste or older records.

### Media Processing Reconciliation Flow

1. A processing or ingest pipeline produces incoming bite data.
2. The reconciliation caller compares each incoming element with available stored elements.
3. `matchBiteElement` first attempts identifier equality.
4. If identifiers do not establish identity, the current URL is compared.
5. If the stored element has transitioned to HLS, the incoming URL is compared with `source_url`.
6. The caller consumes a matched stored element at most once.
7. The caller applies its merge or clobber policy outside this module.

```mermaid
sequenceDiagram
    participant Producer as Ingest producer
    participant Sweep as Reconciliation sweep
    participant Utility as Video Bite Id
    participant Store as Bite storage
    Producer->>Sweep: Deliver incoming bite
    Sweep->>Utility: matchBiteElement(existing, incoming)
    Utility-->>Sweep: Match or no match
    alt Match found
        Sweep->>Sweep: Consume existing element once
        Sweep->>Store: Apply merge or clobber guard
    else No match
        Sweep->>Store: Handle as new element
    end
```

## Invariants and Edge Cases

### Identifier Invariants

After successful normalization with `ensureBiteIds`:

- Every element has an `id`.
- Every identifier satisfies the eight-character lowercase hexadecimal format.
- No identifier occurs more than once in the processed array.
- Valid unique identifiers are not regenerated.

The function does not validate or normalize URLs. An element's `url` remains the caller's responsibility.

### URL Transition Handling

The `source_url` leg is needed when a processing pipeline replaces an uploaded or stored media URL with a playback-oriented URL. In that state, an incoming element may still carry the original URL while the stored element carries the transformed URL in `url` and retains the original value in `source_url`.

This also supports stale editor sessions and redelivered ingests without requiring the two sides to share an identifier.

### Duplicate Inputs

`ensureBiteIds` repairs duplicate identifiers within one array. It does not deduplicate elements: two elements with the same media URL remain two elements, but they receive distinct identifiers when necessary.

At reconciliation time, duplicate incoming URLs must be paired against distinct existing elements. A caller that repeatedly searches the full existing array without consuming matches can violate this contract and accidentally clone one stored identity across multiple incoming elements.

### Empty Arrays

An empty array is returned unchanged with `changed: false`. No identifier generation occurs.

### Read-Only Inputs

The input parameter is `readonly`, so callers can pass immutable arrays or tuple-like values. The result is mutable at the type level because repaired arrays are returned as `T[]`. When no repair is needed, the original read-only array is reused through the implementation's reference-preserving fast path.

## Integration Boundaries

The module participates in two runtime boundaries:

| Boundary | Role of Video Bite Id |
| --- | --- |
| Admin editor | Stabilizes element identity before persistence and avoids unnecessary writes. |
| Mux or media reconciliation | Matches stale, redelivered, or URL-transformed elements during merge and clobber protection. |
| JSONB video-bite storage | Supplies the per-element `id` stored with `video_bites` or `teasers` data. |
| Shared frontend core artifact | Distributes identical browser- and server-compatible logic to consumers. |

The implementation has no database, HTTP, framework, or browser API dependency. Its only local utility dependency is `randomId`, used to produce identifier candidates.

## Usage Pattern

The following example illustrates the intended normalization and persistence decision. The persistence operation is deliberately represented as a placeholder because this module does not own storage.

```typescript
const result = ensureBiteIds(editorBites);

if (result.changed) {
  await saveBites(result.bites);
}
```

A reconciliation caller should also consume existing elements as it matches them:

```typescript
const available = [...existingBites];

for (const incoming of incomingBites) {
  const index = available.findIndex(existing =>
    matchBiteElement(existing, incoming),
  );

  if (index === -1) {
    addIncomingBite(incoming);
    continue;
  }

  const [existing] = available.splice(index, 1);
  mergeBites(existing, incoming);
}
```

These examples show the module's contract, not a prescribed storage or merge API. Callers should apply their own authorization, validation, error handling, and persistence policies.

## Operational Considerations

- **Do not treat the eight-character identifier as globally unique.** Scope it to the containing table, row, and column.
- **Do not short-circuit on unequal identifiers.** URL and source URL matching are intentional fallback legs.
- **Do not reuse one existing element for multiple incoming elements.** Implement multiset consumption in array-level reconciliation.
- **Do not persist an unchanged normalized array unnecessarily.** Use `changed` to skip writes.
- **Do not use `url` alone as a universal identity key.** URL transitions and duplicate media references are supported by the combined identity rules.

## Summary

Video Bite Id is a small, dependency-light identity layer for video-bite JSON elements. `generateBiteId` creates compact candidates, `ensureBiteIds` establishes array-local identifier invariants while preserving references when possible, and `matchBiteElement` centralizes the tolerant identity rules required by editor and media-pipeline workflows. Keeping these rules in one shared module ensures that browser saves and server reconciliation interpret bite identity consistently.

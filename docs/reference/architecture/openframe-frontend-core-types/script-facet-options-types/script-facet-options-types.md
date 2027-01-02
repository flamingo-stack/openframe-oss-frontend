# Script Facet Options Types

The Script Facet Options Types module defines the shared type contracts and transformation helpers used to turn server-provided script and schedule facets into filter options. It bridges Relay inline fragment data, backend facet values, UI-specific identifiers, and table-filter metadata while preserving counts and predictable ordering.

Source: [Facet options implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/utils/facet-options.ts)

## Purpose

The module solves four related problems:

- It represents a normalized filter option with an identifier, display label, backend value, and result count.
- It reads `ScriptFilterOption` values selected through a Relay inline fragment.
- It sorts ordinary server facets by their display labels without changing their values.
- It maps backend enum values to UI identifiers, combining counts when multiple backend values represent the same UI option.
- It keeps filter controls visible while facet data is loading by marking their options as pending.

The module is intentionally small and has no network, state-management, or rendering responsibilities. Consumers provide facet data and receive plain objects suitable for table-column filter metadata.

## Architecture Overview

```mermaid
flowchart TD
    ServerFacet["Server facet entries"] --> RelayFragment["Relay inline fragment"]
    RelayFragment --> ReadFacet["readFacet"]
    ReadFacet --> FacetEntry["FacetEntry[]"]
    FacetEntry --> SortedTransform["facetToSortedOptions"]
    FacetEntry --> MappedTransform["facetToMappedOptions"]
    SortedTransform --> FilterMetadata["Filter metadata"]
    MappedTransform --> FilterMetadata
    FilterMetadata --> PendingWrapper["facetFilter"]
    PendingWrapper --> TableUI["Filterable table column"]
```

The normal path is:

1. A GraphQL query selects facet entries through `facetOptions_entry`.
2. `readFacet` converts Relay references into plain `FacetEntry` objects.
3. A consumer chooses either `facetToSortedOptions` or `facetToMappedOptions`.
4. `facetFilter` wraps the resulting options and indicates whether the facet is still pending.
5. Table or list UI code consumes the resulting filter metadata.

## Core Types

### FacetOption

`FacetOption` is the normalized option shape returned by both transformation functions.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable UI identifier for the option. |
| `label` | `string` | Human-readable text displayed in the filter control. |
| `value` | `string` | Value used by the corresponding filter input. |
| `count` | `number` | Number of matching records represented by the option. |

For ordinary facets, `id` and `value` are both the server's facet value. For mapped facets, both fields contain the identifier returned by the mapping callback.

### FacetEntry

`FacetEntry` models one inline GraphQL facet entry:

```typescript
interface FacetEntry {
  readonly value: string;
  readonly label: string;
  readonly count: number;
}
```

The properties are read-only at the type boundary because they represent server-derived data. `facetToMappedOptions` does create a mutable `FacetOption` internally so that counts can be accumulated for colliding mapped identifiers.

### Filter Metadata

`facetFilter` returns an object with an `options` array and an optional `pending` marker:

```typescript
type FilterMetadata<T> = {
  options: T[];
  pending?: true;
};
```

When options are available, the result is `{ options }`. When the input is `null` or `undefined`, the result is a shared pending object with an empty options array and `pending: true`.

## Relay Integration

The module declares an inline Relay fragment for the server's `ScriptFilterOption` type:

```graphql
fragment facetOptions_entry on ScriptFilterOption @inline {
  value
  label
  count
}
```

The `@inline` directive allows a list query to select the three facet fields beside the function that reads them. Relay generates the `facetOptions_entry$key` reference type, and `readFacet` consumes an array of those references.

### Reading Facets

`readFacet` accepts a nullable array of Relay references. It normalizes the empty states as follows:

- `null` becomes an empty array.
- `undefined` becomes an empty array.
- A populated reference array is mapped through `readInlineData`.

```typescript
const entries = readFacet(relayFacetRefs);
```

The result is always a mutable `FacetEntry[]`, even though each input reference is read through the read-only Relay key contract.

## Transformation Functions

### Sorting Server Values

`facetToSortedOptions` converts server-shaped entries directly into `FacetOption` values:

```typescript
const options = facetToSortedOptions(facet);
```

For every entry, it creates:

```text
id      = entry.value
label   = entry.label
value   = entry.value
count   = entry.count
```

The resulting array is sorted by `label` using `localeCompare`. The server value is not normalized, converted, or URL-decoded. This is important for round-tripping filter values through URL parameters and for matching backend filter fields such as initiator IDs, author IDs, or machine IDs.

If the input is `null` or `undefined`, the function returns an empty array.

```mermaid
flowchart LR
    InputFacet["Nullable facet"] --> DefaultFacet["Use empty array when absent"]
    DefaultFacet --> MapEntries["Copy value, label, and count"]
    MapEntries --> SortLabels["Sort by label"]
    SortLabels --> SortedOptions["FacetOption[]"]
```

### Mapping Backend Enum Values

`facetToMappedOptions` is used when the backend value is an enum but the table filter operates on a different UI identifier. The caller supplies a `toId` callback:

```typescript
const options = facetToMappedOptions(facet, toId);
```

For each entry:

1. The callback receives the server value.
2. A falsy result causes the entry to be skipped.
3. A new mapped identifier creates an option using the entry's label and count.
4. An existing mapped identifier increases the existing option's count.
5. The first entry for an identifier supplies its label.

The function returns values in insertion order. Because JavaScript `Map` preserves insertion order, this means the first-seen server order is retained. Unlike `facetToSortedOptions`, this function does not sort by label.

```mermaid
flowchart TD
    Start["Read next facet entry"] --> MapValue["Call toId"]
    MapValue --> HasId{{"Has mapped identifier?"}}
    HasId -->|"No"| SkipEntry["Skip entry"]
    HasId -->|"Yes"| Existing{{"Identifier already exists?"}}
    Existing -->|"No"| CreateOption["Create option with entry label and count"]
    Existing -->|"Yes"| AddCount["Add entry count"]
    SkipEntry --> MoreEntries{{"More entries?"}}
    CreateOption --> MoreEntries
    AddCount --> MoreEntries
    MoreEntries -->|"Yes"| Start
    MoreEntries -->|"No"| ReturnOptions["Return mapped options"]
```

This aggregation supports cases where multiple backend spellings represent one UI value. For example, if two server values both map to `darwin`, their counts are combined into one option whose `id` and `value` are `darwin`.

### Wrapping Options for Loading State

`facetFilter` adapts an option list to filter metadata:

```typescript
const filter = facetFilter(options);
```

Its behavior is intentionally based on nullish availability:

| Input | Result |
| --- | --- |
| An array, including an empty array | `{ options }` |
| `null` | `{ options: [], pending: true }` |
| `undefined` | `{ options: [], pending: true }` |

An empty but loaded array is therefore different from a missing array. The former means the facet answered with no choices; the latter means the facet is still unavailable. This allows a loading table to draw the same filter funnel as the loaded table without presenting incomplete data as final.

## Data Flow

```mermaid
sequenceDiagram
    participant Query as "GraphQL query"
    participant Relay as "Relay store"
    participant Reader as "readFacet"
    participant Transform as "Facet transformer"
    participant Filter as "facetFilter"
    participant Table as "Table filter"

    Query->>Relay: "Select ScriptFilterOption fields"
    Relay-->>Reader: "Inline fragment references"
    Reader->>Relay: "Read value, label, and count"
    Relay-->>Reader: "FacetEntry[]"
    Reader-->>Transform: "Plain facet entries"
    Transform-->>Filter: "FacetOption[]"
    Filter-->>Table: "Options and pending state"
```

## Invariants and Behavioral Details

### Value Preservation

`facetToSortedOptions` preserves each server value verbatim. Consumers should pass values that already match the backend filter input expected by the relevant query. The helper does not trim, lowercase, encode, or otherwise alter values.

### Identifier Semantics

For sorted options, the server value is the identifier. For mapped options, the mapping callback defines the identifier. A callback that returns `null` or `undefined` excludes that server entry from the UI.

### Count Aggregation

Mapped options aggregate counts only when their mapped identifiers are identical according to `Map` key equality. Counts are summed numerically, and the first matching entry's label remains in the result.

### Ordering

- Sorted options use locale-aware label ordering.
- Mapped options use first-seen server order.
- Pending options contain no entries.

### Nullability

All public helpers tolerate absent facet arrays. This keeps call sites simple while supporting Relay loading and optional response fields.

## Typical Usage Pattern

A consumer handling a directly usable facet can compose the helpers like this:

```typescript
const entries = readFacet(scriptFacetRefs);
const options = facetToSortedOptions(entries);
const filter = facetFilter(options);
```

A consumer handling an enum that needs a UI identifier can provide a mapper:

```typescript
const entries = readFacet(platformFacetRefs);
const options = facetToMappedOptions(entries, platformValueToId);
const filter = facetFilter(options);
```

The mapping callback belongs to the consumer because only the consumer knows the target table's identifier vocabulary. Keeping it outside this module prevents the generic facet helpers from coupling themselves to shell, platform, or other domain-specific labels.

## Error and Edge-Case Behavior

The module does not throw for absent facet arrays. Its notable edge cases are:

- A missing facet array produces no options and a pending filter only when passed to `facetFilter` as `null` or `undefined`.
- A mapper returning a falsy identifier drops the corresponding entry.
- Multiple entries mapping to one identifier are merged by summing counts.
- A mapped entry with a zero count is retained if its mapped identifier is truthy.
- A label collision does not merge options in `facetToSortedOptions`; merging is based only on the mapped identifier in `facetToMappedOptions`.
- A mapped option keeps the label from the first entry that created its identifier.

## Responsibilities and Boundaries

### Responsibilities

- Define stable TypeScript contracts for facet entries and normalized filter options.
- Encapsulate Relay inline-fragment reading.
- Normalize nullish facet arrays.
- Provide label sorting for direct server facets.
- Provide identifier mapping and count aggregation for enum-backed facets.
- Preserve filter affordances during facet loading.

### Boundaries

- The module does not fetch GraphQL data.
- The module does not construct GraphQL queries beyond declaring the reusable inline fragment.
- The module does not update URL parameters or execute filters.
- The module does not render controls.
- The module does not define domain-specific mapping callbacks.
- The module does not validate whether a server value is valid for a particular backend filter field.

## Maintenance Guidance

When changing this module, preserve the distinction between loaded-empty and not-yet-loaded facets. Also preserve direct server values in `facetToSortedOptions`, because callers may depend on exact values for URL and backend filter round-tripping.

Changes to mapped facets should explicitly document ordering, label selection, and count behavior. In particular, changing from first-seen ordering to label sorting, or changing which duplicate label wins, can alter the filter experience even if the TypeScript types remain unchanged.

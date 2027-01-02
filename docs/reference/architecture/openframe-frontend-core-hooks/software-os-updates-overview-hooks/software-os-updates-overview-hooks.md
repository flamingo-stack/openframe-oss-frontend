# Software Os Updates Overview Hooks

The Software Os Updates Overview Hooks module converts server-provided operating-system update facets into filter options that can be consumed by the software update overview table. It is a small adapter at the boundary between Relay inline data, generated GraphQL types, OS-update presentation helpers, and the shared data-table filter contract.

The module currently exposes one public interface, one loading-state constant, and one conversion function. Its implementation is intentionally pure after Relay has supplied the fragment reference: it reads the inline fragment, removes empty facets, normalizes display labels, and returns classification and severity filter options.

## Module Scope

The module is responsible for:

- Declaring the `osUpdatesFilterOptions_filters` Relay inline fragment.
- Describing the filter-option result with `OsUpdatesFilterOptions`.
- Providing `NO_OS_UPDATES_FILTER_OPTIONS` for the pre-query loading state.
- Converting classification facets into `DataTableFilterOption` values.
- Converting severity facets into `DataTableFilterOption` values.
- Preserving server labels when the local presentation layer does not recognize a value.
- Excluding facet values whose server-reported count is zero.

It does not fetch data, manage pagination, mutate update records, or own table state. Those responsibilities remain with the consuming overview query and table components.

## Source Location

The implementation is in [`os-updates-filter-options.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/overview/os-updates-filter-options.ts).

## Architecture Overview

```mermaid
flowchart LR
    RelayQuery["Relay query"] --> InlineFragment["osUpdatesFilterOptions_filters"]
    InlineFragment --> Converter["toOsUpdatesFilterOptions"]
    Converter --> ClassificationMapper["classificationLabel"]
    Converter --> SeverityMapper["severityTag and OsUpdateSeverityFilter"]
    Converter --> FilterContract["DataTableFilterOption[]"]
    FilterContract --> OverviewTable["OS updates overview filters"]
    LoadingConstant["NO_OS_UPDATES_FILTER_OPTIONS"] --> OverviewTable
```

The Relay fragment is the module's data boundary. The converter reads only `classifications` and `severities`; it does not depend on the rest of the update query. Presentation helpers provide stable user-facing labels where possible, while the server's label remains the fallback for unknown values.

## Public API

### `OsUpdatesFilterOptions`

`OsUpdatesFilterOptions` groups the two filter collections returned to the overview UI:

| Property | Type | Meaning |
| --- | --- | --- |
| `classifications` | `DataTableFilterOption[]` | Available update-classification filters with positive counts. |
| `severities` | `DataTableFilterOption[]` | Available severity filters with positive counts. |

Each option contains the shared data-table fields produced by the converter:

- `id`: the server facet value.
- `value`: the same server facet value, suitable for query or table state.
- `label`: the normalized display label.
- `count`: the server-reported number of matching records.

### `NO_OS_UPDATES_FILTER_OPTIONS`

The loading-state constant is an empty result:

- `classifications` is an empty array.
- `severities` is an empty array.

This gives consumers a stable shape before Relay data is available and avoids requiring nullable checks in the filter UI.

### `toOsUpdatesFilterOptions`

`toOsUpdatesFilterOptions(ref)` accepts an `osUpdatesFilterOptions_filters$key` Relay fragment reference and returns `OsUpdatesFilterOptions`.

The function performs these steps:

1. Reads the inline fragment with `readInlineData`.
2. Converts classification facets with `classificationLabel`.
3. Converts severity facets with the local severity-label resolver.
4. Keeps only facets whose `count` is greater than zero.
5. Uses the presentation label when known and the server-provided label otherwise.

Because the function returns new arrays and does not modify the Relay data, it is safe to use as a view-model transformation at the component boundary.

## Data Contract

The fragment requests two independent facet lists from `OsUpdateFilters`:

```graphql
fragment osUpdatesFilterOptions_filters on OsUpdateFilters @inline {
  classifications {
    value
    label
    count
  }
  severities {
    value
    label
    count
  }
}
```

A facet has three relevant fields:

| Field | Role |
| --- | --- |
| `value` | Stable identifier used for filter state. |
| `label` | Server-supplied display text and fallback label. |
| `count` | Number of matching updates; zero-count values are omitted. |

The fragment is marked `@inline`, so the converter receives a fragment key that can be read synchronously with `readInlineData`. This keeps the mapping function independent from query execution and loading orchestration.

## Transformation Pipeline

```mermaid
flowchart TD
    Input["Relay fragment reference"] --> Read["readInlineData"]
    Read --> Facets["Classification and severity facets"]
    Facets --> Positive["Keep count greater than zero"]
    Positive --> ClassLabel["Resolve classification label"]
    Positive --> SeverityLabel["Resolve severity label"]
    ClassLabel --> OptionShape["Build id, value, label, count"]
    SeverityLabel --> OptionShape
    OptionShape --> Result["OsUpdatesFilterOptions"]
```

The shared `toOptions` helper applies the common filtering and option-shaping rules to both facet lists. Its label resolver is parameterized so classification and severity values can use different presentation policies without duplicating the filtering logic.

## Classification Mapping

Classification values are passed to `classificationLabel`. When the helper recognizes a value, its normalized label is used. If it returns `null`, the converter falls back to the facet's server label.

This arrangement supports both known classifications and forward-compatible server values:

```mermaid
flowchart TD
    Classification["Classification facet"] --> PositiveCheck{{"count greater than zero?"}}
    PositiveCheck -->|"No"| Omit["Omit option"]
    PositiveCheck -->|"Yes"| KnownCheck["classificationLabel(value)"]
    KnownCheck -->|"Known label"| KnownOption["Use normalized label"]
    KnownCheck -->|"Unknown value"| ServerOption["Use server label"]
    KnownOption --> Output["Classification filter option"]
    ServerOption --> Output
```

## Severity Mapping

Severity values use `severityFilterLabel`:

- `OsUpdateSeverityFilter.NONE` is displayed as `Not rated`.
- Other values are passed to `severityTag`.
- A recognized severity uses the tag's label.
- An unrecognized severity returns no local label, causing the converter to use the server label.

The special `NONE` mapping is important because the enum value is an implementation-level representation, while `Not rated` is the user-facing meaning.

```mermaid
flowchart TD
    Severity["Severity facet"] --> PositiveCheck{{"count greater than zero?"}}
    PositiveCheck -->|"No"| Omit["Omit option"]
    PositiveCheck -->|"Yes"| NoneCheck{{"value is NONE?"}}
    NoneCheck -->|"Yes"| NotRated["Use Not rated"]
    NoneCheck -->|"No"| TagLookup["Look up severityTag(value)"]
    TagLookup -->|"Known tag"| TagLabel["Use tag label"]
    TagLookup -->|"Unknown value"| ServerLabel["Use server label"]
    NotRated --> Output["Severity filter option"]
    TagLabel --> Output
    ServerLabel --> Output
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Query as Overview query
    participant Relay as Relay runtime
    participant Hook as Filter adapter
    participant Helpers as Presentation helpers
    participant Table as Filter UI
    Query->>Relay: Request OsUpdateFilters facets
    Relay-->>Hook: Provide inline fragment reference
    Hook->>Relay: Read inline fragment data
    Relay-->>Hook: Return classifications and severities
    Hook->>Helpers: Resolve classification and severity labels
    Helpers-->>Hook: Return known labels or null
    Hook-->>Table: Return positive-count filter options
    Table->>Query: Apply selected filter values
```

The module is not itself a React hook despite its location under the hooks module tree. It is a synchronous conversion utility that prepares data for a hook or component that owns the overview query and filter state.

## Filtering Semantics

The converter uses a strict positive-count rule:

```text
count > 0  ->  include the option
count <= 0 ->  omit the option
```

This prevents filters that cannot produce results from appearing in the overview UI. It also means that a facet with a negative or otherwise invalid count is treated the same as an empty facet rather than exposed to users.

The converter does not sort or otherwise reorder the server-provided facets. Consumers can therefore expect the output order to follow the order returned by Relay.

## Unknown-Value Behavior

The module is designed to tolerate values introduced by the server before the frontend's presentation helpers are updated:

1. The server sends `value`, `label`, and `count`.
2. The local label helper attempts to normalize `value`.
3. If normalization returns `null`, the original server `label` is retained.
4. The filter remains usable as long as its count is positive.

This behavior avoids dropping otherwise valid filters merely because the current build does not yet know the value's preferred label.

## Loading and Empty States

Before the fragment is read, consumers can use `NO_OS_UPDATES_FILTER_OPTIONS`. After conversion, an empty array can also legitimately mean that the server returned no positive-count classifications or severities.

The module does not distinguish between these two empty states. If the UI needs to show loading, no results, or an unavailable facet source differently, that state must be supplied by the surrounding query or view layer.

## Dependencies

| Dependency | Purpose |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core/components/ui` | Supplies the `DataTableFilterOption` contract. |
| `react-relay` | Supplies `graphql` for the fragment declaration and `readInlineData` for synchronous fragment reads. |
| Generated Relay types | Type the fragment reference and inline fragment data. |
| `@/generated/schema-enums` | Supplies `OsUpdateSeverityFilter.NONE`. |
| `../shared/os-update-presentation` | Supplies `classificationLabel` and `severityTag`. |

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library through the pinned package version recorded in the repository ecosystem metadata. The local module uses only its shared UI type from that dependency.

## Operational Flow

```mermaid
flowchart LR
    Server["GraphQL server"] --> Query["Overview data query"]
    Query --> Fragment["Relay inline fragment"]
    Fragment --> Adapter["toOsUpdatesFilterOptions"]
    Adapter --> Filters["Classification and severity filters"]
    Filters --> User["User selects a filter"]
    User --> Query
```

The returned `id` and `value` are both derived directly from the server facet value. Consequently, a consumer can use the same option object for rendering and for writing the selected filter back into query variables, provided the surrounding overview implementation follows the same filter contract.

## Maintenance Guidance

When changing this module:

- Keep the fragment fields aligned with the generated Relay types.
- Preserve the positive-count rule unless the overview product requirements change.
- Add explicit local mappings for new known values when the server label is not sufficient.
- Retain the server-label fallback for forward compatibility.
- Keep `NONE` mapped to a user-facing phrase rather than exposing the enum token.
- Update generated GraphQL artifacts through the repository's normal generation workflow when the fragment changes.
- Avoid moving query, pagination, or mutation behavior into this adapter; those concerns belong to the overview data layer.

## Testing Considerations

A focused test suite for this module should cover:

- The empty loading constant has both expected keys and empty arrays.
- Positive-count classifications become options with matching identifiers and counts.
- Zero-count classifications are omitted.
- Positive-count severities become options with matching identifiers and counts.
- `OsUpdateSeverityFilter.NONE` receives the `Not rated` label.
- Known severity values use the `severityTag` label.
- Unknown classification and severity values retain the server-provided label.
- The output preserves the input facet order.
- The converter does not mutate the fragment data.

## Summary

Software Os Updates Overview Hooks provides the narrow presentation boundary for OS-update overview facets. Relay supplies typed inline data, shared presentation helpers normalize recognized values, and the adapter emits only actionable, positively counted options in the shared data-table format. Its fallback behavior keeps newly introduced server values visible without requiring an immediate frontend release.

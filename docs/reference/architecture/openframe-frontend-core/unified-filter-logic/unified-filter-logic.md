# Unified Filter Logic

The Unified Filter Logic module provides a reusable React hook for URL-backed, AND-based filtering. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by application pages that need consistent filtering, pagination, filter-chip presentation, and browser navigation behavior.

The module centralizes filter state parsing and URL serialization so vendor and blog experiences can expose different filter facets while sharing the same interaction model.

## Module Location And Ownership

The implementation is provided by the OpenFrame frontend core library:

- Source file: [`unified-filter-logic.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/unified-filter-logic.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Runtime context: the application imports the library from its web application layer

## Purpose And Design

Unified Filter Logic treats every multi-value facet as an AND constraint. Selecting several categories, tags, subcategories, or generic filters therefore produces a query representing the intersection of those selections rather than a union.

The hook also standardizes several concerns that otherwise tend to diverge between pages:

- Reading filter state from the current URL.
- Writing supported filters back to a canonical URL shape.
- Resetting pagination when a facet changes.
- Preserving scroll position when a list interaction requires it.
- Toggling multi-select and single-select values consistently.
- Converting active URL values into display-ready filter chips.
- Removing filters from chips without requiring page-specific parsing.
- Exposing transition state while navigation is pending.

## Architecture Overview

```mermaid
flowchart LR
    Page["Filtered Page"] --> Hook["useUnifiedFiltering"]
    Hook --> Params["URL Search Parameters"]
    Hook --> Router["Client Router"]
    Hook --> Chips["Filter Chip Data"]
    Config["FilterConfig"] --> Hook
    Options["Category And Tag Options"] --> Chips
    Router --> Page
```

The page supplies a `FilterConfig` and optional category and tag metadata. The hook reads the URL, applies updates, navigates to the new URL, and returns state-management and presentation helpers.

## Public Components

### `FilterState`

`FilterState` is the normalized state model used by the hook:

- `search`: free-text search value.
- `categories`: selected category slugs.
- `subcategories`: selected subcategory slugs.
- `tags`: selected tag slugs.
- `filters`: generic filter keys.
- `pricing`: one selected pricing value.
- `page`: the current positive page number.

Multi-value facets are represented as string arrays. Optional fields are used for scalar values that may not be present in the URL, while the parser returns empty arrays for collection facets with no selections.

### `FilterFacet`

`FilterFacet` is the set of filter keys that the facet helpers may modify. It deliberately excludes `page`:

```typescript
type FilterFacet = Exclude<keyof FilterState, 'page'>
```

Pagination is derived state rather than a facet. `updateFilters` changes it explicitly, and facet changes reset it to page 1. Exhaustive `switch` statements ensure that adding a new facet requires updating `addFilter`, `removeFilter`, and `toggleFilter`.

### `FilterChipTag`

`FilterChipTag` is the minimal metadata required to match a selected slug and render its label:

- `slug`: the URL-facing value.
- `name`: the human-readable label.

Callers may provide richer records as long as they contain these properties.

### `FilterChipCategory`

`FilterChipCategory` extends `FilterChipTag` with an optional `subcategories` collection. The hook uses this nested data to resolve subcategory slugs into chip labels.

### `FilterConfig`

`FilterConfig` defines the page-specific URL destination and supported facets:

- `basePath`: the route used when the hook navigates.
- `supportedFilters.categories`: enables the `category` parameter.
- `supportedFilters.subcategories`: enables the `subcategory` parameter.
- `supportedFilters.tags`: enables the unified `tags` parameter.
- `supportedFilters.filters`: enables repeated `filter` parameters.
- `supportedFilters.pricing`: enables the `pricing` parameter.
- `supportedFilters.search`: enables the `search` parameter.

Unsupported facets are not serialized, even if they are present in an intermediate state object.

## Hook API

### `useUnifiedFiltering`

`useUnifiedFiltering(config)` returns the following operations:

| Operation | Responsibility |
| --- | --- |
| `getCurrentFilterState` | Parses the current URL into `FilterState`. |
| `updateFilters` | Merges partial state, serializes supported values, and navigates. |
| `addFilter` | Adds a multi-value facet or sets a scalar facet. |
| `removeFilter` | Removes one value or clears an entire facet. |
| `toggleFilter` | Adds or removes a value, with scalar-specific behavior. |
| `clearAllFilters` | Navigates to the configured base path without query parameters. |
| `getFilterChips` | Resolves active values into display-ready chip records. |
| `handleFilterChipRemove` | Maps a chip identifier to the appropriate removal operation. |
| `isPending` | Reports whether a React transition is pending. |

## URL State Model

The hook reads and writes the following query parameters:

| State field | URL parameter | Encoding |
| --- | --- | --- |
| `search` | `search` | One scalar string. |
| `categories` | `category` | Comma-separated slugs. |
| `subcategories` | `subcategory` | Comma-separated slugs. |
| `tags` | `tags` | Comma-separated slugs. |
| `filters` | `filter` | One repeated parameter per value. |
| `pricing` | `pricing` | One scalar string. |
| `page` | `page` | Omitted for page 1, otherwise a positive integer. |

### Parsing The Current URL

`getCurrentFilterState` reads from the navigation shim's search-parameter and router abstractions. Comma-separated values are split and empty entries are removed. Generic filters use `getAll('filter')`, preserving the repeated-parameter representation. Page values are normalized through `positiveInt`, defaulting to 1 when absent or invalid.

### Serializing Updated State

`updateFilters` performs these steps:

1. Reads the current state.
2. Shallow-merges the supplied partial state.
3. Resets `page` to 1 unless the update explicitly includes a `page` property.
4. Writes only supported facets.
5. Uses comma-separated values for categories, subcategories, and tags.
6. Appends each generic filter as a separate `filter` parameter.
7. Omits page 1 from the URL.
8. Pushes the resulting URL through the client router.

The resulting URL always starts at the configured `basePath` and uses a newly constructed `URLSearchParams` instance, preventing unrelated query parameters from leaking into the filtered view.

## Filter Operations

### Adding Filters

`addFilter` reads the current state and appends the supplied value to collection facets. Pricing and search are scalar values and are assigned directly. The operation delegates navigation and pagination behavior to `updateFilters`.

Because the operation appends directly, callers should use `toggleFilter` when the UI must prevent duplicate selections.

### Removing Filters

`removeFilter` removes one matching value when a value is supplied. Without a value, it clears the complete collection facet. Pricing and search are cleared by assigning `undefined`.

Removal preserves scroll by default. This is useful for chip rows: deleting an active chip should normally keep the user at the same list position while the result set refreshes.

### Toggling Filters

`toggleFilter` checks collection membership and delegates to `addFilter` or `removeFilter`.

Pricing is treated as a single-select toggle: selecting the active pricing value clears it, while selecting another value replaces the current value. Search is also scalar, so toggling search simply updates the current search value rather than treating it as a collection.

### Clearing All Filters

`clearAllFilters` performs a transition to `config.basePath` without query parameters. Unlike a facet update, it does not build a query string and therefore clears search, facets, pricing, and pagination together.

## Navigation And Scroll Behavior

Filter updates use React's `useTransition` and the router's non-scrolling navigation option. This allows the page to remain responsive while the URL and filtered result view update.

The optional `preserveScroll` argument controls restoration behavior:

- When false, the operation navigates without capturing the current vertical position.
- When true, the current `window.scrollY` value is captured before navigation.
- After a short delay, the shared `scrollElementIntoView` utility restores the position through a frame-based adjustment.

The frame-based restoration is intentional. A filtered list can re-render while the browser is applying native scroll anchoring. Reasserting the target position each frame avoids the cancellation behavior that can affect a native smooth `scrollTo` call.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Hook as "Filter Hook"
    participant Router as "Client Router"
    participant List as "Filtered List"
    User->>Hook: Select or remove a facet
    Hook->>Hook: Read URL state
    Hook->>Hook: Merge and reset page
    Hook->>Router: Push serialized URL
    Router->>List: Re-render filtered results
    Hook->>List: Restore scroll when requested
```

## Filter Chip Generation

`getFilterChips(categories, tags)` converts active URL selections into records with `id`, `label`, and `type` fields.

The resolution rules are:

- Category slugs are matched against the supplied category rows.
- Subcategory slugs are searched across every category's nested subcategory list.
- Tag slugs are matched against the supplied tag rows.
- Generic filter keys are always rendered and receive labels from `getFilterLabel`.
- Pricing keys are always rendered and receive labels from `getPricingLabel`.
- Unknown category, subcategory, or tag slugs are skipped because no display label can be resolved.

Chip IDs use a stable type prefix, for example `category-networking`, `subcategory-endpoint`, `tag-security`, `filter-featured`, or `pricing-subscription`.

### Label Formatting

Generic filter labels use two explicit overrides:

- `recommended` becomes `Recommended`.
- `featured` becomes `Featured`.

Other filter keys are formatted with `formatClassification`. Pricing keys are formatted with `formatPricingModel`. Both formatters come from the shared core utility layer.

### Chip Removal

`handleFilterChipRemove` splits a chip ID at the first hyphen, reconstructs the remaining identifier, and maps the prefix to a facet removal operation. This preserves slugs that contain hyphens.

```mermaid
flowchart TD
    Chip["Chip Identifier"] --> Split["Split Type And Value"]
    Split --> Category{{"Category?"}}
    Split --> Subcategory{{"Subcategory?"}}
    Split --> Tag{{"Tag?"}}
    Split --> GenericFilter{{"Generic Filter?"}}
    Split --> Pricing{{"Pricing?"}}
    Category --> RemoveCategory["Remove Category"]
    Subcategory --> RemoveSubcategory["Remove Subcategory"]
    Tag --> RemoveTag["Remove Tag"]
    GenericFilter --> RemoveGeneric["Remove Generic Filter"]
    Pricing --> RemovePricing["Remove Pricing"]
```

## Built-In Configurations

### `vendorFilterConfig`

The vendor configuration targets `/vendors` and enables categories, subcategories, generic filters, pricing, and search. Tags are disabled.

This configuration supports a vendor directory where users may narrow results by taxonomy, classification-style filters, pricing model, and text search.

### `blogFilterConfig`

The blog configuration targets `/blog` and enables categories, tags, and search. Subcategories, generic filters, and pricing are disabled.

The blog configuration uses the shared `tags` query parameter, matching the module's cross-content convention for blog, case-study, media, and publication filtering.

## Dependency Relationships

```mermaid
flowchart TD
    Unified["Unified Filter Logic"] --> Navigation["Navigation Shim"]
    Unified --> PositiveInt["positiveInt"]
    Unified --> Scroll["scrollElementIntoView"]
    Unified --> Formatting["Filter Label Formatters"]
    Navigation --> Router["Router Push"]
    Navigation --> SearchParams["Search Parameter Reader"]
```

The module depends on shared library primitives rather than a page-specific router implementation:

- The navigation shim supplies `useRouter` and `useSearchParams`.
- `positiveInt` normalizes page values.
- `scrollElementIntoView` restores scroll position for preserved-scroll updates.
- `formatClassification` and `formatPricingModel` provide user-facing labels.

These dependencies are part of the same `@flamingo-stack/openframe-frontend-core` library and are not reimplemented in this module.

## Process Flow

```mermaid
flowchart TD
    Start["User Changes Filter"] --> Read["Read Current URL State"]
    Read --> Merge["Merge Partial Filter State"]
    Merge --> Reset{{"Explicit Page Update?"}}
    Reset -->|"No"| FirstPage["Set Page To 1"]
    Reset -->|"Yes"| KeepPage["Keep Requested Page"]
    FirstPage --> Serialize["Serialize Supported Facets"]
    KeepPage --> Serialize
    Serialize --> Navigate["Push Base Path And Query"]
    Navigate --> Pending["Expose Pending Transition"]
    Navigate --> Refresh["Refresh Filtered View"]
```

## Integration Guidance

A page integrating the module should:

1. Construct or reuse a `FilterConfig` whose `basePath` matches the page route.
2. Enable only facets that the page can actually interpret.
3. Pass category metadata to `getFilterChips` when category or subcategory chips are displayed.
4. Pass tag metadata when tag chips are displayed.
5. Use `isPending` to show loading or disabled states during route transitions.
6. Use `preserveScroll: true` for chip removal or inline list controls where the current viewport should remain stable.
7. Use `toggleFilter` for selectable controls that must avoid duplicate multi-value entries.
8. Treat `page` as explicit navigation state rather than passing it to facet helpers.

## Behavioral Invariants

The following invariants are central to maintaining consistent behavior:

- Multi-value facets use intersection semantics at the consumer's filtering boundary.
- A facet update resets pagination to page 1.
- Explicit page updates are the only exception to automatic page reset.
- Page 1 is omitted from serialized URLs.
- Unsupported facets never appear in the generated URL.
- Generic filters are represented as repeated `filter` parameters.
- Pricing and search are scalar values.
- `FilterFacet` excludes `page`, preventing accidental facet operations on pagination.
- Chip IDs retain their type prefix and preserve hyphenated values after parsing.

## Testing Considerations

Tests for pages using this module should verify both state and navigation outcomes:

- Parsing comma-separated category, subcategory, and tag values.
- Parsing repeated generic `filter` parameters.
- Falling back to page 1 for absent, invalid, or non-positive page values.
- Resetting page when a facet changes.
- Preserving an explicitly requested page.
- Omitting unsupported facets from URLs.
- Omitting `page=1` while retaining pages greater than 1.
- Toggling pricing off when its current value is selected.
- Replacing pricing when a different value is selected.
- Resolving nested subcategory chip labels.
- Ignoring chip metadata that cannot be resolved.
- Removing hyphenated slugs through chip IDs.
- Clearing all state through the configured base path.
- Restoring scroll only when `preserveScroll` is enabled.

## Maintenance Notes

When adding a new facet to `FilterState`, update the implementation deliberately:

- Add or remove it from `FilterFacet` through the intended type definition.
- Handle it in the `addFilter`, `removeFilter`, and `toggleFilter` exhaustive switches.
- Add URL parsing and serialization rules in `getCurrentFilterState` and `updateFilters`.
- Add chip generation and chip-removal behavior if the facet is user-visible.
- Extend `FilterConfig.supportedFilters` when the facet is page-configurable.
- Add coverage for pagination reset, URL encoding, and chip behavior.

The exhaustive `never` checks are a guardrail: a new facet should not compile until all facet operations have a defined behavior.

# Record Search Bar

The Record Search Bar module provides the shared presentation layer for record typeahead search across OpenFrame surfaces. It wraps the library's standard `SearchInput` and supplies a consistent record-result renderer, while leaving query state, data fetching, navigation, and selection behavior to the consuming application.

The implementation is published by the OpenFrame Frontend Core library and consumed by applications such as the data-room sidebar and onboarding-guide catalog. Its source is [`record-search-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/record-search-bar.tsx).

## Purpose and Scope

Record Search Bar is intentionally a controlled, presentation-oriented component. It standardizes the visual and interaction contract for search inputs without embedding hub-specific data-fetching assumptions.

The component is responsible for:

- Passing the current query and query-change callback to `SearchInput`.
- Displaying loading state and hook-provided search results.
- Forwarding result-selection events, including pointer modifiers.
- Applying the shared `RecordSearchResultRow` renderer by default.
- Allowing individual surfaces to customize dropdown behavior, query thresholds, debounce timing, layout classes, and result-row presentation.

The component is not responsible for:

- Calling the search API.
- Owning query state.
- Deciding how records are navigated.
- Transforming hook results into `SearchResult` objects.
- Providing hub-only context such as document navigation or RAG-table configuration.

## Architecture Overview

The module is a thin adapter between application-owned search state and the shared input and result-row primitives.

```mermaid
flowchart LR
    Consumer["Search Consumer"] -->|"controlled props"| RecordBar["Record Search Bar"]
    Consumer -->|"query state and hook result"| RecordBar
    RecordBar -->|"forwards input props"| SearchInput["SearchInput"]
    RecordBar -->|"default renderResult"| ResultRow["Record Search Result Row"]
    SearchInput -->|"query changes"| Consumer
    SearchInput -->|"selection with modifiers"| Consumer
    Consumer -->|"navigation and data fetching"| HubLogic["Hub-Side Search Logic"]
```

The component belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web applications. The data-fetching hook remains hub-side because it depends on hub-only navigation context, the RAG-table configuration registry, and the hub's new-tab decision helper.

## Component Responsibilities

### Record Search Bar

`RecordSearchBar` is the exported React component. It accepts a complete view-model-like set of props and renders one `SearchInput` instance. It does not add local state or effects.

Its default behavior is equivalent to configuring `SearchInput` with:

- The supplied `placeholder`.
- The controlled `query` value.
- `onQueryChange` as the input change handler.
- The supplied `results` collection.
- The supplied `isLoading` state.
- `onResultSelect` as the result-selection handler.
- The supplied dropdown, debounce, minimum-query, and CSS-class options.
- A result renderer that creates `RecordSearchResultRow` for every result.

### Record Search Bar Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `placeholder` | `string` | Required | Text shown when the input has no query. |
| `query` | `string` | Required | Current controlled query value. |
| `onQueryChange` | `(value: string) => void` | Required | Receives changes from the input. |
| `results` | `SearchResult[]` | Required | Hook-fetched results in the `SearchInput` result shape. |
| `isLoading` | `boolean` | Required | Indicates that result retrieval is in progress. |
| `onResultSelect` | `(result, modifiers?) => void` | Required | Handles result activation and receives keyboard or pointer modifiers. |
| `keepDropdownOpen` | `boolean` | `false` | Keeps the dropdown visible after an internal action. |
| `minQueryLength` | `number` | `2` | Minimum query length used by `SearchInput` for typeahead behavior. |
| `debounceMs` | `number` | `0` | Input debounce interval. Existing consumers debounce in the search hook instead. |
| `className` | `string` | `'w-full'` | Layout classes passed to `SearchInput`. |
| `renderResult` | `(result, isHighlighted) => ReactNode` | Standard row renderer | Optional override for custom result-row chrome. |

The `onResultSelect` modifier object can include `metaKey`, `ctrlKey`, `shiftKey`, `altKey`, and `button`. Preserving this object allows consumers to retain command-click, control-click, shift-click, alternate-click, and mouse-button semantics. Hub-side search logic can use these values to open a result in a new tab when appropriate.

## Data and Interaction Flow

The normal flow is controlled by the parent. The parent owns the query and invokes the search hook; Record Search Bar only presents the current state and forwards user actions.

```mermaid
sequenceDiagram
    participant User
    participant Consumer as Search Consumer
    participant Bar as Record Search Bar
    participant Input as SearchInput
    participant Hook as Hub Search Hook
    participant Target as Record Destination

    User->>Input: Enter search text
    Input->>Bar: onQueryChange(value)
    Bar->>Consumer: Forward value
    Consumer->>Hook: Request results for query
    Hook-->>Consumer: Results and loading state
    Consumer->>Bar: Render results and isLoading
    Bar->>Input: Pass results and state
    Input->>User: Show typeahead dropdown
    User->>Input: Select a result with optional modifiers
    Input->>Bar: onResultSelect(result, modifiers)
    Bar->>Consumer: Forward selection unchanged
    Consumer->>Target: Navigate or open a new tab
```

The flow has two important properties:

1. A query change never causes Record Search Bar to fetch by itself. The parent decides how and when to retrieve results.
2. A result selection never causes Record Search Bar to navigate by itself. The parent retains control of routing and external or new-tab behavior.

## Result Presentation

When `renderResult` is omitted, the component renders `RecordSearchResultRow` for each `SearchResult`. The standard row provides the shared record-search appearance, including the source icon, record title, and path breadcrumb.

The renderer receives both the result and an `isHighlighted` flag. The flag comes from `SearchInput` and allows the standard row, or a custom renderer, to reflect keyboard or pointer highlighting consistently.

A custom renderer should preserve the semantic meaning of a result and should use the highlight flag when it changes visual state. Custom rendering is intended for surface-specific visual treatment, not for moving search or navigation logic into the bar.

## Dropdown and Timing Behavior

### Minimum Query Length

`minQueryLength` defaults to `2`, matching the existing data-room and onboarding-guide consumers. A consumer can override it when a surface has different typeahead semantics.

### Debouncing

`debounceMs` defaults to `0`. This default reflects the current architecture: existing consumers debounce inside the hub-side search hook rather than inside the input component. A consumer that needs input-level debouncing can provide a non-zero value, but it should avoid unintentionally applying both input and hook debouncing.

### Keeping the Dropdown Open

`keepDropdownOpen` defaults to `false`. With the default, `SearchInput` controls its ordinary open and close behavior. When `keepDropdownOpen` is true, Record Search Bar passes `showDropdown` to `SearchInput`, allowing the dropdown to remain open after an internal action such as opening a result within the page.

## Dependency Relationships

```mermaid
flowchart TD
    Props["Record Search Bar Props"] --> Bar["Record Search Bar"]
    Bar --> SearchInput["SearchInput"]
    Bar --> Row["Record Search Result Row"]
    SearchInput --> SearchResult["SearchResult Shape"]
    Consumer["Application Consumer"] --> Props
    Consumer --> Fetching["Hub-Side useRecordSearch"]
    Fetching --> Props
    Consumer --> Navigation["Navigation and New-Tab Policy"]
```

### SearchInput

`SearchInput` supplies the lower-level input and dropdown behavior. Record Search Bar passes through the result collection, loading state, controlled value, callbacks, query threshold, debounce interval, and layout class.

The component imports `SearchResult` from the same shared input module. This means callers can pass hook results directly without translating them into a second bar-specific result type.

### Record Search Result Row

`RecordSearchResultRow` is the default result renderer. It keeps record search rows visually consistent wherever the bar is mounted. The bar does not interpret result fields; it delegates that presentation to the row component.

### Hub-Side Search Logic

The hub-side `useRecordSearch` hook owns data retrieval and navigation-specific decisions. It depends on hub context that the library presentation component should not require, including document navigation, the RAG-table configuration registry, and the hub's new-tab helper.

This separation keeps the shared component portable and prevents a change to the search bar from requiring hub-only context in every consuming surface.

## Usage Pattern

A consumer supplies its own query state and search-hook output. The following example illustrates the contract without assuming a specific application router or API client.

```tsx
<RecordSearchBar
  placeholder="Search records"
  query={query}
  onQueryChange={setQuery}
  results={search.results}
  isLoading={search.isLoading}
  onResultSelect={search.onResultSelect}
/>
```

A surface with custom result presentation can override only the row renderer:

```tsx
<RecordSearchBar
  placeholder="Search records"
  query={query}
  onQueryChange={setQuery}
  results={results}
  isLoading={isLoading}
  onResultSelect={onResultSelect}
  renderResult={(result, isHighlighted) => (
    <CustomResultRow result={result} highlighted={isHighlighted} />
  )}
/>
```

The examples show the public component contract. The parent remains responsible for defining `query`, obtaining `results`, and implementing `onResultSelect`.

## Lifecycle and State Ownership

Record Search Bar has no internal React state in its implementation. Its state ownership model is therefore straightforward:

| Concern | Owner |
| --- | --- |
| Current text | Consumer |
| Result retrieval | Hub-side search hook or consumer integration |
| Loading state | Consumer, based on search integration |
| Dropdown mechanics | `SearchInput` |
| Result row rendering | `RecordSearchResultRow` by default, or the consumer override |
| Record navigation | Consumer and hub-side navigation logic |
| New-tab behavior | Consumer or hub-side selection logic using modifiers |

This design reduces synchronization problems. The displayed value, result list, and loading indicator all arrive from the same parent-controlled render cycle.

## Extension Guidelines

When extending Record Search Bar:

- Preserve the controlled `query` and `onQueryChange` contract.
- Keep `SearchResult` as the result shape unless the underlying `SearchInput` contract changes.
- Forward selection modifiers so new-tab and alternate-click behavior remains available.
- Keep data fetching and hub-only context outside this component.
- Prefer adding a narrowly scoped prop over adding application-specific branching inside the bar.
- Preserve the standard `RecordSearchResultRow` default so all consumers remain visually consistent.
- Change `minQueryLength` or `debounceMs` only when the consuming surface has a documented need.

## Testing Considerations

Tests for a consumer or wrapper around Record Search Bar should verify:

- The query is rendered from the controlled `query` prop.
- Input changes call `onQueryChange` with the new value.
- Results and loading state reach the dropdown.
- The default result renderer is used when `renderResult` is absent.
- A custom `renderResult` receives the result and highlight state.
- Selection callbacks receive the original result and modifier values.
- Defaults remain `keepDropdownOpen = false`, `minQueryLength = 2`, `debounceMs = 0`, and `className = 'w-full'`.
- A consumer can keep the dropdown open after an internal action.

Because the component is a thin prop-forwarding layer, focused tests should emphasize contract preservation rather than duplicating the behavior already owned by `SearchInput` or the hub-side search hook.

## Operational Notes

- The component is marked with `'use client'`, so it must be rendered in a client-capable React boundary.
- It expects the consuming application to provide results in the shared `SearchResult` shape.
- The component does not expose or configure the search endpoint directly; endpoint and query behavior belong to the search integration.
- The source currently documents `/api/search` as the endpoint used by search consumers, but Record Search Bar itself only receives the resulting data.
- The library artifact consumed by this repository is `@flamingo-stack/openframe-frontend-core` at the pinned prerelease version recorded for the application.

## Summary

Record Search Bar is the canonical shared UI boundary for record typeahead search. It combines the reusable `SearchInput` with the standard `RecordSearchResultRow`, while deliberately keeping fetching, state, routing, and hub-specific decisions outside the component. This separation gives each application surface a small integration contract and ensures that record search remains visually and behaviorally consistent across OpenFrame.
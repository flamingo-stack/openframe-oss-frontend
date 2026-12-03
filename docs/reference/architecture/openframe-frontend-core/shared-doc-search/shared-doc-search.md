# Shared Doc Search

The Shared Doc Search module provides the reusable search experience for documentation and document-like records. It combines a debounced search hook, a result normalizer, a canonical dropdown surface, a standard result row, path formatting, and a typed action resolver.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. Its source of truth is the OpenFrame OSS Library:

- [Doc Search Bar source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/doc-search/doc-search-bar.tsx)
- [Doc Search Result Row source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/doc-search/doc-search-result-row.tsx)
- [Relative Path Formatter source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/doc-search/format-relative-path.ts)
- [Search Result Mapper source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/doc-search/map-doc-search-results.ts)
- [Search Action Resolver source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/doc-search/resolve-search-result-action.ts)
- [Document Search Hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/doc-search/use-doc-search.ts)

## Purpose and Scope

Shared Doc Search standardizes typeahead search against the `/api/docs/search` service. It is deliberately split between presentation, pure transformations, action resolution, and host-aware orchestration:

- `useDocSearch` owns query state, debouncing, request construction, response validation, result mapping, and selection execution.
- `mapDocSearchResults` converts wire-level RAG results to the `SearchInput` result shape and groups selected financial tables.
- `resolveSearchResultAction` turns a result into a small typed command: same-tab navigation, new-tab navigation, Ask AI, or no-op.
- `DocSearchBar` adapts the hook output to the shared search input.
- `DocSearchResultRow` provides consistent source icons, titles, and document breadcrumbs.
- `formatRelativePath` turns a document path into displayable parent-folder breadcrumbs.

The module does not own a search backend, document indexing, telemetry, or a router. Those concerns remain behind the configured endpoint, runtime context, and callbacks supplied by the host.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Documentation Consumer"] --> Hook["useDocSearch"]
    Hook --> Endpoint["/api/docs/search"]
    Endpoint --> Decode["Validate Response Envelope"]
    Decode --> Map["mapDocSearchResults"]
    Map --> Bar["DocSearchBar"]
    Bar --> Input["Shared SearchInput"]
    Input --> Row["DocSearchResultRow"]
    Input --> Action["resolveSearchResultAction"]
    Action --> Navigate["Navigation Executor"]
    Action --> Ask["Ask AI Event"]
    Row --> Icons["Source Icon Registry"]
    Row --> Breadcrumb["formatRelativePath"]
```

The normal data path is one-way: a consumer configures the hook, the hook fetches and maps results, and the bar renders them. Selection follows a separate command path so navigation policy is resolved consistently before execution.

## Component Responsibilities

### Document Search Hook

`useDocSearch` is the orchestration boundary. It accepts a `UseDocSearchConfig` object with the search source discriminator, the current document route prefix, optional table filters, endpoint overrides, an in-page navigation callback, and an optional content URL composer.

The hook returns:

- `query`, the controlled query string.
- `setQuery`, the query setter used by the search surface.
- `results`, normalized `SearchResult` entries.
- `isLoading`, which represents active fetching or a query waiting for the 300 millisecond debounce.
- `handleResultSelect`, the selection handler used by `DocSearchBar`.
- `keepDropdownOpen`, which remains true after a new-tab action so users can select another result.

The default endpoint is `/api/docs/search`. A host can provide `searchEndpoint`, or the hook can use `runtime.endpoints.docsSearchUrl` when a chat runtime is present. Requests include `q`, `source`, and `limit=10`; `tableIds` is included when configured.

The hook uses a two-character minimum search floor. Queries shorter than two non-whitespace characters clear results immediately. Search requests use a 300 millisecond debounce, while the visual input debounce defaults to zero in `DocSearchBar`; this keeps request timing in the hook rather than duplicating it in the input component.

### Response Validation and Cancellation

The response is treated as unknown data before it reaches the mapper. The hook requires a successful envelope with an array-valued `data` field, then extracts supported fields through `docSearchFieldsOf`. Rows without a title are discarded so malformed records cannot produce blank dropdown entries.

Each request owns a cancellation flag. Cleanup marks the request as cancelled, and all result, loading, and error-state writes are guarded against late responses. Failed requests and unsuccessful envelopes clear the dropdown rather than leaving results from an older query visible.

### Result Mapper

`mapDocSearchResults` is a pure transformation with no React, navigation, or telemetry responsibilities. It preserves the server's response order, including the position at which a grouped table first appears.

For normal records, it produces entries containing:

- An identifier derived from `sourceId`, the markdown path, or the title.
- The result title.
- A description using the title for non-markdown records and the snippet for markdown records.
- A markdown path when the source record is markdown.
- Match metadata, URL metadata, and source identity metadata.

The mapper groups only these financial tables:

- `financial-cap-table`
- `financial-kpis`
- `financial-pnl`
- `financial-balance-sheet`
- `financial-cash-flow`

A group becomes one result such as `Cap Table (12 records)`. The group carries the first row's URL and source identity and sets `metadata.isGroup` to true. Other content types remain individual results because each item can have a distinct destination.

### Search Result Action Resolver

`resolveSearchResultAction` is a pure decision function. It gives callers one typed result to switch over:

| Action | Meaning |
| --- | --- |
| `navigate-same-tab` | Open a resolved destination in the current tab. |
| `navigate-new-tab` | Open a resolved destination in a new tab. |
| `ask-ai` | Open Ask AI with a record reference when no URL is available. |
| `noop` | The result has no safe or actionable destination. |

Resolution has two meaningful stages:

1. If `metadata.url` exists, the resolver validates and resolves it through the shared record-destination path. With a runtime, it also honors the runtime's content URL composer and host-route information. Without a runtime, it applies safe URL handling and the no-runtime navigation policy.
2. If there is no URL but `metadata.sourceId` identifies a record, the resolver returns an Ask AI action containing the record type, ID, title, and a null URL.

A result with neither a usable URL nor a record reference becomes a no-op.

### Search Bar

`DocSearchBar` is a presentation adapter around the shared `SearchInput`. It accepts hook-fetched results and a selection callback rather than owning data fetching. This keeps host-specific concerns such as document-tree navigation and RAG configuration outside the reusable presentation component.

Its defaults are intentionally aligned with existing consumers:

- `minQueryLength`: `2`
- `debounceMs`: `0`
- `className`: `w-full`
- Standard result renderer: `DocSearchResultRow`

The `onResultSelect` contract preserves pointer modifiers such as Meta, Control, Shift, Alt, and mouse-button information. This allows keyboard and pointer selection to share one action path while still supporting explicit new-tab behavior.

### Search Result Row

`DocSearchResultRow` renders one dropdown item. It accepts a minimal result shape containing optional `title`, `path`, and `metadata` fields, which allows multiple search hooks to reuse the component.

The row determines its source icon from `metadata.sourceId`:

1. Parse the record reference.
2. Convert the document type to its default source table.
3. Resolve the source icon and accessible label through the shared source-icon registry.

The title uses `result.title`, falling back to `result.path`. Markdown results with a slash in their path show a second line containing the formatted parent path. Grouped results suppress that breadcrumb because a group represents a table rather than one document.

The highlighted state changes the title color but does not alter the result's action or data.

### Relative Path Formatter

`formatRelativePath` is a small pure display helper. It removes a trailing `.md` suffix, splits the path into segments, excludes the final filename when parent folders exist, replaces hyphens with spaces, capitalizes each segment, and joins the remaining segments with ` / `.

For example, the path `openframe-oss-tenant/architecture/api-controllers.md` is displayed as `Openframe oss tenant / Architecture`.

## Search And Selection Flow

```mermaid
sequenceDiagram
    participant User
    participant Bar as "DocSearchBar"
    participant Hook as "useDocSearch"
    participant API as "Docs Search Endpoint"
    participant Mapper as "Result Mapper"
    participant Resolver as "Action Resolver"
    participant Executor as "Navigation Executor"

    User->>Bar: Enter query
    Bar->>Hook: Update query
    Hook->>Hook: Wait 300 milliseconds
    Hook->>API: Request q, source, limit, optional tableIds
    API-->>Hook: Return success envelope
    Hook->>Hook: Validate and decode rows
    Hook->>Mapper: Map wire results
    Mapper-->>Hook: Return dropdown results
    Hook-->>Bar: Update results and loading state
    User->>Bar: Select result
    Bar->>Hook: Call selection handler with modifiers
    Hook->>Resolver: Resolve destination or Ask AI action
    Resolver-->>Hook: Return typed action
    Hook->>Executor: Execute same-tab or new-tab action
```

## Navigation Semantics

### Content URL Composition

A server-provided URL is not always used verbatim. When a host supplies `composeContentUrl`, either directly in the hook configuration or through `runtime.composeContentUrl`, the result is re-resolved through the same content URL seam used by catalog cards and chat entity cards.

This allows a host to map shared content into its own route structure. For example, a host can serve onboarding guides below its local help-center route while the search service continues to return a canonical content URL. Hosts that do not provide a composer use the server URL as supplied after safety checks.

### In-Page Document Swaps

When a resolved same-tab result is under `baseRoute`, the hook extracts the route-relative path and offers it to `onInPageSwap`. If the callback returns true, the host has handled the selection in place and no full navigation is executed.

If the callback is absent or returns false, the hook falls through to the shared imperative navigation executor. This permits document-tree consumers to update their current document without a full route transition while preserving normal navigation elsewhere.

### New-Tab Behavior

The resolver can request a new tab based on runtime and destination policy. A modifier or non-primary pointer click overrides that decision and forces a new-tab action. This is necessary because the dropdown row is a `div`, not a native anchor, so browser-level Meta-click and similar behavior must be implemented explicitly.

New-tab actions set `keepDropdownOpen` so users can open several results without repeating the query. A query change resets that state.

### Ask AI Behavior

Some searchable records have no direct URL. These can still be useful as AI context. When a result contains a record reference but no URL, the hook dispatches `ASK_AI_OPEN_WITH_REF_EVENT` with the source and record reference. The global Ask AI surface can then open and drill into the entity using its primary key.

## Data Contracts

### Hook Configuration

| Field | Required | Role |
| --- | --- | --- |
| `source` | Yes | Discriminator sent to the search endpoint. |
| `baseRoute` | Yes | Route prefix used for optional in-page swaps. |
| `tableIds` | No | Comma-separated table filters sent to the endpoint. |
| `onInPageSwap` | No | Handles same-tree document changes without full navigation. |
| `searchEndpoint` | No | Replaces the default search endpoint. |
| `composeContentUrl` | No | Rewrites content destinations for the host application. |

### Bar Properties

| Field | Role |
| --- | --- |
| `placeholder` | Input placeholder text. |
| `query` and `onQueryChange` | Controlled input state. |
| `results` | Normalized search results. |
| `isLoading` | Loading indicator state. |
| `onResultSelect` | Selection callback with optional pointer modifiers. |
| `showDropdown` | Optional explicit dropdown visibility. |
| `minQueryLength` and `debounceMs` | Input behavior overrides. |
| `renderResult` | Optional custom row renderer. |

### Result Metadata

The module relies on a small metadata convention:

- `url` identifies a possible destination.
- `sourceId` identifies the backing record and is parsed as a record reference.
- `matchType` records whether the match came from a title or content field.
- `isGroup` marks grouped financial-table results.

Consumers that create custom results should preserve `url` and `sourceId` when they expect standard navigation or Ask AI fallback behavior.

## Dependencies And Integration Boundaries

Shared Doc Search assembles capabilities from the frontend-core artifact rather than implementing them locally:

- `SearchInput` supplies the controlled input, dropdown behavior, loading rows, result selection, and modifier propagation.
- The document-search protocol supplies `DocSearchResult` and field decoding.
- Record-link parsing identifies document and entity references.
- Source-icon utilities provide table mappings, labels, and icons.
- Record-destination utilities align search navigation with cards, citations, and other record surfaces.
- Runtime context provides optional endpoint, content-route, and embed-mode behavior.
- Shared navigation executors perform the final same-tab or new-tab operation.
- Ask AI events provide the URL-less record fallback.

The repository consumes `@flamingo-stack/openframe-frontend-core` at the generated package preview version recorded for this application. The implementation described here is therefore library code executed by the app, not a local duplicate of the search implementation.

## Failure Handling And Edge Cases

- Queries shorter than two characters do not issue requests and clear prior results.
- Empty or whitespace-only paths format to an empty breadcrumb.
- Rows without titles are ignored during response decoding.
- Non-success envelopes clear results even when the HTTP status is successful.
- Non-OK responses and fetch failures clear results and log an error.
- Late responses cannot overwrite state after a newer request or unmount.
- Unknown source IDs result in a fallback source icon rather than a thrown render error.
- A grouped result with no retained rows is skipped defensively.
- Unsafe or unresolvable URLs produce a no-op.
- URL-less records can still produce an Ask AI action when their record reference is valid.
- Results with no URL and no record reference are intentionally inert.

## Extension Guidance

When adding a new consumer:

1. Configure `useDocSearch` with the consumer's source discriminator and base route.
2. Pass its returned values directly to `DocSearchBar`.
3. Provide `onInPageSwap` only when the consumer owns an in-page document tree.
4. Provide `composeContentUrl` when the consumer's content routes differ from canonical search URLs.
5. Preserve result metadata when adding custom transformations.
6. Use `renderResult` only when the standard source icon, title, and breadcrumb row is insufficient.

When adding a new grouped source table, update the mapper's deliberately narrow grouping set only if all records in that table share a destination. Content sources with item-specific URLs should remain individual results.

## Testing Considerations

Tests for this module should focus on pure behavior before integration behavior:

- Path formatting with markdown suffixes, hyphenated segments, root-level files, and empty input.
- Mapping order, financial grouping, group counts, metadata preservation, and non-markdown descriptions.
- Action resolution with runtime and no-runtime URLs, host routes, unsafe URLs, record-only results, and no-op results.
- Hook behavior around debounce, the two-character threshold, stale requests, malformed envelopes, table filters, in-page swaps, modifier clicks, and Ask AI dispatch.
- Row rendering for highlighted results, grouped results, missing titles, missing paths, and source-icon fallback behavior.

Pure mapper and resolver tests should not require React or a browser. Hook tests should isolate endpoint responses and navigation executors so request-state transitions can be asserted independently from routing implementation.

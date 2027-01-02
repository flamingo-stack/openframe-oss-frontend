# Security Stories View

The Security Stories View is a self-contained client-side list view for browsing security stories. It is published by the OpenFrame Frontend Core package and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The view owns the list experience: it reads filters and pagination from the URL, requests the corresponding page from a configurable endpoint, renders search and urgency controls, displays a responsive story grid, and handles loading, empty, error, and pagination states.

Implementation source: [Security Stories View in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-stories-view.tsx).

## Purpose And Scope

Security Stories View provides the collection page for checked and published security stories. Its responsibilities are deliberately broader than rendering cards:

- Synchronize search, urgency, tag, and page state with the browser URL.
- Convert URL state into the server request query.
- Support server-side filtering, counting, and pagination.
- Hydrate the first page from server-rendered data when `initialData` is provided.
- Present the shared search toolbar and story suggestions.
- Present urgency categories and their counts.
- Render the shared Security Story Grid with stable loading space.
- Provide accessible loading announcements and retry behavior.
- Offer an appropriate empty state for both unfiltered and filtered lists.

The component does not define the story-card layout or the server's filtering implementation. Those concerns are delegated to the shared story grid, shared list controls, and the configured endpoint.

## Package And Runtime Context

The component is defined in the OpenFrame OSS Library under the shared security-story components. In this application it runs as part of the web client and uses the frontend core runtime, hooks, types, utilities, and presentational components supplied by that library.

The repository consumes these relevant artifacts according to the repository ecosystem metadata:

| Artifact | Version | Role |
| --- | --- | --- |
| `@flamingo-stack/openframe-frontend-core` | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` | Supplies Security Stories View and its shared UI/runtime dependencies |
| `openframe_common` | `v0.0.77` | Repository-wide Rust common dependency; not directly referenced by this component |
| `async_nats` | `0.53.1` | Repository-wide NATS dependency; not directly referenced by this component |

## Architecture Overview

Security Stories View is an orchestration component. It does not fetch individual story details or implement story-card rendering. Instead, it coordinates URL state, data retrieval, shared controls, and the grid.

```mermaid
flowchart LR
    Browser["Browser URL"] --> View["Security Stories View"]
    View --> Params["URL State Parser"]
    Params --> Request["List Request"]
    Request --> Endpoint["Configured Story Endpoint"]
    Endpoint --> Response["Security Story List Response"]
    Response --> View
    View --> Toolbar["List Toolbar and Search"]
    View --> Urgency["Urgency Cards"]
    View --> Grid["Security Story Grid"]
    View --> Pager["Unified Pagination"]
    View --> States["Loading, Empty, and Error States"]
    Toolbar --> Browser
    Urgency --> Browser
    Pager --> Browser
```

### Component Relationships

The main component coordinates the following collaborators:

- `useSearchParams`, `usePathname`, and `useRouter` provide URL-backed state and non-scrolling route replacement.
- `useSelfFetch` requests the current page and accepts optional initial data.
- `ListToolbar` and `ListSearchBar` provide the summary, search input, tag chips, and suggestions.
- `UrgencyCards` displays urgency labels, counts, and the selected urgency.
- `SecurityStoryGrid` renders loaded stories or reserved skeleton slots.
- `LoadingRegion` announces loading and scopes the loading presentation.
- `ListEmptyState` handles no-result and no-story states.
- `LoadError` exposes retry through the fetch hook's `reload` callback.
- `UnifiedPagination` reflects the server-derived page count.
- `useChatRuntime` and `resolveContentHref` allow suggestions to resolve to the same destination used by story cards, including host-specific content URL composition.

The component also uses shared security-story types and utilities for page sizing, urgency URL values, tag encoding, URL pagination, story totals, and document identity.

## Public Interface

`SecurityStoriesView` accepts an optional props object.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `string` | `/api/stories` | GET endpoint used for list and search-suggestion requests. |
| `initialData` | `SecurityStoryListResponse` | Not set | Server-rendered first-page data. When supplied, it is passed to `useSelfFetch` to avoid an initial client round trip. |
| `itemsPerPage` | `number` | `SECURITY_STORIES_PAGE_SIZE` | Fixed slot count and `pageSize` sent to the endpoint. |
| `className` | `string` | Not set | Additional class names applied to the outer container. |

The component can also be invoked without an argument, in which case all defaults are used.

## URL State And Request Contract

The URL is the view's fetch key. Every supported query parameter is read, normalized, and folded into the request URL. Changing a control updates the URL with `router.replace` and disables automatic scrolling.

| URL parameter | Meaning | Request behavior |
| --- | --- | --- |
| `search` | Trimmed free-text search | Sent when non-empty. |
| `urgency` | Valid security-story urgency URL value | Converted through the shared urgency mapping and sent when selected. |
| `tags` | Encoded tag slugs | Decoded into slugs for display, then encoded again for the request. |
| `page` | One-based page number | Parsed as a positive integer, defaulting to `1`. |
| `pageSize` | Not read from the browser URL | Always generated from `itemsPerPage`. |

The base request has this shape:

```text
GET {endpoint}?page={currentPage}&pageSize={itemsPerPage}[&search={search}][&urgency={urgency}][&tags={encodedTags}]
```

The actual query string is generated with `URLSearchParams`, so values are encoded safely and optional parameters are omitted when they are not active.

### Filter Mutation Rules

The view centralizes URL updates in `writeParams` and `filterBy`:

1. Start with the current query parameters.
2. Remove `page` whenever a filter changes, returning the user to page one through the default page behavior.
3. Set or remove the changed filter depending on whether its value is empty.
4. Replace the current URL without scrolling.

`resetFilters` removes `page`, `search`, `urgency`, and `tags`. It is used by the filtered empty state to restore the complete story list.

## Data Flow

The server remains responsible for filtering, counts, and paging. The view transforms the response into display state without duplicating those operations in the browser.

```mermaid
flowchart TD
    Start["Read URL"] --> Normalize["Normalize Search, Urgency, Tags, and Page"]
    Normalize --> Build["Build Query String"]
    Build --> Fetch["useSelfFetch"]
    Fetch --> Loading{"Loading?"}
    Loading -->|"Yes"| Skeleton["Reserved Grid Skeletons"]
    Loading -->|"No"| Result["Read Response Data"]
    Result --> Error{"Request Error?"}
    Error -->|"Yes"| Retry["Load Error with Retry"]
    Error -->|"No"| Count["Compute Story and Page Counts"]
    Count --> Stories{"Stories Available?"}
    Stories -->|"Yes"| Render["Render Grid and Pagination"]
    Stories -->|"No"| Empty["Render Contextual Empty State"]
    Skeleton --> Render
    Retry --> Fetch
```

## Response Fields Used

The view consumes the following fields from `SecurityStoryListResponse`:

| Field | Use in the view |
| --- | --- |
| `data` | Story records supplied to `SecurityStoryGrid`. Missing data becomes an empty array. |
| `count` | Summary count and page-count calculation. |
| `urgencyCounts` | Counts shown by `UrgencyCards` and the total used to decide whether filters should appear. |
| `searchedFor` | Search correction or normalized-search messaging rendered by `SearchedFor`. |
| `tags` | Names used to label selected tag chips. Unknown slugs fall back to the slug from the URL. |

Suggestion records use the story `id`, `title`, `slug`, and `url` fields. The suggestion mapper assigns a `record://` source identifier using the security-story document type and resolves the destination through the chat runtime's content URL composer when available.

## Rendering States

### Loading

Loading is reported by `useSelfFetch`. The view renders a loading summary skeleton and passes both `loading` and `skeletonCount` to the grid. `reserveSlots={itemsPerPage}` keeps the list's vertical footprint stable while data changes. `LoadingRegion` supplies the loading label `Loading the stories` and announces transitions.

The filter controls remain available while loading when the view has enough context to show them. The search summary uses a compact text skeleton rather than an empty line.

### Loaded

When data is available, the view:

1. Calculates the displayed story array.
2. Calculates total pages from `count` and `itemsPerPage`.
3. Displays the result count in the toolbar.
4. Shows any search correction returned by the server.
5. Renders the story grid.
6. Renders pagination only when the grid contains stories and more than one page exists.

### Error

A fetch error takes precedence over the normal grid, correction, empty state, and pagination. `LoadError` displays `Failed to load the stories.` and invokes `reload` when the user retries.

### Empty

An empty state is shown only when the view is not loading, has no error, and has no stories. It distinguishes two cases:

- With a search or tag filter, it says that no story matches the current filters.
- With only an urgency selection, it says that there is nothing at that level.
- With no active filter, it says that there are no stories yet and that new stories appear after they are checked.

The clear action removes all view filters and returns to the unfiltered list.

## Filter Visibility And User Experience

The toolbar and urgency cards are shown when any of the following is true:

- The list is currently loading.
- An urgency filter is selected.
- A search or tag filter is active.
- The total story count is at least two.

This prevents a one-item list from presenting unnecessary filtering controls while preserving the controls during active filtering and loading transitions.

The selected urgency is passed back to `UrgencyCards`. Selecting an urgency writes its URL value; selecting the already available all-level option removes the urgency parameter. Search submissions write the `search` parameter, while tag-chip removal rewrites the encoded `tags` value with the selected slug removed.

## Search Suggestions And Content Destinations

`ListSearchBar` is configured as a collapsible story search field with the placeholder `Search stories`. Its suggestion endpoint uses the configured story endpoint with only the entered search words and a requested result limit.

Each suggestion is transformed into a record suggestion with:

- A source ID in the form `record://{security-story-document-type}/{id}`.
- The story title.
- A destination resolved from the story's slug and server-provided URL.
- Host composition through `runtime?.composeContentUrl` when the chat runtime provides it.

This keeps search suggestions aligned with the destination behavior of the story grid instead of inventing a separate navigation route.

## Pagination Behavior

The current page is parsed using the shared positive-integer helper and defaults to page `1` for missing or invalid values. The total page count is derived from the server's `count` and the configured `itemsPerPage`.

`UnifiedPagination` receives:

- `loading`, so it can preserve the loading presentation.
- `currentPage`, derived from the URL.
- `totalPages`, set to zero when the current response has no stories.
- `pageParam`, set to `page`.
- `reserveSpace`, so pagination does not cause avoidable layout shifts.

Because pagination is URL-backed, a page can be refreshed, shared, or reached through browser navigation without a separate client-side page store.

## Integration Guidance

### Server-Rendered First Page

A host can fetch the initial response and provide it as `initialData`. This allows the first render to use server-provided data and lets `useSelfFetch` skip the initial client request for that hydrated state.

### Custom Endpoint

Set `endpoint` when the host serves stories from a route other than `/api/stories`. The endpoint must support the query parameters emitted by the view and return the response fields consumed by the component, including the story array, total count, urgency counts, optional search correction, and tag metadata.

### Page Size

Set `itemsPerPage` when the host needs a different fixed grid size. The value controls both the server's `pageSize` parameter and the number of loading slots reserved by the grid. The endpoint and the UI should therefore agree on the selected page size.

### Host Navigation

The host should provide story records with destination information compatible with the shared content URL resolver. If a runtime URL composer is present, it is used for suggestions; otherwise, the resolver falls back to the story's supplied URL or slug-derived destination according to the shared utility's behavior.

## Operational Invariants

Maintainers should preserve these invariants when changing the component:

- The URL remains the single source of truth for filters and pagination.
- Filter changes reset the page parameter.
- Query strings are built with `URLSearchParams`, not manual concatenation of values.
- Server-side counts remain authoritative for summaries and pagination.
- Loading, loaded, filtered-empty, unfiltered-empty, and error states retain reserved layout space where the current implementation does so.
- Search suggestions navigate to the same logical story destinations as grid cards.
- Unknown tag slugs remain removable instead of disappearing when the server does not return matching tag metadata.
- Errors expose retry through the fetch hook rather than requiring a full page reload.
- The component remains self-contained and configurable through props rather than embedding application-specific endpoint paths.

## Failure Modes And Diagnostics

| Symptom | Likely area to inspect |
| --- | --- |
| The list always resets to page one | Inspect URL writes and whether another host component removes `page`. |
| Search results do not match the address bar | Compare normalized URL parameters with the endpoint's filtering contract. |
| Tag chips show slugs instead of friendly names | Check whether the response includes matching `tags` metadata. Unknown slugs intentionally use their URL spelling. |
| Suggestions open the wrong location | Inspect `composeContentUrl`, story `slug`, and story `url` values. |
| Pagination is missing | Verify that the response contains stories and that `count` is greater than `itemsPerPage`. |
| Empty state appears during a request | Inspect `isLoading`, `error`, and the loading behavior of `useSelfFetch`. |
| Layout shifts between pages | Preserve `reserveSlots`, `reserveSpace`, and the fixed `itemsPerPage` relationship. |

## Source Boundary

Security Stories View is implemented in the external OpenFrame OSS Library artifact rather than in this repository's application source. Changes to its behavior should therefore be coordinated with the library version consumed by the application. The source file linked above is the verified implementation reference for the component documented here.

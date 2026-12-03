# Release Catalog

The Release Catalog module provides the shared, client-side list surface for product releases. It is implemented by `ProductReleasesView` in the `@flamingo-stack/openframe-frontend-core` package and is consumed by applications in the OpenFrame OSS Frontend repository.

The view owns URL-driven filtering, pagination, data fetching, loading and error states, empty-state behavior, release-card composition, and navigation to release details. A host application primarily configures the releases endpoint and, when needed, the detail-route base path or card metadata builder.

**Implementation source:** [`product-releases-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/product-release/product-releases-view.tsx) in the OpenFrame OSS Library.

## Module Scope

The Release Catalog module contains three public definitions:

- `ProductReleasesView`: the rendered release-list surface and its state orchestration.
- `ProductReleasesViewProps`: host configuration for fetching, routing, pagination, filtering, and card presentation.
- `ProductReleaseCardExtras`: the subset of card properties that a custom card-props builder supplies for each release.

The module does not define the release data model or the visual release card itself. It consumes `ProductRelease` and `ProductReleaseListResponse`, renders `ProductReleaseCard`, and delegates shared behavior to library hooks and utilities.

## Architecture Overview

`ProductReleasesView` is a self-contained list controller. It reads filter state from the current URL, turns that state into an API request, fetches the corresponding page, and renders a stable list layout. Each loaded release is passed to a child `ReleaseRow`, which owns the per-row hooks required for content-link resolution and navigation.

```mermaid
flowchart TD
    Host["Host Application"] --> View["ProductReleasesView"]
    View --> Url["URL Search And Page State"]
    View --> Fetch["useSelfFetch"]
    Fetch --> Endpoint["Configured Releases Endpoint"]
    View --> Rows["ReleaseRow Items"]
    Rows --> Link["Content URL And Navigation"]
    Rows --> Card["ProductReleaseCard"]
    View --> Pagination["UnifiedPagination"]
    View --> States["Loading Empty And Error States"]
```

The implementation comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The frontend consumes a pinned package preview version, `0.0.977`, as recorded in the repository ecosystem metadata.

## Responsibilities

### List State

The view derives the following state from URL parameters:

- Search text, using `searchParamKey`, which defaults to `search`.
- Release status, using `statusParamKey`, which defaults to `release_status`.
- Current page, using `pageParamKey`, which defaults to `page`.

The page number is normalized through `positiveInt`, defaulting to page 1. The offset is calculated as follows:

```text
offset = (currentPage - 1) * itemsPerPage
```

The view preserves unrelated query parameters when changing pages or clearing filters. Navigation uses `router.replace` with scrolling disabled, so the list can update without forcing a full page navigation.

### Data Fetching

The list request is a GET request built from the configured endpoint and the active list state. The request always includes `limit` and `offset`. Search and status parameters are included only when they have active values; the status value `all` is treated as unfiltered.

With default settings, a request has the following shape:

```text
/api/releases?limit=5&offset=0&search=<term>&release_status=<status>
```

The actual query string omits inactive filters. The endpoint can be replaced with the `endpoint` prop, which allows a host application to provide its own API route while retaining the same list behavior.

`useSelfFetch` supplies the response, loading state, error state, and retry operation. When `initialData` is provided, it hydrates the first page and avoids the initial client fetch for that page. This supports server-rendered or server-prefetched catalog pages.

### Release Card Composition

Each release is rendered as a large `ProductReleaseCard`. The view supplies the core release fields:

- `title`
- `summary`
- `version`
- `size="lg"`
- Navigation anchor properties

The default `buildCardProps` function is `buildProductReleaseCardProps`. It provides rich release metadata, including type, status, author, formatted date, and changelog counts. Hosts can supply a custom builder when their product surface needs different metadata or presentation behavior.

`ProductReleaseCardExtras` deliberately excludes fields owned by the view, such as title, summary, version, size, anchor properties, click handling, and the card class name. This keeps navigation and core identity consistent while allowing card-specific metadata to vary.

## Component Interaction

The parent component owns collection-level concerns. The `ReleaseRow` child owns row-level hooks so hooks are not invoked from inside the parent component's `map` callback.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant View as ProductReleasesView
    participant Url as URL State
    participant API as Releases Endpoint
    participant Row as ReleaseRow
    participant Card as ProductReleaseCard

    Host->>View: Render with optional configuration
    View->>Url: Read search, status, and page
    View->>API: Fetch limit, offset, and active filters
    API-->>View: ProductReleaseListResponse
    View->>Row: Pass each ProductRelease
    Row->>Row: Resolve detail href and target
    Row->>Card: Render release data and anchor props
    Card-->>Host: Display release card
```

## Public Configuration

### `endpoint`

The API route used for the release list. It defaults to `/api/releases`. The view appends pagination and active filter parameters to this value.

### `initialData`

An optional `ProductReleaseListResponse` used to hydrate the first rendered page. It is useful when the host fetches the first page during server rendering or another pre-rendering phase.

### `itemsPerPage`

The page size used for both request offset calculation and the number of reserved visual list slots. It defaults to five. The value also determines the total-page calculation and the number of loading-card placeholders.

### `basePath`

The fallback detail URL prefix used when the runtime does not provide `composeContentUrl`. It defaults to `/releases`.

### `buildCardProps`

A function that maps a `ProductRelease` to `ProductReleaseCardExtras`. The default builder supplies the library's rich release metadata. Custom builders should return the required formatted date and any other card properties not owned by the view.

### Filter And Page Parameter Keys

`searchParamKey`, `statusParamKey`, and `pageParamKey` allow the view to coordinate with filter controls that write different URL parameter names. The reader and writer must use the same keys. Defaults are `search`, `release_status`, and `page` respectively.

### `className`

An optional class name applied to the outer list container.

## Request And Response Flow

```mermaid
flowchart LR
    Query["URL Query Parameters"] --> Normalize["Normalize Page And Filters"]
    Normalize --> Request["Build Limit And Offset Request"]
    Request --> Fetch["useSelfFetch"]
    Fetch --> Response["ProductReleaseListResponse"]
    Response --> Items["Release Data"]
    Response --> Count["Total Count"]
    Response --> Sync["Sync Metadata"]
    Items --> Cards["Release Cards"]
    Count --> Pages["Total Page Calculation"]
    Sync --> PageSync["Page Data Sync"]
```

The response is interpreted as follows:

- `data` becomes the release collection, defaulting to an empty array.
- `count` becomes the total item count, defaulting to zero.
- `sync` is passed to `usePageDataSync`, allowing the surrounding page to expose the endpoint's synchronization state.
- The total page count is calculated with `pageCount(totalCount, itemsPerPage)`.

## Loading Behavior

The module preserves layout stability while data is loading. It always renders `itemsPerPage` list slots. Loaded releases are visible, while missing slots render a loading `ProductReleaseCard` or remain hidden as appropriate. This prevents the list from changing height when a response arrives.

The loading state combines two sources:

1. `useSelfFetch` reports whether the request is in progress.
2. `useLoadingScope` reports whether a surrounding page-level loading scope is active.

When a loading scope is active, fetching is suspended by passing `null` to `useSelfFetch`, and the list displays its skeleton state. `LoadingRegion` announces the loading state and `LoadingItems` provides the fixed number of slots.

Pagination is always reserved at the bottom of the list. While data is loading, `UnifiedPagination` displays its loading representation. When only one page exists, the real control is hidden while its space remains reserved.

## Empty And Error States

The view distinguishes between filtered and unfiltered empty results:

- With active filters, it renders `No releases found`, explains that no releases match the filters, and offers `Reset Filters`.
- Without active filters, it renders `No releases available` and suggests checking back for product updates.

The reset action removes the search, status, and page parameters while preserving unrelated query parameters.

If the request fails, the view renders `LoadError` with the message `Failed to load releases.` The retry action calls the `reload` function returned by `useSelfFetch`.

## Navigation Model

For each release, `ReleaseRow` calls `resolveContentHref` with:

- Content type `product_release`.
- The release slug.
- The configured fallback base path.
- The release's hydrated `product_release_platforms` data.
- The release's external or canonical URL, when present.

The runtime's `composeContentUrl` can therefore produce a platform-aware detail URL. If a target platform differs from the current platform, `useEntityCardLink` supplies the appropriate target and relationship attributes.

Click handling follows the shared navigation policy:

1. Already-prevented events are left untouched.
2. Modifier, middle-button, and new-tab clicks remain browser-controlled.
3. Links targeting another platform open according to the resolved target.
4. Ordinary same-application clicks are prevented and passed to `executeNavigationImperative` so the host runtime can perform in-app navigation.

```mermaid
flowchart TD
    Click["Release Card Click"] --> Modified{{"Modifier Or Middle Click?"}}
    Modified -->|"Yes"| Browser["Use Browser Navigation"]
    Modified -->|"No"| Target{{"External Target?"}}
    Target -->|"Yes"| Browser
    Target -->|"No"| Runtime["Use Runtime Navigation"]
```

## Data And Type Dependencies

The module depends on the following shared library contracts and utilities:

- `ProductRelease` and `ProductReleaseListResponse` define release records and list responses.
- `ProductReleaseCard` renders the release presentation.
- `buildProductReleaseCardProps` supplies the default rich card metadata.
- `useSelfFetch` performs the internal fetch lifecycle.
- `useSearchParams`, `useRouter`, and `usePathname` provide URL state and replacement navigation through the embed shims.
- `useChatRuntime` exposes runtime URL composition and in-app navigation support.
- `resolveContentHref`, `useEntityCardLink`, and `executeNavigationImperative` implement content-aware navigation.
- `positiveInt` and `pageCount` normalize page state and calculate pagination.
- `LoadingRegion`, `LoadingItems`, `useLoadingScope`, `ListEmptyState`, `LoadError`, and `UnifiedPagination` provide shared state and layout primitives.
- `usePageDataSync` publishes response synchronization metadata to the surrounding page.

The shared parameter registry supplies the default search and release-status keys through `DEV_SECTION_PARAM_KEYS`. This keeps the catalog aligned with the filter chrome that writes those parameters.

## Operational Process

```mermaid
stateDiagram-v2
    [*] --> ReadingUrl
    ReadingUrl --> Requesting: Active request key
    ReadingUrl --> Hydrated: Initial data available
    Requesting --> Loaded: Successful response
    Requesting --> Failed: Fetch error
    Hydrated --> Loaded: Render hydrated page
    Loaded --> ReadingUrl: URL filter or page changes
    Failed --> Requesting: Retry selected
    Loaded --> Empty: No releases returned
    Empty --> ReadingUrl: Filters reset or URL changes
```

A filter or page change changes the fetch URL, which causes the view to request the corresponding page. Because the URL is the fetch key, search, status, and pagination changes remain shareable and browser-visible.

## Extension Guidance

Use the default configuration when the host exposes `/api/releases`, uses the standard URL parameter names, and wants the library's rich release card metadata. Override configuration when:

- The API is mounted at another route.
- The host server already fetched the first page.
- The application uses a different detail URL prefix.
- Filter controls use different query parameter names.
- The host needs tenant-specific or application-specific card metadata.

When customizing `buildCardProps`, leave release identity and navigation to `ProductReleasesView`. The view owns those values so that every card follows the same content-routing and modifier-click behavior.

## Source And Ownership

The Release Catalog implementation is maintained in the OpenFrame OSS Library and assembled into this frontend through the `@flamingo-stack/openframe-frontend-core` dependency. Changes to fetching, URL parameter handling, loading layout, card composition, or navigation should be made against the library source shown in the implementation link above, then validated by the consuming frontend applications.

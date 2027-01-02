# Product Releases View

The Product Releases View module is a client-side, self-contained list surface for product releases. It belongs to the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications such as OpenFrame OSS Frontend. The host supplies an API endpoint and may supply an internal release-detail route through the release data. The view owns URL-driven filtering, data fetching, pagination, loading states, error recovery, empty states, and release-card composition.

The implementation is provided by [`product-releases-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/product-release/product-releases-view.tsx).

## Purpose and Responsibilities

Product Releases View provides a stable releases-list experience across full-page and embedded contexts. Its main responsibilities are:

- Read search, status, and page values from the current URL.
- Convert those values into the releases API query.
- Fetch release-list data with the shared `useSelfFetch` pattern.
- Support server-rendered first-page hydration through `initialData`.
- Render a fixed number of release-card slots to prevent layout shifts.
- Delegate loaded-card presentation to `ProductReleaseCard`.
- Build same-tab or cross-origin card navigation with `useContentCardLink`.
- Show retryable errors and distinct filtered versus unfiltered empty states.
- Keep pagination visible with either a loading skeleton or a reserved row.
- Publish the API synchronization result through `usePageDataSync`.

The module is a presentation and orchestration layer. It does not define the release persistence model or the releases API itself.

## Module Boundaries

The following boundaries describe what the view owns and what its collaborators own:

| Area | Product Releases View | Collaborating Component or Type |
| --- | --- | --- |
| URL state | Reads search, status, and page parameters | `useSearchParams`, `usePathname`, and `useRouter` |
| Request construction | Creates `limit` and `offset` plus active filters | Configured `endpoint` |
| Fetch lifecycle | Starts, cancels, retries, and hydrates requests | `useSelfFetch` |
| Release data contract | Consumes list data and total count | `ProductRelease` and `ProductReleaseListResponse` |
| Card rendering | Supplies common release fields and derived extras | `ProductReleaseCard` |
| Card navigation | Derives the anchor for each release | `useContentCardLink` |
| Loading layout | Controls slot count and announcements | `LoadingRegion`, `LoadingItems`, and `ProductReleaseCard` |
| Empty states | Chooses filtered or unfiltered messaging | `ListEmptyState` |
| Pagination | Provides page links and loading/reserved layout | `UnifiedPagination` |
| Synchronization status | Reports `data.sync` and loading state | `usePageDataSync` |

## Architecture Overview

```mermaid
flowchart TD
    Host["Host Page or Embedder"] --> View["Product Releases View"]
    View --> Url["URL Search, Status, and Page State"]
    View --> Fetch["useSelfFetch"]
    Fetch --> Endpoint["Configured Releases Endpoint"]
    Fetch --> Response["Product Release List Response"]
    View --> CardProps["Card Prop Builder"]
    CardProps --> Card["Product Release Card"]
    View --> Link["useContentCardLink"]
    Link --> Card
    View --> Pager["Unified Pagination"]
    View --> Empty["List Empty State"]
    View --> Status["Page Data Sync"]
```

The view is intentionally self-contained. A host does not need to coordinate a query library, pagination state, or loading placeholders. It only needs to provide an endpoint compatible with the list response and render the component in a page that exposes the expected URL state.

## Public API

### `ProductReleasesViewProps`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `string` | `/api/releases` | GET endpoint for release-list requests. |
| `initialData` | `ProductReleaseListResponse` | Not set | Optional server-rendered data for the initial request. |
| `itemsPerPage` | `number` | `PRODUCT_RELEASES_PAGE_SIZE` | Number of release slots and the unit used for offset calculation. |
| `buildCardProps` | `(release: ProductRelease) => ProductReleaseCardExtras` | `buildProductReleaseCardProps` | Derives card metadata not supplied directly by the view. |
| `searchParamKey` | `string` | `search` | URL key used for search and the outbound search query. |
| `statusParamKey` | `string` | `release_status` | URL key used for status filtering and the outbound status query. |
| `pageParamKey` | `string` | `page` | URL key used for the current page. |
| `className` | `string` | Not set | Additional classes for the outer container. |

The component can therefore be mounted with no props:

```tsx
<ProductReleasesView />
```

A host that uses a different API route or URL registry can override only the relevant values:

```tsx
<ProductReleasesView
  endpoint="/api/catalog/releases"
  searchParamKey="q"
  statusParamKey="status"
/>
```

The custom URL keys must match the controls that write those values. The view does not maintain a second local filter state.

### `ProductReleaseCardExtras`

`ProductReleaseCardExtras` is an omission-based type. It contains the loaded release-card props except for values owned by the view:

- `title`
- `summary`
- `version`
- `size`
- `anchorProps`
- `onClick`
- `className`

This makes the card builder responsible for display metadata such as the formatted date, cover image, release type, release status, author, view count, and changelog counts, while the view remains responsible for the release identity and navigation.

## Request Construction

The view derives request state from the URL on every render:

1. `search` is read from `searchParamKey`, defaulting to an empty string.
2. `status` is read from `statusParamKey`, defaulting to `all`.
3. `currentPage` is parsed as a positive integer, defaulting to `1`.
4. `offset` is calculated as `(currentPage - 1) * itemsPerPage`.
5. `limit` is set to `itemsPerPage`.
6. Search and status parameters are included only when they are active.

A typical request has the following shape:

```text
/api/releases?limit=12&offset=12&search=security&release_status=stable
```

The exact page size depends on `itemsPerPage`. The page URL is folded into the fetch key, so changing a filter or page naturally starts a request for the corresponding result set.

```mermaid
flowchart LR
    UrlState["URL Parameters"] --> Parse["Parse Search, Status, and Page"]
    Parse --> Offset["Calculate Offset"]
    Offset --> Query["Build limit and offset Query"]
    Query --> Request["Fetch Release List"]
    Request --> Result["data, count, and sync"]
```

## Data Contract

The list response is represented by `ProductReleaseListResponse`:

```typescript
interface ProductReleaseListResponse {
  data: ProductRelease[];
  count: number;
  sync?: DataSync | null;
}
```

Each `ProductRelease` supplies the fields required to render the card and resolve its destination, including:

- `title`, `summary`, `version`, and `slug` for the primary card content and identity.
- `url` for a server-provided release destination when available.
- `release_date` for the formatted display date.
- `release_type` and `release_status` for release metadata.
- Changelog arrays used to calculate feature, fix, improvement, and breaking-change counts.
- `featured_image` and video thumbnail fields for the card cover.
- `author` for optional author metadata.
- `product_release_platforms` for platform-aware content-link resolution.
- `view_count` for the optional view-count microline.

The view does not render the complete release body. Long-form content, delivery details, roadmap information, and other detail-page concerns belong to the release-detail surface.

## Component Interaction

Each loaded release is rendered by the internal `ReleaseRow` component. Keeping this row separate is significant: `useContentCardLink` is called at the top level of `ReleaseRow`, rather than inside the parent list's `map` callback. This preserves the Rules of Hooks while still deriving a link independently for every release.

```mermaid
sequenceDiagram
    participant Browser
    participant View as Product Releases View
    participant Fetch as useSelfFetch
    participant Api as Releases Endpoint
    participant Row as Release Row
    participant Card as Product Release Card

    Browser->>View: Render with URL state
    View->>Fetch: Request endpoint and query key
    Fetch->>Api: GET release list
    Api-->>Fetch: data, count, and sync
    Fetch-->>View: Settled response
    View->>Row: Pass each ProductRelease
    Row->>Row: Resolve content-card anchor
    Row->>Card: Pass common fields and derived extras
    Card-->>Browser: Render release card
```

### Card Composition

For every release, the view supplies:

- `size="lg"`
- `title`
- `summary`
- `version`
- `anchorProps`

The default `buildProductReleaseCardProps` builder supplies rich metadata:

- A resolved cover image and video-cover indicator.
- A formatted release date.
- Validated release type and a type badge color.
- Release status.
- View count.
- A reduced author object containing name, avatar, and job title.
- Counts for features, fixes, improvements, and breaking changes.

A host may replace this builder when its presentation needs differ. The replacement must return the `ProductReleaseCardExtras` shape and should preserve `formattedDate`, because the loaded card requires it.

## Navigation Behavior

The view passes the release's `product_release_platforms` junction data, `slug`, and optional `url` to `useContentCardLink`. The link resolver can use the hydrated platform name to select the current platform's relative destination. This keeps navigation behavior consistent with other content cards and allows the card's anchor implementation to handle same-origin navigation, cross-origin destinations, and modified browser clicks.

The view itself does not attach click handlers to cards. The legacy `onClick` field remains part of the card contract for compatibility, but the view uses `anchorProps`.

## Loading and Layout Stability

Loading is controlled by two signals:

- `fetching` from `useSelfFetch`.
- `inScope` from `useLoadingScope`.

The combined `isLoading` value is true when either the request is active or the surrounding loading scope is holding the view. While loading, the view renders exactly `itemsPerPage` slots. Each slot contains either a loaded `ProductReleaseCard` or a loading card. Slots past the end of a short final page remain hidden but continue to occupy their place in the layout.

This design provides three benefits:

1. The page height remains stable while data changes.
2. Screen readers receive a `Loading releases` region announcement when appropriate.
3. A card's own skeleton remains the single source for card-level loading visuals.

Pagination follows the same principle. It is always mounted at the bottom of the list. During loading, `UnifiedPagination` renders its skeleton. For a settled single-page result, `reserveSpace` keeps the real pagination row invisible but dimensionally present.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Loaded: Response succeeds
    Loading --> Error: Request fails
    Loaded --> Loading: URL changes or reloads
    Loaded --> Empty: No releases returned
    Empty --> Loading: Filters or page change
    Error --> Loading: Retry selected
    Error --> [*]
    Empty --> [*]
```

## Empty and Error States

### Empty Results

The view distinguishes between filtered and unfiltered emptiness:

- With an active search or non-`all` status, it displays `No releases found` and a `Reset Filters` action.
- Without active filters, it displays `No releases available` and suggests checking back for updates.

Resetting filters removes the configured search, status, and page parameters, then uses `router.replace` with scrolling disabled. Other unrelated query parameters are preserved.

### Request Errors

A failed request renders `LoadError` with the message `Failed to load releases.` The retry action calls the `reload` function returned by `useSelfFetch`. Retrying clears the held URL and forces a fresh request for the same query.

An error takes precedence over the normal list rendering, while an empty state is shown only after loading has finished and no error exists.

## Server Rendering and Hydration

Hosts that can fetch the first page on the server may pass the resulting `ProductReleaseListResponse` as `initialData`. `useSelfFetch` seeds its state with that response and associates it with the request URL, so the matching client mount skips an unnecessary duplicate fetch. When the URL changes, the view fetches the new page or filter combination.

Embedders that cannot server-fetch omit `initialData`. In that mode, the view starts in a loading state and fetches after mounting.

```mermaid
flowchart TD
    Server["Server Fetches First Page"] --> Initial["initialData"]
    Initial --> Hydrate["Client Hydrates View"]
    Hydrate --> Skip["Skip Matching Initial Fetch"]
    Skip --> Interact["User Changes Filter or Page"]
    Interact --> Fetch["Fetch New URL Key"]
    Embed["Client-Only Embed"] --> Mount["Mount Without initialData"]
    Mount --> FetchInitial["Fetch on Mount"]
```

## Pagination Semantics

The view computes total pages from the response count and the configured page size. It passes the current page, total pages, and configured page parameter to `UnifiedPagination`.

Pagination behavior is URL-based rather than local-state-based:

- Page links preserve the current query string.
- The configured page parameter is updated for a new page.
- The current scroll position is restored after navigation.
- A loading state uses a pagination skeleton because the final count is not yet known.
- A single settled page hides the interactive control while reserving its row height.

The pager receives `totalPages` only when at least one release is present. During loading or an empty result, it receives zero and renders the appropriate stable layout.

## Synchronization Reporting

After each response, `data?.sync` is passed to `usePageDataSync`. While the view is loading without existing data, the second argument indicates that the sync status is still pending. This lets the surrounding page-data synchronization row communicate whether the list is current without making the list component responsible for rendering that status line.

## Operational Considerations

### Endpoint Compatibility

The configured endpoint must accept GET requests with `limit`, `offset`, and any active search or status keys. It must return JSON conforming to `ProductReleaseListResponse`. A response can omit `sync`, but the list and count fields are required for normal rendering.

### Filter-Key Coordination

The view and its filter chrome must use identical parameter names. If a search control writes `q` but the view reads `search`, the list will not reflect the control's state. Use the view's `searchParamKey`, `statusParamKey`, and `pageParamKey` overrides when integrating with an existing URL registry.

### Stable Page Size

`itemsPerPage` controls both request pagination and the number of visual slots. Changing it changes the offset calculation and the skeleton layout. It should therefore be treated as a page-level configuration rather than a value that changes during a request.

### Custom Card Builders

Custom builders should return complete extras expected by the loaded card, especially `formattedDate`. They should not attempt to replace the release title, summary, version, or navigation because those values are intentionally owned by the view.

## Typical Runtime Flow

```mermaid
flowchart TD
    Start["Render View"] --> Read["Read URL State"]
    Read --> Build["Build Request Query"]
    Build --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| Skeleton["Render Stable Skeleton Slots"]
    Scope -->|"No"| Fetch["Fetch or Use initialData"]
    Fetch --> Result{{"Response State?"}}
    Result -->|"Error"| ErrorState["Render Retryable Error"]
    Result -->|"Empty"| EmptyState["Render Filtered or Generic Empty State"]
    Result -->|"Data"| Cards["Render Release Rows"]
    Cards --> Page["Render Loaded or Reserved Pager"]
    Skeleton --> PageSkeleton["Render Pagination Skeleton"]
    PageSkeleton --> EndState["Stable Page Layout"]
    ErrorState --> EndState
    EmptyState --> EndState
    Page --> EndState
```

## Testing and Maintenance Guidance

When changing Product Releases View, verify the following behaviors:

- The default endpoint and default parameter names produce the expected request.
- Search, status, and page changes update the request URL and result set.
- Invalid or absent page values resolve to page one.
- SSR `initialData` does not cause a duplicate matching fetch.
- A retry refetches the current URL after an error.
- Loading renders the configured number of slots and a pager placeholder.
- Filtered and unfiltered empty results use different copy and actions.
- Resetting filters preserves unrelated query parameters.
- Card links are derived per row without calling hooks inside a list callback.
- Final pages keep a stable card and pagination layout.
- `sync` is forwarded to the page-data synchronization mechanism.

## Source and Ownership

Product Releases View is implemented in the OpenFrame OSS Library and consumed as part of the frontend-core artifact. The application configures the view; the library supplies the reusable behavior, card composition, loading patterns, and shared navigation conventions.

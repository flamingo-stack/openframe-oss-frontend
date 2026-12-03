# Shared Delivery

The Shared Delivery module provides the reusable delivery-task presentation and loading surface used by OpenFrame applications. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by this repository's web application.

The module has two responsibilities:

- `DeliveryLists` loads and presents two delivery-task buckets: recently completed tasks and active tasks.
- `DeliveryRow` provides the canonical single-task presentation used by both delivery lists and linked-delivery cards.

Source implementation:

- [`delivery-lists.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/delivery/delivery-lists.tsx)
- [`delivery-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/delivery/delivery-row.tsx)

## Purpose and Scope

Shared Delivery turns delivery data into a consistent, filterable, deep-linkable interface. The list surface owns data retrieval and page-level states, while the row surface owns task-level layout, badges, assignees, skeletons, and link behavior.

The module is intentionally reusable across application surfaces:

- A delivery page can render two filtered tables from `DeliveryLists`.
- A ticket or chat surface can render a delivery item with `DeliveryRow` and link back to the delivery page.
- Embedders can replace the two API endpoints and, when necessary, customize the URL parameter names.

## Architecture Overview

```mermaid
flowchart LR
    Chrome["Delivery page chrome"] -->|"writes URL filters"| Url["URL search parameters"]
    Url --> Lists["DeliveryLists"]
    Lists -->|"GET completed"| Completed["Completed endpoint"]
    Lists -->|"GET active"| Active["In-progress endpoint"]
    Completed --> Lists
    Active --> Lists
    Lists -->|"items"| Table["Delivery table"]
    Table --> Row["DeliveryRow"]
    Linked["Ticket or chat linked-delivery card"] --> Row
    Row -->|"deep link"| Url
```

`DeliveryLists` is the orchestration layer. It reads filter state from the URL, requests both buckets in parallel, combines their item arrays, and passes items to the delivery table. `DeliveryRow` is the presentation primitive shared by the table and linked-delivery surfaces.

## Core Components

### DeliveryLists

`DeliveryLists` is the client-side delivery section body. It exposes the following configuration through `DeliveryListsProps`:

| Property | Default | Purpose |
| --- | --- | --- |
| `completedApiEndpoint` | `/api/delivery/completed` | GET endpoint for recently completed tasks |
| `inProgressApiEndpoint` | `/api/delivery/in-progress` | GET endpoint for active tasks |
| `searchParamKey` | `search` | URL and outbound API key for text search |
| `taskTypeParamKey` | `task_type` | URL and outbound API key for task-type filtering |

The endpoint defaults match the hub delivery routes. An embedder may provide different endpoints, but the returned envelope must provide an optional `items` array and may provide a `sync` value. Missing `items` is treated as an empty bucket.

#### Filter Coupling

The search and task-type parameter names have a deliberate two-sided contract:

1. The page chrome writes the parameters into the URL.
2. `DeliveryLists` reads those same parameters with `useSearchParams()`.
3. The component forwards the same names to both delivery endpoints.

Therefore, a custom chrome and a custom list configuration must agree on both parameter keys. A proxy that changes the names must rewrite the outbound query string before it reaches the backend. The default configuration is zero-configuration compatible with the shared delivery registry and the hub API contract.

The task-type filter uses `all` as its unfiltered value. Empty search text and an `all` task type are omitted from the outbound query string.

#### Fetch Lifecycle

When the page is not inside a loading scope, the component requests the completed and in-progress endpoints concurrently. Each URL-filter change starts a new request pair. A cancellation guard prevents a slower earlier response from replacing results for a newer filter value.

The component maintains these page states:

- **Loading:** delivery rows render their skeleton form.
- **Loaded:** completed and active items are rendered independently.
- **Filtered empty:** `ListEmptyState` explains that no tasks match the filters and offers `Reset Filters`.
- **Unfiltered empty:** `ListEmptyState` explains that no tasks are currently available.
- **Error:** `LoadError` displays the canonical error surface and retries by reloading the page.

The component also exposes synchronization metadata through `DataSyncLine`. It prefers the completed bucket's `sync` value and falls back to the in-progress bucket's value.

#### Deep-Link Handling

`DeliveryLists` uses the shared hash-scrolling behavior with the standard sticky-header offset. This supports links shaped like `?search=<task-id>#delivery-<task-id>`, allowing a task selected from a chat or ticket surface to be filtered and then scrolled into view after its row mounts.

When filters are reset, only the configured search and task-type parameters are removed. Other query parameters are preserved, and navigation does not scroll the page.

### DeliveryRow

`DeliveryRow` is the canonical visual representation of one `DeliveryItem`. Its `DeliveryRowProps` support either a loaded item or a loading-only state:

- `item` supplies a delivery task for normal rendering.
- `loading` requests the skeleton representation when no item is available yet.
- `href` makes the complete row navigable.
- `target="_blank"` enables a hardened external link.
- `caption` adds a small contextual label, such as `LINKED DELIVERY`.
- `id` assigns the DOM target used by hash-based scrolling.
- `className` allows a consuming surface to add presentation classes.

The loaded row displays:

- The task title.
- A relative update-time subtitle, task lists, and task identifier.
- The task description, with `No description provided` as the fallback.
- A status badge using the shared status color scheme.
- A task-type badge using the shared task-type labels and colors.
- An avatar stack when assignees are available.

Relative times use coarse day, week, and month buckets. A missing or zero update timestamp is treated as `recently`, rather than as an epoch timestamp.

## Rendering and Navigation Behavior

### Responsive Layout

The row uses a stacked layout on smaller content widths and switches to a two-column layout at larger content breakpoints. On smaller screens, badges and assignees share one horizontal footer row, with the assignee stack anchored at the trailing edge. On larger screens, metadata is arranged in a right-aligned vertical column.

The same structural classes are used by the loaded row and its skeleton. This keeps loading geometry aligned with the final content and reduces layout movement during fetches.

### Internal and External Links

When `href` is provided, the component uses the package's environment-aware link shim. Internal links retain host navigation behavior, while non-Next embedders can fall back to a regular anchor. Prefetching is disabled for the internal link variant.

When `target="_blank"` is provided, the row is rendered as an external link with `rel="noopener noreferrer"`. This variant is intended for links that leave the application, such as raw task URLs.

Rows without `href` remain non-interactive containers.

### Focus and Scroll Targets

Delivery table rows use IDs in the form `delivery-<external-id>`. The row always includes a scroll margin suitable for sticky page chrome. Together with `useScrollToHash`, this provides a stable target for chat and ticket deep links.

A linked-delivery card can instead make the row itself an internal link. The destination can carry the task identifier as the delivery search parameter, allowing the destination page to filter to the task before scrolling to its row.

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Chrome as "Delivery chrome"
    participant Lists as "DeliveryLists"
    participant API as "Delivery API"
    participant Table as "Delivery table"
    participant Row as "DeliveryRow"

    User->>Chrome: Enter search or choose task type
    Chrome->>Lists: Update URL parameters
    Lists->>API: Fetch completed and active buckets
    API-->>Lists: Return items and optional sync metadata
    Lists->>Table: Provide completed and active items
    Table->>Row: Render each item
    Row-->>User: Show task details, status, type, and assignees
```

## Contracts and Integration Notes

### Delivery Bucket Envelope

Each configured bucket endpoint is expected to return an object with an optional `items` array and optional synchronization metadata. The list component only consumes those two fields; pagination and count fields may be present but are not interpreted by this component.

```typescript
interface DeliveryBucketResponse {
  items?: DeliveryItem[];
  sync?: DataSync;
}
```

The two requests must both succeed for the list to render their results. If either response is not successful, the component presents its load error state rather than partially rendering one bucket.

### Shared Types and Utilities

The module relies on shared package contracts and primitives for consistency:

- `DeliveryItem` and `DeliveryResponse` define delivery data shapes.
- `DataSync` carries mirror-source and last-read metadata.
- `TASK_TYPE_LABELS` and `TASK_TYPE_TEXT_COLORS` standardize task-type badges.
- `getStatusColorScheme` standardizes status badge colors.
- `contentFetch` provides the embed-aware content request path.
- `usePageDataSync` and `DataSyncLine` present synchronization status.
- `ListEmptyState` handles filtered and unfiltered empty states.
- `LoadError` supplies the canonical retryable error state.
- `useLoadingScope` coordinates page-level loading with row-level skeleton rendering.
- `useScrollToHash` coordinates delayed hash targets and sticky-header offsets.

These dependencies come from the `@flamingo-stack/openframe-frontend-core` artifact rather than being reimplemented in the consuming application.

## Operational Considerations

- Keep the chrome's URL parameter keys and `DeliveryLists` props synchronized.
- Preserve `search` and `task_type` when proxying the default endpoints, or rewrite them consistently at the proxy boundary.
- Return an empty `items` array, or omit `items`, for a valid empty bucket; reserve non-success responses for actual request failures.
- Include the same synchronization metadata in at least one bucket when the UI should report mirror freshness.
- Preserve delivery row IDs when changing table composition so existing hash deep links remain valid.
- Reuse `DeliveryRow` for new delivery surfaces to preserve visual parity and accessibility behavior.

## Dependency and Delivery Context

This module is part of the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The repository consumes the library from the pinned package preview URL recorded in the repository ecosystem metadata. The implementation source is maintained in the OpenFrame OSS Library repository, while this repository's application supplies the runtime host and embed configuration.

The module does not define its own backend or persistence layer. It presents delivery data supplied by configured endpoints and reports the synchronization metadata returned by those endpoints.

## Component Inventory

| Component | Responsibility | Primary consumers |
| --- | --- | --- |
| `DeliveryLists` | Fetches, filters, combines, and states delivery buckets | Delivery page sections |
| `DeliveryListsProps` | Configures endpoints and URL parameter names | Delivery page and embedders |
| `DeliveryRow` | Renders one delivery task and its navigation behavior | Delivery table and linked-delivery cards |
| `DeliveryRowProps` | Defines loaded, loading, link, focus, and caption modes | Row consumers |

## Source and Version

The documented source is from `flamingo-stack/openframe-oss-lib` at commit `7a569d782b661df3a80986fb78063b66ec1c244b`. The artifact consumed by this repository is `@flamingo-stack/openframe-frontend-core` at the pinned package preview version recorded in the repository ecosystem metadata.

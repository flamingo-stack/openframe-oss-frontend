# Delivery Lists

The Delivery Lists module renders the delivery section of the OpenFrame developer experience. It loads two independently exposed task buckets—recently completed work and active work—then presents them as a coordinated pair of tables. Search and task-type filter values come from the URL, so the section can be refreshed, bookmarked, and deep-linked without maintaining a second local filter state.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its primary implementation is [`delivery-lists.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/delivery/delivery-lists.tsx).

## Responsibilities

Delivery Lists is responsible for:

- Reading search and task-type filters from the current URL.
- Calling the completed and in-progress delivery endpoints in parallel.
- Normalizing optional bucket `items` arrays into a stable `DeliveryResponse`.
- Coordinating loading, error, filtered-empty, and populated states.
- Propagating mirror synchronization metadata to page-level status UI.
- Rendering completed and active tasks through the shared `DeliveryTable` presentation.
- Clearing delivery filters without disturbing unrelated URL parameters.
- Supporting hash-based deep links to individual delivery rows.

It does not own the search field or filter controls. Those controls are supplied by the surrounding developer-section chrome, which writes the URL parameters that Delivery Lists reads.

## Architecture Overview

Delivery Lists sits between the developer-section shell and two delivery APIs. The shell owns URL controls and synchronization context; Delivery Lists owns request orchestration and state; the shared table and row components own task presentation.

```mermaid
flowchart LR
    DevChrome["Developer Section Chrome"] -->|"Writes search and task_type"| UrlState["URL Search Parameters"]
    UrlState --> DeliveryLists["Delivery Lists"]
    DeliveryLists -->|"GET with filters"| CompletedApi["Completed Delivery Endpoint"]
    DeliveryLists -->|"GET with filters"| ActiveApi["In Progress Delivery Endpoint"]
    CompletedApi -->|"items and sync"| DeliveryLists
    ActiveApi -->|"items and sync"| DeliveryLists
    DeliveryLists --> DeliveryTable["Delivery Table"]
    DeliveryTable --> DeliveryRow["Delivery Row"]
    DeliveryLists --> SyncContext["Page Data Sync Context"]
```

## Component Contract

### DeliveryLists

`DeliveryLists` is a client component with an optional props object. When no props are supplied, it uses the OpenFrame hub defaults.

| Prop | Type | Default | Purpose |
|---|---|---|---|
| `completedApiEndpoint` | `string` | `/api/delivery/completed` | GET endpoint for recently completed tasks. |
| `inProgressApiEndpoint` | `string` | `/api/delivery/in-progress` | GET endpoint for active tasks. |
| `searchParamKey` | `string` | `search` | URL and outbound query key for free-text search. |
| `taskTypeParamKey` | `string` | `task_type` | URL and outbound query key for task type. |

The endpoint props make the component suitable for an embed or a host with a proxy. The parameter props are a coupled contract: the developer-section chrome must write the same keys that Delivery Lists reads, and the backend or proxy must accept those same keys in the outbound request.

### Parameter Registry

The default keys come from the shared developer-section parameter registry:

- `search` is the common free-text search key.
- `task_type` is the delivery-specific task-type filter key.
- The absence of either key means that filter is not applied.
- The literal value `all` is treated as the unfiltered task-type state and is omitted from API requests.

A custom host should override a parameter key only when all three participants agree: the control that writes the URL, Delivery Lists that reads it, and the delivery API or proxy that consumes it.

## Data Model

### Delivery Response

After both requests succeed, Delivery Lists stores a normalized response with two arrays:

```typescript
interface DeliveryResponse {
  completed: DeliveryItem[];
  inProgress: DeliveryItem[];
}
```

Each delivery item contains the display and navigation data needed by the shared row and related compact cards:

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Stable delivery identifier and row anchor input. |
| `title` | `string` | Task title. |
| `description` | `string` | Task description. |
| `status` | `string` | Current task status. |
| `statusColor` | `string` | ClickUp status color. |
| `taskType` | `string` | Task category, including `Request` and `Bug`. |
| `customItemId` | `number \| null` | Canonical ClickUp custom item identifier when available. |
| `assignees` | `TaskAssigneeDisplay[] \| undefined` | Optional display identities for assignee avatars. |
| `listNames` | `string[]` | ClickUp lists associated with the task. |
| `dateOpened` | `number` | Unix timestamp for task creation or opening. |
| `dateUpdated` | `number` | Unix timestamp for the latest update. |
| `dateClosed` | `number \| null` | Unix timestamp when closed, or `null` while open. |
| `clickupUrl` | `string` | External task URL. |

### Bucket Envelope

Each endpoint returns a bucket envelope. Delivery Lists reads only `items` and `sync`; other fields such as count or pagination can be present without affecting this component.

```typescript
interface DeliveryBucketResponse {
  items?: DeliveryItem[];
  sync?: DataSync;
}

interface DataSync {
  source: DataSyncSource;
  syncedAt: string | null;
}
```

An omitted `items` field is normalized to an empty array. This permits a proxy or embedder to return an empty envelope while preserving the component's ordinary empty-state behavior.

## Request And Filtering Flow

The URL is the single source of truth for active filters. Any URL change updates the derived filter values, which restarts the effect and causes both buckets to be fetched with the same query string.

```mermaid
flowchart TD
    Start["URL or Filter Change"] --> Read["Read search and task_type"]
    Read --> Build["Build URLSearchParams"]
    Build --> Completed["Request Completed Bucket"]
    Build --> Active["Request In Progress Bucket"]
    Completed --> Join["Await Both Responses"]
    Active --> Join
    Join --> Check["Check HTTP Status"]
    Check -->|"Failure"| ErrorState["Render Load Error"]
    Check -->|"Success"| Parse["Parse Bucket Envelopes"]
    Parse --> Normalize["Normalize Missing Items"]
    Normalize --> Render["Render Two Delivery Tables"]
```

The request sequence is:

1. Read `searchParamKey`; use an empty string when absent.
2. Read `taskTypeParamKey`; use `all` when absent.
3. Add the search parameter only when it is non-empty.
4. Add the task-type parameter only when it is not `all`.
5. Append the same serialized query string to both configured endpoints.
6. Fetch both endpoints concurrently with `Promise.all`.
7. Require both HTTP responses to be successful.
8. Parse both JSON envelopes concurrently.
9. Store completed items, in-progress items, and synchronization metadata.

The synchronization value is selected from the completed bucket first, then the in-progress bucket, and finally `null` if neither bucket provides one. Both buckets are expected to read from the same mirror, so one shared status line is sufficient.

## Rendering States

### Loading

Loading is controlled by two signals:

- `useLoadingScope()` indicates that the containing page is in a loading scope.
- The component's local request state indicates that its current fetch is still running.

When the loading scope is active, Delivery Lists does not start a request. When either signal is active, both table instances receive `isLoading` and render their skeleton presentation. This keeps the section consistent with page-level loading behavior.

### Populated

The component always exposes both sections:

- **Recently Completed** renders the normalized `completed` array.
- **Active Tasks** renders the normalized `inProgress` array.

A section is rendered while data is loading or whenever at least one bucket has a result. The shared table handles row rendering, separators, skeletons, and its own no-items presentation.

### Empty And Filtered Empty

When loading has finished and neither bucket has items, Delivery Lists renders the shared list empty state.

- With active search or task-type filters, it shows a filtered-empty message and a **Reset Filters** action.
- Without filters, it shows an availability message asking the user to check back later.

Resetting filters deletes only the configured search and task-type keys. It preserves unrelated query parameters and uses client-side navigation without scrolling the page.

### Error

If either endpoint returns a non-success HTTP status or the request/parsing sequence throws, the component renders the canonical load-error UI. The user-facing message is intentionally stable: `Failed to load delivery items. Please try again later.` The retry action reloads the current page.

A cancelled effect does not update error, data, loading, or synchronization state. This prevents stale requests from changing the current view after the URL has moved on.

## Concurrency And Stale Response Protection

A URL change can occur while the previous pair of requests is still pending, especially while a user is typing a search. Each effect instance owns a `cancelled` flag. Cleanup marks the prior instance as cancelled, and every state write is gated by that flag.

```mermaid
sequenceDiagram
    participant User as User
    participant Lists as Delivery Lists
    participant Api as Delivery APIs
    User->>Lists: Change URL filter
    Lists->>Api: Request pair for filter A
    User->>Lists: Change URL filter again
    Lists->>Api: Request pair for filter B
    Lists->>Lists: Cancel effect for filter A
    Api-->>Lists: Filter A response
    Lists-->>Lists: Ignore cancelled response
    Api-->>Lists: Filter B response
    Lists->>Lists: Paint filter B results
```

This is a logical cancellation guard rather than an `AbortController`: the network work may still complete, but an earlier response cannot overwrite the current UI.

## Deep-Link And Navigation Behavior

Delivery Lists calls the shared hash-scrolling hook with the loaded response and the standard sticky-header offset. Delivery rows receive an anchor derived from the delivery section and the item identifier. This supports links such as a delivery search combined with a row hash, allowing a chat card or ticket link to open the section and scroll to the matching task after the row mounts.

The component also uses the current pathname and router for filter reset. Reset navigation is performed with `scroll: false`, preserving the user's page position while removing only delivery-specific filters.

## Integration Guidance

### Default Hub Integration

The zero-configuration integration uses the following contract:

```text
Completed endpoint: /api/delivery/completed
Active endpoint:    /api/delivery/in-progress
Search parameter:   search
Task-type parameter: task_type
```

The surrounding developer-section view should use the same `search` and `task_type` keys when writing its controls.

### Proxy Or Embed Integration

When endpoints are proxied:

1. Set `completedApiEndpoint` and `inProgressApiEndpoint` to the proxy routes.
2. Keep the default parameter names if the proxy forwards the hub contract unchanged.
3. If the host uses different URL keys, pass matching `searchParamKey` and `taskTypeParamKey` values to Delivery Lists and the developer-section chrome.
4. Rewrite query names at the proxy boundary only if the upstream API expects different names.
5. Return bucket envelopes with `items` and, when available, `sync`.
6. Preserve stable item IDs so hash deep links continue to resolve.

The component does not provide pagination controls. Although an endpoint may include pagination metadata, the current rendering contract consumes the returned `items` array as the complete bucket for that request.

## Dependency Boundaries

| Boundary | Responsibility |
|---|---|
| Developer-section chrome | Writes URL search and filter parameters and provides page synchronization context. |
| `DeliveryLists` | Reads URL state, fetches both buckets, coordinates lifecycle state, and selects the shared synchronization value. |
| Delivery API or proxy | Applies query parameters and returns bucket envelopes. |
| `DeliveryTable` | Renders a table frame, loading skeleton, empty table message, and delivery rows. |
| `DeliveryRow` | Presents an individual delivery task and owns the row's deep-link target. |
| Shared loading and error UI | Keeps loading scopes, retry behavior, and visual tokens consistent across the application. |

This separation keeps Delivery Lists focused on orchestration. Presentation details should remain in the shared delivery table and row components, while endpoint and URL contracts remain explicit at the integration boundary.

## Operational Considerations

- Both endpoint requests are required for a successful combined render; one failed bucket causes the shared error state.
- Empty or omitted `items` values are safe and become empty arrays.
- The first available bucket synchronization value is displayed, with completed taking precedence.
- Filters are encoded with `URLSearchParams`, so spaces and special characters are escaped correctly.
- Search changes can trigger frequent request pairs; stale-result protection is required for correctness.
- The component logs the underlying fetch error to the console but exposes a stable, non-technical message to users.
- The retry operation reloads the full page rather than retrying only one failed bucket.

## Summary

Delivery Lists is the delivery section's data-orchestration component. It joins two independently fetched task buckets into a single URL-driven view, provides consistent loading and failure behavior, reports mirror freshness to the surrounding page, and preserves deep-link navigation to individual tasks. Its most important integration rule is parameter-key consistency: the controls, Delivery Lists, and backend or proxy must agree on the names used for search and task-type filtering.

# Logs Page

The Logs Page module provides the web application's searchable, filterable view of operational log events. It combines a paginated GraphQL-backed table with URL-persisted view state, device and organization context, date and severity filtering, log copying, quick inspection, and navigation to full log details.

The module currently contains two data-access paths:

- The primary `LogsTable` path uses Relay and the shared Logs Page presentation components from `@flamingo-stack/openframe-frontend-core`.
- The `useLogs` and `useLogFilters` hooks provide a React Query and raw GraphQL client path used by older or parallel consumers. They normalize the same backend log shape into application-facing types.

The module's source files are:

- [`logs-table.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/logs-page/components/logs-table.tsx), which owns the table shell, Relay query, URL state, pagination, refresh behavior, and drawer integration.
- [`use-logs.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/logs-page/hooks/use-logs.ts), which defines the React Query hooks and their GraphQL error handling.
- [`log.types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/logs-page/types/log.types.ts), which defines the raw log, edge, filter, and facet contracts.

## Purpose and Scope

The Logs Page is responsible for presenting event records emitted by managed tools and devices. It does not own log ingestion or persistence. Instead, it translates GraphQL responses into rows suitable for the shared feature table and preserves the user's current view in URL parameters.

The module supports these usage modes:

- **Standalone Logs Page:** owns the page header, search toolbar, refresh action, filters, and full-height table.
- **Device-scoped table:** restricts records to one device and omits the organization/source filter when appropriate.
- **Customer or organization-scoped table:** restricts records to one organization and hides the organization filter.
- **Embedded table:** renders inside a details tab or another page section without standalone page spacing or, when requested, without its own heading.

## Architecture Overview

```mermaid
flowchart LR
    URL["URL view state"] --> Table["LogsTable"]
    Table --> Deferred["Deferred query variables"]
    Deferred --> Relay["Relay GraphQL query"]
    Relay --> API["GraphQL API"]
    API --> Data["Logs and filter facets"]
    Data --> Normalize["Row normalization"]
    Normalize --> View["Shared LogsTableView"]
    View --> Drawer["Log quick-view drawer"]
    View --> Details["Log details route"]
    View --> Copy["Copy log action"]
```

`LogsTable` is the orchestration boundary. It reads URL state, constructs backend filters and sort input, defers changes while preserving the current rows, and passes the resulting data to `LogsTableView` from the shared frontend core library. The shared library supplies the visual table, drawer, badges, date header, pagination presentation, and loading primitives; the application module supplies query variables, route construction, and application-specific detail content.

## Component Responsibilities

### LogsTable

`LogsTable` is the exported forward-ref component and the public entry point for the module. Its `LogsTableRef` exposes one imperative operation:

- `refresh()` drops a later-page cursor and loads the first page, or refetches the visible first page from the network.

The component determines whether it is rendering in page, device, or organization context. It then chooses the URL parameter prefix, table placement, column behavior, and layout settings. Its `showHeader`, `embedded`, `deviceScoped`, and `organizationId` props allow the same table implementation to be reused in standalone and embedded screens.

### LogsTableContent

`LogsTableContent` places the data reader behind `StaleCursorBoundary`. If the server rejects a cursor, the boundary invokes the pager's cursor-dropping behavior and returns the table to the first page. This protects bookmarked or stale URLs from leaving the table in an unrecoverable state.

### LogsTableContentLoading and LogsTableContentReader

These components provide the loading-scope behavior. While the feature flag or an embedding page is still loading, the table renders its loading rows without issuing a data read. This keeps the loading table's column shape consistent with the loaded table.

### LogsTableContentLive

`LogsTableContentLive` performs the Relay read and converts the response into UI rows. It is responsible for:

- Reading the current page and `logFilters` facets.
- Building the shared table's device shape from flat API fields.
- Mapping severity to a shared status presentation.
- Mapping tool types to display labels and normalized badge values.
- Preserving the original API node on each row for copy and drawer fragments.
- Constructing detail URLs with the composite log identity.
- Exposing the current-page refetch function to the outer component.
- Rendering the quick-view drawer and its device card.

### useLogs and useLogFilters

`useLogs` is the React Query-based list hook. It requests twenty rows per page, follows `endCursor` for additional pages, flattens accumulated pages, and exposes query state plus pagination actions. It also resets the cached list when the caller requests a return to the first page.

`useLogFilters` separately retrieves severity, tool type, event type, and organization facets. Both hooks surface failures through destructive toast notifications and use query-specific stale times: thirty seconds for log pages and sixty seconds for filter facets.

## Data Model

The module's application-facing types are defined in `log.types.ts`.

### LogEntry

`LogEntry` extends `CopyableLogDetails`, so it includes the fields required to display and copy a log. It also includes:

- `ingestDay`, which participates in log identity and detail lookup.
- Optional user, device, hostname, nickname, and organization fields.
- A textual `summary`.
- Optional arbitrary `metadata`.
- An optional `PartialNamedDevice` representation assembled from flat backend fields.

The API can provide device and organization information as separate scalar fields. Both data paths can enrich the entry with a partial device object containing an identifier, hostname, nickname, organization identifier, and organization name.

### LogEdge

`LogEdge` wraps a `LogEntry` in the connection format used by GraphQL list responses. The Relay query reads the same connection shape directly through generated types.

### LogFilterInput

`LogFilterInput` supports the backend narrowing dimensions used by the page:

- `severities`
- `toolTypes`
- `organizationIds`
- `deviceId`
- `userId`
- Inclusive `timestampFrom` and `timestampTo` bounds

The table converts the URL date range into instant bounds before sending it to GraphQL. An organization prop takes precedence over organization IDs selected in the URL, which prevents an embedded organization view from being widened by stale page parameters.

### LogFilters

`LogFilters` contains the available tool types, event types, severities, and organization choices. The Relay table transforms organizations into the shared filter format before passing them to `LogsTableView`.

## GraphQL Query Flow

The primary table declares one Relay operation, `logsTableRelayQuery`. It requests both the current log connection and filter facets using the same backend filter:

```mermaid
sequenceDiagram
    participant User
    participant Table as "LogsTable"
    participant Relay as "Relay reader"
    participant API as "GraphQL API"
    participant View as "LogsTableView"

    User->>Table: Change search, filter, date, sort, or page
    Table->>Table: Write URL state and reset cursor when needed
    Table->>Table: Defer new variables
    Table->>Relay: Read logs and logFilters
    Relay->>API: Query logs connection and facets
    API-->>Relay: Edges, pageInfo, and filter options
    Relay-->>View: Normalized rows and facets
    View-->>User: Updated table with pending state
```

The query accepts:

- `filter`, containing device, organization, severity, tool type, and timestamp constraints.
- `first` and `after` for forward paging.
- `last` and `before` for compatibility with server-side backward paging.
- `search` for text search.
- `sort`, currently configured to sort by timestamp in ascending or descending order.

The table uses `store-and-network`, allowing existing rows to remain visible while a network result is requested. `PendingDim` visually marks the old rows as pending rather than replacing them with an empty or unrelated page.

## URL State and Pagination

The table persists view state in query parameters. On the standalone page, parameters are unprefixed. In an embedded device or customer context, the table uses the `logs` prefix so that it can coexist with other tables on the same page.

The persisted state includes:

- Search text
- Severity filters
- Tool type filters
- Organization filters
- Date range start and end
- Sort direction
- Cursor and page position
- Auto-refresh state

Changing a filter, search term, date range, or sort direction resets the cursor in the same URL write. On page two or later, the write uses history push so browser Back returns to the prior table view. Search input remains local while typing and is debounced into the URL after 300 milliseconds.

The current page size is `LOGS_PAGE_SIZE`, which is twenty rows. The Relay path uses the shared cursor pager and renders First, Previous, and Next navigation through the shared table metadata row. The React Query path follows the next cursor with `useInfiniteQuery` and exposes `fetchNextPage`.

```mermaid
flowchart TD
    Input["User changes table state"] --> Write["Debounced or queued URL write"]
    Write --> Reset["Drop cursor"]
    Reset --> Variables["Build deferred query variables"]
    Variables --> Read["Read one page"]
    Read --> PageInfo["Inspect pageInfo"]
    PageInfo --> Keep["Keep cursor for next or previous page"]
    PageInfo --> Stale["Drop cursor when server rejects it"]
```

## Filtering and Sorting

The shared table reports column filters using generic keys. `LogsTable` maps them into backend-specific fields:

- `status` becomes `severities`.
- `tool` becomes `toolTypes`.
- `source` becomes `organizationIds`.

The Log ID column is also the date and timestamp control. Its date popover updates both the inclusive timestamp range and sort direction. The backend sort field is always `TIMESTAMP`; only the direction changes.

When an organization is locked by the `organizationId` prop, the source filter is hidden and the backend receives the locked organization rather than URL-selected organizations. Device scoping is represented by `deviceId` in the backend filter and changes the table's device-column behavior.

## Row Transformation

The Relay response is transformed in two stages:

1. Flat API fields are assembled into a partial device object when a device ID, hostname, nickname, or organization value exists.
2. The API node is mapped to `UiLogEntry` fields used by the shared table.

The resulting row contains:

- A stable ID based on `toolEventId`.
- A formatted timestamp.
- A severity status with a shared visual variant.
- A normalized tool source and human-readable label.
- A device display name and organization display name, with an empty-value fallback.
- A summary, or `No summary available` when the backend has no summary.
- The original log node for details and copy operations.

The detail link preserves the composite identity fields `ingestDay`, `toolType`, `eventType`, and `timestamp` in addition to the visible log ID. This is necessary because a log's details lookup is not represented by the display ID alone.

## Quick View, Details, and Copy

Selecting a row's quick-view action opens the shared `LogDrawer`. The drawer receives:

- A status tag.
- The formatted timestamp.
- Log ID, source, and device information fields.
- `LogDrawerDetails`, which renders the detailed description with the summary as a fallback.
- A device card that can navigate to the device context and closes the drawer before navigation.

The table also supplies `LogCopyButton`. The copy action receives the original API node rather than the flattened display row, ensuring that all copyable fields remain available.

## Loading, Error, and Empty States

The module distinguishes several states:

- **Initial or scoped loading:** shared loading rows are displayed without reading a second query in the loading scope.
- **Deferred update:** existing rows remain visible and dimmed while new variables are fetched.
- **Stale cursor:** the cursor is dropped and the first page is retried.
- **Query failure:** `ContentErrorBoundary` preserves the page header and exposes Refresh as retry while hiding the search toolbar.
- **Refresh failure:** existing rows remain on screen and a destructive toast reports the Relay error.
- **Genuine empty result:** the shared empty state is rendered and the outer page hides search while the empty state is active.

The React Query hooks use a parallel error policy: failed list or facet requests remain in query state and also produce destructive toast notifications.

## Refresh Semantics

Refresh deliberately behaves differently depending on the current page:

- On a later page, it drops the cursor and reads the newest first page. It does not refetch page one under a later-page range.
- On the first page, it invokes the current-page refetch exposed by `LogsTableContentLive`.
- While a deferred request is already pending, it avoids starting another refresh request.

This behavior is available both from the page header and through `LogsTableRef`, allowing an embedding parent to refresh the table without knowing its internal query implementation.

## Integration and Dependencies

The Logs Page assembles functionality from the local application and the pinned `@flamingo-stack/openframe-frontend-core` package. The core package supplies the Logs Page view, table implementation, log drawer, tool badges, loading primitives, cursor pagination hooks, date filtering controls, and log presentation helpers. The local application supplies Relay query definitions, route construction, device-card integration, error boundaries, URL parameter policy, and details content.

The repository consumes `@flamingo-stack/openframe-frontend-core` at `0.0.977` through the package preview URL recorded in the repository ecosystem metadata. The Logs Page module does not publish a separate artifact.

## Maintenance Guidance

When changing this module:

1. Keep the Relay query's selected identity fields aligned with detail navigation and copy fragments.
2. Preserve cursor reset behavior whenever a new narrowing or sort dimension is added.
3. Add new URL parameters with the correct `logs` prefix behavior for embedded tables.
4. Keep the loading table and loaded table column configuration equivalent.
5. Update both the Relay path and React Query types if the backend log shape changes while both paths remain in use.
6. Preserve the original API node on transformed rows when a drawer, copy action, or detail fragment needs fields not shown in the table.
7. Use the existing shared presentation components rather than duplicating table, pagination, filter, or drawer behavior locally.

## Source Files

- [Logs Table](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/logs-page/components/logs-table.tsx)
- [Logs Hooks](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/logs-page/hooks/use-logs.ts)
- [Log Types](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/logs-page/types/log.types.ts)

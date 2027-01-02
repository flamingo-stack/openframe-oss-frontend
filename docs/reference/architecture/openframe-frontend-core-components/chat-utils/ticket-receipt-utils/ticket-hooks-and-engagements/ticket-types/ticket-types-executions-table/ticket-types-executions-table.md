# Ticket Types Executions Table

The Ticket Types Executions Table module provides the shared execution-history surface used by script execution pages, schedule execution pages, schedule run details, and software-action logs. It combines a reusable table, URL-backed filtering, Relay query coordination, cursor pagination where supported, client-side narrowing where required, responsive card and grid layouts, loading states, and execution-specific presentation cells.

The module is implemented primarily in `apps/web/src/app/(app)/scripts/shared/components/executions-table.tsx`. The shared initiator identity model is implemented in `initiator-identity.tsx`. The table is part of the `ticket-types` area of the frontend component tree, but it is not a ticket-only table: it is also used by scripts, schedules, and software-management views.

## Module Role

The module separates execution-list concerns from the query wiring owned by each caller. Callers supply the Relay operation and its scope, while the shared shell owns the behavior that should remain consistent across execution lists:

- Execution row normalization through `toUiExecution`.
- Search, status, device, initiator, and dispatched-date filtering.
- Sort direction and date bounds for `dispatchedAt`.
- URL persistence and debounced search input.
- Deferred query variables that keep the previous rows visible while a refetch is pending.
- Cursor pagination for script and schedule execution histories.
- Infinite scrolling for software-action logs that must narrow already-loaded rows on the client.
- Shared card-row and grid-table column definitions.
- Loading, empty, error, stale-cursor, and refresh states.
- Execution actions, including copying an execution identifier and opening details in a new tab.

The module consumes the published `@flamingo-stack/openframe-frontend-core` package, pinned in this repository through the package preview version recorded by the repository ecosystem, and uses Relay-generated execution fragments and query types from the application.

## Architecture Overview

```mermaid
flowchart LR
    ScriptTab["Script execution tab"] --> Shell["ExecutionsTabShell"]
    ScheduleTab["Schedule execution tab"] --> Shell
    RunDetails["Schedule run details"] --> Shell
    ActionLogs["Software action logs"] --> Shell
    Shell --> QueryState["URL filters and deferred query state"]
    Shell --> Paging["Cursor pager or client narrowing"]
    QueryState --> Table["ExecutionsTable"]
    Paging --> Table
    Table --> Columns["Shared execution columns"]
    Columns --> CoreCells["OpenFrame frontend core cells"]
    Columns --> Identity["Initiator identity"]
    Table --> LiveTable["LiveTable card or grid renderer"]
```

`ExecutionsTabShell` is the common entry point. It does not fetch an execution connection directly. Instead, it builds an `ExecutionsTabState` and passes that state to a caller-provided child. The caller performs the Relay read for its own scope and converts the returned edges into `UiExecution` rows before rendering `ExecutionsTable`.

## Component Responsibilities

### ExecutionsTabShell

`ExecutionsTabShell` owns presentation-independent list state and exposes it through `ExecutionsTabState` or `PagedExecutionsTabState`.

Its responsibilities are:

- Registering `search`, `status`, `machineId`, `initiatorId`, `dateFrom`, `dateTo`, and `sortDir` with `useApiParams`.
- Debouncing search input before it is written to the URL.
- Converting local calendar days into inclusive instant bounds with `dateRangeToInstantBounds`.
- Always sending an explicit sort on `dispatchedAt`, using ascending or descending direction.
- Resetting a cursor when search, filters, or date settings change.
- Selecting the card or grid table layout through the application table-layout gate.
- Keeping the search toolbar independent from the execution query so it remains responsive during loading and error states.
- Providing the mobile filter modal with the same filter state used by desktop column controls.

Paged callers pass an `ExecutionsPaging` object. The object identifies the URL prefix and the paged list configuration for script or schedule executions. Software action logs omit paging and set `clientSearch` so the typed term becomes client-side narrowing instead of a server query argument.

### ExecutionsTable

`ExecutionsTable` is the loaded table and its loading-compatible rendering contract. It receives normalized rows, facet options, active filters, date state, empty-state copy, and either paging controls or infinite-scroll controls.

The table uses `useDataTable` with sorting disabled. Server-side sorting is represented by the date filter and the query's `SortInput`, rather than by local row sorting. The table's row identifier is the execution record ID, while the visible execution identifier is a separate field.

The table supports two layouts:

- **Card rows:** compact execution cells optimized for the existing list presentation.
- **Grid rows:** one-line cells supplied through column metadata, used when the shared table feature flag and list settings enable the grid layout.

The same column declaration is used for loaded and loading states. This prevents the loading table from changing its shape after the query resolves.

### Execution Row Mapping

`UiExecution` is the presentation shape used by the table:

| Field | Purpose |
| --- | --- |
| `id` | Relay record ID and row navigation target. |
| `executionId` | Human-readable or backend execution identifier shown in the first column and copied by the row menu. |
| `status` | Raw execution status used by status cells and status facets. |
| `failureReason` | Failure explanation shown only when applicable. |
| `timestamp` | Formatted `dispatchedAt` value. |
| `machineId` | Stable device filter value. |
| `machineName` | Device label shown to the user. |
| `organization` | Customer or organization associated with the device. |
| `initiator` | Normalized dispatcher identity. |
| `scriptName` | Optional second-line context, primarily for schedule lists. |
| `source` | Execution origin, such as scheduled or AI assistant. |
| `result` | Derived output from standard output, standard error, or an execution error. |

`toUiExecution` reads the shared Relay fragment with `readInlineData`, formats the dispatched timestamp, resolves device and organization display values, normalizes the initiator, and derives the result through the shared execution helper. The optional `scriptName` is intentionally supplied by the caller because schedule and script views have different display requirements.

### Search and Facets

`narrowExecutions` performs client-side narrowing over the fields users can see or reasonably expect to search:

- Execution ID.
- Device name.
- Organization.
- Initiator name.
- Script name.
- Execution result.
- Localized status label.
- Localized failure-reason label.

An empty search term returns the original array, preserving identity for callers whose search is already handled by the server.

`useExecutionFacetOptions` maps server facets into table filter options. Status values retain backend count ordering and receive display labels from the shared status helper. Device and initiator options are label-sorted. Filter values remain machine IDs and initiator IDs even though the cells render names, ensuring that UI selections match the backend filter input.

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Shell as "ExecutionsTabShell"
    participant Query as "Caller Relay query"
    participant Table as "ExecutionsTable"
    participant Core as "Frontend core cells"

    User->>Shell: Change search, filter, date, or sort
    Shell->>Shell: Write URL state and defer query variables
    Shell->>Query: Request with filter, search, sort, and page variables
    Query-->>Shell: Return execution edges and facets
    Shell->>Table: Provide normalized rows and table state
    Table->>Core: Render status, device, result, timestamp, and source cells
    User->>Table: Open a row or action menu
    Table-->>User: Navigate, copy execution ID, or open details
```

The query transition is deliberately deferred. The previous rows remain mounted while new variables are being read, and `isPending` dims or marks those rows as stale without removing the toolbar. This avoids a full skeleton flash for ordinary filter and search changes.

## Column Model

The table declares seven logical columns:

1. **Execution:** displays the formatted dispatch timestamp and execution ID. Its header hosts the date-range and direction control.
2. **Status:** displays status and failure reason and exposes a multi-select status facet.
3. **Device:** filters by machine ID while rendering device and organization names.
4. **Executed by:** filters by initiator ID and renders avatar, person name, source badge, and optional script name.
5. **Result:** displays the derived execution output.
6. **Actions:** provides the row action menu, currently including Copy Execution ID.
7. **Open:** opens execution details in a new tab.

The execution column is the single sort authority. `DISPATCHED_AT_SORT_FIELD` keeps the calendar direction and Relay `SortInput` aligned. The default descending direction is omitted from the URL when possible, but it is still sent explicitly to the backend.

## Initiator Identity

The `Initiator` component model turns a nullable user node into a stable display object:

- `id` is the global user identifier and is empty when no initiator exists.
- `name` and `initials` come from shared execution helpers.
- `image` is resolved through the authenticated image URL helper.
- `deleted` identifies deleted or self-deleted accounts.

`InitiatorAvatar` renders a normal avatar or a deleted-user placeholder. `InitiatorName` resolves the global ID to the employee route, opens that route in a new tab when rendered inside a row, and avoids nested interactive links by using a button with `data-no-row-click`. In loading scope, both avatar and name retain their real layout while drawing skeleton content.

This behavior matters because the execution row itself navigates to execution details. The initiator's name is an intentional exception that opens the employee record without triggering row navigation.

## Pagination and Client Narrowing

The module has two paging modes.

### Cursor-Paged Execution History

Script execution tabs, schedule execution tabs, and schedule run details use `useCursorPager`. Their cursor and page variables are stored under a list-specific URL prefix. A filter, search, date, or sort change resets the cursor, preventing a cursor issued for one result set from being reused against another.

`PagedExecutionsTabRows` combines:

- Deferred filter and sort variables.
- Deferred search.
- Deferred page variables.
- `StaleCursorBoundary`, which drops an invalid cursor and returns to the first page.
- `useLoadingPagedTable`, which supplies consistent loading controls.
- First, previous, and next navigation through the table footer.
- Auto-refresh controls associated with the list prefix.

### Infinite Scroll with Client Search

Software action logs use the same table but have an API scope where the query's server-side search argument is already occupied. In that case the shell leaves `querySearch` empty and exposes the typed term as `narrowSearch`. The caller applies `narrowExecutions` to the loaded rows.

The infinite-scroll footer remains mounted even when the current narrowed page contains no visible rows but more server pages exist. This ensures that a search is evaluated across the full list rather than incorrectly stopping after the first page.

## Loading, Empty, and Error Behavior

Loading is structural, not merely a spinner:

- `LoadingSuspense` owns the query boundary.
- `useLoadingScope` causes the table to draw its real columns with placeholder rows.
- Filter funnels and the date control remain inert until facet and query data are available.
- The selected card or grid layout is resolved before the table is drawn, avoiding a layout swap after loading.
- Row actions are rendered as pending or disabled chrome during loading.

Empty-state selection distinguishes several cases:

- An unfiltered, unsearched list uses the caller's domain-specific empty copy.
- A search or active filter that returns no rows uses `No executions found` with corrective guidance.
- A client-side search with more pages still available says it is looking through remaining executions.
- A later empty cursor page preserves the table and pager so the user can return to the first page.

Execution query failures are contained by `ContentErrorBoundary` around the list rather than taking down the surrounding page. A retry uses the same deferred variables. Changing a filter, sort, or search naturally produces a new reset key.

## Interaction and Accessibility Details

The table preserves row navigation while allowing meaningful cell actions:

- Action and open controls use `data-no-row-click` and pointer-event overrides to prevent accidental row navigation.
- The initiator name opens the employee record in a new tab without nesting an anchor inside the row link.
- The execution-details control has an accessible label and is disabled while the row is loading.
- Copying the execution ID provides a success description through the shared clipboard hook.
- Filter state is available through desktop column controls and a mobile `FilterModal`.
- Empty-state messages explain whether the list has never contained executions or whether the current narrowing produced no match.

## Integration Contract for Callers

A caller integrating the module should:

1. Render `ExecutionsTabShell` around its execution content.
2. Use `paging` for a server-paged execution connection, or `clientSearch` for a list whose search must be applied locally.
3. Provide a list-specific `tableSettings` key when the list participates in the application grid-table feature.
4. Read the caller's Relay query inside the child callback supplied by the shell.
5. Convert execution fragment edges with `toUiExecution`, passing a script name only when the list needs it.
6. Build facet options with `useExecutionFacetOptions` from the query's execution-facet fragment.
7. Pass the resulting rows, filters, date state, empty copy, and paging controls to `ExecutionsTable`.
8. Apply `narrowExecutions` before rendering when the shell reports a client-side `narrowSearch`.

The shell owns URL and interaction state; the caller owns query shape and domain scope. Keeping those responsibilities separate allows new execution surfaces to reuse the table without duplicating filtering, pagination, loading, and responsive layout behavior.

## Dependencies and Runtime Context

At runtime, the module composes:

- Relay fragments and generated query types for execution fields and facets.
- `@flamingo-stack/openframe-frontend-core` table, cell, icon, hook, and loading primitives.
- Application-level date, route, URL-parameter, cursor, and error-boundary utilities.
- Script execution helpers for labels and output derivation.
- Initiator identity and employee navigation utilities.

The repository is an application and publishes the `openframe_console` Cargo artifact. Its recorded upstream dependencies include `async_nats` version `0.53.1`, `openframe_common` version `v0.0.77`, and the preview-pinned `@flamingo-stack/openframe-frontend-core` package. These dependencies provide surrounding platform and frontend primitives; the execution table itself remains an application-level composition layer.

## Source Files

- [`executions-table.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/components/executions-table.tsx)
- [`initiator-identity.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/components/initiator-identity.tsx)
- [`software-action-detail-view.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-detail/software-action-detail-view.tsx)

The source links above are implementation references only. The module does not require a separate generated sub-module document because its core responsibility is concentrated in the shared execution table and initiator identity components.
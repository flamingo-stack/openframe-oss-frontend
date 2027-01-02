# Ticket Types Log Source Labels

## Overview

The Ticket Types Log Source Labels module is the logs feature surface supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the web application in OpenFrame OSS Frontend. It defines the display model for log rows, the shared logs table and page chrome, source-label normalization, filter contracts, column sizing, and loading and empty-state behavior.

The module is intentionally presentational. The host supplies log data, facets, search and date state, pagination callbacks, navigation targets, quick-view handlers, and the action that retrieves and copies full log details. The shared components render those inputs consistently across card and grid layouts.

The implementation comes from the [OpenFrame OSS Library logs components](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs), consumed through `@flamingo-stack/openframe-frontend-core` version `0.0.1124`.

## Module Responsibilities

- Normalize the literal `null` values written by historical system-event log records.
- Provide reusable type contracts for log rows, facets, date filtering, severity presentation, and visible column identifiers.
- Render page-level Logs chrome, including refresh, search, sticky-toolbar behavior, and the narrow-layout filter trigger.
- Render log rows in card or grid layouts with status tags, tool badges, source details, descriptions, and row actions.
- Keep filtering, pagination, loading skeletons, empty states, and responsive column visibility in one shared table implementation.
- Keep widths and responsive behavior centralized so loaded rows and skeleton rows use the same geometry.

## Architecture Overview

```mermaid
flowchart TD
    Host["OpenFrame host page"] --> Page["LogsPageView"]
    Page --> Toolbar["Search and refresh toolbar"]
    Page --> Table["LogsTableView"]
    Table --> Types["Log row and filter contracts"]
    Table --> Columns["LOG_COLUMN_WIDTHS"]
    Table --> Source["logSourceLabels"]
    Table --> DataTable["Shared DataTable"]
    DataTable --> Cards["Card layout"]
    DataTable --> Grid["Grid layout"]
    Source --> Cells["Source cells"]
    Host --> Data["Rows, facets, filters, and callbacks"]
    Data --> Table
```

### Runtime Boundary

The application owns data acquisition and mutations. The library owns presentation and state translation at the component boundary:

1. The host loads `UiLogEntry` rows and optional `LogsTableFacets`.
2. The host passes applied search, filters, date range, and pagination state to `LogsTableView`.
3. `LogsTableView` converts the external filter record into TanStack-style column filters and converts updates back through `onFilterChange`.
4. The table selects card or grid rendering, creates loading rows when necessary, and decides which empty-state treatment applies.
5. Source cells call `logSourceLabels` once, ensuring system-event compatibility across every table rendering.

## Component Map

| Area | Core components | Responsibility |
| --- | --- | --- |
| Source normalization | `LogSourceLabels`, `logSourceLabels` | Converts the literal `null` device and organization values used by older records. |
| Page chrome | `LogsPageViewProps`, `LogCopyIconButtonProps`, `LogsPageView` | Provides the Logs heading, Refresh action, search field, sticky toolbar, and mobile filter trigger. |
| Table geometry | `LOG_COLUMN_WIDTHS`, `LogsTableColumnWidths` | Defines default widths and narrow-layout overrides for the logs columns. |
| Data contracts | `LogsTableDateFilter`, `LogsTableFilterOption`, `UiLogEntry`, `LogsTableFacets`, `LogsTableColumnId`, `logSeverityVariant` | Describes display-ready rows, filter choices, date state, and severity-to-tag mapping. |
| Table rendering | `LogsTableViewProps`, `LogsTableGuideButton`, `LogsTableView` | Renders columns, filters, loading rows, empty states, pagination, row actions, and the filter modal. |

For the detailed component-level contract, see [Logs Table](logs_table.md).

## Data Flow

```mermaid
sequenceDiagram
    participant Host as "Host page"
    participant View as "LogsPageView"
    participant Table as "LogsTableView"
    participant Source as "Source label mapper"
    participant Data as "Shared DataTable"

    Host->>View: rows and page controls
    View->>Table: search and table children
    Table->>Source: device name and organization
    Source-->>Table: display-safe source labels
    Table->>Data: columns, rows, filters, and loading state
    Data-->>Host: filter and pagination callbacks
    Host->>Host: fetch or refetch logs
```

## Source Label Normalization

`logSourceLabels` handles a data-quality boundary for immutable historical rows. System events may contain the string `null`, rather than an actual null value, in the device name and organization fields. The mapper applies these rules:

- A device name equal to the literal `null` becomes `System`.
- An organization equal to the literal `null` becomes `undefined`.
- All other values pass through unchanged.

The table uses this mapper in both the card source cell and the grid source cell. This prevents the historical literal from appearing in one table mode but not the other, and keeps the ingest repair localized to presentation.

## Logs Page Chrome

`LogsPageView` wraps the table or another host-provided boundary in `PageLayout`. It exposes:

- An optional page header with a Refresh action.
- A controlled `search` value and `onSearchChange` callback.
- A sticky search toolbar whose measured height is published through `useStickyToolbar`.
- A narrow-layout filter button that invokes `onOpenFilters`.
- `hideSearch`, allowing the table's onboarding or scoped empty state to remove the search control until a query can be useful.

The toolbar is outside the table. This lets the search field retain focus while the host loads another result and lets the table header pin beneath the measured toolbar rather than relying on a hard-coded offset.

`LogCopyIconButton` is a small action component for a host-owned copy operation. It changes from a copy icon to a success check when `copied` is true, supports disabled state, and has a transparent grid form that fits the table's action-cell frame.

## Logs Table Behavior

`LogsTableView` builds the following logical columns:

1. **Log ID** — formatted timestamp over the log identifier, with the date filter attached to its grid metadata.
2. **Status** — a severity tag whose options come from the API facets.
3. **Tool** — a normalized tool badge, filtered from tool-type facets.
4. **Source** — device or `System`, with the organization beneath it when available.
5. **Log Details** — a three-line truncated description.
6. **Copy** — a host-provided copy action.
7. **Quick View** — a host-provided callback.
8. **Open** — opens the host-provided log URL in a new tab.

The table disables sorting in the shared view. Date sorting and server-side result ordering remain host responsibilities; `LogsTableDateFilter` carries the selected direction and range together with its commit callback.

### Filtering

Desktop column filters and the mobile `FilterModal` use the same column metadata. The table derives filter groups from the columns so mobile options cannot drift from desktop options. The Source filter is omitted when `organizationLocked` is true. `handleColumnFiltersChange` accepts either a next filter state or an updater function and converts every value to a string array before calling `onFilterChange`.

### Loading and Pagination

A loading scope or the explicit `loading` prop puts the table into loading mode. It creates keyed placeholder `UiLogEntry` rows and draws them through the real cells, preserving the loaded table's geometry. The table supports both:

- Cursor-style paging through `metaRow`, including first, previous, and next controls.
- Infinite loading through `hasNextPage`, `isFetchingNextPage`, and `onLoadMore`.

An empty later page is not treated as a first-page empty state when a pager is present. This preserves the navigation path back to earlier results.

### Empty States

The table distinguishes onboarding, scoped, and queried emptiness:

- The standalone unfiltered first page can show the rich `No logs yet` onboarding state and an optional guide button.
- Device-scoped and organization-locked views use `No logs found`, with copy tailored to the device or customer.
- Search, filters, or a date range preserve the table header and controls, even when no rows match.
- The search toolbar can be hidden only when there is no useful query to clear.

## Responsive Layouts

The table supports `layout="cards"` and `layout="grid"`. Card columns use the classes in `LOG_COLUMN_WIDTHS`; grid metadata supplies labels, hide breakpoints, secondary-line behavior, and action-cell alignment. `columnWidths` can replace selected defaults for a narrow host without changing the shared column definitions, while `hiddenColumns` removes columns from both renderings.

The default geometry is:

- Log ID: `200px`.
- Status: `120px`.
- Tool: `240px`.
- Source: `120px`.
- Description: remaining width.
- Actions: `48px`.

The Tool, Source, and Log Details columns have responsive hide points in the grid metadata. Action buttons use the grid's bare 40-pixel form and remain outside row-click handling.

## Integration Contract

A host integrating the module should:

1. Map backend records into display-ready `UiLogEntry` values, including formatted timestamps and status labels.
2. Compute `LogsTableFacets` from the API response and provide organization options with host-owned labels.
3. Own search, date, filter, and pagination state.
4. Supply `getLogHref` when rows should navigate, `onQuickView` for an inline detail surface, and `renderCopyAction` for fetching and copying full details.
5. Pass `organizationLocked` or `deviceScoped` when the table is rendered inside a customer or device context.
6. Keep the `logs` array stable between renders when possible, as the table contract documents.

## Dependency and Ownership Notes

The module is assembled from the OpenFrame OSS Library artifact rather than defined locally in the frontend repository. Its runtime UI depends on shared library primitives such as `DataTable`, `PageLayout`, `Button`, `Input`, `FilterModal`, `ToolBadge`, `Tag`, and loading-scope utilities. The host remains responsible for API access and domain navigation.

The repository consumes these related upstream artifacts:

- `@flamingo-stack/openframe-frontend-core` from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), pinned to the package preview version recorded by the repository graph.
- `openframe_common` from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), pinned to `v0.0.77`.
- `async_nats` from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs), pinned to `0.53.1`.

The logs module itself does not publish a separate artifact or endpoint. The application publishes the `openframe_console` Cargo artifact at version `0.1.0`; these logs components run as part of the web application through the consumed frontend-core package.

## Source Files

- [log-source-labels.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/log-source-labels.ts)
- [logs-page-view.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/logs-page-view.tsx)
- [logs-table-columns.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/logs-table-columns.ts)
- [logs-table-view.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/logs-table-view.tsx)
- [types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/types.ts)

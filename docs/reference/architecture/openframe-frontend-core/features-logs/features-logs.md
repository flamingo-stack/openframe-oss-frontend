# Features Logs

The Features Logs module provides the shared presentation layer for the platform activity log experience. It is published by the OpenFrame frontend core library and consumed by this repository's web application through `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The module is intentionally host-driven: the library owns the table, drawer, filtering controls, responsive behavior, loading states, and display normalization, while the application owns data fetching, routing, query state, and the action that retrieves or copies a complete log.

## Purpose and Scope

Features Logs supports two related surfaces:

- A searchable, filterable log list with card and grid layouts.
- A detail drawer that displays the selected log, metadata, optional actions, and an optional device card.

The module does not define a backend query or persistence model. Instead, it accepts plain display data through `UiLogEntry` and receives callbacks for refresh, search, filtering, pagination, navigation, quick view, and copy operations.

For detailed component responsibilities, see [Logs Presentation](features-logs/logs-presentation/logs-presentation.md) and [Logs Model and Labels](features-logs/logs-model-and-labels/logs-model-and-labels.md). These child documents follow the Features Logs module hierarchy and keep the parent focused on system-level behavior.

## Architecture Overview

```mermaid
flowchart LR
    Host["Application Host"] --> Page["LogsPageView"]
    Page --> Table["LogsTableView"]
    Table --> Columns["Table Columns and Actions"]
    Table --> Filters["Search, Facets, Date Filter"]
    Table --> Drawer["LogDrawer"]
    Model["UiLogEntry and Filter Types"] --> Table
    Labels["Source Label Normalization"] --> Table
    Core["OpenFrame Frontend Core"] --> Page
    Core --> Table
    Core --> Drawer
```

## Component Responsibilities

| Area | Components | Responsibility |
| --- | --- | --- |
| Page chrome | `LogsPageView`, `LogCopyIconButtonProps` | Supplies the page title, refresh action, sticky search toolbar, responsive filter trigger, and copy-button contract. |
| Table interaction | `LogsTableViewProps` | Defines the table's input contract for rows, facets, filters, pagination, navigation, quick view, empty states, and layout. |
| Detail presentation | `LogDrawerProps` | Defines a right-side detail drawer with status, timestamp, information fields, actions, and an optional pinned device card. |
| Table geometry | `LOG_COLUMN_WIDTHS` | Centralizes widths for log ID, status, tool, source, description, and action columns. |
| Display normalization | `LogSourceLabels` | Converts persisted system-event sentinel values into user-facing source labels. |
| Data contracts | `LogsTableDateFilter`, `LogsTableFilterOption`, and related types | Describes row data, facets, filter choices, date range application, and supported column identifiers. |

## Data Flow

```mermaid
sequenceDiagram
    participant Host as "Application Host"
    participant Page as "Logs Page View"
    participant Table as "Logs Table View"
    participant API as "Log Data Source"
    participant Drawer as "Log Detail Drawer"

    Host->>Page: Provide search, callbacks, and table content
    Page->>Table: Render toolbar and table boundary
    Table->>Host: Report search and filter changes
    Host->>API: Fetch logs using applied state
    API-->>Host: Return rows and facets
    Host->>Table: Provide UiLogEntry rows
    Table-->>Host: Request load more or open a row
    Host->>Drawer: Provide selected log details
    Drawer-->>Host: Report close action
```

## Page And Toolbar Behavior

`LogsPageView` wraps the table in `PageLayout` and optionally renders the `Logs` heading. Its refresh action is supplied to the host through `onRefresh`; the view does not perform a request itself.

The search field is controlled by `search` and `onSearchChange`. It is placed outside the table so a table reload does not remount the field or interrupt focus. `useStickyToolbar` publishes the toolbar height through `--sticky-toolbar-h`, allowing the table header to remain directly below it. The host can suppress the toolbar with `hideSearch`, and narrow layouts can open the table's filter modal through `onOpenFilters`.

`LogCopyIconButtonProps` describes a small action button. The host supplies the copy operation and may switch the visual state to a success check with `copied`. The `grid` option selects the transparent, table-grid action treatment rather than the outlined standalone-button treatment.

## Table Behavior

`LogsTableView` builds a TanStack-style data table with the following display columns:

- **Log ID**: formatted timestamp followed by the log identifier. The date filter can be hosted in this header for card layouts.
- **Status**: a severity tag backed by `status.label` and its optional variant.
- **Tool**: a normalized tool type rendered through the shared tool badge.
- **Source**: device name followed by organization, with system-event normalization applied once through `logSourceLabels`.
- **Log Details**: a truncated, multi-line description title.
- **Actions**: copy, quick view, and open-in-new-tab actions.

Sorting is disabled at the table level. Date ordering and date ranges are controlled by `LogsTableDateFilter`, allowing the host to fetch the desired order and range. Column filters are multi-select filters whose options come from `LogsTableFacets`. The same options populate the mobile `FilterModal`, preventing desktop and mobile filter definitions from diverging.

The table supports both `cards` and `grid` layouts. `hiddenColumns` allows a host to remove columns for a narrow or specialized surface. `deviceScoped` and `organizationLocked` alter source behavior and empty-state copy; an organization-locked table does not expose an organization filter.

## Loading, Empty, And Pagination States

Loading is determined by the explicit `loading` prop or the surrounding loading scope. While loading, the table creates placeholder `UiLogEntry` rows and renders the real cells in skeleton mode. This preserves column geometry and avoids showing an empty state during a first-page request.

There are two empty-state families:

- The standalone page uses an onboarding-style `NoData` panel when there is no query and no data.
- Scoped device or organization views use the shared table empty state, with different copy for an unfiltered view and a query that produced no results.

Search text, active column filters, and an applied date range all count as a query. This keeps the table controls visible when a user needs to clear or change a filter. A later cursor page with no rows is not treated as a global empty state, so the pager remains available.

Pagination is host-owned. The table can render a supplied `metaRow` for cursor paging or controls, and otherwise uses an infinite footer driven by `hasNextPage`, `isFetchingNextPage`, and `onLoadMore`. The host also controls the page size used for loading placeholders.

## Detail Drawer Behavior

`LogDrawerProps` defines a right-side `Log Details` panel. The header contains only the title, optional status tag, and optional timestamp. The description and information fields live in the scrollable body, ensuring long log content remains reachable.

Information fields accept strings or React nodes. Empty strings, the em dash sentinel, null-like values, and false render as a consistent em dash. String values are truncated, while custom nodes are kept available for richer metadata. Children render below the information card, which supports actions such as copying the full log.

The optional `deviceCard` is outside the scroll region and pinned to the bottom of the drawer. When `docked` is true, the drawer hides its backdrop and does not dismiss on outside interaction, allowing the host to place it beside the table in a dedicated layout container.

## Source Normalization

Persisted system events may contain the literal string `null` in device and organization fields. `logSourceLabels` maps a device name of `null` to `System` and maps an organization of `null` to `undefined`. This keeps the correction in one shared rendering boundary and avoids repeating sentinel handling in every table layout.

The normalization is display-only. It does not mutate the log row or change the value sent back to the host.

## Integration Contract

A host integrating Features Logs should:

1. Convert API records into stable `UiLogEntry` rows with already-formatted timestamps and status labels.
2. Keep the `logs` array stable between renders where possible, because the table derives columns and row state from it.
3. Fetch new data when search, filter, or date callbacks fire, then provide updated rows and facets.
4. Supply `getLogHref` when rows should navigate, and use `onQuickView` when a lightweight detail action is available.
5. Implement `renderCopyAction` with the host's authenticated full-log retrieval and clipboard behavior.
6. Preserve `onHideSearchChange` behavior if the surrounding page needs to collapse or remove the search toolbar for empty states.

## Dependencies

The module assembles shared primitives from `@flamingo-stack/openframe-frontend-core`, including page layout, buttons, inputs, tags, tool badges, data tables, loading scopes, filter modals, date filtering, truncation, navigation drawers, and table pagination. The source implementation is in the OpenFrame OSS Library:

- [Log Drawer](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-drawer.tsx)
- [Log Source Labels](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-source-labels.ts)
- [Logs Page View](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-page-view.tsx)
- [Logs Table Columns](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-columns.ts)
- [Logs Table View](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-view.tsx)
- [Logs Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/types.ts)

## Operational Considerations

- **Data ownership:** fetching, authorization, full-log retrieval, and route construction remain in the application host.
- **Rendering ownership:** layout, responsive visibility, loading skeletons, empty-state selection, and source normalization remain in the shared module.
- **Accessibility:** action buttons expose explicit labels, and the drawer keeps its description associated with the dialog while rendering it inside the scroll region.
- **Compatibility:** source links above point to the exact library revision represented by the consumed artifact snapshot.

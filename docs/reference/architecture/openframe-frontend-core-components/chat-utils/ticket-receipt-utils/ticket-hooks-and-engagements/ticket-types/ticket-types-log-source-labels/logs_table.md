# Logs Table

The Logs Table module is a reusable React presentation layer for browsing platform activity and audit logs. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is run by this repository's web application. The module combines page chrome, a responsive data table, typed log display data, column filtering, date filtering, pagination or infinite loading, loading skeletons, empty states, row actions, and source-label normalization.

The module does not fetch logs or own the canonical search, filter, date, or pagination state. A host supplies those responsibilities through `LogsTableViewProps` and composes `LogsPageView` around the table when page-level chrome is required.

## Module Boundaries

Logs Table is located under the log-source-labels feature area of the shared frontend component library. The provided implementation is distributed across five source files:

| Responsibility | Library Source |
|---|---|
| Source-label normalization | [`log-source-labels.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/log-source-labels.ts) |
| Page header, search toolbar, and copy button | [`logs-page-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/logs-page-view.tsx) |
| Shared column widths | [`logs-table-columns.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/logs-table-columns.ts) |
| Table rendering and interaction orchestration | [`logs-table-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/logs-table-view.tsx) |
| Display contracts and severity mapping | [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/logs/types.ts) |

The module is a consumer of the shared data-table, filter-modal, loading-scope, tool-badge, tag, layout, and utility primitives in the same frontend-core artifact. Those primitives provide the rendering mechanics; the host remains responsible for obtaining and transforming log records.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["Host Application"] --> PageView["Logs Page View"]
    HostApp --> TableView["Logs Table View"]
    HostApp --> Types["Typed Log Contracts"]
    PageView --> SearchToolbar["Search Toolbar"]
    PageView --> TableView
    TableView --> Columns["Column Definitions"]
    TableView --> DataTable["Shared Data Table"]
    TableView --> FilterModal["Mobile Filter Modal"]
    Columns --> SourceLabels["Source Label Normalization"]
    Columns --> ToolBadge["Tool Badge"]
    Columns --> RowActions["Copy, Quick View, and Open Actions"]
    TableView --> EmptyStates["Loading and Empty States"]
```

### Responsibilities by Layer

- **Host application:** Loads log pages, applies search, owns selected filters and date range, supplies facets, performs copy requests, and handles quick-view or detail navigation.
- **Logs Page View:** Provides the `Logs` page title, optional refresh action, sticky search toolbar, narrow-layout filter trigger, and the reusable copy icon button.
- **Logs Table View:** Builds the TanStack-style column definitions, maps controlled filters into table state, renders rows, chooses responsive layouts, and coordinates empty, loading, pagination, and filter-modal behavior.
- **Log Contracts:** Define the normalized display shape expected by the table and the filter/date contracts exchanged with the host.
- **Shared UI primitives:** Render the actual table, tags, tool badges, buttons, text truncation, loading scope, modal, and pagination controls.

## Data Model

### UI Log Entry

The table consumes display-ready `UiLogEntry` records rather than raw API responses. A host should normalize timestamps, status labels, source tool types, device information, and descriptions before passing rows to `LogsTableView`.

| Field | Type | Purpose |
|---|---|---|
| `id` | `string` | Stable row identity used by the table. |
| `logId` | `string` | Human-readable log identifier. |
| `timestamp` | `string` | Already formatted timestamp shown above the log identifier. |
| `status` | `{ label, variant? }` | Severity text and optional tag color. |
| `source` | `{ name, toolType, icon? }` | Source metadata and originating tool type. |
| `device` | `{ name, organization? }` | Device and customer or organization labels. |
| `description` | `{ title, details? }` | Display title and optional additional details. |

The `source` object carries tool information, while the visible Source column is derived from `device`. This distinction allows the Tool and Source columns to remain independently filterable and displayable.

### Facets and Filters

`LogsTableFacets` contains the values reported by the API for severity and tool type, plus ready-made organization options. The table converts these values into column-header filter options and reuses the same options in the mobile `FilterModal`.

`filters` is controlled state represented as a record of column identifiers to selected string values. The table converts it to column-filter state for the data-table primitive and converts updates back before calling `onFilterChange`.

Supported filterable columns are:

- `status`, populated from `facets.severities`.
- `tool`, populated from `facets.toolTypes` and formatted with `toToolLabel`.
- `source`, populated from `facets.organizations` unless `organizationLocked` is enabled.

The `LogsTableDateFilter` contract carries ascending or descending date order, a date range, and an `onApply` callback. A selected date range counts as an active query, even when no rows match, so the table header remains available for changing the range.

## Rendering And Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Page as Logs Page View
    participant Table as Logs Table View
    participant Data as Shared Data Table
    participant User as User

    Host->>Page: Provide search state and refresh callback
    Page->>Table: Render table as children
    Host->>Table: Provide logs, facets, filters, and paging state
    Table->>Table: Build columns and controlled filter state
    Table->>Data: Render rows, headers, skeletons, and footer
    User->>Page: Enter search text or open filters
    Page->>Host: Report search change or filter open
    User->>Data: Select a column filter or row action
    Data->>Table: Emit filter update or action event
    Table->>Host: Report filters, quick view, copy, or load more
    Host->>Table: Provide refreshed rows and loading state
```

The table is intentionally controlled at the integration boundary. It can render a new result while preserving the search field's focus because the search toolbar is outside the table body and the host retains the search value.

## Page View

`LogsPageView` supplies the page-level frame around the table:

- Uses `PageLayout` with the title `Logs`.
- Adds an optional `Refresh` action when `onRefresh` is provided.
- Renders a sticky search input with the placeholder `Search for Logs` unless `hideSearch` is true.
- Calls `onSearchChange` for each search input change.
- Exposes a compact filter button through `onOpenFilters` on narrow layouts.
- Uses `useStickyToolbar` to publish the toolbar height so the table header can pin directly below it.
- Accepts `showHeader={false}` for hosts that already provide their own section heading.

The `LogCopyIconButton` is a small controlled action button. It shows a copy icon normally and a success check when `copied` is true. The host supplies the click handler because retrieving the full log is outside the shared presentation component. The `grid` option switches the button to the table grid's transparent action-cell style.

## Table Columns

The table defines the following columns. Column visibility and width can be customized without changing the core column definitions.

| Column | Display | Behavior |
|---|---|---|
| Log ID | Formatted timestamp and log identifier | Can use a host-provided card header and carries date-filter metadata for grid layouts. |
| Status | Severity tag | Multi-select filtering from `facets.severities`. |
| Tool | Tool badge | Normalizes unknown tool types and formats filter labels. Hidden at medium breakpoints in the card layout. |
| Source | Device over organization | Maps the literal `null` system-event value to `System`; organization filtering can be disabled. |
| Log Details | Up to three lines of truncated text | Expands into remaining width and is hidden at large breakpoints in the card layout. |
| Copy | Host-rendered copy control | The table provides the action cell frame through `renderCopyAction`. |
| Quick View | Eye button | Calls `onQuickView` with the row. |
| Open | New-tab button | Uses `getLogHref` and `openInNewTab`; hidden below medium width in the card layout. |

Sorting is disabled in the table itself. Date sorting and date-range selection are represented by `LogsTableDateFilter`, allowing the host to request the appropriate ordered result set.

## Column Widths And Responsive Layout

`LOG_COLUMN_WIDTHS` centralizes default width classes:

- Log ID: `200px`.
- Status: `120px`.
- Tool: `240px`.
- Source: `120px`.
- Log Details: flexible remaining width.
- Actions: a fixed, non-shrinking icon-button width.

`columnWidths` can replace individual widths for a narrow or embedded rendering. `hiddenColumns` removes selected columns entirely. The `layout` option, inherited from the feature-table layout contract, supports the default cards presentation and a grid presentation. Grid cells use compact one-line or two-line renderers, while the card layout uses the more spacious row cells and breakpoint visibility rules.

```mermaid
flowchart LR
    LogRecord["Normalized Log Record"] --> LogId["Log ID and Timestamp"]
    LogRecord --> Status["Status Tag"]
    LogRecord --> Tool["Tool Badge"]
    LogRecord --> Source["Device and Organization"]
    LogRecord --> Details["Truncated Log Details"]
    LogRecord --> Actions["Copy, Quick View, and Open"]
    Widths["Default or Override Widths"] --> LogId
    Widths --> Status
    Widths --> Tool
    Widths --> Source
    Widths --> Details
    Visibility["Hidden Columns and Breakpoints"] --> Tool
    Visibility --> Source
    Visibility --> Details
    Visibility --> Actions
```

## Source Label Normalization

System audit events can contain the literal string `null` in device and organization fields. This is not the JavaScript `null` value, and existing immutable rows may retain the literal after ingest is corrected. `logSourceLabels` provides one normalization point for every Source rendering:

- A device name equal to the literal `null` becomes `System`.
- An organization equal to the literal `null` becomes `undefined`.
- Other values pass through unchanged.

Both the card Source cell and grid Source cell call this helper, ensuring consistent display across layouts. A system event therefore has a visible `System` source and no misleading organization label.

## Loading Behavior

Loading is true when either the local `loading` prop or the shared `useLoadingScope` reports loading. During loading:

1. The table retains a page-sized array of placeholder `UiLogEntry` records.
2. The real column renderers draw their loading forms through the shared table and loading primitives.
3. The empty state is suppressed.
4. Row actions are inert and disabled through `useLoadingScope`.
5. The footer can draw skeleton rows for another page when infinite loading is active.

The placeholder records preserve row identity and the shape of every visible cell, preventing layout shifts between loading and loaded states.

## Empty-State Rules

The module distinguishes onboarding emptiness from a query that returned no matches:

- **Standalone, no query:** Shows `No logs yet` with an explanation and onboarding actions for activity tracking, filtering, and investigation. A host can replace this rendering with `renderEmptyState` and can add a guide button.
- **Scoped device or organization, no query:** Keeps a unified table empty state and uses a device-specific or customer-specific message.
- **Any active query:** Keeps the table chrome and controls visible so users can clear or adjust search, filters, or date range.
- **Later paginated page with no rows:** Does not switch to `No logs yet`; the pager remains available so the user can navigate back.

The search toolbar is hidden only when the appropriate no-query empty state is shown. It remains visible for empty search or filter results so the query can be changed.

## Pagination And Refresh Integration

The table supports two result-loading strategies:

### Cursor Or Page-Based Pagination

A host can pass a `metaRow` containing pager controls. The table renders the page range and pager above the rows, and suppresses the infinite footer. The host is responsible for requesting the selected page and retaining the pager state.

### Infinite Loading

When no paged `metaRow` is active, the table renders `DataTable.InfiniteFooter`. The host reports whether another page exists, whether the next page is loading, and loads it through `onLoadMore`.

The page-level `onRefresh` action is separate from both strategies. It lets the host refetch the current result without coupling the shared view to a specific data client.

## Row Actions And Navigation

Each row can expose three host-integrated actions:

- **Copy:** `renderCopyAction` renders the host's copy control. The host can fetch full log details and update the copied state in `LogCopyIconButton`.
- **Quick view:** `onQuickView` receives the complete normalized row and can open a detail panel or modal.
- **Open:** `getLogHref` supplies the row destination. The row itself can be linked through `rowHref`, while the explicit action opens the same destination in a new tab.

Action cells are marked so clicking an icon does not trigger the row navigation. While a row is loading, quick-view and open controls are disabled to avoid acting on placeholder data.

## Integration Contract

A typical host integration supplies the following categories of state:

| Category | Required or Optional Inputs | Host Responsibility |
|---|---|---|
| Rows | `logs` | Normalize API records to `UiLogEntry` and keep the array stable between renders. |
| Loading | `loading` and optionally a loading scope | Start and stop loading around the first-page request. |
| Facets | `facets` | Provide API-reported severity, tool, and organization options. |
| Filters | `filters`, `onFilterChange` | Persist selected filter values and request matching rows. |
| Search | `LogsPageView.search`, `onSearchChange` | Debounce or otherwise apply search according to the host's data policy. |
| Date | `dateFilter` | Apply date order and range, then provide the resulting rows. |
| Navigation | `getLogHref`, `onQuickView` | Define detail routes and quick-view behavior. |
| Copy | `renderCopyAction` | Fetch full details and copy them to the clipboard. |
| Result loading | `metaRow` or infinite-footer props | Choose cursor pagination or infinite loading and fetch subsequent results. |

The shared component does not define an HTTP endpoint, query library, cache policy, authorization policy, or persistence format. Those decisions belong to the consuming application.

## Extension Points

Use the existing props rather than forking the table when adding a host-specific presentation:

- Use `renderEmptyState` and `guideButton` for onboarding-specific empty content.
- Use `hiddenColumns` and `columnWidths` for embedded or narrow cards.
- Use `organizationLocked` for a customer-scoped table where organization filtering is not meaningful.
- Use `deviceScoped` for a device tab and its tailored empty-state message.
- Use `logIdHeader` when a card header needs to own date controls.
- Use `tableSettings` and `tableMaxHeight` for host-specific table sizing.
- Use `onHideSearchChange` when the outer page needs to coordinate the search toolbar with the table's empty state.

## Operational Considerations

- Keep `logs` stable between renders where possible because the table uses the supplied array as its data source.
- Treat `id` as a stable unique key across page updates.
- Normalize API values before constructing `UiLogEntry`; the table expects display-ready timestamps and labels.
- Preserve the literal `null` handling in `logSourceLabels` until historical rows are no longer present.
- Do not infer totals from the table: the table supports ranges and cursor or infinite loading without requiring a total count.
- Keep copy and navigation handlers safe for loading rows because action cells can be rendered while a request is in flight.
- Provide `facets` as `null` while unknown rather than inventing filter options; the table will render empty option lists until facets arrive.

## Dependency Summary

```mermaid
flowchart TD
    FrontendApp["OpenFrame Frontend Application"] --> LogsFeature["Logs Table Feature"]
    LogsFeature --> FrontendCore["OpenFrame Frontend Core Artifact"]
    FrontendCore --> DataTable["Data Table Primitives"]
    FrontendCore --> FilterControls["Search and Filter Controls"]
    FrontendCore --> DisplayPrimitives["Tags, Tool Badges, and Truncation"]
    FrontendCore --> LoadingPrimitives["Loading and Empty-State Primitives"]
    FrontendCore --> NavigationUtilities["New-Tab Navigation Utility"]
    LogsFeature --> HostData["Host-Owned Log Queries and State"]
```

At the repository ecosystem level, the frontend consumes `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded for this application. The Logs Table implementation itself is sourced from the OpenFrame OSS Library, while this repository's application supplies runtime data and integration behavior.

## Source Reference

The complete implementation and inline behavior notes are available in the five source files listed in [Module Boundaries](#module-boundaries). The most important entry points are `LogsPageView`, `LogsTableView`, `LogCopyIconButton`, `logSourceLabels`, `LOG_COLUMN_WIDTHS`, `LogsTableDateFilter`, and `LogsTableFilterOption`.

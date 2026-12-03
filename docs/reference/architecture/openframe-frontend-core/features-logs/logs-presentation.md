# Logs Presentation

The Logs Presentation module is the reusable presentation layer for the platform log experience. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web applications. The module renders the page chrome, searchable log table, filters, loading and empty states, row actions, and the log-details drawer while leaving data retrieval and application state to the host.

The implementation is intentionally split between presentational components and host callbacks. A host supplies log rows, facets, applied filters, pagination state, navigation targets, and actions such as fetching full log text for copying. The module converts that state into responsive cards or a grid table without owning the underlying API calls.

## Module Location And Ownership

The core implementation comes from the OpenFrame OSS Library:

- [`LogDrawer`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-drawer.tsx) provides the details drawer.
- [`LogsPageView`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-page-view.tsx) provides page-level chrome and the copy action.
- [`LogsTableView`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-view.tsx) provides the table, filters, row actions, pagination, and state transitions.

This repository pins the library through the `@flamingo-stack/openframe-frontend-core` package. The source files above are therefore the authoritative implementation references for this module.

## Responsibilities And Boundaries

### Presentation Responsibilities

The module is responsible for:

- Rendering the `Logs` page title and optional refresh action.
- Keeping the search toolbar sticky and exposing the current search text through a controlled input.
- Rendering log records in cards or grid layout.
- Defining columns for log ID, status, tool, source, description, copy, quick view, and navigation actions.
- Translating facets and applied filter state into desktop column filters and a mobile filter modal.
- Rendering skeleton rows while the first page or another page is loading.
- Differentiating onboarding empty states, scoped empty states, filtered no-result states, and later-page empty states.
- Providing callbacks for copy, quick view, refresh, navigation, filtering, and loading more rows.
- Presenting log details in a drawer with status, timestamp, information fields, optional custom content, and a device card.

### Host Responsibilities

The host remains responsible for:

- Loading logs and facets.
- Applying search, filter, and date-range changes to the data source.
- Fetching the complete log when a copy action is requested.
- Deciding whether a row opens a route and supplying that route through `getLogHref`.
- Opening and closing quick-view details.
- Providing device cards, drawer descriptions, and any drawer child content.
- Managing cursor pagination or infinite loading state.

```mermaid
flowchart LR
    Host["Logs host"] -->|"rows, facets, state"| Page["LogsPageView"]
    Host -->|"drawer content and callbacks"| Drawer["LogDrawer"]
    Page --> Table["LogsTableView"]
    Table -->|"search, filters, pagination, actions"| Host
    Table --> DataTable["Shared DataTable"]
    Drawer --> LayoutDrawer["Shared App Layout Drawer"]
```

## Component Architecture

The module has three public presentation surfaces. `LogsPageView` is the outer page shell, `LogsTableView` is the table and state coordinator, and `LogDrawer` is the details surface. `LogCopyIconButton` is a small action component intended to be rendered by a host through `renderCopyAction`.

```mermaid
flowchart TD
    Page["LogsPageView"] --> Header["Page header"]
    Page --> Toolbar["Sticky search toolbar"]
    Page --> Table["LogsTableView"]
    Table --> Columns["Log columns"]
    Table --> Filters["Column filters and mobile filter modal"]
    Table --> States["Loading and empty states"]
    Table --> Actions["Copy, quick view, and open actions"]
    Drawer["LogDrawer"] --> DrawerHeader["Title, status, and timestamp"]
    Drawer --> DrawerBody["Scrollable description and info fields"]
    Drawer --> Device["Pinned device card"]
```

### LogsPageView

`LogsPageView` establishes the page-level layout around the table. Its `children` slot is the table or another host-provided boundary that loads it.

Important behavior includes:

- The page title is `Logs`.
- The refresh action is created with `useMemo` and calls the optional `onRefresh` callback.
- `showHeader` allows a host section to suppress the default page header when it supplies its own heading.
- The search field is controlled by `search` and `onSearchChange`.
- `hideSearch` removes the toolbar when searching is not useful, such as during an onboarding empty state.
- `onOpenFilters` powers the narrow-layout filter button.
- `useStickyToolbar` publishes the toolbar height through `containerStyle`, allowing the table header to stick directly beneath it.

The toolbar is intentionally outside the table. This keeps search focus stable while the host replaces or reloads the result set.

### LogCopyIconButton

`LogCopyIconButton` is a controlled icon button for row-level copy actions. It does not fetch or copy data itself. The host supplies `onClick`, and the host controls `copied` and `disabled`.

The component has two visual modes:

- Standard mode uses an outlined button with a card background.
- Grid mode uses the compact transparent action-cell styling shared by the grid table.

A successful copy changes the icon from copy to a success check. Its accessible label remains `Copy log details`.

### LogsTableView

`LogsTableView` owns the presentation logic for the table but not the source data. Its generic type parameter allows a host to extend `UiLogEntry` while retaining the standard log columns.

The principal inputs are:

| Input | Purpose |
| --- | --- |
| `logs` | Rows currently available to render. |
| `loading` | Indicates that the host is loading a first page or replacement result. |
| `facets` | Supplies severity, tool, and organization filter options. |
| `filters` | Controlled filter values keyed by column identifier. |
| `onFilterChange` | Receives normalized string-array filter values. |
| `search` | Applied search text used in empty-state decisions. |
| `dateFilter` | Supplies date range and sort behavior to the table and mobile modal. |
| `getLogHref` | Maps a log to its destination and enables row navigation. |
| `renderCopyAction` | Lets the host render a copy control for each row. |
| `onQuickView` | Opens host-managed quick-view details. |
| `metaRow` | Provides pager or refresh controls above the table. |
| `hasNextPage`, `onLoadMore` | Drive infinite loading when the table is not cursor-paged. |
| `hiddenColumns` | Removes selected columns for narrow or specialized contexts. |
| `layout` | Selects the cards or grid presentation. |

## Table Columns And Row Actions

The standard table defines the following columns:

1. **Log ID** displays the timestamp followed by the log identifier. In grid mode it uses the table's date-aware header and a two-line cell.
2. **Status** renders a `Tag` using the row's status label and variant. Severity facets become multi-select options with normalized display labels.
3. **Tool** renders a `ToolBadge` after normalizing the source tool type. Tool facet labels are produced by the shared tool utilities.
4. **Source** displays the device over its organization in cards, or on one detailed line in the grid. Organization filtering is omitted when `organizationLocked` is true.
5. **Log Details** displays a three-line truncated description and is hidden at the narrowest configured breakpoint.
6. **Copy** delegates rendering to `renderCopyAction`.
7. **Quick View** calls `onQuickView` and is inert while the row is loading.
8. **Open** uses `getLogHref` and opens the destination in a new tab. It is hidden below the medium breakpoint in the cards layout.

Row-level buttons use `data-no-row-click` and pointer-event styling so an action does not accidentally trigger the row's navigation. During loading, buttons are disabled and their callbacks are removed.

```mermaid
flowchart LR
    Row["UiLogEntry"] --> Id["Timestamp and log ID"]
    Row --> Status["Status tag"]
    Row --> Tool["Tool badge"]
    Row --> Source["Device and organization"]
    Row --> Details["Truncated description"]
    Row --> Copy["Host copy action"]
    Row --> Quick["Host quick view"]
    Row --> Open["New-tab destination"]
```

## Filtering And Search

Filtering is controlled by the host and normalized at the table boundary.

1. The host passes `filters` as a record whose values are string arrays.
2. `LogsTableView` converts non-empty entries into TanStack column-filter state.
3. `useDataTable` applies the state to the table columns.
4. A desktop filter reads options from column metadata.
5. The mobile `FilterModal` reuses the same metadata, preventing desktop and mobile options from diverging.
6. Filter changes are converted back to a `Record<string, string[]>` and sent to `onFilterChange`.

The status, tool, and source columns use multi-select filtering. The date filter is handled separately, but its range participates in query detection and is committed through the mobile filter modal when supplied.

`LogsPageView` owns the search input's visible value, while `LogsTableView` uses the applied search text to decide whether an empty table represents onboarding or a query with no results. This separation lets the host keep the search field responsive while a request is in flight.

```mermaid
sequenceDiagram
    participant User
    participant Toolbar as LogsPageView
    participant Table as LogsTableView
    participant Host
    User->>Toolbar: Enter search or open filters
    Toolbar->>Table: Render controlled search and filter controls
    Table->>Host: onSearchChange or onFilterChange
    Host->>Host: Load filtered logs
    Host-->>Table: New rows, facets, and loading state
    Table-->>User: Updated table or appropriate empty state
```

## Loading, Empty, And Pagination States

The table uses one loading switch derived from the shared loading scope and the explicit `loading` prop. When loading, it creates placeholder `UiLogEntry` rows with empty values and lets the real cells draw their loading forms. This preserves column layout while data is being replaced.

Empty-state selection follows these rules:

- A first-page empty result without search, filters, or a date range uses the onboarding state titled `No logs yet`.
- A scoped device or organization table uses the unified table empty state. Its message explains whether the view is for a device or customer.
- An active search, filter, or date range keeps the table header visible and shows a query-specific no-results message.
- An empty later pager page is not treated as a global empty state; the pager remains available so the user can navigate back.
- The page search toolbar can be hidden for onboarding and unqueried scoped empty states, but remains available when a query must be cleared.

For pagination, `metaRow` can provide a cursor pager and replace the infinite footer. Without a paged meta row, `InfiniteFooter` uses `hasNextPage`, `isFetchingNextPage`, and `onLoadMore`. `pageSize` controls the number of loading placeholders and footer skeleton rows.

## LogDrawer

`LogDrawer` presents one log's details in a right-side application drawer. It is controlled by `isOpen` and `onClose`; closing the underlying drawer invokes `onClose` through `onOpenChange`.

The drawer is composed of:

- A fixed header containing `Log Details`, an optional status tag, and an optional timestamp.
- A scrollable body containing the description, information fields, and host-provided children.
- An optional device card pinned below the scroll region so it remains visible for long log messages.

Information fields use a value-first, label-second layout. Empty strings and the em dash marker render as a consistent empty mark. String values use `TruncateText`; non-string React nodes are preserved, with nullish or false values also rendered as empty.

The `docked` option changes interaction behavior for hosts that render the drawer beside the table rather than over it. In docked mode, the backdrop is hidden and outside interaction does not dismiss the panel. The content remains responsive, using a medium breakpoint width while becoming full-bleed below that breakpoint.

```mermaid
flowchart TD
    Open["Host opens drawer"] --> Header["Status and timestamp"]
    Header --> Scroll["Scrollable log description"]
    Scroll --> Info["Optional information fields"]
    Info --> Extra["Host-provided child content"]
    Scroll --> Device["Pinned device card"]
    Device --> Close["Host closes drawer"]
```

## Responsive Behavior

The presentation adapts without changing the host contract:

- The search toolbar exposes a compact filter button on narrow layouts.
- The table supports a cards layout and a grid layout.
- Tool, source, description, and open-action columns have breakpoint metadata for hiding or compacting content.
- Grid action cells use a fixed compact button treatment, while cards use outlined buttons.
- The drawer is approximately 400 pixels wide at the medium breakpoint and full-bleed below it.
- The table header uses the measured sticky toolbar height, with a desktop fallback when no toolbar measurement is available.

## Dependency Composition

The module assembles shared library primitives rather than implementing infrastructure locally:

- `PageLayout`, `AppLayoutDrawer`, and related layout primitives provide page and drawer structure.
- `DataTable`, `useDataTable`, filter metadata, and pagination components provide table behavior.
- `Input`, `Button`, `Tag`, `ToolBadge`, `NoData`, `FilterModal`, and `TruncateText` provide the visual controls and states.
- `useStickyToolbar` and `useLoadingScope` coordinate layout measurement and loading presentation.
- `openInNewTab`, tool normalization utilities, source-label utilities, and column-width constants keep navigation and cell formatting consistent with the rest of the library.

```mermaid
flowchart TD
    Presentation["Logs Presentation"] --> Layout["Layout primitives"]
    Presentation --> TableLib["Data table primitives"]
    Presentation --> Controls["Buttons, input, tags, and filters"]
    Presentation --> State["Loading and empty-state primitives"]
    Presentation --> Utilities["Navigation, tool, and source utilities"]
```

## Integration Sequence

A typical host integration follows this sequence:

1. Load the current page of log records and optional facets.
2. Render `LogsPageView` with controlled search state and `LogsTableView` as its child.
3. Pass applied filters and date state to `LogsTableView`.
4. On search, filter, or date changes, update host state and request a new result set.
5. On quick view, render `LogDrawer` with the selected record's details.
6. On copy, fetch the complete log in the host, copy it, and set `copied` for `LogCopyIconButton`.
7. On refresh or pagination, update the host's loading and page state while preserving the presentation shell.

The key design principle is controlled orchestration: the module standardizes how logs look and behave, while each application retains authority over data access, routing, and record-specific actions.

## Maintenance Notes

When changing this module, preserve the following contracts:

- Keep search, filter, date, and pagination state controlled by the host.
- Keep loading rows structurally compatible with the real log cells.
- Preserve the distinction between onboarding empty states, scoped empty states, and queried no-result states.
- Keep row action controls isolated from row navigation.
- Reuse column filter metadata for both desktop and mobile filtering.
- Keep long log text inside the drawer body scroll region and keep the device card outside it.
- Update the source library implementation reference when the pinned library revision changes.

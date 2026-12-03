# Logs Presentation

The Logs Presentation module supplies the reusable UI surfaces for the Features Logs experience. It is implemented in the OpenFrame OSS Library and consumed through `@flamingo-stack/openframe-frontend-core`.

## Responsibilities

- `LogsPageViewProps` defines the page shell, refresh action, controlled search field, sticky toolbar, and narrow-layout filter trigger.
- `LogsTableViewProps` defines the table contract for rows, facets, applied filters, date state, responsive layouts, empty states, pagination, navigation, quick view, and host-rendered copy actions.
- `LogCopyIconButtonProps` defines the controlled copy icon button, including copied, disabled, and grid treatments.
- `LogDrawerProps` defines the controlled details drawer, status and timestamp header, scrollable description, metadata fields, child actions, and pinned device card.

## Host And Presentation Boundary

The host owns fetching, authorization, query state, routing, full-log retrieval, clipboard behavior, and selected-record state. The presentation module owns layout, responsive visibility, table columns, loading skeletons, filter controls, empty-state selection, and accessible action labels.

```mermaid
flowchart LR
    Host["Application Host"] --> Page["LogsPageView"]
    Page --> Table["LogsTableView"]
    Host --> Drawer["LogDrawer"]
    Table --> Actions["Copy, Quick View, Open"]
    Table --> States["Loading, Empty, Pagination"]
```

## Logs Page View

The page view wraps its children in `PageLayout`, optionally renders the `Logs` heading, and exposes a refresh callback. Search is controlled through `search` and `onSearchChange`; it is kept outside the table so reloads do not interrupt focus. `useStickyToolbar` measures the toolbar and lets the table header use the published `--sticky-toolbar-h` offset.

`hideSearch` removes the toolbar when there is no useful search surface. `onOpenFilters` powers the compact filter button on narrow layouts.

## Logs Table View

The table renders log ID, status, tool, source, details, copy, quick-view, and open actions. It supports cards and grid layouts, hidden columns, desktop column filters, a shared mobile filter modal, cursor pager metadata, and infinite loading.

The host provides `UiLogEntry` rows and optional `LogsTableFacets`. The table converts the controlled `filters` record into column-filter state and converts table changes back to string arrays for `onFilterChange`. Date ordering and range selection are represented by `LogsTableDateFilter`; fetching remains host-owned.

While loading, placeholder rows use the real cell renderers so skeleton geometry matches loaded content. Empty-state logic distinguishes onboarding, scoped device or customer views, queried no-results states, and empty later pages.

## Log Drawer

The drawer is controlled by `isOpen` and `onClose`. Its header contains only the title, status tag, and timestamp. The description, information fields, and children are inside a scrollable body. A supplied `deviceCard` is outside that scroll region and remains pinned at the bottom.

String metadata is truncated, while empty strings and em-dash values render as a consistent empty mark. `docked` hides the backdrop and disables outside dismissal for layouts that render the drawer beside the table.

## Row Actions And Accessibility

The copy action is rendered by the host because the host must fetch the complete log. Quick view and new-tab actions use explicit accessible labels and are inert while rows are loading. Row action cells mark themselves as non-row-click content so actions do not accidentally trigger row navigation.

## Source References

- [Logs Page View](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-page-view.tsx)
- [Logs Table View](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-view.tsx)
- [Log Drawer](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-drawer.tsx)

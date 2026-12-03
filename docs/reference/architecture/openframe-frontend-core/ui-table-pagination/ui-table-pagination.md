# Ui Table Pagination

The Ui Table Pagination module provides the cursor-oriented footer controls used by paged tables in OpenFrame. It renders an optional rows-per-page selector and navigation controls for moving to the first, previous, and next result windows. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend.

Implementation source: [table-pagination.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/table-pagination.tsx).

## Purpose And Scope

Ui Table Pagination is a presentation and interaction boundary between a table host and cursor-based result loading. The host owns the data query, cursor history, and page transitions. The module owns the consistent control layout, button state, accessibility labels, loading behavior, and rows-per-page presentation.

The module deliberately does not render page numbers. This matches cursor pagination, where the server exposes continuation cursors rather than a complete numeric page map.

## Architecture Overview

```mermaid
flowchart LR
    Host["Table host"] --> Pager["TablePagerState"]
    Pager --> Component["TablePagination"]
    Component --> Size["TableRowsPerPage"]
    Component --> First["First control"]
    Component --> Previous["Previous control"]
    Component --> Next["Next control"]
    Component --> Scope["Loading scope"]
    Next --> Host
    Previous --> Host
    First --> Host
```

The host supplies `TablePagerState` and optional `TablePaginationRowsPerPage` configuration. `TablePagination` derives the visible controls from that state, then invokes host callbacks with the appropriate cursor or first-page action.

## Core Components

### `TablePagerState`

`TablePagerState` describes the current position and available movement:

| Property | Role |
| --- | --- |
| `hasNextPage` | Enables Next when another result window exists. |
| `hasPreviousPage` | Enables Previous when an earlier window can be reached. It defaults to `false`. |
| `isFirstPage` | Explicitly identifies the first page when the host knows it. |
| `page` | Optional one-based page index used to decide whether First should be shown. |
| `startCursor` | Cursor passed to `onPrevious`; an empty string is used when absent. |
| `endCursor` | Cursor passed to `onNext`; Next does nothing when it is absent. |
| `onNext` | Callback for loading the next window. |
| `onPrevious` | Callback for loading the previous window. Its presence controls whether Previous is rendered. |
| `onFirst` | Callback for returning to the first page. Its presence enables the quiet First control when applicable. |

The state supports both indexed and cursor-only hosts. If `isFirstPage` is omitted, a missing page index or a page index less than or equal to one is treated as the first page.

### `TablePagination`

`TablePagination` renders a navigation region with `aria-label="Pagination"` and the `data-table-pagination` marker. Its controls are:

- An optional rows-per-page menu on the left.
- A quiet First button when `onFirst` exists, the current page is not the first page, and the page is not page two.
- A Previous outline icon button when `onPrevious` exists.
- A Next outline icon button whenever the component is rendered.

The First control is intentionally omitted on page two because Previous already returns directly to page one. There are no numeric page buttons.

### `TablePaginationRowsPerPage`

`TablePaginationRowsPerPage` configures the optional page-size menu:

| Property | Role |
| --- | --- |
| `pageSize` | Current size. If omitted, the first configured option is used. |
| `options` | Available sizes. The default is `20`, `50`, and `100`. |
| `onChange` | Called with the selected size. The host is responsible for resetting its query to the first page. |

The control presents choices such as `20 per page` and uses radio-style menu items so the current size is visibly selected.

### `isFirstPagerPage`

`isFirstPagerPage` centralizes first-page detection. It returns the explicit `isFirstPage` value when provided. Otherwise, it returns `true` for an unknown page index, page one, or any page index less than one.

This fallback is important for cursor links that do not carry a numeric page index: the component treats them as first-page links unless the host explicitly says otherwise.

### `TABLE_PAGINATION_PENDING`

`TABLE_PAGINATION_PENDING` is a stable pending state for the initial read. It marks the table as being on its first page and supplies no-op navigation callbacks. Passing it together with `loading` allows the pager row to keep its layout while the first page is being fetched.

## Navigation State Model

```mermaid
stateDiagram-v2
    [*] --> FirstPage
    FirstPage --> LaterPage: Next succeeds
    LaterPage --> LaterPage: Next or Previous succeeds
    LaterPage --> FirstPage: Previous reaches first page
    LaterPage --> FirstPage: First is selected
    FirstPage --> FirstPage: Next unavailable or loading
    LaterPage --> LaterPage: Navigation unavailable or loading
```

The state machine is host-driven. A click only calls a callback; the host must fetch data, update cursors and page metadata, and render the resulting state.

## Rendering And Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Table host
    participant Pager as TablePagination
    participant Loader as Loading scope
    participant Data as Cursor data source
    Host->>Pager: Provide pager state
    Pager->>Loader: Read loading status
    Pager-->>Host: Render enabled or disabled controls
    Host->>Pager: Select Next
    Pager->>Host: Call onNext(endCursor)
    Host->>Data: Request next cursor window
    Data-->>Host: Return rows and cursor metadata
    Host->>Pager: Provide updated pager state
```

For Previous, the component calls `onPrevious(startCursor ?? '')`. For Next, it requires all of `hasNextPage`, `endCursor`, and `onNext`; otherwise the click is disabled or has no effect. The loading state is the logical OR of the local `loading` prop and the nearest loading scope.

## Control Enablement Rules

| Control | Rendered When | Enabled When |
| --- | --- | --- |
| Rows per page | `rowsPerPage` is provided | Loading is false |
| First | `onFirst` exists, the page is not first, and `page !== 2` | Loading is false |
| Previous | `onPrevious` exists | `hasPreviousPage` is true and loading is false |
| Next | Always | `hasNextPage`, `onNext`, and `endCursor` are all usable, and loading is false |

The implementation disables every interactive control while loading. This prevents duplicate cursor requests, including repeated Next clicks with the same `endCursor`.

Disabled arrow buttons use the table surface as their background and dim their glyph, distinguishing unavailable navigation from active outline controls.

## Data And Callback Flow

```mermaid
flowchart TD
    Query["Current table query"] --> State["Build TablePagerState"]
    State --> View["Render TablePagination"]
    View -->|"Next with end cursor"| NextLoad["Load next window"]
    View -->|"Previous with start cursor"| PreviousLoad["Load previous window"]
    View -->|"First action"| FirstLoad["Load first window"]
    View -->|"Page size change"| SizeLoad["Reset and load first window"]
    NextLoad --> Query
    PreviousLoad --> Query
    FirstLoad --> Query
    SizeLoad --> Query
```

A typical host integration follows these responsibilities:

1. Fetch a result window and retain its start and end cursors.
2. Set `hasNextPage` and `hasPreviousPage` from the server or local cursor history.
3. Provide callbacks that update the query state using the cursor supplied by the pager.
4. Set `loading` during a request, or expose loading through the surrounding loading scope.
5. Reset to the first window when `onChange` receives a new page size.

## Layout And Accessibility

The component renders a semantic navigation region. Its controls have explicit labels: `Go to first page`, `Go to previous page`, and `Go to next page`. The rows-per-page menu exposes an accessible label containing the current size.

The layout keeps the rows-per-page control on the left and pushes the navigation controls to the right. At narrower content widths, the navigation row spans the available width while preserving this left-right relationship. The pager is intended to sit above the table, alongside range text, rather than inside the scrolling row surface.

## Integration Considerations

### Cursor Versus Numeric Pagination

Use the module when the data source provides continuation cursors. Do not infer page numbers from cursors. The optional `page` value is only a display hint for First-button behavior.

### Unknown First Page

For a cursor-only route with no numeric index, set `isFirstPage` explicitly when the route is not the first page. Otherwise, `isFirstPagerPage` treats the missing index as the first page by design.

### Page-Size Changes

Changing the page size does not fetch data by itself. The host callback must clear or replace the current cursor and request the first window using the new size.

### Loading Coordination

Use the local `loading` prop for request state that belongs specifically to the table. A shared loading scope can coordinate the pager with the surrounding table or page. Because both sources are combined, either one disables the controls.

## Testing And Maintenance Guidance

Tests for a host using Ui Table Pagination should verify:

- Next is disabled without a next page, an end cursor, a callback, or while loading.
- Previous is absent when `onPrevious` is absent and disabled when no previous page exists.
- Previous receives the start cursor, including an empty string when the cursor is nullish.
- First is absent on the first page and on page two, and visible from page three when `onFirst` exists.
- An unknown page index is treated as the first page unless `isFirstPage` overrides it.
- The rows-per-page menu uses the first option when no current size is supplied.
- Every control is disabled while either loading source is active.
- Selecting a page size delegates the reset and data reload to the host.

The module is part of the frontend-core artifact rather than an app-local implementation. Changes to its visual contract, callback semantics, or exported types should therefore be reviewed as shared-library changes and checked against all table hosts that consume the artifact.

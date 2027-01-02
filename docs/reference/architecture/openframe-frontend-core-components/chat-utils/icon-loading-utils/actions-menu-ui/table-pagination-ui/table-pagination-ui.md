# Table Pagination Ui

The Table Pagination Ui module provides the cursor-based pagination footer used by paged tables in the OpenFrame frontend. It renders an optional rows-per-page selector and navigation controls for the first, previous, and next pages. The module is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by this repository's web application.

The implementation is defined in [`table-pagination.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/table-pagination.tsx) in the OpenFrame OSS Library.

## Purpose and Scope

Table Pagination Ui addresses the presentation and interaction layer for cursor-paged tables. It does not fetch records, calculate cursors, or own the table's page state. Instead, a host supplies a `TablePagerState` object containing the current navigation capabilities and callbacks. The component then:

- Shows Previous and Next controls appropriate to the current cursor state.
- Shows a quiet First control only when returning directly to the first page is useful.
- Prevents duplicate navigation while the current page is loading.
- Optionally renders a rows-per-page menu.
- Preserves a stable pagination row while the first page is still being read.
- Keeps navigation controls separate from the table rows so they do not scroll with table content.

The component is designed for cursor pagination rather than numbered-page navigation. It deliberately does not render page numbers because the backend may expose opaque cursors instead of a total page count.

## Module Architecture

Table Pagination Ui is a small adapter between a table host, cursor-pager state, and shared design-system controls. The host owns data loading and state transitions. Table Pagination Ui derives whether controls are visible or disabled and invokes host callbacks with the correct cursor.

```mermaid
flowchart LR
    Host["Table Host"] --> Pager["TablePagerState"]
    Pager --> Pagination["TablePagination"]
    Scope["Loading Scope"] --> Pagination
    Pagination --> Rows["TableRowsPerPage"]
    Pagination --> Buttons["Shared Button Controls"]
    Rows --> Host
    Buttons --> Host
```

### Component Responsibilities

| Component or Symbol | Responsibility |
| --- | --- |
| `TablePagerState` | Describes page capabilities, cursor values, page index, and navigation callbacks. |
| `TablePaginationProps` | Combines pager state with loading, rows-per-page, and styling options. |
| `TablePagination` | Renders the navigation row and converts button events into cursor callbacks. |
| `TablePaginationRowsPerPage` | Describes the optional page-size selector and its change callback. |
| `TableRowsPerPage` | Renders the page-size dropdown used by the pagination component. |
| `isFirstPagerPage` | Determines first-page status from an explicit flag or a known page index. |
| `TABLE_PAGINATION_PENDING` | Supplies a layout-preserving state for an unresolved initial page. |
| `useLoadingScope` | Contributes ambient loading state to button and menu disabling. |

## Public API

### `TablePagerState`

`TablePagerState` is the central contract between a cursor-paging host and the UI. The host should provide `hasNextPage` and the callbacks it supports. Optional values allow the same component to work with indexed cursor pages, history-backed previous navigation, or a cursor link without a known page number.

| Property | Type | Description |
| --- | --- | --- |
| `hasNextPage` | `boolean` | Enables Next when the server reports another page and an end cursor is available. |
| `hasPreviousPage` | `boolean` | Enables Previous. Defaults to `false` when omitted. |
| `isFirstPage` | `boolean` | Explicitly identifies the first page. Overrides inference from `page`. |
| `page` | `number` | Optional one-based page index. Used to decide when First is shown. |
| `startCursor` | `string \| null` | Cursor passed to `onPrevious`; an absent cursor becomes an empty string. |
| `endCursor` | `string \| null` | Cursor passed to `onNext`. Next does not invoke its callback without this cursor. |
| `onNext` | `(cursor: string) => void` | Loads the page after the current page. |
| `onPrevious` | `(cursor: string) => void` | Loads the page before the current page. |
| `onFirst` | `() => void` | Returns directly to the first page when First is rendered. |

`hasNextPage` alone does not make Next actionable. The component also requires both `onNext` and a truthy `endCursor`. This prevents a navigation request from being sent with an incomplete cursor state.

### `TablePaginationRowsPerPage`

The optional `rowsPerPage` prop adds a page-size menu before the navigation arrows.

| Property | Type | Description |
| --- | --- | --- |
| `pageSize` | `number` | Current page size. If omitted, the first configured option is used. |
| `options` | `readonly number[]` | Available sizes. Defaults to `20`, `50`, and `100`. |
| `onChange` | `(pageSize: number) => void` | Host callback for changing the page size. The host is responsible for returning to its first page. |

### `TablePaginationProps`

| Property | Type | Description |
| --- | --- | --- |
| `pager` | `TablePagerState` | Required navigation state and callbacks. |
| `loading` | `boolean` | Disables all controls while a page is being read. Defaults to `false`. |
| `rowsPerPage` | `TablePaginationRowsPerPage` | Optional page-size menu configuration. |
| `className` | `string` | Additional classes merged into the navigation container. |

## Navigation Behavior

The rendered controls follow a deliberate visibility and disabling policy.

```mermaid
flowchart TD
    Start["Render TablePagination"] --> Loading["Combine Local and Ambient Loading"]
    Loading --> FirstCheck{"First Page?"}
    FirstCheck -->|"Yes"| NoFirst["Do Not Render First"]
    FirstCheck -->|"No"| PageCheck{"Page Is 2?"}
    PageCheck -->|"Yes"| NoFirst
    PageCheck -->|"No and onFirst Exists"| First["Render First"]
    NoFirst --> Previous["Render Previous When onPrevious Exists"]
    First --> Previous
    Previous --> Next["Render Next"]
    Next --> End["Disable Unsupported or Loading Actions"]
```

### First-Page Detection

`isFirstPagerPage` applies this precedence:

1. If `isFirstPage` is defined, its value is authoritative.
2. Otherwise, an undefined `page` is treated as the first page.
3. Otherwise, page `1` and any value less than `1` are treated as the first page.
4. Pages greater than `1` are not first pages.

This fallback supports cursor links that have no numeric page index. Such links are conservatively treated as first-page links unless the host explicitly supplies `isFirstPage: false`.

### First Control

The First control is rendered only when all of the following are true:

- `onFirst` exists.
- The current page is not the first page.
- The current page is not page `2`.

On page `2`, Previous already provides the shortest path back to page `1`, so the extra First control is omitted. On page `3` and later, First is a quiet, transparent icon button with the label `Go to first page`.

### Previous Control

Previous is rendered only when `onPrevious` exists. It is disabled when either `hasPreviousPage` is false or loading is active. When activated, it calls `onPrevious(startCursor ?? '')`. The empty-string fallback supports hosts that page backward through stored browser or application history without a cursor on the first backward transition.

### Next Control

Next is always rendered. It is disabled when any of these conditions holds:

- `hasNextPage` is false.
- `onNext` is absent.
- `endCursor` is absent or empty.
- Loading is active.

When activated, it calls `onNext(endCursor)`. The cursor guard ensures that the host receives the cursor belonging to the currently displayed page.

## Loading and Pending States

Table Pagination Ui combines the explicit `loading` prop with the ambient value returned by `useLoadingScope`. If either is true, the page-size menu and every navigation button wait. This protects cursor operations from duplicate requests and keeps controls synchronized with a loading scope owned by a larger table or page.

`TABLE_PAGINATION_PENDING` is intended for the interval before the first response supplies page information. It includes no active navigation capabilities, but supplies no-op callbacks so Previous and Next can remain drawn while the host passes `loading: true`. This preserves the pagination row's layout while the first page is being read.

```typescript
import {
  TABLE_PAGINATION_PENDING,
  TablePagination,
} from '@flamingo-stack/openframe-frontend-core'

function PendingTableFooter() {
  return (
    <TablePagination
      pager={TABLE_PAGINATION_PENDING}
      loading
    />
  )
}
```

The pending state should not be used as a substitute for real page information after the initial request completes. Replace it with the host's actual `TablePagerState` when the response is available.

## Rows-Per-Page Integration

When `rowsPerPage` is omitted, Table Pagination Ui renders only the navigation controls. When it is supplied, the component renders `TableRowsPerPage` on the left and the arrow group on the right.

`TableRowsPerPage` builds radio-style menu items from the configured numeric options. Each item is labeled as `N per page`, and the current size is marked as selected. The default options are:

```text
20 per page
50 per page
100 per page
```

Changing the selection invokes `rowsPerPage.onChange`. The pagination component does not itself reset the cursor; the host must clear or replace its cursor state and request the first page after changing the page size.

## Layout and Accessibility

The root element is a navigation landmark with the accessible label `Pagination` and the `data-table-pagination` attribute. The layout is a flexible, non-shrinking control row:

- The rows-per-page selector stays at the start of the row.
- The arrow group is pushed to the end with an automatic left margin.
- Controls use compact icon-button sizing.
- Previous and Next use outline buttons with dimmed disabled glyphs and a page-ground background.
- First uses a transparent button so it remains visually quieter than adjacent arrows.
- Each icon button has an explicit accessible label: `Go to first page`, `Go to previous page`, or `Go to next page`.

Below the content's medium breakpoint, the row spans the available width while retaining the same left selector and right navigation arrangement.

## Data Flow

The host owns the request lifecycle. Table Pagination Ui only forwards cursor or page-size events.

```mermaid
sequenceDiagram
    participant Host as Table Host
    participant Pager as TablePagination
    participant Server as Cursor Backend
    Host->>Pager: Provide pager state
    Pager-->>Host: Render enabled controls
    Host->>Pager: Select Next
    Pager->>Host: onNext(endCursor)
    Host->>Server: Request after cursor
    Server-->>Host: Return rows and page info
    Host->>Pager: Provide updated state
    Pager-->>Host: Render new navigation state
```

For Previous, the same sequence uses `startCursor`. For First, the component calls `onFirst` without a cursor, allowing the host to issue its canonical first-page request or restore a cached first-page state.

## Integration Example

A typical host maps its query result into `TablePagerState` and owns the request functions:

```typescript
import { TablePagination } from '@flamingo-stack/openframe-frontend-core'

type PageInfo = {
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: string | null
  endCursor: string | null
}

type TableState = {
  page: number
  pageSize: number
  pageInfo?: PageInfo
  loading: boolean
}

function UsersPagination({ state, loadAfter, loadBefore, loadFirst, setPageSize }: {
  state: TableState
  loadAfter: (cursor: string) => void
  loadBefore: (cursor: string) => void
  loadFirst: () => void
  setPageSize: (size: number) => void
}) {
  const pageInfo = state.pageInfo

  return (
    <TablePagination
      loading={state.loading}
      pager={pageInfo
        ? {
            page: state.page,
            hasNextPage: pageInfo.hasNextPage,
            hasPreviousPage: pageInfo.hasPreviousPage,
            startCursor: pageInfo.startCursor,
            endCursor: pageInfo.endCursor,
            onNext: loadAfter,
            onPrevious: loadBefore,
            onFirst: loadFirst,
          }
        : {
            hasNextPage: false,
            hasPreviousPage: false,
            isFirstPage: true,
          }}
      rowsPerPage={{
        pageSize: state.pageSize,
        options: [20, 50, 100],
        onChange: setPageSize,
      }}
    />
  )
}
```

The example illustrates the ownership boundary: the host supplies page information, starts requests, handles failures, and resets pagination after a page-size change. Table Pagination Ui remains a deterministic renderer and event adapter.

## Edge Cases and Invariants

- **Missing `onNext`:** Next is visible but disabled, making an incomplete integration apparent without allowing an invalid request.
- **Missing `endCursor`:** Next is disabled even if `hasNextPage` is true.
- **Missing `onPrevious`:** Previous is not rendered at all.
- **Missing `hasPreviousPage`:** Previous defaults to disabled.
- **Missing `page`:** The state is considered first-page state unless `isFirstPage` explicitly says otherwise.
- **Page two:** First is hidden because Previous is sufficient.
- **Empty table on the first page:** The underlying component's documented first-page behavior allows the host to omit a pager when no navigation is possible; the pending state can still be used while the initial request is unresolved.
- **Loading scope:** Ambient loading disables the component even when the local `loading` prop is false.
- **Page-size changes:** The callback is emitted, but resetting the cursor and fetching the first page remain host responsibilities.

## Dependency Relationships

The module depends on shared UI and state primitives supplied by the same frontend library:

```mermaid
flowchart TD
    Pagination["TablePagination"] --> Cn["Class Name Utility"]
    Pagination --> Icons["Chevron Icons"]
    Pagination --> Button["Button"]
    Pagination --> LoadingScope["useLoadingScope"]
    Pagination --> RowsPerPage["TableRowsPerPage"]
    RowsPerPage --> Dropdown["Dropdown Button"]
    Host["Cursor Pager Host"] --> Pagination
```

The dependency on `TableRowsPerPage` is optional at runtime: it is used only when the host passes `rowsPerPage`. The loading-scope dependency is always evaluated so that a parent loading boundary can coordinate the controls.

## Operational Guidance

When integrating Table Pagination Ui:

1. Keep cursor values from the same response paired with their corresponding `hasNextPage` and `hasPreviousPage` flags.
2. Pass `loading` during every cursor request, not only during the initial request.
3. Use `isFirstPage` when cursor history makes page-number inference unreliable.
4. Provide `onFirst` only when the host can reliably restore or request the first page.
5. Reset cursor state when `onChange` changes the rows-per-page value.
6. Treat callbacks as request triggers; keep network errors, retry behavior, and stale-response handling in the host.
7. Keep the pagination component in the table metadata or footer row rather than inside the scrolling collection of rows.

## Source Reference

- [Table Pagination implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/table-pagination.tsx)

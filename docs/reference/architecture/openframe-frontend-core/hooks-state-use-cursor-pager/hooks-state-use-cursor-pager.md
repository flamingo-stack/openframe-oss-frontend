# Hooks State Use Cursor Pager

The Hooks State Use Cursor Pager module provides URL-backed cursor pagination for tables and lists. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by applications in OpenFrame OSS Frontend.

The module coordinates four concerns:

- Encoding the current cursor, display page, and direction in URL parameters.
- Producing Relay-style query variables for forward and backward requests.
- Making navigation predictable across browser history, the first page, and server-side reverse pagination.
- Protecting the table from cursors that are stale, foreign to the current filters, or otherwise invalid.

The implementation source is [`use-cursor-pager.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/use-cursor-pager.ts).

## Module Role

Hooks State Use Cursor Pager is a state-management adapter rather than a data-fetching layer. It does not issue network requests or interpret rows. Instead, a consuming table supplies page information returned by its query, and the hook returns URL state, query variables, navigation callbacks, and footer properties.

The URL is the durable source of the current position:

| URL value | Purpose |
| --- | --- |
| `cursor` | The cursor used to read the current page. It is the previous page's `endCursor` for forward movement, or the current page's `startCursor` for a server-backed previous-page request. |
| `page` | A one-based display index used to calculate range text and identify the previous page. It does not select rows by itself. |
| `dir` | The backward direction marker. The value `before` selects `last` and `before` query variables. |
| `prefix` | A namespace applied to all three keys so several tables can maintain independent URL state. |

All pager keys are exported as `CURSOR_PAGER_KEYS` and are intended to be passed to the table filters' `resetKeys` configuration.

## Architecture Overview

The module sits between URL parameter state, a table query, and a pagination footer. The application owns the query and row rendering; the hook owns the navigation contract.

```mermaid
flowchart LR
    UrlState["URL cursor, page, and direction"] --> Pager["Hooks State Use Cursor Pager"]
    Filters["Table filters and sort state"] --> Pager
    Pager --> QueryVariables["Relay query variables"]
    QueryVariables --> Query["Table data query"]
    Query --> PageInfo["Relay pageInfo and row count"]
    PageInfo --> Pager
    Pager --> Footer["Pagination footer props"]
    Footer --> User["User navigation"]
    User --> Pager
```

## Core Components

The module exposes one option contract, one hook return contract, and four navigation or validation helpers.

### UseCursorPagerOptions

`UseCursorPagerOptions` configures the pager:

| Option | Required | Description |
| --- | --- | --- |
| `prefix` | No | URL prefix shared with the table's filter parameters. It defaults to an empty string. |
| `pageSize` | Yes | Number of rows per page. This becomes the `first` or `last` query value and drives `rangeStart`. |
| `serverPrev` | No | Enables server-side previous-page requests using `last` and `before`. It defaults to `false`. |
| `reliableHasPrev` | No | Indicates that `pageInfo.hasPreviousPage` can identify a server response that ignored a cursor. It defaults to `false`. |
| `resetOn` | No | A content key representing all filters, search, and sort inputs on which the cursor depends. Changing it invalidates an unchanged URL cursor. |

`resetOn` should be stable for the current query inputs. When filters intentionally reset the pager, the filter state should also clear `CURSOR_PAGER_KEYS` in the same URL write.

### useCursorPager

`useCursorPager(options)` returns the following state and operations:

| Return value | Description |
| --- | --- |
| `cursor` | The cursor used for the current query, or `null` on the first page and while a foreign cursor is being discarded. |
| `page` | The one-based display page. It is `1` on the first page and can be `undefined` for an old or manually constructed URL containing a cursor without a page. |
| `backward` | Whether the current request uses `last` and `before`. |
| `isFirstPage` | Whether the effective cursor is `null`. |
| `rangeStart` | One-based row position calculated as `(page - 1) * pageSize + 1`, when the page is known. |
| `variables` | Query variables with unused Relay keys set to `null`. |
| `canGoBackInHistory` | Whether the browser entry immediately behind the current entry is this table's previous page. |
| `goNext(endCursor)` | Pushes the next cursor and increments the display page. No navigation occurs when `endCursor` is empty. |
| `goPrevious(startCursor)` | Chooses history back, first-page navigation, server-backed reverse pagination, or no action. |
| `goFirst()` | Pushes a URL with all pager keys cleared. |
| `dropCursor()` | Replaces the URL with the first-page state without adding a history entry. |
| `footerProps(pageInfo)` | Adapts Relay page information and callbacks to a pagination component. |
| `isStale(pageInfo, rowCount)` | Tests whether the returned page cannot be the page requested by the cursor. |
| `resetKeys` | Returns `CURSOR_PAGER_KEYS` for filter reset configuration. |

## Query Variable Contract

The hook returns a discriminated union-shaped variable object. Forward pagination is the default:

```typescript
{
  first: pageSize,
  after: cursor,
  last: null,
  before: null,
}
```

When `serverPrev` is enabled and the URL direction is `before`, the hook returns backward variables:

```typescript
{
  first: null,
  after: null,
  last: pageSize,
  before: cursor,
}
```

This permits a query to declare all four variables while ensuring that only the active Relay direction carries a value. The first page uses forward variables with `after: null`.

## Navigation Behavior

### Forward Navigation

`goNext(endCursor)` requires a non-empty cursor. It writes a new URL entry using `history: 'push'`, stores the supplied cursor, increments `page` when the current page is known, and clears `dir`. Because every next-page action creates a history entry, the browser's Back action can normally return to the prior table page.

### Previous Navigation

Previous navigation is resolved by `previousRoute`. The decision order is deliberate:

1. The first page has no previous route.
2. If browser history contains the table's immediately previous page, use `window.history.back()`.
3. Otherwise, page 2 returns to the first page by clearing the pager.
4. Otherwise, a `serverPrev` list can request the prior page with `last` and `before: startCursor`.
5. If none of those conditions apply, Previous is disabled.

```mermaid
flowchart TD
    Start["Previous requested"] --> First["Is the current page first?"]
    First -->|"Yes"| Disabled["No route"]
    First -->|"No"| History["Is the previous history entry this table's prior page?"]
    History -->|"Yes"| Back["Use browser history back"]
    History -->|"No"| PageTwo["Is the display page 2?"]
    PageTwo -->|"Yes"| FirstPage["Push first-page URL"]
    PageTwo -->|"No"| Server["Is serverPrev enabled with a start cursor?"]
    Server -->|"Yes"| Before["Push last/before URL"]
    Server -->|"No"| Disabled
```

### History Detection

`previousHistoryEntryUrl()` reads the Navigation API defensively when it is available. It returns the URL of the entry immediately behind the current entry, or `null` when there is no usable entry, the entry belongs to another document, or the Navigation API is unavailable.

`isPreviousPageEntry()` then verifies all of the following:

- Both URLs are valid and have the same origin and pathname.
- All non-pager parameters match after canonical sorting.
- The previous entry's page is exactly one less than the current page.
- A previous entry without a cursor is treated as page 1.

This prevents an unrelated browser history entry with a similar-looking URL from being used as the table's Previous route.

### Backward Pages

When a server-backed previous-page request is selected, the hook stores `dir=before`. A page with this marker is read with `last` and `before`. Such a page is guaranteed by the hook to have a next route in the footer because the page was reached from a later page.

## Cursor Safety and Staleness

### Filter Changes and Foreign Cursors

The hook tracks the cursor and `resetOn` value from the last committed render. If the URL cursor remains unchanged while `resetOn` changes, the cursor is considered foreign to the current filters:

1. The effective `cursor` becomes `null` immediately, so the query reads the first page.
2. An effect calls `dropCursor()` and replaces the URL without adding a history entry.
3. The pager state settles on the first page.

This prevents a cursor issued for one filter or sort combination from being sent with another combination.

The recommended filter integration is:

```typescript
const pager = useCursorPager({
  prefix: 'cve',
  pageSize: 20,
  resetOn: filtersKey,
});

const filterParams = useApiParams(filterSchema, {
  prefix: 'cve',
  resetKeys: pager.resetKeys,
  resetHistory: 'push',
});
```

The exact filter schema is application-specific. The important invariant is that a filter change clears `cursor`, `page`, and `dir` in the same URL update, while `resetOn` remains the safety net for changes that bypass that coordinated reset.

### isStaleCursorPage

`isStaleCursorPage()` identifies a response that cannot represent the requested cursor page:

- It returns `false` when there is no effective cursor.
- It returns `true` for an empty response associated with a cursor.
- When `reliableHasPrev` is enabled, it returns `true` for a forward cursor page whose `hasPreviousPage` is explicitly `false`.
- It does not classify transport errors as stale cursor pages.
- Backward pages do not use the forward `hasPreviousPage` check.

Consumers can call `pager.isStale(pageInfo, rows.length)` after loading data. If it returns `true`, `dropCursor()` can restore the first-page URL without creating an additional history entry.

## Footer Integration

`footerProps(pageInfo)` maps a Relay `pageInfo` object to the expected pagination footer contract. It supplies:

- `hasNextPage`, using the server value for forward pages and `true` for backward pages.
- `hasPreviousPage`, based on the same `previousRoute` decision used by `goPrevious`.
- `isFirstPage` and the display `page`.
- `startCursor` and `endCursor` from the response.
- `rangeStart` for a page-range label.
- `onNext`, `onPrevious`, and `onFirst` callbacks.

A typical integration has the query spread `pager.variables` and passes the returned footer properties to the table pagination component:

```typescript
const pager = useCursorPager({
  prefix: 'cve',
  pageSize: 20,
  resetOn: filtersKey,
});

const data = useLazyLoadQuery(query, {
  ...filters,
  ...pager.variables,
});

const footer = pager.footerProps(data.list.pageInfo);

return (
  <DataTable.Meta
    pagination={<DataTable.Pagination pager={footer} />}
  >
    <DataTable.PageRange
      rangeStart={footer.rangeStart}
      totalCount={data.list.filteredCount}
    />
  </DataTable.Meta>
);
```

The query and table components remain application responsibilities. Hooks State Use Cursor Pager only supplies the cursor state and the adapter properties needed by those components.

## State Transitions

The following model describes the URL and query behavior for the main transitions.

```mermaid
stateDiagram-v2
    [*] --> FirstPage
    FirstPage --> ForwardPage: goNext with endCursor
    ForwardPage --> ForwardPage: goNext with endCursor
    ForwardPage --> FirstPage: goFirst or dropCursor
    ForwardPage --> ForwardPage: history back to prior page
    ForwardPage --> BackwardPage: server previous with startCursor
    BackwardPage --> ForwardPage: goNext with endCursor
    BackwardPage --> FirstPage: goFirst or dropCursor
    ForwardPage --> FirstPage: resetOn changes
    BackwardPage --> FirstPage: resetOn changes
```

The first-page transition caused by a `resetOn` change is implemented defensively: the query sees no effective cursor before the cleanup effect removes the stale URL keys.

## Helper Reference

### isPreviousPageEntry

`isPreviousPageEntry(previousUrl, currentUrl, prefix, page)` returns whether a history URL represents the current table's immediately previous page. It rejects malformed URLs, different origins, different paths, mismatched non-pager parameters, unknown current pages, and page numbers below 2.

### previousHistoryEntryUrl

`previousHistoryEntryUrl()` returns a raw URL string or `null`. It is safe to call during server rendering because it checks for `window` before reading browser state.

### previousRoute

`previousRoute()` returns one of:

| Result | Meaning |
| --- | --- |
| `history` | Use browser history because the entry behind the current page is the table's previous page. |
| `first` | Clear pager state because the current display page is page 2. |
| `server` | Push a backward request because the list supports server-side previous pagination and has a start cursor. |
| `null` | No Previous action is available. |

### isStaleCursorPage

`isStaleCursorPage()` is a pure validation helper. It accepts the effective cursor, direction, returned row count, page information, and the reliability flag. It does not modify URL state; cleanup remains the responsibility of `dropCursor()` or the consumer's response handling.

## Dependency Boundaries

The implementation depends on the shared URL parameter machinery in `openframe-frontend-core`, particularly `useApiParams` and `prefixedParamName`. That machinery parses the pager schema, applies prefixes, and performs URL writes. The pager adds pagination-specific semantics on top of it.

```mermaid
flowchart TD
    Schema["Pager parameter schema"] --> ApiParams["useApiParams"]
    ApiParams --> Url["Prefixed URL parameters"]
    Url --> Hook["useCursorPager"]
    Hook --> Relay["Relay cursor variables"]
    Relay --> PageInfo["Relay pageInfo"]
    PageInfo --> Hook
    Hook --> Table["Data table pagination"]
```

The module does not depend on a particular GraphQL client, table implementation, router, or server endpoint. Its contracts are compatible with Relay-style cursor pagination and with table components that accept the returned footer shape.

## Operational Considerations

- Use the same `prefix` for the pager and its filters; otherwise their URL namespaces will diverge.
- Include every cursor dependency in `resetOn`, including filters, search terms, and sort order.
- Configure `resetKeys` on filter URL state so ordinary filter changes clear pager state atomically.
- Set `serverPrev` only when the backend supports `last` and `before` semantics.
- Set `reliableHasPrev` only when the backend's `hasPreviousPage` value can be trusted to detect an ignored or rejected forward cursor.
- Treat `page` as display state. The cursor, not the page number, selects the records.
- Handle stale pages before presenting a cursor-backed result when the backend can silently fall back to the first page.
- Do not treat network or transport failures as stale cursors; they represent a different failure class.
- The history subscription uses the Navigation API's `currententrychange` event where available and falls back to `popstate`.

## Summary

Hooks State Use Cursor Pager gives cursor-paged tables a stable URL and navigation model. Forward actions push cursor entries, Previous chooses the safest route available, server-backed reverse pagination uses Relay's `last` and `before` variables, and filter changes cannot accidentally reuse a cursor from another result set. The consuming application remains responsible for fetching data, rendering rows, and deciding how to present stale or failed responses.

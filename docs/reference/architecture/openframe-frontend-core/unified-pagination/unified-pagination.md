# Unified Pagination

The Unified Pagination module provides the page-number pagination boundary used by OpenFrame surfaces that expose a known page count. It combines a reusable pagination control with URL preservation, optional local state updates, loading-aware rendering, scroll-position retention, and layout stability for one-page results.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed by this repository's web application. The source of truth is [`unified-pagination.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/unified-pagination.tsx).

## Purpose and Scope

Unified Pagination is intended for offset- or page-number-based lists where the caller knows:

- The currently displayed page.
- The total number of pages.
- Optionally, a callback that updates the list data without a full navigation.

It is deliberately different from cursor-oriented controls. Cursor pagination uses opaque cursors and next or previous availability, while Unified Pagination works with numeric page values and renders direct page links when it owns the URL.

## Architecture Overview

Unified Pagination is a thin orchestration layer. It does not fetch list data or calculate the total page count. Instead, it coordinates the page control, the current route, the query string, and the loading scope supplied by the surrounding page.

```mermaid
flowchart LR
    Surface["List surface"] --> Unified["UnifiedPagination"]
    Unified --> Nav["Route and query state"]
    Unified --> Scope["Loading scope"]
    Unified --> Pagination["Pagination control"]
    Pagination --> Callback["Caller page update"]
    Nav --> Address["Bookmarkable page address"]
    Scope --> Skeleton["Loading skeleton"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `UnifiedPagination` | Coordinates state, URL behavior, loading behavior, scroll retention, and visibility. |
| `Pagination` | Renders numeric navigation, page controls, and optional page links. |
| `useSearchParams` | Reads the current query string so unrelated filters are preserved. |
| `usePathname` | Supplies the current route path for generated page addresses. |
| `withQuery` | Combines a path and serialized query string without adding a dangling question mark. |
| `useLoadingScope` | Allows a parent loading boundary to put the pager into loading mode. |
| Caller callback | Refreshes or replaces the list data after a page selection. |

## Public Component Contract

The implementation accepts the following props. `UnifiedPaginationProps` is an internal interface in the library source, but these fields define the component contract.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `currentPage` | `number` | Required | Page currently represented by the list. |
| `totalPages` | `number` | Required | Number of available pages. Values of zero or one are treated as a single-page or not-yet-known result, depending on loading state. |
| `onPageChange` | `(page: number) => void` | Not set | Optional callback for updating local list state without a full page reload. |
| `className` | `string` | `mt-8 flex justify-center w-full` | Classes applied to the outer layout wrapper. |
| `syncUrl` | `boolean` | `true` | Controls whether the component writes the numeric page to the URL and passes generated page links to the underlying control. |
| `reserveSpace` | `boolean` | `false` | Keeps the pager row's height when only one page exists. |
| `loading` | `boolean` | `false` | Explicitly marks the list as loading. Parent loading scope state is also considered. |

## Page Address Semantics

Page addresses are derived from the current pathname and current query parameters:

1. The current search parameters are copied rather than rebuilt from scratch.
2. Selecting page 1 removes the `page` parameter, making the list's canonical address the first-page address.
3. Selecting a page greater than 1 sets `page` to that number.
4. Existing filters, searches, and unrelated query parameters remain intact.
5. `withQuery` returns the path alone when no query string remains.

```mermaid
flowchart TD
    Start["Selected page"] --> Copy["Copy current query parameters"]
    Copy --> Decision{{"Is page 1?"}}
    Decision -->|"Yes"| Remove["Remove page parameter"]
    Decision -->|"No"| Set["Set page parameter"]
    Remove --> Build["Build route with query"]
    Set --> Build
    Build --> Address["Use as page link and history address"]
```

This canonicalization means that page 1 does not have two equivalent URLs. It also ensures that opening a generated page link in a new tab lands on the same address that an in-place page selection would produce.

## Navigation Flow

A page selection follows this sequence:

```mermaid
sequenceDiagram
    participant User as User
    participant Control as Pagination control
    participant Unified as Unified Pagination
    participant Caller as List surface
    participant History as Browser history
    User->>Control: Select page
    Control->>Unified: Call page-change handler
    Unified->>Unified: Capture current scroll position
    Unified->>Caller: Invoke onPageChange when provided
    alt URL synchronization enabled
        Unified->>History: Replace current address with page URL
    else Caller owns URL
        Unified->>Unified: Leave URL writing to caller
    end
    Unified->>Unified: Restore scroll position after render scheduling
```

The callback is invoked before the history update. This lets the caller update its data while the component updates the address bar without triggering a full navigation. `replaceState` changes the current address in place, so page selections do not create a browser-history entry for every click.

## URL Ownership Modes

### Component-Owned URL

The default mode, `syncUrl={true}`, is appropriate when the list's page is represented by the conventional `page` query parameter. In this mode:

- Unified Pagination creates page links.
- Unified Pagination writes the selected page using `window.history.replaceState`.
- Page 1 is represented without `?page=1`.
- Existing query parameters are preserved.

### Caller-Owned URL

Set `syncUrl={false}` when the caller owns a larger query-state schema, such as a surface that serializes filters, search, sorting, and pagination together. In this mode:

- The component does not write to browser history.
- It does not pass generated page links to the underlying control.
- The caller's `onPageChange` or surrounding state mechanism must update its own URL representation.

This avoids two independent URL writers racing to serialize the same state.

## Loading Behavior

Loading is true when either the explicit `loading` prop or the nearest loading scope is true:

```text
loading = parent loading scope OR loading prop
```

While loading, Unified Pagination always renders its wrapper and delegates to the underlying pagination control with its loading state. This is important when the total page count is not yet known: the pager's skeleton preserves the vertical position of the list rather than disappearing during the request.

Loading state affects the control in these ways:

- Navigation is visually represented by the control's loading presentation.
- Page changes remain routed through the same handler.
- The parent list remains responsible for preventing stale data from being displayed or applying the new page response.

The shared loading status primitive exposes polite screen-reader announcements through a visually hidden status element. Unified Pagination itself relies on the pagination control and loading scope for the loading presentation rather than implementing a second announcement layer.

## One-Page and Empty-Page Behavior

When loading is false and `totalPages <= 1`, Unified Pagination does not render an active pager by default. This prevents unnecessary controls for a list that cannot move to another page.

With `reserveSpace={true}`, it renders the real pagination control invisibly inside the same wrapper. The control's actual dimensions, rather than a hardcoded spacer, preserve layout height if the result later grows to multiple pages.

The reserved control is removed from interaction and accessibility using:

- `invisible` to retain layout dimensions without visual output.
- `aria-hidden="true"` on the wrapper.
- `pointer-events-none` on the hidden control.

```mermaid
flowchart TD
    Result["Pagination render decision"] --> Loading{{"Loading?"}}
    Loading -->|"Yes"| Skeleton["Render loading pagination"]
    Loading -->|"No"| Pages{{"Total pages greater than 1?"}}
    Pages -->|"Yes"| Active["Render active pagination"]
    Pages -->|"No"| Reserve{{"Reserve space?"}}
    Reserve -->|"Yes"| Hidden["Render invisible real control"]
    Reserve -->|"No"| Omit["Render nothing"]
```

## Scroll-Position Retention

Before invoking the page-change callback, the component records `window.scrollY`. After the state update has had an opportunity to render, a zero-delay timer restores that vertical position with instant scrolling.

This behavior is useful for long list pages where changing the page should not unexpectedly move the user to the top. It also avoids animated movement during a data transition.

Because this behavior uses browser globals, Unified Pagination is a client component. It should be rendered in a client-capable surface, and its page-change behavior should be exercised in a browser-like test environment when tested directly.

## Numeric Pagination Model

The underlying pagination control uses `paginationSlots` to limit the visible page controls. It displays up to five numeric positions and uses negative sentinel values for ellipses:

- `-1` represents a leading ellipsis.
- `-2` represents a trailing ellipsis.
- Page 1 and the final page remain visible for long ranges.
- The current page is kept near the center when possible.
- Near the beginning or end, the visible range is adjusted to avoid unnecessary gaps.

```mermaid
flowchart LR
    First["First page"] --> Gap1["Optional leading ellipsis"]
    Gap1 --> Window["Current page window"]
    Window --> Gap2["Optional trailing ellipsis"]
    Gap2 --> Last["Last page"]
```

The sentinel values are an internal representation. Consumers should provide ordinary numeric page values and should not construct ellipsis entries themselves.

## Relationship to Other Pagination Components

The Frontend Core library contains several pagination patterns. Choosing the correct one is important:

| Pattern | Use when | Key state |
| --- | --- | --- |
| Unified Pagination | The API or list model exposes numbered pages and a total page count. | `currentPage`, `totalPages` |
| Table Pagination | A data table uses cursor navigation and may expose rows-per-page controls. | Cursors, next and previous availability, optional page size |
| Cursor Pagination | A general list uses opaque cursors and next or previous controls. | Start cursor, end cursor, next and previous availability |
| Cursor pagination state | A surface needs URL-backed cursor state, search synchronization, and initial-load coordination. | Cursor, search, loading lifecycle |

Unified Pagination should not be adapted to cursor values by treating cursors as page numbers. Cursor state has different reset, history, and stale-page semantics.

## Integration Pattern

A typical page owns data fetching and passes the resulting page state to Unified Pagination:

```tsx
<UnifiedPagination
  currentPage={currentPage}
  totalPages={totalPages}
  onPageChange={page => {
    setCurrentPage(page);
    void reloadList({ page });
  }}
/>
```

When the page owns a combined URL schema, disable component URL synchronization and update that schema in the caller:

```tsx
<UnifiedPagination
  currentPage={pagination.page}
  totalPages={pagination.totalPages}
  syncUrl={false}
  onPageChange={page => {
    setPagination(current => ({ ...current, page }));
    updateListUrl({ ...filters, page });
  }}
/>
```

The examples illustrate the contract; the component does not prescribe a data-fetching library, caching policy, or request cancellation strategy.

## State and Data Ownership

Unified Pagination is intentionally stateless with respect to list data. The caller owns:

- The selected page value.
- The total page count.
- The request lifecycle and response data.
- Filter and sorting state.
- Error handling and retry behavior.
- URL serialization when `syncUrl` is disabled.

Unified Pagination owns only transient interaction behavior: URL construction, URL replacement when enabled, scroll restoration, and the decision to show an active, loading, reserved, or omitted control.

## Accessibility and Interaction Notes

- The underlying pagination control is the source of navigation semantics and accessible labels.
- Loading presentation is retained in the document flow instead of being removed.
- Reserved one-page pagination is hidden from assistive technology and pointer interaction.
- Page 1 has a canonical address without an explicit page query parameter.
- In-place history updates preserve the current document rather than causing a full navigation.

Callers should provide stable, accurate `currentPage` and `totalPages` values. If filters change the result set, the caller should reset the selected page when appropriate so the pager does not point at a page that no longer exists.

## Testing Considerations

Tests for a surface using Unified Pagination should cover:

1. Selecting a page invokes `onPageChange` with the numeric page.
2. Component-owned URL mode preserves existing query parameters.
3. Page 1 removes the `page` parameter.
4. Caller-owned URL mode does not call `history.replaceState` or provide component-generated links.
5. Loading scope state and explicit loading state both show the loading control.
6. One-page results omit the control by default.
7. `reserveSpace` retains the control's layout box while keeping it inaccessible and non-interactive.
8. Scroll position is restored after a page selection.
9. Page links and in-place history updates resolve to the same address.

Browser globals such as `window.history`, `window.scrollY`, `window.scrollTo`, and timers should be mocked or provided by the test environment. Tests should also verify that asynchronous rendering does not cause a page selection to change the intended scroll position.

## Failure Modes and Troubleshooting

### The URL loses filters after pagination

Check whether the caller is rebuilding the URL independently. In component-owned mode, the current query string is copied before changing only `page`. If the caller owns a schema, use `syncUrl={false}` and make the caller the single URL writer.

### Page 1 produces a duplicate URL

The intended behavior is to remove `page` for page 1. Confirm that the component is using its generated `pageHref` and that the caller is not separately forcing `page=1`.

### The pager disappears while data loads

Ensure that the loading scope surrounds the list and pager, or pass `loading={true}` while the request is unresolved. The loading path is designed to render the pager skeleton even when the page count is temporarily zero.

### The list jumps to the top after changing page

Unified Pagination restores the scroll position after a zero-delay render opportunity. If a surrounding component performs its own navigation or scroll reset, that behavior may override the restoration. Avoid competing scroll effects or coordinate them with the page-change callback.

### A one-page list causes layout shift

Use `reserveSpace={true}` when the surrounding layout benefits from a stable pager row. The reserved control uses the actual pagination dimensions and therefore avoids a manually maintained spacer height.

## Dependency Summary

The module's direct conceptual dependencies are:

- **Pagination control:** renders numeric page navigation and loading presentation.
- **Navigation shims:** provide pathname and search parameters through the host application's routing integration.
- **Search-parameter utility:** creates a path-plus-query address.
- **Loading scope:** propagates parent loading state to the pager.
- **Browser history and scroll APIs:** provide in-place URL updates and scroll retention.

The module does not publish an artifact of its own. It is provided through the pinned `@flamingo-stack/openframe-frontend-core` dependency used by OpenFrame OSS Frontend.

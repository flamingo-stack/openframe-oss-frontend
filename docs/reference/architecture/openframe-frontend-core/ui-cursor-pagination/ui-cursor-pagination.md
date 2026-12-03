# Ui Cursor Pagination

Ui Cursor Pagination is a reusable cursor-based pagination control supplied by the OpenFrame Frontend Core library. It presents the current result count, provides navigation to the next and previous result windows, and optionally exposes a reset action that returns the list to its first page.

The module is consumed at runtime by applications in the OpenFrame OSS Frontend repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in [the OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/cursor-pagination.tsx).

## Module Purpose

The Ui Cursor Pagination module separates pagination presentation from data retrieval. A parent list owns the cursor state and fetches data; the pagination control renders that state and calls parent-provided callbacks when a user requests another page.

The module supports two presentation levels:

- `CursorPagination` provides result information, text-labelled navigation, loading treatment, compact sizing, and configurable reset presentation.
- `CursorPaginationSimple` provides icon-only navigation for dense toolbars or compact list headers.
- `cursorPaginationText` provides the shared, pure formatting logic for result summaries.
- `CursorPaginationProps` defines the contract between the pager and its parent.

## Architecture Overview

The implementation is a client-side React module. It uses the shared button primitive, loading-scope context, text skeleton, class-name utility, and Lucide icons from the library. It does not fetch data or retain cursor history itself.

```mermaid
flowchart LR
    Parent["Paged List Parent"] -->|"cursor state and callbacks"| Pager["CursorPagination"]
    Parent -->|"cursor state and callbacks"| Simple["CursorPaginationSimple"]
    Pager --> Text["cursorPaginationText"]
    Pager --> Loading["useLoadingScope"]
    Pager --> Skeleton["TextLineSkeleton"]
    Pager --> Button["Button primitive"]
    Simple --> Button
    Pager --> Icons["Navigation icons"]
    Simple --> Icons
```

## Components And Responsibilities

### CursorPagination

`CursorPagination` is the full pagination control. It renders a horizontal layout containing an optional informational line and a navigation-button group.

Its main responsibilities are:

1. Combine the explicit `loading` prop with the surrounding loading scope.
2. Decide whether the count line should display a skeleton.
3. Format the current result summary through `cursorPaginationText`.
4. Pass the current page's `endCursor` to `onNext` when next-page navigation is valid.
5. Pass the current page's `startCursor` to `onPrevious` when previous-page navigation is valid.
6. Invoke `onReset` when the reset control is selected.
7. Disable controls when the relevant page is unavailable or a read is in progress.
8. Apply compact styling and responsive hiding of button labels when requested.

### CursorPaginationSimple

`CursorPaginationSimple` is an icon-only variant. It retains the same high-level navigation choices but omits count text and cursor props. The parent callback receives an empty string for next and previous navigation, so the parent is expected to obtain cursor state through another mechanism or use the callback merely as a navigation signal.

The reset action does not receive an argument. When no reset callback is supplied, the previous button is rendered only if both `hasPreviousPage` and `onPrevious` are available.

### cursorPaginationText

`cursorPaginationText` is a pure formatter used by the full control. It returns `null` when `currentCount` is absent or zero. Otherwise, it selects one of four summaries:

- A range, such as `21–40 of 340 devices`, when `rangeStart` is a positive value and `totalCount` is known.
- A range without a total, such as `21–40 devices`, when `rangeStart` is positive and `totalCount` is unavailable.
- `Showing 20 of 340 devices` when a total is known but no positive range start is supplied.
- `Showing 20+ devices` when more results may exist but the total is unknown.
- `Showing 20 devices` when the current page is the final page and the total is unknown.

The current component calls the formatter without `rangeStart`, so the full control currently displays count-based summaries. Consumers that need range-based text can call the formatter independently.

## Component Interaction

The following flow describes a normal next-page interaction. The parent owns the request and updates the pager after the response arrives.

```mermaid
sequenceDiagram
    participant User
    participant Pager as CursorPagination
    participant Parent as Paged List
    participant API as Cursor API
    User->>Pager: Select Next
    Pager->>Pager: Check hasNextPage and endCursor
    Pager->>Parent: onNext(endCursor)
    Parent->>API: Request page after cursor
    API-->>Parent: Items and next-page metadata
    Parent-->>Pager: Render updated props
    Pager-->>User: Show updated count and controls
```

## Data And Control Flow

Cursor pagination uses opaque cursor values rather than numeric page indexes. The control never interprets a cursor; it only validates that the relevant cursor is present before passing it to the parent callback.

```mermaid
flowchart TD
    State["Current page state"] --> NextCheck{"Next page available?"}
    NextCheck -->|"No"| NextDisabled["Next disabled"]
    NextCheck -->|"Yes"| CursorCheck{"End cursor present?"}
    CursorCheck -->|"No"| NextDisabled
    CursorCheck -->|"Yes"| NextCallback["Call onNext(endCursor)"]
    State --> PreviousCheck{"Previous navigation configured?"}
    PreviousCheck -->|"No"| NoPrevious["Previous or reset not rendered"]
    PreviousCheck -->|"Yes"| PreviousState{"Previous page available?"}
    PreviousState -->|"No"| PreviousDisabled["Previous disabled"]
    PreviousState -->|"Yes"| PreviousCursor["Require start cursor"]
    PreviousCursor --> PreviousCallback["Call onPrevious(startCursor)"]
    State --> ResetCheck{"Reset callback configured?"}
    ResetCheck -->|"Yes"| ResetAction["Call onReset()"]
    ResetCheck -->|"No"| PreviousCheck
```

## Public API

### CursorPaginationProps

| Property | Type | Purpose |
| --- | --- | --- |
| `hasNextPage` | `boolean` | Determines whether the next button is enabled. |
| `hasPreviousPage` | `boolean` | Determines whether previous navigation is available when no reset callback is supplied. |
| `isFirstPage` | `boolean` | Disables reset while already at the first page. Defaults to `true`. |
| `startCursor` | `string \| null` | Cursor passed to `onPrevious` when previous navigation is selected. |
| `endCursor` | `string \| null` | Cursor passed to `onNext` when next navigation is selected. |
| `currentCount` | `number` | Number of records in the current result window. Also controls whether the count line is considered known. |
| `totalCount` | `number \| null` | Optional total number of records. |
| `itemName` | `string` | Noun used in the summary. Defaults to `items`. |
| `loading` | `boolean` | Explicitly marks the pager as reading a page. Defaults to `false`. |
| `onNext` | `(cursor: string) => void` | Handles next-page navigation. |
| `onPrevious` | `(cursor: string) => void` | Handles previous-page navigation. |
| `onReset` | `() => void` | Handles reset-to-first-page navigation. |
| `className` | `string` | Adds consumer styling to the outer container. |
| `showInfo` | `boolean` | Shows or hides the count line. Defaults to `true`. |
| `compact` | `boolean` | Uses reduced vertical spacing, smaller buttons, and responsive label hiding. |
| `resetButtonLabel` | `string` | Visible reset label in the full control. Defaults to `First`. |
| `resetButtonIcon` | `'home' \| 'rotate'` | Selects the reset icon. Defaults to `home`. |

Optional properties are intentionally permissive so the component can support forward-only pagination, reset-based navigation, or a conventional previous/next pair.

## Rendering And State Rules

### Loading State

The effective loading state is true when either the `loading` prop is true or the surrounding `useLoadingScope` reports a loading operation.

When loading is active and `currentCount` is not known, the full control enters skeleton mode:

- The informational line becomes a `TextLineSkeleton`.
- The real navigation buttons remain visible so layout does not shift.
- The navigation group is inert and marked as hidden from assistive technology.
- The buttons do not invoke navigation.

When loading is active but `currentCount` is already available, the count remains visible and the buttons are disabled. This preserves useful context during a subsequent page read.

### Next Navigation

The full control calls `onNext(endCursor)` only when all three conditions hold:

1. `hasNextPage` is true.
2. `endCursor` is a non-empty value.
3. `onNext` is supplied.

The button is disabled whenever `hasNextPage` is false or loading is active. The callback itself also protects against missing cursor data, so the control does not issue an incomplete cursor request.

### Previous Navigation

When `onReset` is supplied, the full control renders reset instead of previous navigation. Otherwise, previous navigation is rendered only when `hasPreviousPage` is defined and `onPrevious` is supplied.

The full previous handler calls `onPrevious(startCursor)` only when a previous page is available, a start cursor exists, and a callback is provided. In the simple variant, the previous callback receives `''`, matching that component's signal-style API.

### Reset Navigation

The reset button is available only when `onReset` is supplied. It is disabled on the first page or while loading. Its label is configurable in the full control, while the simple control uses an icon-only button with the accessible label `First`.

## Layout And Accessibility

The full control uses a flexible row with space between the information and navigation regions. Non-compact mode uses more vertical padding; compact mode uses smaller controls and hides text labels below the component's medium content breakpoint while retaining accessible `aria-label` values.

The controls expose explicit labels:

- `Go to first page`
- `Go to previous page`
- `Go to next page`
- `First`, `Previous`, and `Next` in the simple icon-only variant

During initial loading, the navigation group uses inert behavior and `aria-hidden` so a skeleton-looking pager cannot be activated or announced as interactive content.

## Integration Pattern

A consuming list should keep the cursor and response metadata outside the pager. A typical integration has the following responsibilities:

1. Request the initial result window without a cursor.
2. Store the returned `startCursor`, `endCursor`, `hasNextPage`, and any previous-page metadata.
3. Render `CursorPagination` with the current metadata.
4. Use `onNext` to request the next window after the supplied cursor.
5. Use `onPrevious` to request the previous window before the supplied cursor, when supported by the API.
6. Use `onReset` to clear cursor history and request the initial window.
7. Set `loading` around each request and preserve the current count when possible.

```typescript
<CursorPagination
  hasNextPage={pageInfo.hasNextPage}
  hasPreviousPage={pageInfo.hasPreviousPage}
  isFirstPage={isFirstPage}
  startCursor={pageInfo.startCursor}
  endCursor={pageInfo.endCursor}
  currentCount={rows.length}
  totalCount={totalCount}
  itemName="devices"
  loading={isLoading}
  onNext={loadAfter}
  onPrevious={loadBefore}
  onReset={resetToFirstPage}
/>
```

The example illustrates the component contract only. The actual request implementation, cursor history policy, error handling, and response shape belong to the consuming list.

## Dependency Boundaries

The module has a narrow dependency boundary:

- `Button` supplies variants, sizes, icons, disabled behavior, and button styling.
- `useLoadingScope` allows a surrounding loading context to coordinate pager state.
- `TextLineSkeleton` supplies the count-line loading placeholder.
- `cn` merges conditional classes with consumer-provided classes.
- Lucide supplies the chevron, reset, and home icons.

The pager does not depend on a specific API client, GraphQL schema, table implementation, or application route. This makes it suitable for devices, tickets, logs, knowledge-base lists, and other cursor-backed collections.

## Process States

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Reading: User requests a page
    Reading --> ReadingWithCount: Count is already known
    Reading --> InitialSkeleton: Count is unknown
    ReadingWithCount --> Ready: Response received
    InitialSkeleton --> Ready: Response received
    Ready --> FirstPage: Reset completed
    FirstPage --> Ready: Next page available
```

## Operational Considerations

### Cursor Validity

Cursors are treated as opaque strings. The parent should pass the cursor returned by the data source without attempting to derive or increment it in the UI layer.

### Dataset Changes

Cursor results can become stale when records are inserted, deleted, or reordered. The parent should decide whether a reset is required after filter, sort, tenant, or query changes. The pager itself does not invalidate cursor state.

### Totals And Counts

`totalCount` is optional because many cursor APIs expose page information without a complete count. The text formatter communicates that distinction with either `Showing N+ ...` or `Showing N ...`.

### Empty Pages

A zero or missing `currentCount` produces no count text. The parent should render an empty-state message for an empty result set rather than relying on the pager to describe it.

### Loading And Errors

The component only represents loading. Request failures, retry controls, stale data, and error messages must be implemented by the parent list. A failed request should not silently advance the cursor state.

## Testing Guidance

Tests for consumers and library maintainers should cover:

- Next navigation passes `endCursor`.
- Previous navigation passes `startCursor`.
- Missing cursors prevent the full control from invoking navigation callbacks.
- Reset replaces previous navigation when `onReset` is supplied.
- Buttons disable during loading and when the corresponding page is unavailable.
- Initial loading renders the count skeleton and inert navigation region.
- Loading with an existing count preserves the count text.
- `cursorPaginationText` formats known totals, unknown totals, ranges, and absent counts.
- Compact mode keeps accessible labels even when visible text is hidden.
- `CursorPaginationSimple` emits its documented empty-string navigation signal.

## Source And Ownership

The Ui Cursor Pagination implementation belongs to the `@flamingo-stack/openframe-frontend-core` library rather than the application repository. The OpenFrame OSS Frontend application consumes that library artifact at the pinned package reference recorded for the repository. Changes to behavior, public props, or styling should therefore be coordinated with the library source and its downstream application usage.

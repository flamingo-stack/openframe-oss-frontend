# Results Count

The Results Count module provides a compact, reusable summary for paginated result lists. It reports the visible range and total number of results, uses singular or plural wording for supported result types, and optionally displays a sorting description. While the list is loading, it preserves the row's layout with a matching skeleton instead of removing the count area.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this repository's web application. The documented source is [`results-count.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/results-count.tsx).

## Purpose and Scope

Results Count is a presentation component for list and search interfaces that already know pagination state. It does not fetch data, calculate a total from records, own pagination controls, or determine sorting. The parent supplies those values through `ResultsCountProps`.

Its responsibilities are to:

- Render a range in the form `Showing start-end of total type`.
- Convert the one supported result type into the correct singular or plural label.
- Append an optional sorting message after the count.
- Hide the completed-state row when the total is zero.
- Render a layout-preserving loading skeleton while the surrounding loading scope is active.

## Architecture Overview

The component sits at the boundary between a paginated data view and the shared loading primitives in the OpenFrame OSS Library.

```mermaid
flowchart LR
    Parent["Paginated List Parent"] -->|"currentPage, pageSize, totalResults"| Results["ResultsCount"]
    Parent -->|"resultType, sortingMessage"| Results
    Results --> Loading["useLoadingScope"]
    Results --> Skeleton["ResultsCountSkeleton"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    Results --> Output["Count Row"]
    Loading -->|"loading"| Skeleton
    Loading -->|"ready"| Output
```

### Module Boundary

The Results Count module is implemented in the shared OpenFrame OSS Library rather than in application-specific list pages. This keeps count formatting consistent across consumers while allowing each page to provide its own pagination and sorting state.

The module has two rendering paths:

1. **Ready path**: calculates and displays the range using the supplied page and total values.
2. **Loading path**: displays the same row structure with number-shaped skeletons.

The zero-result case is a third terminal behavior: after loading completes, the component returns no markup when `totalResults` is `0`.

## Core Components

### `ResultsCount`

`ResultsCount` is the public client component. It reads the loading state, handles the empty-result case, calculates the visible range, selects the result label, and renders the count row.

Source identity: `openframe-oss-lib.openframe-frontend-core.src.components.results-count::ResultsCount`.

### `ResultsCountProps`

`ResultsCountProps` defines the input contract for `ResultsCount`.

Source identity: `openframe-oss-lib.openframe-frontend-core.src.components.results-count::ResultsCountProps`.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `currentPage` | `number` | Yes | One-based page number used to calculate the first displayed result. |
| `pageSize` | `number` | Yes | Maximum number of results represented by one page. |
| `totalResults` | `number` | Yes | Total number of results across all pages. |
| `resultType` | `'vendors' \| 'posts'` | Yes | Selects the noun used in the rendered message. |
| `sortingMessage` | `string` | No | Optional text appended after a bullet, such as a description of the active sort. |

### `ResultsCountSkeleton`

`ResultsCountSkeleton` is an internal helper. It is not exported as part of the module's public API. It reuses the same row and text classes as the ready state and replaces both numeric values with inline `TextLineSkeleton` elements.

## Rendering Behavior

### Ready State

When `useLoadingScope()` is false and `totalResults` is greater than zero, the component computes:

- `startIndex = (currentPage - 1) * pageSize + 1`
- `endIndex = min(currentPage * pageSize, totalResults)`

It then renders the selected range and total. For example, page two with a page size of twenty and a total of forty-five produces `Showing 21-40 of 45 vendors`.

The end index is clamped to `totalResults`, so a final partial page does not claim results that do not exist.

### Singular and Plural Labels

The private `resultLabel` helper supports two result types:

| `resultType` | One result | More than one result |
| --- | --- | --- |
| `vendors` | `vendor` | `vendors` |
| `posts` | `post` | `posts` |

Pluralization is based on `totalResults === 1`, not on the size of the current page. This means a one-result dataset is labeled singular even if the caller supplies a page size larger than one.

### Sorting Message

When `sortingMessage` is a non-empty truthy string, the component appends it to the count in an accent-colored span:

`Showing 1-10 of 27 posts • Sorted by relevance`

The separator is presentation-only text. Sorting remains controlled by the parent list and is not interpreted by Results Count.

### Empty State

After loading completes, `totalResults === 0` causes `ResultsCount` to return `null`. The component therefore does not compete with an empty-state component for the same vertical space. A parent list should render its own empty-state experience when no results are available.

### Loading State

When `useLoadingScope()` returns true, Results Count renders `ResultsCountSkeleton` before evaluating the empty-result branch. This ensures that an unknown count is represented by a stable row rather than by a blank gap.

The skeleton keeps the words `Showing`, `of`, the plural result label, and the optional sorting message. Only the two numeric positions become inline bars. The skeleton is marked `aria-hidden` because it is a visual placeholder and should not be announced as actual result data.

## Data Flow

```mermaid
flowchart TD
    Input["Pagination and List State"] --> LoadingCheck["Read Loading Scope"]
    LoadingCheck -->|"loading"| LoadingRow["Render Loading Row"]
    LoadingRow --> NumberBars["Render Two Text Skeletons"]
    LoadingCheck -->|"ready"| TotalCheck["Check Total Results"]
    TotalCheck -->|"zero"| EmptyOutput["Render Nothing"]
    TotalCheck -->|"positive"| Range["Calculate Start and End"]
    Range --> Label["Choose Singular or Plural Label"]
    Label --> Sort["Append Optional Sorting Message"]
    Sort --> ReadyOutput["Render Count Row"]
```

## Process Flow

```mermaid
sequenceDiagram
    participant Parent as Paginated List
    participant Count as ResultsCount
    participant Scope as Loading Scope
    participant Skeleton as Results Count Skeleton

    Parent->>Count: Provide pagination and result props
    Count->>Scope: Read loading status
    alt List is loading
        Scope-->>Count: Loading is active
        Count->>Skeleton: Render placeholder row
        Skeleton-->>Parent: Preserve layout with number bars
    else List is ready
        Scope-->>Count: Loading is inactive
        Count->>Count: Check total results
        alt Total is zero
            Count-->>Parent: Render nothing
        else Total is positive
            Count->>Count: Calculate range and label
            Count-->>Parent: Render result summary
        end
    end
```

## Styling and Layout Contract

The implementation centralizes three class constants:

- `RESULTS_COUNT_ROW_CLASS`: `mb-6`, defining the row's bottom spacing.
- `RESULTS_COUNT_TEXT_CLASS`: `text-ods-text-secondary text-h6`, defining the main count typography and secondary text color.
- `RESULTS_COUNT_SORTING_CLASS`: `ml-2 text-ods-accent`, separating and accenting the sorting message.

The skeleton intentionally uses the same row and text classes as the ready state. Changes to the count row's size should therefore be applied consistently to both paths so loading does not cause layout shift.

## Usage Pattern

A parent list supplies the pagination state and owns the list content and empty state:

```tsx
<ResultsCount
  currentPage={page}
  pageSize={pageSize}
  totalResults={totalResults}
  resultType="posts"
  sortingMessage="Sorted by relevance"
/>
```

The parent is responsible for keeping the values coherent. In particular:

- `currentPage` is expected to be one-based.
- `pageSize` should describe the same page size used to fetch or slice the list.
- `totalResults` should represent the complete result set, not only the current page.
- `resultType` must be one of the two supported literal values.
- Empty-state content should be rendered outside Results Count when the total is zero.

## Integration and Dependencies

The component has two direct implementation dependencies from the shared library:

| Dependency | Role |
| --- | --- |
| `useLoadingScope` from `./ui/loading-scope` | Determines whether the surrounding result list is still being read. |
| `TextLineSkeleton` from `./loading/unified-skeleton` | Draws the two number placeholders in the loading row. |

Because the file begins with `'use client'`, the component is intended for a client-rendered React boundary. Consumers must provide the loading-scope context expected by the shared loading system when they want the loading branch to activate.

At the repository level, the frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package reference recorded for this application. Results Count therefore follows the shared library's release and compatibility lifecycle rather than being an independently published application component.

## Accessibility Considerations

- The ready-state count is ordinary text in a paragraph, making it available to assistive technologies as page content.
- The loading row uses `aria-hidden` so placeholder bars are not announced as if they were actual counts.
- The component does not add live-region behavior. If a product requires announcements when filtering or pagination changes, the parent list or surrounding page should provide that behavior.
- The component does not expose interactive controls. Pagination, filtering, and sorting controls remain separate concerns.

## Edge Cases and Maintenance Notes

- A final page with fewer records is handled by clamping `endIndex` to `totalResults`.
- A total of one changes the noun to singular while all other positive totals use the plural label.
- A zero total produces no count row only after loading has finished; loading still shows the skeleton first.
- The implementation assumes valid pagination inputs. It does not clamp invalid page numbers, page sizes, or negative totals.
- Adding a new result type requires updating both the `ResultsCountProps['resultType']` union and the `resultLabel` helper.
- If the displayed copy changes, update the ready and skeleton paths together so their structure remains aligned.

## Summary

Results Count is a small but shared pagination presentation primitive. It turns caller-owned pagination data into consistent range copy, preserves layout during loading, handles singular and plural nouns for vendors and posts, and deliberately leaves fetching, sorting, pagination controls, and empty-state presentation to its parent.
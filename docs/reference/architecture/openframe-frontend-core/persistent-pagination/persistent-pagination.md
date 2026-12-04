# Persistent Pagination

Persistent Pagination is a reusable pagination presentation layer from the `@flamingo-stack/openframe-frontend-core` library. It keeps pagination controls in the document flow while page data is loading or when a query returns no results, preserving layout stability and communicating the current pagination state to users and assistive technologies.

The module is consumed by the frontend application through the shared OpenFrame frontend core artifact. Its implementation is available in the [Persistent Pagination source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/persistent-pagination.tsx).

## Purpose and Scope

Persistent Pagination addresses a common list-page problem: removing pagination while a request is in flight causes the page layout to shift and hides the user's current page context. Instead, the module keeps the navigation region mounted and changes its interaction and visual state.

The module provides:

- `PersistentPagination`, a generic wrapper around caller-provided pagination controls.
- `PersistentPaginationWrapper`, an opinionated wrapper that renders the shared `UnifiedPagination` component.
- `usePaginationLoading`, a small state-and-metadata hook for pagination consumers.

The module does not fetch records, calculate page contents, or own query state. The consuming page remains responsible for loading data, calculating `currentPage` and `totalPages`, and handling page changes.

## Architecture Overview

Persistent Pagination sits between a data-driven list page and a concrete pagination control. The generic component preserves caller-owned controls, while the enhanced wrapper supplies `UnifiedPagination` directly.

```mermaid
flowchart LR
    Page["List Page"] --> State["Pagination State"]
    State --> Wrapper["PersistentPaginationWrapper"]
    State --> Generic["PersistentPagination"]
    Wrapper --> Unified["UnifiedPagination"]
    Generic --> Controls["Caller Pagination Controls"]
    State --> Data["List Data Request"]
    Data --> State
```

### Component Responsibilities

| Component | Responsibility | Key Behavior |
| --- | --- | --- |
| `PersistentPagination` | Decorates existing controls | Keeps children mounted, disables pointer interaction during loading, announces status, and applies a configurable opacity transition. |
| `PersistentPaginationWrapper` | Provides a ready-to-use pager | Normalizes no-result pages, renders `UnifiedPagination`, and coordinates opacity with the loading scope. |
| `usePaginationLoading` | Exposes derived pagination metadata | Determines whether a pager should be shown and returns accessibility-oriented attributes and a loading message function. |
| `UnifiedPagination` | Renders shared controls | Supplies the actual page navigation UI used by the enhanced wrapper. |
| `useLoadingScope` | Coordinates loading presentation | Allows the wrapper to avoid dimming when the surrounding loading scope already renders a full-strength pagination skeleton. |

## Component Interaction

The following sequence describes the enhanced wrapper during a page change.

```mermaid
sequenceDiagram
    participant User
    participant Page as List Page
    participant Pager as Persistent Pagination Wrapper
    participant Request as Data Request
    participant Control as Unified Pagination
    User->>Control: Selects another page
    Control->>Page: Calls onPageChange(page)
    Page->>Request: Starts page request
    Page->>Pager: Sets isLoading to true
    Pager->>Pager: Disables pointer interaction
    Pager-->>User: Keeps navigation visible and announces loading
    Request-->>Page: Returns page data
    Page->>Pager: Sets isLoading to false
    Pager-->>User: Restores normal interaction
```

## `PersistentPagination`

`PersistentPagination` is the lower-level component. It accepts arbitrary pagination content as `children`, making it suitable when an application already has a specialized pagination control or needs to add behavior that is not part of `UnifiedPagination`.

### Inputs

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `isLoading` | `boolean` | Required | Indicates whether the associated page request is in progress. |
| `children` | `ReactNode` | Required | Pagination controls to keep visible. |
| `currentPage` | `number` | Required | Current page number used in the loading announcement. |
| `totalPages` | `number` | Required | Total page count used in the loading announcement. |
| `className` | `string` | None | Additional CSS classes for the outer navigation region. |
| `disabledOpacity` | `number` | `0.5` | Outer opacity while loading. The intended range is 0 to 1. |
| `transitionDuration` | `number` | `300` | Transition duration in milliseconds. |
| `showLoadingState` | `boolean` | Not applied | Declared in the prop interface, but not read by the implementation. Consumers should use `isLoading` to control loading behavior. |

### Rendering and Interaction Behavior

The component always renders its outer navigation container. When `isLoading` is true:

1. The outer container receives `pointer-events-none`, preventing interaction without removing the controls from the layout.
2. The opacity changes to `disabledOpacity`.
3. The container exposes `aria-busy="true"` and `data-loading="true"`.
4. A visually hidden polite live-region announcement reports the current page and total page count.
5. The inner controls receive `aria-hidden="true"` and a `cursor-not-allowed` class.
6. No loading overlay is rendered; loading feedback is expected to come from the surrounding page content or skeletons.

When loading ends, the container returns to full opacity and normal pointer behavior while retaining the same layout position.

```mermaid
flowchart TD
    Start["Render Persistent Pagination"] --> Loading{"isLoading?"}
    Loading -->|"No"| Ready["Full opacity and interactive layout"]
    Loading -->|"Yes"| Disabled["Disable pointer interaction"]
    Disabled --> Announce["Expose busy state and live announcement"]
    Announce --> Dim["Apply disabled opacity"]
    Dim --> Keep["Keep controls mounted"]
    Ready --> Keep
```

## `PersistentPaginationWrapper`

`PersistentPaginationWrapper` is the higher-level component for pages that use the shared `UnifiedPagination` control. It accepts page state and an optional page-change callback, then supplies normalized values to the shared control.

### Inputs

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `isLoading` | `boolean` | Required | Disables the pager while the page request is active. |
| `currentPage` | `number` | Required | Current page supplied by the consuming page. |
| `totalPages` | `number` | Required | Total page count supplied by the consuming page. |
| `onPageChange` | `(page: number) => void` | Optional | Callback passed to `UnifiedPagination` when results exist. |
| `className` | `string` | None | Additional CSS classes for the outer region. |
| `variant` | `'vendor' \| 'blog'` | Optional | Declared for API compatibility, but not used by the implementation. |

### Result and Loading Normalization

The wrapper intentionally renders a pager in all states:

- When `totalPages` is greater than zero, it passes through `currentPage` and `totalPages`.
- When `totalPages` is zero, it renders page 1 of 1 as a disabled visual placeholder. This preserves the layout and avoids passing an invalid zero-page value to `UnifiedPagination`.
- When loading, it disables pointer interaction and marks the navigation region as busy.
- When there are no results and the page is not loading, it disables pointer interaction, uses reduced opacity, and announces that pagination is unavailable.
- When a loading scope is active, it keeps the wrapper at full opacity so it does not add a second dimmed visual rhythm to an existing skeleton.

The wrapper passes an empty function to `UnifiedPagination` when there are no results. This keeps the control callback defined while the outer wrapper prevents interaction.

## `usePaginationLoading`

`usePaginationLoading` provides derived values for consumers that render their own pagination structure.

```typescript
const {
  shouldShowPagination,
  paginationProps,
  getLoadingMessage,
} = usePaginationLoading(isLoading, currentPage, totalPages);
```

### Returned Values

| Value | Description |
| --- | --- |
| `shouldShowPagination` | `true` when there is more than one page or when loading is active. This allows a consumer to keep pagination visible during an in-flight request even if the currently known page count is not greater than one. |
| `paginationProps` | Attribute map containing `aria-busy`, `data-loading`, `data-current-page`, and `data-total-pages`. |
| `getLoadingMessage()` | Returns `Loading page X of Y` while loading and `Page X of Y` otherwise. |

The hook does not perform side effects, start requests, or manage React state. It is a pure adapter from pagination inputs to presentation metadata.

## Loading State Model

The module distinguishes three user-visible states.

| State | Interaction | Opacity | Announcement | Control rendering |
| --- | --- | --- | --- | --- |
| Ready with results | Enabled | Full | None from the wrapper | Actual page range |
| Loading | Disabled | Component-specific or loading-scope controlled | Current page and total pages | Actual range, or normalized range if no results are known yet |
| No results and not loading | Disabled | Reduced | No results available | Page 1 of 1 placeholder |

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: request starts
    Loading --> Ready: request succeeds
    Ready --> Empty: total pages becomes zero
    Empty --> Loading: request starts
    Loading --> Empty: request completes with no results
    Empty --> Ready: results become available
```

## Accessibility and Layout Stability

The module treats pagination as a persistent navigation landmark:

- The outer container uses `role="navigation"` and `aria-label="Pagination"`.
- Loading is exposed with `aria-busy`.
- Status announcements use a visually hidden `role="status"` element with `aria-live="polite"`, avoiding an intrusive interruption.
- The generic component hides its inner controls from the accessibility tree during loading with `aria-hidden` while the status message explains why interaction is unavailable.
- Pointer interaction is disabled without unmounting the controls, which prevents layout shifts and preserves the user's visual context.

Keyboard behavior is delegated to the child pagination control. The wrapper prevents pointer interaction during loading, but consumers should ensure that their underlying control also respects disabled or busy semantics for keyboard activation when required by the surrounding UI.

## Data Flow and State Ownership

Persistent Pagination is presentation-oriented. A consuming list page typically owns the request lifecycle and derives the pagination values.

```mermaid
flowchart TD
    Query["Filters and route state"] --> Request["Fetch page data"]
    Request --> Result["Rows and page metadata"]
    Result --> PageState["currentPage and totalPages"]
    PageState --> Pager["Persistent Pagination"]
    PageState --> List["List or table content"]
    Pager -->|"onPageChange"| Query
```

A page should update its loading flag before starting a request and clear it after the request settles. It should also reset or clamp the current page when filters change if the backend reports fewer pages than the previous selection. Persistent Pagination does not perform that policy itself.

## Integration Guidance

### Use the Generic Component

Use `PersistentPagination` when the page already owns a pagination control or needs custom markup.

```tsx
<PersistentPagination
  isLoading={isLoading}
  currentPage={currentPage}
  totalPages={totalPages}
  disabledOpacity={0.5}
>
  <Pagination
    currentPage={currentPage}
    totalPages={totalPages}
    onPageChange={setCurrentPage}
  />
</PersistentPagination>
```

### Use the Enhanced Wrapper

Use `PersistentPaginationWrapper` when the page should use the shared `UnifiedPagination` implementation.

```tsx
<PersistentPaginationWrapper
  isLoading={isLoading}
  currentPage={currentPage}
  totalPages={totalPages}
  onPageChange={setCurrentPage}
/>
```

### Use the Hook for Custom Composition

Use `usePaginationLoading` when the page needs the state rules and attributes but must render a different navigation structure.

```tsx
const pagination = usePaginationLoading(isLoading, currentPage, totalPages);

return pagination.shouldShowPagination ? (
  <nav {...pagination.paginationProps} aria-label="Pagination">
    <span aria-live="polite">{pagination.getLoadingMessage()}</span>
    <CustomPagination currentPage={currentPage} totalPages={totalPages} />
  </nav>
) : null;
```

## Dependency Relationships

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by frontend applications in this repository. Its direct implementation dependencies are:

- `cn` for conditional class-name composition.
- `useLoadingScope` from the loading-scope UI utilities for coordinated loading presentation.
- `UnifiedPagination` for the concrete pagination control used by `PersistentPaginationWrapper`.
- React's `ReactNode` type for generic child content.

The module does not directly depend on a data-fetching client or a particular backend pagination protocol.

## Design Decisions and Trade-Offs

### Keep Controls Mounted

Unmounting pagination during loading would make the page shorter and can move content beneath the user's pointer or keyboard focus. Persistent rendering provides a stable landmark and predictable layout.

### Disable Rather Than Overlay

The implementation uses pointer-event blocking, opacity, cursor changes, and announcements instead of an overlay. This avoids covering list content and avoids competing with card or table skeletons.

### Normalize Empty Results

A zero-page response is represented visually as page 1 of 1, then disabled. This keeps the shared control within a valid display range while making the empty state explicit to assistive technologies.

### Coordinate with Loading Scope

The wrapper uses the surrounding loading scope to avoid dimming a pager that is already represented by a full-strength skeleton. The result is one loading visual treatment rather than stacked opacity and animation effects.

## Operational Considerations

- Keep `currentPage` and `totalPages` synchronized with the same request state used by the list content.
- Do not rely on `showLoadingState` or `variant` for behavior; both are present in the public interfaces but are not currently consumed by the implementation.
- Treat `totalPages = 0` as an empty-result presentation state rather than as a request error.
- Ensure a custom child control supports disabled or busy semantics if keyboard users must be prevented from activating it during loading.
- Keep loading announcements concise and avoid adding a second live region around the component unless the page has a distinct, non-duplicative status to report.

## Testing Considerations

Tests for consumers and future changes should cover:

1. Pagination remains mounted while `isLoading` changes from false to true.
2. Loading applies `pointer-events-none`, `aria-busy`, `data-loading`, and the expected opacity.
3. The current page and total pages appear in the loading announcement.
4. The wrapper passes normal page values when results exist.
5. The wrapper renders page 1 of 1 and disables interaction when `totalPages` is zero.
6. The wrapper announces no results when the empty state is not loading.
7. `usePaginationLoading` returns the expected visibility decision, attributes, and messages.
8. A loading scope prevents the wrapper from applying an additional dimming effect.
9. `onPageChange` is passed through when results exist and is safely defined for the no-results placeholder.

## Summary

Persistent Pagination provides stable, accessible pagination around asynchronous list content. It separates pagination state ownership from pagination presentation, preserves the navigation landmark during requests, normalizes empty results for shared controls, and coordinates visual loading behavior with the surrounding page. The generic component supports custom controls, the wrapper standardizes use of `UnifiedPagination`, and the hook exposes the same state model for custom compositions.

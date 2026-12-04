# Pagination

The Pagination module provides reusable React controls for navigating a finite, page-based list. It is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The module combines accessible page controls, progressive enhancement for crawlable page URLs, responsive page-slot calculation, and layout-preserving loading skeletons.

Source implementation: [pagination.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/pagination.tsx).

## Purpose and Scope

Pagination is responsible for the presentation and interaction of numbered pages. It does not fetch list data or own the current-page state. The consuming screen supplies the current page, total page count, and page-change callback.

The module supports two navigation modes:

- **Client-controlled buttons:** when no page URL builder is supplied, controls invoke `onPageChange` directly.
- **Progressively enhanced links:** when `getPageHref` is supplied, enabled controls render real links while ordinary clicks are intercepted for in-place navigation. Modified clicks remain browser-native, allowing users to open a page in a new tab or window.

During loading, the module replaces interactive controls with an inert skeleton that follows the same layout as the eventual pager.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["List screen"] --> Pager["Pagination"]
    Consumer --> State["Current page and total pages"]
    Consumer --> Callback["onPageChange callback"]
    Pager --> Slots["paginationSlots"]
    Pager --> Controls["Previous, page, and next controls"]
    Pager --> Loading["Loading scope or loading prop"]
    Loading --> Skeleton["PaginationSkeleton"]
    Controls --> Buttons["Button controls"]
    Controls --> Links["Optional page links"]
    Links --> Href["getPageHref"]
```

The public module is implemented in one source file. Its main responsibilities are separated into small internal pieces:

| Area | Responsibility |
| --- | --- |
| `Pagination` | Coordinates state supplied by the caller, page slots, controls, and loading behavior. |
| `paginationSlots` | Calculates visible page numbers and ellipsis markers. |
| `PaginationControl` | Renders a button or progressive-enhancement link for one destination. |
| `PaginationSkeleton` | Mirrors the pager geometry while list data is loading. |
| Structural exports | Provide reusable content, item, link, ellipsis, previous, next, and skeleton primitives. |

## Public API

### Pagination

`Pagination` is the primary component for a page-based list.

| Prop | Type | Description |
| --- | --- | --- |
| `currentPage` | `number` | One-based page currently displayed. |
| `totalPages` | `number` | Total number of available pages. |
| `onPageChange` | `(page: number) => void` | Callback invoked when a control requests another page. |
| `className` | `string` optional | Additional classes applied to the navigation wrapper. |
| `getPageHref` | `(page: number) => string` optional | Builds the canonical URL for a page. Its presence changes enabled controls into links. |
| `loading` | `boolean` optional | Forces the loading skeleton instead of interactive controls. |

The component renders a navigation landmark with an accessible `pagination` label. The current page uses `aria-current="page"`; previous and next controls expose descriptive accessible names.

### paginationSlots

`paginationSlots(currentPage, totalPages)` returns the numeric slot sequence used by both the live pager and its skeleton.

- When there are five or fewer pages, every page number is returned.
- For larger lists, the first and last pages are always included.
- Nearby pages are shown around the current page.
- `-1` and `-2` represent visual ellipsis slots and are not destination pages.
- At the beginning or end of a list, the nearby range expands to avoid unnecessary truncation.

The negative values are presentation markers rather than page numbers. Consumers should test for values below zero before treating a slot as a destination.

### PaginationSkeleton

`PaginationSkeleton` is exported for screens that need to render loading state explicitly. It uses the same page-slot algorithm and control dimensions as `Pagination`.

When no page count is known, it defaults to a ten-page shape on the first page. When a known count greater than one is available, it uses the supplied `totalPages` and `currentPage` to produce a closer approximation of the final layout.

### Structural Primitives

The module also exports reusable primitives:

- `PaginationContent` — an unordered-list container.
- `PaginationItem` — an individual list-item wrapper.
- `PaginationLink` — an outline icon-sized button primitive.
- `PaginationEllipsis` — an ellipsis with screen-reader text.
- `PaginationPrevious` — a previous-page button with an accessible label.
- `PaginationNext` — a next-page button with an accessible label.

These primitives are useful when a screen needs a custom pager composition. The higher-level `Pagination` component should be preferred when the standard page-range behavior is sufficient.

## Page-Range Algorithm

The page-range algorithm keeps navigation compact while preserving direct access to the boundaries.

```mermaid
flowchart TD
    Start["Receive current page and total pages"] --> Small{{"Five or fewer pages?"}}
    Small -->|"Yes"| All["Return every page number"]
    Small -->|"No"| Boundary["Add first page"]
    Boundary --> Range["Calculate nearby range"]
    Range --> Beginning{{"Near the beginning?"}}
    Beginning -->|"Yes"| ExpandStart["Expand range through page four"]
    Beginning -->|"No"| Ending{{"Near the end?"}}
    Ending -->|"Yes"| ExpandEnd["Shift range toward the last page"]
    Ending -->|"No"| EllipsisStart["Add leading ellipsis when needed"]
    ExpandStart --> EllipsisEnd["Add trailing ellipsis when needed"]
    ExpandEnd --> EllipsisStart
    EllipsisStart --> Last["Add last page"]
    EllipsisEnd --> Last
    All --> Render["Render controls"]
    Last --> Render
```

For example, a long list may produce a sequence equivalent to `1, -1, 6, 7, 8, -2, 20`. The live pager renders negative entries as ellipses, while positive entries become numbered controls.

## Interaction and Navigation Flow

The caller owns navigation state. A plain click either invokes the callback directly or is intercepted from a generated link. Modifier clicks are deliberately not intercepted so the browser can perform standard new-tab or new-window behavior.

```mermaid
sequenceDiagram
    participant User as User
    participant Pager as Pagination
    participant Control as Page control
    participant Consumer as List screen
    participant Browser as Browser
    User->>Pager: Select page control
    Pager->>Control: Render button or link
    alt Control is a button
        Control->>Consumer: onPageChange(page)
    else Control is a generated link
        alt Modifier click
            Control->>Browser: Follow href natively
        else Plain click
            Control->>Consumer: Prevent default and call onPageChange(page)
        end
    end
    Consumer->>Pager: Render with updated currentPage
```

### Previous and Next Controls

The previous control targets `currentPage - 1` and is disabled on page one. The next control targets `currentPage + 1` and is disabled on the final page. When links are enabled, previous and next links advertise `rel="prev"` and `rel="next"`, respectively.

Disabled controls render as buttons even when `getPageHref` exists. This prevents a control from exposing an `href` that does not correspond to a valid page.

## Loading Behavior

The pager switches to a skeleton when either `loading` is true or the surrounding loading scope reports that the page is being read. The skeleton is marked `aria-hidden` and inert, so placeholder controls are not exposed as interactive navigation to assistive technology.

```mermaid
stateDiagram-v2
    [*] --> Interactive
    Interactive --> Loading: loading prop or loading scope
    Loading --> Skeleton: draw matching placeholder geometry
    Skeleton --> Interactive: list read complete
```

The skeleton shares the navigation wrapper, list layout, control sizes, and slot calculation with the live pager. This prevents content movement when page data arrives. The page count is used when it is known and meaningful; otherwise the skeleton uses the module's widest default shape.

## Accessibility and Progressive Enhancement

The module builds accessibility into both live and loading states:

- A semantic navigation landmark identifies the pager as `pagination`.
- Page controls have labels such as `Page 3`, `Go to previous page`, and `Go to next page`.
- The selected page exposes `aria-current="page"`.
- Ellipses include visually hidden `More pages` text.
- Chevron-only controls include screen-reader text.
- Loading placeholders are hidden from assistive technology and cannot receive interaction.
- Generated page URLs allow crawlers without JavaScript to reach list pages.
- Users can open generated page links in a new tab or window through normal browser modifier-click behavior.

The URL builder must return a valid address for every enabled page. It should preserve the list's filters, sorting, tenant context, and other state needed to reproduce that page. The Pagination module does not construct or validate those URLs itself.

## Styling and Layout

The implementation uses shared button and class-merging utilities from the frontend core library. Previous and next controls use a larger neighbor size, while numbered controls use a slightly smaller page size. The list is horizontally centered and uses a consistent gap between items.

The ellipsis is non-interactive and occupies a page-sized slot. Keeping it in the same list structure as numbered controls makes the live pager and skeleton geometrically consistent.

## Integration Guidance

A typical consumer should:

1. Store the one-based current page in the screen or its query-state layer.
2. Obtain the total page count from the list response when available.
3. Fetch or select rows for the current page.
4. Pass a callback that updates page state and triggers the appropriate data refresh.
5. Optionally provide `getPageHref` when pages have canonical, shareable URLs.
6. Pass the screen's loading state to `loading`, or render within the library's loading scope.

Conceptually, the integration boundary is:

```typescript
<Pagination
  currentPage={currentPage}
  totalPages={totalPages}
  onPageChange={setCurrentPage}
  getPageHref={(page) => buildListUrl({ page })}
  loading={isLoading}
/>
```

The example shows the component contract only. The actual URL builder, state management, and data-fetching strategy belong to the consuming screen.

## Edge Cases and Maintenance Notes

- `totalPages <= 5` produces a complete list of page numbers.
- A one-page list still renders previous and next controls in the standard component; both are disabled because the current page is both the first and last page.
- Negative slot values are reserved markers and must not be passed to `onPageChange`.
- `currentPage` and `totalPages` should be valid one-based pagination values supplied by the caller.
- A generated URL should not be provided for a page that cannot be reached; the component handles boundary controls by rendering them as disabled buttons.
- Changes to `paginationSlots` affect both the live pager and the loading skeleton, so the two consumers should remain aligned.
- The module depends on shared button, link, loading-scope, skeleton, class-merging, and modifier-click behavior from `@flamingo-stack/openframe-frontend-core`; those dependencies are part of the consumed library artifact rather than implementations owned by this application.

## Dependency Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The Pagination module is therefore a library-provided UI capability used by application screens, while page state, list queries, and route construction remain application concerns.

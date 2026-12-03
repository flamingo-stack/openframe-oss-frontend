# Layout List Page Layout

The Layout List Page Layout module provides a standardized shell for list-oriented pages in OpenFrame. It combines page-level title and actions, a debounced search field, optional mobile filtering and sorting, error handling, and a caller-owned table or grid.

The module is implemented by the `ListPageLayout` component in the `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend. The component is marked deprecated in its source; new pages should use `PageLayout` from the same library instead.

## Module Scope

The module contains two public exports:

| Export | Kind | Purpose |
| --- | --- | --- |
| `ListPageLayout` | React component | Renders the list-page shell and coordinates search, mobile filters, sorting, and errors. |
| `ListPageLayoutProps` | TypeScript interface | Defines the configuration and callbacks required by the component. |

The source is maintained in the OpenFrame OSS Library rather than this application repository: [list-page-layout.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/list-page-layout.tsx).

## Architectural Role

Layout List Page Layout is a presentation and interaction boundary. It does not fetch list data, define table columns, perform filtering on the dataset, or own pagination. A page supplies those concerns through `children`, controlled search state, and mobile filter callbacks.

The component delegates the outer page structure to `ListPageContainer`. It delegates the mobile filter and sort surface to `FilterModal`, displays failures through `PageError`, and uses shared input, button, icon, and class-name utilities from the frontend core library.

```mermaid
flowchart TD
    Page["List page"] --> Layout["ListPageLayout"]
    Layout --> Container["ListPageContainer"]
    Layout --> Search["Debounced search input"]
    Layout --> MobileFilter["Mobile filter button and modal"]
    Layout --> Error["PageError"]
    Layout --> Content["Caller-owned table or grid"]
    MobileFilter --> FilterModal["FilterModal"]
    Container --> Header["Title and page actions"]
```

## Rendered Structure

Under normal conditions, the rendered structure is:

1. `ListPageContainer` establishes the page title, header actions, page actions, padding, background, and optional class name.
2. A search row renders an `Input` with a search icon.
3. When mobile filtering is configured, an icon button opens `FilterModal` on content-sized screens below the `content-md` breakpoint.
4. The caller-provided `children` render below the search controls. This is normally a table or grid with its own data and desktop filter behavior.

When `error` is truthy, the component returns `PageError` immediately and does not render the container, search controls, filter modal, or list content.

```mermaid
flowchart LR
    Input["Search input"] -->|"local text"| Local["Local search state"]
    Local -->|"500 ms debounce"| Debounced["Debounced search value"]
    Debounced -->|"onSearch(term)"| PageState["Page search state"]
    PageState -->|"searchValue prop"| Sync["Controlled-value synchronization"]
    Sync --> Input
    Filters["Filter groups or sort columns"] --> MobileButton["Mobile filter button"]
    MobileButton --> Modal["FilterModal"]
    Modal -->|"filter and sort callbacks"| PageState
```

## Public API

### Required Props

| Prop | Type | Description |
| --- | --- | --- |
| `title` | `string` | Page title passed to `ListPageContainer`. |
| `searchPlaceholder` | `string` | Placeholder text shown in the search input. |
| `searchValue` | `string` | Controlled search term owned by the parent page. |
| `onSearch` | `(term: string) => void` | Callback invoked after the local search value has remained unchanged for 500 milliseconds and differs from `searchValue`. |
| `children` | `React.ReactNode` | Main list content, such as a table or grid. |

### Page Presentation Props

| Prop | Type | Default | Description |
| --- | --- | --- |
| `headerActions` | `React.ReactNode` | Not set | Content aligned with the title in the page header. |
| `actions` | `PageActionButton[]` | Not set | Page actions passed to `ListPageContainer`. |
| `className` | `string` | Not set | Additional class name for the page container. |
| `padding` | `'none' \| 'sm' \| 'md' \| 'lg'` | `'sm'` | Container padding preset. |
| `background` | `'default' \| 'card' \| 'transparent'` | `'default'` | Container background preset. |
| `stickyHeader` | `boolean` | `false` | Makes the search row sticky and applies the ODS background, z-index, spacing, and negative margins needed to align it with the container. |

### Error Prop

| Prop | Type | Description |
| --- | --- | --- |
| `error` | `string \| null` | When truthy, replaces the complete list layout with `PageError` using the value as its message. |

An empty string and `null` are treated as no error because the component checks the prop for truthiness. The parent remains responsible for deciding which failures are represented by this message.

### Mobile Filter And Sort Props

| Prop | Type | Description |
| --- | --- | --- |
| `mobileFilterGroups` | `FilterGroup[]` | Filter group definitions supplied to `FilterModal`. |
| `onMobileFilterChange` | `(filters: DataTableFilters) => void` | Receives filter state changes from the mobile modal. |
| `currentMobileFilters` | `DataTableFilters` | Current mobile filter state shown by the modal. Defaults to an empty object when omitted. |
| `mobileSortConfig` | `SortConfig` | Sort columns and current sort configuration for the mobile modal. |
| `onMobileSort` | `(column: string, direction: SortDirection) => void` | Receives sort changes from the modal. |
| `mobileFilterTitle` | `string` | Optional title displayed by the mobile filter modal. |

The mobile filter experience is enabled when at least one filter group exists or `mobileSortConfig.columns` contains one or more columns. In that case, the filter button is rendered in the component tree but is visually restricted to mobile widths through the `content-md:hidden` class. The modal receives an empty callback when `onMobileFilterChange` is omitted, so pages should provide the callback for filters to have an effect.

## Search Behavior

Search uses a controlled-parent, locally responsive pattern:

1. `localSearchValue` is initialized from `searchValue`.
2. Typing updates only `localSearchValue`, allowing the input to respond immediately without requiring a parent render for every keystroke.
3. `useDebounce` produces a value after 500 milliseconds without a change.
4. An effect compares the debounced value with the current controlled `searchValue`.
5. If they differ, `onSearch` is called with the debounced term.
6. When the parent changes `searchValue` externally, the component synchronizes both its remembered prop value and local input value during render.

This design prevents a stale local value after a parent-side reset, route change, or externally applied search. It also avoids invoking `onSearch` when the debounced value already equals the controlled value.

```mermaid
sequenceDiagram
    participant User
    participant Layout as ListPageLayout
    participant Parent as Parent page
    User->>Layout: Types a search term
    Layout->>Layout: Updates localSearchValue
    Layout->>Layout: Waits 500 ms through useDebounce
    Layout->>Parent: Calls onSearch(debounced term)
    Parent->>Layout: Renders updated searchValue
    Layout->>Layout: Synchronizes local input value
```

## Mobile Filter And Sort Flow

The filter controls are designed as a mobile adaptation of a page's list controls rather than as a data-processing layer.

- The parent supplies filter groups, current filters, and optional sort configuration.
- The layout determines whether mobile filtering is enabled.
- The mobile button opens the modal and does not itself modify filter state.
- `FilterModal` emits filter and sort changes through the callbacks supplied by the parent.
- The parent applies those changes to its data request or list model and re-renders `currentMobileFilters` or `mobileSortConfig`.
- Closing the modal only changes the layout's local open state.

```mermaid
flowchart TD
    Config["Filter groups or sort columns"] --> Enabled{{"Mobile controls enabled?"}}
    Enabled -->|"No"| List["Render search and list content"]
    Enabled -->|"Yes"| Button["Show mobile filter button"]
    Button --> Open["Set modal open"]
    Open --> Modal["Render FilterModal"]
    Modal --> FilterChange["onMobileFilterChange(filters)"]
    Modal --> SortChange["onMobileSort(column, direction)"]
    FilterChange --> Parent["Parent updates list query or model"]
    SortChange --> Parent
    Parent --> Modal
```

## Error Handling

Error rendering has precedence over every other concern. If `error` is truthy, the component returns `PageError` before constructing the list container. This means:

- The search input is not available while the error is displayed.
- Mobile filter configuration is not rendered while the error is displayed.
- Existing list children are not mounted by this component while the error is displayed.
- Recovery is controlled by the parent changing `error` to `null`, an empty string, or another falsy value.

The component does not catch exceptions from children, callbacks, or data-loading code. Runtime failures outside the supplied error prop require the application's normal error-boundary or request-handling strategy.

## Layout And Responsive Behavior

`ListPageLayout` is intended to provide a consistent list-page composition across desktop and mobile surfaces.

- The search input grows to fill the available search-row width through `flex-1`.
- The mobile filter button uses an icon-only outline button with an accessible name of `Open filters`.
- The button is hidden at the `content-md` breakpoint and above, leaving larger-screen filter controls to the page content.
- With `stickyHeader` enabled, the search row becomes sticky at the top of its scroll context, receives z-index `20`, and uses ODS spacing variables for its padding and offsets.
- `padding` and `background` are passed unchanged to `ListPageContainer`, so the outer page remains responsible for selecting the appropriate surface treatment.

The component itself does not impose a table layout, grid layout, virtualization strategy, pagination model, or desktop filter implementation. Those remain responsibilities of `children` and the parent page.

## Dependency Responsibilities

| Dependency | Responsibility in this module |
| --- | --- |
| `useDebounce` | Delays propagation of search input changes. |
| `cn` | Combines conditional class names for the search row. |
| `SearchIcon` | Identifies the search field visually. |
| `Filter02Icon` | Identifies the mobile filter action visually. |
| `Button` | Provides the mobile filter trigger. |
| `Input` | Provides the controlled search field and search adornment. |
| `FilterModal` | Presents mobile filter groups and sort controls. |
| `PageError` | Presents the top-level error state. |
| `ListPageContainer` | Provides title, actions, padding, background, and outer page structure. |
| `DataTableFilters`, `FilterGroup`, `PageActionButton`, `SortConfig`, and `SortDirection` | Supply shared type contracts for list filters, actions, and sorting. |

These dependencies are imported from `@flamingo-stack/openframe-frontend-core`, which this application consumes at the pinned package URL documented by the repository ecosystem metadata.

## Integration Pattern

A parent page should own the list query and pass its current search term back into the layout. A minimal integration has the following shape:

```tsx
<ListPageLayout
  title="Devices"
  searchPlaceholder="Search devices"
  searchValue={searchTerm}
  onSearch={setSearchTerm}
  error={error}
>
  <DeviceTable searchTerm={searchTerm} />
</ListPageLayout>
```

For mobile filtering, the parent additionally supplies filter definitions and applies the emitted state:

```tsx
<ListPageLayout
  title="Devices"
  searchPlaceholder="Search devices"
  searchValue={searchTerm}
  onSearch={setSearchTerm}
  mobileFilterGroups={filterGroups}
  currentMobileFilters={filters}
  onMobileFilterChange={setFilters}
  mobileSortConfig={sortConfig}
  onMobileSort={setSort}
>
  <DeviceTable filters={filters} sort={sortConfig} searchTerm={searchTerm} />
</ListPageLayout>
```

The examples show the ownership boundary: Layout List Page Layout coordinates the controls, while the page owns query state and the list implementation.

## Testing And Maintenance Considerations

Tests for a page using this module should verify the integration contract rather than duplicate the implementation details of the shared library. Useful cases include:

- The title, header actions, page actions, padding, and background reach the page container.
- Typing does not call `onSearch` until the 500-millisecond debounce interval has elapsed.
- A parent-side `searchValue` change updates the visible input.
- A truthy error renders the error message and suppresses list content.
- The mobile filter button appears only when filter groups or sort columns are configured.
- Filter and sort changes are forwarded to the appropriate parent callbacks.
- The modal closes without changing parent-owned filter state.
- Sticky-header rendering preserves the list content below the search row.

When changing the component, preserve the controlled search synchronization and the distinction between layout state (`mobileFilterOpen`) and parent-owned list state. Also account for the deprecation notice: architectural changes should generally target `PageLayout` rather than expanding this component's API.

## Deprecation And Migration

`ListPageLayout` and its default export are deprecated. The source explicitly recommends `PageLayout` from `../layout/page-layout` for new code. Existing consumers can continue to use the component while migrating, but maintainers should avoid adding new behavior unless it is required for compatibility.

A migration should preserve these responsibilities in the page-level design:

1. Keep title, actions, search state, and list data ownership in the page.
2. Move the page shell to the replacement `PageLayout` API after verifying its current props in the consuming library version.
3. Keep filter and sorting transformations in the page or its data layer.
4. Retain an explicit error state and accessible mobile filter trigger where those behaviors are needed.
5. Remove the deprecated import only after the replacement renders equivalent loading, empty, error, search, and filter states.

Because the replacement API is not part of the supplied core component code, this document does not infer its exact prop names or create an unverified internal documentation link.

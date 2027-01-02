# Chat Context Items List

The Chat Context Items List module is the item-level rendering layer for the chat context picker. It converts host-provided `ChatContextItem` records into accessible, selectable rows and handles the common states around those rows: loading, empty results, selected items, selection limits, and incremental page loading.

The implementation comes from the OpenFrame OSS Library frontend-core artifact and runs inside this repository's web application. The host owns item retrieval, query state, pagination, and selection state. The module owns the shared row presentation and interaction behavior.

## Module Location and Ownership

| Aspect | Value |
| --- | --- |
| Source module | `openframe-frontend-core/src/components/chat/context-items-list.tsx` |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/context-items-list.tsx) |
| Consumed artifact | `@flamingo-stack/openframe-frontend-core` |
| Runtime consumer | The OpenFrame OSS Frontend web application |
| Primary input | Host-owned `ChatContextItem[]` |
| Primary output | A selectable item list or a host-supplied presentation |

## Purpose and Scope

The Chat Context Items List module is used after the user has selected a context-entity type. The surrounding picker is responsible for the shell, type navigation, search, and back navigation. This module receives the resulting item page through `ContextItemsListProps` and renders it.

The module separates responsibilities into these building blocks:

- `ContextMenuRow` is the shared row primitive for menu entries and item options.
- `ContextItemsList` chooses the default renderer or a presenter supplied through `ContextItemsPresenterContext`.
- `ContextItemRows` renders selectable items and requests another page as the scroll position nears the bottom.
- `ContextItemsSkeleton` renders a page-sized set of loading rows.
- `ContextErrorBoundary` catches a failed host item fetch and exposes reset behavior.
- `CONTEXT_ROW_CLASS`, `CONTEXT_BACK_BAR_CLASS`, and `CONTEXT_STATE_CLASS` provide shared styling hooks for the picker surface.

## Architecture Overview

```mermaid
flowchart TD
    Host["Host item query and selection state"] --> Props["ContextItemsListProps"]
    Presenter["Optional presenter context"] --> List["ContextItemsList"]
    Props --> List
    List -->|"No presenter"| Rows["ContextItemRows"]
    List -->|"Presenter registered"| Custom["Host-supplied item presentation"]
    Rows --> Row["ContextMenuRow"]
    Row --> Content["ContextRowContent"]
    Rows --> Skeleton["ContextItemsSkeleton"]
    Rows --> Boundary["ContextErrorBoundary"]
```

`ContextErrorBoundary` is part of the same source file and is available for the host's fetch boundary. It is not required for the normal rendering path, but it provides a local recovery boundary when the host wraps item rendering with it.

## Component Responsibilities

### `ContextMenuRow`

`ContextMenuRow` renders one row and accepts the following categories of input:

- An optional leading `icon` for entity-type rows.
- A `label` and optional `description`.
- An optional `trailing` slot, such as the selected check icon.
- Optional click, disabled, selected, role, title, and loading behavior.

For a normal row, the component renders the shared `Button` primitive with `variant="row"` and `type="button"`. The default role is `menuitem`; item lists pass `role="option"`. When the role is `option`, `selected` is emitted as `aria-selected`.

When loading is active, the row becomes an inert `div` rather than a clickable button. This preserves the row shape while its content is represented by loading bars. Loading can be requested explicitly with `loading`, or inferred when a loading scope is active and the row has no label.

### `ContextItemsList`

`ContextItemsList` is the presentation dispatch point. It reads `ContextItemsPresenterContext`:

- Without a presenter, it renders `ContextItemRows`.
- With a presenter, it passes the complete `ContextItemsListProps` object to that presenter.

This allows a host-owned control, such as a field or specialized picker surface, to present the same item data without forcing every consumer to use menu rows.

### `ContextItemRows`

`ContextItemRows` is the default list implementation. It performs four main tasks:

1. It renders a page of items as selectable `ContextMenuRow` instances.
2. It derives each item's selection state from a stable `type:id` key.
3. It disables non-selected rows when the selection limit has been reached.
4. It requests more data when scrolling reaches the final 48 pixels of the scrollable area.

The list uses `role="listbox"` and labels itself `Items`. Each item is rendered as an option. A selected item receives a check icon, while a non-selected item is disabled when `atLimit` is true and receives the title `Selection limit reached`.

### `ContextItemsSkeleton`

`ContextItemsSkeleton` renders a requested number of loading rows through `LoadingItems`. The default page size is 10 rows. The same page size is used for the initial loading state and for each inline loading-more state unless the host supplies `pageSize`.

### `ContextErrorBoundary`

`ContextErrorBoundary` is a class-based React error boundary for failures thrown by host item rendering or fetching. Its behavior is:

- A rendering error changes the boundary to an errored state.
- The boundary renders either a static `fallback` or a fallback render function.
- A render-function fallback receives `retry`, which clears the errored state so the children can mount again.
- When `resetKey` changes after an error, the errored state is cleared automatically.

The source documentation recommends pairing `retry` with the host query library's reset operation so that the cached suspense error is also removed and the request can run again.

## Public API

### `ContextItemsListProps`

| Property | Type | Behavior |
| --- | --- | --- |
| `items` | `ChatContextItem[]` | Current item page to render. |
| `selectedKeys` | `Set<string>` | Selected keys in `type:id` form. |
| `onToggle` | `(item: ChatContextItem) => void` | Called when an item row is activated. |
| `atLimit` | `boolean` | Disables non-selected rows when true. |
| `hasMore` | `boolean` | Indicates that another page can be requested; defaults to false. |
| `onLoadMore` | `() => void` | Host callback for requesting the next page. |
| `loadingMore` | `boolean` | Adds inline skeleton rows while the next page is loading. |
| `pageSize` | `number` | Skeleton and page-size hint; defaults to 10. |
| `iconOf` | `(item: ChatContextItem) => ReactNode` | Optional item picture callback. It is available to host presenters; the default row path does not use it. |
| `emptyLabel` | `string` | Empty-state text; defaults to `No results`. |
| `className` | `string` | Additional class names for the scroll container. |

### `ContextMenuRowProps`

| Property | Type | Behavior |
| --- | --- | --- |
| `icon` | `ReactNode` | Optional lead glyph. |
| `label` | `ReactNode` | Primary row content. |
| `description` | `ReactNode` | Secondary row content. |
| `trailing` | `ReactNode` | Optional trailing content. |
| `onClick` | `() => void` | Row activation callback. |
| `disabled` | `boolean` | Prevents normal button interaction. |
| `selected` | `boolean` | Selection state for option rows. |
| `role` | `menuitem \| option` | Accessibility role; defaults to `menuitem`. |
| `title` | `string` | Optional native title, used for limit feedback. |
| `loading` | `boolean` | Replaces the interactive row with loading presentation. |

### Exported Styling Constants

- `CONTEXT_ROW_CLASS` is the shared row surface: full width, border, padding, hover/focus surface, and responsive icon sizing.
- `CONTEXT_BACK_BAR_CLASS` defines a sticky surface for a level's back row.
- `CONTEXT_STATE_CLASS` defines the empty or state-message surface.

The scroll container and default page size are implementation constants: `CONTEXT_LIST_CLASS` caps the list at 340 pixels or 45 percent of the viewport, and `CONTEXT_ITEMS_PAGE_SIZE` is 10.

## State and Rendering Flow

```mermaid
flowchart TD
    Start["Render ContextItemsList"] --> Scope{"Loading scope active?"}
    Scope -->|"Yes"| ScopeSkeleton["Render one page of skeleton rows"]
    Scope -->|"No"| PresenterCheck{"Presenter exists?"}
    PresenterCheck -->|"Yes"| PresenterRender["Invoke presenter with list props"]
    PresenterCheck -->|"No"| EmptyCheck{"Items empty and not loading more?"}
    EmptyCheck -->|"Yes"| EmptyState["Render emptyLabel"]
    EmptyCheck -->|"No"| ItemList["Render listbox and item options"]
    ItemList --> SelectedCheck{"Item selected?"}
    SelectedCheck -->|"Yes"| SelectedRow["Show check icon"]
    SelectedCheck -->|"No"| LimitCheck{"Selection limit reached?"}
    LimitCheck -->|"Yes"| DisabledRow["Disable row"]
    LimitCheck -->|"No"| ActiveRow["Keep row active"]
    ItemList --> MoreCheck{"loadingMore is true?"}
    MoreCheck -->|"Yes"| MoreSkeleton["Append inline skeleton rows"]
    MoreCheck -->|"No"| Complete["List remains interactive"]
```

The loading-scope branch takes precedence over the item array. This means a suspense or loading scope displays a page of skeleton rows even if the host has not supplied items yet. Outside that scope, an empty array displays `emptyLabel` only when another page is not currently loading.

## Selection Behavior

Each item is keyed with the private `itemKey` helper:

```typescript
`${item.type}:${item.id}`
```

For every item, `ContextItemRows` checks whether that key exists in `selectedKeys`. Selection is not mutated internally. Instead, activation calls `onToggle(item)`, leaving the host in control of the selected set.

When `atLimit` is true, the following behavior applies:

- Selected rows remain enabled so they can be deselected.
- Non-selected rows are disabled.
- Disabled rows receive `Selection limit reached` as their title.
- Selected rows display `CheckFillIcon` in the trailing slot.

## Incremental Loading

The list's scroll container uses `overflow-y-auto` and an overscroll-containment style. Its `onScroll` callback exits early when any of these conditions apply:

- `hasMore` is false.
- `loadingMore` is true.
- `onLoadMore` is not provided.

Otherwise, the callback computes the remaining distance below the viewport. When that distance is 48 pixels or less, it calls `onLoadMore()`.

```mermaid
sequenceDiagram
    participant User as User
    participant List as ContextItemRows
    participant Host as Host paging callback
    participant Data as Host data source
    User->>List: Scroll toward list end
    List->>List: Measure remaining scroll distance
    alt Within 48 pixels and another page exists
        List->>Host: Call onLoadMore()
        Host->>Data: Request next page
        Data-->>Host: Return additional items
        Host-->>List: Update items and loadingMore
        List-->>User: Append rows
    else Not ready to load
        List-->>User: Keep current rows
    end
```

The component does not fetch data, merge pages, deduplicate records, or manage request cancellation. Those concerns remain with the host's query and pagination implementation.

## Loading, Empty, and Error States

### Initial Loading

When `useLoadingScope()` is active, `ContextItemRows` renders the scroll container with `ContextItemsSkeleton` and the configured `pageSize`. Each skeleton row is a `ContextMenuRow` with an empty label and `loading` enabled.

### Loading More

When existing rows are available and `loadingMore` is true, the list remains a `listbox` and appends another page of skeleton rows inside `LoadingRegion`. The region uses `className="contents"`, keeping the skeleton rows as direct visual list content while adding the announcement `Loading more items`.

### Empty Results

When `items.length === 0` and `loadingMore` is false, the component returns a state message rather than a listbox. The default text is `No results`, and the host can replace it with `emptyLabel`.

### Fetch Errors

`ContextErrorBoundary` provides the error path around host-owned rendering or suspense fetching. Its `resetKey` should include the state that identifies the request, such as the selected type and query. Changing that key clears a prior error and allows a new render attempt.

## Accessibility and Interaction Contract

The module establishes several accessibility properties in the default path:

- The collection is exposed as a `listbox` named `Items`.
- Each item is exposed as an `option`.
- Selected options use `aria-selected`.
- Disabled options remain disabled when a selection cap is reached.
- Loading rows are inert and hidden from assistive technology through `aria-hidden` on the row shell.
- The loading-more region announces `Loading more items`.
- Keyboard focus is delegated to the shared `Button` row primitive for normal rows.

The component does not implement keyboard traversal itself. A surrounding picker or active-row component is expected to provide any higher-level keyboard navigation policy.

## Integration Contract for Hosts

A host integrating this module should:

1. Fetch items for the active context type and query.
2. Map the result to `ChatContextItem[]` with stable `type` and `id` values.
3. Maintain `selectedKeys` and implement `onToggle`.
4. Set `atLimit` when the host's selection policy reaches its cap.
5. Provide `hasMore`, `loadingMore`, and `onLoadMore` for paginated sources.
6. Keep `loadingMore` true until the next page has been incorporated into `items`.
7. Wrap the fetch/render path in `ContextErrorBoundary` when a local retry surface is needed.
8. Use a reset key that changes when the item type or search query changes.

The module does not prescribe whether the host uses TanStack Query, Relay, or another data layer. It only consumes the resulting props and callbacks.

## Dependency Relationships

```mermaid
flowchart LR
    Picker["Chat context picker shell"] --> Items["Chat Context Items List"]
    Search["Context item search"] --> HostState["Host query state"]
    HostState --> Items
    Types["Chat context item types"] --> Items
    Items --> RowContent["Context row content"]
    Items --> Loading["Loading scope and region"]
    Items --> Button["Design-system row button"]
    Items --> Icon["Selected check icon"]
    Items --> HostState
```

The source file imports the item type from the chat context-item type definitions, row content from the context-row-content component, and shared UI primitives for buttons and loading. The surrounding search and picker modules are conceptually upstream but remain host and shell responsibilities rather than implementation dependencies documented in this file.

## Operational Considerations

- Stable `type` and `id` values are required for correct React keys and selection lookup.
- The host should guard `onLoadMore` against duplicate requests in addition to the component's `loadingMore` guard if its data layer can update asynchronously.
- The 48-pixel threshold is intentionally early enough to request data before the user reaches the absolute end of the list.
- A small viewport still receives a bounded scroll area because the list height is limited by both 340 pixels and 45 percent of the viewport height.
- Custom presenters receive the full props object and therefore must independently honor selection, loading, and pagination semantics if they replace the default row renderer.

## Summary

Chat Context Items List is a focused, host-fed UI module. It provides the consistent item-row experience for the context picker without taking ownership of data fetching or selection state. Its central contract is `ContextItemsListProps`, while `ContextMenuRow` standardizes row behavior and `ContextItemRows` supplies the default accessible, paginated list. Loading scopes, inline skeletons, empty-state handling, and an optional error boundary make the module suitable for suspense-driven and incrementally loaded context sources.
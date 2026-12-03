# Ui Filter Modal

The Ui Filter Modal is a reusable client-side filter and sorting surface from the OpenFrame frontend core library. It presents filter facets, optional column sorting, tag key-value filtering, and an optional date range section in a responsive modal. Users can draft filter changes and commit them with **Apply Filters**, or discard them with **Reset Filters**.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. Its implementation is maintained in the [filter-modal source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/filter-modal.tsx).

## Module Role

Ui Filter Modal coordinates presentation and interaction for list-level filtering without owning the list query or data-fetching lifecycle. The parent provides the available groups and current state, then receives committed values through callbacks.

The module supports four independent control areas:

- **Sort columns:** immediately delegates a selected column and direction through `onSort`.
- **Facet groups:** stages checkbox selections locally and commits them through `onFilterChange`.
- **Tag filters:** stages selected `key:value` tags and commits them through `onTagsChange`.
- **Date filtering:** stages a date sort direction and date range and commits them through `dateFilter.onChange`.

When none of these control areas is available, the modal renders a configurable empty state instead of an empty panel.

## Architecture Overview

```mermaid
flowchart TD
    Parent["Page Orchestrator"] --> Modal["FilterModal"]
    Parent --> Data["Current Filters and Options"]
    Data --> Modal
    Modal --> Facets["Filter Groups"]
    Modal --> Sort["Sort Columns"]
    Modal --> Tags["Tag Key Value Filter"]
    Modal --> Dates["Date Filter Panel"]
    Facets --> FilterCallback["onFilterChange"]
    Sort --> SortCallback["onSort or onSortClear"]
    Tags --> TagCallback["onTagsChange"]
    Dates --> DateCallback["dateFilter.onChange"]
    FilterCallback --> Parent
    SortCallback --> Parent
    TagCallback --> Parent
    DateCallback --> Parent
```

The modal is an orchestration component rather than a data source. It imports and composes shared OpenFrame frontend-core primitives for modal layout, buttons, loading states, checkbox rows, date selection, scrolling feedback, sorting, and tag filtering.

## Public Components and Types

### FilterModalOption

`FilterModalOption` describes one selectable option in a facet group:

| Property | Type | Optional | Description |
|---|---|---:|---|
| `id` | `string` | No | Stable option identifier emitted in the selected filter values. |
| `label` | `string` | No | User-facing option label. |
| `count` | `number` | Yes | Optional result count displayed by the checkbox row. |

### FilterGroup

`FilterGroup` describes one facet section. It contains an `id`, a display `title`, and an `options` array of `FilterModalOption` values. Groups with no options are intentionally omitted from the rendered body.

### FilterModalProps

| Property | Type | Default | Description |
|---|---|---|---|
| `isOpen` | `boolean` | Required | Controls whether the modal is visible. |
| `onClose` | `() => void` | Required | Closes the modal after dismissal, Apply, or Reset. |
| `title` | `string` | `Sort and Filter` | Modal heading. |
| `filterGroups` | `FilterGroup[]` | Required | Facet groups and their available options. |
| `onFilterChange` | `(filters: DataTableFilters) => void` | Required | Receives committed facet selections. |
| `currentFilters` | `DataTableFilters` | `{}` | Applied facet state used to seed the draft. |
| `resetButtonText` | `string` | `Reset Filters` | Reset action label. |
| `applyButtonText` | `string` | `Apply Filters` | Apply action label. |
| `className` | `string` | None | Additional modal styling classes. |
| `sortConfig` | `SortConfig` | None | Optional column sorting configuration. |
| `onSort` | `(column, direction) => void` | None | Receives a new sort direction immediately. |
| `onSortClear` | `(column) => void` | None | Clears a column sort when supplied. |
| `tagFilterKeys` | `TagKeyConfig[]` | None | Available tag keys for a key-value filter section. |
| `selectedTags` | `string[]` | None | Applied tags in `key:value` format. |
| `onTagsChange` | `(tags: string[]) => void` | None | Receives committed tag selections. |
| `tagFilterTitle` | `string` | Component-defined | Optional title for the tag section. |
| `isLoading` | `boolean` | `false` | Shows facet loading rows and makes the loading scope active. |
| `dateFilter` | Date filter configuration | None | Enables date sort and range controls. |
| `emptyStateTitle` | `string` | `No filters available` | Empty-state heading. |
| `emptyStateDescription` | `string` | `There are no filter options to display at the moment` | Empty-state supporting text. |

The date filter configuration contains an optional `title`, applied `sort`, `defaultSort`, applied `range`, `fromDate`, `toDate`, and required `onChange` callback. The default date sort is descending. The callback receives the drafted date sort and range when Apply is selected, or the default sort and an undefined range on Reset.

## State Model

Ui Filter Modal maintains drafts separately from the parent-controlled applied values:

| Draft state | Seeded from | Committed through |
|---|---|---|
| `selectedFilters` | `currentFilters` | `onFilterChange` |
| `pendingTags` | `selectedTags` | `onTagsChange` |
| `draftDateSort` | `dateFilter.sort` or `dateFilter.defaultSort` | `dateFilter.onChange` |
| `draftDateRange` | `dateFilter.range` | `dateFilter.onChange` |

Draft state is reseeded when the modal opens or when the serialized content of `currentFilters` or `selectedTags` changes. This content-based seed key prevents a parent that recreates equivalent objects on every render from overwriting in-progress user choices.

The latest incoming values are stored in a ref before reseeding. The reseeding effect reads that ref at effect time, avoiding a stale-closure gap while keeping object identity out of the effect dependency list.

## Data Flow

```mermaid
sequenceDiagram
    participant Page as Parent Page
    participant Modal as FilterModal
    participant User as User
    participant Callback as Parent Callbacks

    Page->>Modal: Provide current filters and options
    Modal->>Modal: Seed local drafts on open
    User->>Modal: Toggle facet, tag, or date control
    Modal->>Modal: Update local draft state
    User->>Modal: Select Apply Filters
    Modal->>Callback: Send facet, tag, and date drafts
    Modal->>Page: Request close
    Page->>Modal: Render applied results
```

Sorting differs from the other controls: `SortColumnItem` invokes `onSort` as soon as a direction is selected, while facet, tag, and date changes remain local until Apply. Consumers should account for that difference when coordinating URL state, server requests, or result refreshes.

## Rendering Process

```mermaid
flowchart TD
    Open["Modal Opens"] --> Seed["Seed Draft State"]
    Seed --> Determine["Determine Available Sections"]
    Determine --> Empty{"Any Section Available?"}
    Empty -->|"No and not loading"| EmptyView["Render Empty State"]
    Empty -->|"Yes"| Body["Render Filter Body"]
    Empty -->|"Loading"| Body
    Body --> SortView["Render Sort Configuration When Present"]
    SortView --> Loading{"Facet Data Loading?"}
    Loading -->|"Yes"| Skeleton["Render Two Groups of Three Skeleton Rows"]
    Loading -->|"No"| Groups["Render Nonempty Filter Groups"]
    Skeleton --> TagsView["Render Tag Section When Configured"]
    Groups --> TagsView
    TagsView --> DateView["Render Date Section When Configured"]
    DateView --> Actions["Render Reset and Apply Actions"]
    EmptyView --> Actions
```

The available-section check considers sort columns, nonempty facet groups, tag filtering, and date filtering. Loading does not itself make the modal nonempty; however, the body is rendered while loading when the parent has supplied a usable configuration, and the facet portion is replaced by skeleton rows.

## Facet Selection Behavior

Each group maps to an array in `DataTableFilters`, keyed by the group's `id`.

- Checking an option appends its identifier unless it is already selected.
- Unchecking removes its identifier.
- When the last option in a group is removed, the group key is deleted rather than retained with an empty array.
- The checkbox rows display the current local draft, not necessarily the last applied parent state.
- Empty groups are skipped entirely.

This produces compact filter payloads and avoids sending empty group keys to the parent.

## Apply And Reset Behavior

### Apply Filters

`handleApply` performs the following operations in order:

1. Sends the facet draft to `onFilterChange`.
2. Sends the pending tag list to `onTagsChange` when that callback exists.
3. Sends the date draft to `dateFilter.onChange` when date filtering is configured.
4. Calls `onClose`.

The modal does not fetch results or update URL parameters itself. Those responsibilities remain with the parent callback handlers.

### Reset Filters

`handleReset` clears all supported filter dimensions:

1. Calls `onFilterChange({})`.
2. Calls `onTagsChange?.([])`.
3. Calls `dateFilter?.onChange({ sort: dateDefaultSort, range: undefined })`.
4. Calls `onClose`.

Reset uses the configured date default sort, which is `desc` when no `defaultSort` is supplied. It does not invoke sort-column reset callbacks; column sorting is managed through the separate `sortConfig` callbacks and should be reset by the parent if that is required by the page contract.

## Loading State

When `isLoading` is true, the facet groups are replaced with a stable skeleton layout:

- Two loading groups are drawn.
- Each group contains three checkbox-shaped loading rows.
- The loading scope is active, making the loading content inert.
- Configured sort columns, tag filters, and date controls remain part of the same render tree and are not replaced by the facet skeleton.

The skeleton counts are presentation defaults, not a statement about the actual number of groups or options returned by the server.

## Responsive Layout And Scrolling

The modal uses a responsive width strategy:

- On narrow screens it behaves like a full-width bottom-sheet-style surface.
- At the medium breakpoint it uses a constrained dialog width of at most 42 rem or the viewport width minus 2 rem.
- The content area is height-constrained to 90 percent of the viewport.
- The filter body scrolls independently of the footer.
- `useScrollFade` and `ScrollFadeOverlay` expose top and bottom shadows so users can see when more content is available.

The footer keeps Reset and Apply buttons side by side, each using a flexible width and an 11-unit height.

## Component Interaction

```mermaid
flowchart LR
    Modal["FilterModal"] --> Shell["ModalV2 Shell"]
    Shell --> Header["ModalV2 Header and Title"]
    Shell --> Content["ModalV2 Scrollable Content"]
    Shell --> Footer["ModalV2 Footer"]
    Content --> Checkbox["FilterCheckboxItem"]
    Content --> SortItem["SortColumnItem"]
    Content --> TagFilter["TagKeyValueFilter"]
    Content --> DatePanel["DateFilterPanel"]
    Content --> LoadingScope["LoadingScope and Skeletons"]
    Content --> Fade["ScrollFadeOverlay"]
    Footer --> Buttons["Reset and Apply Buttons"]
```

The imported building blocks come from the same frontend-core artifact. The source file links to the modal, date picker, loading scope, filter checkbox, scroll fade, sort item, and tag filter implementations through local package imports; their detailed behavior should be treated as the contract of those shared primitives rather than duplicated in this module.

## Integration Guidance

A page integrating Ui Filter Modal should:

1. Build stable group identifiers that match the keys expected by its query or table state.
2. Pass the applied values as `currentFilters` and `selectedTags`.
3. Treat callback values as the new source of truth after Apply or Reset.
4. Decide whether sorting should refresh immediately or be coordinated with Apply, because sort callbacks are immediate.
5. Pass `isLoading` while facet options are being resolved.
6. Supply `dateFilter.fromDate` and `dateFilter.toDate` when the valid date range is bounded.
7. Avoid treating a group with no options as an error; the component intentionally hides it.
8. Keep callback handlers responsible for API requests, URL synchronization, pagination resets, and result updates.

## Accessibility And Interaction Considerations

The modal delegates dialog semantics, focus handling, checkbox interaction, and button behavior to the shared modal and control primitives. Consumers should provide meaningful group titles, option labels, and a descriptive modal title. Custom empty-state text should explain why filters are unavailable when the absence is temporary or data-dependent.

Because the body is independently scrollable, keyboard and touch users should be able to reach every option before the footer actions. The loading scope prevents interaction with the loading representation while preserving configured controls that are still usable.

## Failure And Edge Cases

- **All groups are empty:** The empty state is shown unless sorting, tags, or date filtering is configured.
- **No filter groups but sorting exists:** The modal displays sorting without the empty state.
- **Tags are supplied without `onTagsChange`:** The tag section is not rendered, because there is no commit path.
- **`selectedTags` changes while closed:** The next open reseeds the pending tag draft.
- **Equivalent filter objects are recreated:** The draft is not reset unless their serialized content changes.
- **Date filter is removed while open:** The date section is no longer rendered; the parent owns any cleanup of previously applied date values.
- **Reset is selected during loading:** Reset still clears callbacks and closes the modal; loading does not disable the footer in this component.

## Source And Ownership

- **Implementation:** `openframe-frontend-core/src/components/ui/filter-modal.tsx`
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consuming application:** This repository's web application
- **Source revision documented here:** `7a569d782b661df3a80986fb78063b66ec1c244b`

The module publishes no API endpoints and owns no persistent storage. Its runtime effect is entirely expressed through rendered controls and the callbacks supplied by its parent.

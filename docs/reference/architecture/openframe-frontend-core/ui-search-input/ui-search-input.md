# Ui Search Input

The Ui Search Input module provides a reusable, client-side search field for OpenFrame applications. It combines text entry, debounced query state, filter-chip presentation, grouped result suggestions, keyboard navigation, loading states, and result-selection callbacks in one accessible search surface.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The source file is [search-input.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/search-input.tsx).

## Purpose and Scope

Ui Search Input is a presentation and interaction component. It does not fetch search data itself. A host application supplies the current query, result collection, loading state, filtering behavior, and navigation or selection logic through props and callbacks.

Its responsibilities are to:

- Render a themed search control with optional leading and trailing adornments.
- Support controlled and uncontrolled input modes.
- Debounce the current query before deciding whether suggestions should appear.
- Render result rows, custom result content, grouped results, empty states, and loading skeletons.
- Provide mouse and keyboard result selection.
- Preserve mouse modifier keys so consumers can implement background-tab or alternate navigation behavior.
- Render selected filters as removable chips and collapse excess chips into a hidden-tags popup.
- Keep the suggestion popover aligned with the input, including while a mobile keyboard changes the viewport.

## Architecture Overview

The module is a leaf-level UI component. Search orchestration remains in the host application, while Ui Search Input manages transient presentation state such as popover visibility, highlighted result index, chip overflow visibility, and internal input value when it is uncontrolled.

```mermaid
flowchart LR
    Host["Host Search Feature"] --> Props["SearchInputProps"]
    Props --> Input["SearchInput"]
    Input --> Query["Query State"]
    Input --> Chips["Filter Chips"]
    Input --> Results["Result Suggestions"]
    Query --> Debounce["Debounced Query"]
    Debounce --> Visibility["Dropdown Visibility"]
    Results --> Popover["Radix Popover"]
    Chips --> Overflow["Hidden Tags Popup"]
    Input --> Callbacks["Host Callbacks"]
```

### Runtime Dependencies

The component is implemented in the shared OpenFrame frontend library. Its main runtime building blocks are:

- Radix Popover for anchoring and positioning the suggestion dropdown.
- Radix Scroll Area for a bounded, scrollable result viewport.
- React state and refs for input, highlight, popup, and layout coordination.
- Shared library hooks for debouncing, responsive tag limits, viewport collision padding, and layout effects.
- Shared UI primitives for buttons, tags, loading regions, skeletons, and the hidden-tags popup.

The component therefore establishes the visual and interaction contract, while the host supplies domain-specific search behavior.

## Core Types

### SearchResult

`SearchResult` describes one selectable suggestion:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable React key and result identity. |
| `title` | `string` | Primary result label. |
| `description` | `string` | Optional secondary text. |
| `path` | `string` | Optional route or destination supplied to the host. |
| `type` | `string` | Optional uppercase category shown by the default renderer. |
| `icon` | `ReactNode` | Optional leading visual. |
| `metadata` | `Record<string, unknown>` | Optional host-defined result data. |

`path` and `metadata` are intentionally not interpreted by the component. They allow the result consumer to decide how selection maps to navigation or another action.

### FilterChipData

`FilterChipData` represents one active filter displayed before the text input:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Identity passed to `onFilterRemove`. |
| `label` | `string` | Visible chip label. |
| `variant` | `selected \| category \| subcategory \| tag` | Controls the shared `Tag` appearance. |
| `loading` | `boolean` | Draws the chip in its loading form while its label is resolved. |

The component maps `selected` to a primary tag, `tag` to a badge tag, and `category` or `subcategory` to an outline tag.

### SearchInputProps

`SearchInputProps` controls both the visual surface and its integration contract:

| Concern | Props |
| --- | --- |
| Input state | `value`, `defaultValue`, `onChange`, `onSubmit` |
| Search results | `results`, `isLoading`, `loadingRows`, `onResultSelect`, `renderResult`, `groupBy` |
| Query behavior | `debounceMs`, `minQueryLength`, `emptyResultsText`, `showDropdown` |
| Filter chips | `filterChips`, `onFilterRemove`, `limitTags`, `getLimitTagsText` |
| Presentation | `placeholder`, `startAdornment`, `endAdornment`, `className`, `dropdownClassName` |
| Interaction mode | `disabled` |

## Input State and Query Lifecycle

The component supports two input modes. When `onChange` is provided, the component treats the input as controlled and reads the current value from `value`, defaulting to an empty string. Without `onChange`, it stores the value internally, initialized from `defaultValue`.

The raw current value is passed to `onChange` immediately. Separately, `useDebounce` derives a debounced value using `debounceMs`, which defaults to 300 milliseconds. A delay of zero disables debouncing.

The dropdown's automatic visibility is based on the debounced value, not the raw value. The query must contain at least `minQueryLength` characters, with a default of two. A supplied `showDropdown` value overrides automatic visibility, although disabled mode still prevents the dropdown from being shown.

```mermaid
flowchart TD
    Type["User Types"] --> Raw["Raw Current Value"]
    Raw --> Change["onChange Callback"]
    Raw --> Debounce["useDebounce"]
    Debounce --> Minimum["Query Meets Minimum Length?"]
    Minimum -->|"Yes"| Open["Show Suggestions"]
    Minimum -->|"No"| Closed["Keep Suggestions Hidden"]
    Clear["Clear or Delete All Text"] --> EmptySubmit["onSubmit(Empty String)"]
```

### Submission Semantics

Pressing Enter invokes `onSubmit` with the current value when no result is highlighted. Clearing the field invokes `onSubmit` with an empty string if the field previously contained text. This explicitly prevents a previously submitted search from remaining applied after its query is removed.

Consumers should use the callback argument directly. In controlled mode, the host's state may not have re-rendered when the callback runs.

## Result Presentation

Results are rendered inside a Radix popover whose width follows the input width. The viewport is capped at 320 pixels and uses the shared result-row frame. When results are loading, the content is a `LoadingRegion` containing the configured number of skeleton rows. The default loading count is eight.

When loading finishes:

- An empty result collection renders `emptyResultsText`, defaulting to `No results found`.
- A flat result collection renders one option per result.
- When `groupBy` is supplied, results are collected by the returned string and rendered under uppercase group headers.
- A custom `renderResult` function replaces the default row content while receiving the result and its highlighted state.

The default row displays an optional icon, title, optional description, and optional type label. Long text is truncated rather than allowed to expand the dropdown.

```mermaid
flowchart TD
    Query["Eligible Debounced Query"] --> Loading{{"Results Loading?"}}
    Loading -->|"Yes"| Skeletons["Loading Region and Skeleton Rows"]
    Loading -->|"No"| Count{{"Any Results?"}}
    Count -->|"No"| Empty["Empty Results Text"]
    Count -->|"Yes"| Grouped{{"groupBy Provided?"}}
    Grouped -->|"No"| Flat["Flat Option Rows"]
    Grouped -->|"Yes"| Headers["Group Headers and Option Rows"]
```

## Interaction Model

### Mouse Interaction

Clicking the input container focuses the input and opens the local popover state. Clicking a result calls `onResultSelect` and closes the dropdown. Mouse selection passes modifier-key state through an object containing `metaKey`, `ctrlKey`, `shiftKey`, `altKey`, and `button` when available.

This is important because result rows use `div` elements with `role="option"`, not native anchor elements. The host must interpret modifier keys if it wants to support command-click, control-click, shift-click, or middle-click navigation.

Clicking the clear button stops propagation, clears the value, submits the empty-query notification when appropriate, and restores focus to the input. Clicking outside the hidden-tags popup closes that popup without affecting the search field.

### Keyboard Interaction

| Key | Behavior |
| --- | --- |
| Arrow Down | Opens the dropdown and advances the highlighted result, wrapping to the first result. |
| Arrow Up | Moves to the previous result, wrapping to the last result. |
| Enter | Selects the highlighted result or submits the current query when no result is highlighted. |
| Escape | Closes the dropdown and clears the highlighted index. |
| Backspace | When the input is empty, removes the last filter chip if removal is available. |

Highlight state is reset when the flattened result count changes. The reset is applied during rendering so a changed result list cannot briefly retain a stale index that would cause Enter to select the wrong row.

## Filter Chips and Overflow

Filter chips are rendered inline before the input. When at least one chip exists, the input placeholder changes to `Add filter...`; otherwise the configured placeholder is used.

The `useAutoLimitTags` hook measures the available width and chip widths. `limitTags` can be a fixed number or `auto`, with `auto` as the default. The component always keeps at least one chip visible when chips exist. Remaining chips are represented by a configurable overflow label, which defaults to `+N`.

The hidden-tags popup is rendered outside the inline row's overflow boundary. A layout effect measures the overflow badge and positions the popup beneath it. This measurement is repeated after commits so removing a hidden chip correctly moves the popup when the badge shifts.

```mermaid
flowchart LR
    Chips["All Filter Chips"] --> Measure["Measure Available Width"]
    Measure --> Visible["Visible Chips"]
    Measure --> Hidden["Hidden Chips"]
    Hidden --> Badge["+N Overflow Button"]
    Badge --> Popup["Hidden Tags Popup"]
    Popup --> Remove["onFilterRemove(id)"]
    Visible --> Input["Search Input"]
```

A read-only or disabled field has additional behavior: the native input is disabled, the outer control is dimmed, the clear button is hidden, chips have no remove affordance, and the dropdown cannot open. This allows the same component to display a multi-select field without requiring the host to duplicate disabled styling.

## Accessibility and Focus Behavior

The suggestion collection uses a listbox role when it contains non-loading results, and each result row uses `role="option"` with `aria-selected` tied to the highlighted index. Loading content is deliberately not wrapped in a listbox because the loading region owns the loading announcement and hidden loading items.

The overflow button exposes `aria-expanded` and an accessible count label. The clear button exposes `Clear search`. The input remains the focus target when the popover opens: the popover's automatic focus is prevented and focus is restored to the input.

The component also prevents outside-interaction dismissal when the event target is still inside the search container. This keeps chip controls and the input usable while the popover is open.

## Positioning and Responsive Behavior

The dropdown uses the input as its anchor and applies an eight-pixel side offset. `useViewportCollisionPadding` provides collision padding so the dropdown remains usable near viewport edges. Its position is updated on every frame because mobile browsers can move the input while the software keyboard opens or changes height.

The result viewport uses the available popper height and a 320-pixel maximum. The scroll bar is visually hidden while the viewport remains scrollable.

## Host Integration Flow

A typical host integration follows this sequence:

1. Render Ui Search Input with a query value or a default value.
2. Receive raw query changes through `onChange`.
3. Start or update the host's search request using the host's own query strategy.
4. Pass `isLoading` and the current `results` back to the component.
5. Handle `onResultSelect` by navigating, opening a record, or applying a selection.
6. Handle `onSubmit` for free-form searches and empty-query resets.
7. Supply `filterChips` and remove chips through `onFilterRemove` when the host maintains structured filters.

```mermaid
sequenceDiagram
    participant User
    participant Input as Ui Search Input
    participant Host as Host Feature
    participant Data as Search Data Source
    User->>Input: Type query
    Input->>Host: onChange(raw value)
    Input->>Input: Debounce query
    Host->>Data: Request matching results
    Host-->>Input: isLoading and results
    Input-->>User: Render skeletons or suggestions
    User->>Input: Select result
    Input->>Host: onResultSelect(result, modifiers)
    Host-->>User: Navigate or apply selection
```

## State Ownership

| State | Owner | Notes |
| --- | --- | --- |
| Raw query in controlled mode | Host | Read from `value`; update through `onChange`. |
| Raw query in uncontrolled mode | Component | Stored from `defaultValue`. |
| Debounced query | Component hook | Used for automatic dropdown eligibility. |
| Search results and loading status | Host | Component only presents supplied data. |
| Dropdown open state | Component, optionally overridden | `showDropdown` can force visibility. |
| Highlighted result | Component | Reset when the flattened result count changes. |
| Filter-chip collection | Host | Component renders and removes by chip id. |
| Hidden-chip popup state | Component | Closed on outside click or when the last hidden chip is removed. |
| Chip overflow count | Component and measurement hook | Based on available width or fixed `limitTags`. |

## Implementation Considerations

- Keep `SearchResult.id` stable. It is used as the result-row key, and unstable identities can produce confusing highlight behavior.
- Treat `onSubmit('')` as a meaningful event. It signals that an applied query should be cleared.
- If result selection navigates, honor the modifier object from mouse selection because the row is not a native link.
- Keep result fetching outside the component. The component has no API client, cache, or request cancellation policy.
- Use `loadingRows` when the host has a known result limit so the loading surface matches the eventual response size.
- Provide `groupBy` only when group labels are meaningful to users; the component renders the returned strings directly.
- Use `disabled` for display-only fields rather than simulating disabled behavior in the host.

## Related Shared Contracts

Ui Search Input is adjacent to other shared UI and search primitives in the frontend core library, including the generic input contract, autocomplete types, searchable-select types, tag-search input types, and the shared search hook. Those modules are not required to render Ui Search Input; they represent alternative or complementary interaction patterns. The source file linked above is the authoritative implementation for this module.

## Summary

Ui Search Input is a reusable search-and-filter interaction surface with a deliberately narrow data boundary. Hosts own query execution, result meaning, and navigation. The component owns input presentation, debouncing, suggestion rendering, keyboard and pointer interaction, chip overflow, loading feedback, and viewport-aware popover positioning. This separation lets the same control serve global search, filtered lists, and structured multi-select fields across OpenFrame applications.

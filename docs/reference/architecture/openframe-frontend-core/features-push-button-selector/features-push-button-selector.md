# Features Push Button Selector

The Features Push Button Selector module provides a reusable, card-based option selector for OpenFrame forms and workflows. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by the web application in this repository.

The selector supports single or multiple selection, optional grouping, server-owned search, lazy paging, loading and error states, disabled-option explanations, empty states, result footers, and a selection summary. Its design keeps the surrounding layout stable when search or pagination is active, which prevents the form from jumping while data is loading.

## Module Purpose

The Features Push Button Selector turns an array of typed options into accessible, visually distinct push-button rows. Each row can expose an icon, display label, description, color metadata, availability state, and an optional section assignment.

The component is intentionally controlled:

- The parent owns `options`.
- The parent owns `selectedIds`.
- The parent receives changes through `onSelectionChange`.
- The parent owns server-side search state and fetches new options.
- The parent owns lazy-loading state and appends additional options.

This separation lets the same UI support platform pickers, database-backed records, and other keyed option sets without embedding data-fetching policy in the selector.

## Architecture Overview

```mermaid
flowchart TD
    ParentForm["Parent Form or Workflow"] --> Selector["PushButtonSelector"]
    ParentForm --> SearchState["Search State"]
    ParentForm --> PagingState["Paging State"]
    Selector --> OptionRows["Selectable Option Rows"]
    Selector --> LoadingStates["Loading and Error States"]
    Selector --> Grouping["Section Grouping"]
    Selector --> Summary["Selection Summary"]
    SearchState --> Selector
    PagingState --> Selector
    Selector --> SelectionChange["onSelectionChange"]
    SelectionChange --> ParentForm
```

The module is a presentation and interaction layer. It does not perform API calls, filter a complete dataset locally, or persist selection. Those responsibilities remain with the host form or page.

## Component Inventory

| Component or type | Role |
| --- | --- |
| `PushButtonSelector` | Main controlled selector. Renders options, handles selection, and coordinates search, paging, loading, errors, and summaries. |
| `SelectableOption` | Generic option model keyed by a string or number identifier. |
| `SectionDefinition` | Defines the ordered section label, icon, and description used to group options. |
| `PushButtonSelectorSearch` | Contract for a server-side search input controlled by the parent. |
| `PushButtonSelectorLazyLoad` | Contract for fixed-height scrolling and parent-owned page loading. |
| `PushButtonSelectorSkeleton` | Whole-component loading view used by unframed consumers. |
| `OptionListSkeleton` | Produces flat or sectioned placeholder rows. |
| `OptionRowSkeleton` | Matches the dimensions of an option row during loading. |
| `SectionHeader` | Renders a section's icon, label, and optional description. |
| `PushButtonSelectorError` | Displays an ODS-styled error message. |

The skeleton and error components are implementation details rather than public selection APIs, but they are important to the module's layout and loading behavior.

## Option And Section Models

### Selectable Option

`SelectableOption<Id>` uses a generic identifier constrained to `string | number`. This allows callers to use UUIDs, enum values, or numeric database keys without converting them to a common representation.

| Field | Type | Behavior |
| --- | --- | --- |
| `id` | `string | number` | Stable selection key. |
| `name` | `string` | Primary option name and fallback display text. |
| `displayName` | `string` | Optional user-facing label that takes precedence over `name`. |
| `description` | `string` | Optional secondary line, truncated to two lines in the row. |
| `icon` | `React.ReactNode` | Optional leading visual. |
| `color` | `string` | Available metadata for consumers, not directly used by the row renderer. |
| `isActive` | `boolean` | Availability metadata for consumers, not independently enforced by the component. |
| `createdAt` | `string` | Optional source metadata. |
| `updatedAt` | `string` | Optional source metadata. |
| `disabled` | `boolean` | Grays out the row and prevents new selection. |
| `disabledReason` | `string` | Tooltip explanation shown for a disabled option. |
| `section` | `string` | Section identifier matched against `SectionDefinition.id`. |

An option that is disabled after it has already been selected remains removable. This avoids trapping stale selections when availability changes after the initial selection.

### Section Definition

A `SectionDefinition` supplies the presentation metadata for a group:

- `id` identifies the group and matches `SelectableOption.section`.
- `label` is the visible section name.
- `icon` is an optional section-leading visual.
- `description` is optional supporting text.

Sections render in the order supplied by the parent. Options with no section are rendered after defined sections in an ungrouped block.

## Selection Behavior

The selector supports two selection modes.

### Multi-Select Mode

Multi-select is enabled by default. Clicking an available row toggles its identifier:

- A selected identifier is removed.
- An unselected identifier is appended.
- The parent receives the resulting array through `onSelectionChange`.

### Single-Select Mode

When `multiSelect` is `false`, the selector behaves like a radio-style toggle with an empty state:

- Clicking an unselected option returns an array containing that identifier.
- Clicking the selected option returns an empty array.

The component does not force a selection in single-select mode. Form-level validation can decide whether an empty result is acceptable.

### Selected Identifier Validation

When options are loaded, the component removes selected identifiers that do not match an available option. In development builds it logs the removed identifiers to help diagnose stale or mismatched data.

When the options array is empty, identifiers are preserved. This is important during initial loading and server-side search because the current option page may not contain every previously selected identifier.

```mermaid
flowchart TD
    Click["User Clicks Option"] --> DisabledCheck{{"Option Disabled?"}}
    DisabledCheck -->|"Yes and Not Selected"| Ignore["Ignore Click"]
    DisabledCheck -->|"No or Already Selected"| ModeCheck{{"Multi-Select?"}}
    ModeCheck -->|"Yes"| Toggle["Add or Remove Identifier"]
    ModeCheck -->|"No"| Replace["Set Empty or Single Identifier"]
    Toggle --> Notify["Call onSelectionChange"]
    Replace --> Notify
    Notify --> Parent["Parent Updates selectedIds"]
```

## Rendering States

### Unframed Consumers

A selector without `search` or `lazyLoad` uses the legacy whole-component state transition:

1. While loading, it renders the title, section headers, help text, and skeleton rows.
2. When an error exists, it renders the title and error panel.
3. Otherwise, it renders the option list and supporting content.

This behavior preserves the existing layout contract for simple, already-fetched lists.

### Framed Consumers

A selector with search or lazy loading keeps its frame mounted while the list content changes. The title, search input, fixed-height viewport, and footer remain in place during loading, errors, empty results, and successful results.

Only the viewport content swaps. This prevents a debounced search or page fetch from collapsing the section and moving surrounding form controls.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: options request starts
    Loading --> Ready: options available
    Loading --> Empty: request succeeds with no options
    Loading --> Error: request fails
    Error --> Loading: request retries
    Empty --> Loading: search or refresh starts
    Ready --> Loading: search or refresh starts
```

### Loading Scope Integration

`useLoadingScope` allows the selector to participate in a parent loading region. The effective loading state is true when either the selector's `isLoading` prop or the surrounding loading scope is active.

When the selector is already inside a loading scope, its own `LoadingRegion` does not announce a duplicate loading message. The rows still receive loading treatment, and framed consumers retain their viewport dimensions.

### Error State

Errors are supplied as a string through `error`. The error view uses ODS error tokens and can include the selector title when the component is rendered in unframed mode. In framed mode, the error is confined to the list content so the surrounding frame remains stable.

### Empty State

When loading has finished and `options` is empty, `emptyMessage` is rendered if supplied. If it is not supplied, the component renders the normal empty list structure. This lets the parent choose whether an empty result should explain a search miss, an unavailable dataset, or a valid no-data condition.

## Search And Lazy Paging

### Server-Side Search

The `search` prop adds an input whose value and change handler are controlled by the parent. The selector deliberately does not call `.filter` on the current option list. A typical flow is:

1. The user types into the mounted input.
2. `search.onChange` updates parent query state.
3. The parent requests matching options.
4. The parent replaces `options`.
5. The selector renders the new result set without losing input focus.

The input remains mounted during loading, so a skeleton swap cannot interrupt typing.

### Lazy Paging

The `lazyLoad` prop changes the option list into a fixed-height scroll viewport. An `IntersectionObserver` watches a sentinel near the bottom of that viewport. When the sentinel becomes visible and another page exists, the selector calls `onLoadMore` unless a page request is already in progress.

The observer uses an 80-pixel root margin to start loading before the user reaches the end. Its effect is re-armed when the option count changes because appending a page moves the sentinel.

The parent must append new options and provide a stable `onLoadMore` callback where possible. An unstable callback causes the observer to be recreated more often, which is safe but wasteful.

```mermaid
sequenceDiagram
    participant User
    participant Viewport
    participant Selector
    participant Parent
    participant DataSource
    User->>Viewport: Scrolls toward the bottom
    Viewport->>Selector: Sentinel intersects viewport
    Selector->>Parent: Calls onLoadMore
    Parent->>DataSource: Requests next page
    DataSource-->>Parent: Returns options and cursor state
    Parent->>Selector: Appends options and updates hasMore
    Selector->>Viewport: Renders additional rows
```

### Paging Loading Indicator

While `isFetchingMore` is true, the selector adds one option-row skeleton below the current list. The initial loading state uses at least four skeleton rows when lazy paging is enabled so the fixed viewport remains visually filled.

## Layout And Visual Structure

The component uses shared size tokens for control and icon dimensions and ODS color tokens for borders, surfaces, text, accents, success states, and errors. Its layout is built from the following layers:

1. Selector stack containing title, controls, list, footer, summary, and help text.
2. Optional server-side search input.
3. Optional fixed-height scrolling frame.
4. Flat or sectioned option list.
5. Option rows with leading icon and text.
6. Static selection box with a check mark for selected rows.
7. Optional footer and selection summary.
8. Required-selection warning when no option is selected.

Selected rows use accent borders, an accent surface, and a slightly enlarged selection indicator. Disabled rows use reduced opacity and a non-selectable cursor unless the option is already selected.

## Supporting Content And Validation

### Selection Summary

When `selectionSummary` is enabled and at least one identifier is selected, the component renders:

- The number of selected items.
- Singular or plural wording based on `multiSelect`.
- Badges for selected options that are currently present in `options`.

The summary is hidden during loading and error states. If selected identifiers are preserved while options are temporarily unavailable, the count can still reflect them while option badges are limited to the currently loaded options.

### Footer And Help Text

`footer` renders directly under the list or scrolling viewport. It is suitable for result counts, paging hints, or contextual actions. `helpText` renders near the bottom of the selector and is also included in the skeleton so the loading layout communicates the same surrounding guidance.

### Required Selection Warning

If the selector has a title, is not marked `optional`, is not loading, and has no valid selected identifiers, it displays a warning asking the user to select at least one option. This is presentation guidance rather than a form submission validator.

## Dependency Relationships

The module is implemented in the OpenFrame OSS Library and consumed as an npm dependency by this repository's web application. The file imports shared library primitives for sizes, class composition, loading, input, badges, and tooltips.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"npm dependency"| Core["OpenFrame Frontend Core"]
    Core --> SelectorModule["Features Push Button Selector"]
    SelectorModule --> Sizes["Component Size Tokens"]
    SelectorModule --> Loading["Loading Components and Scope"]
    SelectorModule --> Ui["Input, Badge, and Tooltip UI"]
    SelectorModule --> Utilities["Class Composition Utility"]
```

The component source is maintained in the upstream library rather than this repository:

[Push Button Selector source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/push-button-selector.tsx)

The frontend consumes the published development package identified by the repository ecosystem metadata as `@flamingo-stack/openframe-frontend-core` at `0.0.977`.

## Data And Event Flow

```mermaid
flowchart TD
    InputData["Parent Options and Selected IDs"] --> Normalize["Validate Loaded Selected IDs"]
    Normalize --> Render["Render Rows and Sections"]
    UserAction["User Activates Row"] --> Guard["Apply Disabled and Selection Rules"]
    Guard --> Change["Create New Selected ID Array"]
    Change --> Callback["onSelectionChange"]
    Callback --> InputData
    SearchAction["User Changes Search Input"] --> SearchCallback["search.onChange"]
    SearchCallback --> ParentFetch["Parent Fetches Results"]
    ParentFetch --> InputData
    PageAction["Sentinel Intersects"] --> PageCallback["lazyLoad.onLoadMore"]
    PageCallback --> ParentAppend["Parent Appends Page"]
    ParentAppend --> InputData
```

The flow is unidirectional. The selector emits user intent, while the parent supplies the authoritative option and selection state on the next render.

## Integration Guidance

### Basic Multi-Select

Provide a stable array of options, the current selected identifiers, and a state updater. The default mode allows multiple rows to be selected.

### Single-Select

Set `multiSelect` to `false` and interpret the returned array as either empty or containing one identifier. Keep validation in the parent form if a choice is required.

### Server-Backed Search

Use `search` when the dataset is too large to preload or when search semantics belong to a backend. Debounce the parent request as appropriate, but keep the search object and callback behavior stable when possible.

### Infinite Paging

Use `lazyLoad` when options arrive in pages. Provide a fixed or bounded `maxHeight`, update `hasMore` from the paging response, set `isFetchingMore` during the request, and append results rather than replacing the existing list.

### Disabled Options

Set both `disabled` and `disabledReason` when users need to understand why an option cannot currently be selected. Previously selected disabled options remain clickable so users can remove them.

### Sectioned Options

Pass `sections` in the desired display order and assign matching section identifiers to options. Options with unknown section identifiers are not rendered under a defined section and can be omitted from the visible grouped output, so section identifiers should be kept consistent between the parent and option data.

## Operational Considerations

- Keep option identifiers stable across refreshes so selection does not appear to move between rows.
- Avoid changing the type of an identifier between requests. Numeric `1` and string `"1"` are distinct identifiers.
- Preserve selected identifiers during an empty or partial server response when the parent expects selections to survive filtering.
- Prefer stable `onLoadMore` callbacks to avoid unnecessary observer recreation.
- Use `optionDescriptions` to make initial skeleton rows match the expected shape when no options have loaded yet.
- Treat `isActive` and `color` as consumer metadata unless the parent also maps those fields into `disabled`, icon, or presentation behavior.
- Provide an explicit `emptyMessage` when an empty result needs user guidance.

## Failure Modes And Troubleshooting

| Symptom | Likely cause | Resolution |
| --- | --- | --- |
| Selected values disappear after options load | A selected identifier is absent from the loaded option set. | Ensure the parent includes selected records in the response or intentionally reconcile selections before rendering. |
| Search input loses focus | The selector is being remounted by the parent or search is implemented outside the `search` prop. | Keep the selector mounted and use the built-in server-side search contract. |
| More pages load repeatedly | `isFetchingMore` is not set while the request is active or `hasMore` remains true after the final page. | Gate the request with accurate paging state. |
| A disabled selected option cannot be removed | The option is being replaced with a different identifier or `selectedIds` is not updated from the callback. | Preserve the same identifier and apply the emitted selection array. |
| Grouped options do not appear | `option.section` does not match any `SectionDefinition.id`. | Align section identifiers or leave the option ungrouped. |
| Loading layout jumps in a framed selector | Search or lazy loading is being conditionally removed during the request. | Keep the `search` or `lazyLoad` configuration present while the request is active. |

## Testing Focus

Tests and reviews of integrations should cover:

- Adding and removing options in multi-select mode.
- Selecting and clearing an option in single-select mode.
- Ignoring new clicks on disabled options while allowing removal of selected disabled options.
- Filtering invalid selected identifiers only after options are available.
- Preserving selected identifiers while the option list is empty.
- Rendering defined sections in order and handling ungrouped options.
- Keeping the search input mounted during loading and errors.
- Triggering lazy loading once per active fetch boundary.
- Showing the additional-row skeleton during page fetches.
- Rendering empty, error, selection-summary, help, and required-selection states.
- Avoiding duplicate loading announcements inside a parent loading scope.

## Summary

Features Push Button Selector is a controlled, reusable selection surface for OpenFrame workflows. Its core value is the combination of straightforward row selection with production-oriented data states: server-owned search, infinite paging, stable framed loading, section grouping, disabled explanations, and explicit form guidance. The host application remains responsible for data retrieval and persistence, while the library component provides consistent interaction and presentation.

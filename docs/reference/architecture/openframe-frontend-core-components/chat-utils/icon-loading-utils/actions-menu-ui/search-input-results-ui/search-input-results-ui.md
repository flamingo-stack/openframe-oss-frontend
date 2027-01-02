# Search Input Results Ui

The Search Input Results Ui module renders the result panel displayed beneath a search input. It owns the result-list presentation for four states: loading, empty, populated, and grouped. It also connects pointer interaction and result selection to the host search control while exposing stable accessibility relationships for keyboard navigation.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The pinned package reference is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

**Source:** [search-input-results.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/search-input-results.tsx)

## Purpose And Scope

Search Input Results Ui is a presentational and interaction boundary for a search dropdown. It does not fetch data, debounce input, maintain query state, or decide which result is selected. The host provides the current result collection and state, then receives callbacks when a row should be highlighted or picked.

Its responsibilities are:

- Render a loading region with a configurable number of skeleton rows.
- Render a caller-provided empty-state message when there are no results.
- Render result rows using a default layout or a caller-provided renderer.
- Render either a flat list or groups of results while preserving one global highlight index.
- Associate each row with the host list identifier for active-descendant accessibility.
- Report mouse-enter highlighting and click-based selection to the host.

Its non-responsibilities are data retrieval, result ordering, filtering, keyboard event handling, focus management, and navigation after selection.

## Architecture Overview

The module is one UI component in the shared OpenFrame frontend component library. The host search input supplies state and callbacks. Shared loading primitives provide the loading announcement and skeleton collection, while the `SearchResult` contract supplies the row data.

```mermaid
flowchart LR
    HostSearch["Search Input Host"] --> Results["SearchInputResults"]
    ResultType["SearchResult Contract"] --> Results
    Results --> Renderer["Default Or Custom Result Renderer"]
    Results --> LoadingRegion["LoadingRegion"]
    Results --> LoadingItems["LoadingItems"]
    LoadingItems --> Skeleton["TextLineSkeleton"]
    Results --> Rows["Option Rows"]
```

The source component is implemented in the OpenFrame OSS Library rather than in this repository's application code. At runtime, an OpenFrame OSS Frontend application imports the published frontend-core artifact and renders this component as part of its search UI.

## Component Contract

`SearchInputResults` accepts the following props:

```typescript
interface SearchInputResultsProps {
  listId: string;
  results: SearchResult[];
  groups: Map<string, SearchResult[]> | null;
  isLoading: boolean;
  loadingRows: number;
  emptyText: string;
  highlightedIndex: number;
  onHighlight: (index: number) => void;
  onPick: (result: SearchResult, event: ReactMouseEvent) => void;
  renderResult?: (result: SearchResult, isHighlighted: boolean) => ReactNode;
}
```

The component imports `SearchResult` from the search-input module. The provided source shows that each result must expose an `id` and `title`; the default renderer also reads optional `icon`, `description`, and `type` values.

### Prop Behavior

| Prop | Role | Behavioral Notes |
| --- | --- | --- |
| `listId` | Identifies the result list | Used to construct each row ID. The owning field can use the same value in `aria-controls`. |
| `results` | Flat result collection | Used when `groups` is null and also determines whether the empty state is shown. |
| `groups` | Optional grouped result collection | A `Map` entry becomes a labeled section. Results receive global indexes across all groups. |
| `isLoading` | Selects loading mode | Loading takes precedence over results and empty-state rendering. |
| `loadingRows` | Skeleton row count | Passed to `LoadingItems`. |
| `emptyText` | Empty-state content | Rendered only when loading is false and `results` is empty. |
| `highlightedIndex` | Active row index | Compared with each row's flat or global index. |
| `onHighlight` | Highlight callback | Called with the row index when the pointer enters a row. |
| `onPick` | Selection callback | Receives the selected result and the originating mouse event. |
| `renderResult` | Optional row-content renderer | Receives the result and whether it is highlighted. The default renderer is used when omitted. |

## Rendering States

The component evaluates states in a deliberate order. Loading always wins, followed by empty results, followed by populated results. This prevents stale results from being displayed while a new query is being read.

```mermaid
flowchart TD
    Start["Render SearchInputResults"] --> Loading{{"isLoading?"}}
    Loading -->|"Yes"| LoadingView["LoadingRegion with Skeleton Rows"]
    Loading -->|"No"| Empty{{"results is empty?"}}
    Empty -->|"Yes"| EmptyView["Empty Text"]
    Empty -->|"No"| Grouped{{"groups provided?"}}
    Grouped -->|"Yes"| GroupedView["Grouped Result Sections"]
    Grouped -->|"No"| FlatView["Flat Result Rows"]
```

### Loading State

When `isLoading` is true, the component returns a `LoadingRegion` labeled `Loading results`. Inside it, `LoadingItems` creates `loadingRows` rows. Each row uses the shared `SEARCH_RESULT_ROW_CLASS` frame and a `TextLineSkeleton` sized like an `h6` line.

Loading rows are marked `aria-hidden` and do not behave as selectable options. This keeps placeholder content out of the active result-list interaction model while still communicating progress through the loading region.

### Empty State

When loading has finished and `results.length` is zero, the component returns a compact text container containing `emptyText`. It does not render an option row, invoke result callbacks, or create a row ID.

The empty branch checks the flat `results` array even when a `groups` map is supplied. Hosts should therefore keep `results` consistent with the grouped data they provide.

### Flat Results

For a non-empty result set with no groups, every result is mapped directly to one option row. The array index is the row's highlight index and is used to generate its ID.

### Grouped Results

When `groups` is non-null, each map entry produces a section with:

1. A group-label header.
2. The group's result rows.

The component uses a `globalIndex` counter rather than restarting indexes in each group. Highlighting and active-descendant behavior therefore remain compatible with one list-wide `highlightedIndex`.

## Result Rows And Default Presentation

The component defines one shared row frame for both loaded rows and loading placeholders:

- Flexible horizontal layout with a minimum height.
- Bottom border except on the final row in a contiguous row set.
- Horizontal padding based on the OpenFrame spacing tokens.
- Pointer cursor and hover transition for loaded rows.

The default result renderer lays out an optional icon, the title and description stack, and an optional uppercase type label. Titles and descriptions are truncated and expose their full values through the `title` attribute. The title uses the accent text color while highlighted and the primary text color otherwise.

A custom `renderResult` replaces only the inner row content. The outer option row, key, ID, selection state, pointer handlers, and highlight behavior remain owned by Search Input Results Ui.

## Accessibility Model

Search Input Results Ui supplies the row-side pieces of a composite search control:

- Each loaded result row has `role="option"`.
- `aria-selected` is true only for the row whose index equals `highlightedIndex`.
- Each row ID is generated by `searchResultRowId(listId, index)`, producing the format `listId-index`.
- The component documentation comments establish that the owning field should point `aria-activedescendant` at the highlighted row and use `aria-controls` to reference the list ID.
- Loading rows are hidden from assistive technology with `aria-hidden`.
- Group labels are rendered as visible section headings, while selection remains list-wide rather than group-local.

The component does not render the owning input or attach `aria-activedescendant` itself. The host must keep the input's active-descendant value synchronized with the same `listId` and highlighted index used here.

## Interaction And Data Flow

Pointer movement changes the highlighted index through `onHighlight`. Clicking a result sends both the result object and the original mouse event through `onPick`, allowing the host to prevent default behavior, close the popup, navigate, or preserve modifier-key behavior.

```mermaid
sequenceDiagram
    participant User as User
    participant Host as Search Input Host
    participant Results as SearchInputResults
    participant Callback as Host Callback
    User->>Results: Move pointer over result row
    Results->>Callback: onHighlight(global index)
    Callback-->>Host: Update highlightedIndex
    Host-->>Results: Re-render selected row
    User->>Results: Click result row
    Results->>Callback: onPick(result, mouse event)
    Callback-->>Host: Apply selection behavior
```

The component is intentionally controlled: it reads `highlightedIndex` from props rather than storing a local highlight value. This allows keyboard navigation implemented by the host to share exactly the same active row as pointer navigation.

## Group Indexing And Stable Row IDs

The row ID helper is exported separately:

```typescript
searchResultRowId(listId: string, index: number): string
```

It returns a simple concatenation of the list ID, a hyphen, and the numeric index. For grouped results, the index is the position in the flattened visual order, not the position within an individual group. For example, if the first group contains two results, the first result in the second group receives index `2`.

Because the row key is `result.id` while the DOM ID is position-based, hosts should provide stable unique result IDs and should keep result ordering synchronized with keyboard navigation. If the order changes, the highlighted index and active-descendant value should be recalculated by the host.

## Dependency Roles

| Dependency | Role in this module |
| --- | --- |
| `cn` utility | Combines the shared row classes with highlight and hover classes. |
| `LoadingRegion` | Provides the loading-state region and its accessible label. |
| `TextLineSkeleton` | Displays one loading placeholder line per loading row. |
| `LoadingItems` | Repeats the loading-row factory for the requested count. |
| `SearchResult` | Defines the result data consumed by the default renderer and callbacks. |
| React `ReactNode` and mouse-event types | Support custom row content and typed selection events. |

The loading primitives and search-result contract are imported from the same frontend-core component library. They are implementation dependencies of the published artifact rather than services that the application must configure separately.

## Integration Guidance

A host integrating the component should:

1. Generate or obtain a `listId` and use it consistently for the owning field and result list.
2. Keep `results`, `groups`, `isLoading`, and `highlightedIndex` in one controlled state model.
3. Flatten grouped results in the same visual order when implementing keyboard movement.
4. Set the input's active descendant to the generated ID for the current highlighted index.
5. Decide whether a click should close the result panel, navigate, submit a value, or preserve the event's modifier keys inside `onPick`.
6. Provide a custom renderer only when the default title, description, icon, and type layout is insufficient.
7. Supply an accurate `loadingRows` value and a useful `emptyText` message for the current search context.

## Operational Characteristics

Search Input Results Ui has no network, storage, timer, or subscription behavior. Rendering is synchronous for loaded and empty states. Loading repetition is delegated to `LoadingItems`, and result-row rendering is proportional to the number of visible results plus group headers.

The component returns React nodes directly and does not expose an imperative API. Its only exported helper is `searchResultRowId`, which is useful when the host must construct an active-descendant reference.

## Testing Considerations

Tests for a host or wrapper around this module should cover:

- Loading takes precedence over stale results and empty text.
- The requested number of loading rows is passed through.
- Empty text appears only after loading completes and the flat result list is empty.
- Flat rows receive sequential IDs and option roles.
- Grouped rows use one global index across all groups.
- Only the highlighted row has `aria-selected` and the highlighted class.
- Pointer entry calls `onHighlight` with the expected flat index.
- Click calls `onPick` with the original result and mouse event.
- Custom rendering receives the correct highlighted flag.
- Optional icon, description, and type fields render correctly in the default renderer.
- Stable result IDs are used as React keys.

## Source And Version Context

The documented implementation is the `SearchInputResults` component in the OpenFrame OSS Library. OpenFrame OSS Frontend consumes it through `@flamingo-stack/openframe-frontend-core` at the package reference recorded for this repository. The source link above is pinned to the revision represented by the provided component snapshot.

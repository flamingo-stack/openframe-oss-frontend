# List Search Bar

The List Search Bar module provides a reusable client-side search field for list views whose search is applied explicitly. It keeps text being typed separate from the list's active search until the visitor submits it, immediately clears the active search when the field is emptied, mirrors search changes made elsewhere, and can display debounced suggestions from the list's own endpoint.

The implementation is published by the OpenFrame OSS Library as part of the `@flamingo-stack/openframe-frontend-core` artifact and is run by this repository's web applications. The source file is [`list-search-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/list-search/list-search-bar.tsx).

## Responsibilities

The List Search Bar coordinates four concerns:

- **Editable search text**: displays the current active search and lets the visitor edit a pending query.
- **Explicit application**: trims and forwards submitted text through `onSearch`.
- **Filter presentation**: passes filter-chip configuration through to the underlying `SearchInput`.
- **Endpoint-backed suggestions**: optionally waits for a typing pause, fetches up to five records, renders them as record rows, and navigates when a suggestion is selected.

It does not own list data, pagination, filtering semantics, or result ranking. The parent list owns the active `search` value and decides how `onSearch` changes list state.

## Architecture Overview

The module is a thin adapter around shared UI, fetching, navigation, and chat-runtime services. `ListSearchBar` translates list-specific suggestion data into the generic result shape expected by `SearchInput` and translates a selected result back into a destination supplied by the list.

```mermaid
flowchart LR
    ParentList["Parent List"] -->|"search and onSearch"| ListSearchBar["List Search Bar"]
    ListSearchBar --> SearchInput["Search Input"]
    ListSearchBar --> Debounce["useDebounce"]
    ListSearchBar --> SelfFetch["useSelfFetch"]
    ListSearchBar --> Runtime["Chat Runtime"]
    SearchInput -->|"typed text and submit"| ListSearchBar
    SelfFetch -->|"suggestion response"| ListSearchBar
    ListSearchBar -->|"normalized results"| ResultRow["Record Search Result Row"]
    ListSearchBar -->|"imperative destination"| Navigation["Navigation Utility"]
```

### Dependency Roles

| Dependency | Role in the List Search Bar |
| --- | --- |
| `SearchInput` | Renders the field, chips, loading state, dropdown, keyboard interaction, and result selection behavior. |
| `useState` | Stores the editable field text and the last active search value used for synchronization. |
| `useDebounce` | Delays suggestion requests until the visitor has paused typing for 300 milliseconds. |
| `useSelfFetch` | Fetches the configured suggestion endpoint and exposes response data and loading state. |
| `RecordSearchResultRow` | Renders each suggestion using the shared record result presentation. |
| `useChatRuntime` | Supplies the runtime required by imperative navigation. |
| `executeNavigationImperative` | Opens the selected suggestion at its resolved destination. |
| `isModifierClick` | Preserves new-tab or modified-click behavior when a suggestion is selected. |

## Public API

### `ListSearchBarProps<T>`

`ListSearchBarProps<T>` is generic over the response type returned by the optional suggestion endpoint. It combines the List Search Bar contract with selected presentation props from `SearchInput`.

```typescript
interface ListSearchBarProps<T> extends Pick<
  SearchInputProps,
  'placeholder' | 'filterChips' | 'onFilterRemove' | 'collapsible' | 'className'
> {
  search: string;
  onSearch: (words: string) => void;
  suggest?: ListSuggest<T>;
}
```

| Property | Required | Description |
| --- | --- | --- |
| `search` | Yes | The search currently applied to the parent list. This is also the initial field value. |
| `onSearch` | Yes | Receives the trimmed query when the visitor submits. An empty string removes the active search. |
| `suggest` | No | Configures endpoint-backed suggestions. If omitted, the field has no suggestion dropdown. |
| `placeholder` | No | Placeholder passed to `SearchInput`. |
| `filterChips` | No | Active list filters rendered as chips inside the search field. |
| `onFilterRemove` | No | Callback passed through for removing a filter chip. |
| `collapsible` | No | Enables the underlying field's collapsible presentation. |
| `className` | No | Additional styling class passed to `SearchInput`. |

### `ListSuggest<T>`

`ListSuggest<T>` describes how a list exposes and maps its own suggestion search.

```typescript
interface ListSuggest<T> {
  urlOf: (words: string, limit: number) => string;
  itemsOf: (answer: T) => ListSuggestion[];
  emptyText: string;
}
```

| Property | Description |
| --- | --- |
| `urlOf` | Builds the endpoint URL from the debounced words and requested result limit. |
| `itemsOf` | Converts the endpoint response into displayable `ListSuggestion` objects. |
| `emptyText` | Text shown by the field when an eligible query has no suggestions. |

The List Search Bar always calls `urlOf` with a limit of `5`. The endpoint and response mapping remain list-specific, so suggestions come from the same domain as the list rather than from a global search index.

### `ListSuggestion`

```typescript
interface ListSuggestion {
  sourceId: string;
  title: string;
  href: string;
  targetPlatform?: string | null;
}
```

| Property | Description |
| --- | --- |
| `sourceId` | Stable `record://<type>/<id>` identifier used as the result ID and to provide record-type context to the result row. |
| `title` | Text displayed in the suggestion row. |
| `href` | Destination used when the suggestion is opened. |
| `targetPlatform` | Optional platform destination hint passed to the navigation utility. |

## Search State Model

The component deliberately maintains two related values:

- `search`: the controlled value owned by the parent and already applied to the list.
- `text`: the local field value, which may contain a query that has not yet been applied.

This separation prevents every keystroke from triggering the parent list's search operation. Submission is the boundary at which pending text becomes active search.

```mermaid
stateDiagram-v2
    [*] --> ActiveSearch
    ActiveSearch --> PendingText: "visitor edits field"
    PendingText --> ActiveSearch: "submit trimmed text"
    PendingText --> ActiveSearch: "empty field"
    ActiveSearch --> ActiveSearch: "parent changes search externally"
    ActiveSearch --> [*]
```

### External Synchronization

The component initializes `text` from `search`. It also tracks `syncedSearch`. During rendering, if the parent supplies a different `search`, the component updates both the synchronization marker and the displayed text. This covers changes caused by navigation, a cleared filter, or another control that changes the list query.

The result is that the field reflects the list's actual active search rather than retaining stale local text.

## Suggestion Behavior

Suggestions are enabled only when all of the following are true:

1. A `suggest` configuration is provided.
2. The trimmed field text contains at least two letters.
3. The typed text differs from the active `search`.
4. The debounced value still contains at least two letters before the request is made.

The constants governing this behavior are:

| Constant | Value | Purpose |
| --- | ---: | --- |
| `TYPING_PAUSE_MS` | `300` ms | Delay before a suggestion request is eligible. |
| `MIN_LETTERS` | `2` | Minimum query length for suggestions and the field's result threshold. |
| `SUGGESTIONS_LIMIT` | `5` | Maximum number of records requested and loading rows displayed. |

```mermaid
flowchart TD
    Edit["Visitor edits field"] --> Trim["Trim text"]
    Trim --> Length{"At least two letters?"}
    Length -->|"No"| NoRequest["No suggestion request"]
    Length -->|"Yes"| Compare{"Different from active search?"}
    Compare -->|"No"| NoRequest
    Compare -->|"Yes"| Pause["Wait 300 milliseconds"]
    Pause --> Fetch["Build URL and fetch up to five records"]
    Fetch --> Map["Map response with itemsOf"]
    Map --> Rows["Render suggestion rows"]
```

When the typed text is the same as the active search, no suggestion request is made. This avoids suggesting the list's already-applied query and keeps the dropdown focused on new input.

## Data Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Bar as List Search Bar
    participant Input as Search Input
    participant Endpoint as List Endpoint
    participant Parent as Parent List

    Visitor->>Input: Types query
    Input->>Bar: onChange text
    Bar->>Bar: Trim and debounce for 300 milliseconds
    Bar->>Endpoint: Request URL for query and limit five
    Endpoint-->>Bar: Response T
    Bar->>Bar: Convert response with itemsOf
    Bar->>Input: Provide result IDs and titles
    Visitor->>Input: Submits query
    Input->>Bar: onSubmit value
    Bar->>Parent: onSearch(trimmed value)
```

An empty submitted value is significant: `onSearch('')` tells the parent to remove the active search. Emptying the field is therefore not merely a visual operation; the parent receives the cleared state through the normal submit path used by `SearchInput`.

## Rendering And Selection

The component passes the following configuration to `SearchInput`:

- `value`: local `text`.
- `onChange`: local state setter.
- `onSubmit`: trims the submitted value before calling `onSearch`.
- `results`: maps each suggestion to `{ id, title, metadata }`.
- `renderResult`: uses `RecordSearchResultRow` and forwards highlight state.
- `minQueryLength`: `2`.
- `debounceMs`: `0`, because debouncing is handled explicitly by `useDebounce` before fetching.
- `loadingRows`: `5`.
- `emptyResultsText`: `suggest.emptyText`, when suggestion mode is configured.
- `showDropdown`: enabled only while the component is actively suggesting.

The component reports loading while either the debounce value is catching up with typed text or `useSelfFetch` is loading. This lets the field show loading rows during both the pause and the network request.

### Selection Resolution

A selected generic result is matched back to the current `suggestions` array by `sourceId`. If no matching suggestion exists, the selection is ignored. This guard prevents navigation using a stale or unrelated result ID.

For a valid selection, the component calls `executeNavigationImperative` with:

- the chat runtime from `useChatRuntime`;
- the selected suggestion's `href`;
- `targetPlatform`, normalized from `undefined` to `null`; and
- a `clickedForNewTab` flag calculated by `isModifierClick`.

A keyboard Enter selection has no pointer modifiers. A modified pointer selection can therefore preserve the browser-like new-tab behavior even though the result row itself is not rendered as a native link.

```mermaid
flowchart LR
    Result["Selected Search Result"] --> Match["Find matching sourceId"]
    Match -->|"No match"| Ignore["Ignore selection"]
    Match -->|"Match"| Modifiers["Check click modifiers"]
    Modifiers --> Navigate["Imperative navigation"]
    Navigate --> Destination["Suggestion href and target platform"]
```

## Integration Guidance

A parent list should:

1. Keep the applied query in its own state or query-parameter model.
2. Pass that applied query as `search`.
3. Implement `onSearch` so the list refreshes or updates its URL with the trimmed value.
4. Provide `suggest` only when the list has an endpoint that can return records in the list's own shape.
5. Map endpoint results to stable `sourceId`, display `title`, and navigable `href` values.
6. Pass filter chips when the list supports removable filters.

The `urlOf` function should encode query words as required by the endpoint. The List Search Bar does not alter or encode the URL returned by `urlOf`; URL construction is the responsibility of the list integration.

## Process Flows And Edge Cases

### Initial Render

- `text` starts with `search`.
- No suggestion request is made unless the initial text is eligible and differs from `search`. Because the initial text equals `search`, the initial active query does not produce suggestions.
- The field receives the current filter-chip and presentation props.

### Typing One Character

The text is stored locally, but it is below `MIN_LETTERS`, so the component does not request suggestions and hides the dropdown.

### Typing Two Or More New Characters

The component marks itself as suggesting, debounces the trimmed text for 300 milliseconds, requests up to five records, maps the response, and displays result rows. While the debounce or fetch is active, loading state is reported to `SearchInput`.

### Reaching The Active Query

If the visitor edits the field back to the same text as `search`, suggestions are disabled. The component does not request records for a query that is already applied.

### Clearing The Field

The empty text cannot qualify for suggestions. When `SearchInput` submits the cleared value, `onSearch` receives an empty string so the parent can remove the list search.

### Parent-Side Search Change

If the parent changes `search` independently, the component synchronizes its local field text during render. The next display therefore shows the parent's active query rather than the previous pending text.

### Stale Result Selection

Selection is ignored when the selected result ID is absent from the current suggestion array. This avoids navigating from a stale result after the suggestion set changes.

### No Suggestion Configuration

Without `suggest`, the field still supports applied search and filter chips, but suggestion fetching, suggestion rows, and suggestion empty-state text are unavailable.

## Operational Considerations

- **Request volume**: the explicit 300 millisecond debounce limits calls while typing, and the two-letter minimum prevents very broad one-character requests.
- **Result scope**: consumers control the endpoint, so returned suggestions should be records the corresponding list can actually display or open.
- **Navigation safety**: destinations are supplied by the consumer and passed to the shared navigation utility; consumers should produce valid, expected `href` values.
- **Loading feedback**: loading covers both debounce lag and network activity, preventing the field from appearing idle while a request is pending.
- **Controlled search semantics**: the parent remains the source of truth for the applied query. Local field state is only a pending-edit buffer until submission.

## Source And Ownership

The List Search Bar implementation belongs to the OpenFrame OSS Library rather than this frontend repository's local source tree. This repository consumes the published frontend-core artifact at the pinned prerelease package version recorded for the application. Changes to the component contract or behavior should therefore be coordinated with the library source and its consumers.

For the authoritative implementation, see [`list-search-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/list-search/list-search-bar.tsx).

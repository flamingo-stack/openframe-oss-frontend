# Knowledge Base Tag Search

The Knowledge Base Tag Search module centralizes search-text and tag-filter state for Knowledge Base lists. It keeps the text field responsive while the URL is being updated, persists selected tags in query parameters, exposes derived values for tag controls and API queries, and resets cursor pagination whenever the narrowing criteria change.

The module contains one core component: `useTagSearchState` and its `TagSearchState` contract.

## Purpose and Scope

Knowledge Base views commonly need to combine two independent narrowing mechanisms:

- Free-text search entered by the user.
- A set of selected tags identified by stable IDs and displayed by tag keys.

`useTagSearchState` provides a single state model for both mechanisms. The model is URL-backed, so the current filter can survive refreshes and browser back-forward navigation. It also coordinates filter changes with cursor-based pagination so a cursor produced for one filter is not reused with another filter.

The module does not fetch articles, render the search field, or own the tag-selection UI. Instead, it supplies state and callbacks to those consumers.

## Architecture Overview

The hook is an application-level adapter around shared frontend-core hooks and application tag types.

```mermaid
flowchart TD
    View["Knowledge Base View"] --> Hook["useTagSearchState"]
    Hook --> ApiParams["useApiParams"]
    Hook --> SearchParam["useSearchParam"]
    Hook --> TagType["SelectableTag"]
    ApiParams --> Url["URL Query Parameters"]
    SearchParam --> Url
    Hook --> Derived["Derived Tag Options and IDs"]
    Hook --> Actions["Search and Tag Actions"]
    Actions --> Url
    Url --> Query["Knowledge Base Query"]
```

### Core Source

The implementation is located at:

`apps/web/src/app/(app)/knowledge-base/components/shared/use-tag-search-state.ts`

The module exports the `TagSearchState` interface and the `useTagSearchState` hook. The internal `encodeTag` and `decodeTag` helpers define the URL representation for selected tags.

## State Contract

`TagSearchState` exposes the following values and operations:

| Member | Type | Responsibility |
| --- | --- | --- |
| `search` | `string` | Current text shown in the search box. It may be ahead of the URL during the debounce interval. |
| `urlSearch` | `string` | Search value currently represented by the URL and therefore read by a query. |
| `setSearch` | `(value: string) => void` | Updates the responsive search value and schedules the URL update. |
| `selectedTags` | `SelectableTag[]` | Valid tag entries decoded from the URL. |
| `tagIds` | `string[]` | Selected tag IDs for API or query variables. |
| `tagSearchOptions` | `TagSearchOption<string>[]` | Selected tags mapped to `{ label, value }` options for shared tag controls. |
| `addTag` | `(tag: SelectableTag) => void` | Adds a tag unless its ID is already selected. |
| `removeTag` | `(id: string) => void` | Removes all URL entries matching the supplied tag ID. |
| `setTags` | `(tags: SelectableTag[]) => void` | Replaces the complete selected-tag set while preserving search text. |
| `clearAll` | `() => void` | Clears search text and all selected tags. |

`SelectableTag` is the application-owned tag shape consumed by the hook. The implementation expects it to provide an `id` and a `key`.

## URL State Model

The hook initializes `useApiParams` with two parameters:

- `search`: a string whose default is the empty string.
- `tags`: an array whose default is an empty array.

The optional `prefix` argument namespaces these parameters. This is useful when multiple tables or tabs share a page query string. For example, a caller can use a prefix to keep article search state separate from another list's search state.

### Tag Encoding

Each selected tag is stored as one repeated `tags` entry using the following format:

```text
 tags=<id>:<key>
```

The implementation splits only on the first colon when decoding. This preserves colons that occur in a tag key. Malformed entries are ignored when `selectedTags` is derived:

- An entry without a colon is invalid.
- An entry whose first colon is at position zero is invalid.
- A valid entry may contain additional colons in its key.

The encoding intentionally uses repeated query parameters instead of joining values with commas. This avoids ambiguity when tag keys contain commas or colons.

```mermaid
flowchart LR
    Tag["SelectableTag: id and key"] --> Encode["encodeTag"]
    Encode --> Entry["Repeated tags URL Entry"]
    Entry --> Decode["decodeTag"]
    Decode --> Selected["selectedTags"]
    Selected --> IDs["tagIds"]
    Selected --> Options["tagSearchOptions"]
```

### Search Values

Search has two observable representations:

1. `search` is the local, responsive value used by the input.
2. `urlSearch` is the debounced value currently stored in query parameters.

The hook delegates this behavior to `useSearchParam` with a 300-millisecond debounce. This prevents every keystroke from immediately causing router navigation while allowing the input to remain responsive.

The distinction matters to query consumers: `urlSearch` is the value that corresponds to the current URL-backed query state, whereas `search` can temporarily contain the next value while the debounce is pending.

## Pagination Coordination

`useApiParams` is configured with `CURSOR_PAGER_KEYS` as `resetKeys`. Consequently, changing either `search` or `tags` clears cursor pagination in the same URL update. This prevents an old cursor from being combined with a new filter and returning an invalid or misleading page.

The configuration also sets `resetHistory` to `push`. Filter changes therefore create navigable history entries rather than silently replacing the current entry. In practical terms, a user who changes filters after reaching a later page can use Back to return to the prior filtered view.

```mermaid
sequenceDiagram
    participant User as User
    participant Hook as useTagSearchState
    participant Params as URL Parameter State
    participant Query as Knowledge Base Query

    User->>Hook: Type text or select a tag
    Hook->>Hook: Update local search immediately
    Hook->>Params: Debounced filter write
    Params->>Params: Remove cursor keys in the same update
    Params->>Query: Expose new URL-backed search and tags
    Query->>User: Load the first page for the new narrowing
```

## Derived Values

The hook memoizes the values that are reused by view and query consumers.

### Selected Tags

`selectedTags` maps each URL entry through `decodeTag`. Invalid entries produce no item. The resulting array contains the stable ID and display key for every valid selected tag.

### Tag IDs

`tagIds` projects `selectedTags` to IDs. This is the query-friendly representation and should be preferred when the data layer expects only identifiers.

### Tag Search Options

`tagSearchOptions` maps each selected tag to a shared option shape:

```typescript
{
  label: tag.key,
  value: tag.id,
}
```

This allows shared tag-selection components to display the tag key while using the stable ID as the selected value.

## Action Behavior

### Setting Search

`setSearch` comes from `useSearchParam`. It updates the local input state immediately and writes the `search` URL parameter after 300 milliseconds. The URL write is performed through `setParam`, allowing the shared parameter layer to apply pagination reset behavior.

### Adding a Tag

`addTag` first checks the existing encoded entries by decoding each entry and comparing IDs. If a tag with the same ID is already selected, the action is a no-op. Otherwise, it appends the encoded tag to the existing array and writes the complete `tags` parameter.

This makes tag ID the uniqueness boundary. Two entries with the same ID cannot be selected through `addTag`, even if their keys differ.

### Removing a Tag

`removeTag` filters the encoded URL entries by decoded ID and writes the remaining entries. If duplicate entries already exist in the URL, all entries with the requested ID are removed.

### Replacing Tags

`setTags` maps the supplied tags through `encodeTag` and replaces the `tags` parameter. It does not change the search parameter, so callers can replace tag narrowing without discarding the user's text query.

### Clearing All Filters

`clearAll` clears the local search value and writes an empty search value together with an empty tag array. The operation is intended to return the list to its unfiltered first page through the normal cursor-reset configuration.

## Data Flow

The following flow summarizes a typical query cycle:

```mermaid
flowchart TD
    Start["User Changes Filter"] --> Local["Update Local Search or Tag Selection"]
    Local --> Debounce{{"Search Debounce?"}}
    Debounce -->|"Yes"| Wait["Wait 300 Milliseconds"]
    Debounce -->|"No"| Write["Write URL Parameters"]
    Wait --> Write
    Write --> Reset["Reset Cursor Pager Keys"]
    Reset --> Read["Read URL-Backed Search and Tags"]
    Read --> Decode["Decode Tag Entries"]
    Decode --> Build["Build Query Values"]
    Build --> Fetch["Fetch Knowledge Base Page"]
    Fetch --> Render["Render Matching Results"]
```

## Integration Guidance

Consumers should generally use the hook as the single source of truth for Knowledge Base search and tag filtering:

1. Pass the page-specific `prefix` when a page contains more than one independently filtered list.
2. Bind the search input to `search`, not `urlSearch`, so typing remains immediate.
3. Use `urlSearch` when describing the value that drives URL-backed fetching or query state.
4. Use `tagIds` for API variables that require identifiers.
5. Use `selectedTags` when the UI needs both IDs and display keys.
6. Use `tagSearchOptions` when integrating with a shared selectable-tag control.
7. Call `setTags` for bulk replacement and `clearAll` for the complete reset path.

The hook assumes that the surrounding query layer reads the same URL parameter namespace. A caller using `prefix` must apply the corresponding prefix consistently to the list's pagination and query parameters.

## Invariants and Edge Cases

- Search and tags are URL-backed; refresh and browser navigation can restore them.
- Search input state can temporarily differ from `urlSearch` during the 300-millisecond debounce.
- A tag ID is unique within the selection produced by `addTag`.
- Tag keys may contain colons because decoding splits only at the first colon.
- Tag keys may contain commas because tags are represented as repeated parameters rather than a comma-separated string.
- Malformed tag entries are ignored instead of causing the hook to throw.
- Search and tag changes reset cursor pagination through the shared API-parameter configuration.
- Removing a tag operates by ID and removes every matching encoded entry.
- Replacing tags does not alter the current search text.

## Maintenance Notes

When changing this module, preserve the separation between responsive input state and URL-backed query state. Any modification to URL serialization should continue to support repeated tag parameters and keys containing additional colons. Changes to filter writes should also retain the cursor reset behavior; otherwise, a cursor from a previous narrowing can be sent with a new search or tag set.

If the shared parameter or search hooks change their contracts, update this module's integration assumptions and the `TagSearchState` documentation together. The hook's public interface is deliberately small, so downstream components should not need to know how URL entries are encoded internally.

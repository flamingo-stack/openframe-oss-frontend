# Ui Server Search Options

The Ui Server Search Options module provides React hooks for picker components whose options are supplied by a server-side search. It preserves the visible option list while a new query is loading and preserves labels and other option metadata for selected values that are temporarily absent from the latest server response.

The module is published as part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in the OpenFrame frontend. Its source is [`server-search-options.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/server-search-options.ts).

## Purpose and Scope

A client-filtered picker normally receives a complete option set and filters it locally. A server-search picker behaves differently: each query can replace `options` with the server response for that query. That replacement creates two user-interface problems:

- If a caller clears `options` while a request is in flight, the picker can flash an empty state between keystrokes.
- A selected value can disappear from the current response, causing its label or icon to disappear even though the value remains selected.

The Ui Server Search Options module addresses these problems without changing the behavior of client-filtered pickers. Both public hooks accept an `enabled` flag and remain inert when it is `false`.

## Architecture Overview

The module is intentionally small and state-oriented. It does not perform network requests, debounce input, filter options, or select values. The caller owns those responsibilities and supplies the current options, loading state, and selection.

```mermaid
flowchart LR
    Picker["Server Search Picker"] --> Inputs["Current Options, Selection, Loading State"]
    Inputs --> Settled["useSettledOptions"]
    Inputs --> Remembered["useRememberedSelection"]
    Settled --> Visible["Stable Visible Options"]
    Remembered --> Metadata["Selected Option Metadata"]
    Visible --> Picker
    Metadata --> Picker
```

The two hooks solve complementary problems:

| Hook | Responsibility | Returned value |
| --- | --- | --- |
| `useSettledOptions` | Keeps the last settled list visible when a loading request has temporarily produced an empty list | `O[]` |
| `useRememberedSelection` | Keeps the most recent option object for each still-selected value | `ReadonlyMap<T, O>` |

## Components and State Ownership

### `useSettledOptions`

`useSettledOptions<O>(options, isLoading, enabled)` tracks the most recent options array that was observed while the hook was enabled and not loading.

Its behavior is:

1. Initialize the settled snapshot from the initial `options` array.
2. When enabled and not loading, remember a new `options` array.
3. When enabled, loading, and `options` is empty, return the remembered settled array.
4. Otherwise, return the caller's current `options` array unchanged.
5. When disabled, return the caller's `options` array and do not apply server-search stabilization.

The hook uses array identity to recognize a new settled snapshot. The state adjustment occurs during render rather than in an effect so the current render can use the correct value immediately. This avoids painting one frame using an outdated snapshot after the request has settled.

```mermaid
flowchart TD
    Start["Render With Options"] --> Enabled{{"Enabled?"}}
    Enabled -->|"No"| PassThrough["Return Current Options"]
    Enabled -->|"Yes"| Loading{{"Loading?"}}
    Loading -->|"No"| Settle["Remember Current Options"]
    Loading -->|"Yes"| Empty{{"Options Empty?"}}
    Empty -->|"Yes"| Fallback["Return Last Settled Options"]
    Empty -->|"No"| PassThrough
    Settle --> PassThrough
```

An empty response is not treated as a loading fallback once loading has finished. After a request settles with no results, the empty array is returned so the picker can show its genuine empty state.

### `useRememberedSelection`

`useRememberedSelection<T, O extends { value: T }>(options, selected, enabled)` maintains a map from selected values to their latest known option objects.

For every value in `selected`, the hook prefers:

1. The matching option in the current `options` array.
2. The previously remembered option for that value.
3. No entry if neither is available.

The map is rebuilt from the current selection on each enabled render. Values that are no longer selected are omitted, which bounds the remembered state to the active selection rather than allowing it to grow with every server query.

```mermaid
flowchart TD
    Start["Render With Options And Selected Values"] --> Enabled{{"Enabled?"}}
    Enabled -->|"No"| Existing["Return Existing Map"]
    Enabled -->|"Yes"| Iterate["Visit Each Selected Value"]
    Iterate --> Current{{"Current Option Exists?"}}
    Current -->|"Yes"| StoreCurrent["Store Current Option"]
    Current -->|"No"| Remembered{{"Remembered Option Exists?"}}
    Remembered -->|"Yes"| StoreRemembered["Store Remembered Option"]
    Remembered -->|"No"| Skip["Skip Value"]
    StoreCurrent --> More{{"More Selected Values?"}}
    StoreRemembered --> More
    Skip --> More
    More -->|"Yes"| Iterate
    More -->|"No"| ReturnMap["Return Selection-Bounded Map"]
```

Current options take precedence over remembered entries. This allows updated labels, icons, or other option metadata to replace stale metadata as soon as the server returns the selected value again.

### `hasSameEntries`

`hasSameEntries` is an internal map comparison helper. It compares map sizes and then compares each value by identity for the same key. The comparison prevents an unnecessary render-time state update when the newly computed selection map contains the same option object for every selected value.

## Data Flow During Server Search

The expected interaction between a server-search picker and the hooks is:

```mermaid
sequenceDiagram
    participant User
    participant Picker
    participant Search as Server Search
    participant Stable as useSettledOptions
    participant Memory as useRememberedSelection
    User->>Picker: Types a query
    Picker->>Search: Requests matching options
    Picker->>Stable: Supplies empty or transitional options with loading true
    Stable-->>Picker: Returns last settled list when current options are empty
    Picker->>Memory: Supplies current options and selected values
    Memory-->>Picker: Returns current or remembered option metadata
    Search-->>Picker: Returns query results
    Picker->>Stable: Supplies settled options with loading false
    Stable-->>Picker: Returns the new settled response
    Picker->>Memory: Recomputes selected option metadata
    Memory-->>Picker: Prefers newly returned selected options
```

The hooks are independent. A picker can use only `useSettledOptions`, only `useRememberedSelection`, or both. Using both is appropriate when a server-search picker must preserve both list continuity and selected-value presentation.

## State Transitions and Invariants

### Settled Options Invariants

- The fallback is used only when `enabled` is true, `isLoading` is true, and `options` is empty.
- A non-empty loading response passes through unchanged. This supports callers that retain the previous answer or provide a transitional result.
- A settled empty response passes through as empty.
- Disabled usage behaves like a direct return of `options`.
- The remembered list is replaced by the latest non-loading options array rather than merged with it.

### Remembered Selection Invariants

- Only values currently present in `selected` can appear in the returned map.
- A current option always supersedes an older remembered option.
- A selected value absent from both current and remembered options is omitted.
- Disabled usage does not compute or update the selection map.
- Option equality is based on object identity during map comparison, not deep equality.

## Integration Model

The source comments identify `Autocomplete` and `SearchableSelect` components with an `onSearchChange` callback as the intended consumers. The picker remains responsible for combining the returned data with its own props.

A typical integration shape is:

```typescript
const visibleOptions = useSettledOptions(options, isLoading, serverSearchEnabled);
const remembered = useRememberedSelection(options, selectedValues, serverSearchEnabled);

// The picker can use visibleOptions for its list and remembered values
// when rendering selected labels or icons.
```

The exact rendering contract belongs to the consuming picker. In particular, these hooks do not dictate how selected values are merged into a list, how duplicate values are handled, or how loading and empty-state messages are displayed.

## Loading and Empty-State Behavior

The most important distinction is between an empty list during loading and an empty list after loading:

| Situation | `useSettledOptions` result |
| --- | --- |
| Disabled server-search behavior | Current `options` |
| Loading with non-empty `options` | Current `options` |
| Loading with empty `options` | Last settled options |
| Not loading with non-empty `options` | Current `options`, and it becomes the settled snapshot |
| Not loading with empty `options` | Empty `options` |

This distinction prevents a transient no-results state while still allowing a real no-results response to be displayed.

## Selection Continuity Behavior

Server responses are query-specific. A selected option may therefore be absent from the response for the current query even though the selection is still valid. `useRememberedSelection` preserves the last known option object for that value.

For example, the state can evolve as follows:

| Query state | Current options | Selected values | Remembered result |
| --- | --- | --- | --- |
| Initial search | `[{ value: "a", label: "Alpha" }]` | `["a"]` | `a → Alpha` |
| New query excludes selection | `[]` | `["a"]` | `a → Alpha` |
| Later response updates selection | `[{ value: "a", label: "Alpha updated" }]` | `["a"]` | `a → Alpha updated` |
| Selection removed | Any | `[]` | Empty map |

The remembered map is selection-bounded, so deselecting a value releases its entry on the next enabled computation.

## Disabled Mode

The `enabled` parameter is the compatibility boundary for existing client-filtered pickers. When it is false:

- `useSettledOptions` returns the supplied `options` array directly.
- `useRememberedSelection` returns its existing map without applying server-search bookkeeping.
- No server-search fallback or selection-memory behavior is imposed on the caller.

Consumers should enable the hooks only when the picker receives server-filtered results rather than a complete local option set.

## Performance Characteristics

The hooks avoid network and filtering work because those operations remain outside the module. Their local costs are:

- `useSettledOptions`: constant-time checks during render, plus a reference update when a new settled array is observed.
- `useRememberedSelection`: a scan of the selected values; for each value, the current options are searched with `find`, making the lookup proportional to the number of selected values multiplied by the number of current options.
- `hasSameEntries`: a comparison proportional to the number of remembered entries.

The selection map is intentionally bounded by `selected`, which prevents unbounded growth as users issue more search queries.

## Testing Considerations

Tests for consumers or future changes should cover:

- Disabled hooks passing through current inputs.
- Empty options during loading falling back to the last settled list.
- Non-empty options during loading passing through unchanged.
- A settled empty response producing an actual empty state.
- A selected value retaining its last known option when absent from the current response.
- A current option replacing a remembered option for the same value.
- Deselected values being removed from the returned map.
- Multiple selected values being tracked independently.
- Stable map entries avoiding repeated state updates when option object identities do not change.

## Failure Modes and Maintenance Notes

The hooks assume that option values are comparable with the equality semantics used by `Array.prototype.find` and `Map`. Consumers should use consistent value representations between `options[].value` and `selected`.

The hooks also assume that render-time state adjustments remain guarded by identity or entry comparisons. Removing those guards could cause repeated state updates. Moving the adjustments into an effect would change the visible timing and could reintroduce a one-frame stale or empty render.

Because the module does not own request lifecycle management, it cannot prevent stale network responses or decide whether a response belongs to the latest query. Those concerns must be handled by the server-search picker or its data-fetching layer.

## Dependency and Delivery Context

Ui Server Search Options is part of the upstream OpenFrame frontend core library:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned source package:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source repository:** [`flamingo-stack/openframe-oss-lib`](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [`server-search-options.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/server-search-options.ts)

The module is library code assembled into this repository's web application rather than a standalone route, service, or network endpoint. It has no documented child modules in the supplied module tree.

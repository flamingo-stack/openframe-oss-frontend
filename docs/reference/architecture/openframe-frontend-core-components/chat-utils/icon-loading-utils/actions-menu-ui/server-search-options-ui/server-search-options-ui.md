# Server Search Options Ui

The Server Search Options Ui module provides shared React bookkeeping for pickers whose option lists are populated by server-side search. It is supplied by the OpenFrame Frontend Core library and is intended for controls such as `Autocomplete` and `SearchableSelect` when their `onSearchChange` handler replaces the current options with the server response.

The module contains two client-side hooks:

- `useSettledOptions` prevents a loading request from temporarily blanking the list when a caller clears its options.
- `useRememberedSelection` preserves the option object for selected values when a later server response no longer contains those values.

Together, the hooks separate transient search-request state from the stable information needed to render a usable picker.

## Source And Ownership

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The authoritative source is [`server-search-options.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/server-search-options.ts) in the OpenFrame OSS Library.

The module is not a visual component and does not issue requests itself. A parent picker or data-fetching layer owns the query, request lifecycle, selected values, and server response. These hooks adapt that state for rendering.

## Responsibilities And Non-Responsibilities

### Responsibilities

- Keep the previous settled option list visible while a new server response is loading and the caller supplies an empty list.
- Accept a newly settled empty response as a real empty state.
- Preserve selected option objects, including labels and icons, across server responses that omit selected values.
- Remove remembered entries when their values are no longer selected.
- Become inert when server-search support is disabled.

### Non-Responsibilities

- Fetching or debouncing search requests.
- Filtering options on the client.
- Determining whether a query is valid.
- Deciding how loading, empty, error, or pagination states are displayed.
- Mutating the caller's `options` or `selected` arrays.

## Architecture Overview

The module sits between a server-search state owner and a picker renderer. The state owner supplies the latest response and loading status. The hooks provide a stable list and selection metadata for the picker to render.

```mermaid
flowchart LR
    QueryOwner["Search State Owner"] -->|"options, loading"| Settled["useSettledOptions"]
    QueryOwner -->|"options, selected"| Remembered["useRememberedSelection"]
    Settled -->|"renderable options"| Picker["Autocomplete or SearchableSelect"]
    Remembered -->|"selected option map"| Picker
    Picker -->|"search changes and selection changes"| QueryOwner
```

The `enabled` argument gates both hooks. When it is false, the picker follows the ordinary client-filtered path: `useSettledOptions` returns the supplied options and `useRememberedSelection` returns its existing remembered map without updating it.

## Public API

### `useSettledOptions`

```typescript
function useSettledOptions<O>(
  options: O[],
  isLoading: boolean,
  enabled: boolean,
): O[]
```

| Parameter | Meaning |
| --- | --- |
| `options` | The options currently supplied by the server-search owner. |
| `isLoading` | Whether the next server answer is still in flight. |
| `enabled` | Whether server-search stabilization is active. |

The return value is the list the picker should render. It is normally the current `options` array. If server search is enabled, loading is active, and the current array is empty, the hook returns the last options array that reached a settled state instead.

### `useRememberedSelection`

```typescript
function useRememberedSelection<T, O extends { value: T }>(
  options: readonly O[],
  selected: readonly T[],
  enabled: boolean,
): ReadonlyMap<T, O>
```

| Parameter | Meaning |
| --- | --- |
| `options` | The latest server-provided option objects. Each option must expose a `value`. |
| `selected` | The values currently selected by the picker. |
| `enabled` | Whether server-search selection memory is active. |

The returned map is keyed by selected value. For every selected value, the hook prefers the matching object from the current `options` array and falls back to the previously remembered object when the current response omits it.

## Option List Stabilization

### Why Stabilization Is Needed

A server-search picker commonly replaces its option list after every query. Some callers clear `options` as soon as a request starts. Without stabilization, each keystroke can produce a transient blank list or an incorrect no-results state before the response arrives.

`useSettledOptions` retains the most recent settled array only for this loading gap. It does not retain an old answer after a new answer has settled, even when that settled answer is empty.

### State Transition Model

```mermaid
stateDiagram-v2
    [*] --> Current
    Current --> LoadingWithOptions: "request starts, options remain"
    Current --> LoadingEmpty: "request starts, options are cleared"
    LoadingWithOptions --> Current: "render current options"
    LoadingEmpty --> ShowingSettled: "render last settled options"
    ShowingSettled --> Current: "response settles with options"
    ShowingSettled --> Empty: "response settles empty"
    Current --> Disabled: "enabled becomes false"
    Disabled --> Current: "enabled becomes true"
```

The important distinction is between an empty list while loading and an empty list after loading:

1. If `isLoading` is true and `options.length` is zero, the last settled list is returned.
2. If `isLoading` is false, the current array becomes the settled array during render.
3. A settled empty array is returned as empty, allowing the picker to show its genuine empty state.

### Render-Time Settling

The hook updates its internal settled reference during rendering rather than in an effect. This ensures that the render that observes a newly settled response also uses the new response. An effect would allow one frame to render the previous snapshot.

The update is guarded by reference identity. Once the internal state contains the current `options` array, the hook does not schedule another update for the same input reference.

## Selection Memory

### Why Selection Memory Is Needed

A server response represents the current query, not necessarily every selected value. For example, a selected device may disappear when the user searches for a different device. If the picker relies only on the current response, it can lose the selected option's label, icon, or other display metadata even though the value remains selected.

`useRememberedSelection` keeps the last known option object for each selected value. On each enabled render, it constructs the next map from the current selection:

1. Iterate over `selected` values.
2. Find each value in the current `options` array.
3. If it is absent, look for the value in the remembered map.
4. Add the value only when an option object is available.
5. Replace the remembered map only when its entries differ by key or object identity.

This means the map is bounded by the current selection rather than by the entire history of server responses.

```mermaid
flowchart TD
    Start["Receive options and selected values"] --> Iterate["Visit each selected value"]
    Iterate --> FindCurrent["Find value in current options"]
    FindCurrent -->|"found"| UseCurrent["Store current option object"]
    FindCurrent -->|"not found"| FindRemembered["Look up remembered option"]
    FindRemembered -->|"found"| UseRemembered["Store remembered option object"]
    FindRemembered -->|"not found"| Skip["Do not add an entry"]
    UseCurrent --> Compare["Compare next map with remembered map"]
    UseRemembered --> Compare
    Skip --> Compare
    Compare -->|"different"| Replace["Replace remembered map"]
    Compare -->|"same"| Keep["Keep existing map"]
    Replace --> Return["Return map"]
    Keep --> Return
```

### Selection Lifecycle Example

Assume the selected values contain `device-a` and the first response includes its full option object. A later query returns only `device-b`:

- The current response is preferred for `device-b` when it is selected.
- The remembered object for `device-a` remains available because `device-a` is still selected.
- If `device-a` is deselected, it is omitted from the next map and forgotten.

The hook therefore preserves display data without accumulating stale options indefinitely.

## Combined Request Flow

The two hooks solve different portions of the same server-search rendering problem.

```mermaid
sequenceDiagram
    participant User
    participant Picker
    participant Owner as Search State Owner
    participant ListHook as useSettledOptions
    participant SelectionHook as useRememberedSelection
    User->>Picker: "Enter a search term"
    Picker->>Owner: "Request options for the term"
    Owner->>Picker: "Set loading and optionally clear options"
    Picker->>ListHook: "Pass empty options and loading true"
    ListHook-->>Picker: "Return the last settled list"
    Picker->>SelectionHook: "Pass current options and selected values"
    SelectionHook-->>Picker: "Return current or remembered option objects"
    Owner->>Picker: "Receive server response"
    Picker->>ListHook: "Pass response and loading false"
    ListHook-->>Picker: "Return the settled response, including empty"
    Picker->>SelectionHook: "Reconcile response with selected values"
    SelectionHook-->>Picker: "Return refreshed selection map"
```

## Invariants

### `useSettledOptions` Invariants

- With `enabled` false, the returned value is the supplied `options` array.
- With `enabled` true and no loading request, the returned value is the supplied `options` array.
- With `enabled` true, loading active, and a non-empty `options` array, the supplied array passes through unchanged.
- With `enabled` true, loading active, and an empty `options` array, the previous settled array is returned.
- A settled empty response replaces the previous settled array and is not hidden by an older non-empty response.

### `useRememberedSelection` Invariants

- The map contains entries only for currently selected values.
- A current option wins over a remembered option for the same value.
- A selected value absent from both sources has no map entry.
- Deselected values are removed on the next enabled reconciliation.
- Reconciliation avoids replacing the map when every key maps to the same option object.

## Integration Guidance

A server-search picker should pass the hook inputs from the same render that represents its request state. A typical integration shape is:

```typescript
const renderOptions = useSettledOptions(
  serverOptions,
  isSearching,
  serverSearchEnabled,
);

const rememberedByValue = useRememberedSelection(
  serverOptions,
  selectedValues,
  serverSearchEnabled,
);
```

The picker can use `renderOptions` for its visible option list and `rememberedByValue` when resolving labels or other selected-option presentation data. The hooks do not require a particular option shape for `useSettledOptions`; `useRememberedSelection` only requires a `value` property.

### Enabling And Disabling

Use `enabled` to distinguish server-backed searching from client-filtered behavior. It should be false when the picker already owns a complete local option set. Keeping the hooks inert in that mode avoids changing established client-filtering behavior.

When switching modes, the parent should ensure that `options`, `selected`, and `isLoading` describe the new mode consistently. The hooks do not clear internal state as a side effect of disabling; they simply stop applying server-search reconciliation until enabled again.

## Performance And State Behavior

- `useSettledOptions` stores one array reference.
- `useRememberedSelection` stores one map whose maximum entry count is the number of selected values.
- Selection reconciliation performs a linear search through `options` for each selected value. Its straightforward cost is proportional to the product of selected values and current options.
- The map comparison is linear in the number of entries in the candidate map.
- The implementation uses object identity for option entries. Recreating equivalent option objects in a server response is treated as a new option object and can update the remembered map.

These choices favor predictable rendering and bounded memory over maintaining a separate index of all server results.

## Edge Cases

### Empty Initial Options

If the initial options array is empty and a request is already loading, the hook returns its initial empty settled array. It cannot display a prior answer that has not been observed.

### Loading With Preserved Options

If the caller keeps the previous options while loading, `useSettledOptions` returns that array directly. The hook does not replace or clone non-empty input during loading.

### Settled Empty Response

When loading ends with an empty response, the empty response is stored as the new settled value. This prevents stale results from remaining visible after a query genuinely returns no matches.

### Missing Remembered Option

If a selected value is absent from both the current response and the remembered map, no entry is produced. The picker must decide how to represent a selected value for which no option metadata is available.

### Duplicate Values

The selection map is keyed by value. Correct behavior therefore assumes that option values are unique within the picker’s domain. If duplicate values occur, the first matching current option found by `options.find` is used.

## Testing Considerations

Tests for consumers of this module should cover the observable transitions rather than implementation details:

1. A loading request with an empty new array keeps the previous settled options visible.
2. A loading request with non-empty options passes those options through.
3. A settled empty response is rendered as empty.
4. Disabling server-search behavior returns current options without applying stabilization.
5. A selected option remains renderable after its value disappears from a later response.
6. A newly returned object replaces the remembered object for the same selected value.
7. Deselecting a value removes it from the remembered map.
8. An unavailable value is not fabricated in the returned map.

## Summary

Server Search Options Ui provides two focused hooks for making server-backed pickers stable during asynchronous query replacement. `useSettledOptions` protects the visible list from loading gaps while honoring genuine empty responses. `useRememberedSelection` protects selected labels and metadata while bounding memory to active selections. Both hooks are opt-in through `enabled`, leaving client-filtered picker behavior unchanged when server search is not in use.

# Software Os Updates Settings Hooks

The Software Os Updates Settings Hooks module provides the view-state contract for the operating system policy settings table. Its primary hook, `useOsPoliciesView`, keeps policy filters and server-side sorting in the URL, exposes live control state to the table controls, and defers the values consumed by policy queries so the current table can remain visible while a new request is pending.

The module contains one application hook and one public view-state interface. It belongs to the Software Os Updates area of the OpenFrame OSS Frontend and is consumed by the OS policies table.

## Module Location

The implementation is located at [`use-os-policies-view.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/os-updates/settings/use-os-policies-view.ts).

The hook is private to the frontend application rather than a published package API. The surrounding frontend packages provide shared URL-state and UI primitives, including `useApiParams` from the pinned `@flamingo-stack/openframe-frontend-core` dependency.

## Responsibilities

Software Os Updates Settings Hooks coordinates four concerns:

1. **URL-backed filters** — Reads and writes the `type` and `customers` policy filters.
2. **URL-backed sorting** — Converts `sortBy` and `sortDir` URL values into table sort state and server sort input.
3. **Deferred query state** — Separates immediately visible control state from the filter and sort values used by the next query.
4. **Pending feedback** — Reports whether the deferred query state still differs from the live state.

It does not fetch policies, render table rows, define the policy columns, or perform policy mutations. Those responsibilities remain with the table, query layer, columns module, and policy-related modules around it.

## Architecture Overview

```mermaid
flowchart TD
    UrlState["URL Search Parameters"] --> ApiParams["useApiParams"]
    ApiParams --> LiveFilters["Live Policy Selections"]
    ApiParams --> SortController["useServerSort"]
    SortController --> LiveSort["Live Table Sort State"]
    LiveFilters --> LiveView["Memoized Live View State"]
    LiveSort --> LiveView
    LiveView --> DeferredQuery["useDeferredQuery"]
    DeferredQuery --> QueryState["Deferred Query Inputs"]
    DeferredQuery --> Pending["Pending Indicator"]
    QueryState --> PolicyTable["OS Policies Table"]
    LiveView --> PolicyTable
```

The hook is an adapter between browser URL state and table-facing state. The table receives both representations: live values for controls and deferred values for data loading.

## Core Components

### `OsPoliciesView`

`OsPoliciesView` is the return contract of `useOsPoliciesView`.

| Property | Type | Purpose |
| --- | --- | --- |
| `selections` | `PolicySelections` | Current live policy filter selections for `type` and `customers`. |
| `setSelections` | `(next: PolicySelections) => void` | Updates URL-backed filter state. |
| `sortState` | `DataTableSortState \| null` | Sort state suitable for the table header. |
| `onSortChange` | `(columnId: string) => void` | Handles a table sort interaction. |
| `query.selections` | `PolicySelections` | Deferred filter selections used by the policy query. |
| `query.sort` | `ServerSortInput \| null` | Deferred server sort input used by the policy query. |
| `isPending` | `boolean` | Indicates that the deferred query inputs have not caught up with the live controls. |

The comments in the source intentionally distinguish live state from deferred state. This distinction is important: a user can change a filter or sort option immediately while the policy table continues to represent the previous request until the deferred values advance.

### `PolicySelections`

`PolicySelections` is derived from `OS_POLICIES_FILTER_KEYS` and has one array-valued entry for each supported policy filter. In the current hook, the values are read as `type` and `customers`, so the effective shape is:

```typescript
type PolicySelections = {
  type: string[];
  customers: string[];
};
```

The hook does not hard-code the allowed filter values. Those values and the canonical filter-key list are owned by the OS policy columns and settings implementation.

### `useOsPoliciesView`

`useOsPoliciesView` is the module's only hook. It creates URL state, derives sorting, memoizes filter objects for stable identity, defers the query inputs, and returns the complete `OsPoliciesView` contract.

## URL State

The hook calls `useApiParams` with four schema entries:

| URL Key | Type | Default | Role |
| --- | --- | --- | --- |
| `type` | Array | `[]` | Policy type filter. |
| `customers` | Array | `[]` | Customer filter. |
| `sortBy` | String | `''` | Active sortable column identifier. |
| `sortDir` | String | `'desc'` | Server sort direction. |

The URL is the canonical persistence and sharing mechanism for this view state. It allows filter and sort choices to survive navigation, refreshes, and copied URLs without introducing a separate local store.

`useApiParams` also supplies stable parameter references and URL update functions. Its default write behavior uses replacement navigation, which avoids adding a browser history entry for every filter or sort interaction. The hook therefore treats the URL as application state while avoiding history noise.

## Sorting Behavior

Sorting is delegated to `useServerSort` with the following inputs:

- `sortBy` and `sortDir` from the URL parameter state.
- `OS_POLICIES_SORTABLE_IDS` as the allowlist of sortable policy-table columns.
- `keepScroll: true`, preserving the user's scroll position when sorting changes.
- An `onChange` callback that writes the selected column and direction back through `setParams`.

The resulting `sort` value is the server-oriented representation. `sortState` is the table-header representation. `onSortChange` is the event handler that connects a table column interaction to both representations.

```mermaid
sequenceDiagram
    participant User
    participant Table as "OS Policies Table"
    participant Hook as "useOsPoliciesView"
    participant Sort as "useServerSort"
    participant Url as "URL State"
    participant Query as "Policy Query"

    User->>Table: Selects a sortable column
    Table->>Hook: Calls onSortChange(columnId)
    Hook->>Sort: Applies sortable-column rules
    Sort->>Url: Writes sortBy and sortDir
    Url-->>Hook: Provides updated parameters
    Hook->>Query: Supplies deferred sort input
    Query-->>Table: Returns policies for the new order
```

The hook itself does not define which columns are sortable. It passes the column allowlist to `useServerSort`, keeping column policy in the settings columns module.

## Deferred Query Model

The hook derives the live filter object with `useMemo`:

```typescript
const selections = useMemo<PolicySelections>(() => ({ type, customers }), [type, customers]);
```

It then combines the live selections and live server sort into another memoized object:

```typescript
const live = useMemo(() => ({ selections, sort }), [selections, sort]);
```

The memoization is functional rather than cosmetic. `useDeferredQuery` determines pending status by comparing the deferred value with the current value by reference. Recreating the `live` object on every render would incorrectly make the hook appear pending even when no filter or sort value changed.

`useDeferredQuery(live, '')` returns:

- `deferredFilters`, which becomes `query` in the public result.
- `isPending`, which is true while React's deferred value still points to the previous live object.

The empty search string is deliberate for this table: this hook defers filters and sorting, not a text search term.

```mermaid
flowchart LR
    Controls["Filter And Sort Controls"] --> Live["Live Selections And Sort"]
    Live --> Deferred["React Deferred Value"]
    Live --> Controls
    Deferred --> Request["Next Policy Request"]
    Deferred --> DimState["isPending Feedback"]
    Previous["Previous Query Result"] --> Table["Policies Table"]
    Request --> Table
    DimState --> Table
```

A consuming table can use `isPending` to dim or otherwise mark the existing rows while the next query is being prepared or resolved. The hook does not prescribe the visual treatment.

## Interaction With the OS Policies Table

The code graph identifies `OsPoliciesTable` as the caller of `useOsPoliciesView`. The table is responsible for consuming the returned state, including:

- Rendering filter controls from `selections`.
- Calling `setSelections` when a filter changes.
- Rendering the current header sort from `sortState`.
- Calling `onSortChange` for sort interactions.
- Building or invoking the policy query with `query.selections` and `query.sort`.
- Using `isPending` to communicate that the visible rows correspond to an earlier query state.

This separation keeps table rendering independent from URL parsing and deferred-value mechanics.

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> Committed
    Committed --> ControlsChanged: filter or sort interaction
    ControlsChanged --> Pending: live state differs from deferred state
    Pending --> Committed: deferred state catches up
    Committed --> Committed: URL restored or unchanged
```

### Initial Render

1. `useApiParams` parses the current URL using the four-parameter schema.
2. `useServerSort` derives table and server sort representations.
3. `selections` is memoized from `type` and `customers`.
4. The live filter and sort object is passed to `useDeferredQuery`.
5. The hook returns live controls and the initial query state.

### Filter Change

1. A filter control calls `setSelections`.
2. `useApiParams` updates `type` or `customers` in the URL.
3. The live `selections` object changes.
4. The deferred query object initially remains on the previous reference.
5. `isPending` becomes true until the deferred value advances.
6. The consumer can issue or observe the next policy query using the deferred values.

### Sort Change

1. The table calls `onSortChange` with a column identifier.
2. `useServerSort` validates and toggles the sort according to `OS_POLICIES_SORTABLE_IDS`.
3. The hook writes `sortBy` and `sortDir` through `setParams`.
4. The live sort state updates while scroll preservation remains enabled.
5. The deferred query state catches up and supplies the next server sort input.

## Dependency Boundaries

```mermaid
flowchart TD
    SettingsHook["Software Os Updates Settings Hooks"] --> CoreApi["openframe-frontend-core useApiParams"]
    SettingsHook --> LocalSort["Frontend useServerSort"]
    SettingsHook --> LocalDeferred["Frontend useDeferredQuery"]
    SettingsHook --> ReactMemo["React useMemo"]
    SettingsHook --> Columns["OS Policies Columns"]
    SettingsHook --> Table["OS Policies Table"]
    LocalSort --> Columns
    Table --> Query["Policy Data Query"]
```

- **OpenFrame OSS Library** provides `useApiParams`, which owns schema-based URL parsing and writing.
- **OpenFrame OSS Frontend** provides `useServerSort`, which translates table sort interactions into server sort state.
- **OpenFrame OSS Frontend** provides `useDeferredQuery`, which wraps React deferred values and reports reference divergence.
- **React** provides `useMemo` for stable derived object identity.
- **The OS policies columns module** provides the filter-key and sortable-column contracts.
- **The OS policies table** consumes this module's return value and integrates it with policy data loading.

The hook has no direct NATS, mutation, or transport responsibility. Any backend request is initiated by the consuming table or its query layer using the deferred query contract.

## Implementation Invariants

### Stable Object Identity

The `selections` and `live` objects must remain memoized. Their identity is part of the pending-state protocol because `useDeferredQuery` compares deferred and live values by reference.

### Live And Deferred State Are Distinct

Controls should read live values so they respond immediately to user interaction. Data loading should read `query` so the table can retain the previous result while the next state is pending.

### Sort Values Come From the URL

The sort state is not held in component-local state. Reloading the page or sharing the URL reconstructs the same sort selection, subject to the sortable-column rules.

### Filter Keys Are Schema-Driven

The `PolicySelections` type is derived from `OS_POLICIES_FILTER_KEYS`, while the current URL schema supplies the `type` and `customers` values. Changes to supported filter keys should be coordinated with the columns module and the URL schema.

### Sortable Columns Are Allowlisted

`useServerSort` receives `OS_POLICIES_SORTABLE_IDS`; the hook should not bypass that allowlist by accepting arbitrary column identifiers.

## Extension Guidance

When adding another policy filter:

1. Add the filter key to the OS policy columns contract.
2. Add a matching array parameter to the `useApiParams` schema.
3. Include the parsed value in `selections`.
4. Preserve memoization for the selections and live query objects.
5. Update the consuming table and query builder to use the deferred value.

When changing sorting:

1. Update the sortable-column definition in the OS policy columns module.
2. Keep URL names compatible unless a migration is intentional.
3. Continue routing changes through `useServerSort`.
4. Preserve `keepScroll` unless the table interaction explicitly requires a different behavior.

When adding a search term or pagination state, decide independently whether it should be deferred. The current hook defers only the combined filter and sort object and passes an empty search string to `useDeferredQuery`.

## Testing Considerations

No test files are associated with `useOsPoliciesView` in the available code graph. The most important behaviors to cover are:

- Empty URL state produces empty `type` and `customers` selections.
- URL values are reflected in the returned live selections.
- Filter updates write the expected URL parameters.
- Sort changes update both `sortBy` and `sortDir`.
- Unsupported sort columns are not accepted by the sorting layer.
- `sortState` and `sort` are derived consistently.
- A live filter or sort change makes `isPending` true until the deferred value catches up.
- Stable memoized references prevent false pending states during unrelated renders.
- Existing URL parameters outside this hook's schema are preserved by the shared URL-state layer.

## Operational Summary

Software Os Updates Settings Hooks is a small coordination layer with a high-leverage contract. It makes policy-table controls shareable through the URL, translates table sorting into backend-friendly input, and provides a deliberate transition between immediate control state and deferred query state. The module should remain focused on view-state orchestration; policy fetching, rendering, mutations, and transport belong to their respective consumers and neighboring modules.

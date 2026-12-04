# Facet Options And List Refresh

The Facet Options And List Refresh module contains two small, client-side utilities that keep paginated interfaces correct while data changes:

- `FacetRow` and its companion helpers preserve selectable facet values and their labels when a server response temporarily omits selected values.
- `ListRefreshStore` provides targeted refresh signals so a paginated list can reread its current server page after a mutation without changing cursor semantics or invalidating unrelated lists.

The module is implemented in `apps/web/src/lib/facet-options.ts` and `apps/web/src/lib/list-refresh.ts`.

## Purpose and Scope

The module addresses two related consistency problems in data-heavy user interfaces:

1. A filtered search response may omit a selected facet value because the current query reduces that value's count to zero. The interface must still render that value so the user can remove the filter.
2. A paginated list may be changed by an action outside the list currently visible on screen. The interface needs a narrow, list-specific invalidation signal that causes the active page to refetch from the server.

The module does not own network requests, pagination cursors, URL state, or server-side filtering. It supplies the state and data-shaping primitives that those higher-level features consume.

## Architecture Overview

```mermaid
flowchart LR
    Query["Server facet or paginated query"] --> Facets["Facet option helpers"]
    Facets --> FacetUI["Facet controls"]
    Mutation["Row or dialog mutation"] --> Refresh["List refresh store"]
    Refresh --> FetchKey["List fetch key"]
    FetchKey --> Query
    FacetUI --> Query
```

The facet path is response-oriented: it augments the options returned by a server facet. The list path is event-oriented: it increments a counter for a named list, and the list incorporates that counter into its own query key.

## Components

### Facet Row

`FacetRow` is the shared shape for one server-provided facet option:

- `value`: stable identifier used by the query and selection state.
- `label`: human-readable name shown in the interface.
- `count`: number reported by the server for the option.

The interface is readonly, which makes the row suitable for immutable query results and prevents presentation code from mutating the source option.

### withSelected

`withSelected<T>` returns the server options plus any selected values that are absent from the response. It accepts:

- `options`: the options currently returned by the server.
- `selected`: values currently drawn by the facet, normally from URL or UI selection state.
- `atZero`: a factory that creates the missing option, typically with a zero count and a suitable label.

The helper builds a `Set` of offered values, filters selected values that are not already present, converts those values with `atZero`, and appends them to the original options. Existing server options retain their order, and selected values are appended in selection order.

This distinction between the query filter and the values rendered by the facet is important. A value can disappear from the server answer because another filter reduces it to zero, but it must remain available for unticking. Callers should therefore pass the facet's displayed selections, not a narrower query-filter projection.

The result is a new mutable array, while the input options and selected arrays are not modified.

### useSeenLabels

`useSeenLabels<K>` remembers labels observed in facet answers and returns a lookup function of the form `(facet, value) => label | undefined`.

It is designed for a selected value whose later response no longer contains an option. The hook retains the last label associated with each facet/value pair, allowing the UI to continue showing a name such as a customer or SKU instead of falling back to an opaque identifier.

The hook uses two pieces of state:

- The identity of the most recently processed `answer` object.
- A nested map from facet name to value to label.

When a new answer identity is observed during rendering, the hook merges its labels into the existing maps and updates the remembered answer. Existing labels are retained, while later answers replace the label for the same facet/value pair. A null or undefined answer leaves the accumulated labels unchanged.

Callers should pass the query's own answer record. The implementation relies on the answer identity remaining stable, such as an identity preserved by Relay; callers should not pass a copied object created during render.

### ListRefreshStore

`ListRefreshStore` is the internal Zustand store behind list invalidation. Its state is:

- `epoch`: a partial map from `RefreshableList` names to numeric counters.
- `mark(list)`: increments the counter for one named list.

`RefreshableList` is a closed union of supported list identifiers:

- `invitations`
- `scripts`
- `scriptSchedules`
- `knowledgeBase`
- `archivedArticles`
- `assignedItems`
- `insights`
- `directoryUsers`
- `directoryGroups`
- `customers`
- `emailBlockList`
- `heldEmails`

The union is an explicit boundary. A caller cannot mark an arbitrary string without adding it to the supported list type first.

### markListChanged

`markListChanged(...lists)` is the imperative mutation boundary. It obtains the store's current `mark` action and increments each supplied list independently. A single operation can therefore invalidate multiple affected list families.

The function does not refetch directly. This keeps mutation code independent from mounted components and allows a list that is currently unmounted to observe the changed epoch when it later mounts.

### useListRefreshEpoch

`useListRefreshEpoch(list)` reads the counter for one list and wraps it in React's `useDeferredValue`. A paginated list typically adds the returned number to its query `fetchKey`.

The deferred value avoids immediately replacing visible rows with a loading skeleton when the new fetch suspends. Existing rows remain visible until the refreshed page is ready, after which the list receives the new server response.

## Facet Option Flow

```mermaid
flowchart TD
    Answer["Facet answer"] --> Merge["remember observed labels"]
    Selected["Displayed selected values"] --> Add["withSelected"]
    Answer --> Add
    Add --> Options["Renderable options"]
    Merge --> LabelLookup["useSeenLabels lookup"]
    LabelLookup --> Missing["Label for omitted selected value"]
    Options --> Controls["Facet controls"]
    Controls --> Selected
```

A typical rendering sequence is:

1. Receive the current facet answer and the displayed selected values.
2. Use `withSelected` to append omitted selected values with zero-count rows.
3. Use `useSeenLabels` when constructing labels for values that are no longer present in the answer.
4. Render the resulting options and allow the user to remove any selected value.
5. Issue the next query with the updated selection.

### Facet Invariants

- An option already present in the server response is not duplicated.
- Every displayed selected value is represented, even when its server count is zero or the facet answer is empty.
- The helper does not infer labels; the `atZero` factory owns the fallback label policy.
- Previously observed labels are retained across later answers.
- Facet identity is scoped by facet name, so the same value identifier can have different labels in different facets.

## List Refresh Flow

```mermaid
sequenceDiagram
    participant Action as "Mutation or row action"
    participant Store as "List refresh store"
    participant List as "Mounted paginated list"
    participant Server as "List query server"

    Action->>Store: markListChanged(list)
    Store->>Store: Increment list epoch
    List->>Store: Read useListRefreshEpoch(list)
    Store-->>List: Deferred epoch
    List->>Server: Refetch page with new fetch key
    Server-->>List: Current page and counts
    List-->>Action: Updated rows become visible
```

The refresh protocol is deliberately counter-based:

1. A mutation calls `markListChanged` for every list whose rows may have changed.
2. Zustand increments only those list counters.
3. A mounted list reads its own counter with `useListRefreshEpoch`.
4. The list adds that value to its query `fetchKey`.
5. The changed key causes the mounted query to request its page again.
6. The server remains authoritative for rows, ordering, counts, and cursor validity.

A list with no recorded epoch reads `0`. Each subsequent mark increases its value, so repeated changes remain observable even when they occur before a fetch completes.

## Design Decisions

### Server-Authoritative Pagination

The store does not edit a Relay connection or attempt to patch rows locally. URL-derived cursors must continue to describe the exact page being viewed, so the server recomputes that page after a change.

### Targeted Invalidation

Each list has an independent counter. Marking `customers` does not cause `scripts` or `tickets` to refresh. This limits network work and avoids unrelated visual loading states.

### Deferred Visual Update

The refresh signal is immediate, but its value is deferred at the component boundary. This separates correctness from presentation: the list learns that it needs new data promptly, while users keep seeing the previous rows during the transition.

### Historical Facet Labels

The label cache is intentionally monotonic at the facet/value level: labels seen in an earlier answer remain available after an option disappears. A later answer can update a label, but an omitted option does not erase the last useful display name.

## Integration Guidance

When adding a new paginated list:

1. Add a stable identifier to `RefreshableList`.
2. Read `useListRefreshEpoch` for that identifier in the list component.
3. Include the epoch in the list query's `fetchKey`.
4. Call `markListChanged` from every mutation path that can add, remove, or move rows in that list.
5. Preserve the list's existing cursor and server-fetch policy.

When adding a new facet:

1. Represent server options with `FacetRow` or a compatible `{ value, label }` shape.
2. Pass the facet's displayed selections to `withSelected`.
3. Supply an `atZero` factory that provides a stable label and zero count.
4. Pass the query answer identity to `useSeenLabels`.
5. Use the returned lookup when a selected value is absent from the current response.

## Failure Modes and Safeguards

| Situation | Safeguard |
| --- | --- |
| A selected facet value has disappeared from the response | `withSelected` appends it with `atZero` |
| A facet has no options | Selected values are still rendered, so they can be unticked |
| A later answer omits a selected value's label | `useSeenLabels` returns the previously observed label |
| A mutation occurs outside the visible list | `markListChanged` updates the list's shared epoch |
| Several mutations affect one list | Each mark increments the counter, preserving change signals |
| A refresh suspends while rows are visible | `useListRefreshEpoch` defers the new key |
| A list is mounted after a mutation | Its nonzero epoch causes a fresh network read |
| An unsupported list name is supplied | The `RefreshableList` union rejects it at compile time |

## Source Layout

| File | Responsibility |
| --- | --- |
| `apps/web/src/lib/facet-options.ts` | `FacetRow`, selected-option completion, and historical facet-label lookup |
| `apps/web/src/lib/list-refresh.ts` | Supported list names, Zustand refresh state, invalidation, and deferred epoch consumption |

## Boundaries and Dependencies

The module is a browser-side utility layer marked with `'use client'` in both source files. It depends on React state primitives for facet label memory and deferred list updates, and on Zustand for the shared list-refresh store. Query libraries and UI components remain consumers of these utilities rather than dependencies modeled inside the module.

The module publishes no standalone artifact. In the repository ecosystem, the application consumes the frontend core package and the NATS Rust client, but neither dependency is required to understand the two utilities documented here.

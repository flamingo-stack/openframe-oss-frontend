# Software Shared Server Sort

The Software Shared Server Sort module provides the shared client-side coordination for server-backed sorting in Software tables. It keeps the selected column and direction in URL state, validates that state before it reaches GraphQL, exposes a query-ready sort object, and gives table headers an immediate visual sort state.

The module is implemented in `apps/web/src/app/(app)/software/components/shared/use-server-sort.ts`. It is a client module and exports one hook, `useServerSort`, together with the public contracts `ServerSortInput` and `UseServerSortOptions`.

## Purpose and Responsibilities

Software list views need one sorting decision to serve three consumers:

1. The URL and API-parameter layer, which owns persistence and navigation.
2. The server query, which expects a field and a `SortDirection` enum.
3. The table header, which needs a `DataTableSortState` for its indicator and a click handler for cycling states.

`useServerSort` is the adapter between those consumers. It does not fetch data, define the allowed columns, or own URL storage. Instead, callers provide the current URL values, the allowed sortable column identifiers, and an `onChange` callback that writes URL parameters.

```mermaid
flowchart LR
    UrlState["URL sortBy and sortDir"] --> Hook["useServerSort"]
    AllowedColumns["sortableIds allowlist"] --> Hook
    Hook --> QuerySort["ServerSortInput or null"]
    Hook --> HeaderState["DataTableSortState or null"]
    HeaderClick["Table header click"] --> Hook
    Hook --> UrlWriter["onChange sortBy and sortDir"]
    QuerySort --> GraphQL["Deferred server query"]
```

## Exported Contracts

### `ServerSortInput`

`ServerSortInput` is the query-facing representation of the active sort:

| Field | Type | Meaning |
| --- | --- | --- |
| `field` | `string` | A value from `sortableIds`, suitable for the backend sort field. |
| `direction` | `SortDirection` | `SortDirection.DESC` or `SortDirection.ASC`. |

The hook returns `null` when no valid sort field is active.

### `UseServerSortOptions`

The hook accepts the following inputs:

| Option | Type | Description |
| --- | --- | --- |
| `sortBy` | `string` | The URL-provided sort field. |
| `sortDir` | `string` | The URL-provided direction. Only the exact value `asc` selects ascending order. |
| `sortableIds` | `readonly string[]` | The allowlist of backend-sortable column identifiers. These identifiers are also used by the table header. |
| `onChange` | `(sortBy: string, sortDir: string) => void` | Callback that writes both URL parameters. Empty strings remove the corresponding parameters through the caller's URL layer. |
| `keepScroll` | `boolean`, optional | When false, reset the main scroll container after a sort change. Defaults to `false`. |

### `ServerSort`

The hook returns three coordinated values:

| Return value | Type | Role |
| --- | --- | --- |
| `sort` | `ServerSortInput \| null` | Query input sent to the server. |
| `sortState` | `DataTableSortState \| null` | Header indicator state. |
| `onSortChange` | `(columnId: string) => void` | Three-state header interaction handler. |

`DataTableSortState` comes from `@flamingo-stack/openframe-frontend-core/components/ui`, while `SortDirection` comes from the generated schema enums.

## Architecture Overview

The hook deliberately separates canonical query state from display state. The query state is memoized so its object identity remains stable while the URL-derived sort values remain unchanged. The display state is calculated directly from the validated URL values so the header can respond immediately to a click while a deferred query is pending.

```mermaid
flowchart TD
    Input["URL-derived options"] --> Validate["Validate sort field"]
    Validate --> Direction["Normalize direction"]
    Direction --> Query["Memoized query sort"]
    Direction --> Indicator["Live header sort state"]
    Indicator --> Click["Header click handler"]
    Click --> Cycle["Cycle unsorted, desc, asc"]
    Cycle --> Callback["Write URL parameters"]
    Callback --> Input
    Query --> Refetch["Deferred refetch observes object identity"]
```

### Validation Boundary

The URL is treated as untrusted input. A field is accepted only when `sortableIds.includes(urlSortBy)` is true. An invalid or stale field becomes the empty string internally, which produces:

- `sort: null`, preventing an invalid field from reaching `SortInput.field`.
- `sortState: null`, preventing a header from showing a stale indicator.
- The unsorted branch of the toggle logic.

This boundary prevents a manually edited URL or an old bookmarked URL from producing a GraphQL validation error inside a Suspense boundary.

### Direction Normalization

The direction is intentionally permissive and has one explicit positive case:

- `sortDir === 'asc'` produces ascending order.
- Every other value, including an empty string, missing default, or unexpected value, produces descending order.

This matches the URL convention in which the default direction is descending. It also means a valid `sortBy` with no explicit direction is still a valid descending sort.

## Sort State Lifecycle

The header uses a three-state cycle for the selected column:

```mermaid
stateDiagram-v2
    [*] --> Unsorted
    Unsorted --> Descending: "click sortable column"
    Descending --> Ascending: "click active column"
    Ascending --> Unsorted: "click active column"
    Descending --> Descending: "click different column"
    Ascending --> Descending: "click different column"
```

The repeated transitions to `Descending` represent selecting a different column. A new column always starts descending, regardless of the previous column's direction.

### URL Writes for Each Transition

| Current state | Click target | `onChange` arguments | Result |
| --- | --- | --- | --- |
| Unsorted | Any sortable column | `(columnId, '')` | Select the column with the default descending direction. |
| Descending on the same column | Same column | `(columnId, 'asc')` | Select ascending order. |
| Ascending on the same column | Same column | `('', '')` | Remove both sort parameters and return to unsorted. |
| Any active state | Different column | `(columnId, '')` | Switch columns and use default descending order. |

The hook writes an empty direction when selecting descending order rather than writing `'desc'`. The URL parameter layer removes a parameter only when it receives an empty string; it does not remove a value merely because it equals the default. Writing `'desc'` would therefore leave an unnecessary `sortDir=desc` parameter after a sort is cleared or reset.

## Data Flow

```mermaid
sequenceDiagram
    participant Header as "Software table header"
    participant Hook as "useServerSort"
    participant URL as "URL parameter state"
    participant Query as "Deferred query"
    participant Server as "GraphQL server"

    Header->>Hook: "onSortChange(columnId)"
    Hook->>URL: "onChange(sortBy, sortDir)"
    URL-->>Hook: "Updated sortBy and sortDir"
    Hook-->>Header: "Updated sortState immediately"
    Hook-->>Query: "New sort object when field or direction changes"
    Query->>Server: "Request with field and SortDirection"
    Server-->>Query: "Sorted page of Software records"
    Query-->>Header: "Rendered sorted rows"
```

The hook itself does not perform navigation or query execution. The caller's `onChange` implementation is responsible for updating URL state, and the caller's query layer is responsible for consuming `sort`.

## Memoization and Referential Stability

The query-facing `sort` value is created with `useMemo` and depends on the validated `sortBy` and normalized `desc` values. This has two important effects:

- The object remains referentially stable when unrelated renders occur.
- A change in the selected field or direction creates a new object for consumers that use reference comparison to detect pending refetch input.

The implementation comment specifically relates this identity guarantee to `useDeferredQuery`: a consumer can distinguish a changed sort request without relying on deep comparison.

`sortState` is not memoized. It is a small display object derived from the current validated field and direction, and its purpose is to represent the latest header state while the query catches up.

## Scroll Behavior

After every sort interaction, the hook resets the document's `main` scroll container to the top unless `keepScroll` is true:

- Default behavior: `keepScroll` is false, so `main.scrollTo({ top: 0, behavior: 'instant' })` is attempted.
- Preserved position: `keepScroll: true` skips the scroll operation.
- Missing container: optional chaining makes the operation a no-op when no `main` element exists.

The option supports pages that contain multiple sections. A list that is not at the top of its page can opt into preserving the reader's position so a sort does not move the viewport away from the relevant section.

## Integration Pattern

A Software list view should derive URL state and the sortable column allowlist, then pass the hook's query and header values to the appropriate consumers.

```typescript
const { sort, sortState, onSortChange } = useServerSort({
  sortBy,
  sortDir,
  sortableIds: ['name', 'publisher', 'installedAt'],
  onChange: (nextSortBy, nextSortDir) => {
    updateApiParams({
      sortBy: nextSortBy,
      sortDir: nextSortDir,
    });
  },
});

const variables = {
  filter,
  sort,
};

return (
  <SoftwareTable
    sortState={sortState}
    onSortChange={onSortChange}
    variables={variables}
  />
);
```

The example illustrates the contract only. The exact URL and table APIs belong to the consuming list view. In particular, callers should ensure that each header's column identifier is present in `sortableIds`; otherwise the header and query cannot agree on a valid field.

## Behavioral Examples

### Valid Descending Sort

Given `sortBy = 'name'`, `sortDir = ''`, and `sortableIds = ['name', 'publisher']`:

- `sort` is `{ field: 'name', direction: SortDirection.DESC }`.
- `sortState` is `{ id: 'name', desc: true }`.
- Clicking `name` changes the URL to `sortBy=name&sortDir=asc`.

### Valid Ascending Sort

Given `sortBy = 'name'` and `sortDir = 'asc'`:

- `sort` is `{ field: 'name', direction: SortDirection.ASC }`.
- `sortState` is `{ id: 'name', desc: false }`.
- Clicking `name` clears both values through `onChange('', '')`.

### Invalid URL Field

Given `sortBy = 'unknown'`:

- The field is rejected because it is not in `sortableIds`.
- `sort` and `sortState` are both `null`.
- Clicking a valid column starts a new descending sort with `onChange(columnId, '')`.

### Unexpected Direction

Given a valid `sortBy` and `sortDir = 'sideways'`:

- The direction is treated as descending because only `'asc'` is recognized as ascending.
- Consumers should not assume arbitrary direction strings are rejected by this hook; direction normalization intentionally falls back to descending.

## Invariants and Edge Cases

- **Backend fields are allowlisted:** only values in `sortableIds` reach `ServerSortInput.field`.
- **Default direction is descending:** blank and unknown direction values resolve to descending.
- **Ascending is exact:** only the lowercase string `'asc'` resolves to `SortDirection.ASC`.
- **No active field means no sort:** invalid or empty fields produce `null`, not an object with an empty field.
- **Column changes reset direction:** selecting a different column always writes an empty direction and therefore uses the default descending order.
- **Clearing removes both parameters:** the final state uses two empty strings so stale URL state is not retained.
- **Scroll reset is best effort:** the hook does not require a `main` element to exist.
- **Input identity is caller-controlled:** `sortableIds` is used for membership validation, while query object stability is governed by the validated field and normalized direction.
- **The hook does not validate header clicks:** the caller is expected to invoke `onSortChange` with a known table column identifier. The allowlist protects URL input; it does not add a second guard around the click handler.

## Dependency Roles

The module has a small dependency surface:

```mermaid
flowchart TD
    Module["Software Shared Server Sort"] --> React["React useMemo"]
    Module --> UI["OpenFrame frontend core DataTableSortState"]
    Module --> Schema["Generated SortDirection enum"]
    Module --> URL["Caller URL parameter state"]
    Module --> Query["Caller deferred query"]
```

- **React:** supplies `useMemo` for stable query input identity.
- **OpenFrame frontend core UI types:** define the table header sort-state shape.
- **Generated schema enums:** provide the GraphQL-compatible ascending and descending enum values.
- **URL parameter state:** supplies the current values and persists changes through `onChange`.
- **Deferred query layer:** consumes `sort` and performs the actual server request.

## Maintenance Guidance

When changing this module, preserve the contract between URL, header, and query:

1. Update `sortableIds` at the consuming table when a backend-sortable column is added or removed.
2. Keep the URL direction convention aligned with the API-parameter layer: blank means the default descending order, while `'asc'` means ascending.
3. Do not pass unchecked URL fields directly into query variables.
4. Preserve the three-state toggle unless the table UX and URL contract are intentionally being changed together.
5. If the query layer changes its change-detection strategy, re-evaluate the memoization requirement for `sort`.
6. If the page layout changes its scroll container, update the `main` lookup and the `keepScroll` behavior as one change.

## Summary

Software Shared Server Sort is a focused state adapter for Software tables. It validates URL sort fields, normalizes direction values, translates them to GraphQL query input, keeps table indicators synchronized, cycles through the three supported sort states, and optionally resets page scroll. By centralizing these rules, Software list views can share consistent sorting behavior without duplicating URL, query, and header synchronization logic.

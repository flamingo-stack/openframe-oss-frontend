# Hooks Ui Use Table Pagination

The Hooks Ui Use Table Pagination module provides a single React hook for adapting two table-pagination strategies to the prop shape expected by the shared cursor-pagination UI. It supports both page-number pagination over an already loaded collection and cursor-based pagination backed by a server request.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by the OpenFrame OSS Frontend web application. Its implementation is intentionally presentation-oriented: it does not fetch data, store page state, or render controls. Instead, it converts pagination state and callbacks into a normalized `CursorPaginationProps` object.

## Module Responsibilities

The Hooks Ui Use Table Pagination module is responsible for:

- Selecting client-side or server-side pagination behavior from a discriminated configuration.
- Returning `undefined` when client-side data has only one page.
- Translating a client page number into string cursor values for the shared pagination component.
- Translating server cursor and page-information fields without changing them.
- Mapping the server reset operation to the shared component's previous-page callback.
- Applying default labels and information-display behavior.
- Memoizing the normalized result so its identity changes only when the configuration object changes.

The module does not perform network requests, calculate a server cursor, slice an array, or mutate the supplied configuration.

## Package And Source Location

The hook is defined in the OpenFrame frontend core library at `src/hooks/ui/use-table-pagination.ts`.

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package source:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source file:** [use-table-pagination.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-table-pagination.ts)
- **Immediate UI contract:** `CursorPaginationProps` from the shared cursor-pagination component

## Architecture Overview

The hook sits between a table's data or query state and the shared pagination controls. The table owns the source-specific state and callbacks; the hook normalizes that state; and the pagination component owns presentation and user interaction.

```mermaid
flowchart LR
    TableState["Table State"] --> Config["Pagination Config"]
    Config --> Hook["useTablePagination"]
    Hook --> Props["Cursor Pagination Props"]
    Props --> Controls["Cursor Pagination UI"]
    Controls --> ClientAction["Client Page Callback"]
    Controls --> ServerAction["Server Fetch or Reset"]
    ClientAction --> TableState
    ServerAction --> TableState
```

### Runtime Dependency Boundary

OpenFrame OSS Frontend consumes the hook through the published frontend-core artifact. The hook depends on React's `useMemo` and on the type contract exposed by the cursor-pagination UI. The hook itself has no direct API client, GraphQL, NATS, browser-storage, or router dependency.

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["Hooks Ui Use Table Pagination"]
    Hook --> React["React useMemo"]
    Hook --> Cursor["Cursor Pagination Contract"]
    App --> Data["Table Data Or Query State"]
    Data --> Hook
```

## Configuration Model

`PaginationConfig` is a discriminated union. The `type` field determines which fields are required and which interpretation the hook applies.

### Client Pagination Configuration

`ClientPaginationConfig` describes page-number pagination over data that is already available to the client.

| Field | Type | Purpose |
| --- | --- | --- |
| `type` | `'client'` | Selects client-side behavior. |
| `currentPage` | `number` | One-based active page number. |
| `totalPages` | `number` | Total number of available pages. |
| `itemCount` | `number` | Count displayed by the current table view. |
| `itemName` | `string` or omitted | Label used in pagination information. |
| `onNext` | `() => void` | Advances to the next page. |
| `onPrevious` | `() => void` | Returns to the previous page. |
| `showInfo` | `boolean` or omitted | Controls the information summary. Defaults to `true`. |

A client configuration is considered paginated only when `totalPages` is greater than one. When it is one or less, the hook returns `undefined`, allowing the caller to omit pagination controls entirely.

### Server Pagination Configuration

`ServerPaginationConfig` describes cursor pagination where the table receives a page from a server and can load another page or reset to the first page.

| Field | Type | Purpose |
| --- | --- | --- |
| `type` | `'server'` | Selects server-side behavior. |
| `hasNextPage` | `boolean` | Indicates whether another server page is available. |
| `hasLoadedBeyondFirst` | `boolean` | Indicates whether the current view is beyond the first loaded page. |
| `startCursor` | `string`, `null`, or omitted | Cursor identifying the start of the current page. |
| `endCursor` | `string`, `null`, or omitted | Cursor identifying the end of the current page. |
| `itemCount` | `number` | Count displayed by the current table view. |
| `itemName` | `string` or omitted | Label used in pagination information. |
| `onNext` | `() => void` or `() => Promise<void>` | Loads the next cursor page. |
| `onReset` | `() => void` or `() => Promise<void>` | Loads or restores the first page. |
| `showInfo` | `boolean` or omitted | Controls the information summary. Defaults to `true`. |

The hook treats `hasLoadedBeyondFirst` as the source of truth for backward navigation. It exposes that value as `hasPreviousPage` and uses `onReset` as the shared component's `onPrevious` callback.

## Hook Contract

```typescript
export function useTablePagination(
  config: PaginationConfig | null,
): CursorPaginationProps | undefined
```

The hook accepts either a client configuration, a server configuration, or `null`.

- A `null` configuration produces `undefined`.
- A client configuration with one or fewer total pages produces `undefined`.
- Other valid configurations produce normalized pagination props.
- The returned object is memoized with the configuration object as its dependency.

Because memoization uses the configuration object itself, callers that construct a new configuration object on every render should consider stabilizing that object if downstream consumers rely on referential equality.

## Normalization Rules

### Client-Side Normalization

For a client configuration, the hook returns the following values:

| Output | Derivation |
| --- | --- |
| `hasNextPage` | `currentPage < totalPages` |
| `hasPreviousPage` | `currentPage > 1` |
| `isFirstPage` | `currentPage === 1` |
| `startCursor` | `(currentPage - 1).toString()` |
| `endCursor` | `currentPage.toString()` |
| `currentCount` | `itemCount` |
| `itemName` | `itemName` or `'items'` |
| `onNext` | Wrapper that invokes the configured `onNext` |
| `onPrevious` | Wrapper that invokes the configured `onPrevious` |
| `showInfo` | `showInfo` or `true` |

The cursor fields are display and contract values rather than server cursors. For example, page 2 produces a start cursor of `"1"` and an end cursor of `"2"`.

### Server-Side Normalization

For a server configuration, the hook returns the following values:

| Output | Derivation |
| --- | --- |
| `hasNextPage` | `hasNextPage` |
| `hasPreviousPage` | `hasLoadedBeyondFirst` |
| `isFirstPage` | `!hasLoadedBeyondFirst` |
| `startCursor` | `startCursor` |
| `endCursor` | `endCursor` |
| `currentCount` | `itemCount` |
| `itemName` | `itemName` or `'items'` |
| `onNext` | `onNext` directly |
| `onPrevious` | `onReset` directly |
| `showInfo` | `showInfo` or `true` |

Server callbacks may be synchronous or asynchronous. The hook forwards them and does not await, catch, or transform their returned promises.

## Data Flow

The following flow shows how a user action becomes a table-state update for each pagination mode.

```mermaid
sequenceDiagram
    participant User as User
    participant Controls as Pagination Controls
    participant Hook as useTablePagination
    participant Table as Table State
    participant Server as Server Query
    User->>Controls: Selects next or previous
    Controls->>Hook: Invokes normalized callback
    alt Client pagination
        Hook->>Table: Calls onNext or onPrevious
        Table-->>Controls: Renders the selected page
    else Server pagination
        Hook->>Table: Calls onNext or onReset
        Table->>Server: Fetches the required cursor page
        Server-->>Table: Returns page data and page info
        Table-->>Controls: Renders updated pagination props
    end
```

## Processing Flow

The hook's decision process is small and deterministic.

```mermaid
flowchart TD
    Start["Receive Config"] --> Present{{"Config Present?"}}
    Present -->|"No"| Empty["Return undefined"]
    Present -->|"Yes"| Kind{{"Config Type"}}
    Kind -->|"Client"| Pages{{"More Than One Page?"}}
    Pages -->|"No"| Hidden["Return undefined"]
    Pages -->|"Yes"| ClientMap["Map Page State And Callbacks"]
    Kind -->|"Server"| ServerMap["Map Cursor State And Reset Callback"]
    ClientMap --> Result["Return Memoized Props"]
    ServerMap --> Result
```

## Usage Patterns

### Client-Side Table

The caller owns the page number and changes it in response to the normalized callbacks.

```typescript
const pagination = useTablePagination({
  type: 'client',
  currentPage: page,
  totalPages: Math.ceil(rows.length / rowsPerPage),
  itemCount: visibleRows.length,
  itemName: 'scripts',
  onNext: () => setPage((value) => value + 1),
  onPrevious: () => setPage((value) => value - 1),
});
```

A table can pass `pagination` to the shared pagination UI when it is defined. It should omit the pagination region when the hook returns `undefined`.

### Server-Side Table

The caller maps query page information and request functions into the server configuration.

```typescript
const pagination = useTablePagination({
  type: 'server',
  hasNextPage: pageInfo.hasNextPage,
  hasLoadedBeyondFirst: loadedPages > 1,
  startCursor: pageInfo.startCursor,
  endCursor: pageInfo.endCursor,
  itemCount: devices.length,
  itemName: 'devices',
  onNext: fetchNextPage,
  onReset: fetchFirstPage,
});
```

In this mode, the previous control means “return to the first page,” not “request the immediately preceding cursor page.” This is an intentional simplification in the hook's normalized contract.

### Conditional Rendering

The hook's `undefined` result is part of its API and is useful for avoiding empty or inactive controls.

```typescript
const pagination = useTablePagination(config);

return pagination ? (
  <TablePagination {...pagination} />
) : null;
```

When showing the component markup in documentation or examples, keep it inside a typed code block as shown above rather than placing markup directly in prose.

## State And Callback Semantics

### First-Page Detection

- Client mode is on the first page when `currentPage === 1`.
- Server mode is on the first page when `hasLoadedBeyondFirst` is false.
- The hook does not infer first-page state from cursor nullability because server APIs may represent cursors differently.

### Next-Page Availability

- Client mode computes availability from the current page and total page count.
- Server mode trusts `hasNextPage` from the server response or query layer.

### Previous-Page Availability

- Client mode enables previous navigation for every page after page 1.
- Server mode enables previous navigation only after the caller reports that more than the first page has been loaded.

### Item Labels And Counts

`itemCount` is passed through as `currentCount`. The label defaults to `items` when `itemName` is omitted. `showInfo` defaults to true in both modes, but an explicit false value is preserved.

## Error Handling And Lifecycle

The hook has no internal error boundary or loading state. Request failures in server mode remain the responsibility of the callback or query layer. Likewise, loading indicators, disabled states during requests, retries, and cancellation belong to the table or the pagination component that consumes the normalized props.

The hook is marked as a client module because it uses React's `useMemo`. It must therefore run within the client-side component graph of the consuming application.

## Testing Considerations

Tests for consumers or for the library implementation should cover the following observable cases:

1. `null` configuration returns `undefined`.
2. Client mode with one page returns `undefined`.
3. Client mode identifies first, middle, and last pages correctly.
4. Client mode creates the expected string cursor values.
5. Client mode uses the default item label and information visibility.
6. Client mode preserves explicit `showInfo: false`.
7. Server mode forwards start and end cursors unchanged.
8. Server mode maps `hasLoadedBeyondFirst` to both first-page and previous-page state.
9. Server mode maps `onReset` to `onPrevious`.
10. Server callbacks that return promises are forwarded without being synchronously resolved by the hook.

## Design Constraints

- Keep the `type` discriminator stable; changing it breaks TypeScript narrowing and runtime branch selection.
- Treat client cursors as UI-compatible page markers, not API cursors.
- Do not assume that server “previous” means cursor backtracking; this contract intentionally maps it to reset-to-first-page.
- Keep configuration values coherent. For example, a client `currentPage` outside the range implied by `totalPages` will be reflected directly in the derived flags rather than corrected by the hook.
- Stabilize configuration identity when memoized output identity matters.
- Keep data fetching and pagination state ownership outside this adapter.

## Summary

Hooks Ui Use Table Pagination is a small normalization layer that lets table screens share one pagination UI while retaining different data-loading strategies. Client tables provide page numbers and local callbacks; server tables provide cursor metadata and fetch/reset callbacks. The hook converts either form into `CursorPaginationProps`, hides controls when client pagination is unnecessary, and preserves the responsibilities of the surrounding table and data layer.

# Monitoring Queries Types

The Monitoring Queries Types module defines the request and filtering contracts used by the monitoring query management hook. It supports listing, creating, updating, and deleting Fleet queries while keeping query-cache keys, API response handling, mutation state, notifications, and caller callbacks consistent.

The module is implemented in [`use-queries.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/hooks/use-queries.ts). The persisted query shape is supplied by the monitoring query types module at `../types/queries.types`.

## Purpose and Scope

Monitoring Queries Types is a small contract layer around the `useQueries` hook. It does not define a database model or execute osquery directly. Instead, it describes the values that the hook accepts for:

- Filtering query lists by team or search text.
- Creating a saved query with required identity and SQL-like query text.
- Updating an existing query with a partial create payload.
- Returning persisted `Query` records from successful API operations.

The hook also provides the operational behavior that consumes these contracts: React Query caching, Fleet API calls, success notifications, error handling, and invalidation after writes.

## Module Architecture

```mermaid
flowchart TD
    Consumer["Monitoring UI Consumer"] --> Hook["useQueries Hook"]
    Hook --> Contracts["Monitoring Query Contracts"]
    Contracts --> ListParams["ListQueriesParams"]
    Contracts --> CreateData["CreateQueryData"]
    Contracts --> UpdateData["UpdateQueryData"]
    Hook --> Api["fleetApiClient"]
    Api --> Fleet["Fleet Query API"]
    Hook --> Cache["TanStack Query Cache"]
    Hook --> Feedback["Toast and API Error Feedback"]
    Fleet --> QueryRecord["Query Record"]
    QueryRecord --> Hook
```

The contracts sit between UI code and the API adapter. `Query` is the returned domain record, while the three local interfaces constrain inputs to the hook's list and mutation operations.

## Core Contracts

### ListQueriesParams

`ListQueriesParams` contains optional list filters:

| Property | Type | Purpose |
| --- | --- | --- |
| `team_id` | `number` | Restricts results to a team. |
| `query` | `string` | Supplies query text or search criteria to the Fleet API. |

Because every property is optional, `useQueries()` can load the complete query list, while `useQueries({ team_id, query })` creates a parameterized list request and cache key.

### CreateQueryData

`CreateQueryData` is the input contract for query creation. `name` and `query` are required. All remaining fields are optional so the API can apply defaults or callers can submit only the settings they need.

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Display name for the saved query. |
| `query` | `string` | Yes | Query text sent to Fleet. |
| `description` | `string` | No | Human-readable explanation. |
| `interval` | `number` | No | Query execution interval. |
| `observer_can_run` | `boolean` | No | Controls whether an observer may run the query. |
| `team_id` | `number \| null` | No | Associates the query with a team or explicitly clears that association. |
| `platform` | `string` | No | Limits the query to a platform. |
| `min_osquery_version` | `string` | No | Declares the minimum compatible osquery version. |
| `automations_enabled` | `boolean` | No | Enables query-related automation behavior. |
| `logging` | `string` | No | Configures query logging behavior. |
| `discard_data` | `boolean` | No | Controls whether collected data may be discarded. |

### UpdateQueryData

`UpdateQueryData` combines the target record identifier with a partial create payload:

```typescript
interface UpdateQueryData {
  id: number;
  data: Partial<CreateQueryData>;
}
```

The `id` identifies the Fleet query to change. `data` may contain any subset of `CreateQueryData`, which allows editing a single setting without reconstructing the complete query definition.

### Query

The `Query` interface represents the persisted record returned by list, create, and update operations. It contains the creation fields plus server-owned metadata and execution information.

| Group | Fields | Notes |
| --- | --- | --- |
| Identity | `id`, `name`, `query` | The record identifier, display name, and query text. |
| Description and ownership | `description`, `author_id`, `author_name`, `author_email`, `saved` | Author and persistence metadata. |
| Access and targeting | `observer_can_run`, `team_id`, `team_id_char`, `pack_id`, `platform`, `min_osquery_version` | Optional team and pack associations and execution constraints. |
| Execution settings | `interval`, `automations_enabled`, `logging`, `discard_data`, `software` | Scheduling, automation, logging, and software-related settings. |
| Audit timestamps | `created_at`, `updated_at` | Server timestamps represented as strings. |
| Execution results | `last_executed`, `output_size` | Optional information about the most recent execution and output. |

The record's `team_id` and `team_id_char` may be `null` or absent. Execution and software fields are also optional because they may not be available for a newly created or never-executed query.

## Query Lifecycle

```mermaid
flowchart LR
    Start["Caller Builds Input"] --> Operation{{"Operation Type?"}}
    Operation -->|"List"| List["Build List Cache Key"]
    Operation -->|"Create"| Create["Send CreateQueryData"]
    Operation -->|"Update"| Update["Send UpdateQueryData"]
    Operation -->|"Delete"| Delete["Send Query Identifier"]
    List --> Fetch["Fetch Query Records"]
    Create --> Validate["Check API Success"]
    Update --> Validate
    Delete --> ValidateDelete["Check Delete Success"]
    Fetch --> Return["Return Query Array"]
    Validate --> Invalidate["Invalidate All Query Keys"]
    ValidateDelete --> Invalidate
    Invalidate --> Notify["Notify Caller and Refresh Data"]
```

For list operations, the hook returns an array of `Query` records. For create and update operations, Fleet wraps the record in a `query` response property, which the API helper unwraps before invoking the caller's success callback. Delete operations return no query record.

## Hook Integration

### Listing

`useQueries(params)` creates a React Query query using `queriesQueryKeys.list(params)` and calls `fleetApiClient.getQueries(params)`. A failed response becomes an `Error` containing the API error or a status-based fallback message. Missing query data is normalized to an empty array through the module's `EMPTY_QUERIES` constant.

The returned list state includes:

- `queries`: the current `Query[]`, defaulting to an empty array.
- `isLoading`, `isError`, and related state from `queryState`.
- `refetch`: the React Query refetch operation.
- `queriesQuery`: the underlying query object for advanced consumers.

### Creating

`createQuery(data, options)` accepts `CreateQueryData` and optional per-call success and error callbacks. On success it:

1. Invalidates the complete `queriesQueryKeys.all` namespace.
2. Displays a `Query Created` success toast containing the submitted name.
3. Calls `options.onSuccess` with the returned `Query`.

On failure it delegates to `handleApiError` and then calls `options.onError` with the error.

### Updating

`updateQuery(id, data, options)` accepts an identifier and a `Partial<CreateQueryData>` payload. The hook packages these values as `UpdateQueryData` for the mutation function. Successful updates invalidate all query keys, display a `Query Updated` toast, and pass the updated `Query` to the caller.

### Deleting

`deleteQuery(id, options)` sends the numeric identifier to `fleetApiClient.deleteQuery`. Successful deletion invalidates all query keys, displays a `Query Deleted` toast, and calls the optional success callback. Failure follows the same centralized error path as create and update.

## Cache-Key Design

The module defines three levels of query keys:

```typescript
export const queriesQueryKeys = {
  all: ['queries'] as const,
  lists: () => [...queriesQueryKeys.all, 'list'] as const,
  list: (params?: ListQueriesParams) => [...queriesQueryKeys.lists(), params] as const,
  detail: (id: number | null) => [...queriesQueryKeys.all, 'detail', id] as const,
};
```

The key hierarchy has two important effects:

- Every list parameter set receives a distinct cache entry.
- Invalidating `queriesQueryKeys.all` refreshes every list and detail entry after a write, including entries created with different filters.

The detail key accepts `null` so consumers can construct a stable key before an identifier is available. The current hook only fetches lists, but the detail namespace leaves room for detail-oriented consumers without changing the root key convention.

## Data Flow and Error Handling

```mermaid
sequenceDiagram
    participant UI as Monitoring UI
    participant Hook as useQueries
    participant Cache as Query Cache
    participant Client as Fleet API Client
    participant Fleet as Fleet API
    participant Toast as Toast Handler

    UI->>Hook: Call useQueries with filters
    Hook->>Cache: Register list key
    Cache->>Client: Execute fetchQueries
    Client->>Fleet: Request query list
    Fleet-->>Client: API response
    alt Response succeeds
        Client-->>Cache: Return Query array
        Cache-->>UI: Expose queries and query state
    else Response fails
        Client-->>Hook: Throw Error
        Hook-->>UI: Expose query error state
    end
    UI->>Hook: Call create, update, or delete
    Hook->>Client: Execute mutation API helper
    Client->>Fleet: Send mutation request
    Fleet-->>Client: Mutation response
    alt Mutation succeeds
        Client-->>Hook: Return Query or void
        Hook->>Cache: Invalidate all query keys
        Hook->>Toast: Show success message
        Hook-->>UI: Invoke success callback
    else Mutation fails
        Client-->>Hook: Throw Error
        Hook->>Toast: Handle API error
        Hook-->>UI: Invoke error callback
    end
```

The API helpers consistently convert non-OK responses into thrown errors. The hook then separates user-facing feedback from caller-specific behavior: centralized toasts and error formatting happen in the hook, while optional callbacks let a screen perform additional work.

## Public Hook Result

`useQueries` returns the following groups of values:

| Group | Members | Description |
| --- | --- | --- |
| Data | `queries` | Query records normalized to an array. |
| Query state | Values from `queryState(queriesQuery)` | Loading, success, and error state derived from the list request. |
| Refetching | `refetch` | Manually reloads the current parameterized list. |
| Create mutation | `createQuery`, `isCreating` | Creates a query and reports pending state. |
| Update mutation | `updateQuery`, `isUpdating` | Partially updates a query and reports pending state. |
| Delete mutation | `deleteQuery`, `isDeleting` | Deletes a query and reports pending state. |
| Advanced access | `queriesQuery` | Exposes the underlying React Query object. |

## Usage Pattern

```typescript
const {
  queries,
  isLoading,
  createQuery,
  updateQuery,
  deleteQuery,
  isCreating,
  isUpdating,
  isDeleting,
} = useQueries({ team_id: selectedTeamId, query: searchText });

createQuery({
  name: 'Disk space check',
  query: 'SELECT * FROM disk_usage;',
  interval: 3600,
  automations_enabled: true,
});

updateQuery(queryId, { description: 'Updated description' });
deleteQuery(queryId);
```

A consumer should use the pending flags to prevent duplicate actions or show progress indicators. It should also treat `queries` as safe to render immediately because the hook supplies an empty array before the first successful response.

## Design Considerations

### Partial Updates Are Intentional

`UpdateQueryData.data` is a partial create payload, so callers can submit focused changes. This reduces form coupling, but it also means callers should avoid sending `undefined` values unintentionally when serializing form state.

### Server Defaults Remain Valid

Most create fields are optional. The hook does not add client-side defaults or normalize values beyond response unwrapping. Fleet remains responsible for server-side defaults and validation.

### Cache Invalidation Favors Consistency

Writes invalidate the entire `queries` namespace rather than manually patching a single cached list. This is conservative but ensures that differently filtered lists do not display stale records after a create, update, or delete.

### API Shape Is Adapted at the Boundary

Fleet responses for create and update are expected to be wrapped as `{ query: Query }`. The API helpers remove that transport wrapper, so consumers receive the domain record directly and do not need to know the response envelope.

## Maintenance Guidance

When changing this module:

1. Keep `CreateQueryData`, `UpdateQueryData`, and the persisted `Query` shape aligned with the Fleet API contract.
2. Update all cache-key consumers if the key hierarchy changes.
3. Preserve response unwrapping unless the Fleet API envelope changes.
4. Keep mutation success and error callbacks typed with `Query` or `Error` as appropriate.
5. Preserve invalidation after writes unless the module adopts a complete and correctly scoped cache-update strategy.
6. Keep user-facing toast behavior centralized so monitoring screens remain consistent.

The authoritative implementation is [`apps/web/src/app/(app)/monitoring/hooks/use-queries.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/hooks/use-queries.ts).

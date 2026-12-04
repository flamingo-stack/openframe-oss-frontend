# Managed Dialog List Hooks

The Managed Dialog List Hooks module provides the shared, cursor-paginated state machine for chat conversation lists. It is implemented by `useManagedDialogList` in the OpenFrame Frontend Core library and consumed by transport adapters so that Mingo and hub-backed chat surfaces share list loading, pagination, search, optimistic updates, and mutation behavior.

The hook deliberately manages the list rather than the active conversation. Message history, subscriptions, catch-up, and transport-specific behavior remain in the adapter that supplies the callbacks.

## Module Location and Ownership

- **Implementation:** `use-managed-dialog-list.ts`
- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Consumed by this application through:** the library dependency pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source:** [Managed Dialog List Hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-managed-dialog-list.ts)

The source file is part of the shared library rather than this repository. Applications use the exported hook and types; they do not need to duplicate the list state machine in each transport adapter.

## Responsibilities

The hook owns the following concerns:

- The currently loaded `DialogItem` rows.
- The cursor returned by the server and whether another page exists.
- First-page loading state and first-page failure state.
- Cursor pagination and append deduplication.
- Optional server-side search and owner-scope filtering.
- Automatic initial loading when enabled by the host.
- Request ordering when several first-page requests overlap.
- Rename, archive, and delete mutations.
- Optimistic rename with rollback on failure.
- Local removal after a successful archive or delete.
- Local insertion, reordering, and shallow patching of rows.
- Fresh first-page reconciliation from an external refresh.

It does not own:

- Which dialog is active.
- The active dialog's message history.
- NATS, SSE, or another transport subscription.
- Catch-up processing or message reducers.
- Transport-specific response conversion.

This separation lets an adapter respond to a row removal without making the list hook aware of the active conversation or the underlying message transport.

## Public API

### `UseManagedDialogListArgs`

The argument object configures capabilities and policy. The presence of a callback is itself the capability: if a callback is absent, the corresponding operation performs no network work.

| Field | Type | Purpose |
| --- | --- | --- |
| `autoLoad` | `boolean` | Enables the automatic first-page request. Caller-driven loads remain available regardless of this flag. |
| `fetchDialogs` | `(params) => Promise<FetchDialogsResult>` or `undefined` | Fetches one page. Without it, the hook is inert and exposes an empty list. |
| `renameDialog` | `(id, title) => Promise<void>` or `undefined` | Persists a title change. |
| `archiveDialog` | `(id) => Promise<void>` or `undefined` | Archives a conversation on the backend. |
| `deleteDialog` | `(id) => Promise<void>` or `undefined` | Deletes a conversation on the backend. |
| `pageSize` | `number` | Value sent as the page `limit`. |
| `search` | `string` or `undefined` | Optional server-side search term. A changed value reloads page one. |
| `scope` | `'my' | 'all'` or `undefined` | Optional owner filter. A changed value reloads page one. |
| `onDialogRemoved` | `(id, reason) => void` or `undefined` | Runs after a successful local archive or delete removal. |
| `logTag` | `string` | Prefix used for operation failure logs. |

The fetch callback receives `FetchDialogsParams`, whose optional fields are `cursor`, `limit`, `search`, and `scope`. It returns `FetchDialogsResult`, containing `dialogs: DialogItem[]` and `nextCursor: string | null`.

### `UseManagedDialogListResult`

| Member | Behavior |
| --- | --- |
| `dialogs` | Loaded conversation rows. |
| `dialogsNextCursor` | Cursor for the next page, or `null`. |
| `isDialogsLoading` | True during a page request and while the current first-page query has not settled. |
| `dialogsError` | True only when the current first-page request failed. |
| `hasMoreDialogs` | True when `dialogsNextCursor` is not `null`. |
| `loadDialogsPage(cursor?)` | Loads page one when the cursor is omitted; otherwise appends a page. |
| `reloadDialogs()` | Starts a first-page refresh. |
| `loadMoreDialogs()` | Appends the page identified by the current cursor unless another request is active. |
| `renameDialog(id, title)` | Optimistically changes a title and rolls it back if persistence fails. |
| `archiveDialog(id)` | Persists archive, removes the row locally, calls the removal callback, and rethrows failures. |
| `deleteDialog(id)` | Persists deletion, removes the row locally, calls the removal callback, and rethrows failures. |
| `upsertDialogTop(item)` | Places a new or updated row at the front and removes an older copy with the same id. |
| `bumpDialogToTop(id)` | Moves an existing row to the front and refreshes its timestamp. |
| `patchDialog(id, patch)` | Applies a shallow patch only when the row exists and a value changes. |
| `applyFreshFirstPage(page)` | Reconciles an externally fetched first page without disrupting pagination already loaded beyond it. |

## Architecture Overview

The hook is the list layer between a transport adapter and chat-list UI. The adapter translates its backend into `FetchDialogsResult` and supplies mutation callbacks. The UI consumes a stable result object and invokes explicit commands for pagination and row actions.

```mermaid
flowchart LR
    Adapter["Chat transport adapter"] -->|"fetch and mutation callbacks"| Hook["useManagedDialogList"]
    Hook -->|"DialogItem rows and commands"| ListUI["Chat history list UI"]
    Hook -->|"onDialogRemoved"| Adapter
    Adapter -->|"NATS or hub conversation API"| Backend["Conversation backend"]
    Refresh["External refresh"] -->|"applyFreshFirstPage"| Hook
```

The adapter remains responsible for transport-specific side effects. For example, after the hook reports a successful removal, an adapter can drop the active id or evict message state without coupling those actions to list pagination.

## State Model

The hook maintains four externally visible state dimensions and several internal coordination refs.

### Loaded Rows and Cursor

`dialogs` contains the rows currently known to the client. A first-page load replaces it. A later page appends only rows whose ids are not already present. `dialogsNextCursor` is replaced by the response cursor on every accepted request.

`hasMoreDialogs` is derived from whether the cursor is non-null. The hook does not infer pagination from page length, so the backend remains authoritative.

### Loading and Error State

`isDialogsLoading` is true while a request is in flight. It is also true before the first page for the current search and scope has settled. This prevents a consumer from rendering a transient empty state between a query change and the effect that starts the request.

`dialogsError` represents a first-page failure only. A failed pagination request leaves already-loaded rows visible and does not turn the whole list into an error state.

### Query Identity

The hook derives a list key from `search` and `scope`. The key is used to determine whether the current first page belongs to the current query. Changing either value causes a new first-page request when automatic loading is enabled. An explicit empty search string is distinct from no search support, because `undefined` means the host does not send a search parameter while `''` is a supported search value.

### Coordination Refs

Several refs protect behavior that cannot be represented safely by render-time state alone:

- `pendingRef` lets `loadMoreDialogs` observe a first-page request dispatched in the same tick and avoid appending with a stale cursor.
- `requestIdRef` gives every request a monotonic identity so superseded responses cannot overwrite newer state.
- `dialogsRef` provides the latest list synchronously when a rename needs its rollback value.
- `onDialogRemovedRef` keeps the latest host callback without making mutation callback identity depend on the callback prop.
- `initialDialogsLoadedRef` and the loaded query key prevent duplicate automatic first-page loads and re-arm loading after a first-page failure.

## Loading and Pagination Flow

```mermaid
flowchart TD
    Start["Hook active"] --> CheckFetch{"Fetch callback exists?"}
    CheckFetch -->|"No"| Inert["Empty inert result"]
    CheckFetch -->|"Yes"| CheckAuto{"Automatic load enabled?"}
    CheckAuto -->|"No"| Caller["Wait for caller command"]
    CheckAuto -->|"Yes"| First["Load first page"]
    Caller --> Explicit["loadDialogsPage or reloadDialogs"]
    First --> Query["Send cursor, limit, search, and scope"]
    Explicit --> Query
    Query --> Accepted{"Latest request?"}
    Accepted -->|"No"| Discard["Discard response"]
    Accepted -->|"Yes"| PageType{"First page?"}
    PageType -->|"Yes"| Replace["Replace rows and cursor"]
    PageType -->|"No"| Append["Append unseen ids and update cursor"]
    Replace --> Settled["Settle loading and query state"]
    Append --> Settled
    Settled --> More{"Cursor remains?"}
    More -->|"Yes"| Next["loadMoreDialogs"]
    More -->|"No"| Done["End of available pages"]
    Next --> Query
```

### Initial Loading

When `autoLoad` and `fetchDialogs` are both enabled, the hook loads the first page once for the current query. If automatic loading changes from false to true, the hook re-arms the first-page state so a panel activated later still loads. A first-page failure clears the initial-load guard, allowing retry or reactivation to issue another request.

### First-Page Requests

A first-page request clears a previous first-page error. Its accepted response replaces the rows and cursor. A query change, explicit reload, refresh timer, or another host-driven operation can overlap an earlier request; only the response with the newest request id can update rows, cursor, loading flags, or error state.

### Subsequent Pages

`loadMoreDialogs` returns immediately when there is no cursor or when any request is pending. This is important during a first-page replacement: appending with the old cursor could add data to a list that is about to be replaced. Successful page appends deduplicate by row id because a row can move between pages while its latest-message ordering changes.

## Mutation Semantics

```mermaid
sequenceDiagram
    participant UI as Chat list UI
    participant Hook as Managed dialog hook
    participant API as Conversation backend
    participant Adapter as Transport adapter

    UI->>Hook: renameDialog, archiveDialog, or deleteDialog
    alt rename
        Hook->>Hook: Update title optimistically
        Hook->>API: Persist title
        alt persistence fails
            API-->>Hook: Error
            Hook->>Hook: Restore previous title and log error
        else persistence succeeds
            API-->>Hook: Success
        end
    else archive or delete
        Hook->>API: Persist removal
        alt persistence fails
            API-->>Hook: Error
            Hook-->>UI: Re-throw error
        else persistence succeeds
            API-->>Hook: Success
            Hook->>Hook: Remove row locally
            Hook->>Adapter: onDialogRemoved with reason
        end
    end
```

### Rename

Rename is optimistic. The hook reads the previous title synchronously from its latest-list ref, updates the row immediately, and then calls the backend. If the callback rejects, the hook logs the failure and restores the previous title. The rejection is intentionally swallowed because callers may issue rename as fire-and-forget after closing a rename dialog; the rollback is the user-visible failure signal.

If the target row has no previous title, there is no title value to restore. The backend error is still logged, but no synthetic title is introduced.

### Archive and Delete

Archive and delete are committed before local removal. On success, the hook removes the row and calls `onDialogRemoved` after the local state operation is requested. The reason identifies whether the removal was `archived` or `deleted`.

Failures are logged and rethrown. This allows a confirmation UI to remain open for retry and prevents an adapter from tearing down the active conversation when the backend rejected the write.

If the corresponding callback is absent, the operation is a no-op. In particular, the hook does not remove a row merely because a host invoked an unsupported mutation.

## Local List Operations

### `upsertDialogTop`

Adds a row to the beginning of the list and removes any existing row with the same id. This supports a newly created conversation and avoids duplicate React keys.

### `bumpDialogToTop`

Finds an existing row, assigns a fresh timestamp, and moves it to the beginning. It does nothing for an id that is not loaded. This models the server's ordering after a new turn without inventing a row that was not present in the current list.

### `patchDialog`

Finds an existing row and applies a shallow partial update. The hook avoids a state update when the id is absent or every supplied value already matches, reducing unnecessary renders.

### `applyFreshFirstPage`

This method is intended for a refresh performed outside the hook's own load path. It is ignored while a request is pending so an in-flight load remains authoritative.

- When no more than one page is loaded, the fresh page replaces the visible page and updates the cursor. The replacement is skipped when row ids and titles are unchanged.
- When multiple pages are loaded, rows already present in the fresh first page have their titles updated, while rows from later pages remain intact.

This compromise includes newly visible first-page rows without discarding pagination that the user has already loaded.

## Data Flow and Request Ordering

```mermaid
flowchart LR
    Inputs["Search, scope, page size, and callbacks"] --> Key["Query key"]
    Key --> Request["Fetch page"]
    Request --> Id["Monotonic request id"]
    Id --> Guard{"Response is current?"}
    Guard -->|"No"| Ignore["Ignore stale response"]
    Guard -->|"Yes"| Result["FetchDialogsResult"]
    Result --> FirstPage{"Cursor omitted?"}
    FirstPage -->|"Yes"| ReplaceRows["Replace dialogs"]
    FirstPage -->|"No"| MergeRows["Append unique dialogs"]
    ReplaceRows --> Cursor["Store next cursor"]
    MergeRows --> Cursor
    Cursor --> View["Loading, error, rows, and pagination result"]
```

The request id guard prevents the last response to arrive from winning incorrectly. Without it, an older search response could replace results for a newer term, install an obsolete cursor, or clear the shared loading flag while another request is still active.

## Integration Contract for Adapters

An adapter integrating the hook should:

1. Convert its backend response into `FetchDialogsResult`.
2. Pass `autoLoad` according to whether its transport is active.
3. Pass `pageSize` and any supported `search` or `scope` value.
4. Provide mutation callbacks only when that backend operation is supported.
5. Handle `onDialogRemoved` by updating transport-specific active-dialog or message state.
6. Use the returned commands for pagination and local events rather than maintaining a second list state machine.

The hook intentionally supports both a host with only `{ cursor, limit }` parameters and a host that also sends search or scope. When `search` is `undefined`, it is omitted from the wire parameters; the same applies to `scope`.

## Failure Handling and Observability

All rejected fetch and mutation callbacks are logged with the configured `logTag`. Fetch failures are handled differently by operation:

- **First page:** sets `dialogsError`, releases the initial-load guard, and leaves the hook ready for retry.
- **Later page:** logs the error while retaining existing rows and the previously known list state.
- **Superseded request:** produces no state update, including no error or loading transition.
- **Rename:** logs and rolls back without rejecting to the caller.
- **Archive or delete:** logs and rejects so confirmation flows can preserve their retry state.

The hook does not expose an error object or retry count. Hosts that need richer diagnostics should log or instrument their callback implementations in addition to supplying `logTag`.

## Lifecycle and React Behavior

The hook is a client-side hook and uses React state, effects, refs, callbacks, and memoization. Its result is memoized so consumers receive a stable object unless one of the state values or command callbacks changes.

The first-render loading seed is intentional. When automatic loading is expected, the hook marks the current query as unsettled before the loading effect runs. This prevents a one-frame empty-list state on mount or on a search change. It also handles a later transition from an inactive transport to an active one by re-arming the seed during render with a guarded state update.

The latest-list ref is also intentional. Reading the previous rename title inside a state updater would be unsafe because React may execute that updater later, after an immediately rejecting backend callback has already reached its catch block.

## Testing Considerations

Tests for this module should cover the state-machine boundaries rather than only the happy path:

- No `fetchDialogs` callback produces no network activity and an empty result.
- Automatic loading runs once for a settled query and re-runs after a first-page failure.
- Changing search or scope reloads page one and reports loading until that query settles.
- An older overlapping response cannot replace a newer response.
- A pagination failure preserves loaded rows.
- Pagination deduplicates rows that reappear across pages.
- `loadMoreDialogs` does not race an in-flight first-page request.
- Rename updates immediately and restores the previous title on rejection.
- Archive and delete remove rows only after successful persistence.
- Archive and delete rethrow failures, while rename does not.
- The removal callback receives the correct id and reason.
- Upsert, bump, patch, and fresh-page reconciliation preserve their no-op conditions.

## Maintenance Guidance

Changes to this hook affect every adapter that delegates dialog-list state to it. Preserve the distinction between list state and active-dialog state, and avoid adding transport-specific assumptions to the shared callbacks. When changing request or mutation behavior, review stale-response handling, first-page loading semantics, and the different error contracts for rename versus archive or delete.

For source-level details and the authoritative implementation, consult the [Managed Dialog List Hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-managed-dialog-list.ts).

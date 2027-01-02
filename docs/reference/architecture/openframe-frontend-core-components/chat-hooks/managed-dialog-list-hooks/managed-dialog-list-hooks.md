# Managed Dialog List Hooks

The Managed Dialog List Hooks module provides the shared cursor-paged dialog-list state machine used by chat transports in the OpenFrame frontend. It is implemented by the `useManagedDialogList` hook in the OpenFrame frontend core library and consumed by transport adapters such as the NATS and SSE chat integrations.

The hook centralizes list fetching, cursor pagination, server-side filtering, optimistic title changes, archive and delete mutations, refresh behavior, and protection against stale asynchronous responses. It deliberately does not own the active dialog, dialog message history, or the transport used to retrieve messages.

## Source And Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application:

- [use-managed-dialog-list.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-managed-dialog-list.ts)
- Package role: shared chat hook library
- Primary entry point: `useManagedDialogList`
- Supporting contracts: `UseManagedDialogListArgs` and `UseManagedDialogListResult`

## Purpose And Scope

The Managed Dialog List Hooks module gives every chat transport a consistent way to manage the conversation list. Its responsibilities are:

- Loading the first page automatically when `autoLoad` is enabled.
- Loading subsequent pages using a server cursor.
- Re-running the first-page query when `search` or `scope` changes.
- Preserving loaded rows when a pagination request fails.
- Reporting first-page failures separately from pagination failures.
- Preventing older overlapping requests from overwriting newer results.
- Applying optimistic dialog renames with rollback on failure.
- Removing dialogs after successful archive or delete operations.
- Notifying the transport adapter after a row is removed.
- Supporting local insertion, reordering, patching, and refresh of dialog rows.

It does not own the following concerns:

- Which dialog is currently active.
- Dialog message history.
- Message subscriptions or catch-up behavior.
- The network transport itself.
- Transport-specific reducer or session cleanup.

The adapter remains responsible for those concerns and reacts to `onDialogRemoved` after the hook has successfully removed a row locally.

## Architecture Overview

The hook sits between a host adapter and the dialog-list backend. The host supplies capabilities through callbacks, while the hook owns the common list lifecycle and mutation semantics.

```mermaid
flowchart LR
    HostAdapter["Chat Transport Adapter"] --> Hook["useManagedDialogList"]
    Hook --> Fetch["fetchDialogs callback"]
    Hook --> Mutations["Rename, archive, and delete callbacks"]
    Fetch --> Backend["Dialog List Backend"]
    Mutations --> Backend
    Hook --> Rows["Dialog rows and cursor state"]
    Hook --> Removal["onDialogRemoved callback"]
    Removal --> HostAdapter
    HostAdapter --> History["Active dialog and message transport"]
```

The same hook can support multiple transports because the transport-specific operations are injected rather than embedded in the list state machine. When `fetchDialogs` is absent, the hook remains inert and exposes an empty, locally controllable list without making network requests.

## Public Contracts

### UseManagedDialogListArgs

`UseManagedDialogListArgs` configures loading, filtering, mutations, and host integration.

| Argument | Type | Behavior |
| --- | --- | --- |
| `autoLoad` | `boolean` | Enables the automatic first-page request. Caller-driven loads remain available separately. |
| `fetchDialogs` | `(params) => Promise<FetchDialogsResult>` | Provides page retrieval. Its absence makes the hook inert. |
| `renameDialog` | `(id, title) => Promise<void>` | Backend title update. Its absence makes rename a no-op. |
| `archiveDialog` | `(id) => Promise<void>` | Backend archive operation. Its absence makes archive a no-op. |
| `deleteDialog` | `(id) => Promise<void>` | Backend delete operation. Its absence makes delete a no-op. |
| `pageSize` | `number` | Value sent as the page `limit`. |
| `search` | `string \| undefined` | Optional server-side search term. Changes reload page one. |
| `scope` | `'my' \| 'all' \| undefined` | Optional server-side owner filter. Changes reload page one. |
| `onDialogRemoved` | `(id, reason) => void` | Called after successful local removal for archive or delete. |
| `logTag` | `string` | Prefix used in failure logs. |

The presence of a callback represents capability. For example, a host that does not provide `archiveDialog` cannot accidentally issue an archive request through the hook.

### UseManagedDialogListResult

The result contains both state and caller-driven operations.

| Result member | Purpose |
| --- | --- |
| `dialogs` | Current ordered `DialogItem` rows. |
| `dialogsNextCursor` | Cursor for the next page, or `null`. |
| `isDialogsLoading` | True while a page is being loaded or while the current first page has not settled. |
| `dialogsError` | True only when the first-page request failed. |
| `hasMoreDialogs` | Indicates whether a next cursor exists. |
| `loadDialogsPage` | Loads the first page when called without a cursor, or a specific cursor page. |
| `reloadDialogs` | Starts a first-page reload. |
| `loadMoreDialogs` | Appends the next page unless another request is pending. |
| `renameDialog` | Performs an optimistic title update and rollback if needed. |
| `archiveDialog` | Archives remotely, removes locally, and rethrows failures. |
| `deleteDialog` | Deletes remotely, removes locally, and rethrows failures. |
| `upsertDialogTop` | Inserts or replaces a row at the head, deduplicated by ID. |
| `bumpDialogToTop` | Moves an existing row to the head and refreshes its timestamp. |
| `patchDialog` | Shallow-patches an existing row without changing list order. |
| `applyFreshFirstPage` | Applies an external first-page refresh without disturbing in-flight loads or older pages. |

## State Model

The hook maintains four visible categories of state and several refs that protect asynchronous behavior.

### Visible State

- **Rows:** `dialogs`, the ordered in-memory page set.
- **Pagination:** `dialogsNextCursor` and the derived `hasMoreDialogs` flag.
- **Loading:** `isDialogsLoading`, augmented by the first-page settlement check.
- **Failure:** `dialogsError`, reserved for first-page failures.

### Coordination Refs

- **`pendingRef`:** Marks any page request as in flight. It is a ref so `loadMoreDialogs` can observe a first-page request dispatched in the same tick.
- **`dialogsRef`:** Mirrors the latest rows synchronously enough for mutation callbacks to capture a rollback title before React schedules an update.
- **`onDialogRemovedRef`:** Keeps the latest host callback without adding callback identity to mutation dependencies.
- **`initialDialogsLoadedRef`:** Prevents duplicate automatic first-page loads and is reset after a first-page failure.
- **`loadedSearchRef`:** Records the filter key whose first page was loaded.
- **`requestIdRef`:** Provides last-request-wins protection for overlapping asynchronous page reads.

## Request And Pagination Flow

A request is identified by a monotonically increasing request ID. Only the request associated with the current ID can update rows, cursors, loading state, error state, or first-page settlement.

```mermaid
flowchart TD
    Start["Caller requests a page"] --> Capability{{"fetchDialogs available?"}}
    Capability -->|"No"| Inert["Return without network activity"]
    Capability -->|"Yes"| Request["Increment request ID and mark pending"]
    Request --> Query["Send cursor, limit, search, and scope"]
    Query --> Outcome{{"Request succeeds?"}}
    Outcome -->|"No"| CurrentError{{"Still the current request?"}}
    CurrentError -->|"No"| IgnoreError["Ignore stale failure"]
    CurrentError -->|"Yes"| ErrorType{{"First page?"}}
    ErrorType -->|"Yes"| FirstError["Set first-page error and release initial-load guard"]
    ErrorType -->|"No"| KeepRows["Keep existing rows and cursor"]
    Outcome -->|"Yes"| CurrentResult{{"Still the current request?"}}
    CurrentResult -->|"No"| IgnoreResult["Drop stale response"]
    CurrentResult -->|"Yes"| PageType{{"First page?"}}
    PageType -->|"Yes"| Replace["Replace rows and cursor"]
    PageType -->|"No"| Append["Append unseen rows and update cursor"]
    Replace --> Finish["Clear pending and settle first-page key"]
    Append --> Finish
    FirstError --> Finish
    KeepRows --> Finish
```

### First-Page Loads

Calling `loadDialogsPage()` without a cursor loads page one. A first-page request:

1. Clears a previous first-page error.
2. Sends the current filter key and page size.
3. Replaces the current rows when it is the latest successful request.
4. Stores the returned cursor.
5. Marks the current filter key as settled.

Automatic loading occurs in an effect only when both `autoLoad` and `fetchDialogs` are enabled. The hook also re-arms its first-render loading state when `autoLoad` transitions from false to true.

### Subsequent Pages

Calling `loadMoreDialogs()` uses `dialogsNextCursor`. It exits early when:

- There is no next cursor.
- Any page request is already pending.

The second guard prevents an append from using a stale cursor while a first-page reload is replacing the list. Appended rows are deduplicated by `DialogItem.id` because rows can move between server pages while their last-message timestamp changes.

### Search And Scope Changes

The hook derives a filter key from `search` and `scope`. A change to either value triggers a first-page reload when automatic loading is enabled. The key includes an empty search string, so switching from a non-empty term back to `''` correctly requests the unfiltered search state. Hosts that do not provide search leave the search field out of the wire request.

The loading result remains true until the first page for the current key settles. This prevents a one-render window in which a newly filtered list appears empty but is reported as not loading.

## Mutation Semantics

### Rename

Rename is optimistic:

1. The current title is read synchronously from `dialogsRef`.
2. The local row title is updated immediately.
3. The backend callback is awaited.
4. On failure, the original title is restored and the failure is logged.

Rename failures are intentionally swallowed after rollback. The consuming dialog manager can close its rename UI immediately without creating an unhandled rejection.

### Archive And Delete

Archive and delete are remote-first removals:

1. The corresponding backend callback is required; otherwise the operation is a no-op.
2. The remote operation is awaited.
3. The row is removed locally only after success.
4. `onDialogRemoved` is called with the operation reason.
5. A backend failure is logged and rethrown.

Re-throwing is important for confirmation flows. A caller can keep an archive or delete confirmation open and allow a retry instead of closing the dialog or tearing down active conversation state after a rejected write.

```mermaid
sequenceDiagram
    participant Host as Host Adapter
    participant Hook as Managed Dialog List Hook
    participant Api as Dialog Backend
    participant Active as Active Dialog State

    Host->>Hook: archiveDialog(id)
    Hook->>Api: archive(id)
    alt archive succeeds
        Api-->>Hook: success
        Hook->>Hook: remove row locally
        Hook->>Host: onDialogRemoved(id, archived)
        Host->>Active: clear active or evict transport state
    else archive fails
        Api-->>Hook: error
        Hook->>Hook: log failure
        Hook-->>Host: rethrow error
    end
```

## Local List Operations

### `upsertDialogTop`

Adds a newly created conversation to the head of the list and removes any existing row with the same ID. This makes the operation safe for repeated creation or reconciliation events.

### `bumpDialogToTop`

Finds an existing row, assigns it a fresh `Date` timestamp, and moves it to the head. If the ID is not already present, the operation does nothing. This models the server ordering used after a new turn changes `last_message_at`.

### `patchDialog`

Finds a row by ID and shallow-merges a partial patch. It returns the existing array when the ID is absent or when every supplied value is already equal, avoiding unnecessary state changes.

### `applyFreshFirstPage`

Applies a first-page read initiated outside the hook's own loading methods, such as a refresh timer:

- If the list contains no more than one page, the page replaces the current rows and cursor.
- If later pages are already present, only matching rows on the existing list are updated, preserving rows loaded beyond the refreshed page.
- If any request is pending, the external refresh is ignored so the in-flight request remains authoritative.

## Loading And Error Behavior

The module distinguishes between the initial page and later pages:

| Situation | Rows | `isDialogsLoading` | `dialogsError` |
| --- | --- | --- | --- |
| Initial request | Empty or previous rows | `true` | `false` |
| First-page success | Replaced with result | `false` | `false` |
| First-page failure | Existing rows retained | `false` after settlement | `true` |
| Pagination request | Existing rows retained | `true` | Unchanged |
| Pagination failure | Existing rows retained | `false` after settlement | Unchanged |
| Stale response | Unchanged | Owned by latest request | Owned by latest request |

A first-page failure releases the initial-load guard. A retry or later activation can therefore request the first page again.

## Adapter Integration Rules

Transport adapters should treat the hook as the owner of dialog-list state and provide only transport-specific capabilities:

1. Pass an adapter-specific `autoLoad` gate so inactive transports do not fetch.
2. Provide `fetchDialogs` with the transport's list endpoint or protocol.
3. Provide only the mutation callbacks supported by the host.
4. Forward `onDialogRemoved` to active-dialog and message-store cleanup.
5. Keep message retrieval, subscriptions, and catch-up outside this hook.
6. Use `logTag` to identify the adapter in operational logs.

The callback ordering is intentional: the hook removes the row locally, then notifies the adapter, allowing the adapter to perform transport-specific side effects after the list state has changed.

## Consistency And Concurrency Guarantees

The implementation addresses several race conditions common to chat history UIs:

- **Last-request-wins:** an older search or refresh response cannot overwrite a newer response.
- **No stale pagination append:** `loadMoreDialogs` does not append while a first-page request is pending.
- **No duplicate rows:** page appends and top insertion deduplicate by dialog ID.
- **Synchronous rollback capture:** rename reads the previous title before scheduling the optimistic update.
- **Stable host callback access:** removal notifications use a ref so callback identity changes do not destabilize mutation callbacks.
- **Filter-aware loading:** the UI remains in a loading state until the current search and scope combination has settled.
- **Failure-preserving pagination:** a failed later page never destroys rows already shown to the user.

## Typical Lifecycle

```mermaid
flowchart TD
    Mount["Adapter mounts with autoLoad"] --> FirstPage["Load first dialog page"]
    FirstPage --> Render["Render rows and cursor"]
    Render --> Search["Search or scope changes"]
    Search --> FirstPage
    Render --> More{{"User requests more?"}}
    More -->|"Yes"| NextPage["Load cursor page and dedupe"]
    NextPage --> Render
    More -->|"No"| Mutation{{"Dialog mutation?"}}
    Mutation -->|"Rename"| Rename["Optimistic update and possible rollback"]
    Mutation -->|"Archive or delete"| Remove["Remote success, local removal, callback"]
    Mutation -->|"None"| Refresh{{"External refresh?"}}
    Rename --> Refresh
    Remove --> Refresh
    Refresh -->|"Yes"| Fresh["Apply fresh first page unless a load is pending"]
    Fresh --> Render
    Refresh -->|"No"| Render
```

## Testing Considerations

Tests for this module should focus on observable state transitions and race handling rather than implementation details. Important cases include:

- No network call when `fetchDialogs` is absent.
- Automatic loading only when `autoLoad` is true.
- Re-loading page one after a search or scope change.
- Correct omission of unsupported `search` and `scope` parameters.
- Replacement on page one and deduplicated append on later pages.
- Ignoring a response from an older overlapping request.
- Keeping loaded rows after a pagination failure.
- Setting the first-page error and allowing a retry after an initial failure.
- Immediate rename updates followed by rollback on rejection.
- No local removal when archive or delete fails.
- Re-thrown archive and delete errors.
- Correct `onDialogRemoved` reason and ordering.
- No-op behavior for bumping or patching unknown IDs.
- Preservation of later pages during a fresh first-page refresh.

## Operational Notes

The hook logs fetch, rename, archive, and delete failures using the supplied `logTag`. Consumers should provide a stable, transport-specific prefix so failures can be attributed to the active adapter. The hook does not expose backend error objects in its state; callers that need mutation-specific UI behavior should handle the rethrown archive and delete errors at the call site.

## Summary

Managed Dialog List Hooks is the transport-neutral list layer for OpenFrame chat dialogs. It combines cursor pagination, filter-aware reloads, optimistic and remote-first mutations, refresh reconciliation, and request-race protection behind one React hook. By leaving active-dialog and message transport behavior to adapters, it gives NATS, SSE, and other chat integrations the same predictable list behavior without coupling the list to a particular protocol.

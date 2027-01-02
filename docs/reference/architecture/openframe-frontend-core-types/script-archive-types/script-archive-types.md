# Script Archive Types

The Script Archive Types module defines the option contract used by the script archive hook and documents the archive and unarchive workflow for scripts. It is implemented in `use-script-archive.ts`, where a single hook exposes an operation for moving a script between active and archived lists while keeping the currently viewed script record synchronized.

The module is intentionally small: its core component is the `SetArchivedOptions` interface. The surrounding hook supplies the Relay mutations, list refresh behavior, and operation state used by script-table and script-detail consumers.

## Module Location and Ownership

- **Source file:** [`apps/web/src/app/(app)/scripts/script/hooks/use-script-archive.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/script/hooks/use-script-archive.ts)
- **Core component:** `SetArchivedOptions`
- **Primary runtime entry point:** `useScriptArchive`
- **Feature area:** Scripts, archive and unarchive actions
- **Transport:** Relay GraphQL mutations
- **Refresh mechanism:** `markListChanged('scripts')`

## Purpose

Script Archive Types provides the callback and Relay-store customization contract for changing a script's archive state. The contract separates mutation concerns from presentation concerns:

1. The caller supplies a script identifier and the desired archive state.
2. The hook selects either the archive or unarchive mutation.
3. Relay sends the mutation and writes the returned `id` and `status` to the local record.
4. Successful completion marks the scripts list as changed.
5. The active paged list reads its page again, allowing the server to determine which list contains the script.
6. Optional callbacks let the caller perform additional store updates, success handling, or error handling.

This design supports both the scripts table and an individual script page without requiring those views to duplicate mutation logic.

## Architecture Overview

The module is a boundary between script UI actions, Relay, the script record store, and paged list refresh behavior.

```mermaid
flowchart LR
    ScriptView["Script table or detail page"] --> ArchiveHook["useScriptArchive"]
    ArchiveHook --> MutationChoice{"Archive requested?"}
    MutationChoice -->|"Yes"| ArchiveMutation["archiveScript mutation"]
    MutationChoice -->|"No"| UnarchiveMutation["unarchiveScript mutation"]
    ArchiveMutation --> RelayStore["Relay record store"]
    UnarchiveMutation --> RelayStore
    RelayStore --> ScriptView
    ArchiveMutation --> ListRefresh["markListChanged scripts"]
    UnarchiveMutation --> ListRefresh
    ListRefresh --> ScriptList["Scripts paged list reread"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `SetArchivedOptions` | Describes optional store, completion, and error callbacks for an archive-state change. |
| `useScriptArchive` | Creates Relay mutation bindings and exposes the archive-state operation. |
| `archiveMutation` | Calls `archiveScript` with a script ID and requests the resulting `id` and `status`. |
| `unarchiveMutation` | Calls `unarchiveScript` with a script ID and requests the resulting `id` and `status`. |
| `setArchived` | Chooses the mutation based on the requested boolean state and coordinates callbacks and refresh. |
| `markListChanged` | Invalidates the scripts list so the visible paged list can reread server-authoritative membership. |

## `SetArchivedOptions` Contract

`SetArchivedOptions` is an internal TypeScript interface used by `setArchived`. Every property is optional, so callers can use the default behavior when they do not need custom Relay-store work or callbacks.

| Property | Type | Behavior |
| --- | --- | --- |
| `updater` | `(store: RecordSourceSelectorProxy) => void` | Optional Relay updater that runs against the mutation store response. It can apply caller-specific record changes. |
| `onCompleted` | `() => void` | Optional callback invoked after the mutation succeeds and the scripts list has been marked changed. |
| `onError` | `(error: Error) => void` | Optional callback passed to Relay for mutation failures. |

The `updater` receives a `RecordSourceSelectorProxy`, allowing a caller to work with Relay's normalized store. The hook does not replace or wrap the updater; it passes the supplied function directly to the selected mutation commit.

## Public Hook Result

`useScriptArchive` returns three values:

| Result | Type | Meaning |
| --- | --- | --- |
| `setArchived` | `(id: string, archive: boolean, options?: SetArchivedOptions) => void` | Archives when `archive` is `true`; unarchives when it is `false`. |
| `isArchiving` | Relay mutation loading state | Indicates that the archive mutation is in progress. |
| `isUnarchiving` | Relay mutation loading state | Indicates that the unarchive mutation is in progress. |

The hook maintains separate Relay mutation bindings and separate loading states. Consumers can therefore render archive and unarchive progress independently rather than inferring the operation from the target boolean alone.

## Mutation Model

The two GraphQL mutations have the same input and response shape:

```graphql
mutation MutationName($id: ID!) {
  archiveScript(id: $id) {
    id
    status
  }
}
```

The unarchive operation uses `unarchiveScript` in place of `archiveScript`. Both operations accept a required script `ID` and request the script `id` and new `status` in the payload.

The returned `status` is important for the script page. That page can remain mounted while Relay updates its normalized record, allowing its header or status presentation to reflect the result without a separate refetch.

## State-Change Flow

```mermaid
flowchart TD
    Start["Caller requests archive state"] --> Inputs["Receive script ID and archive boolean"]
    Inputs --> Select{"Archive is true?"}
    Select -->|"Yes"| CommitArchive["Commit archiveScript"]
    Select -->|"No"| CommitUnarchive["Commit unarchiveScript"]
    CommitArchive --> Server["Server changes script status"]
    CommitUnarchive --> Server
    Server --> Payload["Receive id and status"]
    Payload --> Store["Relay updates normalized record"]
    Store --> Lists["Mark scripts list changed"]
    Lists --> Callback["Run optional completion callback"]
    CommitArchive -->|"Error"| ErrorCallback["Run optional error callback"]
    CommitUnarchive -->|"Error"| ErrorCallback
```

### Success Processing Order

On successful completion, the hook performs these actions in order:

1. Relay completes the selected mutation and applies the payload.
2. `markListChanged('scripts')` marks the scripts lists as changed.
3. The optional `onCompleted` callback is invoked.

The list invalidation occurs before the completion callback. Callers should treat `onCompleted` as running after the hook has requested list refresh behavior, not as a replacement for that behavior.

### Error Processing

The hook passes `onError` to the selected Relay mutation. It does not transform, swallow, or retry the error. If no error callback is supplied, Relay's normal mutation error handling remains responsible for reporting the failure.

A failed mutation does not execute the success path: the scripts list is not marked changed by the hook's completion handler, and `onCompleted` is not called.

## List and Detail Synchronization

Archiving changes list membership: an active script may leave the active list, and an archived script may leave the archived list. Because the lists are paged, the client cannot reliably determine the replacement row or page contents locally. The hook therefore uses two complementary strategies:

- **Record update:** The mutation payload writes `id` and `status` to Relay, keeping an already-mounted script page current.
- **List invalidation:** `markListChanged('scripts')` causes the visible scripts list to reread its page from the server.

```mermaid
sequenceDiagram
    participant View as Script view
    participant Hook as useScriptArchive
    participant Relay as Relay mutation
    participant API as Script API
    participant Lists as Scripts list
    View->>Hook: setArchived(id, archive, options)
    Hook->>Relay: Commit selected mutation
    Relay->>API: Send script ID
    API-->>Relay: Return id and status
    Relay-->>Hook: Complete mutation
    Relay->>View: Update normalized script record
    Hook->>Lists: markListChanged('scripts')
    Lists->>API: Reread paged list
    Hook-->>View: Run optional onCompleted
```

## Usage Pattern

A caller typically passes the script ID, the desired state, and only the callbacks it needs:

```typescript
setArchived(scriptId, true, {
  onCompleted: () => closeArchiveDialog(),
  onError: (error) => showArchiveError(error),
});
```

To apply additional Relay-store changes, provide an updater:

```typescript
setArchived(scriptId, false, {
  updater: (store) => {
    const record = store.get(scriptId);
    record?.setValue('recentlyRestored', true);
  },
});
```

The updater example is illustrative: the hook's documented guarantee is only that the callback receives Relay's `RecordSourceSelectorProxy`. Callers should update records and fields that are present in their Relay schema and store configuration.

## Design Decisions

### One Operation, Two Mutations

The boolean `archive` argument gives callers one stable operation while the hook selects the corresponding server mutation. This avoids exposing mutation-selection details to every script view.

### Server-Authoritative List Membership

The hook does not attempt to remove or insert rows directly in a paged list. The server determines the resulting page contents, and list invalidation requests that authoritative result.

### Payload-Based Detail Updates

Requesting `id` and `status` gives Relay enough information to update the normalized script record. A mounted detail page can reflect the status change without a dedicated refetch.

### Optional Relay Store Extension

The `updater` callback allows specialized consumers to make additional local changes while preserving the default mutation behavior. Since it is optional, basic consumers do not need Relay store knowledge.

## Operational Considerations

- Use the `archive` boolean consistently: `true` selects archive, and `false` selects unarchive.
- Use `isArchiving` and `isUnarchiving` independently when disabling controls or showing progress indicators.
- Do not assume that a successful mutation leaves the script in the same paged list; the list must reread its page.
- Treat `onCompleted` as a success notification after list-change marking, not as a substitute for list refresh.
- Use `onError` for user-facing failure handling when the calling view needs custom messaging.
- Keep custom Relay updates in `updater` limited to records and fields supported by the active Relay schema.

## Summary

Script Archive Types is the callback contract behind script archive-state changes. Its `SetArchivedOptions` interface keeps Relay store customization and lifecycle callbacks optional, while `useScriptArchive` centralizes mutation selection, normalized-record updates, list invalidation, and independent loading states. The result is a small but important synchronization boundary between script detail views, paged script lists, Relay, and the server.

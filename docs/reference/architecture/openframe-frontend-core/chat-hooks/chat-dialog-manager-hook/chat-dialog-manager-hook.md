# Chat Dialog Manager Hook

The Chat Dialog Manager Hook centralizes dialog-history behavior for the OpenFrame chat surface. It is implemented in the OpenFrame Frontend Core library and consumed by applications that render the chat experience. The hook keeps the host chat component focused on composition and presentation while it coordinates current conversations, archived conversations, navigation, and action confirmation modals.

Source implementation: [`use-chat-dialog-manager.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-dialog-manager.ts).

## Purpose And Scope

The Chat Dialog Manager Hook owns the state and event handlers required to manage a chat dialog panel:

- Select and open active conversations without waiting for message history to finish loading.
- Open, refresh, and paginate the archived-conversation view.
- Present archived conversations in read-only mode until they are restored.
- Resolve the active dialog from the current list, archive cache, or host-provided state.
- Coordinate rename, archive, and restore confirmation targets.
- Reset the chat safely when the user returns to the list or starts a new chat.
- Protect local state from stale responses when archive refreshes and pagination overlap.

The hook does not fetch data independently. The host supplies adapter callbacks for selecting, renaming, archiving, restoring, and fetching archived dialogs. This keeps transport and backend concerns outside the dialog-history state machine.

## Package And Runtime Context

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The consuming frontend uses the hook as part of its chat implementation. The hook is a client-side React hook and uses React state, memoization, callbacks, and a ref to coordinate asynchronous archive requests.

Its direct local dependencies are:

| Dependency | Role |
| --- | --- |
| `CHAT_HISTORY_PAGE_SIZE` from the Mingo chat history module | Bounds each archived-dialog request. |
| `DialogItem` | Represents a dialog in current, archived, or host-provided state. |
| `FetchDialogsParams` | Describes the cursor and limit passed to the archive fetcher. |
| `FetchDialogsResult` | Supplies archived rows and the next pagination cursor. |
| React `useState` | Stores view state, cached rows, modal targets, and loading state. |
| React `useCallback` | Stabilizes event handlers and asynchronous operations. |
| React `useMemo` | Resolves the active dialog without recalculating unnecessarily. |
| React `useRef` | Tracks the latest archive request across overlapping calls. |

## Architectural Role

The hook sits between the chat host's unified state or adapter and the chat panel's JSX. It receives the host's current dialog state and operation callbacks, then returns flat state and handlers that can be wired directly to list rows, headers, composers, archive views, and confirmation modals.

```mermaid
flowchart LR
    Host["Chat Host And Unified State"] -->|"Dialog data and callbacks"| Manager["Chat Dialog Manager Hook"]
    Manager -->|"Flat view state and handlers"| Panel["Chat Panel Presentation"]
    Manager -->|"Fetch archived dialogs"| Adapter["Active Chat Adapter"]
    Adapter -->|"Paged result"| Manager
    Adapter -->|"Rename, archive, restore"| Backend["Chat Backend"]
```

The hook is an orchestration layer rather than a transport layer. It does not define the adapter, persist the archive cache, or render modal and list components.

## Input Contract

The `UseChatDialogManagerArgs` interface defines the host contract.

| Input | Type | Purpose |
| --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Active, non-archived dialogs shown in the normal conversation list. |
| `activeDialogId` | `string \| null \| undefined` | Identifier of the currently open dialog. |
| `activeDialog` | `DialogItem \| null \| undefined` | Host record for the open conversation, including conversations absent from the visible lists and archive status. |
| `selectDialog` | `(id: string \| null) => void` | Opens a dialog or clears the active dialog when passed `null`. |
| `clearMessages` | `() => void` | Clears the open conversation's message buffer and returns the surface toward an empty or list state. |
| `renameDialog` | `(id: string, title: string) => Promise<void>` | Renames a dialog through the active adapter. |
| `archiveDialog` | `(id: string) => Promise<void>` | Archives a dialog through the active adapter. |
| `fetchArchivedDialogs` | Optional `(params: FetchDialogsParams) => Promise<FetchDialogsResult>` | Enables archive-page loading and pagination when supplied. |
| `unarchiveDialog` | Optional `(id: string) => Promise<void>` | Enables restore behavior when supplied. |

The optional archive callbacks are capability gates. If `fetchArchivedDialogs` is absent, opening the archive does not issue a request. If `unarchiveDialog` is absent, restore remains a no-op while the hook still exposes the restore handler and target state.

## Returned State And Handlers

The hook returns a flat object grouped by responsibility.

### Archive Page State

| Field | Behavior |
| --- | --- |
| `archiveOpen` | Indicates whether the archive page is visible. |
| `archivedDialogs` | Locally cached archived rows. |
| `archivedCursor` | Cursor returned by the latest accepted request. |
| `archivedLoading` | Drives the archive skeleton or load-more indicator. |
| `archivedPending` | Indicates that a fetch is in flight, including the delayed-skeleton interval. |
| `openArchive` | Opens the archive and starts a page-one refresh. |
| `closeArchive` | Hides the archive page without clearing its cache. |
| `loadArchivedPage` | Fetches the first page or appends a page using an optional cursor. |
| `handleArchivedSelect` | Opens a selected archived dialog in read-only mode. |

### Current And Archived Conversation State

| Field | Behavior |
| --- | --- |
| `handleSelectDialog` | Selects a normal dialog and marks it as opening immediately. |
| `isOpeningDialog` | Is true while the selected normal dialog is the active dialog being loaded. |
| `isViewingArchived` | Is true when the open dialog was selected from the archive or the host marks it archived. |
| `handleBack` | Clears the active dialog and returns either to the archive or to the normal list. |
| `resetToNewChat` | Clears the active dialog and always returns to the new-chat welcome state. |
| `activeDialog` | Resolves the dialog used by the active conversation header and actions. |

### Action Modal State

| Field | Behavior |
| --- | --- |
| `renameTarget` and `setRenameTarget` | Control the dialog targeted by rename confirmation. |
| `archiveTarget` and `setArchiveTarget` | Control the dialog targeted by archive confirmation. |
| `restoreTarget` and `setRestoreTarget` | Control the dialog targeted by restore confirmation. |
| `handleConfirmRename` | Submits the rename and closes the rename target. |
| `handleConfirmArchive` | Archives the target, handling failure and active-conversation cleanup. |
| `handleConfirmRestore` | Restores the target, removes it from the local archive cache, and exits read-only mode when applicable. |

The result also passes through `fetchArchivedDialogs` and `unarchiveDialog`, allowing the consuming panel to inspect whether those capabilities are available.

## State Model

The hook maintains independent state for the archive page, the currently opening dialog, archived read-only mode, and action modal targets. These states intentionally do not collapse into one dialog status because a dialog can be active while its messages are loading, the archive can remain cached while hidden, and a confirmation modal can be open independently of the visible conversation.

```mermaid
flowchart TD
    List["Current Dialog List"] -->|"Select"| Opening["Opening Dialog"]
    Opening -->|"Active ID matches"| Conversation["Writable Conversation"]
    Archive["Archive Page"] -->|"Select archived row"| ArchivedConversation["Read-Only Archived Conversation"]
    ArchivedConversation -->|"Restore succeeds"| Conversation
    Conversation -->|"Archive succeeds"| List
    Conversation -->|"Back"| List
    ArchivedConversation -->|"Back"| Archive
    Conversation -->|"Start New Chat"| NewChat["New Chat Welcome"]
    ArchivedConversation -->|"Start New Chat"| NewChat
```

`isOpeningDialog` only becomes true when `openingDialogId` matches `activeDialogId`. This allows the panel to switch surfaces as soon as selection occurs, rather than waiting for message history to arrive. Selecting an archived row uses a separate `viewingArchivedId` marker and does not use the normal opening marker.

## Archive Loading And Pagination

The archive is an on-demand, locally cached view. `openArchive` sets `archiveOpen` to true and calls `loadArchivedPage()` without a cursor. The first-page result replaces the cached list. A request with a cursor appends its rows to the existing list and updates the cursor.

The loading behavior is deliberately different for initial loading and pagination:

1. Every request sets `archivedPending` immediately.
2. A first-page request waits 120 milliseconds before enabling `archivedLoading`, avoiding a skeleton flash for cached or fast responses.
3. A paginated request enables `archivedLoading` immediately while preserving the visible list.
4. A successful first-page response replaces the cache.
5. A successful cursor response appends to the cache.
6. The accepted response updates `archivedCursor`.
7. The latest request clears `archivedLoading` and `archivedPending` in `finally`.

```mermaid
sequenceDiagram
    participant Panel as Chat Panel
    participant Hook as Dialog Manager Hook
    participant Host as Host Fetcher
    Panel->>Hook: Open archive
    Hook->>Hook: Keep cached rows and mark pending
    Hook->>Host: Fetch page one with limit
    alt Response before 120 milliseconds
        Host-->>Hook: Rows and next cursor
        Hook->>Hook: Replace cache and skip skeleton
    else Response after 120 milliseconds
        Hook->>Hook: Show initial loading state
        Host-->>Hook: Rows and next cursor
        Hook->>Hook: Replace cache and hide loading state
    end
    Panel->>Hook: Request next page with cursor
    Hook->>Host: Fetch next page
    Host-->>Hook: More rows and next cursor
    Hook->>Hook: Append rows and update cursor
```

### Overlapping Request Protection

`archivedRequestIdRef` is a monotonically increasing request identifier. Every archive request captures its own identifier and accepts state changes only while it remains the latest request. This prevents a slow page-one refresh from replacing rows loaded by a newer pagination request, and prevents an older request from clearing loading flags owned by a newer request.

The protection applies to:

- Archived rows.
- The next cursor.
- Loading and pending flags.
- Error logging decisions after a superseding request.

A superseded response is intentionally discarded rather than merged. The host fetcher remains responsible for caching, ordering, and backend consistency.

## Opening Current Dialogs

`handleSelectDialog` performs three operations in order:

1. Clears archived read-only mode.
2. Sets `openingDialogId` to the selected identifier.
3. Calls `selectDialog` with that identifier.

This immediate marker lets the UI transition to the conversation surface while the adapter loads messages. When the active dialog changes, `isOpeningDialog` reports whether the selected identifier is now the active identifier.

When a normal conversation is archived successfully, the hook clears the opening marker and calls `clearMessages` if the archived identifier is the active dialog. This returns the panel to the list instead of leaving an archived conversation open as if it were writable.

## Opening Archived Dialogs

`handleArchivedSelect` closes the archive page, clears normal opening state, records the selected identifier in `viewingArchivedId`, and calls `selectDialog`. The selected conversation is therefore opened through the same host selection mechanism as a current dialog, but the hook tracks its origin so the UI can disable composing and display restore actions.

The read-only calculation has two sources:

- The local `viewingArchivedId` marker, which records that the user opened the dialog from the archive.
- `hostActiveDialog.archived`, but only when the host record belongs to the current `activeDialogId`.

The host record check avoids using a previous dialog's metadata while a newly selected dialog is loading. It also supports conversations reached through a link, notification, or reload, where the local archive-selection click never occurred.

## Active Dialog Resolution

The `activeDialog` result is resolved in priority order:

1. A matching dialog in `dialogs`.
2. A matching dialog in `archivedDialogs`.
3. The host-provided active dialog, but only when its identifier matches `activeDialogId`.

This resolution is required because archived rows are not part of the active dialog list. It also supports dialogs opened by deep link, notification, or reload before the host has placed them in either locally maintained list.

```mermaid
flowchart TD
    ActiveId["Active Dialog ID"] --> CurrentLookup["Look Up In Current Dialogs"]
    CurrentLookup -->|"Found"| Resolved["Resolved Active Dialog"]
    CurrentLookup -->|"Not Found"| ArchiveLookup["Look Up In Archived Cache"]
    ArchiveLookup -->|"Found"| Resolved
    ArchiveLookup -->|"Not Found"| HostLookup["Check Matching Host Dialog"]
    HostLookup -->|"Found"| Resolved
    HostLookup -->|"Not Found"| Empty["No Resolved Dialog"]
```

## Navigation Semantics

### Back Navigation

`handleBack` captures whether the current view is archived, clears both local conversation markers, calls `selectDialog(null)`, and calls `clearMessages`. Clearing the selected identifier is important: clearing only the message buffer would leave the adapter's active identifier unchanged, allowing a later selection of the same dialog to be treated as a no-op and preventing history from loading again.

If the conversation was archived, `handleBack` reopens the archive page. Otherwise, it returns to the normal current-dialog list.

### Start New Chat

`resetToNewChat` always clears the selected dialog, message buffer, opening marker, and archived read-only marker. It also force-closes the archive page. Unlike back navigation, it never returns to the archive because its semantic destination is a new-chat welcome surface.

## Confirmation Workflows

### Rename

The consuming UI assigns a `DialogItem` to `renameTarget`. When the user confirms a name, `handleConfirmRename` invokes `renameDialog` for the target identifier and then clears the target. The handler intentionally starts the promise without awaiting it, leaving completion and error presentation to the adapter or host.

### Archive

The consuming UI assigns a dialog to `archiveTarget`. `handleConfirmArchive` awaits the adapter operation:

- On success, if the target is active, it clears the opening marker and message state.
- It then closes the archive target.
- On failure, it logs the error, keeps the target in place, and leaves the open conversation intact so the user can retry.

This prevents a backend archive failure from producing a misleading local navigation change.

### Restore

The consuming UI assigns a dialog to `restoreTarget`. `handleConfirmRestore` awaits the optional `unarchiveDialog` callback:

- On success, it removes the restored identifier from `archivedDialogs`.
- If the restored dialog is currently being viewed, it clears `viewingArchivedId`, allowing the composer to become available.
- It clears the restore target.
- On failure, it keeps the target and archive cache unchanged so the user can retry.

The local cache is updated only after the backend restore succeeds. This avoids making a failed restore appear successful until the next archive refresh.

## Failure And Race Handling

The hook handles failures locally at the orchestration boundary:

- Archive fetch failures are logged only for the latest request. Older failures from superseded requests do not mutate state.
- Archive failures keep the archive confirmation target open.
- Restore failures keep the restore target open and preserve the archived row.
- A failed archive or restore does not clear the active conversation or alter read-only state.
- Timers used for the delayed initial skeleton are cleared in the request's `finally` block.

The hook does not expose an error field. Consumers that need visible error messages must implement them in the adapter or surrounding UI.

## Integration Guidance

A host integrating the hook should:

1. Supply the active dialog list and the host's current dialog record from unified chat state.
2. Wire `selectDialog` to the adapter's active-dialog selection mechanism.
3. Wire `clearMessages` to the adapter's message reset operation.
4. Provide rename and archive callbacks that resolve only after the backend operation completes.
5. Provide both archive callbacks if archive and restore affordances should be enabled.
6. Use `isOpeningDialog` to render the immediate conversation transition.
7. Use `isViewingArchived` to disable the composer and show restore controls.
8. Use `activeDialog` for the conversation header title and dialog actions.
9. Use `handleBack` for the header back control and `resetToNewChat` for a new-chat action.
10. Keep modal visibility and confirmation forms in the presentation layer, using the returned targets and setters.

The host should treat `selectDialog(null)` as a meaningful reset, not merely as an optional convenience. The hook relies on that reset to ensure that selecting the previously open dialog triggers a fresh history load.

## Behavioral Invariants

The following invariants are central to maintaining correct behavior:

- A dialog opened from the archive is read-only until restore succeeds.
- A host-provided archived flag applies only when the host dialog matches the current active identifier.
- The current dialog list is preferred over the archive cache during active-dialog resolution.
- Page-one archive refresh replaces rows; cursor-based loading appends rows.
- Only the newest archive request may mutate shared archive state.
- Failed archive and restore operations preserve their confirmation targets for retry.
- Back navigation clears the adapter's active identifier before the next selection.
- Starting a new chat always closes the archive page.

## Testing Considerations

Tests for the Chat Dialog Manager Hook should cover observable state and callback behavior rather than React implementation details. Important scenarios include:

- Selecting a current dialog sets the opening state and calls `selectDialog`.
- Selecting an archived dialog closes the archive and enables read-only mode.
- A matching host archived flag enables read-only mode for link, notification, or reload entry points.
- A stale host dialog from a previous active identifier is ignored.
- A fast first-page archive response does not enable the delayed skeleton.
- A slow first-page response enables and later clears the loading state.
- Pagination preserves existing rows and appends the new page.
- Overlapping archive requests allow only the newest response to update the cache and cursor.
- Back from a normal dialog returns to the current list.
- Back from an archived dialog returns to the archive page.
- Starting a new chat closes the archive regardless of the prior view.
- Archiving the active dialog clears the conversation only after success.
- Failed archive and restore operations leave their targets available for retry.
- Successful restore removes the dialog from the local archive cache and restores writable mode.
- Active-dialog resolution works for current-list, archive-cache, and host-only dialogs.

## Summary

The Chat Dialog Manager Hook is the dialog-history state machine for the OpenFrame chat panel. It combines host-controlled chat operations with local UI coordination for archive browsing, asynchronous opening, read-only archived conversations, safe navigation, and confirmation workflows. Its request-generation guard and explicit reset semantics protect the chat surface from stale responses and no-op reselections, while its flat return shape keeps consuming components thin and declarative.

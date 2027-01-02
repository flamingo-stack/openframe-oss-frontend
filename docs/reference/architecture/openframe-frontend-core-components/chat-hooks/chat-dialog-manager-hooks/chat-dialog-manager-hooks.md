# Chat Dialog Manager Hooks

The Chat Dialog Manager Hooks module centralizes dialog-history behavior for the OpenFrame chat panel. Its primary entry point, `useChatDialogManager`, is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application through the host chat orchestration layer.

The hook keeps the chat surface focused on rendering and wiring. It coordinates current dialogs, archived dialogs, dialog selection, archive pagination, read-only archived conversations, confirmation-modal targets, and reset behavior without requiring the embedding component to maintain these concerns independently.

## Source and Ownership

The implementation is maintained in the OpenFrame OSS Library rather than in this repository:

- [use-chat-dialog-manager.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-dialog-manager.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned package reference: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The module is a client-side React hook. It does not fetch data by itself; instead, the host supplies adapter-backed callbacks for selecting, renaming, archiving, restoring, and paging dialogs.

## Responsibilities

`useChatDialogManager` owns five related responsibilities:

1. **Current-dialog transitions** — select a dialog immediately and expose `isOpeningDialog` while the active conversation is being loaded.
2. **Archive-page state** — open, close, refresh, and paginate an on-demand archived-dialog list.
3. **Archived-conversation mode** — open an archived dialog as read-only, return to the archive, and restore the conversation.
4. **Dialog actions** — manage rename, archive, and restore modal targets and their confirmation handlers.
5. **Conversation resolution and reset** — resolve the active dialog from current, archived, or host-provided state and provide reliable back and new-chat resets.

```mermaid
flowchart TD
    Host["Host application"] -->|"callbacks and state"| Manager["useChatDialogManager"]
    Manager --> Current["Current dialogs"]
    Manager --> Archive["Archived dialog cache"]
    Manager --> Actions["Rename, archive, and restore actions"]
    Current --> Surface["Chat panel surface"]
    Archive --> Surface
    Actions --> Surface
```

## Architecture Overview

The hook is an orchestration boundary between the host chat adapter and the panel UI. Inputs represent host-owned state and capabilities. Internal state represents transient UI concerns that should not be pushed into the adapter. The return value is deliberately flat so a consuming component can connect fields directly to view props and event handlers.

```mermaid
flowchart LR
    Adapter["Chat adapter"] -->|"dialogs and active dialog"| Hook["useChatDialogManager"]
    Adapter -->|"select, rename, archive, restore, and fetch callbacks"| Hook
    Hook -->|"archive state"| ArchivePage["Chat Archive page"]
    Hook -->|"active dialog and mode"| Conversation["Conversation surface"]
    Hook -->|"modal targets and handlers"| Modals["Confirmation modals"]
    Hook -->|"reset and selection handlers"| Navigation["Chat navigation"]
```

### Host-Provided Inputs

`UseChatDialogManagerArgs` accepts the following contract:

| Input | Purpose |
| --- | --- |
| `dialogs` | Readonly active, non-archived dialogs used for the current-chat list. |
| `activeDialogId` | Identifies the currently open conversation. It may be null or undefined when no conversation is open. |
| `activeDialog` | Optional host record for the open conversation. It covers dialogs absent from both the active and archived lists, including link, notification, and reload entry points, and can report that a dialog is archived. |
| `selectDialog` | Opens a dialog by ID or clears the active selection with null. |
| `clearMessages` | Clears the open conversation and returns the message surface to an empty or list state. |
| `renameDialog` | Adapter-backed asynchronous rename operation. |
| `archiveDialog` | Adapter-backed asynchronous archive operation. |
| `fetchArchivedDialogs` | Optional paginated archive loader. Its presence enables archive-page behavior. |
| `unarchiveDialog` | Optional asynchronous restore operation. Its presence enables restore behavior. |

The hook does not assume that every capability exists. Archive loading is skipped when `fetchArchivedDialogs` is absent, while restoration calls the optional `unarchiveDialog` callback and leaves failure handling to the hook.

## Internal State Model

The hook maintains several independent state groups:

### Dialog Action Targets

- `renameTarget` identifies the dialog shown in the rename confirmation flow.
- `archiveTarget` identifies the dialog shown in the archive confirmation flow.
- `restoreTarget` identifies the archived dialog shown in the restore confirmation flow.

Archive and restore close their targets only after the appropriate operation succeeds. Rename invokes the host callback and clears its target immediately because the operation is intentionally fire-and-forget from this hook. Archive and restore await their operations so a failed request keeps the relevant modal open for retry.

### Current Conversation Tracking

`openingDialogId` records a current-list selection synchronously. `isOpeningDialog` is true only while that ID matches `activeDialogId`. This lets the panel switch to the conversation surface immediately instead of waiting for message history to finish loading.

`viewingArchivedId` records that a conversation was opened from the archive. This differs from `openingDialogId`: the former controls read-only archived mode, while the latter controls the visual transition for a current dialog.

### Archive Page State

The archive view uses these fields:

- `archiveOpen` — whether the archive page is visible.
- `archivedDialogs` — locally cached archived rows.
- `archivedCursor` — the cursor returned for the next page.
- `archivedLoading` — whether the visible list or initial page is loading.
- `archivedPending` — whether any archive request is in flight, including the delayed-skeleton interval.

The archive cache is intentionally retained when the page closes. Reopening the page shows already-loaded rows while page one is refreshed in the background.

## Archive Loading and Concurrency

`loadArchivedPage` requests `CHAT_HISTORY_PAGE_SIZE` rows and accepts an optional cursor. The first page replaces the cached list; subsequent pages append to it.

The implementation uses two complementary loading signals:

1. **Pending immediately** — `archivedPending` suppresses a misleading empty state as soon as a request starts.
2. **Skeleton after a delay** — the initial full-page skeleton is delayed by 120 milliseconds, avoiding a flash for cached or fast responses. Pagination shows its loading indicator immediately while preserving the visible list.

Every request receives a monotonically increasing request ID through `archivedRequestIdRef`. Only the most recent request may update rows, cursor, or loading flags. This protects against a page-one refresh and a pagination request completing out of order.

```mermaid
flowchart TD
    Open["Open archive"] --> Start["Start page-one request"]
    Start --> Pending["Set archivedPending"]
    Pending --> Delay["Wait 120 ms for initial skeleton"]
    Delay -->|"Request still current"| Skeleton["Show initial skeleton"]
    Pending --> Fetch["Fetch page with cursor and limit"]
    Fetch --> Current{{"Latest request?"}}
    Current -->|"No"| Drop["Ignore stale response"]
    Current -->|"Yes"| Apply["Replace or append rows"]
    Apply --> Finish["Clear loading and pending flags"]
    Fetch -->|"Failure"| Retry["Log failure and keep cached rows"]
    Retry --> Finish
```

## Conversation Selection and Modes

### Selecting a Current Dialog

`handleSelectDialog` clears archived mode, records the selected ID in `openingDialogId`, and delegates to `selectDialog`. This is the normal path from the current-chat list.

### Selecting an Archived Dialog

`handleArchivedSelect` closes the archive page, clears the normal opening marker, records the archived ID, and delegates selection to the host. The result is a read-only conversation surface.

A conversation is considered archived when either of these conditions is true:

- `viewingArchivedId` matches `activeDialogId`, meaning the user opened it from the archive; or
- the host's matching `activeDialog` has `archived === true`, covering direct links, notifications, reloads, and other entry paths.

The host record is accepted only when its ID matches `activeDialogId`. This prevents a previous conversation's record from being displayed while a new dialog loads.

### Resolving The Active Dialog

The returned `activeDialog` is resolved in priority order:

1. A matching entry in `dialogs`.
2. A matching entry in `archivedDialogs`.
3. The matching host-provided `activeDialog`.

This allows headers and action menus to continue working for archived dialogs and for dialogs reached without first loading either list.

## Back and Reset Behavior

`handleBack` always clears the adapter's active dialog ID with `selectDialog(null)` before clearing messages. Clearing messages alone is insufficient because the adapter could retain the same active ID and skip the next history load as a no-op.

When the closed conversation was archived, `handleBack` reopens the archive page. Otherwise, it returns to the current-chat list or empty state.

`resetToNewChat` is intentionally different: it clears archived mode, clears the active selection and messages, and force-closes the archive page. This guarantees that a start-new-chat action lands on the new-chat welcome surface rather than returning to the archive.

```mermaid
flowchart TD
    Back["Header back"] --> Archived{{"Viewing archived dialog?"}}
    Archived -->|"Yes"| Clear["Clear active selection and messages"]
    Archived -->|"No"| Clear
    Clear --> ArchivedPage["Reopen archive page when applicable"]
    New["Start new chat"] --> NewClear["Clear active selection and messages"]
    NewClear --> CloseArchive["Close archive"]
    CloseArchive --> Welcome["Show new-chat welcome"]
```

## Action Flows

### Rename

`handleConfirmRename` checks for a rename target, invokes `renameDialog` with the target ID and new name, and clears the target. The host adapter owns persistence and error presentation for the rename operation.

### Archive

`handleConfirmArchive` awaits `archiveDialog`. If the operation fails, it logs the failure and keeps the modal target so the user can retry. If the archived dialog was open, it also clears `openingDialogId` and messages so the panel does not remain on a conversation that is no longer active. The target is cleared after success.

### Restore

`handleConfirmRestore` awaits the optional `unarchiveDialog` callback. On failure, it leaves the archive cache and restore modal unchanged. On success, it removes the restored row from the local archive cache, exits read-only mode when that dialog is open, and closes the restore target.

```mermaid
sequenceDiagram
    participant User
    participant Panel as Chat panel
    participant Hook as Dialog manager
    participant Adapter as Host adapter

    User->>Panel: Confirm archive
    Panel->>Hook: handleConfirmArchive()
    Hook->>Adapter: archiveDialog(dialogId)
    alt archive succeeds
        Adapter-->>Hook: resolved
        Hook->>Hook: Clear open conversation when applicable
        Hook-->>Panel: Close archive modal
    else archive fails
        Adapter-->>Hook: rejected
        Hook-->>Panel: Keep modal open for retry
    end
```

## Returned API

The hook returns a flat object grouped conceptually as follows:

| Group | Returned fields |
| --- | --- |
| Capability passthroughs | `fetchArchivedDialogs`, `unarchiveDialog` |
| Archive page | `archiveOpen`, `archivedDialogs`, `archivedCursor`, `archivedLoading`, `archivedPending`, `openArchive`, `closeArchive`, `loadArchivedPage`, `handleArchivedSelect` |
| Current conversation | `handleSelectDialog`, `isOpeningDialog` |
| Archived conversation | `isViewingArchived`, `handleBack`, `resetToNewChat`, `activeDialog` |
| Action modals | `renameTarget`, `setRenameTarget`, `archiveTarget`, `setArchiveTarget`, `restoreTarget`, `setRestoreTarget`, `handleConfirmRename`, `handleConfirmArchive`, `handleConfirmRestore` |

The returned setter functions are intended for modal open and cancel events. The confirmation handlers are intended for modal submit events. The consuming panel should not duplicate archive-cache mutation or mode-reset logic around these callbacks.

## Integration Guidance

1. Pass the unified chat state's active dialog separately from the active-dialog list when possible. This preserves title and archive metadata for dialogs reached through a link or notification.
2. Wire `selectDialog(null)` to the adapter's true active-dialog reset. Do not replace it with message clearing alone.
3. Render the archive affordance only when `fetchArchivedDialogs` is available.
4. Render restore controls and enable archived-conversation recovery only when `unarchiveDialog` is available.
5. Use `isViewingArchived` to disable the composer and show restore-oriented actions.
6. Use `isOpeningDialog` to avoid a delayed transition when selecting a current dialog.
7. Treat `archivedPending` as the request-in-flight signal and `archivedLoading` as the visual loading signal; they intentionally have different timing.
8. Keep the archive list mounted or preserve the returned cache when navigating away so stale-while-revalidate behavior remains effective.

## Failure and Consistency Guarantees

- A failed archive does not close the archive modal or tear down the open conversation.
- A failed restore does not remove the row from the local archive cache.
- A stale archive response cannot replace newer rows or cursor state.
- The active dialog cannot resolve from a mismatched host record.
- Returning from a conversation resets the adapter's active ID before the next selection.
- Starting a new chat cannot accidentally reopen the archive.

## Scope And Non-Responsibilities

The hook does not own message transport, message history retrieval, dialog persistence, authentication, or archive API implementation. Those concerns remain in the host adapter and the surrounding chat engine. The hook coordinates their callbacks and exposes UI state; it does not define the backend contract beyond the supplied `FetchDialogsParams` and `FetchDialogsResult` types.

For broader chat transport, subscription, and unified-state behavior, consult the relevant chat components and hooks in the OpenFrame frontend core artifact. This document intentionally describes only the dialog-history orchestration boundary represented by `useChatDialogManager`.

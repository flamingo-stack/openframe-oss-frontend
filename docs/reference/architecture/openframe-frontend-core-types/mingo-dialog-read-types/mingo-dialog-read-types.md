# Mingo Dialog Read Types

The Mingo Dialog Read Types module defines the option contract for automatically synchronizing unread-reply state when an owned Mingo conversation is visible. The contract is consumed by the `useMingoDialogAutoRead` hook, which coordinates screen visibility, reply lifecycle, user presence, dialog-row metadata, and the server-side read mutation.

Although the module is cataloged as a types module, its source file also contains the read-state orchestration that gives the `UseMingoDialogAutoReadOptions` contract its runtime meaning.

## Purpose and Scope

The module protects the distinction between **a reply being displayed** and **a reply being marked read**. A dialog is marked read only when all of the following are true:

- The dialog is open and its thread is on screen.
- The dialog row is known, including the server-side node identifier.
- The signed-in user owns the dialog.
- The user is present according to the session-activity policy.
- A read mark is owed because the dialog became visible or a reply finished while it was visible.

The module also prevents stale list responses from restoring an old unread count and avoids clearing shared unread state for dialogs owned by another user.

## Position in the Mingo Chat Flow

The module sits between the visible chat experience and the dialog-row store. It uses the ticket service to persist the read mark and uses the row store to update the list-facing unread count.

```mermaid
flowchart LR
    ChatView["Mingo Chat View"] --> AutoRead["useMingoDialogAutoRead"]
    AutoRead --> Presence["Session Activity"]
    AutoRead --> Rows["Mingo Dialog Rows Store"]
    AutoRead --> Mark["useMarkMingoDialogRead"]
    Mark --> Ticket["Ticket Service"]
    Ticket --> Backend["Read-Messages Mutation"]
    Mark --> Rows
    AutoRead --> Refresh["Read Dialog Again"]
    Refresh --> Rows
```

The module is part of the frontend application and consumes the shared frontend core packages at runtime through the surrounding chat and service layers. Its direct local collaborators are the session-activity utilities, the ticket service, and the Mingo dialog-row store.

## Public Type Contract

### `UseMingoDialogAutoReadOptions`

`UseMingoDialogAutoReadOptions` describes the state and callbacks required by the automatic-read hook.

| Field | Type | Meaning |
| --- | --- | --- |
| `dialogId` | `string \| null` | Identifier of the currently open dialog. `null` means no dialog is open. |
| `currentUserId` | `string \| undefined` | Identifier of the signed-in user. It is optional while authentication or user data is loading. |
| `onScreen` | `boolean` | Indicates that the open dialog thread is in front of the user. |
| `replyRunning` | `boolean` | Indicates that Mingo is currently answering in the open dialog. |
| `readDialogAgain` | `(dialogId: string) => Promise<unknown>` | Callback that reloads the dialog record, normally after a failed read mutation or when a reply finishes off screen. |

The type intentionally exposes lifecycle facts rather than a mutation-specific payload. The hook derives the mutation's `nodeId` and ownership information from the dialog-row store, so callers cannot accidentally supply an identifier for a different row.

## Supporting Contracts and Guards

### `ReadDialogAgain`

`ReadDialogAgain` is the internal callback type used for refreshing a dialog record. The return value is intentionally `unknown` because the read hook only needs completion and does not depend on the record's concrete response shape.

The callback is used in two recovery paths:

1. If marking the dialog read fails, the record is re-read so the optimistic zero cannot remain visible when the backend rejected the write.
2. If a reply ends while the dialog is off screen, the record is re-read so the row receives the server's current unread count.

### `isOwnMingoDialog`

The ownership guard returns `true` only when both user identifiers exist and are equal. Requiring both identifiers is important: an ownerless client dialog and an unloaded current user must not be treated as the same user merely because both values are absent.

```mermaid
flowchart TD
    Start["Dialog Row and Current User"] --> IDs{"Both IDs Known?"}
    IDs -->|"No"| Reject["Do Not Mark Read"]
    IDs -->|"Yes"| Compare{"IDs Match?"}
    Compare -->|"No"| Reject
    Compare -->|"Yes"| Allow["Dialog May Be Marked Read"]
```

## Read-Marking Algorithm

### Per-Dialog Serialization

`useMarkMingoDialogRead` maintains two sets in refs:

- `inFlightRef` tracks dialogs with a mutation currently running.
- `rerunRef` records that another read mark was requested while that mutation was in flight.

A second request for the same dialog does not start a concurrent mutation. Instead, it sets the rerun flag. Once the first mutation completes, the function performs one more pass. This handles a reply that completed while the first request was still in progress.

### Optimistic Row Update

Each pass first calls `noteMingoDialogRead(dialogId, 0)`. The visible row therefore clears immediately while the server mutation runs. When `ticketService.markDialogMessagesRead(nodeId)` resolves, the returned value is written back through `noteMingoDialogRead`.

Both writes carry the row-store's read stamp. That stamp prevents an older list request that was already in flight from restoring a stale unread count after the read operation has completed.

### Failure Recovery

Mutation errors are logged as warnings and are not surfaced to the user because automatic read marking is background behavior. The hook then invokes `readDialogAgain` and stops the current pass. Refreshing the dialog record ensures that a refused write does not leave the optimistic zero in the list.

```mermaid
sequenceDiagram
    participant View as Mingo Chat View
    participant Hook as Auto Read Hook
    participant Store as Dialog Rows Store
    participant Service as Ticket Service
    participant Server as Backend
    View->>Hook: Dialog becomes eligible
    Hook->>Store: Set unread count to zero
    Hook->>Service: markDialogMessagesRead(nodeId)
    Service->>Server: Persist owner's read state
    alt Mutation succeeds
        Server-->>Service: Current unread count
        Service-->>Hook: Read result
        Hook->>Store: Apply stamped result
    else Mutation fails
        Server-->>Service: Error
        Service-->>Hook: Rejection
        Hook->>View: Reload dialog record silently
    end
```

## Automatic-Read Lifecycle

`useMingoDialogAutoRead` evaluates the read policy in an effect. The effect runs when dialog identity, ownership, visibility, reply state, or the attention edge changes.

### Visibility Entry

When a dialog becomes the current on-screen dialog, `periodRef` changes to that dialog ID and `owedRef` records that a read mark is due. This covers opening a conversation from the list, navigating to it through a link, reloading the page, or revealing it after another page was displayed.

### Reply Completion

The hook compares the previous `replyRunning` value with the current value. A transition from `true` to `false` means a reply ended. If the dialog is on screen, a read mark becomes owed because the backend counts the reply before the stream-end state reaches the client.

If the dialog is off screen, the hook does not mark it read. Instead, after a reply ends for an owned dialog, it refreshes the record so the row reflects the newly counted reply.

### Presence Gate

An owed mark is deferred until `isSessionActive({ idleAfterMs: PRESENCE_IDLE_MS })` returns `true`. Attention subscriptions increment `attentionEdge`, causing the effect to retry after focus or another supported attention transition. This prevents an inactive tab or unattended laptop from clearing unread state shared with other tabs and devices.

### Sending a Reply

The hook does not explicitly mark a dialog read when the user sends a message. The backend clears the owner's unread count as part of sending. The automatic-read logic handles visibility and reply completion around that behavior.

```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> VisibleOwed: Dialog on screen
    VisibleOwed --> WaitingForPresence: User inactive
    WaitingForPresence --> VisibleOwed: Attention edge
    VisibleOwed --> Marking: Session active
    Marking --> Visible: Read mutation succeeds
    Marking --> Refreshing: Read mutation fails
    Refreshing --> Visible: Dialog record reloaded
    Visible --> VisibleOwed: Reply ends on screen
    Visible --> Hidden: Dialog leaves screen
    Hidden --> Refreshing: Reply ends off screen
    Refreshing --> Hidden: Row synchronized
```

## State and Invariants

The refs implement two separate concepts:

- `periodRef` identifies the dialog whose current on-screen period has already been initialized.
- `owedRef` identifies a pending read mark that has not yet passed the presence gate.

The following invariants are central to the module:

1. A dialog without a known `nodeId` is never sent to the read mutation.
2. A dialog not owned by the current user is never marked read by this hook.
3. A dialog is not marked read while it is off screen.
4. Inactivity postpones a read mark instead of discarding it.
5. Only one read mutation per dialog runs at a time.
6. A mutation requested during an active mutation is replayed once afterward.
7. Mutation failure causes a record refresh rather than leaving an optimistic count in place.
8. Dialog changes and visibility loss clear the pending period and owed state.

## Integration Requirements

Callers integrating the hook must provide a stable `readDialogAgain` implementation that can reload the dialog by ID and update the dialog-row store through the normal record-loading path. The caller must also maintain accurate values for `onScreen` and `replyRunning`:

- `onScreen` should represent actual user visibility, not merely route selection.
- `replyRunning` should remain true for the complete active-answer interval and become false when the reply finishes.
- `currentUserId` should remain undefined until the authenticated identity is known.
- `dialogId` should be null when no dialog is open.

The row store must contain the open dialog's `nodeId` and `ownerUserId` before the hook can mark it read. A dialog reached directly by a link may therefore require its record to load before automatic read behavior begins.

## Failure and Concurrency Considerations

The implementation is deliberately conservative around shared state. Clearing a dialog owned by another technician would change the unread count seen on that technician's other devices, so ownership is checked before any optimistic write. Likewise, an inactive session is not treated as evidence that the user saw the reply.

The per-dialog serialization is keyed by `dialogId`, allowing different dialogs to be processed independently while preventing duplicate mutations for the same dialog. Cleanup in the `finally` block always removes both tracking entries, including after an exception or a failed request.

## Source Boundary

The public type documented here is defined in `apps/web/src/app/(app)/mingo/hooks/use-mingo-dialog-read.ts`. The same source file contains the ownership guard, the serialized read-marking helper, and the automatic-read lifecycle hook. The module is therefore both a type boundary for consumers and the implementation boundary for Mingo dialog read synchronization.

## Summary

Mingo Dialog Read Types provides the narrow contract and lifecycle rules needed to keep Mingo dialog unread indicators aligned with what the owner has actually seen. It combines optimistic row updates, stamped store writes, presence-aware retries, ownership checks, off-screen refreshes, and serialized mutations so the chat view can update naturally without corrupting shared unread state.

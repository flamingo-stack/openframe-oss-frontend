# Mingo Dialog Row Status Types

## Overview

The Mingo Dialog Row Status Types module defines the option contract for `useMingoDialogRowStatus`, a client-side React hook that converts live chat activity and persisted dialog-row metadata into the status shown at the end of each Mingo dialog-list row.

The hook coordinates three views of a dialog:

- The currently open dialog, whose authoritative live state is held by the chat engine.
- Other dialogs, whose last known state is held by `useMingoDialogRowsStore` and refreshed by the dialog-list polling cycle.
- The current viewer position, which determines whether an unread reply should be displayed for the open dialog.

The module is a presentation boundary rather than a transport or persistence layer. It does not fetch dialogs, subscribe to NATS or server events, or mutate the chat transcript. Its one write side effect records the current open-dialog state on the row store so the list remains meaningful after the user leaves an active conversation.

## Source Location

The implementation is in [`use-mingo-dialog-row-status.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/hooks/use-mingo-dialog-row-status.ts).

The status model used by the hook is implemented by the local dialog-row status utility and row store. Those implementation details are described below where they affect this module's contract.

## Role in the Mingo Dialog List

A dialog row can represent four user-visible conditions: active work, a request waiting for approval, a reply that has not been read, or no special status. The hook returns a function so the dialog-list renderer can ask for the status of each row without coupling row rendering to the chat engine.

Only one dialog is considered live at a time: the dialog identified by `activeDialogId`. The hook therefore uses two different state sources:

| Dialog | State source | Why |
| --- | --- | --- |
| Open and loaded dialog | `phase` and `messages`, normalized by `liveRowState` | The open chat has the freshest streaming state. |
| Every other dialog | `rows` from `useMingoDialogRowsStore` | Background dialogs are represented by the server's last known row state. |
| Open dialog before history loads | No live state; existing row state if available | A phase without a loaded thread must not be treated as meaningful dialog activity. |

```mermaid
flowchart LR
    Engine["Chat engine phase and messages"] --> Live["liveRowState"]
    Store["Mingo dialog rows store"] --> Rows["Row state and unread counts"]
    View["Active dialog and on-screen flags"] --> Hook["useMingoDialogRowStatus"]
    Live --> Hook
    Rows --> Hook
    Hook --> Status["Status resolver for each dialog row"]
    Hook --> Persist["noteMingoLiveRow"]
    Persist --> Store
```

## Option Contract

`UseMingoDialogRowStatusOptions` is an internal interface exported through the hook's implementation contract. It contains five values.

| Option | Type | Meaning | Effect on status resolution |
| --- | --- | --- | --- |
| `activeDialogId` | `string \| null` | Identifier of the dialog currently open in the Mingo surface | Selects which row receives engine-derived live state. `null` disables open-dialog handling. |
| `phase` | `StreamingPhase` | The open chat's current streaming phase | Combined with `messages` to derive `streaming`, `awaitingApproval`, and an optional approval request identifier. |
| `messages` | `readonly ChatMessage[]` | The open chat's current thread messages | Supplies the message context needed to interpret the phase. |
| `activeThreadLoaded` | `boolean` | Whether the open dialog's history has loaded | Prevents an uninitialized thread from being interpreted as a live state. |
| `onScreen` | `boolean` | Whether the open dialog is currently in front of the viewer | Suppresses the unread marker for the visible dialog, even before the server receives the read mark. |

The hook returns:

```typescript
(dialog: DialogItem) => MingoDialogStatus | undefined
```

`undefined` is possible when a dialog has no row record and is not the active dialog with a usable live state. Consumers should therefore treat the result as an optional display status rather than assume that every `DialogItem` has a corresponding store row.

## State Model

The local row-state contract is structurally small:

```typescript
interface DialogRowState {
  streaming: boolean;
  awaitingApproval: boolean;
  approvalRequestId?: string;
}
```

The store extends that state with dialog-list metadata such as creation time, the Relay node identifier, ownership, unread count, and the time at which the viewer last marked the dialog read. The hook only consumes the state fields needed to calculate the row status and the `unread` count used for the unread indicator.

`liveRowState(phase, messages)` is the normalization boundary between the chat engine and the row-status system. This keeps engine-specific phase interpretation out of the list renderer. `dialogRowStatus(state, unread)` is the shared display boundary: it maps normalized activity plus an unread boolean to the package-level `MingoDialogStatus` value.

## Resolution Algorithm

For each `DialogItem`, the returned resolver follows this precedence:

1. If the item is the active dialog, return the status calculated for the open row.
2. Otherwise, look up the item in the row store.
3. If a stored row exists, calculate its status using the row's stored activity flags and whether `row.unread` is greater than zero.
4. If no stored row exists, return `undefined`.

The open row is assembled before the resolver is returned:

1. When an active dialog exists and its thread is loaded, derive `live` from `phase` and `messages`.
2. Prefer that live value over the stored open-row value.
3. If live state is unavailable, fall back to the stored row.
4. Use the live or stored state with `!onScreen && unread > 0` to calculate the open-row status.

This precedence ensures that a streamed answer or pending approval is visible immediately, while a stored row remains available during transitions such as history loading or leaving a dialog.

```mermaid
flowchart TD
    Start["Resolve a dialog row"] --> Active{"Is this the active dialog?"}
    Active -->|"Yes"| LiveReady{"Is the active thread loaded?"}
    LiveReady -->|"Yes"| Derive["Derive live state from phase and messages"]
    LiveReady -->|"No"| StoredOpen["Use stored active-row state"]
    Derive --> OpenUnread["Unread only when the dialog is not on screen"]
    StoredOpen --> OpenUnread
    OpenUnread --> OpenStatus["Resolve active-row status"]
    Active -->|"No"| Lookup["Look up the row in the store"]
    Lookup --> Found{"Was a row found?"}
    Found -->|"Yes"| RowStatus["Resolve stored state and unread count"]
    Found -->|"No"| Missing["Return undefined"]
```

## Live State Persistence

The hook uses an effect to call `noteMingoLiveRow` whenever the active dialog's normalized live flags change. The effect is intentionally guarded:

- No active dialog means there is no row to update.
- An undefined streaming or approval flag means live state is not yet available.
- The optional `approvalRequestId` is persisted when the live state identifies one.

This write-back is important when the user navigates away from a dialog while it is still answering or waiting for approval. The row can continue to show the last known live glyph until the list refresh receives a newer server state.

```mermaid
sequenceDiagram
    participant Engine as Chat Engine
    participant Hook as Row Status Hook
    participant Store as Dialog Rows Store
    participant List as Dialog List
    Engine->>Hook: Update phase and messages
    Hook->>Hook: Derive live row state
    Hook->>Store: Record streaming and approval flags
    Hook-->>List: Return a stable status resolver
    List->>Hook: Ask for each dialog status
    Hook-->>List: Return active or stored row status
    Store-->>List: Refresh server-known background rows
```

## Rendering Performance

The hook deliberately does not close the returned resolver over the complete `live` object. Streaming commonly creates a new live-state object for every chunk. Closing over that object would change the resolver identity on every chunk and could cause every history row to re-render.

Instead, the hook computes the open-row status as a scalar `MingoDialogStatus | undefined` and the returned function closes over that scalar, the row map, and the active dialog identifier. This limits chunk-driven updates to the status value that actually changed rather than exposing the transient live object to every row.

The row store's map is read with `useMingoDialogRowsStore(s => s.rows)`. Consequently, store updates can refresh the resolver for persisted row changes, while the active row's live state remains derived from the open chat inputs.

## Status Precedence And User Experience

The status resolver delegates the final ordering to `dialogRowStatus`; this module supplies the correct state and unread context rather than duplicating the display policy. The intended user-facing precedence is:

1. Streaming work indicates that Mingo is currently producing a response.
2. An approval wait indicates that progress is paused for a user decision.
3. An unread reply indicates that a response is available outside the viewer's current focus.
4. No special condition produces no row status.

The visible-dialog rule is intentionally optimistic. A dialog that is on screen does not display its unread count, even if the backend read mark has not arrived yet. When the dialog is not on screen, any positive row unread count enables the unread condition.

## Dependencies And Boundaries

### Local Dependencies

- `useMingoDialogRowsStore` supplies the read-only row map.
- `noteMingoLiveRow` records the active dialog's normalized live state.
- `liveRowState` converts the chat engine phase and messages into `DialogRowState`.
- `dialogRowStatus` converts normalized state and unread context into `MingoDialogStatus`.

### External Type Dependencies

The implementation consumes type-only contracts from `@flamingo-stack/openframe-frontend-core`:

- `ChatMessage` describes chat-thread messages.
- `DialogItem` describes a dialog-list item accepted by the returned resolver.
- `MingoDialogStatus` is the display-status result.
- `StreamingPhase` describes the chat engine phase.

These imports are type-only, so the hook does not create a runtime dependency on those symbols. The runtime behavior comes from React and the local row store and status utility.

```mermaid
classDiagram
    class UseMingoDialogRowStatusOptions {
        +string activeDialogId
        +StreamingPhase phase
        +ChatMessage[] messages
        +boolean activeThreadLoaded
        +boolean onScreen
    }
    class DialogRowState {
        +boolean streaming
        +boolean awaitingApproval
        +string approvalRequestId
    }
    class MingoDialogRow {
        +string createdAt
        +string nodeId
        +string ownerUserId
        +number unread
        +number readAt
    }
    class MingoDialogStatus
    UseMingoDialogRowStatusOptions --> DialogRowState : derives live state
    MingoDialogRow --|> DialogRowState
    DialogRowState --> MingoDialogStatus : resolves display status
```

## Lifecycle Scenarios

### Opening A Dialog

When a dialog becomes active, `activeDialogId` changes and the open thread eventually becomes loaded. Before loading finishes, the hook falls back to the stored row if one exists. Once loaded, phase and message state take precedence, avoiding a stale list snapshot.

### Streaming A Reply

As message chunks arrive, the hook recalculates live state. The effect writes the flags to the active row, while the returned resolver exposes the scalar status for the active row. The implementation avoids making each streamed object part of the resolver closure.

### Waiting For Approval

When the engine reports an approval wait, the normalized state sets `awaitingApproval` and may include `approvalRequestId`. The request identifier is preserved in the row store for consumers that need to associate the visible state with the pending request.

### Leaving A Dialog Mid-Response

When the active dialog changes or the dialog is no longer on screen, the stored live flags provide continuity for the former row until the next server-backed row refresh. The former dialog is then resolved through the ordinary stored-row path.

### Reading A Reply

The active dialog suppresses its unread condition while `onScreen` is true. Other rows use their stored unread counts directly. This prevents a visible conversation from showing an unread marker during the short interval before the read operation reaches the backend.

### Missing Row Data

A dialog without a store row receives `undefined` unless it is the active dialog with usable live state. This supports incomplete or not-yet-refreshed lists without inventing a status for unknown data.

## Testing And Maintenance Guidance

Changes to this module should preserve the following invariants:

- Do not derive live state for an active thread before `activeThreadLoaded` is true.
- Do not show an unread marker for the dialog currently on screen.
- Do not use background row data in preference to fresh engine state for the open dialog.
- Continue writing normalized live state back to the row store so navigation does not erase a visible active or approval state.
- Keep the returned resolver independent of the per-chunk live-state object to avoid unnecessary history-row re-renders.
- Preserve `undefined` for dialogs that have neither usable live state nor a stored row.

The module has one core component, `UseMingoDialogRowStatusOptions`, but its behavior is inseparable from the local `DialogRowState`, row-store records, and status utility. When changing any of those contracts, validate the complete active-row, background-row, approval, unread, history-loading, and navigation scenarios together.

## Summary

Mingo Dialog Row Status Types provides the adapter between the live Mingo chat engine and the dialog-list status display. It combines live state for the open conversation with server-backed row state for background conversations, persists the open conversation's state for continuity, and applies viewer focus when deciding whether unread activity should be shown. Its narrow option contract keeps rendering concerns separate from chat transport and row persistence while preserving responsive status updates during streaming.

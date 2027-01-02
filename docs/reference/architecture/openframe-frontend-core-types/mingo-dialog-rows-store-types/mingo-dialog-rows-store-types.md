# Mingo Dialog Rows Store Types

The Mingo Dialog Rows Store Types module defines the client-side row model and update operations used to decorate the chat list with server-backed dialog status. It preserves information that the shared chat engine's `DialogItem` does not carry, including streaming state, approval state, unread replies, ownership, creation time, and the Relay node identifier.

The module is implemented in `apps/web/src/app/(app)/mingo/stores/mingo-dialog-rows-store.ts`. It uses Zustand for storage, consumes `MingoDialogNode` from the OpenFrame Frontend Core chat protocol, and derives status flags through the local dialog-row status utilities.

## Purpose and Scope

The store is a status sidecar for the chat list rather than the source of truth for dialog content. The shared chat engine continues to own the dialog list and its rendered items. This store tracks the additional row metadata needed by Mingo-specific UI surfaces.

Its main responsibilities are:

- Normalize dialog nodes returned by list and single-dialog GraphQL responses into rows.
- Preserve fields that a partial GraphQL selection did not return.
- Keep unread counts consistent with local read marks and request ordering.
- Overlay the open dialog's live stream state onto its list row.
- Record dialogs that are missing for the current viewer.
- Clear approval indicators after an approval is decided anywhere in the application.
- Avoid replacing unchanged row objects or state collections.

The module does not fetch dialogs, render rows, own message history, or decide how a dialog's content is displayed.

## Architecture Overview

```mermaid
flowchart LR
    GraphQL["Mingo GraphQL Responses"] --> Extract["dialogNodesOf"]
    Extract --> Normalize["rowOf and serverRowState"]
    Normalize --> Store["Zustand Rows Store"]
    Live["Open Dialog Stream"] --> Overlay["noteMingoLiveRow"]
    Overlay --> Store
    Read["Viewer Read Mark"] --> Clock["nextMingoRowsTick"]
    Clock --> Store
    Approval["Approval Decision"] --> Settle["settleMingoRowApproval"]
    Settle --> Store
    Store --> ChatList["Mingo Chat List Row Status"]
```

### System Boundaries

| Boundary | Responsibility | Relationship to this module |
| --- | --- | --- |
| OpenFrame Frontend Core chat protocol | Defines the `MingoDialogNode` response shape | Supplies input nodes for normalization |
| Dialog-row status utilities | Defines `DialogRowState` and maps server fields to status flags | Supplies the shared status portion of each row |
| Zustand | Holds the reactive store | Provides subscriptions and functional state updates |
| Mingo GraphQL request flow | Returns list-page and open-dialog records | Supplies data passed to response recording |
| Mingo chat UI | Displays row status and unread indicators | Reads the resulting row map and missing set |

## Data Model

### `MingoDialogRow`

`MingoDialogRow` extends `DialogRowState` with identity, lifecycle, ownership, and viewer-specific status data.

| Field | Type | Meaning |
| --- | --- | --- |
| `streaming` | `boolean` | Whether the server reports that the dialog is streaming. |
| `awaitingApproval` | `boolean` | Whether the dialog has a pending approval. |
| `approvalRequestId` | `string` or `undefined` | The pending approval identifier when one is known. |
| `createdAt` | `string` | Dialog creation timestamp returned by the server. |
| `nodeId` | `string` | Relay node identifier used by mutation inputs. This is not the map key. |
| `ownerUserId` | `string` or `undefined` | The administrator who started the chat, when the response exposes an owner. It is absent for client-owned dialogs. |
| `unread` | `number` | Replies not read by the current viewer. Backend unread counts apply to the Mingo chat owner. |
| `readAt` | `number` or `undefined` | A local logical-clock value representing the viewer's most recent read mark. |

Rows are keyed in the store by `dialogId`, while `nodeId` preserves the Relay identifier required by mutations. Keeping those identities separate prevents callers from confusing the API identifier with the dialog lookup key.

### `MingoDialogRowsState`

The store state has two immutable-facing collections:

| Field | Type | Meaning |
| --- | --- | --- |
| `rows` | `ReadonlyMap<string, MingoDialogRow>` | Dialog rows keyed by `dialogId`. |
| `missing` | `ReadonlySet<string>` | Dialog identifiers whose open-dialog record reported that the dialog is unavailable to the viewer. |

The initial state contains an empty `Map` and an empty `Set`. Update functions create replacement collections only when a change is required.

## State and Identity Flow

```mermaid
flowchart TD
    Node["Mingo Dialog Node"] --> Key["dialogId as Row Key"]
    Node --> Relay["id as nodeId"]
    Node --> Status["streamState and pendingApproval"]
    Node --> Metadata["createdAt, owner, unread count"]
    Key --> Row["MingoDialogRow"]
    Relay --> Row
    Status --> Row
    Metadata --> Row
    Row --> Rows["rows Map"]
    Missing["Unavailable Dialog"] --> MissingSet["missing Set"]
```

## Response Normalization

### Extracting Nodes

`dialogNodesOf` accepts unknown response data and safely extracts two supported locations:

1. `dialogs.edges[].node` for list responses.
2. `dialog` for an open-dialog response.

Null edges and nodes are ignored. The single-dialog node is appended only when it has a `dialogId`. This allows `noteMingoDialogResponse` to accept a broad GraphQL result without requiring every caller to know the exact response envelope.

`noteMingoDialogResponse` then filters the extracted nodes to those with both `dialogId` and `createdAt`. An incomplete node cannot create a valid row and is ignored.

### Deriving Server Status

`serverRowState` converts protocol fields into the local status representation:

- `streaming` is true only when `streamState` is `STREAMING`.
- `awaitingApproval` is true when `pendingApproval` is present.
- `approvalRequestId` comes from the pending approval identifier.

`rowOf` combines that derived state with identity and metadata. For fields that are absent from a partial response, it retains the known row value instead of treating the absence as a server-side reset.

### Partial Selection Preservation

The open dialog's record does not necessarily select every field available on a list node. In particular, it may omit `pendingApproval`. Consequently:

- If `streamState` is absent and a known row exists, the previous `streaming` value is retained.
- If `pendingApproval` is absent and a known row exists, the previous approval state and request identifier are retained.
- If `unreadMessageCount` is absent, the known unread count is retained, or zero is used for a new row.
- If the owner field is absent, the known owner is retained.

A new row has no prior value to preserve, so its status is derived from the fields present on that first node.

## Read Ordering and Unread Counts

The store uses a monotonic logical clock rather than wall-clock time. `nextMingoRowsTick` increments `rowsTick` and returns the new value. A request can record the tick at send time, and a read action records another tick at read time.

This prevents a response requested before a read mark from restoring an unread badge after the viewer has just read the dialog. The decision is:

```mermaid
flowchart TD
    Request["Request Sent"] --> Asked["Capture askedAt Tick"]
    ReadAction["Viewer Marks Dialog Read"] --> ReadTick["Store readAt Tick"]
    Response["Response Arrives"] --> Compare["Compare askedAt with readAt"]
    Asked --> Compare
    ReadTick --> Compare
    Compare --> Decision{{"Was Response Asked Before Read?"}}
    Decision -->|"Yes"| Preserve["Preserve Existing Unread Count"]
    Decision -->|"No"| ServerCount["Use Server Unread Count"]
```

`unreadOf` applies the following rules:

- When the node does not contain `unreadMessageCount`, retain the known count or use zero.
- When a known row has `readAt` and the request was sent before that mark, retain the known count.
- Otherwise, use `unreadMessageCount`, defaulting a nullish value to zero.
- If no `askedAt` is supplied, the response is treated as older than an existing read mark.

This last behavior makes callers that do not provide request timing conservative: they cannot undo a newer local read action.

## Public API

### `useMingoDialogRowsStore`

A Zustand store initialized with:

```typescript
{
  rows: new Map(),
  missing: new Set(),
}
```

Consumers can subscribe to the whole state or select the row and missing collections they need. The collections are exposed as read-only types, while internal updates use copied mutable `Map` and `Set` instances.

### `nextMingoRowsTick`

Returns the next logical-clock value. Callers should capture the value when sending a request and pass it to `noteMingoDialogResponse` when the response is recorded.

### `noteMingoDialogResponse(data, askedAt?)`

Extracts supported dialog nodes from an unknown response and merges them into `rows`.

Behavior:

- Does nothing when no valid dialog nodes are found.
- Preserves partial fields from an existing row.
- Removes a dialog from `missing` when a valid node is later observed.
- Reuses the existing `rows` map when every normalized row is unchanged.
- Uses the optional `askedAt` tick to resolve unread-count ordering.

### `noteMingoDialogMissing(dialogId)`

Adds a dialog identifier to `missing`. If the identifier is already present, the current state is returned unchanged.

This records viewer-specific absence for an open-dialog lookup; it does not delete an existing row. A later valid response removes the identifier from `missing`.

### `noteMingoDialogRead(dialogId, unread)`

Marks a dialog as read at a new logical-clock tick and stores the supplied unread count. If no row exists for the identifier, no state is created and the current state is returned unchanged.

The supplied count is retained because the read operation may have authoritative knowledge that differs from a stale row response.

### `noteMingoLiveRow(dialogId, live)`

Overlays a `DialogRowState` onto an existing row. It is intended for the open dialog's live stream, especially when the dialog is left while an answer or approval is still in progress.

The function does not create rows. If the identifier is unknown, it returns the current state unchanged.

### `settleMingoRowApproval(approvalRequestId)`

Scans all rows and clears `awaitingApproval` and `approvalRequestId` for rows associated with the supplied approval request. It leaves unrelated rows unchanged and reuses the current state when no row matches.

## Update Process Flows

### Recording a Response

```mermaid
sequenceDiagram
    participant Request as Mingo Request Flow
    participant Store as Rows Store
    participant UI as Chat List
    Request->>Request: Capture nextMingoRowsTick
    Request->>Store: noteMingoDialogResponse(data, askedAt)
    Store->>Store: Extract list and dialog nodes
    Store->>Store: Normalize status and preserve partial fields
    Store->>Store: Compare rows and missing identifiers
    Store-->>UI: Publish changed collections
```

### Marking A Dialog Read

```mermaid
sequenceDiagram
    participant UI as Open Dialog UI
    participant Store as Rows Store
    UI->>Store: noteMingoDialogRead(dialogId, unread)
    Store->>Store: Allocate logical readAt tick
    Store->>Store: Update existing row
    Store-->>UI: Publish updated unread state
```

### Settling an Approval

```mermaid
flowchart TD
    Decision["Approval Decided"] --> Scan["Scan Rows"]
    Scan --> Match{{"approvalRequestId Matches?"}}
    Match -->|"No"| Next["Inspect Next Row"]
    Next --> Scan
    Match -->|"Yes"| Clear["Clear Approval Flags"]
    Clear --> Publish["Publish One New Rows Map"]
    Match -->|"No Matching Rows"| Keep["Return Existing State"]
```

## Immutability And Change Detection

The module follows a copy-on-write pattern:

- It creates a new `Map` only after finding a changed row.
- It creates a new `Set` only when adding or removing a missing identifier.
- It returns the existing Zustand state when an operation has no observable effect.
- `sameRow` compares every row field, including optional values, before replacing an object.

This reduces unnecessary subscriber notifications and preserves object identity for rows that did not change. It is especially useful for a chat list where a response may contain several nodes but only one row may have new status.

## Integration Guidance

1. Capture a logical tick when a Mingo request is sent.
2. Pass that tick to `noteMingoDialogResponse` when the response arrives.
3. Feed list-page and open-dialog response envelopes to the same response recorder.
4. Call `noteMingoLiveRow` for live state belonging to the currently open dialog.
5. Call `noteMingoDialogRead` when the viewer's read position changes.
6. Call `settleMingoRowApproval` from approval-resolution paths regardless of where the decision originated.
7. Treat `missing` as viewer-specific lookup state, not as proof that a dialog never existed.

## Invariants And Edge Cases

- A row is never created from a node without both `dialogId` and `createdAt`.
- A missing dialog can be recovered by a later valid response.
- Live updates and approval settlement cannot create a row for an unknown identifier.
- A response with an omitted field must not erase a value established by a richer response.
- A request without `askedAt` is considered older than an existing read mark for unread-count purposes.
- The map key is `dialogId`; `nodeId` is the Relay identifier stored inside the row.
- Approval settlement may affect more than one row if the same approval request identifier is represented in multiple rows.
- Unchanged rows retain their object identity, and no-op operations retain their collection identity.

## Failure Modes to Consider

| Situation | Result |
| --- | --- |
| Malformed or unrelated response data | No rows are changed. |
| List response contains null edges | Null entries are skipped. |
| Open-dialog lookup reports no record | The identifier is added to `missing`. |
| Partial open-dialog response omits approval fields | Existing approval status is retained. |
| Response arrives after a local read mark but was requested before it | Existing unread count is preserved. |
| Read mark targets an unknown dialog | No row is created. |
| Approval identifier is not represented in the store | No state change occurs. |

## Related Module Responsibilities

The Mingo Dialog Rows Store Types module is one part of the broader Mingo state model. Dialog model state, context state, launcher state, usage state, approval-refusal state, and created-entity state remain separate concerns. This separation keeps row badges and list metadata independent from message content, model selection, context composition, and tool-created entities.

For protocol details, consult the OpenFrame Frontend Core chat-protocol package used by the import in the implementation. For status derivation details, consult the local dialog-row status utility that defines `DialogRowState` and `serverRowState`.

## Summary

Mingo Dialog Rows Store Types provides a small, deliberately defensive synchronization layer between Mingo GraphQL responses, live dialog activity, and chat-list presentation. Its key design decisions are logical-clock ordering for read consistency, preservation of fields omitted by partial queries, copy-on-write collection updates, and separate tracking for unavailable dialogs. Together these rules allow list rows to remain accurate while requests, streams, approvals, and read actions complete out of order.

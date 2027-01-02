# Ticket Actions Hooks

The Ticket Actions Hooks module provides the client-side orchestration layer for ticket creation, replies, closure, and reopening. It is implemented by `useTicketActions` in the OpenFrame Frontend Core library and consumed by this repository's web application. The hook centralizes authenticated ticket writes, optimistic rendering, mutation serialization, cache synchronization, error presentation, and UI state needed by ticket forms and ticket detail drawers.

The implementation source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/hooks/use-ticket-actions.ts).

## Module Purpose

Ticket Actions Hooks presents a small, UI-oriented API over the `/api/chat/agent/ticket-action` endpoint:

- `submitTicket` creates a ticket and immediately displays an optimistic row.
- `sendMessage` adds text, attachments, or both as one ticket engagement.
- `closeTicket` optionally posts a resolution note and then closes the ticket.
- `reopenTicket` changes a closed ticket back to `OPEN`.
- `isSubmittingForm` and `isRowBusy` expose synchronous single-flight state to the UI.
- `replyErrorFor` and `clearReplyError` manage persistent, ticket-specific reply failure banners.

The hook is deliberately shared by ticket surfaces so that form submissions and row actions use the same authentication path, server-side ACL re-binding, audit behavior, and HubSpot integration as approved chat actions. The ticket form does not need the chat proposal and approval round trip because the user has already explicitly submitted the form.

## Architectural Context

Ticket Actions Hooks belongs to the ticket hook and engagement area of the OpenFrame Frontend Core component library. It runs inside an application that supplies a chat runtime, an authenticated fetch adapter, a TanStack Query client, and ticket-cache callbacks.

```mermaid
flowchart LR
    TicketForm["Ticket Form"] --> Actions["useTicketActions"]
    TicketDrawer["Ticket Detail Drawer"] --> Actions
    Actions --> Runtime["Chat Runtime Configuration"]
    Actions --> AuthFetch["embedAuthedFetch"]
    AuthFetch --> Endpoint["Ticket Action Endpoint"]
    Endpoint --> Handler["Chat Tool Handler"]
    Handler --> HubSpot["HubSpot REST API"]
    Actions --> Query["TanStack Query Cache"]
    Query --> TicketList["Ticket List and Drawer"]
    Actions --> Live["Optional Ticket Live Provider"]
```

### Library Provenance

The hook and its ticket contracts come from the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The consuming application supplies the callbacks in `UseTicketActionsOptions`, which keeps cache ownership, toast implementation, and support-system state in the application rather than coupling the library to a particular UI singleton.

The hook also consumes shared ticket types and error helpers from the same library, including `OptimisticTicket`, `TicketCloseResult`, `TicketsCacheSlot`, `MappedTicketActionError`, and the ticket-action response parsing and mapping utilities.

## Public Contracts

### `TicketRef`

Every row action receives both identifiers:

| Field | Purpose |
| --- | --- |
| `id` | Local mirror UUID used by the React-side row mutex and optimistic cache removal. |
| `external_id` | HubSpot ticket identifier sent to the server as `ticket_id`. |

These identifiers must not be substituted for one another. The local identifier controls UI state and cache operations, while HubSpot recognizes the external ticket identifier.

### `UseTicketActionsOptions`

The parent component provides the following integration points:

| Callback | Responsibility |
| --- | --- |
| `prependOptimistic` | Inserts a newly created optimistic ticket into the local cache or list. |
| `removeOptimistic` | Removes an optimistic placeholder by its temporary identifier. |
| `removeTicketFromCache` | Removes a real ticket when the server reports that it no longer exists. |
| `toast` | Displays success, pending, and destructive feedback without importing a global toast singleton. |
| `onSupportSystemDown` | Updates application state when the support system is disconnected. |

This inversion of control makes the hook testable and allows the application to decide how tickets and notifications are rendered.

### `UseTicketActionsReturn`

```typescript
interface UseTicketActionsReturn {
  submitTicket: (input: SubmitTicketInput) => Promise<boolean>;
  sendMessage: (ticket: TicketRef, text: string, attachments: ChatAttachment[]) => Promise<boolean>;
  closeTicket: (ticket: TicketRef, resolution?: string) => Promise<TicketCloseResult>;
  reopenTicket: (ticket: TicketRef) => Promise<boolean>;
  isSubmittingForm: boolean;
  isRowBusy: (localId: string) => boolean;
  replyErrorFor: (ticketExternalId: string) => MappedTicketActionError | null;
  clearReplyError: (ticketExternalId: string) => void;
}
```

The hook returns a memoized object so consumers do not receive a new action bundle on every render unless one of the action functions or state values changes.

## Shared Action Pipeline

All five write operations funnel through `executeTicketAction`. The helper performs one authenticated `POST` request with the tool name and arguments, parses the response once, and maps network or response failures into the ticket-action error model.

```mermaid
sequenceDiagram
    participant UI as Ticket UI
    participant Hook as Ticket Actions Hook
    participant Fetch as Authenticated Fetch
    participant API as Ticket Action Endpoint
    participant Tool as Chat Tool Handler
    participant CRM as HubSpot
    UI->>Hook: Invoke ticket action
    Hook->>Hook: Acquire form or row guard
    Hook->>Fetch: POST tool name and arguments
    Fetch->>API: Bearer and act-as headers
    API->>Tool: Execute tool with ACL re-bind
    Tool->>CRM: Create or update ticket
    CRM-->>Tool: Result
    Tool-->>API: JSON action response
    API-->>Fetch: HTTP response
    Fetch-->>Hook: Parsed response
    Hook->>Hook: Update cache and feedback
    Hook-->>UI: Boolean or close result
```

The endpoint is resolved from `useRequiredChatRuntime().endpoints.ticketActionUrl`. If runtime configuration does not provide an override, the hook uses `/api/chat/agent/ticket-action`.

## Mutation Serialization And Duplicate Prevention

The hook uses several layers of protection because React state alone cannot reliably prevent same-tick duplicate submissions.

### Form-Level Single Flight

`submitTicket` uses `formInFlightRef` as the synchronous lock and mirrors the lock through `isSubmittingForm` for rendering. The lock stores an object token rather than only a boolean. The `finally` block releases the lock only when it still owns that token, preventing a stale completion from clearing a newer submission's state.

### Per-Row Mutex

`updateTicket` uses `busyRowsRef`, keyed by the local ticket ID. A second action for the same row returns without issuing another request while the first action is active. The `busyRows` state is a render-facing copy used by `isRowBusy`.

### Depth-One Mutation Queue

All mutations pass through `enqueue`. Each operation waits for the preceding promise, while the queue stores a rejection-swallowing continuation so one failure cannot poison later actions. The queue includes response handling and relevant cache work, preventing rapid actions such as repeated close clicks from exceeding the server's write rate limit.

```mermaid
flowchart TD
    Request["Incoming Mutation"] --> FormGuard{{"Form Already Busy?"}}
    FormGuard -->|"Yes"| DropForm["Return False"]
    FormGuard -->|"No"| RowGuard{{"Same Row Busy?"}}
    RowGuard -->|"Yes"| DropRow["Return No-Op Outcome"]
    RowGuard -->|"No"| Queue["Depth-One Mutation Queue"]
    Queue --> Post["Authenticated POST"]
    Post --> Success["Apply Cache and Feedback"]
    Post --> Failure["Map Error and Release Guard"]
```

## Ticket Creation Flow

`submitTicket` trims the subject and content, creates a temporary ID, and prepends an `OptimisticTicket` with `OPEN` status and a `New` pipeline stage. The placeholder uses `Pending sync…` as its external ID and has no resolved customer or owner because those values are only known after the server and mirror have completed their work.

After the create request:

1. If the mirror is synchronized, the hook shows the success toast, invalidates the `['tickets']` queries, waits for the refetch, and removes the placeholder.
2. If `mirror_synced` is false, the hook shows pending feedback and starts the mirror watcher.
3. The optional ticket live provider receives `notifyTicketCreated`, which can retry a subscription that previously returned `204` for an empty ticket set.
4. A failed request removes the placeholder and surfaces a mapped destructive error.

### Mirror-Sync Retry

The mirror watcher waits 3, 6, and 12 seconds between refetches. After every invalidation it checks all `['tickets']` cache slots for the expected HubSpot ID. If the real row appears, the placeholder is removed immediately. If it does not appear after the final attempt, the placeholder is removed and the user receives a reload-oriented confirmation error.

Each placeholder has one `AbortController`. A newer watcher for the same placeholder aborts the old watcher, and component unmount aborts every active watcher. This avoids orphaned timers and state updates after unmount.

```mermaid
stateDiagram-v2
    [*] --> PlaceholderShown
    PlaceholderShown --> CreateSubmitted
    CreateSubmitted --> Confirmed: mirror_synced true
    CreateSubmitted --> WaitingForMirror: mirror_synced false
    CreateSubmitted --> Failed: request error
    WaitingForMirror --> Refetching: backoff 3s, 6s, or 12s
    Refetching --> Confirmed: real external ID found
    Refetching --> WaitingForMirror: ID not found and attempts remain
    Refetching --> Unconfirmed: final attempt exhausted
    Confirmed --> [*]
    Failed --> [*]
    Unconfirmed --> [*]
```

## Updating, Replying, Closing, And Reopening

### `updateTicket`

`updateTicket` is the common implementation for replies, close operations, and reopen operations. It sends `update_ticket` with the external HubSpot ID, displays the supplied success copy, and updates the local cache.

Status changes are applied in place across every `['tickets']` cache slot. The hook correctly treats each cache value as a `TicketsCacheSlot` object containing a nested `tickets` array, rather than assuming that the query result is a bare array. This keeps the active row mounted while its status changes, which is important when a drawer is open on a filtered list.

The hook then invalidates only `['ticket-engagements']`. This refreshes the timeline for notes, attachments, and status-change engagements without forcing the entire ticket list to refetch.

### `sendMessage`

`sendMessage` accepts text, attachments, or both. Empty submissions return `false` without a network request. When both are present, the server receives them in one `update_ticket` action so they can appear as one HubSpot Note engagement rather than separate timeline bubbles.

A successful send clears the ticket's persisted reply-error banner. A failure is stored for the ticket's `external_id` only when the error belongs to the reply-specific code set. System-wide or row-level failures remain represented by the regular toast and support-system state handling.

### `closeTicket`

A close may include a resolution note. When present, the support system posts the note before changing the ticket status. The returned `TicketCloseResult` distinguishes:

- `closed: true` when the complete operation succeeds.
- `noteSent: true` when the note was posted but the subsequent status update failed.
- `closed: false` when the close did not complete.

If a close with a note fails, the engagements query is invalidated so the user sees any part of the operation that did succeed before retrying.

### `reopenTicket`

`reopenTicket` invokes the shared updater with `status: 'OPEN'` and returns the updater's Boolean success state.

## Error Handling And User Feedback

The hook delegates response parsing and error classification to ticket-action error utilities. `surfaceError` maps an unknown error to `MappedTicketActionError`, invokes `onSupportSystemDown` when the mapped error indicates a disconnected support system, and emits an action-specific destructive toast.

The main outcomes are:

| Situation | Hook behavior |
| --- | --- |
| Network or unknown failure | Map the thrown error and show an action-specific toast. |
| Non-success HTTP response | Parse the ticket-action body and map the server failure. |
| HubSpot disconnected response | Show feedback and notify the parent to mark the support system down. |
| Ticket not found | Remove the local row from cache. |
| Reply-specific failure | Persist an inline reply error keyed by external ticket ID. |
| Mirror not synchronized after create | Retry list refetches, then remove the placeholder and request confirmation. |
| Second form submit | Return `false` without another request. |
| Second action on the same row | Return a no-op outcome without another request. |

The persisted reply banner intentionally differs from a transient toast: it allows a user to recover a failed draft after dismissing the toast. It can be cleared explicitly or automatically after a later successful reply.

## Cache And Consistency Model

Ticket Actions Hooks uses two kinds of cache work:

1. **Optimistic local updates** keep the UI responsive and preserve an open drawer during status changes.
2. **Scoped invalidation** refreshes server-backed details where an action adds timeline data or where a newly created ticket must be discovered through the mirror.

The hook does not remove a status-changed ticket immediately from a filtered list. For example, a ticket closed while viewing an open-ticket filter remains visible with its updated status until a later refetch or filter transition. This deliberate trade-off preserves the active drawer and avoids a disruptive unmount during the user's action.

```mermaid
flowchart TD
    Mutation["Ticket Mutation Succeeds"] --> Status{{"Status Changed?"}}
    Status -->|"Yes"| UpdateList["Map Matching Rows in Tickets Cache"]
    Status -->|"No"| KeepList["Keep Ticket List Cache"]
    UpdateList --> Engagements["Invalidate Ticket Engagements"]
    KeepList --> Engagements
    Create["Ticket Created"] --> Mirror{{"Mirror Synchronized?"}}
    Mirror -->|"Yes"| Refresh["Invalidate Tickets and Remove Placeholder"]
    Mirror -->|"No"| Retry["Backoff Refetch and Detect External ID"]
```

## Lifecycle And Resource Management

The hook owns mutable coordination state through refs and exposes render-facing state through React state:

- `formInFlightRef` guards same-tick form submissions.
- `busyRowsRef` tracks synchronous row locks.
- `queueRef` holds the depth-one mutation chain.
- `watcherControllersRef` owns mirror retry cancellation.
- `replyErrorByTicket` stores persistent reply banners.

An effect aborts and clears all mirror watcher controllers when the component unmounts. The watcher also self-deregisters after completion or cancellation, preventing controller accumulation over many ticket creations.

## Integration Guidance

When integrating the hook into a ticket surface:

1. Pass the local mirror ID and HubSpot external ID separately in every `TicketRef`.
2. Use `isSubmittingForm` to disable the create form and `isRowBusy(localId)` to disable actions for the active row.
3. Preserve the resolution note when `closeTicket` reports that the note was sent but the status update was not completed.
4. Render `replyErrorFor(externalId)` near the reply composer and call `clearReplyError` when the user dismisses the banner or starts a new draft.
5. Provide cache callbacks that operate on the application's ticket list representation, including the nested `tickets` array in each `TicketsCacheSlot`.
6. Treat `false` as a failed or intentionally suppressed action, not as proof that the server rejected a request; a row mutex can also produce a no-op result.
7. Keep the hook mounted while a ticket drawer is active so its row locks, reply errors, and mirror watchers retain their lifecycle.

## Operational Summary

Ticket Actions Hooks is the consistency boundary between ticket UI interactions and the shared chat-tool-backed ticket mutation endpoint. Its key design properties are:

- One authenticated action path for all ticket writes.
- Separate local and external ticket identities.
- Synchronous guards plus serialized mutation execution.
- Optimistic creation and in-place status updates.
- Scoped engagement refetches instead of disruptive list refetches.
- Mirror-sync retry with cancellation and duplicate-row prevention.
- Error mapping that distinguishes transient feedback, persistent reply failures, missing rows, and support-system outages.

Together, these behaviors let ticket forms and detail drawers feel immediate while preserving the server's authorization, audit, CRM, and rate-limit guarantees.

# Ticket Action Hook

The Ticket Action Hook, `useTicketActions`, is the write-side coordinator for the Tickets Hooks module. It exposes ticket creation, replies, close, and reopen operations while preserving UI responsiveness and preventing duplicate or concurrent writes.

## Responsibilities

The hook accepts host callbacks for optimistic cache insertion and removal, toast presentation, row removal, and support-system-down signaling. It returns action functions plus state selectors for form submission, per-row activity, and persistent reply failures.

Its implementation is supplied by the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks/use-ticket-actions.ts).

## Public Contract

| Export | Purpose |
| --- | --- |
| `useTicketActions` | Creates the action coordinator and returns ticket operations and UI state. |
| `UseTicketActionsOptions` | Host callbacks for optimistic updates, notifications, and system state. |
| `UseTicketActionsReturn` | `submitTicket`, `sendMessage`, `closeTicket`, `reopenTicket`, and state selectors. |
| `TicketRef` | Carries both the local mirror `id` and HubSpot `external_id`. |
| `TicketActionFailure` | Typed failure carrying a canonical action error code and optional response. |

## Identifier Discipline

`TicketRef.id` is the local mirror UUID. It is used for the per-row mutex and local cache removal. `TicketRef.external_id` is the HubSpot ticket identifier. It is sent as `ticket_id` to the server. Keeping these identifiers separate is required: HubSpot does not recognize the local UUID, and using the external identifier for the local mutex would not reliably disable the corresponding cached row.

## Mutation Coordination

The hook has three layers of write protection:

1. A form-level ref blocks same-tick duplicate ticket creation before React state updates become visible.
2. A per-row set disables a second operation for the same local ticket.
3. A depth-one promise queue serializes all ticket mutations, protecting the server and its authenticated write rate limit from a burst of actions.

A failed queue item is swallowed when updating the queue tail, so one rejected action does not poison later actions.

```mermaid
flowchart TD
    Submit["User Action"] --> FormGuard["Form Single Flight"]
    FormGuard --> RowGuard["Per Row Mutex"]
    RowGuard --> Queue["Depth One Mutation Queue"]
    Queue --> Endpoint["Authenticated Ticket Action POST"]
    Endpoint --> Result["Success Or Failure"]
    Result --> Cache["Patch Or Invalidate Cache"]
    Result --> Feedback["Toast And Inline Feedback"]
```

## Ticket Creation

`submitTicket` trims the subject and content, optionally includes attachments, and immediately prepends an optimistic ticket with a temporary identifier. The placeholder lets the list render the new ticket before the mirror contains the real row.

When the server reports successful mirror synchronization, the hook invalidates the ticket list first and removes the placeholder afterward. This ordering prevents an empty-state flash. When synchronization is pending, the hook displays pending feedback and starts a watcher with 3-second, 6-second, and 12-second refetch delays. The watcher removes the placeholder as soon as it finds the real external ticket in any ticket cache slot. If the cap is reached, it removes the placeholder and asks the user to reload or contact support.

After the first ticket is created, the optional live provider receives `notifyTicketCreated`. This handles the case where an empty-ticket stream previously returned no subscription data.

## Replies And Status Changes

`sendMessage` combines text and attachments into one update action. A text-only, attachment-only, or combined reply is accepted, while an empty request is rejected locally. Successful replies clear the ticket's previous inline failure banner.

`closeTicket` sends a closed status and an optional trimmed resolution. `reopenTicket` sends an open status. Successful status changes patch the nested `tickets` array in every matching query cache slot instead of invalidating the whole list. Engagement queries are always invalidated because addenda, attachments, and status notes must appear in the timeline.

Keeping the row in place is intentional. A filtered list may technically no longer match after a close, but removing it immediately would unmount the open drawer. The next navigation, filter change, or manual refresh reconciles the row with the server result.

## Mirror Synchronization And Cleanup

Mirror watchers are stored by placeholder identifier and backed by `AbortController`. A replacement watcher aborts an older watcher for the same placeholder, and component unmount aborts all active watchers. Natural completion and cancellation self-remove the controller from the registry.

## Error Mapping

`mapTicketActionError` converts server codes into stable UI behavior:

| Error category | User-facing behavior |
| --- | --- |
| Proposal already processed | Show an action-specific error without removing the row. |
| Ticket not found | Show an error and remove the local row from cache. |
| Ownership denied | Explain that only the ticket opener can act. |
| Support system disconnected | Show a temporary-unavailable message and notify the parent. |
| Rate limited | Include `Retry-After` seconds when supplied. |
| Invalid arguments | Ask the user to review the input. |
| HubSpot reply failures | Show retry-oriented copy and, for reply actions, persist an inline banner. |
| Unknown failure | Use a safe generic message. |

The persistent reply banner is restricted to reply-specific HubSpot failures. Full-row or full-system failures remain represented by the toast and parent system state, avoiding duplicate messaging.

## Operational Invariants

- Never send a local mirror UUID to the ticket action endpoint as the HubSpot ticket identifier.
- Do not replace the whole ticket list for a status-only update.
- Do not leave mirror watchers active after unmount.
- Keep `isSubmittingForm` as the render-facing mirror of the synchronous form lock.
- Clear a stale reply error before attempting a new send so a prior close or reopen failure cannot leak into the reply banner.

# Ticket Detail Drawer

The Ticket Detail Drawer is the expanded, conversation-focused view for one support ticket in the OpenFrame frontend. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by ticket-center compositions such as the compact ticket row and the ticket card on the tickets page.

The component owns the presentation and local interaction state below a ticket summary. Its parent remains responsible for the ticket record, action mutations, busy state, support-system availability, and persisted reply-error state.

Source implementation: [ticket-detail-drawer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-detail-drawer.tsx)

## Purpose And Responsibilities

The Ticket Detail Drawer provides a single expanded surface for:

- Showing the assigned support agent and avatar.
- Showing an optional linked ClickUp delivery.
- Rendering the original ticket body and the chronological engagement timeline.
- Loading and displaying message attachments.
- Marking the open ticket as read and reacting to live ticket updates.
- Sending a reply or, for an open ticket, closing the ticket with an optional resolution.
- Reopening a closed ticket.
- Persisting a visible reply-failure banner until it is dismissed or a later send succeeds.

The component deliberately does not access a query client directly. Mutations are passed through callbacks, which keeps cache ownership and list updates in the parent composition.

## Package And Position In The System

The module is part of the `ticket-center-and-detail` area of the frontend-core component library. It is assembled by the OpenFrame OSS Frontend application through its pinned frontend-core artifact.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Drawer["Ticket Detail Drawer"]
    Drawer --> Timeline["Ticket Timeline Panel"]
    Drawer --> Composer["Ticket Reply Composer"]
    Drawer --> Live["Optional Ticket Live Provider"]
    Drawer --> Engagements["Ticket Engagements Hook"]
    Drawer --> Attachments["Ticket Attachments List"]
```

The drawer is shared by more than one visual host. The host supplies the summary tile and ticket selection behavior, while the drawer supplies the expanded content and actions.

## Public API

### TicketDetailDrawerProps

`TicketDetailDrawerProps` defines the boundary between the drawer and its parent.

| Prop | Type | Purpose |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Ticket data used for status, identity, body, owner, linked delivery, and engagement lookup. |
| `busy` | `boolean` | Disables actions and displays loading state while a mutation is in progress. |
| `supportSystemDown` | `boolean` | Prevents reply and reopen actions when the support backend is unavailable. |
| `onSendMessage` | `(ticket, text, attachments) => Promise<boolean>` | Sends one combined reply containing text and optional attachments. |
| `onClose` | `(ticket, resolution?) => Promise<TicketCloseResult>` | Closes the ticket and optionally submits a resolution note. |
| `onReopen` | `(ticket) => Promise<boolean>` | Reopens a closed ticket. |
| `onActionCollapsed` | `() => void` | Declared as a parent callback for successful status actions. The current implementation does not invoke it directly. |
| `replyError` | `MappedTicketActionError \| null` | Optional persisted reply failure displayed above the composer or reopen control. |
| `onClearReplyError` | `() => void` | Dismisses the persisted reply failure. |

The action callbacks receive a `TicketRef` rather than the entire ticket:

```typescript
export type TicketRef = {
  id: string;
  external_id: string;
};
```

The local `id` is used by the frontend and cache-related coordination, while `external_id` is the identifier recognized by the external support system.

## Rendered Structure

The drawer is a vertical card with a border separating it from the summary tile. Its content is rendered in this order:

1. Assigned-agent row.
2. Optional linked delivery card.
3. Conversation heading and timeline panel.
4. Reply-failure banner, when present.
5. Reply composer for open tickets, or a reopen action for closed tickets.

```mermaid
flowchart TD
    Start["Ticket Detail Drawer"] --> Owner["Assigned Agent Row"]
    Owner --> ClickUp{{"Linked delivery exists?"}}
    ClickUp -->|"Yes"| Delivery["Ticket Linked Delivery Card"]
    ClickUp -->|"No"| Conversation["Conversation Section"]
    Delivery --> Conversation
    Conversation --> Timeline["Ticket Timeline Panel"]
    Timeline --> Failure{{"Reply error exists?"}}
    Failure -->|"Yes"| Banner["Reply Failure Banner"]
    Failure -->|"No"| Status{{"Ticket is closed?"}}
    Banner --> Status
    Status -->|"No"| Reply["Ticket Reply Composer"]
    Status -->|"Yes"| Reopen["Reopen Action"]
```

## Conversation Timeline

`TicketTimelinePanel` combines two sources into one chronological-looking feed:

- The ticket body, which may contain the original description and legacy comments separated by `---`.
- Engagements returned by `useTicketEngagements` for the ticket's external identifier.

The body is split with a bounded separator expression. Bounding the whitespace quantifiers limits pathological backtracking when processing user-provided ticket text.

### Duplicate Original Messages

Some channel-first ticket creation paths store the customer's first message in both the ticket body and the engagement timeline. The panel compares customer engagement bodies with the first body turn and suppresses only that first body turn when the text matches. Later body turns remain indexed so labels and historical ordering remain stable.

### Author And Avatar Resolution

Message attribution follows explicit precedence rules:

- A customer's own engagement uses the current chat identity name and avatar.
- A customer engagement from another sender uses the ticket's mirrored customer name without exposing a second contact's address.
- A support engagement uses the resolved support owner's name and avatar when both are available.
- An unmatched, bot, integration, or system actor is rendered as `Support team`.

The assigned-agent row uses a separate fallback chain: mirrored name, email local-part, then `Unassigned` when no owner can be resolved.

### Attachments

Engagement files are mapped to the shared `TicketAttachment` shape. The mapping:

- Uses the file identifier as the attachment identifier.
- Falls back to `file-<id>` when a file has no name.
- Formats byte sizes as bytes, kilobytes, or megabytes.
- Provides an inline thumbnail only for image MIME types.
- Opens a download URL in a new tab through the chat runtime navigation helper.

## Loading, Empty, And Error States

The panel distinguishes the initial read from background refreshes.

| State | Rendering behavior |
| --- | --- |
| Initial engagement load | Shows a fixed-height conversation skeleton with six message rows. |
| Initial read failed | Shows an alert-style error message and a Retry button. |
| Successful read with no body or engagements | Shows an empty state explaining that a reply can start the thread. |
| Background refetch | Keeps previously loaded content visible and avoids adding a trailing skeleton. |
| Optimistic ticket | Skips engagement lookup until a real external identifier exists. |

The feed uses a fixed responsive height: `60vh` on smaller screens and `420px` from the medium breakpoint upward. This prevents the drawer from resizing as engagements arrive. The conversation remains the only inner scroll surface, avoiding competing page and nested scrolling behavior.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Conversation
    Loading --> ReadError
    Conversation --> BackgroundRefresh
    BackgroundRefresh --> Conversation
    Conversation --> Empty
    Empty --> Conversation
    ReadError --> Loading: Retry
```

## Live Updates And Read State

When an external ticket identifier is available, the panel uses `useOptionalTicketLive` to integrate with the live ticket provider.

On mount, it:

1. Registers the ticket as the currently open ticket.
2. Immediately marks the ticket as read.
3. Allows the provider to suppress unread bumps for the open ticket.

When the engagement count changes, it schedules a debounced `markRead` call using `TICKET_MARK_READ_DEBOUNCE_MS`. On unmount, any pending debounce is flushed before the open-ticket registration is cleared. This ensures a message arriving immediately before drawer closure is still acknowledged.

Live refresh is push-driven through the ticket live provider. The engagement hook is refetched when the provider invalidates the ticket-engagement query; the component does not poll on an interval.

## Scroll Behavior

The timeline uses `useStickToBottom` with an instant initial position and smooth resize behavior. References are attached only after the real content branch renders, not to the loading skeleton. This prevents an initial snap to the skeleton's bottom followed by a second snap when real messages replace it.

New messages are appended to the content column and smoothly brought into view. The page-level ticket-card expansion and the timeline's inner feed remain separate scroll concerns.

## Action Behavior

### Open Tickets

An open ticket renders `TicketReplyComposer`. The composer receives the ticket, busy state, support-system availability, send callback, and close callback. Text and attachments are delivered as one combined reply through `onSendMessage`.

The close flow may include a resolution note. The close result allows the composer to preserve the resolution text when a close attempt fails and to decide whether a retry is appropriate.

### Closed Tickets

A closed ticket renders `ReopenAction`. Reopen is an outlined secondary button, is disabled while busy or while the support system is down, and displays the busy loading state during the mutation.

The current reopen implementation intentionally leaves the drawer mounted after a successful mutation. The ticket status can update optimistically in place, so collapsing immediately could hide the row or create a visual disappearance in filtered ticket lists.

### Reply Failure Banner

A mapped reply error is rendered above the composer or reopen control as a persistent, polite live-region status banner. The transient toast is not the only error surface: the banner keeps the failure visible beside the draft context until the parent clears it or a later send succeeds.

The banner has a uniform dismiss action. Terminal thread-deletion errors can explain that a new ticket is needed, while the composer remains responsible for determining whether retry is valid for a particular error.

## Component Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Ticket Host
    participant Drawer as Ticket Detail Drawer
    participant Hook as Engagement Hook
    participant Live as Ticket Live Provider
    participant Composer as Reply Composer
    participant Support as Support System

    Host->>Drawer: Provide ticket and action callbacks
    Drawer->>Hook: Load engagements by external ID
    Drawer->>Live: Register open ticket and mark read
    Hook-->>Drawer: Return body and engagements
    Live-->>Hook: Invalidate engagement data on stream event
    Hook-->>Drawer: Return refreshed conversation
    Composer->>Drawer: Submit text and attachments
    Drawer->>Support: Invoke parent send callback
    Support-->>Drawer: Return success or mapped failure
    Drawer-->>Host: Parent owns persisted error and ticket updates
```

## Data And State Ownership

The ownership boundary is intentionally split:

| Concern | Owner |
| --- | --- |
| Ticket record and selected ticket | Parent ticket host |
| Query cache and mutation orchestration | Parent hooks or action layer |
| Composer text and attachment bag | `TicketReplyComposer` and drawer composition |
| Close-confirmation interaction | `TicketReplyComposer` |
| Reply-failure persistence | Parent action layer, surfaced through `replyError` |
| Timeline engagement read | `TicketTimelinePanel` through `useTicketEngagements` |
| Open-ticket registration and read receipts | Optional ticket live provider |
| Auto-tail scroll position | `TicketTimelinePanel` |

This design lets the same drawer render under different ticket-summary compositions without duplicating conversation, attachment, read-state, or action presentation logic.

## Accessibility And Resilience

- The initial loading region is labeled `Loading messages`.
- Conversation-load failures use `role="alert"` and provide an explicit Retry button.
- Reply failures use `role="status"` and `aria-live="polite"` so the error is announced without interrupting the user.
- The failure dismiss control has an explicit accessible label.
- Action buttons communicate disabled and loading states.
- Missing owner, missing avatar, missing attachment name, expired image URLs, and unknown support actors have visible fallbacks.

## Operational Notes For Maintainers

- Do not add a second polling loop to the timeline. Live invalidation is the intended refresh mechanism, with the engagement hook's existing fallback behavior retained.
- Preserve the fixed feed height and skeleton-first cold-load behavior. Rendering the ticket body before engagements arrive causes visible reflow.
- Keep hooks unconditional and before early returns. The auto-tail hooks must execute on loading, error, empty, and content paths in the same order.
- Treat the external ticket identifier as optional for optimistic tickets. Fetching engagements before the real identifier exists can associate data with the wrong record.
- Preserve the distinction between a failed initial read and a failed background refresh. Previously loaded content should remain visible during background failures.
- Use the shared attachment and avatar components instead of introducing bespoke file or avatar markup.
- Keep action mutation ownership in the parent. The drawer should invoke callbacks rather than reach into a query client.
- The `onActionCollapsed` prop remains part of the public interface, but this implementation does not call it. Callers should not assume that the drawer collapses after reopen or close unless their surrounding composition implements that behavior separately.

## Related Module Areas

The drawer collaborates with the following module areas in the frontend-core library:

- Ticket center and ticket-row compositions provide the surrounding summary and selection experience.
- Ticket live provider supplies push-driven invalidation and read receipts.
- Ticket engagement hooks provide the conversation data and attachment file shape.
- Ticket reply composer owns reply and close-entry interactions.
- Ticket linked delivery card renders the optional ClickUp delivery relationship.
- Shared chat message, identity, navigation, loading, avatar, button, and attachment components provide the common UI behavior.

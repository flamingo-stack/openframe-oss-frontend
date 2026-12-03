# Tickets Ticket Detail Drawer

The Tickets Ticket Detail Drawer is the expanded, conversation-focused view for one ticket. It is supplied by the OpenFrame Frontend Core library and rendered by the frontend application beneath a ticket summary. The component combines ticket ownership context, linked delivery work, a chronological conversation, attachments, reply actions, close and reopen behavior, live unread-state handling, and persistent reply-error feedback.

The drawer deliberately keeps ticket data and mutations in its parent. It owns presentation state and conversation-view concerns, but it does not reach into a query client or perform ticket mutations by itself.

## Module Source And Ownership

The module is implemented by the `TicketDetailDrawer` component in the `@flamingo-stack/openframe-frontend-core` artifact. The source file is maintained in the OpenFrame OSS Library:

[Ticket Detail Drawer source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-detail-drawer.tsx)

The OpenFrame OSS Frontend application consumes the frontend-core package through the pinned package preview version recorded for the application. Consequently, the drawer's rendering and ticket-specific UI behavior come from the library, while application-level actions, ticket data, and live-ticket coordination are supplied through props and contexts.

## Purpose And Composition

`TicketDetailDrawer` renders the content below a ticket summary tile. Its main responsibilities are:

- Show the assigned support owner, including an avatar or a safe fallback label.
- Show a linked ClickUp delivery card when the ticket has an associated delivery task.
- Render the original ticket body and engagement timeline as one conversation feed.
- Fetch engagement messages only for persisted tickets with a real external identifier.
- Mark the ticket as read when the drawer opens, while debouncing subsequent read receipts.
- Show a reply composer for open tickets.
- Show a reopen action for closed tickets.
- Surface a persistent reply-failure banner above the composer or reopen action.
- Render engagement attachments using the shared attachment-list presentation.

The component can be composed by both a compact ticket-row experience and a board-style ticket-card experience. This keeps the expanded conversation behavior consistent across those surfaces.

## Architecture Overview

```mermaid
flowchart TD
    Parent["Ticket list or board parent"] --> Drawer["TicketDetailDrawer"]
    Drawer --> Owner["AssignedAgentRow"]
    Drawer --> Delivery["TicketLinkedDeliveryCard"]
    Drawer --> Timeline["TicketTimelinePanel"]
    Drawer --> Failure["ReplyFailureBanner"]
    Timeline --> Engagements["useTicketEngagements"]
    Timeline --> Live["Optional ticket live provider"]
    Timeline --> Identity["Chat identity"]
    Timeline --> Attachments["TicketAttachmentsList"]
    Drawer --> Composer["TicketReplyComposer"]
    Drawer --> Reopen["ReopenAction"]
    Composer --> Actions["Parent mutation callbacks"]
    Reopen --> Actions
```

The parent provides the ticket and mutation callbacks. The drawer selects the action surface from the current ticket status. The timeline independently obtains engagement data and uses optional live coordination for read state and stream-driven refreshes.

## Public Components And Types

### `TicketDetailDrawer`

`TicketDetailDrawer` is the primary client component. It accepts an `AnyTicket`, renders the ticket detail surface, and delegates mutations to callbacks supplied by the parent.

### `TicketDetailDrawerProps`

The public props are:

| Prop | Shape | Purpose |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Current ticket data, including status, identifiers, owner, customer, body, attachments, and optional ClickUp information. |
| `busy` | `boolean` | Disables actions and displays loading state while a parent mutation is running. |
| `supportSystemDown` | `boolean` | Prevents reply and reopen actions when the support system is unavailable. |
| `onSendMessage` | `(ticket, text, attachments) => Promise<boolean>` | Sends one combined reply containing text and optional attachments. |
| `onClose` | `(ticket, resolution?) => Promise<boolean>` | Closes the ticket, optionally with a resolution. |
| `onReopen` | `(ticket) => Promise<boolean>` | Reopens a closed ticket. |
| `onActionCollapsed` | `() => void` | Parent callback included in the contract for action-collapse coordination. The shown drawer implementation does not destructure or invoke it. |
| `replyError` | `MappedTicketActionError \| null` | Error state for the most recent ticket reply. |
| `onClearReplyError` | `() => void` | Dismisses the persistent reply-error banner. |

The callbacks receive a `TicketRef` containing both identifiers:

```typescript
export type TicketRef = {
  id: string;
  external_id: string;
};
```

The local `id` supports React-side coordination and cache identity. The `external_id` is the identifier recognized by the external support system.

## Rendering Lifecycle

The drawer first derives whether the ticket is closed by comparing its status, after trimming behavior supplied by the status source, to `CLOSED` in uppercase. It then renders the stable upper sections and chooses one status-dependent action surface.

```mermaid
flowchart TD
    Start["Drawer receives ticket"] --> Owner["Render assigned owner"]
    Owner --> ClickUp{"Linked delivery present?"}
    ClickUp -->|"Yes"| Delivery["Render delivery card"]
    ClickUp -->|"No"| Conversation["Render conversation"]
    Delivery --> Conversation
    Conversation --> Error["Render reply error when present"]
    Error --> Closed{"Ticket status is CLOSED?"}
    Closed -->|"Yes"| Reopen["Render reopen action"]
    Closed -->|"No"| Reply["Render reply composer"]
```

The drawer itself does not fetch ticket details or issue direct mutation requests. The parent remains responsible for updating the ticket after an action succeeds.

## Assigned Owner Presentation

`AssignedAgentRow` displays the support-side owner at the top of the drawer. Its display precedence is:

1. The owner's trimmed name.
2. The local part of the owner's email address.
3. `Unassigned` when no owner can be presented.

When an owner is available, the row uses `SquareAvatar` with the round variant. The avatar component supplies the initials fallback when an image is absent or fails to load. This means deleted or partially synchronized owners do not produce a broken image or misleading empty label.

## Linked Delivery Presentation

The drawer renders `TicketLinkedDeliveryCard` only when `ticket.clickup` is present. Tickets without a linked ClickUp delivery task omit this region entirely. The linked card is responsible for presenting delivery status and linking the user to ClickUp; the drawer only controls whether the card is included.

## Conversation Timeline

### Data Sources

`TicketTimelinePanel` combines two sources:

- `ticket.body`, which supplies the original description and legacy body-embedded turns.
- `useTicketEngagements`, which supplies the current engagement timeline for the persisted ticket.

Optimistic tickets do not yet have a valid external identifier. For those tickets, the engagement query is skipped until the real ticket arrives.

### Body Turn Normalization

Legacy ticket bodies can contain multiple turns separated by a bounded whitespace-aware `---` delimiter. The panel splits those turns, trims them, and removes empty entries. A turn beginning with `[Resolution]` is displayed without that marker.

The first body turn is suppressed when a customer-authored engagement has exactly the same trimmed body. This prevents channel-first ticket creation from displaying the original customer message twice while preserving later body turns and their ordering.

### Engagement Attribution

Every engagement is displayed as a customer-visible reply. The panel resolves display identity using these rules:

- A customer engagement authored by the current viewer uses the live chat identity name and avatar.
- A customer engagement from another sender uses the ticket's mirrored customer name, without exposing a secondary contact's address.
- A support engagement uses the server-resolved owner name and avatar only when both are available.
- Unknown, bot, integration, or unmatched support actors are displayed as `Support team`.

This prevents raw integration or bot names from being presented as a human support representative.

### Attachments

Engagement files are mapped to the shared `TicketAttachment` shape before being passed to `TicketAttachmentsList`.

- Missing file names become `file-<id>`.
- Image MIME types receive an inline thumbnail source.
- File sizes are formatted as bytes, kilobytes, or megabytes.
- A download callback opens a signed URL through `executeNewTabNavigation`.
- The server-generated attachment filename preamble is removed from the message body because the attachment list already presents those files.

## Loading, Empty, And Scroll States

The conversation feed uses a fixed-height frame: `60vh` on smaller layouts and `420px` from the medium breakpoint upward. The feed has its own scroll surface so the page-level drawer expansion does not compete with message scrolling.

The panel has three primary states:

1. **Loading:** A full-height skeleton is displayed until the initial engagement request settles. The original body is not rendered early, preventing the feed from growing as engagements arrive.
2. **Empty:** When both body turns and engagements are absent, an empty state explains that the user can reply to start the thread.
3. **Content:** Body turns and engagement rows are rendered oldest-first in the fixed-height feed.

`useStickToBottom` attaches only to the real content branch. It jumps to the newest message on initial open and smoothly follows newly appended replies. It is intentionally not attached to the skeleton, which avoids a second snap when real content replaces loading rows.

## Live Updates And Read State

The optional ticket-live provider supplies two coordination functions:

- `setOpenTicketId`, which registers the currently open ticket and allows surrounding ticket-list UI to suppress duplicate unread indicators.
- `markRead`, which records that the viewer has seen the conversation.

When the timeline mounts, it registers the external ticket identifier and immediately marks it read. On unmount, it flushes a pending debounced read receipt and clears the open-ticket registration.

When the engagement count changes, a read receipt is scheduled using `TICKET_MARK_READ_DEBOUNCE_MS`. This reduces mutation volume while still marking streamed replies as read. Live engagement refresh is push-driven through the ticket-live provider; the panel does not use an interval-based polling loop.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Drawer as "TicketDetailDrawer"
    participant Live as "Ticket live provider"
    participant Feed as "Engagement query"
    participant Server as "Support system"
    User->>Drawer: Open ticket
    Drawer->>Live: Register open ticket
    Drawer->>Live: Mark ticket read
    Drawer->>Feed: Fetch engagements
    Feed->>Server: Load conversation
    Server-->>Feed: Return engagements
    Feed-->>Drawer: Render complete feed
    Server-->>Live: Publish ticket event
    Live->>Feed: Invalidate engagement data
    Feed-->>Drawer: Append refreshed reply
    Drawer->>Live: Debounced mark read
    User->>Drawer: Close drawer
    Drawer->>Live: Flush pending read and unregister
```

## Reply And Ticket Status Actions

### Open Tickets

Open tickets render `TicketReplyComposer`. The composer receives the full ticket, busy state, support-system availability, and the parent's send and close callbacks. The public send contract treats text and attachments as one combined reply and leaves the actual mutation to the parent.

### Closed Tickets

Closed tickets render `ReopenAction` instead of the composer. The reopen button is an outline, secondary action. It is disabled while busy or while the support system is down, and displays its loading state during the mutation.

The current implementation intentionally keeps the drawer mounted after reopening. This supports optimistic in-place status updates and avoids a disappearance flash when the surrounding list is filtered to closed tickets.

## Reply Failure Handling

When `replyError` is present, `ReplyFailureBanner` renders above the status-dependent action. It uses an accessible `status` region with polite live announcements and provides a dismiss button.

The banner is persistent rather than toast-only. This allows the user to find the failed draft after a transient toast disappears. A successful send is expected to clear the error through the parent action layer; explicit dismissal uses `onClearReplyError`.

The banner is also shown for a closed ticket. This preserves context when a reply attempt races with a ticket closure or when the user needs to understand why a previous reply did not succeed.

## Dependency And Data Flow Summary

```mermaid
flowchart LR
    Ticket["AnyTicket"] --> Body["Ticket body turns"]
    Ticket --> Status["Ticket status"]
    Ticket --> Owner["Assigned owner"]
    Ticket --> ClickUp["ClickUp summary"]
    ExternalId["Ticket external_id"] --> Query["useTicketEngagements"]
    Query --> Engagements["Engagement rows"]
    Engagements --> Attribution["Identity attribution"]
    Attribution --> Messages["ChatMessageRow"]
    Engagements --> Files["Attachment mapping"]
    Files --> AttachmentList["TicketAttachmentsList"]
    Status --> Action["Composer or reopen"]
    Action --> Callbacks["Parent callbacks"]
```

The drawer's most important boundary is ownership: the library component renders and coordinates the detail experience, while the application owns authoritative ticket state, mutation execution, error mapping, and list updates.

## Operational And Maintenance Notes

- Preserve the dual-identifier `TicketRef` contract. The local identifier and external support-system identifier serve different purposes.
- Keep engagement fetching disabled for optimistic tickets until `external_id` exists.
- Avoid rendering partial conversation content before the initial engagement request settles; doing so reintroduces feed-height reflow.
- Keep attachment rendering centralized through `TicketAttachmentsList` rather than recreating file chips in the drawer.
- Treat avatar presence and server-side owner resolution as attribution signals. Do not expose raw bot or integration names as human support identities.
- Keep the feed's fixed height and single-scroll-surface design unless the surrounding interaction model changes deliberately.
- If changing live read behavior, verify both open and close lifecycles, including flushing a pending debounce.
- When changing reply-error copy or error categories, update the parent error mapping rather than duplicating message rules inside the drawer.

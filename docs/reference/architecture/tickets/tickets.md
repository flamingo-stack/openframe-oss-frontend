# Tickets

The Tickets module is the web application's service-desk workspace. It presents tickets as searchable, filterable records and as a status-oriented board, then connects each record to customer context, devices, assignees, tags, notes, attachments, email metadata, notifications, approvals, and client chat.

The module is implemented in the web application under `apps/web/src/app/(app)/tickets`. It uses React components and hooks for presentation and interaction, React Query for server state, GraphQL for ticket and mutation APIs, Relay-backed user data for assignee lookup, and the OpenFrame Frontend Core package for shared chat, table, status, modal, autocomplete, and attachment primitives.

## Module Scope

Tickets supports these workflows:

- Browse active and archived tickets in cursor-paginated tables.
- Browse tickets by lifecycle status in an independently paginated board.
- Search and filter by status, customer, device, assignee, tags, unread client messages, and activity state.
- Create and edit tickets, including tags, assignments, linked incidents, and attachments.
- Assign and unassign technicians.
- Transition, reorder, take over, reopen, and archive tickets.
- Operate the client conversation in AI or direct-chat mode.
- Read and send client-chat messages, resolve tool approvals, and track unread state.
- Display email-to-ticket origin and reply availability when the feature is enabled.
- Add, edit, and delete internal notes.
- Manage tenant-defined ticket statuses and their transition rules.

## Architecture Overview

```mermaid
flowchart LR
    User["Technician"] --> Views["Ticket List, Board, And Detail Views"]
    Views --> Filters["Filters And Status Controls"]
    Views --> Mutations["Ticket Mutations"]
    Views --> Chat["Client Chat Engine"]
    Views --> Related["Customers, Devices, Notes, Attachments, And Email"]
    Filters --> Queries["React Query And Cursor Queries"]
    Mutations --> Service["Ticket Service And GraphQL Hooks"]
    Chat --> ChatTransport["NATS Live Tail And Chat GraphQL"]
    Related --> Service
    Queries --> GraphQL["Chat GraphQL API"]
    Service --> GraphQL
    ChatTransport --> Nats["NATS JetStream"]
    GraphQL --> Backend["Ticket And Dialog Backend"]
    Nats --> Backend
    Core["OpenFrame Frontend Core"] --> Views
    Core --> Chat
```

The module has four cooperating layers:

1. **Presentation** — ticket tables, board controls, detail panels, modals, forms, email rows, notes, and attachment UI.
2. **Feature hooks** — query orchestration, mutation lifecycles, optimistic updates, feature gates, and cache invalidation.
3. **Ticket service and types** — GraphQL documents, request parameters, response normalization, and the `Dialog` view model.
4. **Shared platform services** — the API client, React Query, authentication stores, notification readers, NATS, and components from `@flamingo-stack/openframe-frontend-core`.

## Runtime Data Model

The module uses two related models:

- `Ticket` mirrors the backend ticket shape used by create and edit forms. It includes status definitions, owner, customer, device, assignee, tags, notes, attachments, and linked articles.
- `Dialog` is the normalized model used by list rows, board cards, detail views, and chat. `TicketService.normalizeTicketToDialog` converts a backend ticket node into this model and preserves raw ticket and dialog identifiers.

A `Dialog` carries the ticket's lifecycle status, allowed transitions, AI or direct mode, customer and device references, unread-message count, activity state, pending approval, notes, attachments, and token usage. Statuses are identified by lifecycle status IDs rather than the legacy status enum.

```mermaid
flowchart TD
    TicketNode["GraphQL Ticket Node"] --> Normalizer["normalizeTicketToDialog"]
    Normalizer --> DialogModel["Dialog View Model"]
    DialogModel --> Table["Ticket Tables"]
    DialogModel --> Board["Ticket Board"]
    DialogModel --> Detail["Ticket Detail"]
    DialogModel --> ChatView["Client Chat"]
```

## Ticket List And Table

`useTicketsQuery` reads one cursor page at a time through `useQueryPage`. The query waits for the tenant's status snapshot before sending a request. Active lists send every non-archived status ID when no explicit status filter is selected; archived lists send the archived status ID. This prevents an unresolved status snapshot from accidentally exposing archived tickets.

The list retains the previous page while a new filter, search term, sort, or cursor is loading. It exposes loading, pending, error, retry, cursor pager, and auto-refresh state to `TicketTableBody`.

`getTicketTableColumns` provides columns shared by the fleet-wide list, device tabs, customer tabs, and assignment views:

- **Ticket** — title, ticket number, relative creation time, and unread-message count.
- **Source** — reporting device and customer.
- **Assignee** — assigned technician, deleted-user treatment, or an interactive unassigned state.
- **Status** — lifecycle status tag and optional multi-select filter.
- **Open** — opens the ticket in a new tab; unread count takes this slot in card rows.

`ticketTableColumns` is the data-only layout declaration used by both loading skeletons and loaded tables. The device-scoped table removes the redundant source column and pins assignee and status widths.

```mermaid
flowchart TD
    StatusSnapshot["Status Snapshot"] --> ListParams["Resolved List Parameters"]
    Filters["Search, Status, Customer, Device, Assignee, Tags, Unread"] --> ListParams
    ListParams --> CursorPage["Cursor Page Query"]
    CursorPage --> Previous["Keep Previous Page While Loading"]
    Previous --> TableBody["TicketTableBody"]
    TableBody --> CardRows["Card Layout"]
    TableBody --> GridRows["Grid Layout"]
    TableBody --> Pager["Cursor Pager And Refresh"]
```

## Board And Ordering

The board renders one lane per status definition. Each lane owns an independent infinite query through `BoardColumnSubscriber`, allowing a dynamic number of columns without violating React's rules of hooks. A lane fetches pages of 20 tickets, polls every 15 seconds, exposes a load-more callback, and deduplicates ticket IDs across cursor pages.

Board filters include search, customers, assignees, tags, unread messages, and activity. Activity filters are sent as an OR set to the backend and combined with the other filters. The lane state contains tickets, filtered total, end cursor, more-pages state, and loading-more state.

`board-columns-cache` preserves the last known lane shape in local storage. During the first render it uses the three system statuses as a hydration-safe fallback, then adopts cached tenant lanes after mount. It validates cached fields before use so stale or manually edited storage cannot inject unsupported board-column properties.

### Drag And Drop

`useMoveTicket` coordinates board movement:

1. Cancel active board-column queries.
2. Apply an optimistic move to the source and target lanes.
3. Use a transition when crossing columns without an anchor.
4. Use a reorder mutation when an anchor exists, sending the target lifecycle status ID.
5. Roll back the touched cache entries on failure.
6. Invalidate the affected lanes and ticket detail after settlement.

The optimistic helper updates only lanes touched by the move. This avoids restoring unrelated lanes that may have changed during the mutation. A lane subscriber also deduplicates results because cursor boundaries can shift while tickets are reordered or transitioned.

```mermaid
sequenceDiagram
    participant User as "Technician"
    participant Board as "Tickets Board"
    participant Cache as "React Query Cache"
    participant API as "Ticket GraphQL API"
    User->>Board: Drop ticket in a lane or position
    Board->>Cache: Cancel lane reads and apply optimistic move
    Board->>API: Transition or reorder with status ID
    alt mutation succeeds
        API-->>Board: Ticket updated
        Board->>Cache: Invalidate source and target lanes
    else mutation fails
        API-->>Board: User error or request error
        Board->>Cache: Roll back touched lanes and detail
    end
```

## Status Lifecycle

Status definitions are loaded and ordered by fractional-index position. They contain an ID, name, color, lifecycle kind, system flag, position, and effective stale threshold. System kinds include AI assistance, technician required, resolved, and archived; custom statuses are tenant-defined.

`useTicketStatusesForm` separates system rows from editable custom rows, protects the form from stale refetches while it is dirty, validates names and hex colors, and computes replacement options from transition rules. Saving performs a minimal sequence of creates, updates, and reorders. Deletion requires a replacement status and refreshes both status data and ticket queries because affected tickets are reassigned.

Status changes are routed through `transitionTicket`. Terminal-to-open changes use the reopen flow, while AI-owned tickets use the take-over flow when the technician must select both a destination status and assignee.

## Ticket Creation And Editing

`useCreateTicketForm` supports both create and edit mode:

- Create mode accepts route prefills such as title, customer, device, assignee, description, or incident reference.
- Edit mode fetches a full `Ticket` separately from the `Dialog` detail cache and refetches when opened.
- Form values are populated only after the ticket, status snapshot, assignments, and attachment state are ready.
- Saving an edit transitions status before updating fields, then applies assignment differences, and navigates only after all writes succeed.
- Saving a new ticket creates the ticket, applies linked assignments, and navigates to the new detail route.

The form filters out temporary tag IDs and stages attachment uploads before the ticket write. A failed assignment diff keeps the user on the form so the entered values are not lost.

## Assignment And Technician Selection

`useAssigneeOptions` searches active users on the server with a 300 millisecond debounce. It separately loads selected users so a selected assignee does not lose its label when absent from the current search page. The signed-in user can be moved to the top for self-assignment flows. Deleted users are excluded from new assignments but remain renderable on existing tickets through the user-status map.

`AssigneeFilter` supplies the list-level multi-select filter. `BoardAssigneePicker` is memoized because it appears on every board card and calls `useAssignTicket` for assignment changes. Assignment mutations choose the assign or unassign GraphQL mutation, invalidate ticket and dialog queries, and report errors through toasts.

## Take Over, Reopen, And Direct Chat

### Take Over

The take-over modal combines allowed transitions with assignee options and defaults. `useTakeOverTicket` calls the atomic backend mutation that changes status, assigns the technician, and switches the client dialog to direct mode, creating a dialog when necessary. The operation is invalidated across detail, list, and dialog caches.

### Reopen

The reopen modal reads the ticket detail cache and filters out resolved and archived destinations. It defaults to the requested destination when valid, otherwise to the first technician-required transition. `useReopenTicket` transitions the ticket out of its terminal state and changes assignment only when the selected assignee differs from the original assignment.

### Direct Chat

`useDirectChat` starts a direct client conversation by creating a client dialog when none exists or changing the existing dialog mode. It updates the detail cache immediately after success and records the direct-chat activity event.

## Client Chat And Live Messages

`useTicketClientChat` configures the shared OpenFrame chat engine for a ticket's client dialog. It combines:

- A NATS JetStream live tail for message replay and live delivery.
- Chat GraphQL history, optionally including email and chat attachments.
- `ticketChatStore` for client-side dialog state.
- Message sending through `TicketService`.
- Approval and rejection commands through the ticket service.
- Direct-mode handling and technician-owned message attribution.
- Feature-gated attachment and email fields.

The history reader waits for feature flags before requesting optional attachment fields. This prevents a document containing unavailable backend fields from being rejected and prevents attachment-only messages from disappearing from history.

`TicketNotificationsAutoReader` maintains two read ledgers: per-user ticket notifications and the shared unread client-message counter. It only marks either ledger read when the client chat is visible and the session is attended. It also registers the dialog as an active view so live notification delivery suppresses duplicate alerts while the conversation is on screen.

## Email-To-Ticket

The email side is isolated behind the `email-to-ticket` feature flag. `useTicketEmailSide` reads the optional ticket email document only when the flag is on, then derives:

- Detail rows for the matched requester and email address.
- The support mailbox that created the ticket.
- Chat reply availability based on requester and linked-device state.
- Email reply availability and a precise unavailable reason.

`EmailReplyComposer` keeps its layout stable while the email query is loading and disables sending when no channel can reach the requester. The current email-channel contract exposes the availability state and copy; it does not yet send an email reply from the dashboard.

## Tags, Attachments, Notes, And Related Records

### Tags

`TicketTagFilter` reads tenant ticket tags and feeds them into the shared tag filter bar. `TicketTagsManager` supports creating tags inline, assigning optimistic temporary IDs, reconciling them after persistence, and removing tags through the ticket-tag deletion hook. The current selection is tracked across asynchronous creation callbacks so concurrent tag creation does not discard a newer selection.

### Attachments

`useTempAttachments` stages uploads by requesting a temporary upload URL, uploading through the native-file abstraction, and tracking uploading, uploaded, existing, and error states. Existing attachment deletion is deferred until form save. `useDownloadTicketAttachment` requests a signed download URL and delegates the actual download to the shared file-download hook.

Ticket attachment source metadata is fetched separately when chat attachments are enabled. It distinguishes files added from chat from files uploaded directly to the ticket and labels chat-origin files accordingly.

### Notes

The note hooks use optimistic cache updates. Adds append a local note, edits replace content, and deletes remove the note immediately. Each operation retains the previous detail-cache value for rollback and invalidates the detail query after success.

### Assignments

Ticket creation and editing integrate with the shared assignments subsystem. An incident prefill is sent as `insightId` during creation; other assignment categories are reconciled after the ticket exists through an assignment diff.

## Statistics And Notifications

`useTicketStatistics` queries status-definition counts and derives resolved and total counts. The statistics helpers also aggregate AI assistance, technician required, resolved, and custom-status counts.

Unread client-message counts are carried by ticket rows and cards. They are distinct from per-user notification counts: the former is a shared dialog counter, while the latter feeds the current technician's notification surfaces.

## Query Cache Strategy

The module uses separate cache namespaces for normalized dialog data and full ticket data:

- `dialogs.*` — list pages, board columns, and dialog-facing data.
- `tickets.detail.*` — normalized detail records.
- `tickets.editForm.*` — full ticket records used by the edit form.
- `tickets.statuses.*` and `tickets.statusTransitionRules.*` — lifecycle configuration.
- `tickets.email.*` and `tickets.attachment-sources.*` — optional detail-side queries.
- `tickets.statistics.*` and `tickets.tags.*` — aggregate and option data.

Mutation hooks invalidate the smallest safe scope when possible and invalidate all dialog queries when a change can move a ticket between lists or lanes. The board move helper snapshots only touched lanes, while list reads use cursor-aware invalidation rather than editing rows in place.

```mermaid
flowchart TD
    Detail["Ticket Detail"] --> DetailKey["tickets.detail.id"]
    List["Ticket List"] --> ListKey["dialogs.list.parameters.page"]
    Board["Board Lane"] --> BoardKey["dialogs.boardColumn.status.parameters"]
    Statuses["Status Configuration"] --> StatusKey["tickets.statuses"]
    Mutation["Status, Assignment, Note, Or Move Mutation"] --> Invalidate["Targeted Or Broad Invalidation"]
    Invalidate --> DetailKey
    Invalidate --> ListKey
    Invalidate --> BoardKey
    Invalidate --> StatusKey
```

## Error Handling And Consistency Rules

GraphQL responses pass through `extractGraphQlData`, which distinguishes transport failures, GraphQL errors, missing data, and server error codes such as invalid cursors. Mutation payloads additionally inspect `userErrors` and convert the first error into a normal exception for React Query and toast handling.

Important consistency protections include:

- Status IDs must resolve before active or archived list queries run.
- Cursor pages retain their sort and filter parameters in the query key.
- Board results deduplicate IDs across moving cursor boundaries.
- Optimistic board updates roll back touched lanes on request failure and always refetch the authoritative lanes afterward.
- Edit forms do not save until their post-mount ticket, status, assignment, and attachment data is ready.
- Feature-gated documents do not request optional fields from backends that do not serve them.
- Notification and message read marks require visible chat and active user attention.
- Temporary tags and attachments are never submitted as persisted records.

## External Runtime Dependencies

The Tickets module consumes the published OpenFrame Frontend Core package for shared UI, table, status, chat, attachment, and hook behavior. It also consumes the NATS Rust client indirectly through the application's NATS infrastructure for live chat delivery. The repository's frontend-core dependency is pinned to the package preview version recorded in the repository ecosystem metadata.

The module publishes no separate web package. Its ticket behavior is delivered as part of the OpenFrame OSS Frontend application.

## Maintenance Guidance

When changing ticket lifecycle behavior, update the status snapshot, transition rules, list filtering, board lane queries, optimistic move logic, and detail invalidation together. When adding optional backend fields, isolate the query behind the matching feature flag as done for email-to-ticket and chat attachments. When changing the `Dialog` shape, verify table rows, board cards, notification readers, chat configuration, and query-cache normalization because all of them consume the normalized model.

# Tickets Service Types

The Tickets Service Types module defines the TypeScript contracts for ticket retrieval, ticket-board operations, dialog lifecycle, message exchange, AI context, and approval handling. It is the type boundary for the ticket service implementation: callers construct validated parameter objects, while the service returns typed pages, dialogs, messages, counts, and mutation results.

The module is intentionally contract-focused. It contains no transport implementation, caching, rendering, filtering algorithm, or persistence logic. Its interfaces describe the request and response shapes consumed by the Tickets Service and by ticket, chat, board, and approval features.

## Module Scope

The module is located at:

```text
apps/web/src/app/(app)/tickets/services/ticket-service.types.ts
```

Its contracts fall into five groups:

- **Ticket list contracts**: `TicketsPage`, `FetchTicketsParams`, `FetchTicketsPageParams`, `TicketListSort`, and specialized list queries.
- **Board and workflow contracts**: `ReorderTicketParams` and `TicketStatusTransitionRule`.
- **Dialog and message contracts**: dialog creation, incident dialog creation, message pagination, and message-read operations.
- **AI context contracts**: page, list, entity, attachment, and playbook context sent with a message.
- **Service orchestration**: the `TicketService` interface, which exposes reads and mutations without coupling callers to GraphQL or another transport.

## Architecture Overview

The module sits between feature callers and the concrete ticket-service implementation. List screens, board columns, chat views, and approval workflows depend on these contracts rather than directly depending on request construction details.

```mermaid
flowchart LR
    FeatureCallers["Ticket and chat feature callers"] --> ServiceContract["TicketService contract"]
    ServiceContract --> RequestTypes["Query and mutation parameter types"]
    ServiceContract --> ResponseTypes["Page, dialog, message, and count types"]
    ServiceImplementation["Concrete ticket service"] --> ServiceContract
    ServiceImplementation --> Transport["Backend transport"]
    RequestTypes --> Transport
    Transport --> ResponseTypes
```

The module depends on shared ticket and dialog domain types, cursor-pagination types, chat-protocol playbook types, generated AI provider types, and the dialog-message page type. Those dependencies provide the vocabulary; this module combines that vocabulary into service-level operations.

## Contract Relationships

```mermaid
flowchart TD
    TicketsPage["TicketsPage"] --> DialogRows["Dialog[]"]
    TicketsPage --> CursorInfo["CursorPageInfo"]
    FetchTickets["FetchTicketsParams"] --> TicketsPage
    FetchTicketsPage["FetchTicketsPageParams"] --> TicketsPage
    BoardQuery["FetchBoardColumnByStatusIdParams"] --> TicketsPage
    PendingQuery["FetchPendingApprovalTicketsParams"] --> TicketsPage
    EscalatedQuery["FetchEscalatedTicketsParams"] --> EscalatedResult["Tickets and count"]
    MessagesQuery["FetchMessagesParams"] --> MessagePage["DialogMessagesPage"]
    CreateDialog["CreateDialogParams"] --> DialogId["Raw dialog id"]
    MessageContext["SendMessageContext"] --> SendMessage["sendMessage"]
```

## Ticket List Models

### `TicketsPage`

`TicketsPage` is the common result for ticket and dialog list reads. It contains:

- `dialogs`: the returned `Dialog` rows.
- `pageInfo`: cursor pagination metadata represented by `CursorPageInfo`.
- `filteredCount`: the total count after the server applies the requested scope and filters.

The count belongs to the server result. Consumers should render the rows and count returned by the service rather than deriving a total from the currently loaded array.

### `TicketListSort`

The list sort is deliberately narrow:

- `field` is currently the literal `ticketNumber`.
- `direction` is `ASC` or `DESC`.

The documented default is newest-first when a ticket-number sort is supplied. When `sort` is absent or null, the service preserves board-position ordering. This distinction matters because board columns, pickers, and device or customer tabs may use service-provided position order instead of ticket-number ordering.

### `FetchTicketsParams`

`FetchTicketsParams` is the general ticket-list query contract. It supports:

| Field | Purpose |
| --- | --- |
| `statusIds` | Lifecycle status identifiers. An empty array means no status filter. |
| `search` | Server-side ticket search text. |
| `organizationIds` | Organization scope. |
| `deviceIds` | Machine identifiers, specifically `Ticket.deviceId`, not Relay global identifiers. |
| `requesterIds` | Raw profile identifiers for the person's tickets, subject to the client-identity gate. |
| `assigneeIds` | Raw user identifiers, including `UNASSIGNED`. |
| `tagIds` | Ticket tag identifiers. |
| `unreadOnly` | Enables the unread client-message filter when true. |
| `types` | Ticket types, sent only when non-empty. |
| `sort` | Optional ticket-number sort; null or undefined preserves board order. |
| `cursor` | Cursor for cursor-based retrieval. |
| `limit` | Maximum number of records requested. |

Several fields encode backend compatibility rules. Ticket types are omitted when empty because a backend without ticket-type support rejects that field. The unread flag is only meaningful when true; false and null are treated as no filter by the backend.

### `FetchTicketsPageParams`

`FetchTicketsPageParams` extends the general list query while replacing the single cursor and limit with `page: CursorPagerVariables`. This supports a URL- or UI-driven page request, including forward and backward cursor pagination.

The optional `withType` flag requests each row's ticket type only while the ticket-types capability is enabled. The flag is therefore a compatibility switch, not a client-side transformation option.

### Specialized List Queries

The module defines narrower contracts for views with different server semantics:

- `FetchBoardColumnByStatusIdParams` targets one lifecycle column. It requires `statusId` and supports organization, assignee, tag, unread, activity, cursor, and limit filters. Activity values are combined with OR semantics within the activity filter and AND semantics with the other query fields.
- `FetchPendingApprovalTicketsParams` retrieves a paged set for one status column using `statusId`, cursor, and limit.
- `FetchEscalatedTicketsParams` accepts a read-only set of status identifiers and a limit. The service returns the first matching tickets, newest first, plus a total count.

```mermaid
flowchart TD
    ListRequest["List request"] --> GeneralScope{{"Specialized view?"}}
    GeneralScope -->|"No"| GeneralList["FetchTicketsParams"]
    GeneralScope -->|"Board"| BoardList["FetchBoardColumnByStatusIdParams"]
    GeneralScope -->|"Pending approval"| PendingList["FetchPendingApprovalTicketsParams"]
    GeneralScope -->|"Escalated"| EscalatedList["FetchEscalatedTicketsParams"]
    GeneralList --> ServerFilters["Backend filters, sort, and cursor"]
    BoardList --> ServerFilters
    PendingList --> ServerFilters
    EscalatedList --> ServerFilters
    ServerFilters --> Result["Server result"]
```

## Board Ordering and Status Transitions

### `ReorderTicketParams`

A reorder request identifies:

- `id`: the ticket being moved.
- `afterTicketId`: the ticket after which it should be placed, or null.
- `beforeTicketId`: the ticket before which it should be placed, or null.
- `statusId`: the lifecycle column identifier, when available.

The status identifier should be forwarded even for a same-column move. Its presence selects lifecycle ranking based on status columns rather than the deprecated status-enum ranking. Consumers should not infer this behavior from the visual column alone; they should preserve the field supplied by the board operation.

### `TicketStatusTransitionRule`

A transition rule maps one source status to the allowed destination statuses:

- `from`: the source lifecycle status identifier.
- `to`: the permitted destination status identifiers.

`fetchTicketStatusTransitionRules` returns an array of these rules so the UI or workflow layer can determine valid transitions without embedding a static transition matrix.

## Dialog and Message Contracts

### Dialog Creation

`CreateDialogParams` describes a new AI or client dialog:

- `model` optionally selects an AI provider and model name.
- `agentType` is either `ADMIN` or `CLIENT`.
- `ticketId` optionally associates the dialog with a ticket.
- `insightId` optionally associates an incident-oriented chat with a stored insight.
- `mode` is available for admin callers.
- `intent` is available for admin dialogs in AI mode, allowing the server to open the dialog with its greeting.

`GetOrCreateIncidentDialogParams` is the incident-specific convenience contract. It requires `incidentId` and can reuse the model selection from `CreateDialogParams`.

Both dialog creation methods resolve to the new dialog's raw identifier, allowing subsequent message operations to address the dialog without returning a full dialog object.

### Message Retrieval

`FetchMessagesParams` requires:

- `dialogId`.
- `chatType`.
- An optional cursor.
- A required page limit.

The result is a `DialogMessagesPage`, keeping message pagination separate from ticket-row pagination.

### Message Read State

`markDialogMessagesRead` resets the technicians' shared unread client-message counter for a dialog and resolves to the server-provided count after the reset. The expected successful count is zero, while server `userErrors` are surfaced as a failure by the service implementation.

### Message Sending

`sendMessage` requires a dialog identifier, message content, and chat type. The optional `SendMessageContext` attaches the user's surrounding application context. This keeps message content separate from contextual metadata and lets the service omit empty optional sections.

## AI Message Context

The context model is designed to preserve what the user was viewing and what they explicitly attached when they sent a message.

### Entity References

`MessageContextRef` is the minimal entity reference used by context-item payloads:

- `type`: entity type.
- `id`: entity identifier.

`SendMessageContext` uses this shape for:

- `contextItems`: up to ten explicitly attached entities.
- `currentView`: the entity page currently open.
- `recentViews`: up to five previously opened entities, ordered most-recent first.

### Page and List References

`MessagePageRef` records the page from which an admin message was sent:

- `kind`: a closed `PageKind` union: `HOME`, `LIST`, `ENTITY`, `CHAT_ARCHIVE`, `NEEDS_APPROVAL`, `SETTINGS`, `MEMORY`, or `OTHER`.
- `title`: the visible page name, constrained by the server to 1–120 characters.
- `section`: an optional sub-view, such as a settings tab or archive, constrained to 64 characters.

`MessageListRef` records list-level context:

- `module`: a closed `ListModule` union covering devices, customers, tickets, scripts, schedules, policies, queries, incidents, logs, software, vulnerabilities, knowledge base, cloud tenants, and time entries.
- `filters`: optional field/value groups. The server interprets fields with AND semantics across fields and OR semantics within a field's values.
- `search`: optional list search text.

### Attachments and Playbooks

The context can also carry:

- `windowsMdmProfileXml`, when the message needs a Windows MDM profile payload.
- `attachmentIds`, containing server-side identifiers for ready uploads. The field is sent only when attachments exist.
- `playbook`, containing the `MingoPlaybookInput` that starts an admin playbook. A server that does not support this field rejects the message.

```mermaid
flowchart TD
    Composer["Message composer"] --> Context["SendMessageContext"]
    Context --> Entities["Attached and recently viewed entities"]
    Context --> Page["Current page and section"]
    Context --> List["Current list, filters, and search"]
    Context --> Files["Attachment identifiers"]
    Context --> Playbook["Optional Mingo playbook"]
    Context --> MessageRequest["sendMessage request"]
    MessageRequest --> Agent["AI agent or chat service"]
```

## Ticket Service Interface

`TicketService` is the façade consumed by ticket and chat features. Its methods can be grouped as follows.

### Reads

- `fetchDialogs(params)` retrieves a ticket/dialog page.
- `fetchTicketsPage(params, signal?)` retrieves one cursor-paginated page and accepts an optional `AbortSignal` so a departed page can cancel an in-flight read.
- `fetchBoardColumnByStatusId(params)` retrieves one board column.
- `fetchPendingApprovalTickets(params)` retrieves pending-approval tickets.
- `countPendingApprovalTickets(statusId)` returns the count for one approval status.
- `fetchEscalatedTickets(params)` returns escalated ticket rows and their count.
- `fetchDialog(id)` returns a dialog or null when it is unavailable.
- `fetchMessages(params)` retrieves one dialog-message page.
- `fetchTicketStatusTransitionRules()` retrieves server-defined status transition rules.

### Mutations and Commands

- `transitionTicket(ticketId, toStatusId)` changes a ticket's lifecycle status.
- `reorderTicket(params)` updates board placement.
- `markDialogMessagesRead(dialogId)` resets shared unread state and returns the resulting count.
- `createDialog(params)` creates a dialog and returns its raw id.
- `getOrCreateIncidentDialog(params)` creates or reuses an incident dialog and returns its raw id.
- `updateDialogMode(dialogId, mode)` changes dialog mode.
- `stopDialogGeneration(dialogId, chatType)` stops an active generation and may throw when no reply is running. Stream shutdown is asynchronous.
- `sendMessage(dialogId, content, chatType, context?)` sends a message with optional application context.
- `resolveApprovalRequest(requestId, approve)` approves or rejects a pending request by its raw request id.

## Request Lifecycle

```mermaid
sequenceDiagram
    participant Caller as Feature caller
    participant Service as TicketService
    participant Backend as Backend transport
    Caller->>Service: Build typed request
    Service->>Backend: Send server query or mutation
    Backend-->>Service: Return rows, page info, count, or errors
    Service-->>Caller: Resolve typed result
    Caller->>Service: Optional abort or follow-up mutation
    Service->>Backend: Cancel read or update state
```

For list operations, search, filtering, sorting, and pagination remain server responsibilities. The parameter types carry those values to the backend; they do not authorize callers to load a partial collection and perform equivalent operations in memory.

## Error and Compatibility Boundaries

The type contracts document several important boundaries for implementers and callers:

1. **Status identifiers are runtime data.** Callers resolve lifecycle status identifiers from a status snapshot instead of relying on a local enum fallback.
2. **Capability-dependent fields are conditional.** Ticket types, admin page context, and playbook context must be sent only when the target backend supports them.
3. **Raw identifiers must remain raw.** Device filters use machine ids, and approval resolution uses the raw approval request id.
4. **Optional values have server semantics.** A missing sort preserves board order, an empty status list removes the status filter, and false unread filtering is equivalent to no unread filter.
5. **Mutation failures are service-visible.** Operations such as marking messages read and stopping generation can reject when the backend reports an invalid state or user error.
6. **Cancellation is read-specific.** `fetchTicketsPage` accepts an `AbortSignal` because page navigation can invalidate an in-flight read; other methods do not expose cancellation through this contract.

## Implementation Guidance

When implementing or consuming this module:

- Keep transport details inside the concrete service implementation.
- Preserve the distinction between `fetchDialogs` and `fetchTicketsPage`; the latter models page navigation and cancellation explicitly.
- Pass server filters, sort values, and cursors through unchanged unless the backend contract requires normalization.
- Do not replace `filteredCount` with the length of `dialogs`.
- Treat `statusId` as the canonical board-column identity for transition and reorder operations.
- Enforce the documented limits for context items, recent views, and page titles before sending requests.
- Omit capability-dependent optional fields when the corresponding server feature is disabled.
- Treat `Dialog`, `CursorPageInfo`, `DialogMessagesPage`, `ChatType`, and related domain types as authoritative shared models rather than duplicating them here.

## Summary

Tickets Service Types provides the stable service boundary for the ticket workspace. It unifies cursor-based ticket retrieval, board ordering, lifecycle transitions, dialog creation, paged messages, unread-state management, AI context, attachments, playbooks, and approval decisions behind one typed interface. The contracts preserve backend semantics—especially server-side filtering, capability-gated fields, raw identifiers, and asynchronous chat generation—so feature code can coordinate ticket and chat behavior without embedding transport-specific assumptions.

# Tickets Service

The Tickets Service is the application-facing service layer for ticket lists, ticket details, dialog messages, status management, technician ordering, approval workflows, and Mingo AI chat operations. It lives in `apps/web/src/app/(app)/tickets/services/ticket-service.ts` and presents a stable `TicketService` interface to pages, hooks, chat surfaces, and ticket interaction components.

The service hides GraphQL request construction, cursor pagination, response extraction, user-error handling, and conversion from ticket-shaped API records into the dialog-shaped model consumed by the frontend.

## Responsibilities

The Tickets Service has five related responsibilities:

1. **Ticket retrieval** — Load ticket lists, individual tickets, board columns, escalated tickets, and tickets awaiting approval.
2. **Ticket mutation** — Transition ticket status, reorder tickets, and mark dialog messages as read.
3. **Dialog lifecycle** — Create dialogs, create or reuse incident dialogs, change dialog mode, and stop generation.
4. **Conversation messaging** — Fetch dialog messages and send text or file-backed messages with contextual metadata.
5. **Approval resolution** — Approve or reject Mingo approval requests and notify local approval state after success.

## Architecture Overview

The service is an adapter between frontend callers and several GraphQL query and mutation families. Ticket queries return `TicketNode` records, while the rest of the frontend works primarily with `Dialog` values. The `normalizeTicketToDialog` function is the central boundary that performs that conversion.

```mermaid
flowchart LR
    Callers["Ticket Pages, Hooks, And Chat Surfaces"] --> Service["TicketService"]
    Service --> GraphQL["GraphQL API"]
    Service --> Messages["Dialog Messages Page Helper"]
    Service --> ChatProtocol["Mingo Chat Protocol"]
    Service --> ApprovalState["Approval Decision State"]
    GraphQL --> TicketRecords["Ticket Connections And Payloads"]
    TicketRecords --> Normalize["Ticket To Dialog Normalization"]
    Normalize --> Callers
    ChatProtocol --> DialogOperations["Dialog And Message Operations"]
    DialogOperations --> Callers
```

## Service Contract

The `TicketService` interface defines the public behavior of the module. Implementations must expose ticket reads, message reads, ticket mutations, dialog lifecycle operations, message sending, and approval resolution.

### Ticket Reads

- `fetchDialogs(params)` retrieves a cursor-based ticket list using status, organization, device, requester, assignee, tag, unread, type, search, and sort filters.
- `fetchTicketsPage(params, signal?)` retrieves a forward or backward cursor page. The optional `AbortSignal` allows callers to cancel a page request when a view is abandoned.
- `fetchBoardColumnByStatusId(params)` retrieves tickets for one status column and applies the status ID as a filter.
- `fetchPendingApprovalTickets(params)` retrieves tickets with pending approval requests.
- `countPendingApprovalTickets(statusId)` returns the filtered count for approval badges and related indicators.
- `fetchEscalatedTickets(params)` returns the newest escalated tickets in selected status lanes and their total count.
- `fetchDialog(id)` retrieves one ticket by its raw ticket ID and returns `null` when no ticket exists.
- `fetchMessages(params)` delegates dialog-message pagination to `fetchDialogMessagesPage`.
- `fetchTicketStatusTransitionRules()` returns allowed status transitions as a list of source status IDs and destination status IDs.

### Ticket Mutations

- `transitionTicket(ticketId, toStatusId)` requests a status transition and rejects when the server returns a user error or no ticket payload.
- `reorderTicket(params)` updates a ticket's board position using optional `afterTicketId`, `beforeTicketId`, and `statusId` values.
- `markDialogMessagesRead(dialogId)` resets the shared unread client-message count for a dialog and returns the count reported by the server.

### Dialog And Chat Operations

- `createDialog(params)` creates a new Mingo dialog and returns its raw dialog ID.
- `getOrCreateIncidentDialog(params)` obtains an existing incident dialog or creates one, returning its raw dialog ID.
- `updateDialogMode(dialogId, mode)` changes the dialog's operating mode.
- `stopDialogGeneration(dialogId, chatType)` asks Mingo to stop an active response. The stream winds down asynchronously after the request succeeds.
- `sendMessage(dialogId, content, chatType, context?)` sends a message with optional entity context, page context, list context, playbook data, Windows MDM profile XML, and uploaded attachment IDs.
- `resolveApprovalRequest(requestId, approve, options?)` resolves an approval request and records the decision for local approval surfaces.

## Data Model And Normalization

### Ticket Node

`TicketNode` represents the broad ticket record returned by the GraphQL API. In addition to identity and timestamps, it may contain:

- Ticket number, title, description, creation source, ordering, and lifecycle timestamps.
- Status definition and available status transitions.
- Owner information for client-owned or other ticket types, including machine and user details.
- Device and organization information, including organization imagery.
- Assignee, tags, unread message count, activity state, escalation state, and resolver information.
- Pending approval details, including command metadata and tool execution requests.
- Notes and attachments.
- An embedded dialog with the raw dialog ID, current mode, and token usage.

### Raw IDs And Relay IDs

The service deliberately uses raw identifiers for operational behavior:

- `ticketId` becomes the normalized dialog `id`.
- `dialog.dialogId` becomes the normalized dialog `dialogId`.

These raw IDs are used by routes, cache keys, NATS subjects, notifications, push events, REST integrations, and comparisons with incoming events. The service does not substitute the Relay global `Ticket.id` for those values.

### Normalization Pipeline

`normalizeTicketToDialog` maps the server record into the `Dialog` shape used by ticket and chat UI. It preserves ticket identity, status metadata, owner information, organization and device context, assignment, tags, unread counts, activity state, escalation details, approval data, attachments, dialog token usage, and notes.

Notes are additionally flattened for presentation. The author object is converted into an author name and optional image URL and hash while retaining note identifiers and timestamps.

```mermaid
flowchart TD
    Response["GraphQL Ticket Response"] --> Connection["Ticket Connection"]
    Connection --> Edges["Edges And Nodes"]
    Edges --> Normalize["normalizeTicketToDialog"]
    Normalize --> Identity["Raw Ticket And Dialog IDs"]
    Normalize --> Status["Status And Transition Metadata"]
    Normalize --> Context["Owner, Device, Organization, And Assignment"]
    Normalize --> Activity["Unread, Activity, Escalation, And Approval State"]
    Normalize --> Notes["Flattened Notes And Attachments"]
    Identity --> Dialog["Dialog Model"]
    Status --> Dialog
    Context --> Dialog
    Activity --> Dialog
    Notes --> Dialog
```

### Connection Conversion

The `ticketsPageOf` helper converts a GraphQL connection into `TicketsPage`:

- Each edge node is normalized into a dialog.
- `pageInfo` is passed through when present.
- Missing connection data receives a safe empty-page structure.
- `filteredCount` defaults to zero when absent.

This keeps list consumers independent from GraphQL edge and node mechanics.

## Query And Mutation Flows

### Fetching A Ticket List

`fetchDialogs` builds a GraphQL request using `GET_TICKETS_QUERY`. It converts the caller's filters with `ticketFilterInput`, applies the requested limit and cursor, forwards optional search text, and uses `TICKETS_DEFAULT_SORT` when no sort is provided. The response is extracted and converted with `ticketsPageOf`.

```mermaid
sequenceDiagram
    participant View as Ticket View
    participant Service as Tickets Service
    participant Client as API Client
    participant Api as GraphQL API
    View->>Service: fetchDialogs(filters)
    Service->>Service: Build ticketFilterInput
    Service->>Client: POST GET_TICKETS_QUERY
    Client->>Api: Ticket filters, cursor, search, and sort
    Api-->>Client: Ticket connection
    Client-->>Service: GraphQL response
    Service->>Service: Extract data and normalize nodes
    Service-->>View: TicketsPage
```

### Fetching A Paged View

`fetchTicketsPage` supports both forward and backward cursor pagination. The caller supplies the cursor pager variables as `first`, `after`, `last`, and `before`; the service forwards the pair relevant to the current page. It selects the type-aware query only when `withType` is enabled. The optional abort signal is passed to `apiClient` so a stale page request can be cancelled.

### Loading A Board Column

`fetchBoardColumnByStatusId` reuses the general filter conversion but injects the requested status ID as the only status filter. It returns a regular `TicketsPage`, allowing board columns to share list rendering and pagination behavior with other ticket views.

### Loading Pending Approvals And Escalations

Pending approval reads use dedicated queries. The full pending-approval query returns normalized dialogs and page information, while the count query requests only `filteredCount`. Escalated-ticket retrieval returns a compact object containing normalized tickets and the total count, rather than a complete `TicketsPage`.

### Fetching Messages

`fetchMessages` does not construct a GraphQL request directly. It passes the dialog ID, chat type, cursor, and limit to `fetchDialogMessagesPage`, centralizing message-page behavior in the shared message helper.

## Mutation Error Handling

The service uses two error-handling patterns:

1. **Mingo command errors** — `runCommand` posts a command mutation, extracts the selected payload field, calls `throwOnUserErrors`, and returns the payload. This is used for dialog creation, mode updates, generation stops, message sending, and approval resolution.
2. **Ticket mutation errors** — status transition, reordering, and marking messages read inspect `userErrors` directly. The first server message is thrown as an `Error`. Mutations that require a returned ticket also reject when the payload contains no ticket.

GraphQL transport and extraction behavior is delegated to `apiClient` and `extractGraphQlData`, so callers receive a consistent rejected promise instead of having to inspect raw GraphQL envelopes.

## Ticket Status And Ordering

### Status Transitions

`fetchTicketStatusTransitionRules` converts server rules from nested `{ id }` objects into the simpler `{ from, to }` form expected by the UI. A transition request accepts a raw ticket ID and destination status ID. The service does not locally infer whether a transition is valid; it relies on the server response and exposes the server's first user-facing error.

### Board Reordering

`reorderTicket` sends the ticket ID and neighboring ticket IDs. Either or both neighboring IDs may be absent, and an optional status ID is included when a move also changes columns. The server remains responsible for validating the resulting position.

## Dialog Creation And Mingo Commands

The shared `runCommand` helper standardizes command mutations:

1. Post a GraphQL document to `API_ENDPOINTS.GRAPHQL`.
2. Place the command input under the GraphQL `variables.input` field.
3. Select the requested payload field.
4. Throw on Mingo user errors.
5. Return the typed payload.

Dialog creation and incident-dialog creation additionally verify that the response contains a dialog ID. Missing IDs are treated as invalid responses rather than successful empty results.

## Message Sending

`sendMessage` builds a `MingoSendMessageInput` from the required dialog ID, content, and chat type, then conditionally adds context fields:

- Up to ten entity context items.
- The current entity view.
- Up to five recent entity views.
- The current page and filtered list for admin chats.
- Windows MDM profile XML when provided.
- A playbook when the message starts one.
- Attachment IDs when ready uploads exist.

Messages without attachments use `MINGO_SEND_MESSAGE_MUTATION`. Messages with attachments use `MINGO_SEND_MESSAGE_WITH_FILES_MUTATION` and `CHAT_FILE_REQUEST_TIMEOUT_MS`, because the server may need additional time to read and stage chat files. Attachment IDs are never sent when the list is empty, which preserves compatibility with backends that do not support the optional field.

```mermaid
flowchart TD
    Compose["Composer Provides Content And Context"] --> Attachments{{"Attachments Present?"}}
    Attachments -->|"No"| Plain["Build Standard Message Input"]
    Attachments -->|"Yes"| Files["Add Attachment IDs"]
    Plain --> Standard["Run Standard Send Mutation"]
    Files --> FileMutation["Run File-Aware Mutation With Extended Timeout"]
    Standard --> Errors["Throw Mingo User Errors"]
    FileMutation --> Errors
    Errors --> Stream["Chat Stream Receives The Result"]
```

## Approval Resolution

`resolveApprovalRequest` sends the raw approval request ID and the selected approval decision. When approving, it conditionally includes:

- A rule scope.
- Tool-call input values.
- A typed confirmation, such as a device name for a destructive Windows operation.

The service catches errors to attach `approvalRequestId` to an `Error` when possible, allowing the host chat engine to identify which request failed. After a successful resolution, it calls `noteApprovalDecision`, ensuring approval badges and the Needs Approval surface learn about the settled request regardless of which UI surface initiated the decision.

```mermaid
sequenceDiagram
    participant User as Approval Surface
    participant Service as Tickets Service
    participant Mingo as Mingo GraphQL Command
    participant State as Approval Decision State
    User->>Service: resolveApprovalRequest(requestId, decision, options)
    Service->>Service: Build conditional approval input
    Service->>Mingo: resolveApprovalRequest mutation
    alt Command rejected
        Mingo-->>Service: User error
        Service-->>User: Error with approval request ID
    else Command accepted
        Mingo-->>Service: Success
        Service->>State: noteApprovalDecision(requestId, decision)
        Service-->>User: Success
    end
```

## Filtering And Pagination

The service relies on typed parameter objects rather than exposing GraphQL filter shapes directly. Important filter semantics include:

- `statusIds` represents lifecycle status IDs and may be empty, meaning no status filter is sent.
- `deviceIds` contains machine IDs, not Relay global IDs.
- `requesterIds` contains raw profile IDs and is subject to the backend's client-identity capability gate.
- `assigneeIds` accepts raw user IDs and the special `UNASSIGNED` value.
- `unreadOnly` sends the unread filter only when true.
- `types` is sent only when non-empty to remain compatible with servers that do not support ticket types.
- `sort` falls back to the default ticket sort unless explicitly supplied.

Cursor information is returned unchanged through `TicketsPage.pageInfo`, enabling list and board callers to request subsequent or previous pages without understanding the underlying GraphQL connection.

## Dependencies And Integration Boundaries

The module integrates with the following boundaries:

- **API client** — Performs authenticated GraphQL POST requests and accepts cancellation and timeout options.
- **Ticket query documents** — Provide ticket queries, status mutations, ordering mutations, and approval-related ticket reads.
- **Dialog message pagination** — Provides message-page retrieval for a dialog and chat type.
- **Chat protocol** — Supplies Mingo mutation documents, input types, and user-error handling.
- **Chat component types** — Supplies approval option types.
- **Ticket and dialog types** — Define the normalized frontend models and chat-related enums.
- **Ticket filter utilities** — Translate service parameters into GraphQL ticket filters.
- **Approval decision state** — Receives successful approval outcomes for cross-surface synchronization.

The service does not own rendering, route selection, optimistic board state, message streaming, or attachment upload management. Those concerns remain in their respective ticket, chat, and utility layers; this module coordinates the server-facing operations they need.

## Operational Considerations

- Treat returned IDs as raw ticket and dialog IDs when constructing routes, subscriptions, cache keys, or event comparisons.
- Pass an `AbortSignal` to `fetchTicketsPage` for views that can be replaced while a request is in flight.
- Use `markDialogMessagesRead` rather than locally forcing an unread count; the returned value is authoritative.
- Do not send empty attachment arrays, unsupported optional context fields, or type filters when the relevant capability is disabled.
- Expect `stopDialogGeneration` to return before the response stream has fully wound down.
- Surface mutation errors from rejected promises; the service has already converted GraphQL user errors into actionable exceptions.
- Preserve the extended timeout for file-backed messages because attachment staging can exceed the normal chat request duration.

## Summary

The Tickets Service is the server-facing orchestration point for the frontend ticket experience. It turns typed ticket and chat operations into GraphQL requests, normalizes ticket connections into dialog models, preserves raw identifier semantics, centralizes mutation errors, supports cursor-based list and board workflows, and coordinates Mingo messaging and approval state. Its interface lets ticket and chat surfaces depend on domain operations instead of GraphQL document details or response-shape conversions.

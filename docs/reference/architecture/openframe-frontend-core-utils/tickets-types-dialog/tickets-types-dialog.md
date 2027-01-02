# Tickets Types Dialog

The Tickets Types Dialog module defines the TypeScript contracts used to represent ticket-backed dialogs, their owners, lifecycle state, pagination metadata, ratings, machine associations, and chat token usage. It is a type-only boundary for the tickets area: the module does not render a dialog or perform network requests, but it gives ticket lists, board views, detail views, and GraphQL adapters a shared vocabulary for dialog data.

Source: [`dialog.types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/types/dialog.types.ts)

## Purpose and Scope

The module covers five related concerns:

- **Dialog identity and presentation:** `Dialog` carries identifiers, titles, timestamps, ownership, ticket metadata, lifecycle information, and optional enrichment.
- **Ownership:** `DialogOwner`, `ClientDialogOwner`, and `Machine` distinguish the actor category from the client device associated with a dialog.
- **Lifecycle and activity:** `TicketActivityState`, `TicketActivityFilter`, status fields, transition options, resolution metadata, and activity timestamps support ticket-board behavior.
- **Transport shape:** `DialogEdge`, `CursorPageInfo`, and `DialogConnection` model cursor-based dialog pages.
- **Conversation accounting:** `DialogRating` and `ChatTypeTokenUsage` expose feedback and model-token usage associated with a dialog.

The file also keeps the chat GraphQL ticket type local to the tickets domain through `TICKET_TYPE` and `TicketType`, because the referenced schema is not represented by the repository's shared schema-enum types.

## Architectural Role

Tickets Types Dialog sits between ticket data sources and ticket-facing consumers. GraphQL responses or service adapters construct objects that satisfy these contracts, while board rows, dialog detail surfaces, filters, and reporting views consume the normalized shape.

```mermaid
flowchart LR
    GraphQL["Chat GraphQL and ticket responses"] --> Adapter["Ticket data adapter"]
    Adapter --> DialogContract["Tickets Types Dialog contracts"]
    DialogContract --> Board["Ticket board and list views"]
    DialogContract --> Detail["Dialog and ticket detail views"]
    DialogContract --> Filters["Activity filters and lifecycle controls"]
    DialogContract --> Usage["Ratings and token usage views"]
```

The module depends on the shared `BoardTicketPendingApproval` type from the frontend-core components package. That imported type is embedded in `Dialog.pendingApproval`; the remaining contracts are declared locally so the ticket domain can preserve the exact response shape it needs.

```mermaid
flowchart TD
    SharedCore["Frontend core components"] --> PendingApproval["BoardTicketPendingApproval"]
    PendingApproval --> Dialog["Dialog.pendingApproval"]
    TicketData["Ticket and dialog data"] --> Dialog
    Dialog --> TicketConsumers["Ticket consumers"]
```

## Core Type Model

### Ownership and Machines

`DialogOwner` is the base owner contract. Its `type` property is one of `CLIENT`, `ADMIN`, `EMAIL`, or `SYSTEM`, allowing consumers to identify the origin or responsible party without assuming that every owner is a client device.

`ClientDialogOwner` extends the base contract with a required `machineId` and an optional `Machine` object. `Machine` identifies the device with a stable `id` and `machineId`, and can optionally provide a hostname, a user-defined nickname, and an organization identifier.

The distinction is important for display logic:

- All dialogs expose an owner category.
- Client-owned dialogs additionally identify the client machine.
- Machine presentation can prefer `nickname` over `hostname`, while retaining the stable identifiers for lookups.
- `organizationId` is optional on both the machine and dialog so consumers can handle partially populated responses.

```mermaid
classDiagram
    class DialogOwner {
        +DialogOwnerEnum type
    }
    class ClientDialogOwner {
        +string machineId
        +Machine machine
    }
    class Machine {
        +string id
        +string machineId
        +string hostname
        +string nickname
        +string organizationId
    }
    DialogOwner <|-- ClientDialogOwner
    ClientDialogOwner --> Machine
```

### Dialog Identity and Lifecycle

`Dialog` is the central aggregate. Its required fields are deliberately small: `id`, `title`, `owner`, and `createdAt`. Most ticket-specific and lifecycle fields are optional because the same contract can represent a general dialog read or a dialog fetched through a ticket-oriented query.

Lifecycle-related fields include:

- `statusId`, `statusName`, `statusColor`, and `statusKind` for the current custom-status board state.
- `availableTransitions` for the lifecycle changes currently allowed for the ticket.
- `statusUpdatedAt` for the last status or board movement.
- `resolvedAt` and `resolvedBy` for closure information.
- `aiResolutionSuggestedAt` for the timestamp at which an AI resolution was suggested.
- `currentMode` for the ticket's operating mode, such as `AI` or `DIRECT`.

The contract intentionally keeps `resolvedBy` open as a string because the backend can return values such as `AI_AGENT`, `TECHNICIAN`, or `END_USER`, and the backend representation is not modeled as a closed local enum.

### Ticket Enrichment

When a dialog is fetched as a ticket, optional fields add the data needed by board and detail surfaces:

- Numbering and ordering: `ticketNumber` and `order`.
- Description and origin: `description` and `creationSource`.
- Device context: `deviceId` and `deviceHostname`.
- Organization context: name, identifier, image URL, and image hash.
- Assignment context: assignee identifier, display name, image URL, and image hash.
- Tags: objects containing an identifier, key, and optional color.
- Attachments and notes: ticket-associated records with authorship and timestamps.
- Approval state: the latest pending tool-approval request.
- Ticket classification: `type`, restricted to `INCIDENT` or `SUPPORT_REQUEST`.
- Escalation: `escalatedByUser`, which may be absent or explicitly null.

This optional enrichment lets a list query and a more detailed ticket query share one domain contract without requiring every producer to populate every field.

## Activity and Board Semantics

The module defines two separate activity concepts.

### Live Activity State

`TicketActivityState` has three values:

- `AI_WORKING`: the dialog holds the AI processing lock.
- `AWAITING_EXTERNAL`: the application has messaged the client and is waiting for a client reply.
- `IDLE`: neither active processing nor external waiting applies.

Staleness is intentionally not part of this enum. Consumers derive staleness from `lastActivityAt` and the relevant status definition's `staleAfterMinutes`. This prevents a time-dependent presentation state from being persisted as if it were a server-owned lifecycle state.

### Server Activity Filters

`TicketActivityFilter` has three values:

- `ACTIVE`
- `STALE`
- `AWAITING_EXTERNAL`

These values represent server-side board filtering. The documented semantics are OR within the activity filter list and AND against the other ticket filter parameters. `ACTIVE` and `STALE` are filter concepts and should not be confused with the live `TicketActivityState` union.

### Activity Timestamps and Unread Messages

`lastActivityAt` is the canonical last-conversation activity timestamp. It advances for chat messages, AI actions, and lifecycle transitions. It differs from `statusUpdatedAt`, which tracks only status or board changes.

`unreadMessageCount` is a shared counter for client-chat messages not read by technicians. It drives row-level counts and the board card's “New Message” emphasis. Because the counter is shared, one technician opening the ticket can remove the badge for other technicians as well.

```mermaid
flowchart TD
    Event["Chat message, AI action, or lifecycle transition"] --> LastActivity["Update lastActivityAt"]
    StatusMove["Status or board move"] --> StatusTime["Update statusUpdatedAt"]
    ClientMessage["Unread client message"] --> Unread["Update unreadMessageCount"]
    LastActivity --> Freshness["Compare with staleAfterMinutes"]
    Freshness --> ActiveFilter["Active or stale board presentation"]
    Unread --> Badge["Row count and New Message highlight"]
```

## Pagination Contracts

The module uses cursor-based pagination:

- `CursorPageInfo` reports whether a page has a next or previous page and optionally exposes the start and end cursors.
- `DialogEdge` pairs a cursor with one `Dialog` node.
- `DialogConnection` groups the ordered edges and page information.

Cursors are nullable in page information because an empty connection or a partially populated response may not have a meaningful boundary cursor. The edge cursor itself is required because each returned node must be addressable in the connection's ordering.

```mermaid
flowchart LR
    Request["Dialog page request"] --> Connection["DialogConnection"]
    Connection --> Edges["DialogEdge array"]
    Edges --> Nodes["Dialog nodes"]
    Connection --> PageInfo["CursorPageInfo"]
    PageInfo --> Next["hasNextPage and endCursor"]
    PageInfo --> Previous["hasPreviousPage and startCursor"]
```

## Ratings and Token Usage

`DialogRating` records feedback associated with a dialog. It includes its own identifier, the related `dialogId`, a numeric `rating`, and the creation timestamp. The `Dialog.rating` field is nullable because a dialog may not have received feedback.

`ChatTypeTokenUsage` records token accounting by chat type. Each record includes:

- `chatType`, identifying the conversation or model interaction category.
- `inputTokensSize`, `outputTokensSize`, and `totalTokensSize`.
- `contextSize`, representing the associated context window measurement.

The numeric values are nullable to accommodate incomplete, unavailable, or not-yet-calculated usage. `Dialog.tokenUsage` is also nullable, and may be omitted when the query does not request usage data.

## Data Flow

A typical ticket-board flow uses the contracts as follows:

```mermaid
sequenceDiagram
    participant Source as Ticket data source
    participant Adapter as Ticket adapter
    participant Contract as Dialog contract
    participant Board as Ticket board
    Source->>Adapter: Return ticket and dialog fields
    Adapter->>Contract: Normalize owner, status, activity, and enrichment
    Contract-->>Board: Provide Dialog values
    Board->>Board: Derive stale presentation from lastActivityAt
    Board->>Board: Render unread count and available transitions
    Board->>Adapter: Request next cursor using endCursor
    Adapter-->>Board: Return another DialogConnection page
```

The contract layer does not calculate stale status, fetch pages, mutate lifecycle state, or render badges. Those responsibilities belong to the consuming board, service, or view code. The types document the inputs and outputs that make those responsibilities interoperable.

## Process Flows

### Rendering a Ticket Row

```mermaid
flowchart TD
    RowStart["Receive Dialog"] --> Identity["Read id, title, and ticketNumber"]
    Identity --> Owner["Resolve owner type and machine context"]
    Owner --> Status["Render status fields and available transitions"]
    Status --> Activity["Read activityState and lastActivityAt"]
    Activity --> UnreadCount["Render unreadMessageCount when present"]
    UnreadCount --> Pending["Show pending approval when present"]
    Pending --> RowEnd["Render ticket row"]
```

### Applying Activity Filtering

```mermaid
flowchart TD
    FilterStart["Receive TicketActivityFilter selection"] --> Query["Send server-side activity filter"]
    Query --> Results["Receive Dialog results"]
    Results --> Timestamp["Read lastActivityAt"]
    Timestamp --> Threshold["Apply status staleAfterMinutes"]
    Threshold --> Presentation["Present active, stale, or awaiting external state"]
```

### Advancing Through a Dialog Connection

```mermaid
flowchart TD
    PageStart["Receive DialogConnection"] --> RenderPage["Render edges in order"]
    RenderPage --> HasNext{{"hasNextPage?"}}
    HasNext -->|"No"| Complete["Stop pagination"]
    HasNext -->|"Yes"| Cursor["Use endCursor"]
    Cursor --> Fetch["Request the next page"]
    Fetch --> PageStart
```

## Contract Invariants and Usage Guidance

- Treat `Dialog.id` as the dialog identity and `dialogId` as optional ticket-specific enrichment; do not assume both are present in every response.
- Treat `owner.type` as the common discriminator. Access `machineId` and `machine` only after handling the possibility of a non-client owner.
- Prefer `nickname` for user-facing machine labels when it is present, with `hostname` as a fallback.
- Do not use `statusUpdatedAt` as a proxy for conversational activity. Use `lastActivityAt` for freshness and `statusUpdatedAt` for board-status history.
- Keep `TicketActivityState` and `TicketActivityFilter` separate. One describes current live state, while the other describes server-side query criteria.
- Handle nullable and optional values defensively, especially ratings, token usage, cursors, assignment information, organization imagery, and approval state.
- Treat `availableTransitions` as the server-provided set of allowed lifecycle changes rather than deriving transitions solely from the current status.
- Preserve the open-string behavior of `resolvedBy`; unknown backend values should not break rendering.
- Use cursor metadata for pagination rather than array length or ticket numbering.
- Keep ticket-specific fields optional when constructing dialogs from general dialog queries.

## Error and Partial-Data Considerations

The interfaces model response shape, not error handling. Consumers should therefore account for:

- Empty connections with no edges.
- Missing page boundary cursors.
- Dialogs returned without ticket enrichment.
- Client owners whose machine object was not included in the response.
- Null resolution, rating, token usage, or escalation values.
- Status records that have a name but lack optional presentation metadata.
- Attachments or notes that are absent because the query did not request them.

This approach allows the same contracts to support lightweight board queries and richer detail queries without fabricating defaults at the type boundary.

## Maintenance Notes

The module is a stable domain contract rather than a UI implementation. Changes should be evaluated against every producer and consumer of dialog-shaped data, especially:

1. GraphQL adapters and ticket services that populate `Dialog`.
2. Board rows and cards that use status, activity, unread-message, and approval fields.
3. Detail views that use attachments, notes, assignments, and organization context.
4. Pagination code that relies on `DialogConnection` and cursor boundaries.
5. Analytics or billing surfaces that consume ratings and token usage.

When adding a field, document whether it is general dialog data or ticket-only enrichment, whether it may be null versus omitted, and which timestamp or server-owned state is authoritative. When changing a union or discriminator, update the corresponding backend contract and all display branches together.

# Tickets Utils

The Tickets Utils module provides the shared contracts and pure client-side helpers used by the ticket workspace. It sits between ticket-facing UI, React Query state, GraphQL transport, ticket services, and the dialog and ticket domain types.

Its responsibilities are deliberately narrow:

- Resolve the customer-facing Fae assistant identity and apply its avatar only to assistant-authored messages.
- Normalize GraphQL transport and field-level responses into predictable data or enriched errors.
- Define stable React Query keys for ticket lists, board columns, ticket details, related resources, and statistics.
- Translate UI ticket filters into the backend `TicketFilterInput` shape.
- Apply and roll back drag-and-drop ticket moves without waiting for the server response.
- Aggregate status-definition statistics into lifecycle-oriented counts for ticket dashboards.

The module is utility-oriented rather than a rendering layer. Components and hooks consume these contracts, while ticket services remain responsible for network operations.

## Architecture Overview

```mermaid
flowchart LR
    UI["Ticket UI and hooks"] --> Keys["Query key builders"]
    UI --> Filters["Ticket filter mapper"]
    UI --> Board["Optimistic board helpers"]
    UI --> Stats["Ticket statistics helpers"]
    UI --> Assistant["Client chat assistant helpers"]
    Services["Ticket services"] --> GraphQL["GraphQL response helpers"]
    UI --> GraphQL
    Keys --> Cache["React Query cache"]
    Board --> Cache
    Filters --> Services
    GraphQL --> UI
    Assistant --> Chat["Chat protocol messages"]
    Stats --> UI
    Domain["Dialog, ticket, and service types"] --> Board
    Domain --> Keys
```

The principal integration boundary is the React Query cache. Query keys identify the scope of cached data, filter mapping determines the server request, and optimistic board helpers update only the affected cache entries. GraphQL helpers normalize both transport failures and partial GraphQL responses before data reaches the UI.

## Component Groups

### Assistant Identity

`client-chat-assistant.ts` defines the `ClientChatAssistant` contract and three operations:

- `clientChatAssistant` selects the customer-specific assistant view first and falls back to the tenant-wide view. It trims a configured assistant name, falls back to Fae's configured name when no usable name exists, and resolves the avatar into a full image URL.
- `assistantAuthor` converts the resolved identity into a chat-protocol author. It marks the author as the Fae assistant and omits the avatar field when no avatar is configured.
- `withAssistantAvatar` decorates assistant messages that lack an avatar. It does not overwrite an existing avatar and does not assign the assistant avatar to user or administrator turns.

This preserves a consistent name and face for the end user's client view while preventing assistant branding from leaking into human-authored messages.

```mermaid
flowchart TD
    Views["Customer and tenant assistant views"] --> Select["Select customer view or tenant view"]
    Select --> Identity["Resolve name and full avatar URL"]
    Identity --> Author["Build Fae message author"]
    Identity --> Decorate["Decorate assistant messages without an avatar"]
    Decorate --> Preserve["Preserve user, admin, and already-attributed messages"]
```

### GraphQL Response Handling

`graphql.ts` provides the `GraphQlResponse` response envelope and the internal HTTP response contract used by the extraction helpers.

`extractGraphQlData` follows this decision order:

1. If the HTTP response is unsuccessful, it throws an error containing the response status and, when present, the GraphQL error code, field, or permission metadata.
2. If GraphQL returned errors, it asks the access layer to name refused permissions and throws the first enriched GraphQL error.
3. If no data is present, it throws a missing-data error.
4. Otherwise, it returns the complete typed payload.

`extractGraphQlField` supports responses that contain usable data beside an error. When the requested field is present, it returns that field and still lets the access layer process permission metadata. When the field is absent or null, it falls back to `extractGraphQlData`, ensuring the failure is not silently treated as valid data.

The error enrichment preserves:

- The server error code, including cursor-related failures.
- The refused field, when the server identifies one.
- The required permission, when the server identifies one.
- The HTTP status for transport-level failures.

This distinction lets paginated consumers identify stale cursors separately from retryable service failures and invalid arguments.

### Query Cache Keys

`query-keys.ts` defines two key families:

- `dialogsQueryKeys` for ticket/dialog list queries and board columns.
- `ticketsQueryKeys` for ticket details and related resources.

Dialog list keys include archived state, search, status, organization, device, requester, assignee, tag, unread, type, sort, and page-size dimensions. Defaults are normalized so equivalent UI state maps to the same cache key. The `withType` dimension is explicit because a response without ticket type must not satisfy a consumer that renders ticket types.

Board columns are keyed by status ID and their board-specific search and filter dimensions. `invalidateBoardColumns` uses a predicate to invalidate every filter variant for the touched status lanes without invalidating unrelated lanes.

Ticket keys separate the dialog detail cache from the full edit-form ticket cache. Related keys cover tags, email, requester information, attachment sources, external references, row requesters, requester open tickets, statistics, resolved counts, status transitions, transition rules, and status definitions.

`invalidateAllDialogs` invalidates the complete dialog key family and is appropriate when a mutation may affect multiple list shapes.

```mermaid
flowchart TD
    DialogRoot["dialogs"] --> DialogLists["list parameters"]
    DialogRoot --> BoardRoot["boardColumn"]
    BoardRoot --> Status["status ID"]
    Status --> BoardFilters["board filters"]
    TicketRoot["tickets"] --> Detail["detail by ticket ID"]
    Detail --> Related["email, requester, attachments, external reference"]
    TicketRoot --> Collections["tags, statistics, statuses, transitions"]
```

### Filter Translation

`ticket-filter-input.ts` defines `TicketFilterParams`, the `UNASSIGNED` sentinel, and `ticketFilterInput`.

The mapper emits only narrowing filters. Empty arrays and false values are omitted so the request does not send unsupported or semantically empty keys. Assignee filtering has special behavior:

- Real assignee IDs are emitted as `assigneeIds`.
- The `UNASSIGNED` sentinel is not sent as an ID.
- When the sentinel is selected, `unassigned: true` is emitted.
- Real assignee IDs and unassigned tickets can therefore be requested together.

The unread UI filter becomes the backend `hasUnreadNotifications` field. Activity and ticket-type filters are passed through only when non-empty. The same mapping is intended for filtered ticket lists and the Archive Resolved flow, keeping archive selection aligned with the visible lane.

### Optimistic Board Moves

`optimistic-board.ts` models drag-and-drop moves with `OptimisticMoveInput` and captures affected cache state in `OptimisticMoveSnapshot`.

`applyOptimisticMove` performs the following work:

1. Reads all cached board-column queries.
2. Captures only source and target status lanes, plus the ticket detail cache.
3. Finds the ticket in a cached page or falls back to the detail cache.
4. Updates the detail cache with the target status when detail data exists.
5. Removes the ticket from its source lane and inserts it into the target lane.
6. For same-column moves, removes and reinserts the ticket using the supplied neighboring ticket IDs.
7. Adjusts `filteredCount` while preserving immutable page and query data structures.
8. Falls back to the beginning of the first page when neighboring IDs are not found.

`rollbackOptimisticMove` restores only the captured entries. Untouched lanes are intentionally not restored because each lane may poll independently after the optimistic update.

The helper recognizes board keys structurally: a key must begin with `dialogs`, contain `boardColumn`, and carry the status ID in the expected position. This allows all filter variants of a lane to be updated while avoiding unrelated dialog queries.

```mermaid
sequenceDiagram
    participant User as "Ticket board"
    participant Cache as "React Query cache"
    participant Mutation as "Move mutation"
    participant Server as "Ticket service"

    User->>Mutation: Move ticket with source, target, and neighbors
    Mutation->>Cache: Snapshot affected lanes and detail
    Mutation->>Cache: Remove from source and insert into target
    Cache-->>User: Render optimistic board
    Mutation->>Server: Persist move
    alt server accepts move
        Server-->>Mutation: Success
        Mutation->>Cache: Invalidate touched lanes
    else server rejects move
        Server-->>Mutation: Error
        Mutation->>Cache: Restore snapshot
        Cache-->>User: Render previous board state
    end
```

### Ticket Statistics

`ticket-statistics.ts` defines the status-definition count contracts and lifecycle aggregation helpers.

`TICKET_STATUS_KIND` mirrors the backend lifecycle kinds: AI assistance, technician required, resolved, archived, and custom. The module exposes two levels of aggregation:

- `kindColorFromStatistics` retrieves the first color associated with a requested status kind.
- `resolvedCountFromStatistics` totals resolved statuses.
- `totalCountFromStatistics` totals all status-definition counts.
- `kindCountsFromStatistics` returns dashboard-oriented counts for AI assistance, technician required, resolved, and all custom statuses as `otherStatuses`.

Undefined statistics are handled as empty statistics. Custom statuses are deliberately combined, allowing the dashboard to remain stable as tenants add custom lifecycle states.

## Data Flow

A typical filtered board request combines the filter mapper, query-key builder, ticket service, GraphQL response handling, and cache updates.

```mermaid
flowchart LR
    Controls["Filter controls"] --> Params["TicketFilterParams"]
    Params --> Input["TicketFilterInput"]
    Params --> Key["Dialogs query key"]
    Input --> Request["Ticket service request"]
    Key --> Query["React Query operation"]
    Request --> Response["GraphQL HTTP response"]
    Response --> Extract["extractGraphQlData or extractGraphQlField"]
    Extract --> Page["Tickets page or statistics"]
    Page --> Cache["React Query cache"]
    Cache --> Board["Ticket list or board"]
```

## Invariants and Edge Cases

- Customer assistant configuration takes precedence over tenant configuration; an empty customer assistant name still falls back to the configured Fae name.
- Assistant avatars are additive only. Existing message avatars and human authors are preserved.
- GraphQL data beside an error is usable only when the requested field is present. Missing fields still raise the enriched error path.
- Query keys include every dimension that changes response meaning, including page size, sort, ticket type availability, and board filters.
- Optimistic moves update only source and target status lanes and restore only those captured lanes.
- A ticket that cannot be found in board pages can still be moved optimistically when its detail cache contains a dialog.
- An empty board cache cannot receive an insertion because there is no page whose pagination metadata can be preserved.
- Unassigned is a UI filter sentinel, not a backend assignee ID.
- Missing statistics produce zero counts, and custom statuses are grouped into `otherStatuses`.

## Ownership Boundaries

Tickets Utils does not own ticket fetching, mutation orchestration, rendering, or server-side status transitions. Those concerns belong to the ticket services, hooks, components, and domain types that consume these utilities. The module owns the normalization rules that make those layers agree on cache identity, filter shape, error semantics, optimistic state, assistant attribution, and statistics presentation.

## Source Files

The module is implemented in the following files:

- `apps/web/src/app/(app)/tickets/utils/client-chat-assistant.ts`
- `apps/web/src/app/(app)/tickets/utils/graphql.ts`
- `apps/web/src/app/(app)/tickets/utils/optimistic-board.ts`
- `apps/web/src/app/(app)/tickets/utils/query-keys.ts`
- `apps/web/src/app/(app)/tickets/utils/ticket-filter-input.ts`
- `apps/web/src/app/(app)/tickets/utils/ticket-statistics.ts`

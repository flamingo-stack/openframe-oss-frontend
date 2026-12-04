# Assignments

The Assignments module provides the shared client-side model and UI for associating tickets, knowledge-base articles, and incidents with organizations, devices, tickets, and knowledge-base articles. It supports both sides of the assignment lifecycle:

- Reading assigned targets for an item.
- Searching for assignable targets.
- Rendering assigned targets in type-specific tables.
- Computing and applying assignment changes.
- Preserving server-side assignment state when a form has only loaded a bounded subset of the data.

The module is implemented under `apps/web/src/components/assignments` and is used by the web application’s item forms and detail views.

## Architecture Overview

Assignments separates transport, normalization, state management, presentation, and mutation responsibilities. GraphQL responses are intentionally transformed into the row shapes already used by the Customers, Devices, Knowledge Base, and Tickets areas rather than introducing parallel display models.

```mermaid
flowchart TD
    Host["Item Form or Detail View"] --> View["Assigned Items View"]
    View --> Read["useAssignedItems"]
    Read --> GraphQL["GraphQL Transport"]
    GraphQL --> Api["API Client /api/graphql"]
    Read --> Normalize["Target Normalization"]
    Normalize --> CustomerRows["Customer Rows"]
    Normalize --> DeviceRows["Device Rows"]
    Normalize --> ArticleRows["Article Rows"]
    Normalize --> TicketRows["Ticket Rows"]
    View --> Tables["Assigned Target Tables"]
    Tables --> CustomerRows
    Tables --> DeviceRows
    Tables --> ArticleRows
    Tables --> TicketRows
    Host --> Diff["useApplyAssignmentsDiff"]
    Diff --> Mutation["assignItem / unassignItem"]
    Mutation --> Api
    Diff --> Invalidate["Invalidate Assigned Items Queries"]
    Invalidate --> Read
```

## Assignment Model

An assignment has an owning item and a target. The owning item is represented by `AssignmentItemType` and can be a ticket, knowledge-base article, or incident. Server-managed targets are represented by `ServerAssignmentTargetType`:

- `ORGANIZATION` represents a customer.
- `DEVICE` represents a managed device.
- `TICKET` represents a ticket.
- `KNOWLEDGE_ARTICLE` represents a knowledge-base article.

The client also recognizes `INSIGHT` as an `AssignmentTargetType`. It is a display-only target for ticket forms: the ticket-to-incident relationship is represented by the ticket’s `insightId` rather than by the generic `assignItem` mutation. This distinction is maintained by `ASSIGNMENT_TARGET_TYPES` and `ALL_ASSIGNMENT_TARGET_TYPES` in `types.ts`.

Each assignment reference has an identifier and a display label:

```typescript
interface AssignmentRef {
  id: string;
  label: string;
}
```

Identifiers are normalized to Relay global IDs at API boundaries. Ticket rows are converted back to the raw ticket identifier expected by ticket-page routes when they are prepared for display.

## Reading Assigned Items

`useAssignedItems` performs one query per server target type. The queries run through `useQueries`, use a shared `assignments / assigned-items` query-key prefix, and use a safety cap of 100 results per target kind. The cap is a request bound, not a pagination limit exposed by the UI.

The hook returns a combined result containing:

- `value`, the assignment references grouped by target type.
- Normalized customer, device, article, and ticket arrays for the corresponding table implementations.
- `loadingTypes`, so a table can show loading rows independently for each target kind.
- `isReady`, which remains false while a query is pending, paused, or failed and therefore prevents a form from treating an unanswered read as an empty assignment set.
- `isOffline`, `failedTypes`, and `loadFailed`, which distinguish connection or request failures from a confirmed empty result.
- `retry`, which retries failed reads.

The query selects a union of organization, machine, knowledge-base item, and ticket fields. Because several union members use overlapping field names with incompatible types, machine, article, and ticket fields are aliased in GraphQL and restored by `unaliasFields` before they are passed to existing row mappers.

```mermaid
sequenceDiagram
    participant View as Assigned Items View
    participant Hook as useAssignedItems
    participant Query as React Query
    participant Api as GraphQL API
    participant Mapper as Target Normalizers

    View->>Hook: Read item assignments
    Hook->>Query: Start four target-type queries
    Query->>Api: assignedItems for each target type
    Api-->>Query: Relay edges and union targets
    Query->>Mapper: Normalize target fields
    Mapper-->>Hook: References and display rows
    Hook-->>View: Combined loading, error, and row state
```

### Target Normalization

The read hook bridges raw GraphQL targets into existing application models:

- Organizations are passed through `mapOrganizationNode` to produce `Customer` values.
- Machines are converted into `DeviceRowFields` and then passed through `rowFieldsToDevice`. Device labels use the shared `getDeviceName` behavior, with the server-stamped display name as fallback.
- Knowledge-base items are converted into the smaller `AssignedArticle` shape required by the assigned-article table.
- Tickets are converted into `Dialog` values. A global ticket ID is decoded only when its decoded typename is `Ticket`, avoiding accidental decoding of raw identifiers that happen to be valid Base64.

This reuse keeps assignment rows consistent with the full Customers, Devices, Knowledge Base, and Tickets views.

## Assigned Items Presentation

`AssignedItemsView` obtains the read result and delegates rendering to `AssignedItemsContent`. A loading scope can suppress the nested query when a parent already controls loading. The content component determines which target kinds are active from the returned assignment references.

The presentation rules are:

1. While no query has answered, render the owning item’s typical target kind without showing an unnecessary tab bar.
2. When one target kind has assignments, render one table directly.
3. When multiple target kinds have assignments, render a tab for each active kind.
4. When all reads succeed and no assignments exist, render no section.
5. When a read fails or is paused, retain the section and show a retryable load error instead of claiming that there are no assignments.

The typical target mapping is:

| Owning item | Typical target |
| --- | --- |
| Incident | Ticket |
| Ticket | Device |
| Knowledge-base article | Organization |

`TARGET_CONFIG` supplies the display labels and icons for target rows, menus, and tabs. It also records whether a target is pickable. Incidents are intentionally not pickable through the generic assignment picker.

## Assigned Target Tables

Each table owns its local search state and applies a 300 millisecond debounce before filtering. The table receives normalized rows from `useAssignedItems`, so it does not issue a second read for the displayed data.

### Customers

`CustomersAssignedTable` reuses the customer search input and customer table body. It filters by customer name or contact email and displays a one-line empty state when no customer matches or no customer is assigned.

### Devices

`DevicesAssignedTable` reuses the shared device table body and `matchesDeviceName`. It filters by device name or organization, supports card and grid layouts, and applies the assigned-device grid settings when the grid feature is active. While the table-layout flag is being read, it remains in a loading state rather than swapping layouts after rows appear.

### Tickets

`TicketsAssignedTable` reuses the ticket table body. It filters by ticket title or organization name and obtains the shared grid-table configuration for the `assignments-tickets` table. Ticket rows retain their natural height because the assignment panel is a section within a longer page.

### Knowledge-Base Articles

`AssignedItemsContent` renders `KnowledgeBaseAssignedTable` for knowledge-base targets. The table is supplied with the normalized `AssignedArticle` values created by `toAssignedArticle`. Its implementation is outside the provided Assignments core components, so the Assignments module treats it as the presentation boundary for article rows.

## Searching for Assignment Targets

`useAssignmentSearch` provides picker options for assignment forms. It keeps search documents deliberately lean because pickers need labels and identifiers rather than complete list-row payloads.

- Customers use the `organizations` GraphQL search with a page size of 20.
- Devices use a small `devices` GraphQL query and the shared `getDeviceName` label logic.
- Tickets use `ticketService.fetchDialogs` with a page size of 20 and restrict results to non-archived ticket status identifiers from the shared ticket-status snapshot.
- Knowledge-base articles load the article tree once and apply the debounced text filter locally.
- Disabled search mode makes no request, which supports read-only assignment rows.

Server-backed searches use a 300 millisecond debounce and a 30 second stale time. Ticket searching waits for the status snapshot because the ticket API accepts status IDs rather than the application’s archived-status enum.

```mermaid
flowchart LR
    Picker["Assignment Picker"] --> Search["useAssignmentSearch"]
    Search --> Kind{"Target kind"}
    Kind -->|"Customer"| Organizations["organizations query"]
    Kind -->|"Device"| Devices["devices query"]
    Kind -->|"Ticket"| Statuses["Ticket status snapshot"]
    Statuses --> Tickets["ticketService.fetchDialogs"]
    Kind -->|"Knowledge Article"| ArticleTree["knowledgeBaseArticleTree"]
    Organizations --> Options["Assignment Search Options"]
    Devices --> Options
    Tickets --> Options
    ArticleTree --> Options
```

## Applying Assignment Changes

`useApplyAssignmentsDiff` accepts the item identifier and type, the previously stored assignments, and the form’s next assignment value. For every server target type it computes set differences:

- IDs present in `next` but not in `prev` produce `assignItem` mutations.
- IDs present in `prev` but not in `next` produce `unassignItem` mutations.
- Unchanged IDs produce no request.

All added and removed operations are issued concurrently with `Promise.all`. The item and target IDs are normalized to global IDs before mutation. On success, the shared assigned-items query prefix is invalidated so all assignment panels can refresh. On failure, the hook reports the error through the application toast and preserves the rejected mutation for the calling form to await.

```mermaid
flowchart TD
    Before["Previous Assignments"] --> Compare["Compare IDs by target kind"]
    After["Next Assignments"] --> Compare
    Compare --> Added["New IDs"]
    Compare --> Removed["Removed IDs"]
    Added --> Assign["assignItem"]
    Removed --> Unassign["unassignItem"]
    Assign --> Refresh["Invalidate assigned-items queries"]
    Unassign --> Refresh
    Refresh --> Panel["Refresh assignment panels"]
```

## Form Payload Preservation

`assignedTargetIds` converts an assignment value into the optional `assignedOrganizationIds`, `assignedDeviceIds`, `assignedTicketIds`, and `assignedKnowledgeArticleIds` fields accepted by whole-assignment create and update inputs.

Only changed target kinds are included in the returned object. This is important because the assignment read is capped and a form may have loaded only part of a large assignment set. Leaving an unchanged kind out allows the server to preserve the complete stored list rather than overwriting it with a partial client-side list. Every emitted identifier is normalized to a global ID.

This helper is separate from the mutation-diff path:

- Use `assignedTargetIds` when a form submits a whole-item input.
- Use `useApplyAssignmentsDiff` when the form explicitly applies individual additions and removals.

## GraphQL Transport and Error Handling

`postGraphQl` is the module’s narrow transport adapter. It sends queries and variables through `apiClient` to `/api/graphql`, then validates three failure conditions:

1. The HTTP response is not successful.
2. The GraphQL envelope contains one or more errors.
3. The envelope has no data.

The first GraphQL error message is surfaced as an `Error`, allowing query state and mutation toast handling to use the same failure path.

## Cache and Consistency Rules

Assignments use two query-key families:

- `['assignments', 'assigned-items', itemType, itemId, targetType]` for assigned-item reads.
- `['assignments', 'search', targetType, search, ...]` for picker searches.

The exported `ASSIGNED_ITEMS_QUERY_KEY` is the invalidation boundary for assignment writes. A successful assignment mutation invalidates every assigned-items query, while the 30 second stale time avoids unnecessary repeated reads during normal navigation.

The module deliberately distinguishes these states:

- Empty: a successful read returned no references.
- Loading: a target kind has not answered yet.
- Offline or failed: a target kind cannot currently establish an answer.
- Ready: every enabled target-kind query has answered successfully.

That distinction prevents a paused or failed query from being interpreted as an empty list that could delete existing assignments during a later save.

## Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `types.ts` | Defines item types, server target types, display-only target types, references, and target-type lists. |
| `graphql.ts` | Posts GraphQL documents and validates HTTP and GraphQL envelopes. |
| `use-assigned-items.ts` | Reads all server target kinds, normalizes union targets, combines query state, and exposes retry behavior. |
| `use-assignment-search.ts` | Provides debounced picker options for customers, devices, tickets, and knowledge-base articles. |
| `apply-assignments-diff.ts` | Computes additions and removals, sends mutations, reports errors, and invalidates reads. |
| `assigned-target-ids.ts` | Builds safe whole-assignment input fields while preserving untouched server-side lists. |
| `assigned-items-view.tsx` | Chooses loading, empty, error, single-table, or tabbed presentation. |
| `target-config.ts` | Defines labels, icons, and picker capability for target kinds. |
| `customers-assigned-table.tsx` | Filters and renders assigned customers. |
| `devices-assigned-table.tsx` | Filters and renders assigned devices with feature-gated layouts. |
| `tickets-assigned-table.tsx` | Filters and renders assigned tickets with feature-gated layouts. |

## Source Files

The implementation is available in the repository at these verified paths:

- [`apply-assignments-diff.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/apply-assignments-diff.ts)
- [`assigned-items-view.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/assigned-items-view.tsx)
- [`assigned-target-ids.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/assigned-target-ids.ts)
- [`graphql.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/graphql.ts)
- [`target-config.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/target-config.ts)
- [`types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/types.ts)
- [`use-assigned-items.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/use-assigned-items.ts)
- [`use-assignment-search.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/use-assignment-search.ts)
- [`customers-assigned-table.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/tables/customers-assigned-table.tsx)
- [`devices-assigned-table.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/tables/devices-assigned-table.tsx)
- [`tickets-assigned-table.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/components/assignments/tables/tickets-assigned-table.tsx)

For the article table implementation, refer to the Knowledge Base module documentation and source as appropriate; no unverified local documentation link is included here.

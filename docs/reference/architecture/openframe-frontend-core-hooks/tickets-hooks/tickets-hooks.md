# Tickets Hooks

The Tickets Hooks module is the application-facing orchestration layer for ticket lists, ticket editing, ticket lifecycle mutations, assignment, attachments, notes, and client conversations. It combines React hooks with TanStack Query, Relay reads, GraphQL mutations, ticket services, URL state, optimistic cache updates, and the shared OpenFrame chat engine.

The module lives under `apps/web/src/app/(app)/tickets/hooks`. It is consumed by ticket list pages, the ticket board, ticket detail views, create and edit forms, and client-chat surfaces.

## Module Responsibilities

The module provides five cooperating capabilities:

- **Ticket discovery:** paginated lists, board column state, statistics, ticket search, organization and device options, and URL-backed tab filters.
- **Ticket lifecycle:** status transitions, reopening, taking over from the AI assistant, assignment, moving and reordering board cards, and archiving resolved tickets.
- **Ticket authoring:** create and edit form orchestration, incident-group device seeding, attachment staging, and assignment diffs.
- **Ticket collaboration:** direct-chat activation, the client-chat engine, ticket notes, and cache synchronization.
- **Selection and access behavior:** assignee search, RBAC-aware fallback rows, stable selected labels, and non-suspending loading states.

## Architecture Overview

```mermaid
flowchart TD
    Page["Ticket Pages and Detail Views"] --> Hooks["Tickets Hooks"]
    Hooks --> Query["TanStack Query Cache"]
    Hooks --> Relay["Relay GraphQL Reads"]
    Hooks --> GraphQL["GraphQL Mutations"]
    Hooks --> Service["Ticket Service"]
    Hooks --> Chat["Shared Chat Engine"]
    Hooks --> URL["URL Parameters and Cursor Pager"]
    Query --> UI["Lists, Board, Forms, and Dialogs"]
    Relay --> UI
    GraphQL --> Backend["Ticket and Dialog APIs"]
    Service --> Backend
    Chat --> NATS["JetStream Live Tail"]
    Chat --> Backend
```

The hooks intentionally separate read and write concerns:

- Relay-backed reads are used where generated fragments and non-suspending GraphQL queries are important, notably assignees and incident-group devices.
- TanStack Query owns application cache, mutations, pagination coordination, optimistic updates, invalidation, and loading or error state.
- `ticketService` encapsulates ticket and dialog operations that are shared by several hooks.
- Direct GraphQL calls are retained for ticket-specific mutations and option queries whose response contracts are local to the hook.
- The shared chat engine supplies history, transport, approvals, live updates, and conversation state for a ticket's client dialog.

## Data and Mutation Flow

```mermaid
sequenceDiagram
    participant User as "Technician"
    participant Hook as "Ticket Hook"
    participant Cache as "Query Cache"
    participant API as "Ticket API"
    participant UI as "Ticket UI"

    User->>Hook: "Change, create, move, or annotate ticket"
    Hook->>Cache: "Read or snapshot relevant state"
    Hook->>API: "Send service or GraphQL request"
    API-->>Hook: "Result or user error"
    alt success
        Hook->>Cache: "Update optimistically or invalidate queries"
        Hook-->>UI: "Success state and toast"
    else failure
        Hook->>Cache: "Rollback optimistic state when applicable"
        Hook-->>UI: "Error state and toast"
    end
```

## Ticket Reads and Navigation

### Paginated Ticket Lists

`useTicketsQuery` reads one cursor page at a time through `useQueryPage` and `ticketService.fetchTicketsPage`. It supports the main Tickets table, archived views, customer and device tabs, requester and assignee filters, tags, unread-only mode, ticket types, search, and sorting.

Before fetching, it resolves the status snapshot. Open lists use all non-archived status IDs unless an explicit status filter is supplied; archived lists use the archived status ID. The query stays disabled until those IDs are available, preventing an empty status filter from accidentally exposing archived tickets. The current page remains visible while a replacement page is loading, and a failed refresh preserves an already displayed page.

The returned contract is designed for table components:

- `dialogs`: rows currently displayed.
- `filteredCount`: server count across all matching pages.
- `isLoading`: initial or replacement loading state.
- `isPending`: a page transition is in progress.
- `pager`: cursor-pager state.
- `refresh` and `refetch`: explicit reload operations.
- `error`: a user-facing error message when no usable page exists.

Source: [use-tickets-query.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-tickets-query.ts)

### Board State

`use-tickets-board-query.ts` defines the board contract rather than fetching data itself. `BOARD_PAGE_SIZE` is 20, and `BoardColumnState` stores the tickets, total, cursor, more-pages flag, and incremental-loading state for each status column. Board mutations use this contract when applying optimistic moves and when invalidating affected columns.

Source: [use-tickets-board-query.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-tickets-board-query.ts)

### URL-Backed Ticket Tabs

`useTicketsTabParams` gives customer and device ticket tabs an isolated URL namespace under the `tickets` prefix. It manages debounced search, the optional customer type filter, and cursor pagination. Changing search or type values resets the cursor in the same URL write, preventing a stale page cursor from being applied to a new result set.

Source: [use-tickets-tab-params.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-tickets-tab-params.ts)

### Ticket Statistics and Resolved Counts

`useTicketStatistics` reads aggregate ticket statistics with a 60-second stale time and derives total and resolved counts through shared statistic utilities. `useResolvedCount` is deliberately more precise for the Archive Resolved dialog: it reads the server-side filtered count for the exact status and filter being archived, with a fresh query for each dialog opening.

This distinction prevents a global statistics value or an older list page from being presented as the number that a destructive action will actually affect.

Sources: [use-ticket-statistics.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-ticket-statistics.ts) and [use-resolved-count.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-resolved-count.ts)

## Option and Filter Hooks

### Assignee Options and Access Boundaries

`useAssigneeOptions` searches active users on the server, debouncing input by 300 milliseconds. It preserves selected users even when they are absent from the current page and filters out deleted users. The signed-in user can be moved to the top for a self-assign shortcut.

The hook is RBAC-aware. When listing users is denied, it does not issue the users query. Instead, it can expose the signed-in user as the only actionable row and can still label already-selected users from known record data or a safe fallback. `useAssigneeOptionsWith` lets repeated pickers, such as board cards, share the already resolved people-access decision.

`useAssigneeFilterOptions` adds the special `UNASSIGNED` option. It removes that sentinel before querying users, preserves it in selected options, and places it first when the people list is refused or the value is already applied.

Sources: [use-assignee-options.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-assignee-options.ts) and [use-assignee-filter-options.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-assignee-filter-options.ts)

### Organization, Device, Tag, and Ticket Search

`use-ticket-options.ts` centralizes autocomplete behavior and cache-key shapes:

- `useOrganizationOptions` searches organizations through the minimal GraphQL query and keeps previous results visible between keystrokes.
- `useDeviceOptions` reuses the device query layer and its normal online/offline status filter, so ticket forms show the same fleet semantics as the Devices page.
- `useTicketTagOptions` loads ticket tags through the ticket GraphQL endpoint.
- `useTicketSearchOptions` resolves non-archived status IDs before searching, filters archived results defensively, and carries organization metadata so a selected ticket can populate its customer field.
- `customerOptionFromTicket` converts that metadata into an organization option.

The option types (`AutocompleteOption`, `AvatarOption`, `OptionImage`, `OrganizationOptionNode`, `TicketSearchNode`, and `TicketSearchOption`) keep labels, IDs, avatars, and ticket-to-customer relationships consistent across form controls.

Source: [use-ticket-options.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-ticket-options.ts)

## Ticket Lifecycle Mutations

### Assignment

`useAssignTicket` chooses between assign and unassign GraphQL mutations based on whether `assigneeId` is null. It validates GraphQL `userErrors`, invalidates ticket and dialog queries after success, and reports results through toasts. `AssignTicketParams` carries the ticket ID and nullable assignee ID.

Source: [use-assign-ticket.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-assign-ticket.ts)

### Status Transitions and Reopening

`useTransitionTicket` delegates to `ticketService.transitionTicket`, then invalidates the ticket detail and all dialog lists. It is the basic status-change primitive used by other flows.

`useReopenTicket` composes a terminal-to-open transition with an optional assignment change. It only sends the assignment mutation when the modal's selection differs from the original assignee. The reason collected by the modal is retained in `ReopenTicketInput` but is not currently accepted by the admin API. On success, detail and dialog caches are invalidated because reopening affects lifecycle state and server-generated events.

Sources: [use-transition-ticket.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-transition-ticket.ts) and [use-reopen-ticket.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-reopen-ticket.ts)

### Board Moves

`useMoveTicket` handles both cross-column transitions and within-column ranking. A cross-column move without an anchor calls `transitionTicket`; anchored moves call `reorderTicket` with exactly one anchor and the target status ID.

The hook applies an optimistic board move after cancelling affected column queries, serializes moves through the `tickets-board-move` mutation scope, and rolls back on failure. It always revalidates the source and target columns afterward because a reorder may partially commit a status change before ranking fails. `useMovingTicketIds` exposes pending card IDs for drag-and-drop feedback.

Source: [use-move-ticket.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-move-ticket.ts)

### Take Over and Direct Chat

`useTakeOverTicket` uses the atomic `takeOverTicket` GraphQL mutation. The backend changes status, assigns the technician, and switches or creates the client dialog in one transaction. The hook tracks direct-chat activity, shows a success or failure toast, and invalidates the ticket detail, ticket lists, and dialogs.

`useDirectChat` supports the non-atomic equivalent for a ticket page that needs to start direct mode independently. It creates a dialog when no dialog exists, otherwise updates the existing dialog mode, updates the detail cache immediately, and prevents duplicate in-flight requests.

Sources: [use-take-over-ticket.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-take-over-ticket.ts) and [use-direct-chat.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-direct-chat.ts)

### Archiving Resolved Tickets

`useArchiveResolvedMutation` accepts the same filters used to calculate the resolved count, including organizations, assignees, tags, unread-only state, and activity. It submits the normalized filter to GraphQL, rejects the first returned user error, and reports the archived count with correct singular or plural wording.

It does not edit individual list pages in place. Instead, it invalidates all dialog lists and statistics so cursor pages, board columns, and counts are read again from the server with correct ranges.

Source: [use-archive-resolved-mutation.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-archive-resolved-mutation.ts)

## Ticket Creation and Editing

### Form Orchestration

`useCreateTicketForm` is the highest-level authoring hook. It supports both create and edit mode and coordinates:

- React Hook Form validation with a mode-aware Zod schema.
- Post-mount ticket loading for edit mode.
- Ticket status snapshot resolution, including legacy status fallback.
- Existing assignment and attachment prefill.
- Customer access gating.
- Status transition before field update during edits.
- Ticket creation or update mutations.
- Assignment diffs after the ticket write.
- Incident-group device seeding.
- Temporary attachment IDs and deferred existing-attachment deletion.
- Safe navigation only after all awaited writes complete.

The `ticketLoaded`, `isLoadingIncidentDevices`, `isLoadingAccess`, and `isSubmitting` flags protect against saving blank defaults over a ticket while data is still being assembled. In edit mode, the hook transitions status before updating fields so a rejected transition leaves the ticket unchanged. It also avoids sending an unchanged assignee, preventing duplicate assignment notifications.

### Incident-Group Device Seeding

`useIncidentGroupDevices` reads insights for an incident group in detection order, drops findings whose machine no longer resolves, and limits the result to `MAX_TICKET_DEVICES`. `useCreateTicketForm` seeds those devices into the Assigned Devices form row once, while retaining manually selected devices and warning if the read fails.

When creating from an incident, `splitIncidentGroup` sends the group link and the API-supported device subset in the create request. Devices beyond the cap are applied afterward through the normal assignment-diff path.

Sources: [use-create-ticket-form.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-create-ticket-form.ts) and [use-incident-group-devices.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-incident-group-devices.ts)

### Temporary Attachments

`useTempAttachments` models each file as `uploading`, `uploaded`, `error`, or `existing`. New uploads first receive a local pending ID, then obtain a GraphQL upload URL and upload through the native-file helper. Existing ticket attachments are initialized into the same list.

Removing an uploaded temporary file deletes it immediately. Removing an existing attachment only removes it from the UI and queues its ID for deletion before an edit is saved. The hook exposes stable callbacks for uploading, removal, initialization, pending-delete processing, ID extraction, reset, and upload state. Backend cleanup remains responsible for orphaned files if a delete request fails.

Source: [use-temp-attachments.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-temp-attachments.ts)

## Collaboration Hooks

### Ticket Notes

`useAddTicketNote`, `useUpdateTicketNote`, and `useDeleteTicketNote` mutate notes through GraphQL and optimistically update the ticket detail cache. Each mutation captures the previous note list and restores it on failure. Adding a note builds a local author representation from the authenticated user so the new note appears immediately; successful mutations invalidate the detail query for server reconciliation.

Source: [use-ticket-notes.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-ticket-notes.ts)

### Client Chat

`useTicketClientChat` configures the shared OpenFrame chat engine for a ticket's client dialog. It combines:

- Persisted GraphQL chat history.
- A JetStream live tail for message updates and replay.
- Ticket event observers for reopened and resolved events.
- Approval resolve actions.
- Direct-mode behavior and technician identity handling.
- Optional email-to-ticket history and reply publishing.
- Feature-flagged attachments and playbook commands.
- Model labels for historical responses.
- Read-only restrictions and suppression of ask or suggestion actions when sending would be unsafe.

Email replies are reread from history so their envelope and delivery state replace the temporary send bubble. Refused sends are removed from the thread, while unknown outcomes retain an explanatory failure state rather than encouraging an unsafe duplicate send. The engine also prevents a technician's direct message from leaving an approval pending beneath it.

Source: [use-ticket-client-chat.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-ticket-client-chat.ts)

## Cross-Cutting Patterns

### Error and User Feedback

The hooks consistently translate failures into destructive toasts, while preserving the underlying error for mutation callers. GraphQL user errors are checked explicitly because an HTTP-successful response can still represent a rejected operation. Loading and refusal states are kept distinct where access control affects whether a query should run.

### Cache Invalidation

Invalidation is scoped to the affected data:

- Ticket detail mutations invalidate the detail key.
- List-affecting mutations invalidate ticket list or dialog keys.
- Board moves revalidate only the source and target columns plus the moved detail.
- Status changes and assignment changes also refresh statistics or dialogs when those views derive lifecycle state.
- Optimistic note and board changes retain snapshots for rollback before server reconciliation.

### Pagination and Stale State

The module treats cursors as part of the data contract. It avoids removing rows from a page in place when that would make the page range inaccurate, keeps old rows visible during replacement fetches, and resets a cursor when its filters change. These choices are especially important for archive operations and board changes that alter membership or ordering.

### Access and Privacy

Assignee hooks never bypass the people-access gate. When a list is refused, they expose only the permitted self-assignment path and preserve labels for already-selected records without fetching a tenant-wide user list. Ticket chat similarly removes actions that would send messages when the current surface is read-only or routed through an email channel that cannot safely support those actions.

## Component Inventory

| Source file | Primary responsibility | Key exported contract |
| --- | --- | --- |
| `use-archive-resolved-mutation.ts` | Archive filtered resolved tickets | `ArchiveResolvedFilter`, `ArchiveResolvedPayload` |
| `use-assign-ticket.ts` | Assign or unassign a ticket | `AssignTicketParams` |
| `use-assignee-filter-options.ts` | Add the Unassigned filter row | `AssigneeFilterOptionsArgs` |
| `use-assignee-options.ts` | Search and gate active assignees | `AssigneeOptionsArgs` |
| `use-create-ticket-form.ts` | Create and edit orchestration | `IncidentOrigin`, `UseCreateTicketFormOptions` |
| `use-direct-chat.ts` | Start or switch direct chat | `UseDirectChatOptions` |
| `use-incident-group-devices.ts` | Read devices from an incident group | `IncidentGroupDevices` |
| `use-move-ticket.ts` | Optimistic board movement and ranking | `MoveTicketParams` |
| `use-reopen-ticket.ts` | Reopen and optionally assign | `ReopenTicketInput` |
| `use-resolved-count.ts` | Read filtered archive count | `UseResolvedCountParams` |
| `use-take-over-ticket.ts` | Atomic AI take-over | `TakeOverTicketInput` |
| `use-temp-attachments.ts` | Stage and remove attachments | `TempFileEntry` |
| `use-ticket-client-chat.ts` | Configure client conversation | `UseTicketClientChatOptions` |
| `use-ticket-notes.ts` | Add, edit, and delete notes | `NotePayload`, `DeletePayload` |
| `use-ticket-options.ts` | Organization, device, tag, and ticket options | Option and search types |
| `use-ticket-statistics.ts` | Read aggregate counts | `TicketStatisticsResponse` |
| `use-tickets-board-query.ts` | Define board column state | `BoardColumnState` |
| `use-tickets-query.ts` | Read cursor-paginated lists | `UseTicketsQueryOptions` |
| `use-tickets-tab-params.ts` | Manage tab URL state | `TicketsTabParamsOptions` |
| `use-transition-ticket.ts` | Transition a ticket status | `TransitionTicketInput` |

## Operational Guidance

When adding a ticket mutation, identify every affected view before choosing invalidations: detail, list, board, dialogs, and statistics do not share identical cache keys. For destructive or count-sensitive actions, use the same normalized filter for both the displayed count and the mutation. For new option pickers, preserve previous data during search and keep selected values labelable when the current page does not contain them.

When changing ticket chat behavior, account for both chat and email routes, replayed live messages, approval state, direct mode, read-only access, and unknown send outcomes. When changing the create or edit form, keep the ordering of status transitions, ticket writes, assignment diffs, and navigation intact so partial failures remain visible in the form rather than being hidden by a redirect.

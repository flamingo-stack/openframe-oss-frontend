# Approvals

The Approvals module provides the unified approval inbox for technician-facing actions that require a human decision. It combines approval requests from unread notifications, Mingo conversations, and tickets waiting in the tenant's Tech Required lane into one deduplicated, newest-first view.

The module also coordinates the result of an approval across the application's other surfaces. A decision made in the inbox updates the notification list, ticket board, ticket details, Mingo conversation state, and the sidebar count without requiring each surface to wait for its own poll or live event.

## Purpose and Scope

Approvals are requests to permit or reject an action proposed by an automated or assisted workflow. The module is deliberately focused on technician approvals:

- Requests marked with approval type `CLIENT` are excluded because they belong to the end user's chat flow.
- All other approval types, including missing or non-string values, are treated as technician approvals.
- One approval request is represented by one `ApprovalCard`, even when its notification, Mingo dialog, and ticket are all present.
- A request can remain visible after an inbox decision so the user can see whether it was approved or rejected.

The module is implemented under `apps/web/src/app/components/approvals/` and uses the application's notification, ticket, Mingo, React Query, and authentication services.

## Architecture Overview

```mermaid
flowchart TD
    User["Technician"] --> Inbox["Approval Inbox"]
    Inbox --> Sources["Approval Sources"]
    Sources --> Notifications["Unread Approval Notifications"]
    Sources --> Dialogs["Mingo Pending Dialogs"]
    Sources --> Tickets["Tech Required Tickets"]
    Notifications --> Compose["Compose and Deduplicate"]
    Dialogs --> Compose
    Tickets --> Compose
    Compose --> Cards["Approval Cards"]
    Cards --> Decider["Approval Decider"]
    Decider --> Mutation["Approval Mutation"]
    Mutation --> DecisionStore["Decision Store"]
    Mutation --> CacheSettlement["Cache Settlement"]
    CacheSettlement --> Board["Ticket Board Cache"]
    CacheSettlement --> TicketDetail["Ticket Detail Queries"]
    CacheSettlement --> MingoRows["Mingo Approval Rows"]
    Decider --> NotificationState["Notification Read State"]
    Decider --> ThreadState["Open Mingo Thread State"]
```

The module has four cooperating responsibilities:

1. **Source retrieval** loads each server-filtered source independently and exposes combined loading, pagination, error, and empty-state information.
2. **Inbox composition** turns source records into a common notification-shaped card and merges records by approval request ID.
3. **Decision coordination** submits the decision through the shared approval mutation and keeps the selected card visible with its resolution.
4. **Cross-surface synchronization** records decisions locally and updates or invalidates caches used by other application surfaces.

## Source Retrieval

### Approval Notifications

`useApprovalSources` loads the viewer's unread approval request notifications through `fetchApprovalNotifications`. The notification query is enabled when the subscription is open and uses the query key `['approvals', 'notifications']`.

Notifications are paged with cursor-based pagination. The source is polled every 60 seconds and is refreshed immediately when the module observes a new pending notification, a live Mingo approval row, or a decision recorded in the current tab.

Only unread notifications whose approval metadata is still pending and whose approval type is technician-facing become cards. A notification is preferred for presentation when it exists because it contains the backend's notification copy.

### Mingo Pending Dialogs

`approval-dialogs-query.ts` defines the raw GraphQL request for conversations waiting on approval. It posts to the application's GraphQL endpoint with the `dialogs` operation and the following server-side filters:

- Agent type is `ADMIN`.
- Status is one of `ACTION_REQUIRED`, `ACTIVE`, or `ON_HOLD`.
- Scope is `ALL`.
- `hasPendingApproval` is true.

Each result contains the Relay global ID, the raw dialog ID, title, creation time, pending approval metadata, and tool calls. Tool calls may include policy-review information selected through the shared Mingo policy-review query fragment.

The query is keyed below the shared Mingo dialog prefix as `['mingo-dialogs', 'approvals']`. This allows broader Mingo dialog invalidations, such as rename, archive, or create operations, to refresh approval cards without confusing the approval pages with ordinary dialog-list page data.

Mingo approval dialogs are loaded only when the chat session is enabled and the tenant is in SaaS mode. The page size is 20 records, and the server's `filteredCount` is retained while more pages remain.

### Tech Required Tickets

The ticket source is loaded through `ticketService.fetchPendingApprovalTickets`. It first resolves the tenant's system status whose kind is `TECH_REQUIRED`, then requests pending-approval tickets from that lane using cursor pagination and a page size of 20.

The source is keyed under the ticket dialog query namespace with the lane ID. This keeps approval pages aligned with ticket refresh behavior while avoiding reuse of the board-column cache, whose shape and optimistic writers are different.

A tenant without a Tech Required status is treated as having no ticket source rather than as an error. In non-SaaS mode, the ticket source and Mingo source are settled empty sources; notification retrieval remains available when the subscription is open.

### Combined Source Status

The `SourceStatus` abstraction lets the inbox represent multiple paged sources as one list. The combined status:

- Is loading if any active source is loading.
- Reports the first source error.
- Can claim the inbox empty only after every active source has answered.
- Sums rows loaded from all sources.
- Has more data while any source has another page.
- Loads the next page from every source that can advance.

This prevents an early empty state while another source is still loading and preserves pagination semantics across the unified list.

## Inbox Composition

`composeApprovalInbox` is the module's normalization boundary. It accepts `ApprovalSources` and returns an `ApprovalInbox` containing cards and the number of pending cards.

```mermaid
flowchart LR
    N["Notification"] --> Normalize["Normalize Approval Metadata"]
    D["Mingo Dialog"] --> Normalize
    T["Tech Required Ticket"] --> Normalize
    Normalize --> Key["Approval Request ID"]
    Key --> Merge["Merge One Card Per Request"]
    Merge --> Review["Copy Policy Review Details"]
    Review --> Name["Choose Best Display Name"]
    Name --> Sort["Newest First"]
    Sort --> Inbox["Approval Inbox"]
```

### Card Construction

An `ApprovalCard` contains:

- `approvalRequestId`, the stable deduplication key and mutation input.
- A notification-shaped `notification` used by the shared approval tile.
- An optional source notification ID for marking notifications read.
- Optional raw Mingo dialog and ticket IDs for navigation and synchronization.
- The request creation time in epoch milliseconds.
- A `pending` flag indicating whether the card still awaits a decision.

Notification-backed cards retain their notification ID and backend copy. Dialog-backed and ticket-backed cards synthesize a notification with the appropriate shared notification type, severity, metadata, and normalized tool calls.

### Source Precedence and Enrichment

The composer processes notifications first, then dialogs, then tickets. When multiple sources share an approval request ID:

1. The notification remains the primary display card.
2. The dialog or ticket contributes policy-review details when the notification copy lacks them.
3. A Mingo dialog title replaces the generic approval title for a non-ticket card.
4. A ticket card uses the ticket reference as its title and includes device and customer context.
5. Untitled Mingo requests can be named from the current session's chat title or the first tool call title.

The request summary prefers the request explanation, then the first tool call's explanation, then its title.

### Ticket and Mingo Presentation

Mingo cards use the `Mingo Approval Request` label and the Mingo category. Ticket cards use the `Ticket Approval Request` label and the Tickets category. Ticket descriptions include the device name and organization name, falling back to `No device` and `No customer` when either is unavailable.

The shared notification metadata carries the approval request ID, approval type, related dialog or ticket ID, pending resolution, and normalized tool calls. This lets the common notification tile render the same action information regardless of the source that produced the card.

### Ordering, Pending Counts, and Kept Cards

Cards are sorted newest first, with the approval request ID as a deterministic tie-breaker. The pending count is calculated from the composed cards rather than from server counts, so duplicate source records and client approvals do not inflate the visible total.

The optional `kept` map contains cards decided on the current page. Decisions normally remove matching source cards immediately, but kept cards are reinserted with `pending: false` and an `APPROVED` or `REJECTED` resolution. This allows the tile to show the resolver and outcome until the page is left.

## Decision Flow

`useApprovalDecider` is the page-level decision coordinator. It uses the same approval mutation as the notification drawer and other approval surfaces.

```mermaid
sequenceDiagram
    participant Tech as Technician
    participant Inbox as Approval Inbox
    participant Decider as Approval Decider
    participant Service as Approval Mutation
    participant Store as Decision Store
    participant Caches as Shared Caches
    participant Notify as Notifications
    participant Thread as Mingo Thread

    Tech->>Inbox: Choose approve or reject
    Inbox->>Decider: decide(card, outcome)
    Decider->>Service: Resolve approval request
    Service-->>Decider: Server accepted outcome
    Decider->>Store: Record decision by request ID
    Decider->>Caches: Settle ticket and Mingo caches
    Decider->>Thread: Update open thread status
    Decider->>Inbox: Keep resolved card visible
    Tech->>Inbox: Complete card
    Inbox->>Notify: Mark matching unread notifications read
```

The decision flow is intentionally ordered after server acceptance:

1. The shared mutation resolves the approval request.
2. The request is recorded in the tab-local decision store.
3. Ticket and Mingo caches are settled by approval request ID.
4. If the related Mingo thread is loaded, its approval status is updated immediately.
5. The card is kept with its resolved status and resolver name.

If the mutation fails, `decide` throws. The tile can therefore roll its visual state back and does not apply a local success state for a server-rejected decision.

### Completing Notifications

`complete` marks every matching unread notification as read, not only the notification ID attached to the current card. This handles duplicate notifications and notifications that are beyond the drawer's first page. It then invalidates the approval notification query so the drawer and inbox converge.

## Decision Store and Cache Settlement

`approval-decisions.ts` defines a React-independent Zustand store. The store maps approval request IDs to either `approved` or `rejected`.

The store is kept free of React Query and React dependencies because the shared approval mutation can import it from any surface. `noteApprovalDecision` is idempotent for an unchanged outcome, `useApprovalDecisions` exposes the live map to React consumers, and `clearApprovalDecisions` exists for tests.

`settleApprovalCaches` performs targeted synchronization:

- It scans the ticket board column cache for the matching pending approval request.
- It removes the approval block from matching ticket cards.
- It invalidates each affected ticket detail query so status locks and details refresh.
- It calls `settleMingoRowApproval` so a Mingo row no longer displays a waiting-for-approval glyph.

A cache that does not contain the request is returned unchanged. Matching by approval request ID avoids requiring the caller to know whether the request originated in a ticket or a Mingo dialog.

## Refresh and Consistency Model

The module combines polling, local signals, and targeted cache writes.

- Active source queries poll every 60 seconds.
- `useApprovalRefreshSignal` watches unread approval notifications, live Mingo approval rows, and tab-local decisions.
- The first signal is ignored because the queries are already loading.
- A changed signal invalidates the notification source and, when applicable, the Mingo and ticket sources.
- React Query calls use `cancelRefetch: false`, allowing the sidebar badge and page to share the resulting request instead of racing separate refetches.
- Direct cache settlement makes the board and Mingo list responsive before the next server poll.
- The server remains authoritative because the approval mutation must succeed before local success state is applied.

This model covers both directions of change: a request created or resolved elsewhere becomes visible through a signal or poll, while a decision made here is propagated immediately to the other surfaces.

## Data Contracts

### Approval Dialog Query Contract

The dialog query returns a Relay-style connection with `edges`, `pageInfo`, and `filteredCount`. Each node includes a pending approval with tool calls. `fetchApprovalDialogs` converts that transport shape into `ApprovalDialogsPage`, which is the shape consumed by the infinite query.

### Approval Source Contract

`ApprovalSources` combines:

- `notifications`: unread approval notifications.
- `dialogs`: Mingo dialogs with pending requests.
- `tickets`: pending Tech Required tickets, or `null` when tickets are unavailable.
- `decisions`: decisions made in the current tab.
- `chatTitles`: session titles indexed by raw dialog ID.

### Approval Totals

`ApprovalTotals` reports server counts for dialog and ticket sources only while those sources have additional pages. Once all pages are loaded, the visible cards are the reliable count because multiple sources may describe the same request and some server-side requests, such as client approvals, are intentionally excluded from the inbox.

## Failure and Empty States

The source layer distinguishes loading, failure, offline, and confirmed-empty states.

- Notification failures use the message `Couldn't load the approval notifications.` and expose a retry action.
- Dialog failures use the message `Couldn't load the approval requests.` and expose a retry action.
- Ticket or ticket-status failures use the message `Couldn't load the tickets waiting for a technician.` and retry either status loading or ticket loading as appropriate.
- A missing Tech Required lane is a valid empty source, not a failure.
- The unified inbox should claim that it is empty only when every active source can claim empty.

## Integration Boundaries

The Approvals module relies on the following application boundaries:

- The shared frontend core supplies approval metadata extraction, approval request types, resolution mapping, notification models, and notification presentation helpers.
- The notification feature supplies approval request resolution and notification read mutations.
- The Mingo provider and stores supply live dialog rows, chat titles, and loaded-thread status updates.
- The ticket service supplies pending-approval ticket retrieval and ticket detail invalidation targets.
- React Query supplies infinite queries, cache updates, and invalidation.
- Zustand supplies the React-independent tab decision store.
- The authentication store supplies the resolver's display name.
- Subscription and application-mode guards prevent unavailable SaaS and chat data sources from running.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

1. The approval request ID is the identity of a request across notifications, dialogs, tickets, and caches.
2. Client approvals must not enter the technician inbox.
3. A notification, dialog, and ticket for one request must produce one card.
4. Server acceptance precedes local decision recording and cache settlement.
5. A missing Tech Required status is a valid no-ticket-source condition.
6. Approval query keys must remain compatible with the broader Mingo dialog and ticket query namespaces.
7. The unified empty state must wait for all active paged sources.
8. Policy-review details from dialog or ticket copies should enrich notification-backed cards when available.
9. Notification completion must account for duplicate unread notifications for the same request.

## File Responsibilities

- `apps/web/src/app/components/approvals/approval-decisions.ts` — tab-local outcomes and cross-surface cache settlement.
- `apps/web/src/app/components/approvals/approval-dialogs-query.ts` — Mingo approval GraphQL query, filters, transport types, and pagination adapter.
- `apps/web/src/app/components/approvals/approval-inbox.ts` — source normalization, card construction, deduplication, enrichment, naming, ordering, and pending counts.
- `apps/web/src/app/components/approvals/use-approval-decider.ts` — approval mutation orchestration, kept resolved cards, notification completion, and open-thread updates.
- `apps/web/src/app/components/approvals/use-approval-sources.ts` — source queries, polling, refresh signals, source status aggregation, pagination, and mode gating.

## Summary

Approvals is a consistency layer as much as it is an inbox. It presents technician-facing action requests from several independently paged systems, normalizes them into the shared notification contract, deduplicates by the server-issued approval request ID, and coordinates decisions across the web application's notification, ticket, and Mingo surfaces. Its use of server-confirmed mutations, tab-local decisions, targeted cache settlement, and conservative empty-state handling keeps the user-facing approval state responsive without making the client authoritative over the backend.

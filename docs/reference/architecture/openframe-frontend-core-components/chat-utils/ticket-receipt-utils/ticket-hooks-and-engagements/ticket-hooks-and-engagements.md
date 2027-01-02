# Ticket Hooks And Engagements

Ticket Hooks And Engagements is the ticket-specific orchestration layer within OpenFrame Frontend Core. It coordinates ticket retrieval, timeline engagement loading, ticket actions, attachment-link retries, and list state for ticket views and conversation drawers.

The module is consumed by the OpenFrame OSS Frontend application through the pinned `@flamingo-stack/openframe-frontend-core` package. The indexed module contains approximately 1,874 components, primarily implemented in the shared frontend-core library.

## Purpose

The module provides reusable hooks that separate ticket data access and interaction logic from ticket screens and drawers. Its responsibilities include:

- Loading customer-scoped ticket lists.
- Fetching a ticket's engagement timeline and attachments on demand.
- Creating tickets and sending, closing, or reopening ticket engagements.
- Managing optimistic ticket rows and per-ticket submission state.
- Retrying timeline reads when attachment links are not immediately available.
- Coordinating authenticated requests, TanStack Query caching, and cache refresh behavior.

The module does not render ticket screens, own ticket routing, or implement the backend ticket services. Those responsibilities belong to the surrounding ticket center, ticket detail, transport, and service layers.

## Architecture Overview

```mermaid
flowchart TD
    TicketScreens["Ticket Screens and Drawers"] --> TicketHooks["Ticket Hooks And Engagements"]
    TicketHooks --> TicketsList["Tickets List Hooks"]
    TicketHooks --> TicketEngagements["Ticket Engagements Hooks"]
    TicketHooks --> TicketActions["Ticket Actions Hooks"]
    TicketHooks --> RelinkBudget["Ticket Relink Budget Hooks"]
    TicketHooks --> TicketTypes["Ticket Types and Contracts"]
    TicketScreens --> QueryCache["TanStack Query Cache"]
    TicketsList --> QueryCache
    TicketEngagements --> QueryCache
    TicketActions --> QueryCache
    TicketActions --> AuthTransport["Authenticated Ticket Transport"]
    TicketEngagements --> AuthTransport
    AuthTransport --> TicketService["Ticket Service Endpoints"]
    RelinkBudget --> TicketEngagements
```

## Data Flow

```mermaid
sequenceDiagram
    participant View as Ticket View
    participant Hook as Ticket Hook
    participant Query as TanStack Query
    participant API as Ticket API
    participant Budget as Relink Budget

    View->>Hook: Provide ticket identity and runtime context
    Hook->>Query: Enable ticket query
    Query->>API: Send authenticated request
    API-->>Query: Return tickets or timeline engagements
    Query-->>Hook: Update loading, data, and error state
    Hook-->>View: Expose normalized ticket state

    alt Attachment links are incomplete
        Hook->>Budget: Advance relink retry state
        Budget-->>Hook: Return bounded retry delay
        Hook->>Query: Refetch timeline
    else Timeline is complete
        Hook-->>View: Render engagement data
    end
```

## Core Components

### Ticket Actions Hooks

Ticket Actions Hooks provides the mutation layer for ticket creation and engagement actions. Its documented responsibilities include:

- `submitTicket` for creating tickets with optimistic rendering.
- `sendMessage` for adding text, attachments, or both.
- `closeTicket` for optionally adding a resolution note before closure.
- `reopenTicket` for reopening closed tickets.
- Submission and row-level busy state.
- Ticket-specific reply errors and error clearing.
- Cache synchronization after successful mutations.

Implementation reference:

`openframe-oss-lib/openframe-frontend-core/src/components/tickets/hooks/use-ticket-actions.ts`

### Ticket Engagements Hooks

Ticket Engagements Hooks loads the timeline for a single real ticket when a conversation drawer or other timeline consumer requires it. It handles:

- Deferred and identity-gated loading.
- Exclusion of optimistic identifiers beginning with `temp-`.
- Engagement and attachment normalization.
- Loading, fetching, success, error, and manual-refetch state.
- TanStack Query caching and retry behavior.
- Refetching when attachment URLs are temporarily unavailable.

Implementation reference:

`openframe-oss-lib/openframe-frontend-core/src/components/tickets/hooks/use-ticket-engagements.ts`

### Ticket Relink Budget Hooks

Ticket Relink Budget Hooks supplies the bounded retry state machine used when ticket timeline files are discovered before their links are available. It:

- Tracks files that subsequently become linked.
- Records the result-count baseline for a retry run.
- Selects the next delay from a bounded schedule.
- Prevents indefinite or repeated retries for already-resolved files.

The hook is a pure state-transition utility. It does not perform requests, timers, file reads, or ticket mutations.

Implementation reference:

`openframe-oss-lib/openframe-frontend-core/src/components/tickets/hooks/relink-budget.ts`

### Tickets List Hooks

Tickets List Hooks provides the customer-scoped ticket-list query used by ticket-list views. It coordinates:

- Customer identity gating.
- Runtime endpoint resolution.
- Request normalization.
- Authenticated pagination.
- TanStack Query caching.
- Live-refresh invalidation.
- A stable return contract for ticket-list consumers.

Implementation reference:

`openframe-oss-lib/openframe-frontend-core/src/components/tickets/hooks/use-tickets-list.ts`

## Repository Structure

The module is located within the ticket receipt and engagement utilities of the shared frontend-core component tree:

```text
openframe-oss-lib/openframe-frontend-core/src/components/chat-utils/ticket-receipt-utils/
└── ticket-hooks-and-engagements/
    ├── ticket-relink-budget-hooks/
    ├── ticket-actions-hooks/
    ├── ticket-engagements-hooks/
    └── tickets-list-hooks/
```

Related ticket components are grouped alongside it under `ticket-receipt-utils`, including help-center support, ticket center and detail components, ticket composers, ticket delivery, and ticket live-update providers.

## Related Core Components Documentation

For the complete implementation-level documentation, consult the component documentation maintained with OpenFrame Frontend Core:

- **Ticket Relink Budget Hooks** — retry-budget state and bounded timeline relinking.
- **Ticket Actions Hooks** — ticket creation, replies, closure, reopening, optimistic updates, and mutation state.
- **Ticket Engagements Hooks** — single-ticket engagement timeline queries and attachment-aware refetching.
- **Tickets List Hooks** — customer-scoped ticket-list queries, pagination, caching, and live refresh.
- **Ticket Center and Detail** — consuming surfaces for ticket lists, drawers, composers, and live updates.
- **Ticket Types** — shared ticket-domain contracts used by the hooks and consuming views.
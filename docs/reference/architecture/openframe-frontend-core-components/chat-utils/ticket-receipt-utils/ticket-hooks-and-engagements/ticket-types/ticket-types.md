# Ticket Types

## Purpose

The **Ticket Types** module is the ticket-domain component and contract layer within OpenFrame’s shared frontend core. It groups ticket hooks, receipt and engagement behavior, ticket list and detail surfaces, ticket-related utilities, and supporting type contracts used by web application features.

The module coordinates:

- Ticket data access and status handling.
- Ticket actions, engagement state, and list behavior.
- Ticket receipts, notes, attachments, and email flows.
- Ticket detail, drawer, composer, and live-update surfaces.
- Shared ticket types, requesters, services, external references, and utility functions.
- Reusable UI primitives for ticket details, status tags, notes, and ticket configuration.

The repository structure indexes **1,861 components** in this module. Most implementations are supplied through `@flamingo-stack/openframe-frontend-core`, which this application consumes from the pinned OpenFrame OSS Library package.

## Architecture Overview

```mermaid
flowchart TD
    TicketScreens["Ticket Screens and Drawers"] --> TicketCenter["Ticket Center and Detail"]
    TicketScreens --> TicketComposers["Ticket Composers"]
    TicketCenter --> TicketHooks["Ticket Hooks and Engagements"]
    TicketCenter --> TicketLive["Ticket Live Provider"]
    TicketHooks --> TicketTypes["Ticket Types and Contracts"]
    TicketHooks --> TicketReceipts["Ticket Receipt Utilities"]
    TicketReceipts --> TicketServices["Ticket Services and External References"]
    TicketComposers --> TicketEmail["Ticket Email and Reply Flows"]
    TicketComposers --> TicketAttachments["Ticket Attachments"]
    TicketTypes --> CoreTypes["OpenFrame Frontend Core Types"]
    TicketLive --> Transport["NATS and Application Transport"]
    TicketScreens --> CoreUi["Shared Core UI Components"]
```

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Screen as Ticket Screen
    participant Hooks as Ticket Hooks
    participant Api as Ticket API
    participant Store as Live and Client State
    participant Ui as Ticket UI

    User->>Screen: Open or update a ticket
    Screen->>Hooks: Request ticket data and actions
    Hooks->>Api: Query or mutate ticket state
    Api-->>Hooks: Return ticket records and operation results
    Hooks->>Store: Update cached and live state
    Store-->>Ui: Provide normalized ticket state
    Ui-->>User: Render ticket details, status, notes, and actions
```

## Core Components

### Ticket Hooks and Engagements

Located under the `ticket-hooks-and-engagements` grouping, these components coordinate ticket actions, engagement state, list behavior, and relinking behavior. They form the primary interaction boundary between ticket screens and shared ticket services.

Key component groups include:

- `ticket-actions-hooks`
- `ticket-engagements-hooks`
- `tickets-list-hooks`
- `ticket-relink-budget-hooks`

### Ticket Receipt Core

The `ticket-receipt-core` group provides the shared receipt model and presentation contracts used when ticket activity is recorded or displayed. It is supported by ticket hooks and engagement components and by the related help-center flows.

### Help-Center Ticket Support

The `help-center-ticket-support` group provides ticket-support surfaces for help-center workflows:

- `help-center-list`
- `help-center-card`
- `help-center-create-form`

These components connect customer-facing support entry points with the broader ticket model.

### Ticket Center and Detail

The `ticket-center-and-detail` group contains the primary ticket presentation surfaces:

- `ticket-center`
- `ticket-detail-drawer`
- `ticket-live-provider`
- `ticket-composers`
- `ticket-row-and-delivery`

These components assemble ticket lists, detail drawers, live updates, compose and reply flows, and delivery-oriented row behavior.

### Ticket Utilities and Contracts

Related shared contracts and utilities are organized in the frontend core library:

- `tickets-service`
- `tickets-service-types`
- `tickets-statuses`
- `tickets-types-dialog`
- `tickets-types-ticket`
- `tickets-requester`
- `tickets-external-ref`
- `tickets-attachments`
- `tickets-email`
- `tickets-utils`

The corresponding shared UI primitives include ticket detail sections, ticket information sections, ticket note cards, ticket status tags, and ticket status configuration rows.

## Repository Locations

The module is represented across the following indexed areas:

| Area | Repository Location |
| --- | --- |
| Ticket hooks and engagement components | `openframe-oss-lib/openframe-frontend-core/src/components` |
| Ticket center and detail components | `openframe-oss-lib/openframe-frontend-core/src/components` |
| Ticket hooks | `openframe-oss-lib/openframe-frontend-core/src/hooks/tickets-hooks` |
| Ticket status hooks | `openframe-oss-lib/openframe-frontend-core/src/hooks/tickets-statuses-hooks` |
| Ticket types | `openframe-oss-lib/openframe-frontend-core/src/types` |
| Ticket utilities | `openframe-oss-lib/openframe-frontend-core/src/utils` |
| Ticket-related UI primitives | `openframe-oss-lib/openframe-frontend-core/src/components` |

## Core Component Documentation References

For detailed behavior, consult the component documentation for:

- **Ticket Hooks and Engagements** — ticket actions, engagement state, ticket lists, and relinking behavior.
- **Ticket Receipt Core** — ticket receipt contracts and shared receipt presentation.
- **Help-Center Ticket Support** — help-center ticket listing, cards, and ticket creation.
- **Ticket Center and Detail** — ticket center, detail drawers, live providers, composers, rows, and delivery.
- **Tickets Hooks** — shared ticket data and interaction hooks in `openframe-frontend-core/src/hooks/tickets-hooks`.
- **Tickets Statuses Hooks** — status-specific hooks in `openframe-frontend-core/src/hooks/tickets-statuses-hooks`.
- **Tickets Types** — ticket-domain type contracts in `openframe-frontend-core/src/types`.
- **Tickets Utilities** — ticket services, statuses, requester handling, attachments, email, and utility functions in `openframe-frontend-core/src/utils`.
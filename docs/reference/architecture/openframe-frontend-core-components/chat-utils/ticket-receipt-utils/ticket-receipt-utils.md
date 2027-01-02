# Ticket Receipt Utils

Ticket Receipt Utils provides the ticket-specific utilities used to represent the first chat message associated with a ticket. The module is part of OpenFrame Frontend Core and is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package.

## Purpose

The module creates a deterministic, assistant-authored receipt for tickets that originate through supported request flows. It helps the chat experience distinguish a generated ticket receipt from the ticket's actual conversation content.

Ticket Receipt Utils is a pure utility layer. It does not fetch ticket data, mutate chat state, publish messages, or render interface components.

Its primary responsibilities are:

- Identify supported ticket creation sources.
- Distinguish technician-created tickets from end-user requests.
- Exclude email-created tickets, whose first message is the email itself.
- Decide whether a ticket requires a synthetic receipt.
- Generate receipt text.
- Return the receipt in the chat protocol's `ChatMessage` shape.
- Produce a stable message identity for a given ticket identifier.

## Architecture Overview

```mermaid
flowchart TD
    ticket_input["Ticket Input"] --> source_check{"Supported Source?"}
    source_check -->|No| no_receipt["No Receipt"]
    source_check -->|Yes| creator_check{"End User Request?"}
    creator_check -->|No| no_receipt
    creator_check -->|Yes| receipt_builder["Receipt Builder"]
    receipt_builder --> message_shape["ChatMessage Wrapper"]
    message_shape --> chat_thread["Chat Thread"]
```

The utility is called while a host assembles a ticket chat thread. It evaluates ticket metadata, builds a receipt when appropriate, and returns a protocol-compatible message for downstream chat rendering.

## Module Structure

The module is located in the OpenFrame Frontend Core component tree:

```text
openframe-oss-lib/openframe-frontend-core/src/components
└── chat
    └── utils
        └── ticket-receipt-utils
            ├── ticket-receipt-core
            ├── help-center-ticket-support
            ├── ticket-hooks-and-engagements
            └── ticket-center-and-detail
```

The indexed module contains approximately 1,905 components across its core utility, ticket workflow, hook, and presentation areas.

## Core Components

### Ticket Receipt Core

Ticket Receipt Core contains the central receipt-generation rules. It identifies supported ticket sources, determines whether a synthetic first message is required, constructs receipt text, and wraps the result as a `ChatMessage`.

The implementation is owned by the OpenFrame OSS Library and consumed by the frontend application through `@flamingo-stack/openframe-frontend-core`.

### Help Center Ticket Support

Help Center Ticket Support provides the customer-facing workflow that creates and displays support tickets. It supplies the surrounding ticket context in which receipt utilities may be used, including ticket creation, ticket retrieval, status filtering, pagination, and expandable conversations.

### Ticket Hooks and Engagements

Ticket Hooks and Engagements coordinates ticket data access and interaction logic. It manages ticket lists, engagement timelines, ticket actions, optimistic rows, attachment-link retries, and cache refresh behavior.

### Ticket Center and Detail

Ticket Center and Detail composes the customer-facing ticket interface. It combines ticket creation, ticket-list rendering, conversation drawers, replies, attachments, close and reopen actions, linked delivery visibility, and live unread-state updates.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Receipt as Ticket Receipt Core
    participant Protocol as Chat Protocol
    participant UI as Chat UI

    Host->>Receipt: Provide ticket metadata
    Receipt->>Receipt: Validate source and requester
    alt Receipt is required
        Receipt-->>Host: Return deterministic ChatMessage
        Host->>Protocol: Add receipt to thread
        Protocol-->>UI: Expose message for rendering
    else Receipt is not required
        Receipt-->>Host: Return no receipt
        Host->>Protocol: Preserve original thread
    end
```

## Ownership and Dependency

- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package:** `@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Library source area:** `openframe-frontend-core/src/components/chat/utils`
- **Runtime consumer:** OpenFrame OSS Frontend web application

The frontend application consumes the shared implementation; the receipt-generation rules are not defined as a separate local application service.

## Related Documentation

The following component documentation belongs to this module:

- **Ticket Receipt Core** — receipt eligibility, message construction, source exclusions, and stable message behavior.
- **Help Center Ticket Support** — customer-facing ticket creation and conversation workflows.
- **Ticket Hooks and Engagements** — ticket retrieval, engagement loading, ticket actions, and attachment handling.
- **Ticket Center and Detail** — ticket center composition, detail drawers, replies, status actions, and live updates.
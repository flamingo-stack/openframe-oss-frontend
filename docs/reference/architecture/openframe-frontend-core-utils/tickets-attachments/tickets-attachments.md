# Tickets Attachments

The Tickets Attachments module provides the ticket-level metadata needed to explain where an attachment originated. It defines a small, dedicated GraphQL query, a source union, a response contract, and a presentation helper for labeling attachments that were added from chat.

The module is intentionally separate from the main ticket query. Attachment-source data is available only when the chat attachment backend is present, so the query is issued only when the `mingo-chat-attachments` feature flag is enabled.

## Purpose And Scope

Tickets Attachments answers one focused question for each file associated with a ticket: did the file arrive through chat, or was it uploaded directly to the ticket?

Its responsibilities are:

- Define `GET_TICKET_ATTACHMENT_SOURCES_QUERY`, which requests a ticket identifier and the identifier and source of each attachment.
- Model the supported source values as `CHAT` and `UPLOAD`.
- Represent nullable attachment results because a ticket may have no attachment collection in the response.
- Convert the `CHAT` source into the user-facing label `Added from chat`.
- Avoid coupling the attachment-source query to `GET_TICKET_QUERY`, whose schema can differ when the chat attachment backend is unavailable.

The module does not upload files, download files, render attachment previews, or mutate ticket state. Those concerns belong to the ticket and chat attachment flows that consume this contract.

## Architecture Overview

Tickets Attachments is a query-and-presentation boundary between the ticket interface and the AI agent's `/chat/graphql` endpoint. The feature flag controls whether the boundary is active, and the returned source metadata is reduced to a display label only for chat-originated files.

```mermaid
flowchart LR
    FeatureFlag["mingo-chat-attachments flag"] --> QueryGuard["Query activation"]
    QueryGuard --> AttachmentQuery["GET_TICKET_ATTACHMENT_SOURCES_QUERY"]
    AttachmentQuery --> ChatGraphQL["AI agent /chat/graphql"]
    ChatGraphQL --> SourceContract["TicketAttachmentSources"]
    SourceContract --> LabelHelper["ticketAttachmentSourceLabel"]
    LabelHelper --> AttachmentRow["Ticket attachment row"]
    TicketContract["Ticket attachment contract"] --> SourceContract
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `GET_TICKET_ATTACHMENT_SOURCES_QUERY` | Fetches the ticket identifier and attachment `id` and `source` fields. |
| `TicketAttachmentSource` | Restricts source metadata to `CHAT` or `UPLOAD`. |
| `TicketAttachmentSources` | Describes the query result: a ticket `id` and a nullable attachment list. |
| `ticketAttachmentSourceLabel` | Returns `Added from chat` for `CHAT`; returns no label for other or missing sources. |
| `mingo-chat-attachments` flag | Prevents the query from being sent when the backend does not support the attachment field. |

## GraphQL Contract

The query accepts one variable, `$id`, of type `ID!`, and requests the following shape:

```graphql
query GetTicketAttachmentSources($id: ID!) {
  ticket(id: $id) {
    id
    attachments {
      id
      source
    }
  }
}
```

The query is deliberately a separate document rather than an additional selection in `GET_TICKET_QUERY`. The attachment field exists only on deployments where the backend runs chat attachments. The AI agent rejects a whole GraphQL document when that document names a field unavailable in its schema, so keeping the selection isolated allows the rest of the ticket query to remain usable.

### Response Shape

The TypeScript response contract is equivalent to:

```typescript
interface TicketAttachmentSources {
  id: string
  attachments: Array<{
    id: string
    source: 'CHAT' | 'UPLOAD'
  }> | null
}
```

The `attachments` property is nullable. Consumers should treat `null` as an absent attachment collection rather than assuming that the ticket always returns an array.

## Source Semantics

`TicketAttachmentSource` has two supported values:

- `CHAT`: the file was sent in a chat.
- `UPLOAD`: the file was uploaded to the ticket.

Only `CHAT` receives a visible source label. `UPLOAD` intentionally produces no label, and an undefined source also produces no label. This keeps the row presentation quiet for the default upload path while making chat-originated files distinguishable.

```typescript
function ticketAttachmentSourceLabel(
  source: TicketAttachmentSource | undefined,
): string | undefined {
  return source === 'CHAT' ? 'Added from chat' : undefined
}
```

## Request And Data Flow

The normal flow is conditional. A ticket screen first determines whether chat attachments are enabled. If enabled, it sends the dedicated query with the ticket identifier, receives source metadata, and maps the source for display.

```mermaid
sequenceDiagram
    participant TicketView as Ticket view
    participant Flag as Feature flag
    participant Client as GraphQL client
    participant Agent as AI agent chat GraphQL
    participant Helper as Source label helper

    TicketView->>Flag: Check mingo-chat-attachments
    alt flag enabled
        TicketView->>Client: Request ticket attachment sources with ID
        Client->>Agent: Execute GetTicketAttachmentSources
        Agent-->>Client: Ticket ID and nullable attachment sources
        Client-->>TicketView: TicketAttachmentSources
        TicketView->>Helper: Map each attachment source
        Helper-->>TicketView: Added from chat or no label
    else flag disabled
        Flag-->>TicketView: Skip attachment-source query
    end
```

## Processing Rules

The module follows these rules when processing attachment metadata:

1. The query is feature-gated by `mingo-chat-attachments`.
2. The ticket identifier is required by GraphQL as `$id: ID!`.
3. Each returned attachment is identified by `id` and classified by `source`.
4. A `CHAT` source is presented as `Added from chat`.
5. An `UPLOAD` source is not given a source label.
6. An undefined source is also not given a source label.
7. A `null` attachment collection must be handled as no available attachment list.
8. The source query must remain separate from a broader ticket document that may run against a backend without chat attachment fields.

## Integration Boundaries

### Ticket Data

The module is part of the tickets domain and operates on attachment records associated with a ticket. It complements the ticket attachment types that represent attachment data, but it does not redefine upload payloads or ticket mutations.

### Chat Attachments

The `CHAT` classification describes files originating in chat. The module does not own chat composition, upload progress, attachment previews, or status polling. It consumes the persisted source value exposed by the AI agent's `/chat/graphql` schema.

### Presentation

`ticketAttachmentSourceLabel` is the only presentation transformation in this module. It deliberately returns an optional string so a consumer can omit the label when the source is `UPLOAD` or unavailable.

```mermaid
flowchart TD
    TicketId["Ticket ID"] --> FeatureCheck["Check feature flag"]
    FeatureCheck -->|"Enabled"| FetchSources["Fetch attachment IDs and sources"]
    FeatureCheck -->|"Disabled"| SkipSources["Do not issue query"]
    FetchSources --> HasList{{"Attachment list available?"}}
    HasList -->|"No"| EmptyState["No source metadata"]
    HasList -->|"Yes"| SourceValue{{"Source is CHAT?"}}
    SourceValue -->|"Yes"| ChatLabel["Show Added from chat"]
    SourceValue -->|"No"| NoLabel["Show no source label"]
```

## Operational Considerations

### Schema Compatibility

The most important operational constraint is schema compatibility. The attachment-source query must not be sent when the AI agent schema does not expose the attachment field. The feature flag is therefore part of the query's safety boundary, not merely a UI preference.

### Nullability

Consumers should distinguish between an empty list and `null`:

- An empty list, when returned, represents a present attachment collection with no items.
- `null` represents an unavailable or absent collection according to the response contract.

The source label helper also tolerates a missing source and returns `undefined`, preventing a missing classification from being displayed as a misleading chat label.

### Failure Handling

This module contains no retry, caching, upload, or error-display logic. The caller that executes the GraphQL request owns transport errors, feature-flag evaluation, and any fallback behavior. A safe fallback is to render the attachment without a source label when source metadata cannot be obtained.

## Testing Guidance

Tests for consumers of Tickets Attachments should cover the contract boundaries rather than assume that every ticket has chat metadata:

- The feature flag disabled path does not execute the query.
- The query uses the ticket identifier as the required `$id` variable.
- A `CHAT` attachment receives `Added from chat`.
- An `UPLOAD` attachment receives no source label.
- An undefined source receives no source label.
- A `null` attachment collection is accepted without attempting to iterate it.
- Multiple attachments preserve their individual identifiers and source values.
- A backend without chat attachment support does not receive a document that names the unsupported field.

## Source Reference

The implementation is in [`ticket-attachment-sources-query.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/attachments/ticket-attachment-sources-query.ts).

The module's core exported symbols are:

- `GET_TICKET_ATTACHMENT_SOURCES_QUERY`
- `TicketAttachmentSource`
- `TicketAttachmentSources`
- `ticketAttachmentSourceLabel`

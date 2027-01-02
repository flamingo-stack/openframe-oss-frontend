# Tickets External Ref

The Tickets External Ref module defines the frontend contract for reading a ticket's corresponding record in an external professional services automation (PSA) system. It contains one TypeScript data model and one GraphQL query used by the ticket experience to retrieve that reference independently from the main ticket query.

The module is intentionally small and narrowly scoped. It does not create, update, or delete external references. The PSA integration writes the reference through the External API; this module reads the stored value from the AI agent's `/chat/graphql` endpoint.

## Purpose And Responsibilities

The Tickets External Ref module is responsible for:

- Describing the external reference returned for a ticket.
- Identifying the external system that owns the counterpart record.
- Preserving the external identifier exactly as returned by the service.
- Representing an optional deep link to the external record.
- Providing a dedicated GraphQL document for fetching the reference by internal ticket ID.
- Keeping the ticket page compatible with older backends that do not expose the external-reference field in the main ticket document.

The module is not responsible for:

- Resolving PSA-specific URLs.
- Validating or normalizing external identifiers.
- Performing mutations against the PSA.
- Choosing how the reference is rendered in the ticket interface.
- Replacing the main ticket query or ticket domain types.

## Source Location

The implementation is in [`ticket-external-ref-query.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/external-ref/ticket-external-ref-query.ts).

## Architecture Overview

The module sits at the boundary between the ticket UI and the AI agent's GraphQL service. A caller supplies the application's ticket ID, the dedicated query requests only the external-reference projection, and the response is represented by `TicketExternalRef`.

```mermaid
flowchart TD
    TicketPage["Ticket Page"] -->|"ticket ID"| ExternalRefQuery["Get Ticket External Ref Query"]
    ExternalRefQuery -->|"GraphQL request"| ChatGraphql["AI Agent /chat/graphql"]
    ChatGraphql -->|"externalRef projection"| ExternalRefModel["TicketExternalRef"]
    ExternalRefModel -->|"system, externalId, optional url"| TicketPage
    PsaIntegration["PSA Integration"] -->|"writes through External API"| ChatGraphql
```

## Module Contents

The module exports two public artifacts.

| Artifact | Kind | Role |
| --- | --- | --- |
| `TicketExternalRef` | TypeScript interface | Describes the PSA counterpart associated with a ticket. |
| `GET_TICKET_EXTERNAL_REF_QUERY` | GraphQL document constant | Fetches a ticket ID and its external-reference fields. |

## Ticket External Ref Contract

`TicketExternalRef` has three fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `system` | `string` | The PSA name supplied by the integration, documented as lower case. |
| `externalId` | `string` | The identifier of the counterpart ticket in the PSA. |
| `url` | `string \| null` | A link to the counterpart ticket. It is `null` when the integration stored only the external number. |

The contract deliberately keeps `system` and `externalId` separate. Consumers can display or classify the originating PSA without parsing the external identifier. The nullable `url` also distinguishes “a reference exists, but no link was stored” from “the ticket has no external reference.”

### Data Invariants

The source contract establishes the following invariants:

1. `system` is always present and is supplied in lower case by the integration.
2. `externalId` is always present, including when no URL is available.
3. `url` may be absent as a usable link and is represented explicitly as `null`.
4. The module does not infer a URL from `system` and `externalId`.
5. The external reference is associated with a ticket returned by the GraphQL `ticket` field.

## GraphQL Query

`GET_TICKET_EXTERNAL_REF_QUERY` declares the following operation:

```graphql
query GetTicketExternalRef($id: ID!) {
  ticket(id: $id) {
    id
    externalRef {
      system
      externalId
      url
    }
  }
}
```

The query accepts one required variable, `$id`, with GraphQL type `ID!`. It requests the ticket's internal `id` alongside `externalRef`, which allows the response to remain associated with the requested ticket in a normalized client cache or query result.

### Query Shape

The response projection is intentionally limited:

```text
GetTicketExternalRef
└── ticket(id: ID!)
    ├── id
    └── externalRef
        ├── system
        ├── externalId
        └── url
```

No ticket title, status, requester, messages, attachments, or other ticket fields are requested. Those concerns belong to the ticket query and ticket-domain modules.

## Why The Reference Uses A Separate Query

The source comment documents a compatibility constraint: the AI agent rejects an entire GraphQL document when that document names a field unavailable on the connected backend. Because older backends may not expose `externalRef` in the main ticket query, adding the field there could prevent the ticket page from opening at all.

The dedicated query isolates that compatibility risk:

```mermaid
flowchart LR
    TicketRequest["Open Ticket"] --> MainQuery["Main Ticket Query"]
    MainQuery --> MainResult["Core Ticket Data"]
    MainResult --> ExternalQuery["Dedicated External Ref Query"]
    ExternalQuery --> RefAvailable{{"externalRef supported?"}}
    RefAvailable -->|"yes"| RefResult["External Reference"]
    RefAvailable -->|"no"| TicketStillLoads["Ticket Remains Available"]
    RefResult --> TicketStillLoads
```

This arrangement keeps external-reference retrieval an additive capability rather than a prerequisite for rendering the ticket page. The exact fallback behavior for a failed or unsupported query is owned by the caller; this module only provides the isolated document and its result type.

## Data Flow

1. A ticket-focused caller obtains the internal ticket ID.
2. The caller executes `GET_TICKET_EXTERNAL_REF_QUERY` against the AI agent's `/chat/graphql` endpoint.
3. The GraphQL service resolves the ticket and returns its `id` and `externalRef` projection.
4. The client maps the returned object to the `TicketExternalRef` shape.
5. The ticket experience may use `system`, `externalId`, and, when non-null, `url` to present the PSA association.
6. If only the number was stored, `url` remains `null`; the client must not synthesize a destination.

```mermaid
sequenceDiagram
    participant Page as Ticket Page
    participant Client as GraphQL Client
    participant Agent as AI Agent GraphQL
    participant Psa as PSA Integration Data
    Page->>Client: Request external reference with ticket ID
    Client->>Agent: GetTicketExternalRef(id)
    Agent->>Psa: Resolve ticket externalRef
    Psa-->>Agent: system, externalId, optional url
    Agent-->>Client: ticket id and externalRef
    Client-->>Page: TicketExternalRef result
```

## Integration Boundary

The module participates in a one-way read path:

- **Write side:** The PSA integration stores the reference through the External API.
- **Read side:** The frontend reads the stored reference through the AI agent's `/chat/graphql` endpoint.
- **Presentation side:** A ticket-page caller decides whether to display the PSA name, identifier, and link.

This separation means the frontend should treat the returned values as integration-owned data. In particular, it should not assume that every PSA uses the same identifier format or URL convention.

## Compatibility And Failure Considerations

### Older Backends

The dedicated document exists to avoid making the main ticket query depend on a field that older backends may not support. Callers should preserve the ticket page's primary loading path even when this supplemental query is unavailable.

### Missing URL

A `null` URL is a valid result. It means the integration stored the external number without a link. Consumers should render the identifier as non-clickable or use an appropriate text-only presentation rather than constructing a guessed URL.

### Missing External Reference

The interface describes the shape of an existing reference. The surrounding GraphQL response may still return no `externalRef` for a ticket. The caller should handle that absence according to its query-client conventions; this module does not define a second result wrapper or an error policy.

### System Naming

`system` is documented as lower case because it is named by the integration. Consumers should avoid case-sensitive display assumptions and should use a separate presentation mapping if a human-readable PSA label is required.

## Usage Pattern

A caller should pass the internal ticket ID as the GraphQL variable and consume the returned reference without deriving additional fields.

```typescript
const variables = { id: ticketId };

// Execute GET_TICKET_EXTERNAL_REF_QUERY with the caller's GraphQL client.
// Use data.ticket.externalRef when the response provides it.
```

The query constant is a raw GraphQL document. Transport configuration, authentication, caching, retries, and error handling are intentionally outside this module.

## Testing Guidance

Tests for callers of this module should cover the contract boundaries rather than PSA-specific implementation details:

- A reference with a lower-case `system`, an external identifier, and a URL.
- A reference whose `url` is `null`.
- A ticket response without an external reference.
- An older backend or mocked GraphQL response that rejects the supplemental field while the primary ticket data remains usable.
- Preservation of the exact `externalId` returned by the service.
- No URL synthesis when `url` is `null`.

The query itself should be checked for the required operation name, variable type, ticket ID, and all three external-reference fields: `system`, `externalId`, and `url`.

## Design Summary

Tickets External Ref is a compatibility-oriented read module. Its small surface area is deliberate: `TicketExternalRef` captures the integration-owned value, while `GET_TICKET_EXTERNAL_REF_QUERY` retrieves it independently from the main ticket document. Keeping those concerns isolated allows newer deployments to expose PSA links without making older ticket backends unable to serve the ticket page.

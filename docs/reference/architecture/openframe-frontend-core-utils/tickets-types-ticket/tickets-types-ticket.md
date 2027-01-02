# Tickets Types Ticket

The Tickets Types Ticket module defines the TypeScript contracts used by the ticketing domain in the OpenFrame frontend. It mirrors the backend GraphQL schema for ticket records, ticket mutations, attachments, notes, ownership, status transitions, linked knowledge-base content, and mutation error payloads.

This module is a type-only boundary. It does not fetch data, render user interfaces, validate inputs at runtime, or execute mutations. Ticket services, hooks, forms, boards, detail views, and GraphQL adapters can use these contracts to share a consistent representation of ticket data.

## Module Location and Scope

- **Source file:** `apps/web/src/app/(app)/tickets/types/ticket.types.ts`
- **Domain:** Ticket creation, retrieval, editing, assignment, status presentation, notes, attachments, and related articles
- **Primary integration style:** GraphQL response and mutation payload types
- **External type dependency:** `DialogOwnerEnum` and `Machine` are imported from the ticket dialog type definitions

The module contains sixteen named contracts and one status union. The contracts fall into four groups:

| Group | Types | Responsibility |
| --- | --- | --- |
| Ticket aggregate | `Ticket`, `TicketOwner`, `TicketUserInfo`, `TicketImage`, `TicketStatusRef` | Describe the ticket and its related display data |
| Ticket resources | `TicketAttachment`, `TempAttachment`, `TicketNote`, `KnowledgeBaseArticle` | Model files, notes, temporary uploads, and linked articles |
| GraphQL payloads | `UserError`, `TicketPayload`, `TempAttachmentPayload`, `TicketAttachmentUploadPayload`, `DeletePayload` | Represent mutation results and user-facing errors |
| Mutation inputs | `CreateTicketInput`, `UpdateTicketInput`, `AssignTicketInput`, `TicketIdInput` | Define variables accepted by ticket mutations |

## Architectural Role

The module sits between ticket-facing application code and the backend GraphQL schema. Consumers construct mutation inputs, receive payloads, and use the aggregate types to render list rows, boards, detail panels, notes, attachments, and assignment controls.

```mermaid
flowchart LR
    BackendSchema["Backend GraphQL Schema"] --> TicketTypes["Tickets Types Ticket"]
    TicketTypes --> QueryAdapters["Ticket Query Adapters"]
    TicketTypes --> MutationAdapters["Ticket Mutation Adapters"]
    TicketTypes --> TicketHooks["Ticket Hooks"]
    TicketTypes --> TicketViews["Ticket Lists and Detail Views"]
    DialogTypes["Ticket Dialog Types"] --> TicketTypes
    MachineRegistry["Device Registry Data"] --> TicketOwner
    TicketOwner["Resolved Ticket Ownership"] --> TicketTypes
```

The `Ticket` aggregate imports the dialog module's owner enum and machine type. A client-owned ticket may expose a resolved `machine` in addition to its raw `machineId`; this allows UI code to display the device that opened the ticket without changing the ownership discriminator.

## Domain Model

### Ticket Status

`TicketStatus` is a closed union of the system-level states currently understood by this frontend:

- `ACTIVE` — ticket is active
- `TECH_REQUIRED` — technical action or technician attention is required
- `ON_HOLD` — ticket is paused
- `RESOLVED` — ticket has been resolved
- `ARCHIVED` — ticket is archived

The union is distinct from `TicketStatusRef`. The union represents the known system status values, while `TicketStatusRef` represents a status definition returned with an identifier, display name, and color. A ticket can also expose `availableTransitions`, allowing consumers to render only the transitions supplied by the backend.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE
    ACTIVE --> TECH_REQUIRED
    ACTIVE --> ON_HOLD
    ACTIVE --> RESOLVED
    TECH_REQUIRED --> ACTIVE
    TECH_REQUIRED --> ON_HOLD
    ON_HOLD --> ACTIVE
    ON_HOLD --> RESOLVED
    RESOLVED --> ARCHIVED
    ARCHIVED --> [*]
```

The diagram illustrates the domain states represented by the type union. Actual allowed transitions are controlled by the backend and should be read from `availableTransitions` rather than inferred solely from this conceptual diagram. A pending approval can additionally restrict changes involving `TECH_REQUIRED`.

### Ticket Aggregate

`Ticket` is the central record. It combines identity, presentation, ownership, organizational context, assignment, tags, related resources, and timestamps.

| Field area | Important fields | Meaning |
| --- | --- | --- |
| Identity | `id`, `ticketNumber` | Stable identifier and human-oriented ticket number |
| Content | `title`, `description` | Ticket subject and optional description |
| State | `status`, `statusDefinition`, `availableTransitions` | Current state, display metadata, and permitted next states |
| Approval | `pendingApproval` | Latest pending tool-approval request, if one exists |
| Ownership | `owner`, `deviceId`, `deviceHostname` | Originating owner and optional device context |
| Organization | `organizationId`, `organizationName`, `organizationImage` | Customer or organization associated with the ticket |
| People | `reporterId`, `reporterName`, `assignedTo`, `assignedName`, `assignee` | Reporter and assigned technician information |
| Presentation | `assigneeImage`, `reporterImage`, `tags` | Images and categorization used by views |
| Related content | `attachments`, `notes`, `linkedArticles` | Ticket resources and knowledge-base relationships |
| Lifecycle | `createdAt`, `updatedAt`, `resolvedAt` | Creation, modification, and optional resolution timestamps |

Optional fields represent data that may not be selected by every GraphQL operation, is not applicable to every ticket, or is not yet available during an optimistic or partial response. Arrays such as `tags`, `attachments`, and `notes` are required and should be treated as present, including when empty.

### Ownership and People

`TicketOwner` identifies who or what owns the ticket through `DialogOwnerEnum`. It may contain:

- `machineId` for the originating machine
- `machine` as a resolved `Machine` object for client-owned tickets
- `userId` for a user-owned ticket

`TicketUserInfo` is the compact user projection used by attachments, notes, and assignee data. It contains only an `id`, `firstName`, and `lastName`, which keeps nested ticket responses small while supporting common display needs.

`TicketImage` carries an image URL, a source type, and an optional hash. Separate image fields on `Ticket` allow the UI to display distinct reporter, assignee, and organization imagery.

### Status Definitions and Approval

`TicketStatusRef` provides the display-oriented status shape:

```typescript
interface TicketStatusRef {
  id: string;
  name: string;
  color: string;
}
```

The `statusDefinition` field extends this shape with a `kind` value. `availableTransitions` contains status references without the `kind` extension. Consumers should use the backend-provided transition list instead of constructing transitions from status names.

`pendingApproval` is either `null`, absent, or an object containing an approval identifier and optional approval type. Its presence indicates that a tool-approval request is pending and can lock status changes to `TECH_REQUIRED`.

## Related Resources

### Attachments

`TicketAttachment` represents a persisted attachment. It contains the ticket relationship, file metadata, upload metadata, optional thumbnail data, and an optional compact uploader record.

`TempAttachment` represents an attachment staged before a ticket mutation completes. It contains an upload URL and creation timestamp but does not yet contain a `ticketId` or persisted uploader information. Temporary attachment identifiers are passed through `tempAttachmentIds` on create and update inputs.

```mermaid
sequenceDiagram
    participant Composer as Ticket Composer
    participant Upload as Attachment Upload Flow
    participant Types as Tickets Types Ticket
    participant Mutation as Ticket Mutation
    participant View as Ticket Detail View
    Composer->>Upload: Select file
    Upload-->>Composer: Temporary attachment identifier and upload URL
    Composer->>Mutation: Submit tempAttachmentIds
    Mutation-->>View: TicketAttachment in TicketPayload
    View->>View: Render file metadata and optional thumbnail
```

`TicketAttachmentUploadPayload` supports an upload operation that may return a persisted attachment, an upload URL, and user errors. Because both `attachment` and `uploadUrl` are nullable, consumers must handle partial or failed responses rather than assuming that a successful transport response contains a completed attachment.

### Notes

`TicketNote` stores a ticket-scoped note with content, author identity, optional author details, and creation and update timestamps. The required `authorId` remains available even when the optional `author` projection was not selected.

### Knowledge-Base Articles

`KnowledgeBaseArticle` is the compact linked-article representation. Its `status` is restricted to `DRAFT` or `PUBLISHED`. The optional `linkedArticles` field on `Ticket` allows a query to omit article data when a view does not need it.

## GraphQL Payload Contracts

All mutation payloads expose `userErrors`. These errors are application-level failures returned by the GraphQL operation and should be displayed or mapped to form fields independently of transport-level failures.

`UserError` contains:

- `message`, which is required and suitable for human-readable feedback
- `field`, an optional list identifying affected input fields
- `code`, an optional nullable machine-readable error code

The payload contracts use nullable resource fields to distinguish a response with errors from a response containing a created or updated resource:

| Payload | Resource fields | Typical use |
| --- | --- | --- |
| `TicketPayload` | `ticket: Ticket \| null` | Create or update a ticket |
| `TempAttachmentPayload` | `tempAttachment: TempAttachment \| null` | Stage a temporary upload |
| `TicketAttachmentUploadPayload` | `attachment: TicketAttachment \| null`, `uploadUrl: string \| null` | Upload or finalize an attachment |
| `DeletePayload` | No resource field | Delete a ticket or related record |

```mermaid
flowchart TD
    MutationRequest["GraphQL Mutation Request"] --> Payload["Mutation Payload"]
    Payload --> Errors["userErrors"]
    Payload --> Resource["Nullable Resource"]
    Errors --> ErrorHandling["Map message, field, and code"]
    Resource --> SuccessHandling["Update ticket state or cache"]
    Errors --> Partial["Resource may be absent or partial"]
```

A consumer should inspect `userErrors` before treating a nullable resource as successful. The presence of a transport response alone is not sufficient evidence that the mutation completed.

## Mutation Inputs

### CreateTicketInput

`CreateTicketInput` contains the fields needed to create a ticket:

- Required `title`
- Optional `description`, `statusId`, `deviceId`, `organizationId`, and `assigneeId`
- Optional incident linkage through `insightId` or `insightGroupId`
- Optional related device identifiers through `assignedDeviceIds`
- Optional `tagIds`, `linkedArticleIds`, and `tempAttachmentIds`
- Optional `requesterId` for the person who raised the ticket at the customer

`assignedDeviceIds` accepts global or raw machine identifiers and is bounded by the domain's `MAX_TICKET_DEVICES` constraint. That limit is documented in the type comment but is not enforced by this TypeScript interface at runtime.

### UpdateTicketInput

`UpdateTicketInput` requires the ticket `id` and makes all editable properties optional. Nullable `deviceId`, `organizationId`, `assigneeId`, and `requesterId` explicitly clear an existing relationship. Omitting one of these fields preserves the existing value.

This creates an important distinction:

| Input value | Meaning |
| --- | --- |
| Field omitted | Do not change the existing relationship |
| Field set to an identifier | Set or replace the relationship |
| Nullable field set to `null` | Clear the relationship |

The input supports title, description, device, organization, assignee, requester, tags, and temporary attachments. It does not directly update status; status changes should use the ticket status transition mechanisms represented by the ticket's status fields and related services.

### Assignment and Identifier Inputs

`AssignTicketInput` is a focused input containing a ticket `id` and required `assigneeId`. It is appropriate for assignment-specific mutations where the rest of the ticket should remain unchanged.

`TicketIdInput` is the minimal identifier input for operations that need only a ticket id, such as delete or other ticket-scoped actions.

## Create and Update Flow

```mermaid
flowchart LR
    Form["Ticket Form"] --> CreateInput["CreateTicketInput"]
    Form --> UpdateInput["UpdateTicketInput"]
    CreateInput --> CreateMutation["Create Mutation"]
    UpdateInput --> UpdateMutation["Update Mutation"]
    CreateMutation --> CreatePayload["TicketPayload"]
    UpdateMutation --> UpdatePayload["TicketPayload"]
    CreatePayload --> TicketAggregate["Ticket"]
    UpdatePayload --> TicketAggregate
    TicketAggregate --> Board["Board and List Views"]
    TicketAggregate --> Detail["Ticket Detail View"]
```

A create flow may stage attachments first, then submit their temporary identifiers with the ticket input. An update flow can add or replace temporary attachments while preserving existing fields by omission. Both flows must account for nullable resources and `userErrors`.

## Consumer Guidance

### Reading a Ticket Safely

1. Treat `status` as a known system status, but use `statusDefinition` for display metadata when available.
2. Use `availableTransitions` as the source of permitted status actions.
3. Check `pendingApproval` before presenting a status action that could conflict with a pending approval.
4. Prefer `assignee`, `reporterImage`, and related projections when present; fall back to scalar names or identifiers when a query selected fewer fields.
5. Render `attachments` and `notes` as required arrays, including the empty state.
6. Treat `linkedArticles` as optional because article data may not be selected.
7. Use `resolvedAt` only when present; a missing value does not necessarily mean the ticket is malformed.

### Handling Mutations

1. Build the narrowest input for the operation being performed.
2. Preserve the difference between omitted and `null` fields in update variables.
3. Inspect `userErrors` before updating local state or closing a form.
4. Use `field` to associate errors with form controls when available.
5. Use `code` for stable programmatic handling only when the operation selected it and the value is non-null.
6. Treat nullable resource fields as nullable even when the request itself completed successfully.

### Type Boundary Considerations

These interfaces describe compile-time shapes only. They do not:

- Enforce required fields in JavaScript at runtime
- Enforce `MAX_TICKET_DEVICES`
- Verify timestamp formatting
- Verify that URLs are reachable
- Ensure that identifiers refer to existing records
- Guarantee that optional nested projections were selected by a particular query

Runtime validation, GraphQL selection sets, authorization, and transition policy remain responsibilities of the API and the consuming application layers.

## Dependency and Data Relationships

```mermaid
classDiagram
    class Ticket {
        +string id
        +number ticketNumber
        +string title
        +TicketStatus status
        +TicketOwner owner
        +TicketAttachment[] attachments
        +TicketNote[] notes
        +KnowledgeBaseArticle[] linkedArticles
    }
    class TicketOwner {
        +DialogOwnerEnum type
        +string machineId
        +Machine machine
        +string userId
    }
    class TicketAttachment {
        +string id
        +string ticketId
        +string fileName
        +number fileSize
        +TicketUserInfo uploader
    }
    class TicketNote {
        +string id
        +string ticketId
        +string content
        +TicketUserInfo author
    }
    class TicketUserInfo {
        +string id
        +string firstName
        +string lastName
    }
    class KnowledgeBaseArticle {
        +string id
        +string title
        +ArticleStatus status
    }
    Ticket --> TicketOwner : has owner
    Ticket "1" --> "0..*" TicketAttachment : includes
    Ticket "1" --> "0..*" TicketNote : includes
    Ticket "1" --> "0..*" KnowledgeBaseArticle : links
    TicketAttachment "0..1" --> TicketUserInfo : uploaded by
    TicketNote "0..1" --> TicketUserInfo : authored by
```

The relationships in this diagram describe the nested TypeScript shapes. Actual GraphQL cardinality and field selection depend on the operation that supplies the data.

## Extension and Maintenance Notes

When the backend schema changes, update this module as a coordinated contract change:

1. Add or revise the status union when new system statuses are introduced.
2. Keep nullable fields nullable when the backend can omit or clear them.
3. Preserve optional nested projections for fields that are query-dependent.
4. Update input comments when backend constraints such as device limits change.
5. Add machine-readable error fields without removing `message`, `field`, or existing compatibility fields unless all consumers are migrated.
6. Keep temporary upload types separate from persisted attachment types so staged data cannot be mistaken for ticket-owned data.
7. Verify that status transition behavior remains backend-driven through `availableTransitions` and approval state.

In summary, the Tickets Types Ticket module is the shared type contract for ticket lifecycle data. Its central `Ticket` aggregate connects ownership, people, status, resources, and organization context, while the input and payload types provide a predictable boundary for GraphQL mutations and their error handling.

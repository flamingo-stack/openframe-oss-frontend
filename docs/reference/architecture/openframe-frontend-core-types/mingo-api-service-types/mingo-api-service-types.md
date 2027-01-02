# Mingo Api Service Types

The Mingo Api Service Types module defines the input contract used when the web application opens a new Mingo administrator dialog. Its primary public type is `CreateMingoDialogOptions`, an intentionally small options object that lets callers associate a dialog with a stored insight or declare the entity that the dialog is intended to create.

The type is declared beside the Mingo API mutations in [`mingo-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/services/mingo-api-service.ts). Although this module is represented in the type index as one component, the type participates in a larger mutation boundary: Mingo hooks translate caller input into ticket-service requests, and React Query manages the asynchronous mutation lifecycle.

## Module Purpose

Mingo Api Service Types provides a compile-time boundary for dialog creation. It distinguishes two optional pieces of context:

- `insightId` associates the new dialog with a previously stored incident insight.
- `intent` tells the server which entity the dialog is opened to create and allows the server to provide an appropriate greeting.

Both properties are optional. An empty options object, or no argument at all, represents an ordinary administrator chat.

The type does not perform validation, network communication, state management, or user notification. Those responsibilities remain in the surrounding Mingo service hooks and the ticket service.

## Architecture Overview

The type sits between Mingo-facing UI code and the dialog-creation mutation. The surrounding service supplies the fixed administrator agent type, while the options object supplies optional dialog context.

```mermaid
flowchart LR
    Caller["Mingo UI Caller"] --> Options["CreateMingoDialogOptions"]
    Options --> Hook["useCreateDialogMutation"]
    Hook --> Request["ticketService.createDialog"]
    Request --> Server["AI Agent GraphQL Commands"]
    Server --> Dialog["Raw Dialog ID"]
    Dialog --> Hook
```

## Public Contract

### Create Mingo Dialog Options

`CreateMingoDialogOptions` is an interface with two optional fields:

| Field | Type | Optional | Meaning |
|---|---|---:|---|
| `insightId` | `string` | Yes | The stored insight identifier when the conversation concerns an incident. |
| `intent` | `DialogIntent` | Yes | The entity the dialog is opened to create. The server uses this intent when greeting the user. |

The source contract is equivalent to:

```typescript
export interface CreateMingoDialogOptions {
  insightId?: string;
  intent?: DialogIntent;
}
```

`DialogIntent` is imported from the tickets constants module. The Mingo Api Service Types module therefore delegates the allowed intent vocabulary to the ticket-domain contract instead of duplicating it.

## Dialog Creation Flow

The `useCreateDialogMutation` hook consumes the interface as the mutation input. The hook defaults the argument to an empty object, always supplies `agentType: 'ADMIN'`, and conditionally includes `insightId` and `intent` only when they are present.

```mermaid
flowchart TD
    Start["Caller Starts Dialog"] --> Input["Receive Optional CreateMingoDialogOptions"]
    Input --> Agent["Set agentType to ADMIN"]
    Agent --> Insight{{"insightId provided?"}}
    Insight -->|"Yes"| AddInsight["Include insightId"]
    Insight -->|"No"| Intent{{"intent provided?"}}
    AddInsight --> Intent
    Intent -->|"Yes"| AddIntent["Include intent"]
    Intent -->|"No"| Create["Call ticketService.createDialog"]
    AddIntent --> Create
    Create --> Result["Resolve with Raw Dialog ID"]
```

This conditional construction is significant for compatibility with the service boundary: ordinary chats do not receive empty context fields, while incident and entity-creation chats receive only the context that the caller supplied.

## Component Interaction

The module is used by the Mingo API service file, which contains several React Query mutations. Only the dialog creation mutation consumes `CreateMingoDialogOptions`; the other mutations use their own scalar or object inputs.

```mermaid
flowchart TD
    Service["Mingo API Service"] --> Create["useCreateDialogMutation"]
    Service --> Send["useSendMessageMutation"]
    Service --> Approve["useApproveRequestMutation"]
    Service --> Stop["useStopGenerationMutation"]
    Service --> Reject["useRejectRequestMutation"]
    Create --> CreateOptions["CreateMingoDialogOptions"]
    Send --> SendContext["SendMessageContext"]
    Create --> Ticket["ticketService"]
    Send --> Ticket
    Approve --> Ticket
    Stop --> Ticket
    Reject --> Ticket
```

`SendMessageContext` is a neighboring ticket-service contract rather than part of this module. It carries message context such as attached entities, the current view, recent views, page and list context, attachment identifiers, and an optional playbook. Keeping that contract separate prevents dialog-opening options from being confused with message-sending context.

## Runtime Dependencies

The type itself is erased at runtime. Its operational behavior comes from the service code around it:

1. **React Query** supplies `useMutation`, which exposes the mutation state and executes the asynchronous mutation function.
2. **The ticket service** creates the dialog and returns the raw dialog identifier.
3. **The tickets constants module** supplies `DialogIntent` and the administrator `CHAT_TYPE` used by related operations.
4. **The frontend core hooks package** supplies `useToast` for approval and rejection failures in the same service file. It is not required by `CreateMingoDialogOptions` or the dialog-creation mutation.

```mermaid
flowchart LR
    Types["Mingo Api Service Types"] -->|"compile-time intent contract"| Service["Mingo API Service"]
    ReactQuery["React Query"] -->|"mutation lifecycle"| Service
    TicketConstants["Tickets Constants"] -->|"DialogIntent and chat types"| Service
    TicketService["Ticket Service"] -->|"dialog and message operations"| Service
    CoreHooks["Frontend Core Hooks"] -->|"toast notifications"| Service
```

## Usage Patterns

### Ordinary Administrator Chat

Because every field is optional, a caller can open a normal Mingo chat without supplying dialog-specific context.

```typescript
const mutation = useCreateDialogMutation();

mutation.mutate();
```

The hook treats the missing argument as an empty options object and sends an administrator dialog request without `insightId` or `intent`.

### Incident-Related Chat

Use `insightId` when the dialog should be associated with a stored incident insight.

```typescript
mutation.mutate({
  insightId: storedInsightId,
});
```

The identifier should be the server-recognized stored insight identifier. This interface does not verify that the identifier exists; that responsibility belongs to the service or server boundary.

### Entity-Creation Chat

Use `intent` when the dialog is opened to create a particular entity.

```typescript
mutation.mutate({
  intent: selectedDialogIntent,
});
```

The value must be one of the `DialogIntent` values exported by the tickets domain. Callers should use the domain type rather than casting arbitrary strings.

### Combined Context

The two options can be supplied together when an entity-creation conversation is also grounded in a stored insight.

```typescript
mutation.mutate({
  insightId: storedInsightId,
  intent: selectedDialogIntent,
});
```

The interface does not define precedence between the fields. Both are forwarded when present, leaving interpretation to the dialog-creation service and server.

## Mutation Boundary

The service creates the request by merging a fixed administrator agent type with the optional fields:

```typescript
const createOptions = {
  agentType: 'ADMIN',
  ...(insightId && { insightId }),
  ...(intent && { intent }),
};
```

The resulting request is passed to `ticketService.createDialog`. The mutation resolves to the raw dialog ID, which callers can use to load or subscribe to the newly created dialog through the surrounding Mingo chat flow.

```mermaid
sequenceDiagram
    participant UI as Mingo UI
    participant Mutation as Create Dialog Mutation
    participant Ticket as Ticket Service
    participant Server as AI Agent Server
    UI->>Mutation: mutate optional dialog options
    Mutation->>Mutation: Add ADMIN agent type
    Mutation->>Mutation: Add supplied insight and intent fields
    Mutation->>Ticket: createDialog request
    Ticket->>Server: Create administrator dialog
    Server-->>Ticket: Raw dialog ID
    Ticket-->>Mutation: Mutation result
    Mutation-->>UI: Raw dialog ID
```

## Design Characteristics

### Optional Context Is Explicit

The interface models the three supported invocation shapes without introducing separate types:

- no options for an ordinary chat,
- `insightId` for an incident-grounded chat,
- `intent` for an entity-creation chat,
- or both fields when both contexts apply.

### Domain Vocabulary Is Reused

`DialogIntent` comes from the tickets domain. This avoids a second, potentially divergent definition of valid dialog intents in the Mingo area.

### Request Construction Is Centralized

Callers provide only dialog-specific context. The hook owns the administrator agent designation and the conditional request shaping, so UI components do not need to know the lower-level ticket-service request format.

### Type And Runtime Responsibilities Are Separate

`CreateMingoDialogOptions` documents and checks the shape of caller input during development. It does not guarantee runtime validity, perform authorization, or confirm that an insight exists. Those concerns must be handled by the service and server layers.

## Error And Lifecycle Considerations

`CreateMingoDialogOptions` has no error fields and no lifecycle callbacks. Errors from dialog creation are surfaced through the React Query mutation returned by `useCreateDialogMutation`; callers should use that mutation's status and error state when deciding how to render loading or failure feedback.

The toast behavior shown in the same service file applies to approval and rejection mutations, not to dialog creation. A consumer should not assume that creating a dialog automatically displays a toast on failure.

## Maintenance Guidance

When changing this contract:

1. Update the interface documentation and any callers that construct dialog options.
2. Preserve the use of the shared `DialogIntent` type unless the ticket-domain contract is intentionally changing.
3. Check the request construction in `useCreateDialogMutation` so optional fields remain omitted when they are not supplied.
4. Verify consumers that depend on the mutation result continue to receive the raw dialog ID.
5. Keep message-only fields in `SendMessageContext`; do not add them to `CreateMingoDialogOptions` unless the dialog-creation API itself requires them.

## Source Summary

- **Source file:** `apps/web/src/app/(app)/mingo/services/mingo-api-service.ts`
- **Primary type:** `CreateMingoDialogOptions`
- **Primary consumer:** `useCreateDialogMutation`
- **Request delegate:** `ticketService.createDialog`
- **Result:** Raw dialog ID
- **Scope:** Compile-time input contract for Mingo administrator dialog creation

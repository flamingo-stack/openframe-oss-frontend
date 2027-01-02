# Remote Session Chat Service Types

The Remote Session Chat Service Types module defines the service contract and result shape for reading the conversational transcript associated with a remote support session. It is intentionally small: the module does not fetch data, transform API responses, or render messages. Instead, it gives transport implementations and consumers a stable TypeScript boundary for requesting a dialog history.

The contract is implemented by the Remote Session Chat API Service, while the message model comes from the Remote Session Chat Types module. The source is [`remote-session-chat-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/devices/services/remote-session-chat-service.ts).

## Responsibilities

The module has two responsibilities:

- Define `RemoteSessionChatHistory`, the oldest-first collection returned for a dialog.
- Define `IRemoteSessionChatService`, the asynchronous service interface used to retrieve that collection.

It does not define the wire format for the underlying ticket or chat API. That conversion belongs to the API-backed implementation, which adapts provider messages into `RemoteSessionChatMessage` values.

## Module Architecture

```mermaid
flowchart LR
    Consumer["Remote Session Consumer"] -->|"history(dialogId)"| Contract["IRemoteSessionChatService"]
    ApiService["Remote Session Chat API Service"] -.->|"implements"| Contract
    ApiService -->|"returns"| History["RemoteSessionChatHistory"]
    History -->|"contains"| Message["RemoteSessionChatMessage"]
    Message --> MessageTypes["Remote Session Chat Types"]
    ApiService -->|"reads and transforms"| TicketService["Ticket Chat Service"]
```

`IRemoteSessionChatService` is the dependency-inversion boundary. Consumers depend on the interface rather than a specific HTTP, GraphQL, or ticket-service implementation. The API service is one implementation of that boundary and returns the history shape defined here.

## Core Types

### Remote Session Chat History

`RemoteSessionChatHistory` is the result envelope for a history request:

```typescript
export interface RemoteSessionChatHistory {
  /** Oldest first. */
  messages: RemoteSessionChatMessage[];
}
```

The `messages` array contains the transcript lines for one remote-session dialog. The ordering guarantee is part of the public contract: index zero is the oldest available line, and later entries are progressively newer.

The envelope is deliberately extensible. Additional metadata could be added later without changing the meaning of the existing `messages` field, although current consumers should rely only on the fields defined by the interface.

### Remote Session Chat Service

`IRemoteSessionChatService` exposes one operation:

```typescript
export interface IRemoteSessionChatService {
  /** The people's lines the session dialog holds. */
  history(dialogId: string): Promise<RemoteSessionChatHistory>;
}
```

The method accepts a dialog identifier and returns a `Promise`. This communicates three expectations:

- A dialog is the lookup boundary; callers must provide its identifier.
- Retrieval is asynchronous and may involve a remote service.
- The resolved value always uses the normalized `RemoteSessionChatHistory` shape.

Failures are represented through normal promise rejection. The interface does not prescribe an error class, retry policy, pagination strategy, or caching policy. Those concerns belong to the implementation and its callers.

## Message Model Boundary

The history type imports `RemoteSessionChatMessage` from the neighboring Remote Session Chat Types module. The message model distinguishes the author role from the display name and timestamp:

```typescript
type RemoteSessionChatAuthor = 'technician' | 'user';

interface RemoteSessionChatMessage {
  id: string;
  author: RemoteSessionChatAuthor;
  authorName: string;
  sentAt: string;
  body: string;
}
```

The service-types module therefore owns the collection and service boundary, while the message-types module owns individual transcript records. In particular, `authorName` is presentation-ready: technician messages use the technician name, while end-user messages use the designated user label. `sentAt` is an ISO timestamp and should be parsed or formatted by the consuming presentation layer rather than changed by the service contract.

## Request And Response Flow

```mermaid
sequenceDiagram
    participant Consumer as Remote Session Consumer
    participant Service as IRemoteSessionChatService
    participant Adapter as Remote Session Chat API Service
    participant Backend as Ticket Chat Service
    Consumer->>Service: history(dialogId)
    Service->>Adapter: Resolve dialog history
    Adapter->>Backend: Fetch client chat messages
    Backend-->>Adapter: Newest-first page
    Adapter->>Adapter: Normalize rows and reverse order
    Adapter-->>Service: RemoteSessionChatHistory
    Service-->>Consumer: Oldest-first messages
```

The current API-backed implementation follows this normalization pattern:

1. It requests messages for the supplied dialog identifier.
2. It uses the client chat category and a bounded history page.
3. It receives provider pages in newest-first order.
4. It expands participant lines into `RemoteSessionChatMessage` records.
5. It reverses the resulting page so the service contract returns oldest-first history.

This ordering conversion is important. A consumer should not reverse the array again unless it is intentionally changing the display order.

## Component Interaction

```mermaid
flowchart TD
    Dialog["Remote Session Dialog"] -->|"dialogId"| HistoryCall["history(dialogId)"]
    HistoryCall --> Contract["IRemoteSessionChatService"]
    Contract --> Implementation["API Implementation"]
    Implementation --> Fetch["Fetch Client Chat Page"]
    Fetch --> Normalize["Normalize Participant Lines"]
    Normalize --> Order["Reverse To Oldest First"]
    Order --> Envelope["RemoteSessionChatHistory"]
    Envelope --> Render["Transcript Consumer"]
```

The interaction boundary keeps transport-specific details out of the transcript consumer. A UI, recording viewer, or session detail feature can request history without knowing which backend service supplied it or how provider rows were expanded.

## Ordering And Identity Semantics

### Ordering

`RemoteSessionChatHistory.messages` is oldest first. This supports chronological rendering and makes append-oriented consumers straightforward: newer messages appear later in the array.

The guarantee applies to the messages returned for the requested history page. It does not, by itself, promise that the page contains the complete lifetime transcript. Completeness depends on the implementation's fetch limit and backend pagination behavior.

### Identity

Each normalized message has an `id`. For a provider row containing one person line, the provider row identifier can be used directly. When one provider row contains multiple person lines, the API adapter derives distinct identifiers by appending each line's index to the row identifier. Consumers can therefore use `id` as a stable rendering key within the returned history while still distinguishing multiple lines originating from one row.

### Author Roles

The message author role is constrained to two values:

- `technician`: a support technician authored the line.
- `user`: the remote-session end user authored the line.

The role is more reliable for behavior and styling than comparing display names. Display names can vary, while the role is a closed union.

## Usage Pattern

A consumer should depend on the interface and preserve the ordering contract:

```typescript
async function loadRemoteSessionTranscript(
  chatService: IRemoteSessionChatService,
  dialogId: string,
): Promise<RemoteSessionChatMessage[]> {
  const history = await chatService.history(dialogId);
  return history.messages;
}
```

For rendering, use the message identifier as the key and the author role for role-specific presentation:

```typescript
function describeMessage(message: RemoteSessionChatMessage): string {
  const role = message.author === 'technician' ? 'Technician' : 'User';
  return `${role}: ${message.body}`;
}
```

These examples show the intended dependency direction: the consumer receives an `IRemoteSessionChatService`, not a concrete API client, and treats the returned messages as already normalized and chronologically ordered.

## Error And Lifecycle Considerations

The contract leaves operational policy to the caller and implementation. A production consumer should account for:

- Rejected promises caused by authorization, network, backend, or dialog-lookup failures.
- Empty histories, represented by `messages: []` rather than a different result type.
- Loading state while the promise is pending.
- Repeated requests when a dialog changes or a session is reopened.
- The possibility that a bounded history page does not represent every historical line.

The interface does not expose cancellation. If a consumer can outlive a request, it should manage stale responses at its own lifecycle boundary.

## Design Constraints

- Keep provider-specific response types out of `IRemoteSessionChatService`.
- Preserve oldest-first ordering when implementing the interface.
- Return normalized `RemoteSessionChatMessage` values rather than raw backend rows.
- Use `dialogId` as the lookup key and do not silently substitute a device or session identifier.
- Treat `author` as the semantic role and `authorName` as display data.
- Keep timestamp formatting outside the service-types module.

## Relationship To Neighboring Components

The service-types module is part of the remote-session chat slice of the device experience:

- **Remote Session Chat Types** defines `RemoteSessionChatMessage`, `RemoteSessionChatAuthor`, and related participant data used by the history envelope.
- **Remote Session Chat API Service** implements `IRemoteSessionChatService` and performs provider-specific fetching and normalization.
- **Remote Session Chat Service** is the contract layer documented here and is imported by the API service implementation.

The source location for the contract is [`apps/web/src/app/(app)/devices/services/remote-session-chat-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/devices/services/remote-session-chat-service.ts). The message definitions are in [`apps/web/src/app/(app)/devices/types/remote-session-chat.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/devices/types/remote-session-chat.ts).

## Summary

Remote Session Chat Service Types provides a narrow, stable abstraction for remote-session transcript retrieval. `IRemoteSessionChatService.history` accepts a dialog identifier and asynchronously returns `RemoteSessionChatHistory`. The returned messages are normalized `RemoteSessionChatMessage` values in oldest-first order, allowing consumers to focus on session presentation and behavior instead of backend transport and row-shaping details.

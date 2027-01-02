# Remote Session Chat Api Service Types

The Remote Session Chat Api Service Types module adapts persisted client-chat records into the transcript model used by remote-session chat consumers. It is a read-only boundary: it retrieves a page of dialog messages through `ticketService`, extracts human-authored participant lines, normalizes their authors and timestamps, and returns them in chronological order.

The module does not implement the live remote-session chat transport. Live sessions are handled by the chat engine; this service reconstructs the chat transcript left behind by a completed or recorded session.

## Purpose And Scope

The module provides one public service implementation:

- `RemoteSessionChatApiService` implements `IRemoteSessionChatService`.
- `remoteSessionChatApiService` is the shared instantiated service exported to callers.
- `history(dialogId)` loads and normalizes persisted messages for one dialog.

The module owns the translation between the persisted dialog-history representation and the remote-session representation. It deliberately excludes system notices and assistant turns because the transcript model represents participant conversation rather than every event in the underlying dialog.

## Source Location

The implementation is located at [`remote-session-chat-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-session-chat-api-service.ts).

## Architecture Overview

The service sits between the ticket-backed dialog history and remote-session chat consumers. Its dependencies provide the protocol parser, chat-type discriminator, ticket message retrieval, and output contracts.

```mermaid
flowchart LR
    Consumer["Remote Session Transcript Consumer"] --> Service["RemoteSessionChatApiService"]
    Service --> TicketService["ticketService.fetchMessages"]
    TicketService --> DialogStore["Persisted Dialog Messages"]
    Service --> ChatType["Client Chat Type"]
    Service --> Protocol["participantLinesOfRow"]
    Service --> Output["RemoteSessionChatHistory"]
    Protocol --> Output
```

### Module Responsibilities

| Area | Responsibility |
| --- | --- |
| Retrieval | Requests up to 50 persisted client-chat messages for a dialog. |
| Protocol interpretation | Uses `participantLinesOfRow` as the single reader for participant lines. |
| Filtering | Drops system lines and therefore excludes system notices and assistant turns. |
| Normalization | Converts each retained line into a `RemoteSessionChatMessage`. |
| Ordering | Reverses the newest-first API page so the returned transcript is oldest-first. |
| Instantiation | Exports a reusable `remoteSessionChatApiService` instance. |

## Core Components

### RemoteSessionChatApiService

`RemoteSessionChatApiService` implements `IRemoteSessionChatService` and exposes the asynchronous `history` operation.

```typescript
class RemoteSessionChatApiService implements IRemoteSessionChatService {
  async history(dialogId: string): Promise<RemoteSessionChatHistory>
}
```

The class has no mutable instance state. Configuration is expressed through constants in the module, so multiple callers can safely use the exported singleton.

### `history`

The `history` method performs four operations:

1. Calls `ticketService.fetchMessages` with the supplied `dialogId`.
2. Restricts retrieval to `CHAT_TYPE.CLIENT` and a page size of 50.
3. Reverses the returned page because the source API is newest-first.
4. Expands every persisted dialog message into zero or more participant messages and returns the flattened result.

```typescript
const page = await ticketService.fetchMessages({
  dialogId,
  chatType: CHAT_TYPE.CLIENT,
  limit: 50,
});

return {
  messages: [...page.messages].reverse().flatMap(rowsOf),
};
```

The copied array before `reverse()` avoids mutating the page returned by `ticketService`.

### `rowsOf`

`rowsOf` converts one `DialogHistoryMessage` into transcript messages:

- It reads participant lines through `participantLinesOfRow(message)`.
- It retains only lines whose author is not `system`.
- It preserves the participant author value of `user` or `technician`.
- It uses the parent dialog message ID when there is one retained line.
- It appends `:<index>` when one persisted message contains multiple retained lines, ensuring stable distinct IDs.
- It assigns the parent message's `createdAt` value to every derived line.
- It uses the configured end-user label for `user` lines.
- It uses the participant-provided name for technician lines, falling back to `Technician` when no name is available.

A persisted message can therefore produce no transcript rows, one row, or multiple rows.

### `isPersonLine`

`isPersonLine` is a type guard and filter predicate. Its rule is intentionally narrow: every author other than `system` is treated as a person line. This allows TypeScript to narrow the retained line to a participant whose author is `user` or `technician` before the output object is constructed.

## Data Model Transformation

The service transforms a source row and its participant lines into the output shape below. The exact field types remain defined by the imported contracts, but the mapping is explicit in the implementation.

| Output field | Source or rule |
| --- | --- |
| `id` | Parent message ID, or parent ID plus participant-line index when multiple lines are retained. |
| `author` | Participant line author. |
| `authorName` | End-user constant for `user`; line name or `Technician` for `technician`. |
| `sentAt` | Persisted message `createdAt`. |
| `body` | Participant line `text`. |

The transformation is many-to-many at the message boundary: one persisted message may be omitted, represented once, or expanded into several transcript messages.

## Data Flow

```mermaid
flowchart TD
    Start["Dialog ID"] --> Fetch["Fetch Client Chat Page"]
    Fetch --> Newest["Messages In Newest-First Order"]
    Newest --> Reverse["Copy And Reverse Page"]
    Reverse --> Parse["Read Participant Lines"]
    Parse --> Filter{"System Line?"}
    Filter -->|"Yes"| Drop["Discard Line"]
    Filter -->|"No"| Normalize["Normalize Person Line"]
    Normalize --> Identity["Assign Stable Transcript ID"]
    Identity --> Name["Resolve Display Name"]
    Name --> Flatten["Flatten Derived Rows"]
    Drop --> Flatten
    Flatten --> Result["Chronological Remote Session Chat History"]
```

## Request And Response Flow

```mermaid
sequenceDiagram
    participant Caller as Transcript Consumer
    participant Service as RemoteSessionChatApiService
    participant Ticket as ticketService
    participant Protocol as Chat Protocol Reader
    Caller->>Service: history(dialogId)
    Service->>Ticket: fetchMessages(dialogId, client chat, limit 50)
    Ticket-->>Service: Newest-first dialog page
    Service->>Service: Copy page and reverse messages
    loop Each persisted message
        Service->>Protocol: participantLinesOfRow(message)
        Protocol-->>Service: Participant lines
        Service->>Service: Remove system lines and map people lines
    end
    Service-->>Caller: Chronological RemoteSessionChatHistory
```

## Ordering Semantics

The underlying message page is documented in the implementation as newest-first. `history` reverses the page before flattening it, so callers receive the oldest retained message first and the newest retained message last.

This ordering guarantee applies to the messages returned in the fetched page. The service does not fetch additional pages, merge pages, or perform a timestamp sort. If a caller needs more than the fixed page size, pagination or a higher-level history strategy must be added outside this module.

## Filtering And Author Semantics

The service distinguishes participant transcript content from other dialog content:

- `system` lines are excluded.
- `user` lines become end-user messages and use `REMOTE_SESSION_END_USER_NAME` as their display name.
- `technician` lines become technician messages and use the line's name when present.
- Missing technician names become `Technician`.
- Assistant turns are not included in the transcript because they are not people's lines under the participant-line reader.

The service does not rewrite message text, infer timestamps per line, or synthesize rows for excluded content.

## Identity And Multiplicity

The persisted dialog message ID is the normal identity for a single derived participant row. When a persisted message contains multiple retained participant lines, the service creates deterministic derived IDs using the format shown below:

```text
<message-id>:<participant-line-index>
```

The index is zero-based within the retained participant-line array. This prevents multiple output rows from sharing the same identifier while preserving their relationship to the source message.

## Dependencies

### Internal Application Dependencies

- `ticketService` supplies persisted dialog messages through `fetchMessages`.
- `DialogHistoryMessage` describes the source history row.
- `IRemoteSessionChatService` and `RemoteSessionChatHistory` define the service contract and return type.
- `RemoteSessionChatMessage` defines the normalized transcript row.
- `REMOTE_SESSION_END_USER_NAME` provides the canonical display name for the remote-session end user.

### Shared Frontend Dependencies

- `CHAT_TYPE.CLIENT` scopes retrieval to client chat.
- `participantLinesOfRow` parses one persisted row into participant lines.
- `ParticipantLine` supplies the narrowed author, name, and text fields used during mapping.

The shared protocol reader is important: the service does not independently decode persisted message structure, reducing the risk that transcript rendering diverges from the chat protocol's interpretation.

## Error And Boundary Behavior

`history` does not catch or transform errors. A failure from `ticketService.fetchMessages` rejects the returned promise and is therefore visible to the caller. The service also does not provide an explicit empty-history special case; an empty source page produces `{ messages: [] }`.

The module has no retry, caching, pagination cursor, authorization handling, or transport fallback logic of its own. Those concerns remain with the ticket service, application service layer, or caller.

## Operational Constraints

- The retrieval limit is fixed at 50 messages by `HISTORY_PAGE_SIZE`.
- Only `CHAT_TYPE.CLIENT` messages are requested.
- The service is read-only and has no write or mutation operation.
- Transcript order depends on the source page's newest-first contract.
- Derived rows inherit the persisted message timestamp, even when several participant lines come from one source message.

## Usage Pattern

Callers should use the exported singleton when they need the transcript for a dialog:

```typescript
import { remoteSessionChatApiService } from './remote-session-chat-api-service';

const history = await remoteSessionChatApiService.history(dialogId);
for (const message of history.messages) {
  renderTranscriptMessage(message);
}
```

The live chat path should not use this service as its transport. This service is intended for reading persisted transcript history, such as the chat associated with a remote-session recording or completed session.

## Testing Considerations

Tests for this module should verify the observable contract rather than implementation details:

1. A request uses the supplied dialog ID, `CHAT_TYPE.CLIENT`, and a limit of 50.
2. Newest-first source messages are returned in chronological page order.
3. System lines are omitted.
4. User lines use `REMOTE_SESSION_END_USER_NAME`.
5. Named technician lines preserve their names.
6. Unnamed technician lines use `Technician`.
7. A single retained line keeps the source message ID.
8. Multiple retained lines receive deterministic indexed IDs.
9. Empty pages return an empty message list.
10. Retrieval failures propagate to the caller.

## Summary

Remote Session Chat Api Service Types is a focused transcript adapter. It combines ticket-backed history retrieval with the shared chat protocol parser, removes non-person dialog content, normalizes participant metadata, and returns a chronological remote-session chat history. Its fixed page size and intentionally transparent error behavior make it predictable, while the shared parser keeps persisted transcript interpretation consistent with the rest of the frontend chat system.

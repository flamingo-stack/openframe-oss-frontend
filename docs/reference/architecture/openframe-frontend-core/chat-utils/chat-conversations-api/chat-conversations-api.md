# Chat Conversations Api

The Chat Conversations Api module is the typed wire client for conversation-list operations used by the SSE and Guide chat experiences. It centralizes the contract represented by `ChatRuntime.endpoints.chatConversationsUrl`, including listing, renaming, archiving, and restoring conversations.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by this repository's web applications. The library is consumed through the `@flamingo-stack/openframe-frontend-core` package at the pinned preview version recorded for this repository.

Source: [chat-conversations-api.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chat-conversations-api.ts)

## Purpose and Responsibilities

The Chat Conversations Api module provides a small, application-facing abstraction over the conversation-list HTTP contract. Its responsibilities are to:

- Normalize the configured base URL before constructing requests.
- Build query strings for active or archived conversation lists.
- Send authenticated requests through `embedAuthedFetch`.
- Convert wire-format conversation rows into `DialogItem` values.
- Convert valid ISO timestamps into JavaScript `Date` instances.
- Expose rename, archive, and restore operations through a consistent interface.
- Read structured server errors and provide operation-specific fallback messages.

It deliberately does not own UI state, pagination state, grouping, rendering, or chat-stream processing. Those concerns remain with the chat hooks, components, and state types that consume this API.

## Architecture Overview

The module sits between chat list consumers and the configured conversation endpoint. The endpoint base URL is supplied by the caller, so deployment-specific routing remains outside this utility.

```mermaid
flowchart LR
    Consumer["Chat list consumer"] --> Factory["createChatConversationsApi"]
    Factory --> Api["ChatConversationsApi"]
    Api --> Fetch["embedAuthedFetch"]
    Fetch --> Endpoint["Configured conversation endpoint"]
    Endpoint --> Fetch
    Fetch --> Api
    Api --> Consumer
    Api --> Protocol["Wire narrowing and server errors"]
    Protocol --> Types["DialogItem and chat state types"]
```

## Public API

### ChatConversationsApi

`ChatConversationsApi` is the interface returned by `createChatConversationsApi`. It exposes four operations:

| Operation | Request shape | HTTP operation | Result |
| --- | --- | --- | --- |
| `fetchDialogs` | `status`, optional `cursor`, `limit`, and `search` | `GET <base>?status=...` | `Promise<FetchDialogsResult>` |
| `renameDialog` | Conversation `id` and `title` | `PATCH <base>/<encoded-id>` with `{ title }` | `Promise<void>` |
| `archiveDialog` | Conversation `id` | `PATCH <base>/<encoded-id>` with `{ archived: true }` | `Promise<void>` |
| `unarchiveDialog` | Conversation `id` | `PATCH <base>/<encoded-id>` with `{ archived: false }` | `Promise<void>` |

The `ChatConversationStatus` type limits list requests to `active` or `archived`.

### createChatConversationsApi

`createChatConversationsApi(baseUrl: string)` creates a client bound to one conversation endpoint. It removes trailing slashes from `baseUrl`, allowing callers to provide either `https://host/conversations` or `https://host/conversations/` without producing a double slash in item URLs.

The factory creates a private `patch` helper shared by rename, archive, and restore operations. Conversation identifiers are passed through `encodeURIComponent` before being appended to the URL.

## HTTP Contract

The module documents and enforces the following route-base contract.

### List Conversations

```text
GET <base>?status=active|archived&limit=<limit>&cursor=<cursor>&search=<search>
```

The `status` query parameter is always present. The other parameters are included only when their values are usable:

- `limit` is included when it is not `undefined`.
- `cursor` is included when it is truthy.
- `search` is included when it is truthy.

Query values are encoded by `URLSearchParams`.

The expected response is a route-base envelope containing a `dialogs` array and an optional `nextCursor` value. The implementation unwraps the envelope before reading those fields:

```json
{
  "data": {
    "dialogs": [
      {
        "id": "conversation-123",
        "title": "Printer issue",
        "timestamp": "2026-01-15T10:30:00.000Z",
        "lastMessage": "The printer is responding again."
      }
    ],
    "nextCursor": "cursor-2"
  }
}
```

The example illustrates the wire shape described by the source contract. Consumers should treat `nextCursor` as nullable and request another page only when the server returns a cursor.

### Rename a Conversation

```text
PATCH <base>/<encoded-id>
Content-Type: application/json

{"title":"New conversation title"}
```

### Archive a Conversation

```text
PATCH <base>/<encoded-id>
Content-Type: application/json

{"archived":true}
```

### Restore a Conversation

```text
PATCH <base>/<encoded-id>
Content-Type: application/json

{"archived":false}
```

All three mutation methods resolve with `void` after receiving a successful HTTP response. The server response body is not consumed by the mutation helper.

## Response Normalization

The private `toDialogItem` function protects consumers from malformed rows and converts valid wire values into the UI model.

| Wire value | Normalized behavior |
| --- | --- |
| Missing or non-string `id` | Row is discarded. |
| Empty `id` | Row is discarded. |
| Missing or empty `title` | Uses `Untitled chat`. |
| Valid string `timestamp` | Converts to a `Date`. |
| Invalid timestamp | Omits `timestamp`. |
| String `lastMessage` | Preserves `lastMessage`. |
| Non-string `lastMessage` | Omits `lastMessage`. |
| Non-object row | Row is discarded. |

This filtering means `fetchDialogs` always returns a `dialogs` array containing only valid `DialogItem` objects, even if the server includes unusable rows. If the envelope is absent, malformed, or does not contain an array, the result uses an empty list. If `nextCursor` is not a string, it is returned as `null`.

The timestamp conversion is important to consumers that group conversations into Today, Yesterday, and Older sections. Grouping can operate on a deterministic `Date` rather than repeatedly parsing strings at render time.

## Authentication and Request Behavior

Every request uses `embedAuthedFetch` with its default credentials behavior. The source explicitly requires that callers do not override `credentials`: the hub identifies anonymous visitors with an HTTP-only cookie, and the default `same-origin` behavior carries that cookie where appropriate.

The client does not manually add authentication headers, refresh tokens, or cookie values. Those behaviors belong to the authenticated fetch adapter and its surrounding runtime configuration.

```mermaid
sequenceDiagram
    participant Consumer as Chat consumer
    participant Api as Chat Conversations Api
    participant Fetch as embedAuthedFetch
    participant Hub as Conversation endpoint
    Consumer->>Api: fetchDialogs(status, filters)
    Api->>Fetch: GET with encoded query string
    Fetch->>Hub: Authenticated same-origin request
    Hub-->>Fetch: HTTP response
    Fetch-->>Api: Response
    Api->>Api: Unwrap envelope and normalize rows
    Api-->>Consumer: Dialogs and nextCursor
```

## Error Handling

The `failWith` helper handles every non-success response. It calls `readServerErrorMessage(response)` first. When the server provides a readable error message, that message becomes the thrown `Error` text. Otherwise, the helper uses an operation-specific fallback followed by the HTTP status:

- List failure: `Conversation list failed: <status>`
- Rename failure: `Rename failed: <status>`
- Archive failure: `Archive failed: <status>`
- Restore failure: `Restore failed: <status>`

Errors are rejected from the returned promise; this module does not display notifications, retry requests, or silently convert failed operations into successful results.

A successful HTTP response with an unexpected list body is handled differently from an unsuccessful response. The list operation returns an empty normalized result for an unusable body, whereas a non-OK HTTP status always rejects.

## Request and Data Flow

```mermaid
flowchart TD
    Start["Caller selects a conversation view"] --> Params["Build status and optional filters"]
    Params --> Query["URLSearchParams encodes query"]
    Query --> Request["embedAuthedFetch sends GET"]
    Request --> Status{{"HTTP response successful?"}}
    Status -->|"No"| Error["Read server error and reject"]
    Status -->|"Yes"| Envelope["Unwrap response envelope"]
    Envelope --> Rows["Read dialogs array"]
    Rows --> Normalize["Discard invalid rows and map valid rows"]
    Normalize --> Cursor["Read nextCursor or use null"]
    Cursor --> Result["Return FetchDialogsResult"]
```

Mutation flow follows the same authenticated transport but sends a JSON body and has no response mapping:

```mermaid
flowchart LR
    Action["Rename, archive, or restore"] --> Id["Encode conversation id"]
    Id --> Patch["Send PATCH JSON body"]
    Patch --> Check{{"HTTP response successful?"}}
    Check -->|"No"| Reject["Read server error and reject"]
    Check -->|"Yes"| Done["Resolve void"]
```

## Integration Guidance

A typical integration creates one client from the runtime endpoint and passes it to the code responsible for conversation list behavior:

```typescript
import { createChatConversationsApi } from './chat-conversations-api';

const conversationsApi = createChatConversationsApi(runtime.endpoints.chatConversationsUrl);

const page = await conversationsApi.fetchDialogs({
  status: 'active',
  limit: 25,
  search: 'printer',
});

await conversationsApi.renameDialog('conversation-123', 'Printer follow-up');
```

The import path in this example is illustrative for a colocated consumer. The published implementation belongs to OpenFrame Frontend Core, so applications should use the package export configured by their application build rather than assuming a local source path.

Consumers should:

- Keep the returned `nextCursor` and pass it back as `cursor` for subsequent pages.
- Treat `DialogItem.timestamp` as optional because invalid or missing timestamps are omitted.
- Refresh or reconcile local list state after a successful mutation.
- Surface rejected errors through the application's normal error UI.
- Avoid adding a second credentials override around this client.

## Boundaries and Non-Responsibilities

The module does not:

- Persist conversations locally.
- Subscribe to SSE or NATS events.
- Merge historical data with realtime messages.
- Decide how active and archived lists are rendered.
- Validate title length or conversation permissions locally.
- Retry, cancel, or debounce requests.
- Define the server's authentication or authorization policy.

Those concerns should remain in the appropriate chat storage, stream, hook, runtime, or application layers. Keeping them outside this client preserves one authoritative implementation of the conversation-list wire contract.

## Dependency Relationships

The implementation depends on three categories of shared code:

1. **Chat protocol helpers** — `readServerErrorMessage` interprets failed HTTP responses, while `isRecord` and `unwrapEnvelope` narrow and unwrap unknown server data.
2. **Authenticated transport** — `embedAuthedFetch` sends requests using the runtime's embedded authentication behavior.
3. **Chat types** — `DialogItem`, `FetchDialogsParams`, and `FetchDialogsResult` define the normalized list model and its pagination inputs and outputs.

The client is part of the OpenFrame Frontend Core artifact consumed by this frontend repository. It is not a standalone published service or endpoint; its `baseUrl` must be supplied by the host application's chat runtime.

## Operational Considerations

- **URL configuration:** Pass the route base, not an item URL. The factory appends the encoded conversation identifier for mutations.
- **Trailing slashes:** The factory removes trailing slashes once, preventing accidental double separators.
- **Identifier safety:** Mutation identifiers are URI-encoded before URL construction.
- **Query safety:** Filters are encoded by `URLSearchParams`, so spaces and reserved characters do not need manual escaping.
- **Malformed data tolerance:** Invalid rows are omitted instead of being allowed to break list rendering.
- **Error observability:** Server-provided messages are retained when available, while fallback messages identify the failed operation and HTTP status.
- **Credential consistency:** Do not replace the fetch adapter's default credentials mode; doing so can prevent the hub's HTTP-only cookie from being sent.

## Source and Ownership

The authoritative implementation is maintained in the `openframe-oss-lib` repository and consumed by OpenFrame OSS Frontend through `@flamingo-stack/openframe-frontend-core`. Refer to the [source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chat-conversations-api.ts) when changing the wire contract, normalization rules, or authentication behavior.

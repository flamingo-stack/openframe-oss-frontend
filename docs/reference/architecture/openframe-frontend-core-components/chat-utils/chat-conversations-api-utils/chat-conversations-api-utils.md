# Chat Conversations Api Utils

## Overview

The Chat Conversations Api Utils module is the conversation-list wire client used by the SSE and Guide chat surfaces. It centralizes the HTTP contract for listing, renaming, archiving, and restoring chat dialogs behind a small `ChatConversationsApi` interface.

The implementation is supplied by the consumed `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend application consumes that artifact at the pinned package URL recorded for this repository's dependency graph. The source implementation is available in the [OpenFrame OSS Library chat conversations API source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversations-api.ts).

At runtime, the module:

- Builds query strings for active or archived conversation lists.
- Sends authenticated requests through `embedAuthedFetch` without overriding its credentials mode.
- Unwraps route-base response envelopes.
- Narrows untrusted rows before exposing them as `DialogItem` values.
- Converts valid ISO timestamps into JavaScript `Date` instances.
- Normalizes trailing slashes in the endpoint base URL.
- Encodes dialog identifiers before placing them in a URL path.
- Converts non-success responses into errors using server-provided messages when available.

## Module Position

Chat Conversations Api Utils sits at the boundary between chat UI state and the conversation service. It does not own React state, rendering, pagination controls, or transport authentication. Instead, it translates UI-oriented parameters and dialog models into the service's wire format.

```mermaid
flowchart LR
    ChatUi["Chat conversation UI"] --> ChatApi["ChatConversationsApi"]
    ChatApi --> QueryBuilder["Query and path builder"]
    ChatApi --> AuthFetch["embedAuthedFetch"]
    AuthFetch --> ConversationService["Conversation service"]
    ConversationService --> Envelope["Route-base response envelope"]
    Envelope --> Narrowing["Wire validation and mapping"]
    Narrowing --> DialogState["DialogItem list and next cursor"]
```

The module is part of the chat utilities assembled by the OpenFrame OSS Library and is run by this repository's web application. Its adjacent type definitions come from the library's chat component types:

- `FetchDialogsParams` and `FetchDialogsResult` define the list request and result shapes.
- `DialogItem` is the UI-facing dialog model returned after wire mapping.
- `readServerErrorMessage` supplies server-aware error extraction.
- `isRecord` and `unwrapEnvelope` provide defensive wire handling.
- `embedAuthedFetch` performs the authenticated request.

## Public API

### ChatConversationsApi

`ChatConversationsApi` exposes four operations:

| Operation | HTTP request | Purpose | Result |
| --- | --- | --- | --- |
| `fetchDialogs` | `GET <base>?status=...` | Retrieve active or archived dialogs | `Promise<FetchDialogsResult>` |
| `renameDialog` | `PATCH <base>/<id>` with `{ title }` | Change a dialog title | `Promise<void>` |
| `archiveDialog` | `PATCH <base>/<id>` with `{ archived: true }` | Move a dialog to the archive | `Promise<void>` |
| `unarchiveDialog` | `PATCH <base>/<id>` with `{ archived: false }` | Restore a dialog | `Promise<void>` |

The required status argument is intentionally restricted to the union `'active' | 'archived'`. This prevents callers from producing unsupported list states through the typed API.

### createChatConversationsApi

`createChatConversationsApi(baseUrl)` creates a client bound to one conversation endpoint base. The factory removes one or more trailing slashes from `baseUrl`, allowing callers to provide either `https://host/conversations` or `https://host/conversations/` without producing a double slash in request paths.

The returned client keeps request construction private. Callers only provide dialog-list filters or the values needed for a mutation.

## HTTP Contract

### Listing Conversations

The list operation uses the following request shape:

```text
GET <base>?status=active|archived&limit=<number>&cursor=<cursor>&search=<term>
```

`status` is always present. The remaining parameters are conditional:

- `limit` is included when the caller supplies a value, including zero.
- `cursor` is included only when it is truthy.
- `search` is included only when it is truthy.

`URLSearchParams` performs query-value encoding. The response is expected to contain a route-base envelope whose payload resembles:

```json
{
  "data": {
    "dialogs": [
      {
        "id": "dialog-123",
        "title": "Printer outage",
        "timestamp": "2026-01-15T10:30:00.000Z",
        "lastMessage": "The device is back online"
      }
    ],
    "nextCursor": "cursor-456"
  }
}
```

The implementation tolerates a missing or malformed `dialogs` collection by returning an empty list. A missing or non-string `nextCursor` becomes `null`.

### Dialog Mutations

All mutations use `PATCH` against an encoded dialog path:

```text
PATCH <base>/<encodeURIComponent(id)>
```

The request body is JSON and contains exactly one operation payload:

```json
{"title":"New title"}
```

```json
{"archived":true}
```

```json
{"archived":false}
```

A successful mutation has no required response body. Any HTTP response with `ok === false` is treated as a failure.

## Data Mapping And Validation

The private `toDialogItem` mapper treats every response row as untrusted input. It returns `null` unless the row is record-like and has a non-empty string `id`.

For accepted rows, mapping follows these rules:

| Wire field | Mapping behavior |
| --- | --- |
| `id` | Required non-empty string; invalid rows are discarded. |
| `title` | Non-empty string when present, otherwise `Untitled chat`. |
| `timestamp` | A valid string timestamp becomes a `Date`; invalid dates are omitted. |
| `lastMessage` | Included only when it is a string. |

This filtering means the returned dialog list contains only values that satisfy the `DialogItem` type guard used by the implementation. It also makes date grouping deterministic for consumers that classify conversations as Today, Yesterday, or Older.

```mermaid
flowchart TD
    RawRow["Raw dialog row"] --> IsRecord{{"Record-like?"}}
    IsRecord -->|"No"| Drop["Discard row"]
    IsRecord -->|"Yes"| HasId{{"Non-empty string id?"}}
    HasId -->|"No"| Drop
    HasId -->|"Yes"| Defaults["Apply title fallback"]
    Defaults --> Timestamp["Convert valid timestamp to Date"]
    Timestamp --> LastMessage["Keep string lastMessage when present"]
    LastMessage --> DialogItem["Return DialogItem"]
```

## Authentication And Credentials

Requests go through `embedAuthedFetch` using its default credentials behavior. The module deliberately does not set a `credentials` option. The contract relies on the hub identifying anonymous visitors with an HTTP-only cookie, while the default `same-origin` behavior carries that cookie for the relevant request.

This is an important integration constraint: adding an explicit credentials override could change cookie behavior and break anonymous visitor identification. Authentication policy remains in the shared fetch adapter rather than being duplicated in the conversation client.

## Error Handling

The request sequence is consistent across all operations:

1. Call `embedAuthedFetch`.
2. Check `response.ok`.
3. For a failed response, call `readServerErrorMessage(response)`.
4. Throw the server message when one is available.
5. Otherwise throw a fallback containing the operation and HTTP status.

The fallback messages identify the failed operation:

- `Conversation list failed: <status>`
- `Rename failed: <status>`
- `Archive failed: <status>`
- `Restore failed: <status>`

The list operation only parses JSON after the response has passed the success check. A successful but structurally incomplete response is not fatal; it produces an empty or partially populated result through the defensive envelope and row handling described above.

## Request Flow

```mermaid
sequenceDiagram
    participant UI as "Chat UI"
    participant Api as "ChatConversationsApi"
    participant Fetch as "embedAuthedFetch"
    participant Service as "Conversation service"
    participant Mapper as "Envelope and row mapper"

    UI->>Api: fetchDialogs(status, cursor, limit, search)
    Api->>Api: Build URLSearchParams
    Api->>Fetch: GET conversation URL
    Fetch->>Service: Authenticated request
    Service-->>Fetch: Response envelope
    Fetch-->>Api: Response
    Api->>Mapper: unwrapEnvelope and map rows
    Mapper-->>Api: DialogItem list and next cursor
    Api-->>UI: FetchDialogsResult

    UI->>Api: renameDialog, archiveDialog, or unarchiveDialog
    Api->>Fetch: PATCH encoded dialog path
    Fetch->>Service: JSON mutation
    Service-->>Fetch: Response
    Fetch-->>Api: Response
    Api-->>UI: Resolve or throw operation error
```

## Integration Considerations

### Pagination

`fetchDialogs` returns the service's `nextCursor` as a string or `null`. The module does not automatically fetch subsequent pages or merge results. Pagination ownership therefore remains with the caller, which can pass the returned cursor into the next request.

### Search

Search is sent as the `search` query parameter only when a non-empty value is supplied. The client does not trim, tokenize, or otherwise interpret the search text; the conversation service owns search semantics.

### Dialog Identifiers

Mutation identifiers are passed through `encodeURIComponent`. This protects path construction when an identifier contains characters with URL significance. The endpoint base is normalized once at client creation, while the identifier is encoded for every mutation request.

### Titles

The client sends the title exactly as supplied by the caller. It does not trim whitespace, enforce a length limit, or apply a local fallback when renaming. Validation and title policy beyond response-display fallback belong to the caller or service.

## Relationship To Adjacent Components

The module's core responsibility is narrower than the UI components listed alongside it in the component inventory:

- `FileManager` renders a file browser and is not part of conversation request execution.
- `BreadcrumbItem` describes file-manager breadcrumb entries and is unrelated to dialog pagination or mutation payloads.

Those components are included in the broader generated component context because they are part of the same consumed frontend-core artifact. They should not be treated as dependencies of `ChatConversationsApi` unless an application separately imports them.

## Source Components

| Component | Responsibility | Source |
| --- | --- | --- |
| `ChatConversationsApi` | Public client contract for list and mutation operations | [chat-conversations-api.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversations-api.ts) |
| `createChatConversationsApi` | Factory that normalizes the base URL and creates the client | [chat-conversations-api.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversations-api.ts) |
| `FileManager` | File-browser presentation component included in the supplied context | [file-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager.tsx) |
| `BreadcrumbItem` | File-browser breadcrumb value type included in the supplied context | [file-manager/types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/types.ts) |

## Summary

Chat Conversations Api Utils provides a focused, defensive adapter for the conversation-list API. It keeps endpoint details, authentication behavior, response-envelope handling, row validation, date conversion, URL encoding, and mutation error reporting in one place. Chat-facing callers can therefore work with typed dialog models and cursor results without reproducing wire-level rules across list, rename, archive, and restore flows.

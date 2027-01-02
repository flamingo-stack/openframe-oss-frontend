# Sse Chat Adapter Hooks

The Sse Chat Adapter Hooks module connects the shared OpenFrame chat engine to the hub's server-sent event chat API. It supplies the engine with a stream transport, server-backed conversation history, persisted conversation identity, slash-command data, and document-type mapping. The module is implemented in the OpenFrame OSS Library and is executed by the web application in this repository.

Source implementation: [use-sse-chat-adapter.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-sse-chat-adapter.ts)

## Purpose and Scope

Sse Chat Adapter Hooks is an integration boundary rather than a chat state machine. It translates the hub runtime's endpoint configuration into the contracts expected by `useChatEngine`:

- `sseChatTransport` sends user turns and approval responses to the chat stream endpoint.
- `hubChatHistory` loads messages and optionally manages active and archived conversations.
- `useSseEngineConfig` assembles the transport, history, remembered dialog, command registry, and display mapping.
- `useSseChatAdapter` delegates state management to the shared chat engine.
- `UseSseChatAdapterOptions` allows callers to override document-type-to-table mapping.

Turn reduction, approval state transitions, thread state, and message rendering remain responsibilities of the chat engine and chat protocol modules. The adapter deliberately keeps those policies out of the transport layer.

## Architectural Position

The adapter sits between the ambient `ChatRuntime`, the shared chat engine, and the hub chat HTTP API. It also uses chat protocol decoders to convert untrusted server data into engine-compatible objects.

```mermaid
flowchart LR
    Runtime["Chat Runtime"] --> Config["useSseEngineConfig"]
    Config --> Transport["sseChatTransport"]
    Config --> History["hubChatHistory"]
    Config --> Remember["Remembered Conversation"]
    Config --> Commands["Slash Command Registry"]
    Transport --> Engine["useChatEngine"]
    History --> Engine
    Remember --> Engine
    Commands --> Engine
    Engine --> State["Unified Chat State"]
    Transport --> Stream["Chat Stream Endpoint"]
    History --> Messages["Conversation Messages Endpoint"]
```

### Runtime Inputs

`useSseEngineConfig` obtains all endpoint information from `useRequiredChatRuntime`. The runtime provides:

- `chatStreamUrl`, used for POST requests that open turns.
- `chatConversationsUrl`, optionally used for conversation listing and lifecycle operations.
- `commandsUrl`, used to load slash commands while the chat surface is active.
- `attachmentViewUrlPrefix`, used to convert attachments into protocol file parts.
- `source`, used only to namespace local conversation storage.

The adapter does not accept `source` as a function argument and never places it in a request body. The server resolves the platform source independently, preventing a client from tampering with that binding. When the runtime has no source, the stable `embed` value is used for storage namespacing.

## Core Components

### `UseSseChatAdapterOptions`

The public options object currently exposes one optional callback:

```typescript
export interface UseSseChatAdapterOptions {
  tableIdForDocumentType?: (documentType: string) => string | null;
}
```

The callback supplies the RAG table identifier used by chat display and discussion actions. If omitted, the adapter uses `defaultTableIdForDocumentType`, which provides the library's built-in mapping.

### `sseChatTransport`

`sseChatTransport(endpoints)` returns a `ChatStreamTransport` with `kind: 'stream'`. Its responsibilities are:

1. Extract a server-issued conversation ID from `start`, `message-metadata`, or `finish` UI chunks.
2. Convert staged attachments into file parts using the runtime's attachment view URL prefix.
3. Build the request body for a normal message turn.
4. Build the request body for an approval response.
5. Authenticate the request through `embedAuthedFetch`.
6. Decode the response body with `readUiChunks`.
7. Classify HTTP failures as refused turns or general errors.

The transport receives an abort signal from the engine and passes it to `fetch`, allowing cancellation to follow the engine lifecycle.

### `hubChatHistory`

`hubChatHistory` implements `ChatHistoryBackend`. It always provides `fetchDialogMessages`. If a conversations endpoint is supplied, it also provides:

- active conversation listing through `fetchDialogs`
- archived conversation listing through `fetchArchivedDialogs`
- renaming through `renameDialog`
- archiving through `archiveDialog`
- unarchiving through `unarchiveDialog`

If `chatConversationsUrl` is absent, the adapter derives a messages base from `chatUrl` and only exposes message retrieval. This supports hosts that provide streaming and transcript retrieval without exposing conversation-management APIs.

### `useSseEngineConfig`

This hook composes the adapter's dependencies into `UseChatEngineConfig`. It memoizes transport and history when endpoint objects or endpoint URLs change. It also:

- loads slash commands only when `active` is true
- prunes stale conversation-storage keys when the source changes
- configures the shared history page size
- enables the public panel's first-visit shortcut to the composer

The engine reads the transport when a turn starts, so endpoint changes are picked up by the next turn rather than requiring an immediate engine reset.

### `useSseChatAdapter`

`useSseChatAdapter` is the module's main entry point. It calls `useSseEngineConfig` and passes the resulting configuration to `useChatEngine`:

```typescript
export function useSseChatAdapter(
  options?: UseSseChatAdapterOptions,
  runtimeOptions: UseChatEngineOptions = {},
): UnifiedChatState
```

The `active` runtime option defaults to `true`. When it is false, command loading and adapter activity remain idle for a chat mode that is not currently visible.

## Request and Response Flow

A normal user message and an approval response use the same POST endpoint but have different protocol bodies.

```mermaid
sequenceDiagram
    participant View as "Chat View"
    participant Adapter as "Sse Chat Adapter Hooks"
    participant Engine as "Chat Engine"
    participant Fetch as "Authenticated Fetch"
    participant Server as "Chat Stream Server"
    participant Decoder as "UI Chunk Decoder"

    View->>Adapter: Submit message or approval
    Adapter->>Engine: Provide stream transport
    Engine->>Adapter: openTurn(turn, signal)
    Adapter->>Fetch: POST chatStreamUrl
    Fetch->>Server: Authenticated request with JSON body
    Server-->>Fetch: UI message stream
    Fetch-->>Decoder: ReadableStream body
    Decoder-->>Engine: Decoded UI chunks
    Engine-->>View: Updated unified chat state
```

### Normal Message Body

For a message turn, the adapter sends a generated conversation ID when the engine has not yet received a server-issued ID. It creates a generated user message ID, includes text when non-empty, appends file parts, and conditionally includes a command override and playbook request.

Conceptually, the body has this shape:

```typescript
{
  id: string,
  messages: [
    {
      id: string,
      role: 'user',
      parts: Array<TextPart | FilePart>
    }
  ],
  commandOverride?: string,
  playbook?: PlaybookRequest
}
```

The generated client ID is a temporary correlation value. The durable conversation identity is the ID minted and echoed by the server in stream metadata.

### Approval Response Body

For an approval turn, the adapter sends the existing dialog ID and represents the answered tool parts as an assistant message. Each part uses the `approval-responded` state and carries the approval ID, decision, and optional reason.

```typescript
{
  id: string,
  trigger: 'submit-message',
  messages: [
    {
      id: string,
      role: 'assistant',
      parts: Array<{
        type: 'dynamic-tool',
        toolName: string,
        toolCallId: string,
        state: 'approval-responded',
        input: unknown,
        approval: {
          id: string,
          approved: boolean,
          reason?: string
        }
      }>
    }
  ]
}
```

This keeps approval round trips on the same endpoint and allows the card's answered parts to be replayed through the standard chat protocol.

## Conversation Identity and Persistence

The server is the authority for conversation IDs. The adapter identifies a conversation from UI chunks only when a chunk is a `start`, `message-metadata`, or `finish` chunk and its metadata contains a non-empty string `conversationId`.

The remembered-dialog layer stores only the conversation ID:

```mermaid
flowchart TD
    FirstTurn["First Turn"] --> ServerId["Server Mints Conversation ID"]
    ServerId --> StreamMetadata["Stream Metadata Echoes ID"]
    StreamMetadata --> Save["Save ID in Conversation Storage"]
    Save --> Remount["Chat Mounts Again"]
    Remount --> Load["Load ID for Runtime Source"]
    Load --> History["Fetch Server Transcript"]
    History --> Restore["Restore Engine Thread"]
```

Storage is scoped by the runtime source and the signed-in embed identity through `createChatConversationStorage`. `pruneStaleChatConversationStorage` removes keys belonging to other identities and retired key formats. Clearing the remembered dialog removes the stored conversation ID; it does not attempt to delete the server transcript.

## History Retrieval and Conversation Management

The history implementation derives the conversation collection URL as follows:

1. Use `conversationsUrl` when the runtime supplies it.
2. Otherwise append `/conversations` to `chatUrl` after removing trailing slashes.
3. Remove trailing slashes from the resulting base.
4. Fetch a transcript at `<base>/<encoded-dialog-id>/messages`.

The dialog ID is URL encoded before it is inserted into the path. The response is treated as untrusted wire data:

- the response is parsed defensively
- an envelope is unwrapped when present
- only object-shaped message rows are retained
- each row is decoded with `messageOfStoredRow`
- undecodable rows are skipped
- the result always uses `nextCursor: null`

A response with no rows and `found: false` is reported as a missing conversation. An owned conversation with no messages is not automatically marked missing.

```mermaid
flowchart TD
    Request["Fetch Dialog Messages"] --> BuildUrl["Encode Dialog ID and Build URL"]
    BuildUrl --> Get["Authenticated GET"]
    Get --> Parse["Parse JSON Safely"]
    Parse --> Envelope["Unwrap Envelope"]
    Envelope --> Rows["Keep Object Rows"]
    Rows --> Decode["Decode Stored Messages"]
    Decode --> Thread["Return Thread"]
    Envelope --> Missing{{"found is false and no rows?"}}
    Missing -->|"Yes"| MissingResult["Mark Conversation Missing"]
    Missing -->|"No"| Thread
```

When a conversation-management endpoint is available, `createChatConversationsApi` supplies the list and mutation operations. The adapter forces list requests to use `status: 'active'` or `status: 'archived'`, so active and archived views remain separate.

## Playbooks and Page Context

For message turns, the adapter derives a playbook request from the message text and any supplied playbook metadata. Before sending it, `onPageRecord` checks the current page record:

- if the page has a parseable record URI
- and its record type is not an OpenFrame-native record
- then the page URI is added to the playbook request

OpenFrame-native records are intentionally excluded so a hub page does not incorrectly scope an OpenFrame record operation. If there is no suitable page record, the original playbook request is sent unchanged.

## Error Handling

The transport distinguishes errors that represent a refused turn from errors that may indicate an uncertain server-side write:

- For responses below HTTP 500, the server error envelope is read and used as the message when available. The adapter throws `ChatTurnRefused` with that server message.
- For HTTP 500 and above, the adapter throws a normal `Error`. A gateway or upstream service may have reported failure while the write is still in progress, so the adapter does not classify the turn as refused.
- If no server error copy exists, the fallback is `Chat request failed: <status>`.
- A successful response without a body throws `No response body`.

This classification lets the engine avoid treating every infrastructure failure as a definitive user-turn rejection.

## Dependency Responsibilities

The adapter relies on the following surrounding contracts and keeps each responsibility focused:

| Dependency | Responsibility in Sse Chat Adapter Hooks |
| --- | --- |
| Chat runtime context | Supplies endpoints, source, and attachment URL configuration. |
| Chat engine | Owns unified state, turn lifecycle, approval lifecycle, and reducer behavior. |
| Chat transport types | Defines stream transport, history, remembered-dialog, and refusal contracts. |
| Chat protocol modules | Build file parts, decode stored messages, parse record links, decode UI chunks, and narrow wire data. |
| Authenticated fetch utility | Adds bearer-act-as headers and Supabase session cookies. |
| Conversation storage utility | Persists and prunes the server-issued conversation ID. |
| Conversations API utility | Implements conversation listing and lifecycle mutations. |
| Slash-command registry | Loads the command catalog used by chat surfaces and display actions. |
| Source icon mapping | Supplies the default document-type-to-table mapping. |

The dependency graph is intentionally one-directional: the adapter assembles these contracts, while the engine consumes the assembled configuration.

## Lifecycle and React Memoization

The hook follows this lifecycle:

1. Require the ambient chat runtime.
2. Resolve the runtime source or the `embed` fallback.
3. Resolve the document table mapping.
4. Memoize the transport from the current endpoint object.
5. Memoize history from the current stream and conversation URLs.
6. Load slash commands when active.
7. Prune stale storage and create the remembered-dialog interface when the source changes.
8. Return the complete engine configuration.
9. Pass that configuration to `useChatEngine`.

Memoization avoids rebuilding stable integration objects during ordinary renders while allowing endpoint and source changes to take effect. The adapter requires a provider-backed runtime; calling it outside the appropriate runtime provider is an application configuration error.

## Operational Considerations

- The chat stream endpoint must return a readable UI message stream for successful POST requests.
- Stream metadata must carry the server-issued conversation ID if the client is expected to remember and reopen the conversation.
- Transcript responses should use the expected stored-row format understood by `messageOfStoredRow`.
- Conversation IDs must be treated as opaque values and remain URL encoded in history paths.
- Authentication is delegated to `embedAuthedFetch`; callers should configure the runtime and session rather than manually adding authorization headers.
- `source` is a local storage namespace, not a client-controlled wire parameter.
- Missing conversation-management URLs are supported, but active and archived list operations will not be available.
- The adapter's history currently returns no cursor, so pagination is represented as a single transcript page of the configured history size.

## Summary

Sse Chat Adapter Hooks gives the shared chat engine a hub-specific SSE transport and persistence boundary without duplicating engine policy. It safely translates message and approval turns, preserves server-issued conversation identity, decodes untrusted transcript data, optionally exposes conversation management, and injects runtime-specific commands and document mappings. The result is a reusable chat integration that supports both full hub panels and platform-agnostic embedders while keeping authentication, server source resolution, and turn semantics in their designated layers.

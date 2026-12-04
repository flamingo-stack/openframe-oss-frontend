# Chat Conversation Storage

## Introduction

The Chat Conversation Storage module provides the browser-side persistence boundary for the SSE and Guide chat conversation identifier. It stores only the server-minted conversation ID, not the conversation transcript. When a chat engine reopens a conversation, message history is fetched from the server through the chat history flow.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in OpenFrame OSS Frontend. Its source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chat-conversation-storage.ts).

## Responsibilities

The module has three closely related responsibilities:

- Define the persisted conversation record shape.
- Create a safe, namespaced local-storage adapter for one chat source.
- Remove stale keys belonging to that source while preserving the active identity-specific key.

It deliberately does not create conversation IDs, persist messages, call the chat API, or manage the streaming connection.

## Position in the System

The module belongs to the chat utility layer of the `@flamingo-stack/openframe-frontend-core` artifact. The frontend application supplies a chat source, typically representing a platform or chat surface. The storage adapter then resolves a source- and identity-specific namespace on every operation.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Storage["Chat Conversation Storage"]
    Storage --> Adapter["Local Storage Adapter"]
    Adapter --> Browser["Browser Web Storage"]
    Storage --> Auth["Embed Proxy Auth Storage"]
    App --> History["Server Chat History Endpoint"]
```

The persisted ID is only a pointer to server-side data. The transcript remains in the server-side conversation and message stores, described in the implementation as `chat_conversations` and `chat_messages`.

## Public Components

### `PersistedChatConversation`

`PersistedChatConversation` is the persisted record contract:

```typescript
interface PersistedChatConversation {
  conversationId: string;
}
```

The record is intentionally minimal. The validator accepts a value only when it is present, has a string `conversationId` property, and contains a non-empty string. This prevents malformed JSON, unrelated values, and empty IDs from being treated as active conversations.

### `createChatConversationStorage`

`createChatConversationStorage(source: string)` returns a typed local-storage adapter for one chat source.

The factory configures the shared local-storage abstraction with:

- The fixed logical key `conversation`.
- A dynamic namespace derived from `source` and the current proxy-auth email.
- Runtime validation for `PersistedChatConversation`.
- The log tag `[chat-conversation-storage]`.

The caller should create one adapter per chat source and memoize it for the relevant component mount. The adapter abstraction supplies the common storage behavior, including server-side rendering protection, exception handling, quota-failure logging, and namespacing.

### `pruneStaleChatConversationStorage`

`pruneStaleChatConversationStorage(source: string)` removes obsolete storage entries owned by the supplied source, except for the currently active key.

The function is defensive:

- It returns immediately when `window` is unavailable.
- It enumerates raw Web Storage only because the adapter operates at a single-key level and does not expose namespace-wide iteration.
- It collects keys before removing them, avoiding mutation while iterating.
- It catches storage-access failures and treats them as non-fatal.

## Storage Key Design

The adapter uses a logical key named `conversation`. The namespace resolver produces the following key forms:

| Context | Key shape |
| --- | --- |
| No proxy-auth identity | `mingo-chat-<source>.conversation` |
| Proxy-auth identity present | `mingo-chat-<source>-u-<encoded-lowercase-email>.conversation` |

The identity email is normalized to lowercase and URL-encoded before it becomes part of the key. This separates conversations for different embedded users or impersonated identities without requiring the caller to rebuild the adapter.

The namespace is resolved on every read and write. Therefore, if proxy authentication changes during a page session, subsequent operations automatically use the new identity partition rather than continuing to read or write the previous identity's conversation.

## Architecture

```mermaid
flowchart TD
    Source["Chat Source"] --> Namespace["Resolve Namespace"]
    Identity["Current Proxy Auth Identity"] --> Namespace
    Namespace --> LogicalKey["Logical Key: conversation"]
    LogicalKey --> Adapter["Typed Local Storage Adapter"]
    Adapter --> Validate["Validate Persisted Conversation"]
    Validate --> Storage["Browser Local Storage"]
    Storage --> Conversation["Server-Minted Conversation ID"]
    Conversation --> ServerHistory["Server History Retrieval"]
```

### Namespace Resolution

The namespace resolver starts with `mingo-chat-<source>`. If proxy-auth storage contains an email, it appends `-u-` followed by the lowercased, encoded email. The final storage key is the namespace followed by `.conversation`.

This design provides two isolation dimensions:

1. **Source isolation:** separate chat surfaces do not share a conversation ID.
2. **Identity isolation:** separate proxy-auth identities do not share a conversation ID within the same source.

### Adapter Boundary

The module imports `createLocalStorageAdapter` and `LocalStorageAdapter` from the library's shared local-storage utility. It does not access `window.localStorage` for normal reads and writes. This keeps SSR checks, parsing, validation, and storage error handling in the shared abstraction.

Direct Web Storage access is limited to stale-key pruning, where enumeration is required.

## Conversation Lifecycle

The browser never generates a conversation ID. The server mints the ID and echoes it in a chat stream `message-metadata` chunk. The client persists that value, then uses it to associate later chat activity with the same server-side conversation.

```mermaid
sequenceDiagram
    participant User as User
    participant Chat as Chat Engine
    participant Server as Chat Server
    participant Storage as Chat Conversation Storage
    participant History as History Endpoint
    User->>Chat: Open or send a chat message
    Chat->>Storage: Read source and identity scoped ID
    Storage-->>Chat: Stored conversation ID or no value
    Chat->>Server: Start or resume chat stream
    Server-->>Chat: Stream message metadata with server minted ID
    Chat->>Storage: Persist conversation ID
    Chat-->>User: Render streamed response
    User->>Chat: Reopen the conversation
    Chat->>History: Request history for conversation ID
    History-->>Chat: Return server side messages
    Chat-->>User: Render restored conversation
```

The storage module therefore acts as a resume pointer, not a local transcript database. Clearing the key removes the browser's resume pointer but does not, by itself, describe deletion of server-side conversation data.

## Stale-Key Pruning

Over time, the storage format has included several key families. Pruning recognizes keys owned by the current source in these categories:

- The retired raw key `mingo-chat-<source>`.
- The current identity-neutral key `mingo-chat-<source>.conversation`.
- Identity-specific keys beginning with `mingo-chat-<source>-u-`.
- Retired versioned full-history keys beginning with `mingo-chat-<source>-v`.

The active key is computed using the current source and current identity. Every other owned key is scheduled for removal.

```mermaid
flowchart TD
    Start["Prune Source Storage"] --> BrowserCheck{{"Browser Environment?"}}
    BrowserCheck -->|"No"| Return["Return Without Changes"]
    BrowserCheck -->|"Yes"| Resolve["Resolve Current Active Key"]
    Resolve --> Enumerate["Enumerate Raw Storage Keys"]
    Enumerate --> Owned{{"Owned by This Source?"}}
    Owned -->|"No"| Keep["Leave Key Unchanged"]
    Owned -->|"Yes"| Current{{"Is Current Active Key?"}}
    Current -->|"Yes"| Keep
    Current -->|"No"| Remove["Remove Stale Key"]
    Remove --> Finish["Finish"]
    Keep --> Finish
```

### Boundary-Aware Ownership

Ownership checks are prefix-aware but preserve a source boundary. For example, a source named `openframe` owns keys beginning with `mingo-chat-openframe`, but the implementation's exact and hyphen-prefixed checks do not sweep a sibling source such as `openframe-dashboard` merely because it shares a textual prefix.

This boundary is important when multiple chat sources share the same browser storage area. Pruning must not destroy another source's active conversation.

## Data and Failure Handling

### Invalid Values

Values are accepted only when they contain a non-empty string conversation ID. Invalid or empty records are rejected by the adapter validator and are not returned as valid persisted conversations.

### Server-Side Rendering

The adapter is built on a shared SSR-safe storage abstraction. Pruning separately checks for `window` and becomes a no-op outside the browser. This allows chat code to be evaluated during server rendering without requiring browser globals.

### Storage Access Failures

Browser storage can be unavailable or blocked, including in private browsing modes. The adapter handles normal storage failures through the shared abstraction. Pruning catches failures from storage enumeration and removal and intentionally continues without raising an application-level error.

### Quota Failures

The shared adapter is responsible for quota-failure handling and logging. Since this module stores only one small conversation record, quota pressure is unlikely to originate here, but the adapter boundary ensures consistent behavior if the browser rejects a write.

## Integration Guidance

When integrating the module into a chat surface:

1. Provide a stable `source` value for the chat surface.
2. Create one storage adapter for that source and memoize it for the component lifetime.
3. Read the persisted ID when opening or resuming the chat engine.
4. Persist only the server-minted ID received from chat stream metadata.
5. Invoke stale-key pruning for the source at an appropriate initialization or migration point.
6. Treat missing storage as a valid first-conversation state.
7. Do not store message history in this adapter.

A conceptual integration looks like this:

```typescript
const conversationStorage = createChatConversationStorage(source);
const persisted = conversationStorage.get();

// Start or resume the chat using persisted?.conversationId.
// After receiving the server's message-metadata conversation ID:
conversationStorage.set({ conversationId: serverConversationId });

pruneStaleChatConversationStorage(source);
```

The exact adapter method names and chat-engine integration belong to the consuming application and shared library APIs. The storage module's contract is the persisted record and the source-aware lifecycle described above.

## Operational Considerations

- **Identity changes:** Because the namespace is resolved per operation, a proxy-auth identity switch naturally selects a different partition. Callers should avoid caching the resolved raw key themselves.
- **Source stability:** Changing the source string intentionally changes the storage partition. Treat source values as stable identifiers rather than display labels.
- **Migration:** Run pruning after deploying a storage-format change so retired raw and versioned keys do not remain indefinitely.
- **Privacy:** The key can contain a normalized, encoded email when proxy authentication is active. Do not treat local storage as a secure secret store.
- **Durability:** Browser storage is best-effort client state. The authoritative conversation and message data remains server-side.

## Component Relationship Summary

```mermaid
classDiagram
    class PersistedChatConversation {
        +string conversationId
    }
    class ChatConversationStorage {
        +createChatConversationStorage(source)
        +pruneStaleChatConversationStorage(source)
    }
    class LocalStorageAdapter {
        +get()
        +set(value)
        +remove()
    }
    class EmbedProxyAuthStorage {
        +getEmbedProxyAuth()
    }
    ChatConversationStorage --> PersistedChatConversation : validates
    ChatConversationStorage --> LocalStorageAdapter : configures
    ChatConversationStorage --> EmbedProxyAuthStorage : resolves identity
```

## Source Reference

The implementation covered by this document is the `chat-conversation-storage.ts` file in the OpenFrame OSS Library. The linked revision is the source used for the documented component definitions and behavior.

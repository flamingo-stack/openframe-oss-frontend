# Chat Conversation Storage Utils

## Overview

The Chat Conversation Storage Utils module provides the browser-side persistence boundary for chat conversation identity. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this repository's web application.

The module deliberately stores only the server-issued conversation identifier. Conversation messages and history remain server-side and are reloaded through the chat history endpoint when a chat engine reopens a conversation. This keeps local storage small, avoids treating browser state as the source of truth for message history, and allows the server to control conversation identity.

The module also includes three file-manager presentation components that are grouped with this utility by the source component graph:

- `FileManagerEmpty` renders an empty-state panel with an optional action.
- `FileManagerTableRow` renders one file or folder row, including loading, selection, context actions, and folder navigation.
- `FileManagerTable` renders the table header, selection state, loading rows, empty state, and file rows.

These file-manager components are UI primitives rather than part of conversation persistence. They are documented here because they are part of the requested module's core component set.

## Ownership and Runtime Boundary

The conversation-storage implementation comes from the OpenFrame OSS Library:

- Source file: [`chat-conversation-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversation-storage.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned package reference in this application: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The utility depends on two library-level concerns:

1. The local-storage adapter supplies SSR protection, guarded Web Storage access, validation, namespacing, and quota-failure handling.
2. Embed proxy authentication supplies the optional identity email used to partition storage when an embedded session is impersonating or switching users.

```mermaid
flowchart LR
    ChatEngine["Chat engine or SSE adapter"] --> StorageFactory["createChatConversationStorage"]
    StorageFactory --> Adapter["Namespaced local-storage adapter"]
    Adapter --> BrowserStorage["Browser local storage"]
    StorageFactory --> Identity["Embed proxy auth identity"]
    ChatEngine --> ServerHistory["Server conversation history"]
    ServerHistory --> ChatEngine
    Cleanup["pruneStaleChatConversationStorage"] --> BrowserStorage
```

## Architecture Overview

The module has two independent responsibilities:

- **Conversation identity persistence:** `PersistedChatConversation`, `createChatConversationStorage`, and `pruneStaleChatConversationStorage` manage one validated conversation ID per chat source and identity namespace.
- **File-manager presentation:** `FileManagerEmpty`, `FileManagerTableRow`, and `FileManagerTable` provide reusable file browsing UI with loading and interaction states.

```mermaid
flowchart TD
    Source["Chat source or platform"] --> Namespace["Resolve storage namespace"]
    Identity["Optional proxy-auth email"] --> Namespace
    Namespace --> Key["mingo-chat-source-user.conversation"]
    Conversation["Server-minted conversation ID"] --> Persist["Persist validated record"]
    Persist --> Key
    Key --> Reopen["Reopen chat and fetch history"]
    Reopen --> Server["Server chat history"]

    FileTable["FileManagerTable"] --> Header["Selection header"]
    FileTable --> Rows["FileManagerTableRow instances"]
    FileTable --> Empty["FileManagerEmpty when no files"]
    Rows --> Loading["Skeleton row while loading"]
```

## Conversation Persistence

### PersistedChatConversation

`PersistedChatConversation` is the persisted record shape:

```typescript
interface PersistedChatConversation {
  conversationId: string;
}
```

The validator accepts a record only when `conversationId` is a non-empty string. Invalid, missing, or malformed values are rejected by the local-storage adapter rather than being returned to the chat engine.

The value represents a server-minted ID echoed in the chat stream's `message-metadata` chunk. The client does not generate conversation IDs. Message content is not stored by this module.

### createChatConversationStorage

`createChatConversationStorage(source: string)` creates a typed local-storage adapter for one chat source. The source generally identifies the platform or runtime channel, so each source receives a separate storage namespace.

The adapter is configured with:

- A logical key of `conversation`.
- A namespace resolved dynamically through `namespaceFor(source)`.
- Validation for the `PersistedChatConversation` shape.
- The diagnostic tag `[chat-conversation-storage]`.

The effective key follows this shape:

```text
mingo-chat-<source>[-u-<encoded-lowercase-email>].conversation
```

For a non-impersonated session, the key is equivalent to:

```text
mingo-chat-<source>.conversation
```

When proxy authentication has an email, the email is lowercased and URI-encoded before it is placed in the namespace. This prevents conversations belonging to different embedded identities from sharing one browser key.

The namespace resolver is invoked on every adapter read and write. Consequently, an identity switch during a mounted page automatically routes subsequent operations to the new namespace instead of continuing to use a namespace captured at construction time.

```mermaid
sequenceDiagram
    participant Engine as "Chat engine"
    participant Storage as "Conversation storage"
    participant Auth as "Proxy auth state"
    participant Local as "Browser storage"
    participant API as "History endpoint"

    Engine->>Storage: Create adapter for source
    Engine->>Storage: Read conversation record
    Storage->>Auth: Resolve current email
    Auth-->>Storage: Source namespace and optional identity
    Storage->>Local: Read namespaced conversation key
    Local-->>Storage: Validated conversation ID
    Storage-->>Engine: Conversation ID
    Engine->>API: Load server-side history
    API-->>Engine: Conversation messages
```

### pruneStaleChatConversationStorage

`pruneStaleChatConversationStorage(source: string)` removes obsolete keys belonging to the specified source while preserving the currently active key.

The function is intentionally boundary-aware. It owns:

- The retired raw key `mingo-chat-<source>`.
- The current no-identity adapter key `mingo-chat-<source>.conversation`.
- Identity-specific keys beginning with `mingo-chat-<source>-u-`.
- Retired versioned full-history keys beginning with `mingo-chat-<source>-v`.

It does not sweep a similarly prefixed source such as `openframe-dashboard` when the requested source is `openframe`. Ownership is checked using the complete base prefix and its expected suffixes.

The current key is calculated using the same dynamic namespace resolver as normal reads and writes. Every other owned key is collected first and removed afterward, avoiding mutation of the storage collection while it is being enumerated.

The function is safe in server-rendered environments: it returns immediately when `window` is unavailable. Web Storage access is also wrapped in a `try/catch`, so blocked storage, private browsing restrictions, and browser security failures are non-fatal.

## Conversation Lifecycle

1. A chat engine creates an adapter for a source.
2. The adapter resolves the current source and proxy-auth identity.
3. The engine reads the validated persisted conversation ID, if present.
4. The engine reopens the conversation by requesting server-side history.
5. The server echoes a newly minted or existing conversation ID through chat metadata.
6. The engine writes only that ID to the namespaced local-storage record.
7. Cleanup removes stale identity, raw, and retired versioned keys without removing the active key.

```mermaid
flowchart TD
    Start["Chat opens"] --> Read["Read namespaced conversation record"]
    Read --> HasId{{"Valid ID exists?"}}
    HasId -->|"Yes"| History["Fetch server-side history"]
    HasId -->|"No"| NewConversation["Start without persisted ID"]
    NewConversation --> Metadata["Receive server-minted ID in stream metadata"]
    History --> Metadata
    Metadata --> Save["Persist conversation ID only"]
    Save --> Cleanup["Prune stale keys for source"]
    Cleanup --> Active["Continue chat"]
```

## Storage Safety and Compatibility

### SSR and Browser Safety

The adapter-based path avoids direct unguarded access to `window.localStorage` during ordinary reads and writes. The pruning function performs its own explicit browser check because raw storage enumeration is required for cleanup.

Storage failures do not prevent chat operation. The adapter handles access and quota failures according to the shared local-storage policy, while pruning treats blocked storage as a best-effort cleanup failure.

### Dynamic Identity Partitioning

Identity is part of the namespace, not part of the stored record. This keeps the persisted schema stable while ensuring that two proxy-authenticated users do not reuse one another's conversation IDs.

Because the namespace callback runs for each operation, an identity change mid-page does not require reconstructing the adapter solely to select a different key.

### Migration and Retired Keys

The pruning logic recognizes keys created by earlier storage designs, including raw keys and versioned full-history stores. It retains the active key and removes other keys owned by the current source. This prevents old message-history formats from competing with the server-minted-ID design.

## File-Manager Presentation Components

### FileManagerEmpty

`FileManagerEmpty` renders a centered empty state with:

- A folder-open icon.
- Configurable `message` and `description` values.
- An optional action button with a label and callback.
- An optional class-name extension.

`FileManagerTable` uses the default empty state when it is not loading and receives an empty file list. The component is presentational and does not fetch files or manage selection.

### FileManagerTableRow

`FileManagerTableRow` renders one file or folder entry. Its responsibilities include:

- Optional selection checkbox.
- File icon and extension presentation.
- Optional path display for search results.
- Size and modified-date columns.
- Context-menu actions.
- Folder navigation through a chevron or double-click.
- Row click suppression for interactive controls.
- A skeleton form that preserves the same row geometry while loading.

The row uses a single loading switch derived from the loading scope, the explicit `loading` prop, or the absence of a file. The loading row preserves column alignment with the real row and marks itself inert so placeholder controls are not interactive.

### FileManagerTable

`FileManagerTable` coordinates the file-manager surface. It:

- Computes `allSelected` and `someSelected` from `files` and `selectedFiles`.
- Renders the select-all checkbox when enabled.
- Renders eight representative loading rows while the folder is being read.
- Chooses folder-open behavior for ordinary listings.
- Chooses file-click behavior for search results.
- Delegates file actions, selection, and navigation to caller-provided callbacks.
- Displays `FileManagerEmpty` only after loading has completed.

The table keeps the header and rows inside a full-height, overflow-managed frame. Shared layout constants from `FileManagerTableRow` ensure the header columns and row cells remain aligned.

```mermaid
flowchart LR
    Host["File manager host"] --> Table["FileManagerTable"]
    Table --> Selection["Selection callbacks"]
    Table --> Navigation["File and folder navigation"]
    Table --> Action["Context actions"]
    Table --> Row["FileManagerTableRow"]
    Row --> Skeleton["Loading skeleton"]
    Row --> Context["Context menu"]
    Table --> EmptyState["FileManagerEmpty"]
```

## Operational Guidance

- Treat the persisted ID as a reference to server state, not as a local transcript.
- Use one storage adapter per chat source and mount, as intended by `createChatConversationStorage`.
- Do not construct conversation IDs in the browser.
- Preserve the source boundary when changing namespace or cleanup logic; a hyphen-extended source must not be swept accidentally.
- Keep identity normalization consistent with the existing lowercase and URI-encoding behavior.
- Keep cleanup best-effort so blocked browser storage does not break chat startup.
- For file-manager integration, keep data fetching and state ownership in the host and use the component callbacks for selection, navigation, and actions.

## Component Reference

| Component | Responsibility | Source |
|---|---|---|
| `PersistedChatConversation` | Defines the validated persisted conversation record | [`chat-conversation-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversation-storage.ts) |
| `createChatConversationStorage` | Creates a dynamically namespaced conversation adapter | [`chat-conversation-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversation-storage.ts) |
| `pruneStaleChatConversationStorage` | Removes stale keys owned by one chat source | [`chat-conversation-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-conversation-storage.ts) |
| `FileManagerEmpty` | Displays the empty file-list state | [`file-manager-empty.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager-empty.tsx) |
| `FileManagerTableRow` | Displays a file or folder row and its loading form | [`file-manager-table-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager-table-row.tsx) |
| `FileManagerTable` | Coordinates file rows, selection, loading, and empty state | [`file-manager-table.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager-table.tsx) |

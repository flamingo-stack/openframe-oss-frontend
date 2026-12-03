# Contexts Chat Runtime Context

## Overview

The Contexts Chat Runtime Context module is the integration boundary between the reusable OpenFrame chat implementation and the application that hosts it. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through the chat runtime provider contract.

The module centralizes three concerns:

- **Endpoint routing:** API URLs for streaming chat, commands, history, conversations, documents, tickets, attachments, media, captions, and identity.
- **Navigation behavior:** Whether links use the host application's router or are treated as embedded content that opens in a new tab.
- **Runtime identity and source metadata:** The storage namespace and server-resolved identity boundary used by chat and related embedded surfaces.

The module exposes a nullable context for optional consumers and a strict hook for chat internals that cannot operate without a configured runtime.

The implementation is defined in the [chat runtime context source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/chat-runtime-context.tsx).

## Role in the Frontend

OpenFrame applications can render the same chat panel in different environments. A first-party host can use relative routes and its own router, while an embedded application can proxy requests and direct content links back to a content host. The chat panel should not need to know which environment it is running in.

`ChatRuntime` provides the environment-specific values once, near the application root. Descendant chat components read those values through React context rather than receiving endpoint and navigation props individually.

```mermaid
flowchart LR
    HostApp["Host Application"] --> Provider["Chat Runtime Provider"]
    EmbeddedApp["Embedded Application"] --> Provider
    Provider --> Runtime["ChatRuntime"]
    Runtime --> ChatPanel["Reusable Chat Panel"]
    ChatPanel --> Api["Configured API Routes"]
    ChatPanel --> Navigation["Configured Navigation"]
    ChatPanel --> Identity["Server-Resolved Identity"]
```

The frontend is an application rather than a library publisher for this module. Its reusable implementation is supplied by the pinned `@flamingo-stack/openframe-frontend-core` dependency. The runtime contract also works with the frontend's NATS-backed chat infrastructure when a host selects a live transport.

## Public API

### `ChatRuntimeContext`

`ChatRuntimeContext` is created with a default value of `null`:

```typescript
const ChatRuntimeContext = createContext<ChatRuntime | null>(null)
```

A `null` value is intentional. It distinguishes an unconfigured subtree from a configured runtime whose fields may themselves be optional.

### `useChatRuntime`

The source file also defines `useChatRuntime`, which returns either the active `ChatRuntime` or `null`. Optional consumers can use this hook to disable or degrade gracefully when chat runtime configuration is absent.

### `useRequiredChatRuntime`

The documented core component is `useRequiredChatRuntime`. It reads the context and returns a non-null `ChatRuntime`. If no provider is mounted, it throws an error explaining that the component is outside `ChatRuntimeContext.Provider` and suggesting a host provider or test double.

This strict behavior is appropriate inside the chat panel because continuing without endpoint and navigation configuration would produce misleading partial behavior.

```typescript
export function useRequiredChatRuntime(): ChatRuntime {
  const runtime = useContext(ChatRuntimeContext)
  if (!runtime) {
    throw new Error('[chat-runtime] hook called outside a <ChatRuntimeContext.Provider>...')
  }
  return runtime
}
```

## Runtime Contract

### Endpoint Configuration

The `endpoints` object supplies URL strings and URL builders. Required fields are the routes needed for the base chat experience; optional fields enable additional surfaces or override default same-origin routes.

| Field | Required | Purpose |
| --- | --- | --- |
| `chatStreamUrl` | Yes | POST streaming chat endpoint. |
| `commandsUrl` | Yes | GET slash-command catalog. |
| `buildListUrl` | Yes | Builds entity-card list URLs for a content type and set of IDs, or returns `null` when no endpoint exists. |
| `attachmentUploadUrl` | Yes | Mints signed upload URLs and attachment view tokens. |
| `attachmentViewUrlPrefix` | Yes | Prefix for attachment URLs stored in rendered and persisted chat messages. |
| `identityUrl` | Yes | Provides the server-resolved session capability bag, including identity source and attachment capability. |
| `findTicketUrl` | No | Finds customer tickets for the Help Center surface. |
| `ticketActionUrl` | No | Performs customer-ticket actions. |
| `listEngagementsUrl` | No | Lists ticket engagements. |
| `ticketStreamUrl` | No | Provides the ticket live stream. |
| `ticketReadUrl` | No | Handles ticket read receipts. |
| `chatHistoryUrl` | No | Reads the server-side transcript for a conversation. Defaults to `<chatStreamUrl>/history`. |
| `chatConversationsUrl` | No | Enables conversation list, archive, restore, and rename operations. |
| `docsSearchUrl` | No | Provides document search for the document viewer search bar. |
| `docsResolveLinkUrl` | No | Resolves relative document links through the host's document service. |
| `emptyStateUrl` | No | Fetches greeting, suggested queries, and enabled RAG sources. |
| `aiAgentConfigUrl` | No | Builds an agent-specific empty-state URL from an agent slug. |
| `imageProxyUrlPrefix` | No | Prefix for proxying external images. |
| `imageProxySkipDomains` | No | Hostnames that should bypass the image proxy. |
| `ogPlaceholderUrl` | No | Base route for branded Open Graph placeholder images. |
| `captionsUrlPrefix` | No | Base route for native video captions. |
| `supabaseStorageOrigin` | No | Storage origin used to scope video preload hints. |

The required fields form the minimum route and capability seam. Optional fields are deliberately additive: leaving them unset generally selects a documented same-origin fallback or disables a feature rather than preventing the base chat from rendering.

### Conversation History And Lists

Chat transcript content is server-owned. Local storage retains the server-issued conversation identifier and a namespace, while `chatHistoryUrl` retrieves the transcript when the chat mounts or when a conversation row is selected.

`chatConversationsUrl` is independent of history. When configured, the Guide chat can expose a current-chats rail and support archive, restore, and rename actions. Without it, the Guide adapter keeps its single-thread interface.

```mermaid
flowchart TD
    Start["Chat Mounts"] --> StoredId["Read Conversation Identifier"]
    StoredId --> History["GET Chat History"]
    History --> Transcript["Hydrate Chat Transcript"]
    List["Conversation List Configured"] --> Dialogs["GET Active Or Archived Dialogs"]
    Dialogs --> Select["Select Conversation"]
    Select --> History
    Rename["Rename Or Archive"] --> Patch["PATCH Conversation"]
    Patch --> Dialogs
```

### Ticket Routes

Ticket routes are separate from the chat agent routes. If ticket-specific URLs are omitted, ticket live updates and read receipts use the dedicated hub paths under `/api/tickets`, while ticket search and actions use their own bare chat-agent fallbacks. Reverse-proxy embedders should provide proxied values when those requests must travel through the embedder's API prefix.

The unread ticket summary is not fetched from a separate endpoint. It arrives in ticket-summary stream frames and ticket-read responses.

### Attachments And Media

The attachment endpoint group supports the complete attachment lifecycle:

1. The attachment hook POSTs to `attachmentUploadUrl`.
2. The server returns signed upload information and an HMAC view token.
3. The client stores URLs using `attachmentViewUrlPrefix` in message content.
4. The configured identity endpoint reports whether attachments are enabled for the current session.
5. Optional image, Open Graph, caption, and storage-origin settings control media presentation and preload behavior.

The view prefix is selected at send time and persisted with the message. This is important for embedded applications because a relative host URL would otherwise resolve against the embedder rather than the content host.

## Navigation Model

The `navigation` object controls link behavior without coupling the library to a particular router.

| Field | Purpose |
| --- | --- |
| `mode` | `host` preserves the host's same-tab routing; `embed` forces embedded content links through external navigation. |
| `defaultContentOrigin` | Absolute content origin used to resolve relative links when the target platform cannot be inferred. Required for reliable embedded routing. |
| `openExternal` | Synchronous override for opening a new tab. It must remain synchronous so Safari and Firefox accept it as part of the user gesture. |
| `navigate` | Host-mode callback for router or document-navigation handling. Returning `true` means the host handled the navigation. |
| `decideNewTab` | Optional host-specific new-tab policy. |
| `opensTabs` | Controls whether new-tab actions are available, useful for phone shells or constrained windows. |

In host mode, same-tab links are delegated to `navigate` when supplied. In embed mode, click handlers absolutize links and use `openExternal` or the default `window.open` behavior. With no provider at all, the library's default rule remains active: cross-origin links open in a new tab and same-origin links stay in the current tab.

```mermaid
flowchart TD
    Click["User Activates Link"] --> Mode{{"Runtime Mode?"}}
    Mode -->|"host"| HostRule["Apply Host New-Tab Rule"]
    HostRule --> SameTab{{"Host Handles Navigation?"}}
    SameTab -->|"yes"| Router["Host Router Or Document Navigation"]
    SameTab -->|"no"| Browser["Browser Navigation"]
    Mode -->|"embed"| Resolve["Resolve External URL"]
    Resolve --> NewTab["Open New Tab Synchronously"]
```

## Content URL Composition

`composeContentUrl` is an optional content-link authority. It accepts a content type and identifier, plus optional platform and external URL metadata, and returns a platform-aware URL and target-platform tuple.

A hub host can connect this function to its content URL builder. An embedded application can use `makeEmbedderComposeContentUrl` with its content origin and route table. When omitted, library views fall back to a same-origin relative path.

The same composer is intended to serve:

- onboarding catalog and detail views,
- release views,
- chat entity cards and chips, and
- document search results.

Using one composer prevents an entity from resolving to different destinations merely because it was rendered in a chat card instead of a page view.

## Identity And Storage Namespacing

`source` is optional. When present, it identifies the chat source or platform and contributes to local-storage namespacing and same-platform link decisions. Embedded applications can omit it when they are platform-agnostic.

The runtime intentionally has no client-supplied `user` field. Display identity, such as a greeting first name, comes from the server through the chat identity flow. This keeps the visible identity aligned with the authentication context that authorizes the request and prevents an embedder from presenting a client-provided identity that differs from the server session.

This separation is important:

- `source` is client configuration used for routing and namespacing.
- `identityUrl` is the server capability and identity boundary.
- Display identity is server-resolved and is not injected through `ChatRuntime`.

## Provider Placement And Lifecycle

The provider should be mounted above every component that uses strict chat internals. First-party hosts mount a runtime provider at the application root; embedded applications mount a provider at the root of the embedded chat tree.

The provider value should be memoized. React consumers such as slash-command bindings and stream-function factories use memoized work derived from runtime values. Recreating the object inline on every render changes its reference identity and can invalidate those consumers across the entire chat tree.

```typescript
const runtime = React.useMemo(
  () => ({
    endpoints,
    navigation,
    source: 'host',
  }),
  [endpoints, navigation],
)

return (
  <ChatRuntimeContext.Provider value={runtime}>
    {children}
  </ChatRuntimeContext.Provider>
)
```

The example above illustrates the required memoization pattern. In production, `endpoints` and `navigation` should also have stable identities or be memoized independently.

## Request And Interaction Flow

The following flow shows how a chat interaction uses the runtime seam while keeping transport, routing, and identity concerns separate from presentation components.

```mermaid
sequenceDiagram
    participant User
    participant Panel as Chat Panel
    participant Hook as Runtime Consumer
    participant Server
    participant Host as Host Router
    User->>Panel: Submit prompt
    Panel->>Hook: Read required runtime
    Hook-->>Panel: Endpoints and navigation policy
    Panel->>Server: POST chatStreamUrl
    Server-->>Panel: Stream response and identity-aware data
    Panel->>Panel: Update conversation state
    User->>Panel: Activate content link
    Panel->>Hook: Read navigation mode
    alt Host mode
        Hook->>Host: Call navigate
        Host-->>Hook: Handle or decline navigation
    else Embed mode
        Hook->>Host: Open resolved absolute URL in new tab
    end
```

## Configuration Guidance

### Host Applications

A host application should generally:

1. Use relative URLs for routes served by the same origin.
2. Supply `navigate` when the host owns router or document navigation.
3. Set `mode` to `host`.
4. Provide `source` only when platform identity cannot be inferred from URL origin.
5. Configure `composeContentUrl` when content can resolve across platform-specific origins.
6. Set `chatConversationsUrl` only when the conversation-list experience is supported.

### Embedded Applications

An embedded application should generally:

1. Set `mode` to `embed`.
2. Set `defaultContentOrigin` to the content host, not the embedder's origin.
3. Provide proxied paths for every API route that must cross the embedding boundary.
4. Use an absolute `attachmentViewUrlPrefix` when attachment URLs are consumed outside the content host.
5. Keep `openExternal` synchronous if overriding the default.
6. Omit `source` unless the embedder knows the platform before the server resolves the session.
7. Memoize the complete provider value.

## Testing And Storybook

Tests and Storybook stories that render chat internals directly must provide the runtime. They can either mount the host's runtime provider or supply a small mocked `ChatRuntime` through `ChatRuntimeContext.Provider`.

A useful test double should include valid values for all required endpoint fields, a deterministic `buildListUrl`, and an explicit navigation mode. Tests that exercise links should separately cover:

- host-mode navigation handled by `navigate`,
- host-mode fallback when `navigate` declines,
- embed-mode absolute URL resolution,
- missing `defaultContentOrigin` behavior, and
- `opensTabs: false` action suppression.

Tests for optional features should verify both configured and omitted endpoint behavior, especially conversation lists, ticket live updates, attachments, and media proxying.

## Failure Modes And Diagnostics

| Symptom | Likely Cause | Diagnostic Direction |
| --- | --- | --- |
| Strict hook throws immediately | Chat subtree is above the provider | Move the provider above the chat tree or add a test runtime. |
| Requests go to the embedder instead of the content host | A proxied endpoint or `defaultContentOrigin` is missing | Set the corresponding endpoint or content origin explicitly. |
| Chat rerenders excessively | Provider value is recreated on every render | Memoize the provider value and its nested configuration objects. |
| Conversation rail is absent | `chatConversationsUrl` is unset | Configure the dialog-list endpoint if the feature is intended. |
| Attachments appear but do not load | View prefix points at the wrong origin or proxy | Check `attachmentViewUrlPrefix` and the proxy route. |
| Relative content links open incorrectly | Embedded mode lacks a reliable content origin | Set `defaultContentOrigin` to the content host. |
| Greeting does not match the authenticated user | Client identity was treated as authoritative | Use `identityUrl` and server-resolved identity; do not add a client `user` field. |
| New-tab actions do not open in a browser | `openExternal` is asynchronous | Invoke the opening operation synchronously from the click handler. |

## Design Principles

The Contexts Chat Runtime Context module follows several architectural principles:

- **One seam for host differences:** Chat components consume stable runtime capabilities instead of branching on application names.
- **Independent contexts:** Chat runtime remains separate from endpoint runtime and other application contexts, so an embedder can opt into features independently.
- **Server authority for identity:** Client configuration can describe routing, but it cannot override authenticated identity.
- **Explicit optionality:** Optional endpoints enable capabilities without making the minimum chat contract larger than necessary.
- **Stable provider identity:** Memoization is part of the integration contract because downstream consumers derive expensive bindings from runtime values.
- **Transport and presentation separation:** Streaming, history, ticket, and attachment routes are configured here while chat presentation remains reusable.

## Source And Ownership

The implementation belongs to the `openframe-oss-lib` repository and is consumed through the `@flamingo-stack/openframe-frontend-core` artifact. This frontend supplies the application-specific provider values; it does not redefine the shared hook contract.

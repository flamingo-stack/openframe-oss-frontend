# Nats Chat Adapter Hooks

## Overview

The Nats Chat Adapter Hooks module provides the NATS WebSocket integration for the shared chat engine used by OpenFrame frontend applications. It is implemented in the OpenFrame frontend core library and consumed at runtime by this repository's web application.

The module is intentionally a thin adapter. It does not prescribe an HTTP or NATS publish protocol for user messages, dialog management, approvals, or generation cancellation. Instead, the host supplies callbacks and connection settings while the adapter supplies the live NATS tail to the shared chat engine.

Source implementation: [use-nats-chat-adapter.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-nats-chat-adapter.ts).

## Purpose And Scope

Nats Chat Adapter Hooks has four primary responsibilities:

1. Convert host callbacks and NATS connection settings into a `UseChatEngineConfig` value.
2. Subscribe to live assistant events through a plain NATS WebSocket tail.
3. Route user messages and optional control operations back to host-owned callbacks.
4. Expose the shared `UnifiedChatState` returned by `useChatEngine`.

The module does not define a backend wire format. The host decides whether `publishUserMessage` uses an authenticated HTTP request, a dedicated NATS subject, or another integration. Assistant replies arrive asynchronously as NATS chunks and are accumulated by the shared chat engine.

## Module Components

| Component | Role |
| --- | --- |
| `UseNatsChatAdapterConfig` | Consumer-supplied connection, publishing, history, dialog, approval, and presentation configuration. |
| `UseNatsChatAdapterOptions` | Runtime activation controls, currently centered on the `active` gate. |
| `natsWsEngineConfig` | Pure adapter function that maps NATS configuration into `UseChatEngineConfig`. |
| `useNatsChatAdapter` | React hook that builds the engine configuration and delegates state management to `useChatEngine`. |

The implementation is located in the `openframe-oss-lib` artifact `@flamingo-stack/openframe-frontend-core`. The frontend application consumes that artifact rather than reimplementing the NATS transport locally.

## Architecture Overview

```mermaid
flowchart LR
    HostApp["OpenFrame Host Application"] -->|"config and callbacks"| Adapter["useNatsChatAdapter"]
    Adapter -->|"builds"| EngineConfig["natsWsEngineConfig"]
    EngineConfig -->|"delegates"| ChatEngine["useChatEngine"]
    EngineConfig -->|"creates live tail"| NatsTail["natsWsLiveTail"]
    NatsTail -->|"WebSocket subscription"| Nats["NATS Server"]
    ChatEngine -->|"UnifiedChatState"| HostApp
    HostApp -->|"publish and control callbacks"| EngineConfig
```

The adapter separates transport concerns from chat-state concerns:

- `natsWsEngineConfig` supplies the transport ports and preserves the host configuration as `history` configuration.
- `useNatsChatAdapter` delegates lifecycle, message accumulation, catch-up, dialog state, and UI-facing state to `useChatEngine`.
- `natsWsLiveTail` connects the engine to the NATS WebSocket stream.
- Host callbacks remain responsible for authenticated or deployment-specific backend operations.

## Dependency Relationships

```mermaid
flowchart TD
    Config["UseNatsChatAdapterConfig"] --> AdapterConfig["natsWsEngineConfig"]
    Options["UseNatsChatAdapterOptions"] --> Hook["useNatsChatAdapter"]
    AdapterConfig --> Hook
    Hook --> Engine["useChatEngine"]
    AdapterConfig --> LiveTail["natsWsLiveTail"]
    LiveTail --> TransportTypes["NATS Message Types"]
    Engine --> UnifiedState["UnifiedChatState"]
    AdapterConfig --> History["Dialog And Message History Callbacks"]
    AdapterConfig --> Controls["Approval And Generation Controls"]
```

The adapter depends on the chat engine and chat transport defined by the same frontend core library. Its public types also use shared chat types such as `NatsMessageType`, `ChatApprovalOptions`, `FetchChunksFunction`, `FetchDialogsParams`, `FetchDialogsResult`, and `UnifiedChatState`.

## Configuration Contract

### Connection And Authentication

| Field | Type | Behavior |
| --- | --- | --- |
| `getNatsWsUrl` | `() => string \| null` | Required. Builds the WebSocket URL. Returning `null` prevents the subscription. |
| `clientConfig` | `{ name?, user?, pass? }` | Optional NATS client identity and credentials. |
| `topics` | `NatsMessageType[]` | Topics to tail for the active dialog. Defaults to `['message']`. |
| `dialogId` | `string \| null \| undefined` | Selects controlled or managed dialog behavior. `undefined` enables adapter-owned selection; an explicit value enables controlled behavior. |
| `active` | `boolean` | Supplied through `UseNatsChatAdapterOptions`. Defaults to `true`. When false, transport activity is paused while local state is retained. |

For each active dialog, the configured topics map to subjects shaped like `chat.{dialogId}.{topic}` through the dialog subscription layer. The default `message` topic supports the Tauri Fae Chat consumer. Admin or Mingo chat uses `admin-message`, so an EmbeddableChat host must explicitly configure `topics: ['admin-message']` when that is the backend's reply subject.

### Publishing And Catch-Up

| Field | Type | Behavior |
| --- | --- | --- |
| `publishUserMessage` | `(text, options) => Promise<void> \| void` | Required. Publishes a user message using the host's backend protocol. The adapter first updates local state and enters the `thinking` phase through the engine. |
| `fetchChunks` | `FetchChunksFunction` | Optional historical chunk fetcher used by catch-up. If absent, the engine's default implementation is used. |
| `stopGeneration` | `(dialogId: string) => Promise<void>` | Optional backend cancellation callback. Without it, stopping changes UI state but does not stop backend generation. |

The `publishUserMessage` options include `hidden` and the effective `dialogId`. This permits host applications to send non-visible control messages and to associate a message with the current dialog without forcing a particular wire format.

### Managed Dialogs And History

Providing `fetchDialogs` switches the adapter into managed-dialog mode. In that mode, the engine owns the active dialog, dialog list, and pagination state. Without it, the adapter remains in bare-transport mode and sidebar state remains empty.

| Field | Type | Behavior |
| --- | --- | --- |
| `fetchDialogs` | `(params) => Promise<FetchDialogsResult>` | Loads paginated active dialogs. Its presence enables managed-dialog mode. |
| `fetchDialogMessages` | `(params) => Promise<FetchDialogMessagesResult>` | Loads historical messages when switching dialogs. Without it, a selected dialog starts empty until new streaming data arrives. |
| `createDialog` | `() => Promise<{ dialogId: string }>` | Allocates a new backend dialog and makes it active. |
| `deleteDialog` | `(dialogId) => Promise<void>` | Deletes a dialog. |
| `renameDialog` | `(dialogId, title) => Promise<void>` | Renames a dialog. |
| `archiveDialog` | `(dialogId) => Promise<void>` | Archives a dialog and removes it from the active list. |
| `fetchArchivedDialogs` | `(params) => Promise<FetchDialogsResult>` | Loads archived dialogs for the archive view. |
| `unarchiveDialog` | `(dialogId) => Promise<void>` | Restores an archived dialog to the active list. |
| `dialogsPageSize` | `number` | Active dialog page size. Defaults to `20`. |
| `messagesPageSize` | `number` | Historical message page size. Defaults to `50`. |
| `chatTypeFilter` | `string` | Filters historical messages by GraphQL `chatType`; the frontend application uses `ADMIN_AI_CHAT`. |

Historical rows are expected in backend persistence order, oldest first, and may contain `HistoricalMessage` parts. The engine processes them into the unified state and applies the configured assistant display name, which defaults to `Mingo`.

### Approvals And Escalations

| Field | Type | Behavior |
| --- | --- | --- |
| `approveRequest` | `(requestId, options?) => Promise<void>` | Approves a pending tool-call request. |
| `rejectRequest` | `(requestId, reason?) => Promise<void>` | Rejects a pending tool-call request. |
| `approveEscalation` | `(offerId) => void \| Promise<void>` | Accepts an escalation offer through ticket-escalation behavior. |
| `rejectEscalation` | `(offerId) => void \| Promise<void>` | Rejects an escalation offer. |
| `displayApprovalTypes` | `readonly string[]` | Approval types rendered as actionable cards. Defaults to `['CLIENT']`. |

Approval callbacks are optional. If they are absent, approval cards can still be represented in state, but their action buttons are disabled by the consuming UI. Escalation callbacks are separate from tool-call approval callbacks because escalation offers resolve through ticket-escalation mutations rather than the approval endpoint.

### Model Presentation

| Field | Type | Behavior |
| --- | --- | --- |
| `assistantName` | `string` | Name shown for historical assistant messages. Defaults to `Mingo`. |
| `modelProvider` | `string \| null` | Baseline provider shown before live metadata arrives. |
| `modelLabel` | `string \| null` | Baseline model label shown before live metadata arrives. |

Live `message-metadata` chunks can refine model information for each turn. The baseline fields are especially useful for a new conversation before the first metadata event is received.

## Engine Configuration Flow

```mermaid
flowchart TD
    Start["Host Calls useNatsChatAdapter"] --> ActiveCheck{{"Adapter Active?"}}
    ActiveCheck -->|"No"| Idle["Preserve Local State And Disable Transport"]
    ActiveCheck -->|"Yes"| Build["Build natsWsEngineConfig"]
    Build --> Tail["Create natsWsLiveTail"]
    Build --> Ports["Attach Publish Fetch Stop And Approval Ports"]
    Tail --> Engine["Call useChatEngine"]
    Ports --> Engine
    Engine --> State["Return UnifiedChatState"]
```

`natsWsEngineConfig` destructures the NATS and control fields, then returns a configuration with these transport mappings:

- `useLiveTail`: `natsWsLiveTail({ getNatsWsUrl, clientConfig, topics })`
- `publish`: `publishUserMessage`
- `fetchChunks`: `fetchChunks`
- `stop`: `stopGeneration`
- `approve`: `approveRequest`
- `reject`: `rejectRequest`
- `approveEscalation`: `approveEscalation`
- `rejectEscalation`: `rejectEscalation`

The complete original configuration is also assigned to `history`, allowing the shared engine to use dialog and historical-message settings without duplicating those fields in the adapter.

## Live Message Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Hook as Nats Chat Adapter
    participant Engine as Chat Engine
    participant Tail as NATS WebSocket Tail
    participant Server as NATS Server

    Host->>Hook: Configure URL, topics, and callbacks
    Hook->>Engine: Provide engine configuration
    Engine->>Tail: Open active dialog subscription
    Tail->>Server: Subscribe to chat dialog subjects
    Host->>Hook: Submit user text
    Hook->>Engine: Append local user message and enter thinking phase
    Engine->>Host: Invoke publishUserMessage
    Server-->>Tail: Emit assistant chunks
    Tail-->>Engine: Deliver NATS events
    Engine-->>Hook: Accumulate trailing assistant message
    Hook-->>Host: Return updated UnifiedChatState
```

The adapter does not wait for the assistant response from `publishUserMessage`. The callback completes the upstream send operation, while the live tail delivers reply chunks independently. This allows the UI to render the user's message immediately and show a thinking state while the assistant response is assembled.

## Dialog And History Flow

```mermaid
flowchart TD
    Sidebar["Managed Dialog Sidebar"] --> FetchDialogs["fetchDialogs"]
    FetchDialogs --> DialogState["Dialog List And Pagination"]
    DialogState --> Select["Select Active Dialog"]
    Select --> FetchMessages["fetchDialogMessages"]
    FetchMessages --> Process["Process Historical Messages"]
    Process --> Thread["Hydrated Chat Thread"]
    Thread --> Tail["Live NATS Tail For Active Dialog"]
    Tail --> Thread
    DialogState --> Archive["Archived Dialog Actions"]
    Archive --> FetchArchived["fetchArchivedDialogs"]
    FetchArchived --> ArchivePage["Chat Archive State"]
```

Managed-dialog mode is activated by the presence of `fetchDialogs`, not by a separate boolean. The optional dialog mutation callbacks control which sidebar actions are available. This lets a host expose only the operations supported by its backend.

When a historical-message fetcher is present, the engine can hydrate a selected conversation before new streaming events arrive. The optional `chatTypeFilter` prevents unrelated persisted chat records from entering the active thread.

## Controlled And Managed Dialog Modes

The `dialogId` field distinguishes two lifecycle patterns:

- **Controlled mode:** The host supplies an explicit string or `null` and owns dialog selection and lifecycle externally. This supports v0 consumers such as a Tauri Fae Chat client.
- **Managed mode:** The host leaves `dialogId` as `undefined` and supplies dialog callbacks such as `fetchDialogs` and `fetchDialogMessages`. The adapter and engine manage selection, pagination, and sidebar state.

These modes are independent of the NATS connection itself. Both use the same live-tail construction and callback-based transport ports.

## Activation And Resource Behavior

`useNatsChatAdapter` accepts an optional `active` flag, which defaults to `true`. When inactive, the engine should not maintain a NATS subscription, perform catch-up fetches, or publish messages. Existing local message state is preserved so a mode switch does not erase the visible conversation.

`getNatsWsUrl` provides a second connection-level gate. Returning `null` short-circuits the NATS subscription while the hook remains available to the host. Hosts can use this for unavailable credentials, deferred configuration, or a temporarily unavailable deployment.

## Error And Capability Considerations

The adapter delegates backend errors and capability decisions to the host callbacks and shared engine:

- A missing optional callback represents an unsupported or intentionally hidden operation.
- A missing `fetchDialogMessages` callback means dialog selection can succeed without historical hydration.
- A missing `stopGeneration` callback stops only the UI-side status transition; backend generation continues.
- A missing approval callback leaves approval actions disabled rather than inventing a transport request.
- An incorrect topic configuration can leave an assistant placeholder in `thinking` because the reply chunks are being published on a different subject.
- A `null` WebSocket URL prevents subscription rather than attempting an invalid connection.

## Integration Guidance

A host integrating this module should:

1. Provide a stable `getNatsWsUrl` implementation that returns `null` until the URL and required credentials are available.
2. Implement `publishUserMessage` using the host's authenticated backend contract.
3. Match `topics` to the server's reply subject, especially `admin-message` for Mingo or admin chat.
4. Add `fetchChunks` when the host has a deployment-specific history endpoint or needs deterministic catch-up behavior.
5. Supply both `fetchDialogs` and `fetchDialogMessages` when sidebar navigation must restore persisted conversations.
6. Set `chatTypeFilter` when the backend stores multiple chat types in the same history source.
7. Wire approval, escalation, and cancellation callbacks only when the backend supports those operations.
8. Set `displayApprovalTypes` to the approval types emitted by the backend.
9. Use `active: false` when the surrounding mode should retain chat state without consuming transport resources.

## Testing Focus

Tests for an integration using Nats Chat Adapter Hooks should verify:

- The hook does not subscribe when `active` is false or `getNatsWsUrl` returns `null`.
- The configured `topics` are passed to the NATS live-tail factory.
- User text is rendered locally before or independently of the asynchronous publish callback.
- The effective dialog id and hidden-message flag reach `publishUserMessage`.
- NATS chunks accumulate into the expected assistant turn.
- A managed dialog configuration loads lists and historical messages with the expected page sizes.
- Dialog selection handles both hydrated history and the no-history callback case.
- Approval, escalation, archive, rename, delete, restore, and stop operations invoke only the callbacks that are configured.
- A mismatched topic is detected in integration tests so the UI cannot remain indefinitely in the thinking state.
- Historical messages are filtered correctly when `chatTypeFilter` is configured.

## API Summary

The public entry point is:

```typescript
useNatsChatAdapter(
  config: UseNatsChatAdapterConfig,
  options?: UseNatsChatAdapterOptions,
): UnifiedChatState
```

The lower-level configuration function is:

```typescript
natsWsEngineConfig(
  config: UseNatsChatAdapterConfig,
): UseChatEngineConfig
```

Use `useNatsChatAdapter` for React integration. Use `natsWsEngineConfig` when an integration needs to inspect or compose the engine configuration before passing it to the shared chat engine.

## Design Summary

Nats Chat Adapter Hooks is a callback-driven boundary between deployment-specific OpenFrame behavior and the reusable chat engine. NATS supplies the asynchronous live reply stream, while the host supplies URL construction, authentication, publishing, history APIs, dialog mutations, and action endpoints. This arrangement keeps the shared frontend library independent of a single backend protocol while preserving a consistent `UnifiedChatState` for chat UI consumers.

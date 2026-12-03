# Nats Chat Adapter Hooks

## Overview

The Nats Chat Adapter Hooks module provides the NATS WebSocket integration for the shared chat engine in `@flamingo-stack/openframe-frontend-core`. It adapts host-provided callbacks and connection settings into the engine's transport ports, then exposes the resulting `UnifiedChatState` through the `useNatsChatAdapter` React hook.

The adapter deliberately does not prescribe an HTTP API, authentication scheme, or message-publishing wire format. The host supplies those details through callbacks. The adapter is responsible for connecting the shared engine to a plain NATS WebSocket live tail, while the engine manages chat state, streaming phases, historical messages, dialog management, approvals, and escalation actions.

The implementation is provided by the OpenFrame OSS Library rather than this application repository: [use-nats-chat-adapter.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-nats-chat-adapter.ts).

## Responsibilities

The module has two public entry points:

- `natsWsEngineConfig` converts consumer configuration into a `UseChatEngineConfig`.
- `useNatsChatAdapter` passes that configuration to `useChatEngine` and returns unified chat state.

The adapter handles the integration boundary for:

- NATS WebSocket URL and optional client credentials.
- Live-tail topic selection for an active dialog.
- User-message publication.
- Historical chunk catch-up.
- Dialog list and message-history operations.
- Approval, escalation, and generation-stop actions.
- Activation and deactivation without discarding local chat state.

It does not itself parse assistant chunks or implement the chat state machine. Those behaviors remain in the shared chat engine and its transport and history abstractions.

## Architecture Overview

```mermaid
flowchart LR
    Host["Application Host"] -->|"UseNatsChatAdapterConfig"| Adapter["Nats Chat Adapter"]
    Adapter -->|"natsWsEngineConfig"| Engine["useChatEngine"]
    Adapter -->|"getNatsWsUrl and clientConfig"| LiveTail["NATS WebSocket Live Tail"]
    Host -->|"publish and history callbacks"| Engine
    LiveTail -->|"dialog chunks"| Engine
    Engine --> State["UnifiedChatState"]
    State --> UI["Chat UI"]
```

The host owns the deployment-specific ports. For example, `publishUserMessage` may call an authenticated HTTP endpoint or publish directly to a dedicated NATS subject. The adapter supplies that callback to the engine without inspecting its wire format.

The live tail is created with `natsWsLiveTail`. Its URL is obtained lazily through `getNatsWsUrl`, and its optional `topics` determine which NATS subjects are subscribed to for the active dialog. The default topic is `message`; hosts using administrative or Mingo chat must select the topic that their backend publishes.

## Public API

### UseNatsChatAdapterConfig

`UseNatsChatAdapterConfig` is the consumer-supplied configuration object. The required integration points are:

| Property | Type | Purpose |
| --- | --- | --- |
| `getNatsWsUrl` | `() => string \| null` | Builds the NATS WebSocket URL. Returning `null` prevents subscription. |
| `publishUserMessage` | `(text, options) => Promise<void> \| void` | Publishes a user message and receives `hidden` and `dialogId` options. |

The optional transport properties are:

| Property | Purpose |
| --- | --- |
| `clientConfig` | Supplies the optional NATS client name, user, and password. |
| `topics` | Selects live-tail message types. It defaults to `['message']`. |
| `fetchChunks` | Provides historical chunk catch-up when the websocket was unavailable or inactive. |
| `stopGeneration` | Cancels backend generation for a dialog. Without it, stopping only changes UI state. |
| `approveRequest` and `rejectRequest` | Resolve pending tool-call approval requests. |
| `approveEscalation` and `rejectEscalation` | Resolve ticket-escalation offers through their dedicated operations. |

The `dialogId` property determines dialog ownership:

- When omitted, the adapter manages the active dialog internally. This is the managed mode used by hosts that provide dialog fetching and sidebar operations.
- When explicitly set to a string or `null`, the adapter treats the value as controlled and uses it verbatim. The host retains lifecycle ownership.

This distinction is intentional. `undefined` means that the adapter may select a dialog; an explicit `null` is still a controlled value.

### Managed Dialog Configuration

Providing `fetchDialogs` switches the adapter into managed-dialog mode. The following callbacks extend the dialog lifecycle:

| Property | Purpose |
| --- | --- |
| `fetchDialogs` | Fetches a paginated active-dialog page for sidebar history. |
| `fetchDialogMessages` | Fetches paginated historical messages when a dialog is selected. |
| `createDialog` | Allocates a new backend dialog and activates its returned identifier. |
| `deleteDialog` | Deletes a dialog from history. |
| `renameDialog` | Changes a dialog title. |
| `archiveDialog` | Removes a dialog from the active list. |
| `fetchArchivedDialogs` | Fetches archived dialogs for the archive view. |
| `unarchiveDialog` | Restores an archived dialog to the active list. |

Missing callbacks disable the corresponding capability rather than causing the adapter to invent a backend operation. For example, without `renameDialog`, the rename affordance is hidden.

Additional managed-dialog settings include:

- `assistantName`, which defaults to `Mingo` for historical messages.
- `chatTypeFilter`, which filters historical messages by backend chat type.
- `dialogsPageSize`, which defaults to `20`.
- `messagesPageSize`, which defaults to `50`.
- `displayApprovalTypes`, which defaults to `['CLIENT']`.
- `modelProvider` and `modelLabel`, which provide baseline model information until live metadata arrives.

### UseNatsChatAdapterOptions

`UseNatsChatAdapterOptions` currently exposes the `active` gate. It defaults to `true`.

When `active` is `false`, the adapter performs no NATS subscription, catch-up fetch, or publication. Existing local message state is preserved, allowing a host to switch modes without losing the visible conversation. When the adapter becomes active again, the engine can resume its normal transport behavior.

## Configuration Assembly

`natsWsEngineConfig` destructures the transport-related callbacks and returns an engine configuration with three important parts:

1. It preserves the complete adapter configuration for history and managed-dialog behavior.
2. It creates `transport.useLiveTail` with `natsWsLiveTail({ getNatsWsUrl, clientConfig, topics })`.
3. It maps host callbacks to engine transport operations: `publish`, `fetchChunks`, `stop`, `approve`, `reject`, `approveEscalation`, and `rejectEscalation`.

```typescript
const engineConfig = natsWsEngineConfig({
  getNatsWsUrl,
  publishUserMessage,
  topics: ['admin-message'],
  fetchChunks,
  fetchDialogs,
  fetchDialogMessages,
})

const chatState = useNatsChatAdapter(engineConfig, { active: true })
```

The example shows the administrative topic because the backend topic must match the host's publishing convention. A host using the default client-chat subject can omit `topics`.

## Message And Event Flow

```mermaid
sequenceDiagram
    participant User as User
    participant UI as Chat UI
    participant Adapter as Nats Chat Adapter
    participant Engine as Chat Engine
    participant Host as Host Callbacks
    participant Nats as NATS WebSocket

    User->>UI: Submit message
    UI->>Adapter: publish through chat state
    Adapter->>Engine: Invoke transport publish
    Engine->>Host: publishUserMessage text and dialogId
    Host-->>Engine: Publication accepted
    Engine-->>UI: Local user message and thinking phase
    Nats-->>Adapter: Assistant chunks on dialog topic
    Adapter-->>Engine: Live-tail chunks
    Engine-->>UI: Accumulated assistant response
```

A message submission has immediate local effects: the engine appends the user message and changes `streamingPhase` to `thinking`. The callback then sends the message upstream. Assistant output is asynchronous; chunks arrive through the live tail and are accumulated into the trailing assistant message.

If the websocket was not available during part of a turn, `fetchChunks` allows the engine's catch-up path to retrieve missed events. This keeps the adapter compatible with mode changes, delayed websocket startup, and reconnect scenarios.

## Dialog And History Flow

```mermaid
flowchart TD
    Start["Adapter Active"] --> DialogMode{{"fetchDialogs Provided?"}}
    DialogMode -->|"No"| Bare["Bare Transport Mode"]
    DialogMode -->|"Yes"| Managed["Managed Dialog Mode"]
    Managed --> List["Fetch Dialog Page"]
    List --> Select["Select Active Dialog"]
    Select --> History{{"fetchDialogMessages Provided?"}}
    History -->|"Yes"| Fetch["Fetch Historical Messages"]
    History -->|"No"| Empty["Empty Thread Until Streaming"]
    Fetch --> Render["Process And Render History"]
    Bare --> RenderLive["Render Live Transport State"]
    Render --> RenderLive
```

Bare transport mode leaves sidebar fields empty and is suitable for a host that owns dialog lifecycle externally. Managed mode delegates dialog selection, pagination, and optional archive operations to the shared engine, using the configured callbacks as backend ports.

Historical rows are expected in backend persistence order, oldest first, and may include `HistoricalMessage` parts. The engine processes those rows before exposing them in `UnifiedChatState`. When `chatTypeFilter` is configured, messages with a different chat type are skipped.

## Subject And Topic Selection

For an active dialog, the live tail uses the subject pattern `chat.{dialogId}.{topic}`. The adapter defaults to the `message` topic. A host must set `topics` when its backend publishes on another subject, such as `admin-message`.

A topic mismatch is particularly significant: the user message can still be published and the UI can enter the `thinking` phase, but no matching assistant chunks arrive. The placeholder therefore remains in that phase until the topic is corrected or a catch-up path supplies the missing events.

## Approval And Escalation Actions

Approval and escalation actions are independent callback ports:

- Tool-call approval uses `approveRequest` and `rejectRequest` with the backend request identifier and optional rejection reason.
- Ticket escalation uses `approveEscalation` and `rejectEscalation` with an offer identifier.

If an approval callback is absent, the associated card can render but its action remains disabled. Escalation offers are not routed through the generic approval endpoint; they use their dedicated callbacks.

## Lifecycle And Failure Behavior

The adapter's behavior is callback-driven and intentionally conservative:

- A `null` URL disables the live subscription rather than attempting a connection.
- An inactive adapter does not publish, subscribe, or fetch catch-up chunks.
- Missing history callbacks do not fabricate data; a selected dialog may show an empty thread until new streaming data arrives.
- Missing dialog mutation callbacks hide the relevant affordance.
- Missing `stopGeneration` changes the local stop status but does not cancel backend generation.
- Missing approval callbacks leave approval controls disabled.

These behaviors allow the same hook to support both a minimal NATS transport consumer and a full sidebar-driven chat experience.

## Integration Guidance

When integrating the module:

1. Provide `getNatsWsUrl` with the host's current deployment and authentication context.
2. Provide `publishUserMessage`; the adapter does not define the request body or endpoint.
3. Match `topics` to the backend's NATS subjects before debugging stalled assistant responses.
4. Use controlled `dialogId` when an external client owns dialog lifecycle; omit it when the adapter should manage dialogs.
5. Add `fetchChunks` and `fetchDialogMessages` when the host must recover history across reconnects or dialog switches.
6. Add `stopGeneration` if stopping the UI must also stop backend work.
7. Set `displayApprovalTypes` and `chatTypeFilter` to match the backend's emitted values.
8. Supply model defaults when the composer must display model information before the first live metadata chunk.

## Component Relationships

The module depends on the following library-level contracts visible in the source file:

- `natsWsLiveTail` provides the NATS WebSocket transport factory.
- `useChatEngine` owns the unified chat state and orchestration.
- `UseChatEngineConfig` defines the transport and history configuration shape.
- `FetchChunksFunction` and `NatsMessageType` describe catch-up and topic contracts.
- `FetchDialogsParams`, `FetchDialogsResult`, and `UnifiedChatState` define managed dialog pagination and the hook's return value.
- `FetchDialogMessagesParams` and `FetchDialogMessagesResult` define historical message retrieval.

The adapter is therefore a thin integration layer: it selects the NATS live tail and wires host-owned operations into the shared engine, while the engine remains the source of truth for chat state transitions.

## Source And Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. Consult the [verified source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-nats-chat-adapter.ts) for the authoritative TypeScript interfaces and implementation details.

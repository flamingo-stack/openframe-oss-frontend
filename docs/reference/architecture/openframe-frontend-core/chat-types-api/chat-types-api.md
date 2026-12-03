# Chat Types Api

The Chat Types Api module defines the TypeScript contracts used by chat API calls, dialog management, approval actions, settings updates, and live message delivery. It is a type-only boundary in the OpenFrame frontend core library: it describes request and response shapes and the options and return values for chat subscription hooks, but it does not implement transport, persistence, rendering, or state transitions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application at runtime through the surrounding chat hooks, stream processors, NATS adapters, and UI components.

## Module Source

The source file is [`api.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/api.types.ts) in the OpenFrame OSS Library repository.

## Responsibilities

The Chat Types Api module has four related responsibilities:

- Define request and response contracts for sending messages, creating dialogs, listing dialogs, submitting approvals, and updating settings.
- Define the callback and lifecycle contract for chunk catch-up after a connection gap.
- Define the callback, reconnection, replay, and resynchronization contract for ordinary NATS dialog subscriptions.
- Define the JetStream subscription contract, including replay position, ordered-consumer recovery, and stream sequence reporting.

It intentionally leaves the following concerns to other modules:

- HTTP and WebSocket implementation.
- NATS client creation and connection management.
- Chunk decoding, deduplication implementation, and message reduction.
- Dialog persistence and pagination orchestration.
- Rendering and user interaction.

## Architecture Overview

The module sits between application-facing chat features and transport-specific implementations. Its types keep API payloads and live-delivery lifecycle signals consistent without coupling callers to a particular implementation.

```mermaid
flowchart LR
    App["Chat Application"] --> Contracts["Chat Types Api"]
    Contracts --> Http["HTTP API Operations"]
    Contracts --> Nats["NATS Dialog Subscription"]
    Contracts --> JetStream["JetStream Dialog Subscription"]
    Contracts --> Catchup["Chunk Catch-Up"]
    Http --> Dialogs["Dialog And Settings Data"]
    Nats --> Events["Live Chat Events"]
    JetStream --> Events
    Catchup --> Events
    Events --> Processor["Chat Stream Processing"]
    Processor --> App
```

The contracts are organized into four layers:

| Layer | Main types | Purpose |
| --- | --- | --- |
| Hook options | `UseChunkCatchupOptions`, `UseNatsDialogSubscriptionOptions`, `UseJetStreamDialogSubscriptionOptions` | Configure identifiers, transport callbacks, topics, replay behavior, authentication refresh, and retry policy. |
| Hook results | `UseChunkCatchupReturn`, `UseNatsDialogSubscriptionReturn`, `UseJetStreamDialogSubscriptionReturn` | Report connection state and expose recovery or processing operations to callers. |
| API payloads | `ChatAPIRequest`, `ChatAPIResponse`, `DialogCreateRequest`, `DialogCreateResponse`, `DialogListRequest`, `DialogListResponse` | Describe request and response bodies for chat and dialog operations. |
| Action and settings payloads | `ApprovalRequest`, `ApprovalResponse`, `ChatSettings`, `UpdateSettingsRequest`, `UpdateSettingsResponse` | Model approval decisions and assistant preferences. |

## Type Dependencies

The source imports shared transport and chat-domain types rather than redefining them. This gives the API contracts a narrow dependency surface.

```mermaid
flowchart TD
    ApiTypes["Chat Types Api"] --> ChatTypes["Chat Types"]
    ApiTypes --> NetworkTypes["Chat Network Types"]
    ApiTypes --> NatsTypes["NATS Reconnect Types"]
    ChatTypes --> ChatProtocol["Chat Protocol And Stream Processing"]
    NetworkTypes --> Transport["HTTP, WebSocket, And NATS Transport"]
    NatsTypes --> NatsClient["NATS Client Lifecycle"]
```

### Imported Types

- `ChatType` classifies the chat categories that can be requested during catch-up.
- `ChunkData` is the unit delivered to chunk-processing callbacks.
- `NatsMessageType` identifies the NATS event or topic associated with a payload.
- `FetchChunksFunction` allows callers to replace the default chunk-fetch implementation.
- `NatsBeforeReconnect` allows a disconnect handler to refresh authentication or stop reconnection with a `pause` or `terminal` verdict.

The exact definitions of these imported types belong to their respective shared modules. This module only composes them into hook-facing contracts.

## Chunk Catch-Up Contracts

### `UseChunkCatchupOptions`

`UseChunkCatchupOptions` configures recovery of missed chunks for a dialog.

| Property | Type | Meaning |
| --- | --- | --- |
| `dialogId` | `string \| null` | Dialog whose retained chunks should be fetched. A null value represents the absence of an active dialog. |
| `onChunkReceived` | `(chunk: ChunkData, messageType: NatsMessageType) => void` | Receives each fetched chunk and its message type. |
| `chatTypes` | `ChatType[] \| undefined` | Chat categories to fetch. The documented default is `['CLIENT_CHAT']`. |
| `fetchChunks` | `FetchChunksFunction \| undefined` | Optional replacement for the default fetch-based implementation. |

A caller can use `fetchChunks` to adapt the contract to a custom API client, test fixture, or embedding environment without changing the catch-up consumer.

### `UseChunkCatchupReturn`

The return contract exposes imperative recovery operations and state-safe counters:

- `catchUpChunks(fromSequenceId?)` fetches chunks beginning from an optional sequence identifier.
- `processChunk(chunk, messageType, forceProcess?)` attempts to process a chunk and returns whether it was accepted.
- `resetChunkTracking()` clears internal tracking guards.
- `startInitialBuffering()` starts the initial buffering phase.
- `isBufferingActive()` reports whether buffering is active.
- `processedCount()` returns the current de-duplicated chunk count through a getter. It is deliberately not a render-time number because callbacks can increment the count without causing a React render.
- `resetAndCatchUp()` resets guards and repeats catch-up from the latest known sequence identifier, which is useful after reconnection.

### Catch-Up Flow

```mermaid
sequenceDiagram
    participant Caller as "Chat Consumer"
    participant Catchup as "Chunk Catch-Up Hook"
    participant Fetcher as "Chunk API"
    participant Processor as "Message Processor"
    Caller->>Catchup: catchUpChunks(sequence)
    Catchup->>Fetcher: Fetch retained chunks
    Fetcher-->>Catchup: ChunkData and message type
    Catchup->>Catchup: Deduplicate and track sequence
    Catchup->>Processor: onChunkReceived(chunk, messageType)
    Processor-->>Caller: Updated conversation state
    Caller->>Catchup: resetAndCatchUp()
    Catchup->>Fetcher: Fetch from latest known sequence
```

## NATS Subscription Contracts

### `UseNatsDialogSubscriptionOptions`

This contract describes a regular NATS dialog subscription.

#### Subscription Selection

- `enabled` controls whether the subscription should be active.
- `dialogId` identifies the dialog subject or stream context.
- `topics` selects subscribed message types and defaults to `['message']`.
- `getNatsWsUrl()` supplies the NATS WebSocket URL, or returns null when configuration is not yet available.
- `clientConfig` optionally supplies a client name, user, and password.

#### Lifecycle Callbacks

The optional callbacks describe the transport lifecycle:

- `onEvent(payload, messageType)` receives an incoming event.
- `onConnect()` runs after connection establishment.
- `onDisconnect()` runs after disconnection.
- `onSubscribed()` runs after the requested topics are subscribed.
- `onBeforeReconnect()` runs before the NATS WebSocket client attempts reconnection and can refresh authentication or return a verdict that pauses or terminates the dial loop.

#### Reconnection Backoff

`reconnectionBackoff` allows callers to tune retry scheduling:

- `fastRetries` sets the number of attempts using the fast retry delay.
- `fastRetryDelayMs` sets that fast-phase delay.
- `initialDelayMs` sets the base delay for exponential retry.
- `maxDelayMs` caps a single delay.
- `multiplier` controls exponential growth.

When fields are omitted, the implementation uses `NETWORK_CONFIG` defaults. The documented schedule applies jitter of plus or minus 50 percent on top of the selected delay.

### `UseNatsDialogSubscriptionReturn`

The regular NATS hook reports:

- `isConnected`: whether the NATS client is connected.
- `isSubscribed`: whether the dialog topics are subscribed.
- `reconnectionCount`: the number of reconnects after a disconnect, starting at zero.

### NATS Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Connecting: enabled and URL available
    Connecting --> Connected: connection established
    Connected --> Subscribed: topics subscribed
    Subscribed --> Connected: connection remains active
    Subscribed --> Reconnecting: disconnect detected
    Reconnecting --> Connecting: authentication refreshed or retry allowed
    Reconnecting --> Disabled: retry paused or terminated
    Connected --> Disabled: disabled or dialog cleared
    Subscribed --> Disabled: disabled or dialog cleared
```

## JetStream Subscription Contracts

### `UseJetStreamDialogSubscriptionOptions`

The JetStream contract extends the ordinary subscription lifecycle with ordered replay and explicit gap recovery.

#### Stream And Replay Position

- `streamName` selects the JetStream stream and defaults to `CHAT_CHUNKS`.
- `topic` selects the single NATS message type to consume.
- `optStartSeq` controls replay behavior. A sequence resumes from that sequence plus one; zero replays all retained messages for the dialog; null or undefined starts a live tail using a new consumer.
- `inactiveThresholdMs` configures the inactivity threshold for a live-tail consumer. It is passed to the underlying ordered subscription and only applies while the hook is live-tailing before the first delivery.

#### Event And Lifecycle Callbacks

The hook supports the standard callbacks and two replay-specific callbacks:

- `onReplayComplete()` signals that the first consumer has finished its initial backlog.
- `onCatchUpStart()` signals that a rebuilt tail has started replaying messages retained during a gap.
- `onEvent(payload, messageType)` receives each delivered event.
- `onConnect()`, `onDisconnect()`, `onSubscribed()`, and `onBeforeReconnect()` have the same lifecycle roles as the regular NATS contract.

#### External Resynchronization

`resyncSignal` is a host-controlled counter. The value itself has no meaning; every increase tells the hook that an embedding shell or another external observer suspects that the tail missed messages. The hook treats an increase like a reconnect and coalesces it with a simultaneous visibility-change signal into one rebuild.

### `UseJetStreamDialogSubscriptionReturn`

The JetStream result reports connection state and recovery progress:

- `isConnected` and `isSubscribed` report transport state.
- `reconnectionCount` increments whenever the live tail is re-established after a NATS reconnect, ordered-consumer recreation, visibility recovery, or `resyncSignal` increase. It indicates that replay may still be arriving and is not the signal to refetch persisted history.
- `caughtUpCount` increments after a recovered tail has delivered all retained messages for the dialog. Callers should refetch persisted history when this changes, because the refetch must merge after replay has completed.
- `currentStreamSeq` contains the highest observed JetStream stream sequence, or null before the first delivery.

### Replay And Recovery Flow

```mermaid
sequenceDiagram
    participant Consumer as "Chat Consumer"
    participant Hook as "JetStream Subscription"
    participant Stream as "CHAT_CHUNKS Stream"
    participant History as "Persisted History"
    Consumer->>Hook: Enable dialog with optStartSeq
    Hook->>Stream: Create ordered consumer
    Stream-->>Hook: Replay retained events
    Hook-->>Consumer: onEvent for each event
    Hook-->>Consumer: onReplayComplete()
    Stream-->>Hook: Disconnect or gap detected
    Hook-->>Consumer: reconnectionCount increases
    Hook->>Stream: Rebuild consumer from highest seen sequence
    Hook-->>Consumer: onCatchUpStart()
    Stream-->>Hook: Replay events retained after the gap
    Hook-->>Consumer: caughtUpCount increases
    Consumer->>History: Refetch persisted history
    History-->>Consumer: Merge history after replay
```

The ordering of `caughtUpCount` and the history refetch is significant. Refetching before replay finishes can merge persisted history without replayed turns, allowing those turns to appear again when the replay arrives.

## HTTP API Contracts

### Sending A Chat Message

`ChatAPIRequest` contains:

- `dialogId`: target dialog identifier.
- `message`: message text.
- `metadata`: optional arbitrary key-value data for the request.

`ChatAPIResponse` contains:

- `success`: operation status.
- `messageId`: optional identifier assigned to the accepted message.
- `error`: optional error description.

```typescript
const request: ChatAPIRequest = {
  dialogId: 'dialog-123',
  message: 'Summarize the latest device alerts',
  metadata: { source: 'dashboard' },
};
```

The type does not prescribe an endpoint, HTTP verb, authentication mechanism, or error class. Those concerns belong to the API client implementation.

### Creating A Dialog

`DialogCreateRequest` accepts an optional `name` and optional metadata. `DialogCreateResponse` returns the required dialog `id`, the optional resolved `name`, and a required ISO-like timestamp string in `createdAt`.

```typescript
const createRequest: DialogCreateRequest = {
  name: 'Device Alert Review',
  metadata: { workspace: 'operations' },
};
```

### Listing Dialogs

`DialogListRequest` supports optional pagination and ordering:

- `page` and `pageSize` define the requested page.
- `orderBy` is restricted to `createdAt`, `updatedAt`, or `name`.
- `orderDirection` is restricted to `asc` or `desc`.

`DialogListResponse` returns a `dialogs` array plus `total`, `page`, and `pageSize`. Each dialog item contains a required `id` and `createdAt`, with optional `name`, `updatedAt`, `lastMessage`, and `messageCount`.

```mermaid
flowchart TD
    ListRequest["DialogListRequest"] --> DialogService["Dialog List Service"]
    DialogService --> DialogItems["Dialog Items"]
    DialogItems --> Pagination["total, page, pageSize"]
    DialogService --> ListResponse["DialogListResponse"]
    Pagination --> ListResponse
```

## Approval Contracts

`ApprovalRequest` represents a decision about a pending operation:

- `requestId` identifies the approval request.
- `approved` records the boolean decision.
- `reason` optionally explains the decision.

`ApprovalResponse` reports `success` and can include an `error` string when the operation fails.

These types describe the API exchange only. They do not define how approval requests are displayed, batched, or associated with chat messages.

## Settings Contracts

`ChatSettings` models optional assistant and user-experience preferences:

- `assistantName` and `assistantType` identify the assistant presentation.
- `avatarUrl` identifies an optional avatar resource.
- `autoScroll` controls automatic conversation scrolling.
- `soundEnabled` controls sound feedback.
- `notificationsEnabled` controls notification behavior.

`UpdateSettingsRequest` accepts a `Partial<ChatSettings>`, allowing callers to update only selected preferences. `UpdateSettingsResponse` reports `success`, may return the resulting complete `settings`, and may include an `error`.

```typescript
const settingsUpdate: UpdateSettingsRequest = {
  settings: {
    autoScroll: true,
    notificationsEnabled: false,
  },
};
```

## Integration Guidance

### Selecting A Contract

Use the contract that matches the operation boundary:

1. Use the API request and response types for request-response operations.
2. Use `UseChunkCatchupOptions` when recovering retained chunks through an API fetch.
3. Use the regular NATS options when only live topic delivery and basic reconnect state are required.
4. Use the JetStream options when ordered replay, stream sequence tracking, or explicit catch-up completion is required.
5. Use `caughtUpCount`, rather than `reconnectionCount`, as the trigger for refetching persisted history after a JetStream gap.

### Preserving Recovery Semantics

Consumers should preserve the distinction between these signals:

- `reconnectionCount` means recovery has started and replay may still be in flight.
- `onReplayComplete` means the first JetStream consumer has completed its initial backlog.
- `onCatchUpStart` means a rebuilt tail has begun gap recovery.
- `caughtUpCount` means the recovered tail has delivered the retained backlog and persisted history can be refetched safely.

### Handling Optional Fields

Most API payload fields are optional by design. Callers should not assume that dialog names, last messages, message counts, settings responses, message identifiers, or error descriptions are present. The required fields identify the minimum information needed to route or classify the operation.

### Avoiding Transport Coupling

The contracts do not guarantee a particular HTTP endpoint, NATS subject format, response serialization, or authentication storage mechanism. Implementations should keep those details in transport adapters and use these interfaces as the stable boundary exposed to chat features.

## Error And State Model

The module uses two complementary error conventions:

- API response types expose an optional `error` string alongside a boolean `success` flag.
- Subscription hooks expose connection and replay state through booleans, counters, callbacks, and nullable identifiers rather than throwing errors through the type contract.

The source does not define error subclasses, retry exceptions, HTTP status mappings, or user-facing error messages. Those behaviors must be documented by the transport and presentation layers that consume these types.

## Testing Considerations

Tests built around this module should verify contract behavior at integration boundaries rather than test runtime logic in the type declarations themselves. Useful scenarios include:

- A message request with and without metadata.
- Dialog creation with omitted and supplied names.
- Dialog list ordering and pagination combinations.
- Partial settings updates and responses with or without returned settings.
- Approval requests with omitted reasons.
- Catch-up starting from a null, omitted, or explicit sequence identifier.
- NATS callbacks firing in the expected connection order.
- JetStream replay completing before `caughtUpCount` changes.
- A simultaneous visibility recovery and `resyncSignal` increase producing one rebuild.
- A history refetch triggered by `caughtUpCount`, not prematurely by `reconnectionCount`.

## Summary

Chat Types Api is the contract layer for OpenFrame chat transport and API integration. It unifies conventional API payloads with live NATS and JetStream lifecycle semantics, while keeping implementation details outside the type boundary. Its most important design distinction is between connection recovery beginning and recovery completing: consumers can observe the former through `reconnectionCount`, but should synchronize persisted-history refetches with the latter through `caughtUpCount`.

# Chat Types Api

The Chat Types Api module defines the TypeScript contracts used by OpenFrame chat clients, API adapters, and real-time subscription hooks. It is implemented by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module is deliberately transport-oriented rather than UI-oriented. It describes:

- Chat message submission and response envelopes.
- Dialog creation and paginated dialog listing.
- Approval requests and approval outcomes.
- Chat settings reads and updates.
- Catch-up behavior for missed chunks.
- NATS WebSocket and JetStream dialog subscriptions.

## Source And Ownership

The module's core definitions come from the following verified library file:

[OpenFrame OSS Library `api.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/api.types.ts)

The frontend repository consumes these definitions from the pinned `@flamingo-stack/openframe-frontend-core` package. The module therefore acts as a shared boundary between application code and the chat transport implementations supplied by the library.

## Responsibilities

Chat Types Api has four main responsibilities:

1. **Define request and response shapes** for dialogs, messages, approvals, and settings.
2. **Describe subscription configuration** for NATS WebSocket and JetStream consumers.
3. **Describe catch-up control** when a client reconnects or detects that a stream may have skipped messages.
4. **Make delivery state explicit** through connection, subscription, reconnection, replay, and sequence fields.

It does not perform network calls, manage React state, parse messages, or render chat UI. Those behaviors are implemented by consumers such as chat transport hooks, stream processors, dialog stores, and chat components.

## Architecture Overview

The module sits between application-facing chat workflows and transport-specific implementations. Its types reference shared chat and network contracts, while NATS-specific behavior is represented through callback and configuration fields rather than a concrete client implementation.

```mermaid
flowchart LR
    App["Web Application"] --> Contracts["Chat Types Api"]
    Contracts --> Api["HTTP API Adapters"]
    Contracts --> Nats["NATS WebSocket Subscription"]
    Contracts --> JetStream["JetStream Subscription"]
    Contracts --> Catchup["Chunk Catch-Up"]
    Api --> Dialogs["Dialog And Settings Services"]
    Nats --> Events["Live Chat Events"]
    JetStream --> Replay["Ordered Replay And Live Tail"]
    Catchup --> History["Persisted Chunk History"]
```

The contract layer separates callers from transport details:

- HTTP callers provide request objects and interpret success or error envelopes.
- NATS callers provide URL, credentials, lifecycle callbacks, and optional retry tuning.
- JetStream callers additionally control stream replay and resynchronization semantics.
- Chunk catch-up callers receive a de-duplicated stream of missed messages.

## Component Inventory

### API Request And Response Types

| Type | Purpose |
| --- | --- |
| `ChatAPIRequest` | Submits a message to an existing dialog. |
| `ChatAPIResponse` | Reports message submission success and optionally returns a message identifier. |
| `DialogCreateRequest` | Supplies an optional dialog name and metadata when creating a dialog. |
| `DialogCreateResponse` | Returns the created dialog identifier, optional name, and creation timestamp. |
| `DialogListRequest` | Defines optional pagination and ordering for dialog retrieval. |
| `DialogListResponse` | Returns dialog rows and pagination totals. |
| `ApprovalRequest` | Sends an approval decision for a pending request. |
| `ApprovalResponse` | Reports whether the approval decision was accepted. |
| `ChatSettings` | Represents configurable chat presentation and behavior settings. |
| `UpdateSettingsRequest` | Wraps a partial settings update. |
| `UpdateSettingsResponse` | Reports update success and may return the resulting settings. |

### Subscription And Catch-Up Types

| Type | Purpose |
| --- | --- |
| `UseChunkCatchupOptions` | Configures retrieval and processing of historical chunks. |
| `UseChunkCatchupReturn` | Exposes catch-up commands, chunk processing, buffering, and tracking. |
| `UseNatsDialogSubscriptionOptions` | Configures a NATS WebSocket dialog subscription. |
| `UseNatsDialogSubscriptionReturn` | Reports NATS connection and subscription state. |
| `UseJetStreamDialogSubscriptionOptions` | Configures an ordered JetStream dialog consumer. |
| `UseJetStreamDialogSubscriptionReturn` | Reports live-tail, replay, resynchronization, and stream sequence state. |

## HTTP API Contracts

### Message Submission

`ChatAPIRequest` requires a `dialogId` and a string `message`. The optional `metadata` field is an open record for application-specific context. The corresponding `ChatAPIResponse` uses a boolean `success` flag and can provide either a `messageId` or an `error` description.

The type does not enforce a mutually exclusive success and error combination. Runtime adapters should preserve the API's response semantics and callers should use `success` as the primary discriminator.

```typescript
const request: ChatAPIRequest = {
  dialogId: 'dialog-123',
  message: 'Show the latest device alerts',
  metadata: { surface: 'mingo' },
};

const response: ChatAPIResponse = await sendChatMessage(request);
if (!response.success) {
  throw new Error(response.error ?? 'Chat message submission failed');
}
```

### Dialog Creation

`DialogCreateRequest` allows callers to omit both fields, which supports server-generated names and metadata defaults. `DialogCreateResponse` returns a required identifier and ISO-compatible timestamp string through `createdAt`.

The contract intentionally keeps the timestamp as a string. Serialization, timezone interpretation, and display formatting remain responsibilities of the API client or presentation layer.

### Dialog Listing

`DialogListRequest` provides optional pagination through `page` and `pageSize`. Ordering is constrained to `createdAt`, `updatedAt`, or `name`, and direction is constrained to `asc` or `desc`.

`DialogListResponse` includes:

- `dialogs`: dialog summaries.
- `total`: total number of matching dialogs.
- `page`: the page represented by the response.
- `pageSize`: the effective page size.

Each dialog summary requires `id` and `createdAt`, while `name`, `updatedAt`, `lastMessage`, and `messageCount` are optional. Consumers should tolerate summaries that do not yet have a last message or message count.

```typescript
const query: DialogListRequest = {
  page: 1,
  pageSize: 25,
  orderBy: 'updatedAt',
  orderDirection: 'desc',
};

const result: DialogListResponse = await listDialogs(query);
const hasNextPage = result.page * result.pageSize < result.total;
```

### Approval Operations

`ApprovalRequest` carries a required `requestId`, a boolean `approved` decision, and an optional human-readable `reason`. The response is a simple success envelope with an optional error string.

The reason field supports both approval and refusal explanations. Since the type does not constrain the field based on `approved`, the receiving service decides whether a reason is required for a particular decision.

### Settings Operations

`ChatSettings` centralizes optional chat preferences:

- Assistant identity: `assistantName`, `assistantType`, and `avatarUrl`.
- Interaction behavior: `autoScroll` and `soundEnabled`.
- Notification behavior: `notificationsEnabled`.

`UpdateSettingsRequest` uses `Partial<ChatSettings>`, so an update can change one setting without resending the complete configuration. `UpdateSettingsResponse` may return the resulting complete settings object, allowing callers to replace a stale local snapshot after a successful update.

## Chunk Catch-Up

`UseChunkCatchupOptions` describes recovery for messages that may have been missed by a live subscription. The caller supplies a nullable `dialogId`, an `onChunkReceived` callback, and optionally a list of `chatTypes` or a custom `fetchChunks` implementation.

The default chat type is documented as `CLIENT_CHAT`. The custom fetch function makes the hook adaptable to different API clients, authentication layers, and test environments without changing the chunk-processing contract.

`UseChunkCatchupReturn` exposes the following operations:

| Member | Behavior |
| --- | --- |
| `catchUpChunks` | Fetches chunks beginning after an optional sequence identifier. |
| `processChunk` | Processes a chunk and returns whether it was accepted. `forceProcess` can override normal guards. |
| `resetChunkTracking` | Clears de-duplication and sequence tracking state. |
| `startInitialBuffering` | Starts the initial buffering phase. |
| `isBufferingActive` | Reports whether initial buffering is active. |
| `processedCount` | Returns the current de-duplicated chunk count through a getter. |
| `resetAndCatchUp` | Resets internal guards and catches up from the last known sequence. |

The `processedCount` getter is intentionally a function rather than a number. Chunk callbacks can advance the tally without causing a React render, so a numeric snapshot could become stale immediately.

```mermaid
flowchart TD
    Start["Subscription Starts"] --> Buffer["Initial Buffering"]
    Buffer --> Live["Process Live Chunks"]
    Live --> Gap{{"Gap Or Reconnect Detected?"}}
    Gap -->|"No"| Live
    Gap -->|"Yes"| Reset["Reset Tracking"]
    Reset --> Catchup["Catch Up From Last Sequence"]
    Catchup --> Deduplicate["De-Duplicate Chunks"]
    Deduplicate --> Resume["Resume Live Processing"]
    Resume --> Live
```

## NATS WebSocket Subscription

`UseNatsDialogSubscriptionOptions` describes a dialog-scoped NATS WebSocket subscription. The required fields are:

- `enabled`, which controls whether the subscription should be active.
- `dialogId`, which identifies the dialog or indicates that no dialog is selected.
- `getNatsWsUrl`, which lazily returns the WebSocket URL or `null` while configuration is unavailable.

The default topic set is documented as `message`. Callers can override it with `topics` and receive events through `onEvent`. Lifecycle callbacks make connection transitions observable through `onConnect`, `onDisconnect`, and `onSubscribed`.

### Authentication And Reconnection

`onBeforeReconnect` runs after disconnect and before the underlying `nats.ws` client attempts reconnection. It can refresh cookies or tokens and may return a `pause` or `terminal` verdict through the shared `NatsBeforeReconnect` contract.

`clientConfig` supports optional NATS client identity and credentials through `name`, `user`, and `pass`. `reconnectionBackoff` allows callers to tune retry behavior:

1. A fast retry phase may use `fastRetries` and `fastRetryDelayMs`.
2. The exponential phase starts from `initialDelayMs`.
3. Each attempt applies `multiplier` until reaching `maxDelayMs`.
4. Jitter is applied by the implementation on top of the computed delay.

`UseNatsDialogSubscriptionReturn` exposes `isConnected`, `isSubscribed`, and `reconnectionCount`. The counter starts at zero and increases after a client reconnects following a disconnect.

## JetStream Dialog Subscription

The JetStream contract extends the live-tail model with ordered replay and explicit recovery signals. `UseJetStreamDialogSubscriptionOptions` requires a `topic`, while `streamName` defaults to `CHAT_CHUNKS`.

### Starting Position

`optStartSeq` controls where the ordered consumer begins:

- A sequence value resumes from the following JetStream sequence.
- `0` requests replay of everything retained for the dialog.
- `null` or `undefined` uses a new live-only consumer that starts when the server creates it.

The first consumer's backlog is reported through `onReplayComplete`. Subsequent recovery can report `onCatchUpStart` when a recreated consumer begins delivering retained messages after a gap.

### Recovery Signals

`resyncSignal` is an externally managed counter. A host increments it when it knows that the tail may have missed messages, even if the browser did not emit a reliable `visibilitychange` event. Any increase is treated like a reconnect.

The returned `reconnectionCount` indicates that the live tail has been re-established, but replay may still be arriving. Consumers should wait for `caughtUpCount` before refetching persisted history. This ordering prevents a history fetch from racing with replayed events and displaying duplicate turns.

`UseJetStreamDialogSubscriptionReturn` provides:

- `isConnected`: whether the NATS connection is active.
- `isSubscribed`: whether the ordered consumer is subscribed.
- `reconnectionCount`: number of tail re-establishment events.
- `caughtUpCount`: number of completed recovery replays after a tail gap.
- `currentStreamSeq`: highest observed JetStream sequence, or `null` before the first delivery.

```mermaid
sequenceDiagram
    participant Client as "Chat Client"
    participant Hook as "JetStream Hook"
    participant Stream as "CHAT_CHUNKS Stream"
    participant History as "Persisted History API"
    Client->>Hook: Configure dialog and topic
    Hook->>Stream: Create ordered consumer
    Stream-->>Hook: Replay retained chunks
    Hook-->>Client: onReplayComplete
    Stream-->>Hook: Deliver live events
    Hook-->>Client: Update currentStreamSeq
    Stream--xHook: Connection gap
    Hook-->>Client: Increment reconnectionCount
    Hook->>Stream: Recreate consumer from last sequence
    Stream-->>Hook: Replay missed chunks
    Hook-->>Client: Increment caughtUpCount
    Client->>History: Refetch persisted history
```

## Data Flow And State Boundaries

The normal message path combines an HTTP or command submission with real-time delivery:

```mermaid
flowchart TD
    Composer["Chat Composer"] --> Submit["Chat API Request"]
    Submit --> Service["Chat Service"]
    Service --> Accepted["Chat API Response"]
    Service --> Publish["Publish Chat Chunk"]
    Publish --> Nats["NATS Or JetStream"]
    Nats --> Subscription["Dialog Subscription"]
    Subscription --> Callback["onEvent Or onChunkReceived"]
    Callback --> Store["Dialog Or Thread Store"]
    Store --> View["Chat Message View"]
```

The API response confirms acceptance of the submission, while the subscription carries the resulting event stream. Consumers should not assume that a successful `ChatAPIResponse` contains the complete assistant response; streaming events may arrive later through NATS or JetStream.

## Integration Guidance

### Selecting A Transport

Use the NATS subscription contract when the application needs a straightforward live dialog tail. Use the JetStream contract when the application needs ordered replay, explicit stream sequence tracking, or recovery after a visibility or host-reported gap.

### Handling Reconnects

For NATS, `reconnectionCount` is the signal that a reconnect occurred. For JetStream, treat `reconnectionCount` as an indication that recovery has started and `caughtUpCount` as the safe point for refetching persisted history.

### Providing Authentication

Build the URL lazily through `getNatsWsUrl`. Return `null` until tenant, session, or authentication configuration is ready. Use `onBeforeReconnect` to refresh short-lived credentials before dialing again.

### Preserving Idempotency

Chunk handlers should use the sequence and message metadata supplied by the network-layer contracts to de-duplicate events. Do not reset tracking during an ordinary render or a transient callback change. Use `resetAndCatchUp` only when the recovery workflow requires it.

### Testing

The contracts support isolated tests by allowing callers to inject `fetchChunks`, provide deterministic URL builders, and observe lifecycle callbacks. Tests should cover:

- Empty or unavailable dialog identifiers.
- Successful and failed API envelopes.
- Partial settings updates.
- Pagination and ordering values.
- Initial live-tail subscription.
- Replay from an explicit JetStream sequence.
- Reconnection followed by catch-up completion.
- A host `resyncSignal` increment arriving alongside a visibility event.

## Error And Optionality Model

Most API responses use optional error fields instead of throwing through the type layer. Callers should therefore handle both transport exceptions and successful HTTP responses whose `success` field is `false`.

Optional fields are used to support progressive and partially populated data:

- Dialog names and message summaries may be absent.
- Settings may be updated incrementally.
- NATS callbacks may be omitted when a caller does not need lifecycle notifications.
- Connection URLs may be unavailable temporarily.
- JetStream replay and catch-up callbacks are optional.

The types do not validate values at runtime. Boundary adapters remain responsible for parsing external data, validating required fields, and converting malformed responses into safe application errors.

## Operational Summary

Chat Types Api is the shared contract surface for chat request handling and real-time delivery. Its most important operational distinction is between ordinary connection state and recovery completion:

- `isConnected` and `isSubscribed` describe current transport state.
- `reconnectionCount` reports that a live tail was re-established.
- `caughtUpCount` reports that a JetStream recovery replay has completed.
- `currentStreamSeq` identifies the latest observed JetStream position.
- `processedCount` reports de-duplicated chunk processing without pretending to be reactive state.

Keeping these signals separate allows the application to render promptly while still deferring history reconciliation until replay is complete.
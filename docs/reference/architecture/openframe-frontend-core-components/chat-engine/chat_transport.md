# Chat Transport

The Chat Transport module defines the backend ports used by the chat engine. It separates how a chat sends work and receives answer chunks from how the engine manages turns, reducers, optimistic messages, history, and dialog state.

The module is supplied by the OpenFrame Frontend Core library and is consumed by applications such as `apps/web`. Its source is [`chat-transport.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts).

## Responsibilities

Chat Transport provides the following capabilities:

- Defines the live-tail and request-response stream transport contracts.
- Defines history and dialog-management capabilities as optional backend functions.
- Adapts a plain NATS WebSocket subscription to the live-tail contract.
- Adapts a JetStream dialog consumer to the live-tail contract.
- Prevents duplicate delivery from at-least-once tails by stream sequence.
- Carries approval, escalation, attachment, playbook, and record-targeting information without owning UI behavior.
- Reports stream refusal separately from transport failures through `ChatTurnRefused`.

It deliberately does not implement the chat reducer or render messages. The engine invokes these ports, while the thread store owns the resulting conversation state. See [Chat Thread Store](chat_thread_store.md) for reducer-backed thread persistence.

## Position in the Chat Engine

A host supplies a `ChatTransport` and, optionally, a `ChatHistoryBackend` to the engine. The engine uses the selected transport for sending and receiving turns, then applies normalized chunks to its thread state.

```mermaid
flowchart LR
    Host["Chat Host"] --> Provider["Chat Engine Provider"]
    Provider --> Engine["Chat Engine"]
    Engine --> Transport["Chat Transport"]
    Engine --> History["Chat History Backend"]
    Transport --> Backend["NATS, JetStream, Tauri, or SSE Backend"]
    History --> Persistence["Dialog and Message Persistence"]
    Engine --> Store["Chat Thread Store"]
    Store --> UI["Chat Components"]
```

The transport is fixed for the lifetime of an engine instance. A host chooses either a live tail or a stream transport rather than switching transport kinds during a conversation.

## Transport Models

### Live-Tail Transport

`ChatLiveTailTransport` models a publish-and-subscribe backend:

1. The engine calls `publish` with the user text and send options.
2. The transport publishes the request to the backend.
3. The backend emits response chunks on a dialog subscription.
4. `useLiveTail` passes raw payloads and their message types to the engine.
5. The engine decodes and applies the chunks to the active thread.

This model is used for backends where the answer is not the direct response to the publish operation, including NATS WebSocket, JetStream, and bridge-style transports.

```mermaid
sequenceDiagram
    participant Composer
    participant Engine
    participant Transport
    participant Backend
    participant Tail
    participant Thread

    Composer->>Engine: Send text and options
    Engine->>Transport: publish(text, dialogId, options)
    Transport->>Backend: Publish request
    Backend-->>Tail: Dialog chunks
    Tail-->>Engine: onEvent(payload, messageType)
    Engine->>Thread: Decode and apply chunks
    Engine-->>Composer: Updated turn state
```

### Stream Transport

`ChatStreamTransport` models a request whose response is the answer:

1. The engine constructs a `ChatStreamTurn`.
2. `openTurn` sends the turn with an `AbortSignal`.
3. The backend returns an `AsyncIterable<UiChunk>`.
4. The engine consumes the iterable and updates the thread as chunks arrive.
5. The optional `dialogIdOf` callback lets the server identify a dialog minted during the first send.

This model is appropriate for an SSE-style chat endpoint or another backend where the response itself is the UI message stream.

```mermaid
flowchart TD
    Send["Engine creates ChatStreamTurn"] --> Open["openTurn(turn, signal)"]
    Open --> Response["AsyncIterable of UiChunk"]
    Response --> Decode["Engine decodes each chunk"]
    Decode --> Dialog["dialogIdOf identifies dialog"]
    Decode --> Apply["Thread reducer applies updates"]
    Apply --> Render["Chat UI renders the turn"]
```

## Live-Tail Contract

### `ChatLiveTailOptions`

`ChatLiveTailOptions` is the callback surface supplied to a live-tail hook.

| Field | Purpose |
| --- | --- |
| `enabled` | Enables or disables the subscription. |
| `dialogId` | Identifies the dialog to subscribe to, or `null` when no dialog is open. |
| `fromSeq` | Highest sequence already present in history. `undefined` means history has not been read, while `null` means history has no sequence. |
| `onEvent` | Receives one raw payload and its `NatsMessageType`. |
| `onConnect` | Signals that the tail connected. Non-replaying tails use this to trigger history catch-up. |
| `onResync` | Signals that a replaying tail completed recovery after a gap. |
| `onReplayComplete` | Signals completion of an ordered initial replay, when supported. |
| `onSubscribed` | Signals that the dialog subscription is active. This supports transports that must wait before publishing. |
| `onCatchUpStart` | Signals the beginning of replay after a reconnect or consumer recreation. |

`UseChatLiveTail` is a React hook-shaped function. The hook may be recreated on render, but its internal hook order must remain stable.

### `ChatLiveTailTransport`

The transport contract contains these capabilities:

- `useLiveTail`: Required subscription hook.
- `publish`: Sends text and `UnifiedSendMessageOptions` together with the current dialog ID.
- `replays`: Indicates whether the tail replays missed messages itself. If false, the engine may use `fetchChunks` after reconnect.
- `awaitsSubscription`: Requests publication only after `onSubscribed` confirms that the tail is listening. The engine waits up to 30 seconds for this condition.
- `fetchChunks`: Optional history back-fill for non-replaying tails.
- `stop`: Optional backend cancellation for the running answer.
- `approve` and `reject`: Optional approval-card actions.
- `approveEscalation` and `rejectEscalation`: Optional escalation-offer actions.

The optional capabilities are intentional. If a backend does not provide one, the engine can hide or disable the related affordance rather than assuming the operation exists.

## NATS Live-Tail Adapters

### Plain NATS WebSocket Tail

`natsWsLiveTail` creates a `UseChatLiveTail` implementation around `useNatsDialogSubscription`.

- `getNatsWsUrl` supplies the WebSocket URL.
- `clientConfig` can provide the NATS client name, user, and password.
- `topics` optionally restricts the subscribed message types.
- `onEvent` receives messages from subjects associated with the dialog.
- `onConnect` and `onSubscribed` propagate subscription lifecycle events.

This adapter does not replay missed messages. A live-tail transport using it should provide `fetchChunks` when reconnect recovery is required. The documented subject convention is `chat.<dialogId>.<topic>`, with `message` and `admin-message` among the supported topic suffixes.

### JetStream Tail

`jetStreamLiveTail` creates a `UseChatLiveTail` implementation around `useJetStreamDialogSubscription`.

Its key behavior is:

- It remains disabled until `fromSeq` is known, ensuring the consumer starts after the history boundary.
- `optStartSeq` is set from `fromSeq`, or starts without a sequence when history has no sequence.
- `onEvent` is wrapped by `useRedeliveryGate` before chunks reach the engine.
- `onReplayComplete`, `onSubscribed`, and `onCatchUpStart` are forwarded when provided.
- A change in the subscription's caught-up count triggers `onResync` through `useResyncOn`.
- `onBeforeReconnect` can be used for token refresh or other pre-reconnect work.

JetStream tails should be paired with `replays: true`. After replay has delivered the stream contents held during a gap, the engine can refetch persisted history to reconcile the final state.

```mermaid
stateDiagram-v2
    [*] --> WaitingForHistory
    WaitingForHistory --> Subscribing: fromSeq is known
    Subscribing --> Replaying: Consumer starts at history boundary
    Replaying --> Live: Initial replay completes
    Live --> CatchingUp: Reconnect or consumer recreation
    CatchingUp --> Resync: Replay finishes
    Resync --> Live: Engine refetches history
```

## Redelivery Protection

JetStream and bridge-style tails can deliver a chunk more than once. `redeliveryGate` is the shared sequence rule for replaying tails:

1. Track the current dialog ID and highest delivered `streamSeq`.
2. Reset the highest sequence to `-1` when the dialog changes.
3. Pass payloads without a numeric `streamSeq`, because they cannot be deduplicated by this gate.
4. Drop a payload whose sequence is less than or equal to the last delivered sequence.
5. Pass a payload with a higher sequence and record that sequence.

```typescript
const allow = redeliveryGate()

allow('dialog-a', { streamSeq: 10 }) // true
allow('dialog-a', { streamSeq: 10 }) // false
allow('dialog-a', { streamSeq: 11 }) // true
allow('dialog-b', { streamSeq: 1 })  // true, dialog state reset
```

The gate is deliberately per dialog. A sequence from one dialog must not suppress a sequence from another dialog.

`useRedeliveryGate` makes the same behavior safe for React callbacks:

- It creates one gate instance with `useState(redeliveryGate)`.
- It keeps the latest dialog ID and `onEvent` callback in a ref.
- It returns a stable callback with `useCallback`.
- It applies the gate before invoking the latest event handler.

This avoids stale callback references without resetting deduplication on every render.

## Stream Turns and Refusals

`ChatStreamTurn` has two variants.

### Message Turn

A message turn carries:

- `dialogId`, which may be null when the server creates the dialog.
- `text`, the composer text.
- `files`, the normalized `ChatFilePart` values for attached files.
- `commandOverride`, which can narrow retrieval to a specific record.
- `playbook`, when the message starts a playbook.

### Approval Turn

An approval turn carries:

- `dialogId`, which may also be null.
- `message`, the chat message containing the tool request.
- `parts`, the tool parts being answered, including outstanding rows in a batch.
- `approved`, the decision.
- `reason`, an optional rejection explanation.

`ChatTurnRefused` distinguishes a known server refusal from an unknown execution outcome. Its `serverMessage` contains the backend's explanatory text when one was returned. Other failures, such as a 5xx response or a request that received no answer, do not establish whether the turn ran and are not converted into this refusal type.

## Attachments and Record-Targeted Retrieval

The stream contract keeps attachment conversion separate from transport invocation:

- `filePartsOf` converts `ChatAttachment` values into the file parts displayed in the user's bubble and carried by the request.
- `tableIdForDocumentType` identifies the table associated with a document type when a card's Discuss action narrows retrieval.
- `commandOverride` carries the entity filter used for that narrowing.

The transport does not interpret or render these values. It preserves them for the engine and backend adapter to use.

## Dialog History Backend

`ChatHistoryBackend` is a capability-based interface for persisted dialogs. Every method is optional so a host can provide only the operations supported by its backend.

| Capability | Behavior |
| --- | --- |
| `fetchDialogs` | Lists dialogs and enables managed active-dialog/list behavior. |
| `fetchDialogMessages` | Reads one cursor page of persisted messages, oldest first. |
| `createDialog` | Creates a dialog and optionally sends its first message. |
| `fetchDialog` | Reads the active dialog record, including token usage and stream state. |
| `compactDialog` | Requests backend context compaction. |
| `deleteDialog` | Deletes a dialog. |
| `renameDialog` | Changes a dialog title. |
| `archiveDialog` | Archives a dialog. |
| `fetchArchivedDialogs` | Lists archived dialogs. |
| `unarchiveDialog` | Restores an archived dialog. |

`FetchDialogMessagesResult` supports either backend `messages` that the engine decodes or already normalized `thread` messages. It also carries `nextCursor`, optional `tokenUsage`, and `missing` for dialogs that cannot be read because they were deleted or are inaccessible to the caller.

`ChatDialogRecord` combines the dialog list item with token usage and an optional `streamState`. `IDLE` and `STREAMING` allow the engine to restore the visible busy state when a dialog is reopened.

## Dialog Creation and Remembered Dialogs

`ChatCreateDialogOptions` describes the intent for a new dialog:

- `title` is the application-provided title.
- `intent` identifies why the dialog is being opened.
- `firstMessage` is the initial text, if creation and sending are combined.
- `sendOptions` carries the same composer context used by a normal send.

`ChatRememberedDialog` is a small persistence port. The host supplies `load` and `save`; the engine remains unaware of whether the value is stored in local storage, a bridge, or another client-side mechanism.

## Lifecycle and Recovery Rules

The following rules are important when implementing or adapting a transport:

1. **Choose one transport kind per engine.** Live-tail and stream semantics have different send and cancellation behavior.
2. **Subscribe before publishing when required.** Set `awaitsSubscription` when the answer could otherwise begin before the subscription exists.
3. **Establish the history boundary first for replaying tails.** JetStream must not start until `fromSeq` is known.
4. **Deduplicate before decoding.** Apply `useRedeliveryGate` to replaying raw payloads so duplicate chunks cannot create duplicate rows or text.
5. **Recover gaps explicitly.** Non-replaying tails need `fetchChunks`; replaying tails use replay completion and resynchronization callbacks.
6. **Keep callback references current.** A React transport hook should preserve stable subscription behavior while using the latest engine callbacks.
7. **Treat stop as optional cancellation.** Without a `stop` implementation, stopping only releases the composer and does not cancel backend work.
8. **Treat missing capabilities as unsupported operations.** Do not fabricate history, approval, archive, or escalation behavior when the backend does not expose it.

## Error And State Boundaries

Chat Transport reports backend and subscription events to the engine, but it does not decide how those events appear in the UI.

- The engine owns chunk decoding, turn phases, optimistic sends, and reducer updates.
- The history backend owns persistence operations and cursor paging.
- The live-tail adapter owns connection and subscription lifecycle.
- `redeliveryGate` owns only sequence-based duplicate suppression.
- The UI owns controls, indicators, and presentation of refusal or connection states.

This separation lets the same engine work with NATS live tails, replaying JetStream consumers, bridge transports, and response-stream backends without changing thread-management logic.

## Implementation Checklist

When adding a transport adapter:

- Implement `ChatLiveTailTransport` or `ChatStreamTransport`, not a hybrid contract.
- Define how dialog IDs are obtained for both existing and newly created dialogs.
- Document whether delivery is replaying and how gaps are recovered.
- For at-least-once delivery, gate raw payloads by `streamSeq` before decoding.
- Forward subscription and replay lifecycle callbacks when the backend exposes them.
- Preserve attachment, playbook, approval, and command-override data.
- Reject known refusals with `ChatTurnRefused` and preserve the server message.
- Test reconnects, duplicate sequences, dialog changes, cancellation, and missing optional capabilities.

## Source Components

The module's primary implementation is in the OpenFrame OSS Library:

- [`ChatLiveTailTransport`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)
- [`ChatStreamTransport`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)
- [`ChatHistoryBackend`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)
- [`natsWsLiveTail`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)
- [`jetStreamLiveTail`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)
- [`redeliveryGate`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)
- [`useRedeliveryGate`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-transport.ts)

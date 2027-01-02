# Chat Chunk Processor

The Chat Chunk Processor is the subscription-facing adapter for streaming chat events in OpenFrame. It accepts an opaque NATS or stream chunk, decodes it through the bound chat thread, removes or annotates direct-message echoes, applies the resulting entry to the thread reducer, and reports side effects to host code through observers.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application. Its source is [`use-chat-chunk-processor.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-chat-chunk-processor.ts).

## Purpose And Scope

A chat stream can contain more than visible assistant text. A single entry may carry token usage, ticket events, approval changes, escalation state, participant messages, closure signals, or errors. The Chat Chunk Processor centralizes the boundary between those transport-level entries and the rest of the chat engine.

Its responsibilities are:

- Decode an unknown incoming value with the bound thread's decoder.
- Ignore entries that decode to no usable chunks.
- Resolve whether direct-message chunks are the viewer's own echoed sends.
- Prevent an optimistic own-message bubble from being duplicated.
- Add a configured display name to nameless messages from another participant.
- Apply the filtered entry to the thread reducer.
- Notify host observers about non-thread side effects.
- Merge persisted approval statuses into a thread.
- Rehydrate a replacement reducer after an eviction.
- Preserve a stable callback identity for long-lived subscriptions.
- Optionally log decoding and approval rendering details for diagnostics.

It does not define the meaning of a raw chunk or the reducer's message transformation rules. Decoding belongs to the bound thread, while message construction belongs to the thread reducer.

## Architectural Position

The processor sits between a long-lived stream subscription and the chat engine. The bound thread owns the decoder and reducer instance. The processor supplies stream-specific policy around that engine and exposes selected events to the host.

```mermaid
flowchart LR
    Transport["NATS or Stream Subscription"] --> Processor["Chat Chunk Processor"]
    Processor --> Decoder["Bound Thread Decoder"]
    Decoder --> Entry["Chat Stream Entry"]
    Entry --> DirectRules["Direct Message Rules"]
    DirectRules --> Apply["Filtered Thread Entry"]
    Apply --> Reducer["Bound Thread Reducer"]
    Entry --> Observers["Host Observers"]
    Reducer --> ChatState["Rendered Chat State"]
    Observers --> Host["Chat Host Effects"]
    ApprovalState["Persisted Approval Statuses"] --> Processor
    ParkedMessages["Parked Messages After Eviction"] --> Processor
```

The processor is part of the chat engine in the OpenFrame frontend core artifact. In this repository, it runs as library code inside the web application rather than as an independently published frontend package.

## Core API

The module exports three policy and helper interfaces, three pure or mostly pure helper functions, and one React hook.

### `ChatChunkObservers`

`ChatChunkObservers` contains optional callbacks for effects that should be visible to the host but should not be represented as ordinary message application logic.

| Callback | Trigger | Payload |
| --- | --- | --- |
| `onTokenUsage` | A `data-token-usage` chunk | Token usage data |
| `onDialogClosed` | A `data-dialog-closed` chunk | None |
| `onTicketEvent` | A `data-ticket-event` chunk | `ChatTicketEventData` |
| `onOtherDirectMessage` | A direct message that is not the viewer's own echo | None |
| `onOwnDirectEcho` | A direct message recognized as the viewer's own echo | The entry stream sequence, if available |
| `onOfferResolved` | A non-pending escalation offer with an identifier | Offer identifier and status |
| `onApprovalResolved` | An approval response other than a tool's own-row grant | Approval identifier, normalized status, and optional resolver name |
| `onError` | A `data-error` chunk | None |

All callbacks are optional. Unknown chunk types are ignored by `observeChatEntry`, which lets the decoder and reducer evolve without requiring every host to understand every chunk.

### `ChatDirectMessageRules`

These rules adapt direct-message protocol data to the identity context of a particular chat:

- `ownDirectOwnerType` identifies the owner type used by the viewer's own direct messages. If it is absent, direct-message echo filtering is disabled.
- `ownUserId` is a thunk that reads the current signed-in user's identifier. It is evaluated while a chunk is processed, so a long-lived subscription does not retain a stale identity value.
- `otherDisplayName` is applied when an incoming direct message has no display name and has not been classified as the viewer's own message.

The owner type is necessary because several people may share a chat and may use the same owner type. When a message includes a `userId`, it is compared with the current user. When it does not, the processor uses the text of an armed own-send echo match exactly once.

### `UseChatChunkProcessorOptions`

The hook accepts the direct-message rules plus the following options:

| Option | Description |
| --- | --- |
| `thread` | The bound thread handle returned by the chat store's bind operation |
| `messages` | The host-held messages used to re-seed a reducer replaced after eviction |
| `approvalStatuses` | Persisted approval statuses consulted by replayed approval cards |
| `observers` | Optional host callbacks described by `ChatChunkObservers` |
| `debug` | A thunk that enables per-chunk diagnostic logging when it returns `true` |

The hook returns a function with the shape `(chunk: unknown) => void`. The callback is deliberately suitable for registration with a long-lived subscription.

## Processing Pipeline

Every incoming value follows the same sequence. The order is important: direct-message classification happens before application, while observers receive the original decoded entry so that they can react to both own and other participant messages.

```mermaid
sequenceDiagram
    participant Stream as Stream Subscription
    participant Processor as Chat Chunk Processor
    participant Thread as Bound Chat Thread
    participant Reducer as Thread Reducer
    participant Host as Host Observers
    Stream->>Processor: Receive unknown chunk
    Processor->>Thread: Decode chunk
    Thread-->>Processor: Return chat stream entry
    Processor->>Processor: Classify own direct echoes
    Processor->>Thread: Consume armed text echo when needed
    Processor->>Thread: Apply filtered entry
    Thread->>Reducer: Reduce visible chunks
    Processor->>Host: Report decoded side effects
    Reducer-->>Host: Expose updated chat state
```

### 1. Decode The Incoming Value

The returned callback reads the latest thread, observers, direct-message rules, and debug setting from a ref. It then calls `thread.decode(chunk)`. The input is intentionally `unknown`, because transport adapters may pass values that are not yet trusted as protocol objects.

When debugging is enabled, the callback logs the raw type, the decoded chunk types, and the decoded entry. An entry with no decoded chunks is logged as `DROPPED` and is not sent to the reducer or observers.

### 2. Classify Direct-Message Echoes

`ownDirectEchoesOf` returns a `ReadonlySet<UiChunk>` containing the direct-message chunks that represent the viewer's own optimistic sends coming back from the stream.

The classifier checks the following conditions:

1. An owner type rule is configured.
2. The chunk is a `data-chat-participant` chunk.
3. The participant kind is `direct-message`.
4. The participant owner type matches `ownDirectOwnerType`.
5. If a `userId` exists, it is either the current user's identifier or the current identifier is unavailable.
6. If no `userId` exists, the text is offered to `consumeOwnEcho` exactly once.

The final step is stateful. A matching text consumes an armed own-send marker from the reducer. That is why the helper is called once per entry and why the returned set is reused by both `threadEntryOf` and `observeChatEntry`.

### 3. Prepare The Thread Entry

`threadEntryOf` derives the entry that should be applied to the reducer:

- Own direct-message echoes are removed because the optimistic message already represents them.
- Nameless direct messages that remain are copied with `otherDisplayName` when configured.
- All other chunks and entry metadata are preserved.

If neither direct-message rule is configured, the original entry is returned unchanged. This fast path also preserves the original object identity for ordinary chats.

### 4. Apply The Entry

The filtered entry is passed to `bound.apply`. The bound thread and its reducer decide how visible messages, tool calls, approval cards, metadata, and other chat parts are created or updated.

The processor does not independently construct chat messages. This separation ensures that all NATS chat consumers use the same decoder and reducer behavior while still permitting host-specific direct-message policy.

### 5. Notify Observers

`observeChatEntry` scans the original decoded entry. It does not scan the filtered entry, because the host needs to know when an own direct echo arrived even though that echo is omitted from the reducer input.

The observer rules are:

- Token usage, dialog closure, ticket events, and errors are forwarded directly.
- An own direct echo invokes `onOwnDirectEcho` with the entry sequence.
- A remaining direct message invokes `onOtherDirectMessage`.
- A resolved escalation offer is reported only when its status is not `pending` and its chunk has an identifier.
- A tool approval response is reported unless `isOwnRowGrant` identifies it as the tool granting its own approval row.
- Approval response values are normalized with `approvalStatusOfResponse` before being exposed to the host.

## Reducer Eviction And Re-Seeding

The thread handle exposes an `evictionEpoch`. The processor uses that epoch to detect replacement of the reducer instance behind an unchanged chat key.

Two effects are re-armed when the epoch changes:

1. Approval statuses are merged into the new reducer when persisted statuses are available.
2. Host-held messages are hydrated into the new reducer when messages are available.

The re-seed uses `{ expectingReplay: false }`. This restores parked messages, statuses, cursor information, and echo state without treating the hydration as a replay that should trigger adoption behavior. It also deliberately does not restore an unfinished turn's busy phase.

```mermaid
stateDiagram-v2
    [*] --> Bound
    Bound --> Evicted: Reducer instance removed
    Evicted --> Replacement: Thread epoch increments
    Replacement --> StatusesMerged: Persisted approvals available
    Replacement --> Hydrated: Parked messages available
    StatusesMerged --> Hydrated
    Hydrated --> Ready
    Replacement --> Ready: Nothing to re-seed
    Ready --> Bound: Subscription continues with stable callback
```

The `seededEpochRef` prevents duplicate hydration for the same epoch. Ordinary hydration remains the responsibility of the thread's normal hydrate path; this hook owns only the recovery path after eviction.

## React Lifecycle And Callback Identity

The hook uses three lifecycle techniques that are important for subscription correctness:

- `useRef` stores the latest thread, observers, rules, and debug thunk.
- `useEffect` updates that ref after each committed render.
- `useCallback` returns the processing function with an empty dependency list.

As a result, the subscription can register one stable function while the function still reads current values after React commits a new render. This avoids unnecessary unsubscribe and resubscribe cycles and prevents a long-lived subscription from retaining obsolete observers or identity rules.

The trade-off is intentional: a subscription callback invoked before a new render commits continues to use the last committed configuration, which is the configuration visible to the application at that point.

## Dependency Responsibilities

The module coordinates several neighboring chat-engine responsibilities without duplicating them:

| Responsibility | Owner used by the processor | Role at this boundary |
| --- | --- | --- |
| Protocol decoding | `BoundChatThread.decode` | Converts an unknown transport value into a `ChatStreamEntry` |
| Thread mutation | `BoundChatThread.mutate` | Consumes an armed own-send echo and supports debug inspection |
| Visible state reduction | `BoundChatThread.apply` | Reduces the filtered entry into chat state |
| Thread recovery | `BoundChatThread.hydrate` | Re-seeds a replacement reducer after eviction |
| Approval status normalization | `approvalStatusOfResponse` | Maps approval response data to a chat approval status |
| Self-grant filtering | `isOwnRowGrant` | Prevents a tool's own row grant from being reported as a user answer |
| Protocol types | `UiChunk`, `ChatStreamEntry`, and chat message types | Define chunk categories and entry/message shapes |

The implementation comes from the OpenFrame OSS Library's frontend core artifact. The frontend application supplies the bound thread, subscription, host observers, and any identity or persistence state.

## Debugging Behavior

When `debug` returns `true`, the processor emits two kinds of browser console messages:

1. A decode message showing the raw chunk type and the decoded chunk types, or `DROPPED` when decoding produced no chunks.
2. For entries containing an approval request, a follow-up message showing the part types present in the last drawn message after application.

Because `debug` is a thunk, logging can be toggled without replacing the subscription callback. Debug output includes raw and decoded values and should therefore be disabled in production environments where chat payloads may contain sensitive information.

## Error And Edge-Case Handling

The processor is intentionally conservative at the stream boundary:

- Unknown or malformed values are delegated to the bound decoder.
- Empty decoded entries are ignored.
- Missing observer callbacks are harmless because every callback is optional.
- Missing `userId` values do not automatically claim a message as the viewer's; they require a matching armed send.
- A missing current user identifier permits an identified message with the configured owner type to be treated as own, matching the library's fallback behavior.
- Pending escalation offers do not produce resolution notifications.
- Tool self-grants do not produce approval-resolution notifications.
- Missing entry sequences are passed through as `undefined` for own-echo notifications.
- Missing parked messages or empty message arrays do not trigger post-eviction hydration.
- Approval statuses are merged only when the supplied map is non-empty.

These choices favor avoiding duplicate optimistic messages and false ownership claims while preserving all protocol events that the reducer or host may need.

## Operational Flow Summary

```mermaid
flowchart TD
    Start["Incoming Stream Value"] --> Decode["Decode With Bound Thread"]
    Decode --> HasChunks{"Has Decoded Chunks?"}
    HasChunks -->|"No"| Drop["Drop Value"]
    HasChunks -->|"Yes"| Echo["Classify Direct Message Echoes"]
    Echo --> Filter["Remove Own Echoes And Name Others"]
    Filter --> Apply["Apply Entry To Thread"]
    Apply --> Notify["Notify Host Observers From Original Entry"]
    Notify --> Finish["Continue Listening"]
    Drop --> Finish
```

## Maintenance Guidance

Changes to this module should preserve the following invariants:

- Compute own direct echoes once per decoded entry so text-based echo consumption cannot occur twice.
- Use the filtered entry only for reducer application; observers must inspect the original entry.
- Keep the returned callback identity stable for long-lived subscriptions.
- Re-arm approval-status merging and replacement hydration on `evictionEpoch` changes.
- Do not classify a nameless direct message as the viewer's own without consuming a matching armed send.
- Continue treating the bound thread as the source of truth for decoding, reduction, mutation, and hydration.

For protocol changes, update the shared chat protocol and thread reducer contracts before adding local branching here. For host behavior changes, prefer adding or adjusting an observer callback rather than coupling host effects to reducer internals.

# Chat Processor Hooks

The Chat Processor Hooks module connects decoded chat-stream chunks to a bound chat-thread reducer. It is implemented by `useChatChunkProcessor` in the OpenFrame frontend core library and is consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The hook is deliberately a wiring layer rather than a decoder or reducer. It delegates chunk interpretation to the thread's `decode` function, applies the resulting entry through the thread's `apply` function, and exposes selected events to host code through observers. It also handles direct-message ownership, persisted approval state, and reducer re-seeding after eviction.

Implementation source: [use-chat-chunk-processor.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/use-chat-chunk-processor.ts)

## Purpose And Scope

Chat streams can arrive from long-lived NATS or equivalent subscriptions and may outlive a normal React render. The Chat Processor Hooks module provides a stable callback for those subscriptions while ensuring that each incoming chunk is processed against the latest thread, observers, ownership rules, and debug setting.

Its responsibilities are:

- Decode an unknown raw chunk through the bound thread's decoder.
- Drop chunks that decode to no stream chunks.
- Resolve whether direct messages are the viewer's own echoed sends.
- Remove own direct-message echoes from the reducer input because the optimistic message already renders them.
- Add a fallback display name to nameless direct messages from other people.
- Apply the normalized entry to the thread reducer.
- Notify host code about usage, closure, ticket, direct-message, escalation, approval, and error events.
- Merge persisted approval statuses into the current reducer instance.
- Hydrate a replacement reducer instance after eviction without expecting a replay.
- Optionally log decoding and approval rendering details.

It does not define the wire protocol, decode chunk semantics, render message parts, or own the transport subscription.

## Position In The Chat Architecture

The module sits between a transport subscription and the chat-thread store. The decoder and reducer remain owned by the bound thread, while the hook supplies policy and host-facing side effects around them.

```mermaid
flowchart LR
    Transport["NATS Or Stream Transport"] --> Processor["Chat Processor Hook"]
    Processor --> Decoder["Bound Thread Decoder"]
    Decoder --> Entry["Chat Stream Entry"]
    Entry --> Ownership["Direct Message Ownership"]
    Ownership --> ReducerInput["Thread Entry For Reducer"]
    ReducerInput --> Reducer["Bound Chat Thread Reducer"]
    Entry --> Observers["Host Observers"]
    Reducer --> Messages["Rendered Chat Messages"]
    Persisted["Persisted Approval Statuses"] --> Reducer
    Parked["Parked Messages After Eviction"] --> Reducer
```

The frontend application supplies a `BoundChatThread`, which is the key-specific handle returned by the chat engine. The hook does not need to know whether the underlying stream is NATS, SSE, or another transport; it only requires the bound thread contract.

## Core Components

All components below are defined in the library source file linked above.

### `ChatChunkObservers`

`ChatChunkObservers` contains optional callbacks for information that should be exposed beside the reducer's message state:

| Callback | Trigger | Payload |
| --- | --- | --- |
| `onTokenUsage` | A `data-token-usage` chunk | Token-usage data from the chunk |
| `onDialogClosed` | A `data-dialog-closed` chunk | None |
| `onTicketEvent` | A `data-ticket-event` chunk | `ChatTicketEventData` |
| `onOtherDirectMessage` | A direct message that is not the viewer's own echo | None |
| `onOwnDirectEcho` | The viewer's direct-message echo | The stream sequence of the entry, if present |
| `onOfferResolved` | A non-pending escalation offer with an identifier | Offer identifier and status |
| `onApprovalResolved` | An approval response other than an own-row grant | Approval identifier, status, and optional resolver name |
| `onError` | A `data-error` chunk | None |

Each callback is optional. The processor continues to update the thread even when no observers are supplied.

### `ChatDirectMessageRules`

`ChatDirectMessageRules` defines how participant chunks are interpreted for a person-to-person chat:

- `ownDirectOwnerType` identifies the participant owner type used by the viewer's own direct messages. If it is absent, direct-message filtering is disabled.
- `ownUserId` is a thunk that returns the current viewer identifier. It is evaluated while processing a chunk, so it can track the latest signed-in identity.
- `otherDisplayName` supplies a display name for a nameless direct message that is classified as belonging to another person.

The rules are intentionally read at processing time. This matters for a callback retained by a long-lived subscription, where a closure created during an earlier render could otherwise use stale identity or observer values.

### `UseChatChunkProcessorOptions`

The hook options combine the direct-message rules with thread and lifecycle state:

| Option | Description |
| --- | --- |
| `thread` | The key-specific bound thread, normally obtained from `store.bind(key)`. |
| `messages` | The host-held messages used to re-seed a replacement reducer after eviction. |
| `approvalStatuses` | Persisted approval statuses consulted by replayed approval cards. |
| `observers` | Host callbacks for non-message side effects. |
| `debug` | A thunk that enables per-chunk diagnostic logging. |

## Processing Model

The returned callback follows a fixed sequence for every raw input.

```mermaid
flowchart TD
    Start["Raw Unknown Chunk"] --> Decode["Decode Through Bound Thread"]
    Decode --> Empty{{"Entry Empty?"}}
    Empty -->|"Yes"| Drop["Drop Chunk"]
    Empty -->|"No"| Echo["Classify Own Direct Echoes"]
    Echo --> Normalize["Filter Own Echoes And Name Other Messages"]
    Normalize --> Apply["Apply Entry To Bound Thread"]
    Apply --> Notify["Notify Observers"]
    Notify --> Debug{{"Approval Request And Debug Enabled?"}}
    Debug -->|"Yes"| Inspect["Log Rendered Parts"]
    Debug -->|"No"| Finish["Return"]
    Inspect --> Finish
```

### 1. Decode

The callback receives `chunk: unknown` and calls `bound.decode(chunk)`. The decoder determines which protocol-level chunks are represented by the input and returns a `ChatStreamEntry` containing the decoded chunks and its stream sequence.

The processor does not attempt to interpret malformed or transport-specific input itself. If decoding produces an entry with no chunks, processing stops immediately.

### 2. Classify Direct-Message Echoes

`ownDirectEchoesOf` scans the entry once and returns a `ReadonlySet<UiChunk>` containing direct-message chunks that represent the viewer's own sends.

A chunk qualifies only when:

1. `ownDirectOwnerType` is configured.
2. The chunk is a `data-chat-participant` chunk.
3. Its participant kind is `direct-message`.
4. Its owner type matches `ownDirectOwnerType`.
5. If it has a `userId`, that identifier matches the current `ownUserId`.
6. If it has no `userId`, the supplied `answersOwnSend` callback confirms a matching armed send.

The text-based fallback is deliberately consumed once per chunk. This avoids classifying another person's nameless message as the viewer's own message merely because the text happens to match an earlier send.

### 3. Normalize The Reducer Entry

`threadEntryOf` prepares the entry that is sent to the reducer:

- Own direct-message echoes are removed because the optimistic message already represents them.
- Other nameless direct messages receive `otherDisplayName`, when configured.
- Unrelated chunks are preserved unchanged.

When neither direct-message rule is configured, the original entry is returned without copying or mapping it.

### 4. Apply To The Thread

The normalized entry is passed to `bound.apply`. Before that call, the callback may use `bound.mutate` to consume an armed own-send echo. This mutation and the subsequent application happen against the same bound thread instance selected from the latest-value ref.

### 5. Notify Observers

`observeChatEntry` scans the original decoded entry, not the filtered reducer entry. This is important: a host can still receive `onOwnDirectEcho` for a chunk that is intentionally omitted from rendered reducer state.

Observer dispatch is synchronous and uses optional chaining. One absent observer does not prevent the others from running.

## Direct-Message Semantics

Direct-message handling solves two different problems:

1. **Duplicate prevention:** optimistic sends already draw the viewer's own bubble, so the server echo must not be applied as a second rendered message.
2. **Participant attribution:** a message from another person must remain visible and may need a fallback display name when the backend does not provide one.

The distinction is made once per entry. The resulting set is reused by both `threadEntryOf` and `observeChatEntry`, ensuring that reducer filtering and observer notifications agree.

```mermaid
flowchart TD
    Participant["Direct Message Participant Chunk"] --> Owner{{"Owner Type Matches Viewer Rule?"}}
    Owner -->|"No"| Other["Treat As Other Message"]
    Owner -->|"Yes"| Author{{"User Identifier Present?"}}
    Author -->|"Yes"| Identity["Compare With Current Viewer"]
    Author -->|"No"| Armed["Consume Matching Armed Send"]
    Identity --> Own{{"Viewer Identity Matches?"}}
    Own -->|"Yes"| OwnEcho["Own Echo: Omit From Reducer"]
    Own -->|"No"| Other
    Armed --> Confirmed{{"Matching Send Found?"}}
    Confirmed -->|"Yes"| OwnEcho
    Confirmed -->|"No"| Other
    Other --> Name["Apply Fallback Display Name When Needed"]
```

`onOwnDirectEcho` receives the entry sequence, allowing a host to correlate the echo with stream progress. `onOtherDirectMessage` is emitted for non-own direct messages only; ordinary assistant, tool, approval, and system chunks do not trigger it.

## Observer Event Handling

`observeChatEntry` handles the following decoded chunk types:

- `data-token-usage` invokes `onTokenUsage` with the chunk's data.
- `data-dialog-closed` invokes `onDialogClosed`.
- `data-ticket-event` forwards the ticket event.
- `data-chat-participant` invokes either `onOwnDirectEcho` or `onOtherDirectMessage` when the participant data is a direct message.
- `data-escalation-offer` invokes `onOfferResolved` only when the offer is no longer pending and the chunk has an identifier.
- `tool-approval-response` invokes `onApprovalResolved` unless `isOwnRowGrant` identifies the response as a tool grant for its own row.
- `data-error` invokes `onError`.
- Any other chunk type is ignored by the observer layer and remains the reducer's responsibility.

Approval responses are converted through `approvalStatusOfResponse`. The optional resolver name comes from `toolMetadata.resolvedByName`; an absent value is normalized to `undefined` for the callback.

## Reducer Eviction And Re-Seeding

A bound thread can replace its reducer instance after eviction while retaining the same logical key. The hook observes `thread.evictionEpoch` to re-arm lifecycle effects for the new instance.

Two effects respond to that epoch:

1. **Approval-status merge:** when persisted statuses are available and non-empty, `thread.mergeApprovalStatuses` is called for the current reducer instance.
2. **Message re-seeding:** when the epoch changes and host-held `messages` are present, `thread.hydrate(messages, { expectingReplay: false })` restores the parked messages and related state without arming replay adoption.

The re-seed effect does not run on the initial epoch. Ordinary initial hydration remains the responsibility of the thread's normal hydration path. It also does not hydrate an empty message list, preventing an eviction event from replacing a live reducer with empty state.

```mermaid
stateDiagram-v2
    [*] --> BoundReducer
    BoundReducer --> Evicted: reducer instance evicted
    Evicted --> ReplacementReducer: eviction epoch advances
    ReplacementReducer --> ApprovalStateMerged: persisted statuses merged
    ApprovalStateMerged --> MessagesHydrated: parked messages available
    MessagesHydrated --> BoundReducer: continue subscription processing
    ReplacementReducer --> BoundReducer: no parked messages
```

The parked state restores messages, approval statuses, cursor information, and direct-message echo state as supported by the thread store. It intentionally does not restore an unfinished turn's busy phase.

## Stable Subscription Callback

`useChatChunkProcessor` returns `useCallback(..., [])`, so its identity is stable for the lifetime of the hook instance. Hosts can pass it to a long-lived subscription without repeatedly unsubscribing and resubscribing.

Because the callback has no dependencies, the hook maintains a `latest` ref containing the current thread, observers, direct-message rules, and debug thunk. A commit effect updates that ref after React commits a render. Subscription callbacks therefore use the latest committed values while retaining a stable function identity.

This design has two practical consequences:

- A changed observer set is picked up without changing the subscription callback identity.
- A changed thread handle is used by future chunks after the committing effect updates the ref.

## Debugging Behavior

When `debug?.()` returns `true`, each processed input logs:

- The raw input's `type`, when available.
- The decoded chunk types, or `DROPPED` when decoding produced no chunks.
- The raw chunk and decoded entry objects.

If the entry includes a `tool-approval-request`, the processor performs a second diagnostic mutation after applying the entry and logs the part types on the last rendered message. This helps distinguish decoding problems from reducer or message-part rendering problems.

Debug logging is opt-in and evaluated for every chunk, allowing a host to turn diagnostics on or off without rebuilding the subscription.

## Integration Contract

A host integrating the hook should provide:

1. A bound thread whose `decode`, `apply`, `mutate`, `mergeApprovalStatuses`, and `hydrate` methods implement the chat engine contract.
2. The host-held messages required for recovery after reducer eviction, if recovery is needed.
3. Direct-message rules only for chats where participant ownership must be resolved.
4. Observers for host state that is not represented by rendered chat messages, such as ticket events, usage, closure, or notifications.
5. A subscription that calls the returned function for every raw stream item.

A conceptual integration looks like this:

```typescript
const processChunk = useChatChunkProcessor({
  thread: store.bind(dialogKey),
  messages: parkedMessages,
  approvalStatuses,
  ownDirectOwnerType: 'ADMIN',
  ownUserId: () => currentUserId,
  otherDisplayName: 'Another technician',
  observers: {
    onTokenUsage: updateUsage,
    onDialogClosed: closeDialog,
    onTicketEvent: handleTicketEvent,
    onError: markStreamError,
  },
});

subscription.onMessage(processChunk);
```

The example illustrates the contract rather than prescribing a particular subscription API. The actual transport remains outside this module.

## Failure And Edge Cases

- **Unknown or malformed input:** the thread decoder decides whether the input becomes an entry. An empty decoded entry is ignored.
- **Missing observers:** all observer calls are optional; reducer processing continues.
- **Missing direct-message rules:** no direct-message filtering or fallback naming occurs unless the relevant rule is configured.
- **Nameless own message:** ownership is confirmed by consuming a matching armed send. Without confirmation, the message is treated as another person's message rather than being silently lost.
- **Same owner type:** `ownUserId` disambiguates messages from users sharing an owner type. If no current user identifier is available, a message with an explicit author is treated as own under the current implementation's permissive comparison rule; hosts should provide the thunk when identity matters.
- **Pending escalation offer:** no resolution observer is emitted while the offer remains pending.
- **Own-row approval grant:** it is excluded from approval-resolution notifications because it is not considered an answer to the approval request.
- **Reducer eviction without messages:** the replacement reducer is not hydrated when no parked messages are available.
- **Debug disabled:** no diagnostic output is produced, and the normal processing path is unchanged.

## Testing And Maintenance Guidance

Changes to this module should preserve the following invariants:

- The processor callback remains identity-stable for long-lived subscriptions.
- Own direct-message classification happens once per entry and the same result is used for filtering and observation.
- A nameless direct message cannot consume more than one armed own-send match.
- Observer processing uses the decoded entry, while reducer processing uses the normalized entry.
- Approval-status merging and message re-seeding target the replacement reducer instance after an eviction epoch change.
- Empty decoded entries never mutate the thread or notify observers.
- Tool grants for their own approval row do not appear as resolved approvals to hosts.

The primary maintenance surface is the linked library source file. Changes to the chat protocol, `BoundChatThread`, approval status semantics, or direct-message participant fields should be reviewed together with this module because the hook coordinates those contracts without defining them.

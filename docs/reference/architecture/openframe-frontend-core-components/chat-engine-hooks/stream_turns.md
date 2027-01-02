# Stream Turns

The Stream Turns module is the engine-internal orchestration layer for chat requests delivered through a streaming transport. It coordinates optimistic thread updates, incremental `UiChunk` application, dialog creation, stopping and aborting, tool approvals, and final turn settlement.

The module is supplied by the OpenFrame Frontend Core artifact and is used by the chat engine running in this repository's web application. Its source is [`use-stream-turns.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-stream-turns.ts).

For the surrounding engine lifecycle, see [Dialog Lifecycle](dialog_lifecycle.md) and [Chat Engine Core](chat_engine_core.md).

## Purpose and Scope

Stream Turns owns the behavior specific to an active stream transport:

- Sending a user message and reading its response chunk by chunk.
- Keeping a render-visible `streamOpen` state while a request or reader is active.
- Writing streamed chunks into the correct `ChatThreadStore` thread.
- Opening a dialog when the server assigns an identifier to a new conversation.
- Stopping a turn while preserving the partial answer.
- Aborting stream output when the user leaves or switches context.
- Answering one approval card or an approval batch through a second streamed request.
- Converting ambiguous approval outcomes into explicit error rows.
- Notifying the engine when a stream settles or a server-minted dialog becomes available.

It does not render chat rows, decode protocol messages, own the thread reducer, or directly manage host-facing chat selection. Those responsibilities belong to the chat protocol, the thread store, and the surrounding chat engine.

## Position in the Chat Architecture

```mermaid
flowchart LR
    Host["Chat host"] --> Engine["Chat engine"]
    Engine --> Turns["Stream Turns"]
    Turns --> Transport["Chat stream transport"]
    Transport --> Server["Chat server"]
    Server --> Transport
    Transport --> Chunks["UiChunk stream"]
    Chunks --> Turns
    Turns --> Store["Chat thread store"]
    Store --> Reducer["Thread reducer"]
    Reducer --> Thread["Rendered thread state"]
    Turns --> Callbacks["Dialog and settlement callbacks"]
    Callbacks --> Engine
```

The principal data path is:

```mermaid
flowchart TD
    Send["send or answer"] --> Build["Build ChatStreamTurn"]
    Build --> Open["transport.openTurn"]
    Open --> Read["Read AsyncIterable UiChunk"]
    Read --> Identify["Identify minted dialog"]
    Identify --> Apply["Apply chunk to bound thread"]
    Apply --> Flush["Flush pending reducer deltas"]
    Flush --> Settle["End or fail the turn"]
```

## Public API

### `useStreamTurns`

`useStreamTurns` accepts a `UseStreamTurnsArgs` object and returns a `StreamTurns` controller. It is intended to be called by the engine, not by a host application directly.

```typescript
interface UseStreamTurnsArgs {
  transport: ChatStreamTransport | null;
  store: ChatThreadStore<string>;
  currentKey: () => string;
  currentDialogId: () => string | null;
  onMinted: (dialogId: string, key: string, hidden: boolean) => void;
  onSettled: (minted: boolean) => void;
}
```

`transport` is nullable because the same engine can support a live-tail mode. When it is null, sending and approval answers return `false` without mutating the stream state.

### `StreamTurns`

| Member | Behavior |
| --- | --- |
| `send(text, options?)` | Starts a message turn and resolves to `true` for a clean or user-aborted request, or `false` for a refused or failed request, an unavailable transport, or an already-open stream. |
| `answer(id, approved, reason?)` | Answers a pending approval or approval batch and streams its continuation. It resolves to `false` if the card is absent, the transport is unavailable, the stream is busy, or any requested part remains unanswered. |
| `stop()` | Ends the visible turn in place, keeps received content, and emits an abort chunk with reason `user`. |
| `abort()` | Cancels stream output because the chat is being left or replaced. It does not add a user-visible abort row. |
| `streamOpen` | Render-visible indication that the current controller owns a request or reader. |
| `writingMessageId(fromState)` | Retains the message id currently being written until the reader has stopped, preventing a late render from treating a newer message as the stream target. |

### `StreamTurnSend`

`StreamTurnSend` extends `UnifiedSendMessageOptions` and adds an optional `commandOverride`. The override narrows retrieval for record-specific actions such as a card's Discuss operation. Attachments are converted by the transport's optional `filePartsOf` function before the wire turn is created.

## Internal State Model

The hook uses two complementary indicators for stream ownership:

- `abortControllerRef` is authoritative for whether a request can still be stopped or whether another request must be rejected.
- `streamOpen` mirrors that ownership into React state so the UI can show a busy state.

A controller only closes the stream if it is still the controller stored in `abortControllerRef`. This protects a newer turn from being closed by cleanup from an older turn.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Open: send or answer
    Open --> Writing: chunks arrive
    Writing --> Open: reader continues
    Open --> Stopped: stop
    Stopped --> Open: next send before reader ends
    Open --> Settling: reader ends
    Writing --> Settling: request completes
    Settling --> Idle: flush and end turn
    Open --> Aborted: abort or transport abort
    Aborted --> Idle: reader cleanup
```

The hook also tracks naming for a newly created dialog. A first message can be stopped before the server has named the dialog, so the request that may still deliver the dialog name is kept separately for a bounded period. This avoids reopening a chat that the user already left while still allowing the server's naming response to complete.

## Sending a Message

`send` follows these stages:

1. Reject the operation when no stream transport exists or another non-aborted stream is writing.
2. Read the current thread key and current transport callbacks.
3. Convert attachments into wire file parts.
4. Mutate the reducer with `beginSseSend`, creating the optimistic user message, assistant placeholder, and thinking phase.
5. Create and register an `AbortController`.
6. Wait for an earlier unnamed-dialog request when necessary. If the new send was aborted while waiting, return control to the appropriate composer context.
7. Construct a message `ChatStreamTurn` with the current dialog id, text, files, optional command override, and optional playbook reference.
8. Call `streamInto` and apply each returned chunk to the bound thread.
9. Flush pending reducer deltas and end the turn with `endSseTurn` when this request still owns the stream.
10. Call `onSettled` only when the request was not aborted.

```mermaid
sequenceDiagram
    participant Composer
    participant Turns as Stream Turns
    participant Store as Thread store
    participant Transport as Stream transport
    participant Server

    Composer->>Turns: send(text, options)
    Turns->>Store: beginSseSend
    Turns->>Transport: openTurn(message turn, signal)
    Transport->>Server: stream request
    loop For each UiChunk
        Server-->>Transport: UiChunk
        Transport-->>Turns: chunk
        Turns->>Store: apply chunk
    end
    Turns->>Store: flush and endSseTurn
    Turns-->>Composer: Promise<boolean>
```

### New Dialog Creation

The server can mint the dialog during the first message stream. For every chunk, `streamInto` asks `dialogIdOf` for an id. If the id is different from the engine's current dialog id and the request is not aborted, the hook:

- Marks the turn as `minted`.
- Calls `onMinted(dialogId, key, hidden)`.
- Clears the pending unnamed-dialog marker.

The `hidden` option is preserved for the engine so a background or non-visible dialog can be opened without changing the visible selection incorrectly.

## Applying Stream Chunks

Each chunk is applied through the thread bound to the key captured when the turn began. The hook does not append directly to message arrays. Instead, it passes a one-chunk batch to the store's reducer, preserving the protocol's ordering and reducer invariants.

Before a chunk is applied, interrupted approved actions receive additional metadata. If a stream finishes with `finishReason: 'interrupted'` after an approval, the hook flushes the store, inspects the corresponding tool calls, and annotates the finish chunk with `interruptedApproval`:

- `unknown` when the approval was answered but the outcome cannot be established.
- `ran` when an approved action is visible in the thread.
- `undefined` when the interrupted state is not an applicable approval outcome.

Chunks are ignored after `stop` or `abort` has marked the controller aborted, except for the limited naming path needed to learn a newly created dialog id.

## Stop Versus Abort

These operations intentionally have different semantics.

### `stop`

`stop` is a user-visible end to the current answer:

- It aborts the active stream request.
- It flushes pending reducer deltas.
- It applies `{ type: 'abort', reason: 'user' }` to the current thread.
- It preserves all content already received.
- It allows the next send to begin even if the old reader still needs time to finish.

If the dialog has not yet been named, `stop` moves its naming record into a waiting state and schedules a ten-second timeout. The request can still name the chat during that period, but it cannot continue writing answer content.

### `abort`

`abort` is lifecycle cleanup used when the chat is left, switched, or replaced:

- It aborts pending unnamed-dialog and naming requests.
- It marks the naming operation as having left the chat.
- It aborts the active stream.
- It does not add an abort message to the thread.

This distinction prevents navigation cleanup from presenting itself as a user-initiated interrupted answer.

## Approval Handling

An approval answer is itself a stream turn. `answer` supports both a single approval id and a batch id.

### Finding the Approval Card

The hook searches messages from newest to oldest. For the requested id it finds the newest message with pending tool parts. If the named approval has a batch id, all still-pending parts in the same batch are selected. This ensures that answering one row of a batch sends the complete pending approval set rather than only the clicked row.

### Optimistic Approval Update

Before opening the approval stream, the hook:

1. Flushes the store so the lookup uses current state.
2. Applies a `tool-approval-response` chunk to each selected approval part.
3. Adds `answerSent: true` to the tool metadata.
4. Determines the continuation message.
5. Calls `continueMessage` when the answer belongs to an existing assistant message, or starts an empty streamed answer when a new message is required.

Playbook approval parts are special. Their response belongs to the thread's most recent assistant answer when one exists, because a playbook plan can appear above later questions. Ordinary approvals continue their own card message.

### Approval Response Flow

```mermaid
flowchart TD
    Click["User answers approval"] --> Lookup["Find newest pending card"]
    Lookup --> Found{{"Card found?"}}
    Found -->|"No"| ReturnFalse["Return false"]
    Found -->|"Yes"| Select["Select pending batch parts"]
    Select --> Mark["Apply approval response chunks"]
    Mark --> Continue["Continue card or start answer"]
    Continue --> Open["Open approval stream"]
    Open --> Apply["Apply output and receipt chunks"]
    Apply --> Check["Check unanswered parts"]
    Check --> Outcome["Write refusal or unknown outcome"]
    Outcome --> Settle["Flush and settle turn"]
```

### Refused and Unknown Outcomes

A refusal is represented by `ChatTurnRefused`. Its server message is used when available; otherwise the row receives `The server refused this, so it did not run.`

Any selected part still in `approval-responded` after the stream ends is considered unanswered. It receives:

`The answer stopped before saying how this ended, so it may or may not have gone through. Check before trying again.`

Unknown outcomes also receive `outcomeUnknown: true` metadata. This is important for stopped requests, gateway failures, and other cases where the client cannot prove whether the server executed the action. The module deliberately avoids silently presenting such a result as a clean denial or success.

The boolean returned from `answer` is `true` only when every requested part received a definitive continuation. A refusal or unknown part makes it `false`, even though the stream's chunks may have been partially applied.

## Error and Completion Semantics

### Message Sends

| Situation | Thread behavior | Return value |
| --- | --- | --- |
| Successful stream | Chunks are applied, turn is ended | `true` |
| User abort or stop | Partial content remains | `true` |
| No transport or active stream | No new stream starts | `false` |
| Non-abort failure | `failTurn` records an error message | `false` |
| Refusal or failed request before completion | Existing optimistic state is flushed and failure handling runs | `false` |

An abort is detected either by the error's `name` being `AbortError` or by the controller signal being aborted. This treats browser abort errors and transport-specific abort behavior consistently.

### Approval Answers

Approval streams do not use the message-send failure path in the same way. A `ChatTurnRefused` is converted into a per-tool output error. Other exceptions leave any still-unanswered parts with the unknown-outcome message, ensuring that every optimistic approval row stops loading.

All completion paths flush the store before settlement. The hook then ends the stream phase only if the request still owns the current stream controller. This ordering prevents an older reader from idling a newer turn.

## Integration Contracts

### `ChatStreamTransport`

The transport must provide `openTurn(turn, signal)`, which resolves to an asynchronous iterable of `UiChunk` values. It may also provide:

- `dialogIdOf(chunk)` to identify a server-minted dialog.
- `filePartsOf(attachments)` to convert UI attachments into wire file parts.

The transport is responsible for network behavior and protocol delivery. Stream Turns is responsible for interpreting the delivery in the context of the active thread.

### `ChatThreadStore`

Stream Turns relies on the store for all visible state transitions:

- `bind(key).apply` applies protocol chunks.
- `mutate` invokes reducer commands such as `beginSseSend`, `continueMessage`, `failTurn`, and `endSseTurn`.
- `snapshotOf` supports approval lookup and outcome inspection.
- `flush` makes pending deltas observable before reads and settlement.

The store must remain the source of truth for message content and turn phases. Consumers should not duplicate these mutations around the hook.

### Engine Callbacks

`onMinted` lets the engine register and, when appropriate, select a dialog created by the server. `onSettled` informs the engine that a non-aborted turn ended and whether it minted a dialog. Both callbacks are read through a ref so a long-lived stream uses the latest render's callbacks without restarting the request.

## Concurrency and Race Protection

The implementation protects several races that are common in streaming chat:

- **Duplicate send protection:** a live non-aborted controller blocks a second send or approval answer.
- **Stale cleanup protection:** `closeStream` checks controller identity before clearing state.
- **Stop followed by send:** stopping aborts visible output but permits a later send while the old reader completes.
- **Late chunk protection:** aborted streams do not apply ordinary chunks.
- **Dialog naming protection:** a request that has not received a dialog id gets a bounded naming window and cannot reopen a chat after the user leaves.
- **Late render protection:** `writingMessageId` keeps the last stream target until the reader actually stops.
- **Batch consistency:** approval lookup selects all pending parts sharing a batch id.
- **Reducer ordering:** pending deltas are flushed before snapshots are inspected or turns are settled.

## Operational Guidance

When integrating Stream Turns:

1. Supply a stable `ChatThreadStore` and use the same key returned by `currentKey` for the entire request.
2. Ensure the transport's `openTurn` honors the supplied `AbortSignal`.
3. Implement `dialogIdOf` for transports that can create dialogs during a stream.
4. Keep `onMinted` and `onSettled` current; the hook intentionally reads them from a ref during long streams.
5. Treat `false` from `send` or `answer` as a failure or rejected operation, not as proof that no server-side work occurred. Approval rows explicitly communicate this ambiguity when necessary.
6. Use `stop` for a user action and `abort` for navigation or ownership changes.
7. Do not write directly to the thread outside the store reducer while a stream is active.

## Related Components

- [Chat Engine Core](chat_engine_core.md) — coordinates the engine and invokes Stream Turns.
- [Dialog Lifecycle](dialog_lifecycle.md) — manages creation, selection, and replacement of chat dialogs.
- [`use-stream-turns.ts` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-stream-turns.ts) — canonical implementation in OpenFrame OSS Library.

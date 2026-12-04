# Chat Stream Turns

The Chat Stream Turns module is the engine-internal React hook that coordinates one request-response turn over a `ChatStreamTransport`. It opens a stream, applies incoming chunks to a `ChatThreadStore`, manages optimistic messages, handles abort and Stop behavior, and continues tool approvals through a follow-up stream.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. The source file is [`use-stream-turns.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/engine/use-stream-turns.ts).

## Module Scope

Chat Stream Turns sits below the chat engine rather than at the application-facing component layer. `useChatEngine` owns its lifecycle and hosts call its returned operations indirectly. The hook is specifically for a stream transport; a live-tail transport does not use its send, approval, or stream state behavior.

Its responsibilities are:

- Starting a user message turn and applying each received chunk to the selected thread.
- Preserving optimistic user and assistant messages while the request is in flight.
- Detecting a server-minted dialog and notifying the engine when it appears.
- Exposing Stop and abort semantics that distinguish a user-visible stopped answer from abandoning a stream during navigation or chat switching.
- Answering pending tool approvals, including approval batches.
- Converting refused or indeterminate approval outcomes into explicit tool-output errors.
- Flushing pending deltas before a turn is settled.

It does not render chat messages, define the wire protocol, or persist dialogs itself.

## Architecture Overview

```mermaid
flowchart LR
    Engine["Chat Engine"] --> Hook["Chat Stream Turns"]
    Hook --> Transport["Chat Stream Transport"]
    Transport --> Chunks["Stream Chunks"]
    Chunks --> Store["Chat Thread Store"]
    Store --> Reducer["Thread Reducers"]
    Hook --> Callbacks["Minted And Settled Callbacks"]
    Hook --> Approval["Approval Continuation"]
    Approval --> Transport
```

The hook is an orchestration boundary:

- **Transport boundary:** `openTurn` produces an asynchronous stream of chunks. Optional transport functions convert attachments into wire file parts and extract dialog IDs from chunks.
- **Thread boundary:** `store.bind(key)` selects the thread, while `apply`, `mutate`, `flush`, and `snapshotOf` update or inspect reducer state.
- **Engine boundary:** `onMinted` tells the engine that a request created or entered a dialog, and `onSettled` reports that a non-aborted turn has completed.
- **Control boundary:** an `AbortController` identifies the currently active stream and prevents overlapping writes.

## Core Components

All core components are defined in the `use-stream-turns.ts` source file.

### `APPROVAL_OUTCOME_UNKNOWN`

A user-facing fallback message for an approval whose follow-up stream ended without producing an answer. The message deliberately communicates uncertainty: the operation may have reached the server even though the client cannot confirm its outcome. Such a row is marked with `outcomeUnknown: true` metadata.

The implementation also defines `APPROVAL_REFUSED`, an internal fallback used when a server refusal contains no message of its own. It states that the operation did not run.

### `StreamTurnSend`

Extends `UnifiedSendMessageOptions` with an optional `commandOverride`. The override narrows retrieval to a particular record, such as a card's Discuss action. The hook passes it into the stream turn only when it is present.

The inherited options used directly by this hook include:

- `hidden`, which controls whether the turn is hidden from the normal dialog presentation.
- `attachments`, which are converted through the transport's optional `filePartsOf` function.

### `UseStreamTurnsArgs`

The hook configuration contains:

| Property | Purpose |
| --- | --- |
| `transport` | The active `ChatStreamTransport`, or `null` when the chat uses a live tail. |
| `store` | The `ChatThreadStore` used to mutate and inspect the selected thread. |
| `currentKey` | A function returning the key under which the active dialog thread is stored. |
| `currentDialogId` | A function returning the open dialog ID, or `null`. |
| `onMinted` | Callback invoked when a streamed chunk identifies a different dialog ID. It receives the dialog ID, thread key, and hidden flag. |
| `onSettled` | Callback invoked after a non-aborted turn settles. It receives whether the turn minted a dialog. |

The current-value functions and callback references are read through a ref. This allows a long-running stream to use the latest engine ports without restarting the request when React renders again.

### `StreamTurns`

The returned interface is:

| Member | Behavior |
| --- | --- |
| `send(text, options)` | Starts a user message stream and resolves `true` for a completed or user-aborted request, or `false` for a failed request or an already-open stream. It does not reject normal request failures. |
| `answer(id, approved, reason)` | Answers a pending approval or approval batch. It resolves `false` when there is no matching pending row, a row remains unanswered, or another stream is active. |
| `stop()` | Aborts the current request and applies a user abort chunk so the partial answer remains visible and the turn ends. |
| `abort()` | Aborts stream writing without applying a thread abort chunk. This is intended for switching context, replacing a chat, or other lifecycle transitions. |
| `streamOpen` | Render-visible state that remains true from request start until the active reader is closed. |
| `writingMessageId(fromState)` | Retains the message ID being written across the period in which a stopped stream's reader is still draining. |

## Turn Lifecycle

A normal send is deliberately split into optimistic setup, network streaming, and settlement.

```mermaid
flowchart TD
    Start["Send requested"] --> Guard["Stream available and not already writing"]
    Guard -->|"No"| Reject["Resolve false"]
    Guard -->|"Yes"| Optimistic["Begin optimistic SSE send"]
    Optimistic --> Open["Create AbortController and open stream"]
    Open --> Read["Read chunks asynchronously"]
    Read --> Apply["Apply chunk to bound thread"]
    Apply --> Read
    Read -->|"Reader ends"| Flush["Flush pending deltas"]
    Read -->|"Abort"| Flush
    Read -->|"Failure"| Failure["Flush and record turn failure"]
    Failure --> Flush
    Flush --> End["End SSE turn when controller is still owned"]
    End --> Settled["Notify settlement when not aborted"]
    Settled --> Result["Resolve turn result"]
```

### Optimistic Setup

Before opening the network stream, `send` calls `beginSseSend` with the text, converted files, and hidden flag. This gives the user an immediate user bubble, assistant placeholder, and thinking phase. The operation then creates an `AbortController` and marks the stream open.

If no transport is configured, or if the current controller is still writing, the hook returns `false` without mutating the thread.

### Streaming Into A Thread

`streamInto` obtains the current transport and calls `openTurn(turn, ctrl.signal)`. It binds the supplied thread key once, then processes the returned asynchronous iterable:

1. Stop reading if the controller has been aborted.
2. Extract a dialog ID through `dialogIdOf`, when the transport provides it.
3. If the ID differs from `currentDialogId`, notify `onMinted` once for that newly observed identity.
4. Apply the chunk to the bound thread.

The thread reducer, rather than this hook, interprets the chunk and updates message content, phases, tool calls, receipts, and other chat state.

### Settlement And Deltas

The hook flushes the store before the turn is settled. This ordering is important because a delta batch may contain the final text or may leave an empty assistant placeholder that should be removed when the turn becomes idle.

If the controller is still the active controller, the hook applies `endSseTurn`. If the controller has been replaced or detached, the older stream cannot close the newer stream's lifecycle state. `onSettled` runs only when the controller was not aborted.

## Stop And Abort Semantics

The module distinguishes two forms of interruption.

| Operation | Controller | Thread mutation | Intended meaning |
| --- | --- | --- | --- |
| `stop` | Aborted | Applies `{ type: 'abort', reason: 'user' }` | The user ended the answer where it was. Partial content remains and is marked aborted. |
| `abort` | Aborted | None | The caller is leaving or replacing the context. The stream must not write further, but the hook does not add a user-facing abort event. |

A stopped stream may have a reader that takes time to finish. `streamOpen` remains tied to the controller lifecycle, and `writingMessageId` preserves the last message ID so a newer render does not accidentally identify another message as the one still being written.

The hook also prevents a second send while an active controller is not aborted. This protects the wire-to-thread association: a later answer must not be allowed to write into the message belonging to an earlier stream.

## Approval Continuation

Approvals use a second stream request rather than changing the original request in place.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Hook as "Chat Stream Turns"
    participant Store as "Chat Thread Store"
    participant Transport as "Chat Stream Transport"
    participant Server as "Chat Server"
    User->>Hook: "answer approval ID"
    Hook->>Store: "Flush and locate pending card"
    Hook->>Store: "Apply approval response chunks"
    Hook->>Store: "Continue the card message"
    Hook->>Transport: "Open approval turn"
    Transport->>Server: "Send approval decision"
    Server-->>Transport: "Stream continuation chunks"
    Transport-->>Hook: "Yield chunks"
    Hook->>Store: "Apply continuation chunks"
    Hook->>Store: "Write error for unanswered rows when needed"
    Hook-->>User: "Resolve approval result"
```

### Locating Approval Parts

`cardOfApproval` searches messages from newest to oldest. `pendingApprovalParts` finds the named approval and derives its batch ID. It then returns all still-pending tool parts with the same approval or batch identity. This means answering one row in a batch can continue every still-waiting row in that batch.

If no matching card exists, `answer` returns `false` and does not open a stream.

### Applying The Decision

For each approval part with an approval ID, the hook applies a `tool-approval-response` chunk containing:

- The approval ID.
- The Boolean decision.
- The optional reason.
- `toolMetadata.answerSent: true`.

It then calls `continueMessage(message.id)`, making the card's message the message that receives the continuation output.

### Refused And Unknown Outcomes

After the approval stream ends or fails, the hook checks which requested parts still have the `approval-responded` state. Each unanswered part receives a dynamic `tool-output-error` chunk.

- A `ChatTurnRefused` produces the server message, or `APPROVAL_REFUSED` when the server provided none. This is a known refusal.
- Any other stream interruption produces `APPROVAL_OUTCOME_UNKNOWN` and `toolMetadata.outcomeUnknown: true`. This is intentionally not represented as a confirmed denial because the request may have committed server-side.

The approval operation resolves `false` if any part needed this synthetic error. Otherwise it resolves `true`.

## State And Concurrency Model

The active stream is tracked in two forms:

- `abortControllerRef` is authoritative for imperative cancellation and ownership checks.
- `streamOpen` mirrors the ref for rendering and consumers that need React state updates.

`openStream` records a controller and sets the mirror to true. `closeStream` closes only when the supplied controller is still the recorded controller. This guards against an older reader clearing state belonging to a newer stream.

The callback ref named `portsRef` keeps the latest transport, dialog selectors, and lifecycle callbacks available to asynchronous work. The stream itself captures the thread key at send time, so chunks continue to land in the thread selected for that turn even if the surrounding UI changes later.

## Data Flow And Ownership

```mermaid
flowchart TD
    Input["User text and attachments"] --> Options["StreamTurnSend"]
    Options --> Files["Transport file conversion"]
    Files --> Turn["ChatStreamTurn"]
    Turn --> OpenTurn["transport.openTurn"]
    OpenTurn --> Async["Async chunk iterable"]
    Async --> Dialog["Optional dialog ID extraction"]
    Async --> Apply["thread.apply"]
    Apply --> Pending["Pending deltas"]
    Pending --> Flush["store.flush"]
    Flush --> State["Reducer state"]
    State --> Callback["onMinted or onSettled"]
```

Ownership is intentionally divided:

- The hook owns request lifecycle, cancellation, optimistic commands, and approval continuation.
- The transport owns serialization, connection details, stream opening, attachment conversion, and optional dialog ID extraction.
- The thread store owns message and phase transitions.
- The engine owns dialog selection and reacts to minted and settled events.

## Error Handling

Normal send failures are converted into reducer state rather than being thrown to the caller. The hook flushes pending data and calls `failTurn` with either the `Error.message` or a generic processing message. It returns `false`.

An abort is different: `isAbort` recognizes an `AbortError` or an already-aborted controller. The hook keeps the partial answer, does not add a failure row, and resolves `true` for `send` because a user interruption is not treated as a failed request.

Approval handling is more granular. A refusal is captured as a known outcome and applied to each row that still lacks an output. Other failures are represented as unknown outcomes so the UI does not incorrectly tell the user that an operation definitely did not run.

## Integration Guidance

Use the hook through the chat engine rather than calling it as a page-level API. An integration must provide:

1. A stream-capable `ChatStreamTransport` with `openTurn` and, where needed, `filePartsOf` and `dialogIdOf`.
2. A `ChatThreadStore` whose reducer understands the commands and chunks used here, including `beginSseSend`, `endSseTurn`, `failTurn`, `continueMessage`, `abort`, approval responses, and tool-output errors.
3. Stable selectors for the current thread key and dialog ID.
4. Minted and settled callbacks that update engine-level dialog state.

When adding a new transport or chunk type, preserve the invariants that the hook relies on: chunks must be applied to the bound key, aborted streams must stop writing, and approval continuations must leave no pending row spinning indefinitely.

## Testing Considerations

Tests for this module should cover the observable contract rather than implementation timing:

- Sends are rejected while another non-aborted stream is active.
- Optimistic state is created before the first network chunk.
- Every received chunk is applied to the captured thread key.
- A changed streamed dialog ID invokes `onMinted` with the correct hidden flag.
- User Stop preserves partial content and applies a user abort.
- Lifecycle abort does not add a user-facing abort chunk.
- Request errors call `failTurn` and resolve `false`.
- Abort errors preserve the partial answer and resolve `true`.
- Pending approval batches answer all matching waiting parts.
- Refused approvals use the refusal text, while interrupted approvals use the unknown-outcome text and metadata.
- Deltas are flushed before the SSE turn is ended.
- A stale reader cannot close a newer stream's lifecycle state.

## Source And Dependency Context

Chat Stream Turns is part of the `openframe-frontend-core` library consumed by OpenFrame OSS Frontend at the pinned preview package version recorded for the application. Its closest runtime concepts are the chat engine's transport and thread-store abstractions, while the stream's concrete network behavior is supplied by the configured transport.

For the authoritative implementation and imported type definitions, refer to the verified source file linked at the beginning of this document and the surrounding chat engine files in that same library repository.

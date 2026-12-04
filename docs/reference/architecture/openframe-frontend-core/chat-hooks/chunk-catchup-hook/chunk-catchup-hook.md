# Chunk Catchup Hook

The Chunk Catchup Hook coordinates historical chat-chunk recovery with live NATS delivery while a dialog is loading or reconnecting. It belongs to the Chat Hooks area of the OpenFrame Frontend Core library and is consumed at runtime by applications in OpenFrame OSS Frontend.

The hook prevents transcript gaps and duplicate rendering by buffering live chunks during a catch-up request, merging them with API history, ordering the result, removing only safe duplicates, and forwarding the resulting chunks to the caller.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend application consumes that artifact at version `0.0.977` from the package preview URL recorded in the repository ecosystem metadata.

- **Implementation:** [`use-chunk-catchup.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chunk-catchup.ts)
- **Exported component:** `useChunkCatchup`
- **Adjacent source area:** Chat hook types in the implementation's `../types` module
- **Transport context:** NATS live messages and an application-provided historical chunk fetcher

## Responsibilities

Chunk Catchup Hook has four primary responsibilities:

1. **Protect the catch-up window.** It temporarily buffers live NATS chunks while historical chunks are being fetched.
2. **Reconcile history and live data.** It combines API results with buffered deliveries, sorts them by sequence, and removes duplicate sequenced chunks.
3. **Preserve stream boundaries.** It tracks checkpoints independently for ordinary and administrative message streams and evaluates message start and end boundaries per stream.
4. **Control asynchronous ownership.** It prevents an old fetch from mutating a newly selected dialog or superseding a newer catch-up cycle.

## Architecture Overview

The hook sits between a chat adapter and two data paths: a live NATS subscription and an API-backed history fetch. The caller owns transport subscriptions, dialog state, and final rendering. The hook owns the transient reconciliation state.

```mermaid
flowchart LR
    LiveNats["NATS Live Chunks"] --> Process["processChunk"]
    HistoryApi["Historical Chunk Fetcher"] --> Catchup["catchUpChunks"]
    Process --> Buffer["Catch-Up Buffer"]
    Catchup --> Merge["Merge, Sort, And Deduplicate"]
    Buffer --> Merge
    Merge --> Boundary["Per-Stream Boundary Filtering"]
    Boundary --> Callback["onChunkReceived"]
    Process --> Callback
    Callback --> Reducer["Chat State Reducer"]
    Adapter["Chat Adapter"] --> Start["startInitialBuffering"]
    Adapter --> Catchup
    Adapter --> Reset["resetAndCatchUp"]
    Reset --> Catchup
    ResetState["resetChunkTracking"] --> State["Tracking State"]
    State --> Process
    State --> Catchup
```

## Public Hook Contract

`useChunkCatchup` accepts a `UseChunkCatchupOptions` object and returns a `UseChunkCatchupReturn` object. The concrete option and return type definitions come from the adjacent chat types module in OpenFrame Frontend Core.

### Options

| Option | Purpose |
| --- | --- |
| `dialogId` | Identifies the dialog for which history is being recovered. A missing identifier prevents a fetch. |
| `onChunkReceived` | Receives each accepted chunk together with its NATS message type. |
| `chatTypes` | Selects the chat streams to fetch. It defaults to the client chat type. |
| `fetchChunks` | Application-provided asynchronous function that fetches historical chunks for a dialog and chat type. If absent, the hook closes the catch-up window and flushes buffered live chunks. |

### Returned Operations

| Operation | Behavior |
| --- | --- |
| `catchUpChunks(fromSequenceId?)` | Fetches historical chunks for each configured chat type and reconciles them with buffered live chunks. |
| `processChunk(chunk, messageType, forceProcess?)` | Delivers a live or explicitly forced chunk, or buffers it while initial catch-up is active. It returns `true` after accepting or buffering the chunk. |
| `resetChunkTracking()` | Clears sequence keys, checkpoints, pending work, buffered chunks, and catch-up ownership. |
| `startInitialBuffering()` | Arms the initial buffering window. Repeated calls do not clear a buffer that is already collecting live chunks. |
| `isBufferingActive()` | Returns the current buffering state. It reads the ref at call time rather than returning a render-time snapshot. |
| `processedCount()` | Returns the current number of processed sequence keys. It is also a getter-style callback because processing can occur without a React render. |
| `resetAndCatchUp()` | Re-arms buffering and fetches from the last known global sequence checkpoint, normally after reconnection. |

All returned callbacks are intentionally stable. The hook mirrors changing options into refs so asynchronous continuations and transport callbacks use the latest dialog, chat types, fetcher, and consumer callback without recreating the reconciliation functions.

## Data And Identity Model

### Chunk Identity

Sequenced chunks are tracked with a key composed of:

```text
message type : chunk type : sequence ID
```

This key is used by both live processing and the final batch-processing path. It prevents a chunk delivered live immediately before or after the history request from being rendered twice.

A separate batch key includes the message type, sequence, chunk type, text, integrated tool type, tool function, and approval request identifier. It is used only to deduplicate sequenced items within a merged batch.

Chunks without a sequence ID are deliberately not deduplicated. They represent streaming deltas, and two identical text fragments can still be distinct content.

### Message-Type Checkpoints

The hook maintains:

- A global `lastSequenceId` for resuming the overall catch-up operation.
- A `lastSequenceIdByType` map for the independent sequence counters used by legacy Redis-backed streams.
- A processed-key set for exact chunk suppression.

Client chat maps to the `message` NATS message type. Administrative chat maps to `admin-message`. When resuming, each configured chat type uses its own checkpoint. A stream with no checkpoint resumes from `null` rather than borrowing another stream's offset.

## Catch-Up Lifecycle

The normal lifecycle has four phases: arm, collect, reconcile, and release.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Buffering: startInitialBuffering
    Idle --> Fetching: catchUpChunks
    Buffering --> Fetching: catchUpChunks
    Fetching --> Fetching: another request queues parameters
    Fetching --> Reconciling: fetch resolves for current run
    Fetching --> Idle: dialog changed or run superseded
    Reconciling --> Idle: merge and process complete
    Reconciling --> Fetching: queued catch-up exists
    Reconciling --> Idle: no queued request
    Idle --> Buffering: resetAndCatchUp
    Buffering --> Idle: fetcher unavailable and buffer flushes
```

### 1. Arm The Window

The adapter can call `startInitialBuffering` before requesting history. The method clears stale contents only when a buffering window was not already active. This matters during reconnects: live chunks received while an asynchronous history request is in progress must remain available for the merge.

### 2. Start A Run

`catchUpChunks` reads the latest values from refs and returns immediately if there is no current dialog. It also avoids repeating an already completed request with the same dialog and `fromSequenceId`.

Only one fetch cycle owns the catch-up lock at a time. A run receives an object token, stored in `catchupRun`. If another request arrives while the fetch is pending, its dialog and resume offset are stored in `pendingCatchupRef` rather than discarded.

### 3. Fetch Each Stream

The hook starts one fetch for each configured chat type and waits with `Promise.all`. A failure in one stream is logged and converted to an empty result, allowing other streams to complete.

For resumed requests, the fetcher receives the checkpoint belonging to the stream being fetched. An initial request preserves the `undefined` semantics so the backend can return the complete available history.

### 4. Validate Asynchronous Ownership

Immediately after the awaited fetches resolve, the hook applies two guards:

1. **Dialog staleness:** the dialog used to start the request must still equal the current dialog ref.
2. **Run ownership:** the request's token must still be the active `catchupRun` token.

If either guard fails, the old response is ignored. This prevents history from dialog A from being applied to dialog B and prevents an older fetch for the same dialog from finalizing a newer catch-up cycle.

## Merge And Ordering Algorithm

When a valid fetch completes, the hook combines historical results with the current buffered NATS chunks.

```mermaid
flowchart TD
    FetchResult["Fetched Chunks"] --> Combine["Combine With Buffered Live Chunks"]
    Buffered["Buffered NATS Chunks"] --> Combine
    Combine --> Sort["Sort By Sequence ID"]
    Sort --> Dedup["Deduplicate Sequenced Items"]
    Dedup --> Group["Group By NATS Message Type"]
    Group --> Boundary["Find Last Complete Or Incomplete Message"]
    Boundary --> Filter["Keep The Relevant Tail Per Stream"]
    Filter --> Restore["Restore Cross-Stream Sequence Order"]
    Restore --> Process["Process Accepted Chunks"]
    Process --> Complete["Close Catch-Up Window"]
```

The ordering rules are:

- Numeric sequence IDs sort in ascending order.
- A chunk without a sequence ID sorts after sequenced history because it is a newer live delivery.
- Grouping occurs per NATS message type before boundary detection.
- The final list is sorted again after per-stream filtering to restore cross-stream order where a global transport sequence makes that meaningful.
- For Redis-mode streams, cross-type ordering is inherently undefined, but per-stream ordering and checkpoint isolation remain correct.

## Message Boundary Handling

The merged list may contain complete historical messages, an incomplete message at the end of history, and newer live chunks. For each message type, the hook searches backward for:

- The last `MESSAGE_END` with a sequence ID.
- The latest `MESSAGE_START` after that end, if one exists.

The filtering behavior is then:

| Boundary found | Chunks retained for that stream |
| --- | --- |
| A later `MESSAGE_START` | The incomplete message from that start onward, including id-less live chunks. |
| No later start, but a `MESSAGE_END` | Chunks after the last complete message, including id-less live chunks. |
| No boundary | All chunks. |

Id-less chunks are retained by every boundary filter. Treating them as sequence zero would move them before history, while treating them as duplicates could silently remove valid streaming text.

## Reconnection And Queued Catch-Up

`resetAndCatchUp` captures the latest global sequence seen, re-arms buffering if needed, and invokes `catchUpChunks` from that point. If a fetch is already running, the request is queued with the current dialog identity and the latest known checkpoint.

When the owning fetch settles:

1. The active run releases its lock.
2. A pending request for the same dialog is removed from the queue.
3. The hook re-arms the buffering and completion flags.
4. The queued catch-up is awaited through the self-reference stored in `catchUpChunksRef`.
5. The final caller promise does not resolve until the queued re-run completes.

Awaiting the re-run is important for chat adapters that use the catch-up promise to control agent-busy suppression. A detached re-run could deliver a late executing chunk after suppression was lowered.

A pending request for another dialog is never replayed against the current dialog. Likewise, a superseded run does not clear state belonging to its replacement.

## React And Async Safety

The hook uses refs for mutable coordination state because the state changes in transport callbacks and awaited continuations without requiring a render:

- `chunkBuffer` stores live chunks during recovery.
- `processedSequenceKeys` prevents repeated delivery.
- `lastSequenceId` and `lastSequenceIdByType` store resume checkpoints.
- `catchupRun` provides ownership tokens.
- `lastFetchParams` suppresses exact repeated requests.
- `pendingCatchupRef` queues a reconnect or reactivation request.
- `dialogIdRef`, `chatTypesRef`, `fetchChunksRef`, and `onChunkReceivedRef` expose committed option values to stable callbacks.

The ownership token is distinct from the dialog identifier. The same dialog can be deactivated and reactivated while an earlier request is still pending; in that case, the dialog ID is unchanged but the earlier run must still be ignored.

## Failure And Empty-Result Behavior

The hook is deliberately best-effort at the per-stream fetch boundary:

- A stream fetch error is logged and contributes no historical chunks.
- An empty combined result flushes buffered live chunks, closes the catch-up window, and does not call the consumer for nonexistent history.
- An absent fetcher closes the window and flushes buffered chunks instead of leaving the dialog permanently buffering.
- An exception during reconciliation is logged by the outer catch block.
- A stale or superseded response is silently discarded because its data no longer belongs to the active cycle.

The hook does not retry a failed stream by itself. Reconnection or application lifecycle code should call `resetAndCatchUp` when another recovery attempt is appropriate.

## Integration Guidance

A chat adapter integrating this hook should follow this ordering:

1. Identify the active dialog.
2. Call `startInitialBuffering` before a history request when live delivery must be held behind history.
3. Pass every live NATS chunk to `processChunk` with the correct NATS message type.
4. Call `catchUpChunks` for initial history, or `resetAndCatchUp` after reconnecting.
5. Apply chunks only through `onChunkReceived` so the hook remains the single reconciliation boundary.
6. Call `resetChunkTracking` when abandoning the dialog or replacing the catch-up context.

A caller should preserve the `messageType` supplied by the transport. Mixing ordinary and administrative chunks under one type would defeat per-stream checkpoints and boundary isolation.

## Operational Invariants

The implementation relies on the following invariants:

- A live sequenced chunk is never delivered twice when its history response overlaps the live path.
- A chunk without a sequence ID is not collapsed solely because its text matches another chunk.
- Each configured chat stream resumes from its own checkpoint.
- A fetch may mutate active state only while it owns the current catch-up token and dialog.
- A pending catch-up is scoped to the dialog that requested it.
- Completion always disables buffering before buffered live chunks can be stranded.
- A queued re-run is awaited before the original catch-up promise settles.

## Limitations And Edge Cases

The implementation documents one intentional trade-off. During an extreme double reactivation, a stale fetch may already have flushed chunks newer than the queued gap before the re-run begins. The re-run still prevents content loss, but the recovered gap can appear after later chunks within the same message. Perfect ordering would require retaining the stale fetch's flush until the re-run completes, which would add complexity to a rare path.

The hook also does not impose a total cross-stream order when the underlying Redis transport maintains independent sequence counters. It preserves each stream's order and restores numeric order where the transport provides a shared sequence space.

## Summary

Chunk Catchup Hook is the reconciliation layer for OpenFrame chat history and live delivery. Its central design is a guarded, token-owned catch-up cycle: buffer live data, fetch each stream from the correct checkpoint, reject stale asynchronous results, merge and boundary-filter the data, process it in order, and release the window without losing queued reconnect work.

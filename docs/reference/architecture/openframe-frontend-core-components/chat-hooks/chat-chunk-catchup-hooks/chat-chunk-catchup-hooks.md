# Chat Chunk Catchup Hooks

## Overview

The Chat Chunk Catchup Hooks module provides the `useChunkCatchup` React hook used by OpenFrame chat clients to reconcile realtime NATS chunk delivery with historical chunk retrieval. It protects a conversation transcript across initial loading, reconnects, overlapping fetches, dialog changes, and multiple chat streams.

The hook is implemented in the OpenFrame OSS Library and consumed at runtime by applications in OpenFrame OSS Frontend:

- [Source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chunk-catchup.ts)

Its central responsibility is to ensure that chunks are delivered to the host reducer in a safe order, without replaying sequence-addressable chunks or applying results from an obsolete catch-up request.

## Module Position

Chat Chunk Catchup Hooks sits below the chat transport and orchestration layers. A NATS or other realtime adapter receives live chunks, while an application-provided fetcher retrieves persisted chunks from the history API. The hook is the convergence point between those paths.

```mermaid
flowchart LR
    ChatAdapter["Chat Adapter"] -->|"Live NATS Chunks"| ProcessChunk["processChunk"]
    ChatAdapter -->|"Initial Load or Reconnect"| CatchUp["catchUpChunks"]
    CatchUp -->|"Fetch Per Chat Type"| HistoryAPI["Historical Chunk API"]
    HistoryAPI -->|"Chunk Batches"| Reconcile["Deduplicate and Order"]
    ProcessChunk --> Reconcile
    Reconcile -->|"Ordered Chunks"| Consumer["Host Chat Reducer"]
    Reset["resetChunkTracking"] --> State["Tracking Refs"]
    State --> ProcessChunk
    State --> CatchUp
```

## Responsibilities

The hook performs six related jobs:

1. **Initial buffering** — temporarily holds live chunks while historical chunks are being loaded.
2. **Historical retrieval** — invokes `fetchChunks` for every configured chat type.
3. **Sequence tracking** — records processed chunks globally and independently for each NATS message type.
4. **Deduplication** — removes overlap between fetched history, buffered realtime delivery, and already-processed chunks.
5. **Ordering** — sorts historical and buffered chunks by sequence, placing sequence-less live chunks after sequenced history.
6. **Lifecycle safety** — prevents stale asynchronous work from mutating the active dialog or a newer catch-up cycle.

## Public Hook Contract

`useChunkCatchup` accepts a `UseChunkCatchupOptions` object from the chat integration. The implementation uses these options:

| Option | Purpose |
| --- | --- |
| `dialogId` | Identifies the conversation whose chunks are being reconciled. An absent identifier prevents fetching. |
| `onChunkReceived` | Receives each accepted chunk and its derived NATS message type. |
| `chatTypes` | Chat streams to fetch. It defaults to the client chat type. |
| `fetchChunks` | Application-provided historical chunk loader. If omitted, the hook closes the catch-up window and flushes buffered live chunks. |

The hook returns the following operations:

| Return value | Behavior |
| --- | --- |
| `catchUpChunks(fromSequenceId?)` | Fetches and reconciles historical chunks. An overlapping call is queued rather than discarded. |
| `processChunk(chunk, messageType, forceProcess?)` | Processes a live or buffered chunk, applying sequence deduplication unless buffering or forced processing changes the path. |
| `resetChunkTracking()` | Clears sequence, buffer, ownership, and completion state. It is used when the active dialog or catch-up context is replaced. |
| `startInitialBuffering()` | Opens the initial buffering window. Repeated calls do not clear chunks already collected during the same window. |
| `isBufferingActive()` | Getter-style callback that reports whether live chunks are currently buffered. |
| `processedCount()` | Getter-style callback that reports the current number of processed sequence keys. |
| `resetAndCatchUp()` | Reopens buffering and resumes from the latest global sequence observed by the hook. |

The exact option and return types are supplied by the chat type definitions imported by the source file.

## Architecture

The hook uses mutable refs for coordination rather than React state. This is intentional: chunk callbacks and awaited fetch continuations must observe current lifecycle values without causing a render for every incoming chunk.

```mermaid
flowchart TD
    Inputs["Current Hook Inputs"] --> Mirrors["Latest-Value Refs"]
    Mirrors --> StableCallbacks["Stable Catch-Up Callbacks"]
    Live["Realtime Delivery"] --> Buffer["Chunk Buffer"]
    Live --> Process["Chunk Processing"]
    History["Fetched History"] --> Merge["History and Buffer Merge"]
    Process --> Keys["Processed Sequence Keys"]
    Merge --> Keys
    Merge --> Boundaries["Message Boundary Filtering"]
    Boundaries --> Ordered["Ordered Accepted Chunks"]
    Ordered --> Handler["onChunkReceived"]
    RunToken["Catch-Up Run Token"] --> Guards["Staleness and Ownership Guards"]
    Guards --> Merge
```

### State Held in Refs

- `processedSequenceKeys` stores deduplication keys for chunks already accepted.
- `lastSequenceId` stores the latest global sequence observed and is used by `resetAndCatchUp`.
- `lastSequenceIdByType` stores independent resume checkpoints for each NATS message type.
- `catchupRun` identifies the asynchronous run that owns the current catch-up cycle.
- `lastFetchParams` prevents a repeated request with the same dialog and starting offset.
- `pendingCatchupRef` stores a catch-up requested while another fetch is still active.
- `chunkBuffer` stores live chunks received while the initial catch-up window is open.
- `bufferUntilInitialCatchupComplete` and `hasCompletedInitialCatchup` model the buffering lifecycle.
- The latest-value refs mirror `dialogId`, `chatTypes`, `fetchChunks`, and `onChunkReceived` for stable callbacks.

## Message Type Mapping

The hook maps the configured chat type to the message type passed to the host handler:

```mermaid
flowchart TD
    ChatType["Configured Chat Type"] --> Decision{{"Admin Chat?"}}
    Decision -->|"Yes"| Admin["admin-message"]
    Decision -->|"No"| Client["message"]
```

This mapping matters because sequence checkpoints and message-boundary filtering are maintained per message type. The implementation explicitly supports transports where client and administrative streams have independent sequence counters.

## Initial Catch-Up Flow

A normal initial load follows this process:

1. The caller opens the buffering window with `startInitialBuffering`.
2. Realtime chunks are accepted by `processChunk`, but are appended to `chunkBuffer` while buffering is active.
3. `catchUpChunks` reads the latest dialog, chat types, and fetcher through refs.
4. The hook calls `fetchChunks` once for each configured chat type in parallel.
5. Results are flattened with the message type attached to every chunk.
6. The hook checks whether the dialog and catch-up run are still current.
7. Historical and buffered chunks are combined, sorted, deduplicated, boundary-filtered, and delivered.
8. The buffering window is closed.

```mermaid
sequenceDiagram
    participant Adapter as Chat Adapter
    participant Hook as Chat Chunk Catchup Hooks
    participant API as History API
    participant Reducer as Host Chat Reducer
    Adapter->>Hook: startInitialBuffering()
    Adapter->>Hook: processChunk(liveChunk)
    Hook-->>Hook: Buffer live chunk
    Adapter->>Hook: catchUpChunks()
    Hook->>API: Fetch client stream
    Hook->>API: Fetch admin stream
    API-->>Hook: Historical chunks
    Hook-->>Hook: Merge, sort, deduplicate, filter
    Hook->>Reducer: onChunkReceived(acceptedChunk)
    Hook-->>Hook: Close catch-up window
```

## Reconnect And Resume Flow

`resetAndCatchUp` supports a reconnect after the initial history has already been processed:

- It reads `lastSequenceId` before starting the request.
- It reopens buffering if buffering is not already active.
- It clears the repeated-fetch guard.
- It calls `catchUpChunks` with the last known sequence.

For a requested resume, each configured stream resumes from its own checkpoint in `lastSequenceIdByType`. A stream with no checkpoint uses a null offset rather than borrowing the checkpoint from another stream. This prevents a faster stream from causing a slower independent stream to skip unseen chunks.

```mermaid
flowchart TD
    Disconnect["Realtime Disconnect"] --> Reconnect["Realtime Reconnect"]
    Reconnect --> Resume["resetAndCatchUp"]
    Resume --> Global["Read Latest Global Sequence"]
    Resume --> Buffer["Open or Preserve Buffer"]
    Global --> PerType["Select Per-Type Checkpoints"]
    PerType --> Fetch["Fetch Missing Chunks"]
    Buffer --> Merge["Merge Returned and Buffered Chunks"]
    Fetch --> Merge
    Merge --> Deliver["Deliver Ordered Chunks"]
```

## Ordering And Deduplication

### Sequence Keys

A sequence-addressable chunk is tracked by a key containing:

```text
messageType:chunkType:sequenceId
```

The key prevents a chunk delivered through both the history API and realtime transport from being rendered twice. The live processing path checks the same key set used by catch-up processing, so overlap is removed regardless of which path accepts the chunk first.

### Batch Deduplication

Before processing a merged batch, sequence-bearing chunks receive a second batch key based on message type, sequence, chunk type, text, integrated tool type, tool function, and approval request identifier. This removes duplicate representations within the same fetched or buffered batch.

Chunks without a sequence ID are deliberately not batch-deduplicated. They represent streaming deltas, and two identical text fragments can be distinct events. Treating their text as an identity would silently remove valid streamed content.

### Sort Order

Chunks are sorted by sequence ID. A chunk without a sequence ID is treated as having the maximum sortable value, placing it after historical sequence-bearing chunks. This is important because sequence-less deliveries are considered the newest live events.

## Message Boundary Filtering

The hook avoids replaying completed messages when a catch-up response includes an overlap with the active transcript. It groups the merged batch by NATS message type and then examines each group independently:

- If the group contains a final complete message boundary, only chunks after the latest complete boundary are selected.
- If the group contains a start boundary after that final boundary, processing begins at the latest incomplete message start.
- If no relevant boundary exists, all chunks in the group remain eligible.
- Sequence-less buffered chunks are retained by every boundary filter.

Filtering is per message type because legacy Redis-backed streams can have independent counters. A message-end boundary in the client stream must not truncate administrative chunks, and vice versa. The final accepted list is sorted again to restore cross-stream sequence order.

```mermaid
flowchart TD
    Merged["Merged Chunks"] --> Group["Group by Message Type"]
    Group --> Boundary["Find Latest Message Boundaries"]
    Boundary --> Incomplete{{"Latest Incomplete Message?"}}
    Incomplete -->|"Yes"| FromStart["Keep From Latest Message Start"]
    Incomplete -->|"No"| Complete{{"Latest Complete Message?"}}
    Complete -->|"Yes"| AfterEnd["Keep After Latest Message End"]
    Complete -->|"No"| KeepAll["Keep All Chunks"]
    FromStart --> Restore["Restore Cross-Stream Order"]
    AfterEnd --> Restore
    KeepAll --> Restore
    Restore --> Deliver["Process Accepted Chunks"]
```

## Concurrency And Staleness Protection

Catch-up is asynchronous, so the hook treats every request as a run with ownership of the current cycle.

### Dialog Staleness Gate

Immediately after all fetches resolve, the hook compares the dialog captured when the run began with the latest dialog ref. If the user switched dialogs, the run returns before writing any chunks. This prevents dialog A history from entering dialog B and prevents dialog A's sequence values from advancing dialog B's cursor.

### Run Ownership Token

The dialog ID alone is not sufficient. A dialog can be deactivated and reopened with the same ID while the first fetch is still pending. Each run therefore receives a unique object token. After every await, the hook verifies that its token is still installed in `catchupRun`.

`resetChunkTracking` disowns an in-flight run. A superseded run cannot finalize the new cycle, flush the new dialog's buffer, release the new run's lock, or discard its pending request.

### Queued Catch-Up

If `catchUpChunks` is called while another run is active, the request is stored in `pendingCatchupRef` instead of being dropped. When the owning run finishes, the pending request is replayed for the same dialog. Explicit offsets take precedence; an unspecified offset falls back to the latest sequence observed so far.

The queued replay is awaited. This preserves the caller's promise chain and ensures that adapter-level busy or suppression state is not released before the replay has completed.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Fetching: catchUpChunks()
    Fetching --> Fetching: another request, queue latest parameters
    Fetching --> Reconcile: fetch resolves and run is current
    Fetching --> Abandoned: dialog or run is stale
    Reconcile --> QueuedReplay: pending request exists for dialog
    Reconcile --> Complete: no pending request
    QueuedReplay --> Fetching: re-arm and await replay
    Abandoned --> Idle: release only stale run state
    Complete --> Idle: close buffering window
```

## Buffer Lifecycle

`startInitialBuffering` is idempotent for an active buffering window. If a second reconnect begins while an asynchronous history refetch is already in progress, existing buffered chunks are preserved rather than cleared.

The window closes through a shared completion path that:

1. disables buffering,
2. marks the initial catch-up as complete, and
3. allows subsequent live chunks to go directly to the host handler.

If a fetch returns no chunks, the hook flushes buffered realtime chunks before completing. If no fetcher is supplied, it follows the same safe fallback. The flush sorts sequence-less chunks after sequence-bearing chunks and processes them with forced processing so they are not re-buffered.

## Reset Semantics

`resetChunkTracking` is a full lifecycle reset. It clears:

- processed sequence keys,
- global and per-message-type sequence checkpoints,
- the active run token,
- repeated-fetch parameters,
- pending catch-up parameters,
- buffered chunks, and
- completion and buffering flags.

The reset is designed for a new dialog or a deliberately restarted catch-up cycle. It also makes any prior awaiting fetch harmless: the old run fails its ownership check when it resumes.

## React Integration Details

The callbacks returned by the hook are intentionally identity-stable. They use latest-value refs for caller-provided functions and identifiers, and those refs are refreshed in effects rather than during render. This avoids exposing values from a render attempt that React later discards.

The self-reference used for a queued replay is also assigned in an effect. The replay occurs only from an awaited continuation after a committed render, so the ref points to the current callback before it is read.

Getter-style methods are used for `isBufferingActive` and `processedCount`. Their values can change inside chunk callbacks without a React render; returning a snapshot number or boolean would therefore become stale.

## Failure Handling

Failures in an individual per-chat-type fetch are logged and converted to an empty result for that stream, allowing other configured streams to continue. Failures in the overall catch-up path are logged by the outer error handler. The finalization path still releases or replays state according to run ownership.

A stale or superseded request is not considered a data failure. It is intentionally ignored because a newer dialog or catch-up run owns the current state.

## Operational Invariants

Maintainers should preserve these invariants when changing the hook:

- Never apply fetched chunks after the active dialog has changed.
- Never let a superseded run finalize a newer run's buffer or lock.
- Keep sequence checkpoints independent for each message type.
- Do not deduplicate sequence-less streaming deltas by text.
- Keep sequence-less live chunks after sequence-bearing history during merges and flushes.
- Preserve buffered chunks when a reconnect reuses an already-active buffering window.
- Await a queued replay so callers retain correct lifecycle and suppression ordering.
- Clear all tracking state when a dialog or catch-up cycle is intentionally reset.

## Typical Usage Pattern

The surrounding chat adapter generally follows this lifecycle:

```typescript
const catchup = useChunkCatchup({
  dialogId,
  chatTypes,
  fetchChunks,
  onChunkReceived,
});

catchup.startInitialBuffering();
await catchup.catchUpChunks();

// On reconnect:
await catchup.resetAndCatchUp();

// On dialog replacement:
catchup.resetChunkTracking();
```

The adapter remains responsible for establishing the realtime subscription and supplying the history fetcher. Chat Chunk Catchup Hooks is responsible for making the two delivery paths appear as one ordered, deduplicated stream to the host reducer.

# History Merge Utils

## Purpose

The History Merge Utils module reconciles two representations of a chat dialog:

- **Persisted history**, fetched in pages and processed into chronological `ChatMessage` rows.
- **Realtime state**, accumulated locally from streaming chunks, optimistic sends, replayed messages, and partially persisted turns.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. This repository consumes that artifact through the frontend application. The implementation source is [`history-merge.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/history-merge.ts).

The module is intentionally pure: host applications decide when to refetch, prepend, replay, or write to a store; History Merge Utils decides which rows to keep, replace, update, or discard.

## Architecture Overview

History Merge Utils sits between historical-message processing and host-owned chat state. It preserves chronological order while preventing both duplicated turns and lost realtime messages.

```mermaid
flowchart LR
    Realtime["Realtime chunk processors"] --> Store["Host chat store"]
    History["Paged persisted history"] --> Processing["Historical message processing"]
    Processing --> Merge["History Merge Utils"]
    Store --> Merge
    Merge --> Chronological["Merged chronological thread"]
    Merge --> Pagination["Pagination helpers"]
    Chronological --> Renderer["Chat renderer"]
    Pagination --> Store
```

### Core Invariants

1. An empty history snapshot does not erase realtime state.
2. A realtime row is removed only when the snapshot provides evidence that its persisted twin is present.
3. Stream coverage is evaluated per message and, when available, per role rather than relying only on a global watermark.
4. The active streaming row is never dropped by ordinary deduplication.
5. Rows outside the fetched history window remain in their existing chronological position.
6. A richer realtime copy wins over a partial persisted trailing assistant turn.
7. Older-page pagination prepends only genuinely new rows and can refresh the shared boundary row.

## Data Model and Identity Signals

The main merge function accepts [`HistoryMergeInput`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/history-merge.ts), which contains:

| Field | Role in reconciliation |
| --- | --- |
| `processedHistory` | Chronological rows from every currently fetched history page. |
| `rawHistoryIds` | Optional raw IDs used when historical processing changes or combines IDs. |
| `existingMessages` | Current host-store rows, including realtime and earlier merges. |
| `streamingMessageId` | The currently active streaming synthetic. It is exempt from normal dropping. |
| `historyFetchedAt` | Fetch timestamp used by the legacy wall-clock fallback. |
| `historyMaxStreamSeq` | Highest persisted chunk sequence in the raw history pages. |
| `realtimeSeenStreamSeq` | Highest sequence consumed by the client. |

The implementation combines several identity signals because no single identifier is reliable across persistence, replay, and streaming:

- Persisted IDs and raw IDs for direct membership checks.
- Synthetic ID prefixes such as `assistant-`, `stream-`, `user-`, `direct-`, and `system-`.
- Optimistic IDs for sends that have not yet been confirmed.
- Tool-call, approval, batch, and escalation request IDs for assistant-turn identity.
- Assistant answer text, including prefix matching for a partially streamed answer.
- User text and attachment content, scoped by author kind.
- Per-row stream sequence metadata.
- Creation timestamps as a compatibility fallback when sequence metadata is unavailable.

```mermaid
flowchart TD
    Input["HistoryMergeInput"] --> Snapshot["Processed history snapshot"]
    Input --> Existing["Existing host-store rows"]
    Snapshot --> Signals["Persisted IDs, content, request IDs, sequence metadata"]
    Existing --> Signals
    Signals --> Identity["Twin and coverage decisions"]
    Identity --> Output["One chronological thread"]
```

## Main Reconciliation Flow

### `mergeHistoryWithRealtime`

`mergeHistoryWithRealtime` returns a chronological `ChatMessage[]`. Its processing stages are:

1. **Protect an empty snapshot.** If no processed history rows exist, the existing realtime list is returned unchanged. This avoids treating persistence lag as proof that messages do not exist.
2. **Build the fetched window.** Processed and optional raw IDs identify rows represented by the current snapshot.
3. **Compute coverage.** When sequence watermarks exist, history is compared with the client’s consumed stream. When row-level sequence metadata exists, coverage is refined by message role. Legacy transports fall back to timestamps.
4. **Resolve trailing assistant races.** Approval batches and ordinary tool turns may be persisted incrementally. A live or richer twin is pinned while a less complete history copy is removed. Once history catches up, the persisted representation can win again.
5. **Recognize twins under different IDs.** Request keys, assistant text, and user content identify a persisted row and a synthetic row that represent the same turn even when replay or adoption produced different IDs.
6. **Respect the history window.** Rows older than the fetched window are retained in front of the snapshot rather than appended after its newest row.
7. **Deduplicate realtime rows.** Covered synthetics and confirmed optimistic sends are removed. Uncovered rows remain, including rows created after the fetch and rows from incomplete persistence.
8. **Remove persisted ticket receipts from live copies.** Ticket-event parts already present in history are removed from a kept realtime row, while the active streaming row remains if it would otherwise become empty.
9. **Compose the result.** The output is older retained rows, processed history, and surviving realtime rows in chronological order.

```mermaid
flowchart TD
    Start["Start merge"] --> Empty{{"History empty?"}}
    Empty -->|"Yes"| KeepExisting["Return existing messages"]
    Empty -->|"No"| Coverage["Compute sequence and timestamp coverage"]
    Coverage --> Trailing["Resolve partial trailing assistant"]
    Trailing --> Window["Locate fetched history window"]
    Window --> Twins["Match rows by IDs, request keys, or content"]
    Twins --> Dedup["Keep uncovered realtime rows"]
    Dedup --> Receipts["Remove persisted ticket receipts from live copies"]
    Receipts --> Result["Return chronological merged thread"]
```

### Freshness and Sequence Coverage

The preferred signal is the relationship between persisted and consumed stream sequences. A synthetic row whose own content sequence has been reached by persisted history is safe to drop. A row whose turn is not covered must remain because the client may not receive a replay capable of restoring it.

When any history row has a per-row sequence, the implementation uses the maximum sequence for the synthetic row’s role. This prevents a later row or a different role from incorrectly covering an earlier assistant turn. If row-level stamps are absent, the global history watermark is used where available. If sequence coverage is unavailable, `historyFetchedAt` and the row timestamp provide the fallback.

Regular `user-` request echoes require special handling because their persisted rows do not carry a sequence stamp. They are matched by author-scoped content and occurrence position, with sequence and trailing-row checks distinguishing a new repeated message from an already persisted echo. `direct-` and `system-` rows are treated differently because their persisted forms carry sequence information.

### Trailing Assistant and Tool Turns

Persistence is asynchronous per chunk. A history snapshot can therefore contain only an approval request or an early subset of a tool turn while realtime state contains reasoning, text, and later tool states.

The merge resolves this by:

- Matching approval batches and tool turns through request keys.
- Preferring the active streaming twin.
- Preferring a twin with more visible body parts.
- Using a higher consumed stream sequence as a tie-breaker.
- Falling back to equal trailing assistant answer text when sequence stamps lag behind replay.

This avoids rendering both a partial persisted assistant and its richer live counterpart, and avoids replacing a completed or still-growing tool sequence with stale history.

## Pagination and Refetch Helpers

### `flattenMessagePagesChronological`

This helper converts pages ordered newest-first, with messages within each page also newest-first, into one chronological array. It reverses the page order and each page’s message order. An undefined page list produces an empty array.

It is the normal adapter between cursor-pagination data and the `processedHistory` input expected by the merge.

### `computeHistoryPrepend`

`computeHistoryPrepend` handles an older page loaded through pagination. It returns [`HistoryPrependResult`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/history-merge.ts), or `null` when there is no change to apply.

Its behavior is:

1. Find the first processed-history ID already present in the existing thread.
2. Treat rows before that point as candidates for insertion.
3. Exclude persisted twins of client-minted rows that are still displayed above the boundary.
4. Match user rows by author-scoped content and assistant rows by request keys or persisted-text extension of a live prefix.
5. Compare the shared boundary row after removing transient stream state from text and reasoning parts.
6. Return new rows plus an optional boundary update when the persisted row has richer or changed content.

This lets the host prepend older history without disturbing visible rows or introducing a second copy of a live turn.

### `refetchedFirstPageThread`

`refetchedFirstPageThread` detects a first-page refetch that still covers the visible boundary. It returns the rows above that page followed by the page after its first row, or `null` when the existing thread cannot safely be preserved.

The preservation rule is deliberately structural: the page’s second row must be the existing boundary, and the page’s first row must be immediately before it in the current thread. The rows above the boundary must not contain client-minted IDs. This avoids relying on clocks when a page cuts through an assistant turn.

### `rowsDrawnDuringRead`

`rowsDrawnDuringRead` captures client-minted rows created while a first-page read was in progress. Since the page may replace the thread and the realtime tail may not replay those rows, the helper returns rows that the page does not contain:

- Sequence-stamped rows survive when their sequence is newer than `pageMaxSeq`.
- Unstamped rows survive when their text is not represented by a newly read row with the same role.
- Rows that existed at read start, are persisted, or are already in the page are excluded.

## Supporting UI Exports in the Source Artifact

The module tree also associates several UI exports from the same frontend-core artifact with this utility grouping. They are not part of the history reconciliation algorithm, but they are available to hosts that consume the artifact:

- `ImageUploaderProps` describes a controlled image dropzone contract, including validation, loading, preview, replacement, removal, and authenticated image resolution.
- `IncidentFeed`, `IncidentFeedItem`, `IncidentFeedProps`, `IncidentStatusLine`, and `IncidentStatusLineProps` provide an incident status feed with working, fixed, waiting, and approved states.
- `InfoCardRow` provides a responsive lead-and-two-stat presentation with loading-scope skeleton behavior.

Their implementations are in the verified source files [`image-uploader.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/image-uploader.tsx), [`incident-feed.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/incident-feed.tsx), and [`info-card-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/info-card-row.tsx).

## Host Integration Guidance

A host integrating this module should:

1. Process all fetched pages into chronological rows before calling the merge.
2. Pass raw history IDs when processing can merge, rename, or otherwise transform IDs.
3. Track the active stream ID from server-side stream state and clear it when streaming ends. A stale `streamingMessageId` is permanently protected from normal dropping.
4. Prefer passing both persisted and realtime sequence watermarks.
5. Preserve the returned array as the store’s chronological source of truth.
6. Use `computeHistoryPrepend` for older pages instead of concatenating pages directly.
7. Use `rowsDrawnDuringRead` when a first-page read can replace a thread while realtime chunks continue arriving.
8. Treat `null` from a pagination helper as “no store write required.”

## Failure Modes Prevented

| Failure mode | Protection |
| --- | --- |
| Duplicate persisted and synthetic assistant turns | Sequence coverage, request-key matching, trailing-text fallback, and ID checks. |
| Lost messages during persistence lag | Empty-snapshot protection and uncovered-synthetic retention. |
| A later role’s sequence covering an earlier assistant | Per-role history sequence maxima. |
| Repeated user prompts disappearing | Author-scoped occurrence matching plus sequence and trailing-row checks. |
| Partial tool or approval state replacing richer live state | Trailing-turn pinning and body-size comparison. |
| Older pages appearing after newer replies | Explicit fetched-window boundary handling. |
| Rows created during a refetch disappearing | `rowsDrawnDuringRead` sequence or content checks. |
| Ticket lifecycle cards rendered twice | Removal of ticket-event parts already represented in persisted history. |

## Dependency and Ownership Boundary

History Merge Utils depends on chat-protocol message definitions for message roles, parts, text extraction, tool detection, approval-batch identity, and OpenFrame attachment content keys. It does not own transport subscriptions, persistence, React Query wiring, or host-store mutation.

```mermaid
flowchart LR
    Protocol["Chat protocol types and part helpers"] --> HistoryMerge["History Merge Utils"]
    HistoryMerge --> Mingo["Mingo host"]
    HistoryMerge --> Tickets["Ticket chat host"]
    HistoryMerge --> Embedded["OpenFrame chat host"]
    HistoryMerge -.-> Transport["Realtime transport owned by host"]
    HistoryMerge -.-> Persistence["History fetch owned by host"]
```

The consuming frontend application receives this functionality through the pinned `@flamingo-stack/openframe-frontend-core` package supplied by the OpenFrame OSS Library. The utility therefore establishes a shared reconciliation contract across hosts rather than implementing a host-specific chat flow.

## Source Reference

All algorithm descriptions in this document are based on the provided implementation at the OpenFrame OSS Library commit [`cd31c6ba7e8df90494b24b217e489cac942e3e3d`](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d).

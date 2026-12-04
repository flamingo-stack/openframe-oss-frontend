# History Merge

The History Merge module reconciles two representations of a chat dialog: persisted history fetched from the backend and messages accumulated locally from realtime streaming. It is a pure utility in the `@flamingo-stack/openframe-frontend-core` artifact, used by hosts that need to refetch or paginate chat history without duplicating turns, losing messages, or disrupting a stream that is still in progress.

The implementation is provided by the [History Merge source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/history-merge.ts) in OpenFrame OSS Library. This frontend consumes that library through its pinned package dependency.

## Purpose And Scope

History Merge owns the reconciliation algorithm, not the surrounding data-fetching lifecycle. The host application remains responsible for:

- Fetching and processing GraphQL history pages.
- Tracking the realtime messages currently held in its store.
- Supplying the history fetch timestamp and, when available, stream sequence watermarks.
- Deciding when to write the returned messages back to a store.
- Ensuring that `streamingMessageId` identifies an actually active stream rather than a stale entry.

The module provides two complementary operations:

1. `mergeHistoryWithRealtime` performs a full reconciliation of a fetched history window with the current chronological message list.
2. `computeHistoryPrepend` applies an older pagination page while preserving the messages already visible on screen.

It also provides `flattenMessagePagesChronological` for converting descending pages into chronological order and `maxPersistedStreamSeq` for deriving a history sequence watermark.

## Architectural Role

The module sits between history processing, realtime chunk reduction, and the host store. Persisted rows may use backend identifiers, while realtime reducers may mint temporary identifiers or adopt persisted identifiers during replay. History Merge compares both identity and content so that the visible conversation remains stable across refetches, reconnects, and partial persistence.

```mermaid
flowchart LR
    Fetch["Fetched history pages"] --> Flatten["Chronological page flattening"]
    Flatten --> Process["Processed history messages"]
    Stream["Realtime chunks"] --> Reduce["Realtime message reducer"]
    Reduce --> Existing["Existing host messages"]
    Process --> Merge["History Merge"]
    Existing --> Merge
    Watermarks["Fetch time and stream watermarks"] --> Merge
    Merge --> Store["Chronological host store"]
    Store --> Chat["Chat rendering"]
```

### Library And Application Boundary

History Merge is library code assembled into the frontend application at runtime. The application supplies chat messages and lifecycle state; the library supplies deterministic reconciliation rules. No network request, store mutation, subscription, or React-specific behavior occurs in this module.

```mermaid
flowchart TD
    App["Host application"] --> Input["HistoryMergeInput"]
    Input --> Core["History Merge utility"]
    Core --> Output["ChatMessage list"]
    Output --> App
    Protocol["Chat protocol types and helpers"] --> Core
    Attachments["OpenFrame attachment key helper"] --> Core
```

## Core Data Model

The algorithm operates on `ChatMessage` values and their `ChatPart` arrays from the chat protocol. Several message properties are significant:

- `id` identifies the currently held row. Persisted rows generally use backend identifiers; realtime processors may mint identifiers such as `assistant-`, `stream-`, `user-`, `direct-`, or `system-`.
- `role` distinguishes the message stream, including assistant and user rows.
- `parts` contains text, reasoning, tool, approval, ticket-event, source, attachment, and other protocol parts.
- `metadata.createdAt` supplies the wall-clock fallback used when stream sequence data is unavailable.
- `metadata.streamSeq` identifies the highest content sequence represented by a processed row when sequence stamping is available.
- `metadata.author.authorType` participates in user-message identity so a technician or system row is not confused with the host user's own message.

### Synthetic And Persisted Rows

The module treats the following identifiers as client-minted realtime rows:

- `assistant-`
- `stream-`
- `user-`
- `direct-`
- `system-`
- `optimistic-` for a host-minted send-in-flight row

`welcome-` is intentionally not classified as persisted or synthetic for normal coverage decisions because a welcome bubble is not persisted and must remain visible. The implementation exports `SYNTHETIC_REALTIME_ID_PREFIXES` as the shared prefix contract for chunk-minting sites.

## Public API

### `flattenMessagePagesChronological`

```typescript
flattenMessagePagesChronological<T>(
  pages: readonly { messages: readonly T[] }[] | undefined,
): T[]
```

This function expects pages ordered newest first, with each page also ordered newest first. It reverses both dimensions and returns one chronological array. An undefined page collection produces an empty array.

This normalization is important because the merge algorithm assumes that `processedHistory` is chronological and that the final element is the newest fetched row.

### `maxPersistedStreamSeq`

```typescript
maxPersistedStreamSeq(
  pages:
    | readonly {
        messages: readonly { lastChunkStreamSeq?: number | null }[];
      }[]
    | undefined,
): number
```

The function returns the maximum `lastChunkStreamSeq` found in raw history pages, or `0` when no usable sequence is present. Hosts can use this value both as `HistoryMergeInput.historyMaxStreamSeq` and as the starting point for a JetStream replay offset.

A value of `0` means that no positive persisted sequence was observed; it is not a message count.

### `HistoryMergeInput`

| Field | Type | Purpose |
| --- | --- | --- |
| `processedHistory` | `ChatMessage[]` | All fetched and processed history rows in chronological order. |
| `rawHistoryIds` | `ReadonlySet<string>` | Optional raw backend identifiers when processing may rename or merge row identifiers. |
| `existingMessages` | `ChatMessage[]` | Current chronological store contents, including realtime and prior merge results. |
| `streamingMessageId` | `string \| null` | Active streaming synthetic identifier that must not be dropped. |
| `historyFetchedAt` | `number` | Fetch timestamp in epoch milliseconds for freshness fallback and window boundaries. |
| `historyMaxStreamSeq` | `number` | Optional maximum persisted stream sequence from raw history. Defaults to `0`. |
| `realtimeSeenStreamSeq` | `number` | Optional highest sequence consumed by this client. Defaults to `0`. |

### `mergeHistoryWithRealtime`

```typescript
mergeHistoryWithRealtime(input: HistoryMergeInput): ChatMessage[]
```

The result is chronological. It contains older messages retained from the existing store, the processed history window, and eligible realtime messages that are newer than or outside the fetched window.

An empty `processedHistory` snapshot returns `existingMessages` unchanged. This protects a live conversation from a temporary empty or lagging persistence response.

### `HistoryPrependResult`

```typescript
type HistoryPrependResult = {
  newMessages: ChatMessage[];
  boundaryMessageId?: string;
  boundaryUpdates?: { parts: ChatPart[] };
};
```

`computeHistoryPrepend` returns `null` when an older page contributes nothing new and does not change the known boundary row. Otherwise:

- `newMessages` contains rows to insert before the current list.
- `boundaryMessageId` identifies an existing boundary row whose content changed.
- `boundaryUpdates.parts` contains the refreshed parts for that boundary row.

## Full Merge Algorithm

`mergeHistoryWithRealtime` follows a staged process. The stages are designed to preserve chronology while allowing persisted and realtime copies to have different identifiers.

```mermaid
flowchart TD
    Start["Receive merge input"] --> Empty{{"History empty?"}}
    Empty -->|"Yes"| ReturnExisting["Return existing messages"]
    Empty -->|"No"| Watermark["Compute sequence coverage and role maxima"]
    Watermark --> Trailing["Resolve partial trailing assistant"]
    Trailing --> Window["Locate fetched history window"]
    Window --> Classify["Classify existing rows"]
    Classify --> Ticket["Remove persisted ticket-event parts"]
    Ticket --> Assemble["Older rows, history rows, realtime rows"]
    Assemble --> Result["Return chronological result"]
```

### Empty Snapshot Protection

When `processedHistory` is empty, the function returns the current store as-is. A newly created dialog, delayed persistence, or transient query state must not cause completed realtime messages to disappear simply because the latest snapshot contains no rows.

### Sequence Coverage

When both `historyMaxStreamSeq` and `realtimeSeenStreamSeq` are positive, the function can determine whether persisted history has caught up with consumed realtime data. If persisted history reaches the realtime watermark, synthetic rows are generally represented by history and may be removed. If it has not, synthetics are retained because the snapshot is provably behind.

The implementation improves this global signal with per-message and per-role checks:

- Processed history rows may carry `metadata.streamSeq` derived from persisted `lastChunkStreamSeq`.
- A synthetic row is covered only when a persisted row of the same role reaches its sequence.
- If no history row has a sequence stamp, the legacy global watermark behavior is retained.
- If no positive persisted watermark exists, a sequence-stamped synthetic is kept because the snapshot has no evidence of reaching that turn.

This prevents an unrelated later user row from causing an assistant turn that is not in the snapshot to be discarded.

### Freshness Fallback

For transports without usable sequence data, the algorithm falls back to `metadata.createdAt` compared with `historyFetchedAt`. A synthetic created after the fetch cannot have been represented in that snapshot and is retained.

This fallback is intentionally weaker than sequence coverage. A replay can mint a fresh synthetic for an old turn, so hosts that track stream sequences should pass them whenever possible.

### Fetched Window Boundary

History queries use a fixed number of newest-first pages. As a thread grows, a refetch may contain only the newest portion of the conversation. The algorithm therefore identifies the fetched window and keeps older existing rows in front of it.

The boundary is determined from the message shape and known identifiers rather than from timestamps alone:

- If an existing row matches a fetched row, the first match marks the window.
- Rows before that boundary remain older rows.
- A client-minted row before the boundary that shares a request key with a window row is treated as a copy and can be reconciled into the window.
- When no window identifier is present, persisted rows older than the fetch are retained as older rows when there is enough store context to establish the gap.
- Rows newer than the window are not moved to the front merely because their local clock is unusual.

This protects against refreshes that otherwise reorder a conversation or revert it to an earlier visible state.

### Identity And Twin Detection

The module uses progressively stronger signals to recognize two copies of the same turn:

1. Shared backend request identifiers from tool calls, approvals, approval batches, and escalation offers.
2. Exact user content, including attachment content keys and author kind.
3. Assistant answer text where one copy is a prefix of the other, which accommodates streaming text or partially persisted rows.

Empty signals do not prove a match. A tool-free assistant with no text, or a user row without text or files, must not be removed merely because another row failed to match it.

### Trailing Assistant Reconciliation

Persistence is asynchronous and may expose only part of the newest assistant turn. The algorithm handles two related cases:

- For an approval batch, it compares the persisted trailing assistant with an existing assistant carrying the same batch identifier. The live streaming or richer copy is pinned while the partial history row is removed; otherwise the persisted copy wins.
- For ordinary tool turns, it compares the trailing persisted assistant with same-id or shared-request-key copies. A copy with more visible parts, a higher consumed sequence, or the active streaming identifier is pinned until history catches up.

The operation is self-healing: once persistence reaches the same or greater content, the history copy is allowed to replace the richer temporary copy.

A final trailing assistant text comparison removes a replayed synthetic when its rendered answer is exactly the same as the persisted trailing answer, even if asynchronous sequence stamping briefly reports an older sequence.

### User And Optimistic Message Handling

User requests have a special case because backend user rows may not carry `lastChunkStreamSeq`. Their synthetic `user-` echoes are paired positionally against persisted user content rather than covered by sequence alone.

Repeated prompts are protected:

- An older identical prompt can match an earlier occurrence.
- A newer repeated prompt is retained when the history watermark has not reached its own sequence.
- A trailing persisted user row with the same content confirms that the newest occurrence is represented and allows the synthetic echo to be removed.
- In legacy mode, positional content matching is used.

`optimistic-` rows use content deduplication only when they predate the snapshot. A newly sent repeated prompt must not disappear because an older history row has the same text.

### Ticket Event Reconciliation

Ticket lifecycle receipts arrive as standalone `data-ticket-event` parts. A realtime bubble can contain several receipts while history contains only the older subset. The merge removes ticket-event parts already represented by persisted receipt identifiers, but preserves the live streaming row even if all currently visible parts overlap.

If removing persisted parts leaves a non-streaming row empty, the row is removed. If it is the active streaming row, the row remains so future chunks still have a destination.

## Pagination Merge

`computeHistoryPrepend` is intended for an older page loaded through a pagination operation. It does not perform the full freshness analysis used by `mergeHistoryWithRealtime`.

```mermaid
flowchart LR
    Older["Older processed page"] --> Boundary["Find first existing id"]
    Current["Current chronological messages"] --> Boundary
    Boundary --> Compare["Compare live rows above boundary"]
    Compare --> Prefix["Exclude persisted twins"]
    Prefix --> Update["Prepare prepend and boundary update"]
    Update --> Store["Host prepends without replacing screen"]
```

The function:

1. Finds the first processed row already present in the existing list.
2. Treats rows before that match as candidates for insertion.
3. Detects client-minted rows still visible above the boundary and excludes their persisted twins from the prepend.
4. Pairs repeated user content positionally and assistant text in the cut-short direction, where the live assistant is a prefix of the persisted assistant.
5. Compares the boundary parts after removing transient text and reasoning state fields.
6. Returns a boundary update when persisted content has changed without changing the row identifier.

This lets the host add older history without duplicating a live turn or disturbing the current scroll region.

## Data Flow Scenarios

### Refetch During Active Streaming

```mermaid
sequenceDiagram
    participant Host as Host store
    participant Stream as Realtime reducer
    participant Query as History query
    participant Merge as History Merge
    Stream->>Host: Append synthetic chunks
    Query->>Host: Deliver processed history snapshot
    Host->>Merge: Pass history, existing rows, and active stream id
    Merge->>Merge: Pin active or richer trailing twin
    Merge->>Host: Return history plus live tail
    Stream->>Host: Append later chunks to the same stream row
```

### Persistence Catches Up

```mermaid
sequenceDiagram
    participant Query as History query
    participant Merge as History Merge
    participant Store as Host store
    Query->>Merge: Provide history with matching sequence watermark
    Merge->>Merge: Mark covered synthetics as persisted
    Merge->>Store: Return persisted rows without duplicate twins
    Store->>Store: Keep chronological order
```

### Older Page Fetch

```mermaid
sequenceDiagram
    participant Host as Host store
    participant Query as Older page query
    participant Prepend as History prepend
    Query->>Prepend: Provide older processed page
    Host->>Prepend: Provide current chronological rows
    Prepend->>Prepend: Find boundary and match visible live twins
    Prepend->>Host: Return new rows and optional boundary update
    Host->>Host: Prepend older rows
```

## Invariants And Guarantees

The implementation is designed around these invariants:

- A fetched history row and its realtime twin render once.
- A message not represented by the fetched snapshot is not dropped merely because another row has a later sequence.
- The active streaming row is never removed by normal synthetic coverage logic.
- An empty history snapshot does not erase the realtime source of truth.
- Older rows remain before the fetched newest window.
- A richer live trailing assistant remains visible until persisted history catches up.
- Ticket receipts already represented by history are not rendered twice.
- Repeated user text does not by itself prove that two sends are the same occurrence.
- The returned list remains chronological.

## Integration Guidance

Hosts integrating the module should:

1. Process all fetched pages into chronological `ChatMessage` rows before calling `mergeHistoryWithRealtime`.
2. Pass `rawHistoryIds` when processed rows can be merged or renamed.
3. Pass the active stream identifier only while the server-side stream is genuinely active.
4. Prefer `historyMaxStreamSeq` and `realtimeSeenStreamSeq` over wall-clock freshness.
5. Keep `existingMessages` chronological across all write paths.
6. Use `computeHistoryPrepend` for older-page pagination and reserve the full merge for refetch or reconciliation.
7. Preserve the returned message identifiers and parts when writing back to the host store.
8. Avoid implementing a second host-specific deduplication layer unless it follows the same identity and freshness semantics.

### Common Integration Failure Modes

| Symptom | Likely cause | Corrective action |
| --- | --- | --- |
| The current conversation disappears after refresh | Empty or stale history replaced the realtime store | Return or preserve the existing messages when the snapshot is empty; pass freshness signals. |
| An assistant appears twice after reconnect | Replay synthetic and persisted twin were merged without sequence or content identity | Supply stream sequence fields and retain the shared merge path. |
| A just-sent repeated prompt disappears | Content was treated as globally unique | Preserve occurrence ordering and pass the send's sequence when available. |
| A live tool turn regresses to fewer tools | Partial trailing history replaced a richer adopted row | Keep the active or richer same-turn row pinned until persistence catches up. |
| Older messages appear after the newest reply | The host appended a fetched page without a window boundary | Use chronological flattening and the full merge or prepend operation. |
| A ticket status card appears twice | Persisted receipt parts were not removed from the realtime bubble | Use the ticket-event reconciliation returned by the full merge. |
| A completed stream is never replaced by history | A stale `streamingMessageId` was supplied | Gate the identifier on actual server-side stream state. |

## Testing Focus

Tests for hosts or future changes should cover:

- Undefined pages and descending page order.
- Empty history snapshots with completed realtime messages.
- Exact sequence coverage, stale history watermarks, and per-role sequence coverage.
- Legacy history with no sequence stamps.
- Refetches whose fixed page window no longer includes older messages.
- Replayed assistant synthetics with different ids but shared tool or approval keys.
- Partial approval and tool persistence.
- Repeated user prompts and optimistic sends.
- Direct and system rows that replay through persisted history.
- Ticket-event subsets and an active streaming row with all parts temporarily removed.
- Pagination where the boundary content changes.
- Pagination where persisted twins of visible client-minted rows must be excluded.

## Related Source Components

The module relies on chat protocol helpers for approval-batch identification, part classification, text extraction, and attachment-aware user content keys. It is designed to complement the historical-message processing and realtime chat reducers supplied by the same frontend-core library. Those components are intentionally not duplicated here; this document focuses on the reconciliation contract and its observable behavior.

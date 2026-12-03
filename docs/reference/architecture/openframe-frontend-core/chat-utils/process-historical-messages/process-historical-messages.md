# Process Historical Messages

The Process Historical Messages module reconstructs a rendered chat thread from persisted Mingo `HistoricalMessage` rows. It is part of the `@flamingo-stack/openframe-frontend-core` artifact and is executed by applications in the OpenFrame OSS Frontend repository. Its primary entry point, `processHistoricalMessages`, converts server history into the same `ChatMessage` model used by the live streaming path.

The module does not independently render text, decode every protocol detail, or fetch history. Instead, it supplies the historical envelope around the shared chat protocol: turn grouping, author identity, timestamps, attachments, email metadata, system notices, model metadata, stream sequence numbers, and persisted approval or escalation state.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library:

- Source file: [`process-historical-messages.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/process-historical-messages.ts)
- Published artifact: `@flamingo-stack/openframe-frontend-core`
- Consuming application: OpenFrame OSS Frontend
- Core exports: `ProcessHistoricalMessagesResult` and `processHistoricalMessages`

The module belongs to the chat utility layer. It coordinates the historical-message types with the chat protocol decoder, chunk reducer, attachment helpers, and persisted approval and escalation state.

## Responsibilities

`processHistoricalMessages` performs the following work:

1. Filters rows by `chatType` when a `chatTypeFilter` is supplied.
2. Separates user, email, system, ticket-file, and assistant-owned rows.
3. Groups consecutive assistant-owned rows into one assistant turn.
4. Decodes persisted message parts into `UiChunk` values with `createMingoDecoder`.
5. Replays decoded chunks through `applyChunkToMessages`, matching live-stream behavior.
6. Reconciles persisted rows with approval and escalation state supplied by the caller.
7. Preserves author, avatar, model, provider, timestamp, attachment, context, and stream-sequence metadata.
8. Removes assistant messages that contain only source parts and therefore have no visible answer.
9. Returns the reconstructed thread as `ChatMessage[]`.

The result is deliberately small and stable:

```typescript
interface ProcessHistoricalMessagesResult {
  messages: ChatMessage[];
}
```

## Architecture Overview

The historical processor is an adapter between persisted server rows and the shared live-chat protocol. The decoder gives each persisted part the same semantic interpretation as a live chunk. The reducer then applies those chunks to the accumulated message list.

```mermaid
flowchart LR
    Rows["HistoricalMessage rows"] --> Filter["Chat type filter"]
    Filter --> Classify["Row classification"]
    Classify --> Users["User and email rows"]
    Classify --> System["System and ticket-file rows"]
    Classify --> Turns["Assistant turn rows"]
    Turns --> Decoder["Mingo decoder"]
    Decoder --> Chunks["UiChunk values"]
    Chunks --> Reducer["Chunk message reducer"]
    Reducer --> Result["ChatMessage thread"]
    Users --> Result
    System --> Result
    State["Approval and escalation state"] --> Turns
```

### Protocol Components

The implementation uses these collaborating protocol components:

| Component | Role in Historical Processing |
| --- | --- |
| `createMingoDecoder` | Interprets persisted `MessageData` entries and produces protocol chunks. |
| `createWireState` | Tracks the message identity and text offsets needed while replaying chunks. |
| `applyChunkToMessages` | Applies chunks to the accumulated `ChatMessage[]`, using the same mechanics as live updates. |
| `isSourcePart` | Identifies assistant messages that contain only citations or source parts. |
| `openFrameMessageAttachmentsOf` | Converts persisted message attachments into chat attachment data. |
| `openFrameTicketFilesReceiptOf` | Extracts a ticket-file receipt from a persisted entry. |
| `openFrameTicketFilesText` | Produces the visible text for a ticket-file receipt. |
| `isAnsweredStatus` and `resolutionChunks` | Replace or suppress approval output when an external status is authoritative. |
| `knownApprovalAnswer` | Applies a known approval result even when its result row is outside the fetched history page. |

## Processing Pipeline

The function processes rows in their supplied order. It maintains an active assistant turn and flushes that turn whenever a user-owned or standalone system row establishes a boundary.

```mermaid
flowchart TD
    Start["Read next historical row"] --> Filter["Does chat type match?"]
    Filter -->|"No"| Next["Continue to next row"]
    Filter -->|"Yes"| SystemCheck{{"System entry?"}}
    SystemCheck -->|"Yes"| FlushSystem["Flush assistant turn"]
    FlushSystem --> AddSystem["Append system message"]
    AddSystem --> Next
    SystemCheck -->|"No"| FilesCheck{{"Ticket files entry?"}}
    FilesCheck -->|"Yes"| Receipt["Build ticket-file receipt"]
    Receipt --> Next
    FilesCheck -->|"No"| UserCheck{{"User, admin, or email owner?"}}
    UserCheck -->|"Yes"| UserMessage["Build user message"]
    UserMessage --> Next
    UserCheck -->|"No"| Assistant["Open or extend assistant turn"]
    Assistant --> Decode["Decode each persisted part"]
    Decode --> Apply["Apply non-boundary chunks"]
    Apply --> Next
    Next --> Boundary{{"End of input or next row is user-owned?"}}
    Boundary -->|"Yes"| Flush["Flush active turn"]
    Boundary -->|"No"| Start
    Flush --> Done["Return messages"]
```

## Row Classification

### User, Admin, And Email Rows

A row is treated as user-originated when its owner type is `CLIENT`, `ADMIN`, or `EMAIL`. Such a row ends the current assistant turn before its own messages are appended.

The author mapping is:

- `ADMIN` becomes a chat author of type `admin`.
- `CLIENT` and `EMAIL` become a chat author of type `user`.
- Admin display names are composed from first and last name, with `Admin` as the fallback.
- Email display names use the sender's name, then address, then `Email`.
- Other user rows fall back to `You`.
- A user image URL is copied to the author avatar when present.

Text parts become user text messages. If an email or file attachment exists without a text part, the function creates an empty text body so that the message still has a visible conversational identity. File attachments are attached only to the final body generated from the row, preventing duplicate attachment displays when one row contains multiple text parts.

### Email Envelope

An `EMAIL` part is represented as a `data-email` chat part. The envelope preserves:

- Inbound or outbound direction, defaulting to inbound for unknown values
- Sender, recipients, and carbon-copy recipients
- Subject
- Quoted text when it is not blank
- Delivery state and failure reason
- The automatic-delivery flag

Invalid or incomplete address entries are omitted. The body remains a text part when text is available, so email metadata and readable content can coexist in one chat message.

### System Rows

A row containing a `SYSTEM` entry first flushes any active assistant turn. Each non-empty system text entry is appended as a standalone system message. Its metadata includes the normalized creation time, a system author, and the row's persisted stream sequence when available.

System rows are intentionally not sent through the Mingo decoder. Their purpose is to display a persisted notice rather than to reconstruct an assistant response.

### Ticket-File Receipts

A row containing `TICKET_FILES_ADDED` is handled as a standalone system event. The processor extracts receipts from the entries and emits one system message per valid receipt. Rows that contain the marker but no readable receipt are skipped, which supports history queries that omit attachment fields.

The receipt is stored in `metadata.openframeTicketFiles`, while the user-facing summary is generated by `openFrameTicketFilesText`.

### Assistant Rows

All remaining rows are treated as assistant-turn material. Consecutive rows are accumulated into one provisional assistant message. The first row establishes the message identity; each subsequent row updates the turn's last-row identity and may contribute model, provider, or sequence metadata.

The decoder processes each entry and returns chunks. Boundary chunks (`start`, `finish`, and `abort`) are ignored because row order, user messages, and the final flush determine historical turn boundaries. Other chunks are replayed through `applyChunkToMessages`.

## Turn Grouping And Stable Identity

A turn starts when the first assistant-owned row is encountered. The initial message uses that row's ID while chunks are applied. When the turn is flushed, its ID is replaced with the last persisted row ID. This makes the React key stable across history-page boundaries and reflects the complete persisted turn rather than only its first row.

A turn is flushed when:

- A system row is encountered
- A ticket-file receipt row is encountered
- A user, admin, or email row is encountered
- The current row is the final row in the input
- The final cleanup call runs after iteration

If a turn's parts are all source parts, the provisional message is removed instead of displaying an empty assistant response.

```mermaid
sequenceDiagram
    participant History as Historical rows
    participant Processor as Historical processor
    participant Decoder as Mingo decoder
    participant Reducer as Chunk reducer
    History->>Processor: Assistant row A
    Processor->>Decoder: Decode persisted parts
    Decoder-->>Processor: UiChunk values
    Processor->>Reducer: Apply chunks to turn A
    History->>Processor: Assistant row B
    Processor->>Decoder: Decode persisted parts
    Decoder-->>Processor: UiChunk values
    Processor->>Reducer: Extend same assistant turn
    History->>Processor: User row
    Processor->>Reducer: Flush and finalize turn
    Processor-->>History: Reconstructed ChatMessage list
```

## Metadata Normalization

### Timestamps

`isoOf` parses each persisted `createdAt` value. Valid dates are emitted as ISO strings in UTC. Invalid dates are retained unchanged rather than discarded, allowing callers to diagnose malformed server data without losing the message.

### Model And Provider

When an assistant row identifies a model and provider, the active assistant message receives:

- `model`: the persisted model identifier
- `modelLabel`: `modelName` when present, otherwise the model identifier
- `provider`: the provider name

Later rows can enrich the same turn. The metadata is applied only to the active turn, not to previously finalized messages.

### Stream Sequence

A row-level `lastChunkStreamSeq` is copied to message metadata as `streamSeq`. For an assistant turn, the largest sequence observed is retained. For a `TICKET_EVENT`, the row sequence is passed to the decoder only when the row contains exactly one entry. This restriction prevents a bundled row's final sequence from being incorrectly assigned to every event in that row.

## Approval And Escalation Reconciliation

Persisted history and current state can arrive on different pages or through different APIs. The processor therefore accepts two optional maps:

- `approvalStatuses`, keyed by approval or tool-call ID
- `escalationOfferStates`, keyed by escalation-offer ID

For answered approval responses, the external approval status overrides the status encoded in the historical row. The response name from the chunk is retained when available, and `resolutionChunks` supplies the canonical resolved representation.

Denied tool output is suppressed when an authoritative answered approval status exists. Pending escalation offers are replaced with the known external state when one is available.

After processing each entry, an approval request is checked against `knownApprovalAnswer`. If a matching answer is known but its persisted result row was not included in the fetched page, the processor synthesizes the resolution immediately. This keeps a paginated or partially loaded history consistent with current approval state.

## Configuration

The optional `MessageProcessingOptions` object controls presentation and reconciliation:

| Option | Purpose | Default |
| --- | --- | --- |
| `assistantName` | Display name for assistant messages | `Fae` |
| `assistantType` | Author type and assistant identity | `fae` |
| `assistantAvatar` | Avatar value for assistant messages | Not set |
| `chatTypeFilter` | Restricts processing to matching historical rows | No filter |
| `approvalStatuses` | Current approval status map | Empty object |
| `escalationOfferStates` | Current escalation state map | Empty object |

These options affect historical reconstruction only. They do not mutate the supplied rows or perform network requests.

## Data Flow Summary

```mermaid
flowchart LR
    Persisted["Persisted GraphQL history"] --> Parts["MessageData parts"]
    Parts --> UserPath["Author and envelope path"]
    Parts --> SystemPath["System notice path"]
    Parts --> ProtocolPath["Decoder path"]
    ProtocolPath --> Replay["Protocol replay"]
    Approval["Current approval state"] --> Replay
    Escalation["Current escalation state"] --> Replay
    UserPath --> Messages["ChatMessage[]"]
    SystemPath --> Messages
    Replay --> Messages
```

## Operational Considerations

- Preserve row order when calling the function. Turn grouping and sequence handling depend on the order supplied by the history query.
- Provide the same approval and escalation maps used by the live or detail view when history may be paginated. Otherwise, a historical card can temporarily show an obsolete pending state.
- Do not treat a missing result as an error. A row can be intentionally skipped when it contains only metadata, unavailable ticket-file fields, or source-only assistant parts.
- Keep the decoder and reducer behavior aligned with the live chat path. Historical replay depends on their interpretation of `UiChunk` values.
- Treat relative avatar and attachment URLs as unresolved presentation data. The source notes that downstream hosting resolves relative image URLs.

## Summary

Process Historical Messages is the compatibility layer that makes persisted Mingo history look like a live chat transcript. It classifies server rows, reconstructs human and system messages directly, replays assistant content through the shared protocol, and reconciles delayed approval or escalation state. The resulting `ChatMessage[]` can be consumed by the normal chat rendering stack without requiring a separate historical rendering model.

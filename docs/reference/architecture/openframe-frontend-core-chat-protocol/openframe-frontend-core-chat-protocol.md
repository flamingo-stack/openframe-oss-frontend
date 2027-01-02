# Openframe Frontend Core Chat Protocol

The Openframe Frontend Core Chat Protocol module is the server-safe contract for transporting, decoding, accumulating, persisting, and rendering chat conversations. It is supplied by the pinned `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application as a shared boundary between chat backends, NATS or SSE transports, GraphQL history, attachment services, and UI components.

The module deliberately keeps protocol logic independent of React and browser APIs wherever possible. Its core data model is an ordered `ChatMessage.parts` array. The same message shape is used for live streams, persisted history, optimistic updates, tool calls, approvals, citations, record cards, playbooks, and OpenFrame attachments.

## Module Scope

The module provides five closely related capabilities:

- **Wire transport**: reads and writes AI SDK-compatible UI message streams using SSE frames and a `[DONE]` terminator.
- **Message decoding**: converts raw NATS, GraphQL, and history payloads into validated `UiChunk` values and `ChatMessage` values.
- **State accumulation**: applies chunks to message parts and message lists with copy-on-write semantics, idempotent redelivery handling, and cross-message resolution of tools and cards.
- **Chat contracts**: defines message parts, tool approval states, citations, record links, playbooks, progress rows, ticket events, and attachment view models.
- **Cross-repository safety helpers**: normalizes environment flags and IP bucket keys, validates untrusted wire values, and prevents unsafe links from becoming rendered destinations.

## Architecture Overview

```mermaid
flowchart LR
    Backend["Chat Backends"] -->|"NATS events"| Decoder["Mingo Decoder"]
    Backend -->|"GraphQL history"| History["GraphQL History Reader"]
    Backend -->|"SSE UI stream"| SseDecoder["UI Chunk Decoder"]
    Decoder --> Chunks["Validated UI Chunks"]
    History --> Chunks
    SseDecoder --> Chunks
    Chunks --> ListReducer["Message List Reducer"]
    ListReducer --> PartReducer["Part Accumulator"]
    PartReducer --> Messages["Chat Messages"]
    Messages --> Renderers["Chat UI Renderers"]
    Messages --> Storage["Stored Message Rows"]
    Storage --> History
    Composer["Composer and Attachment Host"] --> Commands["GraphQL Commands"]
    Commands --> Backend
```

The protocol has one central invariant: a transport-specific payload is normalized before it reaches UI state. A NATS message, a persisted GraphQL part, and an SSE chunk may originate from different backend paths, but they converge on the same part and message representations.

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Host as "Frontend Host"
    participant Api as "Chat API"
    participant Stream as "NATS or SSE Stream"
    participant Decode as "Protocol Decoder"
    participant Reduce as "Message Reducer"
    participant View as "Chat View"

    Host->>Api: Send message or command
    Api-->>Stream: Publish text, tool, data, and terminal events
    Stream->>Decode: Read raw payload
    Decode->>Decode: Validate and normalize fields
    Decode->>Reduce: Emit ordered UI chunks
    Reduce->>Reduce: Apply chunks copy-on-write
    Reduce-->>View: Updated ChatMessage list
    Api-->>Host: Persisted history page
    Host->>Decode: Decode history rows
    Decode-->>Reduce: Hydrate the same message model
```

## Core Message Model

`ChatMessage` has an `id`, a `role`, optional metadata, and ordered `parts`. The protocol does not maintain a parallel `content` field. Text, reasoning, sources, files, cards, tool calls, approvals, errors, playbook state, and ticket events all occupy the parts array.

### Message Roles and Metadata

The supported roles are `system`, `user`, and `assistant`. Metadata distinguishes transport and presentation concerns without changing the part model. Important metadata includes:

- Stream identity and routing: conversation ID, provider, model, model label, and routing complexity.
- Completion state: finish reason, aborted state, and interrupted approval state.
- Usage: input, output, context, cache, compaction, and application telemetry values.
- Progress: transient working stages attached to the message being built.
- Context: selected records, playbook command, and playbook run identity.
- OpenFrame presentation: sent attachments and ticket-file receipts.
- History ordering: stored sequence and creation timestamp.

`parseMessageMetadata` accepts only fields appropriate to either a stored row or a live stream. Unknown values are discarded rather than copied into the message.

### Part Families

The `ChatPart` union includes the following families:

| Family | Examples | Purpose |
| --- | --- | --- |
| Text | `text`, `reasoning` | Streaming answer text and model reasoning |
| Sources | `source-url`, `source-document` | Retrieved source definitions used by citations |
| Files | `file` | User-sent chat attachments represented by a view-proxy URL |
| Data | `data-record-cards`, `data-ask`, `data-suggestions` | Structured UI content emitted at a precise point in an answer |
| Operations | `dynamic-tool` | Tool input, approval, output, denial, and error states |
| Workflow | `data-playbook-inputs`, `data-playbook-steps` | Playbook forms and run progress |
| Support events | `data-escalation-offer`, `data-ticket-event`, `data-ticket-escalated` | Escalation and ticket lifecycle information |
| Safety and memory | `data-error`, `data-applied-rules`, `data-context-compaction` | Errors, applied Mingo memory, and context compaction |

The shared definitions are in [`chat-message.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/chat-message.ts).

## Streaming Protocol

The streaming layer follows the AI SDK UI message stream convention. Each SSE event contains one JSON chunk, and the stream ends with `data: [DONE]`. The response headers explicitly disable intermediary transformation and buffering.

```text
SSE event format:
data: {"type":"text-delta","id":"t1","delta":"Hello"}

data: [DONE]
```

`UiChunk` contains lifecycle chunks, text and reasoning chunks, source chunks, tool chunks, data parts, and transient chunks. Transient chunks are intentionally not persisted as message parts. They carry working progress, participant lines, token usage, and dialog-closed notifications to the host.

### Stream Reading

`createUiChunkDecoder` incrementally decodes UTF-8 bytes, tolerates CRLF and LF line endings, ignores comments and unsupported SSE fields, validates JSON chunks, and drops unknown or malformed chunks. If a connection ends without a terminal chunk or `[DONE]`, it closes open text and reasoning IDs and emits an interrupted finish chunk so partial output remains visible.

`drainChunks` owns the response reader lifecycle. It cancels a body that remains open after a terminal signal, rethrows caller aborts, converts unexpected read failures into an interrupted ending, and releases the reader lock exactly once.

### Stream Writing

`createUiMessageWriter` is the corresponding server-side writer. It:

1. Encodes chunks as SSE events.
2. Closes open text before a later data or tool part is written.
3. Tracks open text and reasoning IDs.
4. Applies every emitted chunk to an internal parts list.
5. Emits at most one terminal chunk and one `[DONE]` marker.
6. Supports piped continuation streams that omit their own start and finish frames while retaining metadata.

The writer and reader therefore use the same chunk vocabulary and the same accumulation rules.

## Decoding Backends

### Mingo and NATS Decoding

`createMingoDecoder` converts backend message kinds into `UiChunk` values. It maintains one decoder per dialog so it can preserve open text, reasoning, compaction, tool, and sequence state. A sequence at or below the highest sequence already consumed is treated as redelivery and produces no chunks.

The decoder handles:

- Message start and end.
- Text and thinking fragments.
- Sources and record cards.
- Tool execution and result events.
- Approval requests and approval results.
- Escalation offers and ticket events.
- Applied rules and session notes.
- Context compaction.
- Participant messages and ticket-file receipts.
- Token usage and dialog closure.
- Backend errors with either human-readable or JSON-encoded details.

`messageOfStoredRow` reads a persisted history row into the same `ChatMessage` shape. Invalid rows return `null`, and user rows containing only approval placeholders or auto-continuation directives are marked hidden.

### GraphQL History

`mingoMessagesQuery` builds the history document with optional selections for email envelopes, attachments, applied memory, approval rule scopes, and playbook commands. Optional fields are requested only when a host knows the backend supports them.

The query reads messages newest first, while `mingoMessagesPage` reverses each page into thread order. GraphQL aliases prevent fields with incompatible schemas from colliding under the same response key. `historicalMessageOfNode` restores aliased values to the names consumed by the decoder.

The same module also exposes commands for creating, sending, stopping, resolving approvals, changing dialog mode, renaming, archiving, unarchiving, and compacting dialogs. Mutation refusals are represented by `MingoUserError`, preserving machine-readable codes and attachment IDs.

## Chunk Accumulation

### Part-Level Accumulation

`applyChunk` is the one accumulator for a single message. It is server-safe and never mutates the original parts array. A chunk that makes no change returns the existing array reference, allowing memoized UI work to survive redelivery.

The accumulator applies these rules:

- Text deltas continue the active text part and track wire offsets for citations.
- Text-end rebases citation offsets and inserts unique source parts.
- Reasoning remains in arrival order and is closed when reasoning ends or the stream finishes.
- Source parts are inserted at the beginning of the body and deduplicated by normalized source ID.
- Data parts with an existing ID replace the existing part in place.
- Tool parts advance monotonically through input, approval, output, error, and denial states.
- Rejected approvals remain denied even if a later output-like event is redelivered.
- Tool call timing is written once when a call starts and once when it ends.
- Finish and abort chunks close streaming text and reasoning states.
- Error chunks preserve accumulated content and append a `data-error` part.

### Message-Level Accumulation

`applyChunkToMessages` is the one list rule. It determines whether a chunk belongs to the message currently being built or to an earlier message that holds the referenced part.

Resolution chunks search messages newest first:

- Approval responses match an approval ID, tool call ID, or approval batch ID.
- Tool input and output updates match the corresponding tool call.
- Applied rules match the assistant message ID or its stream sequence.
- Playbook steps, escalation offers, and ticket events match their part ID.

Chunks that do not resolve an existing part are applied to the current assistant message, creating a message when necessary. A tool entering a playbook run is stamped with the active run and step, and updates to a plan can force subsequent text into a new paragraph.

```mermaid
flowchart TD
    Incoming["Incoming UI Chunk"] --> Lifecycle{{"Lifecycle chunk?"}}
    Lifecycle -->|"Yes"| Current["Update current message"]
    Lifecycle -->|"No"| Resolve["Find referenced holder"]
    Resolve --> Found{{"Holder found?"}}
    Found -->|"Yes"| Holder["Apply to holding message"]
    Found -->|"No"| Current
    Current --> Copy["Copy-on-write message update"]
    Holder --> Copy
    Copy --> State["Updated ChatMessage list"]
```

## Tool Calls and Approvals

Tool parts use explicit states rather than separate approval and execution records:

1. `input-available` describes the proposed call.
2. `approval-requested` waits for a person or policy decision.
3. `approval-responded` records the answer and optional edited arguments.
4. `output-available` records successful execution.
5. `output-error` records an execution failure.
6. `output-denied` records refusal or cancellation.

`pendingApprovalPartsOf` identifies unresolved approval requests. `approvalResponsesOf` reads answered approvals from a message, deduplicating by proposal ID and returning the proposal, tool call, decision, reason, and edited arguments.

Approval batches are represented by an approval descriptor or tool metadata. `toolPartMatches` and `holdsToolPart` make batch-level results resolve every applicable tool part. `joinToolCall` merges an earlier approval card with a later stored result while retaining the original input, metadata, approval answer, and playbook association.

Policy reviews are normalized into an additive `policyReview` field. Unknown approval levels are dropped without discarding the rest of the review, and empty reviews are omitted.

## Citations and Sources

Citations are structured offsets on text parts, not text tokens. `applyChunk` rebases offsets when streamed text fragments are joined and discards ranges that fall outside the resulting text. Each cited source is also represented as a source part, deduplicated by normalized source ID.

`citationNumbers` assigns one-based numbers in reading order. `textWithCitationChips` creates a render-only markdown copy containing links such as `[1](#citation-1)`. It avoids inserting chips into code spans, code blocks, links, raw HTML blocks, table delimiters, list markers, and other markdown structures where an insertion could change meaning. `stripCitationChips` removes model-typed `[N]` citation markers from server-side text while preserving ordinary prose such as `array[1]`.

The stored message never contains render-only citation chips. Copying or exporting answer text uses `textOfParts`, which joins text parts with paragraph breaks where needed.

## Record Links and Cards

A record link is ordinary markdown with the `record://` scheme, for example:

```text
[Mac onboarding guide](record://onboarding_guide/mac-guide)
```

`record-link.ts` is the single parser and normalizer for record identities. It parses links from markdown AST nodes, so links inside code spans and code blocks are not treated as record links. It also:

- Encodes record IDs safely.
- Normalizes equivalent URI spellings.
- Distinguishes records from collection URIs.
- Extracts links in document order.
- Replaces or unlinks records the server did not authorize.
- Holds an unfinished streamed link until it can be checked as a whole.

Record cards are different from record-link chips. A card is a `data-record-cards` part emitted by the `show_records` tool at the point where the tool was called. A link is an annotation inside answer text. `recordCardsPart` normalizes and deduplicates card URIs but does not replace text links.

## Playbooks

Playbooks provide a shared command and workflow contract across chat hosts. A playbook can start from a chip, a slash command, a record, a search result, or an MCP action.

A request carries a playbook reference and optional form answers. If inputs are missing, the response contains a `data-playbook-inputs` part. Once the run starts, `data-playbook-steps` reports its ordered steps using states such as `todo`, `doing`, `waiting`, `done`, `explained`, `stopped`, and `failed`.

`playbook-run.ts` keeps one logical plan per run even when a run spans multiple assistant messages or history pages. It moves plan updates back to the original holder, folds tool calls into the plan, stamps calls with their run and step, and identifies whether the run is current or stopped.

Unsafe `openUrl` values are removed unless they are same-origin paths, HTTP or HTTPS URLs, or the approved OpenFrame application scheme. This prevents model output from becoming an unsafe navigation target.

## OpenFrame Attachments

The module supports two attachment profiles:

| Product | Accepted baseline types | Size and count | Composer behavior |
| --- | --- | --- | --- |
| Mingo | Fae types plus DOCX and XLSX | 20 MiB per file, 10 per message, 20 per chat | Tray below the input, plus-menu entry, token estimate shown |
| Fae | Images, PDF, plain text, CSV, JSON | 20 MiB per file, 10 per message, 20 per chat | Tray above the input, direct attach button, no token estimate |

Archives and video types remain defined but disabled by profile switches. Executables and scripts are not allowlisted.

The upload contract is host-driven:

1. `createUpload` returns an attachment ID, presigned URL, and exact signed headers.
2. The library uploads bytes to the presigned URL without adding credentials.
3. `completeUpload` asks the backend to validate and scan the uploaded object.
4. `getStatuses` is polled until the file is ready, blocked, or failed.
5. `deleteUpload` removes an unsent draft when the host abandons it.

Attachment state is modeled as `uploading`, `scanning`, `ready`, or `error` in the composer, and as `uploading`, `scanning`, `ready`, `blocked`, or `failed` at the server boundary. Error codes distinguish client checks, unreadable content, text limits, missing files, malware blocks, and upload failures.

The older hub attachment contract remains separate. Hub attachments are represented by a standard `file` part whose URL uses a view proxy and HMAC view token, never a raw signed storage URL. `attachmentOfFilePart` validates and reconstructs the attachment identity from that URL, while `filePartViewUrl` re-roots a stored URL through the active host's view prefix.

## Participant Lines and Ticket Receipts

Participant chunks represent human or system messages that do not belong to the assistant's current turn. `participantLineOf` converts a live participant chunk into a line with author, text, optional technician name, and stream sequence. `participantLinesOfRow` performs the equivalent conversion for persisted rows.

When OpenFrame attachments are added to a ticket, the protocol emits a system participant chunk with a ticket-file receipt. `openFrameTicketFilesReceiptOf` validates the ticket ID and positive file count, while `openFrameTicketFilesText` provides a readable fallback such as `2 files added to ticket #1003`.

## Progress and Completion

Progress is transient and is attached to the message being built. The fixed stages are `searching`, `searching_again`, and `reading`. A stage has a stable turn-scoped ID, a running or settled state, an optional count, and optional source labels.

When a turn finishes, `applyChunkToMessages` settles progress rows that remain running. A normal finish marks them done unless the finish reason is interrupted or error. Abort marks them failed. Progress is not stored in the persisted message parts.

The protocol distinguishes a clean finish, interruption, timeout, abort, and error. If a stream is cut before a terminal signal, open text is retained and the message receives an interrupted finish. Tool outcomes remain explicit so the UI does not claim that an approved action succeeded when the stream cannot establish its result.

## Copy-on-Write and Idempotency

The protocol uses `replaceAt`, `insertAt`, `mergeDeep`, and `sameValue` to avoid in-place mutation. Redelivered chunks that produce the same JSON shape return the original reference. This behavior is important for both stream replay and React memoization.

Sequence gates exist at multiple boundaries:

- NATS decoding rejects entries at or below the last accepted sequence.
- Message metadata records the highest consumed stream sequence.
- Data parts replace by stable IDs rather than appending duplicates.
- Ticket events use their sequence when available and a payload twin fallback for hydrated rows without sequence data.
- Attachment IDs are deduplicated when calculating thread-level limits and optimistic echo keys.

## Security and Trust Boundaries

The protocol treats all network payloads as untrusted:

- `wire-narrow.ts` provides record checks and defensive envelope unwrapping.
- Chunk and stored-part readers validate required fields and discard malformed values.
- Record links are parsed from markdown and unsafe or unauthorized links can be unlinked.
- Playbook URLs are restricted to approved schemes and same-origin paths.
- Attachment view URLs must contain a valid storage path and view token.
- Environment flags use a shared interpretation where unset, empty, `0`, `false`, and `off` are false.
- `normalizeIpForBucketKey` rejects malformed or oversized candidates, strips ports and zones safely, and collapses IPv4-mapped IPv6 addresses to one bucket identity.

The IP and environment helpers are intentionally cross-repository definitions. Keeping one implementation prevents the producer and consumer of a security-sensitive chat boundary from assigning different meanings to the same value.

## Component Responsibilities

| Component | Responsibility | Source |
| --- | --- | --- |
| `chat-message.ts` | Canonical message, part, metadata, citation, approval, and storage model | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/chat-message.ts) |
| `ui-chunks.ts` | UI chunk union, SSE encoding, decoding, and stream draining | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/ui-chunks.ts) |
| `ui-writer.ts` | Server-side stream writer and terminal handling | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/ui-writer.ts) |
| `message-decoder.ts` | NATS, persisted-row, and search-result decoding | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/message-decoder.ts) |
| `apply-chunk.ts` | Part-level state machine and tool lifecycle | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/apply-chunk.ts) |
| `apply-chunk-to-messages.ts` | Message-list routing and cross-message resolution | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/apply-chunk-to-messages.ts) |
| `mingo-graphql.ts` | History queries, dialog commands, and mutation contracts | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/mingo-graphql.ts) |
| `attachment-profiles.ts` and `attachment-uploader.ts` | OpenFrame attachment policy and host upload lifecycle | [Attachment profiles](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/attachment-profiles.ts), [attachment uploader](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/attachment-uploader.ts) |
| `record-link.ts` and `record-cards.ts` | Record identity, markdown links, chips, and cards | [Record links](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/record-link.ts), [record cards](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/record-cards.ts) |
| `playbook.ts` and `playbook-run.ts` | Playbook commands, forms, steps, and multi-message run folding | [Playbook contract](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/playbook.ts), [playbook runs](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/playbook-run.ts) |
| `citations.ts` and `citation-chip.ts` | Citation numbering, render-only chips, and model marker removal | [Citations](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/citations.ts), [citation chips](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/citation-chip.ts) |
| `copy-on-write.ts` | Immutable list and object updates | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/copy-on-write.ts) |
| `env-flag.ts` and `ip-normalize.ts` | Shared security-boundary value normalization | [Environment flags](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/env-flag.ts), [IP normalization](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/ip-normalize.ts) |

## Integration Guidance

When integrating the protocol into a host application:

1. Create one decoder per live dialog or reducer lifetime.
2. Feed decoded `UiChunk` values through `applyChunkToMessages` outside React state updater callbacks because `WireState` is intentionally mutable between chunks.
3. Preserve message and part references when no chunk changes them.
4. Use `messageOfStoredRow` and `mingoMessagesPage` for history rather than reconstructing parts in the host.
5. Select optional GraphQL fields only when the target backend supports them.
6. Use the attachment profile and uploader contracts instead of adding product-specific file rules in components.
7. Treat citations as structured data and use render-only citation helpers for markdown output.
8. Keep record links and record cards separate in both storage and rendering.
9. Pass approval responses through the protocol's approval shape so batch IDs, edited arguments, and cancellation semantics remain intact.
10. Never trust unknown chunk fields, model-generated URLs, attachment identifiers, or proxy headers without the module's normalizers.

## Dependency and Delivery Context

The application consumes:

- `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package preview version recorded by the repository ecosystem metadata.
- `openframe_common` version `v0.0.77` for the Rust-side common contract.
- `async_nats` version `0.53.1` for NATS transport support.

The frontend application publishes the `openframe_console` Cargo artifact at version `0.1.0`. The chat protocol itself is a consumed library surface rather than a separately published artifact by this application.

## Design Principles

The module's behavior is organized around a small set of durable principles:

- **One shape**: live and stored messages use the same ordered parts model.
- **One decoder per boundary**: transport-specific payloads are normalized once.
- **One accumulator**: `applyChunk` owns part transitions, while `applyChunkToMessages` owns message routing.
- **Copy-on-write**: unchanged state retains its reference and changed state receives a new object or list.
- **Idempotency**: replayed sequences and duplicate chunks do not duplicate visible content.
- **Explicit state**: approvals, tools, progress, and workflow steps expose their actual lifecycle.
- **Server-safe shared code**: protocol logic can run in backend routes, stream writers, tests, and frontend hosts.
- **Defensive rendering**: record links, playbook destinations, attachment URLs, and citations are validated before presentation.

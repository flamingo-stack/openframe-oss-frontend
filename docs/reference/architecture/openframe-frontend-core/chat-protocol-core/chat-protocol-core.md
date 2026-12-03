# Chat Protocol Core

## Overview

The Chat Protocol Core module is the server-safe contract layer for OpenFrame chat. It defines the message model, streaming chunks, attachment shapes, record and citation links, tool approvals, history decoding, GraphQL documents, and shared normalization rules used by the OpenFrame web application and the `@flamingo-stack/openframe-frontend-core` package.

The module is implemented in the upstream OpenFrame OSS Library and consumed by this repository's web application. The source files documented here are from the pinned library artifact; each source reference points to the exact upstream revision supplied in the component inventory.

The module has two complementary responsibilities:

- **Protocol definition:** describe the JSON and GraphQL shapes exchanged by chat clients, the hub, the AI agent, NATS transports, and persisted history.
- **Protocol interpretation:** validate untrusted input, decode legacy or backend-specific rows into common chunks, accumulate chunks into immutable message parts, and derive presentation data such as citation chips and record links.

## Architecture Overview

```mermaid
flowchart LR
    Host["OpenFrame Host"] --> GraphQL["Mingo GraphQL"]
    Host --> Stream["SSE UI Stream"]
    Host --> Nats["NATS or JetStream"]
    GraphQL --> Decoder["Mingo Decoder"]
    Stream --> ChunkReader["UI Chunk Decoder"]
    Nats --> Decoder
    Decoder --> Chunks["UiChunk Values"]
    ChunkReader --> Chunks
    Chunks --> Accumulator["Chunk Accumulator"]
    Accumulator --> Messages["ChatMessage Parts"]
    Messages --> Renderer["Chat UI and History"]
    Messages --> Storage["Storable Parts"]
    Storage --> GraphQL
    Contracts["Hub Contracts"] -.-> Chunks
    Contracts -.-> Messages
```

The module is deliberately independent of React and browser components. React-facing chat engines and hooks can consume its values, while server routes, test fixtures, stream writers, and decoders can reuse the same rules without importing UI code.

## Protocol Boundaries

| Boundary | Main representation | Core responsibility |
| --- | --- | --- |
| Live UI stream | `UiChunk` encoded as SSE events | Frame, validate, and terminate a stream safely. |
| NATS or persisted Mingo event | Backend-specific JSON | Decode one event into zero or more `UiChunk` values with sequence gating. |
| In-memory conversation | `ChatMessage` with ordered `ChatPart` values | Render text, reasoning, sources, tools, cards, files, and data events consistently. |
| Stored history | Storable message parts and filtered metadata | Remove transient state, merge adjacent text, preserve citations, and validate rows on read. |
| GraphQL API | Generated query and mutation documents | Fetch dialog history and issue dialog, message, approval, and lifecycle commands. |
| Attachment service | Upload target, status, and message attachment models | Upload bytes through a presigned URL, poll readiness, and bind ready files to a send. |
| Hub-owned fixtures | Signed contract JSON | Keep the chat wire and record-link vectors synchronized across repositories. |

## Message Model

The central model is `ChatMessage`:

- `role` is `system`, `user`, or `assistant`.
- `parts` is the ordered content sequence. There is no parallel `content`, `sources`, `segments`, or timestamp field.
- Text and reasoning parts may be temporarily marked `streaming` in memory. Storage removes this state.
- Data parts represent cards, asks, escalation offers, ticket events, errors, context compaction, suggestions, and email envelopes.
- Tool parts progress monotonically from input through approval and output or denial.
- Message metadata carries sequence, routing, usage, model information, progress, author information, and OpenFrame attachment information.

`chat-message.ts` is the canonical type source for the wire, stored rows, history, and live messages. Its readers reject malformed nested values field by field instead of trusting a raw cast. Its builders also enforce one spelling for record URIs and one source identity for citations.

```mermaid
flowchart TD
    Start["Incoming chat data"] --> PartKinds["Ordered ChatPart values"]
    PartKinds --> Text["Text and reasoning"]
    PartKinds --> Sources["Sources and citations"]
    PartKinds --> Tools["Tool execution and approvals"]
    PartKinds --> Data["Cards, asks, events, errors"]
    PartKinds --> Files["File attachments"]
    Text --> Stored["Storable history"]
    Sources --> Stored
    Data --> Stored
    Tools --> LiveOnly["Live or transient state"]
    Files --> Stored
```

### Storage Rules

`storablePartsOf` creates the persisted form used by the history path:

1. Source parts move ahead of the body and are deduplicated by normalized `sourceId`.
2. Empty text and reasoning state are omitted.
3. Adjacent text parts are joined with a paragraph break unless either part already supplies a newline.
4. Supported stored data parts are validated by `parseStoredParts`; unsupported or malformed parts are ignored.
5. Citations remain attached to text, with offsets rebased when text is joined.

## Streaming And Accumulation

### UI Stream Framing

`ui-chunks.ts` implements the AI SDK-compatible UI message stream used by the hub and Mingo. Each event is encoded as `data: <json>` and streams end with `data: [DONE]`. `createUiChunkDecoder` accepts fragmented UTF-8 and CRLF or LF framing, ignores unknown fields, drops unknown or malformed chunks, and synthesizes an interrupted finish when a connection ends without a terminal signal.

The stream supports:

- `start`, metadata, `finish`, `abort`, and `error` lifecycle chunks.
- Text and reasoning start, delta, and end chunks.
- Source URL and source document chunks.
- Dynamic tool input, approval, output, and denial chunks.
- `data-*` message parts.
- Transient progress, participant, token-usage, and dialog-closed chunks.

`ui-writer.ts` is the matching server-side writer. It uses the same accumulator as the reader, closes open text before inserting later content, emits at most one terminal chunk, and writes `[DONE]` once. This makes the writer's in-memory parts a faithful preview of what a client reducer receives.

### Chunk Accumulation

`applyChunk` is the one-part accumulator, while `applyChunkToMessages` is the one-message-list rule. Both use copy-on-write:

- unchanged redeliveries return the same array or object reference;
- text offsets track a wire text id across deltas and citation-bearing `text-end` chunks;
- reasoning stays in arrival order and is closed at turn termination;
- sources are inserted at the start of the body and deduplicated;
- data parts update existing rows by id where appropriate;
- tool chunks update every matching tool part by call id, approval id, or batch id;
- resolutions search messages newest-first so a response can update a tool card in an earlier message;
- transient chunks are delivered to callbacks or message metadata but are not stored as ordinary parts.

```mermaid
sequenceDiagram
    participant Producer as "Chat Producer"
    participant Writer as "UI Message Writer"
    participant Reader as "UI Chunk Decoder"
    participant Reducer as "Chunk Accumulator"
    participant View as "Chat View"

    Producer->>Writer: start and content chunks
    Writer-->>Reader: SSE data events
    Reader->>Reducer: validated UiChunk values
    Reducer->>Reducer: apply text, tools, sources, and data
    Reducer-->>View: immutable ChatMessage list
    Producer->>Writer: finish or abort
    Writer-->>Reader: terminal chunk and DONE
    Reader->>Reducer: close open parts
    Reducer-->>View: settled message state
```

## Decoding Mingo And History

`message-decoder.ts` provides the Mingo-specific adapter:

- `createMingoDecoder` converts NATS chunks and persisted GraphQL rows into common `UiChunk` values.
- Sequence numbers gate redelivery. A decoder is intended to live as long as its reducer's sequence state.
- Text, reasoning, tool, approval, escalation, ticket, compaction, participant, and token-usage backend events are mapped into protocol chunks.
- Backend-specific errors and result payloads are narrowed before becoming message parts.
- `messageOfStoredRow` turns a history row into a `ChatMessage`, hiding empty user placeholders and auto-continuation directives.
- `docSearchFieldsOf` extracts the stable identity, title, and URL from document-search results.

`mingo-graphql.ts` owns the query and mutation documents used by OpenFrame chats. History is fetched newest-first and returned oldest-first by `mingoMessagesPage`. Optional email and attachment selections are only included when a backend supports them, avoiding a schema-wide failure for older deployments.

The GraphQL command surface includes dialog creation, message sending, generation stopping, approval resolution, dialog-mode changes, rename, archive, unarchive, and compaction. Mutation refusals are represented by `MingoUserError`, preserving all server errors while exposing the first error's code and attachment id for UI handling.

## Approvals, Tools, And Policy Reviews

Tool parts model the complete execution lifecycle:

1. `input-available` identifies the tool call and its arguments.
2. `approval-requested` adds a proposal id and optional descriptor.
3. `approval-responded` records the user's decision and optional edited arguments.
4. `output-available`, `output-error`, or `output-denied` settles the call.

Batch approvals use a descriptor or metadata `batchId`. `approval-response.ts` provides the server-safe readers for pending approvals and answered approvals. It emits one response per proposal, ignores malformed parts, and preserves edited arguments only when they are non-empty objects.

`policy-review.ts` normalizes security-policy decisions, approval levels, operation codes, matched rules, and reasons. Unknown approval levels are discarded without discarding the rest of a review; empty reviews become `undefined`. This keeps policy data additive and safe for older or newer backends.

## Attachments

The module contains two intentionally separate attachment contracts.

### OpenFrame Product Attachments

`attachment-profiles.ts` defines Mingo and Fae profiles. Both allow images, PDF, and text formats, with Mingo adding DOCX and XLSX. Archives and video are represented but disabled by default. Profiles also define the 20 MiB file limit, per-message and per-chat limits, tray placement, entry point, and whether token estimates are shown.

`attachment-uploader.ts` defines the host-provided uploader lifecycle:

1. request an upload target;
2. PUT bytes to the presigned URL with exactly the signed headers;
3. complete the upload;
4. poll status until `ready`, `blocked`, or `failed`;
5. delete an unsent draft when applicable.

The uploader never adds its own credential to the presigned PUT. `openframe-message-attachments.ts` maps backend attachment rows to message metadata and builds content keys for optimistic-echo deduplication. `openframe-ticket-files.ts` creates the receipt displayed when chat files are added to a ticket.

### Hub Guide Attachments

`attachment.ts` is the separate hub Guide contract. It uses the `chat-attachments` bucket and `chat` folder, a view proxy with an HMAC token, a 25 MiB per-file limit, and a five-file maximum. File parts always reference the view proxy rather than a signed storage URL. The parser validates the storage path and token before reconstructing an attachment.

## Citations And Record Links

### Citation Sources

`citations.ts` derives one-based source numbers in reading order from citation offsets. It inserts ordinary markdown links such as `[3](#citation-3)` into a render-only copy of text, leaving stored text unchanged. Its placement logic avoids code spans, code blocks, raw HTML, links, tables, list structure, and unsafe markdown boundaries.

`citation-chip.ts` handles model-authored citation chips such as `[1]`, `[2, 3]`, or `[1][2]`. It removes only runs that stand apart from words, so array indexes and prose such as `foo[12]bar` remain intact.

### Record Identity

`record-link.ts` defines `record://<type>/<id>` as the stable identity shared by source ids, citation sources, cards, and markdown links. It:

- percent-encodes record ids;
- distinguishes record URIs from collection URIs;
- normalizes equivalent URI spellings;
- parses links from CommonMark and GFM syntax instead of scanning raw text;
- avoids treating code spans and code blocks as links;
- replaces or unlinks records through parsed markdown nodes;
- detects incomplete links at the tail of a streamed answer.

`record-cards.ts` keeps cards separate from inline links. Cards are `data-record-cards` parts produced by the `show_records` tool and are rendered where the tool call occurred. The tool call is limited to eight records, while the part normalizes and deduplicates the supplied record URIs.

## Progress, Participants, And Search

- `progress.ts` defines a fixed vocabulary of understanding, searching, searching again, and reading stages. Progress chunks are transient and settle running stages as done or failed when a turn ends.
- `participant-lines.ts` converts direct-message, client, technician, and system events into feed lines. Assistant turns and ticket-file receipt notices are excluded from line feeds.
- `doc-search.ts` defines search rows with a nullable record identity, title, optional URL, file or folder type, snippet, and title or content match type.

## Cross-Repository Contracts And Security Utilities

The hub contract fixtures are not a second copy of the protocol. `readHubContract` fetches `chat-wire.json` and `record-link-vectors.json` from a configured hub, verifies each file against the hub manifest's SHA-256 digest, and returns typed fixtures. Without hub credentials, tests receive `NO_CHAT_WIRE` and can be skipped explicitly; partial configuration fails loudly.

`env-flag.ts` is the shared boolean environment-flag predicate. Empty values and `0`, `false`, and `off` are disabled, while other non-empty values are enabled. It reads the environment on every call so tests and deployments observe current values.

`ip-normalize.ts` is the shared rate-limit and deduplication key normalizer. It bounds input length, strips supported proxy port and zone forms, collapses IPv4-mapped IPv6, validates IPv4 ranges and IPv6 shape, lowercases IPv6, and returns `null` rather than creating a junk bucket key.

`wire-narrow.ts` supplies the small untrusted-JSON primitives used by all readers. `isRecord` rejects null and non-objects, while `unwrapEnvelope` supports both raw route responses and defensive `{ data }` proxy envelopes.

## Typical Data Flows

### Live Assistant Turn

1. A host creates or selects a dialog through the Mingo GraphQL mutations.
2. The host sends content, context, optional current-view data, and ready attachment ids.
3. The server emits SSE, NATS, or another backend event source.
4. A transport decoder validates frames and maps backend events into `UiChunk` values.
5. The accumulator applies chunks to the active message or finds a prior message holding a tool or card.
6. The chat UI renders text, citations, sources, tools, progress, and cards from the resulting `ChatMessage` list.
7. Terminal chunks settle progress and streaming state; storage receives `storablePartsOf` rather than transient state.

### Approval Round Trip

1. A tool input creates a dynamic tool part.
2. An approval request changes it to `approval-requested` and paints the approval card.
3. The client sends the card message's answered tool part through the approval response reader.
4. The server resolves the proposal or batch and emits approval and output chunks.
5. `applyChunkToMessages` locates the original part by approval, call, or batch identity.
6. The resulting part becomes approved, rejected, cancelled, unknown, available, errored, or denied according to the complete state.

### History Hydration

1. GraphQL requests a cursor page of persisted message nodes.
2. Aliased fields are restored by `historicalMessageOfNode`.
3. Stored parts and metadata are validated by `parseStoredParts` and `parseMessageMetadata`.
4. `mingoMessagesPage` reverses newest-first edges into thread order.
5. Live events can merge into the same model because both paths use the same message and part shapes.

## Testing And Compatibility

The hub fixtures are the compatibility oracle for the wire and record-link grammar. The module's comments identify conformance against the AI SDK UI message stream and the server-served chat-wire and record-link vectors. When changing a public shape or normalization rule, update the producing and consuming paths together and verify the corresponding hub contract tests.

The upstream source files documented in this module are available in the OpenFrame OSS Library:

- [Chat message model](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/chat-message.ts)
- [Chunk accumulation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/apply-chunk.ts)
- [UI chunks and stream reader](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/ui-chunks.ts)
- [Mingo decoder and history reader](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/message-decoder.ts)
- [Mingo GraphQL documents](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/mingo-graphql.ts)
- [Record-link grammar](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/record-link.ts)
- [Hub contract fixtures](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/chat-protocol/__fixtures__/hub-contracts.ts)

## Dependency Context

This repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package preview version recorded by the repository ecosystem metadata. It also consumes the Rust NATS client for transport support. The Chat Protocol Core module itself is the shared TypeScript protocol boundary; it does not publish a separate runtime service or define a public HTTP route.

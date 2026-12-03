# Chat Types Message

The Chat Types Message module defines the shared message vocabulary used by OpenFrame chat experiences. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the frontend application through the chat protocol, historical-message adapters, streaming reducers, and message-rendering components.

The module does not implement transport, persistence, or rendering. Instead, it provides the TypeScript contracts that allow live chunks, persisted GraphQL rows, normalized message parts, and interactive message cards to describe the same conversation consistently.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than this application repository:

- [message.types.ts source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/message.types.ts)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The module sits beside the Chat Types Chat vocabulary, which supplies concepts such as message owners, roles, assistant types, and connection states. This document focuses on the message-part payloads and message-level interaction contracts defined in `message.types.ts`.

## Architectural Role

A chat message has one in-memory and wire-level representation, while a persisted historical row exposes its message parts through `HistoricalMessage.parts`. The message types bridge those representations without owning the conversion logic.

```mermaid
flowchart LR
    Backend["Chat backend"] -->|"Live chunks and GraphQL rows"| Adapters["Protocol and history adapters"]
    Adapters -->|"Normalized message parts"| MessageState["Chat message state"]
    MessageState -->|"MessageData and action contracts"| Renderers["Chat message renderers"]
    Renderers -->|"User decisions"| Actions["ChatMessageActions"]
    Actions -->|"Approval, escalation, or suggestion requests"| Backend
    Types["Chat Types Message"] -.->|"Defines shared contracts"| Adapters
    Types -.->|"Defines shared contracts"| MessageState
    Types -.->|"Defines shared contracts"| Renderers
```

### Design Boundaries

The module is intentionally a data-contract layer:

- `MessageType` and `MESSAGE_TYPE` identify the supported message-part variants.
- `MessageData` is the discriminated union used by message consumers.
- Individual `*MessageData` interfaces describe wire or persisted payloads.
- Normalized data types such as `ToolExecutionData`, `ApprovalBatchData`, and `TicketEventData` describe shapes suitable for rendering or state reconciliation.
- `ChatMessageActions` supplies callbacks at render time; message data itself remains serializable and callback-free.
- `HistoricalMessage` describes a persisted row and its metadata, but does not fetch or decode it.

## Message Type Vocabulary

`MESSAGE_TYPE` is the canonical set of message-part identifiers. It includes conversational content, tool activity, approvals, ticket lifecycle events, metadata, and stream bookkeeping.

| Category | Message Types | Purpose |
| --- | --- | --- |
| Conversation | `TEXT`, `THINKING`, `ASK` | User-visible text, assistant thinking content, and selectable follow-up options |
| Sources And Cards | `ATTACHMENTS`, `RECORD_CARDS` | Source attachments and model-selected record cards |
| Tool Activity | `EXECUTING_TOOL`, `EXECUTED_TOOL` | Tool invocation and its eventual result |
| Approval | `APPROVAL_REQUEST`, `APPROVAL_RESULT` | Pending approval requests and their resolutions |
| Escalation | `ESCALATION_OFFER`, `TICKET_ESCALATED` | Offers to hand work to a ticket and the resulting handoff receipt |
| Ticket Lifecycle | `TICKET_FILES_ADDED`, `TICKET_EVENT` | Ticket files and lifecycle changes such as resolve or reopen |
| Diagnostics | `ERROR`, `SYSTEM`, `DIRECT_MESSAGE` | Errors, system notices, and realtime technician messages |
| Stream Control | `MESSAGE_START`, `MESSAGE_END`, `MESSAGE_REQUEST`, `DIALOG_CLOSED` | Turn and dialog lifecycle markers |
| Model Metadata | `AI_METADATA`, `TOKEN_USAGE` | Model identity, provider information, and token accounting |
| Context Management | `CONTEXT_COMPACTION_START`, `CONTEXT_COMPACTION_END` | Context-memory compaction boundaries and summaries |
| Email | `EMAIL` | Email envelope information associated with email-to-ticket conversations |

`MessageType` is derived from the constant, so consumers can use the same literal vocabulary for narrowing and serialization. The source also defines `SCROLL_ANCHOR`, a per-message render hint with `top` and `bottom` values. An omitted value, or `bottom`, preserves the normal tail-following behavior; `top` requests top-down reading for long answer content.

## Core Data Model

The central union is `MessageData`. Each member has a `type` discriminator inherited from `MessageDataBase`, allowing consumers to narrow safely before reading variant-specific fields.

```mermaid
flowchart TD
    Base["MessageDataBase"] --> Union["MessageData"]
    Union --> Text["Text and thinking"]
    Union --> Sources["Attachments and record cards"]
    Union --> Tools["Tool execution"]
    Union --> Approval["Approval messages"]
    Union --> Ticket["Escalation and ticket events"]
    Union --> Meta["Metadata and token usage"]
    Union --> System["System and direct messages"]
    Union --> Email["Email envelope"]
    Union --> Context["Context compaction"]
```

### Conversation Content

- `TextMessageData` carries optional answer text and optional entity context references. Context references use `{ type, id }`; history processing can discard entries without an `id`.
- `ThinkingMessageData` carries optional assistant thinking text.
- `AskMessageData` carries an optional introductory `text`, a `question`, and backend-provided option rows. Wire options may omit `label`; decoding turns valid labels into `AskOptionData` values.
- `AttachmentsMessageData` carries unvalidated `sources` data. The same source array can arrive from a live chunk or a persisted row.
- `RecordCardsMessageData` carries unvalidated `records` data selected by the model's record-display operation.

The distinction between attachments and record cards is important: attachments represent answer sources, while record cards represent cards drawn at the location where a record-display operation occurred. A record mentioned only in text is not automatically a record-card part.

### Tool Execution

`ExecutingToolMessageData` represents an active call. It can include the integrated tool type, function, backend-issued title, explanation, policy review, parameters, and a tool-execution request identifier.

`ExecutedToolMessageData` represents the completed call. It adds `result` and `success` while retaining identifying fields and parameters. A normalized `ToolExecutionData` combines both states and adds:

- `toolTitle` and `toolExplanation` for human-readable card copy.
- `policyReview` for the security decision shown with the call.
- `statusLabel` for backend-authored status copy.
- `toolExecutionRequestId` for matching a tool run to an approval batch.

```mermaid
sequenceDiagram
    participant Backend as Chat backend
    participant Decoder as Message decoder
    participant State as Chat state
    participant Card as Tool card
    Backend->>Decoder: EXECUTING_TOOL with request identifier
    Decoder->>State: Active ToolExecutionData
    State->>Card: Render title, explanation, and policy review
    Backend->>Decoder: EXECUTED_TOOL with matching identifier
    Decoder->>State: Completed result and success state
    State->>Card: Render result, status, or failure
```

### Approval Requests And Batches

The legacy or single-request wire shape is `ApprovalRequestMessageData`. It can carry an approval identifier, approval type, command, explanation, and optional tool-call rows.

`ApprovalBatchData` models the newer multi-tool presentation:

- `approvalRequestId` identifies the batch.
- `approvalType` is the highest approval level required by any call in the batch.
- `toolCalls` contains `PendingToolCallData` entries.
- `executions` is keyed by `toolExecutionRequestId` and records whether each call is executing or done.

A `PendingToolCallData` entry records the backend name, optional display metadata, whether approval is required, optional arguments, and an optional policy review. An execution can be marked `outcomeUnknown` when no definitive result was reported, or `refused` when the server rejected the submitted answer.

`ApprovalResultData` and `ApprovalResultMessageData` record the result of a decision, including whether it was approved, the approval type, and the resolving user's display name when available.

```mermaid
flowchart TD
    Request["Approval request"] --> Batch["ApprovalBatchData"]
    Batch --> Calls["Pending tool calls"]
    Calls --> Decision["User approves or rejects"]
    Decision --> Action["ChatMessageActions.approve or reject"]
    Action --> Result["Approval result"]
    Result --> Execution["Execution states keyed by request id"]
    Execution --> Done["Done, refused, or outcome unknown"]
```

### Policy Review

`PolicyReviewData` explains why a tool call received its approval level. It keeps decision and source values open as strings so newer backend values are not discarded by an older client. The contract can include:

- `source`, such as `CLASSIFIER` or `REGEX`.
- `decision`, such as `POLICY`, `FALLBACK`, or a deny decision.
- `approvalLevel` and the organization's `policyLevel`.
- `operationCodes` and matched `PolicyReviewRuleData` entries.
- An optional one-line `reason`.

The module documents policy review as optional because it is only emitted when the semantic guardrail is active and may be absent from older or regex-based records.

### Escalation And Ticket Events

Escalation uses separate offer and receipt concepts:

- `EscalationOfferMessageData` describes an offer and may later be matched with a second row carrying its resolution state.
- `EscalationOfferData` is the normalized offer shown to a card. Its text is backend-authored, and `origin` is retained for telemetry.
- `TicketEscalatedMessageData` and `TicketEscalatedData` describe the actual ticket handoff. The handoff is a real wire block and must not be inferred solely from an offer.

`TicketEscalationReason` is an open string union. The current known value is `INACTIVITY`, but a new server-side reason can render without a client type change because the card can use the backend text.

`TicketEventMessageData` is the nullable GraphQL-shaped form. `TicketEventData` is the normalized form used by renderers. `TICKET_EVENT_KIND` currently identifies `RESOLVED` and `REOPENED`, while `TicketEventKind` remains open for future lifecycle kinds. Actor fields are optional, so an event remains renderable when attribution is unavailable.

`TicketFilesAddedMessageData` represents a system row describing files added to a ticket. Its count and ticket number are optional because the wire can omit or null them.

### Model And Context Metadata

- `AIMetadataMessageData` identifies the model and provider and can include the model context window.
- `TokenUsageData` reports input, output, total, and context token sizes.
- `TokenUsageCacheSplit` optionally divides input usage into uncached, cache-read, and cache-write tokens and can report the compaction threshold. Missing values remain absent or null rather than being guessed as zero.
- `ContextCompactionStartMessageData` marks the beginning of memory compaction.
- `ContextCompactionEndMessageData` marks completion and can include the resulting summary.

### System, Realtime, And Email Messages

`SystemMessageData` carries system-authored text. `DirectMessageData` represents a human-technician takeover message and is explicitly a realtime-only concept: historical processing can prevent a persisted direct-message row from contributing content after reload.

`EmailMessageData` models the envelope paired with an email-to-ticket body. `EmailAddressData` represents an address and optional display name. The envelope can include direction, sender, recipients, copied recipients, subject, quoted text, provider delivery state, failure reason, and an automatic-message flag. The body itself is represented separately as a text part.

## Historical Rows And Replay

`HistoricalMessage` describes a stored message row:

- `id` is the stable row identifier.
- `dialogId` and `chatType` provide optional conversation context.
- `createdAt` is the persisted timestamp.
- `owner` connects the row to the message-owner vocabulary.
- `parts` contains zero or more `MessageData` entries.
- `lastChunkStreamSeq` records the last persisted chunk sequence when the backend stamps one.
- `attachments` contains unvalidated message-level attachment data.

The stream sequence is used by history and realtime merging code to decide whether a persisted row covers a synthetic or live message. Coverage is per role, and rows without a sequence do not participate in sequence coverage. The type therefore preserves the value as optional and nullable instead of assigning a default.

```mermaid
flowchart LR
    Stored["HistoricalMessage row"] --> Parts["parts: MessageData[]"]
    Live["Realtime chunks"] --> Decoder["Shared decoder"]
    Parts --> Merge["History and realtime merge"]
    Decoder --> Merge
    Stored --> Sequence["lastChunkStreamSeq"]
    Sequence --> Merge
    Merge --> Conversation["Renderable conversation"]
```

## Render-Time Actions

Message payloads contain no callbacks. `ChatMessageActions` is supplied separately by the adapter or chat container and is compared as a stable object by message memoization. Every callback is optional, so a renderer can display a read-only thread when no action path is available.

| Callback | Responsibility |
| --- | --- |
| `approve` | Approve a single request or an approval batch; may return `false` when confirmation fails |
| `reject` | Reject a request or batch, optionally with a reason |
| `approveEscalation` | Accept an escalation offer |
| `rejectEscalation` | Decline an escalation offer |
| `pickSuggestion` | Send a suggestion-chip prompt |
| `selectAsk` | Send an ask-card label verbatim |

`ApprovalResolutionHandler` captures the result contract for approval buttons: `void` means success, while `false` can represent an expired proposal or a network failure. Ask options deliberately send the exact `label` offered by the backend because the backend guide classifier resolves the next message against those labels.

## Typical Message Lifecycle

```mermaid
flowchart TD
    Start["Turn begins"] --> Request["MESSAGE_REQUEST or user text"]
    Request --> Thinking["THINKING and metadata parts"]
    Thinking --> Tool["Optional tool and approval parts"]
    Tool --> Answer["TEXT, ASK, attachments, or cards"]
    Answer --> Usage["TOKEN_USAGE and context metadata"]
    Usage --> End["MESSAGE_END"]
    Tool --> Escalate["Optional escalation offer"]
    Escalate --> Receipt["Ticket escalated or ticket event"]
```

The exact sequence depends on the backend path. For example, a response may contain only text, or it may include thinking, tool execution, an approval batch, source attachments, record cards, and usage metadata. Consumers should branch on the discriminator and tolerate optional fields rather than assuming every turn contains every part.

## Extension And Compatibility Rules

The contracts encode several compatibility policies that are important when changing the backend or frontend:

1. Keep message-part discriminators stable. They are used for narrowing, decoding, persistence, and rendering.
2. Treat policy decisions, ticket escalation reasons, ticket event kinds, actor types, and similar backend vocabularies as open where the types specify open strings.
3. Preserve unknown or nullable wire values until the normalizer has decided how to present them. Do not silently drop a whole message because an optional field is missing.
4. Keep `ChatMessageActions` outside serialized data. This allows historical rows and live messages to share the same payload model.
5. Match approval and tool-execution records by their backend-issued identifiers, especially `approvalRequestId` and `toolExecutionRequestId`.
6. Do not infer a ticket handoff from an escalation offer. Use the explicit `TICKET_ESCALATED` block.
7. Do not invent token-cache values when older rows do not contain them. Missing and null fields carry compatibility meaning.
8. Use the shared decoder and mapper for live and historical forms when their field contracts are intentionally identical, such as ticket events and attachment source data.

## Summary

Chat Types Message is the type foundation for OpenFrame's chat message lifecycle. It defines the discriminated message vocabulary, normalized tool and approval data, ticket and escalation receipts, model usage metadata, email envelopes, historical replay rows, scroll hints, and render-time actions. The implementation is delivered by `@flamingo-stack/openframe-frontend-core`; application-level adapters and renderers provide the runtime behavior around these contracts.
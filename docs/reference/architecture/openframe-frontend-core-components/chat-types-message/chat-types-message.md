# Chat Types Message

The Chat Types Message module defines the typed vocabulary for chat messages in OpenFrame. It describes the message parts exchanged over live chat transports, persisted in message history, rendered by message cards, and enriched with operational metadata such as approvals, tool execution, ticket events, token usage, and context compaction.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in [`message.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/message.types.ts). It is a type-and-constant module: it does not perform network requests or render UI, but establishes the contracts consumed by chat protocol decoders, history processors, stream reducers, message renderers, and host-provided action adapters.

## Purpose And Scope

Chat Types Message has four primary responsibilities:

1. Define the discriminated `MessageData` union for message parts.
2. Model the normalized data used by the live stream and persisted history paths.
3. Describe approval, tool execution, escalation, ticket, and policy-review state.
4. Define the callbacks and options that message cards use when a user takes an action.

The module deliberately keeps some wire fields open or unvalidated. For example, attachment and record-card payloads remain `unknown` until their dedicated decoders interpret them. Similarly, policy and ticket vocabularies accept server extensions so a newer backend can add values without causing the client to discard the entire message.

## Architectural Position

Chat Types Message sits between transport/protocol data and presentation. The protocol layer supplies message chunks and message kinds, while the history layer supplies persisted rows. Decoders normalize both sources into compatible message data. Message-part components consume the resulting shapes and use `ChatMessageActions` for user-driven operations.

```mermaid
flowchart LR
    Protocol["Chat Protocol Chunks"] --> Decoder["Live And History Decoders"]
    History["Persisted Message Rows"] --> Decoder
    Decoder --> MessageData["MessageData Union"]
    MessageData --> Parts["Message Part Views"]
    MessageData --> Cards["Approval, Tool, Ticket And Record Cards"]
    Actions["ChatMessageActions"] --> Cards
    ProtocolTypes["Message Kind And Owner Types"] --> MessageData
    Permissions["Permission Approval Levels"] --> Policy["PolicyReviewData"]
    Policy --> MessageData
```

The module belongs to the chat type family alongside the chat protocol, message-kind, chat identity, network, processing, and component type definitions. Those modules own their respective transport, enum, processing, and UI contracts; Chat Types Message composes them into message-level shapes rather than duplicating their definitions.

## Message Model

A message consists of a common envelope and one or more typed parts. Every part has a `type` discriminator. The `MessageData` union currently covers conversational text, assistant state, attachments, records, tools, approvals, escalations, ticket lifecycle events, errors, AI metadata, system notices, direct messages, email envelopes, and compaction markers.

```mermaid
classDiagram
    class MessageDataBase {
        +MessageType type
    }
    class TextMessageData {
        +string type
        +string text
        +contextItems[]
        +string playbookCommand
    }
    class ToolMessageData {
        +string integratedToolType
        +string toolFunction
        +object parameters
        +string result
        +boolean success
    }
    class ApprovalMessageData {
        +string approvalRequestId
        +string approvalType
        +PendingToolCallData[] toolCalls
    }
    class TicketMessageData {
        +string ticketId
        +string reason
        +string text
    }
    class HistoricalMessage {
        +string id
        +string createdAt
        +MessageData[] parts
        +MessageOwner owner
        +number lastChunkStreamSeq
    }
    MessageDataBase <|-- TextMessageData
    MessageDataBase <|-- ToolMessageData
    MessageDataBase <|-- ApprovalMessageData
    MessageDataBase <|-- TicketMessageData
    HistoricalMessage o-- MessageDataBase
```

`MessageDataBase` supplies the `MessageType` discriminator. Each specialized interface narrows `type` to a literal, allowing consumers to safely branch on the part kind. `HistoricalMessage` provides the persisted envelope and stores the message parts in `parts`.

## Message Data Categories

### Conversation And Assistant State

- `TextMessageData` carries ordinary text, attached context entity references, and an optional playbook command.
- `ThinkingMessageData` represents assistant reasoning or progress text.
- `SystemMessageData` carries system-authored text.
- `DirectMessageData` represents a realtime technician takeover message. It is intentionally marked as realtime-only by its contract and does not contribute content when historical messages are reloaded.
- `EmailMessageData` describes an email envelope associated with a message. Email body content remains represented separately by text parts.

### Rich Content And Context

- `AttachmentsMessageData` carries attachment source data.
- `RecordCardsMessageData` carries record-card data.
- `AskMessageData` contains an introduction, question, and selectable options.
- `ContextCompactionStartMessageData` and `ContextCompactionEndMessageData` mark the beginning and end of memory compaction. The end marker may include the generated summary.

Attachment and record data are intentionally typed as `unknown`. The message module defines their presence and discriminator but delegates validation and conversion to the relevant attachment or record-card decoder.

### Tool Execution

`ExecutingToolMessageData` describes a tool call while it is running. `ExecutedToolMessageData` describes the completed call and may include the result and success flag. The `toolExecutionRequestId` associates either phase with a pending approval or an approval batch.

The normalized `ToolExecutionData` shape adds the fields required by presentation, including:

- Human-readable `toolTitle` and `toolExplanation`.
- The normalized `PolicyReviewData`.
- Execution status, result, and success state.
- Optional status text for a technician or end-client row.
- ISO timestamps for the start and end of execution.

```mermaid
sequenceDiagram
    participant Backend as Backend
    participant Stream as Stream Decoder
    participant State as Chat State
    participant View as Tool Part View
    Backend->>Stream: EXECUTING_TOOL chunk
    Stream->>State: ToolExecutionData with executing state
    State->>View: Render title, explanation and policy review
    Backend->>Stream: EXECUTED_TOOL chunk
    Stream->>State: Merge result and success state
    State->>View: Render completion status and result
```

### Approval Requests And Results

Approval support has both a single-call vocabulary and a batch vocabulary.

- `PendingToolCallData` describes one tool call requiring approval.
- `ApprovalBatchData` groups calls under one approval request and tracks executions by request ID.
- `ApprovalBatchExecutionState` distinguishes queued, executing, completed, refused, and unknown-outcome states.
- `ApprovalRequestMessageData` is the persisted or wire-level request part.
- `ApprovalResultMessageData` records whether the request was approved and who resolved it.
- `ApprovalRequestField` provides label/value pairs for host-specific approval editors.
- `ChatApprovalOptions` carries standing approval scope, edited tool inputs, and optional confirmation text.

`ChatApprovalRuleScope` supports `SESSION` and `ALWAYS`. A missing scope means the approval applies once. An approval batch uses `approvalRequestId` as its stable identity and uses each `toolExecutionRequestId` to match later execution chunks to the correct row.

```mermaid
flowchart TD
    Request["Approval Request"] --> Calls["Pending Tool Calls"]
    Calls --> Decision{{"User Decision"}}
    Decision -->|"Approve"| Options["Chat Approval Options"]
    Decision -->|"Reject"| Rejection["Reject With Optional Reason"]
    Options --> Batch["Approval Batch Executions"]
    Batch --> Executing["Executing State"]
    Batch --> Done["Done, Refused Or Unknown Outcome"]
    Rejection --> Result["Approval Result Message"]
    Done --> Result
```

`ApprovalResolutionHandler` and the approval functions on `ChatMessageActions` may return a boolean or a promise. A returned `false` indicates that confirmation failed, such as when a proposal expired or the network request failed; `void` is treated as success.

### Escalation And Ticket Events

`EscalationOfferData` represents an offer to hand a conversation to a person. Its `text` is backend-authored, and `origin` is telemetry context rather than a rendering branch. `EscalationOfferMessageData` models the persisted pending and resolution rows, which are matched by `offerId`.

`TicketEscalatedData` is a separate handoff receipt. It should not be inferred from an escalation offer. The reason is an open string union, currently including `INACTIVITY`, so newly introduced backend reasons remain renderable.

Ticket lifecycle receipts use `TicketEventData` and `TicketEventMessageData`. Known event constants are supplied by `TICKET_EVENT_KIND`, including `RESOLVED` and `REOPENED`, but `TicketEventKind` remains open. Actor fields and reasons are optional so an event can render even if attribution is unavailable. `TicketFilesAddedMessageData` records files added to a ticket as a standalone system row.

### Policy Review

`PolicyReviewData` explains why a tool call received its approval level. It contains:

- `source`, such as `CLASSIFIER` or `REGEX`.
- `decision`, such as `POLICY` or `FALLBACK`.
- The effective `approvalLevel` and organization-level `policyLevel`.
- Operation codes and matched `PolicyReviewRuleData` entries.
- An optional one-line reason.

The decision vocabulary is intentionally not a closed union. Normalization can collapse backend-specific deny values while preserving unknown values so a client does not silently drop a security review it does not recognize.

### Metadata, Errors, And Usage

- `ErrorMessageData` carries an error and optional details.
- `AIMetadataMessageData` identifies the model, provider, and context window.
- `TokenUsageData` records input, output, total, and context token sizes.
- `TokenUsageCacheSplit` optionally records uncached input, cache reads, cache writes, and the compaction threshold.

Cache-split fields are nullable and optional because older backends and older persisted replies do not contain them. Consumers must not interpret absence as a measured zero.

## Historical Message Envelope

`HistoricalMessage` is the persisted envelope used to reconstruct a conversation. Its important fields are:

| Field | Purpose |
| --- | --- |
| `id` | Stable message identity. |
| `dialogId` | Optional conversation identity. |
| `createdAt` | Message creation timestamp. |
| `owner` | Message owner from the shared chat types. |
| `parts` | One or more typed `MessageData` entries. |
| `lastChunkStreamSeq` | Persisted stream position used to reconcile history with realtime chunks. |
| `attachments` | Unvalidated persisted attachment payload. |
| `appliedMingoRules` | Unvalidated rules applied to the response. |
| `appliedMingoSessionNotes` | Unvalidated session notes used by the response. |

The `lastChunkStreamSeq` field is especially important during hydration. It allows history/realtime merging to decide whether a persisted row covers a synthetic or incoming message for a particular role. Rows without a stamped sequence do not participate in sequence coverage.

## Message Actions

Message parts are data-only. They do not contain callbacks. Render-time adapters provide `ChatMessageActions`, whose optional operations include:

- Approving or rejecting a request, including batch options.
- Approving or rejecting an escalation offer.
- Picking a suggestion and optionally starting a playbook.
- Continuing a playbook from a form or waiting step.
- Selecting an ask-card option by its exact label.

Every action is optional, allowing the same message views to operate in read-only history, embedded contexts, or fully interactive chat sessions. Ask and suggestion actions preserve the exact offered label or prompt because the backend resolves the next response against those values.

## Data Flow Through The Chat System

```mermaid
flowchart TD
    Live["Live NATS Or SSE Data"] --> Chunk["Protocol Chunk"]
    Stored["GraphQL History"] --> Row["Historical Message"]
    Chunk --> Normalize["Normalize And Decode"]
    Row --> Normalize
    Normalize --> Parts["MessageData Parts"]
    Parts --> Group["Group Message Parts"]
    Group --> Render["Message And Part Views"]
    Render --> Actions["Chat Message Actions"]
    Actions --> Transport["Approval, Reply Or Playbook Transport"]
    Transport --> Live
```

The same message-level fields are reused across live and persisted paths where possible. This is explicit for ticket events and attachments: the live chunk and historical row use compatible field names, allowing one mapper or decoder to serve both paths. Differences remain documented where lifecycle semantics differ, such as realtime-only direct messages and two-row escalation offer resolution.

## Compatibility And Extension Rules

The module favors forward-compatible contracts:

- Ticket event kinds, ticket escalation reasons, policy decisions, actor types, and approval types may receive server additions.
- Unknown ticket kinds should render as neutral information rather than be discarded.
- Nullable GraphQL fields are represented as optional or nullable wire fields in persisted message interfaces.
- Unvalidated payloads remain `unknown` until a specialized decoder owns their interpretation.
- Optional fields allow older history rows and older backends to remain readable.

When adding a new message part, define a literal-typed interface, add it to `MessageData`, document whether it is live, persisted, or both, and update the corresponding decoder and message-part renderer. If the part carries user actions, extend `ChatMessageActions` only when the action cannot be expressed by an existing callback.

## Related Runtime Responsibilities

The module itself has no runtime side effects. The surrounding chat architecture supplies the behavior:

- The chat protocol defines the on-wire message and chunk vocabulary.
- The chat stream and engine modules reconcile chunks, reducers, optimistic sends, and live tails.
- History processing reconstructs `HistoricalMessage` rows and merges them with realtime state.
- Message-part views convert the typed parts into text, tool, approval, escalation, ticket, attachment, and record presentations.
- Chat component types define the props and host integration surfaces used by those views.

These responsibilities should remain separate. Chat Types Message should describe contracts and compatibility semantics, not absorb transport, decoding, rendering, or persistence logic.

## Source Reference

- [`message.types.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/message.types.ts)

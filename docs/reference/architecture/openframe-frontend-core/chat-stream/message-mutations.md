# Message Mutations

## Overview

The Message Mutations module is a framework-free utility layer for the chat stream reducer in OpenFrame Frontend Core. It centralizes the small, state-independent operations needed while streamed chat events are converted into message rows and approval-resolution events are applied.

The module supplies four indexed core components:

- `nextId` creates identifiers for user and assistant messages.
- `hasRecentMessage` detects replayed messages within a bounded tail of the message list.
- `isAnsweredStatus` distinguishes resolved approval states from `pending`.
- `resolutionChunks` reconstructs UI chunks that represent a known approval or escalation resolution.

The file also exports deduplication-window constants and `knownApprovalAnswer`, which support the same mutation and replay-handling responsibilities.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. See the verified [Message Mutations source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/stream/message-mutations.ts).

## Module Role

Message Mutations sits beside the chat stream reducer rather than inside a UI component. The reducer owns the ordered message state and the one-list mutation rule, while this module provides reusable decisions and synthetic chunks for reducer input.

```mermaid
flowchart LR
    StreamInput["Realtime or replayed stream input"] --> Reducer["Chat stream reducer"]
    Reducer --> Mutations["Message Mutations"]
    Mutations --> Reducer
    Reducer --> MessageState["Chat message state"]
    Protocol["Chat protocol types"] --> Mutations
    ApprovalTypes["Chat approval status types"] --> Mutations
```

This separation has two important properties:

1. **Framework independence:** the module imports no React APIs and uses no timers.
2. **Reducer compatibility:** helpers return plain values or `UiChunk` objects that can be handled by the existing reducer pipeline.

## Architecture Overview

```mermaid
flowchart TD
    Inputs["Chat chunks and current state"] --> Identity["Identifier generation"]
    Inputs --> Replay["Bounded replay detection"]
    Inputs --> Approval["Approval status interpretation"]
    Inputs --> Reconstruction["Resolution chunk reconstruction"]
    Identity --> Mutations["Reducer mutation support"]
    Replay --> Mutations
    Approval --> Mutations
    Reconstruction --> Mutations
    Mutations --> Reducer["Chat stream reducer"]
    Reducer --> Rows["Ordered chat message rows"]
```

### Dependencies

The module depends on three protocol or type-level concepts:

| Dependency | Role |
| --- | --- |
| `ChatMessage` | Read-only message rows inspected by `hasRecentMessage`. |
| `UiChunk` | Input and output representation for approval and escalation events. |
| `ChatApprovalStatus` | Status union used to identify answered approvals and build resolution chunks. |
| `APPROVAL_CANCELLED` | Protocol constant used as the reason for cancelled approval responses. |

These dependencies are imported from the OpenFrame Frontend Core chat protocol and chat stream type areas. Their concrete definitions are outside this module, so this document describes only the contracts consumed here.

## Public API

### `nextId`

```typescript
nextId(role: 'user' | 'assistant'): string
```

`nextId` returns an identifier prefixed with the message role. The generated format is:

```text
<role>-<timestamp>-<random-suffix>
```

The timestamp supplies ordering information at normal application timescales. A base-36 random suffix reduces collisions when multiple messages are created during the same millisecond, such as a user message and an assistant placeholder created by one send operation.

The function does not mutate state, persist the identifier, or guarantee a globally coordinated identifier across processes. It is intended for client-side message rows.

### `hasRecentMessage`

```typescript
hasRecentMessage(
  prev: readonly ChatMessage[],
  predicate: (message: ChatMessage) => boolean,
  window: number,
): boolean
```

`hasRecentMessage` searches only the final `window` rows of `prev`, scanning from newest to oldest. It returns `true` as soon as the predicate matches and returns `false` when no row in that bounded region matches.

The bounded search is deliberate. Realtime user, direct, and system chunks can be replayed, but a content-window check is the final deduplication layer for transports without sequence numbers. Limiting the search avoids treating an old, unrelated message as a duplicate.

For a list of length `n` and window `w`, the scan examines at most `min(n, max(w, 0))` rows. A negative window produces an empty search because the calculated start index is clamped to zero and the reverse loop begins below it.

### `isAnsweredStatus`

```typescript
isAnsweredStatus(
  status: ChatApprovalStatus | undefined,
): status is ChatApprovalStatus
```

`isAnsweredStatus` is a type guard. It returns `true` only when `status` is defined and is not `pending`.

This distinction matters because `pending` describes an approval that has not been resolved. A defined status alone does not mean that an approval has an answer. The type predicate also lets TypeScript safely narrow a status after the check.

### `knownApprovalAnswer`

```typescript
knownApprovalAnswer(
  known: Readonly<Record<string, ChatApprovalStatus>>,
  chunk: Extract<UiChunk, { type: 'tool-approval-request' }>,
): { id: string; status: ChatApprovalStatus } | null
```

`knownApprovalAnswer` looks up an answer already known outside the current stream, such as a persisted status, a parked status map, or another side of the same dialog.

Lookup order is significant:

1. If the request has an `approvalDescriptor.batchId` and that batch has an answered status, return the batch identifier and status.
2. Otherwise, return the request's own `approvalId` and answered status when available.
3. Return `null` when neither lookup yields a non-`pending` status.

The batch-first rule reflects the unit that is actually answered: a batch can resolve several approval cards together.

### `resolutionChunks`

```typescript
resolutionChunks(
  id: string,
  status: ChatApprovalStatus,
  resolvedByName?: string | null,
): UiChunk[]
```

`resolutionChunks` converts a known status into the stream-shaped chunks that represent the resolution. This allows a status learned from persistence, a parked map, or another dialog path to pass through the same reducer logic as a live stream event.

| Status | Returned chunks | Meaning |
| --- | --- | --- |
| `pending` | One `data-escalation-offer` chunk | Keep the offer unresolved. |
| `approved` | An offer and an approved `tool-approval-response` | The approval succeeded. |
| Any other non-pending status | An offer, a rejected `tool-approval-response`, and `tool-output-denied` | The approval did not authorize tool output. |

When `resolvedByName` is truthy, it is added to the escalation offer data and to the response's `toolMetadata`. For the cancelled status, the rejected response also carries the `APPROVAL_CANCELLED` reason. Other rejected statuses do not receive a fabricated reason.

## Supporting Constants

```typescript
CONTENT_DEDUP_WINDOW = 4
SYSTEM_DEDUP_WINDOW = 10
```

`CONTENT_DEDUP_WINDOW` defines the default tail size for content-oriented replay checks, while `SYSTEM_DEDUP_WINDOW` provides a larger tail for system messages. The constants make the policy explicit at call sites and keep the window sizes consistent across reducer paths.

The constants do not perform deduplication themselves. Callers must pass the appropriate value to `hasRecentMessage` and supply a predicate that identifies the relevant message.

## Data Flow

```mermaid
flowchart TD
    Event["Incoming or replayed chat event"] --> Kind{{"Event kind"}}
    Kind -->|"message"| Check["Check recent message tail"]
    Kind -->|"approval request"| Known["Check known approval answers"]
    Kind -->|"external resolution"| Build["Build resolution chunks"]
    Check -->|"new"| Apply["Apply to reducer"]
    Check -->|"duplicate"| Ignore["Ignore replay"]
    Known -->|"answered"| Build
    Known -->|"unknown or pending"| Apply
    Build --> Apply
    Apply --> State["Updated chat stream state"]
    Ignore --> State
```

### Replay Handling

Replay handling is intentionally layered:

1. Sequence-aware transport logic, when available, should identify exact stream positions.
2. The reducer can apply its normal message mutation rules.
3. `hasRecentMessage` supplies a final bounded content check for sequence-less transports.

The module does not compare the complete message history. It only answers whether a predicate matches in the configured recent tail.

### Approval Resolution Handling

Approval state can arrive through more than the active stream. The following process normalizes those paths:

```mermaid
sequenceDiagram
    participant Source as External status source
    participant Mutations as Message Mutations
    participant Reducer as Chat stream reducer
    participant State as Chat state
    Source->>Mutations: Provide id and status
    Mutations->>Mutations: Create offer chunk
    Mutations->>Mutations: Create response chunks when resolved
    Mutations->>Reducer: Return UiChunk list
    Reducer->>State: Apply chunks in order
```

The order returned by `resolutionChunks` is part of the behavior. The escalation offer is emitted first, followed by the approval response and, for rejected resolutions, the denied tool output. Consumers should preserve that order when dispatching the chunks.

## Component Interaction

```mermaid
classDiagram
    class MessageMutations {
        +nextId(role) string
        +hasRecentMessage(prev, predicate, window) boolean
        +isAnsweredStatus(status) boolean
        +knownApprovalAnswer(known, chunk) Answer
        +resolutionChunks(id, status, resolvedByName) UiChunk[]
    }
    class ChatStreamReducer {
        +applyChunkToMessages(state, chunk) state
    }
    class ChatMessage {
        <<type>>
    }
    class UiChunk {
        <<type>>
    }
    class ChatApprovalStatus {
        <<type>>
    }
    MessageMutations --> ChatMessage : inspects
    MessageMutations --> UiChunk : reads and creates
    MessageMutations --> ChatApprovalStatus : narrows
    ChatStreamReducer --> MessageMutations : uses
```

## Approval State Semantics

The module treats `pending` as an unresolved state and every defined non-`pending` status as answered. `resolutionChunks` then maps the answer into protocol events:

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Approved: approved
    Pending --> Rejected: cancelled or other non-pending status
    Approved --> [*]
    Rejected --> [*]
```

For rejected resolutions, the tool output is explicitly denied. This prevents a tool call from appearing successful when an approval was cancelled or otherwise refused.

## Operational Considerations

### Determinism and Collisions

`nextId` is intentionally local and lightweight. Its identifier includes a timestamp and random suffix, but callers should not use it as a server-issued identity or as a security token.

### Bounded Deduplication

A content-window check is not a universal duplicate detector. It is appropriate for recent replayed rows, especially when the transport has no sequence number. Callers should retain stronger sequence or event identifiers when the transport provides them.

### Batch Approvals

When an approval request belongs to a batch, `knownApprovalAnswer` prefers the batch status over the individual card status. Callers should therefore provide the complete known-status map when reconciling history or cross-dialog state.

### Unknown Statuses

The source handles `pending` and `approved` explicitly. Any other non-pending status follows the rejected path. This preserves the safety property that unrecognized resolved states cannot authorize tool output.

### Optional Resolver Metadata

`resolvedByName` is included only when truthy. A null or empty value does not create an empty metadata field, keeping generated chunks compact and avoiding a claim about who resolved the approval.

## Testing Guidance

Tests for this module should focus on observable values and chunk order rather than framework behavior:

- Verify that `nextId` prefixes identifiers with the requested role and produces distinct values for rapid successive calls.
- Verify that `hasRecentMessage` matches inside the requested tail and does not inspect older rows outside it.
- Verify that `isAnsweredStatus` rejects both `undefined` and `pending`.
- Verify that batch answers take precedence over individual approval answers.
- Verify that `resolutionChunks` returns the correct chunk count and order for pending, approved, cancelled, and other rejected statuses.
- Verify that resolver metadata is copied to both the offer and response when supplied.
- Verify that cancelled responses use `APPROVAL_CANCELLED` and all rejected resolutions include `tool-output-denied`.

## Summary

Message Mutations provides the reducer-facing primitives that keep streamed chat state consistent under rapid message creation, replayed events, persisted approval state, and cross-dialog resolution updates. Its small pure functions make the mutation policy explicit while leaving rendering, transport management, and state ownership to the surrounding chat stream architecture.

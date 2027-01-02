# Message Mutations

The Message Mutations module provides framework-free helpers used by the chat streaming reducer to create message identifiers, detect replayed messages, interpret approval state, and synthesize UI chunks for approval resolutions. It is implemented in the OpenFrame frontend core library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

Source implementation: [message-mutations.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/message-mutations.ts)

## Purpose and Scope

Message Mutations sits beside the chat stream reducer's primary message-application logic. It does not render UI, access React state, schedule work, or communicate with the network. Instead, it supplies deterministic decision points and normalized chunks for reducer operations:

- Generate identifiers for user and assistant rows.
- Detect recent duplicate messages within bounded content windows.
- Distinguish unresolved approval state from an answered state.
- Resolve an approval using batch state before individual approval state.
- Convert an approval status learned outside the live stream into the stream-shaped chunks expected by downstream processing.

The module is intentionally small and side-effect free apart from the randomness and clock access required by `nextId`.

## Architectural Position

The module belongs to the `chat-stream` area of OpenFrame frontend core. The surrounding stream implementation owns reducer state, streaming transport, delta batching, and dialog storage. Message Mutations supplies reusable policies to that orchestration layer rather than owning the orchestration itself.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame frontend core"]
    Core --> Stream["Chat stream orchestration"]
    Stream --> Reducer["Chat stream reducer"]
    Reducer --> Mutations["Message Mutations"]
    Mutations --> Protocol["Chat protocol types"]
    Mutations --> ApprovalTypes["Approval status types"]
    Stream --> Transport["SSE or other stream transport"]
    Stream --> Delta["Delta batching"]
```

The module depends on protocol-level contracts from the library:

- `ChatMessage` is the message-row shape inspected by `hasRecentMessage`.
- `UiChunk` is the discriminated union used by approval and escalation chunks.
- `ChatApprovalStatus` defines `pending`, `approved`, `cancelled`, and other non-pending outcomes.
- `ChatApprovalRuleScope` carries the rule scope associated with an approval.
- `APPROVAL_CANCELLED` is the canonical cancellation reason emitted for cancelled approvals.

## Public API

| Export | Signature | Responsibility |
|---|---|---|
| `nextId` | `nextId(role: 'user' \| 'assistant'): string` | Creates a role-prefixed message identifier using the current time and a random suffix. |
| `CONTENT_DEDUP_WINDOW` | `4` | Default bounded window for realtime user/direct message replay checks. |
| `SYSTEM_DEDUP_WINDOW` | `10` | Larger bounded window for system-message replay checks. |
| `hasRecentMessage` | `hasRecentMessage(prev, predicate, window): boolean` | Searches only the most recent `window` rows for a matching message. |
| `isAnsweredStatus` | `isAnsweredStatus(status): status is ChatApprovalStatus` | Returns true for any defined approval status other than `pending`. |
| `knownApprovalAnswer` | `knownApprovalAnswer(known, chunk): { id, status } \| null` | Finds an already-known answer, preferring an approval batch over an individual approval. |
| `resolutionChunks` | `resolutionChunks(id, status, resolvedByName?, approvedRuleScope?): UiChunk[]` | Produces escalation and approval-result chunks for an externally learned resolution. |

## Identifier Generation

`nextId` produces identifiers in the form `role-timestamp-random`, where `role` is either `user` or `assistant`. The timestamp provides ordering information, while the five-character base-36 suffix reduces collisions when multiple rows are created during the same millisecond.

The helper is designed for the common send path in which a user message and an assistant placeholder may be created back-to-back. It does not guarantee cryptographic uniqueness and should be treated as a client-side row identifier, not as a durable server identity.

```mermaid
sequenceDiagram
    participant Sender as "Message sender"
    participant Id as "nextId"
    participant Reducer as "Chat stream reducer"
    Sender->>Id: Request user identifier
    Id-->>Sender: user-timestamp-random
    Sender->>Id: Request assistant identifier
    Id-->>Sender: assistant-timestamp-random
    Sender->>Reducer: Insert user row and assistant placeholder
```

## Bounded Replay Detection

### `hasRecentMessage`

`hasRecentMessage` applies a caller-provided predicate to only the last `window` entries of an immutable message list. It scans backward from the newest row and returns immediately when a match is found.

The bounded search is deliberate. Realtime chunks can replay rows already visible in the interface, but an unbounded search would make every new chunk increasingly expensive and could suppress legitimate older messages. The helper is the final content-window layer for transports that do not provide sequence numbers; sequence-aware deduplication remains the responsibility of the stream reducer.

The search behaves as follows:

1. Calculate `start` as the greater of zero and `prev.length - window`.
2. Iterate from the newest message toward `start`.
3. Apply `predicate` to each candidate.
4. Return `true` on the first match.
5. Return `false` when the bounded range is exhausted.

A non-positive window produces no candidates because the calculated start is at the end of the list. A window larger than the list checks the entire list.

### Deduplication Windows

`CONTENT_DEDUP_WINDOW` is four rows and is intended for realtime user or direct-message content. `SYSTEM_DEDUP_WINDOW` is ten rows and gives system messages a wider replay-detection range. These constants express policy for callers; `hasRecentMessage` itself remains generic and does not choose a window.

```mermaid
flowchart TD
    Chunk["Incoming realtime chunk"] --> Sequence["Sequence-aware checks"]
    Sequence -->|"No sequence protection"| Window["Select content or system window"]
    Window --> Recent["hasRecentMessage"]
    Recent -->|"Match in bounded rows"| Drop["Suppress replay"]
    Recent -->|"No match"| Apply["Apply message mutation"]
    Sequence -->|"Already identified"| Drop
```

## Approval State Interpretation

### `isAnsweredStatus`

`isAnsweredStatus` is a type guard that returns true only when a status is defined and is not `pending`. `pending` is intentionally not interpreted as an answer: it indicates that the approval remains unresolved and should not produce an approval decision.

Because the helper narrows the value to `ChatApprovalStatus`, callers can safely use the result when constructing approval responses or returning known-answer records.

### `knownApprovalAnswer`

Approval requests can be answered individually or as part of a batch. `knownApprovalAnswer` encodes the precedence rule for replayed cards and historical messages:

1. Read `chunk.approvalDescriptor.batchId`.
2. If a batch ID exists and has a non-pending status in `known`, return the batch ID and status.
3. Otherwise inspect `known[chunk.approvalId]`.
4. Return the individual approval answer when it is non-pending.
5. Return `null` when neither source contains an answered status.

The batch answer takes precedence because the batch is the unit that was answered. This prevents a card from appearing unresolved when its containing batch has already been approved or rejected.

```mermaid
flowchart TD
    Request["Tool approval request"] --> BatchId["Read batch ID"]
    BatchId --> BatchKnown{{"Answered batch status?"}}
    BatchKnown -->|"Yes"| BatchResult["Return batch ID and status"]
    BatchKnown -->|"No"| CardKnown{{"Answered card status?"}}
    CardKnown -->|"Yes"| CardResult["Return approval ID and status"]
    CardKnown -->|"No"| Unknown["Return null"]
```

## Resolution Chunk Construction

### `resolutionChunks`

`resolutionChunks` normalizes a resolution learned outside the active stream. Examples include a parked approval map, persisted approval state, or another side of the same dialog. It always begins with a `data-escalation-offer` chunk, then adds result chunks based on the status.

The `id` identifies either one approval or a complete approval batch. The helper does not determine whether the ID refers to a card or a batch; the caller and downstream protocol semantics provide that meaning.

### Pending Resolution

For `pending`, the function returns only the escalation offer:

- `type`: `data-escalation-offer`
- `id`: the supplied approval or batch ID
- `data.status`: `pending`
- `data.resolvedByName`: included only when a truthy resolver name is supplied

No approval response is emitted because pending is not a decision.

### Approved Resolution

For `approved`, the function returns:

1. The escalation offer with the approved status.
2. A `tool-approval-response` with `approvalId` set to the supplied ID and `approved: true`.

When provided, `resolvedByName` is added under `toolMetadata`. When `approvedRuleScope` is present, it is also added under `toolMetadata.approvedRuleScope`. The approved rule scope is therefore preserved only on the positive approval response.

### Rejected or Cancelled Resolution

For every non-pending, non-approved status, the function returns:

1. The escalation offer.
2. A `tool-approval-response` with `approved: false`.
3. A `tool-output-denied` chunk whose `toolCallId` is the supplied ID.

When the status is `cancelled`, the response also includes the protocol constant `APPROVAL_CANCELLED` as its `reason`. Other negative statuses do not receive that cancellation-specific reason. `resolvedByName`, when present, is retained in `toolMetadata` on the response.

```mermaid
flowchart TD
    Resolve["External approval resolution"] --> Offer["Create escalation offer"]
    Offer --> Status{{"Status?"}}
    Status -->|"pending"| Pending["Return offer only"]
    Status -->|"approved"| ApprovedResponse["Add approved response"]
    ApprovedResponse --> Scope{{"Rule scope supplied?"}}
    Scope -->|"Yes"| PreserveScope["Attach approved rule scope"]
    Scope -->|"No"| ApprovedDone["Return offer and response"]
    PreserveScope --> ApprovedDone
    Status -->|"Other non-pending status"| DeniedResponse["Add denied response"]
    DeniedResponse --> Cancelled{{"Status is cancelled?"}}
    Cancelled -->|"Yes"| CancelReason["Attach canonical cancellation reason"]
    Cancelled -->|"No"| DeniedOutput["Add tool-output-denied"]
    CancelReason --> DeniedOutput
```

## Chunk Shapes by Status

| Status category | Chunks returned | Important fields |
|---|---|---|
| `pending` | Escalation offer | `data.status` is `pending`; no decision response. |
| `approved` | Escalation offer, approval response | `approved: true`; optional resolver metadata and rule scope. |
| Cancelled | Escalation offer, denied response, denied output | `approved: false`; cancellation reason; denied output for the tool call. |
| Other answered negative status | Escalation offer, denied response, denied output | `approved: false`; optional resolver metadata; no cancellation-specific reason. |

## End-To-End Stream Interaction

The following flow shows how the helpers cooperate without owning the reducer. The exact reducer action names are intentionally omitted because Message Mutations exposes policies and chunk builders rather than a public action protocol.

```mermaid
sequenceDiagram
    participant Transport as "Chat transport"
    participant Reducer as "Chat stream reducer"
    participant Dedup as "hasRecentMessage"
    participant Approval as "Approval helpers"
    participant Messages as "Message state"
    Transport->>Reducer: Deliver message or UI chunk
    Reducer->>Dedup: Check bounded replay window
    alt Replay found
        Dedup-->>Reducer: true
        Reducer->>Messages: Keep existing row
    else New content
        Dedup-->>Reducer: false
        Reducer->>Messages: Apply message update
    end
    Reducer->>Approval: Inspect known approval or external resolution
    Approval-->>Reducer: Answer or normalized resolution chunks
    Reducer->>Messages: Apply resulting UI chunks
```

## Invariants and Edge Cases

- `nextId` accepts only `user` and `assistant` roles at the type level.
- `nextId` does not use a shared counter. Uniqueness relies on the timestamp plus random suffix, so consumers should not treat IDs as strictly sequential.
- `hasRecentMessage` never mutates `prev` and never evaluates messages outside the requested window.
- A `pending` status is never considered answered by `isAnsweredStatus` or `knownApprovalAnswer`.
- Batch approval state overrides card approval state when both are available and answered.
- `resolutionChunks` always emits an escalation offer, including for pending resolutions.
- `approvedRuleScope` is emitted only for approved responses.
- The cancellation reason is emitted only when `status === 'cancelled'`.
- A negative resolution emits `tool-output-denied`, ensuring downstream tool state reflects that execution was denied.
- Optional resolver metadata is omitted rather than emitted with an empty value.

## Runtime and Maintenance Guidance

When changing this module, preserve the discriminated-union shapes expected by chat stream processing. Changes to `resolutionChunks` affect replay recovery, historical-message hydration, approval cards, and tool-output state simultaneously. Changes to deduplication constants alter how aggressively the interface suppresses replayed rows.

Recommended checks for modifications include:

1. Verify generated IDs retain their role prefix and remain distinct for back-to-back calls.
2. Test bounded searches with empty lists, windows larger than the list, zero-sized windows, and matches at both window boundaries.
3. Test approval lookup with answered batch state, answered card state, pending state, and no known state.
4. Assert exact chunk ordering for pending, approved, cancelled, and other negative statuses.
5. Confirm optional `resolvedByName` and `approvedRuleScope` fields are placed only on the intended chunks.
6. Confirm cancellation uses the shared `APPROVAL_CANCELLED` protocol value rather than a local string.

## System Fit

Message Mutations is a protocol adapter and reducer-support module. It connects the stream's operational concerns—replays, placeholders, and out-of-band approval state—to the stable chat protocol representation used by the rest of the frontend core library. Keeping these operations framework-free makes them straightforward to reuse from reducer code, historical-message processing, dialog recovery, and tests without introducing rendering or transport dependencies.

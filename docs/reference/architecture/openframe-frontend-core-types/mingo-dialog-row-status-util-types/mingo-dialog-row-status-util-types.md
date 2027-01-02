# Mingo Dialog Row Status Util Types

The Mingo Dialog Row Status Util Types module defines the normalized state and status-selection logic used to represent a Mingo conversation in a chat-list row. It combines server-side stream and approval metadata with the open conversation's live phase and message history, then reduces that state to the visual status understood by the Mingo chat-list UI.

The module is intentionally small and pure. It does not fetch data, mutate a store, render UI, or subscribe to a transport. Its responsibility is to make row-status decisions deterministic and consistent between the list query and the currently open chat.

**Source:** [dialog-row-status.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/utils/dialog-row-status.ts)

## Module Position

The module belongs to the Mingo utilities area of the OpenFrame OSS Frontend application. The module tree identifies one exported core type, `DialogRowState`, while the source file also contains the row-state constructors and the final status reducer.

```mermaid
flowchart LR
    ServerData["Mingo Dialog List Data"] --> ServerState["serverRowState"]
    OpenStream["Open Chat Stream"] --> LiveState["liveRowState"]
    Messages["Chat Message Parts"] --> LiveState
    ServerState --> StatusReducer["dialogRowStatus"]
    LiveState --> StatusReducer
    StatusReducer --> RowStatus["Mingo Dialog Row Status"]
```

At runtime, the application can use the server-derived path for rows that are not open and the live-derived path for the open row. Both paths produce the same `DialogRowState` shape before status presentation is selected.

## Responsibilities

The Mingo Dialog Row Status Util Types module has four closely related responsibilities:

1. Define `DialogRowState`, the shared internal representation of row activity.
2. Convert persisted dialog metadata into row state with `serverRowState`.
3. Reconstruct live approval state from the open thread with `liveRowState`.
4. Apply precedence rules with `dialogRowStatus` to return `working`, `approval`, `unread`, or no status.

The module does not decide how a status is styled. The returned `MingoDialogStatus` value is supplied by the frontend core chat component contract.

## Architecture Overview

```mermaid
flowchart TD
    Inputs["Row State Inputs"] --> ServerPath["Server Path"]
    Inputs --> LivePath["Live Path"]
    ServerPath --> RowState["DialogRowState"]
    LivePath --> RowState
    RowState --> Priority["Status Priority"]
    Priority --> Working["working"]
    Priority --> Approval["approval"]
    Priority --> Unread["unread"]
    Priority --> Empty["undefined"]
```

### Core Data Model

`DialogRowState` contains three fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `streaming` | `boolean` | The row represents a dialog whose response stream is active. |
| `awaitingApproval` | `boolean` | The dialog is waiting for an approval action. |
| `approvalRequestId` | `string \| undefined` | The known approval request identifier, when the row is waiting on one. |

`approvalRequestId` is informational and correlational. It does not affect the final status priority directly; `awaitingApproval` does.

## Server-Derived State

`serverRowState` accepts only the relevant fields of `MingoDialogNode`: `streamState` and `pendingApproval`. This narrow `Pick` keeps the utility independent of the rest of the dialog-node shape.

Its mapping is:

| Server value | Row-state result |
| --- | --- |
| `streamState === 'STREAMING'` | `streaming: true` |
| Any other stream state | `streaming: false` |
| A truthy `pendingApproval` | `awaitingApproval: true` and `approvalRequestId: pendingApproval.id` |
| No pending approval | `awaitingApproval: false` and no request identifier |

```mermaid
flowchart TD
    Node["MingoDialogNode Projection"] --> StreamCheck{{"streamState is STREAMING?"}}
    StreamCheck -->|"yes"| StreamingTrue["streaming = true"]
    StreamCheck -->|"no"| StreamingFalse["streaming = false"]
    Node --> ApprovalCheck{{"pendingApproval exists?"}}
    ApprovalCheck -->|"yes"| ApprovalTrue["awaitingApproval = true"]
    ApprovalCheck -->|"yes"| RequestId["copy pendingApproval.id"]
    ApprovalCheck -->|"no"| ApprovalFalse["awaitingApproval = false"]
```

This path reflects what the list query last observed. It does not inspect message parts, so it cannot independently reconcile multiple approval cards in a thread.

## Live-Derived State

`liveRowState` accepts a stream `phase` and the open thread's immutable `ChatMessage` array. It marks the conversation as streaming whenever the phase is anything other than `idle`.

Approval detection is delegated to the private `pendingApprovalIn` helper:

1. Flatten every message's `parts` array.
2. Keep tool parts using `isToolPart`.
3. Identify non-pending approval parts and collect their identifiers in a `Set`.
4. Find the first pending approval whose identifier is not already resolved.
5. Return that approval's identifier, or report that the thread is not waiting.

This accounts for batched approval cards that remain in the thread after another copy of the same request has reached a terminal status.

```mermaid
flowchart TD
    Thread["ChatMessage[]"] --> Parts["Flatten message parts"]
    Parts --> ToolParts["Keep tool parts"]
    ToolParts --> Resolved["Collect resolved approval IDs"]
    ToolParts --> Pending["Find pending approval"]
    Resolved --> Reconcile["Exclude resolved IDs"]
    Pending --> Reconcile
    Reconcile --> Match{{"Unresolved pending approval?"}}
    Match -->|"yes"| Waiting["awaitingApproval = true"]
    Match -->|"no"| NotWaiting["awaitingApproval = false"]
```

### Approval Reconciliation

Approval status is not inferred from the existence of a tool part alone. The helper uses the imported protocol functions:

- `isToolPart` narrows message parts to tool parts.
- `approvalStatusOf` reads whether an approval is pending or resolved.
- `approvalIdOfPart` provides the identifier used to reconcile copies of a request.

A pending part is considered actionable only when no non-pending part with the same approval identifier exists. Consequently, a stale pending card does not keep the row in approval status after another copy has resolved the request.

## Status Selection

`dialogRowStatus` converts `DialogRowState` and an optional `unread` flag into the `MingoDialogStatus` value expected by the chat UI.

The precedence is strict:

1. `streaming` produces `working`.
2. Otherwise, `awaitingApproval` produces `approval`.
3. Otherwise, `unread` produces `unread`.
4. If none apply, the function returns `undefined`.

```mermaid
flowchart TD
    State["DialogRowState plus unread"] --> Streaming{{"streaming?"}}
    Streaming -->|"yes"| Working["Return working"]
    Streaming -->|"no"| Approval{{"awaitingApproval?"}}
    Approval -->|"yes"| ApprovalStatus["Return approval"]
    Approval -->|"no"| Unread{{"unread?"}}
    Unread -->|"yes"| UnreadStatus["Return unread"]
    Unread -->|"no"| NoStatus["Return undefined"]
```

### Why Statuses Have Precedence

The precedence communicates the most immediate state of the conversation:

- A streaming response is actively doing work, so `working` suppresses both approval and unread indicators.
- An approval request requires user action, so `approval` is shown when the conversation is not streaming.
- `unread` is a retrospective signal and is shown only when the conversation is neither working nor awaiting approval.

This follows the source comment's intended behavior: activity indicators describe what the chat is doing now, while the unread glyph describes what happened while the user was away.

## Component Interaction

```mermaid
sequenceDiagram
    participant List as Dialog List Query
    participant Open as Open Chat Stream
    participant Utility as Row Status Utility
    participant UI as Chat List Row
    List->>Utility: serverRowState(streamState, pendingApproval)
    Open->>Utility: liveRowState(phase, messages)
    Utility->>Utility: Reconcile approval parts
    Utility->>UI: dialogRowStatus(state, unread)
    UI-->>UI: Render status indicator
```

The two state constructors are alternative sources for the same normalized state. The utility does not merge server and live state itself; its caller should choose the source appropriate to the row being displayed.

## API Reference

### `DialogRowState`

```typescript
interface DialogRowState {
  streaming: boolean;
  awaitingApproval: boolean;
  approvalRequestId?: string;
}
```

The interface is private to the application package according to the indexed code graph. It is nevertheless the central contract shared by the functions in this file.

### `serverRowState`

```typescript
function serverRowState(
  node: Pick<MingoDialogNode, 'streamState' | 'pendingApproval'>,
): DialogRowState
```

Use this function when the caller has dialog-list data and needs a row state without loading the full message history.

### `liveRowState`

```typescript
function liveRowState(
  phase: string,
  messages: readonly ChatMessage[],
): DialogRowState
```

Use this function for the open chat, where the stream phase and message parts provide fresher information than the last list-query snapshot.

### `dialogRowStatus`

```typescript
function dialogRowStatus(
  state: DialogRowState,
  unread = false,
): MingoDialogStatus | undefined
```

Use this function at the presentation boundary. Treat `undefined` as the absence of a row status rather than as an error.

## Dependencies

The source imports protocol and UI contracts from the published `@flamingo-stack/openframe-frontend-core` package:

| Dependency | Role in this module |
| --- | --- |
| `chat-protocol` | Supplies `ChatMessage`, `MingoDialogNode`, `isToolPart`, `approvalStatusOf`, and `approvalIdOfPart`. |
| `components/chat` | Supplies the `MingoDialogStatus` return type. |

The repository ecosystem records the frontend core package as an upstream npm dependency pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The utility relies on the package's protocol semantics, especially the distinction between pending and resolved approval parts.

## Behavioral Examples

| Input condition | Result |
| --- | --- |
| Server stream state is `STREAMING` | `{ streaming: true, awaitingApproval: false }` unless server approval metadata is also present |
| Server row has `pendingApproval.id = "req-1"` | `{ streaming: false, awaitingApproval: true, approvalRequestId: "req-1" }` |
| Live phase is `"idle"`, with no unresolved pending approval, unread is `true` | `unread` |
| Live phase is non-`idle`, with an unresolved pending approval | `working` because streaming has priority |
| Idle live phase with an unresolved pending approval | `approval` |
| Idle live phase with only a resolved approval copy | No approval status; `unread` may still be returned |
| Idle, no approval, and not unread | `undefined` |

## Maintenance Guidance

When changing this module:

- Preserve the distinction between server-derived and live-derived state. The server path intentionally avoids message inspection.
- Keep approval reconciliation identifier-based so batched or duplicated approval cards do not create false waiting indicators.
- Update status precedence deliberately; changing it changes the meaning of the chat-list row.
- Keep `approvalRequestId` optional because not every approval source is known at the point where state is constructed.
- Preserve readonly input handling for live messages to prevent accidental mutation assumptions.
- Validate changes against both an active stream and an idle thread containing pending and resolved copies of the same approval request.

The indexed code graph reports no visible callers or tests for the private interface, but the graph coverage is partial; an empty result does not prove that no caller exists. The source file remains the authoritative implementation reference.

## Summary

Mingo Dialog Row Status Util Types is a normalization boundary between Mingo dialog data and chat-list presentation. `serverRowState` captures the list snapshot, `liveRowState` reconstructs the open conversation's current activity and approval state, and `dialogRowStatus` applies the user-facing priority of working, approval, and unread indicators. Together, these pure functions keep row status behavior consistent while isolating protocol-specific approval reconciliation from UI rendering.

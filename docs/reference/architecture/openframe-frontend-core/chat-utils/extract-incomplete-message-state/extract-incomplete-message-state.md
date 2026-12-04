# Extract Incomplete Message State

## Overview

The Extract Incomplete Message State module determines whether the trailing assistant turn in a chat thread is unfinished and, separately, whether the agent is actively working. It is implemented by the OpenFrame frontend core library and consumed at runtime by the OpenFrame frontend application's web surfaces.

The module protects conversation continuity across realtime connections. Given stored chat messages, it identifies resumable work such as an executing tool, an unresolved approval, or an active context compaction. It returns the minimal state required by the chat stream reducer: whether the agent is busy. An unfinished turn that is waiting for the user remains resumable but does not display an activity indicator.

Source implementation: [extract-incomplete-message-state.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/extract-incomplete-message-state.ts)

## Module Responsibilities

The module has four responsibilities:

- Inspect the trailing consecutive run of assistant messages rather than only the final message row.
- Flatten that run into one ordered list of chat parts so a pending artifact in an earlier assistant bubble is not missed.
- Classify tool, escalation, and compaction parts as complete, incomplete-but-idle, or incomplete-and-working.
- Produce reducer-compatible initialization extras for reconnect and resume flows.

It deliberately does not infer incompleteness from truncated text or reasoning. Stored text does not carry enough information to distinguish a cut-off stream from a completed message, so treating every trailing text part as resumable would incorrectly resume ordinary conversations.

## Architecture Overview

The module sits between persisted chat history and the chat stream reducer. It consumes the shared chat protocol types and approval-state helpers, then returns a narrow `InitializeExtras`-compatible result.

```mermaid
flowchart LR
    History["Stored Chat Messages"] --> Extractor["Extract Incomplete Message State"]
    Protocol["Chat Protocol Types"] --> Extractor
    Approval["Approval State Helpers"] --> Extractor
    Extractor --> State["Incomplete Message State"]
    State --> Reducer["Chat Stream Reducer Initialization"]
    State --> Activity["Composer And Activity State"]
```

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact. The application uses the library's chat model and reducer contracts rather than maintaining a second interpretation of incomplete turns.

## Public API

### `extractIncompleteTailState`

```typescript
extractIncompleteTailState(
  messages: readonly ChatMessage[] | undefined,
): IncompleteMessageState | undefined
```

The function returns one of three outcomes:

| Result | Meaning |
| --- | --- |
| `undefined` | There is no trailing assistant run, or that run contains no resumable work. |
| `{}` | The assistant turn is unfinished but waiting for user input, such as a pending approval or escalation decision. |
| `{ agentBusy: true }` | The assistant turn is unfinished and the agent is actively working. |

`IncompleteMessageState` is defined as a selection of the reducer's initialization extras:

```typescript
type IncompleteMessageState = Pick<InitializeExtras, 'agentBusy'>;
```

Hosts can pass the result directly to `reducer.initializeWithState(messages, extras)`. The empty object is intentional: it preserves the fact that the turn is incomplete without falsely marking the agent as busy.

### `isCompactingTail`

```typescript
isCompactingTail(
  messages: readonly ChatMessage[] | undefined,
): boolean
```

This helper answers the narrower UI question of whether the final message part is an active context compaction. It returns `true` only when:

1. A final message exists.
2. The final message has the `assistant` role.
3. Its final part has type `data-context-compaction`.
4. That part has status `started`.

The helper is used to lock the composer while compaction is running. Unlike `extractIncompleteTailState`, it intentionally checks only the final part of the final message because its purpose is to identify the visible tail lock, not to discover every resumable artifact in the assistant run.

## Tail Detection

`extractIncompleteTailState` first handles empty or missing history. It then walks backward while messages have the `assistant` role. If the newest row is not an assistant message, the function returns `undefined`: a trailing user or other non-assistant row indicates that the previous assistant turn has closed.

All parts from the trailing assistant run are flattened in chronological order. This matters because one logical backend turn can be split into multiple assistant bubbles, for example:

1. A preamble assistant bubble.
2. An approval card in a second bubble.
3. A continuation or tool result in a later bubble.

A last-message-only check could miss the approval or executing tool in the earlier bubble.

```mermaid
flowchart TD
    Start["Messages Provided"] --> Empty{{"Empty Or Missing?"}}
    Empty -->|"Yes"| NoState["Return Undefined"]
    Empty -->|"No"| Walk["Walk Back Over Assistant Messages"]
    Walk --> AssistantRun{{"Trailing Assistant Run Found?"}}
    AssistantRun -->|"No"| NoState
    AssistantRun -->|"Yes"| Flatten["Flatten Parts In Chronological Order"]
    Flatten --> Inspect["Inspect Each Part"]
    Inspect --> Result["Return Incomplete State Or Undefined"]
```

## Part Classification

The internal classifier evaluates each part and maintains two flags:

- `incomplete`: at least one part leaves the turn unfinished.
- `agentBusy`: at least one unfinished part represents active agent work.

A result is emitted only when `incomplete` is true. If it is true and no active work was found, the result is `{}`; otherwise it is `{ agentBusy: true }`.

### Dynamic Tool Parts

Tool parts use both their own state and, when present, their approval batch. A batch represents the rows of one approval card, so the state of one row cannot always be interpreted independently.

| Tool state or condition | Incomplete | Agent busy | Interpretation |
| --- | ---: | ---: | --- |
| `output-available` | No | No | The tool completed successfully. |
| `output-error` | No | No | The tool ended with an error. |
| `output-denied` | No | No | The tool was denied. |
| `approval-requested` | Yes | No | The user must respond. |
| `input-available` without a batch | Yes | Yes | A tool run has no result and is executing. |
| `input-available` in a denied batch | No | No | The batch was denied, so no work should resume. |
| `input-available` in a pending batch | Yes | No | The agent is blocked on approval. |
| `input-available` in a non-pending batch | Yes | Yes | The tool is still working. |
| `approval-responded` with approval not granted | No | No | The request did not authorize work. |
| `approval-responded` approved, with a batch or as the final part | Yes | Yes | Approved work remains active. |
| `approval-responded` approved, before later work in a single request | No | No | Later work demonstrates that the request already ran. |

This separation is central to the module's behavior: incomplete does not mean busy. A pending approval keeps the message actionable but must not cause a spinner while the agent waits for the user.

### Escalation Offers

A `data-escalation-offer` with status `pending` is incomplete, but it never sets `agentBusy`. The agent is waiting for the user's decision. If the offer is approved, the agent proceeds silently rather than resuming an active computation represented by this part.

### Context Compaction

A `data-context-compaction` part with status `started` is both incomplete and busy. Compaction is agent-owned work, so it should resume after reconnect and keep the activity state active.

### Parts That Close or Cannot Resume a Turn

The following parts are explicitly treated as complete for this purpose:

- `text`
- `reasoning`
- `source-url`
- `source-document`
- `file`
- `data-record-cards`
- `data-ask`
- `data-ticket-escalated`
- `data-ticket-event`
- `data-error`
- `data-suggestions`
- `data-email`

The explicit exhaustive switch is a maintenance safeguard. If the chat protocol adds a new part type, the TypeScript `never` checks force the classifier to make an intentional decision instead of silently treating the new part as completed.

## State-Resolution Flow

```mermaid
flowchart TD
    Parts["Flattened Assistant Parts"] --> PartType{{"Part Type"}}
    PartType -->|"Dynamic Tool"| Tool["Evaluate Tool And Approval Batch"]
    PartType -->|"Pending Escalation"| Escalation["Incomplete And Idle"]
    PartType -->|"Started Compaction"| Compaction["Incomplete And Busy"]
    PartType -->|"Other Explicitly Complete Type"| Complete["No State Change"]
    Tool --> ToolState{{"Tool Leaves Work Open?"}}
    ToolState -->|"No"| Complete
    ToolState -->|"Yes, Waiting"| Escalation
    ToolState -->|"Yes, Working"| Working["Set Incomplete And Agent Busy"]
    Escalation --> More["Inspect Remaining Parts"]
    Compaction --> More
    Working --> More
    Complete --> More
    More --> Final{{"Any Incomplete Part?"}}
    Final -->|"No"| Undefined["Return Undefined"]
    Final -->|"Yes, Busy Found"| Busy["Return Agent Busy True"]
    Final -->|"Yes, Idle Only"| Idle["Return Empty State"]
```

## Reconnect And Resume Flow

The module is designed for a realtime connection boundary. A host can restore persisted messages, extract the tail state, and initialize the reducer with the extracted extras.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Extractor as Extract Incomplete Message State
    participant Reducer as Chat Stream Reducer
    participant Agent as Realtime Agent
    Host->>Extractor: Provide persisted messages
    Extractor->>Extractor: Find trailing assistant run
    Extractor->>Extractor: Classify tools, approvals, and compaction
    Extractor-->>Host: Return undefined, empty state, or busy state
    Host->>Reducer: Initialize messages and extras
    Reducer->>Agent: Resume only when active work is indicated
    Agent-->>Reducer: Deliver subsequent stream events
    Reducer-->>Host: Update conversation and activity state
```

A pending approval follows the same initialization path but does not imply active work. The reducer can preserve the actionable card while the interface avoids showing the agent as busy.

## Dependency Boundaries

The module depends on two groups of contracts:

- **Chat protocol:** `ChatMessage`, `ChatPart`, `ChatToolPart`, `isToolPart`, `approvalBatchIdOf`, and `approvalStatusOf`.
- **Stream reducer:** `InitializeExtras`, which defines the shape accepted during reducer initialization.

It does not perform network requests, mutate messages, persist state, or render UI. Its output is a pure derived value from the supplied message history.

```mermaid
flowchart LR
    ChatProtocol["Chat Protocol"] --> Classifier["Tail State Classifier"]
    ReducerContract["Stream Reducer Initialization Contract"] --> Classifier
    Classifier --> DerivedState["Incomplete Message State"]
    DerivedState --> Reconnect["Reconnect Resume"]
    DerivedState --> Composer["Composer Lock And Activity UI"]
```

The implementation is supplied by the OpenFrame frontend core library at version `0.0.977` through the package preview dependency consumed by this repository. The frontend application assembles that library behavior into its chat runtime.

## Invariants And Edge Cases

- Missing or empty message history always produces `undefined`.
- A final non-assistant message always produces `undefined`, even if an earlier assistant message contained an unfinished-looking part.
- Multiple adjacent assistant messages are treated as one logical tail.
- A pending approval is incomplete but idle.
- A denied approval batch does not leave resumable work behind.
- Active context compaction is both incomplete and busy.
- Plain text and reasoning never establish resumability by themselves.
- The classifier's exhaustive handling protects reconnect behavior when chat-part types evolve.
- `isCompactingTail` can return `false` while `extractIncompleteTailState` finds another kind of incomplete work; the functions answer different questions.

## Operational Guidance

When changing chat-part states or approval semantics, update the classifier and its exhaustive cases together. In particular:

1. Decide whether the new state leaves the turn incomplete.
2. Decide independently whether it represents active agent work.
3. Consider whether the state belongs to an approval batch and whether sibling rows change its meaning.
4. Check both a single assistant message and a split trailing assistant run.
5. Verify reconnect behavior separately from composer and activity-indicator behavior.

For changes to the reducer initialization contract, keep `IncompleteMessageState` aligned with the reducer's accepted extras. The module intentionally returns a narrow projection instead of duplicating reducer state.

## Summary

Extract Incomplete Message State is the single decision point for determining whether a chat tail can resume after a realtime connection boundary. It combines trailing-run detection, approval-batch interpretation, escalation handling, and compaction tracking while keeping resumability separate from active work. That distinction preserves actionable user decisions without displaying misleading activity, and it allows genuinely running tools or compaction to continue correctly.

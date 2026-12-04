# Tool Part Display

## Introduction

The Tool Part Display module is a pure TypeScript translation layer for chat tool parts. It converts protocol-level tool and progress records into the display-oriented data consumed by chat tool rows and approval cards. The module does not render React components, access the DOM, perform I/O, or mutate chat state.

Its central rule is that display state comes from the tool part itself:

- A tool is executing when its protocol state does not yet contain a final output.
- A tool is executed when its state contains either successful output or an error.
- An approval card is approved when its approval state or execution evidence says that work was approved or actually ran.
- A batch is hidden from the current tier while another approval tier still owns a pending gate.

The implementation is provided by the OpenFrame Frontend Core artifact, `@flamingo-stack/openframe-frontend-core`, consumed by this repository at the pinned preview version recorded in the repository ecosystem metadata. The canonical implementation is [`tool-part-display.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/tool-part-display.ts).

## Responsibilities

The module has four closely related responsibilities:

1. **Build tool-row data** from individual `ChatToolPart` and `ChatProgressRow` values.
2. **Control approval visibility** when approval belongs to a different tier.
3. **Aggregate approval batches** into one card with per-row execution state.
4. **Preserve operational meaning** such as refusal, unknown outcomes, policy review, explanations, and the person who resolved an approval.

The module contains the seven indexed core components listed for Tool Part Display, plus the local `failedBeforeRunning` helper used to identify an input or request failure that occurred before a tool run began.

## Architecture Overview

Tool Part Display sits between the chat protocol and presentation components. Protocol helpers provide normalized access to tool identity, approval identity, approval status, batches, and progress labels. Tool Part Display then emits `ToolExecutionData` or `ApprovalBatchView` values for the consuming chat UI.

```mermaid
flowchart LR
    Protocol["Chat Protocol Parts"] --> Display["Tool Part Display"]
    Progress["Chat Progress Rows"] --> Display
    Approval["Approval Display Policy"] --> Display
    Display --> Rows["Tool Row Data"]
    Display --> Cards["Approval Batch View"]
    Rows --> ChatUI["Chat Tool Rows"]
    Cards --> ChatUI
```

### Inputs

The implementation consumes these conceptual inputs:

- `ChatToolPart`: a tool invocation with name, call ID, input, protocol state, output or error, optional title, and optional tool metadata.
- `ChatProgressRow`: an OpenFrame-owned progress stage with an identifier, stage name, label inputs, and a running or completed state.
- `ChatPart`: the union used when scanning a message for tool parts and approval batches.
- `displayApprovalTypes`: the approval types rendered by the current tier.

### Outputs

The module emits two display models:

- `ToolExecutionData`, representing one tool row or one progress-stage row.
- `ApprovalBatchView`, containing a batch-level status, approval metadata, execution states, and row-level tool-call data.

These are display models rather than protocol records. For example, a successful output is converted to a string, while structured input is converted to a record suitable for argument presentation.

## Tool Row Construction

### `toolExecutionDataOf`

`toolExecutionDataOf(part)` creates a `ToolExecutionData` row from a `ChatToolPart`.

The mapping is as follows:

| Source fact | Display result |
| --- | --- |
| `output-available` or `output-error` state | `type: EXECUTED_TOOL` |
| Any other state | `type: EXECUTING_TOOL` |
| `integratedToolType` | `integratedToolType`, defaulting to an empty string |
| `toolName` | `toolFunction` |
| `toolCallId` | `toolExecutionRequestId` |
| `title` | Optional `toolTitle` |
| `toolExplanation` | Optional explanation |
| `statusLabel` | Optional status label |
| `policyReview` | Optional policy-review data |
| Object input | `parameters` |
| `output-available` | `success: true` and optional serialized `result` |
| `output-error` | `success: false` and `result: errorText` |

Only non-array objects become parameter records. Primitive inputs and arrays are intentionally omitted from `parameters`, preventing the display model from claiming that they are named argument maps.

Output conversion follows a small, predictable rule:

- `null` and `undefined` produce no result field.
- Strings remain unchanged.
- Other values are serialized with `JSON.stringify`.

### `progressExecutionDataOf`

`progressExecutionDataOf(row)` adapts an OpenFrame progress stage to the same row model. It assigns the OpenFrame tool type, uses the stage as the function name, derives a human-readable title with `chatProgressLabel`, and uses the progress-row ID as the execution request ID.

A running stage becomes `EXECUTING_TOOL`. Every non-running stage becomes `EXECUTED_TOOL`; only a `done` stage receives `success: true`. This keeps progress rows aligned with the normal tool-row contract while retaining the distinction between running and completed work.

### `failedBeforeRunning`

`failedBeforeRunning(part)` identifies an output error that happened before a recognizable tool run existed. It returns true only when:

- the part is in `output-error` state,
- there is no approval status,
- there is no title, and
- there is no integrated tool type.

This distinction matters because a pre-run failure should be rendered as an error row, not as a failed execution with a misleading tool identity.

## Approval Visibility And Tier Ownership

### `waitsOnAnotherTier`

A part waits on another tier when its approval status is `pending`, its approval descriptor has an approval type, and `approvalDisplaysInline` says that the current display tier does not render that type inline.

Non-pending approvals never wait under this function. A missing approval type also does not qualify as waiting, because there is no reliable tier ownership to evaluate.

### `toolPartsWaitingOnAnotherTier`

This function filters a mixed `ChatPart` list down to tool parts hidden until another tier responds. Its batch behavior is important:

1. It keeps only tool parts.
2. It finds every batch containing a pending approval owned by another tier.
3. It hides every tool part in those batches, not only the pending row.
4. For unbatched tools, it hides only the individual part that waits on another tier.

The all-rows rule prevents a partially visible approval batch. A batch is displayed as one approval card, so exposing one row while another row is waiting would give an incomplete account of the action being authorized.

```mermaid
flowchart TD
    Parts["Message Parts"] --> Filter["Keep Tool Parts"]
    Filter --> BatchCheck["Find Waiting Batch IDs"]
    BatchCheck --> Hide["Hide Every Row In Waiting Batches"]
    Filter --> SingleCheck["Check Unbatched Waiting Rows"]
    SingleCheck --> Hide
    Hide --> Visible["Remaining Parts Can Be Drawn"]
```

### `holdsApprovalThatRan`

`holdsApprovalThatRan(parts)` answers whether a message already contains approval-backed work that ran. It returns true when any tool part is either:

- explicitly approved, or
- part of a batch with `output-available` state.

The second condition covers batch rows without their own approval gate. The batch card can still say that the row was approved, and re-requesting the message could otherwise run the action twice.

## Approval Batch Aggregation

### `approvalBatchViewOf`

`approvalBatchViewOf(parts)` creates the one card shown for a batch of tool parts. A batch can contain multiple parts with one `batchId`, or a single gated part acting as a batch of one.

The function performs four operations:

1. Finds the first gated part to obtain the shared approval descriptor.
2. Builds an execution map keyed by `toolCallId`.
3. Finds the resolver name, when metadata provides one.
4. Builds one `PendingToolCallData` row for every part and returns the aggregate status.

The card uses the first part's approval ID when available. If no approval ID is available, it falls back to the first part's tool-call ID. This guarantees a stable identifier for the card data even when the protocol record is incomplete.

### Batch Row Data

The private `batchRowOf` helper turns one tool part into a `PendingToolCallData` row.

Approval descriptor fields are preferred for the row's display identity. Fields labeled `title`, `subject`, or `name` are selected first, case-insensitively; otherwise the first non-empty field is used. The resulting title is normally formed as `tool title: record value`.

The row's arguments follow this rule:

- If descriptor fields exist, they become an object keyed by field label.
- If descriptor fields do not exist, the original structured input is used when it is an object.
- If neither is available, arguments are `null`.

The row also carries approval type, approval requirement, explanation, integrated tool type, and policy-review information when available.

## Status Semantics

### Batch Status Precedence

The private `batchStatusOf` function derives one `ChatApprovalPartStatus` from the statuses and execution evidence of all parts. Its precedence is intentionally different from a simple first-status lookup:

1. Any `pending` status makes the batch `pending`.
2. Otherwise, any `approved` status makes the batch `approved`.
3. An `approving` status remains `approving` unless an output-available row proves that work ran; then it becomes `approved`.
4. If no explicit status remains, the first known status is used, defaulting to `approved`.
5. A `failed` or `unknown` answer becomes `approved` when any row ran or is currently running, because the batch did perform approved work even if another gate failed or the final outcome is uncertain.

This model allows one approval card to communicate mixed outcomes: completed rows remain approved, failed rows retain their own failure state, and unknown rows remain distinguishable.

### Per-Row Execution State

The private `executionOf` function produces an `ApprovalBatchExecutionState` for each row when there is meaningful execution evidence:

| Part condition | Execution state |
| --- | --- |
| Approval responded with `approved`, or started input is marked true | `executing` |
| `output-available` | `done`, `success: true`, with optional serialized result |
| `output-error` with `outcomeUnknown` | `done`, `outcomeUnknown: true` |
| Other `output-error` | `done`, `success: false` |
| No recognized execution evidence | No entry |

An error is marked `refused` when the server says an answer was sent, or when no integrated tool type exists. The implementation treats those cases as a refusal or a no-run response rather than a tool failure. Conversely, an error from a recognizable integrated tool remains a failed tool execution.

```mermaid
flowchart TD
    Part["Tool Part"] --> Running{{"Running Evidence?"}}
    Running -->|"Yes"| Executing["Executing"]
    Running -->|"No"| Output{{"Final Output?"}}
    Output -->|"Success"| Succeeded["Done And Successful"]
    Output -->|"Error"| Unknown{{"Outcome Unknown?"}}
    Unknown -->|"Yes"| Uncertain["Done With Unknown Outcome"]
    Unknown -->|"No"| Refused{{"Refused Or No Tool?"}}
    Refused -->|"Yes"| Refusal["Done And Refused"]
    Refused -->|"No"| Failed["Done And Failed"]
    Output -->|"No"| Absent["No Execution Entry"]
```

## End-To-End Display Flow

The normal display path combines filtering, row conversion, and approval aggregation. A consumer first determines which parts belong to the current approval tier. Ordinary tool parts become tool rows; progress rows use the progress adapter; related gated parts are grouped into one approval card.

```mermaid
sequenceDiagram
    participant Message as Chat Message
    participant Policy as Approval Display Policy
    participant Display as Tool Part Display
    participant View as Chat View
    Message->>Policy: Provide tool parts and display approval types
    Policy->>Display: Filter parts waiting on another tier
    Display->>Display: Build tool rows and progress rows
    Display->>Display: Group gated parts into approval batch views
    Display-->>View: Return display data
    View->>View: Render rows and approval cards
```

## Dependencies And Boundaries

The source file imports protocol definitions and helpers from OpenFrame Frontend Core:

- Chat-message helpers identify tool parts, approval IDs, batch IDs, approval statuses, and in-flight answers.
- Progress helpers turn progress rows into human-readable labels.
- Tool type values identify OpenFrame-owned progress stages.
- Chat and message types define the output contracts and approval status vocabulary.
- Approval-display logic determines whether a given approval type is inline for the current tier.

These dependencies are read-only from Tool Part Display's perspective. The module does not call a network client, subscribe to NATS, access a store, or decide whether an approval should be granted. It only interprets facts already present in protocol parts and display policy inputs.

The implementation belongs to the upstream OpenFrame Frontend Core library rather than being defined locally in the OpenFrame OSS Frontend application. Application-level documentation should therefore treat the upstream source as the source of truth for behavior and version changes.

## Edge Cases And Invariants

### Mixed Batch Results

A batch can contain successful, failed, refused, and unknown rows simultaneously. Batch status must not erase row-level execution states. The aggregate status describes approval and overall execution evidence, while each execution entry preserves its own result.

### Output Without A Result

Successful output with `null` or `undefined` does not create an empty result string. Consumers should distinguish an absent result from a serialized empty value.

### Structured Versus Unstructured Input

Only non-array objects are exposed as named parameters or fallback arguments. Arrays and primitive values remain unrepresented in those record-shaped fields.

### Missing Approval Metadata

The batch builder tolerates missing approval descriptors and IDs. It uses an empty approval type when no descriptor is present and falls back to a tool-call ID for the request identifier.

### Hidden Batch Rows

If any row in a batch waits on another tier, every row in that batch is hidden by `toolPartsWaitingOnAnotherTier`. This is an invariant of batch-level rendering, not merely a convenience filter.

### Approval Answer In Flight

`answerPending` is true when any part reports that an approval answer is in flight. This allows the card to show an intermediate state while the server has not yet returned the resulting approval or execution state.

## Testing And Maintenance Guidance

Tests for this module should focus on state combinations rather than rendering snapshots. At minimum, cover:

- running, successful, and failed ordinary tool parts;
- object, array, primitive, null, and undefined inputs or outputs;
- pre-run errors detected by `failedBeforeRunning`;
- inline and non-inline approval types;
- unbatched waiting tools and batches with one waiting row;
- batches with pending, approved, approving, failed, and unknown statuses;
- approved work with a failed sibling row;
- unknown outcomes and refused responses;
- resolver names and in-flight approval answers;
- descriptor field selection for `title`, `subject`, `name`, and fallback fields;
- progress rows in running and done states.

When changing protocol states or approval semantics, update the corresponding mapping and precedence tests together. In particular, changes to `batchStatusOf` can affect whether a previously handled approval is considered safe to retry, while changes to `toolPartsWaitingOnAnotherTier` can change which users see a batch at a given approval tier.

## Summary

Tool Part Display is the semantic boundary between chat protocol state and user-facing tool and approval views. It normalizes individual executions, adapts OpenFrame progress stages, hides work owned by another approval tier, and aggregates multi-tool approvals without losing per-row outcomes. Its pure-function design makes the behavior deterministic and suitable for focused unit tests, while its reliance on upstream protocol helpers keeps state interpretation consistent across OpenFrame chat surfaces.

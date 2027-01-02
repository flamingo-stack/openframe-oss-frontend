# Tool Part Display Utils

## Purpose

The Tool Part Display Utils module is a pure TypeScript presentation boundary for chat tool parts. It converts protocol-level tool state, approval metadata, execution outcomes, and batch information into stable data structures consumed by chat rows and approval cards.

The module does not render React components, access the DOM, or perform network operations. Its job is to answer two related questions consistently:

- What should a tool execution row display?
- What should an approval card display while a tool is pending, executing, completed, refused, or uncertain?

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. The primary source is [`tool-part-display.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/tool-part-display.ts).

## Architectural Position

Tool Part Display Utils sits between the chat protocol model and visual chat components. It reads `ChatPart` and `ChatToolPart` values, delegates protocol-specific lookups to chat-message helpers, and produces `ToolExecutionData` or `ApprovalBatchView` values for presentation code.

```mermaid
flowchart LR
    protocol["Chat Protocol Parts"] --> display["Tool Part Display Utils"]
    approval["Approval Metadata"] --> display
    metadata["Tool Metadata"] --> display
    display --> rows["Tool Execution Rows"]
    display --> cards["Approval Cards"]
    display --> visibility["Tier Visibility Decisions"]
```

The module is deliberately read-only. It derives display state from the part's state and approval data rather than maintaining a second execution state machine.

## Core Responsibilities

### Tool Execution Row Mapping

`toolExecutionDataOf` maps a `ChatToolPart` to `ToolExecutionData`:

- `output-available` becomes an `EXECUTED_TOOL` with `success: true`.
- `output-error` becomes an `EXECUTED_TOOL` with `success: false` and the server error text.
- Other states become an `EXECUTING_TOOL`.
- Tool identity comes from `toolName`, `toolCallId`, and optional integrated-tool metadata.
- Optional title, explanation, policy review, status, and timing fields are preserved when present.
- Object-like input is exposed as `parameters`.
- Non-string output is serialized with `JSON.stringify` so rows receive displayable text.

This keeps row rendering independent of the wire representation of a tool part.

### Argument Normalization

`argsOf` accepts an unknown input and returns it only when it is a non-null object that is not an array. Primitive values, arrays, `null`, and `undefined` are treated as having no object arguments. This prevents display code from incorrectly treating a list or scalar as named tool parameters.

### Approval-Tier Visibility

`waitsOnAnotherTier` determines whether a pending approval belongs to a tier that the current surface does not display inline. `toolPartsWaitingOnAnotherTier` expands that decision to batches:

- A non-batched tool is hidden only when its own approval waits on another tier.
- If one member of a batch waits on another tier, every member of that batch is held back.
- Only tool parts are considered; unrelated chat parts are ignored.

This preserves the invariant that a batch is displayed as one approval card rather than partially exposing its rows.

### Approval Execution Detection

`holdsApprovalThatRan` identifies messages that contain an approval which has already resulted in execution. An explicitly approved part qualifies, as does an output-producing member of a batch. The latter case matters when the batch card represents approval for a row that does not carry a separate approval gate.

### Approval Batch Projection

`approvalBatchViewOf` creates the complete view model for one approval card. It combines a set of tool parts into:

- The approval request identifier.
- The approval type.
- One `PendingToolCallData` row per tool part.
- One execution state per tool call.
- Aggregate approval status.
- Whether an approval answer is still in flight.
- Optional resolver and standing-rule information.

A single gated tool is represented as a batch of one, allowing the card renderer to use one consistent model.

## Data Flow

```mermaid
flowchart TD
    input["ChatToolPart Input"] --> state["Read Part State"]
    state --> row["Build Tool Execution Row"]
    state --> gate["Read Approval Gate"]
    gate --> tier["Resolve Approval Tier"]
    tier --> hidden["Hide Non-Inline Tier"]
    gate --> batch["Group Batch Parts"]
    batch --> executions["Derive Per-Call Execution States"]
    batch --> status["Derive Aggregate Batch Status"]
    batch --> card["Build Approval Batch View"]
    row --> toolrow["Tool Row Presentation"]
    card --> approvalcard["Approval Card Presentation"]
```

## Approval Batch State Model

The batch status is derived from member gates and execution evidence rather than from a single part. The key precedence rules are:

1. Any pending gate makes the batch `pending`.
2. Otherwise, an approved gate makes the batch `approved`.
3. An `approving` batch becomes `approved` if any member already produced output; otherwise it remains `approving`.
4. Failed or unknown outcomes are treated as `approved` when another member demonstrably ran, so a failed row can retain its own error while the card still communicates that approval led to execution.
5. If no member ran, the remaining gate answer determines the final status.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Approved: approved gate or execution evidence
    Pending --> Approving: answer being resolved
    Approving --> Approved: any row produced output
    Approving --> Failed: no row ran and answer failed
    Approving --> Unknown: execution outcome may be unknown
    Approved --> [*]
    Failed --> [*]
    Unknown --> [*]
```

## Execution Outcome Semantics

Each tool call in an approval batch is projected by the internal execution logic used by `approvalBatchViewOf`:

- A responded approval with `approved: true`, or an input-available part marked as started, is `executing`.
- An output-available part is `done` and successful, with serialized result text when available.
- An output-error part with `outcomeUnknown` is `done` but explicitly uncertain.
- An output-error part is marked `refused` when the server indicates an answer was sent or when no integrated tool type identifies a run.
- Parts without enough evidence of execution do not receive an execution entry.

This distinction prevents a refusal or server-side precondition error from being presented as a failed tool run when no tool actually ran.

## Batch Row Construction

Each batch row is created from the part's approval descriptor and metadata:

- The row uses a record field labeled `title`, `subject`, or `name` as its distinguishing display value when available.
- If no preferred record field exists, the first populated descriptor field is used.
- Proposed approval arguments are preferred when available; otherwise descriptor fields, part input, or `null` are used in that order.
- Approval type, tool type, explanation, policy review, and allowed rule scopes are retained when supplied.
- A row title combines the tool title or name with the selected record value when one exists.

This is especially important for batches containing multiple operations of the same tool, such as applying one action to several records.

## Public Components

### `argsOf`

Normalizes unknown tool input into an object of named arguments when possible.

### `toolExecutionDataOf`

Builds the display model for an individual tool execution row, including execution status, parameters, result text, metadata, and timing.

### `waitsOnAnotherTier`

Checks whether a pending approval is assigned to a tier that is not configured for inline display on the current surface.

### `toolPartsWaitingOnAnotherTier`

Returns all tool parts that must be withheld because their own approval, or another member of their batch, belongs to a different approval tier.

### `holdsApprovalThatRan`

Checks whether a message contains an approval that was accepted and resulted, or may have resulted, in execution.

### `approvalBatchViewOf`

Builds the aggregate approval-card view for a set of related tool parts.

### `ApprovalBatchView`

Defines the card-level contract: batch data, aggregate status, optional resolver and rule scope, and the `answerPending` indicator.

### `TicketAssigneeOption`

The module tree also associates `TicketAssigneeOption` with this module. It is a small UI option contract containing a user value, label, and optional image URL. Its implementation lives in the shared [`assignee-dropdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/assignee-dropdown.tsx) source file and is unrelated to the pure tool-part projection logic.

## Integration Contracts

The utility relies on shared contracts from the frontend core library:

- Chat protocol helpers identify tool parts and read approval status, batch IDs, approval IDs, and in-flight answers.
- Message types define `ToolExecutionData`, `ApprovalBatchData`, `PendingToolCallData`, and execution-state shapes.
- Approval display policy determines which approval types render inline.
- Tool metadata supplies explanatory text, policy review, timing, start state, outcome uncertainty, and resolution information.

Consumers should pass the original protocol parts and configured display approval types rather than reconstructing these values locally. Doing so preserves the batch and approval semantics described above.

## Failure And Edge Cases

- A tool can fail before it runs. The source includes a `failedBeforeRunning` helper for this distinction: an output error without approval status, title, or integrated tool identity is a pre-run error row rather than a failed execution with a known tool.
- Empty, `null`, or undefined output does not produce a result string.
- Object output is serialized for display, while string output is retained unchanged.
- Missing approval descriptors are tolerated; the resulting batch uses an empty approval type and still includes available tool-call data.
- A batch can contain rows with different outcomes. Aggregate approval status and per-row execution status are intentionally separate so one failed row does not erase evidence that another row ran.
- A pending answer is represented separately through `answerPending`, allowing the UI to show an in-flight state without changing the underlying approval status prematurely.

## Design Principles

1. **Derive, do not duplicate state.** The protocol part remains the source of truth.
2. **Separate row state from card state.** Individual failures and aggregate approval status answer different presentation questions.
3. **Treat batches atomically for visibility.** A card must not reveal only part of a multi-row approval.
4. **Preserve uncertainty explicitly.** Unknown outcomes are not silently converted into success or refusal.
5. **Keep the core pure.** Rendering, navigation, side effects, and server communication belong to consumers and adjacent layers.

## Source And Version Context

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` npm artifact consumed by OpenFrame OSS Frontend. The repository ecosystem records the dependency through the OpenFrame OSS Library prerelease package reference. Consult the linked source file for the exact implementation at the indexed revision.

# Chat Approval Batch

The Chat Approval Batch module provides the action controls for approving or rejecting a group of pending chat tool calls as one request. It is implemented in the OpenFrame Frontend Core library and used by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module keeps approval decisions consistent across a batch: one approval request identifier is resolved, optional per-tool editor values are collected, standing-approval scopes are offered only when every gated call supports them, and confirmation-name requirements are enforced before an approval can be submitted.

## Module Position

The Chat Approval Batch module is a focused control layer inside the chat component system. It does not execute tools or own the chat transport. Instead, it receives the current batch state and host callbacks, builds a `ChatApprovalOptions` payload, and delegates resolution to the chat host.

```mermaid
flowchart LR
    BatchMessage["Approval Batch Message"] --> BatchActions["Approval Batch Actions"]
    BatchActions --> HostExtensions["Chat Host Extensions"]
    BatchActions --> ApprovalTypes["Approval Batch and Option Types"]
    BatchActions --> Confirmation["Approval Confirmation Helpers"]
    BatchActions --> UiControls["Button and Dropdown Controls"]
    BatchActions --> Resolver["Host Approval or Rejection Handler"]
    Resolver --> ChatState["Chat Message and Stream State"]
```

The implementation is supplied by the OpenFrame OSS Library source file [approval-batch-actions.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/approval-batch-actions.tsx). The frontend consumes the library artifact at the version recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Responsibilities

The module has two public exports:

- `ApprovalBatchActions`, a client-side React component that renders approval and rejection controls.
- `batchRuleScopes`, a pure helper that calculates the standing-approval scopes common to all approval-requiring calls in a batch.

The module is responsible for:

1. Determining whether a batch can offer session-wide or always-on approval.
2. Converting host-owned editor state into `toolCallInputs` entries.
3. Adding an optional rule scope and typed confirmation to the approval request.
4. Preventing duplicate or invalid submissions while processing is underway.
5. Preserving the asynchronous lifecycle by resetting processing state in `finally` blocks.
6. Rendering either a simple Approve button or an Approve dropdown, plus a Reject button.

It is deliberately not responsible for rendering the command previews, execution statuses, explanations, or message layout. Those concerns belong to the surrounding approval-batch message and chat message components.

## Core Components

### Approval Batch Actions

`ApprovalBatchActions` accepts a narrow action-oriented view of the approval message contract and additional state supplied by the host:

| Input | Purpose |
| --- | --- |
| `approvalRequestId` | Identifies the pending approval request sent to the resolver. |
| `editedCalls` | The current tool calls, including any host-edited values and approval metadata. |
| `inputs` | Editor state keyed by `toolExecutionRequestId`. |
| `ruleScopes` | Standing-approval scopes already calculated for the batch. |
| `scopeCall` | A representative call used to customize the scope labels through host extensions. |
| `escalated` | Switches the action styling to the warning variant when the batch is escalated. |
| `isProcessing` and `setIsProcessing` | Coordinates submission state with the parent message. |
| `answerPending` | Keeps controls inert while a previous answer is awaiting server confirmation. |
| `confirmationNames` and `typedName` | Enforces typed-name confirmation when required. |
| `onApprove` and `onReject` | Host callbacks that resolve the approval request. |

The component obtains `useChatHostExtensions()` and uses its optional `approvalRuleScopeLabel` callback to replace the default labels for supported scopes. This allows an embedding host to describe the same backend scopes in product-specific language without changing the action logic.

### Batch Rule Scope Calculation

`batchRuleScopes(calls)` applies the following policy:

1. Remove calls where `requiresApproval` is false.
2. Return no scopes when there are no gated calls.
3. Keep the canonical order: `SESSION`, then `ALWAYS`.
4. Retain a scope only when every gated call lists that scope in `allowedApprovalRuleScopes`.

This is an intersection, not a union. A standing approval is offered only when it is valid for the complete gated batch. Calls that do not require approval do not restrict the result.

```mermaid
flowchart TD
    Start["Pending Tool Calls"] --> Filter["Keep Calls Requiring Approval"]
    Filter --> HasGated{{"Any Gated Calls?"}}
    HasGated -->|"No"| Empty["Return No Rule Scopes"]
    HasGated -->|"Yes"| Session["Check SESSION on Every Gated Call"]
    Session --> Always["Check ALWAYS on Every Gated Call"]
    Always --> Ordered["Return Supported Scopes in Canonical Order"]
```

For example, if one gated call allows `SESSION` and `ALWAYS`, while another allows only `SESSION`, the result is `["SESSION"]`. If no gated call exists, the result is an empty list and the component renders a plain Approve button.

## Approval Request Construction

When the user selects Approve, `handleApprove` constructs the outgoing options in three independent parts.

### Tool Call Inputs

The component examines every edited call and reads the matching entry from `inputs` using `toolExecutionRequestId`. Calls without an input value contribute nothing. For populated values:

- A `remember` input becomes `{ remember: ... }`.
- A `forget` input becomes `{ forget: ... }`.
- The relevant `toolExecutionRequestId` is added to the selected input payload.

This preserves the distinction between remembering and forgetting a host-provided value while associating each decision with the exact tool execution request.

### Standing Approval Scope

A selected scope is added as `ruleScope`. No scope is added for the default one-time approval action. The dropdown is rendered only when both of these conditions hold:

- `ruleScopes` contains at least one supported standing scope.
- `scopeCall` is present for host-specific label generation.

The default labels are:

| Scope | Default Label |
| --- | --- |
| `SESSION` | Approve for this chat |
| `ALWAYS` | Always approve |

The backend remains authoritative: the frontend offers only scopes already reported by every gated call.

### Typed Confirmation

`confirmationOption(typedName, confirmationNames)` contributes a `confirmation` field whenever the batch declares confirmation names. The approval button is disabled until `isNameConfirmed` returns true. That helper trims the typed value, requires it to be non-empty, and checks for an exact match in the allowed names.

If no confirmation names are required, approval is immediately considered confirmed and no `confirmation` option is added.

```mermaid
sequenceDiagram
    participant User as User
    participant Actions as Approval Batch Actions
    participant Host as Chat Host
    participant Server as Approval Backend
    User->>Actions: Select Approve or an approval scope
    Actions->>Actions: Validate inputs and typed confirmation
    Actions->>Actions: Build ruleScope, toolCallInputs, and confirmation
    Actions->>Host: onApprove(requestId, options)
    Host->>Server: Resolve approval request
    Server-->>Host: Approval result
    Host-->>Actions: Update answer and execution state
```

## Control States

### Approve Control

Approval is disabled when any of the following is true:

- A submission is already processing.
- The previous answer is still pending server confirmation.
- No `onApprove` callback is available.
- At least one edited call is not ready according to its input editor.
- A required confirmation name has not been entered exactly.

When standing scopes are available, the component renders `DropdownButton`. Its main action performs a one-time approval, while menu items submit the selected standing scope. Otherwise, it renders a regular `Button` that performs a one-time approval.

The control uses the accent variant normally and the warning variant for escalated batches. The non-escalated regular button also applies OpenFrame-specific accent and sizing classes.

### Reject Control

The Reject button invokes `onReject(approvalRequestId)`. It is disabled while processing, while an answer is pending, or when no rejection callback is available. Rejection never carries tool inputs, confirmation data, or a standing-approval scope.

### Processing Lifecycle

Both action handlers set processing state before invoking the host callback and reset it in a `finally` block. This guarantees that controls are re-enabled after a resolved or rejected promise, including callback failures.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Processing: Approve or Reject
    Processing --> Ready: Callback settles
    Ready --> WaitingForAnswer: Host marks answer pending
    WaitingForAnswer --> Ready: Server result arrives
    Ready --> Disabled: Inputs or confirmation invalid
    Disabled --> Ready: Requirements become valid
```

## Data Contracts

The action component is built around the following contracts from the chat message type layer:

- `ApprovalBatchData` contains `approvalRequestId`, the highest approval type in the batch, the pending tool calls, and optional per-call execution state.
- `PendingToolCallData` identifies each tool execution, describes the tool, records whether approval is required, and lists allowed standing scopes.
- `ChatApprovalOptions` carries an optional `ruleScope`, `toolCallInputs`, and typed `confirmation`.
- `ApprovalResolutionHandler` defines the asynchronous callback shape used for approval resolution.

The batch itself may include non-gated calls. The action component treats them as part of the request but excludes them from standing-scope intersection checks because they do not require approval.

## Integration Flow

The surrounding approval message supplies the data and callbacks, while the host extension supplies optional presentation and editor behavior. A typical integration follows this flow:

```mermaid
flowchart TD
    Incoming["Approval Batch Data"] --> Message["Approval Batch Message"]
    Message --> Calls["Pending Tool Calls"]
    Message --> Editors["Host Approval Input Editors"]
    Calls --> ScopeHelper["batchRuleScopes"]
    Editors --> ActionState["Edited Calls and Input Readiness"]
    ScopeHelper --> ActionState
    ActionState --> Actions["ApprovalBatchActions"]
    Actions -->|"Valid approval"| ApproveHandler["onApprove"]
    Actions -->|"User rejection"| RejectHandler["onReject"]
    ApproveHandler --> Resolution["Chat Approval Resolution"]
    RejectHandler --> Resolution
    Resolution --> UpdatedMessage["Updated Message and Execution Status"]
```

The module can therefore be embedded in different message presentations. The parent message may show a full administrative command view, a client-oriented card, or a notification tile while retaining the same approval option construction and safety checks.

## Error And Concurrency Considerations

The component does not swallow callback errors. It resets local processing state and allows the host to decide how failures are surfaced. Hosts should provide stable resolution callbacks and update `answerPending` when a request has been sent but the server has not yet confirmed its outcome.

The combination of `isProcessing` and `answerPending` protects against two different races:

- `isProcessing` blocks repeated clicks during the local asynchronous callback.
- `answerPending` keeps the controls inert after the callback has returned but before the server has reported the answer.

The component also recalculates readiness from the current `editedCalls` and `inputs` on each render, so changing an editor value immediately affects whether approval can be submitted.

## Styling And Accessibility

The module uses shared `Button` and `DropdownButton` primitives rather than implementing native controls directly. The approval menu supplies the accessible label `More ways to approve`, and each standing-approval item receives a stable scope identifier. Escalated requests use warning styling to distinguish them from ordinary approvals.

The action row is intentionally small and composable: the parent message controls placement, explanatory content, and whether the footer is shown. This lets notification and client views reuse the approval semantics without duplicating the resolution logic.

## Testing Guidance

Tests for this module should focus on observable behavior:

- No gated calls produce no standing-approval menu.
- A scope is offered only when every gated call supports it.
- Scope order remains `SESSION` followed by `ALWAYS`.
- One-time approval omits `ruleScope`.
- Remember and forget inputs are mapped to the correct `toolCallInputs` shape.
- Tool execution request identifiers are preserved in mapped inputs.
- Required confirmation names disable approval until an exact trimmed name is entered.
- Reject does not include approval options.
- Processing state is reset after both successful and failing callbacks.
- Pending answers and missing handlers disable the relevant controls.
- Host-provided scope labels override the default labels.

## Source And Ownership

The implementation documented here is owned by the OpenFrame OSS Library rather than by the application repository. This repository consumes that library as an upstream npm dependency and supplies the runtime chat host and resolution callbacks. Changes to the action semantics should therefore be coordinated with the library contract, the chat message types, and the application host integration.

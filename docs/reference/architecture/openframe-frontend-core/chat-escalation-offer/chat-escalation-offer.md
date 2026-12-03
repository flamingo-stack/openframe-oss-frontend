# Chat Escalation Offer

The Chat Escalation Offer module renders the client-facing approval card used when a chat proposes escalating a ticket. It is a focused adapter around the shared `ApprovalBatchMessage` presentation: the module converts escalation-specific wire data into the approval-batch shape, preserves the backend-provided explanation, and connects approval actions to ticket-escalation handlers.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The source file is [escalation-offer-message.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/escalation-offer-message.tsx).

## Purpose And Scope

The Chat Escalation Offer has three responsibilities:

- Render an escalation offer using the established approval-card visual language.
- Translate `EscalationOfferData` into a single-row `ApprovalBatchData` value.
- Expose client approval and rejection handlers while keeping read-only viewers from seeing unusable action buttons.

It deliberately does not create the post-approval handoff receipt. That receipt is represented by a separate `TICKET_ESCALATED` wire block, including inactivity-driven auto-escalation, so this component does not infer escalation outcomes from the offer itself.

## Module Architecture

The module is a thin presentation and wiring layer. It owns the conversion from escalation semantics to approval-card semantics, while the shared approval component owns the card rendering and status presentation.

```mermaid
flowchart TD
    WireData["Escalation Offer Data"] --> Adapter["offerBatchOf Adapter"]
    Adapter --> BatchData["Approval Batch Data"]
    BatchData --> ApprovalCard["Approval Batch Message"]
    ApprovalCard --> Client["Client Approval Card"]
    Client --> Approve["Approve Handler"]
    Client --> Reject["Reject Handler"]
    ApprovalCard --> Status["Approval Status And Resolution Pill"]
    EscalationResult["Ticket Escalated Wire Block"] -.-> Separate["Separate Handoff Receipt"]
```

### Component Boundary

`EscalationOfferMessage` is exported as a client component and uses `forwardRef` for an `HTMLDivElement`. Its outer wrapper contributes a flexible column layout and merges caller-provided classes with the module's `flex flex-col` class through `cn`.

The module does not reimplement the approval card. Instead, it renders `ApprovalBatchMessage` with `variant="client"`, disables execution-status rendering, and supplies the normalized one-row batch. This keeps labels, resolution styling, and approval-card behavior consistent with other approval surfaces.

## Core Component

### Escalation Offer Message

`EscalationOfferMessage` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `data` | `EscalationOfferData` | Required | Identifies the offer and supplies backend-fixed card copy. |
| `status` | `ChatApprovalStatus` | `pending` | Controls whether the offer is unresolved or already resolved. |
| `resolvedByName` | `string \| null` | Not set | Name displayed when the approval card has been resolved. |
| `onApprove` | `ApprovalResolutionHandler` | Not set | Client-side ticket-escalation approval callback. |
| `onReject` | `ApprovalResolutionHandler` | Not set | Client-side ticket-escalation rejection callback. |
| `className` | `string` | Not set | Additional classes for the outer wrapper. |
| Other HTML attributes | `HTMLAttributes<HTMLDivElement>` | Not set | Attributes forwarded to the outer `div`. |

The component defaults `status` to `pending`. It always passes `showExecutionStatus={false}` because an escalation offer is an approval decision, not a tool-execution progress display.

### Escalation Offer Data

The input data contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `offerId` | `string` | Stable identifier used as both the approval request ID and the tool-execution request ID. |
| `text` | `string` | Backend-fixed explanation for why the offer was raised. The client does not compose this copy. |
| `origin` | `string \| undefined` | Origin or trigger reason, such as `TOOL` or `MANUAL`; it is carried for telemetry and does not change the rendered card. |

The current adapter does not pass `origin` into the approval-card payload. This is intentional: all known origins use the same client presentation, while origin remains available on the original wire data for telemetry or surrounding processing.

## Data Transformation

The private `offerBatchOf` function creates one pending tool-call row from the escalation offer. The mapping is deterministic:

| Escalation field | Approval-batch field | Value |
| --- | --- | --- |
| `data.offerId` | `approvalRequestId` | The offer identifier |
| `data.offerId` | `toolCalls[0].toolExecutionRequestId` | The same offer identifier |
| Constant | `toolCalls[0].toolName` | `escalate_ticket` |
| Constant | `toolCalls[0].requiresApproval` | `true` |
| `data.text` | `toolCalls[0].toolExplanation` | Included when the text is truthy |
| Constant | `approvalType` | An empty string |

This mapping lets the shared approval card display the escalation as one approval row without pretending that it is a normal tool-approval request. The action callbacks remain distinct: approval and rejection are wired to ticket-escalation mutations rather than to a tool-approval endpoint.

```mermaid
flowchart LR
    Offer["Escalation Offer"] --> Id["offerId"]
    Id --> Request["approvalRequestId"]
    Id --> Execution["toolExecutionRequestId"]
    Offer --> Explanation["text"]
    Explanation --> ToolExplanation["toolExplanation"]
    Escalate["escalate_ticket"] --> ToolName["toolName"]
    Required["Approval Required"] --> RequiresApproval["requiresApproval"]
    Request --> Batch["One-Row Approval Batch"]
    Execution --> Batch
    ToolExplanation --> Batch
    ToolName --> Batch
    RequiresApproval --> Batch
```

## Rendering And Interaction Flow

The rendering path is the same for interactive and read-only contexts until action visibility is decided.

```mermaid
sequenceDiagram
    participant Stream as Chat Message Stream
    participant Offer as Escalation Offer Message
    participant Card as Approval Batch Message
    participant Client as Client
    participant Mutation as Ticket Escalation Mutation
    Stream->>Offer: Provide escalation data and status
    Offer->>Offer: Build one-row approval batch
    Offer->>Card: Render client variant
    Card-->>Client: Show escalation explanation and decision state
    alt Client handlers are both available and status is pending
        Client->>Card: Select Approve or Reject
        Card->>Mutation: Invoke ticket-escalation handler
        Mutation-->>Card: Resolve offer state
    else Offer is read-only or already resolved
        Card-->>Client: Hide pending actions or show resolved pill
    end
```

### Action Visibility Rules

The `showFooterActions` value follows this rule:

- Show the Approve and Reject pair when both `onApprove` and `onReject` are present, or when the offer is not pending.
- Hide pending actions when either handler is missing.
- Continue showing the resolved state for resolved offers, even if no handlers are supplied.

This prevents the administrator-facing ticket view, which may not be authorized to resolve the offer, from displaying dead buttons. The backend remains the authority: the implementation documents that only the client may resolve an offer and that other actors are rejected.

## State Model

The component has no local state machine. It derives its display from the incoming approval status and handler presence.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> PendingInteractive: Both handlers supplied
    Pending --> PendingReadOnly: Handler missing
    PendingInteractive --> Resolved: Approval or rejection completes
    PendingReadOnly --> PendingReadOnly: Display without actions
    Resolved --> Resolved: Show status and resolver
    Resolved --> [*]
```

The exact status values are defined by the shared chat type system. This module only forwards the received status and does not reinterpret or synthesize it.

## Integration Contract

A host chat surface should:

1. Obtain an `EscalationOfferData` value from the chat message model.
2. Render `EscalationOfferMessage` with that data.
3. Supply both resolution handlers when the current surface is the authorized client surface.
4. Supply `status` and `resolvedByName` when the offer has already been resolved.
5. Render the separate `TICKET_ESCALATED` message block when the wire stream reports the handoff result.

A host should not:

- Compose replacement escalation copy in the client when `data.text` is available.
- Use the offer component as a generic tool-approval endpoint.
- Infer a successful handoff merely because the offer was approved.
- Provide only one of the two pending-action handlers and expect a usable action state.

## Accessibility And Presentation Considerations

The module delegates the approval controls and their labels to `ApprovalBatchMessage`, avoiding a second implementation of keyboard behavior, status messaging, and resolved-state presentation. The outer element is a normal `div` that forwards standard HTML attributes and a ref, allowing the host surface to manage layout, measurement, or scroll behavior.

Because the card is rendered with `variant="client"`, the shared component can use the client-specific approval presentation while the offer module retains ownership of escalation-specific action wiring.

## Error And Edge-Case Behavior

- **Missing handlers:** Pending offers render read-only rather than showing nonfunctional controls.
- **Only one handler supplied:** The action pair remains hidden because a partial action set is not considered usable.
- **Resolved offer without handlers:** The resolved status remains visible, including the resolver name when supplied.
- **Empty explanation:** `toolExplanation` is omitted when `data.text` is falsy; the shared card still receives the offer row.
- **Auto-escalation:** No offer card is inferred or synthesized. The resulting `TICKET_ESCALATED` block is responsible for representing that path.
- **Execution progress:** Execution status is explicitly suppressed because this module represents a decision point.

## Dependencies And Ownership

| Dependency | Role | Ownership |
| --- | --- | --- |
| `cn` | Merges the wrapper class name with caller classes. | `openframe-frontend-core` utility layer |
| `ApprovalBatchMessage` | Supplies the reusable approval-card rendering and resolved-state UI. | `openframe-frontend-core` chat components |
| `EscalationOfferData` | Describes the escalation offer received by the chat surface. | `openframe-frontend-core` chat message types |
| `ApprovalBatchData` | Internal normalized payload consumed by the approval card. | `openframe-frontend-core` chat message types |
| `ChatApprovalStatus` | Represents the approval status forwarded to the card. | `openframe-frontend-core` chat types |
| `ApprovalResolutionHandler` | Callback contract for approval and rejection actions. | `openframe-frontend-core` chat message types |

The consuming application supplies the runtime mutation handlers and decides which surface is authorized to resolve the offer. The library component supplies the presentation adapter and enforces the safe action-visibility rule at the UI boundary.

## Testing Guidance

Tests for this module should focus on the adapter contract and integration behavior rather than duplicating the shared approval-card test suite:

- Verify that `offerId` becomes both approval identifiers.
- Verify that the tool row uses `escalate_ticket` and requires approval.
- Verify that truthy explanation text is forwarded and falsy text is omitted.
- Verify that pending offers show actions only when both handlers exist.
- Verify that resolved offers retain their resolved presentation without handlers.
- Verify that execution status is disabled.
- Verify that arbitrary HTML attributes, `className`, and refs reach the outer wrapper.
- Verify that `origin` does not change the rendered approval-card mode.
- Verify that handoff receipts are handled by a separate message path rather than by this component.

## Summary

Chat Escalation Offer is intentionally small: it adapts a domain-specific escalation offer into the shared one-row approval-card contract. Its most important behavior is not visual complexity but boundary correctness. It preserves backend-owned copy, uses stable offer identifiers, distinguishes ticket-escalation callbacks from generic tool approval, and prevents unauthorized or incomplete action wiring from producing misleading controls.
# Chat Escalation Offer Message

The Chat Escalation Offer Message module is the client-facing presentation for an offer to escalate a chat or ticket to a human administrator. It is implemented in the OpenFrame OSS Library and consumed at runtime by this frontend through `@flamingo-stack/openframe-frontend-core`.

The module deliberately reuses the existing approval-card renderer instead of creating a second approval UI. It adapts an `EscalationOfferData` value into the single-row `ApprovalBatchData` shape expected by `ApprovalBatchMessage`, then supplies escalation-specific approve and reject handlers.

## Module Scope

The module contains one public component:

- `EscalationOfferMessage` — a forwarded-ref React component that renders an escalation offer as a client approval card.
- `EscalationOfferMessageProps` — the public props contract for the component.

The implementation source is maintained by the library repository: [escalation-offer-message.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/escalation-offer-message.tsx).

## Architectural Position

The frontend application receives an escalation-offer message part through the chat message pipeline. The message-part view binds the part identifier to the host-provided escalation actions and renders `EscalationOfferMessage`. The component then delegates visual rendering to `ApprovalBatchMessage` with the `client` variant.

```mermaid
flowchart LR
    WirePart["Escalation Offer Message Part"] --> PartView["Escalation Offer Part View"]
    PartView --> Offer["Escalation Offer Message"]
    Offer --> Adapter["offerBatchOf Adapter"]
    Adapter --> Approval["Approval Batch Message"]
    Approval --> ClientCard["Client Approval Card"]
    PartView --> Actions["Escalation Action Handlers"]
    Actions --> Offer
```

Although the visual card resembles a tool-approval card, the action semantics are different. Approval and rejection are routed to ticket-escalation mutations supplied by the host, not to a tool-approval endpoint.

## Component Contract

### EscalationOfferMessageProps

`EscalationOfferMessageProps` extends React `HTMLAttributes<HTMLDivElement>`, so callers may provide normal div attributes and a `className` in addition to the module-specific fields.

```typescript
interface EscalationOfferMessageProps extends HTMLAttributes<HTMLDivElement> {
  data: EscalationOfferData;
  status?: ChatApprovalStatus;
  resolvedByName?: string | null;
  onApprove?: ApprovalResolutionHandler;
  onReject?: ApprovalResolutionHandler;
}
```

| Prop | Required | Description |
| --- | --- | --- |
| `data` | Yes | Escalation offer data. `offerId` becomes both the approval request identifier and tool-execution identifier. `text` becomes the backend-authored explanation. `origin` is carried in the input but is not used to alter the card. |
| `status` | No | Approval status. It defaults to `pending`. Resolved statuses cause the status presentation to remain visible even when action handlers are absent. |
| `resolvedByName` | No | Display name used by the delegated approval card when presenting the resolved-by pill. `null` is supported. |
| `onApprove` | No | Handler invoked when the client approves the escalation offer. |
| `onReject` | No | Handler invoked when the client rejects the escalation offer. |
| Standard div attributes | No | Forwarded to the outer flex container, including `className`, `id`, accessibility attributes, and event attributes. |
| Ref | No | A ref to the outer `HTMLDivElement`, enabled through `forwardRef`. |

`ApprovalResolutionHandler` accepts an optional request identifier and optional approval options, and may return a boolean, a promise, or no value. The escalation message passes the handlers through to the delegated card; the message-part view normally binds the current part identifier before doing so.

## Data Adaptation

The module's private `offerBatchOf` function converts one escalation offer into the smallest valid approval batch:

```typescript
function offerBatchOf(data: EscalationOfferData): ApprovalBatchData {
  return {
    approvalRequestId: data.offerId,
    approvalType: '',
    toolCalls: [
      {
        toolExecutionRequestId: data.offerId,
        toolName: 'escalate_ticket',
        requiresApproval: true,
        ...(data.text ? { toolExplanation: data.text } : {}),
      },
    ],
  };
}
```

The mapping has several important properties:

- The offer is represented as exactly one approval row.
- `offerId` is stable across the batch request and its only tool-call row.
- The synthetic tool name is `escalate_ticket`, which gives the shared approval renderer the required command identity without making the escalation offer a normal tool approval.
- An empty `text` value does not create an empty `toolExplanation` property.
- `approvalType` is intentionally an empty string because the escalation offer does not derive its approval classification from a tool-approval request.
- `origin` is not mapped into the approval batch. It remains available in the original escalation data for telemetry or upstream processing, while all origins use the same card presentation.

## Rendering Behavior

The component renders an outer `div` with the classes `flex flex-col`. The caller's class name is merged with those classes using the shared `cn` utility, and all remaining HTML attributes are forwarded to that element.

Inside the container, the component renders `ApprovalBatchMessage` with these fixed settings:

| Setting | Value | Reason |
| --- | --- | --- |
| `variant` | `client` | Shows the end-client escalation card rather than the full administrator tool block. |
| `showExecutionStatus` | `false` | Escalation offers do not have a live tool-execution status to display. |
| `data` | `offerBatchOf(data)` | Supplies the adapted one-row approval batch. |
| `status` | Caller value or `pending` | Preserves the offer lifecycle state. |
| `resolvedByName` | Caller value | Allows the shared card to render the resolver identity. |
| `onApprove` and `onReject` | Caller handlers | Keeps escalation mutation wiring at the host boundary. |

The delegated card receives `showFooterActions` according to this rule:

```text
showFooterActions = (onApprove exists and onReject exists) or (status is not pending)
```

This prevents a client from seeing a partially wired pair of live buttons. If either handler is missing while the offer is pending, the card is read-only. Once the offer is resolved, the resolved status presentation remains available even if the viewer has no action handlers.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Stream as "Chat Stream"
    participant View as "Escalation Offer Part View"
    participant Message as "Escalation Offer Message"
    participant Card as "Approval Batch Message"
    participant Host as "Host Escalation Mutation"

    Stream->>View: "Receive escalation offer part"
    View->>Message: "Pass data, status, resolver, and bound actions"
    Message->>Message: "Create one-row approval batch"
    Message->>Card: "Render client card with actions gated"
    Card-->>View: "Display offer and explanation"
    View->>Host: "Approve or reject with part identifier"
    Host-->>Stream: "Publish updated offer status or receipt"
    Stream-->>View: "Render updated message part"
```

The component does not render the post-approval handoff receipt. A subsequent `TICKET_ESCALATED` wire block is responsible for that receipt, including inactivity-driven auto-escalation where no offer is shown first.

## Message-Part Integration

`EscalationOfferPartView` is the normal integration point. It reads the part's text, origin, status, and resolver name, creates the `EscalationOfferData` object with the part identifier as `offerId`, and binds the host actions to that identifier.

```typescript
function EscalationOfferPartView({ part, view: { actions } }: PartViewProps<'data-escalation-offer'>) {
  const { text, origin, status, resolvedByName } = part.data;

  return (
    <EscalationOfferMessage
      data={{ offerId: part.id, text: text ?? '', origin }}
      status={status}
      resolvedByName={resolvedByName}
      onApprove={boundTo(actions?.approveEscalation, part.id)}
      onReject={boundTo(actions?.rejectEscalation, part.id)}
    />
  );
}
```

`boundTo` supplies the part identifier when a renderer invokes a handler without a request identifier. If an action is unavailable, it returns `undefined`, which participates in the component's read-only gating rule.

## State And Edge Cases

### Pending Offer With Both Handlers

Both approve and reject actions are displayed. The card is interactive and the host owns the resulting escalation mutation.

### Pending Offer With One Or Both Handlers Missing

The card remains visible, but its footer actions are not enabled by this component. This is intentional for viewers such as an administrator ticket view that can inspect an offer without being allowed to resolve it.

### Resolved Offer

A non-pending status enables the resolved-status presentation even if the current viewer has no handlers. `resolvedByName` is passed through so the shared card can show the resolver identity where available.

### Missing Explanation Text

The message-part view normalizes a missing part text value to an empty string. The adapter then omits `toolExplanation`, avoiding an empty explanation field in the approval batch.

### Automatic Escalation

Automatic escalation is represented by its own `TICKET_ESCALATED` message block. This module does not infer or synthesize an offer from that event.

## Dependency Relationships

```mermaid
flowchart TD
    Types["Chat Message Types"] --> Data["Escalation Offer Data"]
    Types --> Batch["Approval Batch Data"]
    Types --> Handler["Approval Resolution Handler"]
    Data --> Component["Chat Escalation Offer Message"]
    Batch --> Component
    Handler --> Component
    Component --> Approval["Approval Batch Message"]
    Component --> ClassNames["Shared cn Utility"]
    PartView["Escalation Offer Part View"] --> Component
    PartView --> Bound["boundTo Utility"]
```

The direct implementation dependencies are intentionally small:

- React `forwardRef` and `HTMLAttributes` provide the component and DOM contract.
- The shared `cn` utility combines the fixed layout class with caller styling.
- `ApprovalBatchMessage` supplies the approval-card layout, labels, status tag, explanation display, and resolved-by presentation.
- Chat message types define the escalation data, approval batch shape, approval status, and handler signature.
- The escalation offer part view supplies message-pipeline integration and binds host actions.

## Lifecycle And Ownership

The component is presentation-oriented. It does not fetch data, subscribe to NATS, mutate ticket state, or determine whether an escalation should be offered. Those responsibilities remain outside the module:

1. The chat transport and message processing layers deliver the escalation part.
2. The message-part view extracts the part data and host actions.
3. The component adapts data and renders the card.
4. The host action handlers perform approval or rejection.
5. The message stream delivers the resulting status or separate escalation receipt.

```mermaid
flowchart LR
    Transport["Chat Transport"] --> Processing["Message Processing"]
    Processing --> Part["Escalation Offer Part"]
    Part --> Render["Chat Escalation Offer Message"]
    Render --> User["Client Decision"]
    User --> Mutation["Host Escalation Mutation"]
    Mutation --> Transport
```

## Testing And Maintenance Notes

The library repository includes a story import for `EscalationOfferMessage`, making the component available for isolated visual and interaction scenarios. Changes should preserve the following behavioral invariants:

- Keep the component as a client-facing wrapper around `ApprovalBatchMessage` rather than duplicating approval-card markup.
- Preserve the `escalate_ticket` synthetic tool name and the one-row batch structure.
- Keep approve and reject visibility coupled so a pending offer cannot expose only one live action.
- Keep `showExecutionStatus` disabled because an escalation offer is not a tracked tool execution.
- Do not render the later `TICKET_ESCALATED` receipt from this component.
- Preserve the forwarded ref and standard div-attribute behavior.
- Treat backend-provided offer text as the source of card explanation copy; the client should not compose replacement text.

## Runtime Dependency

This frontend consumes the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The documented source is therefore in the library repository, while the component runs as part of this application's web experience. The module does not publish a separate application-level API or require a separate configuration value.
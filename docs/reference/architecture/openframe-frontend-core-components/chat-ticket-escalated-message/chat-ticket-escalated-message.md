# Chat Ticket Escalated Message

The Chat Ticket Escalated Message module defines the handoff receipt shown when a chat conversation has been transferred to a human technician. It is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module is intentionally presentation-focused. It receives a `TicketEscalatedData` payload, selects a server-authored explanation when one is available, applies a stable handoff title and icon, and delegates visual chrome to the shared `AiAssistantInfo` shell.

## Module Location and Ownership

- **Source library:** OpenFrame OSS Library
- **Source file:** `openframe-frontend-core/src/components/chat/ticket-escalated-message.tsx`
- **Source reference:** [Ticket Escalated Message source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/ticket-escalated-message.tsx)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Local application role:** renders a chat message block supplied by the shared frontend component library

## Purpose and Responsibilities

The Chat Ticket Escalated Message module communicates that responsibility for the conversation has moved from the AI assistant to a technician. Its responsibilities are limited to:

1. Accepting the escalation payload and optional message-row timestamp.
2. Choosing the body text from the backend-authored `text` field.
3. Falling back to `A technician will reply when available.` when `text` is absent or contains only whitespace.
4. Rendering the fixed title `Handed Off to a Technician`.
5. Rendering the information icon with the OpenFrame flamingo-pink treatment.
6. Passing the resulting content and HTML attributes to `AiAssistantInfo`.

The module does not create a ticket, send a notification, determine escalation policy, or compose an explanation from `reason`. The escalation reason remains part of the wire model, but this view does not branch on it.

## Architecture Overview

The module is a thin adapter between the chat message model and the shared assistant-information presentation shell.

```mermaid
flowchart TD
    MessageData["Ticket Escalated Data"] --> Adapter["Ticket Escalated Message"]
    Adapter --> Body["Backend Text Or Default Body"]
    Adapter --> Icon["Information Icon"]
    Adapter --> Shell["AI Assistant Info Shell"]
    Shell --> ChatRow["Rendered Chat Message Block"]
    Timestamp["Optional Message Timestamp"] --> Shell
    Attributes["HTML Div Attributes"] --> Shell
```

### Component Boundaries

| Component | Responsibility | Origin |
|---|---|---|
| `TicketEscalatedData` | Describes the escalation event, ticket identity, reason, and optional explanation | OpenFrame Frontend Core message types |
| `TicketEscalatedMessage` | Maps the event payload into a handoff receipt | OpenFrame Frontend Core chat components |
| `AiAssistantInfo` | Supplies the shared information-card shell, including wrapping and truncation behavior | OpenFrame Frontend Core chat components |
| `InfoCircleIcon` | Provides the visual information glyph | OpenFrame Frontend Core generated icons |

## Public API

### `TicketEscalatedMessageProps`

`TicketEscalatedMessageProps` extends React `HTMLAttributes<HTMLDivElement>`. This allows callers to provide standard attributes supported by the root `div`, in addition to the module-specific fields.

| Property | Type | Required | Description |
|---|---|---:|---|
| `data` | `TicketEscalatedData` | Yes | Escalation event data used to produce the receipt body. |
| `timestamp` | `Date` | No | Timestamp of the message row that contains this block. It is forwarded to `AiAssistantInfo`. |
| Standard `HTMLDivElement` attributes | React HTML attributes | No | Additional attributes forwarded to the shared presentation shell. |

### `TicketEscalatedData`

| Property | Type | Required | Description |
|---|---|---:|---|
| `ticketId` | `string` | Yes | Identifier of the escalated ticket. The view accepts it but does not render it directly. |
| `ticketNumber` | `number` | No | Optional human-readable ticket number. The view accepts it but does not render it directly. |
| `reason` | `TicketEscalationReason` | Yes | Escalation reason from the wire model. The view does not branch on this value. |
| `text` | `string` | No | Backend-authored explanation displayed as the body after trimming. |

The data type is defined in the shared chat message types. The component therefore preserves the message contract while keeping presentation changes independent from the set of server-side escalation reasons.

## Rendering Behavior

The render path is deterministic:

1. The component receives `data`, `timestamp`, and any remaining HTML attributes.
2. It trims `data.text`.
3. If the trimmed value is non-empty, it becomes the body.
4. Otherwise, the component uses the generic fallback body.
5. It renders `AiAssistantInfo` with the fixed title, icon, body, timestamp, and forwarded attributes.
6. React forwards the ref to the underlying `HTMLDivElement` exposed by the shared shell.

```mermaid
flowchart TD
    Start["Receive Escalation Message"] --> ReadText["Read Optional Text"]
    ReadText --> TrimText["Trim Text"]
    TrimText --> HasText{{"Text Is Non-Empty?"}}
    HasText -->|"Yes"| UseText["Use Backend-Authored Text"]
    HasText -->|"No"| UseDefault["Use Default Technician Copy"]
    UseText --> Render["Render AI Assistant Info"]
    UseDefault --> Render
    Render --> Finish["Display Handoff Receipt"]
```

### Fixed Presentation Values

- **Title:** `Handed Off to a Technician`
- **Fallback body:** `A technician will reply when available.`
- **Icon:** `InfoCircleIcon`
- **Icon styling:** size six, with the OpenFrame flamingo-pink text color
- **Component display name:** `TicketEscalatedMessage`

The title and fallback body are local constants. The explanation body is not generated from `ticketId`, `ticketNumber`, or `reason`; it is either supplied by the backend or replaced by the fallback.

## Data Flow

The escalation event originates in the chat message stream and is represented by the shared message data contract. The view layer then transforms only the body text and passes the result to the common information shell.

```mermaid
sequenceDiagram
    participant Stream as Chat Message Stream
    participant Model as Ticket Escalated Data
    participant View as Ticket Escalated Message
    participant Shell as AI Assistant Info
    participant User as Chat User
    Stream->>Model: Provide escalation payload
    Model->>View: Pass data and optional timestamp
    View->>View: Trim optional backend text
    alt Text is available
        View->>Shell: Pass authored body
    else Text is missing or blank
        View->>Shell: Pass default technician body
    end
    Shell->>User: Render handoff receipt
```

## Component Interaction

`TicketEscalatedMessage` uses `forwardRef` so a parent message renderer can retain access to the rendered `HTMLDivElement` through the shared shell. It destructures `data` and `timestamp`, then forwards all other HTML attributes with the JSX spread.

```mermaid
flowchart LR
    Props["Ticket Escalated Message Props"] --> Destructure["Extract Data, Timestamp, And Ref"]
    Destructure --> Normalize["Normalize Body Text"]
    Destructure --> Forward["Forward Remaining HTML Attributes"]
    Normalize --> Assistant["AI Assistant Info"]
    Forward --> Assistant
    Ref["Forwarded HTML Div Ref"] --> Assistant
    Assistant --> Output["Handoff Receipt"]
```

The shared shell owns presentation concerns such as the wrapping and truncation trade-offs described by the source component. This keeps the escalation-specific module small and allows shared visual behavior to remain consistent with other assistant information messages.

## Integration Contract

The consuming chat renderer should provide a valid `TicketEscalatedData` object and, when available, the timestamp associated with the containing message row. The renderer does not need to precompute fallback copy or interpret the escalation reason for this view.

A conceptual usage shape is shown below. The example uses TypeScript syntax and illustrates the public inputs without asserting a particular application route or message-dispatch mechanism.

```typescript
<TicketEscalatedMessage
  data={ticketEscalatedData}
  timestamp={messageTimestamp}
  className="message-block"
/>
```

The `className` shown above is an example of a standard HTML attribute accepted because the props extend `HTMLAttributes<HTMLDivElement>`; callers should use the styling conventions of the host chat renderer.

## Process and State Semantics

The module represents a receipt, not an interactive workflow. Once rendered, it communicates the state transition that the conversation is now assigned to a technician. No local state, event handler, network request, mutation, or retry operation is defined in this component.

```mermaid
stateDiagram-v2
    [*] --> AssistantConversation
    AssistantConversation --> TechnicianHandoff: Escalation message received
    TechnicianHandoff --> TechnicianResponse: Technician replies
    TechnicianHandoff --> TechnicianHandoff: Receipt remains visible
```

The later technician response is outside this module's responsibilities. The component only renders the handoff message that records the transition in the conversation timeline.

## Error Handling and Edge Cases

### Missing Body Text

The wire contract allows `text` to be absent. The component also handles a string containing only whitespace by trimming it and using the fallback. This guarantees that the receipt has useful body copy even when the backend omits its explanation.

### Server-Side Reason Changes

The view does not inspect `data.reason`. A new server-side reason can therefore be displayed without a client change, provided the message still conforms to `TicketEscalatedData`.

### Ticket Identity Fields

`ticketId` and `ticketNumber` are part of the message contract but are not rendered by this presentation component. Ticket linking or ticket-specific actions, if required, belong to a higher-level message or ticket integration layer.

### Additional HTML Attributes

Because the props extend `HTMLAttributes<HTMLDivElement>`, callers can pass supported root-element attributes. The component forwards them to `AiAssistantInfo` after its explicit props, so the shared shell remains the final presentation boundary.

## Accessibility and Styling Considerations

The component provides an information icon and text through `AiAssistantInfo`. The exact accessible structure is owned by that shared shell rather than duplicated here. Changes to semantic labels, layout, truncation, or responsive behavior should be made with awareness of the shared shell's contract.

The icon uses a semantic information visual treatment and the flamingo-pink design color. The component does not define a separate theme, hover state, click target, or action control.

## Dependency Context

At runtime, this repository consumes the OpenFrame Frontend Core library at the pinned package revision recorded for the application. The module depends on shared library pieces rather than local application services:

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend Web App"] --> Package["OpenFrame Frontend Core Package"]
    Package --> MessageView["Ticket Escalated Message"]
    MessageView --> MessageTypes["Chat Message Types"]
    MessageView --> InfoShell["AI Assistant Info"]
    MessageView --> IconLibrary["Generated Icon Library"]
```

The source implementation is maintained in the OpenFrame OSS Library. Consequently, changes to the component's props or rendering behavior should be reviewed against the library artifact version consumed by the application.

## Maintenance Guidance

When modifying the Chat Ticket Escalated Message module:

1. Preserve the fallback for missing or whitespace-only `text` unless the wire contract and product copy are intentionally changed together.
2. Keep escalation explanations backend-authored rather than reconstructing them from `reason` in the client.
3. Preserve `timestamp` forwarding so the shared shell can display message-row timing consistently.
4. Preserve ref forwarding to avoid breaking parent message-list behavior.
5. Forward standard HTML attributes unless there is a deliberate API or security reason not to.
6. Prefer changes to `AiAssistantInfo` for shared layout or truncation behavior, and keep escalation-specific logic in this adapter.
7. Update the shared message type and the consuming artifact contract together when `TicketEscalatedData` changes.

## Summary

Chat Ticket Escalated Message is a focused handoff receipt in the shared OpenFrame chat component library. It converts a `TicketEscalatedData` event into a consistently styled information block, preserves backend-authored explanations, supplies safe default copy, and delegates shared presentation behavior to `AiAssistantInfo`. Its lack of local state and side effects makes it a stable boundary between streamed chat message data and the rendered conversation timeline.

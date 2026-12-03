# Chat Ticket Escalated Message

The Chat Ticket Escalated Message module provides the chat receipt shown after an automated conversation is handed off to a human technician. It is a thin presentation component from the `@flamingo-stack/openframe-frontend-core` artifact, consumed by this frontend application.

The module does not initiate escalation, create a ticket, or determine why escalation occurred. It receives a `TicketEscalatedData` payload, selects server-authored or fallback copy, and delegates the visual treatment to the shared `AiAssistantInfo` shell.

## Module Responsibilities

The Chat Ticket Escalated Message module has four responsibilities:

- Present a stable title: `Handed Off to a Technician`.
- Display the backend-authored explanation when the message includes non-blank `text`.
- Display `A technician will reply when available.` when `text` is missing, empty, or whitespace-only.
- Pass the message-row timestamp and standard HTML attributes to the shared presentation shell.

It intentionally does not branch on `data.reason`. This keeps escalation-reason wording on the server and allows new backend reason values without requiring a client component change.

## Location And Ownership

The implementation is defined in the OpenFrame OSS Library rather than directly in this repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source file:** [`ticket-escalated-message.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/ticket-escalated-message.tsx)

The source file is a client component and exports the `TicketEscalatedMessage` component together with the `TicketEscalatedMessageProps` interface.

## Architecture Overview

The module sits at the boundary between a typed chat-message payload and the shared chat presentation layer. The application or chat message renderer supplies data and an optional timestamp. The module normalizes only the body copy, then gives the result to `AiAssistantInfo`.

```mermaid
flowchart LR
    Backend["Backend Chat Event"] --> Wire["TicketEscalatedData"]
    Wire --> Message["TicketEscalatedMessage"]
    Message --> Body["Server Text Or Default Body"]
    Message --> Shell["AiAssistantInfo"]
    Shell --> Chat["Rendered Chat Receipt"]
    Message --> Icon["InfoCircleIcon"]
    Icon --> Shell
```

The component has no data-fetching, mutation, subscription, routing, or persistence layer. Escalation has already happened by the time this component renders.

## Component API

### TicketEscalatedMessageProps

`TicketEscalatedMessageProps` extends `HTMLAttributes<HTMLDivElement>`, so callers can provide standard attributes and event handlers for the outer message container.

| Property | Type | Required | Purpose |
|---|---|---:|---|
| `data` | `TicketEscalatedData` | Yes | Escalation payload containing the ticket identity, escalation reason, and optional explanation. |
| `timestamp` | `Date` | No | Timestamp associated with the message row that carried the escalation block. |
| Standard HTML attributes | `HTMLAttributes<HTMLDivElement>` | No | Additional container attributes supported by the shared shell. |

### TicketEscalatedData

The payload contract contains the following fields:

| Field | Type | Required | Used By This Module |
|---|---|---:|---|
| `ticketId` | `string` | Yes | Accepted as part of the payload contract, but not rendered directly by this component. |
| `ticketNumber` | `number` | No | Accepted as part of the payload contract, but not rendered directly by this component. |
| `reason` | `TicketEscalationReason` | Yes | Required by the contract, but deliberately not inspected by this component. |
| `text` | `string` | No | Trimmed and rendered as the receipt body when it contains text. |

Keeping ticket identity and reason in the data contract allows surrounding chat systems to retain the full event context, while the receipt remains focused on user-facing handoff status.

## Rendering Behavior

The component resolves the body with the equivalent of:

```typescript
const body = data.text?.trim() || 'A technician will reply when available.';
```

This produces the following behavior:

| Input | Rendered Body |
|---|---|
| Non-empty text | The trimmed backend-authored text. |
| Missing `text` | `A technician will reply when available.` |
| Empty `text` | `A technician will reply when available.` |
| Whitespace-only `text` | `A technician will reply when available.` |

The title is constant and is not derived from the ticket number or escalation reason. The icon is an `InfoCircleIcon` with the shared `size-6` class and the `text-ods-flamingo-pink` color class.

```mermaid
flowchart TD
    Start["Receive Ticket Escalation Payload"] --> HasText{"Does Text Contain Non-Whitespace Characters?"}
    HasText -->|"Yes"| Trim["Trim Backend Text"]
    HasText -->|"No"| Default["Use Default Handoff Copy"]
    Trim --> Render["Render Shared Assistant Info Shell"]
    Default --> Render
    Render --> Receipt["Display Handoff Receipt"]
```

## Component Interaction

`TicketEscalatedMessage` is a composition wrapper. It does not implement its own layout or truncation policy. Instead, it supplies the semantic content and leading icon expected by `AiAssistantInfo`.

```mermaid
sequenceDiagram
    participant Renderer as Chat Message Renderer
    participant Escalated as TicketEscalatedMessage
    participant Shell as AiAssistantInfo
    participant User as Chat User
    Renderer->>Escalated: Pass data and optional timestamp
    Escalated->>Escalated: Trim text or select fallback copy
    Escalated->>Shell: Pass title, body, icon, timestamp, and HTML props
    Shell-->>User: Render technician handoff receipt
```

The shared shell accepts a title, optional body, optional timestamp, and either an icon or leading content. This module uses the icon slot and leaves the shell responsible for the standard framed presentation.

## Data Flow And Boundaries

The data flow is intentionally one-way:

1. A chat transport or message-processing layer receives an escalation event.
2. The surrounding message renderer maps that event to `TicketEscalatedData`.
3. `TicketEscalatedMessage` normalizes the optional body text.
4. `AiAssistantInfo` renders the receipt using the normalized body.
5. No action is sent back to the backend by this component.

```mermaid
flowchart LR
    Transport["Chat Transport"] --> Mapper["Message Mapping"]
    Mapper --> Props["TicketEscalatedMessageProps"]
    Props --> Normalize["Body Normalization"]
    Normalize --> Presentation["AiAssistantInfo Presentation"]
    Presentation --> Conversation["Conversation Timeline"]
```

The component therefore depends on the message contract and presentation shell, but not on a ticket API, a navigation configuration, or a direct NATS subscription.

## Layout And Presentation Dependencies

### AiAssistantInfo

`AiAssistantInfo` is the shared presentation shell used for assistant-related information rows. Its relevant contract includes:

- `icon?: ReactNode` for the framed leading icon.
- `leading?: ReactNode` for alternate leading content.
- `title: string` for the primary line.
- `body?: ReactNode` for the secondary line.
- `timestamp?: Date` for the originating message-row time.
- Standard `HTMLAttributes<HTMLDivElement>` for the outer container.

The Chat Ticket Escalated Message module supplies `icon`, `title`, `body`, and `timestamp`, while forwarding remaining HTML attributes. The shell owns the shared chrome and wrapping or truncation trade-offs.

### InfoCircleIcon

`InfoCircleIcon` supplies the semantic information glyph. The module sets its visual size and accent color at the call site, making the escalation receipt visually distinct without introducing a module-specific icon implementation.

## Usage Pattern

A message renderer can use the component with a typed escalation payload and an optional row timestamp:

```tsx
<TicketEscalatedMessage
  data={{
    ticketId: ticket.id,
    ticketNumber: ticket.number,
    reason: escalation.reason,
    text: escalation.text,
  }}
  timestamp={message.createdAt}
/>
```

The example shows the component boundary only. Escalation creation, ticket lookup, and message transport remain responsibilities of the surrounding chat system.

## Accessibility And Semantics

The module delegates its accessible structure to `AiAssistantInfo`, while contributing meaningful content through a stable title and an explanatory body. The fallback body ensures that a handoff event is never presented as an unexplained empty row when the backend omits optional text.

Callers may pass standard container attributes through `TicketEscalatedMessageProps`. They should preserve any accessibility attributes required by the surrounding message list and avoid replacing the handoff title with a reason-specific client-generated string.

## Error And Empty-State Handling

The component has no asynchronous error state because it performs no I/O. Its only local resilience behavior is the body fallback:

- A nullable or absent backend explanation does not produce an empty receipt.
- Leading and trailing whitespace is removed before display.
- A reason-specific explanation is not synthesized on the client.

If the payload itself is unavailable or malformed, that failure must be handled by the upstream message parser or renderer. This component assumes that the required `data` prop satisfies the `TicketEscalatedData` contract.

## Extension Guidance

When changing this module, preserve the following boundaries:

- Keep escalation-reason interpretation server-side unless the wire contract explicitly changes.
- Preserve the generic fallback for nullable `text`.
- Continue passing the row timestamp to the shared shell.
- Prefer changes to `AiAssistantInfo` for shared layout behavior, rather than duplicating layout logic here.
- Keep ticket identity fields available in the payload even though this receipt does not render them.

A new backend-authored `text` format normally requires no client change. A change is needed only when the payload contract, title, icon treatment, or presentation semantics change.

## Testing Considerations

Tests for this module should focus on observable behavior:

1. A non-empty `text` value is trimmed and displayed.
2. Missing, empty, and whitespace-only `text` values display the default body.
3. The stable title is rendered.
4. The timestamp is forwarded to the shared shell.
5. Standard HTML attributes are forwarded.
6. The component does not require a particular `TicketEscalationReason` value to render.

Because the module is a small wrapper around `AiAssistantInfo`, shared-shell layout, icon geometry, and truncation behavior should be tested with the shell's own test coverage rather than duplicated in module-specific tests.

## Summary

Chat Ticket Escalated Message is the presentation boundary for a completed chat-to-technician handoff. It consumes a typed escalation payload, renders server-authored context when available, supplies a safe generic fallback otherwise, and delegates consistent visual treatment to `AiAssistantInfo`. Its deliberately narrow behavior keeps escalation policy and explanation authoring outside the client while providing a clear, timestamped receipt in the conversation timeline.

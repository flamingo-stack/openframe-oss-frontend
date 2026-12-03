# Chat Ticket Event Message

The Chat Ticket Event Message module renders ticket-lifecycle receipts inside a chat conversation. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application.

The module turns a `TicketEventData` record into an `AiAssistantInfo` row. It presents resolved, reopened, and future or unknown ticket-event kinds without requiring the backend to provide fully authored display copy.

## Module Overview

The module contains one public component:

| Component | Responsibility |
| --- | --- |
| `TicketEventMessage` | Converts ticket-event data into a lifecycle receipt with an icon, title, body, and optional timestamp. |
| `TicketEventMessageProps` | Defines the component props, including the event data and standard `div` attributes. |

The implementation is intentionally client-renderable. It imports React's `forwardRef`, uses generated check and information icons, and delegates the final row layout to `AiAssistantInfo`.

## Architecture Overview

```mermaid
flowchart LR
    EventData["Ticket Event Data"] --> TicketEventMessage["Ticket Event Message"]
    TicketEventMessage --> KindResolution["Kind Resolution"]
    TicketEventMessage --> ActorResolution["Actor Resolution"]
    TicketEventMessage --> CopyComposition["Copy Composition"]
    KindResolution --> Receipt["Lifecycle Receipt"]
    ActorResolution --> CopyComposition
    CopyComposition --> Receipt
    Receipt --> AiAssistantInfo["AI Assistant Info"]
    AiAssistantInfo --> ChatRow["Chat Message Row"]
```

`TicketEventMessage` owns event-specific semantics. `AiAssistantInfo` owns the shared presentation contract: an optional leading icon, a title, a secondary body, and the timestamp associated with the chat row.

## Public API

### `TicketEventMessageProps`

`TicketEventMessageProps` extends `HTMLAttributes<HTMLDivElement>`, so callers can pass ordinary `div` attributes alongside the event-specific values.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `data` | `TicketEventData` | Yes | Ticket lifecycle event and its optional actor, reason, and reopen-target fields. |
| `timestamp` | `Date` | No | Timestamp of the chat message row that contains the event block. |
| Standard `div` attributes | React HTML attributes | No | Attributes such as `className`, accessibility attributes, and event handlers. |

The component forwards its `HTMLDivElement` ref to the underlying `AiAssistantInfo` element. The public component name is `TicketEventMessage`; its explicit display name is also set to `TicketEventMessage` for debugging and React tooling.

### `TicketEventData`

The event data contract contains the following fields:

| Property | Type | Description |
| --- | --- | --- |
| `kind` | `TicketEventKind` | Lifecycle kind. The known constants are `RESOLVED` and `REOPENED`; the implementation also accepts future string values at runtime. |
| `actorId` | `string` | Optional identifier of the actor. The current renderer does not include this field in the displayed copy. |
| `actorName` | `string` | Optional display name of the actor. Used in resolved and unknown-kind copy, and as a fallback name for AI reopen copy. |
| `actorType` | `string` | Optional open actor vocabulary. Values such as `AI`, `AGENT`, `ASSISTANT`, and `BOT` are treated as AI actors, case-insensitively. |
| `reason` | `string` | Optional event reason. It takes precedence for reopened and unknown event kinds. |
| `targetStatusKind` | `string` | Optional status kind describing where a reopened ticket moved. It provides deterministic reopened copy when no reason is present. |

The source type defines `actorType` and `targetStatusKind` as open strings. This allows the wire protocol to evolve without requiring the renderer to reject new vocabulary.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive Ticket Event"] --> KnownKind{"Known Lifecycle Kind?"}
    KnownKind -->|"RESOLVED"| ResolvedTitle["Title: Ticket Resolved"]
    KnownKind -->|"REOPENED"| ReopenedDecision["Choose Reopened Body"]
    KnownKind -->|"Other Kind"| UnknownTitle["Humanize Event Kind"]
    ResolvedTitle --> ResolvedBody["Choose Actor Copy or Generic Copy"]
    ReopenedDecision --> HasReason{"Reason Present?"}
    HasReason -->|"Yes"| ReasonBody["Use Reason Copy"]
    HasReason -->|"No"| HasTarget{"Target Status Present?"}
    HasTarget -->|"Yes"| TargetBody["Use Target Status Copy"]
    HasTarget -->|"No"| ActorHeuristic["Use AI Actor Heuristic"]
    UnknownTitle --> UnknownBody["Use Reason or Actor Copy"]
    ResolvedBody --> IconChoice["Select Receipt Icon"]
    ReasonBody --> IconChoice
    TargetBody --> IconChoice
    ActorHeuristic --> IconChoice
    UnknownBody --> IconChoice
    IconChoice --> Render["Render with AI Assistant Info"]
```

## Event Semantics

### Resolved Events

When `data.kind` equals `TICKET_EVENT_KIND.RESOLVED`:

- The title is `Ticket Resolved`.
- The component uses a green check-circle icon.
- If `actorName` exists, the body is `Resolved by {actorName}.`.
- Otherwise, the body is `The ticket has been resolved.`.

`actorType`, `reason`, and `targetStatusKind` do not alter the resolved body.

### Reopened Events

When `data.kind` equals `TICKET_EVENT_KIND.REOPENED`:

- The title is `Ticket Reopened`.
- The component uses the information icon with the flamingo-pink color.
- Body selection follows a strict precedence order:
  1. If `reason` exists, render `Reason: {reason}`.
  2. Otherwise, if `targetStatusKind` is `AI_ASSISTANCE`, render `The AI assistant will continue helping you in this conversation.`.
  3. Otherwise, if `targetStatusKind` is `TECH_REQUIRED`, render `A technician will reply when available.`.
  4. Otherwise, if `actorType` identifies an AI actor, render `{actorName || 'Fae'} will continue assisting in this conversation.`.
  5. Otherwise, render `A technician will reply when available.`.

The target status takes precedence over the actor heuristic. This makes the result deterministic for newer backends that send `targetStatusKind`, while preserving compatibility with older backends that do not.

### Unknown or Future Events

Any kind other than the two known constants is rendered rather than discarded:

- The title is produced by splitting the kind on underscores, whitespace, or hyphens.
- Each resulting word is converted to title case.
- If `reason` exists, it becomes the body.
- Otherwise, if `actorName` exists, the body is `By {actorName}.`.
- If neither exists, the receipt is title-only.

For example, `TICKET_ON_HOLD` becomes `Ticket On Hold`. This open-vocabulary behavior allows a backend to introduce lifecycle kinds before the frontend has specialized copy for them.

## Component Interaction

```mermaid
sequenceDiagram
    participant Chat as Chat Message List
    participant Event as Ticket Event Message
    participant Data as Ticket Event Data
    participant Info as AI Assistant Info

    Chat->>Event: Render data and optional timestamp
    Event->>Data: Read kind, actor, reason, and target status
    Event->>Event: Resolve title and body
    Event->>Event: Select check or information icon
    Event->>Info: Pass icon, title, body, timestamp, and div props
    Info-->>Chat: Render lifecycle receipt row
```

The component does not fetch data, subscribe to ticket updates, mutate ticket state, or navigate to another screen. Those responsibilities remain with the surrounding chat and ticket infrastructure. This module is a pure presentation boundary over already-parsed event data.

## Dependencies

### Runtime Dependencies

| Dependency | Role |
| --- | --- |
| React `forwardRef` | Preserves a caller ref while exposing the component as a reusable chat row. |
| React `HTMLAttributes<HTMLDivElement>` | Supplies standard container attributes to the public props contract. |
| `CheckCircleIcon` | Indicates a resolved ticket. |
| `InfoCircleIcon` | Indicates a reopened or unknown ticket event. |
| `AiAssistantInfo` | Provides the shared framed receipt layout and timestamp presentation. |
| `TICKET_EVENT_KIND` | Supplies the canonical known-kind constants. |
| `TicketEventData` | Supplies the event data shape used by the component. |

The implementation comes from the OpenFrame OSS Library source file [`ticket-event-message.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/ticket-event-message.tsx). The frontend application consumes the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded for this repository's dependency graph.

### Dependency Flow

```mermaid
flowchart TD
    MessageTypes["Chat Message Types"] --> EventData["Ticket Event Data"]
    MessageTypes --> EventKinds["Ticket Event Kind Constants"]
    Icons["Generated Chat Icons"] --> TicketEventMessage["Ticket Event Message"]
    EventData --> TicketEventMessage
    EventKinds --> TicketEventMessage
    AssistantInfo["AI Assistant Info"] --> TicketEventMessage
    TicketEventMessage --> Receipt["Rendered Ticket Receipt"]
```

## Data and Copy Invariants

The following invariants are important when changing this module:

- A resolved event always has the resolved title and green check icon.
- A reopened event always has the reopened title and information icon.
- A reason is preferred over inferred ownership for reopened events.
- A recognized reopen target is preferred over `actorType` inference.
- AI actor matching is case-insensitive and limited to the explicit set `AI`, `AGENT`, `ASSISTANT`, and `BOT`.
- Missing actor names never produce the literal string `undefined`; resolved events use generic copy and AI reopen events fall back to `Fae`.
- Unknown event kinds are preserved and humanized, rather than dropped.
- The timestamp is passed through unchanged to the shared presentation component.
- Caller-supplied container props are forwarded after the module's own presentation props, allowing the standard React prop-spread behavior for supported attributes.

## Operational Considerations

### Backward Compatibility

Older backends may omit `targetStatusKind`. In that case, reopened copy falls back to `actorType`, then to the technician message. Newer backends can provide a target status to avoid inference.

### Forward Compatibility

The event vocabulary is open at runtime. New kinds receive a neutral title and the best available reason or actor body. Adding a specialized kind should preserve the existing fallback path so events remain visible during partial rollout.

### Accessibility and Styling

The module supplies semantic text through `title` and `body` to `AiAssistantInfo` and uses icon color to distinguish resolved receipts from informational receipts. It does not define its own container markup or accessibility policy; those details are inherited from the shared `AiAssistantInfo` implementation. Consumers should continue to pass appropriate standard HTML attributes when the surrounding chat surface requires them.

## Testing Guidance

Tests for this module should cover the decision table below:

| Input condition | Expected result |
| --- | --- |
| `RESOLVED` with `actorName` | Resolved title, green check, and actor-specific body. |
| `RESOLVED` without `actorName` | Resolved title, green check, and generic body. |
| `REOPENED` with `reason` | Reason body, regardless of target or actor. |
| `REOPENED` with `AI_ASSISTANCE` target | AI-assistance body when no reason exists. |
| `REOPENED` with `TECH_REQUIRED` target | Technician body when no reason exists. |
| `REOPENED` with an unknown target and AI actor | Actor-specific AI body. |
| `REOPENED` without a reason or AI actor | Technician fallback body. |
| Unknown kind with a reason | Humanized title and reason body. |
| Unknown kind with only an actor | Humanized title and actor body. |
| Unknown kind without reason or actor | Humanized title with no secondary body. |
| Any event with `timestamp` | Timestamp is forwarded to the shared receipt component. |

## Source Reference

- [OpenFrame OSS Library `ticket-event-message.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/ticket-event-message.tsx)

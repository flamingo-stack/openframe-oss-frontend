# Chat Ticket Event Message

The Chat Ticket Event Message module renders a compact lifecycle receipt inside a chat transcript. It turns ticket events into a title, status icon, optional explanatory text, and the timestamp associated with the containing message row.

The module is implemented by the OpenFrame Frontend Core library and consumed at runtime by the OpenFrame OSS Frontend web application. Its public component is `TicketEventMessage`; the component accepts the event payload defined by `TicketEventData` and delegates the visual frame to `AiAssistantInfo`.

## Purpose And Scope

Chat Ticket Event Message provides a stable presentation for ticket lifecycle events without requiring the backend to author complete display copy for every event. It currently gives special treatment to resolved and reopened tickets, while preserving unknown event kinds so that additions to the wire vocabulary remain visible instead of being discarded.

The module is responsible for:

- Selecting a human-readable title from the event kind.
- Choosing a success or informational icon.
- Composing body text from actor, reason, and reopening-target fields.
- Applying a deterministic reopening-target mapping when the backend supplies one.
- Falling back to actor classification for older payloads without a reopening target.
- Forwarding standard HTML attributes and a ref to the shared assistant-information presentation.

The module is not responsible for ticket mutation, event transport, persistence, authorization, or fetching ticket details.

## Module Position

The component belongs to the chat message presentation layer of `@flamingo-stack/openframe-frontend-core`. It sits between normalized chat message data and the shared informational row used to display assistant-oriented events.

```mermaid
flowchart LR
    WireEvent["Ticket lifecycle event"] --> EventData["TicketEventData"]
    EventData --> TicketMessage["TicketEventMessage"]
    TicketMessage --> CopyRules["Title and body rules"]
    TicketMessage --> StatusIcon["Status icon selection"]
    CopyRules --> AssistantInfo["AiAssistantInfo"]
    StatusIcon --> AssistantInfo
    AssistantInfo --> ChatRow["Rendered chat row"]
```

The surrounding chat engine, stream processors, and message-part views determine when a ticket event should be rendered. Chat Ticket Event Message focuses on the final event-specific presentation once its `data` prop is available.

## Core Components

### `TicketEventMessageProps`

`TicketEventMessageProps` extends `HTMLAttributes<HTMLDivElement>`, so callers can provide ordinary div attributes such as `className`, accessibility attributes, and event handlers. It adds two module-specific fields:

| Field | Type | Description |
| --- | --- | --- |
| `data` | `TicketEventData` | Required ticket lifecycle event payload. |
| `timestamp` | `Date` | Optional timestamp for the message row containing the event block. |

The component is exported with `forwardRef<HTMLDivElement>`, allowing a parent message list or focus manager to obtain the rendered root element.

### `TicketEventData`

The event payload contains the lifecycle kind and optional context used to compose the display copy:

| Field | Type | Use |
| --- | --- | --- |
| `kind` | `TicketEventKind` | Drives the primary resolved, reopened, or unknown branch. |
| `actorId` | `string` | Identifies the actor; it is accepted by the data contract but is not displayed by this component. |
| `actorName` | `string` | Names the actor in resolved and unknown-event copy, and in the AI fallback. |
| `actorType` | `string` | Classifies the actor for the legacy reopened-event fallback. |
| `reason` | `string` | Supplies the reopened reason or unknown-event body. |
| `targetStatusKind` | `string` | Selects deterministic reopened copy when present. |

The `actorType` and `targetStatusKind` vocabularies are intentionally open. The component therefore treats unrecognized values conservatively rather than assuming that the event is invalid.

### `TICKET_EVENT_KIND`

The shared message types define the known lifecycle constants:

- `RESOLVED`
- `REOPENED`

The component also handles any other string-compatible kind that reaches the renderer. This is important for forward compatibility with newer backend lifecycle events.

### `AiAssistantInfo`

`TicketEventMessage` delegates layout and common presentation to `AiAssistantInfo`. The shared component provides:

- A framed leading icon area.
- A required title.
- An optional secondary body line.
- Timestamp rendering.
- HTML attributes and ref behavior on the root element.

For this module, the leading icon is passed through `icon`; `leading` is not used. If the body is absent, `AiAssistantInfo` renders a title-only row.

## Event Rendering Rules

The rendering decision is made from the event payload before the shared view is returned.

```mermaid
flowchart TD
    Start["Receive TicketEventData"] --> KnownKind{{"Known lifecycle kind?"}}
    KnownKind -->|"RESOLVED"| Resolved["Title: Ticket Resolved"]
    KnownKind -->|"REOPENED"| Reopened["Title: Ticket Reopened"]
    KnownKind -->|"Other"| Unknown["Humanize the event kind"]
    Resolved --> ResolvedBody["Use actor name or generic resolved copy"]
    Reopened --> ReasonCheck{{"Reason supplied?"}}
    ReasonCheck -->|"Yes"| ReasonBody["Use the reason"]
    ReasonCheck -->|"No"| TargetCheck{{"Target status supplied?"}}
    TargetCheck -->|"Yes"| TargetBody["Use target-status copy"]
    TargetCheck -->|"No"| ActorCheck{{"AI actor type?"}}
    ActorCheck -->|"Yes"| AiBody["Use AI continuation copy"]
    ActorCheck -->|"No"| TechBody["Use technician reply copy"]
    Unknown --> UnknownBody["Use reason or actor copy when available"]
    ResolvedBody --> Output["Render AiAssistantInfo"]
    ReasonBody --> Output
    TargetBody --> Output
    AiBody --> Output
    TechBody --> Output
    UnknownBody --> Output
```

### Resolved Events

For `RESOLVED`:

- Title: `Ticket Resolved`.
- Icon: green `CheckCircleIcon`.
- Body with an actor name: `Resolved by {actorName}.`.
- Body without an actor name: `The ticket has been resolved.`.

The actor name is interpolated as display text; no actor lookup is performed by the component.

### Reopened Events

For `REOPENED`:

- Title: `Ticket Reopened`.
- Icon: pink `InfoCircleIcon`.
- Body priority is reason, then reopening target, then actor classification.

The deterministic target mapping is:

| `targetStatusKind` | Body |
| --- | --- |
| `AI_ASSISTANCE` | `The AI assistant will continue helping you in this conversation.` |
| `TECH_REQUIRED` | `A technician will reply when available.` |

If no mapped target is available, the component checks `actorType` case-insensitively. `AI`, `AGENT`, `ASSISTANT`, and `BOT` are treated as AI actors. An AI actor produces `{actorName} will continue assisting in this conversation.`, defaulting to `Fae` when no actor name exists. Any other actor type produces `A technician will reply when available.`.

The explicit target mapping takes precedence over actor classification. This makes the result stable when a newer backend can describe where the ticket reopened, while retaining compatibility with older payloads.

### Unknown Events

For any event kind other than `RESOLVED` and `REOPENED`:

- The icon remains the pink informational icon.
- The title is produced by replacing underscores, whitespace, and hyphens with spaces and title-casing each word.
- The body is the reason when available.
- Without a reason, the body is `By {actorName}.` when an actor name exists.
- With neither value, the body is omitted.

For example, `TICKET_ON_HOLD` becomes `Ticket On Hold`. Unknown events are never silently dropped, which allows the UI to remain useful as the lifecycle vocabulary evolves.

## Data And Copy Precedence

The body-copy precedence can be summarized as follows:

```mermaid
flowchart LR
    Event["Event payload"] --> Kind["Event kind"]
    Kind --> ResolvedBranch["Resolved branch"]
    Kind --> ReopenedBranch["Reopened branch"]
    Kind --> UnknownBranch["Unknown branch"]
    ReopenedBranch --> Reason["reason"]
    Reason -->|"missing"| Target["targetStatusKind"]
    Target -->|"missing or unmapped"| Actor["actorType and actorName"]
    ResolvedBranch --> ActorName["actorName"]
    UnknownBranch --> UnknownReason["reason"]
    UnknownReason -->|"missing"| UnknownActor["actorName"]
```

This ordering prevents a weaker heuristic from overriding explicit event context. In particular, a reopening reason wins over both target status and actor type.

## Component Interaction

The component interaction is deliberately small. It extracts the event fields, derives display state, creates the appropriate icon, and passes the result to the shared presentation component.

```mermaid
sequenceDiagram
    participant MessagePart as Chat message-part renderer
    participant TicketMessage as TicketEventMessage
    participant SharedInfo as AiAssistantInfo
    participant User as Chat user
    MessagePart->>TicketMessage: Provide data and optional timestamp
    TicketMessage->>TicketMessage: Classify kind and compose copy
    TicketMessage->>TicketMessage: Select success or information icon
    TicketMessage->>SharedInfo: Provide icon, title, body, timestamp, and attributes
    SharedInfo-->>User: Render lifecycle receipt
```

No network request or state update occurs during this interaction. The component is a pure presentation transformation for the supplied event data.

## Integration With Chat Message Rendering

The module is one specialized message-part presentation among the chat message components. A typical integration path is:

1. A chat transport or stream processor receives a message containing ticket-event data.
2. Message normalization identifies the ticket-event part.
3. The message-part renderer selects `TicketEventMessage`.
4. The event payload and containing row timestamp are passed as props.
5. `TicketEventMessage` derives copy and icon state.
6. `AiAssistantInfo` renders the final lifecycle receipt in the transcript.

The module tree places this component beside system-event and ticket-escalated message components. Those components represent related event-oriented UI, but this module should remain focused on ticket lifecycle receipts and should not duplicate their message contracts or rendering rules.

## Accessibility And DOM Behavior

The component inherits the DOM behavior of `AiAssistantInfo` and accepts standard div attributes. Consumers should use the inherited attribute surface for any required labeling or testing hooks. The status distinction is communicated visually through the icon and text; callers should preserve the generated title and body rather than replacing them with icon-only UI.

The forwarded ref targets the root `HTMLDivElement` rendered by the shared presentation component. This supports message-list measurement, scrolling, and focus coordination without exposing internal implementation details.

## Compatibility Considerations

### Open Event Vocabulary

The wire format allows event kinds beyond the two constants currently known by the client. New kinds are displayed using `humanizeKind`, so adding a backend event does not automatically make the message disappear. A future UI enhancement can add an explicit branch without changing the fallback behavior.

### Older Reopened Payloads

Older backends may omit `targetStatusKind`. The component then falls back to `actorType`, preserving the earlier AI-versus-human behavior. If `actorType` is also absent or unrecognized, the safe default is a technician response.

### Actor Classification

AI actor matching is case-insensitive and limited to the set `AI`, `AGENT`, `ASSISTANT`, and `BOT`. Any other value is treated as human. This prevents arbitrary or future actor labels from accidentally receiving AI-specific copy.

## Testing Scenarios

Tests for this module should cover the observable title, body, icon branch, timestamp forwarding, and ref behavior. At minimum, verify:

- Resolved event with and without `actorName`.
- Reopened event with a `reason`.
- Reopened event with `AI_ASSISTANCE` and `TECH_REQUIRED` targets.
- Reopened event with an unmapped target and an AI actor.
- Reopened event with an unmapped target and a human or missing actor type.
- Case-insensitive AI actor values such as `bot` and `assistant`.
- Unknown kinds containing underscores, spaces, and hyphens.
- Unknown events with reason, actor-only, and empty body data.
- Timestamp and arbitrary HTML attributes reaching `AiAssistantInfo`.
- Forwarded refs resolving to the rendered root element.

## Source And Ownership

The implementation is supplied by the OpenFrame Frontend Core library consumed by this repository:

- [Ticket event message source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/ticket-event-message.tsx)

The consuming application is OpenFrame OSS Frontend. The component itself does not publish a separate route or API endpoint; it is a reusable UI component assembled into the application's chat experience.

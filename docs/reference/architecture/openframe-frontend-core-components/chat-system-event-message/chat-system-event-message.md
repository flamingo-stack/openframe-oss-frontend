# Chat System Event Message

The Chat System Event Message module renders system-generated participation events in the Fae chat v2 thread. It converts the backend's fixed plain-text announcements into an informational chat row: a technician joining receives a technician-specific presentation with an avatar, while a technician leaving or any other system line receives an informational presentation.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. The source is [system-event-message.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/system-event-message.tsx).

## Purpose and Scope

Chat System Event Message provides a small adapter between a chat protocol and the visual chat information row:

- It accepts the system line exactly as sent by the backend.
- It recognizes the two fixed event formats, `"{name} joined the chat"` and `"{name} left the chat"`.
- It gives join events a technician avatar and friendly explanatory copy.
- It gives leave events a technician-specific title and explanatory copy.
- It preserves unrecognized system text as the title instead of attempting to reinterpret it.
- It forwards an optional timestamp and standard `HTMLDivElement` attributes to the underlying presentation component.

The module does not parse structured event objects, perform network requests, manage chat state, or decide whether an event should be displayed. Those responsibilities remain with the chat message pipeline and its caller.

## Architecture Overview

Chat System Event Message is a presentation boundary. The caller supplies a backend system line and optional display metadata. The component classifies the line, builds the appropriate visual properties, and delegates rendering to `AiAssistantInfo`.

```mermaid
flowchart LR
    BackendLine["Backend system line"] --> SystemEventMessage["SystemEventMessage"]
    SystemEventMessage --> JoinMatch["Joined pattern"]
    SystemEventMessage --> LeaveMatch["Left pattern"]
    SystemEventMessage --> OtherLine["Other system line"]
    JoinMatch --> JoinedView["AiAssistantInfo with SquareAvatar"]
    LeaveMatch --> LeftView["AiAssistantInfo with InfoCircleIcon"]
    OtherLine --> OtherView["AiAssistantInfo with InfoCircleIcon"]
```

The module belongs to the chat component family in `openframe-frontend-core`. It relies on three imported presentation pieces:

| Dependency | Role in Chat System Event Message |
| --- | --- |
| `AiAssistantInfo` | Renders the title, optional body, timestamp, and leading visual used for every branch. |
| `SquareAvatar` | Renders the round technician avatar for a recognized join event. The extracted technician name is used for both `alt` and fallback content. |
| `InfoCircleIcon` | Renders the informational leading icon for leave events and unrecognized system lines. |

The supplied source imports these dependencies from the same frontend-core component library. Their internal implementations are outside the provided component boundary, so this module documents their observable role here rather than duplicating their implementation details.

## Public API

### SystemEventMessageProps

`SystemEventMessageProps` extends React's `HTMLAttributes<HTMLDivElement>` and adds the following event-specific properties:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `text` | `string` | Yes | The system line exactly as sent by the backend. It is classified using the module's anchored patterns. |
| `timestamp` | `Date` | No | Optional timestamp passed to `AiAssistantInfo`. |
| Standard `HTMLDivElement` attributes | React HTML attribute types | No | Additional div attributes are collected and forwarded to the rendered information row. |

The exported component is a `forwardRef` component whose ref targets an `HTMLDivElement`. The component sets its React display name to `SystemEventMessage` for debugging and component inspection.

## Event Classification

Classification is deliberately narrow and is based on two regular expressions:

```typescript
const JOINED = /^(.+) joined the chat$/;
const LEFT = /^(.+) left the chat$/;
```

Both expressions are anchored at the beginning and end of the string. The captured group must contain at least one character and is treated as the participant name. Matching is case-sensitive because the contract is the exact server-side copy.

### Joined Event

A text value matching `^(.+) joined the chat$` is rendered as follows:

| Rendered property | Value |
| --- | --- |
| Leading visual | `SquareAvatar` with `alt` and `fallback` set to the captured name, `size="lg"`, `variant="round"`, and `className="shrink-0"` |
| Title | `Technician Joined` |
| Body | `You're now chatting with {name}.` |
| Timestamp | The supplied `timestamp`, if present |

The captured name is not normalized or separately looked up. The backend-provided name is used directly in the avatar and body copy.

### Left Event

A text value matching `^(.+) left the chat$` is rendered with the informational icon:

| Rendered property | Value |
| --- | --- |
| Leading visual | `InfoCircleIcon` with `className="size-6 text-ods-accent"` |
| Title | `Technician Left` |
| Body | `{name} left the conversation.` |
| Timestamp | The supplied `timestamp`, if present |

The leave branch is evaluated after the join branch. Because the join pattern is checked first, a line cannot be treated as both event types.

### Unrecognized System Line

Any text that does not match the joined pattern is checked against the left pattern. If it also fails the left pattern, the component keeps the original `text` as the title and does not provide a body.

This fallback behavior is important for forward compatibility: a newly introduced system line remains visible without being incorrectly labeled as a join or leave event.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive text, timestamp, and div attributes"] --> CheckJoined{"Matches joined pattern?"}
    CheckJoined -->|"Yes"| ExtractJoined["Extract participant name"]
    ExtractJoined --> BuildJoined["Build technician joined props"]
    BuildJoined --> RenderJoined["Render AiAssistantInfo with SquareAvatar"]
    CheckJoined -->|"No"| CheckLeft{"Matches left pattern?"}
    CheckLeft -->|"Yes"| ExtractLeft["Extract participant name"]
    ExtractLeft --> BuildLeft["Build technician left props"]
    BuildLeft --> RenderLeft["Render AiAssistantInfo with InfoCircleIcon"]
    CheckLeft -->|"No"| BuildFallback["Use original text as title"]
    BuildFallback --> RenderFallback["Render AiAssistantInfo with InfoCircleIcon"]
```

The implementation uses `RegExp.exec` and reads the first capture group. A failed match produces no captured name, which drives the next classification step or the fallback branch.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller
    participant EventMessage as SystemEventMessage
    participant InfoRow as AiAssistantInfo
    participant Visual as SquareAvatarOrInfoIcon
    Caller->>EventMessage: Provide text and optional timestamp
    EventMessage->>EventMessage: Match joined or left contract
    alt Joined event
        EventMessage->>Visual: Create SquareAvatar from captured name
        EventMessage->>InfoRow: Pass joined title, body, timestamp, and avatar
    else Left event
        EventMessage->>Visual: Create InfoCircleIcon
        EventMessage->>InfoRow: Pass left title, body, timestamp, and icon
    else Other system line
        EventMessage->>Visual: Create InfoCircleIcon
        EventMessage->>InfoRow: Pass original text as title and no body
    end
    InfoRow-->>Caller: Render informational chat row
```

The event component does not render a separate DOM structure for each event type. All branches delegate to `AiAssistantInfo`; only the title, body, leading visual, and shared metadata differ.

## Data and Propagation Rules

The component's data flow is intentionally one-way:

1. `text` enters as an opaque backend string.
2. The event classifier optionally extracts a participant name.
3. The classifier selects presentation props for `AiAssistantInfo`.
4. `timestamp` is passed through unchanged.
5. Remaining div attributes are collected from the component props and passed through to `AiAssistantInfo`.
6. The forwarded ref is attached to `AiAssistantInfo`.

```mermaid
flowchart LR
    InputText["text: string"] --> Classifier["Anchored regex classifier"]
    InputTime["timestamp?: Date"] --> PresentationProps["Presentation props"]
    InputAttrs["HTML div attributes"] --> PresentationProps
    Classifier --> PresentationProps
    PresentationProps --> InfoRow["AiAssistantInfo"]
```

There is no mutation, asynchronous work, state update, or side effect in the component. Re-rendering with a different `text` recomputes the classification and presentation values.

## Behavioral Contract

### Fixed Backend Copy

The source documents that the chat backend announces technician handoff using the exact phrases `"{name} joined the chat"` and `"{name} left the chat"`. Changes to server wording, capitalization, punctuation, or spacing will cause the line to use the fallback presentation unless the regular expressions are updated together with the backend contract.

### Name Handling

The name capture uses `(.+)`, so it accepts any non-empty sequence of characters, including spaces. The component does not trim, escape, validate, or canonicalize the captured value before passing it to the avatar or inserting it into the body string. The rendering dependency is therefore responsible for safely rendering the resulting text.

### Timestamp Handling

`timestamp` is optional. When provided, it is forwarded to `AiAssistantInfo`; when omitted, the event component does not synthesize a timestamp.

### Attribute and Ref Handling

Because the props extend `HTMLAttributes<HTMLDivElement>`, callers can supply regular div attributes. The component also uses `forwardRef<HTMLDivElement, SystemEventMessageProps>`, allowing a parent to access the underlying information row's div ref through the component boundary.

## Example Classification Table

| Input `text` | Classification | Title | Body | Leading visual |
| --- | --- | --- | --- | --- |
| `Alex joined the chat` | Joined event | `Technician Joined` | `You're now chatting with Alex.` | Alex avatar |
| `Alex left the chat` | Left event | `Technician Left` | `Alex left the conversation.` | Info icon |
| `Chat transferred` | Unrecognized system line | `Chat transferred` | None | Info icon |

The examples describe the component's string contract; they do not imply that the module creates or receives these messages itself.

## Integration Guidance

Use Chat System Event Message when the chat message pipeline has already identified a system event and has the backend's plain-text line available. Pass the original line as `text` rather than pre-converting it to a title or body so the module can preserve its fallback behavior.

When changing the module:

- Keep the joined and left patterns synchronized with the backend's fixed copy.
- Preserve the fallback path so unknown system announcements remain visible.
- Treat the captured participant name as display data, not as an identifier.
- Preserve the optional timestamp and div attribute forwarding.
- Keep the `HTMLDivElement` ref contract stable for callers that measure, focus, or otherwise inspect the information row.
- Verify all three paths: joined, left, and unrecognized text.

## Error and Edge-Case Behavior

The module has no explicit error state. Its principal edge cases are handled through classification:

- Empty text does not match either pattern and is rendered as an empty title through the fallback path.
- A differently capitalized phrase does not match because the expressions are case-sensitive.
- Additional punctuation or trailing whitespace prevents a match because the patterns are end-anchored.
- A line containing `joined the chat` or `left the chat` as part of a longer unmatched sentence remains an unrecognized system line.
- A participant name containing spaces is captured as one name because the group is greedy and the event suffix is fixed.

These behaviors follow directly from the two regular expressions and should be considered when introducing new backend event formats.

## Testing Considerations

Tests or manual verification should cover:

1. A standard joined event and its avatar, title, body, and timestamp.
2. A standard left event and its icon, title, body, and timestamp.
3. An unrecognized event and preservation of its original text.
4. Names containing spaces.
5. Inputs with changed capitalization, punctuation, or trailing whitespace to confirm the fixed-copy contract.
6. Forwarded div attributes and an `HTMLDivElement` ref.

The provided source contains no test implementation, so the cases above describe the observable contract rather than a claim about existing test coverage.

## Module Boundaries

Chat System Event Message is intentionally narrower than the surrounding chat system:

- It does not own message storage or subscription behavior.
- It does not process NATS, SSE, or WebSocket payloads.
- It does not create technician handoff events.
- It does not render the complete chat thread.
- It does not provide localization or configurable event wording.
- It does not interpret structured metadata beyond the fixed text patterns.

Its responsibility ends after translating one system line into the shared informational row presentation supplied by `AiAssistantInfo`.

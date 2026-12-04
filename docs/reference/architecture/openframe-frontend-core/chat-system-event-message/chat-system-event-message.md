# Chat System Event Message

The Chat System Event Message module renders non-author chat events in the Fae chat v2 thread. It converts the backend's fixed technician handoff lines into human-readable status cards and preserves all other system text as an informational message.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The source file is [`system-event-message.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/system-event-message.tsx).

## Purpose and Scope

Chat System Event Message is a presentation component for system-generated chat lines. Its responsibilities are deliberately narrow:

- Accept the exact line emitted by the chat backend.
- Detect the two supported technician handoff formats.
- Render a specialized joined or left state when the line matches.
- Render an informational fallback for every other line.
- Preserve normal `div` attributes, a forwarded DOM ref, and an optional timestamp.

It does not create events, modify message text at the transport layer, subscribe to chat updates, or decide whether a line should be displayed. Those concerns remain with the surrounding chat message and transport layers.

## Module Position in the Chat Stack

The component sits at the boundary between normalized chat message data and the visual chat thread. The backend supplies a plain string; the component classifies that string and delegates the visual layout to `AiAssistantInfo`.

```mermaid
flowchart LR
    Backend["Chat backend"] --> Message["System message text"]
    Message --> Event["SystemEventMessage"]
    Event --> Joined["Joined presentation"]
    Event --> Left["Left presentation"]
    Event --> Fallback["Informational fallback"]
    Joined --> Info["AiAssistantInfo"]
    Left --> Info
    Fallback --> Info
    Joined --> Avatar["SquareAvatar"]
    Left --> Icon["InfoCircleIcon"]
    Fallback --> Icon
```

The component is part of the `openframe-frontend-core` library rather than an application-specific route. The library supplies the event component and its presentation primitives; the consuming application supplies the message text and timestamp.

## Public API

### SystemEventMessageProps

`SystemEventMessageProps` is the only module-specific public type. It extends `HTMLAttributes<HTMLDivElement>`, so callers can provide standard `div` properties in addition to the module's fields.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `text` | `string` | Yes | The system line exactly as received from the backend. It is used for classification and fallback display. |
| `timestamp` | `Date` | No | Timestamp passed to the shared information presentation. |
| Standard `div` attributes | `HTMLAttributes<HTMLDivElement>` | No | Attributes such as `className`, event handlers, and accessibility metadata. |
| `ref` | `React.Ref<HTMLDivElement>` | No | Forwarded to the rendered `AiAssistantInfo` root through `forwardRef`. |

The exported component is `SystemEventMessage`. Its declared display name is also `SystemEventMessage`, which helps React tooling identify the forwarded component.

## Event Classification Contract

The backend currently emits two fixed sentence shapes. The component treats these strings as a protocol contract rather than as arbitrary natural language.

```mermaid
flowchart TD
    Start["Incoming system text"] --> JoinCheck{{"Matches joined pattern?"}}
    JoinCheck -->|"yes"| JoinedState["Technician Joined"]
    JoinCheck -->|"no"| LeftCheck{{"Matches left pattern?"}}
    LeftCheck -->|"yes"| LeftState["Technician Left"]
    LeftCheck -->|"no"| GenericState["Original text with info icon"]
```

### Joined Events

A joined event must match the anchored pattern:

```text
{name} joined the chat
```

For example, `Alex joined the chat` captures `Alex` as the technician name. The component then renders:

- Title: `Technician Joined`
- Body: `You're now chatting with {name}.`
- Leading visual: a round, large `SquareAvatar`
- Avatar `alt`: the captured name
- Avatar fallback: the captured name
- Timestamp: the optional `timestamp` prop

The regular expression is anchored at both ends, so additional text before or after the sentence prevents joined classification. The capture is greedy, allowing names containing spaces.

### Left Events

A left event must match the anchored pattern:

```text
{name} left the chat
```

For example, `Alex left the chat` captures `Alex` and renders:

- Title: `Technician Left`
- Body: `{name} left the conversation.`
- Leading visual: the accent-colored `InfoCircleIcon`
- Timestamp: the optional `timestamp` prop

The backend wording uses `left the chat`, while the user-facing body intentionally says `left the conversation`.

### Fallback Events

Any text that does not match either fixed pattern is rendered without rewriting:

- Title: the original `text` value
- Body: omitted
- Leading visual: the accent-colored `InfoCircleIcon`
- Timestamp: the optional `timestamp` prop

This includes empty strings, differently punctuated messages, extra whitespace, and strings such as `Alex left the conversation`. The fallback behavior prevents the component from presenting an unsupported message as a recognized technician transition.

## Rendering Behavior

The implementation checks the joined expression first, then the left expression. Because the patterns are mutually exclusive under their fixed suffixes, the ordering is primarily an explicit statement of precedence and makes the contract easy to extend.

```mermaid
sequenceDiagram
    participant Thread as Chat thread
    participant Event as SystemEventMessage
    participant Info as AiAssistantInfo
    participant Primitive as Visual primitive
    Thread->>Event: Pass text and optional timestamp
    Event->>Event: Test joined pattern
    alt joined event
        Event->>Primitive: Create SquareAvatar from captured name
        Event->>Info: Render joined title and body
    else not joined
        Event->>Event: Test left pattern
        alt left event
            Event->>Primitive: Create InfoCircleIcon
            Event->>Info: Render left title and body
        else other system text
            Event->>Primitive: Create InfoCircleIcon
            Event->>Info: Render original text as title
        end
    end
    Info-->>Thread: Render system event row
```

### Joined Rendering

The joined branch passes a `leading` prop to `AiAssistantInfo`. The avatar is configured with `variant="round"`, `size="lg"`, and `className="shrink-0"`. Both its accessible alternative text and visual fallback are the captured technician name.

### Left and Fallback Rendering

The non-joined branch always passes an `icon` prop. The icon is an `InfoCircleIcon` with `className="size-6 text-ods-accent"`. Conditional values determine the rest of the presentation:

- If the left pattern matches, the title and body describe the technician leaving.
- Otherwise, the title is the original text and the body is `undefined`.

## Component Relationships

The module has one public component and three important implementation dependencies.

```mermaid
classDiagram
    class SystemEventMessage {
        +text: string
        +timestamp?: Date
        +HTMLAttributes~HTMLDivElement~
        +forwardRef~HTMLDivElement~()
    }
    class AiAssistantInfo {
        +title
        +body?
        +timestamp?
        +leading?
        +icon?
    }
    class SquareAvatar {
        +alt
        +fallback
        +size
        +variant
    }
    class InfoCircleIcon {
        +className
    }
    SystemEventMessage --> AiAssistantInfo : delegates layout
    SystemEventMessage --> SquareAvatar : joined state
    SystemEventMessage --> InfoCircleIcon : left or fallback state
```

- **`AiAssistantInfo`** provides the shared system-information layout and receives the title, optional body, timestamp, and one leading visual.
- **`SquareAvatar`** identifies the technician in the joined state through the captured name.
- **`InfoCircleIcon`** communicates that a left or generic event is informational rather than a user-authored message.
- **React `forwardRef`** exposes the underlying information row's `HTMLDivElement` to the parent.

## Prop Forwarding and DOM Integration

The component destructures `text` and `timestamp`, then collects all remaining properties in `props`. Those properties are spread onto `AiAssistantInfo` in every branch. This means callers receive consistent behavior regardless of event type:

1. `text` controls classification and is not forwarded as a DOM attribute.
2. `timestamp` is explicitly forwarded to the presentation component.
3. Other `div` attributes are forwarded unchanged.
4. The ref is passed to `AiAssistantInfo` in the same render path.

When adding props, preserve this distinction. Message classification should continue to use the backend text, while layout and DOM concerns should remain delegated to `AiAssistantInfo`.

## Data and Control Flow

```mermaid
flowchart TD
    Input["text and timestamp"] --> MatchJoined["JOINED.exec(text)"]
    MatchJoined -->|"capture name"| JoinedData["name, joined title, joined body"]
    MatchJoined -->|"no capture"| MatchLeft["LEFT.exec(text)"]
    MatchLeft -->|"capture name"| LeftData["name, left title, left body"]
    MatchLeft -->|"no capture"| FallbackData["original text, no body"]
    JoinedData --> JoinedVisual["SquareAvatar"]
    LeftData --> InfoVisual["InfoCircleIcon"]
    FallbackData --> InfoVisual
    JoinedVisual --> Render["AiAssistantInfo"]
    InfoVisual --> Render
    Render --> Output["System event row"]
```

The regular expression result is used only for display data. No state is stored, no asynchronous work is performed, and no side effects occur during rendering.

## Usage Guidance

Callers should pass the backend's system line unchanged. Do not pre-trim, rewrite, localize, or replace the fixed suffixes before rendering, because doing so can change classification.

```tsx
<SystemEventMessage
  text="Alex joined the chat"
  timestamp={eventTimestamp}
  className="chat-event"
/>
```

For a generic event, the same component can be used without a special mode:

```tsx
<SystemEventMessage
  text="The conversation was transferred to the support queue."
  timestamp={eventTimestamp}
/>
```

The second example displays the supplied text as the title and uses the information icon fallback.

## Accessibility and Visual Semantics

- Joined events expose the technician name through the avatar's `alt` text.
- Joined events also use the technician name as the avatar fallback, so an image-free avatar remains identifiable.
- Left and generic events use an icon with the accent color to establish an informational status.
- The component preserves caller-supplied HTML attributes, allowing the consuming chat surface to add test identifiers, classes, or accessibility metadata.
- The optional timestamp remains available to the shared information component for consistent temporal context.

## Testing Considerations

Tests for this module should focus on the classification contract and the delegation payload rather than implementation details of the shared layout. At minimum, cover:

1. A standard joined line, verifying the joined title, body, and technician avatar.
2. A multi-word technician name, verifying the complete name is captured.
3. A standard left line, verifying the left title, body, and information icon.
4. An unrelated system line, verifying the original text is retained as the title and no body is rendered.
5. Near misses with extra prefixes, suffixes, punctuation, or alternate wording, verifying they use the fallback branch.
6. Timestamp forwarding in all branches.
7. Forwarding of standard `div` attributes and the ref.

## Maintenance Notes

The two regular expressions are the compatibility boundary with the backend. If the backend changes the sentence shape, update the expressions and the user-facing mapping together, and add coverage for the new exact contract. Avoid broadening the patterns casually: accepting loosely similar text could misclassify future system events.

The component is intentionally stateless and synchronous. Changes should preserve these properties unless the chat message contract itself requires richer event data. For new event types, prefer an explicit pattern and an explicit presentation branch while retaining the existing generic fallback for unknown text.

## Source and Ownership

The implementation belongs to the shared OpenFrame frontend library at version `0.0.977` as consumed by this repository. This application documents and runs the component, but the component source and its reusable presentation dependencies are maintained in the library repository.

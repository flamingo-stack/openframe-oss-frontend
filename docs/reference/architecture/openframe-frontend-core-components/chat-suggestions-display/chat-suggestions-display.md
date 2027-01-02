# Chat Suggestions Display

## Overview

The Chat Suggestions Display module renders a structured `data-suggestions` chat part as grouped, selectable prompt chips. It is implemented in the OpenFrame OSS Library and consumed at runtime by the OpenFrame OSS Frontend web application.

The component has three responsibilities:

- Render each suggestion group and its caption.
- Render the group's prompts as wrapping question chips.
- Route a selected prompt either to an explicit callback or to the chat panel that contains the component.

The module does not fetch suggestions, manage conversation state, or define the suggestion protocol. Those concerns remain with the chat protocol, chat panel, and caller that supplies the `data` and optional `onPick` callback.

## Source And Ownership

- **Implementation:** `SuggestionsDisplay` in the OpenFrame OSS Library.
- **Consumed by:** OpenFrame OSS Frontend web application.
- **Artifact:** `@flamingo-stack/openframe-frontend-core`.
- **Source file:** [`suggestions-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/suggestions-display.tsx)

This repository consumes the component library rather than defining the component locally.

## Module Architecture

`SuggestionsDisplay` is a presentational adapter between the chat-protocol suggestion payload and the reusable quick-action chip UI. Its only local state is the resolved prompt-selection function; the component itself is otherwise stateless.

```mermaid
flowchart LR
    ChatPart["Chat Suggestions Part"] --> SuggestionsDisplay["Suggestions Display"]
    SuggestionsDisplay --> GroupCaption["Group Caption"]
    SuggestionsDisplay --> PromptChips["Question Prompt Chips"]
    SuggestionsDisplay --> Note["Optional Note"]
    PromptChips --> QuickAction["Quick Action Chip Button"]
    QuickAction --> Selection["Prompt Selection"]
    Selection --> ExplicitPick["Explicit onPick Callback"]
    Selection --> PanelSend["Chat Panel sendPrompt"]
```

### Core Components

#### `SuggestionsDisplayProps`

`SuggestionsDisplayProps` defines the component boundary:

- `data`: the `data` payload associated with a `ChatSuggestionsPart`.
- `onPick`: an optional callback receiving the selected prompt text and, when present, a `PlaybookRequest`.

The `data` type is derived directly from the chat protocol's `ChatSuggestionsPart['data']`, so the component remains aligned with the protocol contract instead of duplicating its shape.

#### `SuggestionsDisplay`

`SuggestionsDisplay` receives the suggestion payload, resolves a destination for selections, and renders the payload in display order:

1. Groups are iterated in the order supplied by `data.groups`.
2. Each group's `label` is rendered above its prompts.
3. Prompts are iterated in the order supplied by `group.prompts`.
4. Each prompt is rendered as a question-style `QuickActionChipButton`.
5. `data.note` is rendered after all groups only when it is truthy.

## Dependency Relationships

The component imports four responsibilities from the OpenFrame OSS Library:

| Dependency | Role in Chat Suggestions Display |
| --- | --- |
| `ChatSuggestionsPart` | Supplies the type of the `data` payload. |
| `PlaybookRequest` | Types an optional playbook request returned with a selected prompt. |
| `sentByChip` | Converts a prompt chip into the text and optional playbook data passed to the destination. |
| `useChatPanel` | Provides the containing panel's `sendPrompt` fallback. |
| `QuickActionChipButton` | Supplies the interactive question-chip presentation. |

```mermaid
flowchart TD
    Protocol["Chat Protocol"] --> PartType["ChatSuggestionsPart Data"]
    Playbook["Playbook Protocol"] --> PlaybookType["PlaybookRequest"]
    Playbook --> SentByChip["sentByChip"]
    PanelContext["Chat Panel Context"] --> PanelHook["useChatPanel"]
    ChipUI["Quick Action Chip UI"] --> ChipButton["QuickActionChipButton"]
    PartType --> Display["SuggestionsDisplay"]
    PlaybookType --> Display
    SentByChip --> Display
    PanelHook --> Display
    ChipButton --> Display
```

## Rendering Model

The rendered structure is a vertical stack of suggestion groups. Each group contains a secondary-text caption followed by a wrapping row of prompt chips. An optional secondary-text note appears below the groups.

```mermaid
flowchart TD
    Root["Suggestions Display Root"] --> Groups["Suggestion Groups"]
    Groups --> Group["One Group"]
    Group --> Label["Group Label"]
    Group --> PromptRow["Wrapping Prompt Row"]
    PromptRow --> Prompt["Question Chip"]
    Root --> OptionalNote["Optional Note"]
```

The implementation uses utility classes to express the layout:

- The root and each group use a vertical flex layout.
- `min-w-0` allows the display to participate safely in constrained chat layouts.
- Prompt chips are placed in a wrapping flex row rather than a horizontally scrolling list.
- Spacing is taken from the system spacing variables.
- Group labels use the secondary text color and `text-h5` typography.
- The optional note uses the secondary text color and `text-h6` typography.

## Selection Flow

A prompt can be selected only when a destination function is available. The destination is resolved as follows:

1. Use the supplied `onPick` callback when the caller provides one.
2. Otherwise, use `panel.sendPrompt` from `useChatPanel` when a chat panel context is available.
3. If neither exists, render the chip without an `onSelect` handler.

When a selectable prompt is activated, the component passes the prompt through `sentByChip`. The returned `text` and optional `playbook` are then forwarded to the resolved destination.

```mermaid
flowchart TD
    Start["User Selects Prompt Chip"] --> Resolve["Resolve Selection Destination"]
    Resolve --> HasCallback{{"Explicit onPick Exists?"}}
    HasCallback -->|"Yes"| Callback["Use onPick"]
    HasCallback -->|"No"| HasPanel{{"Chat Panel Exists?"}}
    HasPanel -->|"Yes"| SendPrompt["Use panel.sendPrompt"]
    HasPanel -->|"No"| Disabled["Chip Has No Selection Handler"]
    Callback --> Normalize["Call sentByChip"]
    SendPrompt --> Normalize
    Normalize --> Forward["Forward Text And Optional Playbook"]
```

### Precedence And Fallback Behavior

The explicit callback takes precedence over the panel fallback. This makes the module usable in two contexts:

- **Embedded in a chat panel:** omit `onPick` and allow the component to use the panel's `sendPrompt` function.
- **Controlled by a message or host surface:** provide `onPick` to decide where the prompt and optional playbook request should go.

If the component is rendered outside a chat panel and no callback is supplied, it remains display-only. This behavior avoids calling an unavailable destination and is represented by leaving `onSelect` undefined.

## Data And Interaction Contract

The component expects a suggestion payload with the following observable structure:

```typescript
interface SuggestionsData {
  groups: Array<{
    label: string;
    prompts: Array<{
      label: string;
      icon?: unknown;
    }>;
  }>;
  note?: string;
}
```

The exact protocol type is `ChatSuggestionsPart['data']`; the illustrative shape above describes only the fields accessed by this component and is not a replacement for the protocol definition.

A prompt selection produces this callback contract:

```typescript
type PickSuggestion = (
  prompt: string,
  playbook?: PlaybookRequest,
) => void;
```

The component does not inspect or transform the prompt itself. `sentByChip(prompt)` owns the conversion from the chip representation to the message text and optional playbook request.

## Process Flow

The component's render-time and interaction-time behavior can be summarized as follows:

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Display as "SuggestionsDisplay"
    participant Panel as "Chat Panel Context"
    participant Chip as "Quick Action Chip"
    participant Mapper as "sentByChip"
    participant Destination as "Prompt Destination"
    Caller->>Display: "Provide data and optional onPick"
    Display->>Panel: "Read panel context"
    Display-->>Caller: "Render groups, chips, and optional note"
    Caller->>Chip: "Select a prompt"
    Chip->>Display: "Invoke onSelect"
    Display->>Mapper: "Convert selected prompt"
    Mapper-->>Display: "Return text and optional playbook"
    Display->>Destination: "Forward selected prompt"
```

## Accessibility And Interaction Considerations

The module delegates interactive behavior to `QuickActionChipButton`, including the button semantics and selection handling supplied by that component. `SuggestionsDisplay` contributes the visible group labels and prompt labels but does not add custom keyboard, focus, or event-management logic.

Because prompt chips are rendered from the supplied data, callers should provide distinct prompt labels within a group. Those labels are also used as React keys, so duplicate labels can reduce the reliability of list reconciliation.

## Error And Empty-State Behavior

The implementation has no loading, error, or empty-state branch:

- An empty `groups` array renders the root container without group content.
- A group with no prompts renders its label and an empty prompt row.
- A falsy `note` is omitted.
- Missing selection destinations do not throw; the chips render without selection handlers.

Data validation and decisions about whether suggestions should be shown belong to the chat protocol producer or the parent surface.

## Integration Guidance

When integrating the component into a chat message or panel:

1. Pass the `data` payload from the `ChatSuggestionsPart` without reshaping it.
2. Omit `onPick` when the component should send through the current chat panel.
3. Provide `onPick` when a message action or host surface must own prompt dispatch.
4. Preserve the `playbook` argument when forwarding the callback, because chip selection can carry both prompt text and playbook metadata.
5. Ensure the component is rendered within the intended styling and chat context when relying on the panel fallback.

The module is a view-level component. Conversation creation, transport, persistence, streaming, and server-side suggestion generation are outside its implementation boundary.

## Testing Focus

Tests for this module should verify the observable contract rather than internal implementation details:

- Each group label is rendered in input order.
- Each prompt label is rendered as a question-style chip.
- The optional note appears only when supplied.
- An explicit `onPick` callback receives the text and optional playbook returned by the chip mapping behavior.
- The panel `sendPrompt` function is used when `onPick` is absent and panel context is available.
- Chips do not dispatch when neither destination is available.
- Empty groups and groups without prompts render without exceptions.

## Runtime Boundary

Chat Suggestions Display is part of the frontend component layer supplied by `@flamingo-stack/openframe-frontend-core`. It does not publish an API endpoint or communicate directly with NATS, SSE, or a backend service. Any network or conversation effects occur after the selected prompt is handed to the callback or chat panel.

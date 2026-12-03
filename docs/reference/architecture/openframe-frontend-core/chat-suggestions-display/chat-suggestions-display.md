# Chat Suggestions Display

The Chat Suggestions Display module renders structured assistant suggestions as grouped, selectable prompt chips. It is implemented by the reusable `SuggestionsDisplay` component in the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application through that package.

The component is intentionally presentational: it does not fetch suggestions, mutate chat state directly, or decide how prompts are generated. It receives decoded `data-suggestions` payload data, renders each group, and delegates a selected prompt either to a caller-provided callback or to the surrounding chat panel.

## Module Location

- **Published package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`suggestions-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/suggestions-display.tsx)
- **Primary export:** `SuggestionsDisplay`
- **Primary contract:** `SuggestionsDisplayProps`
- **Wire part:** `ChatSuggestionsPart`, identified by the `data-suggestions` type

## Purpose And Responsibilities

Chat Suggestions Display provides a compact affordance for continuing a conversation. Its responsibilities are to:

1. Render one section for every suggestion group.
2. Show the group's caption above its prompts.
3. Lay out prompt chips in a wrapping row.
4. Preserve the prompt's icon and user-facing label.
5. Send the prompt value when a chip is selected.
6. Render an optional explanatory note after all groups.

It does not own the suggestion payload, perform network requests, validate prompt text, or maintain selection state. Those concerns remain with the chat protocol, the parent message renderer, and the chat panel runtime.

## Architecture Overview

The module sits between decoded chat-message data and the reusable quick-action interaction surface. The application supplies the data through the frontend-core package; the component uses the nearest chat panel only when no explicit selection handler is provided.

```mermaid
flowchart LR
    Wire["data-suggestions payload"] --> Decode["Chat message decoder"]
    Decode --> Display["SuggestionsDisplay"]
    Display --> Groups["Suggestion groups"]
    Groups --> Chips["QuickActionChipButton"]
    Chips --> Handler["onPick callback"]
    Chips --> Panel["Chat panel sendPrompt"]
    Handler --> Composer["Parent message flow"]
    Panel --> Composer
```

### Component Relationships

| Component | Role | Relationship To Chat Suggestions Display |
|---|---|---|
| `ChatSuggestionsPart` | Protocol contract | Defines the `data-suggestions` part and its `groups` and optional `note` data. |
| `SuggestionsDisplayProps` | Component contract | Exposes the decoded suggestion data and optional prompt-selection callback. |
| `SuggestionsDisplay` | Presentation component | Maps groups and prompts into the rendered structure. |
| `useChatPanel` | Runtime context hook | Provides the fallback `sendPrompt` operation when a caller does not pass `onPick`. |
| `QuickActionChipButton` | Interactive design-system component | Renders each prompt as a question-style chip and invokes `onSelect`. |

## Public API

### `SuggestionsDisplayProps`

```typescript
export interface SuggestionsDisplayProps {
  data: ChatSuggestionsPart['data'];
  onPick?: (prompt: string) => void;
}
```

#### `data`

The decoded payload associated with a `ChatSuggestionsPart`. It contains:

- `groups`: an ordered array of suggestion groups.
- `note`: an optional trailing note displayed beneath the groups.

Each group is expected to provide a label and an ordered collection of prompts. Each prompt supplies a display label and may supply a distinct prompt value and icon.

#### `onPick`

An optional callback receiving the prompt text selected by the user. When supplied, it is the sole destination for chip selections. When omitted, the component attempts to use `sendPrompt` from the nearest chat panel context.

### `SuggestionsDisplay`

```typescript
export function SuggestionsDisplay(
  props: SuggestionsDisplayProps,
): JSX.Element;
```

The component is a client component and therefore participates in the browser-side interaction model. It can be rendered inside a chat panel or embedded in a parent message surface that supplies its own `onPick` behavior.

## Data Model

The protocol identifies suggestion parts with the literal type `data-suggestions`:

```typescript
export interface ChatSuggestionsPart {
  type: 'data-suggestions';
  id?: string;
  data: {
    groups: ChatSuggestionGroup[];
    note?: string;
  };
}
```

The display component does not inspect the part discriminator or decode raw wire data. It receives only `ChatSuggestionsPart['data']`, which keeps protocol parsing outside the presentation layer.

A prompt has two relevant text concepts:

- **`label`**: the text shown on the chip.
- **`prompt`**: the text sent when selected, when present.

If `prompt` is absent, the component sends `label`. This permits a suggestion to use a concise display label while optionally sending a more complete instruction to the assistant.

## Rendering Behavior

The render tree follows a predictable hierarchy:

1. The root is a vertical flex container with a minimum width of zero.
2. Each group becomes a vertical section keyed by `group.label`.
3. The group label is rendered as secondary text.
4. Prompts are rendered in a wrapping flex row.
5. Each prompt becomes a `QuickActionChipButton` with `variant="question"`.
6. The optional note is rendered after all groups as secondary text.

```mermaid
flowchart TD
    Start["Receive data"] --> IterateGroups["Iterate over groups"]
    IterateGroups --> GroupLabel["Render group label"]
    GroupLabel --> IteratePrompts["Iterate over prompts"]
    IteratePrompts --> PromptText["Choose prompt or label"]
    PromptText --> RenderChip["Render question chip"]
    RenderChip --> MorePrompts{{"More prompts?"}}
    MorePrompts -->|"Yes"| IteratePrompts
    MorePrompts -->|"No"| MoreGroups{{"More groups?"}}
    MoreGroups -->|"Yes"| IterateGroups
    MoreGroups -->|"No"| NoteCheck{{"Note exists?"}}
    NoteCheck -->|"Yes"| RenderNote["Render note"]
    NoteCheck -->|"No"| Finish["Finish"]
    RenderNote --> Finish
```

## Prompt Selection Flow

Prompt selection is deliberately configurable. The component computes a `pick` function using the following precedence:

1. Use `onPick` when the prop is provided.
2. Otherwise use `panel.sendPrompt` when a chat panel is available.
3. Otherwise leave the chip without an `onSelect` handler.

The selected value is `prompt.prompt ?? prompt.label`. Consequently, a prompt with an explicit prompt value sends that value, while a label-only prompt sends the visible label.

```mermaid
sequenceDiagram
    participant User
    participant Chip as QuickActionChipButton
    participant Display as SuggestionsDisplay
    participant Callback as Parent callback
    participant Panel as Chat panel

    User->>Chip: Select prompt chip
    Chip->>Display: Invoke onSelect
    alt explicit onPick is provided
        Display->>Callback: onPick(prompt value)
    else no onPick, panel is available
        Display->>Panel: sendPrompt(prompt value)
    else no handler is available
        Display-->>User: No prompt is submitted
    end
```

## Dependency Boundaries

### Chat Protocol

`ChatSuggestionsPart` supplies the structural contract for suggestion data. The component depends on the shape of its `data` property but does not parse the wire representation itself. This separation lets protocol decoding evolve independently from the visual rendering.

### Chat Panel Context

`useChatPanel()` returns either a chat panel handle or `null`. The nullable result is important: Chat Suggestions Display can be rendered outside a chat panel when the host supplies `onPick`. If neither a callback nor a panel exists, the component remains renderable but its chips are non-selecting.

### Quick Action Chip

`QuickActionChipButton` supplies the interaction and styling surface. Chat Suggestions Display configures it with:

- `variant="question"`, indicating sentence-like assistant questions.
- `label={prompt.label}`, preserving the display text.
- `icon={prompt.icon}`, when the protocol provides an icon.
- `onSelect`, when a prompt destination is available.

The display component does not duplicate chip styling, keyboard behavior, or icon resolution.

## Layout And Styling

The component uses utility classes and design-system spacing tokens rather than local stylesheet rules:

- The root uses a column layout with a system-level gap.
- Group sections use a smaller extra-small gap.
- Prompt rows wrap so long or numerous suggestions can continue on subsequent lines.
- `min-w-0` is applied to containers to allow content to shrink inside constrained chat layouts.
- Labels and notes use secondary text colors.
- Group labels use the `text-h5` text style.
- Notes use the smaller `text-h6` text style.

The wrapping row makes the component suitable for narrow chat panels and responsive message layouts without requiring a separate mobile rendering path.

## State And Edge Cases

### Empty Groups

The component maps the supplied groups directly. A group with no prompts still renders its label and an empty prompt row. Whether empty groups are filtered before rendering is outside this module.

### Missing Note

The note is rendered only when `data.note` is truthy. An absent or empty note does not create an empty text element.

### Missing Explicit Handler

If `onPick` is absent, the component checks the chat panel context. This makes the same component usable in two modes:

- **Embedded mode:** a parent owns prompt handling through `onPick`.
- **Panel mode:** the nearest chat panel owns prompt submission through `sendPrompt`.

### No Chat Panel And No Callback

The component still renders the suggestions, but `onSelect` is undefined. The chips therefore have no submission behavior. Hosts that need interactive suggestions outside a panel must provide `onPick`.

### Duplicate Labels

Group keys use `group.label`, and prompt keys use `prompt.label`. The payload should therefore provide stable, unique labels within the relevant collection. Duplicate labels can cause React key collisions and should be normalized by the producer or decoder.

### Prompt Fallback

A missing prompt value is not treated as an error. The visible label becomes the submitted prompt, preserving functionality for label-only suggestions.

## Accessibility And Interaction Notes

Accessibility behavior for the actionable surface is delegated to `QuickActionChipButton`. The display component should preserve meaningful sentence labels because the chip variant is explicitly intended for questions or prompts. Consumers should avoid replacing a useful label with an opaque identifier.

When `onPick` is supplied, the callback should handle the selected prompt without requiring the display component to know whether the host submits it, inserts it into a composer, opens another surface, or records an interaction.

## Integration Guidance

Use Chat Suggestions Display when a chat message already contains decoded grouped suggestions and the host needs a standard interactive presentation.

Recommended integration pattern:

```tsx
<SuggestionsDisplay
  data={suggestions.data}
  onPick={prompt => {
    chatComposer.send(prompt);
  }}
/>
```

When the component is rendered beneath a chat panel provider, the explicit callback can be omitted:

```tsx
<SuggestionsDisplay data={suggestions.data} />
```

The second form relies on the panel context's `sendPrompt` operation. It should only be used when the surrounding runtime is known to provide that context.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

1. Every group label is rendered in input order.
2. Every prompt label is rendered in input order.
3. Prompt icons are passed through to the chip.
4. A prompt-specific value is selected over its label.
5. The label is used when the prompt-specific value is absent.
6. An explicit `onPick` callback takes precedence over panel submission.
7. Panel submission is used when no explicit callback is supplied.
8. Chips remain non-submitting when neither destination exists.
9. The note appears only when supplied.
10. Multiple groups and wrapping prompt rows render without collapsing their boundaries.

## Operational Context

Chat Suggestions Display is delivered as part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by the frontend application. The frontend repository does not publish this component as an independent artifact; changes to its implementation belong to the frontend-core library source and are consumed through the library version configured by the application.

## Source Reference

The implementation and source-level contract are maintained in the OpenFrame OSS Library:

- [`suggestions-display.tsx` at commit `7a569d782b661df3a80986fb78063b66ec1c244b`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/suggestions-display.tsx)

# Chat Ask Prompts

The Chat Ask Prompts module provides reusable React components for presenting suggested questions and opening the assistant chat with a selected question. It belongs to the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend and runs in the web application through the library dependency.

The module has two presentation components:

- `AskPrompts` renders a compact launcher and a responsive row or stack of question chips.
- `AskCard` renders a titled card containing the same question-chip behavior and a dedicated assistant launcher.

Both components preserve layout while prompts are loading, support assistant-specific labels and icons, and distinguish between ordinary questions and playbook-starting questions.

## Source And Scope

The implementation is provided by the OpenFrame OSS Library rather than being defined directly in this repository:

[Source: `ask-prompts.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/ask-prompts.tsx)

The module's core exports are:

| Export | Kind | Purpose |
| --- | --- | --- |
| `AskPrompt` | Interface | Describes one suggested question. |
| `AskPromptsProps` | Interface | Configures the compact prompt block. |
| `AskCardProps` | Interface | Extends prompt-block configuration with card content. |
| `AskPrompts` | Component | Renders a launcher and responsive question chips. |
| `AskCard` | Component | Renders a titled prompt card and assistant launcher. |

## Module Responsibilities

Chat Ask Prompts is a presentation and interaction layer. It does not fetch prompts itself, maintain chat history, or stream responses. Instead, it accepts prompt data from its host and delegates chat opening to either an explicit `onOpen` callback or the shared assistant-opening event.

Its responsibilities are to:

1. Display prompt labels and optional icons.
2. Reserve stable slots while prompt data is loading.
3. Convert a chip selection into an assistant open request.
4. Start a playbook separately from the visible question when a prompt describes one.
5. Notify the host after a prompt is selected through `onAsk`.
6. Render the assistant launcher using the configured assistant identity.
7. Adapt the layout for narrow and content-medium surfaces.

## Architecture Overview

```mermaid
flowchart LR
    Host["Host Page or Chat Surface"] --> PromptData["AskPrompt Data"]
    PromptData --> AskPrompts["AskPrompts"]
    PromptData --> AskCard["AskCard"]
    AskPrompts --> Chips["Question Chips"]
    AskCard --> Chips
    Chips --> QuickAction["QuickActionChipButton"]
    AskPrompts --> Launcher["MingoAiButton"]
    AskCard --> Launcher
    QuickAction --> Request["AssistantOpenRequest"]
    Launcher --> OpenChat["Open Assistant Chat"]
    Request --> OpenChat
```

The module is assembled from shared library primitives:

- `QuickActionChipButton` supplies interactive question chips and their loading skeletons.
- `MingoAiButton` supplies the assistant launcher, identity, accessibility name, and optional keyboard shortcut.
- `LoadingItems` and `useLoadingScope` coordinate stable loading slots.
- `ScrollShadow` provides horizontal overflow behavior for narrow layouts.
- `AgentMark` supplies the default Mingo assistant mark.
- `sentByChip` resolves whether a chip sends a plain prompt or starts a playbook.
- `openAskAi` is the fallback event-based chat opener when the host does not provide `onOpen`.

## Data Model

### Ask Prompt

`AskPrompt` is the input record for one suggested question.

```typescript
interface AskPrompt {
  id: string;
  label: string;
  prompt?: string;
  playbook?: string;
  icon?: ReactNode | QuickActionIconSpec;
}
```

The fields have distinct display and transport roles:

- `id` identifies the prompt for the host and analytics. The component does not use it as the React slot key because slots are intentionally keyed by position.
- `label` is the sentence-case text shown in the chip.
- `prompt` is the text sent for an ordinary question. If it is absent, `label` is sent.
- `playbook` identifies a playbook started by the question. When present, `sentByChip` sends the visible `label` as the question and carries the playbook separately.
- `icon` optionally supplies a React icon or a quick-action icon specification.

### Assistant Open Request

A selected chip becomes an assistant open request with an optional question and playbook:

```typescript
interface AssistantOpenRequest {
  prompt?: string;
  playbook?: PlaybookRequest;
  topic?: string;
}
```

Chat Ask Prompts creates the `prompt` and `playbook` fields. The `topic` field is available to an integrating host through the assistant runtime contract, but this component does not add a topic itself.

## Component API

### Ask Prompts Props

`AskPromptsProps` configures the compact layout.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `prompts` | `readonly AskPrompt[]` | Required | Questions to display. |
| `count` | `number` | Prompt count, or the loading default | Number of fixed chip slots. |
| `loading` | `boolean` | `false` | Shows skeleton chips in the reserved slots. |
| `align` | `'start' \| 'end'` | `'start'` | Aligns stacked content at the content-medium breakpoint. |
| `source` | `string` | Assistant runtime source | Source filter for the fallback `ask-ai:open` event. |
| `label` | `string` | Assistant runtime name | Launcher label override. |
| `icon` | `ReactNode` | Assistant runtime icon or Mingo mark | Launcher icon override. |
| `onOpen` | `(request: AssistantOpenRequest) => void` | Not set | Custom chat opener. |
| `onAsk` | `(prompt: AskPrompt) => void` | Not set | Callback invoked after a chip request is initiated. |
| `className` | `string` | Not set | Additional class names for the prompt row. |

### Ask Card Props

`AskCardProps` includes the prompt properties except for `label`, `className`, and `align`, then adds card-specific content.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Card heading. |
| `description` | `string` | Not set | Supporting text below the heading. |
| `label` | `string` | Required | Assistant launcher label. |
| `shortcutHint` | `boolean` | `true` | Shows and binds the platform-specific `Cmd+K` or `Ctrl+K` shortcut. |
| `className` | `string` | Not set | Additional card class names. |
| `prompts` | `readonly AskPrompt[]` | Required | Questions to display. |
| `count` | `number` | Prompt count, or the loading default | Number of fixed chip slots. |
| `loading` | `boolean` | `false` | Shows skeleton chips in the reserved slots. |
| `source` | `string` | Assistant runtime source | Source filter for fallback chat opening. |
| `icon` | `ReactNode` | Mingo mark | Card glyph and launcher icon override. |
| `onOpen` | `(request: AssistantOpenRequest) => void` | Not set | Custom chat opener for question chips. |
| `onAsk` | `(prompt: AskPrompt) => void` | Not set | Callback invoked after a chip request is initiated. |

`AskCard` always renders its card shell, heading, and assistant launcher. Its question section is rendered only when prompts exist or loading is active.

## Rendering Behavior

### Fixed Slot Calculation

Both components use the same slot calculation:

```text
slotCount = count ?? (loading ? ASK_PROMPTS_DEFAULT_COUNT : prompts.length)
```

This has three important effects:

- A host can explicitly reserve a fixed number of slots with `count`.
- During loading, the component reserves `ASK_PROMPTS_DEFAULT_COUNT` slots when no explicit count is supplied.
- After loading, the component defaults to the number of supplied prompts.

The slots are positional. A skeleton occupying slot two is replaced by the loaded prompt in slot two, preventing the block from shifting as labels arrive. If `count` is greater than the number of prompts after loading, unused slots remain empty.

`ASK_PROMPTS_DEFAULT_COUNT` is imported from the shared ask-prompts hook module, keeping the loading count consistent with surfaces that request prompts through that hook.

### Loading State

The effective loading state is the combination of the component prop and the shared loading scope:

```text
loading = useLoadingScope() || loadingProp
```

When loading is active, each occupied slot renders a `QuickActionChipButton` skeleton. Skeleton widths use a repeating set of character widths so the loading layout is deterministic but not visually uniform. The assistant launcher remains in its normal position.

When `AskPrompts` is loaded and `prompts` is empty, it returns `null`. This prevents an empty compact prompt block from consuming space. `AskCard` differs intentionally: the card itself remains available even if it has no question chips.

### Responsive Layout

`AskPrompts` places the assistant launcher before the question chips.

```mermaid
flowchart TD
    Narrow["Narrow Column"] --> SingleRow["One Horizontal Row"]
    SingleRow --> Scroll["Horizontal Scroll With Fade"]
    Medium["Content Medium Or Wider"] --> Stack["One Chip Per Row"]
    Stack --> Clip["Long Labels Clip In Their Row"]
    Start["align = start"] --> StackStart["Align Rows At Start"]
    EndAlign["align = end"] --> StackEnd["Align Rows At End"]
```

At narrow widths:

- The launcher and chips share one row.
- The row scrolls horizontally.
- Chips do not shrink below their own question width.
- `ScrollShadow` hides scrollbars and fades content that continues off-screen.

At the content-medium breakpoint:

- The prompt block becomes a vertical stack.
- Each question occupies one row.
- Long questions remain single-line and clip within their available width.
- The chip tooltip behavior supplied by the chip primitive can expose the complete label.
- `align="end"` aligns the stacked rows to the far edge.

### Assistant Identity

The assistant identity can come from the host props or the assistant runtime. `MingoAiButton` resolves the effective label and icon from explicit props first, then from runtime configuration. If neither supplies a label, the launcher does not render rather than inventing an assistant name.

`AskCard` uses `AssistantGlyph` for its heading mark. It renders the supplied icon or falls back to the packaged Mingo mark. The launcher uses the same icon and label, keeping the card identity and action consistent.

## Interaction Flow

A question-chip selection follows this sequence:

```mermaid
sequenceDiagram
    participant User
    participant Chip as Question Chip
    participant Prompt as Ask Prompts
    participant Resolver as sentByChip
    participant Host as Custom Opener
    participant Event as askAiOpen Event
    participant Chat as Assistant Chat
    User->>Chip: Select question
    Chip->>Prompt: Invoke onSelect
    Prompt->>Resolver: Resolve label, prompt, and playbook
    Resolver-->>Prompt: text and optional playbook
    alt Custom opener supplied
        Prompt->>Host: onOpen request
        Host->>Chat: Open and send request
    else No custom opener
        Prompt->>Event: openAskAi source and request
        Event->>Chat: Open and send request
    end
    Prompt->>Prompt: Invoke onAsk with original AskPrompt
```

The request construction is equivalent to:

```typescript
const { text, playbook } = sentByChip(prompt);
const request = { prompt: text, playbook };

if (onOpen) onOpen(request);
else openAskAi(source, request);

onAsk?.(prompt);
```

The callback ordering means `onAsk` is an analytics or host-notification hook after the open request has been dispatched. It does not replace the opener and does not receive the transformed request.

## Plain Questions And Playbooks

The module supports two prompt forms without changing the chip presentation.

### Plain Question

For a prompt with `prompt`, but no playbook, the sent text is `prompt`.

```typescript
const prompt = {
  id: 'device-health',
  label: 'Check this device health',
  prompt: 'Check the health of this device',
};
```

If `prompt` is omitted, the visible `label` becomes the sent text.

### Playbook Question

For a prompt with `playbook`, `sentByChip` returns the visible label as `text` and a separate playbook request. This keeps the playbook command out of the user-facing question string.

```typescript
const prompt = {
  id: 'contain-threat',
  label: 'Help contain this threat',
  playbook: '/contain-threat',
};
```

The resulting request conceptually contains:

```json
{
  "prompt": "Help contain this threat",
  "playbook": "/contain-threat"
}
```

The host remains responsible for deciding whether it can start the playbook. The assistant open contract documents that a host unable to start a playbook may send the question alone.

## Ask Prompts And Prompt Loading

A host commonly obtains prompt data through the shared `useAskPrompts` hook, then passes the result into `AskPrompts` or `AskCard`.

The hook resolves an assistant-configured base URL, builds query parameters for `count`, `topic`, and `exclude`, and uses the shared self-fetch mechanism. It reports an empty prompt list until the requested URL has either returned data or failed, avoiding a transient empty state between URL creation and fetch start.

```mermaid
flowchart TD
    Runtime["Assistant Runtime"] --> BaseUrl["askPromptsUrl"]
    BaseUrl --> Url["Prompt URL With Count, Topic, And Exclusions"]
    Url --> Fetch["useAskPrompts Fetch"]
    Fetch --> Result["prompts, isLoading, supported"]
    Result --> View["AskPrompts Or AskCard"]
    View --> User["Question Chip Selection"]
```

The component itself does not require the hook. A host may provide prompts from another source, and it may use `loading` and `count` directly to preserve the same stable-slot behavior.

## Accessibility And Keyboard Behavior

The module inherits interaction and accessibility behavior from its shared primitives:

- Question chips render as buttons when interactive.
- The launcher exposes the assistant label as accessible text even when responsive styling visually hides the label.
- `ASK_AI_TRIGGER_ATTRIBUTE` marks assistant-opening controls for shared event and discovery behavior.
- `AskCard` enables the launcher shortcut hint by default.
- The launcher binds `Meta+K` on macOS-like platforms and `Control+K` on other platforms when `shortcutHint` is enabled.
- The shortcut ignores events that were already prevented or that use Alt or Shift, and it avoids interfering with the platform's opposite modifier behavior.

## Integration Guidance

### Compact Prompt Block

Use `AskPrompts` when the surrounding page already provides context and the suggestions should occupy minimal space.

```tsx
<AskPrompts
  prompts={prompts}
  loading={isLoading}
  count={4}
  source="device-page"
  onAsk={recordPromptSelection}
/>
```

The example demonstrates the component contract; the host should supply a valid `prompts` value and an event source appropriate to its assistant integration.

### Prompt Card

Use `AskCard` when suggestions need an explanatory heading and a dedicated assistant entry point.

```tsx
<AskCard
  title="Still deciding?"
  description="Ask the assistant to compare the available next steps."
  label="Ask Mingo"
  prompts={prompts}
  loading={isLoading}
  shortcutHint
  onAsk={recordPromptSelection}
/>
```

### Custom Opening

Use `onOpen` when the host owns chat state or needs to route the request through a custom assistant provider. Omit it when the shared `ask-ai:open` event is the desired integration.

```tsx
<AskPrompts
  prompts={prompts}
  onOpen={({ prompt, playbook }) => {
    openChat({ prompt, playbook });
  }}
/>
```

The launcher beside the question chips is intentionally independent of `AskPrompts.onOpen`: `MingoAiButton` uses the assistant runtime opener when one exists and otherwise falls back to the shared assistant-opening event. Consequently, `onOpen` customizes question selection, not the standalone launcher.

## Design Invariants

Maintainers should preserve these behaviors when changing the module:

1. **Stable slots:** Skeletons and loaded prompts occupy the same positional slots.
2. **Single loading switch:** Component loading and loading-scope loading are combined consistently.
3. **No empty compact block:** Loaded `AskPrompts` with no prompts returns no UI.
4. **Separate playbook transport:** A playbook is carried beside the question rather than concatenated into visible prompt text.
5. **Launcher identity comes from configuration:** The component does not invent an assistant name when none is configured.
6. **Launcher and chip actions differ:** The launcher opens chat; a question chip opens chat and sends one request.
7. **Responsive behavior is intentional:** Narrow layouts scroll horizontally, while wider content stacks chips.
8. **Analytics receives source data:** `onAsk` receives the original `AskPrompt`, allowing the host to retain its identifier and label.

## Dependency Context

Within the repository ecosystem, OpenFrame OSS Frontend consumes the OpenFrame OSS Library's frontend core artifact at the pinned package URL recorded for the application. Chat Ask Prompts is therefore runtime library code assembled into the frontend rather than an application-local implementation.

The module is adjacent in the library's component tree to the broader chat surfaces, assistant-specific prompt views, quick-action components, chat hooks, and assistant runtime integration. Those neighboring modules provide the surrounding chat experience; Chat Ask Prompts focuses specifically on turning suggested questions into stable, responsive entry points.

## Failure And Empty-State Behavior

| Condition | Behavior |
| --- | --- |
| `loading` is true | Renders fixed-position chip skeletons and keeps the launcher in place. |
| Loading scope is active | Behaves as loading even when the component prop is false. |
| Loaded `AskPrompts` has no prompts | Returns `null`. |
| `AskCard` has no prompts and is not loading | Keeps the card heading and launcher, omitting the question section. |
| `count` exceeds prompt count | Leaves remaining slots empty after loading. |
| Prompt has no `prompt` | Sends its `label` as the question. |
| Prompt has a playbook | Sends label text with a separate playbook request. |
| No custom `onOpen` | Uses `openAskAi` with the configured source. |
| No assistant launcher label | `MingoAiButton` renders no launcher. |

## Summary

Chat Ask Prompts is the presentation boundary between page-level suggested questions and the shared OpenFrame assistant. It provides stable loading geometry, responsive chips, assistant identity, plain-question and playbook request handling, and host callbacks without owning prompt retrieval or chat state. Its two components cover compact inline suggestions and explanatory card-based suggestions while sharing the same fixed-slot and interaction model.

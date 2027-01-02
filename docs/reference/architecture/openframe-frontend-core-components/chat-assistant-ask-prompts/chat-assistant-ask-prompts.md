# Chat Assistant Ask Prompts

The Chat Assistant Ask Prompts module provides a self-contained “ask the assistant” surface for pages that expose an assistant runtime. It coordinates prompt selection, assistant availability, page topics, launch behavior, analytics reporting, loading states, and presentation as either a horizontal prompt row or a card beside page content.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed by this repository's web application:

- Package: `@flamingo-stack/openframe-frontend-core`
- Component source: [assistant-ask-prompts.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/assistant-ask-prompts.tsx)

## Purpose and Scope

`AssistantAskPrompts` is the orchestration component for an ask-assistant entry point. It does not define the assistant conversation transport or generate prompt content itself. Instead, it combines the nearest assistant runtime with the ask-prompt surface hook and delegates visual rendering to the lower-level `AskPrompts` and `AskCard` components.

Its responsibilities are to:

- Determine whether an assistant is available for the current surface.
- Resolve the topic used to request prompts, preferring an explicit topic and otherwise using the current page topic.
- Resolve a stable number of prompt slots.
- Coordinate prompt selection when multiple ask surfaces share a page.
- Preserve the selected prompt exclusions for the lifetime of the mounted surface.
- Open the assistant with a topic-aware request.
- Report prompt selections through the runtime's `onAsk` callback.
- Keep prompt slots visually stable while prompt selection is pending.
- Render either a row of prompt chips or a card with assistant copy and a launcher.

The component renders nothing when the assistant is unavailable. This makes it safe to place in page layouts that may be used with or without an assistant integration.

## Architecture Overview

The module sits between runtime contexts and presentational chat components. The runtime supplies assistant identity, availability, prompt endpoint information, card configuration, and event handlers. The ask-prompt hook supplies prompt data and surface coordination. The final rendering is delegated to `AskPrompts` or `AskCard`.

```mermaid
flowchart TD
    Page["Page Section or FAQ"] --> Component["AssistantAskPrompts"]
    Runtime["Assistant Runtime Context"] --> Component
    Topic["Page Topic Context"] --> Component
    Component --> Surface["useAskSurface"]
    Surface --> PromptHook["Ask Prompt Hook"]
    Surface --> Open["Topic-Aware Opener"]
    Component --> Decision{{"Selected Variant"}}
    Decision --> Row["AskPrompts Row"]
    Decision --> Card["AskCard"]
    Row --> User["User Selects Prompt"]
    Card --> User
    User --> Open
    User --> Report["Runtime onAsk Report"]
```

## Public API

### AssistantAskPrompts

`AssistantAskPrompts` is a client-side React component. Its props extend the alignment and class-name options from `AskPromptsProps` and add orchestration and copy controls.

| Prop | Type | Default | Description |
|---|---|---:|---|
| `variant` | `'row' \| 'card'` | `'row'` | Chooses a page-section row or a card presentation. |
| `topic` | `string` | Page topic | Topic owned by this surface. If omitted, the component reads the topic from the page context. |
| `count` | `number` | Three, or the card runtime setting | Number of prompt slots requested and displayed. |
| `exclude` | `readonly string[] \| null` | Coordinated exclusions | Prompt IDs that must not be offered. `null` tells the surface to wait rather than select prompts. |
| `enabled` | `boolean` | `true` | Whether this surface may select prompts. Set to `false` when its host has not reached the surface yet. |
| `label` | `string` | Runtime name or launcher default | Label used by the assistant launcher. For cards, it also supplies the assistant name used in copy substitution. |
| `loading` | `boolean` | `false` | Additional host-controlled loading state. It is combined with hook loading. |
| `title` | `string` | Runtime card title or `Still deciding?` | Card title. The `{assistant}` placeholder is replaced with the resolved assistant name. |
| `description` | `string` | Runtime card description or module default | Card description. The `{assistant}` placeholder is replaced with the resolved assistant name. |
| `onOpen` | `(request: AssistantOpenRequest) => void` | Runtime opener | Surface-specific override for opening the assistant. |
| `align` | Ask prompt alignment | `'start'` in the delegated row | Alignment passed to the row presentation. |
| `className` | `string` | None | Additional styling class passed to the selected presentation. |

The module's own default card copy is:

- Title: `Still deciding?`
- Description: `{assistant} answers from our guides and customer stories.`

The placeholder replacement is global: every occurrence of `{assistant}` in the title or description is replaced by the resolved name.

## Runtime and Hook Inputs

### Assistant Runtime

`useAssistantRuntime()` reads the nearest assistant runtime. The component depends on the runtime for these behaviors and values:

- `available`: gates all rendering through `assistantAvailable`.
- `name`: supplies the launcher label and card copy name when no explicit `label` is provided.
- `icon`: identifies the assistant in the launcher and prompt presentation.
- `source`: identifies the surface source for delegated controls.
- `askPromptsUrl`: indicates that prompt selection is supported.
- `askCard.count`: optional card-specific slot count.
- `askCard.title` and `askCard.description`: optional card copy.
- `onAsk`: receives the selected prompt ID and topic.
- The runtime opener: used when `onOpen` is not overridden.

When no runtime exists, or when the runtime exists but is not available, the component returns `null` before rendering either presentation.

### Page Topic

`usePageTopic()` resolves the topic associated with the current page. An explicit `topic` prop takes precedence. Otherwise, the component passes the page topic to `useAskSurface`. This allows several surfaces on a page to share the page's topic while still coordinating which prompts each surface receives.

### Ask Surface Hook

`useAskSurface` is the behavioral boundary for the module. It returns:

- `prompts`: the prompt objects to display.
- `isLoading`: whether the surface is loading or waiting for its turn.
- `supported`: whether an ask-prompt endpoint is available.
- `open`: a topic-aware assistant opener.
- `reportAsk`: a callback that reports the selected prompt ID and topic.
- `scoped`: a runtime value whose opener is replaced with the surface-aware opener.

The component places `ask.scoped` in an `AssistantRuntimeContext.Provider` around the delegated presentation. Descendants therefore use the opener scoped to this surface rather than bypassing the surface topic or an `onOpen` override.

## Prompt Selection Coordination

Multiple ask surfaces may mount on the same page. `useAskSurface` coordinates them through a shared queue:

1. A surface receives a stable React surface ID.
2. When selection is allowed, the surface enters the queue in layout order.
3. The surface whose turn is active selects prompts.
4. The prompt IDs shown by that surface become exclusions for later surfaces.
5. A later surface requests its prompts with those exclusions.
6. Each surface settles once with the prompt IDs it displayed.

This prevents two surfaces from showing the same question. A surface captures the exclusions visible at its turn and retains them for the mounted instance. The result is deterministic for the page render rather than continuously changing as other surfaces settle.

```mermaid
sequenceDiagram
    participant First as First Surface
    participant Queue as Ask Queue
    participant Endpoint as Prompt Endpoint
    participant Second as Second Surface
    First->>Queue: Enter in document order
    Second->>Queue: Enter after First
    Queue-->>First: Grant turn
    First->>Endpoint: Request prompts for topic
    Endpoint-->>First: Return prompt IDs
    First->>Queue: Settle with shown IDs
    Queue-->>Second: Grant turn and exclusions
    Second->>Endpoint: Request prompts excluding First IDs
    Endpoint-->>Second: Return distinct prompt IDs
    Second->>Queue: Settle with shown IDs
```

### Waiting and Exclusion Modes

The `exclude` prop has three meaningful states:

- Omitted: the surface derives exclusions from the coordinated queue turn.
- An array: the caller supplies exact prompt IDs to leave out. The surface does not need to wait for another surface's pick.
- `null`: the surface waits and picks nothing. This is useful when a host wants to control when prompt selection begins.

`enabled: false` also prevents selection. The surface can remain mounted while a host determines whether it has been reached. In loading scope, the surface does not take a queue turn and renders its loading state where the presentation supports it.

## Rendering Modes

### Row Variant

The default `row` variant renders `AskPrompts` when prompt selection is supported. The delegated row contains:

- The assistant launcher.
- A horizontally scrollable prompt-chip area.
- One chip or skeleton slot per requested count while loading.
- Start or end alignment according to `align`.

A row returns `null` when the assistant is unavailable, the prompt endpoint is unsupported, or prompt selection has settled with no prompts. The row therefore does not leave an empty layout gap after an empty response.

### Card Variant

The `card` variant renders `AskCard` after resolving an assistant name. The name is required because the card's launcher and copy depend on it. The card contains:

- Assistant icon and title.
- Optional description.
- Prompt chips or loading skeleton slots.
- An assistant launcher button.

If the prompt endpoint is unavailable, the card still renders the assistant copy and launcher, but it passes a zero prompt count. If no assistant name is available, the card returns `null`.

The card's count precedence is:

1. Explicit `count` prop.
2. `assistant.askCard.count` from the runtime.
3. `ASK_PROMPTS_DEFAULT_COUNT`.

The row uses the same explicit-count and default-count behavior, but has no card-specific runtime count.

## Loading and Layout Stability

The component combines two loading sources:

- `ask.isLoading`, which covers prompt retrieval and queue waiting.
- The explicit `loading` prop, which lets a host represent work outside the hook.

While loading, `AskPrompts` and `AskCard` retain the requested slot count and render chip skeletons. When prompts arrive, the same slots are populated. This keeps the surface's geometry stable and avoids content shifting during prompt selection.

For a row, unsupported prompt selection causes an immediate `null` result. For a card, unsupported selection removes the prompt slots but keeps the card's assistant identity and launcher.

## Interaction and Event Flow

```mermaid
flowchart LR
    Mount["Mount Surface"] --> RuntimeCheck["Check Assistant Availability"]
    RuntimeCheck -->|"Unavailable"| Empty["Render Nothing"]
    RuntimeCheck -->|"Available"| Resolve["Resolve Topic and Slot Count"]
    Resolve --> Select["Select or Wait for Prompts"]
    Select --> Loading["Show Stable Loading Slots"]
    Select --> Ready["Show Prompt Chips"]
    Ready --> Click["Prompt Click"]
    Click --> AskReport["Call Runtime onAsk"]
    Click --> OpenAssistant["Open Assistant with Request"]
    Resolve --> Variant["Choose Row or Card"]
    Variant --> Ready
```

When a prompt is selected, `reportAsk` creates the event payload `{ promptId, topic }` and invokes the runtime's `onAsk` handler when one exists. The prompt's open action uses the surface-scoped `open` callback, preserving the selected topic and any local `onOpen` override.

## Implementation Details

### Availability Gate

The component calls `assistantAvailable(assistant)` after preparing the hook state. The availability check is the final render gate and prevents both variants from appearing without an active assistant.

### Surface Scope

The provider wrapping `AskPrompts` or `AskCard` uses `ask.scoped`, not the original runtime value. This is important because the scoped runtime carries the opener returned by `useAssistantOpen`. It ensures that descendants launched from this surface use the same topic and open policy as the prompt chips.

### Fixed Slot Count

The component always passes a count to supported presentations. During loading, the lower-level components use that count to render stable slots. For cards without prompt support, the count is explicitly set to zero so the card can remain a launcher-only surface.

### Empty Results

Empty prompt results are treated differently by variant:

- Row: no prompt endpoint or an empty settled result removes the entire surface.
- Card: no prompt endpoint removes prompt slots but preserves the card and launcher.
- Card: an absent assistant name removes the entire card because the card copy cannot be resolved safely.

## Usage Pattern

The following example shows the public shape without assuming a specific application route or runtime implementation:

```tsx
<AssistantAskPrompts
  topic="device troubleshooting"
  variant="row"
  count={3}
  onOpen={request => openAssistant(request)}
/>
```

A card can provide assistant-specific copy while retaining placeholder substitution:

```tsx
<AssistantAskPrompts
  variant="card"
  title="Ask {assistant} about this guide"
  description="{assistant} can summarize the relevant customer stories."
  label="Mingo"
/>
```

These examples require an ancestor to provide the assistant runtime. Without an available runtime, both instances intentionally render nothing.

## Integration Considerations

- Mount the component beneath an assistant runtime provider.
- Use a distinct `topic` for a surface when its questions should not be grouped with the page topic.
- Use `exclude={null}` or `enabled={false}` when the host needs to defer prompt selection.
- Keep `count` consistent with the available layout width when the surface is not horizontally scrollable.
- Provide `label` for card surfaces when the runtime may not have a configured assistant name.
- Treat `onAsk` as optional telemetry or product analytics; prompt opening still uses the scoped opener.
- Avoid duplicating queue or prompt-fetch logic in the host. The module already coordinates neighboring surfaces.

## Dependency Summary

| Dependency | Role |
|---|---|
| `AssistantRuntimeContext` | Supplies assistant availability, identity, prompt support, card configuration, opener, and reporting callback. |
| `useAssistantRuntime` | Reads the nearest assistant runtime. |
| `usePageTopic` | Supplies the fallback topic derived from page context. |
| `useAskSurface` | Coordinates prompt selection, exclusions, loading, opening, and reporting. |
| `assistantAvailable` | Centralizes the availability gate. |
| `AskPrompts` | Renders the row presentation. |
| `AskCard` | Renders the card presentation. |
| `ASK_PROMPTS_DEFAULT_COUNT` | Supplies the default number of prompt slots. |

The dependency implementations belong to the OpenFrame Frontend Core library. This repository runs the assembled library through its web application rather than defining a separate local implementation of the component.

## Operational Summary

Chat Assistant Ask Prompts is a thin but policy-rich integration layer. It keeps page-level prompt surfaces coordinated, makes assistant availability optional, preserves layout during asynchronous selection, and exposes the same interaction contract through two visual variants. The key design boundary is `useAskSurface`: presentation components remain focused on rendering, while runtime context and the surface hook own selection, topic scoping, opening, and reporting behavior.

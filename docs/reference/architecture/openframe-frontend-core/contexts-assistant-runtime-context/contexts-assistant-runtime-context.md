# Contexts Assistant Runtime Context

The Contexts Assistant Runtime Context module defines the page-level contract between an application host and its conversational assistant, such as Ask Mingo. It lets reusable ask surfaces discover whether a chat is available, obtain assistant presentation details, load contextual question prompts, open the appropriate chat, and report question activity without receiving these concerns through component props.

The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application through the pinned package dependency. Its implementation is maintained in the [assistant runtime context source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/assistant-runtime-context.tsx).

## Purpose and Scope

The Contexts Assistant Runtime Context module is deliberately narrower than the chat panel runtime. It describes what a page or embedded region needs to offer an assistant, while the sibling chat runtime configures the chat panel itself. This separation allows the same ask surface to operate against the nearest chat instance, including an embedded chat mounted beside page content.

The module provides:

- `AssistantOpenRequest`, the request passed when an ask surface opens a chat.
- `AssistantAskEvent`, the analytics payload emitted after a prompt is sent.
- `AssistantAskCardCopy`, optional copy and count overrides for FAQ-adjacent cards.
- `AssistantRuntime`, the complete page-facing runtime configuration.
- `AssistantRuntimeContext`, the React context carrying the runtime or `null`.
- `useAssistantRuntime`, the hook used by descendant ask surfaces.

It does not create a chat, fetch prompts, render a launcher, or implement transport behavior. Those responsibilities belong to the host application and the consuming assistant or chat components.

## Architecture Overview

The context is a small dependency-injection boundary. A host mounts a provider with an `AssistantRuntime` value. Descendant surfaces read that value with `useAssistantRuntime`, then use the configured URL, callbacks, and open behavior according to their own UI needs.

```mermaid
flowchart TD
    Host["Application host"] --> Provider["Nearest AssistantRuntime provider"]
    Provider --> Context["AssistantRuntimeContext"]
    Context --> Hook["useAssistantRuntime"]
    Hook --> AskSurface["Ask surface"]
    AskSurface -->|"read availability and presentation"| Context
    AskSurface -->|"load prompts"| PromptEndpoint["Configured prompt endpoint"]
    AskSurface -->|"open and optionally ask"| OpenHandler["Assistant open handler"]
    AskSurface -->|"report sent prompt"| Analytics["Host analytics callback"]
```

### Provider Resolution

`AssistantRuntimeContext` is initialized with `null`. React's standard context resolution means the nearest provider wins. Consequently, a page can expose a global assistant while an embedded region overrides it with a provider that opens a local chat instance.

```mermaid
flowchart LR
    Outer["Outer assistant runtime"] --> Region["Page or embedded region"]
    Inner["Nearest regional runtime"] --> Region
    Region --> Surface["AskCard, AskPrompts, or FAQ surface"]
    Surface -->|"uses nearest value"| Inner
```

If no provider is mounted, `useAssistantRuntime` returns `null`. A provider may also explicitly set `available` to `false`. In either case, ask surfaces should render no assistant launcher or action.

## Runtime Contract

### `AssistantRuntime`

`AssistantRuntime` is the central configuration object:

| Property | Type | Role |
| --- | --- | --- |
| `available` | `boolean` | Indicates that a chat is mounted and an ask action has a destination. |
| `name` | `string \| null \| undefined` | Configured assistant name used by presentation copy. |
| `icon` | `ReactNode \| undefined` | Configured assistant glyph. Consumers use the packaged Mingo mark when absent. |
| `source` | `string \| undefined` | Chat source targeted by the default `ask-ai:open` event. |
| `askPromptsUrl` | `string \| undefined` | Endpoint from which contextual questions are read. |
| `open` | `(request: AssistantOpenRequest) => void \| undefined` | Host-supplied opening and asking behavior. |
| `onAsk` | `(event: AssistantAskEvent) => void \| undefined` | Host-supplied callback for post-send analytics. |
| `askCard` | `AssistantAskCardCopy \| undefined` | Optional FAQ card wording and question count. |

`available` is the primary capability flag. Presentation fields can customize an available assistant, but they should not be interpreted as proof that a chat is mounted.

### `AssistantOpenRequest`

An opening request contains:

- `prompt`, an optional question to send after the chat opens. When omitted, the action only opens the chat.
- `topic`, an optional identifier for the surface that initiated the request, such as an FAQ topic or page section.

The topic is opaque to this module. The host decides which topic strings are meaningful, so adding a new page topic does not require a change to the context contract.

### `AssistantAskEvent`

`AssistantAskEvent` is emitted after a question has been sent. It contains:

- `promptId`, the identifier of the question selected or submitted.
- `topic`, the optional topic associated with the initiating surface.

The context does not persist events or define an analytics backend. `onAsk` is simply a callback boundary supplied by the host.

### `AssistantAskCardCopy`

`AssistantAskCardCopy` customizes the wording of a card shown beside a FAQ:

- `title` overrides the card title.
- `description` overrides its explanatory text.
- `count` states how many questions the card offers.

The `{assistant}` placeholder in the library's default wording is replaced by the configured assistant name. If no override is supplied, consumers use their own library defaults.

## Prompt Loading Contract

When `askPromptsUrl` is present, ask surfaces construct a GET request using the following query shape:

```text
<url>?count=<n>&topic=<topic>&exclude=<id,id>
```

The expected response shape is:

```json
{
  "prompts": []
}
```

The array contains `AskPrompt` values defined by the consuming assistant components. The context only transports the endpoint string; it does not perform the request or impose a fixed topic vocabulary.

The hub's documented default endpoint is `/api/quick-actions/questions`. A host may omit `askPromptsUrl`; in that case, an ask surface can still display its launcher, but it has no runtime-provided question list to load.

```mermaid
sequenceDiagram
    participant Surface as Ask surface
    participant Runtime as Assistant runtime
    participant API as Prompt endpoint
    participant Chat as Chat opener
    Surface->>Runtime: Read available and askPromptsUrl
    Surface->>API: GET count, topic, and exclude
    API-->>Surface: prompts array
    Surface->>Chat: open request with optional prompt
    Chat-->>Surface: question sent
    Surface->>Runtime: onAsk with promptId and topic
```

## Opening Behavior

The `open` callback is the preferred integration point when the host has a non-default chat arrangement, such as an embedded chat or a region-specific panel. The callback receives the entire `AssistantOpenRequest`, allowing the host to decide whether to:

1. Open a chat only when `prompt` is absent.
2. Open the chat and submit `prompt` when it is present.
3. Route the request to a particular chat using `topic` or other host state.

When `open` is absent, consumers fall back to the assistant open event for `source`, represented by the `openAskAi` behavior in the surrounding assistant integration. The mounted embeddable chat listens for that event. This fallback keeps the context usable for the standard global chat without requiring every host to provide a callback.

```mermaid
flowchart TD
    Click["User selects an ask action"] --> Check["Runtime available?"]
    Check -->|"No"| Hidden["Render no ask action"]
    Check -->|"Yes"| Custom["Runtime open callback present?"]
    Custom -->|"Yes"| Callback["Call open request"]
    Custom -->|"No"| Event["Dispatch default ask-ai open event"]
    Callback --> Prompt["Optionally submit prompt"]
    Event --> Prompt
    Prompt --> Report["Invoke onAsk after send"]
```

## Usage Pattern

A host normally creates a runtime value near the page or application region that owns the chat. A consumer reads the value without receiving assistant-specific props directly.

```typescript
import {
  AssistantRuntimeContext,
  useAssistantRuntime,
} from '@flamingo-stack/openframe-frontend-core'

function AskAction() {
  const runtime = useAssistantRuntime()

  if (!runtime?.available) {
    return null
  }

  function ask(prompt: string, promptId: string, topic?: string) {
    runtime.open?.({ prompt, topic })
    runtime.onAsk?.({ promptId, topic })
  }

  return {
    assistantName: runtime.name,
    assistantIcon: runtime.icon,
    askCard: runtime.askCard,
    ask,
  }
}
```

The example shows the contract rather than a required rendering implementation. A production consumer should preserve its framework's event lifecycle and invoke `onAsk` only when the host considers the question successfully sent.

A provider is conceptually mounted as follows:

```typescript
<AssistantRuntimeContext.Provider
  value={{
    available: true,
    name: 'Mingo',
    source: 'mingo',
    askPromptsUrl: '/api/quick-actions/questions',
    open: ({ prompt, topic }) => {
      // Connect this region to its chat instance.
    },
    onAsk: ({ promptId, topic }) => {
      // Forward analytics to the host telemetry system.
    },
  }}
>
  {children}
</AssistantRuntimeContext.Provider>
```

## Integration Boundaries

### Assistant Surfaces

Ask surfaces such as `AskCard`, `AskPrompts`, and FAQ-related cards consume this runtime. They are responsible for their own rendering, prompt selection, loading states, and user interaction. The runtime supplies the capability and integration details they need.

### Chat Runtime

The Contexts Assistant Runtime Context is a sibling of the chat runtime context. The assistant runtime answers, “How should this page offer the assistant?” The chat runtime answers, “How is the chat panel configured?” Keeping those concerns separate prevents a new chat runtime identity from unnecessarily reconfiguring every page-level ask surface.

### Endpoint Runtime

The endpoint runtime is another sibling boundary. This module stores an optional prompt URL, while endpoint configuration and request behavior remain outside its scope. Hosts that need environment-specific URLs should resolve them before constructing the `AssistantRuntime` value.

### OpenFrame Frontend Core

All five named core components are exported from the `@flamingo-stack/openframe-frontend-core` library:

- `AssistantAskCardCopy`
- `AssistantAskEvent`
- `AssistantOpenRequest`
- `AssistantRuntime`
- `useAssistantRuntime`

The application consumes these definitions from the library version pinned in the repository's package manifest. The implementation source is in the external OpenFrame OSS Library repository, not this frontend repository.

## Lifecycle and Failure Behavior

The module has intentionally minimal lifecycle behavior:

1. Context creation starts with a `null` value.
2. A provider supplies a runtime for a page or region.
3. A consumer reads the nearest runtime during render.
4. The host may replace the runtime when visitor state, chat mounting, or region ownership changes.
5. Removing the provider returns consumers to the no-runtime state.

Consumers should handle these cases explicitly:

| Condition | Expected consumer behavior |
| --- | --- |
| No provider | Treat the assistant as unavailable and render no ask surface. |
| `available: false` | Treat the assistant as unavailable and render no ask surface. |
| No `askPromptsUrl` | Offer the launcher if appropriate, but do not attempt prompt loading. |
| No `open` callback | Use the standard assistant open-event fallback. |
| No `name` | Use the consumer's default assistant label. |
| No `icon` | Use the packaged Mingo mark or another consumer default. |
| No `onAsk` callback | Complete the interaction without analytics reporting. |
| No `askCard` override | Use library-provided card copy. |

## Design Considerations

### Nearest Runtime Wins

The nearest-provider rule is a feature, not an implementation detail. It enables independent embedded chats and avoids threading a chat reference through every intermediate component. When adding a region-specific assistant, mount the provider at the smallest region that should redirect ask actions.

### Opaque Topics

Topics are intentionally plain strings. The context does not validate, enumerate, or interpret them. This keeps the contract stable while hosts add FAQ groups, page sections, or other assistant surfaces.

### Optional Integration Hooks

The optional callbacks make the context usable in both a standard global-chat deployment and custom embedded deployments. Consumers should not assume that an `open` callback or analytics handler exists.

### Client-Side Context

The implementation is marked as a client module because it uses React context and a client hook. It must be accessed from client-rendered components and should not be treated as a server-side request or persistence layer.

## Source Reference

- [Assistant runtime context implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/assistant-runtime-context.tsx)

# Ask Prompts Hooks

The Ask Prompts Hooks module provides the runtime wiring for contextual question suggestions in OpenFrame chat surfaces. It combines a host-provided questions endpoint with the nearest assistant runtime, coordinates multiple surfaces so that a page does not repeat questions, and exposes a consistent way to open chat and report which question a user selected.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [use-ask-prompts.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-ask-prompts.ts).

## Purpose And Scope

An ask surface is any UI region that offers suggested questions, such as a quick-action row or an FAQ card. This module handles the shared behavior behind those surfaces:

- Builds a host endpoint URL with a requested count, optional topic, and exclusions.
- Fetches one set of prompts for each hook mount through `useSelfFetch`.
- Detects whether an assistant runtime and prompt endpoint are available.
- Queues eligible surfaces by assistant prompt endpoint and grants them turns in mount order.
- Prevents later surfaces from displaying questions already settled by earlier surfaces.
- Opens chat through a surface callback, the assistant runtime, or the legacy `ask-ai:open` path.
- Reports selected prompts through the runtime's `onAsk` callback.

The module does not define the prompt catalog or choose prompt content itself. The host endpoint returns the prompts, while this module supplies request parameters and page-local coordination.

## Architecture Overview

```mermaid
flowchart LR
    Host["Host questions endpoint"] -->|"JSON prompts"| Fetch["useSelfFetch"]
    Runtime["Assistant runtime"] --> Surface["useAskSurface"]
    Fetch --> Surface
    Surface --> Queue["Endpoint-scoped ask queue"]
    Queue --> PromptUI["Ask surface UI"]
    PromptUI -->|"open and report"| Runtime
    Surface -->|"fallback event"| Legacy["openAskAi"]
```

The hook is located in the chat hooks area of the shared frontend library. Its runtime context comes from `useAssistantRuntime`, its network read comes from `useSelfFetch`, its loading coordination comes from `useLoadingScope`, and its legacy opening fallback comes from `openAskAi`.

## Runtime Contract

The assistant runtime is the central capability provider. A surface can offer prompts only when the runtime is available and exposes `askPromptsUrl`.

```mermaid
flowchart TD
    Start["Surface renders"] --> RuntimeCheck{"Assistant runtime available?"}
    RuntimeCheck -->|"No"| Empty["No prompts and unsupported"]
    RuntimeCheck -->|"Yes"| EndpointCheck{"askPromptsUrl exists?"}
    EndpointCheck -->|"No"| Empty
    EndpointCheck -->|"Yes"| EnabledCheck{"Surface enabled?"}
    EnabledCheck -->|"No"| Waiting["Wait without picking"]
    EnabledCheck -->|"Yes"| QueueTurn["Enter endpoint queue"]
    QueueTurn --> FetchPrompts["Fetch host-selected prompts"]
    FetchPrompts --> Result["Expose prompts and launcher"]
```

`assistantAvailable` is a small type guard that checks the runtime's `available` flag. It does not by itself check for `askPromptsUrl`; prompt support requires both an available runtime and a configured endpoint.

## Prompt Endpoint And URL Construction

`buildAskPromptsUrl` accepts a base endpoint and appends URL parameters:

| Parameter | Source | Behavior |
| --- | --- | --- |
| `count` | Required function argument | Always included as a string. |
| `topic` | Optional surface topic | Included only when truthy. |
| `exclude` | Optional prompt ID list | Included as a comma-separated value when non-empty. |

The function chooses `?` or `&` based on whether the base already contains a query string. It does not normalize a trailing separator or otherwise rewrite the base URL.

```typescript
const url = buildAskPromptsUrl("/api/ask-prompts", {
  count: 3,
  topic: "device troubleshooting",
  exclude: ["prompt-1", "prompt-2"],
});

// /api/ask-prompts?count=3&topic=device+troubleshooting&exclude=prompt-1%2Cprompt-2
```

`URLSearchParams` performs the encoding. Consumers should therefore pass logical topic text and prompt IDs rather than pre-encoding them.

## Public API

### `AskPromptsResponse`

The expected response shape from the host endpoint is:

```typescript
interface AskPromptsResponse {
  prompts: AskPrompt[];
}
```

A missing or failed response is treated as an empty prompt list by the hooks.

### `UseAskPromptsOptions`

`useAskPrompts` accepts the following options:

| Option | Default | Meaning |
| --- | --- | --- |
| `topic` | `undefined` | Host-defined topic sent to the endpoint. |
| `count` | `3` | Maximum number requested when the surface does not specify a count. |
| `exclude` | `undefined` | Prompt IDs that must not be selected. |
| `enabled` | `true` | Prevents fetching when false. |

`ASK_PROMPTS_DEFAULT_COUNT` is the exported default count constant.

### `UseAskPromptsResult`

The direct prompt hook returns:

| Property | Meaning |
| --- | --- |
| `prompts` | The host-selected prompts, or an empty list before completion or after failure. |
| `isLoading` | True while a supported endpoint has not landed or failed for the current URL. |
| `supported` | True when the assistant runtime exposes an `askPromptsUrl`, even if fetching is disabled. |

### `useAskPrompts`

`useAskPrompts` is the lower-level fetch hook. It derives the endpoint from the nearest assistant runtime, builds a URL only when the endpoint exists and `enabled` is true, then calls `useSelfFetch`.

A result is considered landed only when the fetched URL matches the current URL or the fetch reports an error. Until that point, `prompts` remains empty. This avoids exposing a stale or intermediate result while the URL changes.

The hook performs one read for a mount and does not implement a prompt cache. A remount can therefore receive a new host-selected set.

## Surface Coordination

### `UseAskSurfaceOptions`

`useAskSurface` extends the direct prompt options with page coordination and opening behavior:

| Option | Default | Meaning |
| --- | --- | --- |
| `topic` | `undefined` | Topic passed to prompt selection and assistant opening. |
| `count` | `3` | Number of prompts requested. |
| `exclude` | `undefined` | Controls page-local exclusion behavior. |
| `enabled` | `true` | Controls whether the surface enters the queue and picks. |
| `onOpen` | `undefined` | Surface-specific assistant opening callback. |

The `exclude` value has three distinct meanings:

- `undefined`: wait for the surface's turn and automatically exclude prompts settled by surfaces ahead of it.
- An array: pick immediately when eligible, excluding exactly those IDs. The surface still contributes its settled IDs to later surfaces.
- `null`: never pick prompts. This is useful when a surface is rendered but intentionally has no prompt capability.

### `UseAskSurfaceResult`

The higher-level hook returns the direct prompt result plus:

| Property | Meaning |
| --- | --- |
| `assistant` | The nearest `AssistantRuntime`, or `null`. |
| `scoped` | A copy of the runtime whose `open` method is bound to this surface's topic and opener. |
| `open` | Opens the assistant with an optional prompt. |
| `reportAsk` | Sends the selected prompt ID and topic to the runtime's `onAsk` callback. |

When a supported surface is not eligible to pick, `isLoading` remains true. This makes waiting surfaces render the same loading state as surfaces actively fetching prompts.

## Queue Algorithm

The module stores one `AskQueue` per `askPromptsUrl`. A queue entry contains a monotonically increasing turn number and either settled prompt IDs or `null` while the entry is unresolved.

```mermaid
sequenceDiagram
    participant First as First surface
    participant Queue as Endpoint queue
    participant Second as Second surface
    participant Host as Host endpoint
    First->>Queue: enter(surface A)
    Second->>Queue: enter(surface B)
    Queue-->>First: turn with no exclusions
    First->>Host: fetch prompts for surface A
    Host-->>First: prompt IDs A1 and A2
    First->>Queue: settle(surface A, A1 and A2)
    Queue-->>Second: turn with A1 and A2 excluded
    Second->>Host: fetch prompts excluding A1 and A2
    Host-->>Second: prompt IDs B1 and B2
    Second->>Queue: settle(surface B, B1 and B2)
```

The queue behavior is:

1. A surface enters during a layout effect when it is not held by a loading scope, the runtime is available, the endpoint exists, the surface is enabled, and `exclude` is not `null`.
2. Surfaces mounted together enter in document order because registration occurs in `useLayoutEffect`.
3. `turnOf` returns `null` while an earlier surface is unresolved.
4. Once all earlier surfaces settle, the current surface receives the comma-joined IDs that it must exclude.
5. The surface captures that exclusion list once in `shownAtTurn`. Later changes to earlier surfaces do not change the current request.
6. The surface settles with the IDs it received, including an empty list for a successful empty response.
7. Unmounting removes the surface and publishes a queue update for remaining subscribers.

The queue is keyed by endpoint URL rather than globally. Two assistant runtimes with different prompt endpoints do not block, exclude, or consume questions from one another.

## Opening And Reporting Flow

`useAssistantOpen` creates the `open` function returned by `useAskSurface`. It creates an `AssistantOpenRequest` by combining the caller's request with the surface topic.

```mermaid
flowchart TD
    Click["User selects a prompt"] --> CallbackCheck{"Surface onOpen exists?"}
    CallbackCheck -->|"Yes"| SurfaceCallback["Call surface onOpen(full request)"]
    CallbackCheck -->|"No"| RuntimeCallback{"Runtime open exists?"}
    RuntimeCallback -->|"Yes"| RuntimeOpen["Call runtime.open(full request)"]
    RuntimeCallback -->|"No"| LegacyOpen["Call openAskAi(source, request)"]
    SurfaceCallback --> Report["reportAsk(prompt)"]
    RuntimeOpen --> Report
    LegacyOpen --> Report
    Report --> OnAsk["Runtime onAsk with prompt ID and topic"]
```

The opening precedence is deliberately local-to-global:

1. `onOpen` supplied to this surface.
2. The nearest runtime's `open` method.
3. The `openAskAi` fallback using the runtime source.

The first two paths receive the full request, including `topic`. The fallback calls `openAskAi` with the original caller request, so topic propagation through that legacy event path depends on the event implementation rather than this hook.

`reportAsk` is intentionally separate from `open`. A consumer can open the assistant and report the selection from its own event handler. The report payload is `{ promptId, topic }`, and no report is emitted when the runtime has no `onAsk` callback.

## State And Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unregistered
    Unregistered --> Queued: eligible surface mounts
    Queued --> Waiting: earlier surface unresolved
    Waiting --> Fetching: turn becomes available
    Queued --> Fetching: turn is immediately available
    Fetching --> Settled: response or error lands
    Settled --> [*]: surface unmounts
    Queued --> [*]: surface becomes ineligible
    Waiting --> [*]: surface becomes ineligible
```

Important lifecycle details:

- `useId` provides a stable identity for the surface during its mount.
- `useSyncExternalStore` subscribes the surface to queue changes and supplies a server snapshot of `null`.
- `useLayoutEffect` performs queue registration and settlement publication.
- A loading scope prevents registration and fetching. The surface remains in a loading state while the scope holds it.
- `resetAskSurfaces` clears all endpoint queues and exists for tests. It does not clear network data or runtime state.

## Error And Empty-State Behavior

The module favors safe empty output over throwing from the prompt flow:

- No assistant runtime: no endpoint is read, `supported` is false, and prompts are empty.
- Runtime without `askPromptsUrl`: no endpoint is read, `supported` is false, and prompts are empty.
- Disabled direct hook: no current URL is created and no fetch starts.
- Failed fetch: the URL is considered landed, prompts are empty, and loading ends.
- Successful response without usable prompts: prompts fall back to an empty array.
- Unsupported surface: the higher-level result reports `supported: false` and does not present prompt content.
- `exclude: null`: the surface never takes a queue turn and does not request prompts.

A host endpoint should return stable prompt IDs because those IDs are used for both exclusion and analytics reporting.

## Integration Guidance

A typical consumer should use `useAskSurface` rather than composing the lower-level pieces manually:

```typescript
function AskCard() {
  const ask = useAskSurface({
    topic: "device troubleshooting",
    count: 3,
  });

  if (!ask.supported) return null;
  if (ask.isLoading) return <AskCardSkeleton />;

  return (
    <section>
      {ask.prompts.map(prompt => (
        <button
          key={prompt.id}
          onClick={() => {
            ask.reportAsk(prompt);
            ask.open({ prompt: prompt.text });
          }}
        >
          {prompt.text}
        </button>
      ))}
    </section>
  );
}
```

Integration recommendations:

- Use a stable topic vocabulary understood by the host endpoint.
- Use `prompt.id` as the React key and as the value passed to `reportAsk`.
- Render nothing when `supported` is false rather than treating an unsupported surface as an empty successful response.
- Render a loading state while `isLoading` is true, especially for a surface waiting behind another surface.
- Use explicit exclusions when the host or a parent component owns the complete exclusion set.
- Keep `onOpen` surface-specific only when the default runtime opener is not appropriate.
- Call `reportAsk` at the point where the user selects a prompt, not merely when prompts are rendered.

## Design Invariants

The implementation maintains these invariants:

1. **One prompt read per surface mount.** A surface does not repeatedly repick because another surface settles later.
2. **No duplicate prompt IDs within an endpoint queue.** Later surfaces exclude IDs settled by earlier surfaces.
3. **Independent assistant endpoints.** Queues are isolated by `askPromptsUrl`.
4. **Host-owned prompt selection.** The frontend sends context and exclusions; the host determines the returned questions.
5. **Topic-aware opening and reporting.** The topic is included in runtime requests and `onAsk` reports.
6. **Graceful capability detection.** Missing runtime or endpoint configuration produces an empty, unsupported result instead of a fetch error.
7. **Loading-scope compatibility.** A surface does not consume a queue turn while its surrounding UI is held in a loading scope.

## Testing Considerations

Tests should call `resetAskSurfaces` between cases that mount ask surfaces. This prevents queue entries from previous tests from affecting turn order or exclusions.

Recommended scenarios include:

- URL construction with and without an existing query string.
- Topic and comma-separated exclusion encoding.
- Missing runtime, unavailable runtime, and missing endpoint.
- Disabled surfaces and `exclude: null` surfaces.
- Two surfaces sharing an endpoint and settling in order.
- Two surfaces using different endpoints.
- A later surface waiting while an earlier request is unresolved.
- Empty and failed host responses.
- Surface-level opening callback precedence.
- Runtime opening and legacy fallback behavior.
- Correct topic and prompt ID reporting through `onAsk`.
- Surface unmount before settlement.

## Summary

Ask Prompts Hooks turns a host-owned prompt endpoint into a reusable, runtime-aware interaction contract. `useAskPrompts` handles endpoint discovery and fetching, while `useAskSurface` adds queue ordering, duplicate prevention, opening behavior, and analytics-style reporting. The result is a consistent foundation for multiple ask surfaces on the same page without requiring each host screen to coordinate prompt selection manually.

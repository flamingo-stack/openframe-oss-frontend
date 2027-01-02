# Ask Prompts Hooks

## Overview

The Ask Prompts Hooks module provides the shared runtime for contextual question suggestions in OpenFrame chat surfaces. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module coordinates four responsibilities:

- Discover whether an assistant runtime exposes an ask-prompts endpoint and an available chat.
- Fetch a host-selected set of questions for a topic, count, and exclusion list.
- Coordinate multiple surfaces so that questions are selected once, in mount order, without duplicates on the page.
- Open the appropriate assistant chat and report the selected question when a user asks it.

The implementation is client-only and is centered on `useAskPrompts` for fetching and `useAskSurface` for complete surface wiring.

**Source:** [use-ask-prompts.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-ask-prompts.ts)

## Module Context

Ask Prompts Hooks belongs to the chat hooks area of the OpenFrame Frontend Core library. It runs inside an `AssistantRuntime` context and integrates with the host application's questions endpoint, self-fetching facilities, loading scopes, and assistant-opening behavior.

The module is not an independent server or data store. The host supplies the endpoint through `AssistantRuntime.askPromptsUrl`; the hook adds selection parameters and reads the endpoint once for each mounted surface. The returned questions are therefore host-controlled while the page-level uniqueness policy remains client-controlled.

```mermaid
flowchart LR
    HostApp["Host Web Application"] --> FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> AskHooks["Ask Prompts Hooks"]
    AskHooks --> Runtime["Assistant Runtime"]
    AskHooks --> QuestionsEndpoint["Host Questions Endpoint"]
    AskHooks --> Chat["Assistant Chat"]
```

## Responsibilities And Boundaries

### Responsibilities

- Build a valid questions URL from a base endpoint and selection parameters.
- Treat an assistant as supported only when its runtime exposes `askPromptsUrl`.
- Treat an ask surface as actionable only when the runtime is available, the endpoint exists, the surface is enabled, and the surface is not explicitly disabled with `exclude: null`.
- Keep one selection stable for the lifetime of a mounted surface.
- Prevent questions already selected by other surfaces using the same endpoint from being selected again.
- Preserve topic context when opening chat and reporting a question.
- Respect loading scopes by withholding queue participation while a surface is held.

### Non-Responsibilities

- The hook does not generate, rank, or cache questions.
- The hook does not define the `AskPrompt` shape; that type comes from the chat ask-prompts model.
- The hook does not own assistant chat rendering, message transport, or the questions endpoint.
- The hook does not coordinate surfaces backed by different `askPromptsUrl` values.

## Public API

### `AskPromptsResponse`

The expected response body from the host questions endpoint:

```typescript
interface AskPromptsResponse {
  prompts: AskPrompt[];
}
```

A failed request, a missing response, or a response without usable prompts produces an empty prompt list at the hook boundary.

### `ASK_PROMPTS_DEFAULT_COUNT`

The default number of questions requested by a surface is `3`. Consumers can override this with `count`.

### `buildAskPromptsUrl`

`buildAskPromptsUrl(base, options)` appends the following query parameters:

| Parameter | Behavior |
| --- | --- |
| `count` | Always included and serialized as a string. |
| `topic` | Included when the topic is truthy. |
| `exclude` | Included as a comma-separated list when at least one exclusion exists. |

The function preserves existing query parameters by choosing `?` or `&` according to whether the base already contains a question mark.

Example:

```typescript
const url = buildAskPromptsUrl('https://host.example/questions', {
  count: 3,
  topic: 'device security',
  exclude: ['prompt-a', 'prompt-b'],
});
```

The resulting query contains `count=3`, `topic=device+security`, and `exclude=prompt-a%2Cprompt-b` after URL encoding. The function does not validate the base URL or deduplicate exclusions.

### `assistantAvailable`

`assistantAvailable(assistant)` is a type guard that returns true only when the runtime exists and its `available` flag is truthy. It is used to distinguish a mounted but unavailable assistant from one that can accept an opening request.

### `useAskPrompts`

`useAskPrompts(options)` is the lower-level fetch hook.

```typescript
interface UseAskPromptsOptions {
  topic?: string;
  count?: number;
  exclude?: readonly string[];
  enabled?: boolean;
}

interface UseAskPromptsResult {
  prompts: AskPrompt[];
  isLoading: boolean;
  supported: boolean;
}
```

Its behavior is as follows:

1. Read the nearest assistant runtime.
2. Use `askPromptsUrl` only when the assistant is available.
3. Build a request URL only when the endpoint exists and `enabled` is true.
4. Call `useSelfFetch` with that URL.
5. Expose prompts only after the response belongs to the current URL or the request has failed.

This URL check avoids exposing stale data while a new topic, count, or exclusion list is transitioning into a new request. A failed request is considered landed and returns an empty list.

`isLoading` is true when an endpoint exists but the current request has not landed. If no endpoint exists, the hook does not fetch and reports `supported: false`.

### `useAssistantOpen`

`useAssistantOpen(topic, onOpen)` returns a function that accepts an `AssistantOpenRequest` without its topic. The hook adds the surface topic and chooses an opening strategy in this order:

1. Invoke the surface-specific `onOpen` callback, when supplied.
2. Otherwise call the nearest assistant runtime's `open` method.
3. Otherwise emit the `ask-ai:open` behavior through the runtime source using `openAskAi`.

The topic is added to every request, so a host can distinguish asks originating from different surfaces or subject areas.

### `useAskSurface`

`useAskSurface(options)` is the primary integration hook. It combines runtime discovery, prompt selection, duplicate prevention, opening behavior, and ask reporting.

```typescript
interface UseAskSurfaceOptions {
  topic?: string;
  count?: number;
  exclude?: readonly string[] | null;
  enabled?: boolean;
  onOpen?: (request: AssistantOpenRequest) => void;
}
```

It returns the lower-level prompt state plus the following surface controls:

| Property | Meaning |
| --- | --- |
| `assistant` | The nearest `AssistantRuntime`, or `null`. |
| `scoped` | A runtime-shaped object whose `open` method is scoped to this surface's topic and callback. |
| `open` | Opens chat with the surface topic attached. |
| `reportAsk` | Calls the runtime's `onAsk` callback with the prompt ID and topic. |
| `prompts` | The questions selected for this surface. |
| `isLoading` | Whether this surface is waiting before questions can exist or be selected. |
| `supported` | Whether the runtime exposes a questions endpoint. |

## Selection And Queue Architecture

Every ask surface obtains a stable React `useId()` value and joins a queue associated with the current `askPromptsUrl`. The module-level `askQueues` map therefore creates one queue per endpoint, not one global queue for the entire page.

A queue entry contains:

- A monotonically increasing turn number.
- A settled list of prompt IDs, or `null` while the surface has not settled.

The queue exposes `enter`, `settle`, `leave`, `subscribe`, and `turnOf` operations. React observes queue changes through `useSyncExternalStore`.

```mermaid
flowchart TD
    Surface["Ask Surface Mounts"] --> Eligibility{{"Eligible To Pick?"}}
    Eligibility -->|"No"| Waiting["No Queue Turn"]
    Eligibility -->|"Yes"| Enter["Enter Endpoint Queue"]
    Enter --> Turn["Wait For Earlier Surfaces"]
    Turn --> Exclusions["Read Questions Already Settled"]
    Exclusions --> Fetch["Fetch Host Questions"]
    Fetch --> Settle["Settle Prompt IDs"]
    Settle --> Render["Render Stable Prompt List"]
    Render --> Open["Open Chat And Report Ask"]
    Surface --> Leave["Leave Queue On Unmount"]
```

### Turn Ordering

Surfaces mounted together enter in layout-effect order, which corresponds to document order for the normal page-mount case. A later surface enters when it becomes eligible, so it waits behind surfaces that already have turns. A surface cannot pick until every earlier unsettled entry has settled.

When a surface's turn becomes available, `turnOf` returns the comma-joined IDs selected by other settled entries. Those IDs become the surface's `shownAtTurn` snapshot. The snapshot is captured once and is not recomputed if earlier surfaces later change. This makes the selection stable for the current mount.

### Explicit Exclusions

The `exclude` option has three distinct meanings:

- **Omitted:** wait for the surface's turn, then exclude questions already shown by other surfaces.
- **An array:** use exactly that list as exclusions and do not wait for another surface's pick. The surface still settles its own IDs into the queue so later surfaces exclude them.
- **`null`:** never pick questions. The surface does not enter the queue and returns no prompts.

This distinction allows a host to opt into automatic page-level coordination or supply an independently controlled exclusion set.

### Endpoint Isolation

Two assistant runtimes with different `askPromptsUrl` values receive different queues. They do not wait for one another and do not exclude one another's questions. Surfaces that share the same endpoint share the duplicate-prevention queue, even if their topics differ.

## Surface Lifecycle

The lifecycle of a normal surface is:

1. The surface reads the nearest assistant runtime and generates a stable surface ID.
2. It checks availability, endpoint presence, enabled state, loading scope, and the `exclude` sentinel.
3. If eligible, it enters the queue in a layout effect.
4. It subscribes to queue changes and waits for its turn.
5. Once its turn is available, it snapshots IDs already shown by other settled surfaces.
6. It fetches the host endpoint with its topic, count, and exclusions.
7. It settles its own selected IDs into the queue.
8. It returns prompts and a scoped opening function.
9. A launcher calls `open` and may call `reportAsk` after the user selects a question.
10. On unmount or loss of eligibility, the surface leaves the queue.

```mermaid
sequenceDiagram
    participant Surface as Ask Surface
    participant Queue as Endpoint Queue
    participant Hook as Prompt Hook
    participant Host as Host Endpoint
    participant Chat as Assistant Chat
    Surface->>Hook: Mount with topic and count
    Hook->>Queue: Enter surface turn
    Queue-->>Hook: Return settled exclusions when turn is ready
    Hook->>Host: Fetch count, topic, and exclude
    Host-->>Hook: Return prompts
    Hook->>Queue: Settle selected prompt IDs
    Hook-->>Surface: Return prompts, open, and reportAsk
    Surface->>Chat: Open with prompt and topic
    Surface->>Hook: Report selected prompt
    Hook-->>Chat: Forward prompt ID and topic to runtime onAsk
```

## Loading And Support Semantics

The result fields intentionally distinguish capability from readiness:

- `supported` is true when the assistant runtime has an `askPromptsUrl`, even if the assistant is currently unavailable for opening.
- `useAskPrompts.isLoading` is true when an endpoint exists and the current request has not landed.
- `useAskSurface.isLoading` is also true when questions could exist but the surface is not currently allowed to pick, including while it waits for its queue turn.
- A surface held by `useLoadingScope` does not take a queue turn and selects nothing until the loading scope is released.
- A disabled surface does not fetch. If it is otherwise supported, the surface-level result reports loading while it is not eligible to pick, which allows callers to keep a loading presentation until it becomes ready.

These semantics let UI components render a loading state without accidentally treating an unsupported assistant as a failed request.

## Opening And Ask Reporting

The module separates opening chat from reporting a selected question.

`open(request)` adds the surface topic and delegates to the configured opening mechanism. The request can contain the prompt or other assistant-opening data defined by the runtime contract.

`reportAsk(prompt)` calls `assistant.onAsk` when that callback exists. It reports only the prompt identifier and the surface topic:

```typescript
onAsk?.({
  promptId: prompt.id,
  topic,
});
```

Reporting is optional. If no runtime callback is installed, `reportAsk` is a no-op, so surfaces do not need a separate capability check before invoking it.

## Error And Empty-State Behavior

The module favors safe empty states:

- No assistant runtime: no endpoint is built and no request is made.
- Runtime without `askPromptsUrl`: the surface is unsupported and returns no prompts.
- Disabled surface: no request is made.
- Explicit `exclude: null`: no queue turn or request is created.
- Request failure: the request is considered complete and the prompt list is empty.
- Successful response with no prompts: the surface settles an empty ID list.
- A surface that waits for an earlier surface remains loading until that surface settles or leaves.

The host endpoint should therefore return a predictable response with a `prompts` array, while consumers should render an empty or fallback state when no prompts are available.

## Integration Guidance

### Use The Complete Surface Hook For UI Launchers

Use `useAskSurface` when a component both displays suggested questions and opens the assistant. It is the intended integration point because it keeps selection, deduplication, opening, and analytics reporting consistent.

```typescript
const {
  prompts,
  isLoading,
  supported,
  open,
  reportAsk,
} = useAskSurface({
  topic: 'device health',
  count: 3,
});
```

A launcher should pass the selected prompt into `open` and call `reportAsk` when the interaction should be recorded.

### Use The Lower-Level Hooks For Specialized Composition

Use `useAskPrompts` when a component only needs host-selected questions and has its own opening or reporting behavior. Use `useAssistantOpen` when opening behavior must be shared without participating in prompt selection.

### Keep Topics Stable

A topic is sent to the host endpoint and attached to opening and reporting requests. Prefer a stable, meaningful topic for the surface rather than a value that changes on every render. A topic change produces a new request URL and can change the selected prompt set.

### Choose Exclusion Semantics Deliberately

Omit `exclude` to participate in automatic page-level deduplication. Pass an array when the host has a complete exclusion policy and the surface should pick immediately. Pass `null` when the surface should remain inactive.

### Respect Runtime Availability

The hook can expose a supported endpoint even when the runtime is not currently available. UI should use the returned `assistant`, `supported`, and `isLoading` values rather than assuming that endpoint support alone means chat can open.

## Dependency And Data Flow Summary

```mermaid
flowchart LR
    Runtime["Assistant Runtime"] -->|"askPromptsUrl"| SurfaceHook["useAskSurface"]
    SurfaceHook -->|"topic, count, exclude"| UrlBuilder["buildAskPromptsUrl"]
    UrlBuilder --> SelfFetch["useSelfFetch"]
    SelfFetch -->|"AskPromptsResponse"| SurfaceHook
    SurfaceHook -->|"prompt IDs"| Queue["Per-Endpoint Ask Queue"]
    SurfaceHook -->|"topic and request"| OpenStrategy["useAssistantOpen"]
    OpenStrategy -->|"open or ask-ai behavior"| Runtime
    SurfaceHook -->|"prompt ID and topic"| AskReport["Assistant onAsk"]
```

The runtime and fetch primitives come from the OpenFrame Frontend Core library. The web application supplies the mounted runtime, endpoint implementation, and visual surface that consumes the hook result.

## Testing And Maintenance Considerations

The exported `resetAskSurfaces` function exists for tests. It clears the module-level queue map so one test cannot retain surface entries or settled prompt IDs for the next test.

Tests should cover at least:

- URL construction with and without existing query parameters.
- Topic, count, and exclusion serialization.
- Unsupported runtimes and unavailable assistants.
- Disabled surfaces and `exclude: null`.
- Stable one-pick-per-mount behavior.
- Queue ordering and duplicate exclusion for surfaces sharing an endpoint.
- Isolation between different endpoint URLs.
- Loading-scope behavior.
- Opening precedence: surface callback, runtime opener, then source event behavior.
- Ask reporting with and without `assistant.onAsk`.
- Failed requests and empty successful responses.

When changing the queue, preserve the invariant that a surface settles exactly once for its mount and that later surfaces exclude IDs settled by earlier surfaces sharing the same endpoint. When changing request construction, preserve URL encoding and existing query parameters.

## Summary

Ask Prompts Hooks is the coordination layer for contextual assistant questions. `useAskPrompts` performs a single host-directed selection, `useAskSurface` adds page-level uniqueness and lifecycle management, `useAssistantOpen` routes the opening request, and `reportAsk` forwards interaction metadata. The endpoint-keyed queue and stable per-mount snapshots ensure predictable, duplicate-free suggestions without requiring host components to coordinate with one another.

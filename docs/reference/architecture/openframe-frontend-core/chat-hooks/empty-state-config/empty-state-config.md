# Empty State Config

The Empty State Config module provides the client-side contract and data-loading path for configurable chat welcome states. It lets an embedded chat surface retrieve the greeting, identity, enabled knowledge sources, and quick-action prompts that a host deployment has configured, while allowing host-mode chats to continue using server-injected values.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The implementation source is [`use-empty-state-config.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-empty-state-config.ts).

## Purpose and Scope

The Empty State Config module solves the configuration gap between two chat runtime modes:

- **Host mode:** the host can inject `emptyStateGreeting`, `suggestedQueries`, and `enabledRagTableIds` as server-rendered properties.
- **Embedded mode:** a cross-origin embed has no equivalent server-rendering hop, so it receives an endpoint URL and fetches the same configuration from the host.

The module keeps endpoint routing outside the shared library. Callers provide `emptyStateUrl`, and the module adds the current page topic when one is available. This avoids coupling the library to hub-internal route construction while keeping embedded and host-rendered empty states visually and behaviorally aligned.

## Architecture Overview

The module is a small adapter between the chat surface, page-topic context, React Query, and the host's authenticated endpoint.

```mermaid
flowchart LR
    ChatSurface["Chat Surface"] --> EmptyHook["useEmptyStateConfig"]
    EmptyHook --> TopicContext["usePageTopic"]
    EmptyHook --> QueryCache["React Query Cache"]
    QueryCache --> Fetcher["fetchEmptyStateConfig"]
    Fetcher --> AuthFetch["embedAuthedFetch"]
    AuthFetch --> HostEndpoint["Host Empty-State Endpoint"]
    HostEndpoint --> Config["EmptyStateConfig"]
    Config --> QueryCache
    QueryCache --> ChatSurface
```

The module's source belongs to the OpenFrame Frontend Core library rather than the application repository. The application supplies the URL and renders the resulting configuration; the library owns normalization, authentication delegation, caching, and failure behavior.

## Core Components

### EmptyStateConfig

`EmptyStateConfig` is the normalized wire model returned to chat consumers. Every property has a defined fallback, so consumers can render without checking whether the response was complete.

| Property | Type | Meaning |
| --- | --- | --- |
| `name` | `string \| null` | Public agent display name. Agent configuration may provide it; the platform empty-state endpoint may omit it. |
| `icon` | `EmptyStateIcon \| null` | Agent identity icon, represented by a library glyph name, uploaded URL, or icon properties. |
| `greeting` | `string \| null` | Administrator-edited greeting. A null value means the caller should use its explicit prop or built-in copy. |
| `enabledRagTableIds` | `string[]` | Enabled retrieval table identifiers used to filter the quick-action catalog. |
| `quickActions` | `EmptyStateQuickAction[]` | Curated action chips, including their labels, prompts, and optional icons. |
| `suggestedQueries` | `string[]` | Legacy string-only starter prompts retained for older backends. |

The endpoint response is treated as a partial configuration. Missing values are normalized to null or empty arrays before the result reaches the chat UI.

### EmptyStateQuickAction

`EmptyStateQuickAction` describes one actionable empty-state chip:

- `id` identifies the action.
- `label` is the visible chip text.
- `prompt` is the prompt sent when the action is selected.
- `iconName`, `iconUrl`, and `iconProps` provide optional icon representations.

The chat prefers `quickActions` because it preserves icon information. `suggestedQueries` remains a compatibility fallback for older services that return only strings.

### EmptyStateIcon

`EmptyStateIcon` describes an agent identity icon independently from a quick-action icon. Its optional `name`, `url`, and `props` fields support the same three presentation strategies used by the empty-state renderer. A null icon indicates that the built-in Mingo mark should be used.

### fetchEmptyStateConfig

`fetchEmptyStateConfig(signal, emptyStateUrl)` performs one authenticated GET and returns a normalized `EmptyStateConfig`. It:

1. Resolves relative URLs against `window.location.origin`, while preserving absolute URLs for cross-origin deployments.
2. Calls `embedAuthedFetch` with an empty header object, allowing the helper to attach the established bearer-act-as authentication behavior without adding a request body or default JSON content type.
3. Converts successful JSON responses into the normalized configuration shape.
4. Returns a neutral fallback for expected non-success responses and recoverable failures.
5. Re-throws `AbortError` so React Query can classify cancellation correctly.

A server response with status 401, 403, 404, or 429 is intentionally silent. These statuses can represent authentication, rate limiting, or chat-disabled behavior and should not create a toast or break the welcome state. Statuses in the 500 range are logged with the request path before the same fallback is returned. Other failures, including network errors and invalid JSON, are logged as warnings and also degrade gracefully.

### emptyStateUrlForTopic

`emptyStateUrlForTopic(emptyStateUrl, topic)` adds the current page topic as a URL query parameter. If there is no topic, it returns the supplied URL unchanged. If the URL already has query parameters, it appends the topic with `&`; otherwise it uses `?`.

The topic represents the page currently hosting the chat, such as a pricing path or the site root. The host uses it to select actions for that page first, followed by actions configured without a topic. Actions belonging to unrelated topics are not selected by this helper or implied by its contract.

### useEmptyStateConfig

`useEmptyStateConfig(emptyStateUrl, options)` exposes the shared configuration to React components:

```text
{
  config: EmptyStateConfig,
  loading: boolean,
  loaded: boolean
}
```

The hook reads the current page topic with `usePageTopic`, derives the topic-aware URL, and uses React Query with the following policy:

- The query key is `['chat-empty-state', url]`.
- The URL, including its topic, fully determines the cache entry.
- `staleTime` is infinite, so a settled value is not refetched during the session.
- `gcTime` is infinite, so cached configuration remains available for the lifetime of the query cache.
- Retries are disabled because this is non-critical presentation configuration.
- `enabled` defaults to true but is also gated by the presence of `emptyStateUrl`.
- A disabled query returns the neutral fallback and reports `loaded: true`.

Multiple consumers of the same chat surface therefore share one request, including consumers that mount or remount while the chat drawer changes modes.

## Configuration and Data Flow

The following flow shows how a topic-aware embedded request moves through the module and how failures are handled.

```mermaid
flowchart TD
    Start["Chat Surface Requests Empty State"] --> HasUrl{{"URL Provided?"}}
    HasUrl -->|"No"| Disabled["Use Neutral Defaults"]
    HasUrl -->|"Yes"| ReadTopic["Read Current Page Topic"]
    ReadTopic --> BuildUrl["Append Topic Query Parameter"]
    BuildUrl --> Cache["Look Up URL-Keyed React Query Entry"]
    Cache --> Cached{{"Cached Result?"}}
    Cached -->|"Yes"| ReturnCached["Return Cached Config"]
    Cached -->|"No"| Request["Authenticated GET"]
    Request --> Status{{"Successful Response?"}}
    Status -->|"Yes"| Normalize["Normalize Missing Fields"]
    Status -->|"No"| Expected{{"Expected Non-Success?"}}
    Expected -->|"Yes"| Fallback["Return Neutral Defaults"]
    Expected -->|"No"| Log["Log Backend Or Network Failure"]
    Log --> Fallback
    Normalize --> ReturnConfig["Return Config To Chat"]
    Fallback --> ReturnConfig
    Disabled --> ReturnConfig
```

The fallback is deliberately indistinguishable from an unconfigured empty state at the rendering boundary. This keeps a temporary endpoint failure from blocking the chat welcome experience.

## Runtime Interaction

```mermaid
sequenceDiagram
    participant Chat as Chat Surface
    participant Hook as Empty State Hook
    participant Topic as Page Topic Context
    participant Query as React Query
    participant Fetch as Authenticated Fetch
    participant Host as Host Endpoint
    Chat->>Hook: Request configuration with emptyStateUrl
    Hook->>Topic: Read current topic
    Topic-->>Hook: Topic or no topic
    Hook->>Query: Query by topic-aware URL
    Query->>Fetch: Fetch configuration with abort signal
    Fetch->>Host: GET empty-state URL
    Host-->>Fetch: Configuration or non-success response
    Fetch-->>Query: Normalized config or neutral fallback
    Query-->>Hook: Data and loading state
    Hook-->>Chat: Config, loading, and loaded
```

Cancellation is the one failure that is not converted into a fallback inside the fetcher. When a component unmounts or its dependencies change, the abort signal propagates through the fetch helper and the `AbortError` is re-thrown. React Query can then mark the request as cancelled rather than recording a misleading successful fallback.

## State Semantics

The hook exposes two related but distinct status values:

- `loading` is true only while an enabled query is actively loading.
- `loaded` is true when the query has settled or when fetching is disabled because there is no URL or the caller passed `enabled: false`.

This distinction allows a welcome component to avoid showing a spinner in host mode and to settle immediately when an embedded endpoint is unavailable.

```mermaid
stateDiagram-v2
    [*] --> Disabled
    [*] --> Loading
    Disabled --> ReadyFallback
    Loading --> ReadyConfig
    Loading --> ReadyFallback
    ReadyConfig --> ReadyConfig
    ReadyFallback --> ReadyFallback
    ReadyConfig --> [*]
    ReadyFallback --> [*]
```

`ReadyConfig` represents a successful normalized response. `ReadyFallback` represents either a disabled query or any recoverable endpoint failure. Both states are renderable and report `loaded: true`.

## Endpoint Contract

The module expects the host endpoint to return JSON shaped like `EmptyStateConfig`, although all fields are optional at runtime. The endpoint URL is caller-provided and may be relative or absolute. The client does not send a `source` parameter; the host resolves the deployment platform from the endpoint and request context.

A successful response can contain both modern and legacy prompt representations:

```json
{
  "name": "Mingo Guide",
  "icon": {
    "name": "sparkles",
    "url": null,
    "props": null
  },
  "greeting": "How can I help today?",
  "enabledRagTableIds": ["documentation"],
  "quickActions": [
    {
      "id": "troubleshoot",
      "label": "Troubleshoot an issue",
      "prompt": "Help me troubleshoot an issue.",
      "iconName": "wrench"
    }
  ],
  "suggestedQueries": ["Help me troubleshoot an issue."]
}
```

The example illustrates the wire shape only; the module does not require every field or prescribe the host's configured values.

## Integration Guidance

Callers should:

1. Pass the host-provided empty-state endpoint when running an embedded chat.
2. Pass `enabled: false` or omit the URL when configuration is already injected through host-mode properties.
3. Use `quickActions` first when rendering chips, then fall back to `suggestedQueries` for legacy responses.
4. Treat null `greeting`, `name`, and `icon` as requests for the caller's built-in defaults.
5. Avoid issuing a second request outside the hook, since React Query already deduplicates consumers by the topic-aware URL.
6. Preserve the returned `loading` and `loaded` semantics instead of treating a neutral fallback as an exceptional UI state.

## Failure Handling and Observability

The failure policy is intentionally conservative:

| Failure | Returned result | Logging |
| --- | --- | --- |
| 401, 403, 404, or 429 | Neutral fallback | Silent |
| 5xx response | Neutral fallback | Error with status and path |
| Network, parsing, or proxy exception | Neutral fallback | Warning with the original error |
| Abort caused by unmount or dependency change | No fallback from the fetcher | Propagated to React Query |

This policy separates user-facing behavior from operator-facing diagnostics. A user still sees a functional built-in empty state, while a 5xx or unexpected exception remains visible in browser logs for investigation.

## Design Considerations

- **Non-critical dependency:** Empty-state configuration is presentation chrome, not a prerequisite for sending or receiving chat messages.
- **Stable per-session behavior:** Infinite freshness and cache retention prevent repeated requests when the chat surface remounts.
- **Topic isolation:** Including the topic in the URL and query key prevents one page's action catalog from being reused on another page.
- **Compatibility:** The normalized model supports both current icon-bearing quick actions and older string-only suggested queries.
- **Authentication consistency:** `embedAuthedFetch` centralizes the same authentication and 401 self-healing behavior used by other embedded endpoints.
- **Route ownership:** The caller supplies the route, so the shared library does not assume hub-internal paths.

## Maintenance Notes

Changes to the response contract should update `EmptyStateConfig`, its fallback normalization, and the rendering assumptions for both `quickActions` and `suggestedQueries`. Changes to caching behavior should be evaluated against the requirement that each topic is fetched at most once per session. Changes to error handling should preserve the invariant that a missing or failing empty-state endpoint cannot prevent the chat from rendering.

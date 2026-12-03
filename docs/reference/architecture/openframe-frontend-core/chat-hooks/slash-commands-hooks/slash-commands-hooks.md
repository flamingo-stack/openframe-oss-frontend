# Slash Commands Hooks

## Overview

The Slash Commands Hooks module provides the client-side autocomplete and registry access used by OpenFrame chat surfaces. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module has two complementary responsibilities:

- `fetchSlashCommands` performs one authenticated, stateless request for command suggestions.
- `useSlashCommands` turns that request into debounced React state for a command picker.
- `useSlashCommandRegistry` caches the complete command catalog for a chat surface.
- `useWhatToAskCommand` and `whatToAskLabelOf` expose the catalog's optional `what-can-you-do` entry using the server-provided label.

The implementation treats command discovery as non-critical chat chrome. Authentication failures, unavailable services, rate limits, malformed responses, and other request failures become an empty command list. Cancellation remains observable so React Query and effect cleanup can stop obsolete work correctly.

## Module Location And Ownership

The implementation is the `use-slash-commands.ts` file in the OpenFrame OSS Library:

- [Source file in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-slash-commands.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed package reference: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Runtime consumer identified by the source header: `apps/web`

The host supplies `commandsUrl` through the chat runtime. The shared library deliberately does not assume a hub route or add a source query parameter.

## Architecture Overview

The module separates transport, interactive autocomplete state, and session-level catalog state. This prevents a text input from owning endpoint details while allowing multiple chat consumers to share one registry request.

```mermaid
flowchart LR
    Host["Chat host"] --> Runtime["Chat runtime endpoints"]
    Runtime --> CommandsUrl["commandsUrl"]
    CommandsUrl --> Fetch["fetchSlashCommands"]
    Fetch --> AuthFetch["embedAuthedFetch"]
    AuthFetch --> Endpoint["Commands endpoint"]
    Endpoint --> Response["commands response"]
    Response --> SuggestionHook["useSlashCommands"]
    Response --> Registry["useSlashCommandRegistry"]
    Registry --> Catalog["Shared command catalog"]
    Catalog --> WhatToAsk["useWhatToAskCommand"]
```

### Dependency Boundaries

| Dependency | Role | Boundary |
| --- | --- | --- |
| Chat runtime | Supplies the required `commandsUrl` | The host chooses the relative or absolute endpoint; this module does not invent a route |
| `embedAuthedFetch` | Performs the authenticated request | Reuses bearer-act-as, refresh-capable adapter, proxy-impersonation, or cookie authentication behavior |
| React | Provides effect and local state primitives | Owns debounce cleanup, abort signaling, and answer state for interactive prefixes |
| TanStack Query | Provides registry caching | Deduplicates the empty-prefix request and retains the catalog for the session |
| `SlashCommandSummary` | Defines the shared command shape | Keeps autocomplete, onboarding, and chat runtime consumers aligned |
| `WHAT_CAN_YOU_DO_COMMAND` | Identifies the optional catalog entry | Keeps the special command lookup tied to the chat protocol constant |

## Request Flow

A caller supplies a prefix and the host-provided endpoint. The helper resolves relative URLs against the browser origin, sends an authenticated GET request, and reads the optional `commands` property from the JSON response.

```mermaid
flowchart TD
    Start["Prefix and commandsUrl"] --> Resolve["Resolve URL against window origin"]
    Resolve --> Query["Add q when prefix is non-empty"]
    Query --> Request["Authenticated GET request"]
    Request --> Status{{"Response is successful?"}}
    Status -->|"No"| Empty["Return empty list"]
    Status -->|"Yes"| Parse["Parse JSON commands field"]
    Parse --> Result["Return command summaries"]
    Request --> Failure{{"Request throws?"}}
    Failure -->|"AbortError"| Cancel["Propagate cancellation"]
    Failure -->|"Other error"| Empty
```

### URL And Authentication Rules

- `commandsUrl` is required by `fetchSlashCommands` and `useSlashCommands`; there is no default route.
- `new URL(commandsUrl, window.location.origin)` supports both relative and absolute URLs.
- A non-empty prefix is sent as the `q` query parameter. An empty prefix does not add a query parameter.
- The request passes `headers: {}` because it is a bodyless GET and does not need a default JSON content type.
- Authentication is delegated to `embedAuthedFetch`. Hosts without an authentication adapter can continue to rely on cookie authentication.
- The client does not send a `source` parameter. The server resolves the current deployment platform from the endpoint context.

## `fetchSlashCommands`

`fetchSlashCommands` is the stateless transport helper:

```text
fetchSlashCommands(
  prefix: string,
  signal: AbortSignal | undefined,
  commandsUrl: string,
): Promise<SlashCommandSummary[]>
```

### Response Handling

The helper expects a JSON object with an optional `commands` array. If the property is absent, it returns an empty array. It also returns an empty array for every non-success HTTP response, including authentication failures, rate limits, and chat-disabled responses.

This neutral fallback is intentional: command suggestions are optional UI, so the endpoint cannot make the chat surface fail or produce an error toast merely because autocomplete is unavailable.

### Cancellation Handling

An `AbortError` is rethrown. This preserves cancellation semantics for callers that replace a prefix, unmount a component, or otherwise invalidate a request. All other failures are logged with a warning and converted to an empty list.

## `useSlashCommands`

`useSlashCommands` supplies prefix-oriented autocomplete state:

```text
useSlashCommands(
  prefix: string | null,
  commandsUrl: string,
): {
  commands: SlashCommandSummary[];
  loading: boolean;
}
```

### State Model

The hook stores the last completed answer together with the prefix that produced it. Its returned values are derived from that pair:

- `prefix === null`: no request is scheduled, `commands` is the shared empty list, and `loading` is `false`.
- A prefix has changed but has no matching answer: `commands` is empty and `loading` is `true`.
- The stored answer matches the current prefix: `commands` contains that answer and `loading` is `false`.

The shared `NO_COMMANDS` array keeps neutral empty results referentially stable. The hook therefore avoids synchronously clearing state and setting a loading flag inside the render path.

### Debounce And Cleanup

When a non-null prefix or endpoint changes, the hook:

1. Creates an `AbortController`.
2. Schedules the request after 150 milliseconds.
3. Executes the asynchronous request from a named function rather than returning a promise from the timer callback.
4. Stores the result only if the effect has not been cancelled.
5. Aborts the request and clears the timer during cleanup.

An expected abort is ignored. A non-abort failure is logged and recorded as an answered prefix with an empty list, ensuring the loading state cannot remain stuck indefinitely.

```mermaid
flowchart TD
    Change["Prefix or commandsUrl changes"] --> Schedule["Schedule after 150 ms"]
    Schedule --> Active{{"Effect still active?"}}
    Active -->|"No"| Stop["Abort and clear timer"]
    Active -->|"Yes"| Fetch["Fetch suggestions"]
    Fetch --> Success["Store answer tagged with prefix"]
    Fetch --> Abort["Ignore expected abort"]
    Fetch --> Error["Log and store empty answer"]
    Success --> Ready["Return commands and loading false"]
    Error --> Ready
```

## `useSlashCommandRegistry`

`useSlashCommandRegistry` loads the complete command catalog with an empty prefix:

```text
useSlashCommandRegistry(
  commandsUrl: string,
  options?: { enabled?: boolean },
): {
  commands: SlashCommandSummary[];
  loading: boolean;
  loaded: boolean;
}
```

The React Query key is `['chat-slash-commands', commandsUrl]`. Because the key contains the endpoint URL and the request contains no `source` parameter, the URL fully identifies the catalog. Consumers in one chat surface can therefore share a single request.

### Cache Policy

- `staleTime: Infinity` treats the registry as static for the session.
- `gcTime: Infinity` retains the cache while the application is running.
- `retry: false` settles a failed request immediately to the empty state.
- `enabled` gates the request. A chat surface can enable it only for the mode that displays slash commands.
- `commands` falls back to an empty array until data is available.
- `loaded` is `true` when the query is no longer loading, including when the query is disabled.

This policy supports remounting a drawer or switching chat modes without repeatedly fetching a registry that is expected to remain stable.

## `useWhatToAskCommand` And `whatToAskLabelOf`

`useWhatToAskCommand` is a focused view over the registry:

```text
useWhatToAskCommand(
  commandsUrl: string | undefined,
): SlashCommandSummary | null
```

It disables registry loading when no URL is available and searches the catalog for `WHAT_CAN_YOU_DO_COMMAND`. It returns `null` when the server does not advertise that command, so the caller can omit the related entry entirely.

`whatToAskLabelOf` preserves the command label supplied by the server and falls back to a slash-prefixed command identifier:

```text
whatToAskLabelOf(command: SlashCommandSummary): string
```

The fallback is equivalent to `/${command.id}`. This keeps display naming server-controlled while guaranteeing a usable label when the summary has no explicit label.

## Component Interaction

The autocomplete path and catalog path share the same transport contract but have different performance goals.

```mermaid
flowchart LR
    Input["User types slash prefix"] --> Interactive["useSlashCommands"]
    Interactive -->|"150 ms debounce"| SuggestionFetch["fetchSlashCommands with q"]
    SuggestionFetch --> Suggestions["Autocomplete suggestions"]
    ChatMode["Chat mode enabled"] --> RegistryHook["useSlashCommandRegistry"]
    RegistryHook -->|"Empty-prefix query"| RegistryFetch["fetchSlashCommands without q"]
    RegistryFetch --> Catalog["Session command registry"]
    Catalog --> Onboarding["Onboarding command list"]
    Catalog --> DisplayRef["Chat display lookup"]
    Catalog --> OptionalCommand["useWhatToAskCommand"]
```

The interactive hook intentionally does not use the registry cache because each prefix represents a different query. The registry hook is intended for consumers that need the complete command list and benefit from deduplication and long-lived caching.

## Operational Behavior

### Success Path

A successful response produces a `SlashCommandSummary[]`. The autocomplete hook exposes the result only when it corresponds to the current prefix. The registry hook exposes the result to all consumers sharing the same endpoint URL.

### Empty Or Disabled Path

An empty response, absent `commands` property, disabled registry query, or unavailable optional `what-can-you-do` command produces an empty or null value without blocking the chat experience.

### Error Path

| Condition | `fetchSlashCommands` | `useSlashCommands` | `useSlashCommandRegistry` |
| --- | --- | --- | --- |
| Non-success HTTP status | Empty list | Empty answer for the prefix | Empty cached result, no retry |
| Network or parsing error | Logs and returns empty list | Logs and answers prefix with empty list | Query settles with empty data |
| `AbortError` | Rethrows | Ignores expected cancellation | Controlled by React Query |
| Missing endpoint | Not valid for the required helper argument | Not valid for the required hook argument | `useWhatToAskCommand` disables when its URL is absent |

## Integration Guidance

When integrating this module into a chat surface:

1. Obtain the endpoint from the chat runtime rather than constructing a route locally.
2. Pass the same endpoint URL to registry consumers that should share a cache entry.
3. Use `useSlashCommands` for prefix-filtered autocomplete and preserve its `loading` state while the current prefix is unanswered.
4. Gate `useSlashCommandRegistry` with the active chat mode so inactive modes do not issue a request.
5. Treat an empty list as a supported neutral state, not as an endpoint failure that must be surfaced to the user.
6. Preserve abort behavior when wrapping `fetchSlashCommands` so obsolete prefix requests do not update current UI state.
7. Use `whatToAskLabelOf` instead of duplicating label fallback logic.

## Testing And Maintenance Considerations

Changes to this module should preserve the following invariants:

- Relative and absolute endpoint URLs continue to resolve correctly.
- Prefix requests use `q` only when the prefix is non-empty.
- No client-side `source` parameter is introduced.
- Aborted requests do not become successful empty results at the transport boundary.
- Non-abort failures always settle the autocomplete state rather than leaving it loading forever.
- Registry requests remain keyed by endpoint URL and do not retry automatically.
- The optional `what-can-you-do` entry remains absent when the server does not list it.
- Authentication continues through `embedAuthedFetch` rather than a host-specific `window.fetch` patch.

## Summary

Slash Commands Hooks provides a resilient command-discovery layer for OpenFrame chat. Its stateless fetch helper centralizes endpoint and authentication behavior, its debounced hook supports responsive prefix autocomplete, and its React Query registry supplies a deduplicated session catalog. Together, these pieces make slash-command UI opportunistic: it enhances chat when available and silently becomes empty chrome when the command service is unavailable.

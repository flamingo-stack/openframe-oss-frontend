# Slash Commands Hooks

The Slash Commands Hooks module provides the client-side data layer for slash-command discovery in OpenFrame chat. It retrieves the command registry from the host-provided commands endpoint, supports prefix-based autocomplete, shares the full registry through React Query, and derives the commands pinned beside the chat list.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in this repository's web application. The source file is [`use-slash-commands.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-slash-commands.ts).

## Purpose and Scope

Slash commands are server-resolved playbooks that a person can type in chat. This module intentionally keeps command discovery separate from chat transport and host-specific routing:

- The host supplies `commandsUrl`, normally from the chat runtime endpoint configuration.
- The client sends an optional query prefix as `q` and an optional page topic as `topic`.
- Authentication is delegated to `embedAuthedFetch`, which applies the same embedded authentication behavior used by other chat requests.
- Non-critical endpoint failures become an empty command list rather than a user-facing chat failure.
- Cancellation is preserved for aborted requests so React Query and the hook lifecycle can distinguish cancellation from a successful empty response.

The module contains four documented data contracts and four operational functions in the supplied source file. The source also exports `useSlashCommandRegistry` and `usePinnedCommands`, which build on the primary fetcher and are part of the module's runtime surface.

## Module Architecture

```mermaid
flowchart LR
    HostRuntime["Chat Runtime"] -->|"commandsUrl"| PrefixHook["useSlashCommands"]
    HostRuntime -->|"commandsUrl and active state"| RegistryHook["useSlashCommandRegistry"]
    PrefixHook -->|"prefix and optional topic"| Fetcher["fetchSlashCommands"]
    RegistryHook -->|"empty prefix"| Fetcher
    Fetcher -->|"authenticated GET"| Endpoint["Host Commands Endpoint"]
    Endpoint -->|"commands array"| Fetcher
    Fetcher --> PrefixHook
    Fetcher --> RegistryHook
    RegistryHook --> PinnedHook["usePinnedCommands"]
    RegistryHook --> CommandUI["Command Registry UI"]
    PrefixHook --> Autocomplete["Slash Autocomplete UI"]
    PinnedHook --> PinnedUI["Pinned Chat Chips"]
```

### Responsibilities

| Component | Responsibility |
| --- | --- |
| `fetchSlashCommands` | Resolve the endpoint URL, issue an authenticated GET, parse `commands`, and normalize ordinary failures to an empty array. |
| `useSlashCommands` | Debounce prefix searches by 150 milliseconds, cancel obsolete requests, and expose prefix-specific `commands` and `loading` state. |
| `useSlashCommandRegistry` | Fetch the complete registry with an empty prefix and share it through a persistent React Query cache entry. |
| `usePinnedCommands` | Filter registry entries marked `pinned`, require a playbook reference, and map them to chip-ready objects. |
| `PinnedCommand` | Describe a pinned chip with an identifier, display label, and playbook address. |
| `PinnedCommands` | Pair pinned commands with their loading state. |

## Data Contracts

### `PinnedCommand`

`PinnedCommand` is the presentation-oriented shape returned for server-pinned commands:

```typescript
interface PinnedCommand {
  id: string;
  label: string;
  playbook: string;
}
```

The `playbook` field is populated from the registry item's `ref`. The `label` uses the server label when present and falls back to `ref` when the label is absent.

### `PinnedCommands`

```typescript
interface PinnedCommands {
  commands: PinnedCommand[];
  loading: boolean;
}
```

The `loading` flag indicates that the registry is still being read. An empty `commands` array is therefore valid both before loading completes and when the server has no pinned commands.

### `SlashCommandSummary`

`SlashCommandSummary` is imported from the shared chat component types. The supplied implementation consumes these fields:

- `id`: stable command identity.
- `label`: optional display text.
- `ref`: playbook address used by pinned chips.
- `pinned`: server-controlled indication that the command belongs in the pinned list.

The complete type is intentionally owned by the shared component type module so autocomplete and chat-side consumers use the same representation.

## Request Flow

```mermaid
sequenceDiagram
    participant UI as "Chat UI"
    participant Hook as "Slash Hook"
    participant Fetch as "fetchSlashCommands"
    participant Auth as "embedAuthedFetch"
    participant Server as "Commands Endpoint"
    UI->>Hook: "Change slash prefix"
    Hook->>Hook: "Wait 150 milliseconds"
    Hook->>Fetch: "prefix, signal, commandsUrl"
    Fetch->>Fetch: "Resolve relative or absolute URL"
    Fetch->>Auth: "Authenticated GET with abort signal"
    Auth->>Server: "GET with q and optional topic"
    Server-->>Auth: "HTTP response"
    Auth-->>Fetch: "Response"
    Fetch-->>Hook: "SlashCommandSummary[]"
    Hook-->>UI: "commands and loading"
```

`fetchSlashCommands` creates a `URL` using `commandsUrl` and the browser origin as the base. This supports both relative endpoints, such as a host-local API route, and absolute endpoints, such as a hub URL. It adds `q` only when `prefix` is non-empty and adds `topic` only when a topic is provided. The client does not send a `source` parameter because source resolution is server-side.

The request is a bare GET. Passing an empty `headers` object avoids adding a default JSON content type to a request that has no body. The request receives the caller's `AbortSignal` so obsolete autocomplete requests can be stopped promptly.

## Prefix Autocomplete With `useSlashCommands`

`useSlashCommands` accepts a nullable prefix and a required commands URL:

```typescript
function useSlashCommands(
  prefix: string | null,
  commandsUrl: string,
): {
  commands: SlashCommandSummary[];
  loading: boolean;
}
```

Its behavior is state-driven:

1. A `null` prefix performs no request and returns the shared empty list with `loading` set to `false`.
2. A non-null prefix immediately reports `loading: true` until that exact prefix has an answer.
3. The request starts after a 150 millisecond debounce.
4. Changing the prefix marks the previous effect as cancelled, aborts its request, and clears the timer.
5. A response is committed only when it belongs to the current effect.
6. A failed non-abort request is answered with an empty list so the loading state cannot remain stuck.

The hook stores the prefix alongside its result. This prevents a result for an older prefix from being shown while the user is typing a newer prefix. It also avoids synchronous state writes during rendering: both the displayed commands and loading flag are derived from the current prefix and the last answered prefix.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Waiting: "prefix becomes non-null"
    Waiting --> Fetching: "150 millisecond timer expires"
    Waiting --> Waiting: "prefix changes, old timer cancelled"
    Fetching --> Answered: "successful response"
    Fetching --> Answered: "ordinary failure becomes empty list"
    Fetching --> Waiting: "prefix changes or component unmounts"
    Answered --> Waiting: "new prefix"
    Answered --> Idle: "prefix becomes null"
    Fetching --> [*]: "abort on unmount"
```

## Shared Registry With `useSlashCommandRegistry`

The registry hook is intended for UI that needs all commands, such as a command drawer or onboarding surface:

```typescript
function useSlashCommandRegistry(
  commandsUrl: string,
  options?: { enabled?: boolean },
): {
  commands: SlashCommandSummary[];
  loading: boolean;
  loaded: boolean;
}
```

It calls `fetchSlashCommands` with an empty prefix and uses the React Query key `['chat-slash-commands', commandsUrl]`. Because the URL fully determines the request and no source parameter is sent, consumers using the same URL share one cache entry.

The cache is configured as session-static:

- `staleTime: Infinity` prevents refetching after the initial result becomes available.
- `gcTime: Infinity` keeps the result available when a close-on-unmount drawer is reopened.
- `retry: false` settles a failed request immediately to the neutral empty registry.
- `enabled` prevents the request when the caller does not need live command data, such as an inactive chat surface.

`loaded` is defined as the inverse of `isLoading`. A disabled query is therefore considered loaded because it is not running; callers should use `loading` together with their own enabled state when they need to distinguish disabled from fetched.

## Pinned Commands

`usePinnedCommands` adapts the shared registry for the chat list:

```typescript
function usePinnedCommands(commandsUrl: string | undefined): PinnedCommands;
```

Its process is:

```mermaid
flowchart TD
    Start["Receive commandsUrl"] --> Enabled{{"URL provided?"}}
    Enabled -->|"No"| Disabled["Registry query disabled"]
    Enabled -->|"Yes"| Registry["Read shared command registry"]
    Disabled --> Filter["Filter registry entries"]
    Registry --> Filter
    Filter --> Pinned{{"pinned and ref present?"}}
    Pinned -->|"No"| Skip["Discard entry"]
    Pinned -->|"Yes"| Map["Map id, label fallback, and ref"]
    Skip --> Result["Return pinned commands and loading"]
    Map --> Result
```

Only entries with both `pinned` set and a truthy `ref` are returned. This protects the chip layer from commands that cannot identify a playbook. The returned `playbook` is the command reference, not a newly constructed route.

## Failure and Cancellation Semantics

The module treats command discovery as optional chat chrome rather than a prerequisite for chat:

- Any non-2xx response returns an empty array. This includes authentication, rate-limit, and chat-disabled responses.
- Network failures, malformed response bodies, and other non-abort exceptions are logged and return an empty array.
- An `AbortError` is rethrown by `fetchSlashCommands`. This preserves cancellation semantics for React Query and effect cleanup.
- `useSlashCommands` ignores expected aborts after dependency changes or unmounts.
- Unexpected hook-level failures are logged, and a failed prefix is still marked answered with an empty list.
- The autocomplete and pinned-command surfaces should therefore render no suggestions or chips instead of showing an error toast solely because command discovery failed.

## Integration Guidance

### Supplying the Endpoint

Always pass the commands endpoint from the host chat runtime. The hook does not invent a route or provide a default URL. This keeps the shared library independent of hub-internal paths and allows an embedder to proxy relative URLs.

### Choosing a Hook

Use `useSlashCommands` when the UI is driven by the text currently typed after `/` and should request only matching commands. Use `useSlashCommandRegistry` when a surface needs the complete list and benefits from cache sharing. Use `usePinnedCommands` when the surface needs only server-pinned playbook chips.

### Authentication

Do not replace the module's fetch path with an unwrapped browser fetch. `embedAuthedFetch` is responsible for embedded bearer-act-as credentials, refresh-capable authentication adapters, and cookie-auth fallback. Keeping that path intact makes slash-command requests consistent with chat streams, identity requests, and attachment calls.

### Rendering

Treat an empty list as a normal state. It can mean that the user has not typed a prefix, no command matches the prefix, the registry is disabled, the endpoint returned no commands, or an optional endpoint failed. Use `loading` when showing a transient loading affordance, but do not interpret an empty list alone as an error.

## Performance Characteristics

- Prefix requests are debounced by 150 milliseconds to avoid a network request for every keystroke.
- Abort controllers prevent obsolete requests from continuing after a prefix changes.
- The shared empty array provides stable identity for neutral states.
- Registry consumers deduplicate through one React Query cache entry per commands URL.
- Infinite stale and garbage-collection times avoid repeated registry requests during a session.
- Registry retries are disabled so optional command UI does not remain in a retry or spinner cycle.

## Operational Invariants

1. `commandsUrl` is supplied by the host and is the only cache identity for the command registry.
2. The client never sends a `source` query parameter.
3. A command result is committed only for the prefix that requested it.
4. Aborted requests are not converted into successful empty responses at the fetcher boundary.
5. Ordinary failures cannot break the surrounding chat experience.
6. Pinned chips require a server-pinned entry with a playbook reference.
7. The shared `SlashCommandSummary` contract remains the source of truth for autocomplete and runtime consumers.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library rather than this application repository:

- [`use-slash-commands.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-slash-commands.ts)

# Agent Identity

The Agent Identity module provides the shared identity lookup layer for AI-agent marks, names, accents, and surface tinting. It is implemented in the OpenFrame Frontend Core package and is consumed by host applications through React context and hooks.

The module keeps identity data centralized: callers provide an agent slug, rather than choosing a display name or color locally. Once the provider receives the server response, every mark or surface that uses the hooks observes the same identity data.

## Module Scope

Agent Identity contains three public hooks and the provider that supplies their data:

- `AgentIdentityProvider` loads or accepts the identity map and makes it available through React context.
- `useAgentIdentityIcon` resolves the complete identity record for one agent slug.
- `useAgentIdentityName` resolves the server-owned display name for one agent slug.
- `useAgentAccents` returns a lookup function for validated identity accent colors.
- `useAgentTint` converts an identity accent into CSS properties for an agent-owned surface.

The implementation is supplied by `@flamingo-stack/openframe-frontend-core`, consumed by this frontend at the pinned prerelease package version recorded in the repository ecosystem metadata.

## Source And Ownership

The implementation is in the OpenFrame OSS Library:

- [Agent Identity source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/agent-identity.tsx)

The library deliberately does not package agent pictures. Identity records are supplied by the host or read from the configured server endpoint.

## Architecture Overview

The provider is the single boundary between identity data and UI consumers. It supports two acquisition modes: a host-owned identity map, or a React Query-backed server read.

```mermaid
flowchart TD
    HostApp["Host Application"] --> Provider["AgentIdentityProvider"]
    Provider --> InputMode{{"Identity Input"}}
    InputMode -->|"icons prop"| LocalMap["Provide: Build Slug Map"]
    InputMode -->|"no icons prop"| ServerReader["ProvideFromServer"]
    ServerReader --> QueryHook["useAgentIdentities"]
    QueryHook --> Endpoint["Configured Identity Endpoint"]
    QueryHook --> LocalMap
    LocalMap --> Context["Agent Identity Context"]
    Context --> IconHook["useAgentIdentityIcon"]
    Context --> NameHook["useAgentIdentityName"]
    Context --> AccentHook["useAgentAccents"]
    AccentHook --> TintHook["useAgentTint"]
    IconHook --> Marks["Agent Marks and Icons"]
    NameHook --> Labels["Agent Labels"]
    AccentHook --> Surfaces["Accent-Aware UI"]
    TintHook --> Surfaces
```

## Provider Contract

### `AgentIdentityProvider`

`AgentIdentityProvider` accepts the following inputs:

| Input | Type | Default | Purpose |
|---|---|---|---|
| `icons` | `AgentIdentityIcons` | Not set | A host-supplied map of agent slugs to identity icons. When present, no identity request is made. |
| `endpoint` | `string` | `AGENT_IDENTITIES_API_PATH` | The GET endpoint used when `icons` is omitted. An embedder can provide its proxy path. |
| `enabled` | `boolean` | `true` | Controls whether the server-backed identity query may run. This is useful when request signing or session setup must complete first. |
| `children` | `ReactNode` | Required | The subtree that can resolve identities. |

The provider branches on `icons`:

1. If `icons` is supplied, it renders the local `Provide` implementation.
2. Otherwise, it renders `ProvideFromServer`, which calls `useAgentIdentities(endpoint, enabled)`.
3. `Provide` converts the input object into a `ReadonlyMap<string, AgentIdentityIcon>` keyed by slug.
4. The map is memoized against the input object, so consumers receive a stable context value until the identity input changes.

### Provider Placement

Mount the provider once near the application root so all components that render agent marks or names share the same identity source. A component that calls `useAgentIdentityIcon` with a non-empty slug outside a provider receives no identity and logs a development-only error. Production does not emit that missing-provider diagnostic.

```tsx
import { AgentIdentityProvider } from '@flamingo-stack/openframe-frontend-core';

export function AppShell({ children }: { children: React.ReactNode }) {
  return <AgentIdentityProvider>{children}</AgentIdentityProvider>;
}
```

For a host that already fetched identities, pass its map directly:

```tsx
<AgentIdentityProvider icons={serverIdentityIcons}>
  {children}
</AgentIdentityProvider>
```

For a host that must wait for authentication or request signing, hold the query until the session is ready:

```tsx
<AgentIdentityProvider enabled={sessionIsReady}>
  {children}
</AgentIdentityProvider>
```

## Public Hooks

### `useAgentIdentityIcon`

`useAgentIdentityIcon(slug)` returns the `AgentIdentityIcon` associated with the slug, or `undefined` when the slug is null, empty, or not currently known.

This is the base lookup. It is appropriate when a caller needs the complete identity record, including the server-owned name, icon information, and accent data. The hook intentionally does not manufacture a fallback identity record.

A missing identity is expected while the server response is pending or when the identity is not present in the response. Consumers should preserve their loading or empty state rather than choosing a local agent name or color.

### `useAgentIdentityName`

`useAgentIdentityName(slug)` returns the identity's `agentName`, such as a server-provided name, or `undefined` until that value is available.

This is the canonical way for a component to name an agent. Text should not be hard-coded beside an agent mark because doing so can diverge from the identity configured by the server.

### `useAgentAccents`

`useAgentAccents()` returns a function with the shape `(slug) => string | undefined`.

The lookup returns an accent only when the identity stores a string matching the module's hexadecimal color validation pattern. Invalid, absent, and unresolved colors become `undefined`. The caller can then use the platform's normal accent behavior.

The function is memoized with `useCallback` and changes when the identity context map changes. A lookup function, rather than one single color, supports views that render several agents at the same time.

### `useAgentTint`

`useAgentTint(slug)` resolves the slug's validated accent and passes it to `identityTint`. It returns either CSS properties or `undefined`.

When an accent exists, the generated properties include:

- A partially transparent accent `borderColor`.
- A subtle radial gradient anchored at the lower-right of the surface.
- A low-opacity linear wash over the surface.

When the slug is missing or has no valid accent, the hook returns `undefined`, leaving the component's existing surface styling unchanged.

## Identity Resolution Flow

```mermaid
sequenceDiagram
    participant App as Host Application
    participant Provider as AgentIdentityProvider
    participant Query as useAgentIdentities
    participant Server as Identity Endpoint
    participant Consumer as Agent UI Consumer

    App->>Provider: Mount with icons or endpoint
    alt Host supplied icons
        Provider->>Provider: Convert icons to a slug map
    else Server backed identities
        Provider->>Query: Request endpoint when enabled
        Query->>Server: GET identity records
        Server-->>Query: Identity map or failure
        Query-->>Provider: Data when available
        Provider->>Provider: Convert data to a slug map
    end
    Provider-->>Consumer: Context map
    Consumer->>Consumer: Resolve slug
    Consumer-->>Consumer: Render name, mark, accent, or tint
```

## Server-Backed Loading Behavior

When `icons` is omitted, `useAgentIdentities` owns the request behavior. The observable behavior is:

- The query is keyed by endpoint, so different proxy endpoints have separate cached identity results.
- The query is enabled by the provider's `enabled` value.
- Successful identity data is treated as indefinitely fresh and retained indefinitely by the query cache.
- Timed failures can be retried with increasing delays.
- Focus and reconnect events can trigger another read when the query state allows it.
- If `enabled` becomes false, an inactive request is canceled rather than continuing in the background.
- Credential-source changes can prompt an eligible refetch, which supports hosts whose request credentials become available after initial mounting.
- A failed read is logged with the endpoint. Until a usable response arrives, marks whose identities are not already held remain empty rather than displaying invented pictures.

This behavior allows the provider to mount before authentication is complete while avoiding a request that cannot yet be signed. Set `enabled` to `false` until the host is ready to authorize the request.

## Rendering Semantics

### Agent Glyphs And Pictures

The source defines shared rendering constants for agent marks:

- `AGENT_GLYPH_COLOR` is `var(--color-text-primary)`, providing a stable glyph color independent of the surrounding surface. An identity-specific color takes precedence where the identity supplies one.
- `AGENT_PICTURE_CLASS` is `rounded-full object-cover`, making the stored square picture render as a cropped, circular image in the consuming box.

The identity module does not render a mark by itself. It supplies the data and styling primitives used by mark components and other consumers.

### Names

Names come from the identity record's `agentName` field. A consumer should render a skeleton or other loading treatment while the hook returns `undefined`, and should handle an unknown slug without assuming that the slug is a human-readable name.

### Accents

Accent colors are constrained before they reach styling code. This prevents arbitrary values from being used as CSS colors and ensures that all agent-colored UI follows the same identity-owned source.

### Surface Tint

Tint is intentionally subtle. The generated border and gradients use transparent color mixing rather than replacing the component's complete background. The hook therefore composes with existing card, panel, and layout styles instead of requiring each consumer to duplicate gradient formulas.

## Component Interaction

```mermaid
flowchart LR
    IdentityRecord["Agent Identity Record"] --> IconLookup["useAgentIdentityIcon"]
    IconLookup --> MarkConsumer["Agent Mark Consumer"]
    IconLookup --> NameLookup["useAgentIdentityName"]
    NameLookup --> NameConsumer["Name Consumer"]
    IdentityRecord --> AccentLookup["useAgentAccents"]
    AccentLookup --> AccentConsumer["Accent Consumer"]
    AccentLookup --> TintBuilder["identityTint"]
    TintBuilder --> TintConsumer["Surface Consumer"]
    MarkConsumer --> SharedUI["Consistent Agent Presentation"]
    NameConsumer --> SharedUI
    AccentConsumer --> SharedUI
    TintConsumer --> SharedUI
```

## Usage Guidance

### Recommended Pattern

1. Mount one `AgentIdentityProvider` at the application boundary.
2. Use a host-supplied `icons` map when identities were already fetched as part of server rendering or application bootstrap.
3. Otherwise, configure `endpoint` and gate `enabled` on the host's authentication state.
4. Pass agent slugs to the hooks from domain data.
5. Treat `undefined` as loading or unknown state, depending on whether the identity request is still pending.
6. Use `useAgentIdentityName` for all visible agent naming.
7. Use `useAgentAccents` and `useAgentTint` instead of selecting agent colors in individual components.

### Avoid

- Mounting separate providers with conflicting maps around different parts of the same application.
- Hard-coding an agent's display name next to a mark.
- Assigning a color based on a component-specific agent switch.
- Treating a slug as a fallback display name.
- Calling the hooks before the host has mounted the provider.
- Enabling a server query before the host can authenticate or sign its request.

## State And Failure Matrix

| State | `useAgentIdentityIcon` | Name behavior | Accent and tint behavior |
|---|---|---|---|
| Provider not mounted | `undefined` and a development diagnostic for a non-empty slug | `undefined` | No accent or tint |
| Provider mounted, request pending | `undefined` for unresolved slugs | Show loading treatment | No accent or tint |
| Identity found with valid accent | Identity record | Use `agentName` | Hex accent and generated tint are available |
| Identity found without accent | Identity record | Use `agentName` | No identity accent or tint |
| Unknown slug after load | `undefined` | Keep an explicit empty or unknown state | No accent or tint |
| Request fails | Unresolved identities remain `undefined` | Keep loading or unavailable state according to the consumer | No identity styling for unresolved records |

## Testing And Maintenance Considerations

Tests and consumers should verify the contract at the provider boundary rather than duplicate implementation details. Useful cases include:

- A supplied `icons` map is available without a network request.
- The default server-backed path is used when `icons` is omitted.
- `enabled: false` prevents an identity request.
- A known slug resolves its complete identity and name.
- A null, undefined, or unknown slug does not throw.
- Invalid accent strings are ignored.
- A valid accent produces border and background CSS properties.
- A missing provider is diagnosed only outside production.
- Identity data changes propagate to all consumers using the same provider.

When changing identity fields or endpoint behavior, update the provider and server-query contract together. The provider is intentionally the stable integration point, while fetch retries, cache policy, and credential handling remain encapsulated in `useAgentIdentities`.

## Operational Summary

Agent Identity is a presentation contract, not an identity store. The server or host application owns agent records; the module provides a consistent, reactive way to distribute those records to UI. Its main guarantees are centralized lookup, server-owned naming, validated accent colors, composable surface tinting, and an empty-but-safe rendering state while data is unavailable.

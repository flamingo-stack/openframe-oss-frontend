# Agent Identity

The Agent Identity module provides a single source of truth for the visual identity of AI agents. It resolves an agent's icon and accent color by slug, exposes that information through React hooks, and supplies optional surface tinting for agent-owned UI. The module is implemented by the `@flamingo-stack/openframe-frontend-core` library and is consumed by host applications such as `apps/web`.

The module deliberately keeps identity data separate from individual render sites. A host mounts one provider near the application root, and agent marks rendered anywhere below it can use the same server-backed identity record.

## Module Scope

The module contains three public hooks and one provider implementation:

| API | Role |
| --- | --- |
| `AgentIdentityProvider` | Supplies identities from host-provided data or an HTTP endpoint. |
| `useAgentIdentityIcon` | Looks up the icon record for one agent slug. |
| `useAgentAccents` | Returns a slug-based lookup function for validated hexadecimal accent colors. |
| `useAgentTint` | Converts an agent accent into CSS properties for a surface. |

The source implementation is [`agent-identity.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/agent-identity.tsx) in the OpenFrame OSS Library.

## Architectural Role

Agent Identity is a presentation-layer module. It does not create agent records, select an agent, or perform authorization itself. Instead, it coordinates identity acquisition and presentation:

1. A host supplies an identity map or enables the server query.
2. The provider normalizes the map into a slug-indexed `Map`.
3. Descendant components resolve an icon or accent by slug.
4. Agent marks use the resolved icon, while agent-owned surfaces use the resolved tint.
5. Missing or unavailable identities remain visually empty rather than falling back to a guessed or bundled image.

```mermaid
flowchart LR
    Host["Host Application"] --> Provider["Agent Identity Provider"]
    Provider --> Source["Provided Identity Map"]
    Provider --> Query["useAgentIdentities Query"]
    Query --> Endpoint["Identity HTTP Endpoint"]
    Provider --> Context["Slug Indexed React Context"]
    Context --> IconHook["useAgentIdentityIcon"]
    Context --> AccentHook["useAgentAccents"]
    IconHook --> Mark["Agent Mark or Avatar"]
    AccentHook --> TintHook["useAgentTint"]
    TintHook --> Surface["Agent Owned Surface"]
```

## Provider And Context

### `AgentIdentityProvider`

`AgentIdentityProvider` supports two identity-loading modes:

- **Host-provided mode:** pass `icons` as an `AgentIdentityIcons` object. No request is made.
- **Server-backed mode:** omit `icons`. The provider calls `useAgentIdentities` with `endpoint` and `enabled`.

The default endpoint is `AGENT_IDENTITIES_API_PATH`. Embedded hosts can provide a proxy endpoint, while authenticated hosts can hold the query until their session or signing credentials are ready by setting `enabled` to `false`.

The provider converts the object into a `Map<string, AgentIdentityIcon>` with `useMemo`. Falsy icon entries are skipped. This gives descendant hooks stable, direct lookup semantics and ensures that identity changes propagate to all marks without changing individual call sites.

```typescript
<AgentIdentityProvider endpoint="/api/agent-identities" enabled={sessionReady}>
  <Application />
</AgentIdentityProvider>
```

The provider should be mounted once above every component that renders agent marks. If a slug is requested without a provider, `useAgentIdentityIcon` returns `undefined` and logs a development-only console error. Production does not emit that missing-provider diagnostic.

### Context Semantics

The internal context has one of two states:

- A read-only slug map when a provider is mounted.
- `null` when no provider is present.

An empty map and a missing provider are intentionally different internally. An empty map represents a valid provider with no known identities; `null` indicates a host integration mistake.

## Server-Backed Identity Loading

When the provider is not given `icons`, `useAgentIdentities` performs the data-loading work through the host's React Query client.

```mermaid
sequenceDiagram
    participant App as Host Application
    participant Provider as Identity Provider
    participant Query as React Query
    participant API as Identity Endpoint
    App->>Provider: Mount with endpoint and enabled state
    Provider->>Query: Subscribe to endpoint key
    Query->>API: Fetch identities when enabled
    API-->>Query: Identity map or failure
    Query-->>Provider: Cached identity data
    Provider-->>App: Publish slug indexed map
    App->>Provider: Request icon or accent by slug
```

The query behavior is designed for identity data that changes infrequently:

- Results use an infinite stale time and cache time, so identities already held are not repeatedly requested.
- Retry is limited to timed failures, with exponential retry delays.
- Refetching on reconnect or window focus is allowed when the failure can be retried.
- Credential-source changes can trigger a refetch, which is important for embedded or authenticated hosts.
- Disabling the query cancels an inactive in-flight request rather than leaving background work running.
- A failed request is reported to the console, and marks whose identity is not cached remain empty.

The hook's query key includes the endpoint. Switching proxy endpoints therefore creates a distinct cache entry and avoids mixing identities from different hosts.

## Icon Resolution

### `useAgentIdentityIcon`

`useAgentIdentityIcon(slug)` returns the `AgentIdentityIcon` associated with the supplied slug, or `undefined` when:

- The slug is `null` or `undefined`.
- The provider has no matching identity.
- The provider is still waiting for the server response.
- The identity request failed.

The hook does not synthesize an avatar, use a local default picture, or derive an icon from the slug. This preserves the rule that an agent's visual mark is the identity stored by the product.

The library defines two presentation constants alongside the provider:

- `AGENT_GLYPH_COLOR` uses the theme's primary text color when an identity does not define a glyph color.
- `AGENT_PICTURE_CLASS` crops a square identity picture into a circular, cover-sized image at render time.

The image shape is therefore a responsibility of the page component, not of the stored asset.

## Accent Resolution

### `useAgentAccents`

`useAgentAccents()` returns a function rather than one color value:

```typescript
const accentFor = useAgentAccents();
const accent = accentFor(agentSlug);
```

This lookup form supports views containing several agents, such as tabs, rows, or grouped conversation items. It reads the identity's `accent` field and accepts it only when it is a string matching the shared `HEX_PATTERN`. Invalid, absent, or non-string values produce `undefined`.

When no accent is defined, callers are expected to use the surrounding product or platform accent. The module does not choose a color per agent in the calling component.

## Surface Tinting

### `useAgentTint`

`useAgentTint(slug)` combines accent lookup with the shared `identityTint` utility. It returns `undefined` when there is no slug, no matching identity, or no valid accent.

For a valid accent, `identityTint` returns CSS properties containing:

- A translucent border color using a 30 percent color mix.
- A radial gradient near the lower-right corner using a 4 percent color mix.
- A subtle linear wash using a 2 percent color mix.

```mermaid
flowchart TD
    Start["Agent Slug"] --> Lookup["Read Identity Accent"]
    Lookup --> Valid{"Valid Hex Color?"}
    Valid -->|"No"| None["No Surface Tint"]
    Valid -->|"Yes"| Mix["Build CSS Color Mix Values"]
    Mix --> Border["Border Color"]
    Mix --> Gradients["Radial And Linear Background"]
    Border --> Style["CSS Properties"]
    Gradients --> Style
```

The tint is intentionally a surface treatment. It must not be used to recolor the agent glyph or picture, because marks should remain consistent wherever they appear.

## Component Interaction

The module is commonly paired with the library's agent-mark and avatar components. Those components handle the physical mark frame and loading presentation, while Agent Identity supplies the identity record used by the mark.

```mermaid
flowchart TD
    Root["Application Root"] --> Provider["Agent Identity Provider"]
    Provider --> Page["Agent Surface or Conversation Page"]
    Page --> Avatar["Agent Avatar"]
    Avatar --> Mark["Agent Mark"]
    Mark --> Icon["Identity Icon Lookup"]
    Page --> Accent["Accent Lookup"]
    Accent --> Surface["Identity Tint"]
    QueryState["Loading Or Failed Query"] --> Empty["Empty Identity Box"]
    Empty --> Mark
```

An avatar may independently display a skeleton while its page or record is loading. That loading state is distinct from the identity provider's unresolved state: the avatar component owns skeleton presentation, while Agent Identity owns whether an identity record is available.

## Lifecycle And Failure States

```mermaid
stateDiagram-v2
    [*] --> ProviderMissing
    ProviderMissing --> ProviderMounted: Mount provider
    ProviderMounted --> WaitingForSession: enabled is false
    ProviderMounted --> Fetching: enabled is true and no host map
    ProviderMounted --> Ready: host map supplied
    WaitingForSession --> Fetching: enabled becomes true
    Fetching --> Ready: identities received
    Fetching --> Retrying: timed failure
    Retrying --> Fetching: retry or credential change
    Fetching --> Failed: final or non retryable failure
    Failed --> Fetching: allowed refetch event
    Ready --> Ready: cached identity lookup
    Ready --> [*]: Provider unmounts
```

Expected behavior by state:

| State | Icon lookup | Accent lookup | User-visible behavior |
| --- | --- | --- | --- |
| Provider missing | `undefined` | `undefined` | Development diagnostic; host must mount the provider. |
| Disabled before authentication | `undefined` until data exists | `undefined` until data exists | No request is sent; marks keep their empty box. |
| Request in flight | Cached value or `undefined` | Cached value or `undefined` | Existing identities remain usable; unknown identities remain empty. |
| Ready | Matching icon or `undefined` | Valid hex accent or `undefined` | Marks and surfaces use the stored identity. |
| Failed request | Cached value or `undefined` | Cached value or `undefined` | Error is logged; retry behavior is controlled by the query hook. |

## Integration Guidance

### Mount The Provider At The Root

Mount the provider above all routes, layouts, and shared components that can render an agent mark. Do not mount a separate provider for each row or card, because doing so fragments caching and makes identity updates harder to propagate.

### Gate Authenticated Requests

For an endpoint requiring session credentials, set `enabled` only after the host has established the session. For a public endpoint or a proxy that signs requests independently, the default `enabled` value is appropriate.

### Prefer Slugs Over Colors

Pass the agent slug to `useAgentAccents` or `useAgentTint`. Do not store a component-specific color map or pass a manually selected color as a substitute for the identity record.

### Preserve Empty-State Semantics

An unresolved identity is not evidence that the agent has no picture. It may mean the request is pending, disabled, failed, or the slug is unknown. Consumers should preserve the allocated mark box and avoid inventing a fallback picture.

## Dependency And Ownership Boundaries

The module depends on the following library capabilities:

- `useAgentIdentities` owns HTTP retrieval, React Query caching, retry timing, and credential-triggered refetching.
- `identityTint` owns the CSS representation of an identity surface tint.
- `HEX_PATTERN` owns the shared validation rule for hexadecimal colors.
- Agent mark and avatar components consume the resolved icon and own mark layout and loading visuals.

The application remains responsible for supplying the endpoint, authentication readiness, and any server-provided identity map. The module does not publish agent identity data or mutate identity records.

## Package Context

The host consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. In this repository's dependency graph, the frontend core package is pinned to the package preview URL ending in version `0.0.977`. The module runs in the host application; its source of truth and implementation are maintained in the library repository.

## Testing Considerations

Tests for integrations using Agent Identity should cover:

- A provider with a host-supplied identity map.
- A provider using an endpoint and an enabled state.
- Disabled requests before authentication is ready.
- Unknown slugs and identities without accents.
- Invalid accent strings that do not match `HEX_PATTERN`.
- Provider absence in development, including the diagnostic behavior.
- Query failures and retry or refetch transitions.
- Stable rendering of the empty mark box while identity data is unavailable.
- Application of border and gradient CSS properties for a valid accent.

No local test module or child documentation file was provided for Agent Identity, so this document does not create unverified internal links.

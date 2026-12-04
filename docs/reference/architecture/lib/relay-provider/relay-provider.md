# Relay Provider

The Relay Provider module supplies the application-wide Relay context. It resolves the Relay environment once for the mounted provider and passes that environment to React Relay's provider, allowing descendant components to execute GraphQL operations through the same environment.

The module is intentionally small: environment construction, networking, caching, record storage, and data-ID resolution remain in the Relay environment implementation. The provider is responsible only for React integration and lifecycle-safe access to that environment.

## Purpose And Responsibilities

The Relay Provider module has four responsibilities:

- Accept application descendants through the `children` prop.
- Resolve the Relay environment with `getRelayEnvironment()`.
- Memoize the resolved environment for the provider's lifetime.
- Expose the environment through React Relay's `RelayEnvironmentProvider`.

It does not define GraphQL queries, perform data fetching directly, manage authentication, or create a separate environment for each descendant component.

## Module Structure

The module consists of one public component contract and one provider component:

| Component | Role |
| --- | --- |
| `RelayProviderProps` | Internal TypeScript props contract containing the React `children` node. |
| `RelayProvider` | Client-side React component that bridges the application to React Relay. |

The component is implemented in [`apps/web/src/lib/relay/provider.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/relay/provider.tsx). Its environment dependency is `getRelayEnvironment` from the neighboring `environment` implementation.

## Architecture Overview

The provider sits between the application tree and Relay's environment. The environment supplies network and store behavior; React Relay supplies context propagation to descendants.

```mermaid
flowchart TD
    AppRoot["Application Root"] --> RelayProvider["Relay Provider"]
    RelayProvider --> ReactRelay["React Relay Environment Provider"]
    ReactRelay --> Descendants["Relay-Aware Descendants"]
    RelayProvider --> GetEnvironment["getRelayEnvironment()"]
    GetEnvironment --> Environment["Relay Environment"]
    Environment --> Network["Relay Network"]
    Environment --> Store["Relay Store"]
    Environment --> DataId["Data-ID Resolver"]
    ReactRelay -.->|"Provides environment context"| Descendants
```

### Boundary Of Responsibility

The boundary is deliberately narrow:

1. The application mounts `RelayProvider` around the part of the tree that uses Relay.
2. `RelayProvider` obtains an environment from `getRelayEnvironment()`.
3. React Relay receives that environment through `RelayEnvironmentProvider`.
4. Descendant components consume the context using React Relay APIs.
5. Relay operations use the configured network, store, and data-ID behavior of the environment.

The provider does not alter the environment after creation and does not expose additional application-specific context.

## Component Contract

### `RelayProviderProps`

`RelayProviderProps` is an interface with one field:

| Property | Type | Meaning |
| --- | --- | --- |
| `children` | `ReactNode` | The subtree that should receive the Relay environment context. |

The interface is used by the provider component and is not exported from the module.

### `RelayProvider`

`RelayProvider` accepts `RelayProviderProps` and returns React Relay's environment provider around `children`.

Its implementation uses a client component boundary and memoizes the environment with an empty dependency list. Consequently, the environment lookup occurs for the provider instance rather than being repeated on every render.

```tsx
<RelayProvider>
  <ApplicationRoutes />
</RelayProvider>
```

The example shows the intended composition pattern: place Relay-dependent routes and components below the provider. The exact application mount point is determined by the surrounding application structure.

## Initialization And Lifecycle

The module is marked with `'use client'`, so it is intended to participate in the client-side React tree. The environment is resolved inside `useMemo` with no dependencies:

```tsx
const environment = useMemo(() => getRelayEnvironment(), []);
```

This gives the provider a stable environment reference during its mounted lifetime. A stable reference matters because changing the environment would replace the context value consumed by Relay-aware descendants and could discard the expected continuity of their Relay operations and store access.

The behavior can be summarized as follows:

```mermaid
sequenceDiagram
    participant App as Application
    participant Provider as Relay Provider
    participant Factory as Environment Factory
    participant Relay as React Relay
    participant Child as Relay-Aware Child
    App->>Provider: Mount with children
    Provider->>Factory: Resolve environment once
    Factory-->>Provider: Return environment
    Provider->>Relay: Provide environment and children
    Relay-->>Child: Expose Relay context
    Child->>Relay: Execute Relay operation
    Relay->>Factory: Use configured environment services
```

### Server And Client Environment Selection

The provider delegates server-versus-client selection to `getRelayEnvironment()` rather than implementing that distinction itself. The inspected environment implementation has two relevant paths:

- On the server, it constructs an environment for the current server execution.
- In the browser, it lazily initializes and then reuses a module-level client environment.

The browser environment is configured with a Relay store that includes a release buffer and query-cache expiration policy. Both paths configure a Relay network and data-ID resolver. These details belong to the environment module, while `RelayProvider` simply supplies the returned environment to React Relay.

## Data And Control Flow

The following flow separates the provider's control flow from Relay's later operation flow:

```mermaid
flowchart LR
    Mount["Provider Mount"] --> Memo["Memoized Environment Lookup"]
    Memo --> Context["Relay Context"]
    Context --> QueryComponent["Query Component"]
    QueryComponent --> Operation["Relay Operation"]
    Operation --> Network["Configured Network"]
    Network --> Response["GraphQL Response"]
    Response --> Store["Relay Store"]
    Store --> QueryComponent
```

The provider's direct work ends at context creation. Requests and response normalization happen through the environment after a descendant initiates a Relay operation.

## Dependency Relationships

The Relay Provider depends on three integration layers:

| Dependency | Contribution |
| --- | --- |
| React | Supplies `ReactNode` and `useMemo`, and defines the component lifecycle. |
| React Relay | Supplies the environment context provider used to make Relay available to descendants. |
| Local Relay environment | Supplies the application-configured `Environment` instance through `getRelayEnvironment()`. |

The module has no direct dependency on a particular query, route, feature, or data model. This keeps it reusable as the context boundary for the application tree.

```mermaid
flowchart TD
    React["React Runtime"] --> ProviderImplementation["Relay Provider Implementation"]
    ReactRelay["React Relay"] --> ProviderImplementation
    LocalEnvironment["Local Relay Environment"] --> ProviderImplementation
    ProviderImplementation --> ApplicationTree["Application Tree"]
```

## Runtime Behavior

### Provider Mount

When the provider mounts, it calls `getRelayEnvironment()` through `useMemo`, then passes the resulting environment to React Relay. The children are rendered inside the React Relay provider.

### Provider Re-Render

On later renders of the same mounted provider instance, the empty dependency list keeps the memoized environment reference. The provider therefore does not intentionally recreate the environment in response to ordinary child or parent re-renders.

### Provider Unmount And Remount

The memoization scope is the provider instance. If the provider is unmounted and later mounted as a new instance, its initialization logic runs again. Whether the browser receives the same underlying environment depends on the local environment implementation, which reuses its module-level client environment after initialization.

### Descendant Access

Descendants below the provider can use React Relay APIs that expect an environment context. Descendants outside the provider's subtree do not receive this context from this module.

## Error And Edge Considerations

The provider contains no explicit error boundary, fallback UI, retry policy, or logging. Errors during environment creation or Relay operation handling are therefore governed by the surrounding application and the environment's own implementation.

The module also does not validate `children` at runtime. TypeScript describes the expected contract as `ReactNode`, while React determines how the supplied node is rendered.

## Testing Considerations

Tests for this module should focus on the integration contract rather than Relay query semantics:

- Verify that the supplied children render within React Relay's provider.
- Verify that environment resolution is not repeated on ordinary re-renders of one provider instance.
- Verify that the environment passed to React Relay is the one returned by `getRelayEnvironment()`.
- Verify that the client component boundary is compatible with the application's rendering setup.

Network behavior, store normalization, data-ID resolution, query caching, and server/client environment construction should be tested with the environment implementation and its associated Relay integration tests rather than duplicated in provider tests.

## Maintenance Guidance

When changing this module:

1. Preserve a stable environment reference unless replacing the Relay context is intentional.
2. Keep environment construction in the environment module instead of adding network or store setup here.
3. Keep the provider boundary around every subtree that requires Relay context.
4. Consider server rendering and browser initialization separately when changing provider placement.
5. Update integration tests if the provider's context boundary or initialization behavior changes.

## Summary

Relay Provider is the React integration boundary for the application's Relay environment. It resolves the configured environment once per provider instance, passes it to React Relay, and renders the supplied application subtree inside that context. The design keeps lifecycle and context concerns in the provider while leaving networking, caching, storage, and server/client environment policy to the dedicated environment implementation.

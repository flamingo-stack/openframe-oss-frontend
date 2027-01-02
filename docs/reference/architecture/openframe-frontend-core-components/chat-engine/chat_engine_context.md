# Chat Engine Context

The Chat Engine Context module provides a React context boundary for sharing one `UnifiedChatState` instance across related chat surfaces. It belongs to the Chat Engine area of the OpenFrame frontend core library and is consumed by applications through the pinned `@flamingo-stack/openframe-frontend-core` package.

The module is intentionally small: the host owns creation of the chat engine, `ChatEngineProvider` publishes that engine to descendants, and `useChatEngineContext` retrieves it. A consumer that is not inside a provider receives `null`, allowing a chat panel to fall back to creating or using its own engine according to the surrounding application design.

## Module Scope

Chat Engine Context does not create a chat engine, connect to a transport, load history, or render a chat surface. Its responsibility is dependency injection through React context.

| Concern | Responsibility | Owner |
| --- | --- | --- |
| Engine creation | Produce a `UnifiedChatState` value | The host or chat-engine orchestration layer |
| Engine sharing | Make the value available to descendants | `ChatEngineProvider` |
| Engine lookup | Read the nearest provider value | `useChatEngineContext` |
| Chat behavior | Send messages, load history, and manage live state | The supplied `UnifiedChatState` implementation |
| Presentation | Draw a panel or embeddable chat surface | Downstream chat components |

## Architecture Overview

The host creates the engine once for the session and places the provider above every chat surface that should share that session. React resolves the nearest provider for each consumer, so all descendants under the same boundary observe the same engine reference.

```mermaid
flowchart TD
    Host["Chat Host"] --> Engine["UnifiedChatState"]
    Engine --> Provider["ChatEngineProvider"]
    Provider --> SurfaceA["Chat Surface A"]
    Provider --> SurfaceB["Chat Surface B"]
    Provider --> SurfaceC["Chat Surface C"]
    SurfaceA --> Hook["useChatEngineContext"]
    SurfaceB --> Hook
    SurfaceC --> Hook
    Hook --> Provider
```

The provider is supplied by the `@flamingo-stack/openframe-frontend-core` artifact. The application repository uses that library rather than defining a second local context for the same engine boundary.

## Components

### `ChatEngineProvider`

`ChatEngineProvider` is a function component that accepts `ChatEngineProviderProps` and renders a React context provider. It places the supplied `engine` value into the context and renders the optional `children` below it.

The provider performs no transformation. The value exposed to descendants is the exact `UnifiedChatState` object supplied by the host. This preserves the state object's identity and keeps engine ownership outside the context module.

### `ChatEngineProviderProps`

`ChatEngineProviderProps` defines the provider boundary:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `engine` | `UnifiedChatState` | Yes | The state object returned by the host's chat-engine setup |
| `children` | `ReactNode` | No | Descendant chat surfaces that may consume the engine |

The `engine` property is required because a provider without a state object cannot fulfill its purpose. `children` is optional to match React's standard provider composition patterns.

### `useChatEngineContext`

`useChatEngineContext` reads the current `ChatEngineContext` value with React's `useContext` hook. Its return type is `UnifiedChatState | null`.

The `null` result is meaningful. It indicates that no `ChatEngineProvider` is present in the current ancestry. Consumers can use this distinction to choose between a shared host-provided engine and a local or standalone mode.

## Context Lifecycle

The module does not own the lifecycle of the engine. The host controls when the engine is created, replaced, and unmounted. The context lifecycle is therefore a projection of the host lifecycle:

1. The host creates or obtains a `UnifiedChatState` value.
2. The host renders `ChatEngineProvider` with that value.
3. Descendant surfaces call `useChatEngineContext`.
4. Each descendant receives the nearest provider's engine, or `null` when no provider exists.
5. When the provider unmounts, descendants outside another provider no longer receive the shared value.

```mermaid
stateDiagram-v2
    [*] --> NoProvider
    NoProvider --> SharedEngine: Provider mounts
    SharedEngine --> SharedEngine: Descendants read context
    SharedEngine --> ReplacedEngine: Host supplies a new engine
    ReplacedEngine --> SharedEngine: Provider renders replacement
    SharedEngine --> NoProvider: Provider unmounts
    NoProvider --> [*]
```

## Data Flow

The data flow is one-way from the host into the provider and from the provider into descendant consumers. The context hook does not mutate the engine or send messages by itself.

```mermaid
flowchart LR
    Create["Host Creates Engine"] --> Supply["Supply engine Prop"]
    Supply --> Publish["Publish Context Value"]
    Publish --> Read["Consumer Calls Hook"]
    Read --> State["Consumer Receives UnifiedChatState"]
    State --> Render["Consumer Renders or Delegates Chat Work"]
```

A consumer may receive `null` instead of `UnifiedChatState` when the lookup occurs outside the provider boundary:

```mermaid
flowchart TD
    Consumer["Consumer Calls useChatEngineContext"] --> Lookup["React Context Lookup"]
    Lookup --> Decision{{"Provider Found?"}}
    Decision -->|"Yes"| Shared["Return UnifiedChatState"]
    Decision -->|"No"| Missing["Return null"]
```

## Shared Session Model

The module supports a host-level shared-session model. In that model, multiple surfaces such as a dock, sidebar history, phone chat list, or approval surface can be descendants of one provider. They can therefore coordinate through one engine rather than creating independent engine instances.

The important boundary is between engine-owned behavior and host-owned behavior:

- The engine configuration owns chat mechanics such as transport, history, and the link used to copy or share a chat.
- The host owns surrounding UI reactions, such as opening a sheet or following a newly created dialog.
- The context module only makes the engine available to the surfaces that need it.

```mermaid
flowchart TD
    Session["Host Session"] --> Provider["ChatEngineProvider"]
    Provider --> Dock["Dock Surface"]
    Provider --> Sidebar["History Sidebar"]
    Provider --> Phone["Phone Chat List"]
    Provider --> Approval["Approval Surface"]
    Dock --> EngineWork["Shared Engine Behavior"]
    Sidebar --> EngineWork
    Phone --> EngineWork
    Approval --> EngineWork
    Session --> HostEffects["Host UI Effects"]
```

This arrangement avoids parallel lists, live tails, or threads when those surfaces are intended to represent one session. Whether a particular surface participates in the boundary is determined by its placement in the React tree.

## Component Interaction

The interaction sequence below describes a consumer reading a host-provided engine. There is no network operation in this module's implementation; any transport or history activity occurs in the supplied state and the components that use it.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Provider as ChatEngineProvider
    participant Surface as Chat Surface
    participant Context as React Context
    Host->>Provider: Pass UnifiedChatState as engine
    Provider->>Context: Store engine as provider value
    Host->>Surface: Render surface below provider
    Surface->>Context: Call useChatEngineContext
    Context-->>Surface: Return UnifiedChatState
    Surface->>Surface: Use shared state for chat behavior
```

## Usage Pattern

The host should create the engine outside this module and pass the result to the provider. The following example shows the intended composition without prescribing how the engine itself is configured.

```tsx
import { ChatEngineProvider } from '@flamingo-stack/openframe-frontend-core';

function ChatHost() {
  const engine = useChatEngine();

  return (
    <ChatEngineProvider engine={engine}>
      <ChatSurface />
    </ChatEngineProvider>
  );
}
```

A descendant can opt into the shared engine and explicitly handle standalone mode:

```tsx
import { useChatEngineContext } from '@flamingo-stack/openframe-frontend-core';

function ChatSurface() {
  const sharedEngine = useChatEngineContext();

  if (sharedEngine === null) {
    return <StandaloneChatSurface />;
  }

  return <SharedChatSurface engine={sharedEngine} />;
}
```

The example uses placeholder host and surface components to show the boundary only. The context module does not export `useChatEngine`, `ChatSurface`, `StandaloneChatSurface`, or `SharedChatSurface`; those belong to the application or other chat-engine modules.

## Nesting And Resolution

React returns the value from the nearest `ChatEngineProvider`. Nested providers can intentionally create a narrower scope, but doing so means descendants under the inner provider no longer read the outer engine.

```mermaid
flowchart TD
    Outer["Outer ChatEngineProvider"] --> OuterSurface["Outer Surface Reads Outer Engine"]
    Outer --> Inner["Inner ChatEngineProvider"]
    Inner --> InnerSurface["Inner Surface Reads Inner Engine"]
```

For a single shared session, keep the relevant surfaces under one provider and avoid accidental nested providers. If separate sessions are required, separate provider boundaries make that isolation explicit.

## Operational Guidance

### Preserve Engine Ownership

Create and configure the engine in the host or orchestration layer. Pass the resulting `UnifiedChatState` through the provider rather than reconstructing it in `ChatEngineProvider`.

### Treat `null` As A Supported Mode

Consumers should check for `null` unless their placement guarantees that a provider is always present. The return type intentionally communicates that the context is optional.

### Place The Boundary Above All Shared Surfaces

The provider must wrap every surface that should share the engine. A surface rendered outside the boundary cannot access the host-provided value and will receive `null`.

### Avoid Duplicate Session Engines

When surfaces represent one session, use one provider and one engine instance. Multiple independently created engines can produce divergent state, history, or live updates.

### Keep Host Effects Outside The Context

Opening panels, following newly created dialogs, or coordinating navigation are host concerns. Keep those effects in the host and pass only the engine state through this context.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| `useChatEngineContext` returns `null` | The consumer is outside the provider boundary | Inspect the rendered React tree and move the provider above the consumer |
| Two surfaces show different chat state | They use different providers or engine instances | Confirm that both surfaces descend from the same provider |
| A surface cannot react to host UI changes | The engine context is being used for host effects it does not own | Keep the effect in the host and expose an appropriate callback or host integration |
| State changes unexpectedly after a provider update | The host supplied a replacement engine object | Review host engine lifecycle and provider props |

## Testing Considerations

Tests for consumers should cover both supported context states:

1. Render the consumer beneath `ChatEngineProvider` and verify that it receives the supplied engine object.
2. Render the consumer without a provider and verify that it handles `null` without attempting to use engine state.
3. When testing multiple surfaces, provide one engine instance and verify that each surface reads that same instance.
4. If nested providers are intentional, verify that inner consumers read the inner value and outer consumers retain the outer value.

The provider itself is a thin pass-through component, so its most valuable tests validate composition and identity rather than chat transport behavior.

## API Summary

| Export | Kind | Signature | Purpose |
| --- | --- | --- | --- |
| `ChatEngineProvider` | Function component | `(props: ChatEngineProviderProps) => JSX.Element` | Publishes a host-owned engine to descendants |
| `ChatEngineProviderProps` | Interface | `{ engine: UnifiedChatState; children?: ReactNode }` | Describes provider inputs |
| `useChatEngineContext` | Hook | `() => UnifiedChatState \| null` | Reads the nearest host-provided engine |

## Source And Dependency

The implementation is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The repository consumes the package at the pinned preview version recorded in the repository ecosystem metadata.

- [Chat Engine Context source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/chat-engine-context.tsx)

The module imports React's `createContext`, `useContext`, and `ReactNode`, plus the `UnifiedChatState` type from the library's chat types. It has no direct transport, persistence, network, or rendering dependencies beyond React context composition.

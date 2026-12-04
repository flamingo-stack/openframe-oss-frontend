# Unified Chat Hooks

The Unified Chat Hooks module is the single state-plumbing entry point for the unified chat surface. It presents one `UnifiedChatState` to consumers while selecting between Guide and Mingo conversation transports. The hook always invokes both underlying React hooks to preserve hook ordering, but activates network work for only the selected and configured mode.

The implementation is provided by the OpenFrame Frontend Core library consumed by this application. The source of truth is [`use-unified-chat.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-unified-chat.ts).

## At a Glance

| Concern | Behavior |
| --- | --- |
| Public entry point | `useUnifiedChat` |
| Active modes | `guide` and `mingo` |
| Guide transport | SSE through `useSseChatAdapter` |
| Mingo transport | Chat engine through `useChatEngine`, or a host-provided engine |
| Returned contract | `UnifiedChatState` |
| Inactive mode | Remains idle and retains its local message buffer |
| Mode toggle UI | Owned by the consuming chat shell, not this hook |
| Primary design goal | Normalize multiple chat implementations behind one stable consumer API |

## Responsibilities And Boundaries

### Responsibilities

The Unified Chat Hooks module:

- accepts per-mode configuration and an active mode;
- supplies safe disabled defaults for unconfigured modes;
- enables the Guide adapter only when Guide is active and configured;
- enables the local Mingo engine only when Mingo is active, configured, and no host engine exists;
- prefers a `ChatEngineProvider` engine when one is present;
- forwards message, reference, display, and dialog-management operations;
- exposes streaming, provider, token-usage, dialog, and connection state from the active implementation; and
- keeps forwarded command functions referentially stable while streaming state changes.

### Non-Responsibilities

This module does not render the mode selector, chat shell, message list, composer, or dialog list. It also does not decide which mode the user should select. Those concerns belong to the consuming chat surface and its presentation components.

## Public API

### `ChatMode`

`ChatMode` is the discriminator for the selected transport mode:

- `guide` selects the Guide SSE adapter.
- `mingo` selects the Mingo chat engine or a host-provided engine.

### `UseUnifiedChatModes`

`UseUnifiedChatModes` contains optional configuration slots:

| Property | Type | Meaning |
| --- | --- | --- |
| `guide` | `UseSseChatAdapterOptions` or `undefined` | Opts the Guide adapter into the available mode set and supplies its adapter options. The adapter also reads runtime configuration from the ambient chat runtime context. |
| `mingo` | `UseChatEngineConfig` or `undefined` | Configures the Mingo chat engine, including its dialog and transport configuration. |

A consumer may populate only one slot. The active slot must be populated; otherwise, sending a message through that mode fails with a configuration error.

### `UseUnifiedChatOptions`

`UseUnifiedChatOptions` requires both values:

| Property | Type | Meaning |
| --- | --- | --- |
| `modes` | `UseUnifiedChatModes` | Per-mode configuration. |
| `activeMode` | `ChatMode` | Mode whose state and commands are exposed. |

### `useUnifiedChat`

The hook has the following contract:

```typescript
function useUnifiedChat(options: UseUnifiedChatOptions): UnifiedChatState
```

The returned state is assembled from the active adapter. It includes the following groups of values:

- **Conversation state:** `messages`, `actions`, `isLoading`, `streamingPhase`, and `writingMessageId`.
- **Message commands:** `sendMessage`, `stopMessage`, `clearMessages`, `discussRef`, and optional `displayRef`.
- **Model and usage state:** provider and model labels, context-window limits, input and output counts, context counts, cache-hit rate, usage breakdown, and dialog token usage.
- **Dialog state:** dialogs, active dialog identity, active dialog object, loading and error state, pagination flags, and optional dialog scope.
- **Dialog commands:** selection, creation, deletion, renaming, archiving, reloading, scope changes, and pagination.
- **Integration state:** `dialogCapabilities`, `usagePanel`, and `connectionState`.

The exact field types are defined by the `UnifiedChatState` type returned by the underlying library.

## Architecture Overview

The hook coordinates three possible engine sources: the Guide adapter, a local Mingo engine, and an optional host-provided engine. Only one source is selected for the returned state.

```mermaid
flowchart LR
    Consumer["Unified Chat Consumer"] --> Unified["useUnifiedChat"]
    Unified --> Guide["Guide Adapter"]
    Unified --> LocalMingo["Local Mingo Engine"]
    Unified --> Host["Host Chat Engine"]
    Guide --> SSE["Hub SSE Transport"]
    LocalMingo --> NATS["NATS WebSocket Live Tail"]
    Host --> HostTransport["Host-Provided Transport"]
    Unified --> State["UnifiedChatState"]
    Guide --> State
    LocalMingo --> State
    Host --> State
```

### Source Components

| Component | Role in Unified Chat Hooks |
| --- | --- |
| `useSseChatAdapter` | Provides Guide-mode state and SSE-backed chat behavior. |
| `useChatEngine` | Provides the Mingo chat engine when the host has not supplied one. |
| `useChatEngineContext` | Detects an engine supplied by a surrounding `ChatEngineProvider`. |
| `natsWsLiveTail` | Builds the disabled engine's inert live-tail configuration and the normal Mingo transport configuration supplied by the consumer. |
| `UnifiedChatState` | Defines the normalized state and command surface returned to consumers. |

## Mode Selection And Activation

The two underlying hooks are always called. Their `active` flags determine whether they perform live work:

```mermaid
flowchart TD
    Start["Render useUnifiedChat"] --> GuideCheck{"Guide Is Active And Configured?"}
    GuideCheck -->|"yes"| GuideLive["Activate SSE Adapter"]
    GuideCheck -->|"no"| GuideIdle["Keep SSE Adapter Idle"]
    Start --> MingoCheck{"Mingo Is Active And Configured?"}
    MingoCheck -->|"yes"| HostCheck{"Host Engine Exists?"}
    MingoCheck -->|"no"| MingoIdle["Keep Local Mingo Engine Idle"]
    HostCheck -->|"yes"| HostLive["Use Host Engine"]
    HostCheck -->|"no"| MingoLive["Activate Local Mingo Engine"]
    GuideLive --> Selected["Select Active State"]
    HostLive --> Selected
    MingoLive --> Selected
    GuideIdle --> Selected
    MingoIdle --> Selected
    Selected --> Result["Return UnifiedChatState"]
```

The activation rules are:

1. Guide is active only when `activeMode` is `guide` and `modes.guide` is defined.
2. The local Mingo engine is active only when `activeMode` is `mingo`, `modes.mingo` is defined, and no host engine is available.
3. A host engine takes precedence over the local Mingo engine when Mingo is the selected mode.
4. An inactive adapter does not open streams or subscriptions, but its local message buffer remains available for a later mode switch.

This design lets a mode switch restore the mode's previous local conversation state rather than rebuilding it from the other mode's state.

## Host-Provided Engine Precedence

A surrounding `ChatEngineProvider` can run an engine for the session. When that engine is present, the hook does not start a second local Mingo engine. The returned Mingo state is the host engine's state:

```mermaid
flowchart TD
    MingoSelected["Mingo Mode Selected"] --> ProviderCheck{"Chat Engine Provider Found?"}
    ProviderCheck -->|"yes"| UseProvider["Return Host Engine State"]
    ProviderCheck -->|"no"| ConfigCheck{"Mingo Configuration Present?"}
    ConfigCheck -->|"yes"| UseLocal["Run Local Mingo Engine"]
    ConfigCheck -->|"no"| Disabled["Use Disabled Engine Fallback"]
```

The provider precedence prevents duplicate sessions, streams, and subscriptions. It also allows an embedding host to control the engine while retaining the same unified state contract.

## Disabled Defaults And Configuration Errors

React requires hooks to be called consistently. To satisfy that requirement for single-mode consumers, the hook supplies defaults for any missing configuration:

- the Guide adapter receives an empty SSE options object when `modes.guide` is absent;
- the local Mingo engine receives a stable disabled configuration when `modes.mingo` is absent; and
- the disabled Mingo transport has a live-tail URL resolver that returns `null` and a `publish` function that throws a descriptive error.

The disabled engine configuration is created once with state initialization, so a Guide-only consumer does not create a new engine configuration on every render. If code attempts to send through an unconfigured Mingo slot, the resulting error explains that `modes.mingo` must be supplied.

An active mode that is not configured is therefore a programming error, not a silent fallback to another mode. Consumers should ensure that `activeMode` corresponds to a populated mode slot.

## State Forwarding And Referential Stability

The active adapter returns a new state object as streaming chunks update messages, phases, and usage. Rebinding every command to that changing object would recreate command identities on every chunk and could cause downstream memoized components to re-render or remount.

The hook avoids that churn in three steps:

1. It stores the latest active state in a ref.
2. It updates the ref in an unconditional effect after commit.
3. It creates stable callback wrappers that read the current state from the ref when invoked.

This creates a deliberate separation:

- **Values** such as `messages`, `streamingPhase`, and usage metrics track the current active state and can change during streaming.
- **Commands** such as `sendMessage`, `stopMessage`, and dialog operations retain stable identities across streaming updates.

Updating the ref in an effect, rather than during render, also prevents a discarded React render from redirecting a command toward state that was never committed.

## Forwarded Command Semantics

### Message Commands

The following operations are forwarded to the selected state:

- `sendMessage` sends text with the optional message options accepted by `UnifiedChatState`.
- `stopMessage` stops the current response or generation.
- `clearMessages` clears the active message buffer.
- `discussRef` starts discussion for a supplied reference.
- `displayRef` displays a reference when the active adapter supports that capability.

`displayRef` is intentionally optional in the returned object. The hook exposes the stable wrapper only if the active state has a display implementation, so consumers can use the presence of the field as the capability check.

### Dialog Commands

Dialog operations are forwarded without exposing the inactive adapter:

- `selectDialog`
- `startNewDialog`
- `deleteDialog`
- `renameDialog`
- `archiveDialog`
- `loadMoreDialogs`
- `reloadDialogs`
- `loadMoreMessages`
- `setDialogScope`

`setDialogScope` is always wrapped, but the active state's `dialogScope` determines whether the scope capability is surfaced. The supported scope values are `my` and `all`.

## Data Flow During A Conversation

```mermaid
sequenceDiagram
    participant User as "User"
    participant Surface as "Chat Surface"
    participant Unified as "useUnifiedChat"
    participant Adapter as "Active Adapter"
    participant Transport as "SSE Or NATS Transport"
    User->>Surface: "Enter message"
    Surface->>Unified: "Call sendMessage"
    Unified->>Adapter: "Forward command through stable callback"
    Adapter->>Transport: "Publish or stream request"
    Transport-->>Adapter: "Return response chunks"
    Adapter-->>Unified: "Update active state"
    Unified-->>Surface: "Expose messages and streaming state"
```

The public hook does not merge Guide and Mingo messages. It selects the active implementation's state and forwards that state as-is, which keeps each mode's history and streaming lifecycle independent.

## Dialog Capabilities And Usage

`dialogCapabilities` is resolved from the active state and exposed as the conversation-list signal. Consumers can use it to determine which dialog-list operations the active adapter supports without inspecting the inactive adapter.

The returned state also carries:

- `dialogTokenUsage` for conversation-level token usage;
- `usagePanel` for a host-provided Mingo composer usage panel; and
- detailed provider, model, context-window, cache, and input/output usage fields.

These fields are pass-through state. The Unified Chat Hooks module does not calculate or reconcile usage between modes.

## Integration Guidance

### Single-Mode Consumer

A Guide-only consumer can configure only the Guide slot. A Mingo-only consumer can configure only the Mingo slot. The selected mode must match the populated slot.

```typescript
const chat = useUnifiedChat({
  modes: {
    guide: guideOptions,
  },
  activeMode: 'guide',
});
```

The example illustrates the public shape; the concrete `guideOptions` value must satisfy `UseSseChatAdapterOptions` in the consuming application.

### Dual-Mode Consumer

A surface that supports both modes provides both slots and changes `activeMode` in response to its own UI state. The hook supplies one unified state to the surface while retaining the inactive mode's local buffer.

```typescript
const chat = useUnifiedChat({
  modes: {
    guide: guideOptions,
    mingo: mingoOptions,
  },
  activeMode,
});
```

The mode-toggle UI should remain outside the hook. This keeps transport selection and state forwarding separate from presentation and user interaction.

### Provider-Managed Mingo

When the application places a `ChatEngineProvider` above the consumer, the Mingo slot can be managed by that provider's engine lifecycle. The unified hook detects the host engine and uses it instead of creating a second local engine.

## Lifecycle And Failure Considerations

### Initial Render

Both adapters are invoked. The active adapter performs work only when its configuration and activation conditions are satisfied. Disabled fallback objects avoid undefined configuration access and preserve stable hook ordering.

### Streaming

The active adapter may replace its state object for each response chunk. State values update normally, while the command wrappers remain stable and resolve the latest committed active state through the ref.

### Mode Changes

Changing `activeMode` changes which adapter state is selected. The newly active adapter can resume its retained local message buffer. The previously active adapter becomes idle when its `active` condition becomes false.

### Invalid Configuration

Selecting a mode whose configuration is missing does not enable the other mode implicitly. Attempts to send through the disabled Mingo fallback throw the explicit configuration error described above. Consumers should validate mode availability before presenting a mode-selection option.

### Optional Capabilities

Some active adapters may not implement `displayRef` or dialog scope management. Consumers must check optional fields and capability signals instead of assuming that every mode exposes every operation.

## Maintenance Notes

When changing this module, preserve the following invariants:

1. Call both underlying hooks on every render; do not conditionally call a hook based on `activeMode`.
2. Keep inactive adapters idle so mode switching does not create unwanted streams or subscriptions.
3. Preserve host-engine precedence to avoid duplicate Mingo engines.
4. Keep disabled configurations stable across renders.
5. Update the active-state ref after commit, not during render.
6. Keep command wrappers stable unless their forwarding contract changes.
7. Preserve optionality for capabilities that are not implemented by every adapter.
8. Keep the returned object limited to the active adapter's state; do not leak inactive mode state.

## Relationship To The Frontend Core Library

OpenFrame OSS Frontend consumes Unified Chat Hooks from the `@flamingo-stack/openframe-frontend-core` artifact. The repository ecosystem records that dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation and its neighboring chat hooks therefore evolve in the library repository, while applications in this repository consume the normalized hook contract.

For implementation details, consult the verified upstream source: [`use-unified-chat.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-unified-chat.ts).

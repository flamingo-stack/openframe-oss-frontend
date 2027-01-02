# Nats Hooks

The Nats Hooks module provides the React lifecycle adapter for a shared NATS WebSocket client. Its primary entry point, `useNatsClient`, turns client configuration into a managed client instance, exposes connection state to React components, and coordinates connection setup and cleanup with component mounting and unmounting.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's `apps/web` application. The source file is [`use-nats-client.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/nats/use-nats-client.ts).

## Purpose And Scope

Nats Hooks is intentionally a thin orchestration layer. It does not define the NATS protocol, implement message serialization, or provide subscription-specific behavior. Instead, it connects React's lifecycle and state model to the lower-level NATS client factory.

The hook is responsible for:

- Creating a client when usable client options are provided.
- Preserving the client instance while the options object remains referentially stable.
- Optionally connecting automatically after the client is installed.
- Listening for client status events and projecting them into React state.
- Reporting whether the client is currently connected.
- Capturing connection and status errors.
- Closing the client and removing the status listener during cleanup.
- Resetting status and error state when a different client is selected.

It is not responsible for:

- Choosing application-specific subjects.
- Publishing or consuming messages directly.
- Retrying or backoff policy beyond behavior implemented by the underlying client.
- Persisting connection state outside the component tree.
- Replaying the current status when a status listener is first attached.

## Architecture Overview

The module sits between a React component and the NATS client implementation exported by the sibling NATS module in the OpenFrame OSS Library.

```mermaid
flowchart LR
    Component["React Component"] --> Hook["useNatsClient"]
    Hook --> Factory["createNatsClient"]
    Factory --> Client["NatsClient"]
    Client --> Transport["NATS WebSocket Transport"]
    Client --> Events["NatsStatus Events"]
    Events --> HookState["React Status State"]
    HookState --> Component
```

The hook receives `NatsClientOptions` and returns a `NatsClient` reference plus state suitable for rendering or for passing to message-oriented application code.

## Core API

### `UseNatsClientOptions`

`UseNatsClientOptions` configures lifecycle behavior for the hook.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `autoConnect` | `boolean` | `true` | Connect the client after the hook installs its status listener. When false, the caller receives a client that remains disconnected until it is connected through the lower-level client API. |

### `UseNatsClientResult`

`UseNatsClientResult` is the hook's return contract.

| Property | Type | Description |
| --- | --- | --- |
| `client` | `NatsClient \| null` | The client created from the current options, or `null` when no options were supplied. |
| `status` | `NatsStatus` | The latest status projected from the client. A new or absent client is represented as `disconnected`. |
| `isConnected` | `boolean` | A convenience flag that is true exactly when `status` is `connected`. |
| `lastError` | `unknown` | The most recent connection or status error observed by the hook. It is cleared when the client changes. |

### `useNatsClient`

```typescript
function useNatsClient(
  clientOptions: NatsClientOptions | null,
  options?: UseNatsClientOptions,
): UseNatsClientResult
```

The first argument selects the underlying client configuration. Passing `null` disables client creation and returns a null client. The second argument controls lifecycle behavior, including whether the hook should connect automatically.

The implementation uses `useMemo` for client creation. Therefore, callers should memoize `clientOptions`; otherwise, a newly allocated options object can cause a new client to be created and the previous connection to be closed on every render.

## Lifecycle And State Model

The lifecycle has four important phases: no client, client installation, active operation, and cleanup.

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> ClientCreated: "client options available"
    ClientCreated --> Connecting: "autoConnect is true"
    ClientCreated --> Disconnected: "autoConnect is false"
    Connecting --> Connected: "connected status event"
    Connecting --> Error: "connect promise rejects"
    Connected --> Error: "error status event"
    Connected --> Disconnected: "client closes"
    Error --> Connected: "later connected status event"
    Error --> Disconnected: "client closes or options become null"
    ClientCreated --> Disconnected: "client options change"
    Connected --> Disconnected: "client options change"
    Error --> Disconnected: "client options change"
```

### Client Creation

When `clientOptions` is non-null, `useMemo` calls `createNatsClient`. When it is null, the memoized value is null. The client is recreated whenever the `clientOptions` reference changes.

The hook also tracks the client used by its state through `statusClient`. If the current client differs from the tracked client, it synchronously resets the exposed status to `disconnected` and clears `lastError`. This prevents state from the previous client from being presented for the replacement client.

### Status Subscription

After a client is available, an effect registers a callback with `client.onStatus`. Each status event updates `status`. If the event status is `error`, its event data becomes `lastError`.

The status listener is registered before automatic connection begins. This ordering allows connection events emitted during `connect` to be observed by the hook.

### Automatic Connection

With the default `autoConnect: true`, the effect calls `client.connect()`. A rejected connection promise sets `lastError` to the rejection value and changes `status` to `error`.

With `autoConnect: false`, the hook still subscribes to status events but does not call `connect`. This mode is useful when a caller needs to coordinate connection timing with another workflow.

### Cleanup

When the client or `autoConnect` dependency changes, or when the owning component unmounts, the effect removes the status listener and calls `client.close()`. Close failures are intentionally ignored during cleanup so that teardown does not produce an additional application error.

## Connection Data Flow

```mermaid
sequenceDiagram
    participant React as "React Component"
    participant Hook as "useNatsClient"
    participant Factory as "createNatsClient"
    participant Client as "NatsClient"
    participant Server as "NATS Server"
    React->>Hook: "Provide client options"
    Hook->>Factory: "Create client"
    Factory-->>Hook: "Return NatsClient"
    Hook->>Client: "Register onStatus listener"
    Hook->>Client: "Call connect when autoConnect is enabled"
    Client->>Server: "Open WebSocket connection"
    Server-->>Client: "Connection result"
    Client-->>Hook: "Emit NatsStatus event"
    Hook-->>React: "Update status and isConnected"
    React->>Hook: "Unmount or replace options"
    Hook->>Client: "Remove listener"
    Hook->>Client: "Close connection"
```

## Component Interaction

The hook coordinates three distinct responsibilities rather than combining them into one abstraction.

| Responsibility | Owner | Role in Nats Hooks |
| --- | --- | --- |
| React lifecycle and rendering state | `useNatsClient` | Creates the adapter, tracks status, and performs cleanup. |
| Client construction and transport behavior | `createNatsClient` | Supplies the `NatsClient` instance and its connection operations. |
| Connection event representation | `NatsStatus` and `onStatus` | Communicates status transitions and error data to the hook. |

```mermaid
classDiagram
    class UseNatsClientOptions {
        +boolean autoConnect
    }
    class UseNatsClientResult {
        +NatsClient client
        +NatsStatus status
        +boolean isConnected
        +unknown lastError
    }
    class NatsClient {
        +connect() Promise
        +close() Promise
        +onStatus(listener) unsubscribe
    }
    class useNatsClient {
        +useNatsClient(clientOptions, options) UseNatsClientResult
    }
    useNatsClient ..> UseNatsClientOptions : accepts
    useNatsClient ..> UseNatsClientResult : returns
    useNatsClient --> NatsClient : manages
```

## Rendering And Error Semantics

The hook exposes both the raw status and the derived `isConnected` flag so callers can select the level of detail appropriate for their UI.

- `isConnected` is true only for the exact `connected` status.
- A connection rejection sets `status` to `error`, even if the rejection did not arrive through a status event.
- An error status stores the event's `data` in `lastError`.
- Non-error status events do not clear `lastError`; the error remains the last observed error until the client changes.
- Installing a different client resets both status and error state before the new client emits its first event.
- A null client leaves the exposed client null and the reset state disconnected with no error.

This distinction matters for consumers that show a persistent warning or diagnostic detail after a later recovery. Consumers that want to hide a recovered error should use the current `status` or implement their own clearing policy.

## Usage Pattern

The following pattern memoizes the options object and allows the hook to own connection setup and teardown.

```tsx
import { useMemo } from 'react';
import { useNatsClient } from '@flamingo-stack/openframe-frontend-core';

export function LiveUpdates() {
  const clientOptions = useMemo(
    () => ({
      url: 'wss://nats.example.invalid',
      token: 'replace-with-runtime-credential',
    }),
    [],
  );

  const { client, status, isConnected, lastError } = useNatsClient(clientOptions);

  if (status === 'error') {
    return <p>Unable to connect to live updates: {String(lastError)}</p>;
  }

  if (!isConnected || !client) {
    return <p>Connecting to live updates...</p>;
  }

  return <p>Live updates are connected.</p>;
}
```

The endpoint and credential values in this example are placeholders for application configuration. Production callers should obtain them from the application's authenticated configuration path and should not hard-code credentials in source.

## Manual Connection Mode

A caller can disable automatic connection when connection timing is controlled elsewhere.

```tsx
const { client, status } = useNatsClient(clientOptions, {
  autoConnect: false,
});

// Connect only after the caller's prerequisite checks complete.
await client?.connect();
```

Manual mode does not change cleanup behavior. Once a client exists, the hook still subscribes to status events and closes the client when the effect is cleaned up.

## Dependency And Integration Boundaries

Nats Hooks is published as part of the OpenFrame OSS Library's frontend core artifact and is consumed by this repository as a library capability. The implementation imports its NATS types and factory from the library's internal NATS module.

```mermaid
flowchart TD
    App["OpenFrame Frontend Application"] --> Hook["Nats Hooks"]
    Hook --> CoreNats["Frontend Core NATS Client"]
    CoreNats --> WebSocket["NATS WebSocket Endpoint"]
    Hook --> React["React Hooks Runtime"]
```

The module tree also contains broader NATS and chat-related areas, but this hook should remain focused on client lifecycle. Subscription-specific behavior belongs to the client or to a higher-level feature adapter, such as a chat transport, rather than being added to `useNatsClient` without a clear contract.

## Operational Considerations

### Stable Options

The hook's client identity follows the identity of `clientOptions`, not merely the values inside it. Use `useMemo` or another stable configuration boundary. An inline object can cause avoidable disconnect and reconnect cycles.

### Credential Handling

NATS connection options can contain sensitive connection material. Keep credentials in the application's runtime configuration and avoid logging the complete options object or exposing it in rendered output.

### Error Inspection

`lastError` is typed as `unknown`, so consumers should normalize it before displaying or logging it. Do not assume every rejected value is an `Error` instance.

### Unmount Behavior

Unmounting closes the client owned by the hook. Components that need a connection to outlive a view should place this hook at a longer-lived boundary or use a separate shared client ownership strategy.

### Status Event Assumptions

The hook does not assume that `onStatus` replays the current status to newly registered listeners. It explicitly resets state for a replacement client because a fresh client starts disconnected and error-free until it emits a transition.

## Testing Guidance

Tests for this module should verify observable lifecycle behavior rather than implementation details:

1. A null options value returns a null client, disconnected status, and no error.
2. A stable options reference creates one client and does not recreate it on ordinary rerenders.
3. Automatic connection calls `connect` after the status listener is registered.
4. A connected status event sets both `status` to `connected` and `isConnected` to true.
5. An error status event stores its event data in `lastError`.
6. A rejected automatic connection sets error status and preserves the rejection value.
7. Replacing client options resets status and error state for the new client.
8. Cleanup unsubscribes the status listener and invokes `close`.
9. Close failures during cleanup do not escape as application errors.
10. Manual mode does not call `connect` automatically but still observes later status events.

## Summary

Nats Hooks is the React-facing lifecycle boundary for the OpenFrame NATS client. `useNatsClient` creates a memoized client from stable options, subscribes to status changes, optionally connects on mount, exposes connection and error state, and closes the client during cleanup. Its narrow contract keeps transport concerns in the NATS client while giving application components a predictable, render-friendly connection state.
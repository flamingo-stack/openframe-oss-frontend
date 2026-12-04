# Hooks Nats Use Nats Client

The Hooks Nats Use Nats Client module provides a React lifecycle wrapper around the shared NATS WebSocket client supplied by the OpenFrame Frontend Core library. It creates a client from nullable configuration, exposes connection state to React components, optionally connects when mounted, and closes the client when the consuming component unmounts or its configuration changes.

The module is implemented by the `useNatsClient` hook and its public `UseNatsClientOptions` and `UseNatsClientResult` types. The implementation belongs to the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/nats/use-nats-client.ts), and is consumed at runtime through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

## Purpose And Scope

The Hooks Nats Use Nats Client module centralizes connection lifecycle concerns that would otherwise be repeated in individual React components:

- Constructing a NATS client only when connection configuration is available.
- Keeping the client instance stable while the supplied options remain referentially stable.
- Subscribing to client status events and projecting them into React state.
- Connecting automatically by default, with an opt-out for manually controlled connections.
- Closing the connection and removing the status listener during cleanup.
- Resetting status and error state when a different client configuration is supplied.

The hook does not define application subjects, message schemas, request behavior, or subscription handling. Those concerns belong to higher-level NATS and chat integrations.

## Architecture Overview

The module is a thin adapter between React component lifecycle semantics and the shared NATS client abstraction.

```mermaid
flowchart LR
    Component["React Component"] --> Hook["useNatsClient"]
    Hook --> Factory["createNatsClient"]
    Factory --> Client["NatsClient"]
    Client --> Transport["NATS WebSocket Transport"]
    Client --> Events["Status Events"]
    Events --> HookState["React Status State"]
    HookState --> Component
```

`useNatsClient` owns the adapter-level state. The underlying `NatsClient` owns transport behavior, connection attempts, status transitions, and close operations.

## Public Components

### Use Nats Client Options

`UseNatsClientOptions` configures hook lifecycle behavior.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `autoConnect` | `boolean` | `true` | Connects the client after the hook effect is established when enabled. When disabled, the hook creates and exposes the client without initiating a connection. |

The option is independent of `clientOptions`. `clientOptions` supplies the underlying NATS client configuration, while `autoConnect` controls whether this hook starts the connection automatically.

### Use Nats Client Result

`UseNatsClientResult` is the value returned by the hook.

| Property | Type | Description |
| --- | --- | --- |
| `client` | `NatsClient \| null` | The created client, or `null` when `clientOptions` is `null`. |
| `status` | `NatsStatus` | The latest status represented by the hook. A newly selected client starts as `disconnected`. |
| `isConnected` | `boolean` | A convenience flag that is `true` only when `status` is `connected`. |
| `lastError` | `unknown` | The most recent connection or status error observed by the hook, or `null` when no error has been recorded for the current client. |

### Use Nats Client

The hook signature is conceptually equivalent to the following TypeScript API:

```typescript
useNatsClient(
  clientOptions: NatsClientOptions | null,
  options?: UseNatsClientOptions,
): UseNatsClientResult
```

The hook is intended to be called at the top level of a React component or another custom hook. It must not be called conditionally.

## Lifecycle And State Management

The hook follows a deliberate sequence when configuration or lifecycle state changes.

```mermaid
flowchart TD
    Start["Render With Client Options"] --> HasOptions{{"Options Available?"}}
    HasOptions -->|"No"| NoClient["Expose Null Client"]
    HasOptions -->|"Yes"| Create["Memoize createNatsClient Result"]
    Create --> ClientChanged{{"Client Instance Changed?"}}
    ClientChanged -->|"Yes"| Reset["Reset Status And Error"]
    ClientChanged -->|"No"| Effect["Run Lifecycle Effect"]
    Reset --> Effect
    Effect --> Listener["Register Status Listener"]
    Listener --> Connect{{"autoConnect Enabled?"}}
    Connect -->|"Yes"| StartConnection["Call client.connect()"]
    Connect -->|"No"| Ready["Expose Client Without Connecting"]
    StartConnection --> Connected["Publish Status Events"]
    Connected --> Ready
    Ready --> Cleanup["Unmount Or Dependency Change"]
    Cleanup --> Close["Remove Listener And Close Client"]
```

### Client Creation

`useMemo` derives the client from `clientOptions`:

- A `null` configuration produces `client: null`.
- A non-null configuration is passed to `createNatsClient`.
- The client is recreated when the `clientOptions` reference changes.

Because the dependency is the object reference, callers should memoize dynamically built options. Passing a fresh object on every render can cause the hook to replace the client, tear down the previous connection, and establish a new lifecycle effect.

### Prop Synchronization

The hook tracks the client associated with its status state in `statusClient`. During render, if the derived client changes, it immediately resets:

- `status` to `disconnected`.
- `lastError` to `null`.
- `statusClient` to the new client.

This reset prevents status and error information from one client from being displayed for another client. The reset is intentionally performed using React's documented render-time prop synchronization pattern rather than waiting for the effect. A newly created client is known to start disconnected and without an error, while the client's status listener does not replay the current status when it is registered.

### Status Events

Once the effect runs for a non-null client, the hook registers an `onStatus` listener. Every received event updates `status`. When an event has status `error`, its event data is stored in `lastError`.

The hook derives `isConnected` from the status value rather than maintaining a second independent boolean. This keeps the convenience flag consistent with the status event stream.

### Connection Errors

The initial `client.connect()` call returns a promise. If it rejects, the hook stores the rejection value in `lastError` and explicitly sets `status` to `error`.

Errors from `client.close()` during cleanup are intentionally ignored. Cleanup must not turn an otherwise successful React unmount or dependency transition into an unhandled rejection.

## Connection Modes

### Automatic Connection

Automatic connection is the default behavior:

```typescript
const { client, status, isConnected, lastError } = useNatsClient(clientOptions)
```

The hook registers the status listener before calling `connect`, so the component can observe status transitions produced by the connection attempt.

### Manual Connection

Set `autoConnect` to `false` when another part of the component or application controls when the connection begins:

```typescript
const connection = useNatsClient(clientOptions, { autoConnect: false })

// Start the connection in response to an application event.
await connection.client?.connect()
```

Manual mode still provides the client and status listener. It only suppresses the hook's automatic call to `connect`.

## Data And Event Flow

```mermaid
sequenceDiagram
    participant View as React Component
    participant Hook as useNatsClient
    participant Client as NatsClient
    participant Nats as NATS WebSocket Service
    View->>Hook: Provide clientOptions
    Hook->>Client: createNatsClient(clientOptions)
    Hook->>Client: onStatus(listener)
    Hook->>Client: connect()
    Client->>Nats: Open WebSocket connection
    Nats-->>Client: Connection result
    Client-->>Hook: Status event
    Hook-->>View: status, isConnected, lastError
    View-->>Hook: Unmount or replace options
    Hook->>Client: Remove status listener
    Hook->>Client: close()
```

The hook does not transform message payloads. It only translates connection lifecycle events into state suitable for rendering and application control flow.

## Dependency Relationships

The module depends on the NATS primitives exported by the same OpenFrame Frontend Core library:

- `NatsClient` supplies the client instance contract.
- `NatsClientOptions` defines the configuration accepted by the client factory.
- `NatsStatus` defines the connection status values represented by the hook.
- `createNatsClient` constructs the underlying client.

The broader library also contains NATS provider, shared-connection, and subscription abstractions. Those abstractions can build on the client returned here, but this hook itself does not require a provider context and does not subscribe to application subjects.

At the application level, the frontend consumes the OpenFrame Frontend Core package from the OpenFrame OSS Library. The repository also depends on the Rust NATS client for other runtime paths, but that lower-level dependency is not directly imported by this TypeScript hook.

## Usage Guidance

### Memoize Client Options

Use a stable options reference when values are assembled from props or configuration:

```typescript
const clientOptions = useMemo(
  () => ({
    servers: runtime.natsServers,
    token: runtime.natsToken,
  }),
  [runtime.natsServers, runtime.natsToken],
)

const nats = useNatsClient(clientOptions)
```

The exact fields of `NatsClientOptions` are defined by the shared NATS client implementation. The example demonstrates referential stability and is not a complete configuration contract.

### Render Connection State

Use `status` for detailed state presentation and `isConnected` for simple guards:

```typescript
if (nats.lastError) {
  return <ConnectionError error={nats.lastError} />
}

if (!nats.isConnected) {
  return <ConnectingIndicator status={nats.status} />
}

return <ConnectedContent client={nats.client} />
```

Applications should avoid assuming that a non-error state means the transport is usable indefinitely. A connection can transition after initial success, and consumers should continue observing `status` events through the returned state.

### Handle A Null Client

A null `clientOptions` value is a supported disabled state. Consumers should guard client operations and render an appropriate unavailable or unconfigured state rather than treating `client` as always present.

## Cleanup And Replacement Semantics

The effect cleanup runs when the component unmounts or when `client` or `autoConnect` changes. Cleanup performs two operations in order:

1. Unregister the status listener using the disposer returned by `onStatus`.
2. Close the client and ignore close failures.

When client options are replaced, the previous connection is therefore detached and closed before the new effect establishes its listener and optional connection. This avoids retaining listeners on stale clients and limits duplicate status updates.

## Error And Status Behavior

| Situation | `status` | `lastError` | `client` |
| --- | --- | --- | --- |
| No configuration | `disconnected` | `null` for the newly synchronized state | `null` |
| New client before events | `disconnected` | `null` | Created client |
| Automatic connection succeeds | Follows emitted client status, normally `connected` | Previous value unless an error event has occurred | Created client |
| Status event reports an error | `error` | Event data | Created client |
| `connect()` rejects | `error` | Rejection value | Created client |
| Cleanup close rejects | Existing state is not replaced by a close error | Existing value is preserved | Being closed |

The hook preserves the last error until a new client is selected. A later non-error status event changes `status`, but the implementation does not proactively clear `lastError`; consumers should interpret the error according to their desired recovery UX.

## Testing Considerations

Tests for this module should verify observable lifecycle behavior rather than implementation details:

- `null` options return a null client and do not attempt to connect.
- A configured client is created and automatically connected by default.
- `autoConnect: false` does not call `connect` during effect setup.
- Status events update `status` and derive `isConnected` correctly.
- Error status events preserve their event data in `lastError`.
- Rejected connection promises set the error state.
- Unmounting removes the listener and closes the client.
- Replacing memoized client options resets status and error state for the new client.
- Replacing an options object unnecessarily causes the expected client replacement, which documents why callers must memoize it.

## Operational Boundaries

The module is intentionally limited to client lifecycle management. It does not provide:

- NATS subject naming or authorization policy.
- Message serialization or deserialization.
- Request, publish, or subscription APIs beyond exposing the client.
- Reconnection policy beyond whatever the underlying client implements.
- Application-specific notifications when a connection fails.

Those responsibilities should remain in the shared NATS client and the higher-level modules that consume it. Keeping this boundary small makes the hook reusable across chat, realtime updates, and other WebSocket-backed features.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library:

- [use-nats-client.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/nats/use-nats-client.ts)

The frontend repository consumes this implementation through the `@flamingo-stack/openframe-frontend-core` package rather than defining the hook locally.

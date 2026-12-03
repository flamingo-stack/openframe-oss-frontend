# Nats Dialog Subscription Hook

The Nats Dialog Subscription Hook provides a React client-side bridge between an OpenFrame chat dialog and NATS over WebSocket. It owns the shared NATS client reference, connection lifecycle, dialog-scoped topic subscriptions, message decoding, reconnection state, and cleanup. The hook is implemented in the OpenFrame Frontend Core library and is consumed by applications such as the OpenFrame OSS Frontend.

Source implementation: [use-nats-dialog-subscription.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-nats-dialog-subscription.ts).

## Purpose and Scope

The Nats Dialog Subscription Hook is designed for chat surfaces that need live events for one dialog at a time. It:

- Resolves a NATS WebSocket URL on every render while using the resolved URL as the connection effect key.
- Acquires and releases a shared NATS client rather than creating an isolated client for every component.
- Starts a connection lifecycle with reconnect handling and fresh-URL resolution.
- Subscribes to dialog-scoped subjects in the form `chat.<dialogId>.<topic>`.
- Decodes byte messages as UTF-8, parses JSON, and forwards parsed values with their logical message type.
- Exposes connection, subscription, and reconnection state to the hosting component.
- Removes subscriptions and aborts pending subscription work when the dialog, URL, enabled state, or component lifecycle changes.

The hook does not render UI, persist messages, or interpret the application-level event payload beyond JSON parsing. The `onEvent` callback is responsible for handling the parsed event.

## Module Location and Ownership

The hook is a public function in the `@flamingo-stack/openframe-frontend-core` artifact. The application repository consumes that artifact at the pinned package URL recorded for OpenFrame OSS Frontend. The implementation itself is maintained in the OpenFrame OSS Library repository, so changes to the hook's behavior should be reviewed there before updating an application integration.

## Architecture Overview

```mermaid
flowchart LR
    Host["Chat host component"] --> Hook["Nats Dialog Subscription Hook"]
    Hook --> Shared["Shared NATS client"]
    Hook --> Lifecycle["Connection lifecycle"]
    Shared --> Gateway["NATS WebSocket endpoint"]
    Gateway --> Subjects["chat.dialogId.topic subjects"]
    Subjects --> Hook
    Hook --> Callback["onEvent callback"]
    Hook --> State["Connection and subscription state"]
```

The hook coordinates three concerns:

1. **Connection ownership:** `acquireSharedClient` obtains a shared client for the resolved URL, and `releaseSharedClient` relinquishes that reference during teardown or URL changes.
2. **Connection lifecycle:** `startConnectionLifecycle` reports connected, disconnected, closed, and protocol-error states and invokes reconnect behavior.
3. **Dialog subscriptions:** the hook creates byte subscriptions for each requested topic and routes decoded JSON to the current event callback.

## Public API

### `useNatsDialogSubscription`

The hook accepts an options object containing the following observed inputs:

| Input | Role |
| --- | --- |
| `enabled` | Enables or disables connection and subscription work. |
| `dialogId` | Identifies the dialog portion of each NATS subject. |
| `topics` | Message types to subscribe to; defaults to `['message']`. |
| `onEvent` | Receives `(parsedPayload, messageType)` for valid JSON messages. |
| `onConnect` | Runs after a connected status is observed. |
| `onDisconnect` | Runs after a disconnected or closed status is observed. |
| `onSubscribed` | Runs after the requested dialog subscriptions are created. |
| `onBeforeReconnect` | Runs before lifecycle reconnect work. |
| `getNatsWsUrl` | Resolves the current NATS WebSocket URL. |
| `clientConfig` | Supplies optional client credentials and a client name. |
| `reconnectionBackoff` | Configures reconnect timing for the lifecycle manager. |

The return value is:

| Return value | Meaning |
| --- | --- |
| `isConnected` | Whether the current shared client is connected. |
| `isSubscribed` | Whether subscriptions for the current dialog have been established. |
| `reconnectionCount` | Number of successful reconnects after the first connection. |

A typical integration follows this shape:

```typescript
const { isConnected, isSubscribed, reconnectionCount } = useNatsDialogSubscription({
  enabled: Boolean(dialogId),
  dialogId,
  topics: ['message'],
  getNatsWsUrl: () => buildNatsWsUrl(apiBaseUrl, { token }),
  onEvent: (payload, messageType) => {
    // Update the chat state for the received message type.
  },
});
```

The example illustrates the contract without prescribing a particular chat-state implementation.

## WebSocket URL Construction

`buildNatsWsUrl` is a companion utility exported from the same file. It accepts an API base URL and optional connection settings.

- The default path is `/ws/nats`.
- When `source` is `'dashboard'`, the path is `/ws/nats-api`.
- `https:` is converted to `wss:` and other URL protocols remain mapped by the implementation's protocol rule.
- When both `includeAuthParam` and `token` are provided, the token is written to the `authorization` query parameter.

```mermaid
flowchart TD
    Base["API base URL"] --> Build["buildNatsWsUrl"]
    Source{"Dashboard source?"} -->|"yes"| Dashboard["/ws/nats-api"]
    Source -->|"no"| Default["/ws/nats"]
    Dashboard --> Protocol["Convert HTTP scheme to WebSocket scheme"]
    Default --> Protocol
    Token{"Auth parameter enabled and token present?"} -->|"yes"| Auth["Add authorization query parameter"]
    Token -->|"no"| Ready["Return WebSocket URL"]
    Protocol --> Token
    Auth --> Ready
```

Applications should provide a URL resolver when credentials or runtime configuration can change. The hook keeps the resolver in a ref for lifecycle callbacks while using the resolved URL string to avoid unnecessary connection churn.

## Connection Lifecycle

When `enabled` is false or the URL is empty, the hook releases an existing shared client and reports a disconnected state. When enabled, it acquires a shared client keyed by the URL and starts the connection lifecycle.

The connection effect is keyed by `enabled` and the resolved `wsUrl`, not by the identity of `getNatsWsUrl`. This prevents a newly allocated callback, such as one produced during silent token rotation, from tearing down and recreating an otherwise unchanged connection.

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Connecting: enabled and URL available
    Connecting --> Connected: connected status
    Connected --> Connected: same URL and client remains connected
    Connected --> Reconnecting: disconnected or closed
    Reconnecting --> Connected: lifecycle reconnect succeeds
    Connected --> Disabled: disabled or URL removed
    Connecting --> Disabled: cleanup or URL change
    Reconnecting --> Disabled: cleanup or URL change
    Disabled --> [*]: component unmounts
```

On a connected status, the hook:

- Sets `isConnected` to `true`.
- Increments `reconnectionCount` only if a connection existed previously.
- Marks that an initial connection has occurred.
- Calls `onConnect`.

On a disconnected or closed status, it:

- Sets `isConnected` and `isSubscribed` to `false`.
- Tears down all subscription handles.
- Aborts the active subscription controller.
- Calls `onDisconnect`.

Protocol errors are logged as warnings and do not directly invoke disconnect cleanup in this hook.

## Subscription Model

For each entry in `topics`, the hook calls `subscribeBytes` with a subject assembled as follows:

```text
chat.<dialogId>.<topic>
```

The byte subscription callback creates a `TextDecoder`, decodes the message data, parses JSON, and calls the latest `onEvent` callback with the parsed value and topic. Messages with invalid JSON, undecodable content, or no current event callback are ignored.

```mermaid
sequenceDiagram
    participant Host as Chat host
    participant Hook as Subscription hook
    participant Client as Shared NATS client
    participant Nats as NATS WebSocket endpoint
    participant Handler as Event callback

    Host->>Hook: Render with enabled, dialogId, and topics
    Hook->>Client: Acquire shared client for resolved URL
    Hook->>Client: Subscribe to chat.dialogId.topic
    Client->>Nats: Register byte subscription
    Nats-->>Client: JSON message bytes
    Client-->>Hook: Invoke subscription handler
    Hook->>Hook: Decode bytes and parse JSON
    Hook->>Handler: Pass payload and message type
```

The hook keys subscription work on `topics.join(',')`, rather than the array identity. This supports callers that create an inline topic array on each render without repeatedly interrupting subscriptions. An interruption would create a delivery gap in plain NATS where messages could be missed.

## Dialog Changes and Cleanup

The subscription effect tracks the current dialog ID and the last dialog ID for which subscriptions were created. A new subscription set is created when the dialog changes or when no handles remain. Before creating a new set, existing handles are unsubscribed and the prior abort controller is cancelled.

Cleanup occurs in all of the following cases:

- The component unmounts.
- `enabled` becomes false.
- The dialog ID is cleared or changes.
- The resolved WebSocket URL changes.
- The connection reports `disconnected` or `closed`.
- The lifecycle manager is stopped.

Each subscription is unsubscribed defensively inside a `try`/`catch`, so an individual cleanup failure does not prevent the remaining handles from being cleared.

```mermaid
flowchart TD
    Change["Lifecycle, URL, dialog, or topic change"] --> Stop["Stop old lifecycle or subscription effect"]
    Stop --> Unsubscribe["Unsubscribe every stored handle"]
    Unsubscribe --> Abort["Abort active controller"]
    Abort --> Clear["Clear handles and last dialog marker"]
    Clear --> Decision{"Still enabled with URL and dialog?"}
    Decision -->|"yes"| Recreate["Acquire or reuse client and create subscriptions"]
    Decision -->|"no"| Idle["Remain disconnected and unsubscribed"]
```

## React Ref Strategy

The implementation deliberately separates reactive effect keys from mutable callback and runtime state:

- Callback refs keep `onEvent`, `onConnect`, `onDisconnect`, `onSubscribed`, and `onBeforeReconnect` current without rebuilding the connection for every callback identity change.
- The URL resolver, client configuration, and backoff settings are mirrored into refs for connection lifecycle callbacks.
- `topicsKey` tracks topic content rather than array identity.
- `topicsRef` and `isConnectedRef` are refreshed in an effect after commit. This avoids publishing values from a discarded render attempt.
- `currentDialogIdRef` lets the reconnect-driven subscription effect use the current dialog rather than a stale effect closure.
- `lastSubscribedDialogIdRef` prevents duplicate subscriptions for the same dialog.
- `abortControllerRef` provides cancellation for the active subscription set.

These refs are not application state stores. They coordinate effects and asynchronous NATS callbacks while the returned state remains the UI-observable source of truth.

## Dependency Relationships

The hook's direct implementation dependencies are internal exports from the OpenFrame Frontend Core NATS layer and chat type definitions.

```mermaid
flowchart TD
    Hook["useNatsDialogSubscription"] --> Acquire["acquireClient"]
    Hook --> Release["releaseClient"]
    Hook --> Lifecycle["startConnectionLifecycle"]
    Hook --> Msg["Msg and subscription handle types"]
    Hook --> ChatTypes["Dialog subscription option and return types"]
    Lifecycle --> Shared["Shared connection state"]
    Acquire --> Shared
    Release --> Shared
```

At runtime, the application supplies the endpoint and optional credentials, while the shared NATS layer supplies the client and lifecycle primitives. The hook's source file is part of the `@flamingo-stack/openframe-frontend-core` library rather than an application-local module.

## Operational Behavior and Edge Cases

### Disabled or Incomplete Configuration

No client is retained when the hook is disabled or when `getNatsWsUrl()` returns an empty value. A previously retained client is released, and the hook reports `isConnected` as false.

### URL Rotation

A changed URL releases the old shared client before acquiring a client for the new URL. This is important when the URL contains an authentication parameter or when runtime configuration switches endpoints.

### Reconnects

A reconnect is counted only after the first successful connection. Therefore, an initial connection does not increment `reconnectionCount`; later successful connections do.

### Invalid Messages

The handler ignores parse failures. It does not throw an exception into the NATS callback path, which keeps malformed messages from disrupting subscription processing.

### Duplicate or Stale Subscription Work

The dialog and connection checks prevent subscription creation when the client is unavailable or the dialog has changed. Abort signals and handle cleanup further limit late callbacks from an obsolete subscription set.

### Topic Ordering and Names

Topics are used both as subject suffixes and as the `messageType` passed to `onEvent`. Callers should use the message-type values expected by the chat protocol and avoid relying on a topic array's object identity.

## Integration Guidance

1. Set `enabled` only when the chat surface should receive live dialog events.
2. Supply a stable `dialogId` and a resolver that returns the current WebSocket URL.
3. Treat `isConnected` and `isSubscribed` as separate indicators: a connection may exist before subscriptions are established.
4. Keep `onEvent` focused on validation and state updates; transport-level JSON parsing is already handled by the hook.
5. Use `reconnectionCount` to trigger diagnostics or refresh logic that should run after a reconnect.
6. Ensure the server publishes subjects matching `chat.<dialogId>.<topic>`.
7. Do not manually create a second subscription set for the same dialog unless the application intentionally needs a separate consumer.

## Testing and Troubleshooting

When diagnosing missing dialog events, check the following in order:

- The hook is enabled and `getNatsWsUrl()` returns a non-empty URL.
- The URL uses the expected WebSocket scheme and endpoint path.
- `isConnected` becomes true before evaluating subscription problems.
- `isSubscribed` becomes true for the intended dialog.
- The server subject matches the exact dialog ID and topic suffix.
- The event payload is valid JSON encoded as message bytes.
- A reconnect is not occurring during the suspected delivery interval.
- The host is not changing the dialog ID or topic content unintentionally.

The implementation currently ignores invalid JSON and suppresses unsubscribe failures, so transport logs and application-level instrumentation may be needed to distinguish malformed payloads from absent publications.

## Related Source Components

The following symbols are used directly by this module and are documented by their source implementation:

- `useNatsDialogSubscription` — the React hook described here.
- `buildNatsWsUrl` — WebSocket URL construction helper in the same source file.
- `acquireClient` and `releaseClient` — shared-client ownership operations imported from the library NATS layer.
- `startConnectionLifecycle` — connection status and reconnect orchestration imported from the library NATS layer.
- `NatsMessageType`, `NatsConnectionSource`, `UseNatsDialogSubscriptionOptions`, and `UseNatsDialogSubscriptionReturn` — chat transport types imported by the hook.

For exact signatures and implementation changes, consult the [verified source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-nats-dialog-subscription.ts).

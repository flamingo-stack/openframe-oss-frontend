# Nats Dialog Subscription Hooks

The Nats Dialog Subscription Hooks module provides the React hook used to receive live dialog events over a NATS WebSocket connection. It manages a shared client, connection lifecycle, reconnect behavior, dialog-scoped subscriptions, message decoding, and React-facing connection state.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-nats-dialog-subscription.ts). In this repository it is runtime functionality used by the web application rather than a locally defined frontend module.

## Responsibilities

Nats Dialog Subscription Hooks coordinates four concerns:

- Resolving the NATS WebSocket endpoint from the host application's API configuration.
- Acquiring and releasing a URL-keyed shared NATS client.
- Starting a connection lifecycle that reports connection, disconnection, protocol-error, and reconnect events.
- Subscribing to one or more subjects for a dialog and forwarding JSON payloads to the host callback.

The hook deliberately keeps callback, URL, configuration, topic, and dialog references current without making their object identities connection dependencies. This prevents inline callbacks or arrays from repeatedly tearing down a healthy connection and creating gaps in event delivery.

## Architecture Overview

```mermaid
flowchart LR
    Host["Chat Host"] --> Hook["useNatsDialogSubscription"]
    Hook --> Url["buildNatsWsUrl"]
    Hook --> Shared["Shared NATS Connection"]
    Shared --> Client["NATS WebSocket Client"]
    Client --> Subjects["chat.dialogId.topic Subjects"]
    Subjects --> Decode["Decode Bytes and Parse JSON"]
    Decode --> Event["onEvent Payload and Message Type"]
    Shared --> Lifecycle["Connection Lifecycle"]
    Lifecycle --> State["isConnected and Reconnection Count"]
```

The hook is a consumer of the frontend core NATS layer. The shared connection layer owns client creation and URL-level reference counting, while this hook owns dialog-level subscriptions and the React state derived from the connection lifecycle.

## Main API

### `useNatsDialogSubscription`

`useNatsDialogSubscription(options)` returns the current connection and subscription status:

| Return value | Meaning |
| --- | --- |
| `isConnected` | The shared NATS client currently reports an active connection. |
| `isSubscribed` | At least one requested dialog subject has been subscribed successfully. |
| `reconnectionCount` | Number of successful connections after the first connection for this hook instance. |

The options interface is exported by the frontend core chat API types. The implementation consumes these options:

| Option | Purpose |
| --- | --- |
| `enabled` | Enables or disables the connection and subscription effects. |
| `dialogId` | Identifies the dialog used to build NATS subjects. An empty value prevents subscription. |
| `topics` | Message types to subscribe to. It defaults to `['message']`. |
| `onEvent` | Receives the parsed JSON payload and the topic message type. |
| `onConnect` | Runs after a connection status changes to `connected`. |
| `onDisconnect` | Runs after a disconnect or close status. |
| `onSubscribed` | Runs after the requested topic subscriptions are created. |
| `onBeforeReconnect` | Runs before the shared lifecycle begins a reconnect attempt. |
| `getNatsWsUrl` | Resolves the current WebSocket URL. It is evaluated during render so the effect depends on the resolved URL rather than callback identity. |
| `clientConfig` | Optional NATS client identity and credentials. Defaults are `openframe-frontend`, `machine`, and an empty password. |
| `reconnectionBackoff` | Optional backoff configuration forwarded to the connection lifecycle. |

The hook does not expose subscription handles. Consumers control subscriptions through `enabled`, `dialogId`, and `topics`, and receive data through `onEvent`.

## WebSocket URL Construction

`buildNatsWsUrl(apiBaseUrl, options)` is a utility exported alongside the hook. It creates a WebSocket URL from an API base URL:

- `source: 'dashboard'` selects `/ws/nats-api`.
- Other sources select `/ws/nats`.
- `https:` is converted to `wss:`.
- Other URL protocols are converted to `ws:`.
- When both `includeAuthParam` and `token` are provided, the token is added as the `authorization` query parameter.

```typescript
const wsUrl = buildNatsWsUrl(apiBaseUrl, {
  token,
  includeAuthParam: true,
  source: 'dashboard',
});
```

The URL is resolved synchronously on each render, but the connection effect depends on the resulting URL string. A newly allocated `getNatsWsUrl` callback therefore does not reconnect the client when it still resolves to the same endpoint.

## Connection Management

When `enabled` is true and a non-empty URL is available, the hook calls the frontend core NATS `acquireClient` function. The client is shared by URL, so multiple consumers can reuse the same underlying connection. When the hook becomes disabled, changes URL, unmounts, or stops its effect, it calls `releaseClient` for the previously acquired URL.

The hook starts `startConnectionLifecycle` for the acquired shared connection. Its lifecycle policy is:

- `connected` sets `isConnected` to true and invokes `onConnect`.
- The first successful connection establishes the baseline. Later successful connections increment `reconnectionCount`.
- `closed` and `disconnected` set both connection and subscription state to false, tear down dialog subscriptions, and invoke `onDisconnect`.
- `error` logs the NATS protocol event and does not itself invoke the disconnect callback.
- Reconnect attempts use the supplied backoff and obtain a fresh URL through the latest `getNatsWsUrl` reference.

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Acquiring: enabled and URL available
    Acquiring --> Connected: client reports connected
    Connected --> Subscribed: dialog and topics are ready
    Subscribed --> Connected: subscriptions removed
    Connected --> Reconnecting: closed or disconnected
    Subscribed --> Reconnecting: closed or disconnected
    Reconnecting --> Connected: reconnect succeeds
    Connected --> Disabled: disabled or URL removed
    Subscribed --> Disabled: unmount or URL change
```

## Dialog Subscription Flow

For a valid `dialogId`, the hook creates one byte subscription per topic using the subject format:

```text
chat.<dialogId>.<topic>
```

Each NATS message is handled as follows:

1. Read the byte payload from the NATS message.
2. Decode it with `TextDecoder`.
3. Parse the decoded string as JSON.
4. Invoke `onEvent(parsedPayload, messageType)`.
5. Ignore malformed JSON and decoding failures so one invalid event does not break the subscription callback.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Hook as Subscription Hook
    participant Nats as NATS WebSocket
    participant Handler as Event Handler

    Host->>Hook: Provide enabled, dialogId, and topics
    Hook->>Nats: Subscribe to chat.dialogId.topic
    Nats-->>Hook: Byte message
    Hook->>Hook: Decode bytes and parse JSON
    Hook->>Handler: onEvent(payload, messageType)
    Nats-->>Hook: Disconnected status
    Hook->>Hook: Abort and unsubscribe dialog subscriptions
    Hook->>Nats: Reconnect through shared lifecycle
```

The requested topic list is keyed by content with `topics.join(',')`, not by array identity. This allows callers to pass an inline topic array without causing subscription churn on every render. The hook also mirrors topics and connection state after commit, avoiding reads from values produced by a discarded concurrent render.

## Dialog and Topic Changes

A subscription is recreated when the dialog ID changes or when the topic content changes. Before creating the replacement set, the hook:

- Unsubscribes all existing handles.
- Clears the subscription map.
- Aborts the previous `AbortController`.
- Resets the last subscribed dialog marker.

If `dialogId` is missing or `enabled` is false, all dialog subscriptions are removed and `isSubscribed` becomes false. If the connection is not ready when the dialog effect runs, a second effect listens for `isConnected` and creates the subscriptions once the client becomes available.

The current dialog reference prevents a delayed connection callback from subscribing to an obsolete dialog. The subscription callback itself reads the latest `onEvent` reference, so changing the event handler does not require rebuilding NATS subscriptions.

## Cleanup and Failure Boundaries

Cleanup is performed at both connection and dialog scopes:

- **Connection cleanup:** stops the lifecycle, clears connection and subscription state, unsubscribes dialog topics, aborts pending operations, and releases the shared client.
- **Dialog cleanup:** aborts the dialog controller, unsubscribes topic handles, clears the handle map, and resets the last subscribed dialog ID.
- **Individual unsubscribe errors:** are caught and ignored during cleanup, making teardown best effort.
- **Message parse errors:** are caught and ignored, preventing malformed payloads from escaping through the event callback.

A disconnect intentionally clears the existing dialog subscriptions before reconnecting. Once the lifecycle reports a new connected state, the subscription effect can recreate the subjects for the current dialog and topics.

## Dependency Boundaries

The module is assembled from the following frontend core areas:

| Dependency | Role |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core` NATS shared connection layer | Provides `acquireClient`, `releaseClient`, NATS client types, message types, and `startConnectionLifecycle`. |
| Frontend core chat API types | Defines the hook options, return shape, dialog message types, and connection source types. |
| React | Provides `useEffect`, `useRef`, and `useState` for lifecycle, stable mutable references, and observable status. |
| Browser WebSocket and URL APIs | Support the NATS WebSocket transport and URL/protocol conversion in `buildNatsWsUrl`. |

The consuming application supplies the API base URL, authentication material when required, dialog ID, topic list, and event handling policy. The hook does not persist events, replay missed messages, or transform domain payloads beyond JSON parsing.

## Operational Considerations

- Keep `dialogId` stable for the intended conversation. Changing it deliberately replaces all dialog subjects.
- Set `enabled` to false when the chat surface should not hold a live connection.
- Treat `isSubscribed` as a readiness signal for live topic delivery, not as proof that historical events have been loaded.
- Ensure the server publishes JSON payloads on the expected `chat.<dialogId>.<topic>` subjects.
- Use `onBeforeReconnect` when the host must refresh authentication or reset UI state before a reconnect attempt.
- Avoid putting application work that can throw directly in `onEvent` without its own error boundary. The hook protects JSON parsing, but it does not catch exceptions thrown by the consumer callback.
- Because disconnect cleanup removes subscriptions, consumers that need catch-up behavior must coordinate with a separate history or catch-up mechanism.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library:

- [Nats dialog subscription hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-nats-dialog-subscription.ts)
- [Shared NATS connection source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/nats/shared-connection.ts)
- [Chat API type definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/api.types.ts)

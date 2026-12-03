# Nats Provider

The Nats Provider module supplies React components and hooks for sharing a managed NATS WebSocket client through the component tree. It coordinates URL discovery, shared connection ownership, connection status, reconnection, terminal failures, and cleanup while delegating transport behavior to the NATS core and shared-connection modules.

The implementation is provided by the OpenFrame Frontend Core library rather than this application repository. See the verified source file: [nats-provider.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/nats/nats-provider.tsx).

## Purpose and Scope

Nats Provider is the React integration boundary for NATS-backed features. It does not define NATS subjects, message schemas, or application-specific authorization. Instead, it exposes a ready-to-use `NatsClient` and connection state to descendants.

Its responsibilities are to:

- Resolve the current WebSocket URL through the caller-supplied `getWsUrl` function.
- Acquire one shared connection for a URL and release it when the provider no longer uses it.
- Start and stop the shared connection lifecycle.
- Surface connection state and reconnection information through React context.
- Allow authentication or token-refresh logic to participate before reconnect attempts.
- Re-run URL resolution when the caller changes `urlRevision`.
- Fail loudly for required consumers and safely return `null` for optional consumers.

The provider is client-only code. It uses React effects, state, refs, and context and must therefore run in a browser-capable client component boundary.

## Architecture Overview

Nats Provider is a thin orchestration layer over two library services: the NATS client and the shared-connection lifecycle.

```mermaid
flowchart TD
    App["Application Root"] --> Provider["Nats Provider"]
    Provider --> Context["Nats Context"]
    Context --> Required["useNats"]
    Context --> Optional["useOptionalNats"]
    Provider --> Shared["Shared Connection"]
    Shared --> Client["Nats Client"]
    Client --> Transport["NATS WebSocket Transport"]
    Provider --> Auth["URL and Reconnect Callbacks"]
```

The provider receives the URL and lifecycle policy from its parent. The shared-connection layer owns connection reuse and retry coordination. The NATS client exposes publish, request, subscription, JetStream, and status APIs to downstream features.

## Public Components and Types

All public definitions below come from `src/nats/nats-provider.tsx` in the OpenFrame Frontend Core library.

### NatsProviderProps

`NatsProviderProps` configures the provider:

| Property | Type | Purpose |
| --- | --- | --- |
| `children` | `ReactNode` | Descendant application content that can consume the context. |
| `getWsUrl` | `() => string \| null` | Returns the current NATS WebSocket URL, or `null` when unavailable. |
| `onBeforeReconnect` | `NatsBeforeReconnect` | Optional callback invoked before a reconnect dial. It may return a reconnect verdict. |
| `clientConfig` | `AcquireClientOptions` | Optional client identity, credentials, timeout, ping, and liveness settings. |
| `reconnectionBackoff` | `NatsReconnectionBackoff` | Optional fast-retry and exponential-backoff settings. |
| `urlRevision` | `unknown` | Change this value to re-evaluate `getWsUrl`. It is useful when authentication state changes. |

The provider intentionally does not subscribe to authentication state. The caller must update `urlRevision` when a URL may have changed or become available.

### NatsContextValue

`NatsContextValue` is the value returned by both hooks:

| Property | Meaning |
| --- | --- |
| `client` | The shared `NatsClient`, or `null` while no URL is available or after cleanup. |
| `status` | Current connection status. The provider initializes it as `closed`, reports `connecting`, `connected`, `disconnected`, and preserves the underlying status model except that `error` events are not promoted to the provider state. |
| `isReady` | `true` only when `status` is `connected` and `client` is non-null. |
| `reconnectionCount` | Number of successful reconnections after the first successful connection. |
| `terminal` | Whether a terminal reconnect verdict stopped retrying. |

`isReady` is the safest readiness check for application work. A non-null client alone does not guarantee an active socket.

### useNats

`useNats()` returns `NatsContextValue`. It throws an error when rendered outside `NatsProvider`, making incorrect provider placement visible during development and testing.

Use this hook when the feature requires NATS access:

```tsx
const { client, isReady, status } = useNats();

if (!isReady || !client) {
  return <ConnectionStatus status={status} />;
}

client.publishJson('events.example', { kind: 'ready' });
```

The example illustrates the readiness contract; subject names and payloads remain application-specific.

### useOptionalNats

`useOptionalNats()` returns the same context value or `null` when no provider is present. It is appropriate for reusable UI that can enhance itself with live NATS data but must also work in static, isolated, or test environments.

```tsx
const nats = useOptionalNats();

if (!nats?.isReady || !nats.client) {
  return <StaticFallback />;
}

return <LivePanel client={nats.client} />;
```

## Connection Acquisition and Ownership

When a valid URL is available, the provider calls `acquireClient(wsUrl, clientConfig)`. The shared-connection layer caches connections by URL and increments a reference count. Multiple providers or feature surfaces using the same URL share the same client rather than opening independent sockets.

When the URL is unavailable, or when the provider changes to another URL, the old URL is released. Releasing decrements the shared reference count. Once the count reaches zero, the shared layer closes and removes the connection after its close grace period unless another consumer acquires it first.

```mermaid
sequenceDiagram
    participant Parent as "Application"
    participant Provider as "Nats Provider"
    participant Shared as "Shared Connection"
    participant Client as "Nats Client"

    Parent->>Provider: Render with getWsUrl
    Provider->>Provider: Resolve WebSocket URL
    Provider->>Shared: acquireClient(url)
    Shared->>Client: Reuse or create client
    Provider->>Shared: startConnectionLifecycle
    Shared->>Client: connect
    Client-->>Provider: connected status
    Provider-->>Parent: Context with isReady true
    Parent->>Provider: Change urlRevision or unmount
    Provider->>Shared: stop lifecycle
    Provider->>Shared: releaseClient(url)
    Shared-->>Client: Close after grace period if unowned
```

A provider holds the URL it acquired in `heldUrlRef`. This prevents releasing the wrong URL and allows a URL transition to detach the old connection before acquiring the new one.

## Initial Connection Flow

The effect that manages the connection runs when `urlRevision` changes. Callback and policy values are stored in refs so the active lifecycle can see current functions and options without restarting merely because a parent recreated a callback.

The initial flow is:

1. Call the current `getWsUrl` function.
2. If it returns `null` or an empty value, release any held connection, clear the client, and set status to `closed`.
3. If the URL differs from the held URL, release the previous connection.
4. Acquire the shared connection for the new URL.
5. Set the client immediately and initialize status to `connected` or `connecting` based on the client's current state.
6. Start the shared connection lifecycle.
7. Update the context when status or terminal events occur.

```mermaid
flowchart TD
    Start["Effect runs"] --> Resolve["Resolve current WebSocket URL"]
    Resolve --> Available{{"URL available?"}}
    Available -->|"No"| Close["Release held client and report closed"]
    Available -->|"Yes"| Changed{{"URL changed?"}}
    Changed -->|"Yes"| Release["Release previous URL"]
    Changed -->|"No"| Acquire["Acquire shared client"]
    Release --> Acquire
    Acquire --> State["Set connecting or connected"]
    State --> Lifecycle["Start connection lifecycle"]
    Lifecycle --> Events["Consume status and terminal events"]
```

## Reconnection Behavior

The shared lifecycle listens to client status events and schedules retries for retryable outages. It prevents duplicate retry loops when several consumers share one connection and hands retry ownership to another active lifecycle when the current owner stops.

The provider contributes three pieces of policy:

- `onBeforeReconnect` can refresh credentials or decide that retrying is no longer appropriate.
- `reconnectionBackoff` controls fast retries and exponential delay limits.
- `getWsUrl` is called again before a dial so a refreshed URL can replace an expired one.

A reconnect callback may return a terminal verdict. When that happens, the shared connection stops retrying, the provider reports `terminal: true`, and `status` remains `disconnected`. A later provider re-acquisition caused by a changed `urlRevision` can reset the terminal state for that provider, while an already-held shared connection remains terminal until ownership is released as defined by the shared-connection layer.

Successful connection events reset the shared failure state. `reconnectionCount` is incremented only when a connection succeeds after the provider has previously observed a successful connection; the initial connection does not count as a reconnection.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Connecting: URL becomes available
    Connecting --> Connected: Connection succeeds
    Connecting --> Disconnected: Initial dial fails
    Connected --> Disconnected: Transport becomes unavailable
    Disconnected --> Connecting: Retry is scheduled
    Connecting --> Connected: Retry succeeds
    Disconnected --> Terminal: Reconnect verdict is terminal
    Terminal --> Closed: Provider releases connection
    Connected --> Closed: Provider cleanup
```

## Status and Error Semantics

The provider deliberately ignores status events whose status is `error` when updating its React state. This avoids treating a transient error notification as a stable connection state. Consumers should use `status`, `isReady`, and `terminal` together:

- `status === 'connected'` and `isReady === true` indicate normal use.
- `status === 'connecting'` indicates an active or pending initial/retry connection.
- `status === 'disconnected'` indicates that the client is not ready and the lifecycle may retry.
- `status === 'closed'` indicates that no provider-owned URL is currently active or cleanup has completed.
- `terminal === true` indicates that the lifecycle will not continue reconnecting until the connection is re-acquired under the applicable ownership rules.

The provider does not expose reconnect exceptions directly through context. Reconnect callback failures are handled by the lifecycle, which continues according to its retry policy. Application-specific observability should be attached through the callback or the underlying client status API when appropriate.

## URL and Authentication Integration

`getWsUrl` is evaluated by the provider when its effect runs and again by the lifecycle before reconnect attempts. This supports URLs that depend on authentication or short-lived credentials without coupling the provider to a particular auth implementation.

A typical integration pattern is:

```tsx
<NatsProvider
  getWsUrl={() => authState.natsWebSocketUrl ?? null}
  urlRevision={authState.sessionRevision}
  onBeforeReconnect={async () => {
    await authState.refreshIfNeeded();
  }}
>
  <ApplicationRoutes />
</NatsProvider>
```

The provider does not infer whether an auth change occurred. The parent must change `urlRevision` when the URL becomes available, expires, or changes because of a session transition.

## Client Configuration

`clientConfig` is passed to `acquireClient` when a URL is acquired. Supported settings include:

- `name`: client name reported to NATS.
- `user` and `pass`: client credentials when required by the server.
- `connectTimeoutMs`: connection timeout.
- `pingIntervalMs`: liveness ping interval.
- `maxPingOut`: maximum unanswered pings before the client treats the connection as unhealthy.

Because configuration belongs to the acquired shared connection, changing it should be coordinated with a URL or `urlRevision` transition when a new acquisition is required. Merely recreating the options object does not restart the provider effect.

## Reconnection Backoff Configuration

`reconnectionBackoff` supports the following controls:

| Option | Meaning |
| --- | --- |
| `fastRetries` | Number of fast retry attempts before exponential delays begin. |
| `fastRetryDelayMs` | Delay used for fast retries. |
| `initialDelayMs` | Base delay for the exponential phase. |
| `maxDelayMs` | Maximum delay for an individual retry. |
| `multiplier` | Per-attempt exponential multiplier. |

If omitted, the shared lifecycle supplies its defaults. The lifecycle also applies outage pausing, online and visibility signals, and retry ownership coordination. These behaviors are implementation details of the shared-connection module and are not duplicated in the provider.

## Cleanup and React Lifecycle

The provider cleanup function stops the lifecycle, releases the held URL, clears the client, restores `closed`, and resets `terminal`. Cleanup runs when `urlRevision` changes and when the provider unmounts.

The provider uses refs for callbacks and options because changing function identity should not tear down a live connection. It uses memoization for the context value so descendants receive a stable object when no exposed state has changed.

Consumers should unsubscribe from NATS subscriptions in their own feature effects. The provider manages the shared client lifecycle, but it does not know which subjects individual descendants subscribe to.

## Dependency Relationships

Nats Provider depends directly on:

- `NatsClient` and `NatsStatus` from the NATS core module for transport access and status representation.
- `acquireClient` and `releaseClient` from the shared-connection module for URL-keyed ownership and delayed closure.
- `startConnectionLifecycle` from the shared-connection module for connection attempts, retries, status propagation, and terminal handling.
- React context and lifecycle primitives for dependency injection into the component tree.

The resulting dependency direction is:

```mermaid
flowchart LR
    Provider["Nats Provider"] --> Core["NATS Core"]
    Provider --> Shared["Shared Connection"]
    Shared --> Core
    Consumer["Feature Consumer"] --> Provider
    Consumer --> ClientApi["Publish, Request, Subscribe, JetStream"]
    ClientApi --> Core
```

Nats Provider is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by the frontend application. The provider itself is not an application-level NATS protocol definition; it is the reusable runtime boundary that makes the library's NATS client available to application features.

## Operational Guidance

### Use `isReady` Before Sending Messages

Do not assume that a non-null client is connected. Gate publish, request, and subscription setup on `isReady`, or make the feature explicitly handle a client that is still connecting.

### Keep URL Resolution Pure

`getWsUrl` should quickly return the current URL or `null`. Token refresh and other asynchronous work belongs in `onBeforeReconnect`, not in the synchronous URL getter.

### Drive Auth Changes with `urlRevision`

Update `urlRevision` when authentication changes the URL or makes NATS available. Without that change, the provider does not re-run its acquisition effect merely because external auth state changed.

### Treat Terminal State as Actionable

A terminal state is different from an ordinary temporary disconnect. Present an appropriate offline or re-authentication state and trigger a deliberate re-acquisition when the session or URL has been repaired.

### Avoid Unnecessary Provider Remounts

Place the provider at the broadest stable application boundary that needs NATS. Remounting it unnecessarily releases and reacquires shared ownership and can reset visible connection state.

## Testing Considerations

Tests for consumers should cover both provider modes:

- Required consumers should verify that `useNats` throws outside the provider.
- Optional consumers should verify that `useOptionalNats` returns `null` without a provider.
- Ready consumers should render only after `status` is `connected` and `client` is non-null.
- URL-unavailable states should verify `closed` status and a null client.
- URL changes should verify release of the old connection and acquisition of the new one.
- Reconnect tests should distinguish the first connection from later successful reconnections.
- Terminal verdict tests should verify `terminal: true` and `disconnected` status.
- Cleanup tests should verify that lifecycle stop and client release occur on unmount.

Tests should mock the shared-connection boundary rather than duplicating transport behavior. Transport-level behavior belongs to the NATS core and shared-connection implementations.

## Summary

Nats Provider turns the shared NATS runtime into a React context contract. It resolves the current WebSocket endpoint, acquires a URL-keyed client, starts coordinated connection management, and exposes a small state model through `useNats` and `useOptionalNats`. Its main integration requirements are a reliable synchronous URL getter, an explicit URL revision signal for external auth changes, and consumer logic that treats readiness and terminal state separately from client existence.

# Openframe Frontend Core Nats

## Purpose

The Openframe Frontend Core Nats module is the browser and Tauri-facing messaging boundary used by the frontend for NATS request/reply, publish/subscribe, and JetStream live streams. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application.

The module deliberately uses `nats.ws` through a lazy browser-only import. This keeps server bundles safe to import while ensuring that all runtime connections use WebSockets. The module also adds the application-specific lifecycle behavior that a raw NATS connection does not provide: shared connections, coordinated reconnect ownership, backoff and pause policies, React context, and automatic subscription restoration.

## Module Scope

The module tree places this functionality alongside the following related areas:

- `nats-core`: the upstream Rust NATS client surface and its JetStream, service, subject, header, option, and connection primitives.
- `openframe-common-core`: shared authentication and connection helpers, including token and reconnect-related utilities.
- `openframe-frontend-core-hooks`: higher-level frontend hooks, including `useNatsClient` and NATS-specific chat hooks.
- `openframe-frontend-core-chat-protocol`: message and stream contracts that can be transported over NATS.
- `openframe-frontend-core-types`: shared application and chat types used to interpret payloads.

The directly documented implementation is the frontend NATS layer in the upstream library:

- [`nats-provider.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/nats/nats-provider.tsx)
- [`nats.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/nats/nats.ts)
- [`shared-connection.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/nats/shared-connection.ts)
- [`use-nats-subscription.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/nats/use-nats-subscription.ts)

## Architecture Overview

```mermaid
flowchart LR
    App["Frontend Application"] --> Provider["NatsProvider"]
    Provider --> Shared["Shared Connection Registry"]
    Shared --> Client["NatsClient Wrapper"]
    Client --> WebSocket["nats.ws WebSocket Transport"]
    Client --> Core["NATS Core Subjects"]
    Client --> JetStream["JetStream Ordered Consumer"]
    Provider --> Hook["useNatsSubscription"]
    Hook --> Client
    Hook --> Chat["Chat and Domain Hooks"]
```

### Layer Responsibilities

| Layer | Primary responsibility | Key components |
| --- | --- | --- |
| Client API | Provides typed publish, request, subscription, status, and JetStream operations | `NatsClient`, `createNatsClient`, option and handle interfaces |
| Shared connection | Ensures one connection per WebSocket URL and coordinates lifecycle ownership | `SharedConnection`, `acquireClient`, `releaseClient`, `startConnectionLifecycle` |
| React provider | Makes a shared client and connection state available to a component subtree | `NatsProvider`, `NatsContextValue`, `useNats` |
| Subscription hook | Attaches and restores a core NATS subscription as readiness or reconnection state changes | `useNatsSubscription`, `UseNatsSubscriptionReturn` |
| Upstream transport | Performs browser WebSocket communication and JetStream protocol operations | `nats.ws`, pinned transitively by the frontend core library |

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant UI as "React Application"
    participant Provider as "NatsProvider"
    participant Registry as "Shared Connection Registry"
    participant Client as "NatsClient"
    participant Server as "NATS Server"

    UI->>Provider: Render with getWsUrl
    Provider->>Registry: acquireClient(wsUrl)
    Registry->>Client: Create or reuse client
    Provider->>Client: startConnectionLifecycle
    Client->>Server: Connect over WebSocket
    Server-->>Client: Connected status
    Client-->>Provider: connected
    Provider-->>UI: isReady and client
    UI->>Client: Publish, request, or subscribe
    Client->>Server: NATS operation
    Server-->>Client: Message or response
    Client-->>UI: Decode payload and invoke handler
```

## Client API

### Connection Creation

`createNatsClient` accepts a `NatsClientOptions` object. The main options are:

- `servers`: one WebSocket URL or an array of URLs.
- `name`: the monitoring name for the connection.
- `token` or `user` and `pass`: supported NATS authentication choices.
- `reconnect`, `maxReconnectAttempts`, and `reconnectTimeWaitMs`: transport-level reconnect controls.
- `exponentialBackoff`: optional client-level exponential delay configuration with a cap and cryptographic jitter.
- `pingIntervalMs` and `maxPingOut`: keep-alive behavior.
- `inboxPrefix`: isolation for request/reply inboxes.
- `connectTimeoutMs`: connection timeout, defaulting to 15 seconds in the client wrapper.

The shared-connection layer normally disables the underlying automatic reconnect and delegates retry policy to `startConnectionLifecycle`. This prevents multiple React consumers from independently dialing the same endpoint.

### Browser Safety

The transport is imported lazily only when an operation needs it. `connect` first checks for a browser runtime and throws a clear error if `window` is unavailable. This allows the module to be imported by server-side bundles without attempting to initialize a WebSocket client on the server.

### Publish Operations

The client exposes three publish forms:

- `publishBytes(subject, payload, options?)` for raw `Uint8Array` data.
- `publishString(subject, payload, options?)` using the NATS string codec.
- `publishJson(subject, payload, options?)` using the NATS JSON codec.

`NatsPublishOptions.headers` accepts either a record of string values or native NATS headers. Record values are converted to native headers at the transport boundary.

Publish methods are fire-and-report operations. Transport or encoding failures are emitted through the status stream as `error` events rather than returned to the caller synchronously.

### Request and Reply

The request methods mirror the publish forms:

- `requestBytes` returns the native NATS message.
- `requestString` decodes the reply as text.
- `requestJson` decodes the reply into the requested response type.

`NatsRequestOptions.timeoutMs` defaults to 2 seconds. Request methods require an active connection and reject when the server does not answer within the configured timeout.

### Core Subscriptions

The client supports byte, string, and JSON subscriptions. Each subscription can specify:

- `queue` for queue-group load balancing.
- `max` to automatically stop after a message count.
- `signal` to cancel message iteration.

Each method returns a `NatsSubscriptionHandle` with the native subscription and an idempotent-style `unsubscribe` operation. The implementation also unsubscribes in its iterator cleanup path so errors and normal completion do not leave a live subscription behind.

## JetStream Ordered Subscriptions

`subscribeJetStreamOrdered` creates an ephemeral ordered consumer for a stream and filtered subject. It is intended for live tails that may need to replay retained history and detect recovery after a suspended or disconnected page.

`JetStreamOrderedSubscribeOptions` controls the behavior:

- `streamName` and `filterSubject` identify the stream view.
- `deliverPolicy: 'new'` starts with messages published after consumer creation.
- `deliverPolicy: 'byStartSequence'` replays from `optStartSeq`; an omitted or zero sequence starts at the earliest retained message.
- `inactiveThresholdMs` controls ephemeral consumer cleanup where the upstream client supports that setting.
- `signal` and the returned handle stop consumption.
- `onReplayComplete` reports completion of the initial creation backlog.
- `onCaughtUp` reports that the current consumer has drained its backlog and is the correct point to refetch persisted history after a gap.
- `onRecovered` reports that the ordered consumer was rebuilt after inactivity, missed heartbeats, or a sequence gap.

The distinction between `onReplayComplete` and `onCaughtUp` matters. A new publication may arrive while the original backlog is being delivered. Replay completion describes the initial creation backlog, while caught-up describes the consumer's current drain state. A recovered consumer can resume from its last delivered sequence, but messages that expired while it was absent cannot be recovered from the live tail alone; callers must refetch persisted history.

```mermaid
stateDiagram-v2
    [*] --> Creating
    Creating --> Replaying: Consumer created
    Replaying --> CaughtUp: Pending messages drained
    CaughtUp --> Recovering: Consumer recreated
    Recovering --> Replaying: Consumer resumes from last sequence
    Replaying --> CaughtUp: Backlog drained
    CaughtUp --> Closed: Abort or unsubscribe
    Replaying --> Closed: Abort or unsubscribe
```

Callback failures are isolated and reported with warnings or client error status. A callback cannot terminate the status watcher or the message-consumption loop for other lifecycle work.

## Shared Connection Management

### One Connection Per URL

The shared registry is keyed by WebSocket URL. Two surfaces using different endpoints can remain connected simultaneously, while consumers using the same endpoint share one `NatsClient` and one connection lifecycle.

`acquireClient` increments a reference count. `releaseClient` decrements it and schedules a delayed close, using a three-second grace period by default. A new acquire during that period cancels the close, which avoids needless connect and close churn during React remounts or route transitions.

The legacy `getSharedConnection` accessor returns the first live connection and is mount-order dependent when multiple URLs are active. URL-specific consumers should use `getSharedConnectionFor` instead.

### Lifecycle Ownership

Every lifecycle registers a retry scheduler with the shared connection. Only `retryOwner` schedules the actual reconnect timer. If that owner stops, `handOffRetry` transfers responsibility to a surviving lifecycle. This prevents:

- duplicate dials from multiple consumers,
- competing backoff schedules,
- cancellation of another consumer's retry timer during effect cleanup, and
- a dead connection after a component that happened to own the retry loop unmounts.

The connection stores failed-dial count, pause state, terminal state, and retry timers so a successor inherits the outage history rather than restarting at the fast tier.

### Retry and Pause Policy

`NatsReconnectionBackoff` supports fast retries followed by exponential delays. The default lifecycle values include a one-second initial delay, a 30-second cap, and a multiplier of two. After five consecutive failed dials, the lifecycle pauses for approximately five minutes with jitter. Visibility and online events can end a pause early, but not during the minimum pause-resume window.

`onBeforeReconnect` can return one of three verdicts:

- `continue` or no value: perform the dial.
- `pause`: suspend dialing according to the pause policy.
- `terminal`: stop dialing until a fresh acquire occurs, useful when the tenant or endpoint cannot return.

A terminal connection remains disconnected and exposes `terminal` through the provider so callers can distinguish a deliberate stop from an outage that is still being retried.

## React Provider

`NatsProvider` is the component boundary for connection ownership. It accepts:

- `getWsUrl`, which returns the current WebSocket URL or `null` when unavailable.
- `clientConfig` for shared client connection parameters.
- `reconnectionBackoff` for lifecycle retry tuning.
- `onBeforeReconnect` for refresh or policy decisions.
- `urlRevision`, an external revision that causes the provider to reevaluate `getWsUrl`.

The provider does not subscribe to authentication state itself. An application must change `urlRevision` when authentication or tenant state changes so the URL is reevaluated.

`NatsContextValue` contains:

- `client`: the shared client or `null`.
- `status`: the current lifecycle status.
- `isReady`: true only when status is `connected` and a client exists.
- `reconnectionCount`: incremented after a connection has been established once and later becomes connected again.
- `terminal`: true after a terminal reconnect verdict.

`useNats` requires a provider and throws when used outside one. The optional provider accessor returns `null` instead, which is useful for hooks that can operate without NATS.

## Automatic Subscription Hook

`useNatsSubscription` binds a core NATS subscription to provider readiness. It subscribes only when all of the following are true:

1. A provider client exists.
2. The provider reports `isReady`.
3. The subject is non-null and non-empty.
4. The hook is enabled.

The hook cleans up on subject, client, readiness, option, or component changes. It includes `reconnectionCount` in its effect dependencies, so a subscription is recreated after a successful reconnect rather than continuing to reference a dead transport.

The callback is kept in a ref. Changing the callback does not unnecessarily tear down and recreate the subscription, while the latest callback is still used for incoming messages.

`useNatsJsonSubscription` adds one client-side `TextDecoder`, parses JSON, and ignores malformed payloads. Both hooks return:

- `isSubscribed`, a readiness predicate for the active subscription conditions.
- `isReady`, the provider readiness state.

## Status Model

The public status vocabulary is:

| Status | Meaning |
| --- | --- |
| `connecting` | An initial connection attempt is in progress. |
| `connected` | The WebSocket is connected and usable. |
| `disconnected` | The transport is no longer usable. |
| `reconnecting` | The transport or lifecycle is preparing another attempt. |
| `closed` | The client has been explicitly closed or fully released. |
| `error` | An operation or transport reported an error. |

The wrapper maps exact `nats.ws` event values rather than matching event names by substring. In particular, a stale connection is mapped to `disconnected`, not `connected`, so consumers do not mistake a dead mobile or backgrounded socket for a successful reconnect.

## Error and Cleanup Behavior

The implementation follows several cleanup rules:

- Calling a client operation before `connect` throws a clear not-connected error.
- Closing aborts the status watcher, drains the NATS connection, closes the transport, and emits `closed`.
- Subscription iterators unsubscribe in `finally` blocks.
- JetStream aborts close the message iterator and remove the abort listener.
- Status listeners and user callbacks are isolated so one failing listener does not break the connection loop.
- Shared release delays close only when the URL has no remaining references.

These rules make the module safe for React effect cleanup, route changes, mobile visibility transitions, and multiple simultaneous frontend surfaces.

## Integration Guidance

Use the provider at the smallest application boundary that owns the NATS URL and authentication state. Pass a stable `getWsUrl` function where practical, and bump `urlRevision` when external auth or tenant state changes. Keep subject-specific behavior in subscription hooks or domain adapters rather than duplicating connection management.

For request/reply calls, select the payload representation that matches the contract: bytes for opaque data, strings for text protocols, and JSON for typed application messages. For live history, use JetStream ordered subscriptions with an explicit start sequence when the caller must not miss messages published immediately after subscription.

When a recovered JetStream consumer reports `onCaughtUp`, refetch persisted history before treating the live tail as complete. Recovery can resume the tail but cannot reconstruct messages that expired while the page was offline.

## Dependency and Delivery Context

This repository consumes the following pinned artifacts relevant to this module:

| Artifact | Version or source |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core` | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |
| `async_nats` | `0.53.1` from the NATS Rust Client repository |
| `openframe_common` | `v0.0.77` |

The frontend application is delivered through the repository's CI image workflow. The NATS frontend layer itself is library code assembled into the application at runtime; its source of truth is the upstream OpenFrame OSS Library files linked above.

## Component Reference

### Provider Components

- `NatsProviderProps`: provider configuration and URL revision contract.
- `NatsContextValue`: client, status, readiness, reconnection, and terminal state.
- `useNats`: required context accessor.

### Client Components

- `NatsClient`: publish, request, core subscription, JetStream, connection, and status API.
- `NatsClientOptions`: transport, authentication, keep-alive, timeout, and backoff options.
- `NatsPublishOptions` and `NatsRequestOptions`: headers and request timeout configuration.
- `NatsSubscriptionHandle` and `JetStreamSubscriptionHandle`: cancellation handles.
- `NatsStatusEvent`: normalized status notification.
- `JetStreamOrderedSubscribeOptions`: ordered consumer replay, recovery, and catch-up contract.
- `createNatsClient`: browser-safe client factory.

### Shared Lifecycle Components

- `AcquireClientOptions` and `ReleaseClientOptions`: shared registry acquisition and release configuration.
- `SharedConnection`: URL-keyed connection state and retry ownership.
- `ConnectionLifecycleOptions`: retry, status, terminal, and URL freshness behavior.
- `ConnectionLifecycleHandle`: lifecycle cleanup handle.
- `NatsReconnectionBackoff`: fast retry and exponential retry configuration.
- `acquireClient`, `releaseClient`, `getSharedConnection`, and `getSharedConnectionFor`: registry operations.
- `startConnectionLifecycle`: coordinated status observation and reconnect orchestration.

### Subscription Hook Components

- `UseNatsSubscriptionOptions`: subscription options plus the enabled flag.
- `UseNatsSubscriptionReturn`: readiness and subscription state.
- `useNatsSubscription`: automatic byte subscription and reconnect restoration.
- `useNatsJsonSubscription`: JSON decoding wrapper.

## Source and Ownership

The implementation documented here is owned by the OpenFrame OSS Library and consumed by this repository's frontend application. Refer to the linked upstream source files for line-level implementation details and changes. The repository graph records the frontend library dependency as the package source for this module and records the NATS Rust client as a separate upstream artifact used elsewhere in the application ecosystem.

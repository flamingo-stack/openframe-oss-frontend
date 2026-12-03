# Nats Shared Connection

The Nats Shared Connection module provides reference-counted, URL-scoped connection management for browser NATS clients. It is implemented in the OpenFrame Frontend Core library and used by applications in OpenFrame OSS Frontend through the published `@flamingo-stack/openframe-frontend-core` artifact.

The module solves three related problems:

- Multiple consumers can share one NATS client for the same WebSocket URL.
- Consumers using different URLs do not close or replace one another's connections.
- Reconnection is coordinated so only one lifecycle drives retries while all attached consumers continue receiving status updates.

Source implementation: [shared-connection.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/nats/shared-connection.ts).

## Module Context

Nats Shared Connection sits below provider and subscription code and above the underlying NATS client implementation. The module creates clients through the sibling `nats` core implementation, while higher-level providers and chat hooks attach connection lifecycles to observe status and drive recovery.

```mermaid
flowchart TD
    ConsumerA["NATS Provider"] --> Acquire["acquireClient(url)"]
    ConsumerB["Chat Subscription"] --> Acquire
    Acquire --> Registry["URL-keyed shared connection registry"]
    Registry --> Lifecycle["startConnectionLifecycle()"]
    Lifecycle --> Client["NATS Client"]
    Client --> Server["NATS WebSocket endpoint"]
    Lifecycle --> Status["Status callbacks"]
    Status --> ConsumerA
    Status --> ConsumerB
```

The implementation belongs to the OpenFrame Frontend Core library rather than the application repository. The frontend application consumes that library at the pinned package URL recorded for the repository's dependency graph.

## Responsibilities

### Connection Sharing

`acquireClient` creates at most one `NatsClient` per WebSocket URL while the connection remains in the registry. Every acquire increments `refCount`; callers release their reference with `releaseClient`.

The registry is a `Map<string, SharedConnection>`, so the URL is the connection identity. This is important when two surfaces use distinct endpoints, such as a client chat endpoint and a dashboard endpoint.

### Graceful Teardown

`releaseClient` decrements the reference count. When the count reaches zero, the module waits for a close grace period before removing the connection and closing its client. A new acquire during that period cancels the pending close.

The default close delay is 3 seconds. This accommodates short-lived component remounts and effect reruns without repeatedly creating and closing WebSocket connections.

### Coordinated Reconnection

`startConnectionLifecycle` attaches a status listener and establishes a retry participant. The first lifecycle attached to a connection becomes the retry owner. Later lifecycles observe status but do not create independent retry schedules.

When the owner stops, ownership can be handed to another lifecycle still attached to the same connection. Retry state is stored on `SharedConnection`, so ownership changes do not reset failure counts, pause state, or backoff progression.

### Terminal And Paused States

A reconnect callback can classify a connection as:

- `continue`: proceed with the retry attempt.
- `pause`: suspend dialing for a long pause, with visibility and online events able to resume it after the minimum pause interval.
- `terminal`: stop lifecycle dialing until a fresh acquire resets the terminal state.

The connection remains reported as `disconnected` in the terminal case. The `onTerminal` callback distinguishes a terminal connection from an outage that is still retrying.

## Architecture Overview

```mermaid
flowchart LR
    UrlA["NATS URL A"] --> ConnA["SharedConnection A"]
    UrlB["NATS URL B"] --> ConnB["SharedConnection B"]
    ConnA --> ClientA["NATS Client A"]
    ConnB --> ClientB["NATS Client B"]
    SurfaceOne["Consumer 1"] -->|"acquire and lifecycle"| ConnA
    SurfaceTwo["Consumer 2"] -->|"acquire and lifecycle"| ConnA
    SurfaceThree["Consumer 3"] -->|"acquire and lifecycle"| ConnB
    ConnA -->|"one retry owner"| RetryA["Retry loop A"]
    ConnB -->|"one retry owner"| RetryB["Retry loop B"]
```

Each URL has independent client configuration, reference counting, timers, lifecycle rosters, failure tracking, and terminal state. A consumer moving from one URL to another must stop observing the old URL and acquire the new URL.

## Core Types

### `SharedConnection`

`SharedConnection` is the mutable registry record for one URL. Its principal fields are:

| Field | Purpose |
| --- | --- |
| `wsUrl` | URL used as the registry key and client server address. |
| `client` | NATS client created by `createNatsClient`. |
| `refCount` | Number of active acquisitions. |
| `closeTimer` | Delayed teardown timer after the last release. |
| `retryTimer` | Connection-wide pending retry timer. |
| `retryOwner` | The lifecycle currently authorized to schedule retries. |
| `retrySchedulers` | Attached lifecycle scheduler functions, in attachment order. |
| `failedDials` | Failed dial count since the last healthy connection. |
| `lastDialError` | Last counted dial error, used to avoid duplicate counting. |
| `terminal` | Whether a terminal verdict has stopped dialing. |
| `pause` | Active pause metadata and its cleanup function. |
| `terminalListeners` | Callbacks notified when the connection becomes terminal. |

The retry timer and failure state are deliberately connection-wide. Keeping them in a lifecycle would allow simultaneous consumers to restart or duplicate the same retry sequence.

### `AcquireClientOptions`

`AcquireClientOptions` configures creation of a new client:

| Option | Default |
| --- | --- |
| `name` | `openframe-frontend` |
| `user` | `machine` |
| `pass` | Empty string |
| `connectTimeoutMs` | 10 seconds |
| `pingIntervalMs` | 30 seconds |
| `maxPingOut` | 3 |

The options are used when a URL has no existing registry entry. Acquiring an already-created connection increments its reference count and does not recreate the client.

### `ReleaseClientOptions`

`ReleaseClientOptions` contains the optional `delayMs` teardown delay. When omitted, the module uses `NATS_DEFAULTS.SHARED_CLOSE_DELAY_MS`.

### `NatsReconnectionBackoff`

`NatsReconnectionBackoff` controls retry delay calculation:

| Option | Meaning |
| --- | --- |
| `fastRetries` | Number of initial retries using a fixed delay. |
| `fastRetryDelayMs` | Delay for the fixed-delay phase. |
| `initialDelayMs` | Base delay for exponential retries. |
| `maxDelayMs` | Maximum single retry delay. |
| `multiplier` | Exponential multiplier per attempt. |

With the default configuration, the initial retry delay is 1 second, the multiplier is 2, and no single retry waits more than 30 seconds. A small random factor reduces synchronized retry timing.

### `ConnectionLifecycleOptions`

The lifecycle options require:

- `conn`: the record returned by `acquireClient`.
- `wsUrl`: the URL associated with that record.
- `getFreshUrl`: a callback that confirms the consumer still belongs to this URL.

Optional callbacks and policies include:

- `onBeforeReconnect`, which can refresh credentials or return a reconnect verdict.
- `onStatusChange`, called for status events and synthetic initial status notifications.
- `onTerminal`, called once for a lifecycle when the shared connection becomes terminal.
- `shouldRetryOn`, which defaults to retrying on `closed` and `disconnected`.
- `backoff`, which overrides retry timing defaults.

The returned `ConnectionLifecycleHandle` exposes `stop()`, which removes status observation and releases retry ownership when applicable.

## Connection Acquisition Flow

```mermaid
flowchart TD
    Start["Consumer requests URL"] --> Lookup["Look up URL in registry"]
    Lookup --> Existing{{"Connection exists?"}}
    Existing -->|"No"| Create["Create NATS client and registry record"]
    Existing -->|"Yes"| Cached{{"Reference count is zero?"}}
    Cached -->|"Yes"| Reset["Reset stale outage and terminal state"]
    Cached -->|"No"| Increment["Preserve shared state"]
    Create --> Increment
    Reset --> Increment
    Increment --> Cancel["Cancel pending close timer"]
    Cancel --> Return["Increment refCount and return record"]
```

A cached connection with active references preserves its retry history. A connection whose reference count reached zero is treated as a new ownership period if it is reacquired during the close grace period; its failure count and terminal state are reset.

## Release And Teardown Flow

```mermaid
flowchart TD
    Release["releaseClient(url)"] --> Find["Find registry record"]
    Find --> Count["Decrement refCount, never below zero"]
    Count --> Active{{"References remain?"}}
    Active -->|"Yes"| Keep["Keep client and retry state"]
    Active -->|"No"| Arm["Arm delayed close"]
    Arm --> Race{{"New acquire during delay?"}}
    Race -->|"Yes"| Keep
    Race -->|"No"| Remove["Remove URL from registry"]
    Remove --> CancelRetry["Clear retry timer and pause listeners"]
    CancelRetry --> Close["Close NATS client"]
```

Teardown checks object identity before deleting the registry entry. This prevents an old delayed callback from deleting a newer connection record for the same URL.

## Lifecycle And Retry Flow

A lifecycle attaches its scheduler to `retrySchedulers`. If no owner exists, that scheduler becomes `retryOwner`. Every status callback is delivered to the lifecycle's `onStatusChange` handler, while only the owner schedules a retry.

```mermaid
flowchart TD
    Event["Status event or failed dial"] --> Connected{{"Connected?"}}
    Connected -->|"Yes"| Healthy["Clear pause and reset failedDials"]
    Connected -->|"No"| Owner{{"Lifecycle owns retry loop?"}}
    Owner -->|"No"| Observe["Observe status only"]
    Owner -->|"Yes"| Armed{{"Retry timer already armed?"}}
    Armed -->|"Yes"| Wait["Keep existing timer"]
    Armed -->|"No"| Delay["Calculate backoff and pause wait"]
    Delay --> Run["Run retry callback"]
    Run --> Fresh{{"Still attached to same URL?"}}
    Fresh -->|"No"| Handoff["Release owner and hand off"]
    Fresh -->|"Yes"| Live{{"Client already connected?"}}
    Live -->|"Yes"| Healthy
    Live -->|"No"| Hook["Call onBeforeReconnect"]
    Hook --> Verdict{{"Verdict"}}
    Verdict -->|"terminal"| Terminal["Mark shared connection terminal"]
    Verdict -->|"pause"| Paused["Start pause and re-arm after pause"]
    Verdict -->|"continue"| Dial["Dial NATS client"]
    Dial --> Result{{"Dial succeeds?"}}
    Result -->|"Yes"| Healthy
    Result -->|"No"| Count["Count unique failure and schedule again"]
```

### Retry Ownership

Ownership is intentionally represented by the same function identity that appears in the scheduler roster. This avoids maintaining separate identities for ownership and handoff. `handOffRetry` walks the roster and invokes candidates until one successfully claims the loop.

A lifecycle gives up ownership when:

- It stops while the connection is unhealthy or a retry is pending.
- `getFreshUrl()` reports that the consumer moved to another URL.
- A reconnect callback finishes after the consumer has moved away.

The successor inherits the shared failure count and pause state.

### Retry Eligibility

The lifecycle validates all of the following before scheduling or executing a retry:

1. The lifecycle has not stopped.
2. The connection is not terminal.
3. The registry still maps the URL to the same connection object.
4. The consumer's fresh URL still equals the lifecycle URL.
5. No connection-wide retry timer is already armed.

These checks prevent stale effects, route changes, and URL changes from dialing an obsolete endpoint.

## Backoff, Pausing, And Failure Counting

The retry attempt uses `failedDials` as its backoff index. Fixed fast retries are optional; after that phase, the delay grows exponentially and is capped by `maxDelayMs`. The actual wait includes randomized jitter and any remaining pause duration.

The default operational values are:

| Constant | Value | Behavior |
| --- | ---: | --- |
| `SHARED_CLOSE_DELAY_MS` | 3,000 ms | Grace period before closing an unused client. |
| `CONNECT_TIMEOUT_MS` | 10,000 ms | Initial client connection timeout. |
| `PING_INTERVAL_MS` | 30,000 ms | NATS ping interval. |
| `MAX_PING_OUT` | 3 | Maximum outstanding pings. |
| `RETRY_INITIAL_DELAY_MS` | 1,000 ms | Initial exponential base. |
| `RETRY_MAX_DELAY_MS` | 30,000 ms | Maximum retry delay. |
| `RETRY_MULTIPLIER` | 2 | Exponential multiplier. |
| `PAUSE_AFTER_FAILURES` | 5 | Automatic pause threshold. |
| `PAUSE_MS` | 300,000 ms | Base automatic pause duration. |
| `PAUSE_MIN_RESUME_MS` | 30,000 ms | Minimum pause before visibility or online resume. |

Failure counting is deduplicated by error object identity. Multiple lifecycles can join the same in-flight `NatsClient.connect()` operation and receive the same rejection. Only the first lifecycle to process that error increments `failedDials`.

After five consecutive failed dials, the module enters an approximately five-minute pause with up to 20 percent jitter. The failure count is reduced to one below the threshold so the next probe can re-enter the pause quickly if the endpoint remains unavailable.

## Status Semantics

The module forwards client status events through `onStatusChange`. By default, only `closed` and `disconnected` schedule retries. Callers can override `shouldRetryOn` when a protocol-level `error` should also initiate recovery.

A synthetic `connected` status is emitted when a lifecycle attaches to an already-connected client. A synthetic `disconnected` status is emitted when attaching to a terminal or already-failing connection. Synthetic events allow newly mounted consumers to receive the current state without waiting for a future transport event.

A terminal connection still reports `disconnected`; terminal state is communicated through `onTerminal`. This separation keeps status values transport-oriented while exposing the stronger application-level meaning separately.

## Consumer Integration Pattern

A consumer should acquire a URL-scoped record, start a lifecycle, and release its reference during cleanup. The exact component or hook integration is application-specific, but the ownership model is stable:

```typescript
const conn = acquireClient(wsUrl, {
  name: 'openframe-frontend',
});

const lifecycle = startConnectionLifecycle({
  conn,
  wsUrl,
  getFreshUrl: () => currentWsUrl,
  onStatusChange: (status, event) => {
    // Update the consumer's connection state.
  },
  onBeforeReconnect: async ({ consecutiveFailures }) => {
    // Refresh credentials or classify the outage when needed.
    return consecutiveFailures > 5 ? 'pause' : 'continue';
  },
});

// On cleanup:
lifecycle.stop();
releaseClient(wsUrl);
```

The example describes the public lifecycle contract. Consumers should ensure cleanup uses the same URL and acquisition boundary, especially when a URL can change during a component's lifetime.

## Important Invariants

### One Client Per URL

The registry must never contain two active `SharedConnection` objects for the same URL during one ownership period. The URL-keyed map and identity checks enforce this invariant.

### One Retry Timer Per Connection

`retryTimer` belongs to the shared connection, not to an individual lifecycle. This prevents multiple consumers from consuming separate backoff slots or dialing the same socket simultaneously.

### One Retry Owner At A Time

Only `retryOwner` may schedule the connection's retry loop. Other lifecycles remain observers until ownership is handed to them.

### Fresh URL Validation

A lifecycle must not reconnect a URL after its consumer has moved elsewhere. `getFreshUrl` is checked both when a retry is armed and when it executes.

### Healthy State Resets Failure State

Any connected event calls `markHealthy`, which ends a pause and resets `failedDials` to zero. A later outage therefore starts a new failure sequence.

### Terminal State Requires Fresh Acquisition

A `terminal` verdict prevents further lifecycle dialing. The terminal flag is cleared only when a connection with zero references is acquired again, allowing a fresh consumer ownership period to retry.

## Legacy Accessor

`getSharedConnectionFor(url)` is the preferred lookup because it is deterministic and URL-specific. `getSharedConnection()` remains for compatibility with consumers of the former single-connection API, but when multiple URLs are connected it returns whichever live connection was acquired first. Its result therefore depends on mount order and should not be used for new URL-specific logic.

## Failure And Recovery Scenarios

### Two Consumers Share One Endpoint

Both consumers acquire the same URL and receive the same `SharedConnection`. The first lifecycle owns retries, while the second receives status events without scheduling another loop. Releasing one consumer leaves the connection open because `refCount` remains positive.

### Two Consumers Use Different Endpoints

Each URL receives an independent registry record and NATS client. Releasing or reconnecting one endpoint cannot close the other. This prevents a dashboard endpoint from invalidating an active chat endpoint, and vice versa.

### Retry Owner Unmounts During An Outage

The owner clears its timer, relinquishes ownership, and invokes `handOffRetry`. An attached survivor can claim the loop and continue from the shared failure count rather than restarting from the first retry.

### Consumer Changes URL During Token Refresh

When `onBeforeReconnect` completes, the lifecycle checks `getFreshUrl()` again. If the URL changed, it does not dial the old endpoint. It clears ownership and pushes the retry loop to a lifecycle that still services the old URL, if one exists.

### Connection Becomes Terminal

`markTerminal` clears pause and retry state, sets `terminal`, removes the retry owner, and notifies every registered terminal listener. Consumers receive the terminal callback while the transport status remains `disconnected`.

## Operational Guidance

- Use `getSharedConnectionFor` for URL-specific inspection; avoid the legacy first-entry accessor.
- Pair every successful `acquireClient` with one `releaseClient`.
- Stop a lifecycle before releasing its client reference.
- Keep `getFreshUrl` aligned with the URL used to acquire the connection.
- Use `onBeforeReconnect` for asynchronous credential refresh or application-specific outage classification.
- Use `shouldRetryOn` conservatively. Protocol errors that do not close the transport may not be recoverable through a reconnect.
- Do not create a second retry loop outside this module for the same `SharedConnection`.

## Dependency Boundary

Nats Shared Connection depends directly on the library's NATS core implementation for:

- `createNatsClient`.
- `NatsClient`.
- `NatsStatus`.
- `NatsStatusEvent`.

The shared module owns URL scoping, references, timers, lifecycle coordination, backoff, pausing, and terminal classification. The NATS core client owns the transport-level connection, status event source, connection promise sharing, and client close behavior.

## Summary

Nats Shared Connection is the coordination layer that turns independently mounted frontend consumers into a single, reliable connection topology. Its URL-keyed registry prevents cross-endpoint interference, reference counting avoids unnecessary socket churn, and connection-wide retry ownership prevents duplicate reconnect loops. Shared failure state, pause handling, terminal classification, and fresh-URL guards ensure that recovery continues correctly even as components mount, unmount, rerender, or move between endpoints.

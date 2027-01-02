# Jetstream Dialog Subscription Hooks

## Overview

The Jetstream Dialog Subscription Hooks module provides the React hook `useJetStreamDialogSubscription` for receiving live chat-dialog events from a NATS JetStream stream. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by the web application in this repository.

The hook coordinates four concerns in one lifecycle:

- Acquiring and releasing a shared NATS WebSocket client.
- Creating an ephemeral ordered JetStream consumer for one dialog subject.
- Resuming from the highest stream sequence already observed.
- Requesting a history catch-up when a connection, consumer, or browser-visibility gap may have caused missed events.

The implementation source is [use-jetstream-dialog-subscription.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-jetstream-dialog-subscription.ts).

## Module Context

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact, which this repository consumes from the OpenFrame OSS Library. The hook is a client-side React integration point: it does not render UI and it does not fetch persisted dialog history itself. Instead, it delivers decoded stream events and emits lifecycle notifications so the surrounding chat state can merge live data with its own history query.

Its NATS-facing implementation is assembled from the OpenFrame Frontend Core NATS layer:

- `acquireClient` obtains a shared client for the resolved WebSocket URL.
- `releaseClient` decrements the shared-client ownership and allows cleanup.
- `startConnectionLifecycle` observes connection status and manages reconnect behavior.
- `subscribeJetStreamOrdered` creates the ephemeral ordered consumer and reports replay, recovery, and catch-up milestones.

```mermaid
flowchart LR
    ChatHost["Chat Host"] --> Hook["useJetStreamDialogSubscription"]
    Hook --> SharedClient["Shared NATS WebSocket Client"]
    SharedClient --> Lifecycle["Connection Lifecycle"]
    Hook --> Consumer["Ephemeral Ordered Consumer"]
    Consumer --> Stream["CHAT_CHUNKS JetStream"]
    Consumer --> Events["Decoded Dialog Events"]
    Events --> ChatHost
    Hook --> History["Caller-Owned History Refetch"]
```

## Responsibilities And Boundaries

### Responsibilities

The hook:

1. Resolves the NATS WebSocket URL on every render while using the resolved string as the connection effect dependency.
2. Reuses an existing shared client when the URL is unchanged and connected.
3. Creates a filtered consumer for `chat.{dialogId}.{topic}`.
4. Starts from an explicit sequence, from the last observed sequence after recovery, or from new messages.
5. Decodes message bytes as UTF-8 JSON and adds stream metadata to the parsed event.
6. Reports connection, subscription, replay, recovery, and catch-up milestones through callbacks and counters.
7. Rebuilds the consumer after a real browser-visibility absence or an externally supplied resynchronization signal.
8. Aborts asynchronous subscription work and unsubscribes during cleanup.

### Non-Responsibilities

The hook does not:

- Persist received events.
- Load the initial dialog history.
- Decide how events are rendered.
- Deduplicate or merge the received event into application state.
- Retry JetStream protocol errors indefinitely.
- Treat every protocol error as a transport disconnect.

The caller should load persisted history independently and use `onCatchUpStart` or the returned counters to coordinate a refetch when the live tail may have a gap.

## Subscription Model

The default stream is `CHAT_CHUNKS`. The consumer filters one dialog and topic using the subject pattern:

```text
chat.{dialogId}.{topic}
```

The consumer is ephemeral and ordered, with no acknowledgements. Its delivery start is selected as follows:

| Condition | Delivery policy | Starting position |
| --- | --- | --- |
| A previously observed stream sequence exists | By start sequence | Highest observed sequence plus one |
| No observed sequence, but `optStartSeq` is provided | By start sequence | `optStartSeq` plus one |
| Neither sequence is available | New | Messages arriving after consumer creation |

This means the first subscription can be initialized from a caller-known history boundary, while a later consumer recreation resumes from the hook's own observed stream position.

```mermaid
flowchart TD
    Start["Subscription Effect"] --> HasObserved{{"Observed Stream Sequence?"}}
    HasObserved -->|"Yes"| Resume["Start At Highest Sequence Plus One"]
    HasObserved -->|"No"| HasOption{{"Initial Sequence Provided?"}}
    HasOption -->|"Yes"| Initial["Start At optStartSeq Plus One"]
    HasOption -->|"No"| Live["Deliver New Messages"]
    Resume --> Create["Create Ordered Consumer"]
    Initial --> Create
    Live --> Create
    Create --> Tail["Deliver Dialog Tail"]
```

## Inputs

The hook accepts an options object with the following behavior. The exact TypeScript option and return declarations are supplied by the OpenFrame Frontend Core chat types module.

| Input | Purpose |
| --- | --- |
| `enabled` | Enables connection, visibility monitoring, and subscription work. When false, active resources are released or torn down. |
| `dialogId` | Identifies the dialog used in the filtered subject. A missing value prevents subscription creation. |
| `streamName` | JetStream stream name. Defaults to `CHAT_CHUNKS`. |
| `topic` | The topic suffix used in the filtered subject. |
| `optStartSeq` | Optional initial stream sequence boundary. The consumer begins at this value plus one. |
| `onEvent` | Receives each valid JSON event and the topic. Stream metadata is added before this callback runs. |
| `onConnect` | Runs when the NATS lifecycle reports a connected state. |
| `onDisconnect` | Runs when the lifecycle reports a closed or disconnected state. |
| `onSubscribed` | Runs after the asynchronous JetStream subscription succeeds. |
| `onReplayComplete` | Runs when the underlying ordered subscription reports replay completion. |
| `onCatchUpStart` | Runs before replay begins when the hook believes a catch-up may be required. |
| `onBeforeReconnect` | Receives the lifecycle reconnect context before a transport reconnect. |
| `getNatsWsUrl` | Resolves the current NATS WebSocket URL. |
| `clientConfig` | Optional NATS credentials and client name. The default client name is `openframe-frontend-jetstream`, the default user is `machine`, and the default password is empty. |
| `reconnectionBackoff` | Optional backoff configuration passed to the connection lifecycle. |
| `inactiveThresholdMs` | Optional inactivity threshold passed to the JetStream subscription. |
| `resyncSignal` | Monotonic host-provided signal. An increase schedules a consumer rebuild and catch-up path. |

Callback references are updated in effects and read through refs. This lets callers provide changing callback identities without making the connection or consumer effects restart solely because a callback was recreated.

## Returned State

The hook returns four values:

| Return value | Meaning |
| --- | --- |
| `isConnected` | Whether the shared NATS client is currently connected. |
| `isSubscribed` | Whether a live subscription exists, additionally masked by `enabled`, `dialogId`, and `isConnected`. |
| `reconnectionCount` | A combined count of transport reconnects, explicit consumer recreations, post-absence resyncs, and throttled ordered-consumer recoveries. |
| `caughtUpCount` | The number of catch-up obligations settled after replay completes or after a resumed subscription fails and cannot replay. |
| `currentStreamSeq` | The highest observed stream sequence for the current dialog, or null when none has been observed for that dialog. |

`reconnectionCount` is intentionally broader than NATS reconnects. A browser visibility resync and a consumer recovery can increase it even when the WebSocket never disconnected. `caughtUpCount` is separate because it represents completion of a caller-facing history-repair cycle rather than the creation of a consumer.

## Connection Lifecycle

The connection effect depends on `enabled` and the resolved URL string, not on the identity of `getNatsWsUrl`. This prevents an inline callback or silent token-related callback recreation from tearing down a healthy connection when the actual URL is unchanged.

When enabled and a URL is available, the hook:

1. Releases a previous client if the URL changed.
2. Acquires the shared client with the configured name and credentials.
3. Sets the initial connected state from the client.
4. Starts the connection lifecycle.
5. Tears down the subscription when the connection closes or disconnects.
6. Releases the shared client on effect cleanup.

Only `closed` and `disconnected` lifecycle statuses trigger reconnect handling. A JetStream protocol error is logged and left for the subscription promise to surface. This distinction prevents a permission failure such as a denied consumer creation from causing an endless reconnect loop on an otherwise open WebSocket.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Hook as Subscription Hook
    participant Pool as Shared Client Pool
    participant Nats as NATS WebSocket
    participant Consumer as JetStream Consumer

    Host->>Hook: Enable with URL and dialog
    Hook->>Pool: Acquire client
    Pool->>Nats: Connect or reuse connection
    Nats-->>Hook: Connected
    Hook->>Consumer: Create ordered subscription
    Consumer-->>Hook: Subscribed
    Hook-->>Host: onConnect and onSubscribed
    Nats-->>Hook: Disconnected or closed
    Hook->>Consumer: Unsubscribe
    Hook-->>Host: onDisconnect
    Hook->>Pool: Reconnect through lifecycle
```

## Event Processing

For each JetStream message, the hook:

1. Ignores the message if the subscription has been cancelled.
2. Reads `msg.info.streamSequence`.
3. Advances the highest-sequence ref only when the new sequence is greater.
4. Tags the published sequence with the dialog ID in React state.
5. Decodes the payload with `TextDecoder`.
6. Parses the payload as JSON.
7. Adds `streamSeq` when a numeric stream sequence is available.
8. Converts `timestampNanos` to millisecond precision and adds it as `streamPublishedAt` when valid.
9. Calls `onEvent(parsed, topic)`.

Malformed payloads are ignored rather than passed to the caller. A message from an old dialog cannot become the current dialog's resume boundary because the stored sequence is tagged with its dialog ID and `currentStreamSeq` only exposes a matching entry.

```mermaid
flowchart TD
    Message["JetStream Message"] --> Cancelled{{"Subscription Cancelled?"}}
    Cancelled -->|"Yes"| Ignore["Ignore"]
    Cancelled -->|"No"| Sequence["Track Highest Stream Sequence"]
    Sequence --> Decode["Decode UTF-8 Payload"]
    Decode --> Parse{{"Valid JSON?"}}
    Parse -->|"No"| Drop["Ignore Malformed Payload"]
    Parse -->|"Yes"| Metadata["Attach streamSeq and streamPublishedAt"]
    Metadata --> Callback["Call onEvent with Topic"]
```

## Resynchronization And Catch-Up

The hook treats several situations as possible delivery gaps:

- A transport reconnect.
- A host-provided `resyncSignal` increase.
- Returning to the page after being hidden for at least 10 seconds.
- An ordered consumer recovery reported by the NATS client.

A visibility or host resync does not immediately rebuild the consumer. It schedules a trailing-edge rebuild after a one-second coalescing window. Repeated signals reset that timer, so closely related reports collapse into one recovery without dropping the latest request. The dialog-change effect cancels a pending timer so a resync intended for the previous dialog cannot refetch the new dialog incorrectly.

The visibility threshold is 10 seconds. This avoids consumer churn for quick tab switches while still repairing a conversation that may have remained stale in a background tab, hidden desktop window, or sleeping machine.

Ordered-consumer recovery reports are separately throttled by a five-second floor. The underlying client may report closely spaced recovery events; the hook avoids turning those into a history-refetch storm while still exposing a recovery count.

```mermaid
flowchart TD
    Hidden["Page Becomes Hidden"] --> Away["Measure Hidden Duration"]
    Away --> Long{{"At Least Ten Seconds?"}}
    Long -->|"No"| NoAction["Keep Current Consumer"]
    Long -->|"Yes"| Resync["Request Resync"]
    Signal["Host resyncSignal Increases"] --> Resync
    Resync --> Coalesce["Reset One-Second Trailing Timer"]
    Coalesce --> Rebuild["Increment Reconnection Count"]
    Rebuild --> Resume["Recreate Consumer From Last Sequence"]
    Resume --> Refetch["Caller Refetches Persisted History"]
    Resume --> Replay["Replay Stream Gap"]
    Replay --> Settled["Increment caughtUpCount"]
```

## Catch-Up Semantics

The hook distinguishes a normal initial subscription from a subscription created after a possible gap.

- The first consumer for a dialog does not owe a catch-up refetch because the caller is expected to have loaded the initial history already.
- A consumer created for the same dialog after `reconnectionCount` advances owes a catch-up.
- `onCatchUpStart` runs before replay for an owed catch-up.
- `caughtUpCount` increments when the replay reports that it has caught up, or when subscription creation fails and there is no replay to await.
- The hook does not settle the obligation merely because the consumer has been recreated. This prevents a history refetch from racing with replay and causing duplicate rendering.

When the underlying ordered consumer reports `onRecovered`, the hook also calls `onCatchUpStart`, marks a catch-up obligation, and increments its internal recovery count unless the five-second report floor suppresses the count. The returned `reconnectionCount` combines the explicit reconnect/resync count with the recovery count.

## Dialog Switching

Changing `dialogId` resets the numeric resume ref before the subscription effect runs. React effect declaration order is significant here: the reset effect appears before the consumer effect so the new dialog cannot inherit the previous dialog's stream offset.

The dialog change also:

- Re-baselines `resyncSignal` for the new conversation.
- Cancels a pending resync timer.
- Leaves the published sequence safely isolated through its dialog tag.
- Causes the new consumer to use its own `optStartSeq` or live-tail policy when no sequence has yet been observed.

This protects against both skipped initial events and an old consumer's late message being mistaken for the new dialog's position.

## Cleanup And Cancellation

Every asynchronous subscription attempt is guarded by an `AbortController` and a local cancellation flag. On cleanup, the hook:

- Marks the attempt cancelled.
- Aborts the subscription request.
- Unsubscribes an established handle.
- Clears the subscription ref.
- Marks the subscription unavailable through state and derived return logic.

Unsubscribe calls are wrapped so cleanup remains safe if the underlying client has already closed or the handle has already been invalidated. Connection lifecycle cleanup similarly stops the lifecycle and releases the shared client.

## Integration Guidance

A chat host should treat the hook as the live-tail half of a two-source dialog model:

1. Fetch persisted history using the host's existing dialog-history mechanism.
2. Initialize the hook with the last persisted stream boundary when available.
3. Merge `onEvent` payloads into the active dialog state.
4. Use `onCatchUpStart` to begin or schedule a history refetch.
5. Use `onReplayComplete` for replay-specific UI state if needed.
6. Use `caughtUpCount` or `reconnectionCount` as stable signals for downstream effects.
7. Stop rendering live state as connected when `isConnected` or `isSubscribed` is false.

The caller remains responsible for making history merging idempotent. The hook preserves ordering and resume boundaries, but it does not own the application's event store or deduplication policy.

## Operational Considerations

### Connection Credentials

The hook passes `clientConfig.name`, `clientConfig.user`, and `clientConfig.pass` to the shared client. Defaults are intended for the OpenFrame frontend's machine-oriented connection, but deployment configuration should provide credentials appropriate to the environment.

### Permission Failures

A denied JetStream consumer creation is handled as a failed subscription rather than as a transport reconnect. The hook logs protocol-level status errors and leaves the subscription promise to reject. The next valid lifecycle transition or dependency change can establish a new attempt.

### Inactivity

`inactiveThresholdMs` is forwarded to the ordered subscription only when supplied. If it is undefined, the NATS client owns its default behavior. This keeps live-tail inactivity policy centralized in the NATS layer rather than duplicating it in the hook.

### Hidden-Window Recovery

Browser visibility recovery is deliberately conservative. A short absence does not rebuild the consumer; an absence of at least 10 seconds does. Hosts that have stronger knowledge of missed delivery can increment `resyncSignal` directly.

## Summary

Jetstream Dialog Subscription Hooks provides a resilient, dialog-scoped live subscription for OpenFrame chat. Its core design is to keep transport lifecycle, ordered JetStream resume, visibility recovery, and caller-owned history repair coordinated without conflating those concerns. The result is a subscription that can reconnect from the last observed stream sequence, isolate dialog changes, suppress duplicate recovery work, and clearly tell the chat host when persisted history should be fetched again.

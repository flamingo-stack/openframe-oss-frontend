# Jetstream Dialog Subscription Hook

The Jetstream Dialog Subscription Hook is a React client hook from the OpenFrame Frontend Core library. It connects a chat dialog to a NATS JetStream stream through an ephemeral ordered consumer, delivers live and replayed dialog chunks, and coordinates recovery when the connection or browser visibility interrupts delivery.

The hook is consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact. The frontend repository pins the package to the preview version `0.0.977` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Source And Ownership

The implementation is maintained in OpenFrame OSS Library:

- [use-jetstream-dialog-subscription.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-jetstream-dialog-subscription.ts)
- Exported hook: `useJetStreamDialogSubscription`
- Runtime context: client-side React code
- Default stream: `CHAT_CHUNKS`

The hook itself is not a server endpoint and does not persist chat history. It provides a live stream of events and recovery signals so its caller can combine streamed chunks with persisted history.

## Purpose And Responsibilities

The Jetstream Dialog Subscription Hook has five primary responsibilities:

1. Resolve a NATS WebSocket URL and acquire a shared NATS client.
2. Maintain the connection lifecycle and expose connection status.
3. Create an ephemeral ordered JetStream consumer for one dialog subject.
4. Decode, enrich, and forward valid message payloads to the caller.
5. Recreate the consumer and signal history catch-up after reconnects, recoveries, or prolonged browser absence.

The subject is constructed as `chat.{dialogId}.{topic}`. The stream defaults to `CHAT_CHUNKS`, but callers can provide another stream name.

## High-Level Architecture

```mermaid
flowchart LR
    App["Chat Application"] --> Hook["useJetStreamDialogSubscription"]
    Hook --> Shared["Shared NATS Client"]
    Shared --> Lifecycle["Connection Lifecycle"]
    Hook --> Consumer["Ephemeral Ordered Consumer"]
    Consumer --> Stream["NATS JetStream"]
    Stream --> Consumer
    Consumer --> Hook
    Hook --> Events["Parsed Dialog Events"]
    Hook --> Signals["Reconnect And Catch-Up Signals"]
    Signals --> App
    App --> History["Persisted History Refetch"]
```

The hook is an adapter between React state and the lower-level NATS integration supplied by OpenFrame Frontend Core. It uses shared client acquisition and release so multiple hook instances can reuse a client for the same WebSocket URL.

## Inputs And Outputs

The hook accepts `UseJetStreamDialogSubscriptionOptions` from the chat hook types module. The implementation uses the following inputs:

| Input | Role |
| --- | --- |
| `enabled` | Enables client acquisition, visibility handling, and subscription creation. |
| `dialogId` | Identifies the conversation and forms part of the filter subject. |
| `streamName` | JetStream stream name; defaults to `CHAT_CHUNKS`. |
| `topic` | Forms the final dialog subject and is returned with each event. |
| `optStartSeq` | Optional initial stream sequence. The consumer starts at this value plus one. |
| `onEvent` | Receives parsed payloads and the topic. |
| `onConnect` | Runs when the shared NATS lifecycle reports a connection. |
| `onDisconnect` | Runs when the lifecycle reports a disconnect or close. |
| `onSubscribed` | Runs after the ordered consumer has been created successfully. |
| `onReplayComplete` | Runs after a consumer replay completes. |
| `onCatchUpStart` | Runs before replay or recovery catch-up begins. |
| `onBeforeReconnect` | Runs before the connection lifecycle attempts reconnection. |
| `getNatsWsUrl` | Resolves the current NATS WebSocket URL. |
| `clientConfig` | Supplies optional NATS client credentials and a client name. |
| `reconnectionBackoff` | Configures connection retry behavior. |
| `inactiveThresholdMs` | Optionally configures consumer inactivity behavior. |
| `resyncSignal` | Monotonic host signal requesting a resync. |

It returns `UseJetStreamDialogSubscriptionReturn` with these values:

| Output | Meaning |
| --- | --- |
| `isConnected` | Whether the NATS lifecycle currently reports a connected client. |
| `isSubscribed` | Whether the hook has a live subscription and the required inputs are active. |
| `reconnectionCount` | Reconnects, consumer recreations, post-absence resyncs, and reported consumer recoveries. |
| `caughtUpCount` | Catch-up operations settled after replay completes or a resume attempt fails. |
| `currentStreamSeq` | Highest observed sequence for the current dialog, or `null` when none has been observed. |

`reconnectionCount` and `caughtUpCount` intentionally have different meanings. The first describes tail recovery activity; the second describes when the caller's persisted-history reconciliation may be considered complete.

## Subscription Lifecycle

The lifecycle has distinct connection and consumer stages.

```mermaid
flowchart TD
    Start["Render Hook"] --> Enabled{{"Enabled And URL Available?"}}
    Enabled -->|"No"| Release["Release Shared Client"]
    Enabled -->|"Yes"| Acquire["Acquire Shared NATS Client"]
    Acquire --> Connected{{"Connected?"}}
    Connected -->|"No"| Wait["Wait For Lifecycle Status"]
    Connected -->|"Yes"| Inputs{{"Dialog And Topic Available?"}}
    Inputs -->|"No"| NoConsumer["No Consumer"]
    Inputs -->|"Yes"| Create["Create Ordered Consumer"]
    Create --> Active["Deliver And Enrich Events"]
    Active --> Recovery{{"Disconnect, Recovery, Or Resync?"}}
    Recovery -->|"Disconnect"| Reconnect["Reconnect Client"]
    Recovery -->|"Recovery Or Resync"| Recreate["Recreate Consumer"]
    Reconnect --> Create
    Recreate --> Create
    Release --> Finish["Inactive"]
    NoConsumer --> Finish
    Wait --> Connected
```

### Client Acquisition

The hook calls `getNatsWsUrl()` synchronously during render, then makes the connection effect depend on the resolved URL rather than on the callback identity. This prevents a caller that recreates the URL callback during silent token rotation from unnecessarily tearing down and reacquiring an unchanged connection.

When active, the hook acquires a shared client with these defaults:

- Client name: `openframe-frontend-jetstream`
- User: `machine`
- Password: an empty string unless configured

The client is released when the hook is disabled, the URL changes, or the effect is cleaned up. Connection lifecycle status updates `isConnected`, invokes connection callbacks, and tears down the consumer after a close or disconnect.

### Consumer Creation

The consumer is created only when all of the following are true:

- `enabled` is true.
- `dialogId` is present.
- The NATS client is connected.
- The subscription effect has a client reference.

The consumer is configured as an ephemeral ordered subscription with no acknowledgements. The selected delivery policy is:

- `byStartSequence` when a resume sequence or initial `optStartSeq` is available.
- `new` when no starting sequence exists.

The starting sequence is calculated in this order:

1. Highest sequence observed by the current hook plus one.
2. Initial `optStartSeq` plus one.
3. No explicit sequence, which means live delivery from consumer creation.

The subscription filter is `chat.{dialogId}.{topic}`. A dialog change clears the internal resume sequence before the subscription effect runs, preventing a previous conversation's offset from being applied to the new conversation.

## Event Processing

Each JetStream message is processed in the ordered consumer callback.

```mermaid
sequenceDiagram
    participant Stream as JetStream
    participant Consumer as Ordered Consumer
    participant Hook as Subscription Hook
    participant App as Chat Application
    Stream->>Consumer: Deliver message
    Consumer->>Hook: Message bytes and metadata
    Hook->>Hook: Track highest stream sequence
    Hook->>Hook: Decode JSON payload
    Hook->>Hook: Add stream metadata
    Hook->>App: Invoke onEvent(payload, topic)
    App->>App: Merge streamed event with chat state
```

The hook uses a `TextDecoder` and parses the message body as JSON. Malformed payloads are ignored rather than delivered to the caller. Valid payloads may receive these additions:

- `streamSeq`: the JetStream stream sequence from message metadata.
- `streamPublishedAt`: the server publish timestamp converted from nanoseconds to milliseconds.

The highest sequence is stored both in a ref, for immediate resume calculations, and in state, for the returned `currentStreamSeq`. The state entry is tagged with its dialog ID. Consequently, a late message from a previous dialog cannot become the current dialog's sequence.

## Reconnect And Resume Semantics

A normal NATS reconnect causes the lifecycle to report a new connection. The hook increments its reconnect state, and the subscription effect creates a new consumer. The new consumer begins at the highest stream sequence already observed plus one.

This design is intended to avoid replaying or skipping chunks during ordinary reconnects. The ordered consumer is recreated rather than assumed to survive the connection boundary.

The hook also handles lower-level consumer recovery. When the NATS client reports `onRecovered`, the hook:

1. Notifies `onCatchUpStart`.
2. Applies a five-second recovery-report floor.
3. Marks the consumer as owing catch-up.
4. Increments its internal recovery count.
5. Waits for `onCaughtUp` or a failed resume attempt to settle that catch-up.

The recovery floor prevents a sequence such as gap, reset, and gap from producing a refetch storm across every open client. Recovery is treated as a repair signal rather than as a data feed.

## Visibility Resynchronization

A browser can stop delivering messages while a page is hidden without closing the WebSocket or producing a consumer event. To address this silent failure mode, the hook observes `document.visibilityState`.

```mermaid
stateDiagram-v2
    [*] --> Visible
    Visible --> Hidden: visibilitychange
    Hidden --> Hidden: less than 10 seconds
    Hidden --> Visible: absence reaches 10 seconds
    Visible --> ResyncQueued: host resyncSignal increases
    Visible --> ResyncQueued: prolonged absence detected
    ResyncQueued --> ResyncQueued: another signal within one second
    ResyncQueued --> ConsumerRebuild: trailing timer fires
    ConsumerRebuild --> Visible: reconnect count advances
```

The relevant timing constants are:

- `RESYNC_AFTER_HIDDEN_MS`: `10,000` milliseconds. A shorter visibility change does not trigger a rebuild.
- `RESYNC_COALESCE_MS`: `1,000` milliseconds. Visibility and host signals are gathered on the trailing edge so duplicate reports result in one rebuild.
- `RECOVERY_REPORT_FLOOR_MS`: `5,000` milliseconds. Closely spaced recovery reports do not each trigger a new recovery count.

A resync advances the same reconnect state used for reconnects. This deliberately causes the subscription effect to rebuild the consumer and causes the caller to refetch persisted history through its normal catch-up handling.

The external `resyncSignal` is treated as a monotonic counter per dialog. Signals received while disabled are not consumed; they remain available so enabling the hook can still perform the required resync. When the dialog changes, the signal baseline and any pending resync timer are reset so a signal intended for the previous conversation cannot refetch the new one.

## Catch-Up Coordination

The hook distinguishes three related events:

1. **Consumer recovery:** the underlying consumer reports that it rebuilt or resumed.
2. **Consumer recreation:** the hook creates a new consumer after a reconnect or resync.
3. **History catch-up:** the caller is expected to refetch persisted history to cover a possible delivery gap.

The first consumer for a dialog does not owe catch-up because the caller has just loaded the history from which it is starting. A later consumer for the same dialog and a higher reconnect count does owe catch-up. In that case, `onCatchUpStart` runs before the replay begins.

Catch-up settles when the replay completes or when consumer creation fails. It does not settle merely because the tail has been recreated. This ordering prevents a history refetch from completing before replayed chunks arrive and rendering duplicate turns.

## Callback Stability And Cleanup

Callbacks and mutable configuration values are copied into refs through small effects. The subscription and connection effects can therefore depend on lifecycle inputs without restarting whenever an application supplies a newly allocated callback.

The hook uses cancellation and abort cleanup to protect asynchronous subscription creation:

- An `AbortController` is passed to the consumer creation call.
- A local cancellation flag prevents post-cleanup state updates and callbacks.
- A consumer handle is unsubscribed during disconnect, dependency changes, and unmount.
- Shared clients are released during URL changes and effect cleanup.
- Pending resync timers are cleared during dialog changes and unmount.

If consumer creation fails, the hook marks the subscription inactive and leaves the dialog marked for catch-up on the next resume. Protocol-level NATS errors are logged by the connection lifecycle and are not automatically retried as socket reconnects, allowing the subscription operation to surface the failure without repeatedly invoking reconnect callbacks.

## Integration Guidance

A caller should treat the hook as a live-tail transport, not as the complete chat state manager. A typical integration should:

1. Load persisted dialog history using the dialog identifier.
2. Pass the latest known persisted sequence as `optStartSeq` when appropriate.
3. Append or reconcile `onEvent` payloads using `streamSeq` as the ordering marker.
4. Refetch persisted history when `onCatchUpStart` runs.
5. Use `onReplayComplete` and `caughtUpCount` to finish reconciliation state.
6. Use `isConnected` and `isSubscribed` to distinguish connection readiness from consumer readiness.
7. Keep `dialogId` and `topic` stable for the intended conversation.

The caller should avoid interpreting every increment of `reconnectionCount` as a network outage. The counter also includes consumer recreation after a visibility resync and recovery reports from the underlying ordered consumer.

## Failure And Edge-Case Behavior

| Condition | Behavior |
| --- | --- |
| Hook disabled | Client and consumer are released; a later resync signal is retained as a baseline difference. |
| Empty WebSocket URL | No client is acquired and the connection is reported inactive. |
| Missing dialog ID | No dialog consumer is created. |
| NATS disconnect or close | Consumer is unsubscribed, connection state becomes false, and disconnect callback runs. |
| Dialog changes | Resume sequence is cleared and pending resync work for the old dialog is cancelled. |
| Duplicate visibility and host signals | Coalesced into one trailing-edge resync. |
| Malformed JSON | Message is ignored. |
| Consumer creation failure | Subscription becomes inactive; owed catch-up is settled because no replay can arrive. |
| Late message from an old dialog | Its sequence is tagged with the old dialog and cannot become the current dialog's offset. |
| Callback throws from `onSubscribed` | Warning is logged; the subscription is not treated as failed. |
| Protocol-level NATS error | Warning is logged without forcing a reconnect loop. |

## Dependencies And Boundaries

The implementation depends on the OpenFrame Frontend Core NATS layer for:

- Shared client acquisition and release.
- Connection lifecycle management.
- Ordered JetStream subscription creation.
- Subscription handles and NATS client types.

It depends on the chat hook type definitions for the options and return contracts. The NATS server and the `CHAT_CHUNKS` stream are external runtime infrastructure; this hook does not create the stream, publish messages, or store conversation history.

The frontend repository also consumes the NATS Rust Client artifact through its broader runtime dependency graph, but this hook directly uses the browser-oriented NATS integration exported by OpenFrame Frontend Core.

## Operational Invariants

The following invariants are central to safe maintenance:

- A consumer is created only for an enabled, connected client and a concrete dialog ID.
- A resumed consumer starts after the highest sequence observed for that same dialog.
- Sequence state is dialog-tagged to isolate conversations during rapid switches.
- A prolonged hidden period is handled like a reconnect because the socket may appear healthy while delivery is stalled.
- Resync requests are delayed and coalesced, never silently discarded.
- Recovery and catch-up counters are separate because they describe different caller actions.
- Cleanup must abort asynchronous creation and unsubscribe any successfully created consumer.

Changes to these invariants can cause duplicate events, skipped chunks, stale conversations, or repeated history refetches. Any modification should therefore be tested across dialog switching, reconnects, background-tab return, duplicate resync signals, malformed payloads, and consumer-creation failure.

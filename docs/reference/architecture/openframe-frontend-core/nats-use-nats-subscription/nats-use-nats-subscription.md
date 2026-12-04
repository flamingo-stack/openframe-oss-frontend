# Nats Use Nats Subscription

The Nats Use Nats Subscription module provides React hooks for subscribing to NATS subjects through the shared client supplied by the NATS provider. It belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend, rather than being implemented in the application repository itself.

The module offers two subscription styles:

- `useNatsSubscription` delivers raw NATS messages.
- `useNatsJsonSubscription` decodes message bytes as JSON before invoking the application callback.

Both hooks expose the same readiness and subscription state, automatically establish a subscription when prerequisites are satisfied, and recreate it after a NATS reconnection.

## Module Role

The module is a lifecycle adapter between React components and the shared NATS connection. Components declare a subject and a callback; the hook manages whether a live subscription should exist as the provider connection changes.

```mermaid
flowchart LR
    Component["React Component"] --> Hook["Nats Use Nats Subscription"]
    Hook --> Provider["NATS Provider Context"]
    Provider --> Client["Shared NATS Client"]
    Client --> Broker["NATS Server"]
    Broker --> Client
    Client --> Hook
    Hook --> Component
```

The hook deliberately does not create or close the underlying connection. Connection ownership, readiness, status, and reconnection counting remain responsibilities of `NatsProvider` and its shared client implementation.

## Public API

### `UseNatsSubscriptionOptions`

`UseNatsSubscriptionOptions` extends the shared `NatsSubscribeOptions` contract with an `enabled` flag.

| Option | Type | Behavior |
| --- | --- | --- |
| `enabled` | `boolean` | Enables the subscription. It defaults to `true`; `false` prevents subscription creation. |
| `queue` | `string` | Optional NATS queue group. Subscribers in the same queue group load-balance messages. |
| `max` | `number` | Optional automatic unsubscribe limit after the configured number of messages. |
| `signal` | `AbortSignal` | Part of the shared subscription options contract. The hook's current effect forwards `queue` and `max` to the client subscription call. |

The subject argument is `string | null`. A null or empty subject disables the effect until a usable subject is supplied.

### `UseNatsSubscriptionReturn`

Both hooks return the following state object:

| Property | Type | Meaning |
| --- | --- | --- |
| `isSubscribed` | `boolean` | True when a client exists, the provider is ready, a subject is present, and the hook is enabled. |
| `isReady` | `boolean` | Mirrors the provider's NATS readiness state. It can be true even when this particular hook has no subject or is disabled. |

`isSubscribed` is derived rather than stored in separate React state. This avoids an extra render during setup and cleanup and prevents a transient false value during reconnect-driven resubscription.

### `useNatsSubscription`

```typescript
function useNatsSubscription(
  subject: string | null,
  onMessage: (msg: Msg) => void | Promise<void>,
  options?: UseNatsSubscriptionOptions,
): UseNatsSubscriptionReturn
```

The hook subscribes with the client's byte-oriented `subscribeBytes` method. Each received `Msg` is passed to the latest callback. The callback may be synchronous or asynchronous.

The callback is stored in a ref and updated by an effect. Consequently, changing the callback does not itself tear down and recreate the NATS subscription. The subscription is recreated when the client, readiness, subject, enabled state, queue, maximum message count, or reconnection count changes.

### `useNatsJsonSubscription`

```typescript
function useNatsJsonSubscription<T = unknown>(
  subject: string | null,
  onPayload: (payload: T, msg: Msg) => void | Promise<void>,
  options?: UseNatsSubscriptionOptions,
): UseNatsSubscriptionReturn
```

This helper wraps `useNatsSubscription` with a JSON decoder:

1. It creates one `TextDecoder` for the hook lifetime when the browser provides `TextDecoder`.
2. It decodes `msg.data` into text.
3. It parses the text with `JSON.parse` and treats the result as `T`.
4. It calls the latest payload callback with the parsed value and original message.
5. It silently ignores missing decoders and malformed payloads.

The generic type parameter describes the expected application payload. It does not perform runtime schema validation, so consumers that require strict validation must validate the parsed value in their callback or at a higher boundary.

### `NatsJsMsg`

The module also exports `NatsJsMsg` as a type alias for the JetStream `JsMsg` type from `nats.ws`. This alias is a type-only convenience and is separate from the core byte-subscription path used by `useNatsSubscription`.

## Subscription Lifecycle

A subscription is created only when all four conditions below hold:

1. The shared NATS client exists.
2. The provider reports that the connection is ready.
3. The subject is non-empty.
4. The hook is enabled.

The effect calls `client.subscribeBytes(subject, handler, { queue, max })`. Its cleanup calls `unsubscribe()` and ignores cleanup errors. React cleanup therefore handles subject changes, disabled hooks, provider/client changes, component unmounts, and reconnect resubscriptions.

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Subscribed: client, ready, subject, enabled
    Subscribed --> Waiting: subject cleared or disabled
    Subscribed --> Subscribed: reconnection count changes
    Subscribed --> Waiting: client or readiness changes
    Waiting --> [*]: component unmounts
    Subscribed --> [*]: component unmounts
```

A reconnect does not reuse the old subscription. The provider's `reconnectionCount` is included intentionally in the effect dependencies, so the old handle is cleaned up and a new subscription is created against the re-established connection.

## Raw Message Flow

```mermaid
sequenceDiagram
    participant View as React Component
    participant Hook as Subscription Hook
    participant Context as NATS Provider
    participant Client as Shared Client
    participant Server as NATS Server
    View->>Hook: Render with subject and callback
    Hook->>Context: Read optional NATS context
    Context-->>Hook: Client, readiness, reconnect count
    Hook->>Client: subscribeBytes(subject, handler, options)
    Client->>Server: Register subject subscription
    Server-->>Client: Message bytes
    Client->>Hook: Invoke handler with Msg
    Hook->>View: Invoke latest onMessage callback
    View-->>Hook: Unmount or change dependencies
    Hook->>Client: unsubscribe()
```

The callback ref is important in this flow. React may render a new callback on every render, but the NATS subscription continues to use a stable wrapper that reads the current callback from the ref. This avoids unnecessary unsubscribe and subscribe operations while preventing stale callback behavior.

## JSON Message Flow

```mermaid
flowchart TD
    Message["NATS Msg"] --> Bytes["msg.data bytes"]
    Bytes --> Decoder["TextDecoder"]
    Decoder --> Parser["JSON.parse"]
    Parser --> Payload["Typed payload T"]
    Payload --> Callback["onPayload(payload, msg)"]
    Decoder -->|"missing decoder"| Ignore["Ignore message"]
    Parser -->|"decode or parse error"| Ignore
```

JSON handling is intentionally fail-closed for individual messages: a decoder failure or parse failure does not escape through the hook. It also does not change the hook's `isReady` or `isSubscribed` state. Consumers that need observability for invalid payloads should add validation or logging around the message boundary rather than relying on this helper to report malformed data.

## Dependency Relationships

The module depends on three layers:

| Dependency | Contribution |
| --- | --- |
| `NatsProvider` context | Supplies an optional shared client, readiness, and reconnection count. |
| NATS client abstraction | Provides `subscribeBytes` and returns an unsubscribe handle. |
| `nats.ws` | Supplies the `Msg` and `JsMsg` message types used by the public API. |

```mermaid
classDiagram
    class NatsContextValue {
        client
        isReady
        reconnectionCount
    }
    class NatsClient {
        subscribeBytes(subject, onMessage, options)
    }
    class NatsSubscriptionHandle {
        unsubscribe()
    }
    class UseNatsSubscriptionOptions {
        enabled
        queue
        max
        signal
    }
    class UseNatsSubscriptionReturn {
        isSubscribed
        isReady
    }
    NatsContextValue --> NatsClient : supplies
    NatsClient --> NatsSubscriptionHandle : returns
    UseNatsSubscriptionOptions ..> NatsClient : configures
    UseNatsSubscription --> UseNatsSubscriptionOptions : accepts
    UseNatsSubscription --> UseNatsSubscriptionReturn : returns
```

The source implementation for the NATS provider, client abstraction, and this hook is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/nats/use-nats-subscription.ts). OpenFrame OSS Frontend consumes the published frontend-core artifact at version `0.0.977` through the package preview URL recorded by the repository ecosystem metadata.

## Usage Patterns

### Raw Subject Subscription

Use the raw hook when the consumer needs NATS headers, subject metadata, or non-JSON bytes.

```tsx
const { isReady, isSubscribed } = useNatsSubscription(
  deviceSubject,
  async message => {
    const text = new TextDecoder().decode(message.data);
    await processDeviceEvent(text, message.subject);
  },
  { enabled: Boolean(deviceSubject), queue: 'openframe-ui' },
);
```

### JSON Subject Subscription

Use the JSON helper when the subject carries serialized JSON and the callback should receive the decoded payload.

```tsx
type DeviceEvent = {
  deviceId: string;
  state: string;
};

const { isSubscribed } = useNatsJsonSubscription<DeviceEvent>(
  deviceSubject,
  async (event, message) => {
    await updateDeviceState(event.deviceId, event.state, message);
  },
  { max: 100 },
);
```

These examples illustrate the hook contract; subject names, payload schemas, and application handlers must come from the consuming feature.

## Reconnection Behavior

The hook follows provider readiness rather than attempting to manage transport recovery itself:

1. Before the client is ready, no subscription is created and `isSubscribed` is false.
2. When readiness becomes true, the effect subscribes.
3. When the provider increments `reconnectionCount`, the effect cleanup removes the previous handle and the effect subscribes again.
4. If the provider becomes unavailable, cleanup runs and the derived state reports false.
5. Once the provider is ready again, the subscription is restored if the subject remains enabled.

This design makes the hook safe for components that mount before the NATS connection is established and for components that remain mounted across network reconnects.

## Error And Cleanup Semantics

- Unsubscribe errors are caught and ignored during effect cleanup, making teardown safe during connection loss.
- The raw hook does not catch exceptions thrown by an application callback. Callback error policy belongs to the consuming feature or the NATS client event boundary.
- The JSON hook catches decoding, parsing, and callback errors inside its wrapper. A malformed payload therefore does not propagate from the wrapper.
- `isReady` describes provider readiness, not successful processing of individual messages.
- `isSubscribed` is a readiness predicate, not an acknowledgement from the broker that a message has already been delivered.

## Testing Considerations

Tests for consumers of this module should cover:

- no client or not-ready provider state;
- null, empty, and changed subjects;
- `enabled: false` and re-enabling;
- queue group and maximum-message options;
- callback replacement without duplicate subscriptions;
- cleanup on unmount and dependency changes;
- resubscription after a reconnection count change;
- JSON decoding of valid payloads;
- malformed JSON and decoder-unavailable behavior;
- asynchronous callback completion and callback failures.

A focused test double should expose `subscribeBytes` and an unsubscribe handle, while provider tests should control `isReady`, `client`, and `reconnectionCount` independently. This matches the hook's actual lifecycle predicates and avoids asserting on implementation details such as an internal `isSubscribed` state variable, which the module intentionally does not maintain.

## Operational Guidance

Use this module when a React surface needs a live NATS subject subscription and the application is already inside the shared NATS provider arrangement. Do not create a separate NATS connection from a component merely to consume a subject; doing so bypasses shared lifecycle and reconnection behavior.

Prefer `useNatsJsonSubscription` only when the payload is known to be JSON. For binary protocols, text protocols, or messages requiring custom decoding, use `useNatsSubscription` and perform decoding explicitly. Keep subject selection stable and use `enabled` to suspend delivery while a feature is inactive or its required context is incomplete.

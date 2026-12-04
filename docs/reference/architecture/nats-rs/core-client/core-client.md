# Core Client

The Core Client module provides the asynchronous, cloneable client handle used by the `async_nats` library to communicate with a NATS server. It is implemented in the upstream `nats.rs` repository and is run by this repository's desktop application through the `async_nats` artifact.

The client coordinates publishing, subscribing, request/reply messaging, connection lifecycle operations, server-pool management, negotiated payload limits, and connection statistics. It does not open sockets directly. Instead, it sends commands to the connection handler, which owns protocol I/O and connection recovery.

Source: [nats.rs `async-nats/src/client.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/client.rs)

## Module Responsibilities

The Core Client module has five primary responsibilities:

- **Message transport:** Publish payloads, headers, and optional reply subjects.
- **Subscription management:** Create ordinary or queue-group subscriptions and expose messages as asynchronous streams.
- **Request/reply coordination:** Create inboxes, publish requests, wait for responses, and apply request-specific or client-default timeouts.
- **Connection control:** Flush buffered work, drain subscriptions, inspect connection state, force reconnects, and update the server pool.
- **Operational visibility:** Expose server information, negotiated maximum payload size, compatibility checks, and lifecycle statistics.

## Position in the Runtime

The client is a façade over the connection task. A caller invokes an asynchronous method on `Client`; that method validates inputs and sends a `Command` through an internal channel. The connection handler translates commands into NATS protocol operations and returns results through subscription channels or one-shot response channels.

```mermaid
flowchart LR
    App["Desktop Application"] --> Client["Core Client"]
    Client --> Command["Command Channel"]
    Command --> Handler["Connection Handler"]
    Handler --> Server["NATS Server"]
    Server --> Handler
    Handler --> Events["Messages and Connection Events"]
    Events --> Client
```

The implementation is part of the upstream `nats.rs` library. In the application runtime, the desktop layer consumes the library rather than reimplementing NATS protocol framing.

## Client State And Ownership

`Client` is `Clone` and is intended to be shared by concurrent tasks. Cloning creates another handle to the same connection machinery, not another network connection.

The handle contains or references:

- A watch receiver containing the most recently observed `ServerInfo`.
- A watch receiver containing the current connection `State`.
- An asynchronous command sender used by publishing, subscriptions, requests, and lifecycle operations.
- A polling sender that lets `Client` implement `Sink<OutboundMessage>`.
- An atomic subscription identifier generator shared by all clones.
- The subscription channel capacity configured when the connection was created.
- The inbox prefix used by `new_inbox`.
- An optional default request timeout.
- An atomically updated maximum payload limit.
- Shared lifecycle counters in `Statistics`.
- The subject-validation policy configured by the connection options.

```mermaid
classDiagram
    class Client {
        +publish(subject, payload)
        +publish_with_headers(subject, headers, payload)
        +publish_with_reply(subject, reply, payload)
        +request(subject, payload)
        +send_request(subject, request)
        +subscribe(subject)
        +queue_subscribe(subject, queue_group)
        +flush()
        +drain()
        +connection_state()
        +server_info()
        +statistics()
    }
    class Request {
        +payload
        +headers
        +timeout
        +inbox
    }
    class Subscriber {
        +receive messages
        +unsubscribe
    }
    class Statistics {
        +in_bytes
        +out_bytes
        +in_messages
        +out_messages
        +connects
    }
    Client --> Request
    Client --> Subscriber
    Client --> Statistics
```

## Construction And Configuration

`Client::new` is crate-visible and receives the channels and watches established by the connection setup code. Application code should obtain a client through the library connection functions rather than constructing it directly:

- `async_nats::connect` for a direct connection using standard options.
- `ConnectOptions::connect` for customized authentication, timeout, TLS, reconnect, capacity, inbox, or validation settings.

Construction initializes subscription identifiers at `1`, stores the configured subscription capacity, wraps the inbox prefix in shared storage, and creates a polling sender for sink-based publishing.

The configured request timeout is only a default. A `Request` can override it, or explicitly disable it by setting its timeout to `None`.

## Publishing Messages

The publishing methods send `OutboundMessage` commands to the connection handler:

| Method | Payload | Headers | Reply Subject | Waits For Reply |
| --- | --- | --- | --- | --- |
| `publish` | Required | No | No | No |
| `publish_with_headers` | Required | Yes | No | No |
| `publish_with_reply` | Required | No | Yes | No |
| `publish_with_reply_and_headers` | Required | Yes | Yes | No |

Before a publish is queued, the client:

1. Converts the subject through `ToSubject`.
2. Rejects an empty subject.
3. Validates the publish subject unless subject validation was explicitly skipped in the connection options.
4. Calculates the wire size, including serialized headers when present.
5. Rejects messages larger than the current negotiated maximum payload.
6. Sends a `Command::Publish` to the connection handler.

The reply variants only set the response subject. They do not wait for a response; use `request` or `send_request` when a response is required.

### Sink Integration

`Client` implements `Sink<OutboundMessage>`. This supports streaming-style publishing with `poll_ready`, `start_send`, `poll_flush`, and `poll_close`. Sink publishing performs payload-size validation before forwarding the message through `PollSender`.

The trait-based `Publisher` implementation provides a smaller abstraction for generic code. It exposes `publish_with_reply` and `publish_message`, with the latter applying subject and payload validation before sending.

## Request And Reply Flow

`Request` is a builder for customized request operations. It can contain an optional payload, headers, timeout policy, and custom inbox.

The convenience methods construct a `Request` and delegate to `send_request`:

- `request` creates a request with a payload.
- `request_with_headers` creates a request with headers and a payload.
- `send_request` handles the complete request lifecycle.

```mermaid
sequenceDiagram
    participant Caller
    participant Client
    participant Handler
    participant Service
    Caller->>Client: send_request(subject, request)
    Client->>Client: Validate subject and payload size
    Client->>Client: Select custom or default inbox
    Client->>Handler: Create subscription and publish request
    Handler->>Service: NATS request with reply subject
    Service-->>Handler: Reply message
    Handler-->>Client: Response through subscriber or oneshot
    Client-->>Caller: Message or RequestError
```

There are two request paths:

- **Custom inbox path:** If `Request::inbox` is set, the client subscribes to that inbox, publishes with the inbox as the reply subject, and waits for the next message on the subscription.
- **Managed inbox path:** Otherwise, the client creates a new inbox and sends a `Command::Request` containing a one-shot sender. The connection handler owns the subscription and sends the response through that one-shot channel.

A request timeout is chosen in this order:

1. The timeout explicitly set on `Request`.
2. The default timeout stored in `Client`.
3. No timeout, if neither is configured or if the request explicitly disables it.

The client maps a NATS `NO_RESPONDERS` status to `RequestErrorKind::NoResponders`. A wait that expires produces `TimedOut`; a closed response channel or subscriber produces `Other`.

## Inboxes

`new_inbox` returns a globally unique reply subject by combining the configured inbox prefix with the library's identifier generator. Inboxes are used by request/reply operations but can also be created directly for application-managed reply subscriptions.

A custom inbox gives callers control over the reply subject, but callers must ensure that the inbox is appropriate for their concurrency and routing requirements.

## Subscriptions

`subscribe` creates a normal subscription. `queue_subscribe` creates a subscription associated with a queue group so that only one member of the group receives each matching message.

Subscription handling is consistent for both methods:

1. Convert the subject through `ToSubject`.
2. Validate the complete subject syntax, including dot structure and wildcard placement.
3. Allocate a unique subscription identifier atomically.
4. Create a bounded message channel using the configured subscription capacity.
5. Send a `Command::Subscribe` to the connection handler.
6. Return a `Subscriber` backed by the receiving half of that channel.

Subscription validation always runs, even when publish-side subject validation has been disabled. Queue groups must also be non-empty and free of whitespace.

Subscribers are asynchronous streams. Consumers normally use stream extensions such as `next` to process messages and can unsubscribe through the subscriber abstraction.

## Subject And Payload Validation

The client applies different validation rules to publishing and subscribing:

| Operation | Validation | Can Skip Validation? |
| --- | --- | --- |
| Publish | Empty subject and publish-subject format | Yes, except empty subjects |
| Request | Same subject rules as publishing | Yes, except empty subjects |
| Subscribe | Full subject syntax and dot structure | No |
| Queue subscribe | Full subject syntax plus queue-group format | No |

Payload validation uses the server's negotiated `max_payload` value. For header-bearing messages, the client adds `HeaderMap::wire_len()` to the payload length so the check matches the NATS `HPUB` total rather than checking payload bytes alone.

Publishing failures are represented by `PublishErrorKind` values such as `InvalidSubject`, `MaxPayloadExceeded`, and `Send`. Request failures use corresponding request-specific variants, including `TimedOut`, `NoResponders`, and `MaxPayloadExceeded`.

## Connection Lifecycle

### Flush

`flush` sends a flush command and waits for an acknowledgement from the connection handler. It is appropriate when the caller needs to ensure queued messages have been handed to the connection before continuing.

A failure to enqueue the command produces `FlushErrorKind::SendError`; a failure reported while completing the flush produces `FlushErrorKind::FlushError`.

### Drain

`drain` asks the connection handler to stop accepting new work, drain all subscriptions, flush remaining messages, and close the connection. The method returns after the drain command is accepted; completion of the handler-side drain closes associated streams. Commands issued after completion fail.

### Connection State

`connection_state` reads the latest state from the watch receiver. It is a snapshot and can change immediately after it is read, so it should be treated as diagnostic or presentation data rather than a synchronization barrier.

### Force Reconnect

`force_reconnect` requests an asynchronous reconnect. It returns once the reconnect command has been sent and does not wait for the new connection to become ready. Normal connection-loss recovery is automatic; forcing a reconnect is useful for re-triggering authentication callbacks or manually rebalancing connections.

## Server Information And Compatibility

`try_server_info` returns the last observed `ServerInfo`, or `None` if no server `INFO` message has been received. `server_info` returns the same information with a default value when no information is available.

This distinction matters when initial connection retry is enabled and a client can be returned before the first server information message arrives.

`is_server_compatible` parses the observed server version and checks whether it is at least the requested major, minor, and patch components. An unparsable version is treated as incompatible. The result describes the connected server only; it does not guarantee that a JetStream leader elsewhere in the topology has the same version.

## Server Pool Management

`server_pool` returns a snapshot of configured and discovered servers, including reconnect metadata and connection history.

`set_server_pool` replaces the pool used for future reconnect attempts. It does not reconnect immediately. Call `force_reconnect` afterward when the new pool must take effect at once.

The replacement operation rejects invalid addresses, empty pools, incompatible transport schemes, and configurations that cannot be used by the current build or TLS settings. Per-server state is preserved for servers that occur in both pools, while the global reconnect-attempt counter is reset.

Transport and TLS behavior is significant:

- WebSocket and non-WebSocket URLs cannot be mixed in one pool.
- TLS-bearing URLs preserve or request TLS according to the connection options and pool contents.
- The current connection remains open when a pool is replaced.
- A discovered server's learned transport and TLS mode are represented when the pool is read back.

## Statistics And Observability

`statistics` returns a shared `Arc<Statistics>` so multiple tasks can inspect the same lifecycle counters safely. The counters are atomic and cover the complete lifetime of the client:

| Counter | Meaning |
| --- | --- |
| `in_bytes` | Received message payload bytes, excluding protocol overhead |
| `out_bytes` | Sent message payload bytes, excluding protocol overhead |
| `in_messages` | Number of received messages |
| `out_messages` | Number of sent messages |
| `connects` | Initial connection plus successful reconnects |

These counters are cumulative and should be sampled or exported by the application if operational metrics are required.

## Error Handling Guide

| Error Family | Typical Causes | Recommended Caller Action |
| --- | --- | --- |
| `PublishError` | Invalid subject, oversized message, closed command channel | Correct input or handle connection shutdown |
| `SubscribeError` | Invalid subject, invalid queue name, closed command channel | Correct subscription configuration or retry after recovery |
| `RequestError` | Timeout, no responders, invalid subject, oversized request, closed response path | Distinguish service absence from timeout and transport failure |
| `FlushError` | Command could not be sent or flush could not complete | Treat as a connection-level failure |
| `DrainError` | Drain command could not be sent | Stop issuing work and handle shutdown |
| `ReconnectError` | Reconnect command could not be sent | Treat the client as unavailable |
| `SetServerPoolError` | Invalid or unsupported pool configuration | Preserve the old pool and correct the new addresses |
| `ServerPoolError` | Pool query could not be delivered or completed | Retry if the connection remains usable |

Errors preserve sources where possible, allowing callers to inspect the underlying channel, parsing, or connection failure.

## Trait Adapters

The module defines small traits for generic integrations:

- `Publisher` exposes reply-capable publishing and outbound-message publishing.
- `Subscriber` exposes subject subscription.
- `Requester` exposes request dispatch through a `Request` value.
- `TimeoutProvider` exposes the client's configured default timeout.

`Client` implements all four traits. This permits higher-level modules, including service or JetStream abstractions, to depend on capabilities rather than the concrete client type.

## Typical Usage Pattern

The following example shows the normal lifecycle without depending on application-specific wrappers.

```rust
use async_nats::Client;
use futures_util::StreamExt;

async fn handle_messages(client: Client) -> Result<(), Box<dyn std::error::Error>> {
    let mut subscription = client.subscribe("events.>").await?;

    client.publish("events.started", "ready".into()).await?;
    client.flush().await?;

    if let Some(message) = subscription.next().await {
        println!("received {} bytes", message.payload.len());
    }

    client.drain().await?;
    Ok(())
}
```

In production code, callers should also decide how to handle reconnects, bounded subscription channels, request timeouts, no-responder responses, and shutdown ordering.

## Operational Considerations

- Keep a single connected `Client` and clone it for concurrent tasks instead of creating unnecessary connections.
- Set a finite default request timeout unless an intentionally unbounded request is required.
- Treat `max_payload` as dynamic because server information can change the client-side limit.
- Use `flush` when ordering or delivery handoff matters, but do not confuse it with application-level acknowledgement.
- Use `drain` during orderly shutdown so subscriptions close and pending messages are handled by the connection task.
- Use `server_pool` and `set_server_pool` together when implementing controlled failover or topology changes.
- Interpret statistics as lifecycle totals, not current rates; calculate rates from periodic samples.
- Do not use `is_server_compatible` as a substitute for checking every server involved in a distributed JetStream operation.

## Component Inventory

The documented core components from `async-nats/src/client.rs` are:

- `Client`
- `Request`
- `Statistics`
- `connection_state`
- `drain`
- `flush`
- `force_reconnect`
- `headers`
- `inbox`
- `is_server_compatible`
- `max_payload`
- `new`
- `new_inbox`
- `payload`
- `publish`
- `publish_with_headers`
- `publish_with_reply`
- `publish_with_reply_and_headers`
- `queue_subscribe`
- `request`
- `request_with_headers`
- `send_request`
- `server_info`
- `server_pool`
- `set_server_pool`
- `statistics`
- `subscribe`
- `timeout`
- `traits`
- `try_server_info`

These components form the client-side API surface for core NATS messaging and connection control. Protocol parsing, socket management, authentication, headers, messages, subjects, and higher-level JetStream behavior remain in their respective `nats.rs` modules and are composed by this client through shared types and commands.

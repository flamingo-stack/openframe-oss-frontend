# Client Core

The Client Core module is the asynchronous NATS client surface used by OpenFrame desktop applications through the `async_nats` artifact from the NATS Rust Client repository. It provides a cloneable handle for publishing messages, subscribing to subjects, issuing request and response exchanges, observing connection state, managing reconnect servers, flushing or draining work, and reading lifecycle statistics.

The module is implemented in the upstream `async-nats/src/client.rs` file. OpenFrame consumes this library through its desktop application rather than reimplementing the NATS protocol.

## Module Responsibilities

Client Core coordinates application-facing messaging operations with an internal connection handler. Its responsibilities are:

- Expose a cloneable `Client` handle that is safe to share across asynchronous tasks.
- Validate publish, request, subscription, and queue-group inputs before commands reach the wire.
- Enforce the negotiated server payload limit, including serialized header size.
- Convert publish, subscribe, request, flush, reconnect, and server-pool operations into connection-handler commands.
- Create subscriptions and request inboxes with unique identifiers.
- Provide request timeouts and support customized request payloads, headers, inboxes, and timeout behavior.
- Surface server information, compatibility checks, connection state, server-pool metadata, and aggregate client statistics.
- Support graceful shutdown through draining and explicit synchronization through flushing.

## Runtime Context

Client Core belongs to the NATS core layer of the `nats.rs` library consumed by OpenFrame OSS Frontend. The application establishes a connection through the library's connection entry points and receives a `Client`; the client then communicates with the connection task through an asynchronous command channel.

The client does not own the socket protocol loop directly. Instead, it packages operations as commands and delegates network I/O, connection transitions, subscription delivery, and reconnection behavior to the surrounding NATS connection and connector layers.

```mermaid
flowchart LR
    OpenFrameDesktop["OpenFrame Desktop"] -->|"async_nats API"| ClientCore["Client Core"]
    ClientCore -->|"Command messages"| ConnectionTask["NATS Connection Handler"]
    ConnectionTask -->|"NATS protocol"| NatsServer["NATS Server"]
    ConnectionTask -->|"State and server info"| ClientCore
    ClientCore -->|"Messages"| ApplicationTasks["Application Tasks"]
```

## Architecture Overview

`Client` is the central façade. It stores watch receivers for server information and connection state, an asynchronous sender for connection commands, a polling sender for `Sink` support, shared counters for subscription IDs and payload limits, and request configuration.

The design separates command submission from command execution:

1. An application calls a `Client` method.
2. The method validates subjects, queue groups, and payload size where applicable.
3. The method builds a `Command` containing the operation and any response channel.
4. The command is sent to the connection handler.
5. The handler performs protocol I/O and returns data through a subscriber channel, one-shot channel, or watch receiver.

```mermaid
flowchart TD
    Caller["Application Task"] --> Facade["Client Facade"]
    Facade --> Validation["Input and Payload Validation"]
    Validation --> CommandQueue["Async Command Channel"]
    CommandQueue --> Handler["Connection Handler"]
    Handler --> Transport["NATS Transport"]
    Transport --> Handler
    Handler --> ReplyChannel["Reply, Subscriber, or Watch Channel"]
    ReplyChannel --> Caller
```

## Client State And Shared Resources

The `Client` structure is cloneable. Cloning creates another handle to the same connection command channel and shared lifecycle resources rather than a new network connection.

| Resource | Purpose |
| --- | --- |
| Server-info watch receiver | Holds the most recently observed `ServerInfo`. |
| Connection-state watch receiver | Exposes the current connection `State`. |
| Command sender | Sends publish, subscribe, request, flush, drain, reconnect, and server-pool commands. |
| Poll sender | Adapts the command sender to Rust's `Sink<OutboundMessage>` interface. |
| Subscription ID counter | Produces unique subscription IDs shared by all cloned clients. |
| Subscription capacity | Sets the per-subscription message channel capacity. |
| Inbox prefix | Prefixes generated request reply subjects. |
| Request timeout | Supplies the default timeout for requests that do not override it. |
| Maximum payload counter | Tracks the current negotiated payload limit. |
| Connection statistics | Shares atomic lifecycle and message counters. |
| Subject-validation flag | Allows publish-side validation to be relaxed when configured, while subscription validation remains strict. |

## Publishing Messages

The publishing API has four forms:

- `publish` sends a subject and payload.
- `publish_with_headers` adds a `HeaderMap`.
- `publish_with_reply` adds a reply subject without waiting for the response.
- `publish_with_reply_and_headers` combines headers and a reply subject.

Each method converts the subject to the library's subject type, applies publish validation, checks the payload limit, and sends an `OutboundMessage` command. Reply publishing is fire-and-forget from the caller's perspective; receiving the reply requires a separate subscription or request flow.

The `Publisher` trait also exposes `publish_with_reply` and `publish_message`. `Client` implements this trait, and `publish_message` applies the same subject and payload checks before forwarding an already assembled outbound message.

```mermaid
flowchart TD
    PublishCall["Publish API Call"] --> SubjectCheck["Validate Publish Subject"]
    SubjectCheck --> HeaderSize["Measure Headers and Payload"]
    HeaderSize --> PayloadDecision{{"Within Max Payload?"}}
    PayloadDecision -->|"No"| PublishError["Return Max Payload Error"]
    PayloadDecision -->|"Yes"| PublishCommand["Create Publish Command"]
    PublishCommand --> Handler["Connection Handler"]
    Handler --> Server["NATS Server"]
```

### Publish Errors

`PublishErrorKind` distinguishes the main client-side failure modes:

- `InvalidSubject` indicates an empty or invalid publish subject.
- `MaxPayloadExceeded` indicates that the payload, plus serialized headers when present, exceeds the current limit.
- `Send` indicates that the command could not be delivered to the connection handler.

The `Sink<OutboundMessage>` implementation provides backpressure-aware publishing through `poll_ready`, `start_send`, `poll_flush`, and `poll_close`. This is useful when a caller wants stream-style message production instead of awaiting each `publish` call independently.

## Subscriptions

`subscribe` creates a normal subscription, while `queue_subscribe` creates a queue-group subscription. Both methods:

1. Validate the subject using full subscription validation.
2. Allocate a shared, monotonically increasing subscription ID.
3. Create a bounded message channel using the configured subscription capacity.
4. Send a `Command::Subscribe` to the connection handler.
5. Return a `Subscriber` backed by the receiving side of that channel.

Subscription validation always runs, even when publish-side subject validation has been disabled. Queue-group names are additionally checked for empty or whitespace-containing values.

```mermaid
sequenceDiagram
    participant App as Application
    participant Client as Client Core
    participant Handler as Connection Handler
    participant Server as NATS Server
    App->>Client: subscribe subject
    Client->>Client: Validate subject and allocate SID
    Client->>Handler: Subscribe command
    Handler->>Server: SUB command
    Server-->>Handler: Published messages
    Handler-->>App: Subscriber stream
```

## Request And Response Exchanges

The request API offers convenience methods and a customizable builder:

- `request` creates a request with a payload.
- `request_with_headers` creates a request with headers and a payload.
- `send_request` accepts a `Request` configured with payload, headers, timeout, and optional inbox.

A `Request` is a builder-style value. Its fields are optional, so an omitted payload becomes empty bytes. A request timeout overrides the client's default timeout. Calling `timeout(None)` explicitly disables the timeout, whereas omitting `timeout` preserves the client's default. A custom inbox overrides the generated inbox.

When no custom inbox is supplied, the client creates a unique inbox and sends a request command with a one-shot response channel. When an inbox is supplied, the client subscribes to that inbox, publishes the request with the inbox as its reply subject, and waits for the next message on the subscription.

Both paths recognize a NATS `NO_RESPONDERS` status and return `RequestErrorKind::NoResponders`. A timeout returns `RequestErrorKind::TimedOut`; invalid subjects and oversized payloads are rejected before sending.

```mermaid
flowchart TD
    RequestCall["Request API"] --> BuildRequest["Build Request"]
    BuildRequest --> InboxDecision{{"Custom Inbox?"}}
    InboxDecision -->|"No"| GeneratedInbox["Generate Inbox and One Shot Channel"]
    InboxDecision -->|"Yes"| ExistingInbox["Subscribe to Custom Inbox"]
    GeneratedInbox --> SendRequest["Send Request Command"]
    ExistingInbox --> PublishReply["Publish with Reply Subject"]
    PublishReply --> WaitMessage["Wait for Subscriber Message"]
    SendRequest --> WaitResponse["Wait for One Shot Response"]
    WaitMessage --> TimeoutDecision{{"Response Before Timeout?"}}
    WaitResponse --> TimeoutDecision
    TimeoutDecision -->|"Yes"| Response["Return Message"]
    TimeoutDecision -->|"No"| TimedOut["Return Timed Out Error"]
```

## Inbox Generation

`new_inbox` combines the configured inbox prefix with a library-generated unique identifier. The resulting subject is intended for reply routing and is used by the request implementation when the caller does not provide a custom inbox.

The shared prefix and generator allow cloned clients to create unique inboxes without coordinating through a separate application-level lock.

## Payload Limits And Subject Validation

Client-side payload checks are designed to prevent requests that the server would reject or that would otherwise time out. For messages with headers, the check uses the serialized header wire length plus the payload length, matching the NATS `HPUB` total used by the server.

The negotiated limit is stored atomically and can be read with `max_payload`. Before the first server information message, the client uses its default limit. The connection layer can update the shared value when server information changes.

Publish validation rejects empty subjects and, unless configured otherwise, invalid publish subjects. Subscription validation always applies full subject syntax rules, including dot structure. This distinction lets specialized publishers opt out of publish validation while keeping subscription safety intact.

## Connection State And Server Information

The client provides read-only snapshots for operational decisions:

- `connection_state` returns the current connection `State`.
- `try_server_info` returns `None` until server information has been observed.
- `server_info` returns the latest information or a default value when none is available.
- `is_server_compatible` compares the observed server version with a requested major, minor, and patch version.
- `timeout` returns the default request timeout configured at client creation.

Compatibility checks use a parsed three-part server version. An unparsable version is treated as incompatible. The result describes the connected server only; it does not guarantee that a JetStream leader elsewhere in the topology runs the same version.

## Flush, Drain, And Reconnect

### Flush

`flush` sends a command containing a one-shot observer and waits until the connection handler confirms that buffered messages have been flushed. It distinguishes failure to send the flush command from failure while performing the flush.

### Drain

`drain` asks the handler to stop accepting new work, drain subscriptions, flush remaining messages, and close the connection. Existing subscriber streams are closed after draining, and later commands fail because the handler is no longer available.

### Force Reconnect

`force_reconnect` sends a reconnect command but does not wait for the connection to be re-established. It is intended for explicit actions such as re-triggering authentication callbacks or manually rebalancing connections; normal connection loss is handled automatically by the surrounding connection machinery.

```mermaid
stateDiagram-v2
    Connected --> Flushing: flush
    Flushing --> Connected: flush confirmed
    Connected --> Draining: drain
    Draining --> Closed: subscriptions drained and connection closed
    Connected --> Reconnecting: force reconnect
    Reconnecting --> Connected: connection established
    Reconnecting --> Reconnecting: retry
```

## Server-Pool Management

`server_pool` returns a snapshot of configured and discovered servers, including per-server metadata such as failed attempts and connection history. `set_server_pool` parses and validates a replacement pool, rejects an empty pool, and sends the update to the connection handler.

Replacing the pool affects future reconnect attempts rather than closing the current connection. The operation preserves per-server state for addresses present in both pools and resets the global reconnection-attempt counter. Callers can follow it with `force_reconnect` when the new pool should apply immediately.

The pool rules also preserve transport and TLS semantics. WebSocket and non-WebSocket URLs cannot be mixed, and a pool that requires unsupported TLS configuration is rejected without changing the current pool.

## Statistics

`statistics` returns an `Arc<Statistics>` containing atomic counters for the entire client lifecycle:

| Counter | Meaning |
| --- | --- |
| `in_bytes` | Application payload bytes received, excluding protocol overhead. |
| `out_bytes` | Application payload bytes sent, excluding protocol overhead. |
| `in_messages` | Messages received. |
| `out_messages` | Messages sent. |
| `connects` | Initial connection plus successful reconnects. |

Because the counters are atomic and shared through `Arc`, they can be retained by monitoring tasks and read safely while the client continues operating.

## Error Handling Model

Client Core reports errors close to the operation that caused them. Callers should generally inspect the operation-specific error kind before deciding whether to retry:

| Operation | Important error kinds |
| --- | --- |
| Publish | Invalid subject, maximum payload exceeded, send failure |
| Subscribe | Invalid subject, invalid queue name, send or client failure |
| Request | Invalid subject, maximum payload exceeded, timeout, no responders, client failure |
| Flush | Command send failure, flush failure |
| Reconnect | Command send failure |
| Set server pool | Invalid address, empty pool, mixed schemes, configuration failure, send failure |
| Read server pool | Send or response-channel failure |

Most operations are asynchronous and can fail if the connection handler has already stopped. A successful command submission means the handler accepted the operation; it does not necessarily mean that a remote server has processed the message unless the API explicitly waits for confirmation, as `flush` and request operations do.

## Integration Boundaries

Client Core is part of the upstream NATS Rust Client and is consumed by OpenFrame's desktop application through the pinned `async_nats` dependency. The module relies on adjacent NATS library concerns for:

- Connection state and transport execution.
- Server discovery and reconnect policy.
- Subject conversion and validation.
- Header representation and wire-length calculation.
- Inbound and outbound message types.
- Connection options such as request timeout, inbox prefix, subscription capacity, and subject-validation behavior.

Those concerns are intentionally not duplicated here. Client Core provides the stable application-facing orchestration layer that turns them into publish, subscribe, request, lifecycle, and observability operations.

## Operational Guidance

- Reuse cloned `Client` handles rather than creating a connection per task.
- Use `flush` when an application must know that queued messages have been handed to the transport.
- Use `drain` for graceful shutdown so subscriptions and pending output are handled in order.
- Set request-specific timeouts for operations whose latency differs from the client default.
- Treat `NoResponders` differently from `TimedOut`: the former indicates no active service, while the latter indicates that a response did not arrive in time.
- Read `statistics` from a monitoring task to observe lifecycle activity without taking ownership of the client.
- Treat `server_info` as a snapshot and use `try_server_info` when the distinction between unavailable and default information matters.
- Apply a new server pool with `set_server_pool`, then call `force_reconnect` only when immediate adoption is required.

## Source Reference

The implementation documented here is from the NATS Rust Client repository:

- [Client Core implementation](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/client.rs)

The source repository and commit are taken from the component header supplied for this documentation run.

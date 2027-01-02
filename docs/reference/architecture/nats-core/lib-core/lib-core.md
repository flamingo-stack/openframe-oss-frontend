# Lib Core

Lib Core is the foundational runtime layer of the asynchronous NATS client consumed by OpenFrame desktop applications. It defines the public connection entry points, server-address abstraction, connection metadata, event model, subscription stream, and the internal asynchronous connection loop that coordinates publishing, requests, subscriptions, flushing, draining, and reconnection.

The implementation is provided by the `async_nats` artifact from the NATS Rust client repository. The documented source is [async-nats/src/lib.rs](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/lib.rs).

## Purpose and Scope

Lib Core sits at the center of the NATS client. It is responsible for turning a server address and connection options into a cloneable client, then driving all protocol activity through a background connection handler.

Its primary responsibilities are:

- Parse and normalize NATS, TLS, WebSocket, and secure WebSocket server addresses.
- Establish initial connections using default or caller-supplied options.
- Construct the client-side connection metadata sent in the NATS `CONNECT` protocol message.
- Expose server metadata received through `INFO` messages.
- Route publish, request, subscribe, unsubscribe, flush, drain, and reconnect commands to one connection task.
- Convert incoming protocol messages into `Message` values delivered through asynchronous streams.
- Multiplex request replies over a shared inbox subscription.
- Emit lifecycle, server-error, and slow-consumer events.
- Preserve subscriptions and the request multiplexer across reconnects where possible.
- Provide deterministic subscription cleanup through explicit unsubscribe and drain operations.

Lib Core does not define the higher-level JetStream, service, options, message, header, subject, or connection-management APIs themselves. It assembles those subsystems into the public `async_nats` client surface and supplies the shared orchestration layer that they rely on.

## Architectural Position

The OpenFrame desktop application consumes the `async_nats` library. Lib Core is the library boundary between application-level asynchronous calls and the NATS protocol machinery implemented by the connection and connector subsystems.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] -->|"async_nats API"| Lib["Lib Core"]
    Lib -->|"connection commands"| Handler["Connection Handler"]
    Handler -->|"socket I/O"| Server["NATS Server"]
    Server -->|"protocol operations"| Handler
    Handler -->|"messages and events"| Lib
    Lib -->|"streams and results"| App
```

The module is part of the `nats-core` area and works with the following adjacent concerns represented in the module tree:

- Authentication supplies credentials and nonce-signing behavior used during connection setup.
- Client operations provide publish, request, subscribe, statistics, and server-information APIs.
- Connection management models connection state and whether buffered output should be flushed.
- Connector management selects servers, establishes transport connections, and handles reconnect policy.
- Options configure security, buffers, timeouts, callbacks, and reconnect behavior.
- Message, header, and subject facilities provide the types carried by protocol operations.
- JetStream and service APIs build higher-level messaging features on top of the core client.

## Core Components

### Public Data Types

#### `ConnectInfo`

`ConnectInfo` describes the client capabilities and authentication material sent to a NATS server during connection establishment. It includes protocol flags, client identity, language and version metadata, TLS requirements, authentication fields, header support, and no-responder support.

Its custom `Debug` implementation redacts the JWT, signature, password, and authorization token. Public keys, usernames, and non-secret configuration remain visible for diagnostics.

#### `Protocol`

`Protocol` identifies the NATS protocol generation used by the client:

- `Original` uses the original protocol behavior.
- `Dynamic` advertises dynamic server discovery and lame-duck-mode support.

#### `ServerInfo`

`ServerInfo` represents server-provided connection metadata. It includes the server identity, host and port, version, authentication and TLS requirements, maximum payload, protocol version, assigned client ID, discovered server URLs, headers support, cluster and domain information, and JetStream availability.

The connection handler updates the watched server information whenever it receives an `INFO` operation.

#### `Event`

`Event` is the lifecycle and error notification model emitted by the connector and connection handler. Its variants cover connected and disconnected transitions, draining, closure, lame-duck mode, slow consumers, server errors, and client errors.

The `Display` implementation produces concise operational messages suitable for tracing or callback logging.

#### `Subscriber`

`Subscriber` is an asynchronous stream of `Message` values. It owns a subscription identifier, a receiver for incoming messages, and a command sender connected to the background connection task.

It implements `Stream`, so consumers can process messages with standard asynchronous stream combinators. It also provides:

- `unsubscribe`, which reliably sends an unsubscribe command and closes the local receiver.
- `unsubscribe_after`, which stops the subscription after a cumulative message count.
- `drain`, which stops accepting new messages while allowing in-flight messages to be delivered.

Dropping a subscriber attempts a best-effort unsubscribe. If the command channel is full and a Tokio runtime is available, Lib Core schedules an asynchronous retry. If no runtime is available, cleanup remains best effort and never panics.

#### `ServerAddr` and `ToServerAddrs`

`ServerAddr` wraps a parsed URL and supports the schemes `nats`, `tls`, `ws`, and `wss`. When a scheme is omitted, `nats://` is assumed. When a port is omitted, the known scheme default is used, with port `4222` as the NATS fallback.

The address abstraction exposes helpers for:

- Reading the scheme, host, port, URL string, username, and password.
- Determining whether TLS is required.
- Determining whether the endpoint uses WebSockets.
- Resolving the host and port to socket addresses.
- Detecting embedded URL credentials.

`ToServerAddrs` allows a single address, string, vector, slice, or collection of parsed addresses to be passed to connection functions without requiring callers to normalize the input first.

## Connection Lifecycle

The main public entry points are `connect` and `connect_with_options`.

`connect` applies default `ConnectOptions`. `connect_with_options` performs the complete setup sequence:

1. Read the configured ping interval.
2. Create event and connection-state channels.
3. Initialize shared payload limits and connection statistics.
4. Construct the connector with TLS, authentication, discovery, timeout, buffer, reconnect, and callback settings.
5. Optionally attempt the initial connection immediately when retry-on-initial-connect is disabled.
6. Create watched server information and the client command channel.
7. Construct the cloneable `Client`.
8. Spawn an event-forwarding task that logs events and invokes the configured event callback.
9. Spawn the connection task.
10. Let the connection task establish the initial connection when deferred retry is enabled.
11. Run the `ConnectionHandler` until the command channel closes or reconnect attempts are exhausted.

```mermaid
flowchart TD
    Start["connect or connect_with_options"] --> Parse["Normalize server addresses"]
    Parse --> Configure["Build connector and shared channels"]
    Configure --> Initial{{"Initial connection succeeds?"}}
    Initial -->|"yes"| Client["Create cloneable Client"]
    Initial -->|"no and retry disabled"| Error["Return ConnectError"]
    Initial -->|"no and retry enabled"| Background["Defer connection to background task"]
    Client --> Tasks["Spawn event and connection tasks"]
    Background --> Tasks
    Tasks --> Running["Run ConnectionHandler"]
    Running --> Reconnect{{"Connection lost?"}}
    Reconnect -->|"yes"| Retry["Reconnect through Connector"]
    Retry --> Running
    Reconnect -->|"no"| Closed["Close after drain or command channel shutdown"]
```

## Connection Handler

`ConnectionHandler` is the central event loop. It owns the active transport connection, connector, subscription table, request multiplexer, ping timers, flush observers, and drain state.

The handler concurrently performs four classes of work:

1. Poll server input and translate protocol operations into application messages or events.
2. Receive commands from the client and enqueue protocol operations for the server.
3. Write and flush buffered operations according to the connection's flush policy.
4. Maintain liveness and clean up abandoned request state.

The handler uses bounded Tokio channels. This keeps application-facing operations asynchronous and prevents each client clone or subscription from owning a separate socket task.

```mermaid
sequenceDiagram
    participant App as "Application"
    participant Client as "Client"
    participant Handler as "Connection Handler"
    participant Server as "NATS Server"
    App->>Client: "publish, request, subscribe, or drain"
    Client->>Handler: "send Command"
    Handler->>Handler: "enqueue ClientOp"
    Handler->>Server: "write protocol operation"
    Server-->>Handler: "INFO, MESSAGE, PING, PONG, or ERROR"
    Handler->>Handler: "route operation"
    Handler-->>Client: "message, result, or event"
    Client-->>App: "stream item or callback notification"
```

## Command and Protocol Routing

The public client methods do not write directly to the socket. They send commands to the handler:

- `Publish` carries an outbound message, including subject, payload, optional reply subject, and headers.
- `Request` carries a subject, payload, reply subject, optional headers, and a one-shot response sender.
- `Subscribe` registers a subscription identifier, subject, optional queue group, and message sender.
- `Unsubscribe` removes a subscription immediately or applies a message limit.
- `Flush` registers an observer that is completed when buffered output reaches the transport.
- `Drain` requests subscription or whole-client shutdown after in-flight work is completed.
- `Reconnect` asks the handler to close and recreate the transport.
- Server-pool commands query or replace connector server candidates.

The handler converts these commands into protocol-level `ClientOp` values such as publish, subscribe, unsubscribe, ping, pong, and connect operations.

## Publish and Request Flow

Publishing increments outbound message statistics, accounts for payload, subject, reply, and header sizes, and enqueues a publish operation.

Requests use a shared multiplexer instead of creating a new subscription for every request. The first request creates a wildcard inbox subscription with a reserved subscription identifier. Each request receives a unique token, and the token is stored with a one-shot sender. Replies are matched by stripping the multiplexer prefix from the reply subject and forwarding the message to the corresponding sender.

```mermaid
flowchart TD
    Request["Request with subject and payload"] --> Token["Create inbox prefix and request token"]
    Token --> Register["Register one-shot sender in multiplexer"]
    Register --> Publish["Publish request with reply subject"]
    Publish --> Reply["Receive reply on shared inbox"]
    Reply --> Match["Extract token from reply subject"]
    Match --> Forward["Forward Message to waiting request"]
    Forward --> Complete["Remove token and complete future"]
```

Abandoned requests are detected because their one-shot receivers are closed. The multiplexer prunes closed senders when the table reaches a threshold and during periodic maintenance. It also shrinks excess hash-map capacity after bursts. This bounds retained request state without requiring the caller to explicitly cancel every timed-out request.

## Subscription Flow and Backpressure

A subscription allocates a message channel and registers the subscription with the handler. Incoming `MESSAGE` operations are converted into `Message` values and sent to the matching channel.

The handler distinguishes three delivery outcomes:

- Successful send increments the subscription's delivered count.
- A full channel emits a `SlowConsumer` event and leaves the subscription registered.
- A closed channel removes the subscription and enqueues an unsubscribe operation.

`unsubscribe_after` uses the cumulative delivered count. If the configured limit has already been reached, the subscription is removed immediately. Otherwise, the handler keeps the subscription until the limit is met.

## Draining and Shutdown

Draining is different from immediate unsubscribe. For a subscription, the handler sends an unsubscribe protocol operation, sends a ping to establish an ordering boundary, and removes the subscription after previously queued messages have been processed. For a whole client, it marks the handler as draining, drains every subscription, notifies listeners with `Event::Draining`, and exits after the final drain boundary is reached.

The command receiver closing also causes the handler to stop. In that path, the connector emits `Event::Closed`. Explicit drain is therefore the preferred graceful shutdown path when callers need in-flight messages to be delivered.

## Reconnection Behavior

When transport I/O fails, the handler:

1. Resets pending ping accounting.
2. Emits `Event::Disconnected`.
3. Marks connection state as disconnected.
4. Asks the connector to select and establish a new server connection.
5. Publishes updated server information.
6. Removes subscriptions whose receivers are already closed.
7. Re-sends active subscription registrations.
8. Reapplies remaining `unsubscribe_after` limits based on messages already delivered.
9. Prunes abandoned request senders.
10. Re-subscribes the request multiplexer when it exists.

A reconnect request follows the same path after the current stream is shut down. Connector policy controls delays, server pools, authentication, maximum reconnects, and discovered-server handling.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Connected: "connection established"
    Connected --> Disconnected: "I/O failure or reconnect request"
    Disconnected --> Reconnecting: "connector retries"
    Reconnecting --> Connected: "server accepted connection"
    Reconnecting --> Closed: "retry policy exhausted"
    Connected --> Draining: "client or subscription drain"
    Draining --> Closed: "flush and in-flight delivery complete"
    Closed --> [*]
```

## Events and Errors

Lib Core exposes two error layers:

- `ConnectError` classifies failures encountered while parsing addresses, resolving DNS, authenticating, authorizing, negotiating TLS, performing I/O, timing out, exhausting reconnects, or validating configuration.
- `ServerError` and `ClientError` represent runtime callback and event failures, including authorization violations, slow consumers, maximum reconnects, and invalid reconnect callback results.

`Event::ServerError` and `Event::ClientError` preserve these distinctions for asynchronous observation. Connection setup errors are returned directly from `connect` or `connect_with_options`.

## Address and Security Considerations

Server addresses may contain credentials, and `ConnectInfo` may contain JWTs, signatures, passwords, or authorization tokens. Lib Core takes two important precautions:

- `ConnectInfo` redacts sensitive fields in debug output.
- Address parsing exposes credentials for connector use but does not require callers to place them in logs.

TLS requirements are derived from both endpoint schemes and connection options. The supported endpoint schemes distinguish plain NATS, TLS, WebSocket, and secure WebSocket transports. Certificate and authentication configuration is passed to the connector rather than handled by application code.

## Operational Characteristics

### Concurrency Model

The client is cloneable, while one background handler owns the active connection. Client clones communicate with that handler through a command channel. Each subscription has a separate bounded message channel, and each request has a one-shot response channel.

### Liveness

The handler sends periodic pings and tracks outstanding pings. If too many pings remain unanswered, it treats the connection as disconnected. Incoming server activity resets the ping timer. Server pings are answered with pongs.

### Statistics

Publish and request paths update outbound message and byte statistics. Incoming messages update inbound message statistics. The statistics object is shared with the client and connector so callers can observe aggregate connection activity.

### Subject and Queue Validation

Internal validation rejects empty subjects, protocol-breaking whitespace, malformed dot structure for subscriptions, and empty or whitespace-containing queue groups. This protects protocol framing before operations are written to the server.

## Usage Pattern

A minimal application flow is:

```rust
use futures_util::StreamExt;

#[tokio::main]
async fn main() -> Result<(), async_nats::Error> {
    let client = async_nats::connect("nats://localhost:4222").await?;
    let mut subscriber = client.subscribe("openframe.events").await?;

    client
        .publish("openframe.events", "ready".into())
        .await?;

    if let Some(message) = subscriber.next().await {
        println!("received {message:?}");
    }

    subscriber.unsubscribe().await?;
    Ok(())
}
```

For production connections, use `connect_with_options` and configure authentication, TLS, reconnect limits, timeouts, buffer capacities, event callbacks, and server discovery behavior through `ConnectOptions`.

## Component Inventory

The Lib Core component set includes:

- Connection entry points: `connect`, `connect_with_options`.
- Connection metadata: `ConnectInfo`, `ServerInfo`, `Protocol`.
- Address handling: `ServerAddr`, `ToServerAddrs`, `from_url`, `as_url_str`, `scheme`, `host`, `port`, `socket_addrs`, `tls_required`, `is_websocket`, `username`, `password`, `has_user_pass`, and `into_inner`.
- Subscription lifecycle: `Subscriber`, `unsubscribe`, `unsubscribe_after`, and `drain`.
- Event reporting: `Event` and runtime error variants.
- Internal orchestration: `ConnectionHandler`, command routing, protocol operation routing, request multiplexing, ping handling, flushing, and reconnect restoration.

These components form the common runtime foundation used by the client, connection-management, connector-management, message, subject, header, options, service, and JetStream areas of the NATS client.

## Source and Maintenance Notes

The implementation documented here is from the pinned NATS Rust client source used by OpenFrame's desktop application. When behavior changes, update this document together with the corresponding `async-nats/src/lib.rs` implementation and its tests, especially tests covering secret redaction, address normalization, subscriber cleanup, and request-multiplexer pruning.

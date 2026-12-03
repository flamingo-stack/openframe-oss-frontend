# Core Lib

The Core Lib module is the public top-level module of the `async_nats` Rust client used by the OpenFrame desktop application. It provides the connection entry points, server-address model, connection and lifecycle events, subscription stream, protocol metadata, and common error types that connect application code to a NATS server.

The implementation is provided by the [OpenFrame NATS client source](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/lib.rs). In this repository, the module is consumed by the desktop application through the `async_nats` artifact.

## Purpose And Scope

Core Lib is the integration boundary between application code and the lower-level NATS client internals. It does not implement every messaging feature itself. Instead, it assembles and exposes the client, connection, authentication, message, subject, header, status, JetStream, and service modules.

Its responsibilities are to:

- Accept one or more NATS server addresses and normalize them into `ServerAddr` values.
- Establish a client using default settings or a caller-provided `ConnectOptions` value.
- Start the asynchronous connection handler that processes commands, server operations, reconnects, pings, flushes, and drains.
- Expose cloneable client-facing types such as `Client`, `Subscriber`, `Message`, and `ConnectOptions`.
- Represent server capabilities and connection lifecycle state through `ServerInfo`, `Protocol`, and `Event`.
- Provide typed connection failures through `ConnectError` and `ConnectErrorKind`.
- Re-export supporting APIs so callers can use the NATS client without reaching into private implementation modules.

## Architectural Position

Core Lib sits above transport and protocol internals and below OpenFrame application features. Public calls are converted into commands sent to one connection handler. The handler owns the connection, routes incoming messages to subscriptions or request waiters, and coordinates reconnection.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Api["Core Lib Public API"]
    Api --> Options["ConnectOptions"]
    Api --> Client["Client"]
    Api --> Subscriber["Subscriber Stream"]
    Client --> Commands["Command Channel"]
    Commands --> Handler["ConnectionHandler"]
    Handler --> Connector["Connector"]
    Connector --> Transport["NATS Connection"]
    Transport --> Server["NATS Server"]
    Handler --> Message["Message Delivery"]
    Message --> Subscriber
```

The module also re-exports `Subject`, `ToSubject`, `HeaderMap`, `HeaderName`, `HeaderValue`, `Auth`, `StatusCode`, and `Message`. Feature-gated exports expose JetStream, service, datetime, cryptography, WebSocket, and TLS-related functionality when enabled by the crate configuration.

## Connection Lifecycle

### Connection Entry Points

`connect` is the convenience entry point. It accepts any supported `ToServerAddrs` value and applies the default `ConnectOptions` configuration.

`connect_with_options` accepts the same address forms and an explicit `ConnectOptions` value. It constructs event and state channels, creates connection statistics, initializes the connector, creates the public `Client`, and starts the asynchronous connection-handler task.

The initial connection behavior depends on `ConnectOptions::retry_on_initial_connect`:

- When disabled, the function attempts the initial connection before returning the client.
- When enabled, the connection task performs the initial connection asynchronously and can retry according to connector policy.
- Configuration errors are rejected before a connection attempt.

```mermaid
sequenceDiagram
    participant App as Application
    participant Core as Core Lib
    participant Connector as Connector
    participant Server as NATS Server
    participant Handler as Connection Handler

    App->>Core: connect or connect_with_options
    Core->>Connector: Build connector and channels
    alt Initial retry disabled
        Connector->>Server: Establish connection
        Server-->>Connector: INFO and connection state
        Connector-->>Core: Return Client
    else Initial retry enabled
        Core-->>App: Return Client after setup
        Handler->>Connector: Connect asynchronously
        Connector->>Server: Establish connection
        Server-->>Handler: INFO and connection state
    end
    App->>Core: Publish, request, or subscribe
    Core->>Handler: Send command
    Handler->>Server: Write NATS operation
    Server-->>Handler: Read protocol operation
    Handler-->>App: Deliver message or event
```

### Connection Handler

`ConnectionHandler` is an internal event loop that bridges the public command channel and one shared NATS connection. Its processing cycle:

1. Polls the ping interval and sends protocol `PING` operations.
2. Reads all immediately available server operations.
3. Handles incoming `INFO`, `PING`, `PONG`, `ERROR`, and `MESSAGE` operations.
4. Removes subscriptions that have completed draining.
5. Processes queued publish, request, subscribe, unsubscribe, flush, drain, reconnect, and server-pool commands.
6. Writes and flushes pending protocol operations.
7. Prunes abandoned request waiters.
8. Repeats until the connection closes, a reconnect is requested, or the command channel closes.

The handler limits pending pings. If too many pings remain unanswered, it treats the connection as disconnected and delegates recovery to the connector.

## Server Addresses And Resolution

`ServerAddr` wraps a parsed URL and supports these schemes:

- `nats` for the standard NATS protocol.
- `tls` for TLS-required NATS connections.
- `ws` for WebSocket connections.
- `wss` for TLS-secured WebSocket connections.

When a scheme is omitted, parsing adds `nats://`. When a port is omitted, `port` uses the scheme's known default and falls back to port `4222`.

The address API exposes:

- `from_url` and `FromStr` parsing and validation.
- `into_inner` to recover the underlying URL.
- `scheme`, `host`, `port`, and `as_url_str` for normalized address data.
- `username`, `password`, and `has_user_pass` for optional URL credentials.
- `tls_required` and `is_websocket` for transport selection.
- `socket_addrs` for asynchronous DNS resolution.

`ToServerAddrs` generalizes connection input. Implementations cover a single `ServerAddr`, strings, vectors and slices of strings, vectors and slices of `ServerAddr`, and references to supported values.

```mermaid
flowchart TD
    Input["Connection Address Input"] --> Parse["ToServerAddrs Conversion"]
    Parse --> Address["ServerAddr"]
    Address --> Validate["Validate Scheme and URL"]
    Validate --> Resolve["Resolve Host and Port"]
    Resolve --> Connector["Connector Server Pool"]
    Connector --> Transport["NATS, TLS, or WebSocket Transport"]
```

## Public Data Model

### `ConnectInfo`

`ConnectInfo` models the CONNECT payload sent to the NATS server. It contains protocol and client metadata, authentication material, TLS requirements, echo behavior, header support, and no-responder support.

The custom `Debug` implementation redacts the JWT, signature, password, and authorization token. This prevents credential values from appearing in logs while retaining useful non-secret connection context such as the username, client name, language, and protocol.

### `ServerInfo`

`ServerInfo` represents information sent by the server during the initial handshake and later topology updates. It includes server identity, host and port, version, authentication and TLS capabilities, maximum payload, client ID, discovered server URLs, header support, lame-duck status, cluster and domain information, and JetStream availability.

The connection handler publishes the latest value through a watch channel and raises a lifecycle event when the server enters lame-duck mode.

### `Protocol`

`Protocol::Original` identifies the original NATS protocol. `Protocol::Dynamic` identifies support for dynamic cluster reconfiguration and lame-duck-mode behavior.

### `Event`

The event stream communicates connection and server conditions:

- `Connected` and `Disconnected` describe connection transitions.
- `LameDuckMode` indicates that the server is preparing to leave service.
- `Draining` indicates that client shutdown or subscription draining has started.
- `Closed` indicates that the client event loop has ended.
- `SlowConsumer` identifies a subscription whose delivery channel is full.
- `ServerError` and `ClientError` carry protocol or client-side failures.

## Publishing, Requests, And Subscriptions

### Publish Flow

A publish operation becomes a `Command::Publish` containing a subject, payload, optional reply subject, and optional headers. The connection handler records outbound message and byte statistics, translates the command into a protocol operation, and writes it to the connection.

Subject validation protects protocol framing. Publish subjects must be non-empty and cannot contain spaces, tabs, carriage returns, or line feeds. Subscription subjects apply additional structural checks, rejecting leading dots, trailing dots, and consecutive dots.

### Request Flow

Requests use a shared inbox subscription and a `Multiplexer`. Each request receives a unique token. The token is inserted into a pending-sender map, the request is published with a generated reply subject, and the corresponding reply is routed back to the request's one-shot channel.

The multiplexer removes abandoned waiters and periodically shrinks excess capacity. This prevents callers that time out or drop their futures from retaining request senders indefinitely. The pruning strategy keeps pending requests while bounding abandoned request growth and amortizing map maintenance.

```mermaid
sequenceDiagram
    participant App as Application
    participant Client as Client
    participant Handler as Connection Handler
    participant Server as NATS Server
    participant Mux as Request Multiplexer

    App->>Client: Send request
    Client->>Handler: Request command with reply token
    Handler->>Mux: Store token and response sender
    Handler->>Server: Publish request with inbox reply subject
    Server-->>Handler: Reply on shared inbox
    Handler->>Mux: Match token
    Mux-->>Client: Deliver Message
    Client-->>App: Resolve request
```

### Subscription Flow

`Subscriber` implements `futures_util::Stream<Item = Message>`. A subscription has a subject, an optional queue group, a delivery channel, a subscription ID, and a delivered-message count.

Incoming messages are routed by subscription ID. If the delivery channel is full, the handler emits `Event::SlowConsumer`. If the channel is closed, the handler removes the subscription and sends an unsubscribe operation.

A subscriber can be closed in three ways:

- `unsubscribe` sends an unsubscribe command, closes the receiver, and waits for the command to be accepted.
- `unsubscribe_after` stops the subscription after a configured total message count.
- `drain` sends an unsubscribe while allowing in-flight messages to be delivered before the stream closes.

Dropping a subscriber attempts a best-effort unsubscribe. It first uses a synchronous channel send, then schedules an asynchronous retry when a Tokio runtime is available and the command channel is full.

## Reconnection And Draining

When a connection fails, the handler emits `Disconnected`, updates the connection state, and asks the connector to establish a replacement connection. After reconnection it:

1. Publishes the latest server information.
2. Removes closed subscriptions.
3. Re-sends active subscriptions and recalculates remaining message limits.
4. Recreates the shared request multiplexer subscription.
5. Prunes abandoned request waiters before resuming traffic.

A client-wide drain marks the handler as draining, unsubscribes all active subscriptions, sends a ping as a synchronization point, and exits after pending messages and unsubscribe operations have been processed.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Connected: Initial connection succeeds
    Pending --> Failed: Configuration or initial connection error
    Connected --> Reconnecting: I/O failure or reconnect request
    Connected --> Draining: Client drain requested
    Reconnecting --> Connected: Replacement connection succeeds
    Reconnecting --> Failed: Reconnect limit or fatal error
    Draining --> Closed: Subscriptions and pending work complete
    Failed --> [*]
    Closed --> [*]
```

## Error Handling

`ConnectErrorKind` categorizes failures encountered while creating or restoring a connection:

- `ServerParse` for malformed server addresses.
- `Dns` for hostname resolution failures.
- `Authentication` for failed nonce signing or authentication setup.
- `AuthorizationViolation` for server authorization rejection.
- `TimedOut` for connection timeouts.
- `Tls` for TLS setup or policy failures.
- `Io` for other I/O failures.
- `MaxReconnects` when reconnect attempts are exhausted.
- `Configuration` for incompatible settings or unsupported connection configuration.

`ConnectError` preserves the category and can retain an underlying source error. `ServerError` represents server-side authorization, slow-consumer, or other protocol errors. `ClientError` represents client-side failures such as exhausted reconnects or an invalid reconnect callback result.

## Feature And Module Boundaries

Core Lib exposes the following neighboring capabilities through the crate's public module structure:

| Capability | Exposed API | Role |
|---|---|---|
| Client operations | `Client`, `Request`, `Statistics` | Publish, request, subscribe, flush, drain, and connection state access |
| Connection options | `ConnectOptions` | Authentication, TLS, reconnect, buffering, callbacks, and protocol behavior |
| Messages | `Message`, `message::OutboundMessage` | Incoming and outgoing payloads, headers, replies, and status metadata |
| Subjects | `Subject`, `ToSubject` | Subject parsing, validation, and conversion |
| Headers | `HeaderMap`, `HeaderName`, `HeaderValue` | NATS message headers |
| Authentication | `Auth` | Authentication configuration used by the connector |
| JetStream | `jetstream` | Streams, consumers, key-value storage, and object storage when enabled |
| Services | `service` | Request-oriented NATS services when enabled |
| Status and time | `StatusCode`, `datetime` | Message status and optional time utilities |

These capabilities are implemented by the broader `async_nats` crate. Core Lib provides their stable top-level assembly point; feature-specific behavior belongs in the corresponding module rather than in the connection entry points.

## Operational Considerations

- Use `connect_with_options` when the application needs explicit TLS, authentication, reconnect, timeout, buffer, event, or WebSocket settings.
- Prefer explicit `unsubscribe` or `drain` for deterministic subscription cleanup. Subscriber drop cleanup is intentionally best effort.
- Monitor `SlowConsumer` events because a full subscriber channel means application processing is not keeping up with server delivery.
- Treat `ServerInfo` as dynamic. The server-assigned client ID and discovered server list can change after reconnection.
- Do not log `ConnectInfo` fields by manually formatting secrets. Use its redacted `Debug` implementation when diagnostic output is needed.
- Ensure the caller runs inside a Tokio-compatible asynchronous runtime because connection processing, DNS resolution, channels, and subscriber streams are asynchronous.

## Testing Signals

The source tests cover address parsing for domains, IPv4, IPv6, TLS, and WebSocket schemes; conversion of string and typed address collections; redaction of authentication secrets; best-effort subscriber cleanup inside and outside a runtime; closed-channel behavior; and request-multiplexer pruning and capacity management.

Together, these tests protect the module's most important integration guarantees: safe connection metadata, flexible server input, non-panicking cleanup, bounded request bookkeeping, and predictable lifecycle behavior.

## Summary

Core Lib is the public orchestration layer for the asynchronous NATS client. It turns flexible server inputs and connection options into a cloneable client, drives a single shared connection through an asynchronous handler, routes publish and request traffic, exposes subscription streams, reports lifecycle events, and restores active work after reconnects. The OpenFrame desktop application relies on this boundary to use NATS without depending directly on transport-loop implementation details.

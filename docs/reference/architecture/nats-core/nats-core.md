# Nats Core

Nats Core is the NATS client foundation used by the OpenFrame desktop runtime through the pinned `async_nats` dependency, version `0.53.1`. It provides connection setup, authentication, transport management, messaging, subscriptions, request/reply workflows, status and subject utilities, services, and JetStream APIs.

The module source is organized under:

`nats.rs/async-nats/src`

The module contains approximately 440 indexed components. It is supplied by the NATS Rust Client dependency rather than implemented directly in the OpenFrame frontend.

## Purpose and Scope

Nats Core provides the runtime primitives required to communicate with NATS servers:

- Configure and establish authenticated connections.
- Select servers, reconnect, and negotiate transport security.
- Publish, subscribe, request, flush, drain, and manage client state.
- Represent messages, headers, subjects, status codes, and protocol responses.
- Expose NATS service request and response handling.
- Provide JetStream stream, consumer, message, publishing, key-value, and object-store APIs.
- Supply shared utilities such as date and time conversion.

The module is a library boundary between OpenFrame's desktop integration layer and NATS infrastructure. It does not provide frontend presentation components.

## Architecture Overview

```mermaid
flowchart TD
    OpenFrame["OpenFrame Desktop Runtime"] --> Options["Options Core"]
    Options --> Connector["Connector Management"]
    Connector --> Connection["Connection Management"]
    Connection --> Client["Client Core"]
    Client --> Message["Message Core"]
    Client --> Headers["Header Utils"]
    Client --> Subjects["Subject Utils"]
    Client --> Status["Status Utils"]
    Client --> Services["Service Core"]
    Client --> Jetstream["Jetstream Core"]
    Auth["Auth Core"] --> Options
    Datetime["Datetime Utils"] --> Jetstream
    Connection --> NatsServer["NATS Server"]
    Jetstream --> NatsServer
```

## Data Flow

Core NATS operations are routed through a shared asynchronous client and connection task. JetStream builds on that client to provide persistence and higher-level messaging abstractions.

```mermaid
sequenceDiagram
    participant App as OpenFrame Runtime
    participant Client as Client Core
    participant Conn as Connection Management
    participant Server as NATS Server
    participant Js as Jetstream Context

    App->>Client: Publish or request
    Client->>Conn: Send client operation
    Conn->>Server: Encode and transmit NATS frame
    Server-->>Conn: Return protocol response
    Conn-->>Client: Decode message or response
    Client-->>App: Deliver result

    App->>Js: Use stream or consumer API
    Js->>Client: Issue JetStream request
    Client->>Server: Send request
    Server-->>Client: Return JetStream response
    Client-->>Js: Decode typed result
    Js-->>App: Return stream, consumer, or message data
```

## Module Structure

The top-level module is composed of the following documented areas:

### Connection And Messaging

- **Auth Core** — Holds authentication inputs such as JWTs, NKeys, signatures, credentials, usernames, passwords, and tokens for connection setup.
- **Client Core** — Exposes the cloneable asynchronous client for publishing, subscribing, requesting, flushing, draining, reconnecting, and reading connection statistics.
- **Connection Management** — Owns protocol framing, asynchronous reads and writes, buffered output, parser state, connection state, and transport adapters.
- **Connector Management** — Maintains the server pool, selects connection targets, establishes TCP or WebSocket transports, negotiates TLS, performs the NATS handshake, and manages reconnect behavior.
- **Lib Core** — Provides public connection entry points, server-address handling, lifecycle events, subscriptions, and the internal asynchronous connection loop.
- **Message Core** — Defines inbound `Message` and outbound `OutboundMessage` values used by Core NATS operations.
- **Options Core** — Provides the `ConnectOptions` builder for transport, authentication, TLS, buffering, timeout, reconnect, discovery, and callback configuration.

### Protocol And Value Utilities

- **Datetime Utils** — Provides the configurable date and time abstraction used by JetStream and Service APIs.
- **Header Utils** — Validates, stores, converts, serializes, and encodes NATS headers.
- **Status Utils** — Represents and classifies NATS status codes.
- **Subject Utils** — Provides immutable NATS subject values and optional subject-syntax validation.

### Services

- **Service Core** — Creates discoverable NATS services, registers endpoints and groups, handles requests, publishes responses, and tracks service statistics.
- **Service Endpoint** — Converts subscribed NATS messages into service request streams and provides endpoint metadata and shutdown controls.

### JetStream

- **Jetstream Core** — Creates JetStream contexts from an existing NATS client and re-exports the primary JetStream types.
- **Jetstream Account** — Models account resource usage, limits, request counters, and tier information.
- **Jetstream Context** — Provides the main operational facade for streams, consumers, publishing, account metadata, key-value buckets, and object stores.
- **Jetstream Consumer Core** — Defines shared consumer configuration, state, delivery policies, acknowledgement policies, and management operations.
- **Jetstream Consumer Pull** — Implements on-demand pull consumption through stream-based fetch, batch, and request operations.
- **Jetstream Consumer Push** — Implements server-delivered push consumers, ordered consumption, heartbeats, flow control, and recovery.
- **Jetstream Kv Bucket** — Represents key-value bucket status derived from JetStream stream information.
- **Jetstream Kv Core** — Implements versioned key-value operations, conditional writes, deletes, purges, history, enumeration, and watches.
- **Jetstream Message** — Models JetStream deliveries, acknowledgements, direct stream reads, and publish-message construction.
- **Jetstream Object Store** — Provides chunked object storage, metadata management, uploads, downloads, listings, watches, links, renames, deletion, and sealing.
- **Jetstream Publish** — Defines the typed publish acknowledgment returned by JetStream.
- **Jetstream Response** — Defines the generic success-or-error envelope returned by JetStream requests.
- **Jetstream Stream** — Manages stream configuration and state, direct reads, message deletion and purging, and consumer lifecycle operations.

## Core Component Documentation

The component documentation for Nats Core is organized around the module areas above. For implementation details, consult the documentation pages for the relevant component:

- Use **Options Core**, **Auth Core**, **Connector Management**, and **Connection Management** for connection lifecycle concerns.
- Use **Client Core**, **Message Core**, **Header Utils**, **Subject Utils**, and **Status Utils** for Core NATS messaging.
- Use **Service Core** and **Service Endpoint** for request/reply service implementations.
- Use **Jetstream Core** and **Jetstream Context** as the entry point for JetStream functionality.
- Use the JetStream consumer, stream, message, publish, response, key-value, object-store, and account documentation for specialized persistence and delivery behavior.
- Use **Datetime Utils** when working with timestamps exposed by JetStream or Service APIs.

Together, these components form the asynchronous NATS foundation consumed by OpenFrame's desktop application runtime.
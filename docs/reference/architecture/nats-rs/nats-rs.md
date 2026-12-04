# Nats Rs

## Purpose

Nats Rs is the Rust NATS client module located at `nats.rs/async-nats/src`. It provides the asynchronous messaging foundation used by the OpenFrame desktop runtime through the `async_nats` Cargo dependency.

The module supports:

- NATS connection establishment and reconnection.
- Authentication, TLS, WebSocket, and connection configuration.
- Publishing, subscribing, request/reply messaging, and queue groups.
- NATS subjects, headers, messages, status codes, and lifecycle events.
- JetStream streams, consumers, publishing, key-value storage, and object storage.
- NATS services, endpoints, request handling, and service statistics.
- Protocol framing, transport management, server discovery, and connection state.

Nats Rs is implemented as a library dependency rather than a frontend interface. The OpenFrame application consumes its public client APIs from the desktop Rust layer.

## Architecture Overview

Nats Rs is organized in layers. The core client exposes application-facing operations, while connector and connection components manage server selection and protocol I/O. JetStream and Service components build higher-level messaging capabilities on top of the core client.

```mermaid
flowchart TD
    App["OpenFrame Desktop Runtime"] --> Client["Core Client"]
    Client --> Options["Core Options"]
    Client --> Connector["Core Connector"]
    Connector --> Connection["Core Connection"]
    Connection --> Server["NATS Server"]

    Client --> Message["Core Message"]
    Client --> Subject["Core Subject"]
    Client --> Header["Core Header"]
    Client --> Status["Core Status"]

    Client --> Jetstream["JetStream Context"]
    Jetstream --> Stream["JetStream Stream"]
    Jetstream --> Consumer["JetStream Consumer"]
    Jetstream --> Publish["JetStream Publish"]
    Jetstream --> KeyValue["JetStream Key-Value"]
    Jetstream --> ObjectStore["JetStream Object Store"]

    Client --> Service["Service Core"]
    Service --> Endpoint["Service Endpoint"]
```

## Data Flow

A typical request begins in the desktop runtime and travels through the client facade to the connector and connection layers. Responses are decoded into typed message, status, or JetStream structures before being returned to the caller.

```mermaid
sequenceDiagram
    participant App as OpenFrame Desktop Runtime
    participant Client as Core Client
    participant Connector as Core Connector
    participant Conn as Core Connection
    participant Nats as NATS Server

    App->>Client: Publish or request message
    Client->>Connector: Select active connection
    Connector->>Conn: Submit protocol command
    Conn->>Nats: Send NATS protocol data
    Nats-->>Conn: Return response or message
    Conn-->>Client: Decode protocol result
    Client-->>App: Return typed result
```

## Repository Structure

The module contains approximately 440 documented components under `nats.rs/async-nats/src`.

### Core Transport and Client

- `core-lib` — Public client entry point, connection APIs, lifecycle events, and shared exports.
- `core-options` — Connection configuration and builder policies.
- `core-connector` — Server-pool management, connection selection, discovery, TLS, and authentication orchestration.
- `core-connection` — NATS protocol framing, asynchronous transport I/O, buffering, and connection state.
- `core-client` — Publishing, subscriptions, request/reply operations, draining, flushing, and connection controls.
- `core-auth` — Optional authentication inputs and signing material.
- `core-message` — Inbound and outbound NATS message containers.
- `core-subject` — Immutable NATS subject values and validation.
- `core-header` — Validated message headers and wire serialization.
- `core-status` — Typed NATS status codes and classification.
- `core-datetime` — Backend-neutral datetime and timestamp handling.

### JetStream

- `jetstream-mod` — Public JetStream namespace and context construction.
- `jetstream-context` — High-level coordination for JetStream requests and resources.
- `jetstream-stream` — Stream configuration, lifecycle operations, and consumer management.
- `jetstream-consumer` — Shared consumer configuration, state, and management APIs.
- `jetstream-consumer-pull` — Pull-based, batch, fetch, and ordered message consumption.
- `jetstream-consumer-push` — Push-based and ordered push message consumption.
- `jetstream-message` — JetStream delivery metadata, publishing builders, and acknowledgments.
- `jetstream-publish` — Typed publish acknowledgments.
- `jetstream-response` — Generic success and error response envelopes.
- `jetstream-account` — Account usage, quota, request, and tier response models.
- `jetstream-kv` — Revision-aware key-value storage and watches.
- `jetstream-kv-bucket` — Key-value bucket status and stream metadata.
- `jetstream-object-store` — Chunked object uploads, downloads, metadata, links, and watches.

### Services

- `service-core` — Service registration, endpoint groups, queue groups, discovery, statistics, and shutdown.
- `service-endpoint` — Endpoint subscriptions, request conversion, endpoint statistics, and unsubscribe behavior.

## Core Components Documentation

Use the following component documentation as the primary references for understanding Nats Rs:

- **Core Lib** — Start here for the public `async_nats` API and the module's overall assembly.
- **Core Options** — Reference for connection policies, authentication, TLS, reconnect behavior, timeouts, and event hooks.
- **Core Connector** — Reference for server pools, transport negotiation, discovery, and reconnect coordination.
- **Core Connection** — Reference for protocol framing, asynchronous streams, buffering, and transport state.
- **Core Client** — Reference for publishing, subscriptions, request/reply messaging, and lifecycle operations.
- **Core Message**, **Core Subject**, **Core Header**, and **Core Status** — Reference for the fundamental values exchanged by the client.
- **JetStream Context** — Reference for JetStream request routing, publishing acknowledgments, streams, consumers, and storage APIs.
- **JetStream Stream** and **JetStream Consumer** — Reference for durable message storage and delivery configuration.
- **JetStream Consumer Pull** and **JetStream Consumer Push** — Reference for asynchronous message-consumption patterns.
- **JetStream Message**, **JetStream Publish**, and **JetStream Response** — Reference for delivery acknowledgments and typed server responses.
- **JetStream Kv**, **JetStream Kv Bucket**, and **JetStream Object Store** — Reference for JetStream-backed storage capabilities.
- **Service Core** and **Service Endpoint** — Reference for building request-and-response services on NATS.
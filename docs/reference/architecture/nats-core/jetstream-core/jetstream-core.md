# Jetstream Core

Jetstream Core is the top-level Rust entry point for the JetStream API used by the OpenFrame desktop application. It is provided by the `async_nats` artifact from the NATS Rust client and assembled into the application through the `nats.rs` dependency. The module creates a JetStream `Context`, selects an optional domain or API prefix, and re-exports the primary types needed by callers.

The module itself is intentionally small. Most operational behavior is implemented by the context, stream, consumer, message, publish, key-value, and object-store modules that it exposes. Jetstream Core provides the construction boundary that connects an existing NATS `Client` to those capabilities.

## Scope and Source

- **Runtime consumer:** OpenFrame desktop applications in `apps/desktop/src-tauri`.
- **Upstream artifact:** `async_nats` from the NATS Rust client.
- **Pinned dependency:** `async_nats` version `0.53.1`.
- **Source file:** [`async-nats/src/jetstream/mod.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/mod.rs).
- **Public entry points:** `new`, `with_domain`, and `with_prefix`.

## Purpose

JetStream is NATS's persistence layer. It adds stream-based message storage and delivery semantics to the core NATS client, including support for at-least-once and exactly-once workflows. Jetstream Core gives application code a consistent way to enter that API without constructing `Context` values directly.

Its responsibilities are:

1. Accept an existing NATS `Client`.
2. Create a default JetStream context.
3. Create a context targeting a named JetStream domain.
4. Create a context using a custom JetStream API prefix.
5. Re-export `Context`, `ContextBuilder`, `Error`, `ErrorCode`, `AckKind`, and `Message`.
6. Enforce the internal name validation rule used by JetStream configuration subjects.

It does not itself publish messages, manage streams, acknowledge deliveries, or persist key-value and object-store data. Those operations are delegated to the submodules exposed from `jetstream/mod.rs`.

## Architecture Overview

The module is a facade over the broader JetStream implementation. A caller starts with a NATS `Client`, selects one of the three constructors, and receives a `Context`. The context then coordinates the specialized JetStream resources.

```mermaid
flowchart TD
    Client["NATS Client"] --> Constructor{"Context Constructor"}
    Constructor --> DefaultContext["new: Default Context"]
    Constructor --> DomainContext["with_domain: Domain Context"]
    Constructor --> PrefixContext["with_prefix: Custom API Prefix"]
    DefaultContext --> Context["JetStream Context"]
    DomainContext --> Context
    PrefixContext --> Context
    Context --> Streams["Streams"]
    Context --> Consumers["Consumers"]
    Context --> Messages["Messages"]
    Context --> Publish["Publishing"]
    Context --> KeyValue["Key Value Store"]
    Context --> ObjectStore["Object Store"]
```

## Public API

### `new`

`new(client: Client) -> Context` creates a JetStream context with the library defaults. The default context is the normal choice when the NATS server exposes JetStream through its standard API location.

The implementation delegates directly to `Context::new`, so the constructor does not duplicate context configuration or connection management.

```rust
let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::new(client);

jetstream.publish("events", "payload".into()).await?;
```

### `with_domain`

`with_domain<T: AsRef<str>>(client: Client, domain: T) -> Context` creates a context for a named JetStream domain. Domains are useful when a NATS deployment hosts multiple JetStream environments or when a client must address a specific domain explicitly.

The generic `AsRef<str>` parameter allows callers to pass common string-like values without converting them before construction. The function delegates to `Context::with_domain`.

```rust
let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::with_domain(client, "hub");

jetstream.publish("events", "payload".into()).await?;
```

### `with_prefix`

`with_prefix(client: Client, prefix: &str) -> Context` creates a context with a custom JetStream API prefix. The default prefix is `$JS.API`; a custom prefix can address an alternate API namespace or a domain-specific routing setup.

The prefix is passed unchanged to `Context::with_prefix`. Prefix correctness and server-side permissions remain deployment concerns.

```rust
let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::with_prefix(client, "JS.acc@hub.API");

jetstream.publish("events", "payload".into()).await?;
```

## Re-Exports

Jetstream Core makes frequently used types available from the top-level JetStream namespace:

| Re-export | Role |
| --- | --- |
| `Context` | Main handle for stream, consumer, publish, key-value, and object-store operations. |
| `ContextBuilder` | Builder for configuring a JetStream context before use. |
| `Error` | JetStream operation and protocol error type. |
| `ErrorCode` | Structured JetStream error classification. |
| `AckKind` | Acknowledgement variants used by JetStream messages. |
| `Message` | JetStream message abstraction delivered to consumers. |

These re-exports reduce import depth for application code while keeping the implementation organized under specialized modules.

## Module Composition

The source file declares or exposes the following implementation areas:

| Area | Responsibility | How Jetstream Core Uses It |
| --- | --- | --- |
| `account` | Account-level JetStream information and limits. | Available through the context and account APIs. |
| `consumer` | Consumer configuration, state, and delivery behavior. | Used to consume retained messages. |
| `context` | Context construction and high-level JetStream operations. | Implements all three constructors. |
| `kv` | Key-value storage, when the `kv` feature is enabled. | Exposed as an optional context capability. |
| `message` | Message representation and acknowledgement kinds. | Re-exported as `Message` and `AckKind`. |
| `object_store` | Object storage, when the `object-store` feature is enabled. | Exposed as an optional context capability. |
| `publish` | Publish acknowledgement behavior. | Used by context publishing methods. |
| `response` | Responses returned by JetStream API requests. | Supports context and resource operations. |
| `stream` | Stream configuration, state, and management. | Provides durable message storage. |
| `errors` | JetStream-specific errors and error codes. | Re-exported as `Error` and `ErrorCode`. |

The `kv` and `object_store` modules are conditionally compiled. Applications must enable the corresponding features before using those capabilities.

## Dependency Relationships

Jetstream Core sits between the general NATS client and the resource-specific JetStream APIs.

```mermaid
flowchart LR
    NatsClient["NATS Client"] --> JetstreamCore["Jetstream Core"]
    JetstreamCore --> ContextModule["Context Module"]
    ContextModule --> StreamModule["Stream Module"]
    ContextModule --> ConsumerModule["Consumer Module"]
    ContextModule --> MessageModule["Message Module"]
    ContextModule --> PublishModule["Publish Module"]
    ContextModule --> AccountModule["Account Module"]
    ContextModule --> KeyValueModule["Key Value Module"]
    ContextModule --> ObjectStoreModule["Object Store Module"]
    ContextModule --> ResponseModule["Response Module"]
```

The OpenFrame frontend repository consumes this functionality through its Rust desktop application and the pinned NATS Rust client dependency. The module does not publish an independent application-facing artifact; it is part of `async_nats`.

## Context Construction Flow

All three public functions follow the same construction pattern: receive a connected client, apply the requested routing configuration, and return a context synchronously. Network activity occurs later when context methods perform JetStream API requests or publish data.

```mermaid
sequenceDiagram
    participant App as OpenFrame Application
    participant Core as Jetstream Core
    participant Context as Context
    participant Server as NATS Server
    App->>Core: Provide connected Client
    alt Default construction
        Core->>Context: Context::new(client)
    else Domain construction
        Core->>Context: Context::with_domain(client, domain)
    else Prefix construction
        Core->>Context: Context::with_prefix(client, prefix)
    end
    Context-->>Core: Return Context
    Core-->>App: Return JetStream handle
    App->>Context: Publish or manage resources
    Context->>Server: Send JetStream API request
    Server-->>Context: Return response or acknowledgement
    Context-->>App: Return result
```

## Publishing and Consumption Flow

The source documentation demonstrates the intended lifecycle:

1. Connect to NATS and construct a JetStream context.
2. Get or create a stream.
3. Publish data to the stream.
4. Get or create a pull-based consumer.
5. Read individual messages or batches.
6. Acknowledge successfully processed messages.

```mermaid
flowchart TD
    Connect["Connect to NATS"] --> CreateContext["Create JetStream Context"]
    CreateContext --> EnsureStream["Get or Create Stream"]
    EnsureStream --> PublishMessage["Publish Message"]
    PublishMessage --> EnsureConsumer["Get or Create Consumer"]
    EnsureConsumer --> Fetch["Fetch Message or Batch"]
    Fetch --> Process["Process Message"]
    Process --> Acknowledge["Acknowledge Message"]
    Acknowledge --> MoreMessages{"More Messages?"}
    MoreMessages -->|"Yes"| Fetch
    MoreMessages -->|"No"| Complete["Complete Consumption"]
```

Jetstream Core is involved at the context-creation step. The subsequent stream, consumer, message, and acknowledgement behavior is implemented by the specialized JetStream modules.

## Name Validation

The source file contains the internal helper `is_valid_name`. It validates names that may be embedded in JetStream API subjects, such as stream and consumer names.

A valid name must:

- Be non-empty.
- Contain no ASCII whitespace.
- Contain no period (`.`).
- Contain no single-token wildcard (`*`).
- Contain no multi-token wildcard (`>`).

The validation prevents names from changing the subject structure used for permission-sensitive JetStream API requests. Examples such as `stream`, `str>eam`, `str*eam`, `name.name`, `name name`, `>`, and the empty string are covered by the source tests.

## Configuration and Routing Considerations

### Default API Routing

`new` relies on the defaults defined by `Context`. This is appropriate for a standard JetStream deployment where the API is available at the conventional prefix.

### Domain Routing

`with_domain` selects a named JetStream domain. The NATS server configuration and account permissions must recognize that domain. A domain mismatch generally appears when the first context operation sends an API request, rather than during construction.

### Custom Prefix Routing

`with_prefix` is for deployments that expose JetStream under a non-default API subject prefix. The prefix must match the server-side configuration and any authorization rules. Because the function accepts a raw string slice, callers should centralize prefix configuration and avoid constructing inconsistent prefixes across features.

## Error and Acknowledgement Boundaries

Jetstream Core re-exports the error and message types that callers commonly need:

- `Error` and `ErrorCode` describe failures from JetStream operations and API responses.
- `Message` represents data received from a JetStream consumer.
- `AckKind` identifies the acknowledgement action applied to a message.

Context construction itself returns a `Context` directly. Errors are surfaced by later asynchronous operations such as connecting, publishing, creating resources, fetching messages, or acknowledging deliveries.

## Operational Guidance

- Reuse one constructed `Context` for related operations instead of repeatedly creating contexts for the same client and routing configuration.
- Select `with_domain` when the deployment uses explicit JetStream domains.
- Select `with_prefix` only when the server's API prefix differs from the default or when the deployment intentionally uses a custom namespace.
- Treat stream and consumer names as subject components and validate or constrain them before passing them into resource APIs.
- Acknowledge messages only after successful processing when using at-least-once delivery workflows.
- Enable the `kv` and `object-store` features deliberately because their modules are conditionally compiled.
- Handle `Error` results from asynchronous operations and inspect `ErrorCode` when application behavior depends on the failure category.

## Testing Implications

The source-level tests directly verify the name-validation contract. Tests that exercise applications using Jetstream Core should additionally cover:

- Default context construction against a JetStream-enabled server.
- Domain-specific construction with a matching server domain.
- Custom-prefix construction with matching server routing.
- Stream creation and publish acknowledgement behavior.
- Consumer delivery and message acknowledgement behavior.
- Feature-gated key-value and object-store usage when those features are enabled.
- Invalid resource names and the resulting validation or API errors.

## Summary

Jetstream Core is the construction and export boundary for JetStream in the OpenFrame desktop runtime. Its three constructors convert a NATS `Client` into a configured `Context`, while its re-exports provide convenient access to the core JetStream result, message, and acknowledgement types. The module keeps routing and entry-point concerns centralized and delegates persistence, delivery, publishing, and storage operations to the specialized JetStream components in `async_nats`.

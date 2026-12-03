# Jetstream Mod

Jetstream Mod is the public entry point for the JetStream portion of the `async_nats` Rust client used by OpenFrame OSS Frontend's desktop application. It turns an established NATS `Client` into a JetStream `Context`, which applications use to manage streams, consumers, messages, and optional storage features.

The module is implemented in the NATS Rust Client dependency rather than in the frontend repository. Its source is [`async-nats/src/jetstream/mod.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94/async-nats/src/jetstream/mod.rs) at the pinned source revision supplied for this documentation.

## Role in OpenFrame OSS Frontend

OpenFrame OSS Frontend consumes the NATS Rust Client as a Cargo dependency for its desktop application. Jetstream Mod provides the narrow construction layer between the application's NATS connection and the rest of the JetStream API:

- `new` creates a context using the default JetStream API prefix.
- `with_domain` creates a context for a named JetStream domain.
- `with_prefix` creates a context using an explicit API subject prefix.

The module does not itself publish, consume, acknowledge, or persist messages. Those operations are delegated to the returned `Context` and its submodules.

## Architecture Overview

Jetstream Mod is a façade over the JetStream context implementation. It exposes the context types and selected message and error types, while organizing the lower-level stream, consumer, account, and storage modules behind the `async_nats::jetstream` namespace.

```mermaid
flowchart TD
    App["OpenFrame Desktop Application"] --> Client["NATS Client"]
    Client --> Jetstream["Jetstream Mod"]
    Jetstream --> Context["JetStream Context"]
    Context --> Streams["Streams"]
    Context --> Consumers["Consumers"]
    Context --> Messages["Messages and Acknowledgements"]
    Context --> Storage["Key Value and Object Store"]
    Context --> Responses["JetStream Responses and Errors"]
```

The storage branches are feature-gated. Key-value support is compiled when the `kv` feature is enabled, and object-store support is compiled when the `object-store` feature is enabled.

## Public API

### `new`

`new(client: Client) -> Context` creates a JetStream context with the library's default API configuration. The context is suitable when the NATS server exposes JetStream through the standard API subject prefix.

```rust
let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::new(client);
jetstream.publish("events", "payload".into()).await?;
```

The function is a convenience wrapper around `Context::new`. It does not establish a second network connection; it reuses the supplied NATS client.

### `with_domain`

`with_domain<T: AsRef<str>>(client: Client, domain: T) -> Context` creates a context directed at a named JetStream domain. Domains are useful when a deployment partitions or federates JetStream servers and the client must address a specific domain.

```rust
let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::with_domain(client, "hub");
```

The generic `AsRef<str>` parameter permits callers to pass common string-like values without manually converting them to an owned `String`.

### `with_prefix`

`with_prefix(client: Client, prefix: &str) -> Context` creates a context with an explicit JetStream API subject prefix. The module documents `$JS.API` as the default prefix and demonstrates custom prefixes such as `JS.acc@hub.API`.

```rust
let client = async_nats::connect("localhost:4222").await?;
let jetstream = async_nats::jetstream::with_prefix(client, "JS.acc@hub.API");
```

This constructor is the lowest-level configuration option in Jetstream Mod. It is appropriate when the server's API subjects do not use the default prefix or when account and domain routing is represented in the prefix itself.

## Exported Types and Submodules

Jetstream Mod re-exports the types most applications need at the namespace boundary:

- `Context` and `ContextBuilder` provide context construction and JetStream operations.
- `Error` and `ErrorCode` represent JetStream-specific failures.
- `AckKind` and `Message` represent delivered JetStream messages and acknowledgement behavior.

It also declares the following implementation areas:

| Area | Responsibility |
| --- | --- |
| `account` | Account-level JetStream metadata, limits, requests, and tiers. |
| `consumer` | Consumer configuration, delivery policy, acknowledgement policy, and consumer information. |
| `context` | Context construction and operations on streams, consumers, key-value stores, and object stores. |
| `message` | Message metadata, payloads, publishing metadata, and acknowledgements. |
| `publish` | Publish acknowledgement futures and publish results. |
| `response` | Responses returned by JetStream API requests. |
| `stream` | Stream configuration, state, retention, storage, and stream operations. |
| `kv` | Optional key-value storage support, enabled by the `kv` feature. |
| `object_store` | Optional object storage support, enabled by the `object-store` feature. |

The `errors` module remains private to the module tree, while its public error types are exposed through re-exports.

## Context Construction Flow

All three constructors converge on the same `Context` abstraction. The difference is how the context resolves JetStream API subjects.

```mermaid
flowchart LR
    Client["Connected NATS Client"] --> Choice{{"Context Configuration"}}
    Choice --> Default["new: Default API Prefix"]
    Choice --> Domain["with_domain: Named Domain"]
    Choice --> Prefix["with_prefix: Explicit Prefix"]
    Default --> Context["JetStream Context"]
    Domain --> Context
    Prefix --> Context
    Context --> Api["JetStream API Requests"]
```

The constructors are synchronous because they only configure a context around an existing client. Network activity begins when callers invoke asynchronous operations such as publishing, stream management, or consumer retrieval.

## Publishing and Consumption Flow

Jetstream Mod's primary runtime path is context creation followed by stream and consumer operations. The context sends JetStream API requests through the NATS client, receives messages through a consumer, and exposes acknowledgement methods on each message.

```mermaid
sequenceDiagram
    participant App as Application
    participant JS as JetStream Context
    participant NATS as NATS Server
    participant Consumer as Consumer
    App->>JS: Create context
    App->>JS: Get or create stream
    JS->>NATS: Stream API request
    NATS-->>JS: Stream response
    App->>Consumer: Get or create consumer
    Consumer->>NATS: Consumer API request
    NATS-->>Consumer: Consumer response
    App->>JS: Publish message
    JS->>NATS: Publish to stream subject
    NATS-->>JS: Publish acknowledgement
    Consumer-->>App: Deliver message
    App->>Consumer: Acknowledge message
    Consumer->>NATS: Ack request
```

The exact delivery behavior depends on the selected consumer configuration. The module documentation describes support for both at-least-once and exactly-once delivery semantics through JetStream's stream and consumer model.

## Name Validation

Jetstream Mod contains a private `is_valid_name` helper used to validate names passed through JetStream API configuration. A valid name must:

- Be non-empty.
- Contain no ASCII whitespace.
- Contain no period (`.`).
- Contain no single-level wildcard (`*`).
- Contain no multi-level wildcard (`>`).

These restrictions protect fields that are incorporated into NATS subjects and therefore participate in permission and routing behavior. The unit tests cover accepted names such as `stream` and reject empty names, whitespace, periods, and wildcard characters.

```mermaid
flowchart TD
    Input["Candidate JetStream Name"] --> NonEmpty{{"Non-empty?"}}
    NonEmpty -->|"No"| Invalid["Reject Name"]
    NonEmpty -->|"Yes"| Characters{{"Contains Whitespace or Subject Wildcards?"}}
    Characters -->|"Yes"| Invalid
    Characters -->|"No"| Valid["Accept Name"]
```

The validator is private and is not an application-facing naming API. Callers should still use the public stream and consumer configuration types when creating resources.

## Configuration and Feature Boundaries

Jetstream Mod supports three levels of configuration:

1. **Connection level:** the caller supplies an already configured `Client`.
2. **API routing level:** the caller selects the default prefix, a domain, or an explicit prefix.
3. **Resource level:** the caller configures streams, consumers, messages, key-value buckets, or object stores through the returned context.

Feature flags affect compilation of optional storage modules, not the core constructors. Streams, consumers, messages, publishing, responses, accounts, and contexts remain part of the core JetStream surface.

## Error Handling and Delivery Semantics

The constructors themselves do not return a `Result`; invalid server connectivity is not checked until an asynchronous operation uses the context. Those operations return the `async_nats` error types, including JetStream-specific `Error` and `ErrorCode` values where appropriate.

Applications should treat message acknowledgement as part of processing completion. A consumer can redeliver messages when acknowledgement requirements are not met, depending on its configuration. This supports at-least-once processing and requires handlers to consider duplicate delivery when they perform side effects.

## Operational Considerations

- Reuse one configured NATS `Client` when creating multiple JetStream contexts or when other application features share the same connection.
- Select `with_domain` when the deployment uses named JetStream domains and the server's domain routing is known.
- Select `with_prefix` when account or domain routing requires a non-default API subject prefix.
- Configure stream retention, consumer delivery, and acknowledgement behavior through the corresponding resource types rather than modifying Jetstream Mod.
- Enable `kv` or `object-store` only when the application needs those optional APIs and the connected NATS deployment supports them.
- Handle asynchronous operation failures and publish acknowledgements explicitly; context construction alone does not verify server availability.

## Dependency and Ownership Notes

OpenFrame OSS Frontend consumes the `async_nats` crate from the NATS Rust Client repository. The repository ecosystem records NATS Rust Client as an upstream dependency and identifies the desktop application's Rust code as the runtime consumer of this module.

Source ownership and implementation details are maintained in the NATS Rust Client repository:

- [`Jetstream Mod source`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/mod.rs)
- [`NATS Rust Client repository`](https://github.com/flamingo-stack/nats.rs)

This documentation describes the public behavior represented by the supplied source snapshot; stream, consumer, message, and storage internals should be documented from their respective source modules when those modules are in scope.

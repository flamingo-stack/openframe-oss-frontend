# Service Core

The Service Core module is the service-management layer of the `async_nats` client used by OpenFrame OSS Frontend's desktop application. It turns a NATS client into a request-and-response service with named endpoints, queue-group load balancing, service discovery metadata, operational statistics, and controlled shutdown.

The implementation is supplied by the [NATS Rust Client service module](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/service/mod.rs). It is consumed as part of the `async_nats` Cargo dependency rather than implemented in the frontend application itself.

## Purpose And Scope

Service Core provides the following capabilities:

- Creates a versioned service instance on a connected NATS client.
- Registers endpoint subscriptions on NATS subjects.
- Routes requests to endpoint streams and publishes responses to request reply subjects.
- Groups endpoints under subject prefixes, such as `v1.products`.
- Uses queue groups so multiple service instances can share request processing.
- Answers NATS service control requests for ping, information, and statistics.
- Tracks request counts, failures, total processing time, and average processing time.
- Exposes service and endpoint metadata for discovery and observability.
- Stops the service and its endpoint consumers through a shared shutdown signal.

The module does not define application-specific business logic. Callers create endpoints and decide how each `Request` is processed.

## Position In The System

Service Core is an upstream library capability used by the desktop portion of OpenFrame OSS Frontend. The repository's ecosystem also identifies the NATS Rust Client as a Cargo dependency and the OpenFrame Frontend Core package as an npm dependency. Only the NATS dependency is directly relevant to this module.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Client["async_nats Client"]
    Client --> Service["Service Core"]
    Service --> Nats["NATS Server"]
    Service --> Endpoint["Service Endpoint"]
    Endpoint --> Handler["Application Request Handler"]
```

## Architecture Overview

The module is organized around a small set of cooperating abstractions:

- `ServiceExt` adds service-oriented methods to `Client`.
- `ServiceBuilder` collects optional service configuration before startup.
- `Service` owns the service identity, control subscriptions, endpoint state, and shutdown coordination.
- `Group` composes subject prefixes and queue-group settings for related endpoints.
- `EndpointBuilder` creates endpoint subscriptions and registers endpoint metadata.
- `Request` wraps an incoming message and publishes a response while updating endpoint statistics.
- `Verb` identifies the control operations handled by the service.
- `PingResponse`, `Info`, and `Stats` are serialized control-plane responses.

```mermaid
flowchart TD
    Client["NATS Client"] --> Ext["ServiceExt"]
    Ext --> Builder["ServiceBuilder"]
    Builder --> Service["Service"]
    Service --> Group["Group"]
    Service --> EndpointBuilder["EndpointBuilder"]
    Group --> EndpointBuilder
    EndpointBuilder --> Endpoint["Endpoint"]
    Endpoint --> Request["Request"]
    Request --> Response["NATS Response"]
    Service --> Control["Control Verb Handler"]
    Control --> Ping["PingResponse"]
    Control --> Info["Info"]
    Control --> Stats["Stats"]
```

## Service Creation

A service can be created directly from a `Config` or through `ServiceBuilder`. The builder is the preferred path when optional description, metadata, statistics, or queue-group settings are needed.

```rust
use async_nats::service::ServiceExt;
use std::collections::HashMap;

let client = async_nats::connect("nats://localhost:4222").await?;
let mut metadata = HashMap::new();
metadata.insert("domain".to_string(), "desktop".to_string());

let service = client
    .service_builder()
    .description("Desktop application service")
    .metadata(metadata)
    .queue_group("desktop-workers")
    .start("device-service", "1.0.0")
    .await?;
```

Startup performs these validations and initialization steps:

1. Validates the service version against Semantic Versioning.
2. Validates the service name so it contains only letters, digits, hyphens, and underscores.
3. Selects the configured queue group, defaulting to `q`.
4. Generates a service instance identifier.
5. Records the service start time.
6. Initializes shared endpoint state and shutdown coordination.
7. Subscribes to service control subjects for all services, the named service, and the specific service instance.
8. Starts a task that handles control requests until the subscriptions end or the service is stopped.

An invalid version or name fails startup before a usable `Service` is returned.

## Service Control Plane

The service listens under the `$SRV` API prefix. For each supported `Verb`, it creates subscriptions for three scopes:

- `$SRV.<verb>` for all services.
- `$SRV.<verb>.<service-name>` for every instance of one service name.
- `$SRV.<verb>.<service-name>.<service-id>` for one service instance.

The supported verbs are:

| Verb | Response | Purpose |
| --- | --- | --- |
| `PING` | `PingResponse` | Confirms the instance is present and returns identity and metadata. |
| `INFO` | `Info` | Returns service identity, description, metadata, and endpoint information. |
| `STATS` | `Stats` | Returns start time and statistics for every registered endpoint. |
| `SCHEMA` | No handler in this file | Reserved by the verb model but not subscribed by the current implementation. |

```mermaid
sequenceDiagram
    participant Observer as Service Observer
    participant Nats as NATS Server
    participant Service as Service Control Task
    participant State as Endpoint State

    Observer->>Nats: Request $SRV.INFO.service
    Nats->>Service: Deliver control request
    Service->>State: Read endpoint registry
    State-->>Service: Endpoint metadata
    Service-->>Nats: Publish Info response
    Nats-->>Observer: Return service information
```

The control task processes ping, info, and stats subscriptions concurrently. A custom `StatsHandler`, when configured, can add application-defined JSON data to each endpoint's statistics before the stats response is serialized.

## Endpoint Registration

`Service::endpoint` creates a basic endpoint. `Service::endpoint_builder` exposes customization for endpoint name, metadata, and queue group. A `Group` provides the same operations while automatically adding a prefix.

```rust
use futures_util::StreamExt;

let mut endpoint = service
    .group("v1")
    .endpoint_builder()
    .name("products-api")
    .queue_group("product-workers")
    .add("products")
    .await?;

while let Some(request) = endpoint.next().await {
    request.respond(Ok("products response".into())).await?;
}
```

For the example above, the endpoint subscribes to the `v1.products` subject. Endpoint registration also:

- Creates a NATS queue subscription.
- Stores endpoint identity, subject, metadata, and queue group in shared state.
- Records the subject for service-level lifecycle management.
- Associates future request statistics with the endpoint name.

By default, the endpoint name is derived from the subject. A builder-provided name becomes the endpoint's logical name while the subject remains the routing address.

## Request And Response Flow

An endpoint is consumed as a stream of `Request` values. Each request contains the original NATS `Message`, the endpoint identity, the client used to publish the reply, and the time at which processing began.

```mermaid
sequenceDiagram
    participant Caller as NATS Caller
    participant Nats as NATS Server
    participant Endpoint as Endpoint Stream
    participant Handler as Application Handler
    participant Request as Request

    Caller->>Nats: Publish request with reply subject
    Nats->>Endpoint: Deliver queued message
    Endpoint->>Handler: Yield Request
    Handler->>Request: respond or respond_with_headers
    Request->>Nats: Publish response to reply subject
    Nats-->>Caller: Deliver response
    Request->>Request: Update endpoint statistics
```

`Request::respond` publishes a payload without custom headers. `Request::respond_with_headers` preserves caller-provided headers on success. On an error response, it publishes an empty payload and overwrites the reserved service error headers with values derived from the service error:

- `Nats-Service-Error` contains the error status.
- `Nats-Service-Error-Code` contains the numeric error code.

If the incoming message has no reply subject, response publication fails with an invalid-subject publish error. Statistics are updated after response processing, including error responses.

## Grouping And Queue Groups

Groups are lightweight endpoint-creation contexts. Calling `service.group("v1")` creates a prefix context. Nested groups append prefixes with dots, so a group of `v1` followed by `catalog` produces `v1.catalog`.

Queue groups control how NATS distributes messages among multiple service instances or endpoint consumers:

- The service defaults to queue group `q`.
- `ServiceBuilder::queue_group` changes the service default.
- `Group::group_with_queue_group` creates a nested context with a specific queue group.
- `EndpointBuilder::queue_group` overrides the queue group for one endpoint.

This lets deployments share work across replicas while keeping endpoint subjects stable.

## Statistics And Observability

The internal endpoint registry stores mutable statistics for each endpoint. `Service::stats` returns a snapshot keyed by endpoint name. `Service::info` returns service metadata plus endpoint descriptions. A `STATS` control request returns the same operational view in a serialized `Stats` response.

Tracked values include:

- Number of requests.
- Number of errors.
- Total processing duration.
- Average processing duration.
- Most recent service error.
- Endpoint-specific metadata and queue group.
- Optional custom statistics data supplied by `StatsHandler`.

Average processing time is calculated from accumulated nanoseconds divided by the request count. `Service::reset` clears request, error, total-duration, average-duration, and last-error state for all registered endpoints.

```mermaid
flowchart TD
    Message["Incoming Request"] --> Start["Record Start Instant"]
    Start --> Handler["Application Handler"]
    Handler --> Success["Publish Success"]
    Handler --> Failure["Publish Error Headers"]
    Success --> Update["Update Endpoint Statistics"]
    Failure --> Update
    Update --> Snapshot["Stats Or Control Response"]
```

## Shutdown And Lifecycle

`Service::stop` broadcasts a shutdown signal, aborts the service control task, and releases the service instance. Endpoint instances subscribe to the same shutdown channel, allowing endpoint consumers to observe service termination.

The service model supports multiple instances with the same name. Stopping one instance removes only that instance's participation; stopping the last instance leaves no running instance for that service name. The NATS server remains responsible for distributing requests among active queue-group members.

```mermaid
stateDiagram-v2
    [*] --> Configuring
    Configuring --> Running: start succeeds
    Configuring --> [*]: validation or subscription failure
    Running --> Running: add endpoint
    Running --> Running: answer control request
    Running --> Stopping: stop called
    Stopping --> [*]: control task aborted
```

## Concurrency And Shared State

The module uses asynchronous Tokio tasks and streams for network operations. Shared endpoint state is held behind `Arc<Mutex<...>>` so the service control task, endpoint builders, request responders, and statistics accessors can coordinate safely.

Important consequences for callers are:

- Endpoint registration mutates the shared registry before the endpoint is returned.
- Request responses update shared counters after publishing the response.
- The custom statistics callback runs while endpoint statistics are locked; callbacks should therefore remain fast and avoid operations that could wait on the same service state.
- A service can create several groups and endpoints while sharing one shutdown signal.
- Request handlers remain application-owned and should continue consuming their endpoint stream until shutdown or stream termination.

## Error Handling

Startup returns an `async_nats` error for invalid configuration or failed NATS subscriptions. Response publication returns `PublishError`, including when a request cannot be answered because it has no reply subject. Application-level failures are represented by the service error type and transported through reserved response headers.

The implementation does not retry an individual response in `Request::respond` or `Request::respond_with_headers`. Retry, timeout, cancellation, and business-level error policy belong to the caller or to the surrounding NATS client configuration.

## Public API At A Glance

| Type or Function | Role |
| --- | --- |
| `ServiceExt::add_service` | Creates a service directly from `Config`. |
| `ServiceExt::service_builder` | Creates a configurable `ServiceBuilder`. |
| `ServiceBuilder::start` | Validates configuration and starts a `Service`. |
| `Service::endpoint` | Registers an endpoint from a subject. |
| `Service::endpoint_builder` | Starts customized endpoint registration. |
| `Service::group` | Creates a prefixed endpoint group. |
| `Service::group_with_queue_group` | Creates a prefixed group with an explicit queue group. |
| `Service::info` | Returns service and endpoint metadata. |
| `Service::stats` | Returns endpoint statistics. |
| `Service::reset` | Clears accumulated endpoint statistics. |
| `Service::stop` | Stops the service instance. |
| `Group::endpoint` | Registers an endpoint beneath the group prefix. |
| `Group::endpoint_builder` | Starts customized registration beneath the group prefix. |
| `EndpointBuilder::add` | Finalizes and subscribes an endpoint. |
| `Request::respond` | Publishes a payload response. |
| `Request::respond_with_headers` | Publishes a response with custom headers and error metadata. |

## Integration Guidance

When integrating Service Core into an application:

1. Connect an `async_nats::Client` using the application's connection and authentication policy.
2. Use a stable service name and a valid Semantic Versioning version.
3. Use groups to keep subject naming consistent across API versions or domains.
4. Choose queue groups deliberately when deploying more than one service instance.
5. Consume endpoint streams in long-lived asynchronous tasks.
6. Always respond to requests that include a reply subject, and handle response publication errors.
7. Use service metadata and the control verbs for discovery and health visibility.
8. Reset or export statistics according to the application's monitoring lifecycle.
9. Call `stop` during orderly application shutdown.

## Source And Ownership

Service Core is defined in the `async-nats` library source file [async-nats/src/service/mod.rs](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/service/mod.rs). The file also defines the service control protocol, endpoint registration coordination, request response behavior, and unit tests for grouped queue configuration and response-header semantics.

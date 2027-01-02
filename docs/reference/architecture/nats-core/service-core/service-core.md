# Service Core

The Service Core module is the service-oriented request and response layer provided by the NATS Rust client. It turns an `async_nats::Client` into a discoverable NATS service, organizes request handlers into endpoints and groups, and exposes operational information through standard service verbs.

The implementation is supplied by the `async_nats` artifact from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/service/mod.rs). In this repository, it runs as part of the desktop application's Rust runtime.

## Purpose and Scope

Service Core provides the lifecycle and coordination primitives needed to run a request/reply service over NATS:

- Creates a service instance with a validated name and SemVer version.
- Registers endpoints as queue subscriptions.
- Groups endpoints beneath subject prefixes such as `v1.products`.
- Receives NATS requests as `Request` values and publishes successful or failed responses.
- Tracks request counts, errors, processing time, and average processing time per endpoint.
- Answers service-level `PING`, `INFO`, and `STATS` requests.
- Supports metadata, custom queue groups, and application-defined statistics data.
- Stops a service and resets its in-memory statistics.

The module does not implement a business handler itself. Consumers create an endpoint, read requests from its stream, and decide how to process and respond to each request.

## Position in the NATS Runtime

Service Core is built on the NATS client and message primitives. The endpoint implementation owns the subscription stream, while Service Core owns service identity, endpoint registration, shared statistics, discovery subscriptions, and shutdown coordination.

```mermaid
flowchart LR
    App["Desktop Application"] --> Client["async_nats Client"]
    Client --> ServiceCore["Service Core"]
    ServiceCore --> Service["Service"]
    Service --> Group["Group"]
    Service --> EndpointBuilder["Endpoint Builder"]
    EndpointBuilder --> Endpoint["Service Endpoint"]
    Endpoint --> Request["Request Stream"]
    Request --> Response["NATS Reply"]
    ServiceCore --> Discovery["PING, INFO, STATS"]
    Discovery --> NATS["NATS Server"]
    Endpoint --> NATS
```

## Core Types

### `Service`

`Service` is the running service instance. It holds the service identity, the NATS client, registered endpoint state, endpoint subjects, a queue-group default, and a background task that handles service discovery verbs.

Its principal operations are:

- `add`: validates configuration and starts the service.
- `endpoint`: creates a basic endpoint directly.
- `endpoint_builder`: creates a configurable endpoint builder.
- `group`: creates a subject-prefix group using the service queue group.
- `group_with_queue_group`: creates a group with an explicit queue group.
- `info`: returns current service information, including endpoints.
- `stats`: returns endpoint statistics.
- `reset`: clears endpoint counters and timing values.
- `stop`: shuts down the service instance.

### `Config`

`Config` describes a service before it starts:

| Field | Meaning |
| --- | --- |
| `name` | Service identity shared by instances of the same service. Only letters, digits, hyphens, and underscores are accepted. |
| `version` | Service version. It must satisfy the module's SemVer validation expression. |
| `description` | Optional human-readable service description. |
| `metadata` | Optional service-level key/value metadata returned in discovery responses. |
| `queue_group` | Optional default queue group. If omitted, the default is `q`. |
| `stats_handler` | Optional callback that adds custom JSON data to endpoint statistics. It is not serialized. |

### `ServiceBuilder`

`ServiceBuilder` is the fluent configuration API. It starts from a `Client` and can set the description, metadata, queue group, and custom statistics callback before calling `start(name, version)`.

The `ServiceExt` trait adds two client methods:

- `add_service(config)`, which starts a service from a complete `Config`.
- `service_builder()`, which returns a `ServiceBuilder`.

### `Group`

`Group` provides hierarchical endpoint organization. A group stores a subject prefix and can create nested groups. Nested prefixes are joined with dots, so a service group named `v1` and an endpoint named `products` produce the subject `v1.products`.

A group can also override the queue group for itself or for a nested group. Endpoint-specific queue groups can be set through `EndpointBuilder`.

### `EndpointBuilder`

`EndpointBuilder` controls endpoint creation. It supports:

- `name`: a discovery and statistics name independent of the subject.
- `metadata`: endpoint-specific metadata.
- `queue_group`: the queue group used by the subscription.
- `add(subject)`: subscribes to the final subject and registers the endpoint.

If no explicit name is provided, the subject is used as the endpoint name and dots are replaced with hyphens for the internal endpoint identifier.

### `Request`

`Request` wraps an incoming NATS message and records when it was issued. It provides:

- `respond(Ok(payload))` for a response without custom headers.
- `respond_with_headers(result, headers)` for a response with headers.

A successful response publishes the supplied payload to the request's reply subject. An error response publishes an empty payload and adds the `Nats-Service-Error` and `Nats-Service-Error-Code` headers derived from the service error. Those two headers override conflicting caller-provided values on error responses; other headers are preserved.

### `Verb`

`Verb` represents the service discovery operations:

| Verb | Wire value | Purpose |
| --- | --- | --- |
| `Ping` | `PING` | Identifies a live service instance. |
| `Stats` | `STATS` | Returns aggregate service and endpoint statistics. |
| `Info` | `INFO` | Returns service identity, metadata, and endpoint descriptions. |
| `Schema` | `SCHEMA` | Defined as a supported verb value, but no schema subscription is created by the current implementation. |

### Discovery Response Types

`PingResponse`, `Info`, and `Stats` are serializable response models.

- `PingResponse` contains the response kind, service name, instance ID, version, and metadata.
- `Info` contains the same identity fields plus description and endpoint information.
- `Stats` contains identity fields, service start time, and statistics for every endpoint.

Each running service instance receives a generated ID. The start time is captured when the service is created and is serialized as RFC 3339 in `Stats`.

## Service Startup

There are two supported startup paths. Both eventually call the internal service creation routine.

```rust
use async_nats::service::ServiceExt;
use std::collections::HashMap;

let client = async_nats::connect("nats://localhost:4222").await?;

let mut metadata = HashMap::new();
metadata.insert("owner".to_string(), "desktop".to_string());

let service = client
    .service_builder()
    .description("Desktop request service")
    .metadata(metadata)
    .queue_group("desktop-workers")
    .start("desktop-service", "1.0.0")
    .await?;
```

Startup performs these steps:

1. Validate the service version as SemVer.
2. Validate the service name against the allowed character set.
3. Allocate shared endpoint state and a generated instance ID.
4. Create the service `Info` value and shutdown broadcast channel.
5. Subscribe to service discovery subjects for `PING`, `INFO`, and `STATS`.
6. Spawn a task that consumes discovery requests and publishes responses.
7. Return a `Service` handle for endpoint registration and lifecycle operations.

```mermaid
flowchart TD
    Start["Start Service"] --> ValidateVersion["Validate SemVer Version"]
    ValidateVersion --> ValidateName["Validate Service Name"]
    ValidateName --> Initialize["Initialize Identity, State, and Shutdown Channel"]
    Initialize --> Subscribe["Subscribe to PING, INFO, and STATS"]
    Subscribe --> Spawn["Spawn Discovery Handler"]
    Spawn --> Ready["Return Running Service"]
    ValidateVersion -->|"Invalid"| Fail["Return Error"]
    ValidateName -->|"Invalid"| Fail
```

## Endpoint Registration and Request Flow

An endpoint is created by queue-subscribing to a subject. Registration also inserts an endpoint statistics record and records the subject for service shutdown management.

```mermaid
sequenceDiagram
    participant App as Application
    participant Service as Service Core
    participant Builder as Endpoint Builder
    participant NATS as NATS Server
    participant Handler as Endpoint Handler
    App->>Service: endpoint(subject)
    Service->>Builder: Create builder with shared state
    Builder->>NATS: Queue subscribe to subject
    NATS-->>Builder: Subscription stream
    Builder->>Service: Register endpoint statistics
    Service-->>App: Return Endpoint
    NATS->>Handler: Deliver request message
    Handler->>Handler: Read Request from stream
    Handler->>NATS: Publish response to reply subject
    NATS-->>App: Deliver reply
```

A typical handler looks like this:

```rust
use async_nats::service::ServiceExt;
use futures_util::StreamExt;

let mut service = client
    .service_builder()
    .start("products", "1.0.0")
    .await?;

let mut endpoint = service.endpoint("products.get").await?;

if let Some(request) = endpoint.next().await {
    request.respond(Ok("product response".into())).await?;
}
```

The request must contain a reply subject. If it does not, `respond_with_headers` returns a publish error with an invalid-subject classification rather than attempting to publish.

## Grouped Endpoints and Queue Groups

Groups provide a naming convention without changing the endpoint handling model:

```rust
let api = service.group("v1");
let products = api
    .endpoint_builder()
    .name("products-api")
    .metadata(std::collections::HashMap::from([
        ("domain".to_string(), "catalog".to_string()),
    ]))
    .add("products")
    .await?;
```

The resulting subscription subject is `v1.products`. The endpoint inherits the group's queue group unless the endpoint builder overrides it. Queue groups allow multiple service instances or handlers to share work: NATS delivers each request to one eligible subscriber in the queue group.

```mermaid
flowchart TD
    Service["Service: products"] --> Group["Group: v1"]
    Group --> EndpointA["Endpoint: v1.products"]
    Group --> EndpointB["Nested Group or Endpoint"]
    EndpointA --> Queue["Queue Group"]
    Queue --> WorkerA["Worker Instance A"]
    Queue --> WorkerB["Worker Instance B"]
```

## Discovery Protocol

When a service starts, it subscribes to three subject scopes for each implemented verb:

- `$SRV.<VERB>` for all services.
- `$SRV.<VERB>.<service-name>` for all instances with a name.
- `$SRV.<VERB>.<service-name>.<instance-id>` for one instance.

The discovery task listens to these subscriptions concurrently. A `PING` request produces a `PingResponse`; an `INFO` request snapshots endpoint definitions; and a `STATS` request snapshots runtime counters and timing information.

```mermaid
flowchart LR
    Client["Discovery Client"] --> Subjects["$SRV Verb Subjects"]
    Subjects --> Ping["PING"]
    Subjects --> Info["INFO"]
    Subjects --> Stats["STATS"]
    Ping --> PingResponse["PingResponse"]
    Info --> InfoResponse["Info"]
    Stats --> StatsResponse["Stats"]
    PingResponse --> Client
    InfoResponse --> Client
    StatsResponse --> Client
```

The discovery response kind values are:

- `io.nats.micro.v1.ping_response`
- `io.nats.micro.v1.info_response`
- `io.nats.micro.v1.stats_response`

## Statistics and Custom Data

Each endpoint maintains in-memory statistics including request count, error count, cumulative processing time, average processing time, and the last service error. Processing time is measured from request creation until response publication.

When a request fails:

1. The endpoint error count increases.
2. The last error is stored.
3. The service error status and numeric code are written to response headers.
4. The request count and timing values are updated after the publish attempt.

A `stats_handler` can derive custom JSON data from each endpoint's current statistics whenever a `STATS` request is handled. This callback runs while the endpoint statistics map is locked, so implementations should remain fast and avoid operations that could wait on the service itself.

`reset` clears request counts, error counts, cumulative processing time, average processing time, and endpoint last-error state as represented by the endpoint statistics object. It does not remove endpoint registrations or subscriptions.

## Lifecycle and Shutdown

`stop` sends a shutdown notification, aborts the discovery task, and returns successfully. Endpoint subscriptions use the shared shutdown channel, so endpoint streams can observe the same service-level shutdown signal.

Stopping one service instance does not imply that other instances with the same service name stop. Queue-group scaling is therefore compatible with independently managed service handles.

```mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Running: subscriptions created
    Running --> Running: endpoint added or request handled
    Running --> Resetting: reset called
    Resetting --> Running: counters cleared
    Running --> Stopping: stop called
    Stopping --> [*]: discovery task aborted
```

## Validation and Error Behavior

Service creation fails before subscriptions are established when:

- The version is not a valid SemVer string.
- The name contains characters outside letters, digits, hyphens, and underscores.

Endpoint creation can fail if the underlying NATS queue subscription cannot be created. Response publication can fail if the request has no reply subject or if the NATS client cannot publish.

For an application error response, callers should provide the service error type used by the module's endpoint implementation. Service Core converts that error into protocol headers rather than placing an error payload on the wire.

## Operational Considerations

- **Identity:** The service name identifies a service kind; the generated ID identifies one running instance.
- **Discovery:** `INFO` reflects currently registered endpoints, while `STATS` reflects mutable runtime counters.
- **Concurrency:** Endpoint state is shared through `Arc<Mutex<...>>`; statistics callbacks and request handlers should avoid unnecessary lock contention.
- **Queueing:** Use consistent queue groups when deploying multiple workers that should share requests. Use distinct queue groups when each consumer must receive its own copy.
- **Shutdown:** Retain the `Service` handle for as long as endpoints should remain active. Calling `stop` ends the service lifecycle.
- **Versioning:** Use the service name and version as stable discovery metadata, and use groups such as `v1` to express subject-level API organization.

## Component Inventory

The current Service Core component set maps to the following implementation areas:

| Area | Components |
| --- | --- |
| Configuration and construction | `Config`, `ServiceBuilder`, `ServiceExt`, `add`, `start`, `description`, `metadata`, `queue_group` |
| Running service | `Service`, `info`, `stats`, `reset`, `stop` |
| Endpoint organization | `Group`, `group`, `group_with_queue_group`, `EndpointBuilder`, `endpoint`, `endpoint_builder` |
| Request handling | `Request`, `respond`, `respond_with_headers` |
| Discovery models | `Verb`, `PingResponse`, `Info`, `Stats` |
| Discovery handling | `PING`, `INFO`, and `STATS` subscriptions created by service startup |

For the complete implementation and exact wire behavior, consult the [Service Core source in NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/service/mod.rs).

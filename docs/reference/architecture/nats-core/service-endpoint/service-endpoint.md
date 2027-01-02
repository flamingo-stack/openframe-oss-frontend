# Service Endpoint

The Service Endpoint module is the request-stream boundary for the NATS service framework used by the desktop application. It turns messages arriving on a subscribed NATS subject into service `Request` values, carries endpoint identity and shared statistics into each request, and provides controlled shutdown through explicit unsubscription or a service-wide broadcast signal.

The module is supplied by the `async_nats` artifact from the [Flamingo Stack `nats.rs` repository](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/service/endpoint.rs). The application consumes it as part of its NATS service integration; the endpoint itself does not define a network listener or HTTP route.

## Module Scope

Service Endpoint contains four public runtime or data concepts:

| Component | Role |
| --- | --- |
| `Endpoint` | A `Stream` of service requests backed by a NATS subscriber. |
| `Endpoint::stop` | Explicitly unsubscribes the endpoint subject. |
| `Info` | Serializable endpoint identity and registration metadata. |
| `Stats` | Serializable runtime counters, timing data, error information, and custom data. |

An internal `Inner` structure is the aggregate representation used by the service implementation. Conversions from `Inner` produce the public `Info` and `Stats` projections.

## Position in the Service Architecture

The Service Endpoint module sits between the generic NATS client and the higher-level Service module. Endpoint creation is owned by the service builder, while request handling is performed by application code that consumes the endpoint as an asynchronous stream.

```mermaid
flowchart LR
    Client["NATS Client"] --> Subscriber["Subscriber for Endpoint Subject"]
    Subscriber --> Endpoint["Service Endpoint"]
    Endpoint --> Request["Service Request"]
    Request --> Handler["Application Request Handler"]
    Handler --> Stats["Shared Endpoint Statistics"]
    Service["Service and Endpoint Builder"] --> Endpoint
    Service --> Shutdown["Shutdown Broadcast"]
    Shutdown --> Endpoint
```

The module depends on these concepts from the surrounding `async_nats` service and client layers:

- `Client` is cloned into each emitted request so the handler can publish a response or perform related NATS operations.
- `Subscriber` owns the receiving side of the subject subscription and exposes the underlying command sender used for unsubscription.
- `Message` carries the subject, optional reply subject, payload, headers, and status information received from NATS.
- The service layer owns the shared endpoint registry, represented here by `Arc<Mutex<Endpoints>>`, and broadcasts shutdown to all endpoints.

## Core Data Model

### Endpoint

`Endpoint` stores the live state required to implement `Stream<Item = Request>`:

| Field | Purpose |
| --- | --- |
| `requests` | The `Subscriber` that receives messages for this endpoint. |
| `stats` | Shared, mutex-protected endpoint state used by emitted requests and statistics reporting. |
| `client` | A clonable NATS client handle copied into each request. |
| `endpoint` | The endpoint identifier used when constructing a request. |
| `shutdown` | A broadcast receiver installed before the first poll. |
| `shutdown_future` | The lazily initialized future that waits for the shutdown broadcast. |

`Endpoint` deliberately implements `Stream` instead of exposing a bespoke receive method. Consumers can therefore use normal asynchronous stream operations and compose endpoint processing with other futures or streams.

### Request Emission

Each message received from `requests` becomes a new `Request` containing:

- The original `Message`.
- The current instant as `issued`.
- A clone of the NATS `Client`.
- A clone of the endpoint name.
- A clone of the shared statistics state.

The endpoint records the issue time at the moment the message is observed by `poll_next`, not when NATS first published the message. The request handler can use the embedded message reply subject and client to implement request-response behavior.

### Info

`Info` describes endpoint registration rather than request performance:

| Field | Meaning |
| --- | --- |
| `name` | Human-readable endpoint name. |
| `subject` | NATS subject on which the endpoint is registered. |
| `queue_group` | Queue group assigned to the endpoint. |
| `metadata` | Endpoint-specific string key-value metadata. |

`Info` derives `Serialize`, `Deserialize`, `Clone`, `Default`, `PartialEq`, and `Eq`. During deserialization, a `null` metadata value is normalized to an empty map. This makes the public representation tolerant of older or incomplete serialized service information.

### Stats

`Stats` is the operational view of one endpoint:

| Field | Meaning | Serialized form |
| --- | --- | --- |
| `name` | Endpoint name. | `name` |
| `subject` | Registered NATS subject. | `subject` |
| `requests` | Number of requests handled. | `num_requests` |
| `errors` | Number of errors. | `num_errors` |
| `processing_time` | Total processing duration. | Nanoseconds through `serde_nanos` |
| `average_processing_time` | Average request processing duration. | Nanoseconds through `serde_nanos` |
| `last_error` | Most recent endpoint error, if any. | String through `serde_error_string` |
| `data` | Optional custom statistics supplied by the service statistics handler. | Omitted when absent |
| `queue_group` | Endpoint queue group. | `queue_group` |

`Stats` derives `Serialize`, `Deserialize`, `Debug`, `Clone`, and `Default`. Its duration fields use nanosecond-aware serialization, preserving sub-millisecond timing in service metadata.

## Request Flow

```mermaid
sequenceDiagram
    participant Nats as NATS Client
    participant Sub as Subscriber
    participant EndpointNode as Service Endpoint
    participant App as Request Handler
    participant State as Shared Endpoint State

    Nats->>Sub: Deliver Message
    App->>EndpointNode: Poll next request
    EndpointNode->>EndpointNode: Initialize shutdown future if needed
    EndpointNode->>Sub: Poll subscriber
    Sub-->>EndpointNode: Message
    EndpointNode->>EndpointNode: Create Request with issued time
    EndpointNode-->>App: Request
    App->>State: Update request or error statistics
    App-->>Nats: Publish response when reply subject exists
```

The polling order is significant:

1. `poll_next` logs that it is polling for a request.
2. On the first poll, it moves the broadcast receiver from `shutdown` into a boxed `shutdown_future`.
3. It polls the shutdown future. A pending shutdown does not block checking for messages.
4. If shutdown is ready, it sends an internal `Unsubscribe` command for the subscriber and clears the completed future.
5. It polls the subscriber.
6. A message becomes a `Request`; a closed subscriber produces `None`; a pending subscriber produces `Poll::Pending`.

The stream reports an unbounded-style conservative size hint of `(0, None)` because the number of messages that may arrive is not known from the endpoint itself.

## Lifecycle and Shutdown

### Normal Startup

The service or endpoint builder creates the subscription, constructs the endpoint with its client, endpoint identifier, statistics state, and broadcast receiver, and returns it to the request-processing code. The shutdown receiver is intentionally not converted into a future until the endpoint is first polled.

### Explicit Stop

`Endpoint::stop` calls `Subscriber::unsubscribe`. A successful unsubscribe returns `Ok(())`. If the subscriber cannot unsubscribe, the method maps the underlying failure to `std::io::Error` with the message `failed to unsubscribe`.

This operation is asynchronous and requires a mutable endpoint reference. It is the direct lifecycle operation for callers that want to stop one endpoint without necessarily stopping every endpoint in the service.

### Broadcast Stop

The service can broadcast a shutdown signal to all endpoints. When an endpoint observes that signal during `poll_next`, it sends an unsubscribe command for its subscriber. The shutdown future is then cleared because a completed future cannot be polled again.

The broadcast path is cooperative: it is observed when the endpoint is polled. Consumers should continue driving the endpoint or explicitly call `stop` when they need deterministic teardown independent of further request polling.

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Waiting: First poll
    Waiting --> Waiting: Message pending
    Waiting --> RequestReady: Message received
    RequestReady --> Waiting: Request emitted
    Waiting --> Unsubscribing: Stop broadcast received
    Waiting --> Unsubscribing: stop called
    Unsubscribing --> Closed: Subscriber unsubscribed
    Closed --> [*]
```

## Statistics and Serialization

The private `Inner` structure is the service-side aggregate. It contains all public `Stats` fields plus endpoint metadata and an internal response `kind`. The conversion rules intentionally expose different projections:

- `From<Inner> for Stats` keeps counters, durations, errors, custom data, and queue-group information but excludes metadata and the internal response kind.
- `From<&Inner> for Info` keeps identity, subject, queue group, and metadata but excludes counters and timing data.

### Error Encoding

`Stats::last_error` uses a custom serializer so the error is represented as a compact string:

```json
{"last_error":"500:error"}
```

The encoding rules are:

- An error with code `500` and status `error` serializes as `500:error`.
- No error serializes as an empty string.
- A string without a valid numeric code deserializes to an error with code `0` and preserves the complete string as its status.
- A string with a numeric code and a status separated by the first colon is split into code and status.

This format is tested in the source module for normal errors, absent errors, missing codes, and invalid codes. It allows statistics consumers to receive a stable string while retaining a structured `error::Error` in Rust.

### Metadata Normalization

`Info::metadata` uses `null_meta_as_default` during deserialization. Both an omitted metadata value and an explicit `null` become an empty `HashMap<String, String>` rather than causing a deserialization failure or exposing a nullable map to callers.

## Operational Considerations

### Queue Groups

The endpoint's queue group is included in both `Info` and `Stats`. NATS queue groups allow multiple service instances or endpoint subscribers to share work while delivering an individual request to one member of the group. The module reports the configured group but does not itself select or rebalance queue-group members; that behavior belongs to NATS subscription management.

### Shared State and Concurrency

Endpoint statistics are held behind `Arc<Mutex<Endpoints>>`. Cloning the reference into each request lets request handlers and service-level reporting observe the same endpoint state. The mutex protects updates across asynchronous request processing, while the `Arc` keeps the state alive as long as emitted requests still reference it.

### Logging

The stream implementation uses `tracing` at two levels:

- `trace` records polling, pending shutdown, and pending message states.
- `debug` records a received stop broadcast and a received message.

These logs are useful for diagnosing whether an endpoint is idle, waiting for shutdown, receiving traffic, or has completed its subscriber lifecycle.

### Backpressure

The endpoint does not add a separate buffering policy. Its readiness is governed by the underlying `Subscriber`. When no message is ready, `poll_next` returns `Poll::Pending`, allowing the executor to suspend the task without busy looping. Capacity, delivery, and subscription behavior are therefore configured in the NATS client and service layers rather than in this module.

## Usage Pattern

A service handler typically treats the endpoint as an asynchronous stream and processes each emitted request. The exact service builder and response APIs are defined by the surrounding `async_nats` service module, but the endpoint contract is represented by the following conceptual pattern:

```rust
while let Some(request) = endpoint.next().await {
    // Inspect request.message.
    // Use the request client and reply subject to respond.
    // Record successful or failed processing in the service statistics path.
}
```

For teardown, a caller can explicitly stop the endpoint:

```rust
endpoint.stop().await?;
```

These snippets describe the stream and stop contracts exposed by this module. Response formatting, error handling policy, and statistics updates remain responsibilities of the service handler and the surrounding Service module.

## Testing and Compatibility

The source-level tests focus on serialization compatibility rather than network delivery. They verify that `last_error` round-trips correctly and that malformed or partial error strings degrade predictably to code `0` with preserved status text.

When changing this module, preserve these compatibility properties unless the serialized service-info or service-stats contract is intentionally versioned:

- Keep `num_requests` and `num_errors` as the serialized counter names.
- Keep duration serialization in nanoseconds.
- Keep empty optional errors represented as an empty string.
- Keep nullable metadata normalized to an empty map.
- Continue unsubscribing the subscriber when a shutdown broadcast is observed.

## Source Reference

The implementation documented here is the `endpoint.rs` source file in the Flamingo Stack fork of `nats.rs`:

[Service Endpoint implementation](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/service/endpoint.rs)

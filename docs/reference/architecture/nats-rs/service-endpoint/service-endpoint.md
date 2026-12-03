# Service Endpoint

The Service Endpoint module is the per-endpoint runtime boundary in the `async_nats` service implementation. It turns messages received from a NATS subject into service `Request` values, tracks the endpoint identity and statistics associated with those requests, and provides an explicit way to stop the endpoint by unsubscribing from its subject.

The module is implemented in the [NATS Rust Client service endpoint source](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/service/endpoint.rs). In this application, the library code is run by the desktop application and is consumed through the `async_nats` dependency.

## Purpose and Scope

Service Endpoint has four public or externally relevant responsibilities:

- Represent one subscribed service endpoint as an asynchronous stream.
- Convert each received subscription message into a service `Request`.
- Expose endpoint identity through `Info` and operational counters through `Stats`.
- Stop the endpoint by asynchronously unsubscribing from its NATS subject.

The module does not define service registration, endpoint grouping, request response handling, or service startup policy. Those concerns belong to the surrounding service implementation. Service Endpoint supplies the runtime stream and endpoint-level data structures that those higher-level components use.

## Position in the Service Runtime

A service builder creates or registers an endpoint through the surrounding service API. The endpoint then owns the subscription used to receive requests. The NATS client supplies subscription polling, while the endpoint adds request timing, shared statistics, and shutdown behavior.

```mermaid
flowchart LR
    Builder["Service Configuration"] --> Endpoint["Service Endpoint"]
    Endpoint --> Subscription["NATS Subscription"]
    Subscription --> Request["Service Request"]
    Request --> Handler["Service Handler"]
    Handler --> Stats["Endpoint Statistics"]
    Client["NATS Client"] --> Subscription
    Stop["Stop Signal"] --> Endpoint
```

The endpoint is therefore an adapter between transport-level subscription messages and service-level requests. Its implementation is part of the `async_nats` artifact supplied by the NATS Rust Client repository, rather than application-specific frontend code.

## Core Components

### `Endpoint`

`Endpoint` is the stream-producing runtime object. Its internal state contains:

- A `Subscriber` used to receive messages and unsubscribe.
- Shared endpoint statistics held in `Arc<Mutex<Endpoints>>`.
- A cloned NATS `Client` used by generated requests for response operations.
- The endpoint name or identifier used when creating each request.
- An optional broadcast receiver and a lazily initialized shutdown future.

`Endpoint` implements `futures_util::Stream<Item = Request>`. Consumers poll it for the next service request rather than calling a bespoke receive method.

### `Info`

`Info` is the descriptive endpoint model. It contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `String` | Endpoint name. |
| `subject` | `String` | NATS subject on which the endpoint is registered. |
| `queue_group` | `String` | Queue group assigned to the endpoint. |
| `metadata` | `HashMap<String, String>` | Endpoint-specific descriptive metadata. |

`Info` is intended for discovery and configuration reporting. It does not include mutable request counters or the last processing error.

### `Stats`

`Stats` is the serialized operational view of one endpoint. It contains the endpoint identity plus request and timing information:

| Field | Serialized Name | Meaning |
| --- | --- | --- |
| `name` | `name` | Endpoint name. |
| `subject` | `subject` | Registered NATS subject. |
| `requests` | `num_requests` | Number of handled requests. |
| `errors` | `num_errors` | Number of requests that produced errors. |
| `processing_time` | `processing_time` | Total processing duration, encoded with nanosecond-aware serialization. |
| `average_processing_time` | `average_processing_time` | Average request processing duration. |
| `last_error` | `last_error` | Most recent error, represented as a compact string. |
| `data` | `data` | Optional custom JSON data supplied by a statistics handler. |
| `queue_group` | `queue_group` | Endpoint queue group. |

The internal endpoint record also retains endpoint metadata and a response `type` value. Conversion from that internal record produces the public `Stats` or `Info` view and prevents the internal representation from leaking into the public model.

### `stop`

`Endpoint::stop` asynchronously calls `Subscriber::unsubscribe`. A successful call removes the endpoint subscription. If the subscription operation fails, the method returns an `std::io::Error` with the message `failed to unsubscribe`.

Stopping is explicit and idempotence is delegated to the underlying subscriber implementation. Callers should treat a returned error as a failed shutdown operation rather than as confirmation that the endpoint stopped.

## Request Flow

Each poll of the endpoint follows a defined sequence. Shutdown is checked before the subscription is polled, so a completed stop broadcast triggers an unsubscribe command before the next available message is converted into a request.

```mermaid
sequenceDiagram
    participant Consumer as "Service Consumer"
    participant Endpoint as "Endpoint"
    participant Subscriber as "NATS Subscriber"
    participant Request as "Request"
    Consumer->>Endpoint: poll_next
    Endpoint->>Endpoint: Initialize shutdown future on first poll
    Endpoint->>Endpoint: Check broadcast shutdown
    Endpoint->>Subscriber: Poll for next message
    Subscriber-->>Endpoint: Message or pending result
    Endpoint->>Request: Attach timestamp, client, stats, and endpoint name
    Request-->>Consumer: Ready request
```

When no message is available, the stream returns `Poll::Pending`. When the subscription ends, it returns `Poll::Ready(None)`. A received message becomes a `Request` with the following runtime context:

- `issued`: the current `Instant` captured when the message is observed.
- `stats`: a clone of the shared statistics handle.
- `client`: a clone of the NATS client.
- `message`: the received subscription message.
- `endpoint`: a clone of the endpoint identifier.

The endpoint does not process the request itself. The consumer is responsible for invoking the service handler and producing a response.

## Shutdown Behavior

Shutdown can occur through either the explicit `stop` method or the broadcast receiver stored by the endpoint.

```mermaid
flowchart TD
    Start["Endpoint Poll"] --> Receiver{"Shutdown Receiver Present?"}
    Receiver -->|"Yes"| Future["Create Shutdown Future"]
    Receiver -->|"No"| Check["Poll Shutdown Future"]
    Future --> Check
    Check -->|"Stop Broadcast Ready"| Unsubscribe["Send Unsubscribe Command"]
    Check -->|"Still Pending"| Messages["Poll NATS Subscription"]
    Unsubscribe --> Messages
    Messages -->|"Message"| Emit["Emit Request"]
    Messages -->|"No Message Yet"| Pending["Return Pending"]
    Messages -->|"Subscription Closed"| Closed["Return None"]
    Explicit["Endpoint Stop"] --> Remove["Await Subscriber Unsubscribe"]
```

The broadcast path uses a lazily created `ShutdownReceiverFuture`. On the first poll, the receiver is moved into a pinned future. Once the future completes, the endpoint sends an unsubscribe command through the subscriber sender and clears the completed future so it is not polled again.

The explicit `stop` path calls the subscriber's asynchronous unsubscribe operation directly. These paths share the same intended result: no further requests should be delivered from the endpoint's subject.

## Statistics and Error Representation

Endpoint statistics are shared through `Arc<Mutex<Endpoints>>`, allowing generated requests and the surrounding service machinery to refer to the same endpoint-level state. The endpoint module itself stores and exposes the data model; request handling and statistics updates are performed by the broader service runtime.

### Timing Fields

`processing_time` and `average_processing_time` use a nanosecond-aware Serde adapter. This preserves sub-second precision when statistics are serialized and deserialized.

### Optional Error

`Stats::last_error` is serialized through a private adapter:

- No error becomes an empty string.
- An error with a numeric code becomes `code:status`, such as `500:error`.
- A value without a usable numeric prefix is retained as an error with code `0` and the complete value as its status.

This format provides a compact wire representation while allowing malformed or code-less error strings to round-trip without being discarded.

```json
{
  "name": "health",
  "subject": "service.health",
  "num_requests": 12,
  "num_errors": 1,
  "processing_time": 8500000,
  "average_processing_time": 708333,
  "last_error": "500:error",
  "queue_group": "workers"
}
```

The `data` field is optional and can carry custom JSON supplied by the service statistics handler. It is omitted when no custom data is present.

## Metadata Deserialization

`Info::metadata` uses a custom deserializer that treats both a missing value and an explicit JSON `null` value as an empty map. This makes endpoint information tolerant of older or incomplete service responses while keeping the public field consistently typed as `HashMap<String, String>`.

```json
{
  "name": "health",
  "subject": "service.health",
  "queue_group": "workers",
  "metadata": null
}
```

The example above deserializes to an `Info` value whose `metadata` is an empty map.

## Lifecycle Model

```mermaid
stateDiagram-v2
    [*] --> Registered
    Registered --> Polling: "First poll"
    Polling --> Polling: "Message available"
    Polling --> Waiting: "No message available"
    Waiting --> Polling: "Subscription wakes"
    Polling --> Unsubscribing: "Stop broadcast"
    Polling --> Unsubscribing: "Explicit stop"
    Unsubscribing --> Stopped: "Unsubscribe completes"
    Polling --> Stopped: "Subscription closes"
    Stopped --> [*]
```

The state model highlights an important distinction: `Poll::Pending` is not a failure or shutdown state. It means the endpoint remains active and is waiting for either a new NATS message or a wake-up caused by the shutdown future.

## Integration Contracts

Service Endpoint relies on the following contracts from adjacent `async_nats` service and client code:

- The subscriber must implement stream polling and asynchronous unsubscribe behavior.
- The service layer must supply the endpoint subject, endpoint identifier, shared statistics state, and optional shutdown receiver.
- The `Request` type must accept the message, client, endpoint identifier, issue timestamp, and shared statistics handle used by `poll_next`.
- The service handler must update request and error statistics and may provide custom statistics data.
- NATS queue-group semantics are represented in `Info` and `Stats`, but are configured by the surrounding service registration code.

These contracts explain why Service Endpoint is intentionally small: it coordinates transport events and lifecycle control while the surrounding service module owns registration and processing policy.

## Testing Coverage

The source file contains focused tests for the custom error serializer and deserializer. They verify:

- An error with a numeric code and status round-trips as `code:status`.
- An absent error round-trips as an empty string.
- A status without a numeric code becomes code `0`.
- An invalid numeric prefix preserves the original string as the status.

The tests do not replace integration testing of NATS delivery, queue-group behavior, request responses, or shutdown races. Those behaviors require the surrounding service and client runtime.

## Operational Considerations

- Poll the endpoint as a stream and handle `Pending` without treating it as an error.
- Preserve the returned `Request` until the handler has completed the response operation that depends on its client and message context.
- Use `Info` for endpoint discovery and `Stats` for operational reporting; they intentionally expose different information.
- Await `stop` during controlled shutdown and surface an unsubscribe error to the caller.
- Treat the source version of the NATS Rust Client as the authority for exact serialization and lifecycle behavior. The documented implementation is pinned to the commit in the source link above.

## Summary

Service Endpoint is the asynchronous boundary between a NATS subscription and the service request-processing loop. `Endpoint` manages polling and shutdown, `Info` describes endpoint registration, `Stats` reports endpoint activity, and `stop` provides explicit unsubscription. Together, these components make endpoint lifecycle and observability available without coupling request consumers to the subscriber's internal command protocol.

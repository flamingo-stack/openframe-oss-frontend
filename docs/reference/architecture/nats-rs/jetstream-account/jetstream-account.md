# Jetstream Account

The Jetstream Account module defines the deserialized account-level usage, quota, request, and tier models returned by the NATS JetStream management API. It is part of the `async_nats` library consumed by the OpenFrame desktop application through the Rust desktop runtime.

The module is intentionally data-oriented: it provides four public structures and one private deserialization helper. It does not open connections, issue requests, mutate server state, or implement account-management operations itself.

Source: [Jetstream Account implementation in `nats.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/account.rs)

## Purpose And Scope

Jetstream Account gives callers a typed representation of account information, including:

- Current memory and file-storage usage.
- Memory and disk capacity reserved by the server.
- Active stream and consumer counts.
- Account-level limits.
- JetStream domain membership.
- API request totals, errors, and optional server-version metrics.
- Per-tier usage and limits.

The structures derive Serde traits where appropriate, so they can be populated from JetStream API responses without coupling the rest of the client to the response format.

## Architecture Overview

The module sits at the response-model boundary between a JetStream server response and application code. A higher-level JetStream context or management operation obtains the response; Serde then maps the payload into `Account`, which aggregates the other account models.

```mermaid
flowchart LR
    Server["JetStream Server"] --> Response["Account API Response"]
    Response --> Serde["Serde Deserialization"]
    Serde --> Account["Account"]
    Account --> Limits["Limits"]
    Account --> Requests["Requests"]
    Account --> Tier["Tier Map"]
    Account --> Consumer["OpenFrame Desktop Runtime"]
```

### Component Relationships

`Account` is the top-level model. It owns one `Limits` value, one `Requests` value, and a map of named `Tier` values. Each `Tier` also owns a `Limits` value, allowing a response to describe both account-wide constraints and constraints associated with an individual tier.

```mermaid
classDiagram
    class Account {
        +u64 memory
        +u64 storage
        +u64 reserved_memory
        +u64 reserved_storage
        +usize streams
        +usize consumers
        +Option~String~ domain
        +Limits limits
        +Requests requests
        +HashMap~String,Tier~ tiers
    }
    class Limits {
        +Option~i64~ max_memory
        +Option~i64~ max_storage
        +Option~i64~ max_streams
        +Option~i64~ max_consumers
        +bool max_bytes_required
        +i64 max_ack_pending
        +Option~i64~ memory_max_stream_bytes
        +Option~i64~ storage_max_stream_bytes
    }
    class Requests {
        +u64 total
        +u64 errors
        +usize level
        +u64 inflight
    }
    class Tier {
        +u64 memory
        +u64 storage
        +u64 reserved_memory
        +u64 reserved_storage
        +usize streams
        +usize consumers
        +Limits limits
    }
    Account --> Limits
    Account --> Requests
    Account "1" --> "0..*" Tier
    Tier --> Limits
```

The `level` and `inflight` members shown on `Requests` are compiled only when the `server_2_11` feature is enabled. They are also marked with Serde defaults so payloads from servers that do not provide those fields remain deserializable.

## Core Data Models

### Limits

`Limits` describes the quotas and constraints that apply to streams and consumers. It derives `Default`, `Deserialize`, `Clone`, `Copy`, `PartialEq`, and `Eq`.

| Field | Type | Meaning |
| --- | --- | --- |
| `max_memory` | `Option<i64>` | Maximum memory storage available to stream messages. |
| `max_storage` | `Option<i64>` | Maximum file storage available to stream messages. |
| `max_streams` | `Option<i64>` | Maximum number of streams the account can create. |
| `max_consumers` | `Option<i64>` | Maximum number of consumers the account can create. |
| `max_bytes_required` | `bool` | Whether created streams must specify `max_bytes`. |
| `max_ack_pending` | `i64` | Maximum outstanding acknowledgements configurable for a consumer. |
| `memory_max_stream_bytes` | `Option<i64>` | Maximum size of an individual memory-backed stream. |
| `storage_max_stream_bytes` | `Option<i64>` | Maximum size of an individual storage-backed stream. |

The first four optional fields and `memory_max_stream_bytes` use the module's `negative_as_none` deserializer. A negative server value becomes `None`, representing an unlimited or unspecified quota. Non-negative values become `Some(value)`. `storage_max_stream_bytes` is not passed through that helper and is deserialized directly as an optional integer.

### Requests

`Requests` reports API activity for the account. It derives `Default`, `Serialize`, `Deserialize`, `Clone`, `Copy`, `PartialEq`, and `Eq`.

| Field | Availability | Meaning |
| --- | --- | --- |
| `total` | Always | Total requests received for the account. |
| `errors` | Always | Total requests that produced an error response. |
| `level` | `server_2_11` feature | API level reported by the server. |
| `inflight` | `server_2_11` feature | API calls currently in flight. |

The `api` response property is mapped to the Rust field `requests` by `serde(rename = "api")` on `Account`.

### Tier

`Tier` represents usage and limits for a named account tier. It derives `Default`, `Deserialize`, `Clone`, `Copy`, `PartialEq`, and `Eq`.

It contains memory and file-storage usage, reserved memory and storage, active stream and consumer counts, and a nested `Limits` value. The tier name is not stored inside the structure; it is the key in `Account.tiers`, whose type is `HashMap<String, Tier>`.

### Account

`Account` is the aggregate response model. It derives `Default`, `Deserialize`, `Clone`, `PartialEq`, and `Eq`.

| Field | Type | Meaning |
| --- | --- | --- |
| `memory` | `u64` | Memory used by stream messages. |
| `storage` | `u64` | File storage used by stream messages. |
| `reserved_memory` | `u64` | Memory reserved for the account by the server. |
| `reserved_storage` | `u64` | Disk space reserved for the account by the server. |
| `streams` | `usize` | Number of active streams. |
| `consumers` | `usize` | Number of active consumers. |
| `domain` | `Option<String>` | JetStream domain containing the account, when supplied. |
| `limits` | `Limits` | Account-wide quotas and constraints. |
| `requests` | `Requests` | API request metrics, sourced from the `api` response property. |
| `tiers` | `HashMap<String, Tier>` | Named tier usage and quota records. |

`tiers` has `serde(default)`, so an omitted tier collection becomes an empty map instead of causing deserialization to fail.

## Deserialization And Normalization Flow

The module performs a small but important normalization step while decoding limits. JetStream responses may encode an unlimited value as a negative integer. The private `negative_as_none` helper converts that wire representation into the idiomatic Rust representation `None`.

```mermaid
flowchart TD
    Payload["JetStream Account Payload"] --> Decode["Deserialize Numeric Limit"]
    Decode --> Check{{"Value Is Negative?"}}
    Check -->|"Yes"| NoneValue["Store None"]
    Check -->|"No"| SomeValue["Store Some(value)"]
    NoneValue --> LimitsValue["Populate Limits"]
    SomeValue --> LimitsValue
    LimitsValue --> Aggregate["Populate Account or Tier"]
```

This normalization applies only to fields annotated with `deserialize_with = "negative_as_none"`. It does not change ordinary counters, reservation values, `max_ack_pending`, or the directly deserialized storage stream-size limit.

## Data Flow Through The Module

The module is consumed as a read model rather than an active service. A typical flow is:

1. A JetStream management operation receives an account-information response.
2. Serde deserializes the response into `Account`.
3. Nested `api` data is mapped to `Account.requests`.
4. Negative quota sentinels are converted to absent optional limits.
5. Omitted tiers default to an empty `HashMap`.
6. The caller evaluates usage, quotas, request health, or tier-specific capacity.

```mermaid
sequenceDiagram
    participant Client as JetStream Client
    participant Server as JetStream Server
    participant Decoder as Serde Decoder
    participant Consumer as Application Consumer
    Client->>Server: Request account information
    Server-->>Client: Account response payload
    Client->>Decoder: Deserialize payload
    Decoder->>Decoder: Normalize negative optional limits
    Decoder-->>Client: Account model
    Client-->>Consumer: Expose usage, limits, requests, and tiers
```

## Invariants And Interpretation

- Usage and reservation counters use unsigned integers because they represent quantities reported by the server.
- Stream and consumer counts use `usize`, matching collection- or process-oriented count usage in Rust.
- Quotas that may be unlimited are represented as `Option<i64>` after decoding.
- `None` for a normalized limit means the server supplied a negative sentinel, not that the field was necessarily absent.
- `domain` is optional because an account response may not identify a JetStream domain.
- The account-level and tier-level models intentionally share the same `Limits` type, keeping quota interpretation consistent.
- `Requests` is serializable as well as deserializable, unlike the other models, which reflects its use as a request-metrics payload model in addition to a response model.

## Feature-Gated Compatibility

The `server_2_11` Cargo feature controls the newer request metrics:

- Without the feature, `Requests` contains `total` and `errors`.
- With the feature, it additionally contains `level` and `inflight`.
- Serde defaults on the feature-gated fields preserve compatibility with responses that omit them.

Consumers should therefore avoid assuming that `level` and `inflight` are available in every build. Code that needs those values should compile with the matching feature enabled and still handle their defaulted values according to the server response.

## Usage Considerations

The module contains no validation methods or mutation APIs. Callers should apply product-specific policy after deserialization, for example by comparing `memory` with `limits.max_memory` when the limit is present, or by looking up a named entry in `tiers` before evaluating tier capacity.

Because the structures derive `Copy` except for `Account`, small nested values such as `Limits`, `Requests`, and `Tier` can be passed by value. `Account` owns a `String` and a `HashMap`, so it remains cloneable but is not `Copy`.

## Relationship To The Wider JetStream Client

Jetstream Account is one response-model component in the `async_nats` JetStream client. Higher-level context, stream, and consumer functionality is responsible for transport and API operations; this module supplies the account-shaped data those operations return. The OpenFrame desktop runtime consumes the library artifact rather than reimplementing these account models locally.

For the authoritative field definitions, feature gates, Serde attributes, and licensing terms, refer to the [source implementation in `nats.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/account.rs).

# Jetstream Account

The Jetstream Account module defines the deserialized account snapshot returned by the NATS JetStream management API. It groups account-wide resource usage, server-enforced limits, API request counters, and optional per-tier usage into a small set of Rust data structures.

The module is part of the `async_nats` library supplied by the NATS Rust Client dependency. In this application, the library is used by the desktop runtime; the frontend communicates with that runtime through the application's integration layer rather than calling these Rust types directly.

## Source And Ownership

- **Artifact:** `async_nats`
- **Dependency version:** `0.53.1`
- **Source repository:** [NATS Rust Client](https://github.com/flamingo-stack/nats.rs)
- **Source file:** [async-nats/src/jetstream/account.rs](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/account.rs)
- **Primary responsibility:** Represent JetStream account usage, limits, request statistics, and tier details

## Role In The System

JetStream stores messages in streams and delivers them through consumers. An account is the quota and observability boundary around those resources. The Jetstream Account module does not create streams, consume messages, or send requests itself. Instead, it supplies the response models that other JetStream context or management code can deserialize after an account-information request.

The module therefore sits at the boundary between a server response and application code:

```mermaid
flowchart LR
    Server["NATS JetStream Server"] -->|"Account information response"| Decoder["Serde Deserializer"]
    Decoder --> Account["Account Snapshot"]
    Account --> Usage["Usage And Quota Consumers"]
    Account --> Monitoring["Runtime Monitoring"]
    Account --> Frontend["Desktop Integration Layer"]
```

## Architecture Overview

The module contains four public data structures and one private deserialization helper.

```mermaid
flowchart TD
    Helper["negative_as_none helper"] --> Limits["Limits"]
    Limits --> Tier["Tier"]
    Limits --> Account["Account"]
    Requests["Requests"] --> Account
    Tier --> Account
    Account --> Snapshot["Complete account snapshot"]
```

### Component Responsibilities

| Component | Role | Serialization | Lifetime And Copying |
| --- | --- | --- | --- |
| `Account` | Top-level account usage, limits, API statistics, domain, and tiers | Deserializable | Cloneable, not `Copy` |
| `Limits` | Quotas and policy flags for streams and consumers | Deserializable | `Copy` and cloneable |
| `Requests` | Account-level API request counters and optional API metadata | Serializable and deserializable | `Copy` and cloneable |
| `Tier` | Usage, reservations, active resources, and limits for one tier | Deserializable | `Copy` and cloneable |
| `negative_as_none` | Converts negative numeric quota sentinels to `None` | Deserialization-only | Private helper |

## Data Model

### Account

`Account` is the top-level response model. It describes the current resource footprint of an account and its relationship to a JetStream domain.

| Field | Type | Meaning |
| --- | --- | --- |
| `memory` | `u64` | Memory used for stream-message storage |
| `storage` | `u64` | File storage used for stream-message storage |
| `reserved_memory` | `u64` | Memory reserved for the account by the server |
| `reserved_storage` | `u64` | Disk storage reserved for the account by the server |
| `streams` | `usize` | Number of active streams |
| `consumers` | `usize` | Number of active consumers |
| `domain` | `Option<String>` | JetStream domain containing the account, when supplied |
| `limits` | `Limits` | Account-level quota and policy settings |
| `requests` | `Requests` | API request counters, read from the response key `api` |
| `tiers` | `HashMap<String, Tier>` | Optional tier snapshots keyed by tier name |

`Account` derives `Default`, `Debug`, `Deserialize`, `Clone`, and `PartialEq`/`Eq`. The default implementation is useful when callers need an empty value for initialization or test setup, while deserialization populates the server-provided fields.

### Limits

`Limits` describes the maximum resources permitted for an account. Most quota fields are optional because the server uses negative values to represent an unlimited or unspecified quota. The custom `negative_as_none` deserializer normalizes those sentinels into `None`.

| Field | Type | Meaning |
| --- | --- | --- |
| `max_memory` | `Option<i64>` | Maximum memory storage consumed by stream messages |
| `max_storage` | `Option<i64>` | Maximum file storage consumed by stream messages |
| `max_streams` | `Option<i64>` | Maximum number of streams |
| `max_consumers` | `Option<i64>` | Maximum number of consumers |
| `max_bytes_required` | `bool` | Whether streams must define `max_bytes` |
| `max_ack_pending` | `i64` | Maximum outstanding acknowledgements configurable by a consumer |
| `memory_max_stream_bytes` | `Option<i64>` | Maximum size of one memory-backed stream |
| `storage_max_stream_bytes` | `Option<i64>` | Maximum size of one storage-backed stream |

The distinction between `None` and `Some(0)` is significant. `None` means the wire value was negative and therefore represents no finite quota in this model. `Some(0)` remains an explicit zero limit.

### Requests

`Requests` records API activity for the account.

| Field | Type | Availability | Meaning |
| --- | --- | --- | --- |
| `total` | `u64` | Always | Total requests received |
| `errors` | `u64` | Always | Requests that produced an error response |
| `level` | `usize` | `server_2_11` feature | API level for the account |
| `inflight` | `u64` | `server_2_11` feature | API calls currently in flight |

The `Requests` structure supports both serialization and deserialization. Its optional newer fields use `serde(default)` so responses that predate those fields can still be decoded when the `server_2_11` feature is enabled.

The `api` wire key is mapped to the Rust field `requests` with `serde(rename = "api")` on `Account`.

### Tier

`Tier` is a per-tier usage record. `Account::tiers` stores these records in a `HashMap<String, Tier>`, allowing the server to add or identify tiers by name.

| Field | Type | Meaning |
| --- | --- | --- |
| `memory` | `u64` | Memory used for stream-message storage |
| `storage` | `u64` | File storage used for stream-message storage |
| `reserved_memory` | `u64` | Memory reserved for the account on the server |
| `reserved_storage` | `u64` | Disk reserved for the account on the server |
| `streams` | `usize` | Active streams in the tier |
| `consumers` | `usize` | Active consumers in the tier |
| `limits` | `Limits` | Limits associated with the tier |

A tier reuses `Limits` rather than defining a second quota model. This keeps account-level and tier-level quota interpretation consistent.

## Deserialization Behavior

The module is intentionally response-oriented. It does not expose constructors or mutation methods; callers normally obtain values through Serde deserialization performed by higher-level JetStream API code.

```mermaid
sequenceDiagram
    participant Caller as "JetStream Caller"
    participant Api as "JetStream API"
    participant Serde as "Serde"
    participant Model as "Account Model"
    Caller->>Api: Request account information
    Api-->>Caller: JSON response
    Caller->>Serde: Deserialize response
    Serde->>Model: Populate Account
    Serde->>Model: Populate Limits and Tier values
    Serde->>Model: Map api to requests
    Model-->>Caller: Account snapshot
```

### Negative Quota Normalization

The private `negative_as_none` helper is attached to selected `Limits` fields with `serde(deserialize_with = "negative_as_none")`. Its algorithm is:

1. Deserialize the wire value as an `i64`.
2. If the value is negative, return `None`.
3. Otherwise, return `Some(value)`.

This behavior is applied to `max_memory`, `max_storage`, `max_streams`, `max_consumers`, and `memory_max_stream_bytes`. `storage_max_stream_bytes` is not annotated and therefore retains its declared `Option<i64>` Serde behavior.

```mermaid
flowchart TD
    Input["Wire quota value"] --> Parse["Deserialize as i64"]
    Parse --> Check{{"Value is negative?"}}
    Check -->|"Yes"| Unlimited["Return None"]
    Check -->|"No"| Explicit["Return Some(value)"]
```

Because the helper accepts only an integer input, malformed or non-integer quota values remain deserialization errors instead of being silently coerced.

## Usage And Interpretation

Consumers of `Account` should treat the object as a point-in-time snapshot:

- Compare `memory` and `storage` with the corresponding `Limits` values when finite quotas are present.
- Use `streams` and `consumers` to understand current resource counts, then compare them with `max_streams` and `max_consumers` when those limits are `Some`.
- Honor `max_bytes_required` when presenting or validating stream configuration.
- Treat `None` quota values as non-finite or unspecified rather than as zero.
- Use `requests.errors` together with `requests.total` to calculate an error ratio only when the total is nonzero.
- Consider `reserved_memory` and `reserved_storage` separately from active `memory` and `storage`; reservation is capacity held by the server, not necessarily current payload usage.
- Iterate over `tiers` when tier-level reporting is needed. The map may be empty because the response omitted tier data or because no tier entries were returned.

## Feature Compatibility

The `server_2_11` Cargo feature controls the newer `Requests::level` and `Requests::inflight` fields. Code that consumes these fields must compile with the feature enabled. Code that must support older server responses should rely on the always-present `total` and `errors` counters unless it explicitly negotiates or requires the newer API level.

The `serde(default)` annotations on the feature-gated fields make missing values compatible with older payloads. They do not guarantee that an older server can provide those metrics.

## Error And Edge-Case Considerations

- A missing `tiers` property becomes an empty map because `Account::tiers` has `serde(default)`.
- A missing optional `domain` becomes `None` through the field type.
- Negative values on the annotated limit fields become `None` rather than causing an overflow or exposing a sentinel to callers.
- Unsigned usage counters cannot represent negative server values. A negative value in those fields is a wire-format error.
- `max_ack_pending` remains a signed integer and does not use `negative_as_none`; callers should follow the server contract when interpreting unusual values.
- Equality derives make the models suitable for snapshot comparisons and change detection, but an equality match only establishes that two decoded snapshots contain the same values.

## Relationship To Adjacent JetStream Modules

The Jetstream Account module is a data-model layer used alongside the broader JetStream client. The surrounding JetStream functionality is responsible for operations such as creating streams, managing consumers, publishing messages, and querying server information. This module contributes the account-level response shape consumed by those operations; it does not duplicate their transport or lifecycle logic.

In the application dependency graph, the Rust NATS client is an upstream library of OpenFrame OSS Frontend and is also used by the desktop runtime. The frontend module tree includes NATS integration hooks and chat-related adapters, but the account structs themselves remain Rust-side models supplied by `async_nats`.

## Maintenance Guidance

When changing this module:

1. Preserve the server wire names, especially the `api` to `requests` mapping.
2. Confirm whether a new server field needs a feature gate for compatibility.
3. Decide explicitly whether negative values are protocol sentinels before adding or removing `negative_as_none`.
4. Keep account-level and tier-level quota semantics aligned through the shared `Limits` type.
5. Add compatibility coverage for payloads with missing optional fields and omitted tier data.
6. Verify changes against the [upstream source file](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/account.rs) and the NATS server response contract.

# Message Core

The Message Core module defines the two data structures used to represent Core NATS traffic in the Rust client consumed by OpenFrame applications. It provides a common message envelope for inbound messages and a deliberately smaller envelope for outbound publication.

The implementation comes from the `async_nats` dependency supplied by the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/message.rs). The frontend application consumes this library through the desktop runtime rather than reimplementing the wire-level message model.

## Purpose and Scope

Message Core is a transport-model module. It does not connect to a server, manage subscriptions, validate subjects, or perform serialization itself. Instead, it supplies the typed values passed between those responsibilities:

- `Message` represents a message received from NATS, including routing metadata, payload, optional headers, and optional status information.
- `OutboundMessage` represents a message prepared for publication, including only publication-relevant routing metadata, payload, and headers.

The separation prevents inbound protocol metadata from being accidentally treated as publishable data. In particular, status and description are present only on `Message` because they are meaningful for inbound protocol handling.

## Position in the NATS Stack

The module is part of the `nats-core` area of the NATS Rust client. Its values are used by adjacent client, subject, header, status, connection, and JetStream functionality.

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Client["NATS Client"]
    Client --> Inbound["Message"]
    Client --> Outbound["OutboundMessage"]
    Inbound --> Subject["Subject"]
    Inbound --> Headers["HeaderMap"]
    Inbound --> Status["StatusCode"]
    Outbound --> Subject
    Outbound --> Headers
    Client --> Transport["NATS Transport"]
    Transport --> Client
```

The surrounding client layer is responsible for turning these values into publish, subscribe, and request flows. Message Core supplies the stable envelope shared by those flows.

## Core Data Model

### Message

`Message` is a public, cloneable, debuggable, serializable, and deserializable structure for an inbound Core NATS message.

| Field | Type | Meaning |
| --- | --- | --- |
| `subject` | `Subject` | Subject to which the message was published. |
| `reply` | `Option<Subject>` | Optional reply subject for request-response interactions. |
| `payload` | `Bytes` | Arbitrary binary message content. |
| `headers` | `Option<HeaderMap>` | Optional NATS headers. |
| `status` | `Option<StatusCode>` | Optional status metadata, primarily for internal inbound handling. |
| `description` | `Option<String>` | Optional human-readable description associated with `status`. |
| `length` | `usize` | Message length recorded by the client. |

The structure derives `Serialize` and `Deserialize`, so it can be represented by serialization layers when an application needs to persist, inspect, or forward the envelope. The payload remains binary through `Bytes`; the module does not impose a text, JSON, or application-specific encoding.

### OutboundMessage

`OutboundMessage` is the publication-side envelope. It contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `subject` | `Subject` | Destination subject for publication. |
| `reply` | `Option<Subject>` | Optional reply subject attached to the outgoing message. |
| `payload` | `Bytes` | Binary content to publish. |
| `headers` | `Option<HeaderMap>` | Optional headers to publish. |

`OutboundMessage` intentionally has no `status`, `description`, or `length` field. Status and description describe inbound processing, while the client or transport can determine the transmitted length from the payload and headers when needed.

## Type Relationships

Message Core composes several neighboring NATS primitives rather than defining replacements for them:

```mermaid
classDiagram
    class Message {
        +Subject subject
        +Option~Subject~ reply
        +Bytes payload
        +Option~HeaderMap~ headers
        +Option~StatusCode~ status
        +Option~String~ description
        +usize length
    }
    class OutboundMessage {
        +Subject subject
        +Option~Subject~ reply
        +Bytes payload
        +Option~HeaderMap~ headers
    }
    class Subject
    class HeaderMap
    class StatusCode
    Message --> Subject
    Message --> HeaderMap
    Message --> StatusCode
    OutboundMessage --> Subject
    OutboundMessage --> HeaderMap
```

These relationships establish the module's boundaries:

- `Subject` carries NATS routing identity and is shared by inbound and outbound values.
- `HeaderMap` carries optional metadata and is shared by inbound and outbound values.
- `StatusCode` is inbound-only metadata in this module.
- `Bytes` keeps message payloads efficient and format-neutral.

## Message Flow

A typical message passes through the client layer in one of two directions.

```mermaid
sequenceDiagram
    participant Publisher as Publisher
    participant Client as NATS Client
    participant Server as NATS Server
    participant Subscriber as Subscriber
    Publisher->>Client: Create or receive outbound fields
    Client->>Server: Publish subject, headers, and payload
    Server-->>Client: Deliver subject, reply, headers, and payload
    Client-->>Subscriber: Construct Message
    Subscriber->>Subscriber: Inspect payload and metadata
```

For request-response traffic, the optional `reply` subject provides the return route:

```mermaid
flowchart LR
    Requester["Requester"] -->|"Message with reply subject"| Server["NATS Server"]
    Server -->|"Delivery to subscriber"| Responder["Responder"]
    Responder -->|"OutboundMessage to reply subject"| Server
    Server -->|"Response Message"| Requester
```

The reply subject is routing metadata. It does not encode a response schema; the payload and headers remain application-defined.

## Inbound Message Lifecycle

1. The NATS client receives protocol data from a server connection.
2. The client resolves the destination subject into `Subject`.
3. If present, the reply subject is represented as `Some(Subject)`.
4. The payload is retained as `Bytes`, preserving arbitrary binary content.
5. Headers are represented as `Some(HeaderMap)` when supplied, otherwise `None`.
6. Internal status handling may populate `status` and `description`.
7. The client exposes the resulting `Message` to subscription or request handling code.

The module does not prescribe what a consumer does with the payload. Consumers may decode it as JSON, text, a protocol buffer, or another format, but that decoding occurs outside Message Core.

## Outbound Message Lifecycle

1. A caller selects a valid destination subject.
2. The caller supplies a binary payload and optionally headers.
3. Request-response callers may supply a reply subject.
4. The client packages those values as an outbound publication representation.
5. The transport serializes the publication according to the NATS protocol.

Because `OutboundMessage` has no inbound status fields, publication code receives a narrower contract and cannot accidentally transmit internal status descriptions as part of the message envelope.

## Serialization and Ownership

Both structures derive `Clone` and `Debug`, which supports copying message handles when client and application layers need separate ownership and inspecting envelopes during diagnostics. `Message` additionally derives `Serialize` and `Deserialize`.

The field choices have several practical consequences:

- `Bytes` provides reference-counted byte storage and avoids forcing payload copies into a string representation.
- `Option<Subject>` distinguishes a missing reply route from an empty or otherwise invalid route.
- `Option<HeaderMap>` distinguishes a message with no headers from a message carrying a header collection.
- `Option<StatusCode>` and `Option<String>` allow ordinary data messages to omit protocol-status metadata.
- `length` is explicit on inbound messages, allowing downstream code to use the recorded message size without recalculating it from application-level representations.

## Request-Response Semantics

The `reply` field is the key connection between Message Core and request-response behavior:

- A request message can carry a reply subject.
- A responder reads that subject from the inbound `Message`.
- The responder publishes a response to the same subject.
- The requester receives the response as another inbound `Message`.

The field is optional because ordinary publish-subscribe messages do not require a response route. Message Core therefore supports both patterns without introducing separate envelope types for requests and responses.

## Headers and Status Metadata

Headers are optional on both message forms. They are suitable for transport or application metadata that should travel alongside the payload. Header interpretation is intentionally delegated to the header subsystem and to application code.

Status metadata differs from headers:

- `status` is an optional typed `StatusCode` associated with inbound handling.
- `description` is an optional textual explanation for that status.
- Neither field exists on `OutboundMessage`.

This distinction keeps protocol response information available to consumers without making it part of the normal publication contract.

## Operational Considerations

### Payload Handling

Treat `payload` as opaque bytes at the Message Core boundary. Decode it only after the consumer knows the expected application protocol. Avoid assuming that every message is UTF-8 or JSON.

### Optional Metadata

Check `reply`, `headers`, `status`, and `description` before use. A missing value is a valid and common state for ordinary Core NATS messages.

### Subject Routing

Use the typed `Subject` value for routing decisions and publication. Subject validation and subject construction belong to the subject subsystem, not to this module.

### Status Interpretation

Status metadata should be interpreted together with the surrounding client operation. It is primarily intended for internal inbound handling and should not be copied into outbound messages.

## Example Usage Pattern

The following conceptual example shows how an application might consume the model. It intentionally leaves payload decoding application-specific.

```rust
fn inspect_message(message: &async_nats::Message) {
    println!("subject: {}", message.subject);
    println!("payload bytes: {}", message.payload.len());

    if let Some(reply) = &message.reply {
        println!("reply subject: {}", reply);
    }

    if let Some(status) = &message.status {
        println!("status: {:?}", status);
    }
}
```

An application that publishes a response would construct or use the client-layer publication API with the inbound reply subject and a `Bytes` payload. It should not attempt to serialize `Message` directly as a substitute for the NATS wire protocol.

## Error and Boundary Model

Message Core contains no fallible methods or connection operations. Errors associated with this area arise at neighboring boundaries, such as:

- invalid subject construction,
- connection or reconnection failures,
- server compatibility checks,
- request timeouts,
- header parsing,
- application payload decoding, or
- serialization performed by an external layer.

Keeping the structures data-only makes them usable across these operations without coupling the envelope to a particular transport state or error strategy.

## Testing and Diagnostics Guidance

Tests around Message Core should focus on data integrity and boundary expectations:

- construct messages with and without reply subjects;
- preserve binary payload bytes exactly;
- preserve optional headers when present;
- verify status and description remain inbound-only;
- verify the recorded `length` is retained on `Message`;
- confirm clone and serialization paths preserve the intended fields.

Integration tests should exercise the client and server paths that create these values, especially request-response traffic and messages containing headers. Message Core itself does not provide a mock server or subscription loop.

## Dependency Summary

| Dependency or Consumer | Relationship |
| --- | --- |
| `Subject` | Identifies the publish destination and optional reply route. |
| `HeaderMap` | Carries optional message headers. |
| `StatusCode` | Carries optional inbound status metadata. |
| `Bytes` | Stores arbitrary binary payload data. |
| NATS client | Constructs and consumes message envelopes during publish, subscribe, and request operations. |
| JetStream and service layers | May build higher-level message flows on top of the same Core NATS message representation. |

The OpenFrame application consumes `async_nats` at version `0.53.1` according to the repository dependency graph. The source implementation documented here is maintained in the NATS Rust Client repository at the linked commit.

## Source Reference

- [NATS Rust Client `async-nats/src/message.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/message.rs)

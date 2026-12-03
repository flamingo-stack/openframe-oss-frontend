# Core Message

The Core Message module defines the wire-level message containers used by the `async_nats` Core NATS client. It models both messages received from NATS servers and messages prepared for publication by OpenFrame desktop applications.

The module is supplied by the [NATS Rust Client `message.rs` implementation](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/message.rs). In this repository, the implementation runs through the desktop application’s Rust integration and is consumed alongside the NATS client, subject, header, status, and subscriber abstractions.

## Module Responsibilities

Core Message has two closely related responsibilities:

- Represent an inbound Core NATS message with routing metadata, payload data, optional headers, and optional protocol status information.
- Represent an outbound publication without inbound-only status fields.

The module is deliberately small. It does not establish connections, subscribe to subjects, serialize application-specific payloads, or implement request handling. Those operations are performed by surrounding `async_nats` components; Core Message provides the data boundary passed between them.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Client["async_nats Client"]
    Client --> Transport["NATS Transport"]
    Transport --> Message["Message"]
    Client --> Outbound["OutboundMessage"]
    Outbound --> Transport
    Message --> Subject["Subject"]
    Message --> Headers["HeaderMap"]
    Message --> Status["StatusCode"]
```

The application uses the client API to publish or receive data. The client converts transport-level information into `Message` values and accepts `OutboundMessage` values when publishing. The message types reuse shared protocol abstractions rather than duplicating subject, header, or status representations.

## Core Types

### Message

`Message` is the inbound Core NATS representation. It derives `Clone`, `Debug`, `Serialize`, and `Deserialize`, making it suitable for copying, diagnostics, and serde-based data conversion where the surrounding application requires it.

| Field | Type | Meaning |
| --- | --- | --- |
| `subject` | `Subject` | Subject to which the message was published. |
| `reply` | `Option<Subject>` | Optional reply subject for request-response handling. |
| `payload` | `Bytes` | Arbitrary message data. The application determines its encoding. |
| `headers` | `Option<HeaderMap>` | Optional message headers. |
| `status` | `Option<StatusCode>` | Optional status information, primarily for internal handling. |
| `description` | `Option<String>` | Optional human-readable description associated with `status`. |
| `length` | `usize` | Message length recorded by the client. |

The type preserves the distinction between absent metadata and metadata with an empty value. For example, `reply: None` means that no reply subject was supplied, while a present `reply` identifies the subject to which a response may be published.

### OutboundMessage

`OutboundMessage` is the publication representation. It contains only the values needed to send a message:

| Field | Type | Meaning |
| --- | --- | --- |
| `subject` | `Subject` | Destination subject. |
| `reply` | `Option<Subject>` | Optional reply subject included with the publication. |
| `payload` | `Bytes` | Arbitrary payload bytes. |
| `headers` | `Option<HeaderMap>` | Optional headers sent with the publication. |

`OutboundMessage` does not contain `status`, `description`, or `length`. The source comments identify those fields as inbound-only or transport-derived, so they are not part of the caller-controlled publication contract.

## Type Relationship

The two structures share the routing and content fields but have different ownership of protocol metadata. This keeps publication input separate from information generated while receiving or processing a message.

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
    Message --> Subject : routes to
    Message --> HeaderMap : may contain
    Message --> StatusCode : may report
    OutboundMessage --> Subject : publishes to
    OutboundMessage --> HeaderMap : may include
```

## Message Lifecycle

A typical message lifecycle moves from application data to an outbound value, through the NATS client and server, and back into an inbound `Message` for subscribers or request handlers.

```mermaid
sequenceDiagram
    participant App as OpenFrame Desktop Application
    participant Client as async_nats Client
    participant Server as NATS Server
    App->>Client: Build publication data
    Client->>Server: Publish OutboundMessage fields
    Server-->>Client: Deliver subject, reply, headers, and payload
    Client-->>App: Provide Message
    App->>Client: Inspect payload and optional metadata
```

The actual application payload format is outside this module. Consumers should treat `payload` as bytes and decode it according to the subject-specific protocol used by the application.

## Data Flow

```mermaid
flowchart TD
    Input["Application Payload"] --> Build["Create OutboundMessage"]
    Build --> Validate["Client Handles Publication"]
    Validate --> Publish["NATS Subject"]
    Publish --> Receive["Client Receives Delivery"]
    Receive --> Construct["Construct Message"]
    Construct --> Route["Route by Subject"]
    Route --> Decode["Decode Bytes Payload"]
    Construct --> Inspect["Inspect Reply, Headers, and Status"]
```

The flow separates transport routing from payload interpretation:

1. The producer selects a `Subject` and places encoded bytes in `payload`.
2. The client publishes the subject, optional reply subject, payload, and headers.
3. A subscriber receives those values as a `Message`.
4. The application routes by subject and decodes the bytes using its own protocol.
5. Optional headers, reply information, and status metadata are inspected when applicable.

## Request-Response Support

The optional `reply` field enables the request-response pattern. A request publisher can include a reply subject, allowing the receiving service to publish a response to that subject. The field is optional because ordinary event publications do not require a response.

```mermaid
flowchart LR
    Requester["Requester"] --> Request["Message with Reply Subject"]
    Request --> Responder["Subscriber or Service"]
    Responder --> Response["OutboundMessage to Reply Subject"]
    Response --> Requester
```

Core Message does not create inboxes or manage request timeouts. It carries the reply subject; the client and higher-level request APIs manage the request lifecycle.

## Headers And Status Metadata

Headers are represented by `HeaderMap` and are optional on both message types. They can carry protocol or application metadata without changing the payload bytes.

`status` and `description` are optional fields on inbound `Message` values. They are intended mainly for internal handling and should not be treated as ordinary application headers. Since `OutboundMessage` omits them, publishers cannot accidentally present receive-side status metadata as part of a new publication.

## Serialization And Ownership

`Message` derives serde serialization and deserialization, while `OutboundMessage` derives clone and debug behavior but not serde traits in this source file. This difference reflects their roles:

- `Message` may be represented or transported by code that needs serde support.
- `OutboundMessage` is a client publication input and is passed directly to the NATS client.
- Both types own or reference value types designed for message handling, including `Bytes`, `Subject`, and optional metadata containers.

The `Clone` implementation on both types allows message values to be retained or passed to multiple processing paths. `Debug` supports diagnostics, but consumers should apply their normal logging controls when payloads or headers may contain sensitive information.

## Integration Boundaries

Core Message depends on the following surrounding abstractions from `async_nats`:

- `Subject` defines valid NATS routing subjects.
- `HeaderMap` stores optional message headers.
- `StatusCode` represents optional status metadata.
- The client and subscriber APIs publish, receive, and route these values.
- `Bytes` stores payload data without imposing an application encoding.

The module is therefore a boundary between transport mechanics and application protocols. It should remain protocol-neutral: application-specific JSON, binary, or text schemas belong in the consumers that interpret `payload`.

## Operational Considerations

### Payload Handling

`payload` is arbitrary bytes. Consumers must know the expected encoding for each subject and should validate or reject malformed data before using it.

### Optional Metadata

Consumers should handle `reply`, `headers`, `status`, and `description` as optional values. A missing value is a normal state, not necessarily an error.

### Message Length

`length` is recorded on inbound `Message` values. Consumers should use the payload itself as the source of content and treat `length` as transport or accounting metadata. If an integrity check is required, compare the expected decoded or encoded size according to the relevant protocol.

### Logging

Because `Debug` is available, both structures can be inspected during troubleshooting. Avoid logging complete payloads or headers when they may contain credentials, customer data, or other sensitive information.

## Testing Guidance

Tests around Core Message integrations should verify:

- Subject and payload values survive publication and delivery.
- A reply subject is preserved for request-response flows.
- Headers are preserved when present and absent when omitted.
- Inbound status and description metadata are handled without assuming they exist.
- Application decoders reject invalid payload bytes safely.
- Outbound construction does not require inbound-only fields.

These behaviors can be tested at the client integration level using a NATS test server or an equivalent controlled transport fixture. Unit tests for application code should focus on subject routing and payload decoding rather than duplicating the `async_nats` data structure.

## Summary

Core Message provides the compact message model used by the NATS integration in OpenFrame desktop applications. `OutboundMessage` describes caller-controlled publication data, while `Message` describes delivered data enriched with optional receive-side metadata. Their shared subject, reply, payload, and header fields support normal publish-subscribe and request-response flows without coupling the transport layer to an application-specific payload format.

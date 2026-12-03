# Jetstream Message

The Jetstream Message module is the message-modeling and acknowledgement layer of the `async_nats` JetStream client. It wraps core NATS messages with JetStream delivery metadata, provides builders for publishing messages with JetStream headers, and exposes acknowledgement operations for consumer deliveries.

The module is implemented in the `nats.rs` dependency and is consumed at runtime by the OpenFrame desktop application through the `async_nats` artifact. The source file is available in the [NATS Rust Client repository](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/message.rs).

## Purpose And Scope

Jetstream Message concentrates four related responsibilities:

- Representing messages delivered by JetStream consumers.
- Preserving the underlying core NATS message while adding a JetStream `Context`.
- Sending acknowledgement commands, including acknowledgement variants and confirmed acknowledgements.
- Building outbound publish messages with message identifiers, optimistic concurrency headers, expected stream metadata, and optional TTL.

It does not create streams or consumers. Those lifecycle concerns belong to the surrounding JetStream context, stream, and consumer modules. Instead, this module is the boundary used after a consumer has delivered a message and before an application acknowledges or republishes data.

## Role In The Runtime

The OpenFrame OSS Frontend application consumes the Rust `async_nats` client through its desktop runtime. JetStream supplies durable, consumer-oriented delivery semantics, while this module translates those semantics into Rust types and asynchronous methods.

```mermaid
flowchart LR
    DesktopApp["OpenFrame Desktop Application"] --> AsyncNats["async_nats Client"]
    AsyncNats --> JetstreamContext["JetStream Context"]
    JetstreamContext --> Consumer["JetStream Consumer"]
    Consumer --> MessageModule["Jetstream Message"]
    MessageModule --> NatsServer["NATS JetStream Server"]
    MessageModule --> ApplicationLogic["Application Message Processing"]
```

The module is part of the `async_nats` artifact supplied by the NATS Rust Client repository. In this repository's dependency graph, the NATS Rust Client is a Cargo dependency used by the frontend's desktop application.

## Architecture Overview

The module has three main paths:

1. **Inbound consumer path**: a core NATS message is wrapped in `Message` with a JetStream `Context`.
2. **Acknowledgement path**: `Message` or its detached `Acker` publishes an acknowledgement command to the message reply subject.
3. **Outbound publish path**: `PublishMessage` builds headers and payload, then produces an `OutboundMessage` for the JetStream publisher.

```mermaid
flowchart TD
    CoreMessage["Core NATS Message"] --> JetstreamMessage["Message"]
    JetstreamContext["JetStream Context"] --> JetstreamMessage
    JetstreamMessage --> MessageData["Payload, Subject, Headers, Reply"]
    JetstreamMessage --> Acker["Acker"]
    JetstreamMessage --> AckInfo["Info From Ack Subject"]
    Acker --> AckCommand["AckKind Command"]
    JetstreamMessage --> AckCommand
    AckCommand --> NatsPublish["NATS Publish Or Request"]
    PublishBuilder["PublishMessage Builder"] --> Outbound["OutboundMessage"]
    Outbound --> JetstreamPublish["JetStream Publisher"]
```

## Core Types

### Message

`Message` is the primary JetStream delivery type. It contains:

- `message`: the underlying core `crate::Message`.
- `context`: the JetStream `Context` needed for acknowledgement and timeout behavior.

The type implements `Deref` to the core NATS message, so consumers can access the normal message fields without manually extracting the inner value. It also converts back into `crate::Message` when JetStream-specific behavior is no longer needed.

`Message` is appropriate when the application needs both the payload and JetStream operations such as `ack`, `ack_with`, `double_ack`, or `info`.

### Acker

`Acker` is a lightweight acknowledgement handle containing the JetStream context and the original reply subject. It is produced by `Message::split` and allows the message payload to be moved, transformed, or dropped while retaining the ability to acknowledge the delivery later.

This separation is useful when processing pipelines convert a message into another application structure. It also reduces the memory retained by the acknowledgement operation because the full JetStream message does not need to remain alive.

### StreamMessage

`StreamMessage` represents a message read directly from a stream without going through a consumer. It contains:

- The subject.
- The stream sequence.
- The message headers.
- The payload.
- The publication timestamp.

`TryFrom<crate::Message>` validates and extracts the required JetStream headers. Conversion fails with `StreamMessageError` when headers are missing or values cannot be parsed. The error categories are `MissingHeader` and `ParseError`.

### OutboundMessage

`OutboundMessage` is the publish-ready representation created by `PublishMessage::outbound_message`. It contains a subject, payload, and optional headers. It intentionally does not contain inbound-only status or description information.

The type converts into the core NATS `message::OutboundMessage`, with no reply subject. The surrounding JetStream publisher is responsible for sending it and handling the resulting publish acknowledgement.

### PublishMessage

`PublishMessage` is a builder for customized JetStream publishes. It starts with an empty payload and no headers, then supports fluent configuration:

- `payload` sets the message body.
- `headers` replaces the complete header map.
- `header` inserts one header.
- `message_id` sets the deduplication identifier.
- `expected_last_message_id` adds an optimistic concurrency check by message ID.
- `expected_last_sequence` adds an optimistic concurrency check by stream sequence.
- `expected_last_subject_sequence` adds an optimistic concurrency check by subject sequence.
- `expected_stream` requires publication to a particular stream.
- `ttl` adds a per-message time-to-live header when the `server_2_11` feature is enabled.
- `outbound_message` assigns a subject and produces an `OutboundMessage`.

Header values supplied as strings are normalized by the header map. Carriage returns and line feeds are replaced with spaces, preventing those characters from being used to inject additional header lines.

### AckKind

`AckKind` describes the command sent to the JetStream server when acknowledging a delivery:

| Variant | Wire value | Meaning |
| --- | --- | --- |
| `Ack` | `+ACK` | The message was handled successfully. |
| `Nak(None)` | `-NAK` | The message was not handled and should be retried. |
| `Nak(Some(duration))` | `-NAK {"delay":...}` | The message should be retried after a specified delay. |
| `Progress` | `+WPI` | Processing is still in progress and the acknowledgement wait period should be extended. |
| `Next` | `+NXT` | Acknowledge the message and request the next message, for pull consumers. |
| `Term` | `+TERM` | Stop redelivery without marking the message as successfully processed. |

The conversion from `AckKind` to `Bytes` is the final wire-format step before publication.

### Info

`Info` is parsed from a JetStream acknowledgement reply subject. It exposes delivery and routing metadata without allocating new strings for the subject tokens:

- Optional JetStream `domain`.
- Optional account hash, `acc_hash`.
- Stream and consumer names.
- Delivery attempt count.
- Stream and consumer sequence numbers.
- Pending message count.
- Original publication timestamp.
- Optional trailing token from newer acknowledgement subject formats.

The parser accepts the legacy format and the newer domain and account-hash format. Additional tokens beyond the recognized fields are ignored, which keeps parsing forward-compatible with server extensions.

## Inbound Message Flow

Consumer delivery supplies a core NATS message with a reply subject. The JetStream consumer associates that message with a `Context`, producing the `Message` type documented here.

```mermaid
sequenceDiagram
    participant Server as JetStream Server
    participant Consumer as Consumer
    participant Module as Jetstream Message
    participant Handler as Application Handler
    Server->>Consumer: Deliver payload and ack subject
    Consumer->>Module: Wrap core message and context
    Module->>Handler: Expose payload, headers, subject, and reply
    Handler->>Module: Process message
    Module->>Server: Send acknowledgement command
    Server-->>Consumer: Advance or schedule redelivery
```

The module does not infer successful processing from message lifetime. For acknowledgement policies that require explicit acknowledgement, the handler must call an acknowledgement method. If it does not, the server can redeliver the message and the consumer may not advance.

## Acknowledgement Operations

### Basic Acknowledgement

`Message::ack` and `Acker::ack` publish an empty payload containing the `+ACK` command to the delivery reply subject. The operation returns an error when the message has no reply subject, because such a message is not recognized as a JetStream delivery.

Use basic acknowledgement when publication of the acknowledgement is sufficient for the application's delivery guarantees.

### Custom Acknowledgement

`Message::ack_with` and `Acker::ack_with` accept an `AckKind`. This supports negative acknowledgement, progress extension, pull-consumer next-message requests, termination, and delayed retry.

```rust
use async_nats::jetstream::AckKind;

message.ack_with(AckKind::Nak(None)).await?;
```

### Confirmed Acknowledgement

`double_ack` and `double_ack_with` request confirmation from the server. The method creates a temporary inbox subscription, publishes the acknowledgement with that inbox as the reply subject, and waits for a response using the context timeout.

The operation can fail when:

- The delivery has no reply subject.
- The acknowledgement publish fails.
- The confirmation timeout expires.
- The temporary subscription is dropped before a response arrives.

Confirmed acknowledgement is intended for workflows that need stronger evidence that the server received the acknowledgement. It is not a replacement for idempotent application processing.

```mermaid
flowchart TD
    Start["Start Confirmed Acknowledgement"] --> HasReply{{"Has Reply Subject?"}}
    HasReply -->|"No"| NoReply["Return Missing Reply Error"]
    HasReply -->|"Yes"| Inbox["Create Temporary Inbox"]
    Inbox --> Subscribe["Subscribe To Inbox"]
    Subscribe --> Publish["Publish Ack With Reply"]
    Publish --> Wait["Wait With Context Timeout"]
    Wait --> Response{{"Confirmation Received?"}}
    Response -->|"Yes"| Success["Return Success"]
    Response -->|"No"| Failure["Return Timeout Or Subscription Error"]
```

### Detaching Processing From Acknowledgement

`Message::split` moves the core message out of the wrapper and returns it together with an `Acker`:

```rust
use async_nats::jetstream::Message;

let (message, acker) = received_message.map(Message::split)?;
let transformed = transform(message);
store(transformed).await?;
acker.ack().await?;
```

The detached `Acker` preserves the context and reply subject, so acknowledgement can happen after the original message has been transformed or released.

## Ack Subject Parsing

`Message::info` parses the message reply subject when it uses the JetStream acknowledgement prefix. The parser recognizes subjects beginning with `$JS.ACK.` and supports two layouts:

- The legacy layout containing stream, consumer, delivery, sequence, timestamp, and pending fields.
- The newer layout containing domain and account-hash fields before the stream and consumer fields, with an optional trailing token.

Parsing is deliberately allocation-conscious. It splits the subject into borrowed slices and converts only numeric fields and the publication timestamp. A malformed prefix, unsupported token count, or invalid numeric or timestamp field produces an error.

```mermaid
flowchart LR
    Reply["Reply Subject"] --> Prefix["Validate $JS.ACK Prefix"]
    Prefix --> Tokens["Split Subject Tokens"]
    Tokens --> Legacy{{"Legacy Token Layout?"}}
    Legacy -->|"Yes"| LegacyInfo["Parse Stream And Consumer Metadata"]
    Legacy -->|"No"| Modern{{"Modern Token Layout?"}}
    Modern -->|"Yes"| ModernInfo["Parse Domain, Account Hash, And Metadata"]
    Modern -->|"No"| ParseError["Return Parse Error"]
    LegacyInfo --> Info["Borrowed Info"]
    ModernInfo --> Info
```

The parser accepts an underscore domain marker as an absent domain. It preserves the account hash and optional trailing token as opaque values because the client does not interpret them.

## Publishing Flow

`PublishMessage` separates message construction from publication. The builder stores the payload and optional headers, while `outbound_message` supplies the subject and returns a value accepted by the JetStream publisher.

```mermaid
sequenceDiagram
    participant App as Application
    participant Builder as PublishMessage
    participant Publisher as JetStream Publisher
    participant Server as JetStream Server
    App->>Builder: Build payload and headers
    App->>Builder: Add message ID or expected state
    Builder-->>App: Create OutboundMessage
    App->>Publisher: Publish outbound message
    Publisher->>Server: Send subject, headers, and payload
    Server-->>Publisher: Return publish acknowledgement
    Publisher-->>App: Return publish result
```

The expected-state headers enable conditional publication. For example, an application can require a particular last stream sequence or message ID before accepting a write. The server evaluates these headers and rejects a publish when the expected state does not match.

## Data Model Relationships

```mermaid
classDiagram
    class Message {
        +crate::Message message
        +Context context
        +ack()
        +ack_with(AckKind)
        +double_ack()
        +double_ack_with(AckKind)
        +info()
        +split()
    }
    class Acker {
        +Context context
        +Option~Subject~ reply
        +ack()
        +ack_with(AckKind)
        +double_ack()
        +double_ack_with(AckKind)
    }
    class PublishMessage {
        +Bytes payload
        +Option~HeaderMap~ headers
        +payload(Bytes)
        +headers(HeaderMap)
        +header(name, value)
        +outbound_message(subject)
    }
    class OutboundMessage {
        +Subject subject
        +Bytes payload
        +Option~HeaderMap~ headers
    }
    class StreamMessage {
        +Subject subject
        +u64 sequence
        +HeaderMap headers
        +Bytes payload
        +DateTime time
    }
    class AckKind {
        Ack
        Nak
        Progress
        Next
        Term
    }
    Message --> Acker : split produces
    Message --> AckKind : accepts
    Acker --> AckKind : accepts
    PublishMessage --> OutboundMessage : builds
```

## Error Handling And Edge Cases

- **No reply subject**: acknowledgement methods return an error because there is no server destination for the command.
- **Confirmation timeout**: double acknowledgement uses the JetStream context timeout and reports a timeout if no confirmation arrives.
- **Missing stream headers**: direct conversion to `StreamMessage` fails if sequence, timestamp, or subject headers are absent.
- **Malformed metadata**: invalid sequence numbers or timestamps produce a parse error.
- **Invalid acknowledgement subject**: `info` rejects subjects without the expected prefix or supported token layout.
- **Header safety**: string header values replace carriage returns and line feeds with spaces.
- **Feature-gated TTL**: the `ttl` builder method is available only when the `server_2_11` feature is enabled.
- **Redelivery risk**: failing to acknowledge under an explicit acknowledgement policy can cause redelivery and prevent consumer progress.

## Usage Guidance

Choose the API according to the processing lifecycle:

| Requirement | Recommended API |
| --- | --- |
| Process and acknowledge a normal consumer delivery | `Message::ack` |
| Send a negative, progress, next, or termination command | `Message::ack_with` |
| Confirm the server received the acknowledgement | `Message::double_ack` or `Message::double_ack_with` |
| Drop or transform message contents before acknowledging | `Message::split` and `Acker` |
| Inspect stream and consumer delivery metadata | `Message::info` |
| Read a message directly from a stream | `StreamMessage::try_from` |
| Build a publish with headers and conditional state | `PublishMessage` |

Applications should make message processing idempotent, especially when using negative acknowledgements or when a consumer can redeliver after a timeout. Confirmed acknowledgement improves acknowledgement delivery confidence but does not make a non-idempotent handler transactional with downstream systems.

## Related Runtime Components

This module works with the surrounding `async_nats` JetStream components as follows:

- **JetStream context** supplies the client, acknowledgement timeout, stream operations, and publisher integration.
- **JetStream consumers** create deliveries and determine acknowledgement policy and redelivery behavior.
- **JetStream streams** persist messages and evaluate expected-state and deduplication headers.
- **Core NATS messages** provide the subject, payload, headers, reply subject, and low-level publish operations.
- **NATS headers and subjects** provide typed header values and subject conversion used by the builders and parser.

These components are supplied by the NATS Rust Client dependency rather than implemented in the OpenFrame OSS Frontend repository.

## Source And Ownership

The implementation documented here is the `message.rs` module in the NATS Rust Client repository. It is licensed under the Apache License 2.0 and is consumed by this repository as part of the `async_nats` Cargo dependency.

- [Jetstream Message source](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/jetstream/message.rs)
- [NATS Rust Client repository](https://github.com/flamingo-stack/nats.rs)

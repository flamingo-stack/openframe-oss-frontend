# Jetstream Message

The Jetstream Message module is the message-modeling and delivery-control layer of the Rust `async_nats` JetStream client. It wraps a core NATS message with JetStream context, exposes publish builders, converts direct stream reads into structured records, and provides acknowledgement operations for consumer deliveries.

The implementation is supplied by the NATS Rust Client artifact and is used at runtime by the OpenFrame desktop application through its Rust integration. The source of truth for this module is [`async-nats/src/jetstream/message.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/message.rs).

## Purpose and Responsibilities

Jetstream Message concentrates several related responsibilities around one message boundary:

- Represent inbound consumer deliveries with their underlying NATS message and JetStream context.
- Acknowledge deliveries using standard JetStream acknowledgement commands.
- Optionally wait for an acknowledgement confirmation when delivery certainty is important.
- Separate message ownership from acknowledgement capability through `Message::split` and `Acker`.
- Parse JetStream acknowledgement reply subjects into stream, consumer, sequence, delivery, and pending information.
- Build outbound publish messages with payloads, headers, deduplication identifiers, optimistic-concurrency expectations, and optional time-to-live.
- Convert direct stream responses into `StreamMessage` values with validated sequence, timestamp, subject, headers, and payload fields.

The module does not create streams or consumers. Those lifecycle concerns belong to the surrounding JetStream context, stream, and consumer modules. The module consumes their context and delivery data and supplies the message-level operations those modules need.

## Position in the JetStream Stack

The module sits between core NATS transport primitives and higher-level JetStream stream and consumer APIs.

```mermaid
flowchart TD
    Client["Core NATS Client"] --> Context["JetStream Context"]
    Context --> Streams["Streams and Consumers"]
    Streams --> Message["Jetstream Message"]
    Message --> Publish["PublishMessage and OutboundMessage"]
    Message --> Delivery["Message and StreamMessage"]
    Delivery --> Ack["Acker and Acknowledgements"]
    Ack --> Client
    Message --> Headers["NATS Headers and Subjects"]
    Headers --> Client
```

The module depends on the following capabilities from the surrounding client:

| Dependency | Role in Jetstream Message |
| --- | --- |
| Core NATS `Message` | Stores the subject, reply subject, headers, and payload received from the server. |
| NATS `Client` | Publishes acknowledgement frames, creates inboxes, subscribes to confirmation subjects, and publishes outbound messages. |
| JetStream `Context` | Carries the client and acknowledgement timeout used by wrapped messages and ackers. |
| Header and subject utilities | Provide typed header maps, header conversion, subject conversion, and standard JetStream header names. |
| Consumer APIs | Produce deliveries and determine when acknowledgements are required. |
| Stream APIs | Produce direct stream messages that can be converted to `StreamMessage`. |

## Core Data Model

### `Message`

`Message` is the primary inbound delivery type. It contains:

- `message`: the underlying core NATS message, including its payload, headers, subject, and optional reply subject.
- `context`: the JetStream context required for acknowledgement and confirmation operations.

It dereferences to the core NATS message, so consumers can access ordinary NATS message fields without manually extracting the wrapped value. It can also be converted back into a core NATS message when JetStream-specific behavior is no longer required.

A JetStream delivery is identified operationally by its reply subject. If no reply subject exists, acknowledgement methods fail because the message is not addressable as a JetStream delivery.

### `StreamMessage`

`StreamMessage` models a message obtained directly from a stream rather than through a consumer. Its fields are:

| Field | Meaning |
| --- | --- |
| `subject` | Subject recorded in the JetStream subject header. |
| `sequence` | Stream sequence parsed from the JetStream sequence header. |
| `headers` | Complete header map received with the message. |
| `payload` | Message body as `Bytes`. |
| `time` | Publication timestamp parsed from the JetStream timestamp header. |

Conversion from a core NATS message is fallible. Missing required headers produce `StreamMessageErrorKind::MissingHeader`; malformed sequence or timestamp values produce `StreamMessageErrorKind::ParseError`.

### `Acker`

`Acker` is a lightweight acknowledgement handle. It owns the JetStream context and the original reply subject but does not retain the message payload or other message fields. This makes it suitable when application code transforms or drops a delivery before acknowledging it.

`Acker` supports the same acknowledgement families as `Message`:

- `ack`
- `ack_with`
- `double_ack`
- `double_ack_with`

### `Info`

`Info` is a borrowed view of metadata encoded in a JetStream acknowledgement reply subject. It exposes:

- Optional JetStream domain and account hash values from the newer acknowledgement format.
- Stream and consumer names.
- Delivery attempt count.
- Stream and consumer sequence numbers.
- Server-known pending count.
- Original publication time.
- An optional trailing token retained from the newer format.

`Message::info` parses the underlying reply subject and returns this view without allocating the token strings.

### `PublishMessage` and `OutboundMessage`

`PublishMessage` is a builder for customized JetStream publishes. It accumulates a payload and optional headers, then produces an `OutboundMessage` for a target subject.

`OutboundMessage` contains only publishable data:

- Target `Subject`.
- `Bytes` payload.
- Optional `HeaderMap`.

It intentionally does not contain inbound status or description fields. A conversion makes it compatible with the core NATS outbound message type and leaves the reply subject unset.

## Acknowledgement Model

JetStream acknowledgements are sent to the delivery's reply subject. The module maps `AckKind` variants to the wire payload expected by the server:

| `AckKind` | Wire payload | Semantics |
| --- | --- | --- |
| `Ack` | `+ACK` | The delivery was processed successfully. |
| `Nak(None)` | `-NAK` | Reject the delivery and allow it to be retried. |
| `Nak(Some(duration))` | `-NAK {"delay":...}` | Reject the delivery and request a delay expressed in nanoseconds. |
| `Progress` | `+WPI` | Extend the acknowledgement wait period while work continues. |
| `Next` | `+NXT` | Acknowledge and request the next pull-mode delivery. |
| `Term` | `+TERM` | Stop redelivery without marking the delivery as successfully processed. |

The acknowledgement policy configured on the consumer determines whether an application must acknowledge a delivery. With explicit or all-message acknowledgement policies, failing to acknowledge prevents the consumer from advancing and can cause redelivery.

### Standard Acknowledgement

`Message::ack` and `Acker::ack` publish an empty payload to the reply subject. The operation completes when the client successfully publishes the acknowledgement; it does not wait for a server confirmation.

### Custom Acknowledgement

`ack_with` accepts an `AckKind`, allowing applications to reject, extend, terminate, or advance a delivery according to processing state.

### Confirmed Acknowledgement

`double_ack` and `double_ack_with` provide a confirmation path:

1. Create a unique inbox subject.
2. Subscribe to that inbox.
3. Publish the acknowledgement to the delivery reply subject with the inbox as its reply subject.
4. Wait for the server response using the JetStream context timeout.
5. Return success when a response arrives.

A timeout produces a timed-out error. A dropped subscription produces a subscription error. The confirmed operation establishes that the server received the acknowledgement response, but application-level exactly-once processing still depends on idempotent processing and the consumer's delivery policy.

```mermaid
sequenceDiagram
    participant App as Application
    participant Msg as Jetstream Message
    participant Client as NATS Client
    participant Server as JetStream Server
    App->>Msg: ack_with(AckKind)
    Msg->>Client: publish to delivery reply subject
    Client->>Server: acknowledgement payload
    Server-->>Client: acknowledgement accepted
    Client-->>App: publish result
    App->>Msg: double_ack_with(AckKind)
    Msg->>Client: create inbox and subscribe
    Msg->>Client: publish acknowledgement with inbox reply
    Client->>Server: acknowledgement request
    Server-->>Client: confirmation on inbox
    Client-->>App: confirmed result or timeout
```

## Ownership and Deferred Acknowledgement

`Message::split` takes ownership of a wrapped message and returns a pair containing:

1. The underlying core NATS message.
2. An `Acker` retaining only the context and reply subject needed for later acknowledgement.

The implementation removes the reply subject from the original message before returning it. This avoids retaining the full JetStream wrapper while preserving acknowledgement capability. It is useful for pipelines that deserialize or transform the payload, queue work, or hand the message to another component before acknowledging it.

```rust
use async_nats::jetstream::Message;

async fn process_delivery(message: Message) -> Result<(), async_nats::Error> {
    let (raw_message, acker) = message.split();
    let payload = raw_message.payload.clone();

    process_payload(payload).await?;
    acker.ack().await?;
    Ok(())
}

async fn process_payload(payload: bytes::Bytes) -> Result<(), async_nats::Error> {
    let _ = payload;
    Ok(())
}
```

The deferred acknowledgement handle is still subject to the original delivery's acknowledgement deadline and consumer policy. Holding an `Acker` does not pause redelivery timers.

## Publishing with `PublishMessage`

The builder starts with `PublishMessage::build`, then accepts a payload, a complete header map, or individual headers. Individual header values pass through the header utilities, which sanitize line breaks when inserting string values.

```rust
use async_nats::jetstream::message::PublishMessage;
use bytes::Bytes;

let outbound = PublishMessage::build()
    .payload(Bytes::from_static(b"event payload"))
    .message_id("event-123")
    .expected_stream("events")
    .expected_last_sequence(41)
    .outbound_message("events.created");
```

### Publish Header Helpers

| Builder method | Header purpose |
| --- | --- |
| `payload` | Sets the message body. |
| `headers` | Replaces the optional header map with a supplied map. |
| `header` | Inserts or replaces one header. |
| `message_id` | Sets `Nats-Msg-Id` for stream deduplication. |
| `expected_last_message_id` | Requires the previous stream message to have a specified message ID. |
| `expected_last_sequence` | Requires a specified previous stream sequence. |
| `expected_last_subject_sequence` | Requires a specified previous sequence for the target subject. |
| `expected_stream` | Requires publication into a specified stream. |
| `ttl` | Sets `Nats-TTL` when the `server_2_11` feature is enabled. |
| `outbound_message` | Binds the built content to a subject. |

The expected-state helpers implement optimistic concurrency checks. If the server's current state does not match the supplied expectation, the publish is rejected rather than silently appending an unexpected event. Message IDs support the stream's deduplication window.

```mermaid
flowchart TD
    Start["Build PublishMessage"] --> Payload["Set payload"]
    Payload --> Headers["Add headers and expectations"]
    Headers --> Subject["Bind target subject"]
    Subject --> Outbound["Create OutboundMessage"]
    Outbound --> Publish["JetStream Publisher sends message"]
    Publish --> Accepted{{"Server state matches?"}}
    Accepted -->|"Yes"| Ack["Publish acknowledgement"]
    Accepted -->|"No"| Reject["Publish error"]
```

## Direct Stream Message Conversion

`StreamMessage::try_from` expects a core NATS message containing the headers emitted by a direct stream read. It validates and extracts the following values:

- `Nats-Sequence` must parse as an unsigned 64-bit integer.
- `Nats-Time-Stamp` must parse as an RFC 3339 timestamp.
- `Nats-Subject` must be present and convertible to a subject.

The original header map and payload are retained. Conversion does not silently default missing metadata, which protects consumers from treating incomplete direct-read responses as valid stream records.

```mermaid
flowchart TD
    Raw["Core NATS Message"] --> HeaderCheck{{"Required headers present?"}}
    HeaderCheck -->|"No"| Missing["MissingHeader error"]
    HeaderCheck -->|"Yes"| Sequence["Parse stream sequence"]
    Sequence --> SequenceCheck{{"Sequence valid?"}}
    SequenceCheck -->|"No"| ParseError["ParseError"]
    SequenceCheck -->|"Yes"| Timestamp["Parse RFC 3339 timestamp"]
    Timestamp --> TimestampCheck{{"Timestamp valid?"}}
    TimestampCheck -->|"No"| ParseError
    TimestampCheck -->|"Yes"| Structured["Create StreamMessage"]
```

## Reply Subject Metadata

`Message::info` recognizes JetStream acknowledgement subjects beginning with `$JS.ACK.`. The parser supports both the older and newer server formats:

- The older format contains the stream, consumer, delivery count, stream sequence, consumer sequence, publication timestamp, and pending count.
- The newer format additionally carries a domain, account hash, and optional trailing token.

The parser is deliberately allocation-averse. It splits the reply subject into borrowed tokens, parses numeric fields, converts the publication timestamp from nanoseconds, and ignores tokens beyond the fields understood by this client. It rejects an incorrect prefix, unsupported token counts, missing tokens, and malformed numeric or timestamp fields.

```text
$JS.ACK.<stream>.<consumer>.<delivered>.<stream-sequence>.<consumer-sequence>.<published-nanos>.<pending>
$JS.ACK.<domain>.<account-hash>.<stream>.<consumer>.<delivered>.<stream-sequence>.<consumer-sequence>.<published-nanos>.<pending>.<token>
```

The domain is represented as `None` when the newer format uses `_`, and the older format leaves both domain and account hash absent. The parser preserves a single trailing token when present and ignores later extension tokens for forward compatibility.

## Error and Failure Behavior

The module exposes failures at the point where message assumptions are violated:

| Situation | Result |
| --- | --- |
| A wrapped message has no reply subject | Acknowledgement and metadata operations return an error indicating it is not a JetStream message. |
| Confirmed acknowledgement exceeds the context timeout | A timed-out error is returned. |
| Confirmation subscription ends before a response | A subscription-dropped error is returned. |
| Direct stream response lacks a required header | `StreamMessageErrorKind::MissingHeader`. |
| Direct stream sequence or timestamp cannot be parsed | `StreamMessageErrorKind::ParseError`. |
| Reply subject has the wrong prefix or token count | Metadata parsing returns an error. |
| Reply subject contains malformed numeric or timestamp fields | Metadata parsing returns the underlying parse error. |

Applications should treat acknowledgement errors as delivery-state uncertainty. Retrying processing or acknowledgement should be designed around the consumer's redelivery and idempotency requirements.

## Typical Consumer Flow

A normal pull-consumer flow combines the consumer module's fetch stream with this module's acknowledgement operations:

```rust
use async_nats::jetstream::consumer::PullConsumer;
use futures_util::StreamExt;

async fn consume(consumer: PullConsumer) -> Result<(), async_nats::Error> {
    let mut messages = consumer.fetch().max_messages(100).messages().await?;

    while let Some(result) = messages.next().await {
        let message = result?;
        handle(message.payload.clone()).await?;
        message.ack().await?;
    }

    Ok(())
}

async fn handle(payload: bytes::Bytes) -> Result<(), async_nats::Error> {
    let _ = payload;
    Ok(())
}
```

For long-running work, call `ack_with(AckKind::Progress)` before the acknowledgement wait period expires. For a failed delivery, select `Nak` when retry is appropriate or `Term` when redelivery must stop without claiming success. For pull consumers, `Next` can acknowledge the current delivery and request another one through the same delivery path.

## Operational Guidance

- Acknowledge only after the application has completed the work represented by the delivery.
- Use `double_ack` when the application needs confirmation that the server received the acknowledgement, while recognizing that this is not a substitute for idempotent processing.
- Keep the acknowledgement timeout aligned with expected network and server latency.
- Use `Message::split` when message payload processing should not retain the full JetStream wrapper.
- Use message IDs for deduplication when publishers may retry the same logical event.
- Use expected sequence and stream headers when publication must enforce ordering or ownership assumptions.
- Treat direct stream headers as required protocol metadata rather than optional convenience fields.
- Avoid logging payloads or headers indiscriminately when messages may contain tenant, ticket, credential, or other sensitive data.

## Component Inventory

| Component | Category | Role |
| --- | --- | --- |
| `AckKind` | Enum | Encodes acknowledgement commands and optional negative-ack delay. |
| `Acker` | Struct | Retains only acknowledgement state after a message is split. |
| `Info` | Struct | Borrows metadata parsed from a JetStream acknowledgement subject. |
| `Message` | Struct | Wraps a core NATS message with JetStream context. |
| `OutboundMessage` | Struct | Represents subject, payload, and headers for a JetStream publish. |
| `PublishMessage` | Builder | Builds customized outbound messages and protocol headers. |
| `StreamMessage` | Struct | Represents a validated direct stream response. |
| `ack`, `ack_with` | Async methods | Send immediate acknowledgement commands. |
| `double_ack`, `double_ack_with` | Async methods | Send acknowledgement commands and wait for confirmation. |
| `build`, `payload`, `headers`, `header` | Builder methods | Construct publish content. |
| `message_id`, `expected_*`, `ttl` | Builder methods | Add deduplication, concurrency, stream, and lifetime constraints. |
| `info` | Message method | Parse delivery metadata from the reply subject. |
| `new`, `outbound_message` | Constructors | Create ackers or convert a publish builder into a subject-bound message. |
| `split` | Message method | Separate the core message from its deferred acknowledgement handle. |

## Source and Version Context

Jetstream Message is implemented by the `async_nats` artifact from the Flamingo Stack NATS Rust Client repository. The OpenFrame OSS Frontend ecosystem pins `async_nats` version `0.53.1`. The detailed implementation, feature gates, tests, and protocol comments are available in the [Jetstream Message source file](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/jetstream/message.rs).

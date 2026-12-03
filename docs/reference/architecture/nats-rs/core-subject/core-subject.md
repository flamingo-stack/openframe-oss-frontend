# Core Subject

## Overview

The Core Subject module provides the immutable subject value used by the `async_nats` client. It stores subject data as `bytes::Bytes`, guarantees valid UTF-8 for safe string access, and exposes constructors and conversions for static strings, owned strings, byte buffers, serialization, and deserialization.

The module is supplied by the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/subject.rs) artifact and is run by the desktop application in this repository. Its responsibilities are deliberately narrow: represent a NATS subject efficiently, validate subject syntax when requested, and make subjects interoperable with the rest of the client API.

## Module Role

A NATS subject is a dot-separated routing name used by publishers and subscribers. Core Subject sits at the boundary between application values and NATS operations:

- Application code supplies strings or byte buffers.
- Core Subject establishes the UTF-8 invariant.
- Optional validation checks NATS subject formatting rules.
- NATS client operations consume the value through string-like and subject conversion traits.

```mermaid
flowchart LR
    App["Desktop Application"] --> Convert["Subject Constructors And Conversions"]
    Convert --> Subject["Core Subject"]
    Subject --> Validate["NATS Subject Validation"]
    Subject --> Client["Async NATS Client Operations"]
    Subject --> Serde["Serde Serialization"]
    Client --> Server["NATS Server"]
```

## Architecture

Core Subject has three conceptual layers:

1. **Storage layer** — `Subject` owns a `Bytes` buffer. Cloning the value is cheap because `Bytes` can share its underlying storage.
2. **Invariant layer** — safe constructors ensure UTF-8 validity; `validated` and `from_static_validated` enforce NATS subject syntax.
3. **Integration layer** — `Deref<Target = str>`, `AsRef<str>`, `Display`, `ToSubject`, `Serialize`, and `Deserialize` let the value participate in string-oriented and client-oriented APIs.

```mermaid
flowchart TD
    Input["String, Static String, Or Bytes"] --> Utf8["UTF-8 Boundary"]
    Utf8 --> Storage["Subject Stores Bytes"]
    Storage --> StringView["String View Through Deref And AsRef"]
    Storage --> Syntax["Optional NATS Syntax Validation"]
    StringView --> Display["Display And String Conversion"]
    StringView --> Wire["Serde Wire Representation"]
    Storage --> ClientTypes["NATS Client Subject Parameters"]
```

## Core Types And Traits

### Subject

`Subject` is an immutable, cloneable value type with ordering and equality support. Its internal `Bytes` value is private, so callers cannot mutate the buffer or bypass the normal construction paths except through the explicitly unsafe constructor.

The type implements or exposes the following integration points:

| Interface | Purpose |
| --- | --- |
| `Deref<Target = str>` | Treats a subject as a string slice after the UTF-8 invariant has been established. |
| `AsRef<str>` | Provides generic borrowing for APIs accepting string references. |
| `Display` | Formats the subject using its textual representation. |
| `Clone`, `Eq`, `Ord` | Supports copying, comparison, sorting, and use in ordered collections. |
| `Serialize` | Encodes the subject as a serialized string. |
| `Deserialize` | Reads a serialized string and constructs a `Subject`. |

### Subject Error

`SubjectError` reports syntax validation failures. The current error variant, `InvalidFormat`, covers an empty subject, leading or trailing dots, adjacent dots, and whitespace. UTF-8 decoding failures are represented separately as `Utf8Error` by byte-oriented constructors.

### ToSubject

`ToSubject` provides a common conversion method for values that can become a `Subject`. Implementations are provided for:

- Existing `Subject` values, which are cloned.
- `'static` string references, which use the static constructor.
- `String` references, which copy the string contents into a subject.

This trait allows client-facing APIs to accept several subject-shaped inputs without duplicating conversion logic.

## Construction And Validation

### Safe Construction Paths

- `from_static` creates a subject from a compile-time-known string without a runtime UTF-8 check because Rust guarantees that a string literal is valid UTF-8.
- `from_utf8` converts a byte-oriented value after checking its contents with UTF-8 decoding.
- `From<&str>` and `From<String>` create subjects from values that Rust already guarantees are valid UTF-8.
- `TryFrom<Bytes>` provides the byte-buffer equivalent of `from_utf8`.

These constructors establish the invariant required by `Deref`, `as_str`, and `into_string`: the stored bytes can be safely viewed as text.

### Syntax Validation

UTF-8 validity and NATS syntax validity are separate concerns. A string can be valid UTF-8 but still be an invalid NATS subject. The module therefore exposes two validation styles:

- `is_valid` checks an existing `Subject` and returns a Boolean.
- `validated` checks an input string and returns either a `Subject` or `SubjectError`.
- `from_static_validated` performs the same syntax checks at compile time for a static string and panics during compilation when the literal is invalid.

A valid subject must:

- Contain at least one character.
- Not begin with a dot.
- Not end with a dot.
- Not contain consecutive dots.
- Not contain spaces, tabs, carriage returns, or line feeds.

```mermaid
flowchart TD
    Candidate["Candidate Text Or Bytes"] --> Encoding["Is The Input Valid UTF-8?"]
    Encoding -->|"No"| Utf8Error["Return Utf8Error"]
    Encoding -->|"Yes"| SubjectValue["Create Subject"]
    SubjectValue --> SyntaxCheck["Check NATS Subject Rules"]
    SyntaxCheck -->|"Valid"| Accepted["Use Subject"]
    SyntaxCheck -->|"Invalid"| FormatError["Return SubjectError Or Compile-Time Panic"]
```

## API Reference

### `from_bytes_unchecked`

Creates a `Subject` directly from `Bytes` without checking UTF-8. This function is `unsafe` because all later string operations rely on the stored bytes being valid UTF-8. Callers must prove that the bytes are valid before using it.

Use safe constructors by default. This escape hatch is appropriate only when validity is guaranteed by an external invariant and avoiding a duplicate check is important.

### `from_static`

Creates a subject from a `'static` string. It is a `const` function and does not validate NATS syntax. Use `from_static_validated` when the literal must also conform to NATS subject rules.

### `from_utf8`

Consumes any value convertible to `Bytes`, validates UTF-8, and returns either a subject or `Utf8Error`. It is the primary checked entry point for network or binary data.

### `as_str` And `into_string`

`as_str` borrows the complete subject without allocation. `into_string` consumes the subject and returns an owned `String`; depending on how the subject was created, this may reuse or allocate storage.

### `is_valid`

Returns whether the subject follows the module's NATS syntax rules. It is useful when validation is conditional or when the caller needs a Boolean result rather than an error value.

### `validated`

Validates an input implementing `AsRef<str>` and returns a subject only when the syntax is acceptable. This is the preferred fallible constructor for runtime subject names.

### `from_static_validated`

Validates a static string in a `const` context. Invalid literals fail compilation with a targeted panic message, moving configuration mistakes from runtime to build time.

### Serialization

Serialization emits the textual subject as a string. Deserialization reads a string and converts it into a `Subject`; because deserialization uses the `String` conversion path, the resulting value is UTF-8 safe. Syntax validation is not automatically applied during deserialization, so callers that require NATS syntax should call `validated` after deserialization or validate at the boundary where the value enters the system.

## Data And Ownership Semantics

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Constructor as "Subject Constructor"
    participant Subject as "Subject"
    participant Nats as "NATS Client"
    Caller->>Constructor: "Provide string or bytes"
    Constructor->>Constructor: "Check UTF-8 when needed"
    Constructor->>Subject: "Store immutable Bytes"
    Caller->>Subject: "Request string view"
    Subject-->>Caller: "Borrowed str"
    Caller->>Nats: "Pass subject to publish or subscribe"
    Nats->>Subject: "Read subject text"
```

Important ownership properties:

- `Subject` owns its representation and does not expose mutable access.
- `Clone` is inexpensive because the underlying `Bytes` storage can be shared.
- `From<&str>` copies the borrowed string into owned storage.
- `From<String>` transfers the string's bytes into `Bytes`.
- `from_utf8` and `TryFrom<Bytes>` retain the checked byte buffer after validation.
- `into_string` consumes the subject, preventing subsequent use of the original value.

## Integration With The NATS Client

The module is a foundational value layer for the `async_nats` client supplied by [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). Publish, request, subscription, and service APIs can use the subject value through string borrowing or the `ToSubject` conversion abstraction.

```mermaid
flowchart LR
    Publish["Publish API"] --> ToSubject["ToSubject Conversion"]
    Request["Request API"] --> ToSubject
    Subscribe["Subscribe API"] --> ToSubject
    Service["Service API"] --> ToSubject
    ToSubject --> Subject["Subject"]
    Subject --> SubjectText["Validated Or Unvalidated Subject Text"]
    SubjectText --> Routing["NATS Routing"]
```

The module itself does not open connections, publish messages, subscribe to subjects, or manage reconnects. Those behaviors belong to the surrounding NATS client components. Core Subject only supplies the safe, reusable subject representation that those components consume.

## Failure Modes And Safety

### Invalid UTF-8

Byte-based safe constructors return `Utf8Error` when the input is not valid UTF-8. Callers should surface this error or reject the input rather than use the unsafe constructor.

### Invalid Subject Syntax

`validated` returns `SubjectError::InvalidFormat` for syntactically invalid subject text. The error intentionally identifies the validation class rather than a byte offset or individual rule.

### Unsafe Construction

`from_bytes_unchecked` can create a value that violates the type's UTF-8 invariant. If invalid bytes enter the value, calls such as `as_str`, formatting, serialization, and `into_string` can no longer be considered safe. The function should therefore be isolated behind a narrowly documented proof of validity.

### Deserialization Boundary

Deserialization guarantees a valid Rust `String`, but it does not enforce the NATS subject grammar. Systems accepting subjects from untrusted or configurable serialized data should apply `validated` before passing the value to routing operations.

## Recommended Usage Patterns

### Runtime Subject Names

Use `validated` for subject names assembled from configuration, user input, or external messages. Handle `SubjectError` at the boundary so invalid names do not reach client operations.

### Static Subject Names

Use `from_static_validated` for fixed subjects known at compile time. This makes invalid literals build failures instead of runtime failures.

### Binary Input

Use `from_utf8` or `TryFrom<Bytes>` when subject data arrives as bytes. These APIs make the encoding boundary explicit and preserve the decoding error.

### Generic Client APIs

Use `ToSubject` when an API should accept an existing subject, a static string, or an owned string without requiring callers to construct the value manually.

## Testing Considerations

Tests for consumers of Core Subject should cover both layers of validity:

1. Valid UTF-8 with valid NATS syntax.
2. Valid UTF-8 with invalid syntax, such as an empty value or whitespace.
3. Invalid UTF-8 supplied through byte-oriented constructors.
4. Conversion behavior for `Subject`, static strings, and `String` values.
5. String borrowing, display formatting, ordering, and serialization.
6. Compile-time rejection of invalid literals passed to `from_static_validated`.

A useful test boundary is to verify that a value accepted by `validated` can be passed through the relevant NATS client operation without an additional representation conversion.

## Operational Boundaries

Core Subject has no configuration, environment variables, network connections, caches, background tasks, or persistent storage. Its operational impact comes from the values it enables other NATS components to route. Changes to subject validation or conversion behavior can therefore affect publishing, subscribing, request/reply, JetStream, and service APIs indirectly.

When modifying the module, preserve these compatibility expectations:

- Safe constructors must continue to guarantee UTF-8.
- String views must remain valid for the entire lifetime of the subject.
- Validation must reject malformed dot-separated names consistently.
- Serialization must remain string-based for wire compatibility.
- Conversion traits should continue to support ergonomic client API calls.

## Source And Ownership

The implementation documented here is maintained in the `nats.rs` repository and consumed as the `async_nats` library by this repository's desktop application. See the verified source file for the authoritative implementation:

- [Core Subject source in NATS Rust Client](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/subject.rs)

# Subject Utils

Subject Utils provides the NATS subject value type used by the asynchronous NATS client consumed by OpenFrame desktop applications. It wraps UTF-8 bytes in an immutable `Subject`, exposes safe and explicit construction paths, validates NATS subject syntax when requested, and integrates with Rust formatting, conversion, serialization, and deserialization APIs.

The implementation comes from the `async_nats` artifact in the NATS Rust Client repository. See the [Subject Utils source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/subject.rs) for the authoritative implementation.

## Purpose and Scope

NATS subjects are dot-delimited strings used to address published messages and subscriptions. Subject Utils separates two related concerns:

1. **UTF-8 safety:** A `Subject` must contain valid UTF-8 so it can safely dereference to `str` and serialize as text.
2. **NATS subject validation:** A subject can be checked against the module's syntactic rules, including non-empty content, no leading or trailing dot, no consecutive dots, and no whitespace.

This distinction is important. `Subject::from`, `Subject::from_static`, and `Subject::from_utf8` establish or check UTF-8 validity, but ordinary conversion from `&str` or `String` does not automatically enforce NATS subject syntax. Use `Subject::validated` or `Subject::from_static_validated` when syntax validation is required.

## Architecture Overview

Subject Utils is a small value-object layer built around immutable byte storage. The surrounding NATS client uses the resulting subject values as textual addresses for publishing, subscribing, request/reply, and JetStream operations.

```mermaid
flowchart TD
    Input["String, &str, Bytes, or static text"] --> Construction["Subject Construction"]
    Construction --> Utf8["UTF-8 Guarantee"]
    Utf8 --> Subject["Immutable Subject"]
    Subject --> Validation["Optional NATS Syntax Validation"]
    Subject --> Client["NATS Client Operations"]
    Subject --> Serde["Serde Serialization"]
    Subject --> Text["str and String Views"]
    Client --> Messaging["Publish, Subscribe, and Request Routing"]
```

### Storage Model

`Subject` stores its contents in `bytes::Bytes`:

- The value is owned and cheaply cloneable through `Bytes`'s reference-counted storage behavior.
- The type is immutable after construction.
- The type implements ordering and equality traits, allowing subjects to be compared or used in ordered collections.
- The implementation maintains a UTF-8 invariant for all safe constructors. `from_bytes_unchecked` is the sole escape hatch and transfers responsibility for that invariant to the caller.

## Core Types

### `Subject`

`Subject` is the primary immutable value type. It contains a byte buffer that is treated as UTF-8 and can be viewed as a string slice through `Deref`, `AsRef<str>`, or `as_str`.

The type derives `Clone`, `Debug`, `PartialEq`, `Eq`, `PartialOrd`, and `Ord`. It also implements `Display`, so it can be written directly into formatted output.

### `SubjectError`

`SubjectError` represents NATS subject syntax failures from `Subject::validated` and `Subject::from_static_validated`'s validation model. Its current variant is `InvalidFormat`, displayed as `invalid subject format`.

`SubjectError` implements `Debug`, `Clone`, `PartialEq`, `Eq`, `Display`, and `std::error::Error`.

### `ToSubject`

`ToSubject` is a conversion trait with one method:

```rust
fn to_subject(&self) -> Subject;
```

The module implements it for `Subject`, `&'static str`, and `String`. This offers a common conversion interface for APIs that accept subject-like values while preserving the module's normal UTF-8 construction behavior.

## Construction and Validation

The construction paths are intentionally explicit about their guarantees and costs.

| API | Input | Checks | Result | Typical Use |
|---|---|---|---|---|
| `from_bytes_unchecked` | `Bytes` | None | `Subject` | Performance-sensitive code that already proves UTF-8 validity |
| `from_static` | `&'static str` | Rust string validity only | `Subject` | Constant or static subject text |
| `from_utf8` | Any `Into<Bytes>` | UTF-8 validity | `Result<Subject, Utf8Error>` | External or binary input that should become text |
| `validated` | Any `AsRef<str>` | NATS syntax rules | `Result<Subject, SubjectError>` | Runtime subject validation |
| `from_static_validated` | `&'static str` | NATS syntax at compile time | `Subject` | Constants that must be valid NATS subjects |
| `From<&str>` | `&str` | Rust string validity only | `Subject` | Idiomatic conversion from borrowed text |
| `From<String>` | `String` | Rust string validity only | `Subject` | Consuming owned text |
| `TryFrom<Bytes>` | `Bytes` | UTF-8 validity | `Result<Subject, Utf8Error>` | Byte-oriented integrations |

### Unchecked Construction

`from_bytes_unchecked` is an `unsafe const fn`. It does not inspect the supplied bytes. Calling it with invalid UTF-8 makes later operations such as `Deref<Target = str>`, `as_str`, formatting, or serialization unsound because the implementation relies on the UTF-8 invariant.

Use it only when the caller can demonstrate that the bytes are valid UTF-8. For normal byte input, prefer `from_utf8` or `TryFrom<Bytes>`.

```rust
use async_nats::Subject;
use bytes::Bytes;

let bytes = Bytes::from_static(b"events.data");
let subject = unsafe { Subject::from_bytes_unchecked(bytes) };
assert_eq!(subject.as_str(), "events.data");
```

### Static Construction

`from_static` accepts a Rust string literal or another static string. Because `&str` is already guaranteed to be valid UTF-8, the constructor can be `const` and does not perform runtime UTF-8 decoding.

```rust
use async_nats::Subject;

const SUBJECT: Subject = Subject::from_static("events.data");
assert_eq!(SUBJECT.as_str(), "events.data");
```

`from_static` does not reject malformed NATS syntax. For a statically validated subject, use `from_static_validated` instead.

### Runtime UTF-8 Construction

`from_utf8` accepts any value convertible into `Bytes`, checks the complete byte sequence with `str::from_utf8`, and retains the bytes without another copy when the conversion already produced owned `Bytes`.

It returns `Utf8Error` for invalid byte sequences. This is a text-encoding error, not a NATS subject-format error.

```rust
use async_nats::Subject;

let subject = Subject::from_utf8(vec![101, 118, 101, 110, 116, 115]).unwrap();
assert_eq!(subject.as_ref(), "events");
```

### Runtime NATS Validation

`validated` checks the complete string using the crate-level `is_valid_subject` function. It returns `SubjectError::InvalidFormat` when the subject is empty, begins or ends with `.`, contains `..`, or contains one of the prohibited whitespace characters.

```rust
use async_nats::Subject;

assert!(Subject::validated("events.data").is_ok());
assert!(Subject::validated("").is_err());
assert!(Subject::validated(".events").is_err());
assert!(Subject::validated("events..data").is_err());
assert!(Subject::validated("events data").is_err());
```

### Compile-Time NATS Validation

`from_static_validated` performs the same syntax checks in a `const fn`. Invalid input triggers a compile-time panic, causing compilation to fail. This is useful for fixed subjects because invalid routing names cannot pass unnoticed into a released binary.

The checks are performed in this order:

1. Reject an empty string.
2. Reject a leading dot.
3. Reject a trailing dot.
4. Scan for spaces, tabs, carriage returns, and line feeds.
5. Reject adjacent dots.
6. Construct the subject from the validated static string.

```rust
use async_nats::Subject;

const EVENTS: Subject = Subject::from_static_validated("events.data");
assert_eq!(EVENTS.as_str(), "events.data");
```

## Subject Validation Rules

The module's documented NATS syntax rules are summarized below.

| Input Condition | Validity | Reason |
|---|---:|---|
| Empty string | Invalid | A subject must contain at least one character |
| Starts with `.` | Invalid | A token cannot be empty at the beginning |
| Ends with `.` | Invalid | A token cannot be empty at the end |
| Contains `..` | Invalid | Consecutive dots create an empty token |
| Contains space, tab, CR, or LF | Invalid | Whitespace is not accepted in a subject |
| Contains ordinary dot-separated text | Valid | For example, `events.data` |

`Subject::is_valid` exposes the same crate-level validation predicate for an already constructed value. It returns a Boolean rather than an error and does not alter the subject.

```mermaid
flowchart TD
    Candidate["Candidate Subject"] --> Empty{{"Empty?"}}
    Empty -->|"Yes"| Reject["Invalid"]
    Empty -->|"No"| Boundary{{"Leading or trailing dot?"}}
    Boundary -->|"Yes"| Reject
    Boundary -->|"No"| Whitespace{{"Contains whitespace?"}}
    Whitespace -->|"Yes"| Reject
    Whitespace -->|"No"| Consecutive{{"Contains consecutive dots?"}}
    Consecutive -->|"Yes"| Reject
    Consecutive -->|"No"| Accept["Valid NATS Subject"]
```

## Access and Conversion APIs

### String Views

- `as_str` returns the complete subject as `&str`.
- `AsRef<str>` provides generic borrowing for APIs that accept string references.
- `Deref<Target = str>` allows string methods and indexing patterns where Rust permits dereferencing.
- `Display` writes the subject text without additional quoting.
- `into_string` consumes the subject and returns an owned `String`.

`into_string` uses the established UTF-8 invariant and converts the underlying bytes directly. The documentation notes that conversion may allocate when the subject originated from borrowed data, while owned data can be transferred without an equivalent copy.

```rust
use async_nats::Subject;

let subject = Subject::from("events.data");
assert_eq!(subject.as_str(), "events.data");
assert_eq!(subject.to_string(), "events.data");
assert_eq!(subject.into_string(), "events.data".to_owned());
```

### Standard Conversions

The module provides:

- `From<&str> for Subject`, which copies the string bytes into `Bytes`.
- `From<String> for Subject`, which consumes the string's byte vector and stores it as `Bytes`.
- `TryFrom<Bytes> for Subject`, which validates UTF-8 and returns `Utf8Error` on failure.
- `AsRef<str> for Subject`, which borrows the text view.

None of the `From` implementations for `&str` and `String` perform NATS syntax validation. If a caller receives a dynamic routing name, it should call `validated` after conversion or construct through `validated` directly.

### `ToSubject` Conversions

`ToSubject` provides a uniform method for obtaining a `Subject`:

- A `Subject` is cloned.
- A static string uses `from_static`.
- A `String` is converted from its string slice.

Because the trait is implemented for `&'static str` rather than arbitrary `&str`, callers with non-static borrowed strings should use `Subject::from` or `Subject::validated` directly.

## Serialization and Deserialization

`Subject` implements Serde's `Serialize` and `Deserialize` traits:

- Serialization emits the subject as a string using `serialize_str`.
- Deserialization first reads a `String`, then converts it into `Subject`.

Deserialization guarantees UTF-8 because Serde constructs a Rust `String`. It does not invoke `Subject::validated`; therefore, deserialized text may be syntactically invalid as a NATS subject unless the consuming code validates it separately.

```mermaid
sequenceDiagram
    participant Caller
    participant Serde
    participant Subject
    participant Nats
    Caller->>Serde: Serialize Subject
    Serde->>Subject: Read as_str
    Subject-->>Serde: UTF-8 text
    Serde-->>Caller: String value
    Caller->>Serde: Deserialize String
    Serde->>Subject: Convert String into Subject
    Subject-->>Caller: UTF-8 Subject
    Caller->>Nats: Validate before routing when required
```

## Integration With NATS Messaging

Subject Utils is a foundational dependency for NATS operations that address messages by subject. The value can be passed to higher-level client APIs after conversion to the API's expected subject representation. Its main architectural responsibility is representation and validation; it does not publish, subscribe, manage connections, or perform network I/O itself.

```mermaid
flowchart LR
    Application["OpenFrame Desktop Application"] --> Client["async_nats Client"]
    Client --> SubjectUtils["Subject Utils"]
    SubjectUtils --> SubjectValue["UTF-8 Subject Value"]
    SubjectValue --> Publish["Publish Subject"]
    SubjectValue --> Subscribe["Subscribe Subject"]
    SubjectValue --> Request["Request Subject"]
    Publish --> Server["NATS Server"]
    Subscribe --> Server
    Request --> Server
```

The module therefore supports the following operational patterns:

1. Define fixed subjects with `from_static_validated` when compile-time rejection is desirable.
2. Convert trusted Rust text with `Subject::from` when syntax has already been checked elsewhere.
3. Validate user-controlled or configuration-provided subjects with `Subject::validated`.
4. Validate byte-oriented input as UTF-8 with `from_utf8` or `TryFrom<Bytes>` before any subject-format checks.
5. Pass the resulting value into the NATS client layer for message routing.

## Error Handling

Subject Utils exposes two different error classes:

### `Utf8Error`

Returned by `from_utf8` and `TryFrom<Bytes>`. It means the input bytes cannot be represented as a Rust string. The caller should reject the input, repair its encoding, or use a binary path instead of treating it as a subject.

### `SubjectError::InvalidFormat`

Returned by `validated` when the input is valid UTF-8 but violates the module's NATS syntax rules. The error is intentionally compact because all current validation failures share the same category.

These errors should not be conflated. A byte sequence can be valid UTF-8 but still be an invalid NATS subject, while invalid UTF-8 cannot reach the validated string path.

## Safety and Invariants

The central invariant is that every safely constructed `Subject` contains valid UTF-8 bytes. Several methods rely on this invariant:

- `Deref` uses `from_utf8_unchecked` to return `&str`.
- `into_string` uses `String::from_utf8_unchecked`.
- `as_str` delegates to the dereferenced string view.
- `Display` and Serde serialization write the value as text.

`from_bytes_unchecked` can violate the invariant and is therefore unsafe. It should not be used merely to avoid the small cost of UTF-8 validation unless validity is already guaranteed by an upstream contract.

Syntax validation is a separate invariant. A `Subject` guarantees UTF-8, but only a value created with `validated` or `from_static_validated` is guaranteed by this module to satisfy the documented NATS format rules.

## Recommended Usage

### Fixed Application Subjects

Use compile-time validation for constants:

```rust
use async_nats::Subject;

const CHAT_EVENTS: Subject = Subject::from_static_validated("chat.events");
```

### Dynamic Configuration

Use runtime validation for configuration or user-provided names:

```rust
use async_nats::Subject;

fn configured_subject(value: &str) -> Result<Subject, async_nats::subject::SubjectError> {
    Subject::validated(value)
}
```

### Byte-Based Input

Validate encoding before using byte input as a subject:

```rust
use async_nats::Subject;
use bytes::Bytes;

fn subject_from_bytes(bytes: Bytes) -> Result<Subject, std::str::Utf8Error> {
    Subject::try_from(bytes)
}
```

The byte conversion in this example checks UTF-8 only. If the resulting subject must satisfy NATS syntax, call `Subject::validated(subject.as_str())` or validate the source text before constructing the final value.

## Operational Considerations

- **Do not assume conversion means NATS validation.** `From<&str>` and `From<String>` only benefit from Rust's UTF-8 guarantees.
- **Prefer compile-time checks for constants.** `from_static_validated` makes invalid fixed routes a build failure.
- **Validate external input at the boundary.** Configuration files, UI input, and deserialized data should be checked before they reach publish or subscribe calls.
- **Treat unsafe construction as a trusted boundary.** The caller must preserve UTF-8 validity for the entire lifetime of the value.
- **Use the value semantics deliberately.** Cloning is supported and comparisons are deterministic because the subject is immutable text backed by `Bytes`.

## Component Inventory

The module exposes the following core components:

- `Subject`
- `ToSubject`
- `as_str`
- `from_bytes_unchecked`
- `from_static`
- `from_static_validated`
- `from_utf8`
- `into_string`
- `is_valid`
- `validated`

Together, these components cover representation, construction, validation, conversion, text access, and serialization boundaries for NATS subject names.

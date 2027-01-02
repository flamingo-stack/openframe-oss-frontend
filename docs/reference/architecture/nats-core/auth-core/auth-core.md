# Auth Core

The Auth Core module defines the credential container used by the `async_nats` client while establishing authenticated NATS connections. It groups the supported authentication inputs—JWTs, NKeys, signatures, usernames and passwords, and tokens—into one cloneable value that can be created with defaults and populated by connection-option code.

The implementation comes from the `async_nats` artifact in the `flamingo-stack/nats.rs` repository. The source file is [`async-nats/src/auth.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/auth.rs).

## Purpose and Scope

Auth Core is intentionally small. It does not authenticate against a server, read credential files, sign payloads itself, or manage connection state. Instead, it provides the in-memory authentication state that connection setup can consume when constructing the NATS protocol handshake.

Its responsibilities are:

- Represent optional authentication mechanisms in a single `Auth` value.
- Preserve credential material and an optional signature for later handshake processing.
- Carry a callback capable of producing a signature when authentication requires deferred signing.
- Provide a predictable empty state through `Default` and `Auth::new`.
- Support duplication of the authentication configuration through `Clone`.

## Position in the NATS Client

Auth Core sits below connection-option and client construction code. Applications normally configure authentication through higher-level connection APIs, while the NATS client uses the resulting `Auth` value as part of its connection setup. The module therefore acts as a data boundary rather than an orchestration layer.

```mermaid
flowchart LR
    Application["Application"] --> Options["Connection Options"]
    Options --> AuthCore["Auth Core"]
    AuthCore --> Handshake["NATS Authentication Handshake"]
    Handshake --> Server["NATS Server"]
    ClientCore["Client Core"] --> Handshake
```

The module is a child of the NATS Core area in the supplied module tree. Its nearest runtime collaborators are the connection-option and client layers, although their implementations are outside the provided Auth Core source excerpt.

## Core Components

### Auth

`Auth` is a public, cloneable, defaultable structure containing all authentication inputs supported by this layer.

| Field | Visibility | Type | Role |
| --- | --- | --- | --- |
| `jwt` | Public | `Option<String>` | Optional JSON Web Token credential. |
| `nkey` | Public | `Option<String>` | Optional NKey material or identifier used by the authentication flow. |
| `signature_callback` | Crate-private | `Option<CallbackArg1<String, Result<String, AuthError>>>` | Optional deferred signing callback. It is marked as dead-code-allowed in this file and is available only within the crate. |
| `signature` | Public | `Option<Vec<u8>>` | Optional precomputed signature bytes. |
| `username` | Public | `Option<String>` | Optional username for user/password authentication. |
| `password` | Public | `Option<String>` | Optional password paired with `username`. |
| `token` | Public | `Option<String>` | Optional NATS token credential. |

Every credential field is optional. An empty `Auth` value is therefore valid and represents an unauthenticated configuration unless another layer rejects it or requires credentials for the target server.

### Auth::new

`Auth::new()` is a zero-argument constructor that returns `Auth::default()`. It exists as an explicit construction API while delegating initialization semantics to the derived `Default` implementation.

```rust
use async_nats::auth::Auth;

let auth = Auth::new();
assert!(auth.jwt.is_none());
assert!(auth.username.is_none());
assert!(auth.token.is_none());
```

The constructor does not accept credentials and does not perform validation. Callers populate the public fields or use a higher-level options API that prepares the structure for them.

## Initialization and State Model

Because all fields are optional, initialization follows a simple state model:

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Configured
    Configured --> Cloned
    Configured --> HandshakeInput
    Cloned --> HandshakeInput
    HandshakeInput --> [*]
```

- **Empty**: `Auth::new()` or `Auth::default()` has produced a value with no credential material.
- **Configured**: One or more optional fields have been populated by connection setup.
- **Cloned**: A caller has duplicated the value using the derived `Clone` implementation.
- **Handshake Input**: Higher-level client code has selected or interpreted the configured values for a server connection.

Auth Core itself does not enforce that only one mechanism is configured. If several fields are populated, precedence and compatibility decisions belong to the consuming connection or options layer.

## Authentication Data Flow

The typical flow is data preparation followed by consumption during connection establishment. The callback and precomputed signature represent two ways to provide signing output; Auth Core stores them but does not invoke or calculate either one.

```mermaid
sequenceDiagram
    participant App as Application
    participant Options as Connection Options
    participant AuthCore as Auth Core
    participant Client as Client Core
    participant Server as NATS Server
    App->>Options: Configure credentials
    Options->>AuthCore: Create or populate Auth
    Options->>Client: Start connection
    Client->>AuthCore: Read authentication inputs
    alt Precomputed signature exists
        Client->>Client: Use signature bytes
    else Signature callback exists
        Client->>Client: Request deferred signature
    else Other credential exists
        Client->>Client: Use configured credential fields
    end
    Client->>Server: Send authenticated handshake
    Server-->>Client: Accept or reject connection
```

The sequence describes the module boundary rather than claiming that the shown control flow is implemented in `auth.rs`. The provided file only defines the data structure and constructor.

## Credential Representation

### JWT and NKey Inputs

`jwt` and `nkey` hold string values associated with NATS public-key authentication. Auth Core does not parse, validate, or transform either value. Their interpretation is deferred to the client authentication flow.

### Signature Inputs

The module supports both eager and deferred signature material:

- `signature` stores already-produced bytes in a `Vec<u8>`.
- `signature_callback` stores a crate-internal callback returning a `String` or an `AuthError`.

The callback is useful when signing must happen at connection time rather than when options are configured. Since it is crate-private, external callers generally reach this capability through a public higher-level API rather than assigning the field directly.

### Username, Password, and Token

`username` and `password` model user/password authentication. `token` models token authentication. The fields are independent optional values; Auth Core does not require the pair to be complete and does not decide which mechanism wins when multiple values are present.

## Construction and Usage

The direct construction pattern is appropriate when code inside the client crate needs to assemble authentication state:

```rust
use async_nats::auth::Auth;

let mut auth = Auth::new();
auth.username = Some("user".to_owned());
auth.password = Some("password".to_owned());
```

For application code, prefer the public connection-options APIs exposed by `async_nats` when available. They can apply the client’s expected validation, credential loading, and handshake setup around the underlying `Auth` representation.

## API Characteristics

### Defaults

`Auth` derives `Default`. Each `Option` field starts as `None`, and the callback and signature are absent. This makes an empty value deterministic and avoids implicit credential generation.

### Cloning

`Auth` derives `Clone`. String values and signature bytes are copied according to Rust’s clone semantics, while the optional callback is cloned according to its callback type. Cloning creates an independent authentication configuration value for callers that need to reuse setup state.

### Error Boundaries

The `Auth` structure references `AuthError` only through the callback’s result type. The file does not construct, return, or handle authentication errors. Errors from deferred signing are represented by the callback contract and are expected to be handled by the higher-level authentication or connection code.

### Security Boundaries

Auth Core stores sensitive values in ordinary in-memory strings and byte vectors. It provides no redaction, encryption, zeroization, persistence, or logging behavior. Consumers should avoid logging the structure or its fields and should control the lifetime and exposure of cloned values.

## Operational Considerations

- **Empty credentials**: An empty `Auth` value is allowed at construction time. Whether it is acceptable depends on the server and the consuming connection configuration.
- **Incomplete pairs**: The module permits a username without a password or a password without a username. Validation is outside this file.
- **Multiple mechanisms**: JWT, NKey, token, and user/password fields can coexist. Consumers must define authentication precedence or reject conflicting configuration.
- **Deferred signing**: Callback-based signing can fail with `AuthError`; callers should propagate or surface that failure during connection setup.
- **Credential exposure**: Cloning can duplicate credential material in memory. Clone only when the additional ownership is necessary.
- **Threading and async behavior**: The structure itself exposes no asynchronous methods and performs no I/O. Any asynchronous signing or connection work is owned by the callback implementation or higher-level client code.

## Testing Guidance

Tests for code that integrates with Auth Core should focus on the consuming behavior rather than testing the derived traits themselves. Useful cases include:

1. Constructing an empty value with `Auth::new()` and confirming all optional fields are absent.
2. Supplying each supported credential mechanism and verifying that connection setup forwards the intended value.
3. Providing a precomputed signature and confirming it is used without invoking deferred signing.
4. Providing a callback that succeeds and confirming its output reaches the handshake path.
5. Providing a callback that returns `AuthError` and confirming connection setup fails safely.
6. Detecting conflicting or incomplete credentials at the layer responsible for authentication policy.
7. Ensuring credentials are not emitted in logs or diagnostic error messages.

## Summary

Auth Core is the authentication state container for the `async_nats` client. `Auth` provides optional storage for JWT, NKey, signature, username, password, and token inputs, plus an internal deferred-signing callback. `Auth::new()` creates the same empty state as `Default::default()`. Authentication policy, credential validation, signing execution, protocol serialization, and server interaction remain responsibilities of the surrounding connection and client layers.

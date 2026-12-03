# Core Auth

Core Auth is the authentication-state container used by the `async_nats` client library. It groups the credentials and signing material that a NATS connection may need during client authentication. The module is implemented in the upstream NATS Rust client and is consumed at runtime by the desktop application's Tauri code.

Core Auth is deliberately small: it stores optional authentication inputs and provides a constructor that returns an empty, default-initialized value. Credential selection, server negotiation, signature generation, and authentication-protocol handling are performed by surrounding NATS client components rather than by this module.

## Purpose and Scope

Core Auth provides one shared representation for the following authentication inputs:

- JWT text.
- NKey text.
- An internally stored signature callback.
- Precomputed signature bytes.
- Username and password credentials.
- A token credential.

Every field is optional. This allows the connection layer to build authentication data incrementally or to represent anonymous authentication without introducing a second state type.

Core Auth does not:

- Connect to a NATS server.
- Validate credentials.
- Generate NKey signatures itself.
- Decide which authentication method takes precedence.
- Refresh, persist, or redact credentials.
- Send authentication data over the wire.

The implementation is defined in [`async-nats/src/auth.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/auth.rs).

## Module Position

The module belongs to the `nats.rs` dependency represented in this repository's module tree as `nats-rs`. The published frontend application consumes the `async_nats` Rust library through the desktop application's Tauri runtime.

```mermaid
flowchart LR
    App["Desktop Tauri Application"] --> Client["async_nats Client"]
    Client --> Auth["Core Auth"]
    Auth --> Protocol["NATS Authentication Protocol"]
    Protocol --> Server["NATS Server"]
```

The diagram describes responsibility boundaries rather than direct method calls. Core Auth supplies state to the client-side authentication flow; it does not itself implement the protocol exchange.

## Data Model

The public `Auth` structure contains six credential-related fields and one callback field:

| Field | Type | Visibility | Role |
| --- | --- | --- | --- |
| `jwt` | `Option<String>` | Public | Holds a JWT used by NATS authentication flows. |
| `nkey` | `Option<String>` | Public | Holds NKey material in string form. |
| `signature_callback` | `Option<CallbackArg1<String, Result<String, AuthError>>>` | Crate-private | Stores a callback capable of producing a signature result. It is excluded from dead-code analysis because it is consumed by code within the crate. |
| `signature` | `Option<Vec<u8>>` | Public | Holds already-produced signature bytes. |
| `username` | `Option<String>` | Public | Holds username-based credentials. |
| `password` | `Option<String>` | Public | Holds password-based credentials. |
| `token` | `Option<String>` | Public | Holds token-based credentials. |

`Auth` derives `Clone` and `Default`. Cloning duplicates owned strings and signature bytes, while the callback is cloned according to its callback type. The default value sets every optional field to `None`.

## Components

### Auth

`nats.rs.async-nats.src.auth::Auth` is the authentication-state structure. It is intentionally a passive data object. The structure can represent several authentication arrangements, including:

- No configured credentials.
- Username and password credentials.
- A token credential.
- JWT and NKey material used with a signature.
- A precomputed signature paired with other authentication data.

The structure does not encode a state machine or enforce combinations between fields. Consumers are therefore responsible for populating compatible values and for deciding when authentication data is complete.

### New

`nats.rs.async-nats.src.auth::new` is the associated constructor `Auth::new() -> Auth`. It returns `Auth::default()` and therefore creates an empty authentication container.

The constructor is useful when callers want an explicit construction point while retaining the same semantics as Rust's `Default` trait:

```rust
use async_nats::auth::Auth;

let auth = Auth::new();
```

The snippet illustrates construction only. The module does not expose a separate configuration builder in the supplied implementation.

## Construction and Population Flow

The normal lifecycle is a sequence of state preparation followed by consumption by the connection machinery:

```mermaid
flowchart TD
    Start["Create Auth"] --> Empty["Auth::default()"]
    Empty --> Populate["Populate Optional Credentials"]
    Populate --> Validate["Validate Combination in Caller"]
    Validate --> Consume["NATS Client Consumes Auth"]
    Consume --> Exchange["Perform Authentication Exchange"]
    Exchange --> Result["Connected or Authentication Error"]
```

`Auth::new()` and `Auth::default()` produce the same empty state. Population and validation are outside the two supplied Core Auth components, so the exact precedence and error behavior depend on the consuming `async_nats` connection path.

## Authentication Data Flow

Core Auth supports two broad forms of signing input: a callback that can produce signature text and signature bytes that have already been produced. The callback is crate-private, which keeps its integration under the control of the NATS client crate while allowing the resulting authentication state to travel with the connection setup.

```mermaid
sequenceDiagram
    participant App as Desktop Tauri Application
    participant Client as async_nats Client
    participant State as Core Auth
    participant Server as NATS Server
    App->>Client: Configure connection
    Client->>State: Read optional authentication state
    State-->>Client: Return credential and signing inputs
    Client->>Client: Build protocol authentication payload
    Client->>Server: Send connection authentication data
    Server-->>Client: Accept or reject authentication
    Client-->>App: Report connection result
```

The sequence intentionally treats credential use as a client responsibility. Core Auth has no network operations and no server-facing methods.

## Initialization Semantics

The initialization path is minimal:

1. `Auth::new()` is called, or `Auth::default()` is used directly.
2. Rust's derived default implementation initializes every `Option` field to `None`.
3. Callers populate only the credential fields required by their selected authentication flow.
4. The surrounding NATS client reads the state while constructing or sending its connection protocol data.

Because all inputs are optional, an empty `Auth` value is valid as a representation. Whether it is acceptable for a particular server or connection configuration is determined by the NATS authentication layer.

## Security Considerations

Core Auth stores sensitive values in ordinary owned Rust fields:

- `password`, `token`, `jwt`, and `nkey` are held as `String` values.
- `signature` is held as a byte vector.
- The structure derives `Clone`, so copies may exist while authentication is being configured or consumed.
- The supplied implementation does not provide redaction, zeroization, secure persistence, or logging controls.

Callers should limit the lifetime and visibility of `Auth` instances, avoid logging the structure or its fields, and treat clones as additional sensitive copies. Secret handling, transport security, and credential rotation must be implemented by the surrounding connection and application layers.

## Error and Responsibility Boundaries

`Auth` itself has no fallible methods. The callback field can return `Result<String, AuthError>`, but invoking that callback and handling the error belong to the consuming NATS client code.

Consequently, failures can occur outside Core Auth during:

- Credential preparation.
- Signature generation.
- Connection negotiation.
- Server-side credential validation.
- Reconnection or credential refresh workflows.

When diagnosing an authentication failure, inspect the caller that populated `Auth` and the client path that translated its fields into a NATS connection request. There is no validation or network error branch in `Auth::new()`.

## Design Characteristics

### Optional Field-Based Representation

Using `Option` for each input avoids forcing every authentication mode into one required schema. It also makes an empty value cheap to construct and permits the connection layer to add credentials only when they are available.

### Derived Defaults

The derived `Default` implementation keeps initialization aligned with Rust conventions and ensures that `Auth::new()` remains a thin convenience wrapper rather than a second initialization policy.

### Cloneable State

`Clone` allows authentication state to be passed through client setup paths that require owned values. Because cloning can duplicate secrets, this convenience should be balanced against application-level secret-lifetime requirements.

### Narrow Module Responsibility

Keeping authentication state separate from protocol and transport logic makes the module reusable by connection code while avoiding a network dependency in the data model itself.

## Testing and Maintenance Guidance

Changes to Core Auth should preserve the following invariants:

- `Auth::new()` returns the same state as `Auth::default()`.
- A newly created value has `None` in every optional field.
- Public credential fields remain available to the connection configuration path.
- The callback remains crate-private unless an intentional API change is made.
- The structure remains free of network, I/O, and server-specific behavior.

When adding an authentication method, update the structure and the consuming connection path together. Adding a field without teaching the client how to serialize or use it creates inert configuration. Conversely, changing client precedence without documenting the accepted field combinations can make existing callers ambiguous.

## API Summary

| Component | Signature | Behavior |
| --- | --- | --- |
| `Auth` | `pub struct Auth` | Stores optional NATS authentication inputs. |
| `new` | `pub fn new() -> Auth` | Returns an empty value through `Auth::default()`. |

Core Auth is therefore a small dependency-integration module: it defines the shape and initialization of authentication state, while the surrounding `async_nats` client owns credential interpretation, protocol encoding, transport, and server interaction.

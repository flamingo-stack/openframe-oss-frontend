# Options Core

Options Core is the connection-configuration module used by the OpenFrame desktop application through the `async_nats` library. It provides the `ConnectOptions` builder, which collects transport, authentication, TLS, buffering, timeout, reconnect, discovery, and callback settings before creating a NATS `Client`.

The implementation is provided by the [NATS Rust client `options.rs` source](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/options.rs). In this repository, the module runs as part of the desktop application's Rust runtime and is consumed through the pinned `async_nats` dependency.

## Purpose And Scope

Options Core separates connection policy from connection execution. Callers configure an owned `ConnectOptions` value with chainable methods and then call `connect`. The builder delegates the actual connection attempt to the library-level connection machinery, returning either a configured NATS `Client` or a `ConnectError`.

The module is responsible for:

- Establishing defaults for a new NATS connection.
- Selecting authentication strategies, including tokens, username and password, NKeys, JWT signing, and credentials files.
- Configuring TLS verification and handshake behavior.
- Controlling initial connection and request timeouts.
- Configuring subscription and command-channel capacity.
- Controlling server discovery, ordering, reconnect limits, and reconnect callbacks.
- Customizing inbox prefixes, client names, local socket binding, and WebSocket headers.
- Registering asynchronous callbacks for events and authentication-related decisions.

It does not implement the NATS protocol, socket state machine, server pool, subscription processing, or JetStream operations. Those responsibilities belong to the surrounding `async_nats` client and connection modules.

## Architectural Position

Options Core is a configuration boundary between an OpenFrame runtime component and the NATS client. Authentication state is assembled through the authentication model, server addresses are accepted through the client library's address abstraction, and the completed options value is handed to the connection entry point.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Builder["ConnectOptions Builder"]
    Builder --> Auth["Authentication Configuration"]
    Builder --> TLS["TLS Configuration"]
    Builder --> Transport["Transport And Buffer Configuration"]
    Builder --> Recovery["Reconnect And Discovery Configuration"]
    Builder --> Connect["Connect"]
    Connect --> Client["NATS Client"]
    Client --> Server["NATS Server Or Cluster"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `ConnectOptions` | Stores all connection policy and exposes the fluent builder API. |
| Authentication configuration | Stores token, username and password, NKey, JWT, credentials, or callback-based authentication. |
| TLS configuration | Determines whether TLS is required, optional, established first, or customized with certificates and a Rustls client configuration. |
| Connection entry point | Accepts one or more server addresses and delegates to the library connection implementation. |
| NATS `Client` | Performs publishing, subscribing, requesting, reconnection, and protocol operations after a successful connection. |
| Event and reconnect callbacks | Let application code observe events and customize recovery behavior without changing the client implementation. |

## `ConnectOptions` Data Model

`ConnectOptions` is cloneable and uses private fields so that callers modify policy through methods rather than direct mutation. Callback values are stored behind reference-counted function objects, allowing the options value to remain transferable across asynchronous connection code.

The main configuration groups are:

### Identity And Protocol Behavior

- `name` assigns a client name visible to the server.
- `no_echo` prevents messages published by the same connection from being delivered back to that connection.
- `inbox_prefix` controls the prefix used for request reply subjects and defaults to `_INBOX`.
- `skip_subject_validation` disables publish-subject validation only. Subscribe and queue-group validation remain enabled.
- `handshake_headers` stores custom headers for WebSocket upgrade requests.

### Capacity And Timing

The default values establish conservative operational behavior:

| Setting | Default | Effect |
| --- | --- | --- |
| Connection timeout | 5 seconds | Bounds TCP or WebSocket setup, TLS, server information exchange, and the initial handshake. |
| Request timeout | 10 seconds | Bounds client requests and, when not overridden, some JetStream API requests. |
| Ping interval | 60 seconds | Controls how often the client sends a PING message. |
| Sender capacity | 2,048 | Bounds the client command channel. |
| Subscription capacity | 65,536 | Buffers subscriber messages before slow-consumer handling can occur. |
| Read-buffer capacity | 65,535 | Initial capacity for collecting partial protocol messages. |
| Maximum reconnects | Unlimited | A value of `None` or `Some(0)` means no reconnect limit. |

The builder preserves these defaults through `ConnectOptions::new`, which returns `ConnectOptions::default()`.

## Authentication Configuration

Options Core supports both convenience constructors and methods that extend an existing builder. The `with_*` constructors start from defaults, while the corresponding methods modify an existing value and can be combined with transport and recovery settings.

### Supported Authentication Modes

- `with_token` and `token` configure token authentication.
- `with_user_and_password` and `user_and_password` configure username and password authentication.
- `with_nkey` and `nkey` configure NKey authentication when the `nkeys` feature is enabled.
- `with_jwt` and `jwt` configure a JWT and an asynchronous nonce-signing callback when the `nkeys` feature is enabled.
- `with_credentials` and `credentials` parse a credentials string containing a JWT and NKey seed.
- `with_credentials_file` and `credentials_file` asynchronously load and parse a credentials file.
- `with_auth_callback` installs an asynchronous callback that receives the server nonce and returns an `Auth` value. This callback supersedes other authentication methods.

JWT signatures are encoded with URL-safe, unpadded Base64 before being placed in the authentication exchange. Authentication callback failures are represented by the module's `AuthError`, which is cloneable, displayable, and safe to move through asynchronous callback boundaries.

```mermaid
flowchart TD
    Start["Create ConnectOptions"] --> Choice{{"Authentication Method?"}}
    Choice -->|"Token"| Token["Store Token"]
    Choice -->|"User And Password"| User["Store Username And Password"]
    Choice -->|"NKey"| Nkey["Store NKey Seed"]
    Choice -->|"JWT"| Jwt["Store JWT And Signer"]
    Choice -->|"Credentials"| Creds["Parse JWT And NKey Seed"]
    Choice -->|"Callback"| Callback["Store Async Auth Callback"]
    Token --> Connect["Connect"]
    User --> Connect
    Nkey --> Connect
    Jwt --> Connect
    Creds --> Connect
    Callback --> Connect
```

Authentication material should be loaded from a secure source. In particular, NKey seeds and credentials files contain sensitive signing material and must not be logged or committed.

## TLS And Transport Security

TLS configuration has explicit precedence and scope implications. Several settings request TLS for every configured server, discovered server, and reconnect target:

- `require_tls(true)` makes TLS mandatory.
- `tls_first()` requires the server to support a TLS-first handshake.
- A `tls://` or `wss://` address requests TLS.
- Root certificates, client certificates, a custom Rustls client configuration, a server name, or IP-based discovered-server verification also request TLS.
- `tls_optional()` opts out of applying a TLS requirement globally and allows each server URL or server `INFO` response to determine transport security.

The module supports three certificate strategies:

1. `add_root_certificates` replaces platform roots with certificates loaded from the supplied path.
2. `add_client_certificate` supplies a client certificate and private key for mutual TLS.
3. `tls_client_config` supplies a complete Rustls client configuration. The supplied configuration is responsible for its own trust roots and verification.

`tls_server_name` sets the certificate verification name and, for non-IP names, the SNI value. `verify_discovered_servers_by_ip` verifies discovered IP addresses against themselves and is intended for clusters whose certificates contain IP addresses. These options should be selected deliberately because they affect all relevant connection and reconnect paths.

```mermaid
flowchart TD
    Address["Server Address"] --> TLSDecision{{"TLS Policy Configured?"}}
    TLSDecision -->|"Required"| Secure["Establish TLS For Every Target"]
    TLSDecision -->|"Optional"| PerServer["Use URL Or Server INFO Per Target"]
    TLSDecision -->|"Not Requested"| Plain["Use Plain Transport When Allowed"]
    Secure --> Verify["Verify Certificates And Server Name"]
    Verify --> Handshake["Complete NATS Handshake"]
    PerServer --> Handshake
    Plain --> Handshake
```

## Connection Lifecycle

The primary lifecycle is a fluent configuration phase followed by asynchronous connection establishment.

```mermaid
sequenceDiagram
    participant App as OpenFrame Application
    participant Options as ConnectOptions
    participant Library as NATS Connection Layer
    participant Server as NATS Server
    App->>Options: Create defaults
    App->>Options: Apply authentication and transport settings
    App->>Options: Apply timeout and reconnect settings
    App->>Options: Call connect with server addresses
    Options->>Library: Delegate to connect_with_options
    Library->>Server: Establish transport and request server INFO
    Server-->>Library: Return INFO and handshake data
    Library->>Server: Send CONNECT and PING
    Server-->>Library: Return initial PONG
    Library-->>App: Return configured Client or ConnectError
```

The connection timeout covers the full establishment and handshake sequence, including transport setup, TLS, the initial server information exchange, CONNECT, PING, and the initial PONG. When applicable, the library may wait for a subsequent server information message after a TLS transition.

`retry_on_initial_connect` changes the initial failure behavior: instead of requiring the initial connection to succeed before `connect` returns, the client can establish the connection in the background. This is useful for applications that can start before NATS becomes available.

## Reconnection And Server Discovery

Options Core exposes recovery policy without implementing recovery itself. The connection layer uses the configured values to select servers and schedule attempts.

- `max_reconnects` limits consecutive reconnect attempts. `None` and zero mean unlimited attempts.
- `reconnect_delay_callback` replaces the default delay strategy with an application-supplied backoff function.
- `reconnect_to_server_callback` receives the current server snapshot and last known server information, then can select a server and provide a delay. Its delay takes precedence over the general reconnect delay callback.
- `ignore_discovered_servers` prevents the client from adding advertised cluster servers to its pool.
- `retain_servers_order` prevents random server selection and preserves the order supplied by the caller.
- `auth_url_callback` can provide a fresh server URL after an authorization failure, allowing short-lived credentials to be renewed.

```mermaid
flowchart TD
    Failure["Connection Or Authorization Failure"] --> AuthRefresh{{"Fresh Auth URL Needed?"}}
    AuthRefresh -->|"Yes"| Refresh["Call Auth URL Callback"]
    AuthRefresh -->|"No"| Snapshot["Read Server Pool Snapshot"]
    Refresh --> Snapshot
    Snapshot --> Select{{"Custom Server Callback?"}}
    Select -->|"Yes"| Custom["Select Server And Delay"]
    Select -->|"No"| Default["Use Pool Order And Default Selection"]
    Custom --> Limit{{"Reconnect Limit Reached?"}}
    Default --> Limit
    Limit -->|"No"| Wait["Wait For Delay"]
    Limit -->|"Yes"| Stop["Report Failure"]
    Wait --> Retry["Attempt Connection"]
    Retry --> Failure
```

The reconnect callbacks are asynchronous where they may need to consult application state or an external credential service. They must be thread-safe and have a `'static` lifetime because the connection layer may invoke them after the original builder call has returned.

## Callback Design

Callbacks are normalized internally into reference-counted, boxed asynchronous functions. This allows the public builder to accept ergonomic closures while the connection layer receives a uniform callable representation.

Available callback categories include:

| Callback | Trigger | Result |
| --- | --- | --- |
| Authentication callback | Server nonce authentication | An `Auth` value or `AuthError`. |
| Event callback | Wire-level client events | Application-side asynchronous handling with no return value. |
| Reconnect delay callback | Reconnect scheduling | A `Duration`. |
| Reconnect-to-server callback | Each reconnect attempt | An optional `ReconnectToServer` choice. |
| Authentication URL callback | Credential rejection | A replacement server URL or `AuthError`. |
| WebSocket headers callback | Every WebSocket attempt | Header values or `AuthError`. |

The WebSocket headers callback is feature-gated behind `websockets`. NKey, JWT, and credentials methods are feature-gated behind `nkeys`.

## WebSocket Support

When WebSocket support is enabled, `custom_header` adds static headers to `ws://` and `wss://` upgrade requests. `websocket_headers_callback` supplies headers dynamically for every connection attempt, including reconnects. Dynamic headers are useful for rotating bearer tokens because they are recalculated rather than reused from the original connection.

Headers returned by the callback are applied after static custom headers and replace a header with the same name. Invalid headers, handshake-managed headers, or callback failures cause the attempt to fail according to the connection layer's retry behavior.

## Configuration Examples

### Secure Connection With Application Defaults

```rust
let client = async_nats::ConnectOptions::new()
    .name("openframe-desktop")
    .require_tls(true)
    .connection_timeout(std::time::Duration::from_secs(5))
    .request_timeout(Some(std::time::Duration::from_secs(10)))
    .connect("tls://nats.example.com:4222")
    .await?;
```

### Connection With Token Authentication And Events

```rust
let client = async_nats::ConnectOptions::with_token(token)
    .event_callback(|event| async move {
        tracing::debug!(?event, "NATS connection event");
    })
    .connect(server_addresses)
    .await?;
```

### Controlled Reconnect Behavior

```rust
let client = async_nats::ConnectOptions::new()
    .retry_on_initial_connect()
    .max_reconnects(None)
    .retain_servers_order()
    .reconnect_delay_callback(|attempts| {
        let milliseconds = (attempts as u64 * 250).min(8_000);
        std::time::Duration::from_millis(milliseconds)
    })
    .connect(server_addresses)
    .await?;
```

## Operational Considerations

- Keep request and connection timeouts finite unless an intentionally unbounded wait is required. An unset request timeout can leave a lost reply waiting indefinitely.
- Size `subscription_capacity` according to consumer throughput. A full subscription buffer can produce slow-consumer errors and dropped messages.
- Use `max_reconnects` carefully. A finite limit can prevent a zombie service from retrying forever, but it also allows a client to give up permanently.
- Prefer `tls_server_name` over disabling verification when a certificate name does not match the server address.
- Use `verify_discovered_servers_by_ip` only for appropriately isolated certificate authorities and IP-based cluster certificates.
- Treat tokens, passwords, JWTs, NKey seeds, private keys, and credentials files as secrets.
- Avoid `skip_subject_validation` unless published subjects are independently guaranteed to be valid NATS subjects.
- Keep callback work bounded and resilient because callbacks run during connection, event, authentication, or recovery paths.

## Core API Summary

| API | Category | Description |
| --- | --- | --- |
| `new` | Construction | Creates default options. |
| `connect` | Connection | Delegates configured connection establishment and returns a `Client`. |
| `with_token`, `token` | Authentication | Configures token authentication. |
| `with_user_and_password`, `user_and_password` | Authentication | Configures username and password authentication. |
| `with_nkey`, `nkey` | Authentication | Configures NKey authentication when enabled. |
| `with_jwt`, `jwt` | Authentication | Configures JWT authentication and nonce signing when enabled. |
| `with_credentials`, `credentials` | Authentication | Parses credentials content. |
| `with_credentials_file`, `credentials_file` | Authentication | Loads credentials from a file. |
| `with_auth_callback` | Authentication | Supplies an asynchronous custom authenticator. |
| `require_tls`, `tls_first`, `tls_optional` | TLS | Selects global TLS behavior. |
| `add_root_certificates`, `add_client_certificate`, `tls_client_config` | TLS | Configures trust roots, client identity, or complete Rustls policy. |
| `tls_server_name`, `verify_discovered_servers_by_ip` | TLS | Controls certificate identity verification. |
| `ping_interval`, `connection_timeout`, `request_timeout` | Timing | Controls liveness, handshake, and request timing. |
| `event_callback` | Observability | Handles asynchronous wire-level events. |
| `reconnect_delay_callback`, `reconnect_to_server_callback` | Recovery | Customizes retry timing and server selection. |
| `max_reconnects`, `retry_on_initial_connect` | Recovery | Controls retry limits and initial availability behavior. |
| `ignore_discovered_servers`, `retain_servers_order` | Discovery | Controls cluster advertisements and server selection order. |
| `client_capacity`, `subscription_capacity`, `read_buffer_capacity` | Capacity | Sizes internal queues and protocol buffers. |
| `name`, `no_echo`, `custom_inbox_prefix`, `skip_subject_validation` | Protocol | Adjusts client identity, delivery, request subjects, and validation. |
| `local_address` | Networking | Binds outgoing connections to a selected local socket address. |
| `auth_url_callback` | Credential Renewal | Supplies a replacement URL after authorization rejection. |
| `custom_header`, `websocket_headers_callback` | WebSocket | Adds static or dynamic upgrade headers when WebSockets are enabled. |

## Source And Ownership

Options Core is assembled from the `async_nats` artifact published by the NATS Rust client repository. The authoritative implementation for this module is the source file linked at the beginning of this document. Changes to authentication, TLS, reconnect, or callback behavior should be reviewed together with the corresponding connection and connector behavior in that upstream library.

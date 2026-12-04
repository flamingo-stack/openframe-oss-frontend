# Core Options

The Core Options module documents the `async_nats::ConnectOptions` builder used by the OpenFrame desktop application when it needs a customized NATS connection. The implementation is supplied by the `async_nats` artifact from [flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/options.rs).

`ConnectOptions` centralizes connection policy: authentication, TLS, timeouts, buffering, reconnect behavior, server discovery, WebSocket handshake customization, and asynchronous event hooks. Its methods use a fluent builder style, so an application can start with safe defaults and override only the settings required by its deployment.

## Module Scope

Core Options is a library module rather than a user-interface feature. It is part of the NATS Rust client consumed by the OpenFrame desktop runtime. The module constructs a complete set of options and passes it to the client connection layer; it does not itself publish messages, subscribe to subjects, or manage JetStream resources.

### Source And Artifact

| Item | Value |
| --- | --- |
| Source file | `async-nats/src/options.rs` |
| Upstream repository | [flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs) |
| Consumed artifact | `async_nats` |
| Runtime consumer | OpenFrame desktop application |
| Primary public type | `async_nats::ConnectOptions` |
| Connection result | `Result<Client, ConnectError>` |

## Architecture Overview

`ConnectOptions` is a value object and builder. It owns connection policy until `connect` consumes it. The NATS client and connector layers then use that policy to establish and maintain the connection.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Builder["ConnectOptions Builder"]
    Builder --> Auth["Authentication Policy"]
    Builder --> Tls["TLS Policy"]
    Builder --> Transport["Transport And Buffer Policy"]
    Builder --> Recovery["Reconnect And Discovery Policy"]
    Builder --> Callbacks["Async Callbacks"]
    Builder --> Connect["connect(addrs)"]
    Connect --> Client["NATS Client"]
    Client --> Server["NATS Server Or Cluster"]
```

The implementation imports authentication, connector, client, server metadata, and server-address abstractions from `async_nats`. TLS settings use `rustls`; asynchronous hooks are stored behind reference-counted callback wrappers so the options remain cloneable and safe to move into asynchronous connection work.

## Lifecycle And Data Flow

The normal lifecycle is:

1. Create defaults with `ConnectOptions::new()` or select an authentication-specific constructor.
2. Apply zero or more builder methods. Each method returns the updated options value.
3. Call `connect` with one server address or a collection of addresses.
4. The NATS library consumes the options while establishing the transport, authenticating, negotiating TLS when required, and starting client background tasks.
5. During the connection lifetime, configured callbacks receive events, reconnect decisions, authentication refresh requests, or WebSocket headers.

```mermaid
sequenceDiagram
    participant App as OpenFrame Application
    participant Options as ConnectOptions
    participant Conn as NATS Connector
    participant Server as NATS Server
    App->>Options: new() and configure builder
    App->>Options: connect(server addresses)
    Options->>Conn: connect_with_options(addresses, options)
    Conn->>Server: establish transport and handshake
    Server-->>Conn: INFO and authentication challenge
    Conn-->>Options: invoke configured authentication callback when needed
    Conn->>Server: CONNECT and PING
    Server-->>Conn: PONG and connection metadata
    Conn-->>App: Client or ConnectError
    Conn-->>Options: invoke event and reconnect callbacks during lifetime
```

## Default Configuration

`ConnectOptions::default()` establishes conservative operational defaults:

| Area | Default | Effect |
| --- | --- | --- |
| Connection timeout | 5 seconds | Bounds transport and handshake establishment. |
| Request timeout | 10 seconds | Bounds client requests unless disabled or overridden by a higher-level JetStream timeout. |
| Ping interval | 60 seconds | Sends periodic PING messages. |
| Client command capacity | 2,048 | Buffers commands dispatched to the client. |
| Subscription capacity | 65,536 messages | Buffers subscriber messages before slow-consumer handling. |
| Inbox prefix | `_INBOX` | Prefixes request-reply inbox subjects. |
| Read buffer capacity | 65,535 | Initial protocol read-buffer capacity. |
| Reconnect limit | Unlimited | Continues reconnecting unless `max_reconnects` is set. |
| Initial connection retry | Disabled | Returns an error when the initial connection cannot be established. |
| Server discovery | Enabled | Accepts servers advertised by the connected cluster. |
| Server ordering | Randomized | Allows the client to select servers without preserving input order. |
| TLS requirement | Disabled | Uses URL and server-specific TLS behavior unless another option requests TLS. |
| Subject validation | Enabled | Validates published subjects before sending them. |

## Authentication Configuration

Authentication methods are represented in the internal `Auth` value. The constructors provide a convenient starting point, while the instance methods allow authentication to be combined with other connection settings.

### Token Authentication

- `with_token` creates options with a token.
- `token` adds or replaces a token on an existing builder.

These methods are appropriate for deployments that receive a NATS token from a secure configuration source.

### Username And Password

- `with_user_and_password` creates options with a username and password.
- `user_and_password` adds or replaces those credentials.

Sensitive values are not exposed by the custom `Debug` implementation for the options object.

### NKey And JWT Authentication

When the `nkeys` feature is enabled:

- `with_nkey` and `nkey` configure an NKey seed.
- `with_jwt` and `jwt` configure a JWT and an asynchronous signing callback.
- The signing callback receives the server nonce and returns a signature. The implementation encodes the signature in URL-safe, unpadded Base64 before it is used by the NATS authentication flow.

NKey seeds and credentials should be loaded from a secret store or protected file rather than embedded in application source.

### Credentials Files And Strings

When the `nkeys` feature is enabled:

- `with_credentials_file` asynchronously loads and parses a `.creds` file.
- `credentials_file` loads a credentials file into an existing builder.
- `with_credentials` parses a credentials-format string into a new builder.
- `credentials` parses the string on an existing builder and configures JWT signing with the embedded key pair.

File-loading and parsing failures are returned as I/O errors. Authentication callback failures are represented by `AuthError`.

### Dynamic Authentication Callbacks

`with_auth_callback` and `auth_url_callback` support authentication that must be resolved at connection time:

- `with_auth_callback` receives the server nonce and asynchronously returns an `Auth` value. It overrides other authentication methods.
- `auth_url_callback` returns a replacement server URL after a credential rejection, allowing an application to obtain refreshed credentials and retry the connection.

```mermaid
flowchart TD
    Start["Connection Attempt"] --> Challenge["Server Requests Authentication"]
    Challenge --> Static["Use Configured Token, User Credentials, NKey, JWT, Or Credentials"]
    Challenge --> Dynamic["Invoke Authentication Callback"]
    Static --> Handshake["Complete NATS Handshake"]
    Dynamic --> Handshake
    Handshake --> Accepted["Connection Accepted"]
    Handshake --> Rejected["Credentials Rejected"]
    Rejected --> Refresh["Invoke Auth URL Callback When Configured"]
    Refresh --> Retry["Retry With Replacement URL"]
```

## TLS And Certificate Configuration

TLS settings affect both the initial server list and servers discovered later from the cluster. The following methods request or customize TLS:

- `require_tls(true)` requires TLS for every server and reconnect.
- `tls_first()` requires the server to support a TLS-first handshake before server information is received.
- `tls_optional()` leaves TLS selection to each server URL or server-provided information. It is intended for mixed plain-text and TLS server lists and must not be combined with a required TLS or TLS-first policy.
- `add_root_certificates` replaces platform root certificates with certificates loaded from the supplied path and requests TLS.
- `add_client_certificate` configures a client certificate and private key and requests TLS.
- `tls_client_config` supplies a complete `rustls::ClientConfig`. The supplied configuration is responsible for its own trust roots.
- `tls_server_name` sets the certificate verification name and, for non-IP names, the SNI value.
- `verify_discovered_servers_by_ip` verifies discovered IP addresses against themselves and is intended for clusters whose certificates contain IP addresses.

TLS options are intentionally connected: adding certificate material, a custom TLS configuration, or a verification name can cause all servers in the connection pool to use TLS. `tls_optional` is the explicit opt-out when each server must retain its own transport policy.

```mermaid
flowchart TD
    Url["Server URL"] --> Policy["TLS Policy Resolution"]
    Root["Root Certificates"] --> Policy
    Cert["Client Certificate"] --> Policy
    Config["Custom Rustls Configuration"] --> Policy
    Name["TLS Server Name"] --> Policy
    First["TLS First"] --> Policy
    Required["Require TLS"] --> Policy
    Optional["TLS Optional"] --> Policy
    Policy --> Secure["TLS Transport"]
    Policy --> Plain["Plain Transport When Allowed"]
    Secure --> Verify["Certificate Verification"]
```

## Connection, Transport, And Buffer Controls

The builder exposes controls for connection establishment and data movement:

- `connection_timeout` bounds the full connection and handshake, including TCP or WebSocket setup, TLS, the initial server information exchange, CONNECT, PING, and PONG processing.
- `request_timeout` sets the default timeout for client requests and, when no JetStream-specific timeout exists, JetStream API requests. Passing `None` disables the request timeout and can leave a lost request waiting indefinitely.
- `ping_interval` controls periodic client PING messages.
- `client_capacity` changes the command-channel capacity used by the client.
- `subscription_capacity` changes subscriber buffering. Excess messages can produce a slow-consumer event and be dropped.
- `read_buffer_capacity` controls the initial buffer used to assemble partial protocol messages.
- `local_address` binds outgoing connections to a selected local IP address and port. Port `0` requests an operating-system-assigned ephemeral port.
- `custom_inbox_prefix` changes the prefix used for request-reply inboxes.
- `no_echo` prevents the connection from receiving messages published by that same connection.
- `name` assigns a client name reported to the NATS server.

These settings should be tuned together. For example, increasing subscription capacity may absorb temporary bursts, while increasing request timeouts may hide a stalled server if no independent health signal is configured.

## Reconnection And Server Discovery

The connection policy controls how the client behaves when a server becomes unavailable:

- `retry_on_initial_connect` moves initial connection work into the background instead of immediately returning an establishment error.
- `max_reconnects` limits consecutive reconnect attempts. `None` and `0` mean unlimited attempts.
- `reconnect_delay_callback` supplies a custom backoff duration for each reconnect attempt.
- `reconnect_to_server_callback` can choose a server from the current pool and return a delay for that specific attempt. Its delay takes precedence over the general reconnect-delay callback.
- `ignore_discovered_servers` prevents the client from adding servers advertised by the cluster and also avoids waiting for the follow-up server information exchange described by the client protocol.
- `retain_servers_order` disables random server selection and preserves the order supplied by the application.

```mermaid
stateDiagram-v2
    [*] --> Connecting
    Connecting --> Connected: handshake succeeds
    Connecting --> Retrying: initial retry enabled
    Connecting --> Failed: initial retry disabled
    Connected --> Connected: normal traffic and PING
    Connected --> Retrying: transport loss
    Retrying --> Selecting: reconnect attempt
    Selecting --> Connecting: choose pool server
    Connecting --> Connected: reconnect succeeds
    Connecting --> Retrying: reconnect fails and limit remains
    Retrying --> Failed: reconnect limit reached
    Connected --> [*]: client drained
    Failed --> [*]
```

## Event And Extension Callbacks

Callbacks are asynchronous and stored in cloneable, thread-safe wrappers:

- `event_callback` receives wire-level errors and lifecycle events such as disconnects, reconnects, and client errors.
- `reconnect_delay_callback` calculates a delay from the reconnect attempt count.
- `reconnect_to_server_callback` receives available server metadata and the last known `ServerInfo`, then optionally selects the next server.
- `with_auth_callback` and `auth_url_callback` provide dynamic authentication behavior.
- `websocket_headers_callback`, available with the `websockets` feature, produces HTTP headers for every WebSocket connection attempt, including reconnects. Its results override same-named values from `custom_header`.

Callbacks must be `Send`, `Sync`, and `'static` because they can run from asynchronous background tasks. Callback failures participate in the surrounding connection or retry behavior rather than being silently discarded.

## WebSocket Handshake Customization

For `ws://` and `wss://` connections:

- `custom_header` adds a fixed header to the WebSocket upgrade request.
- `websocket_headers_callback` creates headers dynamically on each attempt, which is useful for rotating bearer tokens.

Invalid headers and headers reserved by the WebSocket handshake are skipped for fixed custom headers. Dynamic callback failures or invalid handshake-controlled headers fail the attempt and allow the normal retry policy to run.

## Subject Validation And Safety Controls

`skip_subject_validation` can disable publish-subject validation. By default, publish subjects are checked for whitespace characters. The option affects publishing only; subscription and queue-group validation continue to run.

This setting should be used only when the application has an independent guarantee that all published subjects are valid. Invalid subjects can cause protocol errors at the server.

The `Debug` implementation also applies a safety boundary: it reports configuration metadata, but masks the custom TLS client configuration and does not print authentication secrets. Callback values are represented generically rather than exposing their internals.

## API Summary

| Method Group | Public Methods | Purpose |
| --- | --- | --- |
| Construction | `new`, `with_token`, `with_user_and_password`, `with_auth_callback` | Create a builder with defaults or an initial authentication strategy. |
| Authentication | `token`, `user_and_password`, `nkey`, `jwt`, `credentials`, `credentials_file`, `auth_url_callback` | Configure static, file-based, cryptographic, or refreshed authentication. |
| TLS | `require_tls`, `tls_first`, `tls_optional`, `tls_server_name`, `verify_discovered_servers_by_ip`, `add_root_certificates`, `add_client_certificate`, `tls_client_config` | Establish transport security and certificate verification policy. |
| Timing | `connection_timeout`, `request_timeout`, `ping_interval` | Bound handshakes, requests, and liveness traffic. |
| Capacity | `client_capacity`, `subscription_capacity`, `read_buffer_capacity` | Tune command, subscription, and protocol buffering. |
| Recovery | `retry_on_initial_connect`, `max_reconnects`, `reconnect_delay_callback`, `reconnect_to_server_callback` | Define initial retry and reconnect behavior. |
| Topology | `ignore_discovered_servers`, `retain_servers_order`, `local_address` | Control cluster discovery, server choice, and local binding. |
| Identity And Messaging | `name`, `no_echo`, `custom_inbox_prefix`, `skip_subject_validation` | Configure client identity and message semantics. |
| WebSocket | `custom_header`, `websocket_headers_callback` | Customize WebSocket upgrade requests. |
| Completion | `connect` | Consume the options and return a connected `Client` or `ConnectError`. |

## Operational Guidance

1. Start with `ConnectOptions::new()` unless a constructor directly expresses the required authentication method.
2. Prefer `require_tls(true)` with explicit trust configuration for production connections.
3. Keep request timeouts enabled unless an upper layer provides an equivalent timeout and cancellation strategy.
4. Use unlimited reconnects only for processes whose lifecycle manager can stop unhealthy instances.
5. Use `event_callback` to surface disconnects, reconnects, and client errors to application health reporting.
6. Treat NKey seeds, JWTs, passwords, credential files, and bearer tokens as secrets.
7. Use `retry_on_initial_connect` only when the application is designed to operate while connection establishment is pending.
8. Avoid `skip_subject_validation` unless the subject-generation path is independently validated.
9. Test mixed server lists explicitly when using `tls_optional`, and test cluster discovery when using a TLS server name or IP-based verification.

## Source Reference

The documented implementation is `nats.rs/async-nats/src/options.rs` at [commit 6945aea2c52311ab0049bb83a5b07e79924ec94e](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/options.rs). The OpenFrame frontend consumes the resulting `async_nats` behavior through its desktop application rather than reimplementing NATS connection management locally.

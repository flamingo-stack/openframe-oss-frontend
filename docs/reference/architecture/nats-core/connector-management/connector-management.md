# Connector Management

The Connector Management module is the server-selection and connection-establishment layer used by the `async_nats` client. It maintains the configured and discovered NATS server pool, chooses a server for each connection attempt, negotiates plaintext or TLS transport, performs the NATS protocol handshake, and records connection health for future reconnects.

This module is implemented in [`async-nats/src/connector.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/connector.rs) from the NATS Rust Client artifact. In OpenFrame OSS Frontend, that artifact is consumed as `async_nats` version `0.53.1` and is used by the desktop application runtime.

## Responsibilities

Connector Management coordinates several concerns that must happen in a specific order:

- Parse and validate configured server addresses.
- Keep a pool of configured and cluster-discovered servers.
- Select a server using callback-driven or default reconnect policy.
- Apply retry limits and exponential backoff.
- Resolve host names and try all resolved socket addresses.
- Establish TCP or WebSocket transports.
- Upgrade transports to TLS when required and verify certificate names.
- Build and send the NATS `CONNECT` and `PING` operations.
- Wait for the server `INFO` and `PONG` handshake operations.
- Apply authentication, including callback-based authentication and NKey or JWT signing when enabled.
- Publish connection, error, state, and lame-duck events.
- Update per-server failure statistics and the negotiated maximum payload.

## Architecture Overview

The public data types in this module describe server-pool state and reconnect decisions. The internal `Connector` orchestrates the complete lifecycle and delegates protocol I/O to the surrounding `async_nats` connection layer.

```mermaid
flowchart TD
    Options["Connection Options"] --> Connector["Connector"]
    Addresses["Configured Server Addresses"] --> Connector
    Callback["Reconnect Callback"] --> Connector
    Connector --> Pool["Server Pool"]
    Pool --> Selection["Server Selection"]
    Selection --> Transport["TCP or WebSocket Transport"]
    Transport --> Security["TLS and Certificate Verification"]
    Security --> Handshake["NATS INFO, CONNECT, PING, and PONG"]
    Handshake --> Connection["Established Connection"]
    Connector --> Events["Client Events and Connection State"]
    Connector --> Statistics["Connection Statistics and Maximum Payload"]
```

## Core Components

### Server

`Server` is a public snapshot of one server in the connector's pool. It contains:

| Field | Meaning |
| --- | --- |
| `addr` | The server address as presented by the current pool snapshot. |
| `failed_attempts` | Consecutive failed attempts for this server. A successful connection resets it to zero. |
| `did_connect` | Whether the client has successfully connected to the server at least once. |
| `is_discovered` | Whether the server came from a cluster `connect_urls` entry rather than the user's configured list. |
| `last_error` | The most recent connection error for the server, if one exists. |

`Server` implements display formatting by rendering its address as a URL. Its constructor behavior initializes a configured server with `is_discovered` set to false and a discovered server with that flag set to true.

The value returned by the server-pool API is a snapshot. Changing a returned `Server` value does not change the connector's internal pool.

### ReconnectToServer

`ReconnectToServer` is the result type for the reconnect-to-server callback. It contains:

- `addr`: the server to try, which must correspond to a server in the pool snapshot supplied to the callback.
- `delay`: an optional delay before the attempt. `None` selects the connector's default backoff, while `Duration::ZERO` requests an immediate attempt.

If the callback chooses an address that is not in the pool, Connector Management reports a `ServerNotInPool` client error and falls back to its normal selection algorithm instead of connecting to an arbitrary address.

### Connector

`Connector` is an internal stateful coordinator. Its principal state includes:

- `servers`: configured and discovered `Server` entries.
- `options`: transport, authentication, retry, and callback settings.
- `tls_asked_by`: the setting or URL that makes TLS mandatory for the connection policy.
- `connect_stats`: shared connection counters.
- `attempts`: the number of attempts in the current reconnect sequence.
- `events_tx`: an event channel for client-level notifications.
- `state_tx`: a watch channel for connection-state changes.
- `max_payload`: the negotiated server payload limit.
- `last_info`: the most recent server information.
- `discovered`: TLS and certificate-name metadata for discovered servers.
- `kept_tls`: discovered servers that must continue using TLS across pool updates.
- `current`: the currently established server and its security mode.

## Server-Pool Lifecycle

### Initial Pool Construction

`Connector::new` converts the supplied `ToServerAddrs` value into `Server` entries and validates configuration before any network attempt occurs. Early validation prevents retrying configuration errors that cannot be fixed by another attempt.

The constructor rejects incompatible settings such as:

- `tls_optional` combined with `tls_first`.
- `tls_optional` combined with `require_tls`.
- A WebSocket URL when the build does not include WebSocket support.
- A `ws://` URL when another setting or URL requires TLS.
- TLS configuration without a usable certificate-root configuration in builds that do not provide native certificates.

### Replacing the Pool

`set_server_pool` replaces the active pool, but preserves per-server state when an address appears in both the old and new pools. It rejects an empty pool and rejects a mixture of WebSocket and non-WebSocket schemes.

A replacement pool also affects discovery state:

1. Existing entries are matched by their listed address.
2. Matched entries retain failure count, connection history, and last error.
3. New entries start with clean state.
4. Discovered metadata is cleared when the pool is replaced.
5. TLS learned for a server can be retained when the server remains represented in subsequent pools, unless `tls_optional` intentionally allows the new URL scheme to determine transport security.
6. A server omitted from a later pool loses learned discovery state.

`server_pool` returns addresses in the form that should be used to preserve learned TLS. For example, a server learned over TLS can be displayed as `tls://` or `wss://` even when its internally stored transport address began as `nats://` or `ws://`.

### Cluster Discovery

NATS server `INFO` messages may contain `connect_urls`. Connector Management accepts only host-and-port entries from this list. Entries containing schemes, paths, queries, fragments, malformed hosts, or invalid ports are ignored and logged.

Discovered addresses inherit the transport family of the connection that reported them:

- A TCP connection produces `nats://` addresses.
- A WebSocket connection produces `ws://` addresses.
- TLS is tracked separately from the transport scheme.

A discovered server is keyed by its written host and port. User information in a discovered entry is discarded because the client uses its own credentials. If the address already represents a configured server, discovery does not add a duplicate.

A discovered server can gain TLS when it is later reported over a TLS connection, but it does not lose that property merely because a later report arrives over plaintext. When a server disappears from a non-empty cluster list, it is removed from the discovered pool and must be learned again if it returns.

```mermaid
flowchart TD
    Info["Server INFO"] --> URLs["connect_urls"]
    URLs --> Validate["Validate host and port"]
    Validate -->|"Invalid"| Ignore["Ignore and log entry"]
    Validate -->|"Valid"| Existing{{"Already in pool?"}}
    Existing -->|"Yes"| Preserve["Preserve configured entry"]
    Existing -->|"No"| Discovered["Add discovered server"]
    Discovered --> Transport["Copy TCP or WebSocket transport"]
    Discovered --> TLS["Record whether learned over TLS"]
    TLS --> Pool["Reconnect pool"]
```

## Connection Selection and Retry

`connect` repeatedly invokes `try_connect` until a connection succeeds or a terminal error is reached. Authentication and authorization failures stop the normal retry loop. When an authorization violation occurs and an authentication-URL callback is configured, the callback may provide a replacement server URL and restart selection.

### Callback Selection

When configured, the reconnect-to-server callback receives:

- A snapshot of the current server pool.
- The last known `ServerInfo`.

The callback is attempted before default selection. A selected server is validated against the pool, skipped if its TLS certificate cannot be safely named, delayed according to the callback result or default backoff, and then attempted once. A failed callback-selected connection returns the last error rather than immediately trying every default candidate.

### Default Selection

Without a usable callback result, the connector:

1. Clones the pool.
2. Shuffles entries unless server order is explicitly retained.
3. Sorts by `failed_attempts`, preferring healthier servers.
4. Removes discovered TLS servers that have no safe certificate name.
5. Increments the global attempt counter for each candidate.
6. Applies the reconnect delay.
7. Attempts the candidate and records success or failure.

The default delay is exponential and capped at four seconds. The first two attempts have no delay, then the delay grows from milliseconds to the cap. A configured maximum reconnect count produces a terminal `MaxReconnects` error and emits a corresponding client error event.

```mermaid
flowchart TD
    Start["Reconnect Requested"] --> Callback{{"Reconnect Callback Configured?"}}
    Callback -->|"Yes"| Choose["Invoke Callback"]
    Choose --> InPool{{"Selected Server in Pool?"}}
    InPool -->|"Yes"| CallbackAttempt["Delay and Attempt Selected Server"]
    InPool -->|"No"| Default["Use Default Selection"]
    Callback -->|"No"| Default
    Default --> Order["Shuffle and Sort by Failure Count"]
    Order --> Candidate["Try Next Candidate"]
    CallbackAttempt --> Result{{"Connection Succeeds?"}}
    Candidate --> Result
    Result -->|"Yes"| Ready["Return Established Connection"]
    Result -->|"No"| Terminal{{"Authentication or Retry Limit?"}}
    Terminal -->|"Yes"| Stop["Return Terminal Error"]
    Terminal -->|"No"| Candidate
```

## Transport and TLS Negotiation

Connector Management supports plain NATS TCP connections and, when compiled with the relevant feature, WebSocket connections. TLS may be requested by a server URL, an explicit option, a client certificate, a custom TLS configuration, a configured server name, or discovered-server IP verification.

### TLS Policy

The connector distinguishes between:

- **TLS requested globally**: a setting or URL requires TLS for every applicable server.
- **TLS required by an individual address**: the address itself uses a TLS scheme.
- **TLS learned from discovery**: a server was advertised by a connection that already used TLS.
- **TLS optional**: each server's own scheme and server `INFO` determine whether TLS is used.

When TLS is requested, the connector records why it was requested so configuration and handshake errors can explain the policy that caused the failure. It never includes credentials or query parameters when rendering server URLs in errors.

### TCP Handshake

For TCP, the connector resolves the server address and tries each resulting socket address. It optionally binds a configured local address, enables TCP no-delay, and applies the connection timeout. The initial server operation must be `INFO`.

If `tls_first` is enabled, TLS is established before reading `INFO`. Otherwise, the connector reads `INFO` first and upgrades to TLS when the server requires or offers it under the active policy. A server that does not offer TLS when TLS is mandatory produces a TLS error instead of attempting an incompatible handshake.

### WebSocket Handshake

For WebSocket addresses, the connector performs the WebSocket upgrade on the client TCP stream. `wss://` always uses TLS, while `ws://` remains plaintext unless the broader policy requires TLS. The connector can add configured handshake headers and callback-provided sensitive headers. Invalid or disallowed configured headers are skipped and logged.

The connector rejects a pool that mixes WebSocket and non-WebSocket address families. This prevents a single pool from silently changing the framing protocol between attempts.

### Certificate Verification

The certificate name is selected using the following precedence:

1. `tls_server_name`, when configured, overrides all other names.
2. A configured server is verified against its configured host.
3. A discovered host name learned over TLS is verified against that host.
4. A discovered IP can be verified against the reporter's trusted host name.
5. `verify_discovered_servers_by_ip` can explicitly verify a discovered IP against itself.
6. A discovered server without a safe name is skipped when it is known to require TLS.

The connector reports the expected certificate name and, when available, up to four names presented by the certificate. It provides remediation through configuration or server-side advertisement rather than suggesting that certificate verification be disabled.

## NATS Protocol Handshake

After transport and TLS setup, Connector Management creates a `ConnectInfo` value containing client metadata, authentication data, echo behavior, header support, and responder support. It then sends `CONNECT` followed by `PING` and waits for `PONG`.

While waiting, the connector:

- Answers server `PING` operations with `PONG`.
- Ignores `+OK` operations.
- Converts server errors into categorized connection errors.
- Treats an unexpected close as a failed connection.
- Stops on the first usable operation and completes only after receiving `PONG`.

When the server version is at least `2.12.0`, the connector may wait for the post-PONG `INFO` message sent after a TLS upgrade. That message can replace server metadata and refresh discovered servers. If it reports lame-duck mode, the connector emits a `LameDuckMode` event. A timeout does not invalidate an otherwise successful connection; the connector continues using the earlier `INFO`.

```mermaid
sequenceDiagram
    participant Connector
    participant Server
    Connector->>Server: Open TCP or WebSocket transport
    Server-->>Connector: INFO
    Connector->>Server: TLS upgrade when required
    Connector->>Server: CONNECT
    Connector->>Server: PING
    Server-->>Connector: PONG
    Server-->>Connector: Post-PONG INFO when supported
    Connector-->>Connector: Mark connected and update pool metadata
```

## Authentication

The connector supports the authentication data supplied through connection options and can replace it dynamically through an authentication callback. Depending on enabled features, it can send:

- Username and password.
- Authentication token.
- NKey public key and a signature over the server nonce.
- JWT and a callback-produced signature.
- Authentication values returned by an asynchronous auth callback.

The auth callback receives the server nonce as bytes, allowing credentials or signatures to be generated for the specific handshake. Callback failures become authentication errors and are not silently retried as network failures.

An authorization violation can invoke `auth_url_callback`. That callback returns a server URL, which is parsed and installed as a new one-entry pool. Invalid callback URLs are logged by error kind without exposing URL tokens.

## State, Events, and Observability

On a successful connection, the connector:

- Resets the global attempt count.
- Increments connection statistics.
- Emits `Event::Connected`.
- Publishes `State::Connected`.
- Stores the server's maximum payload.
- Updates `last_info`.
- Records the current server and whether its connection is plaintext or TLS.
- Marks the server as connected and clears its failure state.

On a failed attempt, the connector increments that server's `failed_attempts` and stores the error text in `last_error`. TLS and other connection failures are logged and surfaced through client error events, while authentication failures retain their terminal classification.

The module also handles server information received after connection establishment. New maximum-payload values replace the previous value, and non-empty `connect_urls` lists replace the current discovered-server set while retaining the active server.

## Failure Modes and Diagnostics

Common failures are categorized so callers can distinguish configuration problems from transient network problems:

| Failure category | Typical cause | Connector behavior |
| --- | --- | --- |
| Server parse | Invalid configured URL or address | Fail before attempting a connection. |
| Configuration | Conflicting TLS settings, mixed schemes, or unavailable TLS roots | Fail without retrying. |
| DNS | Host resolution failure or no resolved addresses | Record failure and try another candidate when applicable. |
| Timed out | Connection or handshake exceeds the configured timeout | Record failure and continue selection. |
| TLS | Missing roots, certificate mismatch, unsafe discovered name, or unsupported TLS transition | Log, emit a client error, and apply retry policy unless terminal. |
| Authentication | Invalid credentials, callback failure, or signing failure | Return without treating the error as a transient network failure. |
| Authorization violation | Server rejects credentials | Optionally try the auth URL callback, otherwise return the error. |
| Max reconnects | Attempt count exceeds configured limit | Emit a max-reconnects client error and stop. |

Sensitive address material is removed from diagnostic URLs: user information and query parameters are cleared, and server-selected text is escaped and length-limited before it is logged.

## Operational Guidance

- Prefer configured host names over IP addresses when TLS certificate verification is required.
- Use `tls_server_name` only when all servers in the pool intentionally share the same certificate name.
- Treat `verify_discovered_servers_by_ip` as a deliberate trust decision because it verifies a discovered IP against itself.
- Preserve the address returned by `server_pool` when rebuilding a pool so learned TLS state and per-server health are retained.
- Use a reconnect callback to implement application-specific server preference, but always return an address from the supplied pool.
- Keep a finite reconnect limit when startup failure must be surfaced promptly.
- Inspect connection events, error categories, and per-server failure metadata when diagnosing cluster or certificate problems.

## Testing Coverage

The source file contains unit tests for the module's most important invariants, including:

- TLS policy precedence and `tls_optional` behavior.
- Sanitization and validation of discovered `connect_urls` entries.
- Transport and TLS inheritance for discovered servers.
- TLS state promotion and retention across pool changes.
- Preservation of per-server state when a pool is round-tripped.
- WebSocket and non-WebSocket pool validation.
- Certificate-name selection for configured and discovered servers.
- Skipping discovered servers without safe certificate names.
- Certificate diagnostic formatting and truncation.
- Post-PONG `INFO` behavior by server version.
- Default reconnect-delay growth and the four-second cap.

Together, these tests define Connector Management as a security-sensitive state machine rather than a simple list of retry URLs: address identity, transport type, TLS provenance, certificate names, and health history all influence subsequent connection behavior.

## Source Reference

The complete implementation and its tests are maintained in the NATS Rust Client repository:

- [`connector.rs`](https://github.com/flamingo-stack/nats.rs/blob/54d884cad95605a101fd094c89fdea6916a12f28/async-nats/src/connector.rs)

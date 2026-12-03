# Core Connector

The Core Connector module is the connection-orchestration layer of the `async_nats` client used by OpenFrame desktop applications. It maintains the client’s NATS server pool, chooses connection targets, negotiates TCP or WebSocket transports, performs optional TLS and authentication handshakes, discovers cluster members, and coordinates reconnect state with the rest of the client.

The module is implemented in `nats.rs/async-nats/src/connector.rs` in the Flamingo Stack NATS Rust client. The source is consumed through the `async_nats` artifact by the desktop application.

Source: [connector.rs in flamingo-stack/nats.rs](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/connector.rs)

## Module Scope

Core Connector exposes two public data structures and contains the internal connector implementation that uses them:

- `Server` is a snapshot of one server in the connection pool.
- `ReconnectToServer` is the result returned by a reconnect-selection callback.
- `Connector` is the internal stateful engine that validates configuration, selects servers, establishes connections, handles discovery, and reports connection events.

The connector is not a message-routing layer. Once a connection has been established, the client and connection modules use the resulting `Connection` and the negotiated `ServerInfo` to perform protocol operations.

## Architecture Overview

```mermaid
flowchart LR
    Options["Connect Options"] --> Connector["Connector"]
    Addresses["Configured Server Addresses"] --> Connector
    Connector --> Pool["Server Pool"]
    Connector --> Selector["Reconnect Selection"]
    Selector --> Transport["TCP or WebSocket Transport"]
    Transport --> TLS["Optional TLS Handshake"]
    TLS --> Protocol["NATS Protocol Handshake"]
    Protocol --> Connection["Established Connection"]
    Connection --> Info["Server INFO"]
    Info --> Discovery["Cluster Server Discovery"]
    Discovery --> Pool
    Connector --> Events["Client Events and State"]
```

At runtime, the connector sits between client configuration and the protocol connection. It converts configured URLs into a managed pool, applies security and transport rules, and returns a connection only after the initial NATS handshake has completed.

## Core Data Structures

### Server

`Server` describes a server-pool entry as observed by the client. Its fields are:

| Field | Meaning |
| --- | --- |
| `addr` | The server address, including its transport scheme and port information. |
| `failed_attempts` | Consecutive failed attempts for this server. A successful connection resets the value to zero. |
| `did_connect` | Whether the client has ever connected successfully to the server. |
| `is_discovered` | Whether the address was learned from a server’s `connect_urls` rather than configured directly. |
| `last_error` | The most recent connection error for the server, when one exists. |

`Server` is a snapshot. Changing a value in a returned pool entry does not alter the connector’s internal state. Its display representation intentionally uses the sanitized server URL representation supplied by `ServerAddr`.

### ReconnectToServer

`ReconnectToServer` allows a reconnect callback to select a server and optionally control the delay before the attempt:

| Field | Meaning |
| --- | --- |
| `addr` | A server address that must correspond to an entry in the pool snapshot supplied to the callback. |
| `delay` | A custom delay. `None` uses the configured backoff callback, while zero requests an immediate attempt. |

A callback cannot add an arbitrary server. If it returns an address that is not in the current pool, the connector reports the condition and falls back to normal selection.

### Internal Connector State

The internal `Connector` stores:

- The configured and discovered `Vec<Server>` pool.
- `ConnectorOptions`, including TLS, authentication, timeout, ordering, and callback settings.
- Connection-attempt counters and per-server failure state.
- The last received `ServerInfo`.
- Discovered-server metadata keyed by host and port.
- TLS state retained for servers learned through secure connections.
- The currently established server and whether its connection is plaintext or TLS.
- Event and connection-state channels.
- Shared statistics and the negotiated maximum payload.

A discovered server is tracked separately from its visible URL. This lets the connector remember whether it was learned over TLS, which name should be used for certificate verification, and whether a missing TLS verification name has already been logged.

## Connection Lifecycle

The connector’s lifecycle begins with address parsing and configuration validation, continues through server selection and handshake negotiation, and ends with a connected `Connection` or a typed `ConnectError`.

```mermaid
flowchart TD
    Start["Start Connection"] --> Validate["Validate Addresses and TLS Configuration"]
    Validate --> Callback["Ask Reconnect Callback"]
    Callback --> Decision{{"Callback Selected Valid Server?"}}
    Decision -->|"Yes"| Delay["Apply Callback or Backoff Delay"]
    Decision -->|"No"| Order["Shuffle and Rank Pool"]
    Order --> Candidate["Choose Next Eligible Server"]
    Delay --> Candidate
    Candidate --> Resolve["Resolve Server Address"]
    Resolve --> Dial["Open TCP or WebSocket Transport"]
    Dial --> Secure["Apply TLS When Required"]
    Secure --> Info["Read Initial INFO"]
    Info --> Connect["Send CONNECT and PING"]
    Connect --> Pong["Wait for PONG"]
    Pong --> Refresh["Refresh INFO and Discovery"]
    Refresh --> Success["Publish Connected State"]
    Candidate --> Failure["Attempt Fails"]
    Failure --> Retry{{"More Candidates and Attempts Allowed?"}}
    Retry -->|"Yes"| Candidate
    Retry -->|"No"| Error["Return Connect Error"]
```

### Initialization And Validation

`Connector::new` converts `ToServerAddrs` into initial `Server` entries and rejects configuration that cannot succeed before any network attempt is made. Important validation includes:

- `tls_optional()` cannot be combined with `tls_first()`.
- `tls_optional()` cannot be combined with `require_tls(true)`.
- WebSocket URLs require the WebSocket build feature.
- A `ws://` address is rejected when another setting requires TLS; the TLS form is `wss://`.
- TLS-required configurations must have a usable certificate-verification source when platform certificates are unavailable.

The connector records which option or URL caused TLS to be required. That information is used to produce actionable, sanitized error messages later.

### Server Selection

When reconnecting, the connector first invokes the optional reconnect callback with snapshots of the current pool and the last `ServerInfo`. A valid selection must match a pool entry as listed to the callback.

If callback selection is absent or invalid, default selection:

1. Copies the pool.
2. Randomizes order unless `retain_servers_order` is enabled.
3. Sorts entries by `failed_attempts`, preferring healthier servers.
4. Removes discovered TLS servers that have no name suitable for certificate verification.
5. Applies the reconnect-delay callback before each attempt.
6. Stops immediately for authentication or authorization failures, while other connection errors allow the next candidate to be tried.

The default delay is exponential and capped at four seconds. The first two attempts have no delay; later attempts increase from milliseconds until the cap is reached.

### Address Resolution And Transport

For each candidate, the connector resolves the server address and tries each resolved socket address. The connection attempt is bounded by `connection_timeout`.

- NATS and TLS URLs use a TCP stream.
- WebSocket URLs use the WebSocket adapter when the feature is enabled.
- A configured local address can be bound before connecting.
- TCP connections enable `TCP_NODELAY`.
- WebSocket handshake headers are validated, and callback-provided sensitive headers are marked as sensitive.

The transport scheme alone does not always determine the final security mode. A server learned over TLS can retain TLS on future attempts, and global settings such as `tls_first` or `require_tls` can require TLS for the whole pool.

## TLS And Certificate Verification

TLS handling is one of the connector’s primary responsibilities. The connector determines whether TLS is requested, whether the server supports it, and which name must be verified by the TLS client.

### TLS Modes

The relevant modes are:

- **Required before protocol negotiation:** `tls_first` establishes TLS before reading the server’s initial INFO.
- **Negotiated after INFO:** the connector reads INFO first, then upgrades when the client configuration, URL, discovered-server state, or server capabilities require TLS.
- **Optional:** `tls_optional` prevents global TLS settings from forcing every server to use TLS; each server URL or server capability can determine its own mode.
- **WebSocket TLS:** `wss://` uses TLS below WebSocket framing. A `ws://` address cannot be upgraded when the client has globally requested TLS.

TLS configuration can include root certificates, client certificates and keys, a complete Rustls client configuration, a server-name override, and discovered-IP verification behavior.

### Verification Name Rules

The connector computes a verification name for every TLS attempt:

1. `tls_server_name()` overrides all other names.
2. A configured server is verified against the host in its configured URL.
3. A discovered host learned over TLS is verified against its host.
4. A discovered IP learned over TLS inherits the verified name of the reporting server.
5. `verify_discovered_servers_by_ip()` can verify a discovered IP against itself.
6. A discovered hostname learned without TLS has no trusted verification name.

A discovered server that requires TLS but has no safe verification name is skipped before an attempt. The error guidance recommends setting a server name or using discovered-IP verification only when the certificate authority arrangement makes that safe.

```mermaid
flowchart TD
    Address["Candidate Server Address"] --> Override{{"Explicit TLS Server Name?"}}
    Override -->|"Yes"| Explicit["Use Configured Override"]
    Override -->|"No"| Configured{{"Configured Server?"}}
    Configured -->|"Yes"| Host["Use Configured Host"]
    Configured -->|"No"| Learned{{"Learned Over TLS?"}}
    Learned -->|"Hostname"| LearnedHost["Use Learned Hostname"]
    Learned -->|"IP Address"| Reporter["Use Verified Reporter Name"]
    Learned -->|"No"| IPFlag{{"Verify Discovered IP By Address?"}}
    IPFlag -->|"Yes"| IPName["Use IP Address"]
    IPFlag -->|"No"| Missing["Skip Without Verification Name"]
```

Certificate and connection errors remove credentials and query parameters from logged URLs. Certificate-name failures include the expected name and, when Rustls provides them, a bounded list of presented names.

## NATS Protocol Handshake

After the transport and optional TLS handshake, the connector:

1. Reads the server’s initial `INFO` operation.
2. Rejects unexpected operations or a closed connection.
3. Determines whether a TLS upgrade is required or possible.
4. Builds `ConnectInfo` with client metadata, authentication, echo behavior, and protocol capabilities.
5. Signs the server nonce when NKey or JWT authentication is configured.
6. Invokes the dynamic authentication callback, when configured.
7. Sends `CONNECT` followed by `PING`.
8. Answers intervening server `PING` operations and skips `+OK` operations.
9. Waits for `PONG` before returning the established connection.

Authorization violations and authentication failures are surfaced distinctly from ordinary I/O, DNS, timeout, and TLS failures. An authorization violation can trigger the asynchronous `auth_url_callback`, which may replace the server pool with a newly supplied address and retry the connection.

## Server Discovery And Pool Management

NATS server INFO messages can advertise additional cluster addresses through `connect_urls`. The connector turns valid `host:port` entries into discovered `Server` records.

Discovery rules include:

- Entries containing a scheme, path, query, fragment, or malformed host and port are ignored.
- Credentials in advertised entries are discarded; the client’s own authentication is used.
- A discovered server inherits the transport family of the reporting connection.
- A server first learned over TLS permanently gains TLS until it is removed from the relevant pool or discovery set.
- An already configured server is not duplicated by discovery.
- Empty discovery lists do not erase the current discovery state.
- A later INFO can replace the discovered set while preserving configured servers and the current server.

`set_server_pool` replaces the pool while preserving failure and connection state for entries whose exact listed address remains present. It rejects empty pools and mixed WebSocket and non-WebSocket schemes. A server omitted from a replacement pool loses the learned state associated with that pool; if it is later rediscovered, it is learned again under the new report.

```mermaid
sequenceDiagram
    participant Client as Client
    participant Connector as Connector
    participant Seed as NATS Server
    participant Node as Discovered Server
    Client->>Connector: Connect with seed pool
    Connector->>Seed: Open transport and perform handshake
    Seed-->>Connector: INFO with connect_urls
    Connector->>Connector: Validate and add discovered addresses
    Connector-->>Client: Connected state and Connection
    Seed-->>Connector: Later INFO with updated connect_urls
    Connector->>Connector: Replace stale discovered entries
    Connector->>Node: Select node on reconnect
    Node-->>Connector: INFO, CONNECT, and PONG
    Connector-->>Client: Updated connected state
```

## Reconnection And State Reporting

Successful connections reset the global attempt counter, increment connection statistics, update the maximum payload, store the latest `ServerInfo`, mark the selected server as connected, and clear its failure metadata. The connector emits a connected event and updates the shared connection state to `Connected`.

Failures increment the selected server’s `failed_attempts` and store the error text. The connector emits client-error events for connection failures, invalid callback selections, and maximum-reconnect exhaustion. TLS failures are logged with their detailed sanitized text; other failures are reported using their error kind where server-provided text could be unsafe to expose directly.

The connector also handles server lifecycle signals:

- A server entering lame-duck mode produces a `LameDuckMode` event when the relevant INFO is received.
- A server’s advertised maximum payload replaces the shared payload limit.
- A server’s updated discovery list replaces the active discovered set after a successful connection or later INFO.

## Error Handling And Diagnostics

The module uses typed error categories such as configuration, DNS, I/O, timeout, TLS, authentication, authorization, server parsing, and maximum reconnects. This allows callers to distinguish retryable transport failures from configuration or credential failures.

Diagnostic behavior is intentionally defensive:

- Usernames, passwords, and URL query tokens are removed from error URLs.
- Server-selected text is escaped and truncated before being logged.
- TLS errors identify the setting that requested TLS when possible.
- Missing certificate names explain the relevant remediation without suggesting that verification be disabled.
- Invalid discovered addresses are logged and ignored rather than allowed to corrupt the pool.

## Testing Coverage

The source file contains focused tests for the connector’s policy boundaries, including:

- TLS-request precedence and `tls_optional` behavior.
- Parsing and sanitization of discovered `host:port` entries.
- Preservation and loss of TLS state across discovery and pool replacement.
- Server-state preservation when a pool is round-tripped.
- WebSocket and non-WebSocket pool constraints.
- Certificate verification names for configured and discovered servers.
- Skipping discovered servers without safe TLS names.
- Sanitization and truncation of diagnostic output.
- INFO behavior for NATS server versions before and after 2.12.0.
- Reconnect backoff timing and its four-second cap.

These tests emphasize security invariants and pool-state transitions rather than only successful connection paths.

## Operational Considerations

When integrating or troubleshooting Core Connector:

- Prefer stable hostnames in configured server URLs when certificates are hostname-based.
- Configure trusted roots explicitly when the build does not provide native certificates.
- Use `tls_server_name()` when a cluster’s advertised address differs from its certificate name.
- Treat `verify_discovered_servers_by_ip()` as a narrowly scoped option; it changes hostname verification semantics for discovered IP addresses.
- Keep WebSocket server pools separate from TCP/NATS pools.
- Use the reconnect callback for policy-driven selection, but always return an address from the supplied pool snapshot.
- Review `last_error`, `failed_attempts`, and `did_connect` from `Server` snapshots when diagnosing failover behavior.

## Relationship To The Surrounding Client

Core Connector depends on the NATS client’s authentication, connection, options, TLS, protocol, statistics, and server-address abstractions. It supplies the established connection and server metadata to higher-level client code, while event and state channels communicate connection progress to consumers.

The module is therefore the boundary where application-level connection policy becomes concrete network behavior: server selection, DNS resolution, transport setup, TLS verification, NATS authentication, discovery, and reconnect accounting are all coordinated here.

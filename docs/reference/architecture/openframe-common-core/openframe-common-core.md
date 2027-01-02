# Openframe Common Core

Openframe Common Core is the shared Rust support layer used by OpenFrame desktop applications. In this repository, it is consumed from the `openframe_common` artifact supplied by the OpenFrame OSS Library at version `v0.0.77`. The module concentrates cross-platform concerns that must behave consistently across the desktop agent and its host operating system:

- Authentication-token inspection and encrypted token persistence.
- Chat configuration exchanged with the local agent.
- WebSocket connection URL construction, authorization headers, token redaction, and reconnect backoff.
- Platform notifications for macOS and Windows.
- A small protocol message describing an installed agent.

The implementation is defined in the OpenFrame OSS Library rather than this repository. The source links in this document point to the pinned library revision recorded in the component metadata.

## Architecture Overview

Openframe Common Core is organized around platform-neutral primitives with operating-system adapters at the notification boundary. Authentication and connection helpers prepare secure inputs for the desktop runtime, while chat settings and protocol messages provide serialized contracts between processes.

```mermaid
flowchart LR
    App["OpenFrame Desktop Application"] --> Common["Openframe Common Core"]
    Common --> Auth["Authentication Utilities"]
    Common --> Connect["Connection Utilities"]
    Common --> Chat["Chat Configuration"]
    Common --> Notify["Notification Abstraction"]
    Common --> Protocol["Installed Agent Protocol"]
    Connect --> Gateway["WebSocket NATS Gateway"]
    Chat --> Local["Local Chat Channel"]
    Notify --> Mac["macOS User Notifications"]
    Notify --> Windows["Windows Toast Notifications"]
```

### Runtime Boundaries

| Boundary | Responsibility | Main Components |
| --- | --- | --- |
| Token boundary | Read JWT lifetime metadata and encrypt or decrypt shared tokens | `JwtTimes`, `token_times_unix`, `encrypt`, `decrypt` |
| Connection boundary | Convert an HTTP server origin into the NATS WebSocket endpoint and apply retry policy | `build_connect_url`, `auth_headers`, `reconnect_delay` |
| Local IPC boundary | Describe the server and machine identity used by the local chat channel | `ChatSettings`, platform-specific `ENDPOINT` |
| OS notification boundary | Install handlers, request permission, post, update, and remove notifications | `notify::macos`, `notify::windows`, `notify::toast` |
| Agent protocol boundary | Serialize installed-agent identity and version information | `InstalledAgentMessage` |

## Authentication And Token Handling

### JWT Time Claims

`JwtTimes` represents the `exp` claim and an optional `iat` claim as Unix timestamps in seconds. `token_times_unix` performs deliberately limited parsing: it requires exactly three dot-separated JWT sections, decodes only the payload with URL-safe base64 without padding, and deserializes the JSON claims. It does not validate the signature and therefore must be used only for non-authoritative metadata such as estimating token lifetime.

`JwtTimes::ttl_secs` returns `exp - iat` only when `iat` exists, subtraction does not overflow, and the resulting lifetime is positive. A token without `iat`, an expired or malformed interval, or an arithmetic overflow produces no lifetime.

```rust
let times = token_times_unix(token);
let lifetime = times.and_then(|claims| claims.ttl_secs());
```

This helper should never be treated as an authentication check. Signature verification and authorization remain responsibilities of the service that accepts the token.

Source: [`jwt.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/auth/jwt.rs)

### Shared-Token Encryption

`encrypt` and `decrypt` use AES-256-GCM. Encryption generates a fresh 12-byte nonce with `OsRng`, encrypts the UTF-8 plaintext, prefixes the nonce to the ciphertext, and returns standard base64. Decryption reverses that representation, rejects values shorter than the nonce, authenticates the ciphertext through AES-GCM, and converts the result to UTF-8.

The API accepts the key as a byte slice, so callers must provide a valid AES-256 key. The library currently exposes a placeholder constant key and filename in the source with a TODO to replace the key with a generated value. Production callers should treat key management as an application responsibility and must not log plaintext, keys, or decrypted token values.

```mermaid
sequenceDiagram
    participant App as "Desktop Application"
    participant Crypto as "AES-GCM Helpers"
    participant File as "Encrypted Token Storage"

    App->>Crypto: encrypt key and token
    Crypto->>Crypto: Generate random 12-byte nonce
    Crypto-->>App: Base64 nonce plus ciphertext
    App->>File: Persist encrypted value
    File-->>App: Read encrypted value
    App->>Crypto: decrypt key and encoded value
    Crypto->>Crypto: Authenticate and decrypt
    Crypto-->>App: UTF-8 token or error
```

Source: [`shared_token.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/auth/shared_token.rs)

## Connection Management

The connection helpers define the connection contract used to reach the NATS-over-WebSocket gateway.

### URL Construction

`build_connect_url` maps an `http://` origin to `ws://` and all other inputs, including `https://`, to `wss://`. It removes the input scheme when present, trims trailing slashes, and appends `/ws/nats-api`. The function does not perform DNS, certificate, or endpoint validation; those checks occur when the WebSocket client connects.

### Authorization Headers

`auth_headers` returns an empty header map for an empty token. Otherwise, it creates a `Bearer` authorization value and marks the header sensitive before inserting it. Invalid header values are ignored rather than returned as an error, which keeps the helper non-failing but means callers should validate unusual token content earlier.

### Redaction And Retry Policy

`mask_token` exposes only the first and last four characters for tokens longer than eight characters and replaces shorter tokens with `****`. `backoff_ms` applies capped exponential backoff from one second to thirty seconds. `reconnect_delay` uses three fast retries at a 200-millisecond base and then applies the capped backoff, with random jitter between 50% and 100% of the selected delay.

```mermaid
flowchart TD
    Start["Connection Attempt"] --> Fast{{"Attempt is within first three retries?"}}
    Fast -->|"Yes"| FastDelay["Use 200 ms base delay"]
    Fast -->|"No"| Exponential["Use capped exponential backoff"]
    FastDelay --> Jitter["Apply 50% to 100% random jitter"]
    Exponential --> Jitter
    Jitter --> Retry["Retry WebSocket Connection"]
    Retry --> Start
```

Source: [`connect.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/connect.rs)

## Chat Channel Contract

`ChatSettings` is a serializable, camel-case JSON structure containing a device token, server URL, and machine ID. It represents the agent's complete chat connection configuration and is intended to be sent over a fixed local IPC endpoint:

- macOS: `/var/run/openframe/chat.sock`
- Windows: `ProtectedPrefix` named pipe under the OpenFrame administrator namespace

Its custom `Debug` implementation always replaces the token with `<redacted>`, while retaining the server URL and machine ID for diagnostics. This makes structured logging safer, but callers must still avoid logging the serialized settings object because serialization includes the token.

Source: [`chat_channel.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/chat_channel.rs)

## Notification System

The notification module provides a common error type and platform-specific implementations. `notify::Error` distinguishes unavailable notification support, duplicate installation, operating-system failures, and I/O failures. `truncate` limits text by Unicode scalar values and appends an ellipsis when truncation is needed. The shared body limit is 140 characters.

```mermaid
flowchart TD
    Request["Notification Request"] --> Select{{"Which operating system?"}}
    Select -->|"macOS"| MacAdapter["macOS User Notification Adapter"]
    Select -->|"Windows"| WindowsAdapter["Windows Toast Adapter"]
    Select -->|"Other or unavailable"| Error["Unavailable Error"]
    MacAdapter --> Present["Display or Handle Action"]
    WindowsAdapter --> Present
```

Source: [`notify.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/notify.rs)

### macOS Notifications

The macOS adapter wraps `UNUserNotificationCenter` and exposes data structures for categories, actions, text input, notification content, and presentation style.

- `install` registers one process-wide delegate, installs categories, and rejects installation when the application has no bundle identifier or a delegate was already installed.
- `request_authorization` asks for alert and sound permission and reports the result asynchronously.
- `post` creates an immediate notification with title, optional body, category, optional thread, and string user information.
- `remove` clears both pending and delivered notifications by identifier.
- `Delivered` and `Response` expose safe accessors for category, title, user information, action identifier, text input, and the originating notification.
- Presentation callbacks can select a banner or a banner plus notification list entry.

The delegate is retained in a process-wide `OnceLock`, so installation is intentionally singleton-like. Applications should install it during startup and register all categories before posting notifications.

Source: [`notify/macos.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/notify/macos.rs)

### Windows Toast Notifications

The Windows adapter renders toast XML through the Windows Runtime notification APIs. `toast::Toast::render` builds a toast document with escaped XML content, optional body, progress values, text input, and actions. Action activation can be protocol-based or background-based, and button hints can mark actions as successful or critical.

The Windows implementation then provides:

- `show` to parse and display a toast, optionally tagging it for replacement and attaching progress data.
- `update_progress` to update a tagged toast and distinguish applied updates from missing notifications.
- `remove` and `clear` to remove grouped notifications or an application's complete history.
- `register_app_id` to configure the Windows AppUserModelId registry entry.
- `register_url_scheme` to register a per-user URL protocol launcher.
- `ensure_icon` to write icon bytes atomically only when the existing file differs.

Tags and groups are clamped to 64 characters before being sent to Windows. Progress values are formatted to three decimal places and carry a monotonically supplied sequence number.

Sources: [`notify/toast.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/notify/toast.rs) and [`notify/windows.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/notify/windows.rs)

## Installed Agent Protocol

`InstalledAgentMessage` is a camel-case JSON message with two fields:

- `agentType`, identifying the installed agent kind.
- `version`, identifying the installed agent version.

It derives Serde serialization and deserialization and is intentionally small so it can be exchanged by installers, discovery code, or local management processes without coupling them to the rest of the common runtime.

Source: [`protocol.rs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/clients/openframe-common/src/protocol.rs)

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Desktop as "Desktop Runtime"
    participant Common as "Openframe Common Core"
    participant Gateway as "NATS WebSocket Gateway"
    participant OS as "Operating System"

    Desktop->>Common: Load or receive ChatSettings
    Common->>Common: Build secure WebSocket URL and headers
    Common->>Gateway: Connect with bearer authorization
    Gateway-->>Common: Chat or agent events
    Common->>Common: Calculate reconnect delay after failure
    Common->>OS: Post notification for user-visible event
    OS-->>Desktop: User action or notification result
```

## Security And Reliability Considerations

1. **JWT parsing is not verification.** `token_times_unix` reads claims without checking a signature. Use it only for hints such as refresh scheduling.
2. **Protect encryption keys.** AES-GCM provides confidentiality and integrity only when the key is secret and managed securely. The source's placeholder key must not be treated as production key management.
3. **Avoid token logging.** Use `mask_token` for diagnostics and rely on `ChatSettings`'s redacted `Debug` implementation. Do not log serialized settings or authorization headers.
4. **Treat notification content as untrusted input.** The Windows toast renderer escapes XML text, attributes, and action values. Preserve that boundary if adding new notification fields.
5. **Expect platform availability failures.** macOS notification installation requires a bundle identifier, and Windows registration depends on user-level registry and notification services.
6. **Use bounded retries.** The reconnect policy adds jitter and caps exponential growth, reducing synchronized retry storms while allowing eventual recovery.

## Component Inventory

| Source File | Core Responsibility | Key Components |
| --- | --- | --- |
| `auth/jwt.rs` | JWT time-claim inspection | `JwtTimes`, `token_times_unix`, `ttl_secs` |
| `auth/shared_token.rs` | AES-256-GCM token encryption | `encrypt`, `decrypt` |
| `chat_channel.rs` | Local chat settings and IPC endpoint | `ChatSettings` |
| `connect.rs` | WebSocket endpoint and reconnect policy | `build_connect_url`, `auth_headers`, `mask_token`, `backoff_ms`, `reconnect_delay` |
| `notify.rs` | Shared notification errors and text handling | `Error`, `truncate` |
| `notify/macos.rs` | macOS notification center integration | `install`, `request_authorization`, `post`, `remove`, notification response types |
| `notify/toast.rs` | Platform-neutral Windows toast XML model | `Toast`, `Action`, `Input`, `render` |
| `notify/windows.rs` | Windows toast display and registration | `show`, `update_progress`, `remove`, `clear`, registration helpers |
| `protocol.rs` | Installed-agent wire message | `InstalledAgentMessage` |

## Maintenance Guidance

When extending Openframe Common Core, preserve the separation between portable data models and operating-system adapters. Add serialization tests for wire contracts, boundary tests for malformed tokens and retry limits, and platform tests for notification registration and escaping. Changes affecting `openframe_common` should be checked against the consuming desktop application because this repository records the library as a pinned upstream artifact rather than defining these Rust sources locally.

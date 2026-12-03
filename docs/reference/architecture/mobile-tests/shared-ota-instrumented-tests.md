# Shared Ota Instrumented Tests

## Introduction

The Shared Ota Instrumented Tests module provides shared support for instrumented over-the-air update tests. The supplied core component is the `Auth::new` constructor from the `async_nats` Rust client. It creates a fresh, default authentication value that can be passed into NATS connection or test setup code.

This module is intentionally small in the supplied component set. It does not define an OTA workflow, update transport, device state machine, or test assertions itself. Instead, it exposes a reusable authentication initialization point for test code that exercises OTA behavior through NATS.

## Module Scope

The module belongs to the `mobile-tests` area and is a sibling of the Update Store Instrumented Tests module. Its available component comes from the external NATS Rust client rather than from this repository's application-specific source.

The runtime ownership chain is:

- **Shared Ota Instrumented Tests**: consumes the authentication constructor during test setup.
- **OpenFrame OSS Frontend desktop application**: runs the Rust-side application and instrumented test environment under `apps/desktop/src-tauri`.
- **NATS Rust Client**: supplies the `async_nats` authentication type and constructor.

The repository ecosystem records `async_nats` as a Cargo dependency supplied by the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). The component source is available in [`async-nats/src/auth.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/auth.rs).

## Architecture Overview

The module is a thin test-support boundary around NATS authentication initialization. The constructor does not connect to a server and does not perform authentication by itself. It only produces the default `Auth` value that later connection code may configure or consume.

```mermaid
flowchart LR
    TestHarness["OTA Instrumented Test Harness"] -->|"creates test authentication"| AuthCtor["Auth::new"]
    AuthCtor -->|"returns default Auth"| AuthValue["NATS Auth Value"]
    AuthValue -->|"supplied to connection setup"| NatsClient["async_nats Client Setup"]
    NatsClient -->|"used by desktop test runtime"| DesktopRuntime["Desktop Rust Runtime"]
```

## Core Component

### Auth::new

`Auth::new` is an associated Rust function on the `async_nats::Auth` type.

```rust
pub fn new() -> Auth {
    Auth::default()
}
```

Its behavior is deliberately simple:

1. Invoke the `Default` implementation for `Auth`.
2. Return a new `Auth` value.
3. Leave all authentication fields in their default state.

The `Auth` structure contains optional fields for JWT, NKey, a signature, username, password, and token. The constructor does not accept arguments, select a credential mode, read environment variables, or contact NATS.

## Authentication State

The returned value is an empty authentication configuration until the caller populates one or more fields. The available fields in the supplied source are:

| Field | Type | Purpose |
| --- | --- | --- |
| `jwt` | `Option<String>` | Optional JWT credential. |
| `nkey` | `Option<String>` | Optional NKey credential. |
| `signature_callback` | Internal callback type | Optional callback used by the client to produce a signature. |
| `signature` | `Option<Vec<u8>>` | Optional signature bytes. |
| `username` | `Option<String>` | Optional username credential. |
| `password` | `Option<String>` | Optional password credential. |
| `token` | `Option<String>` | Optional token credential. |

The structure derives `Clone` and `Default`, so callers can create independent authentication values and clone them when test setup requires separate connection options.

## Construction Flow

The following flow describes the behavior that is directly supported by the supplied component. Credential population and connection establishment occur outside `Auth::new`.

```mermaid
flowchart TD
    Start["Instrumented Test Starts"] --> Construct["Call Auth::new"]
    Construct --> DefaultAuth["Invoke Auth::default"]
    DefaultAuth --> EmptyState["Return Auth With Default Optional Fields"]
    EmptyState --> Configure["Optional Caller Configuration"]
    Configure --> Connection["Pass Auth To NATS Connection Setup"]
    Connection --> TestOperation["Run OTA Test Operation"]
```

## Component Interaction

`Auth::new` has no dependencies beyond the `Auth` type's own `Default` implementation. It also has no observable side effects in the supplied implementation. The interaction is therefore value-oriented rather than service-oriented.

```mermaid
sequenceDiagram
    participant Test as Instrumented Test
    participant Auth as async_nats::Auth
    participant Setup as NATS Setup

    Test->>Auth: Call new()
    Auth-->>Test: Return default Auth
    Test->>Test: Optionally populate credentials
    Test->>Setup: Provide Auth to connection configuration
    Setup-->>Test: Continue test setup
```

## Data Flow

The authentication value flows from test setup into the NATS client configuration. No credential source is selected by this module, and no secret is generated or persisted by the constructor.

```mermaid
flowchart LR
    TestCode["Instrumented Test Code"] -->|"constructor call"| DefaultValue["Default Auth"]
    DefaultValue -->|"optional field updates"| ConfiguredValue["Configured Auth"]
    ConfiguredValue -->|"connection option"| NatsTransport["NATS Transport"]
    NatsTransport -->|"messaging used by test"| OtaScenario["OTA Scenario"]
```

## Relationship To OTA Testing

The component supports OTA tests indirectly:

- A test can start from a predictable authentication state.
- The test can configure credentials only when its NATS environment requires them.
- The same construction path can be reused across test cases.
- Authentication setup remains separate from OTA assertions and update logic.

The supplied source does not show the OTA subjects, message schemas, update-store behavior, device fixtures, or test assertions. Those concerns should be documented from their respective components when available rather than inferred from `Auth::new`.

## Error And Side-Effect Behavior

`Auth::new` does not return a `Result` and does not expose an error path. It also does not perform I/O. In particular, it does not:

- connect to a NATS server;
- validate credentials;
- read configuration files or environment variables;
- contact an OTA service;
- publish or subscribe to a subject; or
- mutate shared state.

Any errors related to invalid credentials, connection setup, authorization, or OTA message handling occur after this constructor returns and belong to the consuming NATS or test code.

## Testing Considerations

Tests using this component should treat the returned value as an initial configuration object. Recommended boundaries are:

1. Verify that construction is deterministic and does not require a live NATS server.
2. Configure credentials explicitly in tests that exercise authenticated connections.
3. Keep connection failures separate from constructor-level tests.
4. Avoid placing real credentials in fixtures when a mock or local NATS configuration is sufficient.
5. Test OTA message behavior independently from authentication object construction.

Because the supplied component is a direct delegation to `Auth::default`, most meaningful integration coverage belongs at the NATS connection boundary and in the OTA test scenarios that consume the resulting configuration.

## Dependency And Ownership Summary

| Area | Responsibility | Source |
| --- | --- | --- |
| Shared Ota Instrumented Tests | Reuse authentication initialization in OTA test setup. | This module's supplied component context |
| `Auth::new` | Construct a default authentication value. | [NATS Rust Client `auth.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/auth.rs) |
| `Auth::default` | Provide the default values for all authentication fields. | NATS Rust Client implementation |
| NATS connection setup | Consume authentication configuration and establish client behavior. | NATS Rust Client and consuming desktop runtime |
| OTA test scenario | Exercise update-related behavior after setup. | Consumer-specific test code |

## Operational Boundaries

Shared Ota Instrumented Tests should be understood as test infrastructure, not as a production authentication service. Its boundary ends after a default `Auth` value is created and made available to the caller. Credential policy, secret management, NATS server availability, and OTA scenario orchestration remain responsibilities of the consuming test and runtime layers.

## Source Reference

- [NATS Rust Client `async-nats/src/auth.rs`](https://github.com/flamingo-stack/nats.rs/blob/6945aea2c52311ab0049bb83a5b07e79924ec94e/async-nats/src/auth.rs)

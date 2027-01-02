# Random Id

The Random Id module provides the shared identifier generator used by OpenFrame frontend applications. It exposes one function, `randomId`, which returns a version 4 UUID-shaped string across browser, webview, and server runtimes.

The implementation belongs to the OpenFrame frontend core library and is consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The pinned package reference recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Purpose

Random Id centralizes UUID generation so callers do not need to implement runtime-specific fallbacks. It is intended for identifiers created at runtime, including optimistic rows, form attempts, and anonymous viewer records.

The module prioritizes cryptographically strong browser or server randomness when available, while preserving the version 4 UUID format in older or constrained runtimes.

## Public API

### `randomId`

```typescript
function randomId(): string
```

Returns a string with the canonical UUID layout:

```text
xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
```

The function does not accept arguments and does not maintain state between calls.

## Architecture Overview

Random Id is a deliberately small utility at the boundary between application code and runtime-provided randomness. Application features call the library function rather than selecting a randomness API themselves.

```mermaid
flowchart LR
    AppCode["OpenFrame application code"] --> RandomId["randomId utility"]
    RandomId --> UUIDApi["crypto.randomUUID"]
    RandomId --> RandomValues["crypto.getRandomValues"]
    RandomId --> MathRandom["Math.random fallback"]
    RandomId --> UUIDString["Version 4 UUID string"]
```

The source implementation is in the OpenFrame OSS Library: [random-id.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/random-id.ts).

## Runtime Selection Strategy

The implementation checks available capabilities in descending order of preference:

1. If `crypto.randomUUID` exists, it delegates UUID generation to that API.
2. Otherwise, if `crypto.getRandomValues` exists, it creates 16 random bytes and applies RFC 4122 version 4 and variant bits.
3. If no `crypto` object is available, it uses `Math.random` to preserve the UUID shape and required version and variant markers.

```mermaid
flowchart TD
    Start["Call randomId"] --> HasCrypto{{"Is crypto available?"}}
    HasCrypto -->|"No"| WeakFallback["Generate with Math.random"]
    HasCrypto -->|"Yes"| HasUuid{{"Is crypto.randomUUID available?"}}
    HasUuid -->|"Yes"| NativeUuid["Return native UUID"]
    HasUuid -->|"No"| HasValues{{"Is crypto.getRandomValues available?"}}
    HasValues -->|"Yes"| RandomBytes["Fill 16 random bytes"]
    HasValues -->|"No"| WeakFallback
    RandomBytes --> SetBits["Set version 4 and variant bits"]
    SetBits --> FormatBytes["Format bytes as hexadecimal UUID"]
    WeakFallback --> FormatFallback["Replace UUID template characters"]
    NativeUuid --> Result["Return UUID string"]
    FormatBytes --> Result
    FormatFallback --> Result
```

## UUID Construction

### Native UUID Path

When `crypto.randomUUID` is available, `randomId` returns the value produced by the runtime. This is the preferred path because the runtime owns both random-byte generation and UUID formatting.

### Random-Byte Path

For runtimes that expose `crypto.getRandomValues` but not `crypto.randomUUID`, the function:

1. Allocates a 16-byte `Uint8Array`.
2. Fills it with runtime-provided random values.
3. Sets the high nibble of byte 6 to `4`, identifying a version 4 UUID.
4. Sets the two most significant bits of byte 8 to `10`, identifying the RFC 4122 variant.
5. Converts every byte to two hexadecimal characters.
6. Inserts hyphens after the 8th, 12th, 16th, and 20th hexadecimal characters.

```mermaid
sequenceDiagram
    participant Caller as Application caller
    participant Utility as randomId
    participant Crypto as Web Crypto API
    Caller->>Utility: Call randomId()
    Utility->>Crypto: getRandomValues(16 bytes)
    Crypto-->>Utility: Random byte array
    Utility->>Utility: Set UUID version and variant bits
    Utility->>Utility: Convert bytes and insert hyphens
    Utility-->>Caller: Version 4 UUID string
```

### No-Crypto Path

If the runtime has no `crypto` object, the function uses a template containing `x` and `y` placeholders. Each placeholder is replaced with a hexadecimal nibble generated from `Math.random`.

The template fixes the version nibble at `4` and constrains the variant nibble to the RFC 4122 range. This preserves compatibility with callers that validate UUID shape or use the initial hexadecimal characters, but it does not provide the same randomness guarantees as the Web Crypto paths.

## Data Flow and Invariants

```mermaid
flowchart TD
    Input["No input"] --> Capability["Inspect runtime capabilities"]
    Capability --> SecurePath["Use native UUID or random bytes"]
    Capability --> CompatibilityPath["Use Math.random template"]
    SecurePath --> VersionInvariant["Version nibble is 4"]
    SecurePath --> VariantInvariant["Variant bits are RFC 4122"]
    CompatibilityPath --> VersionInvariant
    CompatibilityPath --> VariantInvariant
    VersionInvariant --> Output["Canonical UUID-shaped string"]
    VariantInvariant --> Output
```

The implementation maintains these observable invariants:

- Every successful result is a string.
- Every result follows the five-group UUID layout separated by hyphens.
- The third group identifies version 4.
- The fourth group uses the RFC 4122 variant range.
- The function has no caller-supplied configuration and no mutable module state.

## Integration Guidance

Use `randomId` when a frontend feature needs an identifier generated locally before a server-generated identifier is available. Typical uses include:

- Temporary keys for optimistic UI rows.
- Form-attempt identifiers.
- Anonymous viewer or session-adjacent identifiers.
- Correlation values for client-created records where a UUID-shaped value is expected.

Prefer server-issued identifiers for durable persistence, authorization, or security-sensitive identity. The fallback path is a compatibility mechanism, not a replacement for a server-side identity or secret generator.

## Compatibility and Security Considerations

The utility is designed to run in three runtime classes:

| Runtime capability | Generation method | Randomness characteristic |
| --- | --- | --- |
| `crypto.randomUUID` | Native UUID generation | Preferred runtime-provided implementation |
| `crypto.getRandomValues` | Random bytes plus UUID bit normalization | Cryptographically strong random bytes, formatted by the utility |
| No `crypto` object | `Math.random` template replacement | Weaker randomness; UUID shape is preserved for compatibility |

Do not use the no-crypto result as a password, bearer token, signing key, or other secret. If uniqueness or unpredictability is security-critical, require a cryptographically secure runtime or obtain the value from a trusted server.

## Failure and Edge-Case Behavior

The function has no explicit error handling or error return type. Its behavior is capability-driven:

- An unavailable `crypto.randomUUID` does not fail the call; the implementation checks the next available capability.
- An unavailable `crypto.getRandomValues` does not fail the call; the implementation uses the template fallback.
- A runtime without `crypto` still receives a UUID-shaped result.

This makes the API convenient for shared code that can execute in browser, webview, and server contexts, while placing responsibility on callers to choose an appropriate identifier source for their security requirements.

## Maintenance Notes

Changes to this module should preserve the following contracts:

1. Keep `randomId` argument-free unless all consumers are intentionally migrated.
2. Preserve the string return type and canonical UUID grouping.
3. Preserve version 4 and RFC 4122 variant markers on every generation path.
4. Keep the strongest available runtime capability first in the selection order.
5. Do not silently treat the `Math.random` fallback as cryptographically secure.
6. Update the library source and its published package together when changing the implementation.

## Source and Ownership

Random Id is supplied by the upstream OpenFrame OSS Library rather than defined directly in this frontend repository. Refer to the verified upstream source for implementation-level changes:

- [OpenFrame OSS Library `random-id.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/random-id.ts)

This repository consumes the utility through the `@flamingo-stack/openframe-frontend-core` dependency.

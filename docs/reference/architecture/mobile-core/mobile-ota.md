# Mobile OTA

The Mobile OTA module implements the Android-side policy and validation primitives for secure over-the-air web bundle updates. It does not perform network I/O itself. Instead, it supplies deterministic helpers for validating release metadata, authenticating signed manifests, checking bundle content, copying the built-in runtime environment into staged HTML, managing trial and rollback state, and removing obsolete bundle directories.

The implementation lives in the Android package `ai.openframe.mobile.ota` under `apps/mobile/android/app/src/main/java`. Its design favors strict parsing, bounded input handling, immutable state transitions, and decisions that can be tested without filesystem or network access.

## Responsibilities

The module covers five related concerns:

- **Release identity and encoding:** `Version`, `Bytes`, and `Base64Strict` define the accepted version, byte, digest, and Base64 representations.
- **Manifest authentication:** `Manifest` and `OtaKeys` validate the signed envelope, authenticate it with a pinned P-256 key, and validate the release payload.
- **Bundle preparation:** `EnvCopy` transfers the binary's environment script into the downloaded bundle without allowing the bundle to provide its own environment.
- **Lifecycle state:** `OtaState` records the active bundle, pending trial, attempts, and versions that must not be retried.
- **Filesystem cleanup:** `BundleRemoval` deletes bundle contents in an order that removes the root `index.html` first and directories last.

## Architecture Overview

```mermaid
flowchart TD
    Release["Signed OTA release"] --> Manifest["Manifest verification"]
    Keys["Pinned P-256 public keys"] --> Manifest
    Manifest --> Payload["Validated payload"]
    Payload --> Download["Bundle download and staging"]
    Builtin["Built-in index.html"] --> Env["Environment transfer"]
    Download --> Env
    Env --> Bundle["Usable OTA bundle"]
    Bundle --> State["Trial and rollback state"]
    State --> Boot["Boot selection"]
    Boot --> WebView["WebView bundle"]
    State --> Cleanup["Stale bundle cleanup"]
    Cleanup --> Removal["Bundle removal"]
```

The module boundary is intentionally narrow. Manifest verification establishes what may be downloaded; the surrounding updater is responsible for retrieving and unpacking the artifact. `EnvCopy` then makes the staged page inherit the environment of the installed binary. `OtaState` determines whether that bundle is tried, confirmed, reverted, or avoided in the future.

## Component Relationships

```mermaid
flowchart LR
    Version["Version"] --> Manifest["Manifest"]
    Bytes["Bytes"] --> Base64["Base64Strict"]
    Bytes --> Keys["OtaKeys"]
    Base64 --> Manifest
    Keys --> Manifest
    Json["Json parser"] --> Manifest
    Json --> State["OtaState"]
    Version --> State
    Bytes --> Env["EnvCopy"]
    State --> Removal["BundleRemoval"]
    Error["OtaError"] -.-> Manifest
    Error -.-> Env
```

`Json` and `OtaError` are package-level support types used by the core classes. The manifest and state formats are parsed with the same strict JSON implementation, while `OtaError.Code` gives callers a stable classification for refusal, retry, and content-related failures.

## Release Representation

### Version

`Version.isValid` accepts exactly three dot-separated ASCII decimal components: `x.y.z`. Each component is either `0` or a non-zero digit followed by at most eight additional digits. Leading zeroes, signs, suffixes, Unicode digits, and missing components are rejected. `Version.compare` compares the three numeric components in order and throws `IllegalArgumentException` if either input is invalid.

This format is used for manifest versions, state entries, and generated bundle names. `Manifest.bundleName` maps a version to `openframe-mobile-x.y.z.tar.xz`.

### Bytes

`Bytes` centralizes low-level byte operations:

- `ascii` encodes fixed protocol markers as US-ASCII.
- `hex` produces lowercase hexadecimal output.
- `sha256` creates the digest used for artifact and key identity checks.
- `readAtMost` reads an `InputStream` into memory while returning `null` as soon as the configured byte limit is exceeded.
- `indexOf` performs a simple byte-array search used by HTML and key-format checks.

`readAtMost` is deliberately compatible with the application's minimum Android API rather than relying on newer `InputStream` convenience methods.

### Base64Strict

`Base64Strict.decode` accepts only canonical standard Base64:

- The length must be a multiple of four.
- Only the standard alphabet is accepted.
- Padding is limited to the final quantum.
- Unused bits in a padded final quantum must be zero.
- Whitespace and alternate alphabets are rejected.

Invalid input returns `null`; an empty string decodes to an empty byte array. This is stricter than the permissive behavior of common Android and Java Base64 decoders and prevents multiple textual encodings of the same signed bytes.

## Manifest Authentication

`Manifest.verify` performs validation in a fixed sequence:

1. Parse the outer manifest as a JSON object.
2. Read the string fields `keyId`, `payload`, and `signature`.
3. Decode the payload and signature with canonical Base64.
4. Find the public key by `keyId` in the build's pinned key map.
5. Require the signature to use the strict DER encoding accepted by this module.
6. Verify the payload with `SHA256withECDSA`.
7. Parse and validate the decoded payload.

Unknown fields are ignored after the required structure is accepted. This allows additive metadata without changing the update decision, while all fields that control the artifact identity remain constrained.

```mermaid
sequenceDiagram
    participant Updater
    participant Manifest
    participant Keys
    participant Crypto
    participant Json
    Updater->>Manifest: verify(manifest, keys)
    Manifest->>Json: Parse envelope
    Manifest->>Manifest: Decode canonical Base64
    Manifest->>Keys: Resolve keyId
    Keys-->>Manifest: Pinned public key
    Manifest->>Crypto: Verify SHA256withECDSA
    Crypto-->>Manifest: Signature result
    Manifest->>Json: Parse signed payload
    Manifest-->>Updater: Validated Payload or OtaError
```

### Payload Rules

The signed payload must satisfy all of the following rules:

| Field | Requirement |
| --- | --- |
| `format` | JSON number whose exact text is `1` |
| `version` | Valid `x.y.z` version |
| `bridgeLevel` | Whole number from `1` through `Integer.MAX_VALUE` |
| `size` | Positive whole number |
| `sha256` | Exactly 64 lowercase hexadecimal characters |
| `url` | HTTPS URL with no query or fragment, ending in the version's expected `.tar.xz` bundle name |

The URL is compared as text rather than normalized. This prevents a query string or fragment from changing the apparent location while still carrying an unexpected file name.

### OtaKeys

`OtaKeys` accepts only the canonical 91-byte Subject Public Key Info representation of a P-256 key: the named-curve algorithm identifiers followed by an uncompressed 65-byte point. `keyId` is the first 16 lowercase hexadecimal characters of SHA-256 over the complete SPKI bytes.

`OtaKeys.of` converts one or more encoded keys into an unmodifiable map keyed by those derived identifiers. Invalid encodings or keys that cannot be loaded by the platform provider throw `IllegalArgumentException` during key setup rather than during a later update.

### Signature Canonicalization

Before invoking the cryptographic provider, `Manifest.isStrictDer` requires the signature to be a short-form DER sequence containing exactly two positive, shortest-form INTEGER values. It rejects:

- Long-form lengths.
- Truncated or trailing bytes.
- Empty integers.
- Negative integers.
- Unnecessary leading zero padding.

This provider-independent check ensures that the same signature bytes produce the same result across Android cryptographic providers.

## Bundle Preparation

### Environment Transfer

`EnvCopy` ensures that an OTA page runs with the environment embedded in the installed binary. The built-in `index.html` is expected to contain a literal script beginning with `<script>window.__ENV` and ending at the next `</script>`.

The staged bundle's `index.html` must contain `<head>` and must not already contain the environment marker. `insert` places the copied element immediately after the opening head tag. All matching is byte-based, so the operation does not reinterpret or reserialize HTML.

```mermaid
flowchart TD
    BuiltinHtml["Built-in index.html"] --> FindEnv["Find window.__ENV script"]
    FindEnv -->|"Missing"| NoEnv["NO_ENV refusal"]
    FindEnv -->|"Found"| StagedHtml["Staged bundle index.html"]
    StagedHtml --> HasEnv{"Contains window.__ENV?"}
    HasEnv -->|"Yes"| HasEnvError["HAS_ENV refusal"]
    HasEnv -->|"No"| HasHead{"Contains head tag?"}
    HasHead -->|"No"| NoHead["NO_HEAD refusal"]
    HasHead -->|"Yes"| Insert["Insert after head"]
    Insert --> Ready["Environment-bound bundle"]
```

`copy` intentionally follows the error order documented by the implementation: a missing built-in environment is reported before a bundle that already carries one, and a missing head is reported after those checks.

### Bundle Removal

`BundleRemoval.order` creates a post-order deletion list, except that the bundle root's `index.html` is placed first when it exists. The resulting order has two safety properties:

1. A partially deleted directory stops looking like a complete web bundle as early as possible because its root index is removed first.
2. Child files and directories are removed before their parent directories.

`remove` applies `File.delete()` to that order. The updater owns the directory contents and expects ordinary files and directories rather than symbolic links.

## OTA State Machine

`OtaState` is an immutable value object with four fields:

- `active`: the confirmed OTA version, or `null` for the built-in bundle.
- `pending`: a downloaded version waiting to be trialed or confirmed.
- `attempts`: the number of boot attempts made for the pending version.
- `bad`: recent versions that must not be downloaded again, capped at 20 entries.

State transitions are pure functions. They do not perform I/O, which makes boot, confirmation, failure, and cleanup decisions independently testable.

```mermaid
stateDiagram-v2
    [*] --> Builtin
    Builtin --> Pending: applyDownloaded
    Active --> Pending: applyDownloaded
    Pending --> Trial: resolveBoot
    Trial --> Active: applyReady
    Trial --> Trial: resolveBoot, attempts below limit
    Trial --> Reverted: attempts reach two
    Reverted --> Active: pending cleared and version marked bad
    Active --> Builtin: applyDrop
    Trial --> Active: applyNothing for active release
```

### Boot Resolution

`resolveBoot` evaluates both active and pending versions with a caller-provided `Usable` predicate. A version is usable only when it is newer than the built-in version and its bundle passes the caller's availability checks. Versions at or below the built-in version are forgotten because a store-installed binary supersedes them.

If a pending version has reached `MAX_TRIAL_ATTEMPTS` (two), it is added to `bad`, cleared from `pending`, and returned as `reverted`. Otherwise, it is selected for the next boot and its attempt count is incremented before the web view loads.

The boot result also records whether the selected version is a trial. State is intended to be persisted before the web view starts so a crash during startup still consumes the appropriate trial attempt.

### Confirmation and Failure Transitions

- `applyReady` promotes a pending version to active only when the reporting page booted from that exact pending version as a trial.
- `applyDrop` clears active and pending selections while retaining the bad-version history.
- `applyNothing` forgets a pending version when a response corresponds to the active version and the process is not currently running the pending trial.
- `applyDownloaded` records a newly downloaded version as pending and resets its attempt counter.
- `markBad` moves a version to the end of the bad list, removes an earlier occurrence, and retains only the 20 most recent entries.

### Persistence Format

`toJson` writes schema `1` as ASCII JSON. A pending value is represented by an object containing its version and attempt count; `active` is either a version string or `null`; `bad` is an array of version strings.

`parse` fails closed to `OtaState.EMPTY` for malformed JSON, an unknown schema, invalid versions, invalid attempt counts, or an invalid pending representation. This prevents damaged persisted state from selecting an unsafe bundle.

Example shape:

```json
{
  "schema": 1,
  "active": "2.4.0",
  "pending": {
    "version": "2.5.0",
    "attempts": 1
  },
  "bad": ["2.3.1"]
}
```

### Stale Directory Selection

`staleDirectories` returns names that are not active, pending, or the version currently serving the web view. The booted version is excluded even when it is not represented by either state slot, preventing the running process from deleting its own files. The caller can pass the result to the removal routine after the web view has moved away from those directories.

## Error Classification

`OtaError` provides codes for envelope, key, signature, payload, size, digest, archive, entry, environment, and index failures. `isContentRefusal` identifies failures that indicate the downloaded bytes were structurally valid enough to inspect but contain unacceptable content, including:

- XZ or TAR failures.
- Invalid entry types or names.
- Duplicate entries.
- Missing bundle index.
- A bundle-provided environment script.
- A missing head tag.

Content refusals should cause the version to be marked bad. Size and SHA-256 mismatches are treated differently because they indicate a faulty or incomplete download and can be retried. Envelope, key, signature, and payload errors reject the manifest before the artifact is trusted.

## End-to-End Update Flow

```mermaid
flowchart TD
    Start["Update check"] --> Verify["Verify signed manifest"]
    Verify -->|"Rejected"| Stop["Do not download"]
    Verify -->|"Accepted"| Fetch["Fetch expected bundle"]
    Fetch --> Size["Check declared size"]
    Size -->|"Mismatch"| Retry["Retry download"]
    Size -->|"Match"| Digest["Check SHA-256"]
    Digest -->|"Mismatch"| Retry
    Digest -->|"Match"| Extract["Validate and extract bundle"]
    Extract -->|"Content refusal"| Bad["Mark version bad"]
    Extract -->|"Valid"| CopyEnv["Copy binary environment"]
    CopyEnv --> Stage["Persist pending state"]
    Stage --> Boot["Trial boot"]
    Boot -->|"Healthy report"| Confirm["Promote to active"]
    Boot -->|"Repeated failure"| Revert["Revert and mark bad"]
```

The extraction, download, and health-reporting operations shown in this flow belong to the surrounding updater. The Mobile OTA module supplies the validation and state decisions that those operations must call in order to preserve the security and rollback invariants.

## Invariants and Maintenance Notes

- Treat manifest payload bytes as the signed source of truth; do not normalize or reserialize them before verification.
- Keep key identifiers derived from the exact SPKI bytes used to construct the public key.
- Preserve byte-level environment insertion so the binary's environment is copied without HTML rewriting.
- Persist state before loading a trial bundle.
- Never remove the directory currently serving the web view; use `staleDirectories` to filter cleanup candidates.
- Retain the distinction between content refusal and transfer corruption when deciding whether to add a version to `bad`.
- Keep all version parsing ASCII-only and bounded so ordering and bundle naming remain deterministic across platforms.

## Testing Strategy

The core classes expose small deterministic operations suitable for fixture-driven tests:

- Boundary and canonical-encoding cases for `Base64Strict`, `Version`, and `Bytes`.
- Key-format, key-ID, DER, envelope, URL, and payload cases for `OtaKeys` and `Manifest`.
- Missing markers, duplicate markers, and insertion placement cases for `EnvCopy`.
- Deletion order cases for `BundleRemoval`.
- Exhaustive transition and persistence cases for `OtaState`.

The pure-state design is especially important for trial behavior: boot attempt limits, confirmation identity, bad-version retention, and stale-directory protection can be tested without launching an Android activity or WebView.
